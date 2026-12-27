// Sirf server par. Master ka product store ke admin API se store me bhejta hai
// (store khud apna products table, slug cache, revalidate sab sambhalta hai).
import { AsyncLocalStorage } from "async_hooks";
import { createHash } from "crypto";
import { adminCookie, adminSecret, adminSecretName, fetchStore, storeApiUrlName, storeBaseUrl } from "@/lib/store-server";
import { viewUrl } from "@/lib/r2";
import { masterService } from "@/lib/supabase/service";
import { slugify } from "@/lib/product-types";
import { publicVideoUrl } from "@/lib/video-url";
import { generateVariantSeoContent } from "@/lib/variant-seo-content";

export type SyncStatus = "synced" | "removed" | "skipped" | "failed" | "partial";
export type SiteSyncResult = { siteId: string; siteName: string; status: SyncStatus; message?: string };

type StoreCategory = { id: string | number; name: string; slug: string; description?: string | null };
type StoreJson = { error?: string; url?: string; product?: { id?: string | number }; categories?: StoreCategory[] } | null;
type StoreReply = { res: Response; json: StoreJson };

// Har store call ka time note hota hai, taaki atakne par pata chale kahan atka
export const syncTrace = new AsyncLocalStorage<{ calls: { what: string; start: number; ms?: number }[] }>();

