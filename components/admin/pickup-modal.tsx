'use client';

import { useEffect, useState } from 'react';
import { Loader2, Truck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { StoreInfo } from '@/lib/store-context';

// India ka aaj ki date / abhi ka time
const indiaNow = () => new Date(Date.now() + 5.5 * 3600_000).toISOString();

export default function PickupModal({
  open,
  onOpenChange,
  stores,
  defaultStore,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stores: StoreInfo[];
  defaultStore: string;
}) {
  const [store, setStore] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('14:00');
  const [count, setCount] = useState('1');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open) return;
    const now = indiaNow();
    // 2 baje ke baad kal ki date pehle se bhari rahe
    const late = now.slice(11, 16) >= '14:00';
    setDate(late ? new Date(Date.now() + 29.5 * 3600_000).toISOString().slice(0, 10) : now.slice(0, 10));
    setStore(stores.some((s) => s.id === defaultStore) ? defaultStore : stores[0]?.id ?? '');
    setTime('14:00');
    setCount('1');
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    const packageCount = Number(count);
    if (!store || !date || !time || !Number.isInteger(packageCount) || packageCount < 1) {
      toast.error('Store, date, time aur parcel ki ginti bhariye');
      return;
    }
    if (`${date}T${time}` <= indiaNow().slice(0, 16)) {
      toast.error('Pickup ka time aage ka hona chahiye');
      return;
    }
    setSending(true);
    try {
      const res = await fetch(`/api/store/${store}/admin/delhivery/pickup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, time, packageCount }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.success) {
        toast.success(`Pickup request ho gayi. Pickup ID: ${body.pickupId}`, { duration: 15000 });
        onOpenChange(false);
      } else {
        toast.error(body?.error || `Pickup request nahi hui (HTTP ${res.status})`, { duration: 15000 });
      }
    } catch {
      toast.error('Jawab nahi mila. Dobara bhejne se pehle Delhivery panel me check kijiye.');
    } finally {
      setSending(false);
    }
  };

  const field = 'w-full rounded border bg-background px-3 py-2 text-sm';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Truck className="h-5 w-5" /> Delhivery pickup bulayein
          </DialogTitle>
          <DialogDescription>
            Delhivery us store ke warehouse se parcel uthayega. Pehle wali pickup complete hone tak usi warehouse ki
            dusri request nahi lagti.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          <label className="grid gap-1">
            Store
            <select value={store} onChange={(e) => setStore(e.target.value)} className={field}>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1">
              Date
              <input type="date" value={date} min={indiaNow().slice(0, 10)} onChange={(e) => setDate(e.target.value)} className={field} />
            </label>
            <label className="grid gap-1">
              Time
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={field} />
            </label>
          </div>
          <label className="grid gap-1">
            Kitne parcel
            <input type="number" min={1} value={count} onChange={(e) => setCount(e.target.value)} className={field} />
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={sending}>Cancel</Button>
          <Button onClick={submit} disabled={sending} className="gap-1.5">
            {sending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Pickup bulayein
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
