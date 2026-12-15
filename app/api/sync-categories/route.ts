import { syncStoreCategories } from "@/lib/store-sync";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const fail = (message: string, status: number) => Response.json({ ok: false, message }, { status });

// Ek request = ek store ki categories
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== (request.headers.get("host") ?? new URL(request.url).host)) {
    return fail("Galat origin.", 403);
  }
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) return fail("Login dobara kijiye.", 401);

  const body = await request.json().catch(() => ({}));
  const siteId = String(body?.siteId ?? "");
  if (!/^[a-z0-9_-]{1,40}$/i.test(siteId)) return fail("Store sahi nahi hai.", 400);
  return Response.json(await syncStoreCategories(siteId));
}
