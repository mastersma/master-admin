import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

async function signOut() {
  "use server";
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export default function AdminPage() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-stone-500">Loading...</p>}>
      <AdminContent />
    </Suspense>
  );
}

async function AdminContent() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <h1 className="text-xl font-semibold">Access denied</h1>
        <p className="mt-2 text-sm text-stone-600">
          Ye account admin list me nahi hai.
        </p>
        <form action={signOut} className="mt-6">
          <button className="rounded-md border border-stone-300 px-3 py-2 text-sm">
            Sign out
          </button>
        </form>
      </main>
    );
  }

  const { data: sites } = await supabase
    .from("sites")
    .select("id, name, domain, storage_type, is_active")
    .order("name");

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Master Admin</h1>
          <p className="text-sm text-stone-500">{user.email}</p>
        </div>
        <form action={signOut}>
          <button className="rounded-md border border-stone-300 px-3 py-2 text-sm">
            Sign out
          </button>
        </form>
      </div>

      <h2 className="mt-10 text-lg font-medium">Stores</h2>
      <ul className="mt-3 divide-y divide-stone-200 rounded-lg border border-stone-200 bg-white">
        {(sites ?? []).map((s) => (
          <li key={s.id} className="flex items-center justify-between px-4 py-3">
            <div>
              <p className="font-medium">{s.name}</p>
              <p className="text-sm text-stone-500">{s.domain}</p>
            </div>
            <span className="text-sm text-stone-500">
              {s.storage_type === "r2" ? "R2" : "Supabase"} ·{" "}
              {s.is_active ? "active" : "paused"}
            </span>
          </li>
        ))}
      </ul>
    </main>
  );
}
