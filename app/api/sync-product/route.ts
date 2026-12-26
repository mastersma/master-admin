import { syncProductToSite } from "@/lib/store-sync";
import { createClient } from "@/lib/supabase/server";

// Photo import + color variants 60 second me pure nahi hote (504 aata tha)
export const maxDuration = 300;

const ID = /^[0-9a-fA-F-]{8,64}$/;
const fail = (message: string, status: number) => Response.json({ status: "failed", message }, { status });

// Ek request = ek store. Form/list har store ke liye alag request bhejta hai,
// taaki har ek apni time limit ke andar pura ho.
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== (request.headers.get("host") ?? new URL(request.url).host)) {
    return fail("Galat origin.", 403);
  }
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) return fail("Login dobara kijiye.", 401);

  const body = await request.json().catch(() => ({}));
  const productId = String(body?.productId ?? "");
  const siteId = String(body?.siteId ?? "");
  if (!ID.test(productId) || !/^[a-z0-9_-]{1,40}$/i.test(siteId)) return fail("Product ya store sahi nahi hai.", 400);

  const result = await syncProductToSite(productId, siteId, { stockOnly: body?.mode === "stock" });
  return Response.json(result);
}
