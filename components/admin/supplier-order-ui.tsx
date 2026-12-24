'use client';

import { useEffect, useState } from 'react';
import {
  Check, CheckCircle2, Clock, Copy, Loader2, MessageCircle, PackageCheck, RotateCcw, Search, ShoppingBag, Store, Trash2, TrendingUp, Truck, Undo2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DEFAULT_SHIPPING_COST, SUPPLIER_LABEL, SUPPLIER_QUEUE_EXIT_STATUSES, SupplierOrder, SupplierProfit, SupplierSource, agoLabel, computeSupplierProfit,
  daysBetween, inr, packNote, parseDateOnly, plainNote, shortDate, todayLocalISO, trackingOf, waDigits,
} from '@/lib/supplier-order';
import { storeApi, storeOf } from '@/lib/store-context';
import { PendingProgress, TransitProgress } from '@/components/admin/transit-progress';

// Minimal shape of the admin Order this file needs (keeps it decoupled from
// the very large Order type inside orders-panel.tsx).
export interface SupplierUiOrder {
  id: string;
  status: string;
  created_at?: string;
  updated_at?: string;
  customer_name?: string;
  customer_phone?: string;
  total_amount?: number;
  gst_amount?: number | null;
  payment_method?: string;
  shipping_address?: any;
  items: any[];
  supplier_order?: SupplierOrder | null;
  // Customer ne delivered ke baad return maanga ho to (store ke returns system se)
  _return_status?: string | null;
  _return_refund_status?: string | null;
  /** Aruhi: cost price saved on the order itself, before the supplier form existed */
  cost_price?: number | null;
  tracking_number?: string | null;
  expected_delivery_date?: string | null;
  _shipments?: { created_at: string }[];
  _item_sources?: Record<string, { source_name: string | null; whatsapp_name: string | null; whatsapp_number: string | null }>;
}

const SRC_STYLE: Record<SupplierSource, { chip: string; card: string; accent: string }> = {
  whatsapp: {
    chip: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    card: 'from-emerald-50 to-white border-emerald-200',
    accent: 'bg-emerald-500',
  },
  meesho: {
    chip: 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-200',
    card: 'from-fuchsia-50 to-white border-fuchsia-200',
    accent: 'bg-fuchsia-500',
  },
};

const costOf = (o: SupplierUiOrder) => o.supplier_order?.cost_price ?? o.cost_price;

function shippedAt(o: SupplierUiOrder): Date | null {
  const s = o._shipments?.[0]?.created_at;
  return s ? new Date(s) : null;
}
function isLeftQueue(o: SupplierUiOrder) {
  return SUPPLIER_QUEUE_EXIT_STATUSES.includes(o.status) || (o._shipments?.length ?? 0) > 0 || !!o.tracking_number;
}
function isDead(o: SupplierUiOrder) {
  return ['cancelled', 'failed', 'refunded'].includes(o.status);
}
// Waiting-days colour: fresh = green, getting late = amber, late = red.
function ageTone(days: number) {
  if (days <= 1) return 'bg-emerald-100 text-emerald-800';
  if (days <= 3) return 'bg-amber-100 text-amber-800';
  return 'bg-red-100 text-red-700';
}

function deliveryText(o: SupplierUiOrder) {
  const a = o.shipping_address || {};
  const lines = [
    o.customer_name,
    o.customer_phone,
    [a.address, a.address2, a.landmark].filter(Boolean).join(', '),
    [a.city, a.state, a.pincode].filter(Boolean).join(', '),
  ].filter(Boolean);
  return lines.join('\n');
}
function itemText(o: SupplierUiOrder) {
  return o.items
    .map((it) => {
      const extra = [it.color && `Color: ${it.color}`, it.size && `Size: ${it.size}`, `Qty: ${Number(it.quantity) || 1}`].filter(Boolean).join(' | ');
      return `${it.product_name || 'Product'} (${extra})`;
    })
    .join('\n');
}
function whatsappSeller(o: SupplierUiOrder) {
  const pid = o.items.find((i) => i?.product_id && o._item_sources?.[i.product_id]?.whatsapp_number)?.product_id;
  return pid ? o._item_sources![pid] : null;
}
function whatsappUrl(o: SupplierUiOrder) {
  const seller = whatsappSeller(o);
  const text = `Hi${seller?.whatsapp_name ? ` ${seller.whatsapp_name}` : ''}, mujhe ye order karna hai:\n\n${itemText(o)}\n\nDelivery details:\n${deliveryText(o)}\n\nPlease confirm & payment details bhejein.`;
  const digits = waDigits(seller?.whatsapp_number);
  return `https://wa.me/${digits ?? ''}?text=${encodeURIComponent(text)}`;
}

// ── Profit (highlighted) ────────────────────────────────────────────────────
function profitTone(p: SupplierProfit) {
  return p.profit > 0
    ? 'border-emerald-300 bg-emerald-100 text-emerald-800'
    : p.profit < 0
      ? 'border-red-300 bg-red-100 text-red-700'
      : 'border-amber-300 bg-amber-100 text-amber-800';
}

function ProfitBadge({ order, className = '' }: { order: SupplierUiOrder; className?: string }) {
  const p = computeSupplierProfit(order, costOf(order), order.supplier_order?.extra_shipping);
  if (!p) return null;
  return (
    <span
      title={`Order ${inr(p.orderPrice)} − Cost ${inr(p.costPrice)} − Shipping ${inr(p.shippingCost)} − GST ${inr(p.gst)}`}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${profitTone(p)} ${className}`}
    >
      <TrendingUp className="h-3 w-3" /> Profit {inr(p.profit)}
    </span>
  );
}

function ProfitBreakdown({ p, hasCost }: { p: SupplierProfit; hasCost: boolean }) {
  const row = (label: string, val: string, cls = '') => (
    <div className={`flex items-center justify-between ${cls}`}><span>{label}</span><span className="tabular-nums">{val}</span></div>
  );
  return (
    <div className="space-y-1 rounded-lg border border-border/60 bg-muted/40 p-3 text-xs">
      {row('Order price', inr(p.orderPrice), 'font-medium')}
      {row('− Cost price', hasCost ? inr(p.costPrice) : 'daalna baaki', 'text-muted-foreground')}
      {row('− Shipping', inr(p.shippingCost - p.extraShipping), 'text-muted-foreground')}
      {p.extraShipping > 0 && row('− Additional shipping', inr(p.extraShipping), 'text-muted-foreground')}
      {hasCost && row('= Profit (GST se pehle)', inr(p.profitBeforeGst), 'border-t pt-1 font-medium')}
      {row('− GST', inr(p.gst), 'text-muted-foreground')}
      {hasCost ? (
        <div className={`mt-1 flex items-center justify-between rounded-md border px-2 py-1.5 text-sm font-bold ${profitTone(p)}`}>
          <span>Net profit</span><span className="tabular-nums">{inr(p.profit)}</span>
        </div>
      ) : (
        <p className="border-t pt-1 text-[11px] text-muted-foreground">Cost price daalte hi net profit yahan dikhega</p>
      )}
    </div>
  );
}

function Row({ icon, label, children, dim }: { icon: React.ReactNode; label: string; children: React.ReactNode; dim?: boolean }) {
  return (
    <div className={`flex items-start gap-2 ${dim ? 'opacity-60' : ''}`}>
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">{icon}</span>
      <div className="min-w-0 leading-tight">
        <p className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
        <div className="flex flex-wrap items-center gap-1 text-xs">{children}</div>
      </div>
    </div>
  );
}
function Pill({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${className}`}>{children}</span>
  );
}

