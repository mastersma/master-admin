import { Suspense } from "react";
import { Loading, PageHeader } from "@/components/page-header";
import { requireAdmin } from "@/lib/auth";
import { AddCategoryForm, DeleteCategoryButton } from "./category-forms";

export default function CategoriesPage() {
  return (
    <>
      <PageHeader title="Categories" subtitle="Products ko groups me rakhne ke liye" />
      <Suspense fallback={<Loading />}>
        <CategoriesContent />
      </Suspense>
    </>
  );
}

async function CategoriesContent() {
  const supabase = await requireAdmin();
  const { data: categories, error } = await supabase
    .from("categories")
    .select("id, name, slug, description")
    .order("name");

  return (
    <>
      <AddCategoryForm />
      {error ? (
        <p className="mt-6 text-sm text-red-600">List load nahi hui: {error.message}</p>
      ) : !categories?.length ? (
        <p className="mt-6 text-sm text-stone-500">Abhi koi category nahi hai.</p>
      ) : (
        <ul className="card mt-6 divide-y divide-stone-100">
          {categories.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-4 px-5 py-4">
              <div className="min-w-0 break-words">
                <p className="font-semibold">{c.name}</p>
                <p className="text-sm text-stone-500">{c.slug}</p>
                {c.description && <p className="text-sm text-stone-500">{c.description}</p>}
              </div>
              <DeleteCategoryButton id={c.id} name={c.name} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
