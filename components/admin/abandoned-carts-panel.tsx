'use client';
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Loader2, Mail, MailOpen, MessageCircle, MousePointerClick, RefreshCw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { inr } from '@/lib/supplier-order';
import { useAdminFocus } from '@/components/admin/use-admin-focus';

type Store = { id: string; name: string; domain: string; connected: boolean };

type Cart = {
  id: string;
  email: string | null;
  phone: string | null;
  items: any[];
  cart_value: number;
  last_activity_at: string;
  recovery_email_sent: boolean;
  recovery_stage?: number;
  recovered: boolean;
  existing_order?: { id: string; status: string; created_at: string } | null;
  prior_order_count?: number;
  prior_order_last_item?: string | null;
};

// Cart + kis store ka hai
type Row = Cart & { storeId: string; storeName: string; storeDomain: string; key: string };

type EmailLog = {
  id: string;
  sequence_number: number;
  subject: string;
  coupon_code: string | null;
  sent_at: string;
  opened_at: string | null;
  open_count: number;
  clicked_at: string | null;
  click_count: number;
  converted: boolean;
};

// Browser ki memory me (page badalne par turant dikhe), reload par saaf
let CACHE: Record<string, Cart[]> = {};

const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function ago(iso: string): string {
  const mins = Math.max(Math.round((Date.now() - new Date(iso).getTime()) / 60000), 0);
  if (mins < 60) return `${mins} min pehle`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} ghante pehle`;
  const days = Math.round(hrs / 24);
  return `${days} din pehle`;
}

// Photo ka poora address (kuch stores aadha /media/... address save karte hain)
function imgUrl(it: any, domain: string): string | null {
  const raw = it?.image_url || it?.image || it?.images?.[0] || null;
  if (!raw || typeof raw !== 'string') return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('/')) return domain + raw;
  return null;
}

function describeItem(it: any): string {
  const name = it?.product_name || it?.name || 'Item';
  const size = it?.size ? `, Size: ${it.size}` : '';
  const color = it?.color ? `, Color: ${it.color}` : '';
  const qty = it?.quantity && it.quantity > 1 ? ` x${it.quantity}` : '';
  return `${name}${size}${color}${qty}`;
}

// wa.me click-to-chat link (store ka apna naam aur cart-link ke saath). Phone sahi na ho to null.
function whatsappLink(c: Row): string | null {
  if (!c.phone) return null;
  let digits = c.phone.replace(/\D/g, '');
  if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  if (!/^[6-9][0-9]{9}$/.test(digits)) return null;
  const items = c.items || [];
  const lines = items.slice(0, 5).map((it) => `• ${describeItem(it)}`).join('\n');
  const parts = [
    `Hello, this is ${c.storeName}.`,
    `We noticed you left ${items.length > 1 ? 'the following items' : 'the following item'} in your cart${c.cart_value ? ` (total value ${inr(c.cart_value)})` : ''}:`,
    lines || null,
    `You can complete your order here: ${c.storeDomain}/cart-link/${c.id}`,
    `Checkout is fully secure, Cash on Delivery is available, and we offer an easy 7-day return/exchange window.`,
    `Please feel free to reply to this message if you have any questions, we're happy to help.`,
  ].filter(Boolean);
  return `https://wa.me/91${digits}?text=${encodeURIComponent(parts.join('\n\n'))}`;
}