// ── Date timeline shown inside the order row's Date cell ───────────────────
export function OrderDateTimeline({ order }: { order: SupplierUiOrder }) {
  // Hook hamesha sabse upar (early return se pehle). Delivered hone par hi date mangwata hai.
  const isDelivered = order.status === 'delivered';
  const deliveredAtOf = useDeliveredDates(isDelivered ? [order.id] : []);
  if (!order.created_at) return null;
  const placed = new Date(order.created_at);
  const placedDays = daysBetween(placed);
  const ship = shippedAt(order);
  const dead = isDead(order);
  const wasShipped = !!ship || ['shipped', 'delivered'].includes(order.status);
  const sup = order.supplier_order;
  const supDate = sup ? parseDateOnly(sup.ordered_on) : null;
  const deliveredIso = isDelivered ? deliveredAtOf(order.id) ?? order.updated_at ?? null : null;
  const deliveredDate = deliveredIso ? new Date(deliveredIso) : null;
  const deliveredValid = !!deliveredDate && !Number.isNaN(deliveredDate.getTime());

  return (
    <div className="space-y-1.5 rounded-lg border border-border/60 bg-gradient-to-br from-background to-muted/40 p-2">
      <Row icon={<ShoppingBag className="h-3 w-3" />} label="Customer order">
        <span className="font-medium">{shortDate(placed)}, {placed.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
        <Pill className={wasShipped || dead ? 'bg-muted text-muted-foreground' : ageTone(placedDays)}>{agoLabel(placedDays)}</Pill>
      </Row>

      {!dead && (
        <Row icon={<Store className="h-3 w-3" />} label="Supplier order" dim={!sup}>
          {sup && supDate ? (
            <>
              <span className="font-medium">{shortDate(supDate)}</span>
              <Pill className={`border ${SRC_STYLE[sup.source].chip}`}>{SUPPLIER_LABEL[sup.source]}</Pill>
              <Pill className="bg-muted text-muted-foreground">{agoLabel(daysBetween(supDate))}</Pill>
            </>
          ) : (
            <Pill className="border border-dashed border-amber-300 bg-amber-50 text-amber-800">Order karna baaki</Pill>
          )}
        </Row>
      )}

      {dead ? (
        <Row icon={<Clock className="h-3 w-3" />} label="Status"><Pill className="bg-red-100 text-red-700 capitalize">{order.status}</Pill></Row>
      ) : (
        <Row icon={<Truck className="h-3 w-3" />} label="Shipping" dim={!wasShipped && !sup}>
          {wasShipped ? (
            <>
              <span className="font-medium">{ship ? shortDate(ship) : 'Shipped'}</span>
              {ship && <Pill className="bg-emerald-100 text-emerald-800">{daysBetween(placed, ship) <= 0 ? 'Usi din' : `${daysBetween(placed, ship)} din me`}</Pill>}
            </>
          ) : (
            <Pill className={ageTone(placedDays)}>Ship baaki · {placedDays <= 0 ? 'aaj ka order' : `${placedDays} din se`}</Pill>
          )}
        </Row>
      )}

      {!dead && isDelivered && (
        <Row icon={<PackageCheck className="h-3 w-3" />} label="Delivered">
          {deliveredValid && deliveredDate ? (
            <>
              <span className="font-medium">{shortDate(deliveredDate)}</span>
              <Pill className="bg-emerald-100 text-emerald-800">
                {(() => {
                  const d = Math.max(daysBetween(ship ?? placed, deliveredDate), 0);
                  const base = ship ? 'ship ke baad' : 'order ke baad';
                  return d === 0 ? 'Usi din' : `${d} din me (${base})`;
                })()}
              </Pill>
            </>
          ) : (
            <Pill className="bg-emerald-100 text-emerald-800">Delivered ho gaya</Pill>
          )}
        </Row>
      )}
    </div>
  );
}

// ── Button + popup inside the Product cell ─────────────────────────────────
export function SupplierOrderControl({
  order,
  onSaved,
  renderTrigger,
}: {
  order: SupplierUiOrder;
  onSaved: () => void;
  // Diya ho to chips ki jagah ye trigger dikhta hai (jaise queue card ka Meesho / WhatsApp tag), popup wahi khulta hai
  renderTrigger?: (openPopup: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const seller = whatsappSeller(order);
  const sup = order.supplier_order;
  const [source, setSource] = useState<SupplierSource>(sup?.source ?? (seller ? 'whatsapp' : 'meesho'));
  const [date, setDate] = useState(sup?.ordered_on ?? todayLocalISO());
  const [meeshoId, setMeeshoId] = useState(sup?.meesho_order_id ?? '');
  const [trackingId, setTrackingId] = useState(trackingOf(sup));
  const [note, setNote] = useState(plainNote(sup));
  const [costPrice, setCostPrice] = useState(costOf(order) != null ? String(costOf(order)) : '');
  const [extraShipping, setExtraShipping] = useState(sup?.extra_shipping ? String(sup.extra_shipping) : '');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const dead = isDead(order);
  if (dead && !sup && !order.tracking_number) return null; // kabhi bheja hi nahi
  const gone = !sup && isLeftQueue(order); // ship ho chuka, supplier entry nahi hui

  const openDialog = (src?: SupplierSource) => {
    setSource(src ?? sup?.source ?? (seller ? 'whatsapp' : 'meesho'));
    setDate(sup?.ordered_on ?? todayLocalISO());
    setMeeshoId(sup?.meesho_order_id ?? '');
    setTrackingId(trackingOf(sup));
    setNote(plainNote(sup));
    setCostPrice(costOf(order) != null ? String(costOf(order)) : '');
    setExtraShipping(sup?.extra_shipping ? String(sup.extra_shipping) : '');
    setOpen(true);
  };

  const call = async (method: 'PUT' | 'DELETE') => {
    setSaving(true);
    try {
      const res = await fetch(storeApi(order.id, `/admin/orders/${order.id}/supplier-order`), {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'PUT' ? JSON.stringify({ source, ordered_on: date, meesho_order_id: meeshoId, tracking_id: source === 'meesho' ? trackingId : '', note: packNote(note, source === 'meesho' ? trackingId : ''), cost_price: costPrice.trim() === '' ? null : costPrice, extra_shipping: extraShipping.trim() === '' ? null : extraShipping }) : undefined,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Save nahi hua');
      if (method === 'PUT' && Number(extraShipping) > 0 && body.supplier_order?.extra_shipping == null) {
        toast.error('Baaki save ho gaya, par additional shipping nahi: is store ki website abhi update nahi hui');
      } else {
        toast.success(method === 'PUT' ? 'Supplier order save ho gaya' : 'Supplier order hata diya');
      }
      setOpen(false);
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Save nahi hua');
    } finally {
      setSaving(false);
    }
  };

  const copyDetails = async () => {
    try {
      await navigator.clipboard.writeText(`${itemText(order)}\n\n${deliveryText(order)}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Copy nahi hua');
    }
  };

  const hasCost = costPrice.trim() !== '' && Number.isFinite(Number(costPrice));
  const livePreview = computeSupplierProfit(order, hasCost ? Number(costPrice) : 0, Number(extraShipping) || 0);
  const supDays = sup ? daysBetween(parseDateOnly(sup.ordered_on)) : 0;

  return (
    <>
      {renderTrigger ? (
        renderTrigger(() => openDialog())
      ) : (
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        {!dead && <ProfitBadge order={order} />}
        {sup ? (
          <button
            type="button"
            onClick={() => openDialog()}
            title="Supplier order edit karein"
            className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${SRC_STYLE[sup.source].chip}`}
          >
            <CheckCircle2 className="h-3 w-3" />
            {SUPPLIER_LABEL[sup.source]} ordered · {agoLabel(supDays)}
            {sup.meesho_order_id ? ` · #${sup.meesho_order_id}` : ''}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => openDialog()}
              className="flex items-center gap-1 rounded-full border border-primary/40 bg-primary/5 px-2 py-0.5 text-[10px] font-semibold text-primary hover:bg-primary/10"
            >
              <Store className="h-3 w-3" /> {gone ? 'Cost / Shipping daalein' : 'Supplier ko order'}
            </button>
            {seller && !gone && (
              <button
                type="button"
                onClick={() => {
                  window.open(whatsappUrl(order), '_blank', 'noopener');
                  openDialog('whatsapp');
                }}
                title="WhatsApp pe seedha order bhejein"
                className="flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3 w-3" /> WhatsApp
              </button>
            )}
          </>
        )}
      </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Supplier order{storeOf(order.id).name ? ` · ${storeOf(order.id).name}` : ''}</DialogTitle>
            <DialogDescription>Is customer ka product kahan se order kiya, wo yahan save karein.</DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-2">
            {(['whatsapp', 'meesho'] as SupplierSource[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSource(s)}
                className={`flex items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-2.5 text-sm font-semibold transition ${
                  source === s ? `${SRC_STYLE[s].chip} border-current shadow-sm` : 'border-border bg-card text-muted-foreground'
                }`}
              >
                {s === 'whatsapp' ? <MessageCircle className="h-4 w-4" /> : <ShoppingBag className="h-4 w-4" />}
                {SUPPLIER_LABEL[s]}
              </button>
            ))}
          </div>

          <div className="rounded-lg border border-border/60 bg-muted/40 p-3 text-xs">
            <div className="mb-1 flex items-center justify-between">
              <span className="font-semibold uppercase tracking-wide text-muted-foreground">Order details</span>
              <button type="button" onClick={copyDetails} className="flex items-center gap-1 text-primary">
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="whitespace-pre-line font-medium">{itemText(order)}</p>
            <p className="mt-2 whitespace-pre-line text-muted-foreground">{deliveryText(order)}</p>
          </div>

          {source === 'whatsapp' && (
            <Button
              type="button"
              variant="outline"
              className="gap-2 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
              onClick={() => window.open(whatsappUrl(order), '_blank', 'noopener')}
            >
              <MessageCircle className="h-4 w-4" />
              {seller ? `WhatsApp pe order bhejein${seller.whatsapp_name ? ` (${seller.whatsapp_name})` : ''}` : 'WhatsApp kholein (number product source me nahi hai)'}
            </Button>
          )}

          <div className="grid min-w-0 grid-cols-1 gap-3">
            <label className="text-xs font-medium text-muted-foreground">
              Order date
              <Input type="date" value={date} max={todayLocalISO()} onChange={(e) => setDate(e.target.value)} className="mt-1" />
            </label>
            {source === 'meesho' && (
              <label className="text-xs font-medium text-muted-foreground">
                Meesho order ID (manual)
                <Input value={meeshoId} onChange={(e) => setMeeshoId(e.target.value)} placeholder="jaise 1234567890123456789" className="mt-1" />
              </label>
            )}
            {source === 'meesho' && (
              <label className="text-xs font-medium text-muted-foreground">
                Tracking ID (Meesho se aane par; tab tak khali chhodein)
                <Input value={trackingId} onChange={(e) => setTrackingId(e.target.value)} placeholder="jaise 29492010004196" className="mt-1 font-mono" />
              </label>
            )}
            <label className="text-xs font-medium text-muted-foreground">
              Cost price ₹ (supplier ko diya, is order ka total)
              <Input type="number" inputMode="decimal" min="0" step="0.01" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} placeholder="jaise 850" className="mt-1" />
            </label>
            <label className="text-xs font-medium text-muted-foreground">
              Additional shipping ₹ (default ₹{DEFAULT_SHIPPING_COST} se jitna zyada laga)
              <Input type="number" inputMode="decimal" min="0" step="0.01" value={extraShipping} onChange={(e) => setExtraShipping(e.target.value)} placeholder="jaise 40, nahi laga to khali chhodein" className="mt-1" />
            </label>
            {livePreview && <ProfitBreakdown p={livePreview} hasCost={hasCost} />}
            <label className="text-xs font-medium text-muted-foreground">
              Note (optional)
              <Input value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} placeholder="jaise advance diya, 2 din me dispatch" className="mt-1" />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {sup ? (
              <Button type="button" variant="ghost" size="sm" className="gap-1 text-destructive" disabled={saving} onClick={() => call('DELETE')}>
                <Trash2 className="h-3.5 w-3.5" /> Hatao
              </Button>
            ) : <span />}
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="button" disabled={saving || !date} onClick={() => call('PUT')} className="gap-1.5">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── Top-of-page pipeline (har section ka apna rang) ──
// (Supplier ko order karna baaki -> SupplierPendingQueue, neeche wale ye sab)
// Tracking baaki -> Ship baaki -> Ship ho gaya (delivered baaki) -> Delivered (7 din bade card, phir chhoti list)
// -> RTO -> Return by customer
const RETURN_WINDOW_DAYS = 7;
// Delivered kab hua (status history se), ek baar mangwa kar yaad rakhte hain
const DELIVERED_AT_CACHE = new Map<string, string | null>();
const DELIVERED_AT_INFLIGHT = new Set<string>();

function useDeliveredDates(ids: string[]) {
  const [, bump] = useState(0);
  const key = ids.join(',');
  useEffect(() => {
    const todo = ids.filter((id) => !DELIVERED_AT_CACHE.has(id) && !DELIVERED_AT_INFLIGHT.has(id)).slice(0, 60);
    if (todo.length === 0) return;
    todo.forEach((id) => DELIVERED_AT_INFLIGHT.add(id));
    (async () => {
      for (const id of todo) {
        let at: string | null = null;
        try {
          const res = await fetch(storeApi(id, `/admin/orders/${id}/status-history`), { cache: 'no-store' });
          const body = await res.json().catch(() => null);
          const hit = (body?.history ?? []).filter((h: any) => h?.kind === 'status' && h?.to_status === 'delivered').pop();
          at = hit?.changed_at ?? null;
        } catch {
          /* niche updated_at / created_at se kaam chalega */
        }
        DELIVERED_AT_CACHE.set(id, at);
        DELIVERED_AT_INFLIGHT.delete(id);
        bump((n) => n + 1);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (id: string) => DELIVERED_AT_CACHE.get(id) ?? null;
}

function transitTone(days: number) {
  if (days <= 3) return 'bg-emerald-100 text-emerald-800';
  if (days <= 6) return 'bg-amber-100 text-amber-800';
  return 'bg-red-100 text-red-700';
}

const isRtoText = (s?: string) => /\brto\b|^returned?\b/i.test(s ?? '');

// Har section ka apna halka rang, taaki ek nazar me pata chale order kis step par hai.
// (Tailwind ko poore class naam chahiye, isliye har rang alag likha hai.)
// Pehla section "Supplier ko order karna baaki" (SupplierPendingQueue) amber hai.
type Stage = 'tracking' | 'ship' | 'transit' | 'delivered' | 'rto' | 'return';

const STAGE: Record<Stage, { title: string; hint: string; icon: React.ReactNode; wrap: string; dot: string; card: string; bar: string; row: string }> = {
  tracking: {
    title: 'Supplier ko order ho gaya, Tracking baaki',
    hint: 'Meesho order. Tracking ID aate hi Meesho tag dabake daal dein, order neeche "ship baaki" me chala jayega',
    icon: <Clock className="h-4 w-4" />,
    wrap: 'border-fuchsia-300/60 from-fuchsia-50',
    dot: 'bg-fuchsia-500',
    card: 'border-fuchsia-200 from-fuchsia-50 to-white',
    bar: 'bg-fuchsia-400',
    row: 'border-fuchsia-200 bg-fuchsia-50/60',
  },
  ship: {
    title: 'Supplier ko order ho gaya, ship baaki',
    hint: 'Ship hote hi order neeche "raaste me" me chala jayega',
    icon: <PackageCheck className="h-4 w-4" />,
    wrap: 'border-violet-300/60 from-violet-50',
    dot: 'bg-violet-500',
    card: 'border-violet-200 from-violet-50 to-white',
    bar: 'bg-violet-400',
    row: 'border-violet-200 bg-violet-50/60',
  },
  transit: {
    title: 'Ship ho gaya, delivered baaki',
    hint: 'Delivered hote hi order neeche "Delivered" me chala jayega',
    icon: <Truck className="h-4 w-4" />,
    wrap: 'border-sky-300/60 from-sky-50',
    dot: 'bg-sky-500',
    card: 'border-sky-200 from-sky-50 to-white',
    bar: 'bg-sky-400',
    row: 'border-sky-200 bg-sky-50/60',
  },
  delivered: {
    title: 'Delivered',
    hint: `Delivered ke ${RETURN_WINDOW_DAYS} din tak bade card, uske baad chhoti list me`,
    icon: <CheckCircle2 className="h-4 w-4" />,
    wrap: 'border-emerald-300/60 from-emerald-50',
    dot: 'bg-emerald-500',
    card: 'border-emerald-200 from-emerald-50 to-white',
    bar: 'bg-emerald-400',
    row: 'border-emerald-200 bg-emerald-50/60',
  },
  rto: {
    title: 'RTO, parcel wapas aa raha hai',
    hint: 'Courier ne parcel wapas bheja ya wapas aa gaya',
    icon: <RotateCcw className="h-4 w-4" />,
    wrap: 'border-red-300/60 from-red-50',
    dot: 'bg-red-500',
    card: 'border-red-300 from-red-50 to-white',
    bar: 'bg-red-500',
    row: 'border-red-200 bg-red-50/60',
  },
  return: {
    title: 'Return by customer',
    hint: 'Customer ne delivered ke baad return maanga, return / refund nipte tak yahan rahega',
    icon: <Undo2 className="h-4 w-4" />,
    wrap: 'border-orange-300/60 from-orange-50',
    dot: 'bg-orange-500',
    card: 'border-orange-200 from-orange-50 to-white',
    bar: 'bg-orange-400',
    row: 'border-orange-200 bg-orange-50/60',
  },
};

function StageSection({ stage, count, children }: { stage: Stage; count: number; children: React.ReactNode }) {
  const S = STAGE[stage];
  return (
    <section className={`grid min-w-0 grid-cols-1 gap-3 rounded-2xl border bg-gradient-to-br via-background to-background p-3 shadow-sm sm:p-4 ${S.wrap}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white ${S.dot}`}>{S.icon}</span>
          <div className="min-w-0">
            <h2 className="font-serif text-base font-bold leading-tight text-primary sm:text-lg">{S.title}</h2>
            <p className="text-[11px] text-muted-foreground">{S.hint}</p>
          </div>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-bold text-white ${S.dot}`}>{count}</span>
      </div>
      {children}
    </section>
  );
}

const CARD_GRID = 'grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3';
// Delivered ke itne din tak chhoti list me dikhta hai (7 din ke bade card ke baad)
const SMALL_LIST_DAYS = 30;
const SMALL_LIST_PAGE = 10;

type DeliveredItem = { o: SupplierUiOrder; at: Date; since: number; left: number };

// 7 din se purane delivered orders ki chhoti list
function SmallDeliveredList({ items, onOpen }: { items: DeliveredItem[]; onOpen: (orderId: string) => void }) {
  const [showAll, setShowAll] = useState(false);
  const rows = showAll ? items : items.slice(0, SMALL_LIST_PAGE);
  const S = STAGE.delivered;
  return (
    <div>
      <p className="mb-2 text-xs font-semibold text-muted-foreground">
        {RETURN_WINDOW_DAYS} din se purane, return window khatam ({items.length})
      </p>
      <ul className="grid grid-cols-1 gap-1.5">
        {rows.map(({ o, at, since }) => {
          const sup = o.supplier_order;
          const supDate = sup ? parseDateOnly(sup.ordered_on) : null;
          const ship = shippedAt(o);
          const item = o.items[0];
          const parts: string[] = [];
          if (ship && supDate) parts.push(`Supplier → ship ${Math.max(daysBetween(supDate, ship), 0)}d`);
          if (ship) parts.push(`ship → delivered ${Math.max(daysBetween(ship, at), 0)}d`);
          return (
            <li key={o.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-2.5 py-1.5 text-[11px] ${S.row}`}>
              {item?.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.image_url} alt="" className="h-8 w-8 shrink-0 rounded border border-border/60 object-cover" />
              ) : (
                <div className="h-8 w-8 shrink-0 rounded bg-muted" />
              )}
              <div className="min-w-0 flex-1 basis-40">
                <p className="truncate text-xs font-semibold">{item?.product_name || 'Product'}{o.items.length > 1 ? ` +${o.items.length - 1}` : ''}</p>
                <p className="truncate text-muted-foreground">
                  {o.customer_name || 'Guest'} · #{o.id.slice(0, 8).toUpperCase()}
                  {storeOf(o.id).name ? ` · ${storeOf(o.id).name}` : ''}
                </p>
              </div>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">Delivered {shortDate(at)} · {since} din pehle</span>
              {parts.length > 0 && <span className="text-muted-foreground">{parts.join(' · ')}</span>}
              {computeSupplierProfit(o, costOf(o), sup?.extra_shipping) && <ProfitBadge order={o} className="py-0.5 text-[10px]" />}
              <button type="button" onClick={() => onOpen(o.id)} className="rounded-md border border-border/70 bg-white px-2 py-1 font-medium text-primary hover:bg-muted">
                Dekhein
              </button>
            </li>
          );
        })}
      </ul>
      {items.length > SMALL_LIST_PAGE && (
        <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-2 w-full rounded-lg border border-emerald-200 bg-white/80 py-1.5 text-xs font-medium text-emerald-800 hover:bg-white">
          {showAll ? 'Kam dikhayein' : `Baaki ${items.length - SMALL_LIST_PAGE} aur dikhayein`}
        </button>
      )}
    </div>
  );
}

