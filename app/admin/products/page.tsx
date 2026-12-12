import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";

export default function ProductsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Products</h1>
      <Suspense fallback={<p className="mt-4 text-sm text-stone-500">Loading...</p>}>
        <ProductsContent />
      </Suspense>
    </main>
  );
}

async function ProductsContent() {
  const supabase = await requireAdmin();
  const [products, categories, links] = await Promise.all([
    supabase
      .from("products")
      .select("id, name, sku, price, stock_quantity, category_id", { count: "exact" })
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("categories").select("id, name"),
    supabase.from("product_sites").select("product_id, site_id").eq("enabled", true),
  ]);

  const error = products.error ?? categories.error ?? links.error;
  if (error) {
    return <p className="mt-4 text-sm text-red-600">List load nahi hui: {error.message}</p>;
  }
  if (!products.data?.length) {
    return (
      <p className="mt-4 text-sm text-stone-500">
        Abhi koi product nahi hai. Add karne ka form agle update me aayega.
      </p>
    );
  }

  const categoryName = new Map(categories.data?.map((c) => [c.id, c.name]));

  return (
    <>
      <p className="mt-2 text-sm text-stone-500">
        Total {products.count} (naye 100 tak dikhte hain)
      </p>
      <ul className="mt-3 divide-y divide-stone-200 rounded-lg border border-stone-200 bg-white">
        {products.data.map((p) => (
          <li key={p.id} className="px-4 py-3">
            <p className="font-medium">{p.name}</p>
            <p className="text-sm text-stone-500">
              ₹{p.price} · Stock {p.stock_quantity ?? 0} ·{" "}
              {categoryName.get(p.category_id) ?? "No category"}
              {p.sku ? ` · ${p.sku}` : ""}
            </p>
            <p className="text-sm text-stone-500">
              Stores:{" "}
              {links.data
                ?.filter((l) => l.product_id === p.id)
                .map((l) => l.site_id)
                .join(", ") || "koi nahi"}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