function EmailHistory({ storeId, cartId }: { storeId: string; cartId: string }) {
  const [emails, setEmails] = useState<EmailLog[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const res = await fetch(`/api/store/${storeId}/admin/abandoned-carts/${cartId}/emails`, { cache: 'no-store' });
        const body = await res.json().catch(() => ({}));
        if (!live) return;
        if (!res.ok) setFailed(true);
        else setEmails(body.emails ?? []);
      } catch {
        if (live) setFailed(true);
      }
    })();
    return () => {
      live = false;
    };
  }, [storeId, cartId]);

  if (failed) return <p className="text-xs text-red-600">Email history load nahi hui.</p>;
  if (!emails) return <p className="flex items-center gap-1 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> Email history…</p>;
  if (emails.length === 0) return <p className="text-xs text-muted-foreground">Abhi tak koi email nahi gayi.</p>;
  return (
    <ul className="space-y-1.5">
      {emails.map((e) => (
        <li key={e.id} className="rounded-md border border-border/60 bg-white/70 px-2 py-1.5 text-xs">
          <p className="truncate font-semibold">
            #{e.sequence_number} · {e.subject}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-muted-foreground">
            <span>Bheji: {when(e.sent_at)}</span>
            {e.coupon_code && <span className="font-mono">{e.coupon_code}</span>}
            {e.opened_at && (
              <span className="flex items-center gap-0.5 text-blue-700">
                <MailOpen className="h-3 w-3" /> Opened{e.open_count > 1 ? ` ×${e.open_count}` : ''}
              </span>
            )}
            {e.clicked_at && (
              <span className="flex items-center gap-0.5 text-violet-700">
                <MousePointerClick className="h-3 w-3" /> Clicked{e.click_count > 1 ? ` ×${e.click_count}` : ''}
              </span>
            )}
            {e.converted && <span className="font-semibold text-emerald-700">Order hua ✓</span>}
          </p>
        </li>
      ))}
    </ul>
  );
}

function CartCard({ c, sending, onSend }: { c: Row; sending: boolean; onSend: (c: Row) => void }) {
  const [open, setOpen] = useState(false);
  const [force, setForce] = useState(false);
  const stage = c.recovery_stage ?? 0;
  const items = c.items || [];
  const wa = !c.recovered ? whatsappLink(c) : null;
  const ordered = !c.recovered && !!c.existing_order && !force;

  return (
    <article data-focus-id={c.key} className={`min-w-0 overflow-hidden rounded-xl border bg-white shadow-sm ${c.recovered ? 'border-emerald-200' : ordered ? 'border-emerald-100' : 'border-amber-200'}`}>
      <div className={`h-1 ${c.recovered ? 'bg-emerald-400' : stage > 0 ? 'bg-blue-400' : 'bg-amber-400'}`} />
      <div className="p-3">
        <div className="flex items-start gap-3">
          <div className="flex shrink-0 -space-x-2">
            {items.slice(0, 3).map((it, i) => {
              const src = imgUrl(it, c.storeDomain);
              return src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={src} alt="" className="h-12 w-12 rounded-lg border-2 border-white object-cover shadow-sm" />
              ) : (
                <span key={i} className="flex h-12 w-12 items-center justify-center rounded-lg border-2 border-white bg-muted text-[9px] text-muted-foreground">No img</span>
              );
            })}
            {items.length === 0 && <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-muted text-[9px] text-muted-foreground">0 item</span>}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{c.email || '—'}</p>
            {c.phone && <p className="truncate text-xs text-muted-foreground">{c.phone}</p>}
            <div className="mt-1 flex flex-wrap items-center gap-1">
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-white">{c.storeName}</span>
              {!!c.prior_order_count && (
                <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-medium text-violet-700 ring-1 ring-violet-200" title={c.prior_order_last_item ?? undefined}>
                  Repeat customer · {c.prior_order_count + 1} orders
                </span>
              )}
            </div>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-base font-extrabold tabular-nums">{inr(c.cart_value || 0)}</p>
            <p className="text-[10px] text-muted-foreground">{ago(c.last_activity_at)}</p>
          </div>
        </div>

        <p className="mt-2 truncate text-[11px] text-muted-foreground">
          {items.length} item{items.length === 1 ? '' : 's'}
          {items[0] ? ` · ${describeItem(items[0])}` : ''}
          {' · '}
          {when(c.last_activity_at)}
        </p>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {c.recovered ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
              <CheckCircle2 className="h-3 w-3" /> Recovered
            </span>
          ) : stage > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-medium text-blue-800">
              <Mail className="h-3 w-3" /> {stage}/3 emails sent
            </span>
          ) : (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">Not contacted</span>
          )}
          {!c.recovered && c.existing_order && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200"
              title={`Order ${c.existing_order.id.slice(0, 8)} · ${c.existing_order.status}`}
            >
              <CheckCircle2 className="h-3 w-3" /> Already ordered
            </span>
          )}
        </div>

        {!c.recovered &&
          (ordered ? (
            <div className="mt-2 text-xs text-muted-foreground">
              Lagta hai order <span className="font-mono">#{c.existing_order!.id.slice(0, 8)}</span> ({new Date(c.existing_order!.created_at).toLocaleDateString('en-IN')}) ho chuka hai, recovery ki zaroorat nahi.{' '}
              <button type="button" className="underline hover:text-foreground" onClick={() => setForce(true)}>
                Phir bhi contact karein
              </button>
            </div>
          ) : (
            <div className="mt-2 flex flex-wrap gap-2">
              {c.email && stage < 3 && (
                <Button size="sm" variant="outline" disabled={sending} onClick={() => onSend(c)}>
                  {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : stage === 0 ? 'Send recovery email' : `Send email ${stage + 1}`}
                </Button>
              )}
              {wa && (
                <Button size="sm" variant="outline" asChild>
                  <a href={wa} target="_blank" rel="noopener noreferrer">
                    <MessageCircle className="mr-1.5 h-3.5 w-3.5" /> Send WhatsApp
                  </a>
                </Button>
              )}
            </div>
          ))}

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg border border-border/70 bg-white/80 py-1 text-xs font-medium text-primary hover:bg-white"
        >
          {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />} {open ? 'Band karein' : 'Items aur email history'}
        </button>

        {open && (
          <div className="mt-2 space-y-3">
            <ul className="space-y-1.5">
              {items.map((it, i) => {
                const src = imgUrl(it, c.storeDomain);
                return (
                  <li key={i} className="flex items-center gap-2 text-xs">
                    {src ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={src} alt="" className="h-9 w-9 shrink-0 rounded border border-border/60 object-cover" />
                    ) : (
                      <span className="h-9 w-9 shrink-0 rounded bg-muted" />
                    )}
                    <span className="min-w-0 flex-1 truncate">{describeItem(it)}</span>
                    {it?.price ? <span className="shrink-0 font-semibold tabular-nums">{inr(Number(it.price))}</span> : null}
                  </li>
                );
              })}
            </ul>
            <EmailHistory storeId={c.storeId} cartId={c.id} />
          </div>
        )}
      </div>
    </article>
  );
}

