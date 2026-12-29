/* eslint-disable @typescript-eslint/no-explicit-any */
'use client';

import { useEffect, useState } from 'react';
import { Car, CheckCircle2, Loader2, MapPin, PackageCheck, RefreshCw, RotateCcw, Truck, Warehouse } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { storeApi } from '@/lib/store-context';
import { rtoState } from '@/lib/rto';

// ── Live tracking data (Delhivery, store ki /orders/:id/tracking API se) ──
interface Scan {
  status: string;
  location?: string;
  dateTime?: string;
  instructions?: string;
}
interface Parcel {
  key: string;
  label: string;
  waybill?: string;
  courier?: string;
  items: any[];
  tracked: boolean;
  currentStatus?: string;
  currentLocation?: string;
  expectedDeliveryDate?: string;
  scans: Scan[];
  error?: string;
}
interface TrackState {
  loading: boolean;
  loaded: boolean;
  parcels: Parcel[];
  international: boolean;
  remaining: number;
}

const EMPTY: TrackState = { loading: false, loaded: false, parcels: [], international: false, remaining: 0 };
const CACHE = new Map<string, TrackState>();
const INFLIGHT = new Map<string, Promise<void>>();
const LISTENERS = new Map<string, Set<() => void>>();
let QUEUE: Promise<void> = Promise.resolve();

function emit(id: string) {
  LISTENERS.get(id)?.forEach((fn) => fn());
}

function normalize(t: any, order: { tracking_number?: string | null; items: any[] }): TrackState {
  if (!t || typeof t !== 'object') return { ...EMPTY, loaded: true };
  if (t.international) return { ...EMPTY, loaded: true, international: true };
  const toParcel = (s: any, i: number, total: number, fallbackItems: any[]): Parcel => ({
    key: String(s?.id ?? i),
    label: total > 1 || s?.is_partial ? `Parcel ${s?.shipment_no ?? i + 1}` : 'Parcel',
    waybill: s?.waybill ?? order.tracking_number ?? undefined,
    courier: s?.courier_name ?? s?.courier ?? undefined,
    items: Array.isArray(s?.items) && s.items.length ? s.items : fallbackItems,
    tracked: !!s?.tracked,
    currentStatus: s?.currentStatus,
    currentLocation: s?.currentLocation,
    expectedDeliveryDate: s?.expectedDeliveryDate,
    scans: Array.isArray(s?.scans) ? s.scans : [],
    error: s?.error,
  });
  const list: any[] = Array.isArray(t.shipments) && t.shipments.length > 0 ? t.shipments : [t];
  return {
    loading: false,
    loaded: true,
    international: false,
    remaining: Array.isArray(t.remainingItems) ? t.remainingItems.length : 0,
    parcels: list.map((s, i) => toParcel(s, i, list.length, list.length === 1 ? order.items : [])),
  };
}

function loadTracking(orderId: string, order: { tracking_number?: string | null; items: any[] }, force = false) {
  if (INFLIGHT.has(orderId)) return INFLIGHT.get(orderId)!;
  if (!force && CACHE.get(orderId)?.loaded) return Promise.resolve();
  CACHE.set(orderId, { ...(CACHE.get(orderId) ?? EMPTY), loading: true });
  emit(orderId);
  // Ek ke baad ek (courier API par ek saath bohot calls na jayein)
  const p = (QUEUE = QUEUE.then(async () => {
    try {
      const res = await fetch(storeApi(orderId, `/orders/${orderId}/tracking`), { cache: 'no-store' });
      const body = await res.json().catch(() => null);
      CACHE.set(orderId, normalize(body, order));
    } catch {
      CACHE.set(orderId, { ...EMPTY, loaded: true });
    } finally {
      INFLIGHT.delete(orderId);
      emit(orderId);
    }
  }));
  INFLIGHT.set(orderId, p);
  return p;
}

function useTracking(orderId: string, order: { tracking_number?: string | null; items: any[] }, enabled: boolean) {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const fn = () => bump((n) => n + 1);
    if (!LISTENERS.has(orderId)) LISTENERS.set(orderId, new Set());
    LISTENERS.get(orderId)!.add(fn);
    loadTracking(orderId, order);
    return () => {
      LISTENERS.get(orderId)?.delete(fn);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId, enabled]);
  return {
    state: CACHE.get(orderId) ?? EMPTY,
    refresh: () => loadTracking(orderId, order, true),
  };
}

