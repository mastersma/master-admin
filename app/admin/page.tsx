import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { Loading, PageHeader } from "@/components/page-header";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "./actions";

export default function AdminPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) {
    return (
      <div className="card p-6">
        <h1 className="text-xl font-semibold">Access denied</h1>
        <p className="mt-2 text-sm text-stone-600">Ye account admin list me nahi hai.</p>
        <form action={signOut} className="mt-6">
          <button className="btn">Sign out</button>
        </form>
      </div>
    );
  }

  const count = (table: string, column: string) =>
    supabase.from(table).select(column, { count: "exact", head: true });

  const [sites, products, categories, orders] = await Promise.all([
    supabase.from("sites").select("id, name, domain, is_active").order("name"),
    count("products", "id"),
    count("categories", "id"),
    count("orders_mirror", "site_id"),
  ]);

  const stats: { label: string; value: number | string; icon: IconName; href?: string }[] = [
    { label: "Products", value: products.count ?? "-", icon: "box", href: "/admin/products" },
    { label: "Categories", value: categories.count ?? "-", icon: "tag", href: "/admin/categories" },
    { label: "Orders", value: orders.count ?? "-", icon: "bag", href: "/admin/orders" },
    { label: "Stores", value: sites.data?.length ?? "-", icon: "store" },
  ];

  return (
    <>
      <PageHeader title="Dashboard" subtitle={user.email ?? ""} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {stats.map((s) => {
          const body = (
            <>
              <span className="inline-flex rounded-xl bg-rose-50 p-2.5 text-rose-800">
                <Icon name={s.icon} />
              </span>
              <p className="mt-4 text-3xl font-bold tracking-tight">{s.value}</p>
              <p className="text-sm text-stone-500">{s.label}</p>
            </>
          );
          return s.href ? (
            <Link key={s.label} href={s.href} className="card p-4 transition hover:border-rose-300 sm:p-5">
              {body}
            </Link>
          ) : (
            <div key={s.label} className="card p-4 sm:p-5">
              {body}
            </div>
          );
        })}
      </div>

      <h2 className="mb-3 mt-8 text-lg font-semibold">Aapke stores</h2>
      {sites.error && <p className="text-sm text-red-600">Load nahi hua: {sites.error.message}</p>}
      <ul className="grid gap-3 md:grid-cols-3">
        {sites.data?.map((s) => (
          <li key={s.id} className="card p-5">
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 truncate font-semibold">{s.name}</p>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  s.is_active ? "bg-emerald-50 text-emerald-700" : "bg-stone-100 text-stone-500"
                }`}
              >
                {s.is_active ? "Active" : "Paused"}
              </span>
            </div>
            <a
              href={s.domain}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-block text-sm font-medium text-rose-800 hover:underline"
            >
              Website kholein →
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