const PAGE = 30;

export default function AbandonedCartsPanel({ stores }: { stores: Store[] }) {
  const [byStore, setByStore] = useState<Record<string, Cart[]>>(() => ({ ...CACHE }));
  const [loading, setLoading] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [storeFilter, setStoreFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'new' | 'sent' | 'recovered'>('all');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [sendingKey, setSendingKey] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    const failed: string[] = [];
    await Promise.all(
      stores.map(async (store) => {
        if (!store.connected) {
          failed.push(`${store.name}: abhi connect nahi hai (Vercel env baaki)`);
          return;
        }
        try {
          const res = await fetch(`/api/store/${store.id}/admin/abandoned-carts`, { cache: 'no-store' });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(body.error || `${store.name}: carts load nahi hue (${res.status})`);
          CACHE = { ...CACHE, [store.id]: body.carts ?? [] };
          setByStore({ ...CACHE });
        } catch (err) {
          failed.push(err instanceof Error ? err.message : `${store.name}: carts load nahi hue`);
        }
      })
    );
    setProblems(failed);
    setLoading(false);
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, []);

  const all: Row[] = useMemo(() => {
    const rows: Row[] = [];
    for (const s of stores) {
      for (const c of byStore[s.id] ?? []) rows.push({ ...c, storeId: s.id, storeName: s.name, storeDomain: s.domain, key: `${s.id}:${c.id}` });
    }
    return rows.sort((a, b) => String(b.last_activity_at).localeCompare(String(a.last_activity_at)));
  }, [byStore, stores]);

  // Notification bell se aaye hue cart par jaana: filter saaf karo, list itni lambi karo ki wo dikhe
  const focusId = useAdminFocus(!loading && all.length > 0);
  useEffect(() => {
    if (!focusId) return;
    const idx = all.findIndex((c) => c.key === focusId);
    if (idx < 0) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setStoreFilter('all');
    setStatusFilter('all');
    setQuery('');
    setLimit((n) => Math.max(n, idx + 1));
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [focusId, all]);

  const inStore = storeFilter === 'all' ? all : all.filter((c) => c.storeId === storeFilter);
  const active = inStore.filter((c) => !c.recovered);
  const recovered = inStore.filter((c) => c.recovered);
  const potential = active.reduce((s, c) => s + (c.cart_value || 0), 0);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    return inStore.filter((c) => {
      if (statusFilter === 'recovered' && !c.recovered) return false;
      if (statusFilter === 'sent' && (c.recovered || !(c.recovery_stage ?? 0))) return false;
      if (statusFilter === 'new' && (c.recovered || (c.recovery_stage ?? 0) > 0)) return false;
      if (!q) return true;
      return (c.email ?? '').toLowerCase().includes(q) || (qDigits.length >= 3 && (c.phone ?? '').replace(/\D/g, '').includes(qDigits));
    });
  }, [inStore, statusFilter, query]);

  const send = async (c: Row) => {
    setSendingKey(c.key);
    try {
      const res = await fetch(`/api/store/${c.storeId}/admin/abandoned-carts/${c.id}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Email nahi gayi');
      toast.success(`${c.storeName}: recovery email bhej di`);
      // Sirf us store ke carts dobara
      const r2 = await fetch(`/api/store/${c.storeId}/admin/abandoned-carts`, { cache: 'no-store' });
      const b2 = await r2.json().catch(() => ({}));
      if (r2.ok) {
        CACHE = { ...CACHE, [c.storeId]: b2.carts ?? [] };
        setByStore({ ...CACHE });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Email nahi gayi');
    } finally {
      setSendingKey(null);
    }
  };

  const chips: { id: string; label: string; count: number }[] = [
    { id: 'all', label: 'Sab', count: all.filter((c) => !c.recovered).length },
    ...stores.map((s) => ({ id: s.id, label: s.name, count: all.filter((c) => c.storeId === s.id && !c.recovered).length })),
  ];
  const statuses: { id: typeof statusFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'new', label: 'Not contacted' },
    { id: 'sent', label: 'Email gayi' },
    { id: 'recovered', label: 'Recovered' },
  ];

  return (
    <div className="grid min-w-0 gap-4">
      {problems.length > 0 && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {problems.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
      )}

      {/* Store chips */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {chips.map((ch) => (
          <button
            key={ch.id}
            type="button"
            onClick={() => {
              setStoreFilter(ch.id);
              setLimit(PAGE);
            }}
            className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition ${
              storeFilter === ch.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:bg-muted'
            }`}
          >
            {ch.label} <span className="opacity-70">({ch.count})</span>
          </button>
        ))}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        {[
          { label: 'Active carts', value: String(active.length) },
          { label: 'Recovered', value: String(recovered.length) },
          { label: 'Potential value', value: inr(potential) },
        ].map((s) => (
          <div key={s.label} className="min-w-0 rounded-xl border bg-card p-3 shadow-sm">
            <p className="truncate text-[11px] text-muted-foreground">{s.label}</p>
            <p className="mt-1 truncate text-lg font-extrabold tabular-nums sm:text-2xl">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Search + status */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Email ya phone se dhoondhein" className="pl-9" />
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md border bg-card px-3 py-2 text-xs font-medium hover:bg-muted disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Refresh
        </button>
      </div>
      <div className="flex gap-1.5 overflow-x-auto">
        {statuses.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => {
              setStatusFilter(s.id);
              setLimit(PAGE);
            }}
            className={`shrink-0 rounded-md border px-2.5 py-1 text-xs font-medium ${statusFilter === s.id ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border bg-card text-muted-foreground hover:bg-muted'}`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* List */}
      {all.length === 0 && loading ? (
        <div className="space-y-3">
          <div className="h-28 animate-pulse rounded-xl bg-muted" />
          <div className="h-28 animate-pulse rounded-xl bg-muted" />
        </div>
      ) : shown.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Koi cart nahi mila.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {shown.slice(0, limit).map((c) => (
              <CartCard key={c.key} c={c} sending={sendingKey === c.key} onSend={send} />
            ))}
          </div>
          {shown.length > limit && (
            <button
              type="button"
              onClick={() => setLimit((n) => n + PAGE)}
              className="rounded-lg border bg-card py-2 text-sm font-medium text-primary hover:bg-muted"
            >
              Aur {Math.min(PAGE, shown.length - limit)} dikhayein ({shown.length - limit} baaki)
            </button>
          )}
        </>
      )}
      <p className="text-center text-[11px] text-muted-foreground">
        Har store ke latest 200 carts. Customize &amp; send aur Sequence Settings us store ke apne admin me hi hain.
      </p>
    </div>
  );
}
