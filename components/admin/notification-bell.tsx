'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell } from 'lucide-react';
import { ago } from '@/components/admin/orders-overview';

type Item = {
  key: string;
  type: string;
  title: string;
  message: string;
  section: string;
  ref?: string;
  created_at: string;
  siteId: string;
  siteName: string;
  domain: string;
};

const SEEN_KEY = 'master_notifications_last_seen';
// Store ke database par load kam rakhne ke liye 60 second, aur sirf jab tab dikh raha ho
const POLL_MS = 60_000;

const TAG: Record<string, string> = {
  suti: 'bg-blue-600 text-white',
  misha: 'bg-orange-600 text-white',
  aruhi: 'bg-teal-700 text-white',
};

const ORDER_TYPES = new Set(['order', 'order_paid', 'order_delivered']);

export default function NotificationBell() {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [store, setStore] = useState('all');
  // "Aaj" tab: sirf aaj aaye naye orders
  const [todayOnly, setTodayOnly] = useState(false);
  const [seen, setSeen] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(SEEN_KEY);
    } catch {
      /* storage band ho sakta hai */
    }
    const n = stored ? Number(stored) : NaN;
    setSeen(Number.isFinite(n) ? n : Date.now());
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      const body = await res.json();
      setItems(body.notifications ?? []);
      setProblems(body.problems ?? []);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer) return;
      load();
      timer = setInterval(load, POLL_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const onVis = () => (document.visibilityState === 'visible' ? start() : stop());
    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const unread = seen === null ? 0 : items.filter((n) => Date.parse(n.created_at) > seen).length;

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) load();
    if (!next) markSeen();
  };

  const markSeen = () => {
    const now = Date.now();
    setSeen(now);
    try {
      window.localStorage.setItem(SEEN_KEY, String(now));
    } catch {
      /* ignore */
    }
  };

  const go = (n: Item) => {
    setOpen(false);
    markSeen();
    if (ORDER_TYPES.has(n.type) && n.ref) {
      router.push(`/admin/orders?focus=${encodeURIComponent(n.ref)}`);
      return;
    }
    // Abandoned cart: Master ke apne Abandoned Carts page par, wahi cart highlight hoke
    if (n.type === 'abandoned_cart' && n.ref) {
      router.push(`/admin/abandoned-carts?focus=${encodeURIComponent(`${n.siteId}:${n.ref}`)}`);
      return;
    }
    if (n.type === 'abandoned_cart') {
      router.push('/admin/abandoned-carts');
      return;
    }
    // Baaki cheezein (messages, tickets, returns...) abhi Master me nahi hain: us store ka admin khulega
    const url = `${n.domain}/admin?section=${encodeURIComponent(n.section)}${n.ref ? `&focus=${encodeURIComponent(n.ref)}` : ''}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const stores = Array.from(new Map(items.map((n) => [n.siteId, n.siteName])).entries());
  const isTodayOrder = (n: Item) => {
    const t = new Date(n.created_at);
    if (Number.isNaN(t.getTime())) return false;
    const now = new Date();
    const sameDay =
      t.getFullYear() === now.getFullYear() && t.getMonth() === now.getMonth() && t.getDate() === now.getDate();
    return sameDay && (n.type === 'order' || /new order/i.test(n.title));
  };
  const todayCount = items.filter(isTodayOrder).length;
  const shown = items.filter((n) => (store === 'all' || n.siteId === store) && (!todayOnly || isTodayOrder(n)));

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={unread ? `${unread} naye notifications` : 'Notifications'}
        aria-expanded={open}
        className="relative rounded-md p-2 text-foreground hover:bg-accent"
      >
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-16 z-50 overflow-hidden rounded-xl border border-border bg-card shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[400px]">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <p className="font-serif text-base font-bold text-primary">Notifications</p>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Sab stores · har 60 sec</p>
          </div>

          <div className="flex flex-wrap gap-1.5 border-b border-border px-4 py-2">
            <button
              type="button"
              onClick={() => { setStore('all'); setTodayOnly(false); }}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${store === 'all' && !todayOnly ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted'}`}
            >
              Sab
            </button>
            <button
              type="button"
              onClick={() => setTodayOnly(!todayOnly)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${todayOnly ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted'}`}
            >
              Aaj ({todayCount})
            </button>
            {stores.map(([id, name]) => (
              <button
                key={id}
                type="button"
                onClick={() => setStore(store === id ? 'all' : id)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${store === id ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted'}`}
              >
                {name}
              </button>
            ))}
          </div>

          {(problems.length > 0 || failed) && (
            <div className="border-b border-border bg-amber-50 px-4 py-2 text-[11px] text-amber-900">
              {failed && <p>Notifications load nahi hue, thodi der me dobara try hoga.</p>}
              {problems.map((p) => <p key={p}>{p}</p>)}
            </div>
          )}

          <ul className="max-h-[60vh] overflow-y-auto sm:max-h-[420px]">
            {shown.length === 0 ? (
              <li className="px-4 py-8 text-center text-sm text-muted-foreground">{todayOnly ? 'Aaj abhi tak koi order nahi aaya.' : 'Abhi koi notification nahi hai.'}</li>
            ) : (
              shown.map((n) => {
                const isNew = seen !== null && Date.parse(n.created_at) > seen;
                return (
                  <li key={n.key}>
                    <button
                      type="button"
                      onClick={() => go(n)}
                      className="flex w-full flex-col gap-1 border-b border-border/60 px-4 py-3 text-left hover:bg-muted/60"
                    >
                      <span className="flex items-center gap-2">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${TAG[n.siteId] ?? 'bg-slate-600 text-white'}`}>
                          {n.siteName}
                        </span>
                        <span className="text-sm font-semibold">{n.title}</span>
                        {isNew && <span className="h-2 w-2 rounded-full bg-primary" aria-label="naya" />}
                      </span>
                      <span className="text-xs text-muted-foreground">{n.message}</span>
                      <span className="text-[11px] text-muted-foreground/80">{ago(n.created_at)}</span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
