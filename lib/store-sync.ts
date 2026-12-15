// Sirf server par. Master ka product store ke admin API se store me bhejta hai
// (store khud apna products table, slug cache, revalidate sab sambhalta hai).
import { adminCookie, adminSecret, adminSecretName, fetchStore, storeApiUrlName, storeBaseUrl } from "@/lib/store-server";
import { viewUrl } from "@/lib/r2";
import { masterService } from "@/lib/supabase/service";

export type SyncStatus = "synced" | "removed" | "skipped" | "failed";
export type SiteSyncResult = { siteId: string; siteName: string; status: SyncStatus; message?: string };

type StoreCategory = { id: string | number; name: string; slug: string; description?: string | null };
type StoreJson = { error?: string; url?: string; product?: { id?: string | number }; categories?: StoreCategory[] } | null;
type StoreReply = { res: Response; json: StoreJson };

async function storeCall(base: string, secret: string, path: string, method: string, body: unknown, timeoutMs: number): Promise<StoreReply> {
  const res = await fetchStore(`${base}/api/${path}`, {
    method,
    headers: { Cookie: adminCookie(secret), "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json = await res.json().catch(() => null);
  return { res, json };
}

// Store ke jawab ko saaf Hinglish error me badalta hai
function explain(siteId: string, { res, json }: StoreReply) {
  if (res.status >= 300 && res.status < 400) return `store ka address redirect karta hai. ${storeApiUrlName(siteId)} check kijiye.`;
  if (res.status === 401) return `store ne ${adminSecretName(siteId)} reject kar diya.`;
  if (res.status === 403 && !res.headers.get("content-type")?.includes("json")) {
    return `firewall ne request rok di (403). Vercel me ${storeApiUrlName(siteId)} set kijiye.`;
  }
  return String(json?.error ?? `store ne ${res.status} diya.`);
}

async function mapConcurrent<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    })
  );
  return out;
}

