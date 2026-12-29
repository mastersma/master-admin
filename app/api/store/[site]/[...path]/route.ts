import { after } from "next/server";
import { toMirrorRow } from "@/lib/orders";
import { adminCookie, adminSecret, adminSecretName, fetchStore, storeApiUrlName, storeBaseUrl, withStoreImages } from "@/lib/store-server";
import { createClient } from "@/lib/supabase/server";
import { masterService } from "@/lib/supabase/service";

export const maxDuration = 60;

const ID = "[0-9a-fA-F-]{8,64}";
// Sirf orders wale raaste khule hain. Store ki baaki admin API yahan se nahi chalti.
const ALLOWED: [string, RegExp][] = [
  ["GET DELETE", /^admin\/orders$/],
  ["PATCH", new RegExp(`^admin/orders/${ID}$`)],
  ["GET POST PATCH PUT DELETE", new RegExp(`^admin/orders/${ID}/(cod|cod-confirmation|supplier-order|delivery-test|preview-email)$`)],
  ["POST", new RegExp(`^admin/orders/${ID}/(request-online-payment|revert-to-cod)$`)],
  ["PUT", new RegExp(`^admin/orders/${ID}/cost-price$`)],
  ["GET", new RegExp(`^admin/orders/${ID}/(payment-request-events|review-link|status-history)$`)],
  ["POST", /^admin\/delhivery\/(create-shipment|rate-estimate|pickup)$/],
  ["GET", /^admin\/international$/],
  ["POST", /^admin\/international\/ship$/],
  ["GET", new RegExp(`^(orders/${ID}/tracking|invoice/${ID})$`)],
  // Abandoned carts: list, history, aur 1 click recovery email (customize wali alag se store admin me hi)
  ["GET", /^admin\/abandoned-carts$/],
  ["GET", new RegExp(`^admin/abandoned-carts/${ID}/emails$`)],
  ["POST", new RegExp(`^admin/abandoned-carts/${ID}/send$`)],
];

const fail = (error: string, status: number) => Response.json({ success: false, error }, { status });

async function forward(request: Request, ctx: { params: Promise<{ site: string; path: string[] }> }) {
  const { site: siteId, path } = await ctx.params;
  const route = path.join("/");
  const method = request.method;
  if (!ALLOWED.some(([methods, pattern]) => methods.split(" ").includes(method) && pattern.test(route))) {
    return fail("Ye request allowed nahi hai.", 404);
  }
  // Dusri website se aayi badlav wali request rok do
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  if (method !== "GET" && origin && new URL(origin).host !== (request.headers.get("host") ?? url.host)) {
    return fail("Galat origin.", 403);
  }

  // Admin check aur store ki detail ek saath (pehle ek ke baad ek hoti thi)
  const supabase = await createClient();
  const [{ data: isAdmin }, { data: site, error }] = await Promise.all([
    supabase.rpc("is_admin"),
    supabase.from("sites").select("id, name, domain, orders_start_at").eq("id", siteId).maybeSingle(),
  ]);
  if (!isAdmin) return fail("Login dobara kijiye.", 401);
  if (error) return fail(error.message, 500);
  if (!site) return fail("Store nahi mila.", 404);

  const secret = adminSecret(siteId);
  if (!secret) return fail(`${site.name}: Vercel me ${adminSecretName(siteId)} set nahi hai.`, 503);
  const base = storeBaseUrl(siteId, String(site.domain));
  if (!base.startsWith("https://")) return fail(`${site.name}: store ka address https:// se shuru hona chahiye.`, 500);

  const isList = route === "admin/orders" && method === "GET";
  if (isList && !site.orders_start_at) return fail(`${site.name}: orders_start_at set nahi hai.`, 409);

  const headers: Record<string, string> = { Cookie: adminCookie(secret) };
  const type = request.headers.get("content-type");
  if (type) headers["Content-Type"] = type;

  let res: Response;
  try {
    res = await fetchStore(`${base}/api/${route}${url.search}`, {
      method,
      headers,
      body: method === "GET" ? undefined : await request.arrayBuffer(),
      cache: "no-store",
      signal: AbortSignal.timeout(55_000),
    });
  } catch {
    return fail(`${site.name}: website se jawab nahi mila. Dobara karne se pehle store admin me check kijiye.`, 502);
  }
  if (res.status >= 300 && res.status < 400) {
    return fail(`${site.name}: store ka address redirect karta hai (${res.headers.get("location")}). ${storeApiUrlName(siteId)} check kijiye.`, 502);
  }
  if (res.status === 401 && route.startsWith("admin/")) {
    return fail(`${site.name}: store ne ${adminSecretName(siteId)} reject kar diya.`, 502);
  }

  // Store khud 403 JSON me deta hai; HTML wala 403 aage lagi firewall ka hota hai
  if (res.status === 403 && !res.headers.get("content-type")?.includes("json")) {
    return fail(`${site.name}: firewall ne request rok di (403). Vercel me ${storeApiUrlName(siteId)} set kijiye.`, 502);
  }

  // 402 = Vercel ne store ki website band (disable) ki hui hai, Master ki galti nahi
  if (res.status === 402) {
    return fail(`${site.name}: website Vercel ne band ki hui hai (402). Us store ke Vercel account me Usage / Billing check kijiye.`, 502);
  }

  if (isList && res.ok) {
    const body = await res.json().catch(() => null);
    if (!Array.isArray(body?.orders)) return fail(`${site.name}: orders ka jawab samajh nahi aaya.`, 502);
    // Sirf orders_start_at ke baad ke orders
    const from = Date.parse(site.orders_start_at);
    const orders = (body.orders as Record<string, unknown>[]).filter((o) => Date.parse(String(o.created_at)) >= from);
    // Dashboard ki ginti ke liye Master me copy. Jawab bhejne ke BAAD hoti hai, taaki list jaldi dikhe.
    if (orders.length) {
      after(async () => {
        try {
          await masterService()
            .from("orders_mirror")
            .upsert(orders.map((o) => toMirrorRow(siteId, o)), { onConflict: "site_id,store_order_id" });
        } catch (e) {
          console.error("orders_mirror save nahi hua", e);
        }
      });
    }
    return Response.json({ orders: withStoreImages(orders, String(site.domain)) });
  }

  const out = new Headers({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  const contentType = res.headers.get("content-type") ?? "";
  // Store ka HTML (email preview) sandbox me khule, Master ke login ko na chhu sake
  out.set("Content-Type", contentType || "application/octet-stream");
  out.set("Content-Security-Policy", contentType.includes("pdf") ? "default-src 'none'" : "sandbox");
  const disposition = res.headers.get("content-disposition");
  if (disposition) out.set("Content-Disposition", disposition);
  return new Response(res.body, { status: res.status, headers: out });
}

export { forward as GET, forward as POST, forward as PATCH, forward as PUT, forward as DELETE };
