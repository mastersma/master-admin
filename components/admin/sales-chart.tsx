'use client';

import { useMemo, useState } from 'react';
import { formatINR } from '@/lib/format';
import { siteOf } from '@/lib/store-context';

// Orders page ke sabse upar: din-ba-din sale / orders ka chart, store ke hisaab se rang.
// Ye sirf dikhata hai (kuch change nahi karta). Cancel aur fail hue orders ginti me nahi.

type ChartOrder = {
  id: string;
  total_amount: number;
  status: string;
  created_at?: string;
};

type Metric = 'sale' | 'orders';
type Range = 7 | 14 | 30;

// Neeche se upar ka order: Suti, Misha, Aruhi
const STORES: { id: string; name: string; color: string }[] = [
  { id: 'suti', name: 'SutiSaree', color: '#3b8be0' },
  { id: 'misha', name: 'Mishaboutique', color: '#d95b33' },
  { id: 'aruhi', name: 'AruhiHandlooms', color: '#1c9f75' },
];

const BAR_AREA = 220; // px, bars ke liye jagah

function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function pctLabel(n: number) {
  return `${n > 0 ? '+' : ''}${Math.round(n)}%`;
}

export default function SalesChart({ orders }: { orders: ChartOrder[] }) {
  const [metric, setMetric] = useState<Metric>('orders');
  const [range, setRange] = useState<Range>(30);
  const [active, setActive] = useState<number | null>(null);

  const { days, today30, kal, today } = useMemo(() => {
    const live = orders.filter((o) => o.status !== 'cancelled' && o.status !== 'failed' && o.created_at);
    const now = startOfDay(new Date());

    // Pichhle 30 din (aaj tak), purana pehle
    const list = Array.from({ length: 30 }, (_, i) => {
      const date = new Date(now);
      date.setDate(now.getDate() - (29 - i));
      return {
        date,
        key: dayKey(date),
        count: {} as Record<string, number>,
        value: {} as Record<string, number>,
        totalCount: 0,
        totalValue: 0,
      };
    });
    const byKey = new Map(list.map((d) => [d.key, d]));

    for (const o of live) {
      const t = new Date(o.created_at as string);
      if (Number.isNaN(t.getTime())) continue;
      const day = byKey.get(dayKey(t));
      if (!day) continue;
      const store = siteOf(o.id) || 'other';
      const v = Number(o.total_amount) || 0;
      day.count[store] = (day.count[store] ?? 0) + 1;
      day.value[store] = (day.value[store] ?? 0) + v;
      day.totalCount += 1;
      day.totalValue += v;
    }

    return {
      days: list,
      today: list[list.length - 1],
      kal: list[list.length - 2],
      today30: {
        count: list.reduce((t, d) => t + d.totalCount, 0),
        value: list.reduce((t, d) => t + d.totalValue, 0),
      },
    };
  }, [orders]);

  const shown = days.slice(30 - range);
  const pick = (d: (typeof days)[number], store: string) => (metric === 'sale' ? d.value[store] : d.count[store]) ?? 0;
  const dayTotal = (d: (typeof days)[number]) => (metric === 'sale' ? d.totalValue : d.totalCount);
  const max = Math.max(1, ...shown.map(dayTotal));
  const fmt = (n: number) => (metric === 'sale' ? formatINR(n) : `${n}`);

  const headline = metric === 'sale' ? formatINR(today.totalValue) : `${today.totalCount} orders`;
  const todayNum = dayTotal(today);
  const kalNum = dayTotal(kal);
  const change = kalNum > 0 ? ((todayNum - kalNum) / kalNum) * 100 : null;

  // Label har kuch bars par, taaki bheed na ho
  const labelEvery = range === 7 ? 1 : range === 14 ? 2 : 3;

  const btn = 'rounded-lg border px-4 py-2 text-sm transition';
  const on = 'border-primary bg-primary text-primary-foreground';
  const off = 'border-border bg-card text-foreground hover:bg-muted';

  const extraStores = useMemo(() => {
    const known = new Set(STORES.map((s) => s.id));
    const extra = new Set<string>();
    for (const d of days) for (const k of Object.keys(d.count)) if (!known.has(k)) extra.add(k);
    return [...extra];
  }, [days]);
  const stack = [...STORES.map((s) => s.id), ...extraStores];
  const colorOf = (id: string) => STORES.find((s) => s.id === id)?.color ?? '#94a3b8';

  return (
    <section className="rounded-2xl border border-border/60 bg-card p-4 sm:p-6" aria-label="Sale chart">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">Aaj ki total sale</p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <p className="text-3xl font-bold tracking-tight sm:text-4xl">{headline}</p>
            {change !== null && (
              <span
                className={`rounded-lg px-2.5 py-1 text-sm font-medium ${
                  change < 0 ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'
                }`}
              >
                {pctLabel(change)} kal se
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Pichhle 30 din: {today30.count} orders · {formatINR(today30.value)} · kal: {kal.totalCount} orders ·{' '}
            {formatINR(kal.totalValue)}
          </p>
        </div>

        <div className="flex flex-col items-end gap-2">
          <div className="flex gap-2">
            <button type="button" className={`${btn} ${metric === 'sale' ? on : off}`} onClick={() => setMetric('sale')}>
              Sale ₹
            </button>
            <button type="button" className={`${btn} ${metric === 'orders' ? on : off}`} onClick={() => setMetric('orders')}>
              Orders
            </button>
          </div>
          <div className="flex gap-2">
            {([7, 14, 30] as Range[]).map((r) => (
              <button key={r} type="button" className={`${btn} ${range === r ? on : off}`} onClick={() => setRange(r)}>
                {r} din
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Bars */}
      <div className="mt-6 flex gap-1 border-b border-border/80 sm:gap-1.5" style={{ height: BAR_AREA + 20 }}>
        {shown.map((d, i) => {
          const isToday = d === today;
          const total = dayTotal(d);
          const h = total > 0 ? Math.max(6, (total / max) * BAR_AREA) : 0;
          const segs = stack.filter((s) => pick(d, s) > 0);
          return (
            <div
              key={d.key}
              className="relative flex min-w-0 flex-1 flex-col justify-end"
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
              onClick={() => setActive(active === i ? null : i)}
            >
              {isToday && total > 0 && (
                <span className="mb-1 text-center text-[11px] text-muted-foreground">
                  {metric === 'sale' ? formatINR(total) : total}
                </span>
              )}
              <div
                className={`flex flex-col-reverse overflow-hidden rounded-t-lg ${isToday ? 'ring-2 ring-foreground' : ''}`}
                style={{ height: h }}
              >
                {segs.map((s) => (
                  <div
                    key={s}
                    style={{
                      height: `${(pick(d, s) / total) * 100}%`,
                      backgroundColor: colorOf(s),
                    }}
                  />
                ))}
              </div>

              {active === i && (
                <div
                  className={`pointer-events-none absolute bottom-full z-10 mb-2 w-44 rounded-lg border border-border bg-popover p-2 text-xs shadow-lg ${
                    i > shown.length / 2 ? 'right-0' : 'left-0'
                  }`}
                >
                  <p className="font-semibold">
                    {d.date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                    {isToday ? ' (Aaj)' : ''}: {fmt(total)}
                  </p>
                  {total === 0 && <p className="text-muted-foreground">Koi order nahi</p>}
                  {stack
                    .filter((s) => pick(d, s) > 0)
                    .map((s) => (
                      <p key={s} className="mt-0.5 flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5">
                          <span className="inline-block h-2 w-2 rounded-sm" style={{ backgroundColor: colorOf(s) }} />
                          {STORES.find((x) => x.id === s)?.name ?? s}
                        </span>
                        <span>{fmt(pick(d, s))}</span>
                      </p>
                    ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* X axis labels */}
      <div className="mt-2 flex gap-1 sm:gap-1.5">
        {shown.map((d, i) => {
          const isToday = d === today;
          const show = isToday || ((shown.length - 1 - i) % labelEvery === 0 && shown.length - 1 - i >= 2);
          return (
            <span key={d.key} className="relative h-4 min-w-0 flex-1 text-[11px] text-muted-foreground">
              {show && (
                <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">
                  {isToday ? 'Aaj' : d.date.getDate()}
                </span>
              )}
            </span>
          );
        })}
      </div>

      {/* Legend */}
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
        {STORES.map((s) => (
          <span key={s.id} className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded" style={{ backgroundColor: s.color }} />
            {s.name}
          </span>
        ))}
      </div>
    </section>
  );
}
