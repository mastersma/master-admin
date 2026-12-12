import { Suspense } from "react";
import Link from "next/link";
import { Loading, PageHeader } from "@/components/page-header";
import { requireAdmin } from "@/lib/auth";

export default function ProductsPage() {
  return (
    <>
      <PageHeader title="Products" subtitle="Master se bane products" />
      <Link href="/admin/products/new" className="btn mb-4 w-full sm:w-auto">
        + Naya product
      </Link>
      <Suspense fallback={<Loading />}>
        <ProductsContent />
      </Suspense>
    </>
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
      <p className="card p-8 text-center text-sm text-stone-500">
        Abhi koi product nahi hai.
      </p>
    );
  }

  const categoryName = new Map(categories.data?.map((c) => [c.id, c.name]));

  return (
    <>
      <p className="mt-2 text-sm text-stone-500">
        Total {products.count} (naye 100 tak dikhte hain)
      </p>
      <ul className="card mt-3 divide-y divide-stone-100">
        {products.data.map((p) => (
          <li key={p.id}>
            <Link href={`/admin/products/${p.id}`} className="block break-words px-5 py-4 hover:bg-stone-50">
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
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
