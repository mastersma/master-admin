import { syncProductToSite, syncTrace } from "@/lib/store-sync";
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

  // Sync me kai minute lag sakte hain. Chup connection beech me toot jata hai, isliye har
  // 10 second me ek khali jagah bhejte hain. Browser ka res.json() use andekha karta hai.
  const encoder = new TextEncoder();
  let beat: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream({
    async start(controller) {
      // Browser chala bhi jaye to sync chalta rahe, isliye likhne ki galti andekhi
      const send = (text: string) => { try { controller.enqueue(encoder.encode(text)); } catch {} };
      send(" ");
      beat = setInterval(() => send(" "), 10_000);
      try {
        const trace: NonNullable<ReturnType<typeof syncTrace.getStore>> = { calls: [] };
        const work = syncTrace.run(trace, () => syncProductToSite(productId, siteId, { stockOnly: body?.mode === "stock" }));
        // Vercel 300 second par bina jawab ke band kar deta hai. Usse pehle khud bata dete hain.
        let limit: ReturnType<typeof setTimeout> | undefined;
        const tooLong = new Promise<{ status: string; message: string }>((resolve) => {
          limit = setTimeout(() => {
            const totals: Record<string, { n: number; sec: number }> = {};
            for (const c of trace.calls) {
              const t = (totals[c.what] ??= { n: 0, sec: 0 });
              t.n += 1;
              t.sec += (c.ms ?? Date.now() - c.start) / 1000;
            }
            const report = Object.entries(totals).map(([what, t]) => `${what} x${t.n} = ${Math.round(t.sec)}s`).join(", ");
            resolve({ status: "failed", message: `time khatam. ${report || "store ko koi call nahi gayi (Master database atka)"}` });
          }, 270_000);
        });
        send(JSON.stringify(await Promise.race([work, tooLong])));
        clearTimeout(limit);
      } catch (e) {
        send(JSON.stringify({ status: "failed", message: `sync ruk gaya: ${(e as Error).message}` }));
      } finally {
        clearInterval(beat);
        try { controller.close(); } catch {}
      }
    },
    cancel() { clearInterval(beat); },
  });
  return new Response(stream, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store, no-transform" } });
}
