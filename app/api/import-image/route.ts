import { createClient } from "@/lib/supabase/server";

export const maxDuration = 30;
const MAX = 4 * 1024 * 1024;
const fail = (error: string, status = 400) => Response.json({ error }, { status });

// Sirf public https website; localhost ya IP address nahi
function allowed(url: URL) {
  const host = url.hostname;
  return (
    url.protocol === "https:" && host.includes(".") && !host.includes(":") &&
    !/^[\d.]+$/.test(host) && !/(\.local|\.internal|localhost)$/i.test(host)
  );
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) return fail("Login dobara kijiye.", 401);

  try {
    let url = new URL(String((await request.json()).url ?? ""));
    for (let hop = 0; hop < 4; hop++) {
      if (!allowed(url)) return fail("Sirf https:// wala public photo link chalega.");
      const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15_000) });
      const next = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && next) {
        url = new URL(next, url);
        continue;
      }
      const type = res.headers.get("content-type") ?? "";
      if (!res.ok || !type.startsWith("image/") || type.includes("svg")) {
        return fail("Is link se photo nahi mili. Photo download karke upload kijiye.");
      }
      if (Number(res.headers.get("content-length") ?? 0) > MAX) return fail("Photo 4 MB se badi hai.");
      const bytes = await res.arrayBuffer();
      if (bytes.byteLength > MAX) return fail("Photo 4 MB se badi hai.");
      return new Response(bytes, { headers: { "Content-Type": type } });
    }
    return fail("Link bahut baar redirect hua.");
  } catch {
    return fail("Link sahi nahi hai ya website ne photo nahi di.");
  }
}
