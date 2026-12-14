// Shared (client + server) helpers for the per-order "Cost price -> Profit"
// calculation on Admin > Orders.
//
// Net profit = order price - cost price - your courier cost - GST
//   courier cost: COD (and partial pay) = 120, prepaid = 65

export const SHIPPING_COST_COD = 120;
export const SHIPPING_COST_PREPAID = 65;

export interface OrderProfit {
  orderPrice: number;
  costPrice: number;
  shippingCost: number;
  isCod: boolean;
  gst: number;
  /** orderPrice - costPrice - shippingCost (before GST) */
  profitBeforeGst: number;
  /** profitBeforeGst - gst -> the real take-home profit */
  profit: number;
}

export function isCodLike(paymentMethod?: string | null): boolean {
  return paymentMethod === 'cod' || paymentMethod === 'partial';
}

/** Returns null until a cost price is available. */
export function computeOrderProfit(
  order: { total_amount?: number | null; gst_amount?: number | null; payment_method?: string | null },
  costPrice: number | null | undefined,
): OrderProfit | null {
  if (costPrice == null || !Number.isFinite(Number(costPrice))) return null;
  const orderPrice = Number(order.total_amount) || 0;
  const cost = Number(costPrice);
  const isCod = isCodLike(order.payment_method);
  const shippingCost = isCod ? SHIPPING_COST_COD : SHIPPING_COST_PREPAID;
  const gst = Number(order.gst_amount) || 0;
  const profitBeforeGst = orderPrice - cost - shippingCost;
  return { orderPrice, costPrice: cost, shippingCost, isCod, gst, profitBeforeGst, profit: profitBeforeGst - gst };
}

export const inr = (n: number) =>
  (n < 0 ? '-₹' : '₹') + Math.abs(Math.round(n * 100) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });

/** Parses the admin's input. Returns a number, null (clear) or an error string. */
export function parseCostPrice(raw: unknown): number | null | string {
  if (raw === null || raw === undefined || String(raw).trim() === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) return 'Cost price sahi nahi hai';
  return Math.round(n * 100) / 100;
}