export function SupplierQueue({
  orders,
  onOpen,
  onSaved,
  courierStatus = {},
}: {
  orders: SupplierUiOrder[];
  onOpen: (orderId: string) => void;
  // Diya ho to card ke Meesho / WhatsApp tag par supplier order popup khulta hai
  onSaved?: () => void;
  // Order id -> courier ka latest status (live tracking), RTO / raaste ka haal dikhane ke liye
  courierStatus?: Record<string, string>;
}) {
  const withSup = orders.filter((o) => o.supplier_order && !isDead(o));
  // Ship ke baad ke sections (raaste me, delivered, RTO) me supplier entry ho ya na ho, har order dikhta hai
  const alive = orders.filter((o) => !isDead(o));
  const waiting = withSup
    .filter((o) => !isLeftQueue(o))
    .sort((a, b) => a.supplier_order!.ordered_on.localeCompare(b.supplier_order!.ordered_on)); // oldest first
  // Meesho order tab tak "tracking baaki" me jab tak tracking ID save na ho; ID aate hi "ship baaki" me chala jata hai.
  // WhatsApp seedha "ship baaki" me aata hai (tracking ID ka step nahi).
  const isTrackingWait = (o: SupplierUiOrder) => o.supplier_order!.source === 'meesho' && !trackingOf(o.supplier_order);
  const trackingWaiting = waiting.filter(isTrackingWait);
  const shipWaiting = waiting.filter((o) => !isTrackingWait(o));

  const byShipDate = (a: SupplierUiOrder, b: SupplierUiOrder) => (shippedAt(a)?.getTime() ?? 0) - (shippedAt(b)?.getTime() ?? 0);
  // RTO: courier ne wapas bheja ya status 'returned' (customer return nahi)
  const rto = alive
    .filter((o) => o.status !== 'delivered' && ((o.status === 'returned' && !o._return_status) || (isLeftQueue(o) && isRtoText(courierStatus[o.id]))))
    .sort(byShipDate);
  const rtoIds = new Set(rto.map((o) => o.id));
  // Ship ho chuka par abhi delivered nahi (RTO alag section me)
  const inTransit = alive
    .filter((o) => isLeftQueue(o) && o.status !== 'delivered' && o.status !== 'returned' && !rtoIds.has(o.id))
    .sort(byShipDate);

  // Delivered + customer return: pichhle ~2 mahine ke hi check karte hain
  // (return wale 'refunded' bhi: return ke baad refund ho jane par status badal sakta hai)
  const deliveredAll = orders.filter((o) => {
    if (o.status === 'delivered') return true;
    return !!o._return_status && ['returned', 'refunded'].includes(o.status);
  });
  // Delivered ki date sirf unhi ke liye mangwate hain jo abhi kaam ke hain (updated_at delivered se purana nahi hota)
  const needDate = deliveredAll
    .filter((o) => {
      const iso = o.updated_at ?? o.created_at;
      return !iso || daysBetween(new Date(iso)) <= RETURN_WINDOW_DAYS + SMALL_LIST_DAYS;
    })
    .map((o) => o.id);
  const deliveredAtOf = useDeliveredDates(needDate);

  const dated: DeliveredItem[] = deliveredAll.map((o) => {
    const iso = deliveredAtOf(o.id) ?? o.updated_at ?? o.created_at;
    const at = iso ? new Date(iso) : new Date();
    const since = Math.max(daysBetween(at), 0);
    return { o, at, since, left: RETURN_WINDOW_DAYS - since };
  });
  const newest = (a: DeliveredItem, b: DeliveredItem) => b.at.getTime() - a.at.getTime();
  // Return by customer: jab tak return / refund nipte (delivered ke 7 + 30 din tak)
  const returns = dated.filter((x) => !!x.o._return_status && x.left >= -30).sort(newest);
  // Delivered: 7 din bade card, phir chhoti list
  const deliveredBig = dated.filter((x) => !x.o._return_status && x.left >= 0).sort(newest);
  const deliveredSmall = dated.filter((x) => !x.o._return_status && x.left < 0 && x.since <= SMALL_LIST_DAYS).sort(newest);

  if (waiting.length + inTransit.length + rto.length + returns.length + deliveredBig.length + deliveredSmall.length === 0) return null;

  return (
    <>
      {trackingWaiting.length > 0 && (
        <StageSection stage="tracking" count={trackingWaiting.length}>
          <div className={CARD_GRID}>
            {trackingWaiting.map((o) => (
              <QueueCard key={o.id} o={o} stage="tracking" onOpen={onOpen} onSaved={onSaved} />
            ))}
          </div>
        </StageSection>
      )}

      {shipWaiting.length > 0 && (
        <StageSection stage="ship" count={shipWaiting.length}>
          <div className={CARD_GRID}>
            {shipWaiting.map((o) => (
              <QueueCard key={o.id} o={o} stage="ship" onOpen={onOpen} onSaved={onSaved} />
            ))}
          </div>
        </StageSection>
      )}

      {inTransit.length > 0 && (
        <StageSection stage="transit" count={inTransit.length}>
          <div className={CARD_GRID}>
            {inTransit.map((o) => (
              <QueueCard key={o.id} o={o} stage="transit" courier={courierStatus[o.id]} onOpen={onOpen} onSaved={onSaved} />
            ))}
          </div>
        </StageSection>
      )}

      {deliveredBig.length + deliveredSmall.length > 0 && (
        <StageSection stage="delivered" count={deliveredBig.length + deliveredSmall.length}>
          {deliveredBig.length > 0 && (
            <div className={CARD_GRID}>
              {deliveredBig.map(({ o, at, left }) => (
                <QueueCard key={o.id} o={o} stage="delivered" deliveredAt={at} left={left} onOpen={onOpen} onSaved={onSaved} />
              ))}
            </div>
          )}
          {deliveredSmall.length > 0 && <SmallDeliveredList items={deliveredSmall} onOpen={onOpen} />}
        </StageSection>
      )}

      {rto.length > 0 && (
        <StageSection stage="rto" count={rto.length}>
          <div className={CARD_GRID}>
            {rto.map((o) => (
              <QueueCard key={o.id} o={o} stage="rto" courier={courierStatus[o.id]} onOpen={onOpen} onSaved={onSaved} />
            ))}
          </div>
        </StageSection>
      )}

      {returns.length > 0 && (
        <StageSection stage="return" count={returns.length}>
          <div className={CARD_GRID}>
            {returns.map(({ o, at, left }) => (
              <QueueCard key={o.id} o={o} stage="return" deliveredAt={at} left={left} onOpen={onOpen} onSaved={onSaved} />
            ))}
          </div>
        </StageSection>
      )}
    </>
  );
}