// ── Status -> kaunsa step (0..4) ──
type Mode = 'forward' | 'rto' | 'pending';
const FORWARD_STEPS = [
  { label: 'Order', Icon: PackageCheck },
  { label: 'Shipped', Icon: Warehouse },
  { label: 'Raaste me', Icon: Truck },
  { label: 'Out for delivery', Icon: MapPin },
  { label: 'Delivered', Icon: CheckCircle2 },
] as const;
// RTO: parcel wapas seller ke paas aa raha hai
const RTO_STEPS = [
  { label: 'Shipped', Icon: Warehouse },
  { label: 'RTO shuru', Icon: RotateCcw },
  { label: 'Wapas raaste me', Icon: Truck },
  { label: 'Origin ke paas', Icon: MapPin },
  { label: 'Wapas aa gaya', Icon: CheckCircle2 },
] as const;
// Ship se pehle: customer ka order -> supplier ko order -> ship baaki
const PENDING_STEPS = [
  { label: 'Customer order', Icon: PackageCheck },
  { label: 'Supplier ko order', Icon: Warehouse },
  { label: 'Ship', Icon: Truck },
  { label: 'Raaste me', Icon: MapPin },
  { label: 'Delivered', Icon: CheckCircle2 },
] as const;
const stepsOf = (mode: Mode) => (mode === 'rto' ? RTO_STEPS : mode === 'pending' ? PENDING_STEPS : FORWARD_STEPS);

const textOf = (s?: Scan | string) => (typeof s === 'string' ? s : `${s?.status ?? ''} ${s?.instructions ?? ''}`).toLowerCase();

function stepOfText(t: string): number {
  if (/\bdelivered\b/.test(t) && !/(not|un|attempt)\s*delivered|delivery attempted|undelivered/.test(t)) return 4;
  if (/out for delivery|\bofd\b|dispatched for delivery|^\s*dispatched\b|\bdispatched\b/.test(t)) return 3;
  if (/in transit|reached|arrived|departed|\bhub\b|received at|forwarded|bagged|connected|despatched|destination|facility|in-transit/.test(t)) return 2;
  if (/manifest|picked|pickup|pick up|shipped|created|booked/.test(t)) return 1;
  return 1;
}

// RTO text se step. Sirf wahi text ginte hain jisme rto / return likha ho (aage ka "delivered" nahi).
function rtoStepOfText(t: string): number {
  if (!/\brto\b|return/.test(t)) return 0;
  if (/delivered|received at (origin|seller|warehouse)|returned to (origin|seller|warehouse)|rto-?\s*delivered/.test(t) && !/undelivered|not delivered/.test(t)) return 4;
  if (/out for delivery|\bofd\b|dispatched/.test(t)) return 3;
  if (/in transit|reached|arrived|departed|\bhub\b|forwarded|bagged|connected|despatched|facility|origin/.test(t)) return 2;
  return 1;
}

function parcelStep(p: Parcel, mode: Mode = 'forward', returned = false): number {
  if (mode === 'rto') {
    if (returned || rtoState(p) === 'arrived') return 4;
    let step = 1;
    const cur = rtoStepOfText(textOf(p.currentStatus));
    step = Math.max(step, cur);
    for (const sc of p.scans) step = Math.max(step, rtoStepOfText(textOf(sc)));
    return step;
  }
  if (returned) return 4; // delivered card: poora ho chuka
  if (!p.tracked) return 1;
  let step = stepOfText(textOf(p.currentStatus));
  for (const s of p.scans) step = Math.max(step, stepOfText(textOf(s)));
  return step;
}

function parcelPercent(p: Parcel, mode: Mode = 'forward', returned = false): number {
  const step = parcelStep(p, mode, returned);
  if (mode === 'rto') return step === 4 ? 100 : step * 25 + (step === 2 ? 8 : 0);
  let pct = step * 25;
  if (step === 2) pct += Math.min(p.scans.length, 10) * 2; // raaste me jitne zyada scan, utna aage
  if (step === 1) pct += p.tracked ? 5 : 0;
  return Math.min(pct, 100);
}

function scanTime(s: Scan): number {
  const t = s.dateTime ? Date.parse(s.dateTime) : NaN;
  return Number.isNaN(t) ? 0 : t;
}

