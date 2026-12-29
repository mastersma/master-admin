import { PDFDocument } from "pdf-lib";
import { adminCookie, adminSecret, fetchStore, storeBaseUrl } from "@/lib/store-server";
import { createClient } from "@/lib/supabase/server";

// Kai stores ke Delhivery label ek hi PDF me jodkar deta hai, taaki ek baar me print ho.
export const maxDuration = 60;

const MAX_LABELS = 25;
const fail = (error: string, status: number) => Response.json({ success: false, error }, { status });

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== (request.headers.get("host") ?? new URL(request.url).host)) {
    return fail("Galat origin.", 403);
  }
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) return fail("Login dobara kijiye.", 401);

  const body = await request.json().catch(() => null);
  const size = body?.size === "4R" ? "4R" : "A4";
  const groups: { site: string; waybills: string[] }[] = Array.isArray(body?.groups) ? body.groups : [];
  const total = groups.reduce((n, g) => n + (Array.isArray(g?.waybills) ? g.waybills.length : 0), 0);
  if (total === 0) return fail("Koi waybill nahi mila.", 400);
  if (total > MAX_LABELS) return fail(`Ek baar me ${MAX_LABELS} label tak hi. Kam order select kijiye.`, 400);

  const merged = await PDFDocument.create();
  const done = new Set<string>();
  const errors: string[] = [];

  for (const group of groups) {
    const { data: site } = await supabase.from("sites").select("name, domain").eq("id", String(group.site)).maybeSingle();
    const secret = site ? adminSecret(String(group.site)) : undefined;
    if (!site || !secret) {
      errors.push("Ek store connect nahi hai.");
      continue;
    }
    try {
      const base = storeBaseUrl(String(group.site), String(site.domain));
      if (!base.startsWith("https://")) throw new Error("store ka address https:// se shuru hona chahiye");
      const query = new URLSearchParams({ wbns: group.waybills.join(","), size });
      const res = await fetchStore(`${base}/api/admin/delhivery/label?${query}`, {
        headers: { Cookie: adminCookie(secret) },
        cache: "no-store",
        signal: AbortSignal.timeout(30_000),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || (res.status === 404 ? "store me label wala code abhi deploy nahi hua" : `HTTP ${res.status}`));
      }
      const pdfs = await Promise.all(
        (json.labels as { waybill: string; url: string }[]).map(async (label) => {
          const file = await fetch(label.url, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
          if (!file.ok) throw new Error(`${label.waybill} ka PDF download nahi hua`);
          return { waybill: label.waybill, bytes: await file.arrayBuffer() };
        })
      );
      for (const pdf of pdfs) {
        const source = await PDFDocument.load(pdf.bytes);
        const pages = await merged.copyPages(source, source.getPageIndices());
        pages.forEach((page) => merged.addPage(page));
        done.add(pdf.waybill);
      }
    } catch (err) {
      errors.push(`${site.name}: ${err instanceof Error ? err.message : "label nahi mila"}`);
    }
  }

  if (done.size === 0) return fail(errors.join(" | ") || "Delhivery ne koi label nahi diya.", 502);
  const missing = groups.flatMap((g) => g.waybills).filter((w) => !done.has(w));
  return new Response(Buffer.from(await merged.save()), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="labels.pdf"`,
      "Cache-Control": "no-store",
      "X-Missing-Waybills": missing.join(","),
    },
  });
}
