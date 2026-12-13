"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Loader2, RefreshCw, Search } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { pullStoreOrders } from "./actions";

export type OrderRow = {
  site_id: string; store_order_id: string; order_ref: string | null; status: string | null;
  total_amount: number | null; payment_method: string | null; customer_name: string | null;
  customer_email: string | null; customer_phone: string | null; shipping_address: unknown;
  items: unknown; tracking_number: string | null; courier_name: string | null;
  extra: Record<string, unknown>; store_created_at: string | null; pulled_at: string;
};

const inr = (n: number | null) => (n === null ? "—" : `₹${Number(n).toLocaleString("en-IN")}`);
const pill = "inline-flex max-w-full items-center truncate rounded-full border border-border px-2.5 py-0.5 text-xs font-normal";
const when = (v: string | null) =>
  v ? new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";

function statusClass(status: string | null) {
  const s = (status ?? "").toLowerCase();
  if (s === "delivered") return "bg-green-100 text-green-800";
  if (s.includes("cancel") || s.includes("rto") || s === "returned") return "bg-red-100 text-red-700";
  if (s === "shipped" || s.includes("transit")) return "bg-blue-100 text-blue-800";
  return "bg-amber-100 text-amber-800";
}

type Line = { name: string; qty: number; price: number | null; size: string };
function lines(items: unknown): Line[] {
  if (!Array.isArray(items)) return [];
  return items.map((raw) => {
    const i = (raw ?? {}) as Record<string, unknown>;
    const price = Number(i.price);
    return {
      name: String(i.name ?? i.product_name ?? i.title ?? "Item"),
      qty: Number(i.quantity ?? i.qty ?? 1) || 1,
      price: Number.isFinite(price) ? price : null,
      size: i.size ? String(i.size) : "",
    };
  });
}

function addressText(a: unknown) {
  if (!a) return "";
  if (typeof a === "string") return a;
  const o = a as Record<string, unknown>;
  return [o.name, o.address ?? o.address_line1 ?? o.line1, o.address_line2 ?? o.line2, o.city, o.state, o.pincode ?? o.zip ?? o.postal_code]
    .filter(Boolean).join(", ");
}

