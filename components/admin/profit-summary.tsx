'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, IndianRupee, PiggyBank, ShoppingBag, TrendingDown, TrendingUp, Undo2 } from 'lucide-react';
import { DEFAULT_SHIPPING_COST, inr } from '@/lib/supplier-order';
import { siteOf, storeOf } from '@/lib/store-context';

// Sab orders ka paisa ek jagah: order price, invest, profit, profit % aur RTO loss.
// Sirf dikhata hai, kuch change nahi karta.
//  - Invest = cost price + shipping (120 + additional) + GST
//  - Profit = order price - invest
//  - RTO = parcel wapas aaya: sale nahi hui, shipping ka paisa loss. Maal wapas aata hai,
//    isliye cost price loss nahi, "atka hua" maana hai.
//  - Cancel / fail / refund hue orders ginti me nahi.

export type ProfitOrder = {
  id: string;
  items: { product_name?: string }[];
  total_amount?: number;
  gst_amount?: number | null;
  payment_method?: string;
  status: string;
  customer_name?: string;
  created_at?: string;
  delivery_status?: string | null;
  cost_price?: number | null;
  supplier_order?: { cost_price?: number | null; extra_shipping?: number | null } | null;
};

type Row = {
  o: ProfitOrder;
  kind: 'ok' | 'rto' | 'missing';
  sale: number;
  cost: number;
  ship: number;
  extra: number;
  gst: number;
  profit: number;
};

const RTO_RE = /\brto\b|^returned?\b/i;

function toRow(o: ProfitOrder, courier: string): Row | null {
  const rto = o.status !== 'delivered' && (RTO_RE.test(courier.trim()) || RTO_RE.test(String(o.delivery_status ?? '').trim()));
  if (!rto && ['cancelled', 'failed', 'refunded'].includes(o.status)) return null;

  const raw = o.supplier_order?.cost_price ?? o.cost_price;
  const hasCost = raw != null && Number.isFinite(Number(raw));
  const cost = hasCost ? Number(raw) : 0;
  const sale = Number(o.total_amount) || 0;
  const extra = Number(o.supplier_order?.extra_shipping) || 0;
  const ship = DEFAULT_SHIPPING_COST + extra;
  const gst = Number(o.gst_amount) || 0;

  if (rto) return { o, kind: 'rto', sale, cost, ship, extra, gst: 0, profit: -ship };
  if (!hasCost) return { o, kind: 'missing', sale, cost: 0, ship, extra, gst, profit: 0 };
  return { o, kind: 'ok', sale, cost, ship, extra, gst, profit: sale - cost - ship - gst };
}

export function summarise(rows: Row[]) {
  const t = {
    orders: 0, sale: 0, cost: 0, ship: 0, extra: 0, gst: 0, profit: 0,
    deliveredProfit: 0, deliveredCount: 0,
    rtoCount: 0, rtoLoss: 0, rtoStock: 0,
    missingCount: 0, missingSale: 0,
  };
  for (const r of rows) {
    if (r.kind === 'rto') {
      t.rtoCount += 1;
      t.rtoLoss += r.ship;
      t.rtoStock += r.cost;
    } else if (r.kind === 'missing') {
      t.missingCount += 1;
      t.missingSale += r.sale;
    } else {
      t.orders += 1;
      t.sale += r.sale;
      t.cost += r.cost;
      t.ship += r.ship;
      t.extra += r.extra;
      t.gst += r.gst;
      t.profit += r.profit;
      if (r.o.status === 'delivered') {
        t.deliveredProfit += r.profit;
        t.deliveredCount += 1;
      }
    }
  }
  const orderInvest = t.cost + t.ship + t.gst;
  const net = t.profit - t.rtoLoss;
  // % un paiso par jinka hisab net profit me hai (RTO ka atka maal isme nahi)
  const base = orderInvest + t.rtoLoss;
  return {
    ...t,
    orderInvest,
    invest: orderInvest + t.rtoLoss + t.rtoStock,
    net,
    roi: base > 0 ? (net / base) * 100 : 0,
    margin: t.sale > 0 ? (net / t.sale) * 100 : 0,
    totalCount: t.orders + t.missingCount,
    totalSale: t.sale + t.missingSale,
  };
}

