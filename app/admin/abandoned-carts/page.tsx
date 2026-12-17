import { Suspense } from "react";
import { Toaster } from "sonner";
import AbandonedCartsPanel from "@/components/admin/abandoned-carts-panel";
import { Loading, PageHeader } from "@/components/page-header";
import { requireAdmin } from "@/lib/auth";
import { adminSecret } from "@/lib/store-server";

export default function AbandonedCartsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <AbandonedCartsContent />
    </Suspense>
  );
}

async function AbandonedCartsContent() {
  const supabase = await requireAdmin();
  const { data, error } = await supabase.from("sites").select("id, name, domain").order("name");
  return (
    <>
      <PageHeader title="Abandoned Carts" subtitle="Sab stores ke chhode hue carts ek jagah" />
      {error ? (
        <p className="text-sm text-red-600">Load nahi hua: {error.message}</p>
      ) : (
        <AbandonedCartsPanel
          stores={(data ?? []).map((s) => ({
            id: s.id,
            name: s.name,
            domain: String(s.domain).replace(/\/+$/, ""),
            connected: !!adminSecret(s.id),
          }))}
        />
      )}
      <Toaster richColors position="top-center" />
    </>
  );
}
