import { askNvidia, replyJson, TEXT_MODELS } from "@/lib/nvidia";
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

  const answer = await askNvidia({
    key,
    content: prompt,
    models: TEXT_MODELS,
    maxTokens: 300,
    temperature: 0,
    totalMs: 50_000,
    hedgeMs: 8_000,
    read: (json) => {
      const picked = String(replyJson(json)?.id ?? "").trim();
      return list.find((c) => c.id === picked) ?? list.find((c) => c.slug === picked || c.name.toLowerCase() === picked.toLowerCase());
    },
  });
  if ("data" in answer) return Response.json({ id: answer.data.id });
  return fail(`AI category nahi chun paya. ${answer.error}`, answer.status);
}
