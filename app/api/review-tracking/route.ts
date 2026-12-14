import { createClient } from "@/lib/supabase/server";
import { masterService } from "@/lib/supabase/service";

// WhatsApp review ka track: "bheja" aur "customer ne review diya". Table: supabase/order_review_tracking.sql
// Sirf admin padh/likh sakta hai. Store ke orders ko ye haath nahi lagata.
const ID = /^[0-9a-fA-F-]{8,64}$/;
const TABLE = "order_review_tracking";
const COLUMNS = "site_id, store_order_id, whatsapp_sent_at, review_received_at";

const fail = (error: string, status: number) => Response.json({ success: false, error }, { status });

async function requireAdmin() {
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("is_admin");
  return isAdmin ? supabase : null;
}

export async function GET() {
  if (!(await requireAdmin())) return fail("Login dobara kijiye.", 401);
  const { data, error } = await masterService().from(TABLE).select(COLUMNS).limit(10000);
  if (error) {
    // Table abhi bani nahi: SQL chalana baaki hai
    if (error.code === "42P01" || /does not exist|schema cache/i.test(error.message)) {
      return Response.json({ rows: [], setupNeeded: true }, { headers: { "Cache-Control": "no-store" } });
    }
    return fail(error.message, 500);
  }
  return Response.json({ rows: data ?? [], setupNeeded: false }, { headers: { "Cache-Control": "no-store" } });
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
  const action = String(body?.action ?? "");
  if (!siteId || !ID.test(orderId)) return fail("Order ya store galat hai.", 400);

  const { data: site } = await supabase.from("sites").select("id").eq("id", siteId).maybeSingle();
  if (!site) return fail("Store nahi mila.", 404);

  const now = new Date().toISOString();
  const change: Record<string, string | null> =
    action === "sent" ? { whatsapp_sent_at: now }
    : action === "unsent" ? { whatsapp_sent_at: null }
    : action === "received" ? { review_received_at: now }
    : action === "unreceived" ? { review_received_at: null }
    : {};
  if (Object.keys(change).length === 0) return fail("Action galat hai.", 400);

  const { data, error } = await masterService()
    .from(TABLE)
    .upsert({ site_id: siteId, store_order_id: orderId, ...change, updated_at: now }, { onConflict: "site_id,store_order_id" })
    .select(COLUMNS)
    .single();
  if (error) {
    if (error.code === "42P01" || /does not exist|schema cache/i.test(error.message)) {
      return fail("Review track ki table abhi nahi bani. supabase/order_review_tracking.sql Supabase me ek baar chalayein.", 503);
    }
    return fail(error.message, 500);
  }
  return Response.json({ success: true, row: data });
}