export function OrderList({
  rows, sites,
}: {
  rows: OrderRow[];
  sites: { id: string; name: string; connected: boolean }[];
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [site, setSite] = useState("");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState("");
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<string[]>([]);

  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const statuses = Array.from(new Set(rows.map((r) => r.status).filter(Boolean))) as string[];
  const q = search.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      (!site || r.site_id === site) &&
      (!status || r.status === status) &&
      (!q || [r.store_order_id, r.order_ref, r.customer_name, r.customer_phone, r.customer_email, r.tracking_number]
        .some((v) => (v ?? "").toLowerCase().includes(q)))
  );
  const lastPulled = rows.reduce((max, r) => (r.pulled_at > max ? r.pulled_at : max), "");

  async function refresh() {
    setBusy(true);
    setReport([]);
    const lines: string[] = [];
    for (const s of sites) {
      if (!s.connected) { lines.push(`${s.name}: connect nahi hai (Vercel env baaki)`); continue; }
      try {
        const res = await pullStoreOrders(s.id);
        lines.push(res.error ?? `${s.name}: ${res.count} orders aaye`);
      } catch {
        lines.push(`${s.name}: server se jawab nahi mila`);
      }
      setReport([...lines]);
    }
    setReport(lines);
    setBusy(false);
    router.refresh();
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader
          title="Orders"
          subtitle={`${shown.length} orders · sab stores ke · ${lastPulled ? `last refresh ${when(lastPulled)}` : "abhi refresh nahi hua"}`}
        />
        <button className="btn mb-6 w-full sm:w-auto" disabled={busy} onClick={refresh}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          {busy ? "Refreshing..." : "Refresh orders"}
        </button>
      </div>

      {!!report.length && (
        <div role="status" className="mb-4 space-y-1 rounded-lg border border-border bg-card p-3 text-sm">
          {report.map((l) => <p key={l}>{l}</p>)}
        </div>
      )}

      <div className="mb-4 flex flex-col gap-3 xl:flex-row xl:justify-between">
        <div className="relative w-full xl:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input className="input pl-9" placeholder="Search order, name, phone, tracking..." aria-label="Search orders"
            value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:w-96">
          <select className="input" aria-label="Store filter" value={site} onChange={(e) => setSite(e.target.value)}>
            <option value="">All Stores</option>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select className="input" aria-label="Status filter" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All Status</option>
            {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>

      {!shown.length ? (
        <p className="card p-10 text-center text-sm text-muted-foreground">
          {rows.length ? "Is search/filter me koi order nahi mila." : "Abhi koi order nahi hai. Upar Refresh orders dabaiye."}
        </p>
      ) : (
        <div className="card overflow-hidden">
          <div className="hidden grid-cols-12 gap-3 border-b border-border/60 bg-muted/40 px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground md:grid">
            <div className="col-span-3">Order</div>
            <div className="col-span-2">Store</div>
            <div className="col-span-3">Customer</div>
            <div className="col-span-1">Total</div>
            <div className="col-span-2">Status</div>
            <div className="col-span-1" />
          </div>
          <ul className="divide-y divide-border/60">
            {shown.map((r) => {
              const key = `${r.site_id}:${r.store_order_id}`;
              const items = lines(r.items);
              const isOpen = open === key;
              return (
                <li key={key} className="px-4 py-3">
                  <button type="button" onClick={() => setOpen(isOpen ? "" : key)}
                    className="grid w-full grid-cols-2 gap-3 text-left md:grid-cols-12 md:items-center">
                    <div className="min-w-0 md:col-span-3">
                      <p className="truncate text-sm font-semibold">#{r.order_ref ?? r.store_order_id.slice(0, 8)}</p>
                      <p className="text-xs text-muted-foreground">{when(r.store_created_at)}</p>
                    </div>
                    <div className="md:col-span-2"><span className={pill}>{siteName.get(r.site_id) ?? r.site_id}</span></div>
                    <div className="col-span-2 min-w-0 md:col-span-3">
                      <p className="truncate text-sm">{r.customer_name || "—"}</p>
                      <p className="text-xs text-muted-foreground">{r.customer_phone || ""}</p>
                    </div>
                    <div className="text-sm font-semibold md:col-span-1">{inr(r.total_amount)}</div>
                    <div className="md:col-span-2">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusClass(r.status)}`}>
                        {r.status ?? "—"}
                      </span>
                    </div>
                    <div className="hidden justify-end md:flex">
                      <ChevronDown className={`h-4 w-4 text-muted-foreground transition ${isOpen ? "rotate-180" : ""}`} />
                    </div>
                  </button>

                  {isOpen && (
                    <div className="mt-3 grid gap-3 rounded-lg border border-border/60 bg-muted/30 p-3 text-sm sm:grid-cols-2">
                      <div>
                        <p className="text-xs font-semibold uppercase text-muted-foreground">Items</p>
                        {items.length ? items.map((i, n) => (
                          <p key={n}>{i.qty} × {i.name}{i.size ? ` (${i.size})` : ""}{i.price !== null ? ` · ${inr(i.price)}` : ""}</p>
                        )) : <p className="text-muted-foreground">Item detail nahi mili</p>}
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase text-muted-foreground">Delivery</p>
                        <p>{addressText(r.shipping_address) || "—"}</p>
                        {r.customer_email && <p className="text-muted-foreground">{r.customer_email}</p>}
                        {(r.tracking_number || r.courier_name) && (
                          <p>Tracking: {[r.courier_name, r.tracking_number].filter(Boolean).join(" · ")}</p>
                        )}
                      </div>
                      <div className="sm:col-span-2">
                        <p className="text-xs font-semibold uppercase text-muted-foreground">Payment</p>
                        <p>
                          {[r.payment_method?.toUpperCase(), ...Object.entries(r.extra ?? {})
                            .filter(([k]) => k !== "order_number")
                            .map(([k, v]) => `${k.replaceAll("_", " ")}: ${String(v)}`)].filter(Boolean).join(" · ") || "—"}
                        </p>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
