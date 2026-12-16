'use client';

import { useState } from 'react';
import { Loader2, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { OrderProfit, computeOrderProfit, inr } from '@/lib/order-profit';
import { storeApi } from '@/lib/store-context';

export interface ProfitUiOrder {
  id: string;
  status: string;
  total_amount?: number;
  gst_amount?: number | null;
  payment_method?: string;
  cost_price?: number | null;
}

function profitTone(p: OrderProfit) {
  return p.profit > 0
    ? 'border-emerald-300 bg-emerald-100 text-emerald-800'
    : p.profit < 0
      ? 'border-red-300 bg-red-100 text-red-700'
      : 'border-amber-300 bg-amber-100 text-amber-800';
}

function Breakdown({ p, hasCost }: { p: OrderProfit; hasCost: boolean }) {
  const row = (label: string, val: string, cls = '') => (
    <div className={`flex items-center justify-between ${cls}`}><span>{label}</span><span className="tabular-nums">{val}</span></div>
  );
  return (
    <div className="space-y-1 rounded-lg border border-border/60 bg-muted/40 p-3 text-xs">
      {row('Order price', inr(p.orderPrice), 'font-medium')}
      {row('− Cost price', hasCost ? inr(p.costPrice) : 'daalna baaki', 'text-muted-foreground')}
      {row(`− Shipping (${p.isCod ? 'COD' : 'Prepaid'})`, inr(p.shippingCost), 'text-muted-foreground')}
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

// Button / profit badge inside the Product cell + the popup to enter the cost price.
export function OrderProfitControl({ order, onSaved }: { order: ProfitUiOrder; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [cost, setCost] = useState(order.cost_price != null ? String(order.cost_price) : '');
  const [saving, setSaving] = useState(false);

  if (['cancelled', 'failed', 'refunded'].includes(order.status)) return null;

  const saved = computeOrderProfit(order, order.cost_price);
  const hasCost = cost.trim() !== '' && Number.isFinite(Number(cost));
  const live = computeOrderProfit(order, hasCost ? Number(cost) : 0)!;

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch(storeApi(order.id, `/admin/orders/${order.id}/cost-price`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cost_price: cost.trim() === '' ? null : cost }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Save nahi hua');
      toast.success('Cost price save ho gaya');
      setOpen(false);
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Save nahi hua');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        {saved ? (
          <button
            type="button"
            onClick={() => { setCost(order.cost_price != null ? String(order.cost_price) : ''); setOpen(true); }}
            title={`Order ${inr(saved.orderPrice)} − Cost ${inr(saved.costPrice)} − Shipping ${inr(saved.shippingCost)} − GST ${inr(saved.gst)}`}
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${profitTone(saved)}`}
          >
            <TrendingUp className="h-3 w-3" /> Profit {inr(saved.profit)}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => { setCost(''); setOpen(true); }}
            className="flex items-center gap-1 rounded-full border border-primary/40 bg-primary/5 px-2 py-0.5 text-[10px] font-semibold text-primary hover:bg-primary/10"
          >
            <TrendingUp className="h-3 w-3" /> Cost price / Profit
          </button>
        )}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Cost price &amp; profit</DialogTitle>
            <DialogDescription>Is order ka total cost price daalein, profit apne aap nikal jayega.</DialogDescription>
          </DialogHeader>
          <label className="text-xs font-medium text-muted-foreground">
            Cost price ₹ (is order ka total)
            <Input type="number" inputMode="decimal" min="0" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="jaise 850" className="mt-1" />
          </label>
          <Breakdown p={live} hasCost={hasCost} />
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="button" disabled={saving} onClick={save} className="gap-1.5">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
