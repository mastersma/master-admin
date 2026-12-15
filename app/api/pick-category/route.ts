import { nvidiaModels } from "@/lib/nvidia";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const fail = (error: string, status = 400) => Response.json({ error }, { status });

// Product ke title/details dekh kar is store ki category list me se sabse sahi ek chunta hai
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) return fail("Login dobara kijiye.", 401);

  const key = process.env.NVIDIA_API_KEY;
  if (!key) return fail("NVIDIA_API_KEY set nahi hai.", 500);

  const body = await request.json().catch(() => ({}));
  const list: { id: string; name: string; slug: string }[] = Array.isArray(body.categories)
    ? body.categories.filter((c: { id?: unknown; name?: unknown }) => typeof c?.id === "string" && typeof c?.name === "string")
    : [];
  if (!list.length) return fail("Is store ki categories Master me nahi hain. Categories page par Sync dabaiye.");
  if (!String(body.title ?? "").trim() && !String(body.description ?? "").trim()) {
    return fail("Pehle is store ka title ya description likhiye.");
  }
  const about = JSON.stringify({
    title: String(body.title ?? "").slice(0, 200),
    description: String(body.description ?? "").slice(0, 600),
    fabric: String(body.fabric ?? "").slice(0, 80),
    pattern: String(body.pattern ?? "").slice(0, 80),
    colors: String(body.colors ?? "").slice(0, 80),
  });

  const prompt = `Pick the single best category for this Indian ethnic-wear product.
Product: ${about}
Categories (choose ONE of these ids): ${JSON.stringify(list.map((c) => ({ id: c.id, name: c.name, slug: c.slug })))}
Reply with JSON only, like {"id": "<one id from the list>"}.`;

  const deadline = Date.now() + 50_000;
  const tried: string[] = [];
  for (const model of nvidiaModels()) {
    const left = deadline - Date.now();
    if (left < 6_000) break;
    try {
      const res = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          temperature: 0,
          max_tokens: 300,
          ...(model.includes("nemotron") && { chat_template_kwargs: { enable_thinking: false } }),
          messages: [{ role: "user", content: prompt }],
        }),
        signal: AbortSignal.timeout(Math.min(left, 25_000)),
      });
      if (res.status === 429) return fail("AI abhi busy hai. 1 minute baad try kijiye.", 429);
      if (res.status === 401 || res.status === 403) return fail("NVIDIA key reject hui. Vercel me NVIDIA_API_KEY badliye.", 502);
      if (!res.ok) { tried.push(`${model}: ${res.status}`); continue; }
      const json = await res.json();
      const text: string = (json.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "");
      const match = text.match(/\{[\s\S]*\}/);
      if (match) {
        try {
          const picked = String(JSON.parse(match[0]).id ?? "").trim();
          const hit = list.find((c) => c.id === picked) ?? list.find((c) => c.slug === picked || c.name.toLowerCase() === picked.toLowerCase());
          if (hit) return Response.json({ id: hit.id });
        } catch {}
      }
      tried.push(`${model}: jawab samajh nahi aaya`);
    } catch (e) {
      tried.push(`${model}: ${(e as Error).name === "TimeoutError" ? "time out" : "connection error"}`);
    }
  }
  return fail(`AI category nahi chun paya. ${tried.join(" | ")}`, 502);
}
