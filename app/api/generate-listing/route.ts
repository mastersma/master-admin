import { createClient } from "@/lib/supabase/server";
import { HIGHLIGHT_KEYS } from "@/lib/product-types";

export const maxDuration = 60;

const fail = (error: string, status = 400) => Response.json({ error }, { status });

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) return fail("Login dobara kijiye.", 401);

  const key = process.env.NVIDIA_API_KEY;
  if (!key) return fail("NVIDIA_API_KEY set nahi hai.", 500);

  const body = await request.json();
  const image = String(body.image ?? "");
  if (!image.startsWith("data:image/")) return fail("Pehle photo upload kijiye.");

  const prompt = `You write product listings for "${body.brand}", an Indian online saree and ethnic wear store.
Look at the photo and write a listing. Describe only what is visible or given in the facts below. Do not copy example wording.
Facts from the seller (may be empty): ${JSON.stringify(body.facts ?? {})}
These titles are already used by other stores. Write a clearly different title, opening and wording: ${JSON.stringify(body.avoid ?? [])}
Reply with JSON only:
{"title": "40-70 characters", "description": "120-180 words", "meta_title": "under 60 characters", "meta_description": "140-160 characters", "fabric": "", "origin": "", "color": "one main colour",
"highlights": {${HIGHLIGHT_KEYS.filter((k) => k !== "brand").map((k) => `"${k}": ""`).join(", ")}}}
Leave a highlight empty if you cannot tell it from the photo or facts.`;

  try {
    const res = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "meta/llama-3.2-11b-vision-instruct",
        temperature: 0.4,
        max_tokens: 1536,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: image } },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(55_000),
    });

    if (res.status === 429) return fail("AI abhi busy hai. 1 minute baad try kijiye.", 429);
    if (!res.ok) return fail(`AI error ${res.status}: ${(await res.text()).slice(0, 200)}`, 502);

    const json = await res.json();
    const text: string = json.choices?.[0]?.message?.content ?? "";
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return fail("AI ka jawab samajh nahi aaya. Dobara try kijiye.", 502);
    return Response.json(JSON.parse(match[0]));
  } catch (e) {
    const timeout = (e as Error).name === "TimeoutError";
    return fail(timeout ? "AI ne der kar di. Dobara try kijiye." : "AI ka jawab nahi mila. Dobara try kijiye.", 502);
  }
}
