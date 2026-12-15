import { Suspense } from "react";
import { Loading, PageHeader } from "@/components/page-header";
import { requireAdmin } from "@/lib/auth";
import { masterService } from "@/lib/supabase/service";
import { CategoryList } from "./category-forms";
import { StoreCategories, type StoreBlock } from "./store-categories";

export default function CategoriesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <CategoriesContent />
    </Suspense>
  );
}

async function CategoriesContent() {
  const supabase = await requireAdmin();
  const svc = masterService();
  const [categories, products, sites, storeCats, used] = await Promise.all([
    supabase.from("categories").select("id, name, slug, description").order("name"),
    supabase.from("products").select("category_id").limit(1000),
    supabase.from("sites").select("id, name").order("name"),
    svc.from("store_categories").select("site_id, store_category_id, name, slug").order("name"),
    svc.from("product_site_content").select("site_id, store_category_id").not("store_category_id", "is", null),
  ]);

  const error = categories.error ?? products.error ?? sites.error ?? storeCats.error ?? used.error;
  if (error) {
    return (
      <>
        <PageHeader title="Categories" subtitle="" />
        <p className="text-sm text-red-600">List load nahi hui: {error.message}</p>
      </>
    );
  }

  const stores: StoreBlock[] = (sites.data ?? []).map((site) => ({
    id: site.id,
    name: site.name,
    categories: (storeCats.data ?? [])
      .filter((c) => c.site_id === site.id)
      .map((c) => ({
        id: c.store_category_id,
        name: c.name,
        slug: c.slug,
        products: (used.data ?? []).filter((u) => u.site_id === site.id && u.store_category_id === c.store_category_id).length,
      })),
  }));

  return (
    <>
      <StoreCategories stores={stores} />
      <CategoryList
      rows={(categories.data ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        description: c.description ?? "",
        products: (products.data ?? []).filter((p) => p.category_id === c.id).length,
      }))}
    />
    </>
  );
}
