import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";
import { AddCategoryForm, DeleteCategoryButton } from "./category-forms";

export default function CategoriesPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Categories</h1>
      <Suspense fallback={<p className="mt-4 text-sm text-stone-500">Loading...</p>}>
        <CategoriesContent />
      </Suspense>
    </main>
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
        <ul className="mt-6 divide-y divide-stone-200 rounded-lg border border-stone-200 bg-white">
          {categories.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-4 px-4 py-3">
              <div>
                <p className="font-medium">{c.name}</p>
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