// Timeline ka ek khana: bada number (kitne din), neeche chhota label aur date, taaki ek jhalak me dikhe
function TimelineStat({ icon, label, big, unit, date, muted }: { icon: React.ReactNode; label: string; big: string; unit: string; date: string; muted?: boolean }) {
  return (
    <li className="flex min-w-0 flex-col items-center rounded-lg bg-white/70 px-1 py-1.5">
      <span className="flex items-center gap-1 text-[10px] font-medium text-muted-foreground">
        {icon}
        {label}
      </span>
      <span className={`mt-1 text-2xl font-extrabold leading-none tabular-nums ${muted ? 'text-muted-foreground' : 'text-foreground'}`}>{big}</span>
      <span className="mt-0.5 text-[10px] font-semibold leading-tight">{unit || '\u00a0'}</span>
      <span className="text-[10px] leading-tight text-muted-foreground">{date || '\u00a0'}</span>
    </li>
  );
}

// Ek order ka card. Rang stage se aata hai (STAGE), supplier (Meesho / WhatsApp) chhota tag hai.
function QueueCard({
  o,
  stage,
  courier,
  deliveredAt,
  left = 0,
  onOpen,
  onSaved,
}: {
  o: SupplierUiOrder;
  stage: Stage;
  courier?: string;
  /** delivered / return card ke liye: delivered kab hua */
  deliveredAt?: Date;
  /** delivered card ke liye: return window ke kitne din baaki */
  left?: number;
  onOpen: (orderId: string) => void;
  onSaved?: () => void;
}) {
  const sup = o.supplier_order ?? null;
  const S = STAGE[stage];
  const placed = o.created_at ? new Date(o.created_at) : new Date();
  const supDate = sup ? parseDateOnly(sup.ordered_on) : null;
  const waited = supDate ? daysBetween(supDate) : 0;
  const sinceCustomer = daysBetween(placed);
  const ship = shippedAt(o);
  const inTransitDays = ship ? daysBetween(ship) : 0;
  const item = o.items[0];
  const style = sup ? SRC_STYLE[sup.source] : null;
  const waitingStage = stage === 'tracking' || stage === 'ship';
  const trackingWait = stage === 'tracking';
  const rto = stage === 'rto';
  const transit = stage === 'transit' || rto;
  const afterDelivery = stage === 'delivered' || stage === 'return';
  const deliveredDays = deliveredAt ? Math.max(daysBetween(deliveredAt), 0) : 0;
  const leftTone = left <= 0 ? 'bg-red-100 text-red-700' : left <= 2 ? 'bg-amber-100 text-amber-800' : 'bg-sky-100 text-sky-800';

  return (
    <article className={`overflow-hidden rounded-xl border bg-gradient-to-br ${S.card} shadow-sm`}>
      <div className={`h-1 ${S.bar}`} />
      <div className="p-3">
        <div className="flex items-start gap-3">
          {item?.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.image_url} alt="" className="h-14 w-14 shrink-0 rounded-lg border border-border/60 object-cover" />
          ) : (
            <div className="h-14 w-14 shrink-0 rounded-lg bg-muted" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{item?.product_name || 'Product'}{o.items.length > 1 ? ` +${o.items.length - 1}` : ''}</p>
            <p className="truncate text-xs text-muted-foreground">{o.customer_name || 'Guest'} · #{o.id.slice(0, 8).toUpperCase()}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              {storeOf(o.id).name && (
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-white">{storeOf(o.id).name}</span>
              )}
              {sup && style && (onSaved ? (
                <SupplierOrderControl
                  order={o}
                  onSaved={onSaved}
                  renderTrigger={(openPopup) => (
                    <button
                      type="button"
                      onClick={openPopup}
                      title="Supplier order edit karein"
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold underline-offset-2 hover:underline ${style.chip}`}
                    >
                      {SUPPLIER_LABEL[sup.source]}
                    </button>
                  )}
                />
              ) : (
                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${style.chip}`}>{SUPPLIER_LABEL[sup.source]}</span>
              ))}
              {!sup && onSaved && (
                <SupplierOrderControl
                  order={o}
                  onSaved={onSaved}
                  renderTrigger={(openPopup) => (
                    <button
                      type="button"
                      onClick={openPopup}
                      title="Supplier / cost price save karein"
                      className="rounded-full border border-dashed border-slate-400 bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-white"
                    >
                      Supplier entry nahi · daalein
                    </button>
                  )}
                />
              )}
              {sup?.meesho_order_id && <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px]">#{sup.meesho_order_id}</span>}
              {trackingOf(sup) && <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] text-emerald-800">🚚 {trackingOf(sup)}</span>}
              {transit && courier && (
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${rto ? 'bg-red-600 text-white' : 'bg-sky-100 text-sky-800'}`}>{courier}</span>
              )}
            </div>
          </div>
          {waitingStage && (
            <span className={`shrink-0 rounded-lg px-2 py-1 text-center text-[10px] font-bold leading-tight ${ageTone(waited)}`}>
              <span className="block text-base">{Math.max(waited, 0)}</span>din se<br />wait
            </span>
          )}
          {transit && (
            <span className={`shrink-0 rounded-lg px-2 py-1 text-center text-[10px] font-bold leading-tight ${rto ? 'bg-red-100 text-red-700' : transitTone(inTransitDays)}`}>
              <span className="block text-base">{Math.max(inTransitDays, 0)}</span>din se<br />raaste me
            </span>
          )}
          {stage === 'delivered' && (
            <span className={`shrink-0 rounded-lg px-2 py-1 text-center text-[10px] font-bold leading-tight ${leftTone}`}>
              <span className="block text-base">{Math.max(left, 0)}</span>din return<br />baaki
            </span>
          )}
          {stage === 'return' && (
            <span className="shrink-0 rounded-lg bg-orange-100 px-2 py-1 text-center text-[10px] font-bold leading-tight text-orange-800">
              <span className="block text-base">↩</span>return<br />aaya
            </span>
          )}
        </div>

        {/* Progress: customer -> supplier -> ship (-> delivered) */}
        <ol className="mt-3 grid grid-cols-3 gap-1.5 text-center">
          <TimelineStat
            icon={<span className="flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground"><ShoppingBag className="h-2.5 w-2.5" /></span>}
            label="Customer"
            big={sinceCustomer <= 0 ? 'Aaj' : String(sinceCustomer)}
            unit={sinceCustomer <= 0 ? '' : 'din pehle'}
            date={shortDate(placed)}
          />
          {!afterDelivery && (supDate && style ? (
            <TimelineStat
              icon={<span className={`flex h-4 w-4 items-center justify-center rounded-full text-white ${style.accent}`}><Store className="h-2.5 w-2.5" /></span>}
              label="Supplier"
              big={waited <= 0 ? 'Aaj' : String(waited)}
              unit={waited <= 0 ? '' : 'din pehle'}
              date={shortDate(supDate)}
            />
          ) : (
            <TimelineStat
              muted
              icon={<span className="flex h-4 w-4 items-center justify-center rounded-full border-2 border-dashed border-muted-foreground/40 text-muted-foreground"><Store className="h-2.5 w-2.5" /></span>}
              label="Supplier"
              big="–"
              unit="entry nahi"
              date=""
            />
          ))}
          {waitingStage ? (
            <TimelineStat
              muted
              icon={<span className="flex h-4 w-4 items-center justify-center rounded-full border-2 border-dashed border-muted-foreground/40 text-muted-foreground"><Truck className="h-2.5 w-2.5" /></span>}
              label="Ship"
              big="–"
              unit={trackingWait ? 'tracking baaki' : 'ship baaki'}
              date={trackingWait ? 'Meesho se aana baaki' : trackingOf(sup) ? 'tracking mil gayi' : 'abhi nahi'}
            />
          ) : (
            <TimelineStat
              icon={<span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white"><Truck className="h-2.5 w-2.5" /></span>}
              label="Ship"
              big={ship ? String(Math.max(daysBetween(supDate ?? placed, ship), 0)) : '✓'}
              unit={ship ? (supDate ? 'din me ship' : 'din me ship (order se)') : 'ship ho gaya'}
              date={ship ? shortDate(ship) : ''}
            />
          )}
          {afterDelivery && deliveredAt && (
            <TimelineStat
              icon={<span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white"><CheckCircle2 className="h-2.5 w-2.5" /></span>}
              label="Delivered"
              big={deliveredDays <= 0 ? 'Aaj' : String(deliveredDays)}
              unit={deliveredDays <= 0 ? '' : 'din pehle'}
              date={shortDate(deliveredAt)}
            />
          )}
        </ol>

        {stage === 'transit' && (
          <p className="mt-2 rounded-md bg-sky-50 px-2 py-1 text-center text-[11px] font-semibold text-sky-800">
            Delivered baaki · customer tak pahunch raha hai
          </p>
        )}
        {stage === 'transit' && <TransitProgress order={o} fallbackExpected={o.expected_delivery_date} />}
        {rto && <TransitProgress order={o} mode="rto" returned={o.status === 'returned'} />}
        {stage === 'delivered' && <TransitProgress order={o} returned />}
        {waitingStage && <PendingProgress trackingWait={trackingWait} />}
        {rto && (
          <p className="mt-2 rounded-md bg-red-100 px-2 py-1 text-center text-[11px] font-semibold text-red-700">
            {o.status === 'returned' ? 'Parcel wapas aa gaya (RTO)' : 'Courier ne parcel wapas bheja (RTO)'}
          </p>
        )}
        {stage === 'delivered' && (
          <p className={`mt-2 rounded-md px-2 py-1 text-center text-[11px] font-semibold ${leftTone}`}>
            Return window · {left <= 0 ? 'aaj aakhri din' : `${left} din baaki`}
          </p>
        )}
        {stage === 'return' && (
          <p className="mt-2 rounded-md bg-orange-100 px-2 py-1 text-center text-[11px] font-semibold text-orange-800">
            Return aaya · {o._return_status}
            {o._return_refund_status ? ` · refund ${o._return_refund_status}` : ''}
          </p>
        )}

        {computeSupplierProfit(o, costOf(o), sup?.extra_shipping) && (
          <div className="mt-2"><ProfitBadge order={o} className="w-full justify-center py-1 text-xs" /></div>
        )}

        {plainNote(sup) && <p className="mt-2 truncate text-[11px] italic text-muted-foreground">“{plainNote(sup)}”</p>}

        {trackingWait && onSaved && (
          <SupplierOrderControl
            order={o}
            onSaved={onSaved}
            renderTrigger={(openPopup) => (
              <button
                type="button"
                onClick={openPopup}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-fuchsia-500 py-1.5 text-xs font-semibold text-white hover:bg-fuchsia-600"
              >
                <Truck className="h-3.5 w-3.5" /> Tracking ID daalein
              </button>
            )}
          />
        )}

        <button
          type="button"
          onClick={() => onOpen(o.id)}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-border/70 bg-white/80 py-1.5 text-xs font-medium text-primary hover:bg-white"
        >
          <Search className="h-3.5 w-3.5" /> {waitingStage ? 'Order kholein / ship karein' : 'Order dekhein'}
        </button>
      </div>
    </article>
  );
}

// ── Supplier ko order karna baaki: pichhle 3 din ke bade card, usse purane chhoti list me ──
const PENDING_FRESH_DAYS = 3;

function PayTag({ o }: { o: SupplierUiOrder }) {
  const cod = o.payment_method === 'cod' || o.payment_method === 'partial';
  return (
    <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${cod ? 'bg-amber-100 text-amber-900' : 'bg-green-100 text-green-800'}`}>
      {o.payment_method === 'partial' ? 'Partial' : cod ? 'COD' : 'Prepaid'}
    </span>
  );
}

