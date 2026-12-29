import { PDFDocument, type PDFImage } from "pdf-lib";
import { drawLabel, loadFonts, TEMPLATES, type Slip, type Template } from "@/lib/label-templates";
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

  // "original" = Delhivery ka apna PDF. Baaki hamare designs.
  const template = TEMPLATES.find((t) => t === body?.template) as Template | undefined;
  const showCourier = body?.showCourier !== false;
  const logos: Record<string, string> = body?.logos && typeof body.logos === "object" ? body.logos : {};
  const noLogo = new Set<string>();

  const merged = await PDFDocument.create();
  const custom = await PDFDocument.create();
  const fonts = template ? await loadFonts(custom) : null;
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
      if (template) query.set("format", "data");
      const res = await fetchStore(`${base}/api/admin/delhivery/label?${query}`, {
        headers: { Cookie: adminCookie(secret) },
        cache: "no-store",
        signal: AbortSignal.timeout(30_000),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || (res.status === 404 ? "store me label wala code abhi deploy nahi hua" : `HTTP ${res.status}`));
      }
      if (template && fonts) {
        if (!Array.isArray(json.packages)) throw new Error("store me naya label code abhi deploy nahi hua. Tab tak 'Delhivery Original' chuniye");
        // Aapka chuna hua logo pehle, warna store ki settings wala
        const logo = await loadLogo(custom, logos[String(group.site)] || String(json.logo || ""));
        if (!logo) noLogo.add(String(site.name));
        for (const slip of json.packages as Slip[]) {
          const page = custom.addPage([288, 432]);
          try {
            done.add(drawLabel(page, slip, fonts, { template, storeName: String(site.name), logo, showCourier }));
          } catch (err) {
            custom.removePage(custom.getPageCount() - 1);
            errors.push(`${String(slip.wbn ?? "")}: ${err instanceof Error ? err.message : "label nahi bana"}. Ise 'Delhivery Original' se print kijiye`);
          }
        }
        continue;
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
  if (template) await addPages(merged, custom, size);
  const missing = groups.flatMap((g) => g.waybills).filter((w) => !done.has(w));
  return new Response(Buffer.from(await merged.save()), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="labels.pdf"`,
      "Cache-Control": "no-store",
      "X-Missing-Waybills": missing.join(","),
      "X-Label-Errors": encodeURIComponent(errors.join(" | ").slice(0, 1500)),
      "X-No-Logo": encodeURIComponent(Array.from(noLogo).join(", ")),
    },
  });
}

// PNG ya JPG hi PDF me lag sakta hai (webp / svg nahi)
async function loadLogo(doc: PDFDocument, src: string): Promise<PDFImage | undefined> {
  try {
    if (!src.startsWith("https://") && !src.startsWith("data:image/")) return undefined;
    const bytes = new Uint8Array(await (await fetch(src, { signal: AbortSignal.timeout(10_000) })).arrayBuffer());
    if (bytes[0] === 0x89 && bytes[1] === 0x50) return await doc.embedPng(bytes);
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return await doc.embedJpg(bytes);
  } catch {
    // logo na mile to store ka naam chhapega
  }
  return undefined;
}

// 4x6 me ek page par ek label, A4 me ek page par chaar
async function addPages(target: PDFDocument, source: PDFDocument, size: "4R" | "A4") {
  if (source.getPageCount() === 0) return;
  const saved = await PDFDocument.load(await source.save());
  if (size === "4R") {
    (await target.copyPages(saved, saved.getPageIndices())).forEach((page) => target.addPage(page));
    return;
  }
  const labels = await target.embedPdf(saved, saved.getPageIndices());
  labels.forEach((label, i) => {
    const page = i % 4 === 0 ? target.addPage([595, 842]) : target.getPage(target.getPageCount() - 1);
    page.drawPage(label, { x: i % 2 === 0 ? 5 : 302, y: i % 4 < 2 ? 416 : 0, width: 284, height: 426 });
  });
}
