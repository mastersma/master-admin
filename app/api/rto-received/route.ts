import { createClient } from "@/lib/supabase/server";
import { masterService } from "@/lib/supabase/service";

// RTO parcel wapas mil gaya, iska mark. Table: supabase/order_rto_received.sql
const ID = /^[0-9a-fA-F-]{8,64}$/;
const TABLE = "order_rto_received";
const SETUP = "Table abhi nahi bani. supabase/order_rto_received.sql Supabase me ek baar chalayein.";
const missing = (e: { code?: string; message: string }) => e.code === "42P01" || /does not exist|schema cache/i.test(e.message);

const fail = (error: string, status: number) => Response.json({ success: false, error }, { status });

async function requireAdmin() {
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("is_admin");
  return isAdmin ? supabase : null;
}

export async function GET() {
  if (!(await requireAdmin())) return fail("Login dobara kijiye.", 401);
  const { data, error } = await masterService().from(TABLE).select("store_order_id, received_at").limit(10000);
  if (error && !missing(error)) return fail(error.message, 500);
  return Response.json({ rows: data ?? [], setupNeeded: !!error }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== (request.headers.get("host") ?? url.host)) return fail("Galat origin.", 403);

  const supabase = await requireAdmin();
  if (!supabase) return fail("Login dobara kijiye.", 401);

  const body = await request.json().catch(() => null);
  const siteId = String(body?.siteId ?? "");
  const orderId = String(body?.orderId ?? "");
  if (!siteId || !ID.test(orderId)) return fail("Order ya store galat hai.", 400);

  const { data: site } = await supabase.from("sites").select("id").eq("id", siteId).maybeSingle();
  if (!site) return fail("Store nahi mila.", 404);

  const key = { site_id: siteId, store_order_id: orderId };
  const receivedAt = body?.received ? new Date().toISOString() : null;
  const table = masterService().from(TABLE);
  const { error } = receivedAt
    ? await table.upsert({ ...key, received_at: receivedAt }, { onConflict: "site_id,store_order_id" })
    : await table.delete().match(key);
  if (error) return fail(missing(error) ? SETUP : error.message, missing(error) ? 503 : 500);
  return Response.json({ success: true, receivedAt });
}