export function SupplierPendingQueue({
  orders,
  onSaved,
  onOpen,
}: {
  // Sirf wahi orders jinko supplier ko order dena baaki hai (overview getStep 'supplier' se chhaante hue)
  orders: SupplierUiOrder[];
  onSaved: () => void;
  onOpen: (id: string) => void;
}) {
  const aged = orders
    .map((o) => ({ o, age: o.created_at ? Math.max(daysBetween(new Date(o.created_at)), 0) : 0 }))
    .sort((a, b) => b.age - a.age); // sabse purana pehle
  const fresh = aged.filter((x) => x.age <= PENDING_FRESH_DAYS).sort((a, b) => b.age - a.age);
  // 3 din se purane: sabse kam din wale upar (jaise 6 din), sabse purane neeche (jaise 34 din)
  const older = aged.filter((x) => x.age > PENDING_FRESH_DAYS).sort((a, b) => a.age - b.age);
  if (aged.length === 0) return null;

  return (
    <section className="grid min-w-0 grid-cols-1 gap-4 rounded-2xl border border-amber-300/60 bg-gradient-to-br from-amber-50 via-background to-background p-3 shadow-sm sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-500 text-white">
            <Store className="h-4 w-4" />
          </span>
          <div>
            <h2 className="font-serif text-base font-bold leading-tight text-primary sm:text-lg">Supplier ko order karna baaki</h2>
            <p className="text-[11px] text-muted-foreground">Order dene ke baad ye &quot;Supplier ko order ho gaya&quot; me chala jayega</p>
          </div>
        </div>
        <span className="rounded-full bg-amber-500 px-2.5 py-1 text-xs font-bold text-white">{aged.length}</span>
      </div>

      {/* Pichhle 3 din: bade card */}
      {fresh.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold text-muted-foreground">Pichhle {PENDING_FRESH_DAYS} din ke orders ({fresh.length})</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {fresh.map(({ o, age }) => {
              const item = o.items[0];
              return (
                <article key={o.id} className="overflow-hidden rounded-xl border border-amber-200 bg-white/90 shadow-sm">
                  <div className="h-1 bg-amber-400" />
                  <div className="p-3">
                    <div className="flex items-start gap-3">
                      {item?.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.image_url} alt="" className="h-14 w-14 shrink-0 rounded-lg border border-border/60 object-cover" />
                      ) : (
                        <div className="h-14 w-14 shrink-0 rounded-lg bg-muted" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 break-words text-sm font-semibold">{item?.product_name || 'Product'}{o.items.length > 1 ? ` +${o.items.length - 1}` : ''}</p>
                        <p className="truncate text-xs text-muted-foreground">{o.customer_name || 'Guest'} · #{o.id.slice(0, 8).toUpperCase()}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {storeOf(o.id).name && (
                            <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-white">{storeOf(o.id).name}</span>
                          )}
                          <PayTag o={o} />
                          <span className="text-[11px] font-semibold">{inr(Number(o.total_amount) || 0)}</span>
                        </div>
                      </div>
                      <span className={`shrink-0 rounded-lg px-2 py-1 text-center text-[10px] font-bold leading-tight ${ageTone(age)}`}>
                        <span className="block text-base">{age}</span>din<br />pehle
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button type="button" onClick={() => onOpen(o.id)} className="inline-flex items-center rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground hover:opacity-90">
                      Order dekhein
                    </button>
                      <SupplierOrderControl order={o} onSaved={onSaved} />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* 3 din se purane: chhoti list */}
      {older.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold text-red-700">{PENDING_FRESH_DAYS} din se purane, jaldi karein ({older.length})</p>
          <ul className="grid grid-cols-1 gap-2">
            {older.map(({ o, age }) => {
              const item = o.items[0];
              return (
                <li key={o.id} className="grid min-w-0 grid-cols-[2.5rem_minmax(0,1fr)] items-start gap-x-3 gap-y-2 rounded-lg border border-red-200 bg-red-50/60 p-2.5 text-[11px] sm:flex sm:flex-wrap sm:items-center sm:gap-y-1 sm:px-2.5 sm:py-1.5">
                  {item?.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.image_url} alt="" className="h-10 w-10 shrink-0 rounded border border-border/60 object-cover sm:h-8 sm:w-8" />
                  ) : (
                    <div className="h-10 w-10 shrink-0 rounded bg-muted sm:h-8 sm:w-8" />
                  )}
                  <div className="min-w-0 sm:flex-1 sm:basis-40">
                    <p className="line-clamp-2 break-words text-xs font-semibold sm:truncate">{item?.product_name || 'Product'}{o.items.length > 1 ? ` +${o.items.length - 1}` : ''}</p>
                    <p className="truncate text-muted-foreground">
                      {o.customer_name || 'Guest'} · #{o.id.slice(0, 8).toUpperCase()}
                      {storeOf(o.id).name ? ` · ${storeOf(o.id).name}` : ''}
                    </p>
                  </div>
                  <div className="col-span-2 flex flex-wrap items-center gap-2 sm:contents">
                    <PayTag o={o} />
                    <span className="font-semibold">{inr(Number(o.total_amount) || 0)}</span>
                    <span className="rounded-full bg-red-100 px-2 py-0.5 font-bold text-red-700">{age} din purana</span>
                  </div>
                  <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-2 sm:col-auto">
                    <button type="button" onClick={() => onOpen(o.id)} className="inline-flex items-center rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground hover:opacity-90">
                      Order dekhein
                    </button>
                    <SupplierOrderControl order={o} onSaved={onSaved} />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
