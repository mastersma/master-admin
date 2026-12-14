'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { siteOf } from '@/lib/store-context';

// Delivered order par review ka haal: WhatsApp se bheja ya nahi, aur customer ne review diya ya nahi.
// Save Master ke Supabase me hota hai (/api/review-tracking), isliye har device par dikhta hai.

export type ReviewRow = { sent: string | null; received: string | null };
export type ReviewMap = Record<string, ReviewRow>;
export type ReviewState = 'pending' | 'sent' | 'received';
export type ReviewAction = 'sent' | 'unsent' | 'received' | 'unreceived';

const EVENT = 'master-review-tracking';

export function reviewStateOf(row?: ReviewRow): ReviewState {
  if (row?.received) return 'received';
  if (row?.sent) return 'sent';
  return 'pending';
}

export async function markReview(orderId: string, action: ReviewAction) {
  const siteId = siteOf(orderId);
  if (!siteId) throw new Error('Store pata nahi chala, page reload karein.');
  const res = await fetch('/api/review-tracking', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ siteId, orderId, action }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.row) throw new Error(body?.error || 'Review mark save nahi hua');
  const row: ReviewRow = { sent: body.row.whatsapp_sent_at ?? null, received: body.row.review_received_at ?? null };
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { orderId, row } }));
  return row;
}

export function useReviewTracking() {
  const [map, setMap] = useState<ReviewMap>({});
  const [setupNeeded, setSetupNeeded] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/review-tracking', { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return;
      const next: ReviewMap = {};
      for (const r of body.rows ?? []) {
        next[String(r.store_order_id)] = { sent: r.whatsapp_sent_at ?? null, received: r.review_received_at ?? null };
      }
      setMap(next);
      setSetupNeeded(!!body.setupNeeded);
    } catch {
      /* agli baar phir */
    }
  }, []);

  useEffect(() => {
    load();
    const onChange = (e: Event) => {
      const d = (e as CustomEvent<{ orderId: string; row: ReviewRow }>).detail;
      if (d) setMap((m) => ({ ...m, [d.orderId]: d.row }));
    };
    window.addEventListener(EVENT, onChange);
    return () => window.removeEventListener(EVENT, onChange);
  }, [load]);

  return { map, setupNeeded };
}

const dateLabel = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '';

// Delivered order ki row me: review ka haal + chhote buttons
export function ReviewControl({ orderId, row, whatsapp }: { orderId: string; row?: ReviewRow; whatsapp?: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const state = reviewStateOf(row);

  const run = async (action: ReviewAction) => {
    setBusy(true);
    try {
      await markReview(orderId, action);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Save nahi hua');
    } finally {
      setBusy(false);
    }
  };

  const badge =
    state === 'received'
      ? { text: `Review mil gaya · ${dateLabel(row?.received ?? null)}`, cls: 'bg-green-100 text-green-800' }
      : state === 'sent'
        ? { text: `WhatsApp review bheja · ${dateLabel(row?.sent ?? null)}`, cls: 'bg-sky-100 text-sky-800' }
        : { text: 'Review baaki', cls: 'bg-amber-100 text-amber-900' };
  const btn = 'rounded-md border border-border bg-card px-2 py-1 text-[11px] font-medium hover:bg-muted disabled:opacity-50';

  return (
    <div className="mt-2 grid gap-1.5">
      <span className={`inline-block w-fit rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>{badge.text}</span>
      <div className="flex flex-wrap items-center gap-1.5">
        {state !== 'received' && whatsapp}
        {state === 'pending' && (
          <button type="button" disabled={busy} className={btn} onClick={() => run('sent')}>
            WhatsApp bheja ✓
          </button>
        )}
        {state === 'sent' && (
          <button type="button" disabled={busy} className={btn} onClick={() => run('unsent')}>
            Bheja wapas lo
          </button>
        )}
        {state !== 'received' ? (
          <button type="button" disabled={busy} className={btn} onClick={() => run('received')}>
            Review mila ✓
          </button>
        ) : (
          <button type="button" disabled={busy} className={btn} onClick={() => run('unreceived')}>
            Review mila wapas lo
          </button>
        )}
      </div>
    </div>
  );
}
