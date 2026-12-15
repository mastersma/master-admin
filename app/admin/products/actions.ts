"use server";

import { randomUUID } from "crypto";
import { requireAdmin } from "@/lib/auth";
import { uploadUrl, viewUrl } from "@/lib/r2";
import { slugify, type ProductData } from "@/lib/product-types";
import { removeProductFromStores } from "@/lib/store-sync";
import { masterService } from "@/lib/supabase/service";

export async function createUpload(contentType: string) {
  await requireAdmin();
  const types: Record<string, string> = {
    "image/webp": "products/.webp", "image/jpeg": "products/.jpg",
    "video/mp4": "videos/.mp4", "video/webm": "videos/.webm",
  };
  if (!types[contentType]) return { error: "Sirf photo ya mp4/webm video upload ho sakti hai." };
  const [folder, extension] = types[contentType].split("/");
  const key = `${folder}/${randomUUID()}${extension}`;
  try {
    return { key, url: await uploadUrl(key, contentType), preview: await viewUrl(key) };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function saveProduct(data: ProductData): Promise<{ error?: string; id?: string }> {
  const supabase = await requireAdmin();

  const name = data.name.trim();
  const stock = Number(data.stock_quantity || 0);
  const weight = data.weight_grams.trim() ? Number(data.weight_grams) : null;
  const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

  const buyPrice = data.buy_price.trim() ? Number(data.buy_price) : null;
  const lowStock = Number(data.low_stock_threshold || 5);
  const video = data.video_url.trim();

  if (buyPrice !== null && !(buyPrice >= 0)) return { error: "Buy price sahi likhiye." };
  if (!Number.isInteger(lowStock) || lowStock < 0) return { error: "Low stock number sahi likhiye." };
  if (video && !video.startsWith("videos/") && !video.startsWith("https://")) {
    return { error: "Video link https:// se shuru hona chahiye." };
  }
  if (!name) return { error: "Product ka naam likhiye." };
  if (!Number.isInteger(stock) || stock < 0) return { error: "Stock sahi likhiye." };
  if (weight !== null && !(Number.isInteger(weight) && weight > 0)) return { error: "Weight gram me likhiye." };

  const enabled = Object.entries(data.sites)
    .filter(([, c]) => c.enabled)
    .map(([siteId, c]) => ({
      site_id: siteId,
      title: c.title.trim(),
      slug: slugify(c.slug || c.title),
      description: c.description.trim(),
      meta_title: c.meta_title.trim() || c.title.trim(),
      meta_description: c.meta_description.trim() || c.description.trim().slice(0, 155),
      canonical: c.canonical.trim() || null,
      store_category_id: c.store_category_id?.trim() || null,
      price: Number(c.price),
      mrp: c.mrp?.trim() ? Number(c.mrp) : Number(c.price),
    }));

  if (!enabled.length) return { error: "Kam se kam ek store tick kijiye." };
  for (const c of enabled) {
    if (!c.title || !c.slug || !c.description) {
      return { error: `${c.site_id}: title, slug aur description teeno bhariye.` };
    }
    if (!(c.price > 0)) return { error: `${c.site_id}: price sahi likhiye.` };
    if (!(c.mrp >= c.price)) return { error: `${c.site_id}: MRP price se kam nahi ho sakta.` };
  }
  // Master me ek base price chahiye (list, margin ke liye): pehle tick kiye store ka price
  const price = enabled[0].price;
  const mrp = enabled[0].mrp;
  // Jis store ki categories Master me aa chuki hain, uski category chunna zaroori hai
  const known = await masterService().from("store_categories").select("site_id, store_category_id").in("site_id", enabled.map((c) => c.site_id));
  if (known.error) return { error: `Category check nahi hui: ${known.error.message}` };
  for (const c of enabled) {
    const ids = (known.data ?? []).filter((k) => k.site_id === c.site_id).map((k) => k.store_category_id);
    if (ids.length && (!c.store_category_id || !ids.includes(c.store_category_id))) {
      return { error: `${c.site_id}: is store ki category chuniye.` };
    }
  }
  for (const field of ["title", "description", "meta_description"] as const) {
    const values = enabled.map((c) => c[field].toLowerCase());
    if (new Set(values).size !== values.length) {
      return { error: `Har store ka ${field} alag hona chahiye.` };
    }
  }

  // Koi slug dusre product me to nahi
  for (const c of enabled) {
    let query = supabase
      .from("product_site_content")
      .select("product_id")
      .eq("site_id", c.site_id)
      .eq("slug", c.slug);
    if (data.id) query = query.neq("product_id", data.id);
    const { data: clash, error } = await query.limit(1);
    if (error) return { error: error.message };
    if (clash.length) return { error: `${c.site_id}: slug "${c.slug}" pehle se use me hai.` };
  }

  const row = {
    name,
    description: data.description.trim() || enabled[0].description,
    price,
    mrp,
    category_id: data.category_id || null,
    fabric: data.fabric.trim(),
    origin: data.origin.trim(),
    colors: list(data.colors),
    sizes: list(data.sizes),
    highlights: Object.fromEntries(Object.entries(data.highlights).filter(([, v]) => v.trim())),
    images: data.images,
    stock_quantity: stock,
    in_stock: data.in_stock && stock > 0,
    occasion: list(data.occasion),
    gender: data.gender,
    age_group: data.age_group,
    material: data.material.trim() || null,
    pattern: data.pattern.trim() || null,
    video_url: video || null,
    low_stock_threshold: lowStock,
    vendor_id: data.vendor_id || null,
    featured: data.featured,
    sku: data.sku.trim() ||
      `${name.replace(/[^a-z0-9]/gi, "").slice(0, 6).toUpperCase() || "PRD"}-${Math.floor(1000 + Math.random() * 9000)}`,
    weight_grams: weight,
    updated_at: new Date().toISOString(),
  };

  let id = data.id;
  if (id) {
    const { error } = await supabase.from("products").update(row).eq("id", id);
    if (error) return { error: `Save nahi hua: ${error.message}` };
  } else {
    const base_slug = `${slugify(name) || "product"}-${randomUUID().slice(0, 6)}`;
    const { data: created, error } = await supabase
      .from("products")
      .insert({ ...row, base_slug })
      .select("id")
      .single();
    if (error) return { error: `Save nahi hua: ${error.message}` };
    id = created.id as string;
  }

  // Naya product aadha save ho to use hata do, taaki duplicate na bane
  const fail = async (message: string) => {
    if (!data.id) {
      await supabase.from("product_site_content").delete().eq("product_id", id);
      await supabase.from("product_sites").delete().eq("product_id", id);
      await supabase.from("products").delete().eq("id", id);
    }
    return { error: `Save nahi hua: ${message}` };
  };

  // Admin-only source + buy price (store me kabhi sync nahi hota)
  if (data.product_source_id || buyPrice !== null) {
    const { error } = await supabase.from("product_sourcing").upsert(
      {
        product_id: id,
        product_source_id: data.product_source_id || null,
        buy_price: buyPrice,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "product_id" }
    );
    if (error) return fail(error.message);
  } else if (data.id) {
    await supabase.from("product_sourcing").delete().eq("product_id", id);
  }

  const { error: siteError } = await supabase.from("product_sites").upsert(
    Object.entries(data.sites).map(([site_id, c]) => ({ product_id: id, site_id, enabled: c.enabled })),
    { onConflict: "product_id,site_id" }
  );
  if (siteError) return fail(siteError.message);

  for (const content of enabled) {
    const values = { ...content, updated_at: new Date().toISOString() };
    const updated = await supabase
      .from("product_site_content")
      .update(values)
      .eq("product_id", id)
      .eq("site_id", content.site_id)
      .select("site_id");
    if (updated.error) return fail(updated.error.message);
    if (!updated.data.length) {
      const { error } = await supabase.from("product_site_content").insert({ ...values, product_id: id });
      if (error) return fail(error.message);
    }
  }

  // Store tak bhejna alag step hai (/api/sync-product), form use is id se chalata hai
  return { id };
}

export async function deleteProduct(id: string): Promise<{ error?: string }> {
  const supabase = await requireAdmin();

  // Pehle jin stores me product ja chuka hai wahan se hatao, phir Master se
  const removed = await removeProductFromStores(id);
  if (removed.error) return { error: `Store se nahi hata, isliye delete roka: ${removed.error}` };

  for (const table of ["product_site_content", "product_sites"]) {
    const res = await supabase.from(table).delete().eq("product_id", id);
    if (res.error) return { error: res.error.message };
  }
  const res = await supabase.from("products").delete().eq("id", id).select("id");
  if (res.error) return { error: res.error.message };
  if (!res.data.length) return { error: "Delete nahi hua." };
  return {};
}

export async function setStock(id: string, stock: number): Promise<{ error?: string }> {
  const supabase = await requireAdmin();
  if (!Number.isInteger(stock) || stock < 0) return { error: "Stock sahi nahi hai." };
  const { data, error } = await supabase
    .from("products")
    .update({ stock_quantity: stock, in_stock: stock > 0, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("id");
  if (error) return { error: error.message };
  if (!data.length) return { error: "Stock save nahi hua." };
  return {};
}
