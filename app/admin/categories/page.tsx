import { Suspense } from "react";
import { Loading, PageHeader } from "@/components/page-header";
import { requireAdmin } from "@/lib/auth";
import { CategoryList } from "./category-forms";

export default function CategoriesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <CategoriesContent />
    </Suspense>
  );
}

async function CategoriesContent() {
  const supabase = await requireAdmin();
  const [categories, products] = await Promise.all([
    supabase.from("categories").select("id, name, slug, description").order("name"),
    supabase.from("products").select("category_id").limit(1000),
  ]);

  const error = categories.error ?? products.error;
  if (error) {
    return (
      <>
        <PageHeader title="Categories" subtitle="" />
        <p className="text-sm text-red-600">List load nahi hui: {error.message}</p>
      </>
    );
  }

  return (
    <CategoryList
      rows={(categories.data ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        description: c.description ?? "",
        products: (products.data ?? []).filter((p) => p.category_id === c.id).length,
      }))}
    />
  );
}
