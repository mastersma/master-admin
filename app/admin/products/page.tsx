import { Suspense } from "react";
import { Loading, PageHeader } from "@/components/page-header";
import { requireAdmin } from "@/lib/auth";
import { viewUrl } from "@/lib/r2";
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
  const [products, categories, sites, links] = await Promise.all([
    supabase
      .from("products")
      .select("id, name, sku, fabric, origin, colors, price, mrp, stock_quantity, low_stock_threshold, category_id, images")
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase.from("categories").select("id, name").order("name"),
    supabase.from("sites").select("id, name").order("name"),
    supabase.from("product_sites").select("product_id, site_id").eq("enabled", true),
  ]);

  const error = products.error ?? categories.error ?? sites.error ?? links.error;
  if (error) {
    return (
      <>
        <PageHeader title="Manage Products" subtitle="" />
        <p className="text-sm text-red-600">List load nahi hui: {error.message}</p>
      </>
    );
  }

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
      // Photo ka link na bane to bhi list dikhni chahiye
      image: p.images?.[0] ? await viewUrl(p.images[0]).catch(() => "") : "",
      sites: (links.data ?? []).filter((l) => l.product_id === p.id).map((l) => l.site_id),
    }))
  );

  return <ProductList rows={rows} categories={categories.data ?? []} sites={sites.data ?? []} />;
}