export async function syncProductToSite(
  productId: string,
  siteId: string,
  opts: { stockOnly?: boolean } = {}
): Promise<SiteSyncResult> {
  const svc = masterService();
  const { data: site } = await svc.from("sites").select("id, name, domain").eq("id", siteId).maybeSingle();
  if (!site) return { siteId, siteName: siteId, status: "failed", message: "Store Master me nahi mila." };
  const result = (status: SyncStatus, message?: string): SiteSyncResult => ({ siteId, siteName: site.name, status, message });

  const [{ data: link }, { data: mapRow }] = await Promise.all([
    svc.from("product_sites").select("enabled").eq("product_id", productId).eq("site_id", siteId).maybeSingle(),
    svc.from("sync_map").select("store_product_id, image_map").eq("product_id", productId).eq("site_id", siteId).maybeSingle(),
  ]);

  const saveFailure = async (message: string) => {
    await svc.from("sync_map").upsert({ product_id: productId, site_id: siteId, last_error: message }, { onConflict: "product_id,site_id" });
    return result("failed", message);
  };

  const secret = adminSecret(siteId);
  const base = storeBaseUrl(siteId, String(site.domain));
  const enabled = !!link?.enabled;
  const storeId: string | null = mapRow?.store_product_id ?? null;

  // Store untick hua: store se hata do (sirf tab jab pehle sync ho chuka ho)
  if (!enabled) {
    if (!storeId) return result("skipped");
    if (!secret) return result("failed", `Vercel me ${adminSecretName(siteId)} set nahi hai.`);
    try {
      const reply = await storeCall(base, secret, `admin/products/${storeId}`, "DELETE", undefined, 20_000);
      if (!reply.res.ok && reply.res.status !== 404) return result("failed", explain(siteId, reply));
    } catch {
      return result("failed", "store se jawab nahi mila.");
    }
    await svc.from("sync_map").delete().eq("product_id", productId).eq("site_id", siteId);
    return result("removed");
  }

  if (!secret) return saveFailure(`Vercel me ${adminSecretName(siteId)} set nahi hai.`);
  if (!base.startsWith("https://")) return saveFailure("store ka address https:// se shuru hona chahiye.");

  const [{ data: product }, { data: content }] = await Promise.all([
    svc.from("products").select("*").eq("id", productId).maybeSingle(),
    svc.from("product_site_content").select("*").eq("product_id", productId).eq("site_id", siteId).maybeSingle(),
  ]);
  if (!product) return result("failed", "Product Master me nahi mila.");

  try {
    // Sirf stock badla hai: chhota update, photo ka kaam nahi
    if (opts.stockOnly) {
      if (!storeId) return result("skipped");
      const reply = await storeCall(base, secret, `admin/products/${storeId}`, "PATCH", {
        stock_quantity: product.stock_quantity, in_stock: product.in_stock,
      }, 20_000);
      if (!reply.res.ok) return saveFailure(explain(siteId, reply));
      return result("synced");
    }

    if (!content?.title || !content?.slug || !content?.description) {
      return saveFailure("Is store ka title, slug ya description khali hai. Product edit karke bhariye.");
    }

    // Is store ki apni category (product form ke store tab me chuni gayi) -- uski id aur naam store ko jaate hain
    let categoryName: string | null = null;
    let storeCategoryId: string | null = null;
    if (content.store_category_id) {
      const { data: sc } = await svc.from("store_categories").select("store_category_id, name")
        .eq("site_id", siteId).eq("store_category_id", content.store_category_id).maybeSingle();
      if (sc) { storeCategoryId = sc.store_category_id; categoryName = sc.name; }
    }
    if (!categoryName && product.category_id) {
      const { data: cat } = await svc.from("categories").select("name").eq("id", product.category_id).maybeSingle();
      categoryName = cat?.name ?? null;
    }

    // Photos: Master ki private R2 photo store ko signed link se import karwate hain.
    // Ek baar import hui photo yaad rahti hai (image_map), dobara upload nahi hoti.
    const imageMap: Record<string, string> = { ...((mapRow?.image_map as Record<string, string>) ?? {}) };
    const keys: string[] = Array.isArray(product.images) ? product.images : [];
    const todo = keys.filter((k) => !/^https?:\/\//i.test(k) && !imageMap[k]);
    const failedImages: string[] = [];
    await mapConcurrent(todo, 3, async (key) => {
      try {
        const reply = await storeCall(base, secret, "admin/import-image", "POST", { url: await viewUrl(key), folder: "products" }, 40_000);
        if (reply.res.ok && reply.json?.url) imageMap[key] = String(reply.json.url);
        else failedImages.push(explain(siteId, reply));
      } catch {
        failedImages.push("photo import me time out.");
      }
    });
    if (todo.length) {
      await svc.from("sync_map").upsert({ product_id: productId, site_id: siteId, image_map: imageMap }, { onConflict: "product_id,site_id" });
    }
    if (failedImages.length) return saveFailure(`Photo store tak nahi pahunchi (${failedImages[0]}). Sync dobara dabaiye.`);
    const images = keys.map((k) => (/^https?:\/\//i.test(k) ? k : imageMap[k])).filter(Boolean);

    // Har store ka apna price/MRP; na ho (purana product) to Master wala
    const storePrice = Number(content.price ?? product.price);
    const storeMrp = Number(content.mrp ?? product.mrp ?? storePrice);
    const payload: Record<string, unknown> = {
      name: content.title,
      slug: content.slug,
      description: content.description,
      price: storePrice,
      mrp: storeMrp >= storePrice ? storeMrp : storePrice,
      category_name: categoryName,
      category_id: storeCategoryId,
      fabric: product.fabric,
      origin: product.origin,
      colors: product.colors ?? [],
      sizes: product.sizes?.length ? product.sizes : ["Free Size"],
      occasion: product.occasion ?? [],
      gender: product.gender ?? "female",
      age_group: product.age_group ?? "adult",
      material: product.material,
      pattern: product.pattern,
      images,
      sku: product.sku,
      highlights: product.highlights ?? {},
      stock_quantity: product.stock_quantity ?? 0,
      low_stock_threshold: product.low_stock_threshold ?? 5,
      featured: !!product.featured,
      in_stock: product.in_stock,
    };
    // Master ke private video (videos/...) ka link expire ho jata hai, isliye wo store me nahi jata
    if (typeof product.video_url === "string" && product.video_url.startsWith("https://")) payload.video_url = product.video_url;

    let reply: StoreReply | null = null;
    let newId = storeId;
    if (storeId) {
      reply = await storeCall(base, secret, `admin/products/${storeId}`, "PATCH", payload, 25_000);
      // Store se product kisi ne hata diya ho to naya bana do
      if (!reply.res.ok && /coerce|0 rows|not found/i.test(String(reply.json?.error ?? "")) ) {
        newId = null;
        reply = null;
      }
    }
    if (!reply) {
      reply = await storeCall(base, secret, "admin/products", "POST", payload, 25_000);
      newId = reply.json?.product?.id ? String(reply.json.product.id) : null;
    }
    if (!reply.res.ok) return saveFailure(explain(siteId, reply));
    if (!newId) return saveFailure("store ne product bana diya par id wapas nahi bheji.");

    const { error } = await svc.from("sync_map").upsert(
      { product_id: productId, site_id: siteId, store_product_id: newId, image_map: imageMap, synced_at: new Date().toISOString(), last_error: null },
      { onConflict: "product_id,site_id" }
    );
    if (error) return result("failed", `Store me product ban gaya par Master me record save nahi hua: ${error.message}`);
    return result("synced");
  } catch (e) {
    const timeout = (e as Error).name === "TimeoutError";
    return saveFailure(timeout ? "store se jawab nahi mila (time out)." : `store se baat nahi hui: ${(e as Error).message}`);
  }
}

// Master se product delete hone se pehle store se bhi hatata hai
export async function removeProductFromStores(productId: string): Promise<{ error?: string }> {
  const svc = masterService();
  const { data: rows, error } = await svc.from("sync_map").select("site_id, store_product_id").eq("product_id", productId);
  if (error) return { error: error.message };
  for (const row of rows ?? []) {
    if (!row.store_product_id) {
      await svc.from("sync_map").delete().eq("product_id", productId).eq("site_id", row.site_id);
      continue;
    }
    const { data: site } = await svc.from("sites").select("name, domain").eq("id", row.site_id).maybeSingle();
    const secret = adminSecret(row.site_id);
    if (!site || !secret) return { error: `${row.site_id}: store se hata nahi sakte (secret ya store nahi mila).` };
    try {
      const reply = await storeCall(storeBaseUrl(row.site_id, String(site.domain)), secret, `admin/products/${row.store_product_id}`, "DELETE", undefined, 20_000);
      if (!reply.res.ok && reply.res.status !== 404) return { error: `${site.name}: ${explain(row.site_id, reply)}` };
    } catch {
      return { error: `${site.name}: store se jawab nahi mila, delete nahi hua.` };
    }
    await svc.from("sync_map").delete().eq("product_id", productId).eq("site_id", row.site_id);
  }
  return {};
}

export type CategorySyncResult = { siteId: string; siteName: string; ok: boolean; count?: number; message?: string };

// Store ki saari categories (id, naam, slug) Master me copy karta hai
export async function syncStoreCategories(siteId: string): Promise<CategorySyncResult> {
  const svc = masterService();
  const { data: site } = await svc.from("sites").select("id, name, domain").eq("id", siteId).maybeSingle();
  if (!site) return { siteId, siteName: siteId, ok: false, message: "Store Master me nahi mila." };
  const fail = (message: string): CategorySyncResult => ({ siteId, siteName: site.name, ok: false, message });

  const secret = adminSecret(siteId);
  if (!secret) return fail(`Vercel me ${adminSecretName(siteId)} set nahi hai.`);
  const base = storeBaseUrl(siteId, String(site.domain));
  if (!base.startsWith("https://")) return fail("store ka address https:// se shuru hona chahiye.");

  try {
    const reply = await storeCall(base, secret, "admin/categories", "GET", undefined, 25_000);
    if (reply.res.status === 405 || reply.res.status === 404) {
      return fail("store me categories ki GET API nahi hai. Store ka naya code (admin/categories GET) deploy kijiye.");
    }
    if (!reply.res.ok) return fail(explain(siteId, reply));
    const list = reply.json?.categories;
    if (!Array.isArray(list)) return fail("store ka jawab samajh nahi aaya.");

    const rows = list.map((c) => ({
      site_id: siteId,
      store_category_id: String(c.id),
      name: String(c.name),
      slug: String(c.slug),
      description: c.description ?? null,
      synced_at: new Date().toISOString(),
    }));
    if (rows.length) {
      const { error } = await svc.from("store_categories").upsert(rows, { onConflict: "site_id,store_category_id" });
      if (error) return fail(`Master me save nahi hua: ${error.message}`);
    }
    // Store se hat chuki categories Master se bhi hatao
    const keep = new Set(rows.map((r) => r.store_category_id));
    const { data: old } = await svc.from("store_categories").select("store_category_id").eq("site_id", siteId);
    const stale = (old ?? []).map((r) => r.store_category_id).filter((id) => !keep.has(id));
    if (stale.length) await svc.from("store_categories").delete().eq("site_id", siteId).in("store_category_id", stale);
    return { siteId, siteName: site.name, ok: true, count: rows.length };
  } catch (e) {
    return fail((e as Error).name === "TimeoutError" ? "store se jawab nahi mila (time out)." : `store se baat nahi hui: ${(e as Error).message}`);
  }
}
