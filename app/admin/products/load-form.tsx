import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { viewUrl } from "@/lib/r2";
import { emptyContent, type ProductData, type StoreCategory } from "@/lib/product-types";
import { masterService } from "@/lib/supabase/service";
import { ProductForm } from "./product-form";

export async function LoadForm({ id }: { id?: string }) {
  const supabase = await requireAdmin();
  const [sites, categories, vendors, sources] = await Promise.all([
    supabase.from("sites").select("id, name, domain").order("name"),
    supabase.from("categories").select("id, name").order("name"),
    supabase.from("vendors").select("id, business_name").order("business_name"),
    supabase.from("product_sources").select("id, name").order("name"),
  ]);
  const listError = sites.error ?? categories.error ?? vendors.error ?? sources.error;
  if (listError) return <p className="text-sm text-red-600">Load nahi hua: {listError.message}</p>;

  const initial: ProductData = {
    name: "", description: "", price: "", mrp: "", category_id: "", fabric: "", origin: "",
    colors: "", sizes: "", sku: "", stock_quantity: "1", weight_grams: "", featured: false,
    highlights: { net_quantity: "1", country_of_origin: "India" }, images: [], sites: {},
    occasion: "", gender: "female", age_group: "adult", material: "", pattern: "", video_url: "",
    low_stock_threshold: "5", buy_price: "", product_source_id: "", vendor_id: "", in_stock: true,
    use_variants: false, variants: [],
  };
  if (!id) initial.sizes = "Free Size";
  for (const s of sites.data ?? []) initial.sites[s.id] = { ...emptyContent };

  if (id) {
    const [product, links, contents, sourcing] = await Promise.all([
      supabase.from("products").select("*").eq("id", id).maybeSingle(),
      supabase.from("product_sites").select("site_id, enabled").eq("product_id", id),
      supabase.from("product_site_content").select("*").eq("product_id", id),
      supabase.from("product_sourcing").select("product_source_id, buy_price").eq("product_id", id).maybeSingle(),
    ]);
    const error = product.error ?? links.error ?? contents.error ?? sourcing.error;
    if (error) return <p className="text-sm text-red-600">Load nahi hua: {error.message}</p>;
    if (!product.data) notFound();

    const p = product.data;
    const text = (v: unknown) => (v === null || v === undefined ? "" : String(v));
    Object.assign(initial, {
      id,
      name: text(p.name), description: text(p.description), price: text(p.price), mrp: text(p.mrp),
      category_id: text(p.category_id), fabric: text(p.fabric), origin: text(p.origin),
      colors: (p.colors ?? []).join(", "), sizes: (p.sizes ?? []).join(", "), sku: text(p.sku),
      stock_quantity: text(p.stock_quantity), weight_grams: text(p.weight_grams),
      featured: !!p.featured, in_stock: p.stock_quantity > 0 ? !!p.in_stock : true,
      occasion: (p.occasion ?? []).join(", "), gender: p.gender || "female", age_group: p.age_group || "adult",
      material: text(p.material), pattern: text(p.pattern), video_url: text(p.video_url),
      low_stock_threshold: text(p.low_stock_threshold ?? 5), buy_price: text(sourcing.data?.buy_price ?? p.buy_price),
      product_source_id: text(sourcing.data?.product_source_id), vendor_id: text(p.vendor_id), highlights: p.highlights ?? {}, images: p.images ?? [],
    });
    for (const c of contents.data ?? []) {
      initial.sites[c.site_id] = {
        enabled: false,
        title: text(c.title), slug: text(c.slug), description: text(c.description),
        meta_title: text(c.meta_title), meta_description: text(c.meta_description), canonical: text(c.canonical), store_category_id: text(c.store_category_id),
        // Purane products me store ka alag price nahi hota, tab Master wala price dikhao
        price: text(c.price ?? p.price), mrp: text(c.mrp ?? p.mrp),
        focus_keyword: text(c.focus_keyword),
      };
    }
    // Color variants (sirf naye products me hote hain, purane products me khali)
    const svc = masterService();
    const vrows = await svc.from("product_color_variants").select("*")
      .eq("product_id", id).order("sort_order");
    if (vrows.error) return <p className="text-sm text-red-600">Variants load nahi hue: {vrows.error.message}</p>;
    if (vrows.data?.length) {
      const vsizes = await svc.from("product_color_variant_sizes").select("variant_id, size, stock_quantity")
        .in("variant_id", vrows.data.map((v) => v.id));
      if (vsizes.error) return <p className="text-sm text-red-600">Variants load nahi hue: {vsizes.error.message}</p>;
      initial.use_variants = true;
      initial.variants = vrows.data.map((v) => ({
        key: v.id, id: v.id, color: v.color, color_hex: v.color_hex ?? "", images: v.images ?? [],
        video: v.video ?? "", price: v.price_override == null ? "" : String(v.price_override), sku: v.sku ?? "",
        meta_title: v.meta_title ?? "", meta_description: v.meta_description ?? "", style_note: v.style_note ?? "",
        stock: Object.fromEntries((vsizes.data ?? []).filter((z) => z.variant_id === v.id).map((z) => [z.size, String(z.stock_quantity)])),
      }));
    }
    for (const l of links.data ?? []) {
      if (initial.sites[l.site_id]) initial.sites[l.site_id].enabled = l.enabled;
    }
  }

  const storeCats = await masterService().from("store_categories").select("site_id, store_category_id, name, slug").order("name");
  const storeCategories: StoreCategory[] = (storeCats.data ?? []).map((c) => ({
    site_id: c.site_id, id: c.store_category_id, name: c.name, slug: c.slug,
  }));

  let photos: { key: string; url: string }[] = [];
  let videoPreview = "";
  try {
    videoPreview = initial.video_url.startsWith("videos/") ? await viewUrl(initial.video_url) : initial.video_url;
    photos = await Promise.all(initial.images.map(async (key) => ({ key, url: await viewUrl(key) })));
  } catch (e) {
    return <p className="text-sm text-red-600">{(e as Error).message}</p>;
  }

  return (
    <ProductForm key={id ?? "new"} initial={initial} sites={sites.data ?? []} storeCategories={storeCategories}
      categories={categories.data ?? []}
      vendors={(vendors.data ?? []).map((v) => ({ id: v.id, name: v.business_name }))}
      sources={sources.data ?? []} photos={photos} videoPreview={videoPreview} />
  );
}
