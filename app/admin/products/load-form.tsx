import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { viewUrl } from "@/lib/r2";
import { emptyContent, type ProductData } from "@/lib/product-types";
import { ProductForm } from "./product-form";

export async function LoadForm({ id }: { id?: string }) {
  const supabase = await requireAdmin();
  const [sites, categories] = await Promise.all([
    supabase.from("sites").select("id, name, domain").order("name"),
    supabase.from("categories").select("id, name").order("name"),
  ]);
  const listError = sites.error ?? categories.error;
  if (listError) return <p className="text-sm text-red-600">Load nahi hua: {listError.message}</p>;

  const initial: ProductData = {
    name: "", description: "", price: "", mrp: "", category_id: "", fabric: "", origin: "",
    colors: "", sizes: "", sku: "", stock_quantity: "1", weight_grams: "", featured: false,
    highlights: { net_quantity: "1", country_of_origin: "India" }, images: [], sites: {},
    occasion: "", gender: "female", age_group: "adult", material: "", pattern: "", video_url: "",
    low_stock_threshold: "5", buy_price: "", product_source: "", in_stock: true,
  };
  if (!id) initial.sizes = "Free Size";
  for (const s of sites.data ?? []) initial.sites[s.id] = { ...emptyContent };

  if (id) {
    const [product, links, contents] = await Promise.all([
      supabase.from("products").select("*").eq("id", id).maybeSingle(),
      supabase.from("product_sites").select("site_id, enabled").eq("product_id", id),
      supabase.from("product_site_content").select("*").eq("product_id", id),
    ]);
    const error = product.error ?? links.error ?? contents.error;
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
      low_stock_threshold: text(p.low_stock_threshold ?? 5), buy_price: text(p.buy_price),
      product_source: text(p.product_source), highlights: p.highlights ?? {}, images: p.images ?? [],
    });
    for (const c of contents.data ?? []) {
      initial.sites[c.site_id] = {
        enabled: false,
        title: text(c.title), slug: text(c.slug), description: text(c.description),
        meta_title: text(c.meta_title), meta_description: text(c.meta_description), canonical: text(c.canonical),
      };
    }
    for (const l of links.data ?? []) {
      if (initial.sites[l.site_id]) initial.sites[l.site_id].enabled = l.enabled;
    }
  }

  let photos: { key: string; url: string }[] = [];
  let videoPreview = "";
  try {
    videoPreview = initial.video_url.startsWith("videos/") ? await viewUrl(initial.video_url) : initial.video_url;
    photos = await Promise.all(initial.images.map(async (key) => ({ key, url: await viewUrl(key) })));
  } catch (e) {
    return <p className="text-sm text-red-600">{(e as Error).message}</p>;
  }

  return (
    <ProductForm key={id ?? "new"} initial={initial} sites={sites.data ?? []}
      categories={categories.data ?? []} photos={photos} videoPreview={videoPreview} />
  );
}
