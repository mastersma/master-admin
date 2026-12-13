"use server";

import { requireAdmin } from "@/lib/auth";
import { STORE_ENV_PREFIX, storeConnected, toMirrorRow } from "@/lib/orders";
import { masterService, storeService } from "@/lib/supabase/service";

const DAYS = 30;
const MAX_ROWS = 500;

// Ek call = ek store (ek store fail ho to baaki na ruke)
export async function pullStoreOrders(siteId: string): Promise<{ error?: string; count?: number }> {
  const supabase = await requireAdmin();

  const { data: site, error: siteError } = await supabase
    .from("sites")
    .select("id, name, orders_start_at")
    .eq("id", siteId)
    .maybeSingle();
  if (siteError) return { error: siteError.message };
  if (!site) return { error: "Store nahi mila." };
  if (!site.orders_start_at) return { error: `${site.name}: orders_start_at set nahi hai.` };
  if (!storeConnected(siteId)) {
    return { error: `${site.name}: Vercel me ${STORE_ENV_PREFIX[siteId] ?? "?"}_SUPABASE_URL aur _SERVICE_KEY nahi hain.` };
  }

  const store = storeService(STORE_ENV_PREFIX[siteId])!;
  const windowStart = new Date(Date.now() - DAYS * 86400000).toISOString();
  const since = windowStart > site.orders_start_at ? windowStart : site.orders_start_at;

  // select("*") isliye ki har store ke columns thode alag hain; copy sirf allowlist se hota hai
  const { data, error } = await store
    .from("orders")
    .select("*")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(MAX_ROWS);
  if (error) return { error: `${site.name}: ${error.message}` };

  const rows = (data ?? []).map((o) => toMirrorRow(siteId, o as Record<string, unknown>));
  const master = masterService();
  for (let i = 0; i < rows.length; i += 100) {
    const { error: saveError } = await master
      .from("orders_mirror")
      .upsert(rows.slice(i, i + 100), { onConflict: "site_id,store_order_id" });
    if (saveError) return { error: `${site.name}: Master me save nahi hua: ${saveError.message}` };
  }
  return { count: rows.length };
}
