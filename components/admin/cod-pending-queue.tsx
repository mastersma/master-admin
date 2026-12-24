'use client';

import { Clock } from 'lucide-react';
import { storeOf } from '@/lib/store-context';
import CodConfirmationControls from '@/components/admin/cod-confirmation-controls';

// COD confirm baaki: sirf pichhle 3 din ke orders. Confirm hote hi order "Supplier ko order karna baaki" me chala jata hai.
const COD_DAYS = 3;

type CodOrder = {
  id: string;
  items: any[];
  total_amount: number;
  customer_name?: string;
  customer_phone?: string;
  created_at?: string;
};

// Calendar ke din: aaj = 0, kal = 1
const daysOld = (iso?: string) =>
  iso ? Math.max(0, Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000)) : 0;

function whatsappDigits(phone?: string) {
  let d = String(phone ?? '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) d = `91${d}`;
  return d.length < 11 ? null : d;
}

export default function CodPendingQueue({
  orders,
  onSaved,
  onOpen,
}: {
  // Sirf COD confirm baaki wale orders (overview getStep 'cod')
  orders: CodOrder[];
  onSaved: () => void;
  onOpen: (id: string) => void;
}) {
  const list = orders
    .filter((o) => daysOld(o.created_at) <= COD_DAYS)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  if (list.length === 0) return null;

  return (
    <section className="grid min-w-0 grid-cols-1 gap-3 rounded-2xl border-2 border-violet-300 bg-violet-50 p-3 shadow-sm sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-violet-600 text-white">
            <Clock className="h-4 w-4" />
          </span>
          <div>
            <h2 className="font-serif text-base font-bold leading-tight text-violet-900 sm:text-lg">COD confirmation baaki</h2>
            <p className="text-[11px] text-muted-foreground">Pichhle {COD_DAYS} din ke orders. Confirm hote hi supplier wale section me chale jayenge</p>
          </div>
        </div>
        <span className="rounded-full bg-violet-600 px-2.5 py-1 text-xs font-bold text-white">{list.length}</span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((o) => {
          const item = o.items[0];
          const age = daysOld(o.created_at);
          const store = storeOf(o.id).name;
          return (
            <article key={o.id} className="grid content-start gap-3 rounded-xl border border-violet-200 bg-white p-3">
              <div className="flex items-start gap-3">
                {item?.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.image_url} alt="" className="h-14 w-14 shrink-0 rounded-lg border border-border/60 object-cover" />
                ) : (
                  <div className="h-14 w-14 shrink-0 rounded-lg bg-muted" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 break-words text-sm font-semibold">
                    {item?.product_name || 'Product'}
                    {o.items.length > 1 ? ` +${o.items.length - 1}` : ''}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {o.customer_name || 'Guest'} · #{o.id.slice(0, 8).toUpperCase()}
                  </p>
                  <p className="text-[11px] font-semibold">
                    {store} · ₹{Math.round(Number(o.total_amount) || 0).toLocaleString('en-IN')} ·{' '}
                    <span className="text-violet-700">{age === 0 ? 'Aaj' : age === 1 ? 'Kal' : `${age} din pehle`}</span>
                  </p>
                </div>
              </div>
              <CodConfirmationControls
                orderId={o.id}
                whatsappDigits={whatsappDigits(o.customer_phone)}
                firstName={(o.customer_name || '').trim().split(/\s+/)[0]}
                shortId={o.id.slice(0, 8).toUpperCase()}
                total={Number(o.total_amount || 0)}
                storeName={store}
                onChanged={onSaved}
              />
              <button type="button" onClick={() => onOpen(o.id)} className="w-fit rounded-full bg-violet-600 px-3 py-1 text-[11px] font-semibold text-white hover:opacity-90">
                Order dekhein
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
