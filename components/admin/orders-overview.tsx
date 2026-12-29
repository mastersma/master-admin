'use client';

import { useMemo, useState } from 'react';
import { Search, X, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatINR } from '@/lib/format';
import { siteOf } from '@/lib/store-context';
import { SupplierOrderControl, SupplierPendingQueue, SupplierQueue } from '@/components/admin/supplier-order-ui';
import CodPendingQueue from '@/components/admin/cod-pending-queue';
import SalesChart from '@/components/admin/sales-chart';
import ProfitSummary from '@/components/admin/profit-summary';
import { RtoControl, type RtoMap } from '@/components/admin/rto-received';
import { ReviewControl, reviewStateOf, type ReviewMap, type ReviewState } from '@/components/admin/review-tracking';

// Orders ka saral view: 1) kis store se order aaya, 2) aaj kya karna hai,
// 3) order list jisme har order ka "abhi kahan hai" aur "agla kaam" saaf dikhe.
// Ye sirf dikhata hai. Asli kaam (shipment, COD confirm, supplier order) purane
// panel ke wahi functions se hota hai, isliye store par koi naya risk nahi.

export type OverviewOrder = {
  id: string;
  items: any[];
  total_amount: number;
  status: string;
  payment_method?: string;
  cod_confirmed_at?: string | null;
  tracking_number?: string | null;
  advance_paid_at?: string | null;
  razorpay_payment_id?: string | null;
  customer_name?: string;
  customer_phone?: string;
  customer_email?: string;
  created_at?: string;
  supplier_order?: unknown;
  attribution?: { last?: { channel?: string; medium?: string } } | null;
};

export type StepKey = 'cod' | 'supplier' | 'ship' | 'transit' | 'payment' | 'done' | 'closed';

type Tone = 'amber' | 'red' | 'blue' | 'green' | 'slate';

export type Step = {
  key: StepKey;
  chip: string;
  tone: Tone;
  action: string | null;
  late: boolean;
  rank: number;
};

const DAY = 86_400_000;

function daysSince(iso?: string) {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? Math.floor((Date.now() - t) / DAY) : 0;
}