function sortedScans(scans: Scan[]): Scan[] {
  // Naya upar. Date samajh na aaye to API ka order waise hi
  if (scans.length > 1 && scans.every((s) => scanTime(s) > 0)) return [...scans].sort((a, b) => scanTime(b) - scanTime(a));
  return scans;
}

function fmtDate(s?: string | null): string {
  if (!s) return '';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

function fmtDateTime(s?: string): string {
  if (!s) return '';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

function productLabel(items: any[]): string {
  if (!items.length) return 'Product';
  const first = items[0]?.product_name || items[0]?.name || 'Product';
  return items.length > 1 ? `${first} +${items.length - 1}` : first;
}

// ── Ek parcel ka progress bar (car icon bar par chalta hai) ──
function ProgressBar({ pct, step, loading, mode = 'forward' }: { pct: number; step: number; loading?: boolean; mode?: Mode }) {
  const STEPS = stepsOf(mode);
  const rto = mode === 'rto';
  return (
    <div className="relative px-3 pb-1 pt-5">
      {/* Road */}
      <div className={`relative h-2 rounded-full ${rto ? 'bg-red-100' : 'bg-sky-100'}`}>
        <div
          className={`h-full rounded-full bg-gradient-to-r ${rto ? 'from-red-400 to-red-600' : 'from-sky-400 to-emerald-500'} transition-[width] duration-700 ease-out`}
          style={{ width: `${pct}%` }}
        />
        {/* 5 step ke dot */}
        {STEPS.map((s, i) => (
          <span
            key={s.label}
            className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${
              i <= step ? `border-white ${rto ? 'bg-red-500' : 'bg-emerald-500'}` : `border-white ${rto ? 'bg-red-200' : 'bg-sky-200'}`
            }`}
            style={{ left: `${i * 25}%` }}
          />
        ))}
        {/* Car */}
        <span
          className="absolute -top-5 -translate-x-1/2 transition-[left] duration-700 ease-out"
          style={{ left: `${Math.min(Math.max(pct, 4), 96)}%` }}
        >
          <span className={`flex h-6 w-6 items-center justify-center rounded-full ${rto ? 'bg-red-600' : 'bg-sky-600'} text-white shadow ring-2 ring-white ${loading ? 'animate-pulse' : ''}`}>
            <Car className={`h-3.5 w-3.5 ${rto ? '-scale-x-100' : ''}`} />
          </span>
        </span>
      </div>
      {/* Labels */}
      <div className="mt-2 grid grid-cols-5 text-center">
        {STEPS.map((s, i) => (
          <span
            key={s.label}
            className={`min-w-0 px-0.5 text-[9px] font-semibold leading-tight ${i === step ? (rto ? 'text-red-700' : 'text-sky-800') : i < step ? (rto ? 'text-red-600' : 'text-emerald-700') : 'text-muted-foreground'}`}
          >
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function ParcelRow({ p, loading, onOpen, mode, returned }: { p: Parcel; loading: boolean; onOpen: () => void; mode: Mode; returned: boolean }) {
  const step = parcelStep(p, mode, returned);
  const pct = parcelPercent(p, mode, returned);
  const rto = mode === 'rto';
  const exp = rto || step === 4 ? '' : fmtDate(p.expectedDeliveryDate);
  return (
    <button
      type="button"
      onClick={onOpen}
      title="Poori tracking dekhein"
      className={`block w-full min-w-0 rounded-lg border ${rto ? 'border-red-200' : 'border-sky-200'} bg-white/80 p-2 text-left transition hover:bg-white hover:shadow-sm`}
    >
      <div className="flex min-w-0 items-center justify-between gap-2">
        <p className="min-w-0 truncate text-[11px] font-semibold">{productLabel(p.items)}</p>
        <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${rto ? 'bg-red-100 text-red-700' : 'bg-sky-100 text-sky-800'}`}>{pct}%</span>
      </div>
      <ProgressBar pct={pct} step={step} loading={loading} mode={mode} />
      <div className="mt-1 flex min-w-0 flex-wrap items-center justify-between gap-x-2 text-[10px] text-muted-foreground">
        <span className="min-w-0 truncate font-medium text-foreground">
          {loading && !p.tracked ? 'Tracking load ho rahi hai…' : !rto && step === 4 ? 'Delivered ✓' : rto ? (step === 4 ? 'Parcel wapas aa gaya ✓' : p.currentStatus || 'RTO shuru hua') : step === 3 ? '🚚 Out for delivery, aaj aa sakta hai' : p.currentStatus || 'Shipped'}
          {p.currentLocation ? ` · ${p.currentLocation}` : ''}
        </span>
        {exp && <span className="shrink-0">Expected: {exp}</span>}
      </div>
    </button>
  );
}

// ── Popup: poori tracking ──
function TrackingDialog({
  open,
  onOpenChange,
  parcels,
  focusKey,
  loading,
  remaining,
  onRefresh,
  mode,
  returned,
}: {
  mode: Mode;
  returned: boolean;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  parcels: Parcel[];
  focusKey: string | null;
  loading: boolean;
  remaining: number;
  onRefresh: () => void;
}) {
  const shown = focusKey && parcels.length > 1 ? parcels.filter((p) => p.key === focusKey) : parcels;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-6">
            <Truck className="h-4 w-4" /> Tracking detail
          </DialogTitle>
          <DialogDescription className="flex items-center justify-between gap-2">
            <span>Courier ka live status aur saare scan</span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium hover:bg-muted disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />} Refresh
            </button>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {shown.map((p) => {
            const step = parcelStep(p, mode, returned);
            const rto = mode === 'rto';
            const scans = sortedScans(p.scans);
            const ofdScan = scans.find((s) => (rto ? rtoStepOfText(textOf(s)) : stepOfText(textOf(s))) === 3);
            const rtoStartScan = [...scans].reverse().find((s) => rtoStepOfText(textOf(s)) >= 1);
            const exp = fmtDate(p.expectedDeliveryDate);
            return (
              <div key={p.key} className="min-w-0 rounded-lg border border-border/70 p-3">
                <p className="truncate text-sm font-semibold">{productLabel(p.items)}</p>
                <p className="text-xs text-muted-foreground">
                  {p.label}
                  {p.courier ? ` · ${p.courier}` : ''}
                  {p.waybill ? ` · #${p.waybill}` : ''}
                </p>

                <ProgressBar pct={parcelPercent(p, mode, returned)} step={step} loading={loading} mode={mode} />

                {rto ? (
                  <div className="mt-2 grid grid-cols-2 gap-2 text-center">
                    <div className="rounded-md bg-red-50 px-2 py-1.5 text-red-800">
                      <p className="text-[10px] font-medium">RTO shuru hua</p>
                      <p className="text-xs font-bold">{rtoStartScan?.dateTime ? fmtDateTime(rtoStartScan.dateTime) : 'Haan'}</p>
                    </div>
                    <div className={`rounded-md px-2 py-1.5 ${step === 4 ? 'bg-emerald-100 text-emerald-800' : step === 3 ? 'bg-amber-100 text-amber-900' : 'bg-muted text-muted-foreground'}`}>
                      <p className="text-[10px] font-medium">{step === 4 ? 'Wapas aa gaya' : 'Out for delivery (seller ko)'}</p>
                      <p className="text-xs font-bold">
                        {step === 4 ? 'Parcel pahunch gaya ✓' : step === 3 ? (ofdScan?.dateTime ? fmtDateTime(ofdScan.dateTime) : 'Haan') : 'Abhi nahi'}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 grid grid-cols-2 gap-2 text-center">
                    <div className={`rounded-md px-2 py-1.5 ${step === 3 ? 'bg-amber-100 text-amber-900' : step > 3 ? 'bg-emerald-100 text-emerald-800' : 'bg-muted text-muted-foreground'}`}>
                      <p className="text-[10px] font-medium">Out for delivery</p>
                      <p className="text-xs font-bold">
                        {step >= 3 ? (ofdScan?.dateTime ? fmtDateTime(ofdScan.dateTime) : 'Haan') : 'Abhi nahi'}
                      </p>
                    </div>
                    <div className="rounded-md bg-sky-50 px-2 py-1.5 text-sky-900">
                      <p className="text-[10px] font-medium">Expected delivery</p>
                      <p className="text-xs font-bold">{step === 4 ? 'Delivered ✓' : exp || 'Courier ne abhi nahi bataya'}</p>
                    </div>
                  </div>
                )}

                {p.currentStatus && (
                  <p className="mt-2 flex flex-wrap items-center gap-1 rounded-md bg-sky-50 px-2 py-1 text-xs font-semibold text-sky-900">
                    <PackageCheck className="h-3.5 w-3.5 shrink-0" /> {p.currentStatus}
                    {p.currentLocation && (
                      <span className="flex items-center gap-0.5 font-normal text-muted-foreground">
                        <MapPin className="h-3 w-3" /> {p.currentLocation}
                      </span>
                    )}
                  </p>
                )}

                {!p.tracked && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {loading ? 'Load ho raha hai…' : p.error || 'Courier ne abhi tak scan nahi kiya, scan aate hi yahan dikhega.'}
                  </p>
                )}

                {scans.length > 0 && (
                  <ol className="mt-3 flex flex-col gap-3 border-l border-border/60 pl-4">
                    {scans.map((s, i) => (
                      <li key={i} className="relative text-sm">
                        <span className={`absolute -left-[21px] top-1 h-2 w-2 rounded-full ${i === 0 ? 'bg-sky-600 ring-4 ring-sky-100' : 'bg-muted-foreground/40'}`} />
                        <p className="font-medium leading-tight">{s.status}</p>
                        {s.instructions && s.instructions !== s.status && <p className="text-xs text-muted-foreground">{s.instructions}</p>}
                        <p className="text-xs text-muted-foreground">{[s.location, fmtDateTime(s.dateTime)].filter(Boolean).join(' · ')}</p>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            );
          })}

          {remaining > 0 && (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {remaining} item abhi ship hona baaki hai (agla lot).
            </p>
          )}
          {parcels.length === 0 && <p className="text-sm text-muted-foreground">{loading ? 'Load ho raha hai…' : 'Tracking info nahi mili.'}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ── Card me lagne wala main component ──
export function TransitProgress({
  order,
  fallbackExpected,
  mode = 'forward',
  returned = false,
}: {
  order: { id: string; tracking_number?: string | null; items: any[] };
  fallbackExpected?: string | null;
  mode?: Mode;
  /** RTO: parcel wapas aa chuka (order status 'returned') */
  returned?: boolean;
}) {
  const hasTracking = !!order.tracking_number;
  const { state, refresh } = useTracking(order.id, order, hasTracking);
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);

  // Tracking nahi / international: ek simple "shipped" bar
  const parcels: Parcel[] =
    state.parcels.length > 0
      ? state.parcels
      : [
          {
            key: 'main',
            label: 'Parcel',
            waybill: order.tracking_number ?? undefined,
            items: order.items,
            tracked: false,
            expectedDeliveryDate: fallbackExpected ?? undefined,
            scans: [],
          },
        ];

  if (state.international) {
    return <p className="mt-2 rounded-md bg-sky-50 px-2 py-1 text-center text-[11px] font-semibold text-sky-800">International parcel · courier link se track karein</p>;
  }

  return (
    <div className="mt-2 space-y-1.5">
      {parcels.map((p) => (
        <ParcelRow
          key={p.key}
          p={{ ...p, expectedDeliveryDate: p.expectedDeliveryDate ?? fallbackExpected ?? undefined }}
          loading={state.loading}
          mode={mode}
          returned={returned}
          onOpen={() => {
            setFocus(p.key);
            setOpen(true);
          }}
        />
      ))}
      {state.remaining > 0 && <p className="text-center text-[10px] font-medium text-amber-800">+ {state.remaining} item agle lot me ship honge</p>}
      <TrackingDialog
        mode={mode}
        returned={returned}
        open={open}
        onOpenChange={setOpen}
        parcels={parcels.map((p) => ({ ...p, expectedDeliveryDate: p.expectedDeliveryDate ?? fallbackExpected ?? undefined }))}
        focusKey={focus}
        loading={state.loading}
        remaining={state.remaining}
        onRefresh={() => refresh()}
      />
    </div>
  );
}

// ── Ship se pehle wale cards (tracking baaki / ship baaki): ek simple bar, car supplier order par khada ──
export function PendingProgress({ trackingWait }: { trackingWait?: boolean }) {
  return (
    <div className="mt-2 rounded-lg border border-violet-200 bg-white/80 p-2">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <p className="min-w-0 truncate text-[11px] font-semibold">Shipping progress</p>
        <span className="shrink-0 rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold text-violet-800">25%</span>
      </div>
      <ProgressBar pct={25} step={1} mode="pending" />
      <p className="mt-1 text-[10px] font-medium text-foreground">
        {trackingWait ? 'Supplier ne order le liya · Tracking ID aana baaki' : 'Supplier ko order ho gaya · ship hone ka intezaar'}
      </p>
    </div>
  );
}