async function storeCall(base: string, secret: string, path: string, method: string, body: unknown, timeoutMs: number): Promise<StoreReply> {
  // id hata kar chhota naam: "POST admin/import-image"
  const call: { what: string; start: number; ms?: number } = { what: `${method} ${path.replace(/\/[0-9a-f-]{8,}/i, "")}`, start: Date.now() };
  syncTrace.getStore()?.calls.push(call);
  let status: number | string = "error";
  try {
    const res = await fetchStore(`${base}/api/${path}`, {
      method,
      headers: { Cookie: adminCookie(secret), "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    status = res.status;
    const json = await res.json().catch(() => null);
    return { res, json };
  } finally {
    call.ms = Date.now() - call.start;
    console.log(`sync ${new URL(base).host} ${call.what} ${status} ${call.ms}ms`);
  }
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

// hash = pichhli baar store ko kya bheja tha. Wahi ho to dobara nahi bhejte.
type VariantMap = Record<string, { id: string; sizes: Record<string, string>; hash?: string }>;

// Naye products ke color variants store me banata/update karta hai. Har store ke apne slug.
// Store ki variant id yaad rakhta hai (sync_map.variant_map), taaki dobara sync me duplicate na bane.
async function syncVariants(
  ctx: { base: string; secret: string; siteId: string; productId: string; storeProductId: string; sku: string | null; title: string; imageMap: Record<string, string>; fabric?: string | null; category?: string | null; occasion?: string[]; deadline: number },
  saved: VariantMap,
  onProgress: (map: VariantMap) => Promise<void>,
): Promise<{ map: VariantMap; error?: string; partial?: boolean }> {
  const svc = masterService();
  const { data: vrows } = await svc.from("product_color_variants").select("*").eq("product_id", ctx.productId).order("sort_order");
  if (!vrows?.length) return { map: saved };
  const { data: srows } = await svc.from("product_color_variant_sizes").select("variant_id, size, stock_quantity").in("variant_id", vrows.map((v) => v.id));

  const map: VariantMap = { ...saved };
  const call = (path: string, method: string, body?: unknown) => storeCall(ctx.base, ctx.secret, path, method, body, 25_000);
  const fail = (what: string, reply: StoreReply) => ({ map, error: `${what}: ${explain(ctx.siteId, reply)}` });

  try {
    // Master me hata diye gaye colors pehle hatao: warna usi naam ka naya color purane slug se takrata hai
    for (const [masterId, entry] of Object.entries(map)) {
      if (!vrows.some((v) => v.id === masterId)) {
        const r = await call(`admin/variants/${entry.id}`, "DELETE");
        if (!r.res.ok && r.res.status !== 404) return fail("purana variant hatana", r);
        delete map[masterId];
      }
    }
    for (const [i, v] of vrows.entries()) {
      const images = (v.images as string[]).map((k) => (/^https?:\/\//i.test(k) ? k : ctx.imageMap[k])).filter(Boolean);
      const sizes = (srows ?? []).filter((z) => z.variant_id === v.id);
      const known = map[v.id];
      // Sirf bhari hui cheezein bhejte hain: khali ho to store ka apna (auto SEO, base price) rehta hai
      const video = publicVideoUrl(v.video);
      const price = v.price_override == null ? null : Number(v.price_override);
      // SEO har store ke apne title se, alag template me
      const seo = generateVariantSeoContent(
        { productName: ctx.title, fabric: ctx.fabric, category: ctx.category, occasion: ctx.occasion, color: v.color } as Parameters<typeof generateVariantSeoContent>[0],
        ctx.siteId,
      );

      const hash = createHash("sha1").update(JSON.stringify([
        ctx.storeProductId, v.color, v.color_hex, images, video, price, v.sku, seo,
        sizes.map((z) => `${z.size}:${z.stock_quantity}`).sort(),
      ])).digest("hex");
      if (known?.hash === hash) continue;
      if (Date.now() > ctx.deadline) return { map, partial: true };

      if (!known) {
        const slug = slugify(`${ctx.title} ${v.color}`);
        const sku = v.sku || (ctx.sku ? `${ctx.sku}-${slugify(v.color).slice(0, 12).toUpperCase()}` : null);
        const made = await call("admin/variants", "POST", {
          productId: ctx.storeProductId, color: v.color, colorHex: v.color_hex, slug, images, sku, isDefault: i === 0,
          video, priceOverride: price, metaTitle: seo.metaTitle, metaDescription: seo.metaDescription, styleNote: seo.styleNote,
        });
        if (!made.res.ok || !(made.json as { variant?: { id?: string } } | null)?.variant?.id) return fail(`${v.color} variant`, made);
        const variantId = String((made.json as { variant: { id: string } }).variant.id);
        map[v.id] = { id: variantId, sizes: {} };
        await onProgress(map);
        for (const z of sizes) {
          if (Date.now() > ctx.deadline) return { map, partial: true };
          const sz = await call("admin/variant-sizes", "POST", { variantId, size: z.size, stockQuantity: z.stock_quantity });
          const sizeId = (sz.json as { size?: { id?: string } } | null)?.size?.id;
          if (!sz.res.ok || !sizeId) return fail(`${v.color} ${z.size} stock`, sz);
          map[v.id].sizes[z.size] = String(sizeId);
          await onProgress(map);
        }
        map[v.id].hash = hash;
        await onProgress(map);
        continue;
      }

      // Pehle se store me hai: photo/color update (slug nahi badalte, URL wahi rahe)
      const upd = await call(`admin/variants/${known.id}`, "PATCH", {
        color: v.color, color_hex: v.color_hex, images,
        ...Object.fromEntries(Object.entries({
          video, price_override: price, sku: v.sku,
          meta_title: seo.metaTitle, meta_description: seo.metaDescription, style_note: seo.styleNote,
        }).filter(([, value]) => value != null && value !== "")),
      });
      if (!upd.res.ok) return fail(`${v.color} variant`, upd);
      for (const z of sizes) {
        if (Date.now() > ctx.deadline) return { map, partial: true };
        const sizeId = known.sizes[z.size];
        if (sizeId) {
          const r = await call(`admin/variant-sizes/${sizeId}`, "PATCH", { stock_quantity: z.stock_quantity });
          if (!r.res.ok) return fail(`${v.color} ${z.size} stock`, r);
        } else {
          const r = await call("admin/variant-sizes", "POST", { variantId: known.id, size: z.size, stockQuantity: z.stock_quantity });
          const sizeId2 = (r.json as { size?: { id?: string } } | null)?.size?.id;
          if (!r.res.ok || !sizeId2) return fail(`${v.color} ${z.size} stock`, r);
          known.sizes[z.size] = String(sizeId2);
        }
      }
      for (const [size, sizeId] of Object.entries(known.sizes)) {
        if (!sizes.some((z) => z.size === size)) {
          await call(`admin/variant-sizes/${sizeId}`, "DELETE");
          delete known.sizes[size];
        }
      }
      known.hash = hash;
      await onProgress(map);
    }
  } catch (e) {
    return { map, error: (e as Error).name === "TimeoutError" ? "variants bhejte waqt time out ho gaya." : `variants bhejne me dikkat: ${(e as Error).message}` };
  }
  return { map };
}

export async function syncProductToSite(
  productId: string,
  siteId: string,
  opts: { stockOnly?: boolean; force?: boolean } = {}
): Promise<SiteSyncResult> {
  // Function 300 second par band ho jata hai. Isse pehle ruk kar "partial" bhejte hain,
  // browser dobara bulata hai aur kaam wahin se aage chalta hai.
  const deadline = Date.now() + 180_000;
  const svc = masterService();
  const { data: site } = await svc.from("sites").select("id, name, domain").eq("id", siteId).maybeSingle();
  if (!site) return { siteId, siteName: siteId, status: "failed", message: "Store Master me nahi mila." };
  const result = (status: SyncStatus, message?: string): SiteSyncResult => ({ siteId, siteName: site.name, status, message });

  const [{ data: link }, { data: mapRow }] = await Promise.all([
    svc.from("product_sites").select("enabled").eq("product_id", productId).eq("site_id", siteId).maybeSingle(),
    svc.from("sync_map").select("store_product_id, image_map, last_error").eq("product_id", productId).eq("site_id", siteId).maybeSingle(),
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

  const savePartial = async () => {
    const message = "Sync adhoora hai. Sync dobara dabaiye.";
    await svc.from("sync_map").upsert({ product_id: productId, site_id: siteId, last_error: message }, { onConflict: "product_id,site_id" });
    return result("partial", message);
  };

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
    const { data: colours, error: coloursError } = await svc.from("product_color_variants")
      .select("color, images").eq("product_id", productId).order("sort_order");
    if (coloursError) return saveFailure(`Color variants padh nahi paye: ${coloursError.message}`);
    // Ek baar import hui photo yaad rahti hai (image_map), dobara upload nahi hoti.
    const imageMap: Record<string, string> = { ...((mapRow?.image_map as Record<string, string>) ?? {}) };
    const keys: string[] = Array.isArray(product.images) ? product.images : [];
    const todo = keys.filter((k) => !/^https?:\/\//i.test(k) && !imageMap[k]);
    const failedImages: string[] = [];
    let imagesLeft = false;
    // Ek-ek karke: store (Hobby) par 3 photo ek saath process hone se sab time out hoti thi
    await mapConcurrent(todo, 1, async (key) => {
      if (Date.now() > deadline - 30_000) { imagesLeft = true; return; }
      try {
        const reply = await storeCall(base, secret, "admin/import-image", "POST", {
          url: await viewUrl(key),
          folder: "products",
          // Image SEO: file ka naam is store ke title aur photo ke color se
          name: slugify(`${content.title} ${colours?.find((c) => (c.images as string[]).includes(key))?.color ?? ""}`),
        }, 90_000);
        if (reply.res.ok && reply.json?.url) {
          imageMap[key] = String(reply.json.url);
          // Har photo ke turant baad yaad rakho: beech me time out ho to agli baar dobara upload na ho
          await svc.from("sync_map").upsert({ product_id: productId, site_id: siteId, image_map: imageMap }, { onConflict: "product_id,site_id" });
        } else failedImages.push(explain(siteId, reply));
      } catch {
        failedImages.push("photo import me time out.");
      }
    });
    if (todo.length) {
      await svc.from("sync_map").upsert({ product_id: productId, site_id: siteId, image_map: imageMap }, { onConflict: "product_id,site_id" });
    }
    if (failedImages.length) return saveFailure(`Photo store tak nahi pahunchi (${failedImages[0]}). Sync dobara dabaiye.`);
    if (imagesLeft) return savePartial();
    // Color variants ho to product ke page par sirf pehle color ki (aur jo kisi color me nahi) photo jaye,
    // warna saare color ki photo ek saath dikhti hai. Baaki color ki photo unke variant ke saath jati hai.
    const first = new Set<string>(colours?.[0]?.images ?? []);
    const others = new Set<string>((colours ?? []).slice(1).flatMap((c) => c.images as string[]));
    const images = keys.filter((k) => first.has(k) || !others.has(k))
      .map((k) => (/^https?:\/\//i.test(k) ? k : imageMap[k])).filter(Boolean);

    // Har store ka apna price/MRP; na ho (purana product) to Master wala
    const storePrice = Number(content.price ?? product.price);
    const storeMrp = Number(content.mrp ?? product.mrp ?? storePrice);
    const payload: Record<string, unknown> = {
      name: content.title,
      slug: content.slug,
      description: content.description,
      meta_title: content.meta_title || null,
      meta_description: content.meta_description || null,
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
    // Upload hui video Master ke /api/video link se jati hai (wo link expire nahi hota)
    const productVideo = publicVideoUrl(product.video_url);
    if (productVideo) payload.video_url = productVideo;

    // Is store ko jo bhejna hai uska nishaan. Pichhli poori upload jaisa hi ho to skip.
    const [{ data: vrows }, { count }] = await Promise.all([
      svc.from("product_color_variants").select("id, color, color_hex, images, video, price_override, sku").eq("product_id", productId).order("sort_order"),
      svc.from("product_color_variants").select("id", { count: "exact", head: true }).eq("product_id", productId),
    ]);
    const { data: srows } = count
      ? await svc.from("product_color_variant_sizes").select("variant_id, size, stock_quantity").in("variant_id", (vrows ?? []).map((v) => v.id))
      : { data: [] };
    const hash = createHash("sha1").update(JSON.stringify([
      payload, vrows ?? [], (srows ?? []).map((z) => `${z.variant_id}:${z.size}:${z.stock_quantity}`).sort(),
    ])).digest("hex");
    if (!opts.force && storeId && !mapRow?.last_error && imageMap.__sent === hash) {
      return result("synced", "Koi badlav nahi tha, isliye dobara nahi bheja.");
    }
    delete imageMap.__sent; // poora hone par hi wapas lagega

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

    // Color variants: sirf un naye products ke liye jinme Master me variants bane hain. Purane products ko chhoota nahi.
    const { count: variantCount } = await svc.from("product_color_variants").select("id", { count: "exact", head: true }).eq("product_id", productId);
    if (variantCount) {
      const { data: vm } = await svc.from("sync_map").select("variant_map").eq("product_id", productId).eq("site_id", siteId).maybeSingle();
      const save = async (map: VariantMap) => { await svc.from("sync_map").update({ variant_map: map }).eq("product_id", productId).eq("site_id", siteId); };
      const synced = await syncVariants(
        { base, secret, siteId, productId, storeProductId: newId, sku: product.sku ?? null, title: content.title, imageMap, deadline, fabric: product.fabric, category: categoryName, occasion: product.occasion ?? [] },
        // Store me product naya bana ho to purani variant id kaam ki nahi
        (storeId && newId !== storeId ? {} : vm?.variant_map ?? {}) as VariantMap,
        save,
      );
      await save(synced.map);
      if (synced.error) return saveFailure(`Product store me gaya par ${synced.error}. Save dobara dabaiye.`);
      if (synced.partial) return savePartial();
      // Store product page ko cache karta hai aur variant API cache saaf nahi karti,
      // isliye variants ke baad product ko dobara chhoote hain taaki color buttons turant dikhen
      await storeCall(base, secret, `admin/products/${newId}`, "PATCH", { stock_quantity: product.stock_quantity, in_stock: product.in_stock }, 20_000).catch(() => null);
    }
    await svc.from("sync_map").update({ image_map: { ...imageMap, __sent: hash }, synced_at: new Date().toISOString() })
      .eq("product_id", productId).eq("site_id", siteId);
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
