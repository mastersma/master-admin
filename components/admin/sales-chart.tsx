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
  payment_method?: string;
  items?: { quantity?: number | string }[];
  created_at?: string;
};

type Bucket = { count: number; value: number };
const emptyBucket = (): Bucket => ({ count: 0, value: 0 });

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

// Axis ke liye "gol" numbers (1, 2, 5, 10, 20, 50 ...)
function niceStep(raw: number) {
  const pow = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9))));
  const f = raw / pow;
  const m = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return m * pow;
}

function axisMoney(n: number) {
  if (n >= 100000) return `₹${+(n / 100000).toFixed(1)}L`;
  if (n >= 1000) return `₹${+(n / 1000).toFixed(1)}k`;
  return `₹${+n.toFixed(2)}`;
}

function pctLabel(n: number) {
  return `${n > 0 ? '+' : ''}${Math.round(n)}%`;
}

export default function SalesChart({ orders }: { orders: ChartOrder[] }) {
  const [metric, setMetric] = useState<Metric>('sale');
  const [range, setRange] = useState<Range>(7);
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
        cod: emptyBucket(),
        prepaid: emptyBucket(),
        partial: emptyBucket(),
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
      const pay = o.payment_method === 'cod' ? day.cod : o.payment_method === 'partial' ? day.partial : day.prepaid;
      pay.count += 1;
      pay.value += v;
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

  // Aaj ke har order ki chhoti line: store · qty · price · COD/Prepaid
  const todayLines = useMemo(() => {
    const t = dayKey(new Date());
    return orders
      .filter((o) => o.status !== 'cancelled' && o.status !== 'failed' && o.created_at)
      .filter((o) => dayKey(new Date(o.created_at as string)) === t)
      .sort((a, b) => Date.parse(b.created_at ?? '') - Date.parse(a.created_at ?? ''))
      .map((o) => {
        const site = siteOf(o.id);
        const qty = (o.items ?? []).reduce((n, it) => n + (Number(it?.quantity ?? 1) || 1), 0) || 1;
        const pay = o.payment_method === 'cod' ? 'COD' : o.payment_method === 'partial' ? 'Partial' : 'Prepaid';
        return {
          id: o.id,
          store: STORES.find((x) => x.id === site)?.name ?? (site || 'Store'),
          color: STORES.find((x) => x.id === site)?.color ?? '#94a3b8',
          qty,
          amount: Number(o.total_amount) || 0,
          pay,
        };
      });
  }, [orders]);

  const shown = days.slice(30 - range);
  const pick = (d: (typeof days)[number], store: string) => (metric === 'sale' ? d.value[store] : d.count[store]) ?? 0;
  const dayTotal = (d: (typeof days)[number]) => (metric === 'sale' ? d.totalValue : d.totalCount);
  const rawMax = Math.max(1, ...shown.map(dayTotal));
  // Lagbhag 8 lines, taaki beech ke numbers (jaise ₹5k) bhi dikhein
  const step = metric === 'orders' ? Math.max(1, Math.ceil(niceStep(rawMax / 8))) : niceStep(rawMax / 8);
  const ticks = Array.from({ length: Math.ceil(rawMax / step) + 1 }, (_, i) => i * step);
  const max = ticks[ticks.length - 1];
  const axisFmt = (n: number) => (metric === 'sale' ? axisMoney(n) : `${n}`);
  const fmt = (n: number) => (metric === 'sale' ? formatINR(n) : `${n}`);

  const headline = metric === 'sale' ? formatINR(today.totalValue) : `${today.totalCount} orders`;
  const todayNum = dayTotal(today);
  const kalNum = dayTotal(kal);
  const change = kalNum > 0 ? ((todayNum - kalNum) / kalNum) * 100 : null;

  // Hafta aur 2 mahine ka comparison: abhi ka period vs usse pehle ka barabar period.
  // (hafta = pichhle 7 din vs uske pehle ke 7 din, 2 mahine = pichhle 60 din vs uske pehle ke 60 din)
  const periods = useMemo(() => {
    const dayMs = 86_400_000;
    const t0 = startOfDay(new Date()).getTime();
    const sums = (len: number) => {
      const cur = { count: 0, value: 0 };
      const prev = { count: 0, value: 0 };
      for (const o of orders) {
        if (o.status === 'cancelled' || o.status === 'failed' || !o.created_at) continue;
        const t = new Date(o.created_at);
        if (Number.isNaN(t.getTime())) continue;
        const idx = Math.round((t0 - startOfDay(t).getTime()) / dayMs);
        if (idx < 0 || idx >= len * 2) continue;
        const b = idx < len ? cur : prev;
        b.count += 1;
        b.value += Number(o.total_amount) || 0;
      }
      return { cur, prev };
    };
    const pick = (x: { cur: Bucket; prev: Bucket }) => {
      const c = metric === 'sale' ? x.cur.value : x.cur.count;
      const p = metric === 'sale' ? x.prev.value : x.prev.count;
      return { cur: c, prev: p, pct: p > 0 ? ((c - p) / p) * 100 : null };
    };
    return { week: pick(sums(7)), months: pick(sums(60)) };
  }, [orders, metric]);

  const badges: { key: string; label: string; pct: number | null; title: string }[] = [
    { key: 'kal', label: 'kal se', pct: change, title: `Aaj ${fmt(todayNum)} vs kal ${fmt(kalNum)}` },
    {
      key: 'week',
      label: 'hafte se',
      pct: periods.week.pct,
      title: `Pichhle 7 din ${fmt(periods.week.cur)} vs uske pehle ke 7 din ${fmt(periods.week.prev)}`,
    },
    {
      key: '2m',
      label: '2 mahine se',
      pct: periods.months.pct,
      title: `Pichhle 60 din ${fmt(periods.months.cur)} vs uske pehle ke 60 din ${fmt(periods.months.prev)}`,
    },
  ];

  // Week: pichhle 7 din (aaj tak) vs us se pehle ke 7 din
  const weekNow = days.slice(23).reduce((t, d) => t + dayTotal(d), 0);
  const weekPrev = days.slice(16, 23).reduce((t, d) => t + dayTotal(d), 0);
  const weekChange = weekPrev > 0 ? ((weekNow - weekPrev) / weekPrev) * 100 : null;

  // Label har kuch bars par, taaki bheed na ho
  const labelEvery = range === 7 ? 1 : range === 14 ? 2 : 3;

  const btn = 'rounded-lg border px-3 py-2 text-sm transition max-sm:flex-1 sm:px-4';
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

  const tipBody = (d: (typeof shown)[number], isToday: boolean) => {
    const pays: { label: string; b: Bucket; color: string }[] = [
      { label: 'COD', b: d.cod, color: 'text-amber-800' },
      { label: 'Prepaid', b: d.prepaid, color: 'text-green-800' },
      { label: 'Partial', b: d.partial, color: 'text-violet-800' },
    ];
    return (
      <>
        <p className="font-semibold">
          {d.date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
          {isToday ? ' (Aaj)' : ''}
        </p>
        {d.totalCount === 0 ? (
          <p className="mt-1 text-muted-foreground">Koi order nahi</p>
        ) : (
          <>
            <p className="mt-0.5 text-sm font-bold">
              {formatINR(d.totalValue)} <span className="text-xs font-medium text-muted-foreground">· {d.totalCount} orders</span>
            </p>

            <p className="mt-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Store</p>
            {stack
              .filter((s) => (d.count[s] ?? 0) > 0)
              .map((s) => (
                <p key={s} className="mt-0.5 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-sm" style={{ backgroundColor: colorOf(s) }} />
                    {STORES.find((x) => x.id === s)?.name ?? s}
                  </span>
                  <span>
                    {d.count[s]} · {formatINR(d.value[s] ?? 0)}
                  </span>
                </p>
              ))}

            <p className="mt-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Payment</p>
            {pays
              .filter((p) => p.b.count > 0)
              .map((p) => (
                <p key={p.label} className="mt-0.5 flex items-center justify-between gap-2">
                  <span className={`font-medium ${p.color}`}>{p.label}</span>
                  <span>
                    {p.b.count} · {formatINR(p.b.value)}
                  </span>
                </p>
              ))}
          </>
        )}
      </>
    );
  };

  return (
    <section className="rounded-2xl border border-border/60 bg-card p-4 sm:p-6" aria-label="Sale chart">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">Aaj ki total sale</p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <p className="text-3xl font-bold tracking-tight sm:text-4xl">{headline}</p>
            {badges.map((b) =>
              b.pct === null ? null : (
                <span
                  key={b.key}
                  title={b.title}
                  className={`rounded-lg px-2.5 py-1 text-sm font-medium ${
                    b.pct < 0 ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'
                  }`}
                >
                  {pctLabel(b.pct)} {b.label}
                </span>
              )
            )}
            {todayLines.length > 0 && (
              <ul className="grid gap-0.5 text-xs text-muted-foreground">
                {todayLines.slice(0, 4).map((l) => (
                  <li key={l.id} className="flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: l.color }} />
                    <span className="font-medium text-foreground">{l.store}</span>
                    <span>· {l.qty} qty</span>
                    <span>· {formatINR(l.amount)}</span>
                    <span
                      className={`rounded px-1.5 py-px text-[10px] font-semibold ${
                        l.pay === 'COD' ? 'bg-amber-100 text-amber-900' : l.pay === 'Partial' ? 'bg-violet-100 text-violet-800' : 'bg-green-100 text-green-800'
                      }`}
                    >
                      {l.pay}
                    </span>
                  </li>
                ))}
                {todayLines.length > 4 && <li>+{todayLines.length - 4} aur orders</li>}
              </ul>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Pichhle 30 din: {today30.count} orders · {formatINR(today30.value)} · kal: {kal.totalCount} orders ·{' '}
            {formatINR(kal.totalValue)}
          </p>
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:items-end">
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
              <button key={r} type="button" className={`${btn} ${range === r ? on : off}`} onClick={() => {
                  setRange(r);
                  setActive(null);
                }}>
                {r} din
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Chart: left me price / orders ka meter (scale), beech me bars */}
      <div className="relative mt-5 pl-11 sm:mt-6 sm:pl-12">
        {/* Bars */}
        <div className="relative flex gap-1 border-b border-border/80 sm:gap-1.5" style={{ height: BAR_AREA + 20 }}>
        {/* Y axis meter (bars ke hi container me, taaki 0 line bars ke neeche se mile) */}
        <div className="pointer-events-none absolute inset-y-0 right-0 -left-11 sm:-left-12" aria-hidden>
          {ticks.map((t) => (
            <div key={t} className="absolute inset-x-0" style={{ bottom: (t / max) * BAR_AREA }}>
              <span className="absolute left-0 w-10 -translate-y-1/2 text-right text-[11px] text-muted-foreground">
                {axisFmt(t)}
              </span>
              {t > 0 && <div className="ml-11 border-t border-dashed border-border/70 sm:ml-12" />}
            </div>
          ))}
        </div>

          {shown.map((d, i) => {
            const isToday = d === today;
            const total = dayTotal(d);
            const h = total > 0 ? Math.max(6, (total / max) * BAR_AREA) : 0;
            const segs = stack.filter((s) => pick(d, s) > 0);
            return (
              <div
                key={d.key}
                className="relative flex min-w-0 flex-1 flex-col justify-end"
                onPointerEnter={(e) => e.pointerType === 'mouse' && setActive(i)}
                onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  setActive((cur) => (cur === i ? null : i));
                }}
              >
                {isToday && total > 0 && (
                  <span className="mb-1 text-center text-[11px] text-muted-foreground">
                    {metric === 'sale' ? formatINR(total) : total}
                  </span>
                )}
                <div
                  className={`relative z-[1] flex flex-col-reverse overflow-hidden rounded-t-lg ${isToday ? 'ring-2 ring-foreground' : ''}`}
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
                    className={`pointer-events-none absolute top-0 z-20 hidden w-60 rounded-lg border border-border bg-popover p-2.5 text-xs shadow-lg sm:block ${
                      i > shown.length / 2 ? 'right-full mr-1' : 'left-full ml-1'
                    }`}
                  >
                    {tipBody(d, isToday)}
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
            const gap = shown.length - 1 - i;
            const show = isToday || (gap % labelEvery === 0 && (labelEvery === 1 || gap >= 2));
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
      </div>

      {/* Phone par: bar dabane se us din ki detail yahan dikhti hai (hover nahi hota) */}
      <div className="mt-3 sm:hidden" aria-live="polite">
        {active !== null && shown[active] ? (
          <div className="rounded-lg border border-border bg-popover p-3 text-xs shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">{tipBody(shown[active], shown[active] === today)}</div>
              <button
                type="button"
                onClick={() => setActive(null)}
                aria-label="Detail band karein"
                className="-mr-1 -mt-1 rounded-md p-1.5 text-muted-foreground hover:bg-muted"
              >
                ✕
              </button>
            </div>
          </div>
        ) : (
          <p className="text-center text-[11px] text-muted-foreground">Kisi bhi bar ko dabayein, us din ki detail dikhegi</p>
        )}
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
