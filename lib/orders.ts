// Master ke site id -> Vercel env ka prefix
export const STORE_ENV_PREFIX: Record<string, string> = {
  suti: "SUTISAREE",
  misha: "MISHA",
  aruhi: "ARUHI",
};

export function storeConnected(siteId: string) {
  const prefix = STORE_ENV_PREFIX[siteId];
  return !!prefix && !!process.env[`${prefix}_SUPABASE_URL`] && !!process.env[`${prefix}_SERVICE_KEY`];
}

// Sirf ye extra fields Master me aate hain. Payment secrets, tokens, stripe,
// cashfree, reseller/affiliate payout columns kabhi copy nahi hote.
const EXTRA_FIELDS = [
  "order_number", "payment_status", "payment_gateway", "subtotal", "shipping_charge", "gst_amount",
  "coupon_code", "coupon_discount", "online_payment_discount", "loyalty_discount", "gift_card_discount",
  "advance_amount", "balance_due", "delivery_status", "expected_delivery_date", "out_for_delivery",
  "is_international", "country_code",
] as const;

type StoreOrder = Record<string, unknown>;

const text = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));

export function toMirrorRow(siteId: string, o: StoreOrder) {
  const extra: Record<string, unknown> = {};
  for (const key of EXTRA_FIELDS) {
    if (o[key] !== undefined && o[key] !== null && o[key] !== "") extra[key] = o[key];
  }
  const amount = Number(o.total_amount);
  return {
    site_id: siteId,
    store_order_id: String(o.id),
    order_ref: text(o.order_number),
    status: text(o.status),
    total_amount: Number.isFinite(amount) ? amount : null,
    payment_method: text(o.payment_method),
    customer_name: text(o.customer_name),
    customer_email: text(o.customer_email),
    customer_phone: text(o.customer_phone),
    shipping_address: o.shipping_address ?? null,
    items: Array.isArray(o.items) ? o.items : [],
    tracking_number: text(o.tracking_number),
    courier_name: text(o.courier_name),
    extra,
    store_created_at: text(o.created_at),
    pulled_at: new Date().toISOString(),
  };
}
