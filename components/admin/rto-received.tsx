'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { siteOf } from '@/lib/store-context';

// Order id -> parcel haath me kab mila. Save Master ke Supabase me (/api/rto-received).
export type RtoMap = Record<string, string>;
const EVENT = 'master-rto-received';

export function useRtoReceived() {
  const [map, setMap] = useState<RtoMap>({});
  const [setupNeeded, setSetupNeeded] = useState(false);

  useEffect(() => {
    const onChange = (e: Event) => {
      const { orderId, receivedAt } = (e as CustomEvent<{ orderId: string; receivedAt: string | null }>).detail;
      setMap((m) => {
        const next = { ...m };
        if (receivedAt) next[orderId] = receivedAt;
        else delete next[orderId];
        return next;
      });
    };
    window.addEventListener(EVENT, onChange);
    fetch('/api/rto-received', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return;
        const body = await res.json();
        setMap(Object.fromEntries((body.rows ?? []).map((r: { store_order_id: string; received_at: string }) => [r.store_order_id, r.received_at])));
        setSetupNeeded(!!body.setupNeeded);
      })
      .catch(() => {});
    return () => window.removeEventListener(EVENT, onChange);
  }, []);

  return { map, setupNeeded };
}

export function RtoControl({ orderId, courier, receivedAt }: { orderId: string; courier?: string; receivedAt?: string }) {
  const [busy, setBusy] = useState(false);

  const save = async (received: boolean) => {
    if (!received && !window.confirm('"Parcel mil gaya" ka mark hatana hai?')) return;
    setBusy(true);
    try {
      const res = await fetch('/api/rto-received', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteId: siteOf(orderId), orderId, received }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Save nahi hua');
      window.dispatchEvent(new CustomEvent(EVENT, { detail: { orderId, receivedAt: body.receivedAt } }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Save nahi hua');
    } finally {
      setBusy(false);
    }
  };

  const arrived = /rto delivered/i.test(courier ?? '');
  const badge = receivedAt
    ? { text: `Parcel mil gaya · ${new Date(receivedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`, cls: 'bg-green-100 text-green-800' }
    : arrived
      ? { text: 'RTO deliver ho gaya, check karo', cls: 'bg-red-100 text-red-700' }
      : { text: 'RTO wapas aa raha hai', cls: 'bg-amber-100 text-amber-900' };

  return (
    <div className="mt-2 grid justify-items-start gap-1.5">
      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>{badge.text}</span>
      <button
        type="button"
        disabled={busy}
        onClick={() => save(!receivedAt)}
        className="rounded-md border border-border bg-card px-2 py-1 text-[11px] font-medium hover:bg-muted disabled:opacity-50"
      >
        {receivedAt ? 'Mark hatao' : 'Parcel mil gaya ✓'}
      </button>
    </div>
  );
}
