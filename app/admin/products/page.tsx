import { Suspense } from "react";
import { Loading, PageHeader } from "@/components/page-header";
import { requireAdmin } from "@/lib/auth";
import { viewUrl } from "@/lib/r2";
import { masterService } from "@/lib/supabase/service";
import { ProductList, type Row } from "./product-list";

export default function ProductsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <ProductsContent />
    </Suspense>
  );
}

async function ProductsContent() {
  const supabase = await requireAdmin();
  const [products, categories, sites, links, vendors, sourcing] = await Promise.all([
    supabase
      .from("products")
      .select("id, name, sku, fabric, origin, colors, price, mrp, stock_quantity, low_stock_threshold, category_id, vendor_id, images")
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase.from("categories").select("id, name").order("name"),
    supabase.from("sites").select("id, name").order("name"),
    supabase.from("product_sites").select("product_id, site_id").eq("enabled", true),
    supabase.from("vendors").select("id, business_name").order("business_name"),
    supabase.from("product_sourcing").select("product_id, product_sources(name, whatsapp_number)"),
  ]);

  const error = products.error ?? categories.error ?? sites.error ?? links.error ?? vendors.error ?? sourcing.error;
  if (error) {
    return (
      <>
        <PageHeader title="Manage Products" subtitle="" />
        <p className="text-sm text-red-600">List load nahi hui: {error.message}</p>
      </>
    );
  }

  // Kaun sa product kis store me pahunch gaya (sirf server padhta hai)
  const syncRows = await masterService().from("sync_map").select("product_id, site_id, store_product_id, last_error");
  const syncOf = new Map(
    (syncRows.data ?? []).map((r) => [`${r.product_id}:${r.site_id}`, r.last_error || (r.store_product_id ? "" : "pending")])
  );

  // Har product ka har store me kaunsa category (store ki apni)
  const [contentRows, storeCatRows] = await Promise.all([
    masterService().from("product_site_content").select("product_id, site_id, store_category_id"),
    masterService().from("store_categories").select("site_id, store_category_id, name"),
  ]);
  const catName = new Map((storeCatRows.data ?? []).map((c) => [`${c.site_id}:${c.store_category_id}`, c.name]));
  const storeCatOf = new Map(
    (contentRows.data ?? []).map((r) => [`${r.product_id}:${r.site_id}`, catName.get(`${r.site_id}:${r.store_category_id}`) ?? ""])
  );

  const sourceOf = new Map(
    (sourcing.data ?? []).map((s) => {
      const src = Array.isArray(s.product_sources) ? s.product_sources[0] : s.product_sources;
      return [s.product_id, src ? [src.name, src.whatsapp_number].filter(Boolean).join(" · ") : ""];
    })
  );

  const rows: Row[] = await Promise.all(
    (products.data ?? []).map(async (p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku ?? "",
      fabric: p.fabric ?? "",
      origin: p.origin ?? "",
      colors: p.colors ?? [],
      price: Number(p.price),
      mrp: Number(p.mrp ?? 0),
      stock: p.stock_quantity ?? 0,
      lowStock: p.low_stock_threshold ?? 5,
      categoryId: p.category_id ?? "",
      vendorId: p.vendor_id ?? "",
      source: sourceOf.get(p.id) ?? "",
      // Photo ka link na bane to bhi list dikhni chahiye
      image: p.images?.[0] ? await viewUrl(p.images[0]).catch(() => "") : "",
      sites: (links.data ?? []).filter((l) => l.product_id === p.id).map((l) => l.site_id),
      storeCats: Object.fromEntries(
        (links.data ?? []).filter((l) => l.product_id === p.id).map((l) => [l.site_id, storeCatOf.get(`${p.id}:${l.site_id}`) ?? ""])
      ),
      // "" = store me pahunch gaya, "pending" = abhi bheja nahi, baaki = error ka karan
      sync: Object.fromEntries(
        (links.data ?? []).filter((l) => l.product_id === p.id).map((l) => [l.site_id, syncOf.get(`${p.id}:${l.site_id}`) ?? "pending"])
      ),
    }))
  );

  return <ProductList rows={rows} categories={categories.data ?? []}
    vendors={(vendors.data ?? []).map((v) => ({ id: v.id, name: v.business_name }))} sites={sites.data ?? []} />;
}
