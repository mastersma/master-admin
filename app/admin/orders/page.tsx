import { Suspense } from "react";
import { Loading, PageHeader } from "@/components/page-header";
import { requireAdmin } from "@/lib/auth";
import { storeConnected } from "@/lib/orders";
import { OrderList, type OrderRow } from "./order-list";

export default function OrdersPage() {
  return (
    <Suspense fallback={<Loading />}>
      <OrdersContent />
    </Suspense>
  );
}

async function OrdersContent() {
  const supabase = await requireAdmin();
  const [orders, sites] = await Promise.all([
    supabase
      .from("orders_mirror")
      .select("site_id, store_order_id, order_ref, status, total_amount, payment_method, customer_name, customer_email, customer_phone, shipping_address, items, tracking_number, courier_name, extra, store_created_at, pulled_at")
      .order("store_created_at", { ascending: false })
      .limit(300),
    supabase.from("sites").select("id, name, orders_start_at").order("name"),
  ]);

  const error = orders.error ?? sites.error;
  if (error) {
    return (
      <>
        <PageHeader title="Orders" subtitle="" />
        <p className="text-sm text-red-600">List load nahi hui: {error.message}</p>
      </>
    );
  }

  return (
    <OrderList
      rows={(orders.data ?? []) as OrderRow[]}
      sites={(sites.data ?? []).map((s) => ({ id: s.id, name: s.name, connected: storeConnected(s.id) }))}
    />
  );
}
