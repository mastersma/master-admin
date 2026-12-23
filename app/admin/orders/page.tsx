import { Suspense } from "react";
import { Toaster } from "sonner";
import OrdersPanel from "@/components/admin/orders-panel";
import OrdersViewToggle from "@/components/admin/orders-view-toggle";
import StoreUptime from "@/components/admin/store-uptime";
import { Loading, PageHeader } from "@/components/page-header";
import { requireAdmin } from "@/lib/auth";
import { adminSecret } from "@/lib/store-server";

export default function OrdersPage() {
  return (
    <Suspense fallback={<Loading />}>
      <OrdersContent />
    </Suspense>
  );
}

async function OrdersContent() {
  const supabase = await requireAdmin();
  const { data, error } = await supabase.from("sites").select("id, name, domain").order("name");
  return (
    <>
      <PageHeader title="Orders" subtitle="Sab stores ke orders ek jagah" action={<OrdersViewToggle />} />
      {!error && (
        <Suspense fallback={null}>
          <StoreUptime supabase={supabase} sites={data ?? []} />
        </Suspense>
      )}
      {error ? (
        <p className="text-sm text-red-600">Load nahi hua: {error.message}</p>
      ) : (
        <Suspense fallback={<Loading />}>
          <OrdersPanel
            stores={(data ?? []).map((s) => ({
              id: s.id,
              name: s.name,
              domain: String(s.domain).replace(/\/+$/, ""),
              connected: !!adminSecret(s.id),
            }))}
          />
        </Suspense>
      )}
      <Toaster richColors position="top-center" />
    </>
  );
}