const pct = (n: number) => `${n.toFixed(1)}%`;
const money = (n: number) => (n < 0 ? 'text-red-700' : 'text-emerald-700');

function Tile({ icon, label, value, children, tone }: { icon: React.ReactNode; label: string; value: string; children?: React.ReactNode; tone: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-border/60 bg-card p-3 shadow-sm sm:p-4">
      <div className="flex items-center gap-1.5 sm:gap-2">
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg sm:h-8 sm:w-8 sm:rounded-xl ${tone}`}>{icon}</span>
        <p className="min-w-0 text-[11px] font-medium leading-tight text-muted-foreground sm:text-xs">{label}</p>
      </div>
      <p className="mt-2 truncate text-xl font-bold tracking-tight tabular-nums sm:mt-3 sm:text-2xl">{value}</p>
      <div className="mt-1 space-y-1 text-[10px] text-muted-foreground sm:space-y-0.5 sm:text-[11px]">{children}</div>
    </div>
  );
}

const Line = ({ label, value }: { label: string; value: string }) => (
  <p className="flex items-start justify-between gap-1.5">
    <span className="min-w-0 leading-tight">{label}</span>
    <span className="shrink-0 font-medium tabular-nums text-foreground">{value}</span>
  </p>
);

export default function ProfitSummary({
  orders,
  courierStatus = {},
  onOpen,
}: {
  orders: ProfitOrder[];
  courierStatus?: Record<string, string>;
  onOpen: (orderId: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const rows = useMemo(
    () =>
      orders
        .map((o) => toRow(o, courierStatus[o.id] ?? ''))
        .filter((r): r is Row => r !== null)
        .sort((a, b) => String(b.o.created_at).localeCompare(String(a.o.created_at))),
    [orders, courierStatus]
  );
  const t = useMemo(() => summarise(rows), [rows]);
  const perStore = useMemo(() => {
    const groups = new Map<string, Row[]>();
    for (const r of rows) groups.set(siteOf(r.o.id), [...(groups.get(siteOf(r.o.id)) ?? []), r]);
    return [...groups.values()]
      .map((g) => ({ name: storeOf(g[0].o.id).name || 'Store', ...summarise(g) }))
      .sort((a, b) => b.net - a.net);
  }, [rows]);

  if (rows.length === 0) return null;
  const counted = rows.filter((r) => r.kind !== 'missing');
  const loss = t.net < 0;

  // Order price ka paisa kahan gaya
  const parts = [
    { label: 'Cost price', value: t.cost, color: 'bg-amber-400' },
    { label: 'Shipping', value: t.ship, color: 'bg-sky-500' },
    { label: 'GST', value: t.gst, color: 'bg-violet-500' },
    { label: 'Profit', value: Math.max(t.profit, 0), color: 'bg-emerald-500' },
  ];
  const partsTotal = parts.reduce((s, p) => s + p.value, 0);

  return (
    <section className="min-w-0 overflow-hidden rounded-3xl border border-primary/20 bg-gradient-to-br from-accent/50 via-background to-background shadow-md">
      {/* Hero: net profit */}
      <div className="relative overflow-hidden bg-gradient-to-br from-rose-900 via-rose-800 to-rose-700 p-5 text-white sm:p-6">
        <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-secondary/25 blur-2xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-serif text-lg font-bold sm:text-xl">Paisa aur Profit</h2>
            <p className="text-[11px] text-white/70">
              {perStore.length === 1 ? perStore[0].name : 'Sab stores'} · ab tak ke sab orders
            </p>
            <p className="mt-4 text-xs uppercase tracking-widest text-white/70">{loss ? 'Net loss' : 'Net profit'}</p>
            <p className={`text-4xl font-bold tracking-tight tabular-nums sm:text-5xl ${loss ? 'text-red-200' : 'text-amber-200'}`}>{inr(t.net)}</p>
            {t.rtoCount > 0 && (
              <p className="mt-1 text-[11px] text-white/70">
                Profit {inr(t.profit)} − RTO loss {inr(t.rtoLoss)}
              </p>
            )}
          </div>
          <div className="flex gap-3">
            {[
              { label: 'Profit %', hint: 'lagaye paise par', value: t.roi },
              { label: 'Margin', hint: 'order price par', value: t.margin },
            ].map((x) => (
              <div key={x.label} className="min-w-28 rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-center backdrop-blur">
                <p className="text-[11px] text-white/70">{x.label}</p>
                <p className="mt-1 flex items-center justify-center gap-1 text-2xl font-bold tabular-nums">
                  {x.value < 0 ? <TrendingDown className="h-4 w-4" /> : <TrendingUp className="h-4 w-4" />}
                  {pct(x.value)}
                </p>
                <p className="text-[10px] text-white/60">{x.hint}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 p-3 sm:p-5">
        <div className="grid grid-cols-2 gap-2 sm:gap-3 @min-[980px]:grid-cols-4">
          <Tile icon={<ShoppingBag className="h-4 w-4" />} tone="bg-rose-100 text-rose-800" label="Total order price" value={inr(t.totalSale)}>
            <Line label={`Hisab wale (${t.orders})`} value={inr(t.sale)} />
            {t.missingCount > 0 && <Line label={`Cost baaki (${t.missingCount})`} value={inr(t.missingSale)} />}
          </Tile>
          <Tile icon={<IndianRupee className="h-4 w-4" />} tone="bg-amber-100 text-amber-800" label="Ab tak invest" value={inr(t.invest)}>
            <Line label="Cost price" value={inr(t.cost)} />
            <Line label="Shipping" value={inr(t.ship - t.extra)} />
            {t.extra > 0 && <Line label="Additional shipping" value={inr(t.extra)} />}
            <Line label="GST" value={inr(t.gst)} />
            {t.rtoCount > 0 && <Line label="RTO (maal + shipping)" value={inr(t.rtoStock + t.rtoLoss)} />}
          </Tile>
          <Tile icon={<PiggyBank className="h-4 w-4" />} tone="bg-emerald-100 text-emerald-800" label="Orders ka profit" value={inr(t.profit)}>
            <Line label={`Pakka, deliver hua (${t.deliveredCount})`} value={inr(t.deliveredProfit)} />
            <Line label={`Aana baaki (${t.orders - t.deliveredCount})`} value={inr(t.profit - t.deliveredProfit)} />
          </Tile>
          <Tile icon={<Undo2 className="h-4 w-4" />} tone="bg-red-100 text-red-700" label="RTO loss" value={inr(t.rtoCount ? -t.rtoLoss : 0)}>
            <Line label="RTO orders" value={String(t.rtoCount)} />
            {t.rtoStock > 0 && <Line label="Wapas maal me atka" value={inr(t.rtoStock)} />}
            {t.rtoCount === 0 && <p>Abhi koi RTO nahi</p>}
          </Tile>
        </div>

        {partsTotal > 0 && (
          <div className="rounded-2xl border border-border/60 bg-card p-4">
            <p className="text-xs font-semibold">Order ka paisa kahan gaya ({inr(t.sale)})</p>
            <div className="mt-2 flex h-4 overflow-hidden rounded-full bg-muted">
              {parts.map((p) => (
                <div key={p.label} className={p.color} style={{ width: `${(p.value / partsTotal) * 100}%` }} title={`${p.label}: ${inr(p.value)}`} />
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[11px]">
              {parts.map((p) => (
                <span key={p.label} className="inline-flex items-center gap-1.5">
                  <i className={`h-2.5 w-2.5 rounded-sm ${p.color}`} />
                  <span className="text-muted-foreground">{p.label}</span>
                  <b className="tabular-nums">{inr(p.value)}</b>
                </span>
              ))}
            </div>
          </div>
        )}

        {perStore.length > 1 && (
          <div className="overflow-x-auto rounded-2xl border border-border/60 bg-card">
            <table className="w-full min-w-[560px] text-xs">
              <thead className="bg-muted/60 text-[10px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  {['Store', 'Order price', 'Invest', 'RTO loss', 'Net profit', 'Profit %'].map((h, i) => (
                    <th key={h} className={`px-4 py-2 font-semibold ${i ? 'text-right' : 'text-left'}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {perStore.map((s) => (
                  <tr key={s.name} className="border-t border-border/60">
                    <td className="px-4 py-2.5 font-semibold">{s.name}</td>
                    <td className="px-4 py-2.5 text-right">{inr(s.totalSale)}</td>
                    <td className="px-4 py-2.5 text-right">{inr(s.invest)}</td>
                    <td className="px-4 py-2.5 text-right text-red-700">{s.rtoCount ? inr(-s.rtoLoss) : '—'}</td>
                    <td className={`px-4 py-2.5 text-right font-bold ${money(s.net)}`}>{inr(s.net)}</td>
                    <td className={`px-4 py-2.5 text-right font-semibold ${money(s.roi)}`}>{pct(s.roi)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {t.missingCount > 0 && (
          <p className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {t.missingCount} order me cost price nahi dala hai, isliye wo invest aur profit me nahi gine gaye. Supplier form me cost price daalte hi jud jayenge.
          </p>
        )}

        {counted.length > 0 && (
          <div className="rounded-2xl border border-border/60 bg-card">
            <button type="button" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)} className="flex w-full items-center justify-between px-4 py-3 text-xs font-semibold text-primary">
              Har order ka hisab ({counted.length})
              <ChevronDown className={`h-4 w-4 transition ${showAll ? 'rotate-180' : ''}`} />
            </button>
            {showAll && (
              <div className="max-h-96 overflow-auto border-t border-border/60">
                <table className="w-full min-w-[680px] text-xs">
                  <thead className="sticky top-0 bg-muted text-[10px] uppercase tracking-wider text-muted-foreground">
                    <tr>
                      {['Order', 'Price', 'Cost', 'Shipping', 'GST', 'Profit / Loss', 'Profit %'].map((h, i) => (
                        <th key={h} className={`px-3 py-2 font-semibold ${i ? 'text-right' : 'text-left'}`}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {counted.map((r) => {
                      const rto = r.kind === 'rto';
                      const base = rto ? r.ship : r.cost + r.ship + r.gst;
                      return (
                        <tr key={r.o.id} className={`border-t border-border/60 ${rto ? 'bg-red-50' : ''}`}>
                          <td className="max-w-[16rem] px-3 py-2">
                            <button type="button" onClick={() => onOpen(r.o.id)} className="block max-w-full truncate text-left font-medium hover:underline">
                              {r.o.items[0]?.product_name || 'Product'}
                            </button>
                            <span className="text-[10px] text-muted-foreground">
                              {storeOf(r.o.id).name} · {r.o.customer_name || 'Guest'} · #{r.o.id.slice(0, 8).toUpperCase()}
                              {rto && <b className="ml-1 text-red-700">RTO</b>}
                            </span>
                          </td>
                          <td className={`px-3 py-2 text-right ${rto ? 'text-muted-foreground line-through' : ''}`}>{inr(r.sale)}</td>
                          <td className="px-3 py-2 text-right">{inr(r.cost)}</td>
                          <td className="px-3 py-2 text-right">
                            {inr(r.ship)}
                            {r.extra > 0 && <span className="block text-[10px] text-muted-foreground">+{inr(r.extra)} extra</span>}
                          </td>
                          <td className="px-3 py-2 text-right">{inr(r.gst)}</td>
                          <td className={`px-3 py-2 text-right font-bold ${money(r.profit)}`}>{inr(r.profit)}</td>
                          <td className={`px-3 py-2 text-right ${money(r.profit)}`}>{base > 0 ? pct((r.profit / base) * 100) : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <p className="text-[10px] leading-relaxed text-muted-foreground">
          Hisab: invest = cost price + shipping (har order ₹{DEFAULT_SHIPPING_COST}, upar se jo additional dala ho) + GST. RTO me sirf shipping loss maana hai, maal wapas aata hai. Cancel, fail aur refund hue orders ginti me nahi.
        </p>
      </div>
    </section>
  );
}