export function ago(iso?: string): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const mins = Math.max(0, Math.floor((Date.now() - t) / 60_000));
  if (mins < 60) return `${mins} min pehle`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} ghante pehle`;
  return `${Math.floor(hrs / 24)} din pehle`;
}

// Order ab kis step par hai aur agla kaam kya hai.
export function getStep(o: OverviewOrder): Step {
  const waitDays = daysSince(o.created_at);

  if (o.status === 'cancelled' || o.status === 'failed') {
    return { key: 'closed', chip: o.status === 'cancelled' ? 'Cancel ho gaya' : 'Fail ho gaya', tone: 'slate', action: null, late: false, rank: 7 };
  }
  if (o.status === 'delivered') {
    return { key: 'done', chip: 'Deliver ho gaya', tone: 'green', action: null, late: false, rank: 6 };
  }
  if (o.status === 'shipped' || o.tracking_number) {
    return { key: 'transit', chip: 'Raste me', tone: 'blue', action: 'Tracking dekhein', late: false, rank: 5 };
  }

  const isCod = o.payment_method === 'cod';
  const isPartial = o.payment_method === 'partial';
  const online = !isCod && !isPartial;

  // Online order jisme paisa abhi nahi aaya
  if (online && o.status === 'pending' && !o.razorpay_payment_id) {
    return { key: 'payment', chip: 'Online payment baaki', tone: 'slate', action: 'Dekhein', late: false, rank: 4 };
  }
  if (isPartial && !o.advance_paid_at) {
    return { key: 'payment', chip: 'Advance payment baaki', tone: 'slate', action: 'Dekhein', late: false, rank: 4 };
  }
  if (isCod && !o.cod_confirmed_at) {
    return { key: 'cod', chip: 'COD confirm baaki', tone: 'amber', action: 'COD confirm karein', late: false, rank: 1 };
  }
  if (!o.supplier_order) {
    return { key: 'supplier', chip: 'Supplier order baaki', tone: 'amber', action: 'Supplier order likhein', late: false, rank: 2 };
  }
  const late = waitDays >= 2;
  return {
    key: 'ship',
    chip: late ? `Ship baaki, ${waitDays} din se wait` : 'Ship baaki',
    tone: late ? 'red' : 'amber',
    action: 'Create Shipment',
    late,
    rank: late ? 0 : 3,
  };
}

const TONE_CLASS: Record<Tone, string> = {
  amber: 'bg-amber-100 text-amber-900',
  red: 'bg-red-100 text-red-800',
  blue: 'bg-sky-100 text-sky-800',
  green: 'bg-green-100 text-green-800',
  slate: 'bg-slate-200 text-slate-800',
};

const ROW_BORDER: Record<Tone, string> = {
  amber: 'border-l-amber-400',
  red: 'border-l-red-500',
  blue: 'border-l-sky-500',
  green: 'border-l-green-600',
  slate: 'border-l-slate-300',
};

// Har store ka apna rang, taaki ek nazar me pata chale
const STORE_STYLE: Record<string, { tag: string; card: string }> = {
  suti: { tag: 'bg-blue-600 text-white', card: 'border-blue-300 bg-blue-50' },
  misha: { tag: 'bg-orange-600 text-white', card: 'border-orange-300 bg-orange-50' },
  aruhi: { tag: 'bg-teal-700 text-white', card: 'border-teal-300 bg-teal-50' },
};
const FALLBACK_STYLE = { tag: 'bg-slate-600 text-white', card: 'border-border bg-card' };

function sourceTone(medium?: string) {
  switch (medium) {
    case 'cpc':
    case 'paid_social':
      return 'bg-amber-100 text-amber-800';
    case 'organic':
      return 'bg-green-100 text-green-800';
    case 'ai':
      return 'bg-violet-100 text-violet-800';
    case 'social':
      return 'bg-sky-100 text-sky-800';
    case 'email':
      return 'bg-teal-100 text-teal-800';
    default:
      return 'bg-slate-200 text-slate-800';
  }
}

function isToday(iso?: string) {
  if (!iso) return false;
  const d = new Date(iso);
  const n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
}

function isYesterday(iso?: string) {
  if (!iso) return false;
  const d = new Date(iso);
  const y = new Date();
  y.setDate(y.getDate() - 1);
  return d.getFullYear() === y.getFullYear() && d.getMonth() === y.getMonth() && d.getDate() === y.getDate();
}

const STEP_CARDS: { key: StepKey; title: string; hint: string }[] = [
  { key: 'cod', title: 'COD confirm karein', hint: 'Customer se haan lein' },
  { key: 'supplier', title: 'Supplier ko order dein', hint: 'Abhi order nahi kiya' },
  { key: 'ship', title: 'Ship karein', hint: 'Supplier order ho gaya' },
  { key: 'transit', title: 'Raaste me', hint: 'Tracking dekhein' },
];

const PAGE = 40;

type StoreLite = { id: string; name: string; connected: boolean };

export default function OrdersOverview({
  stores,
  allOrders,
  courierStatus = {},
  reviewMap = {},
  reviewSetupNeeded = false,
  renderReviewAction,
  orders,
  loading,
  storeFilter,
  setStoreFilter,
  paymentFilter,
  setPaymentFilter,
  searchQuery,
  setSearchQuery,
  onShip,
  onDetails,
  onShowFull,
  onReload,
  shippingId,
  rtoMap = {},
  rtoSetupNeeded,
}: {
  // Order id -> RTO parcel haath me kab mila
  rtoMap?: RtoMap;
  rtoSetupNeeded?: boolean;
  stores: StoreLite[];
  allOrders: OverviewOrder[];
  // Order id -> courier ka latest status (live tracking se), RTO pehchanne ke liye
  courierStatus?: Record<string, string>;
  // Review track: order id -> {WhatsApp bheja kab, review mila kab}
  reviewMap?: ReviewMap;
  reviewSetupNeeded?: boolean;
  renderReviewAction?: (orderId: string) => React.ReactNode;
  orders: OverviewOrder[];
  loading: boolean;
  storeFilter: string;
  setStoreFilter: (v: string) => void;
  paymentFilter: string;
  setPaymentFilter: (v: string) => void;
  searchQuery: string;
  setSearchQuery: (v: string) => void;
  onShip: (id: string) => void;
  onDetails: (id: string) => void;
  onShowFull: () => void;
  onReload: () => void;
  shippingId: string | null;
}) {
  const [stepFilter, setStepFilter] = useState<StepKey | 'all'>('all');
  const [limit, setLimit] = useState(PAGE);
  // "Aaj ke orders" card par click karne se sirf aaj ke orders dikhte hain
  const [todayOnly, setTodayOnly] = useState(false);
  // "RTO" tab: courier ne parcel wapas bhej diya (Return to Origin)
  const [rtoOnly, setRtoOnly] = useState(false);
  // "Supplier ko order ho gaya" tab: supplier ko order de diya, order abhi poora (delivered/cancel) nahi hua.
  const [supplierDone, setSupplierDone] = useState(false);
  const [rtoGot, setRtoGot] = useState(false);
  // Review tabs: delivered orders me review baaki / WhatsApp bheja / review mil gaya
  const [reviewTab, setReviewTab] = useState<ReviewState | null>(null);
  // Ek samay me sirf ek tab chalta hai: naya tab dabane par purana band ho jata hai, wahi dubara dabane par "Sab" par wapas.
  const resetTabs = () => {
    setStepFilter('all');
    setTodayOnly(false);
    setRtoOnly(false);
    setRtoGot(false);
    setSupplierDone(false);
    setReviewTab(null);
    setLimit(PAGE);
  };
  const pickTab = (apply: () => void, isActive: boolean) => {
    resetTabs();
    if (!isActive) apply();
  };
  const reviewCounts = useMemo(() => {
    const c: Record<ReviewState, number> = { pending: 0, sent: 0, received: 0 };
    for (const o of orders) if (o.status === 'delivered') c[reviewStateOf(reviewMap[o.id])] += 1;
    return c;
  }, [orders, reviewMap]);
  const isSupplierDone = (o: OverviewOrder) =>
    !!o.supplier_order && !['delivered', 'cancelled', 'failed'].includes(o.status);
  const supplierDoneCount = useMemo(() => orders.filter(isSupplierDone).length, [orders]); // eslint-disable-line react-hooks/exhaustive-deps
  const isRto = (o: OverviewOrder) =>
    o.status !== 'delivered' && o.status !== 'failed' && /\brto\b|^returned?\b/i.test(courierStatus[o.id] ?? '');
  // RTO tab me sirf wo jo abhi haath me nahi mile
  const rtoCount = useMemo(() => orders.filter((o) => isRto(o) && !rtoMap[o.id]).length, [orders, courierStatus, rtoMap]); // eslint-disable-line react-hooks/exhaustive-deps
  const rtoGotCount = orders.filter((o) => rtoMap[o.id]).length;

  const withStep = useMemo(() => orders.map((o) => ({ o, s: getStep(o) })), [orders]);

  const counts = useMemo(() => {
    const c: Record<StepKey, number> = { cod: 0, supplier: 0, ship: 0, transit: 0, payment: 0, done: 0, closed: 0 };
    for (const { s } of withStep) c[s.key] += 1;
    return c;
  }, [withStep]);
  const lateCount = withStep.filter(({ s }) => s.late).length;

  // Aaj / kal ki sale: sab stores milakar. Cancel aur fail hue orders ginti me nahi.
  const sale = useMemo(() => {
    const live = allOrders.filter((o) => o.status !== 'cancelled' && o.status !== 'failed');
    const sum = (list: OverviewOrder[]) => list.reduce((t, o) => t + (o.total_amount || 0), 0);
    const today = live.filter((o) => isToday(o.created_at));
    const kal = live.filter((o) => isYesterday(o.created_at));
    const cod = today.filter((o) => o.payment_method === 'cod');
    const paid = today.filter(
      (o) => o.payment_method !== 'cod' && o.payment_method !== 'partial' && getStep(o).key !== 'payment'
    );
    return {
      count: today.length,
      value: sum(today),
      codValue: sum(cod),
      codCount: cod.length,
      paidValue: sum(paid),
      paidCount: paid.length,
      kalCount: kal.length,
      kalValue: sum(kal),
    };
  }, [allOrders]);

  const rows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return withStep
      .filter(({ o, s }) => {
        if (stepFilter !== 'all' && s.key !== stepFilter) return false;
        if (rtoOnly && (!isRto(o) || rtoMap[o.id])) return false;
        if (rtoGot && !rtoMap[o.id]) return false;
        if (supplierDone && !isSupplierDone(o)) return false;
        if (reviewTab && !(o.status === 'delivered' && reviewStateOf(reviewMap[o.id]) === reviewTab)) return false;
        if (todayOnly && (!isToday(o.created_at) || o.status === 'cancelled' || o.status === 'failed')) return false;
        if (paymentFilter === 'cod' && o.payment_method !== 'cod') return false;
        if (paymentFilter === 'online' && (o.payment_method === 'cod' || o.payment_method === 'partial')) return false;
        if (!q) return true;
        return (
          o.id.toLowerCase().includes(q) ||
          (o.customer_name ?? '').toLowerCase().includes(q) ||
          (o.customer_phone ?? '').toLowerCase().includes(q) ||
          o.items.some((it: any) => (it.product_name ?? '').toLowerCase().includes(q))
        );
      })
      .sort((a, b) => Date.parse(b.o.created_at ?? '') - Date.parse(a.o.created_at ?? ''));
  }, [withStep, stepFilter, paymentFilter, searchQuery, todayOnly, rtoOnly, supplierDone, reviewTab, reviewMap, courierStatus, rtoGot, rtoMap]); // eslint-disable-line react-hooks/exhaustive-deps

  const chipBase = 'whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition';
  const chipOn = 'border-primary bg-primary text-primary-foreground';
  const chipOff = 'border-border bg-card text-foreground hover:bg-muted';

  return (
    <div className="grid min-w-0 grid-cols-1 gap-6">
      {/* Sabse upar: din-ba-din sale chart (sab stores) */}
      <SalesChart orders={allOrders} />

      {/* 0. Aaj ki sale */}
      <section className="grid min-w-0 grid-cols-1 gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold">Aaj ki sale (sab stores)</h2>
          <p className="text-xs text-muted-foreground">
            Kal: {sale.kalCount} orders · {formatINR(sale.kalValue)}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 @min-[760px]:grid-cols-4">
          <button
            type="button"
            aria-pressed={todayOnly}
            onClick={() => {
              const next = !todayOnly;
              resetTabs();
              if (next) setTodayOnly(true);
              if (next) {
                setTimeout(() => document.getElementById('orders-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
              }
            }}
            className={`rounded-xl border bg-card p-3 text-left transition hover:bg-muted sm:p-4 ${
              todayOnly ? 'border-primary ring-2 ring-primary' : 'border-border/60'
            }`}
          >
            <p className="text-xs text-muted-foreground">Aaj ke orders</p>
            <p className="mt-1 text-2xl font-bold">{sale.count}</p>
            <p className="text-[11px] text-muted-foreground">{todayOnly ? 'Wapas sab dikhane ke liye dubara dabayein' : 'Dekhne ke liye dabayein'}</p>
          </button>
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 sm:p-4">
            <p className="text-xs text-muted-foreground">Aaj ki total sale</p>
            <p className="mt-1 truncate text-2xl font-bold text-primary">{formatINR(sale.value)}</p>
          </div>
          <div className="rounded-xl border border-border/60 bg-card p-3 sm:p-4">
            <p className="text-xs text-muted-foreground">Prepaid, paisa aa gaya</p>
            <p className="mt-1 truncate text-2xl font-bold text-green-800">{formatINR(sale.paidValue)}</p>
            <p className="text-[11px] text-muted-foreground">{sale.paidCount} orders</p>
          </div>
          <div className="rounded-xl border border-border/60 bg-card p-3 sm:p-4">
            <p className="text-xs text-muted-foreground">COD, delivery par milega</p>
            <p className="mt-1 truncate text-2xl font-bold text-amber-900">{formatINR(sale.codValue)}</p>
            <p className="text-[11px] text-muted-foreground">{sale.codCount} orders</p>
          </div>
        </div>
      </section>

      {/* 1. Kis store se order aaya */}
      <section className="grid min-w-0 grid-cols-1 gap-2">
        <h2 className="text-sm font-semibold">1. Kis store se order aaya</h2>
        <div className="grid grid-cols-2 gap-2 sm:gap-3 @min-[560px]:grid-cols-3">
          {stores.map((st) => {
            const mine = allOrders.filter((o) => siteOf(o.id) === st.id);
            const today = mine.filter((o) => isToday(o.created_at)).length;
            const value = mine.reduce((sum, o) => sum + (o.total_amount || 0), 0);
            const style = STORE_STYLE[st.id] ?? FALLBACK_STYLE;
            const active = storeFilter === st.id;
            // Ginti wahi rules se jo neeche list me hain (Prepaid = COD/partial ke alawa)
            const cod = mine.filter((o) => o.payment_method === 'cod').length;
            const partial = mine.filter((o) => o.payment_method === 'partial').length;
            const prepaid = mine.length - cod - partial;
            const shipped = mine.filter((o) => getStep(o).key === 'transit').length;
            const delivered = mine.filter((o) => o.status === 'delivered').length;
            const cancelled = mine.filter((o) => o.status === 'cancelled').length;
            const mini: [string, number, string][] = [
              ['COD', cod, 'text-amber-900'],
              ['Prepaid', prepaid, 'text-green-800'],
              ...(partial > 0 ? ([['Partial', partial, 'text-violet-800']] as [string, number, string][]) : []),
              ['Shipped', shipped, 'text-sky-800'],
              ['Delivered', delivered, 'text-green-800'],
              ['Cancel', cancelled, 'text-red-800'],
            ];
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  setStoreFilter(active ? 'all' : st.id);
                  setLimit(PAGE);
                }}
                aria-pressed={active}
                className={`w-full min-w-0 rounded-xl border p-3 text-left transition sm:p-4 ${style.card} ${active ? 'ring-2 ring-primary' : 'hover:brightness-[0.98]'}`}
              >
                <p className="truncate text-sm font-semibold">{st.name}</p>
                {st.connected ? (
                  <>
                    <p className="mt-1 text-xl font-bold">{today} naye aaj</p>
                    <p className="text-xs text-muted-foreground">
                      {mine.length} orders · {formatINR(value)}
                    </p>
                    <div className="mt-3 grid grid-cols-2 gap-1.5 @min-[560px]:grid-cols-3">
                      {mini.map(([label, n, tone]) => (
                        <div key={label} className="rounded-md bg-white/70 px-2 py-1.5">
                          <p className={`text-base font-bold leading-none ${tone}`}>{n}</p>
                          <p className="mt-1 text-[10px] text-muted-foreground">{label}</p>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-amber-800">Connect baaki (Vercel env)</p>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Aaj kya karna hai */}
      <section className="grid min-w-0 grid-cols-1 gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold">2. Aaj kya karna hai</h2>
          {lateCount > 0 && (
            <p className="text-xs font-medium text-red-700">{lateCount} order me der ho rahi hai (2+ din)</p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 @min-[760px]:grid-cols-4">
          {STEP_CARDS.map((c) => {
            const active = stepFilter === c.key;
            return (
              <button
                key={c.key}
                type="button"
                onClick={() => {
                  pickTab(() => setStepFilter(c.key), active);
                }}
                aria-pressed={active}
                className={`rounded-xl border bg-card p-3 text-left transition sm:p-4 ${
                  active ? 'border-primary ring-1 ring-primary' : 'border-border/60 hover:bg-muted/50'
                }`}
              >
                <p className="text-xs font-medium">{c.title}</p>
                <p className="mt-1 text-2xl font-bold">{counts[c.key]}</p>
                <p className="text-xs text-muted-foreground">{c.hint}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Order price, invest, profit, RTO loss */}
      <ProfitSummary orders={orders as any} courierStatus={courierStatus} onOpen={onDetails} />

      {/* COD confirm baaki (pichhle 3 din), supplier section se pehle */}
      <CodPendingQueue orders={orders.filter((o) => getStep(o).key === 'cod') as any} onSaved={onReload} onOpen={onDetails} />

      {/* Supplier ko order karna baaki: pichhle 3 din ke bade card, purane chhoti list me */}
      <SupplierPendingQueue orders={orders.filter((o) => getStep(o).key === 'supplier') as any} onSaved={onReload} onOpen={onDetails} />

      {/* Supplier ko order ho gaya, ship baaki */}
      <SupplierQueue orders={orders as any} onOpen={onDetails} onSaved={onReload} courierStatus={courierStatus} />

      {/* Search + filters */}
      <section className="grid min-w-0 grid-cols-1 gap-3">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Order ID, naam ya product dhoondein"
            className="pl-9 pr-8"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Search saaf karein"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={`${chipBase} ${todayOnly ? chipOn : chipOff}`} onClick={() => pickTab(() => setTodayOnly(true), todayOnly)}>
            Aaj ke orders ({sale.count})
          </button>
          <button type="button" className={`${chipBase} ${stepFilter === 'all' && !todayOnly && !rtoOnly && !rtoGot && !supplierDone && !reviewTab ? chipOn : chipOff}`} onClick={resetTabs}>
            Sab orders
          </button>
          <button type="button" className={`${chipBase} ${stepFilter === 'transit' ? chipOn : chipOff}`} onClick={() => pickTab(() => setStepFilter('transit'), stepFilter === 'transit')}>
            Raaste me ({counts.transit})
          </button>
          <button type="button" className={`${chipBase} ${rtoOnly ? chipOn : chipOff}`} onClick={() => pickTab(() => setRtoOnly(true), rtoOnly)}>
            RTO, mila nahi ({rtoCount})
          </button>
          <button type="button" className={`${chipBase} ${rtoGot ? chipOn : chipOff}`} onClick={() => pickTab(() => setRtoGot(true), rtoGot)}>
            RTO mil gaya ({rtoGotCount})
          </button>
          <button type="button" className={`${chipBase} ${stepFilter === 'supplier' ? chipOn : chipOff}`} onClick={() => pickTab(() => setStepFilter('supplier'), stepFilter === 'supplier')}>
            Supplier order baaki ({counts.supplier})
          </button>
          <button type="button" className={`${chipBase} ${supplierDone ? chipOn : chipOff}`} onClick={() => pickTab(() => setSupplierDone(true), supplierDone)}>
            Supplier ko order ho gaya ({supplierDoneCount})
          </button>
          <button type="button" className={`${chipBase} ${stepFilter === 'payment' ? chipOn : chipOff}`} onClick={() => pickTab(() => setStepFilter('payment'), stepFilter === 'payment')}>
            Payment baaki ({counts.payment})
          </button>
          <button type="button" className={`${chipBase} ${stepFilter === 'done' ? chipOn : chipOff}`} onClick={() => pickTab(() => setStepFilter('done'), stepFilter === 'done')}>
            Deliver hue ({counts.done})
          </button>
          <button type="button" className={`${chipBase} ${reviewTab === 'pending' ? chipOn : chipOff}`} onClick={() => pickTab(() => setReviewTab('pending'), reviewTab === 'pending')}>
            Review baaki ({reviewCounts.pending})
          </button>
          <button type="button" className={`${chipBase} ${reviewTab === 'sent' ? chipOn : chipOff}`} onClick={() => pickTab(() => setReviewTab('sent'), reviewTab === 'sent')}>
            WhatsApp review bheja ({reviewCounts.sent})
          </button>
          <button type="button" className={`${chipBase} ${reviewTab === 'received' ? chipOn : chipOff}`} onClick={() => pickTab(() => setReviewTab('received'), reviewTab === 'received')}>
            Review mil gaya ({reviewCounts.received})
          </button>
          <span className="mx-1 hidden h-5 w-px shrink-0 bg-border sm:block" />
          <button type="button" className={`${chipBase} ${paymentFilter === 'all' ? chipOn : chipOff}`} onClick={() => setPaymentFilter('all')}>
            Sab payment
          </button>
          <button type="button" className={`${chipBase} ${paymentFilter === 'cod' ? chipOn : chipOff}`} onClick={() => setPaymentFilter(paymentFilter === 'cod' ? 'all' : 'cod')}>
            COD
          </button>
          <button type="button" className={`${chipBase} ${paymentFilter === 'online' ? chipOn : chipOff}`} onClick={() => setPaymentFilter(paymentFilter === 'online' ? 'all' : 'online')}>
            Prepaid
          </button>
        </div>
        {rtoSetupNeeded && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            &quot;Parcel mil gaya&quot; save karne ke liye Supabase me ek baar <b>supabase/order_rto_received.sql</b> chalana hai.
          </p>
        )}
        {reviewSetupNeeded && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            Review track chalu karne ke liye Supabase me ek baar <b>supabase/order_review_tracking.sql</b> chalana hai. Tab tak review ke mark save nahi honge.
          </p>
        )}
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
          <span>Rang ka matlab:</span>
          <span className="inline-flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> kaam baaki</span>
          <span className="inline-flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-red-500" /> der ho rahi hai</span>
          <span className="inline-flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-sky-500" /> raaste me</span>
          <span className="inline-flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-green-600" /> ho gaya</span>
        </p>
      </section>

      {/* 3. Order list */}
      <section id="orders-list" className="grid scroll-mt-4 gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">
            3. Orders ({rows.length}){loading && <Loader2 className="ml-2 inline h-3.5 w-3.5 animate-spin" />}
            {todayOnly && (
              <button
                type="button"
                onClick={() => setTodayOnly(false)}
                className="ml-3 inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-xs font-medium text-primary-foreground"
              >
                Sirf aaj ke orders <X className="h-3 w-3" />
              </button>
            )}
          </h2>
          <button type="button" onClick={onShowFull} className="text-xs font-medium text-primary underline-offset-4 hover:underline">
            Purani poori list kholein
          </button>
        </div>

        <div className="hidden grid-cols-[1.1fr_1.5fr_0.8fr_1.2fr_1.4fr] gap-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground @min-[900px]:grid">
          <span>Store / Order</span>
          <span>Customer / Product</span>
          <span>Amount</span>
          <span>Abhi kahan hai</span>
          <span>Agla kaam</span>
        </div>

        {rows.length === 0 ? (
          <div className="rounded-xl border border-border/60 bg-card p-8 text-center text-sm text-muted-foreground">
            {loading ? 'Orders load ho rahe hain…' : 'Is filter me koi order nahi hai.'}
          </div>
        ) : (
          rows.slice(0, limit).map(({ o, s }) => {
            const site = siteOf(o.id);
            const st = stores.find((x) => x.id === site);
            const style = STORE_STYLE[site] ?? FALLBACK_STYLE;
            const first = o.items[0]?.product_name ?? 'Product';
            const more = o.items.length > 1 ? ` +${o.items.length - 1} aur` : '';
            const img: string | undefined = o.items.find((it: any) => it?.image_url)?.image_url;
            const pay =
              o.payment_method === 'cod'
                ? { label: 'COD', cls: 'bg-amber-100 text-amber-900', sub: 'delivery par paisa' }
                : o.payment_method === 'partial'
                  ? { label: 'Partial', cls: 'bg-violet-100 text-violet-800', sub: 'advance + baaki' }
                  : s.key === 'payment'
                    ? { label: 'Prepaid', cls: 'bg-slate-200 text-slate-800', sub: 'paisa aana baaki' }
                    : { label: 'Prepaid', cls: 'bg-green-100 text-green-800', sub: 'paisa aa gaya' };
            const channel = o.attribution?.last?.channel;
            const isShip = s.key === 'ship';
            return (
              <div
                key={o.id}
                className={`grid gap-3 rounded-xl border border-l-4 border-border/60 bg-card p-3 @min-[900px]:grid-cols-[1.1fr_1.5fr_0.8fr_1.2fr_1.4fr] @min-[900px]:items-center @min-[900px]:px-4 ${ROW_BORDER[s.tone]}`}
              >
                <div className="min-w-0">
                  <span className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold ${style.tag}`}>
                    {st?.name ?? site}
                  </span>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    #{o.id.slice(0, 8).toUpperCase()} · {ago(o.created_at)}
                  </p>
                </div>

                <div className="flex min-w-0 items-start gap-3">
                  <div className="relative h-14 w-12 shrink-0">
                    {img ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={img}
                        alt={first}
                        loading="lazy"
                        decoding="async"
                        className="h-14 w-12 rounded-md border border-border/60 bg-muted object-cover"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.visibility = 'hidden';
                        }}
                      />
                    ) : (
                      <div className="h-14 w-12 rounded-md border border-border/60 bg-muted" />
                    )}
                    {o.items.length > 1 && (
                      <span className="absolute -right-1 -top-1 rounded-full bg-primary px-1.5 text-[10px] font-semibold leading-4 text-primary-foreground">
                        {o.items.length}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{o.customer_name || 'Customer'}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {first}
                      {more}
                    </p>
                    {channel && (
                      <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${sourceTone(o.attribution?.last?.medium)}`}>
                        Aaya: {channel}
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 @min-[900px]:contents">
                <div>
                  <p className="text-sm font-semibold">{formatINR(o.total_amount || 0)}</p>
                  <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${pay.cls}`}>{pay.label}</span>
                  <p className="text-[10px] text-muted-foreground">{pay.sub}</p>
                </div>

                <div className="min-w-0">
                  <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${TONE_CLASS[s.tone]}`}>{s.chip}</span>
                  <SupplierOrderControl
                    order={o as any}
                    onSaved={onReload}
                  />
                  {(isRto(o) || rtoMap[o.id]) && <RtoControl orderId={o.id} courier={courierStatus[o.id]} receivedAt={rtoMap[o.id]} />}
                  {o.status === 'delivered' && (
                    <ReviewControl orderId={o.id} row={reviewMap[o.id]} whatsapp={renderReviewAction?.(o.id)} />
                  )}
                </div>
                </div>

                <div className="flex items-stretch gap-2">
                  {s.action && (
                    <Button
                      size="sm"
                      className="h-auto min-h-10 flex-1 whitespace-normal py-2 text-xs leading-tight"
                      disabled={isShip && shippingId === o.id}
                      onClick={() => (isShip ? onShip(o.id) : onDetails(o.id))}
                    >
                      {s.action}
                    </Button>
                  )}
                  <Button size="sm" variant="outline" className="text-xs" onClick={() => onDetails(o.id)}>
                    Details
                  </Button>
                </div>
              </div>
            );
          })
        )}

        {rows.length > limit && (
          <Button variant="outline" onClick={() => setLimit((n) => n + PAGE)}>
            Aur dikhayein ({rows.length - limit} baaki)
          </Button>
        )}
      </section>
    </div>
  );
}
