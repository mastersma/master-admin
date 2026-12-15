import { createClient } from "@/lib/supabase/server";
import { HIGHLIGHT_KEYS } from "@/lib/product-types";
import { nvidiaModels } from "@/lib/nvidia";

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
Look at the photo and write a listing. Do not copy example wording. Facts and notes from the seller always override what you see. Never invent certifications, awards or wash care claims in the title or description.
Facts from the seller (may be empty): ${JSON.stringify(body.facts ?? {})}
Seller notes (follow these if given): ${JSON.stringify(String(body.notes ?? "").slice(0, 500))}
Focus keyword for this store (may be empty): ${JSON.stringify(String(body.focusKeyword ?? "").slice(0, 80))}
If a focus keyword is given, use that exact phrase: put it near the start of "title" and "meta_title", once in "meta_description", and once or twice naturally inside the first 100 words of "description" (never stuff it, keep the text natural). If it is empty, set "focus_keyword" to the 2-4 word phrase a shopper would most likely search for this product (for example "banarasi silk saree"), and use it the same way.
Choose "category" as the closest match from this list (empty only if the list is empty or nothing fits): ${JSON.stringify(body.categories ?? [])}
These titles are already used by other stores. Write a clearly different title, opening and wording: ${JSON.stringify(body.avoid ?? [])}
Reply with JSON only:
{"title": "40-70 characters", "description": "120-180 words", "meta_title": "under 60 characters", "meta_description": "140-160 characters", "focus_keyword": "", "category": "", "fabric": "", "origin": "", "color": "one main colour", "occasion": ["2-4 occasions"], "material": "", "pattern": "", "gender": "female, male or unisex",
"highlights": {${HIGHLIGHT_KEYS.filter((k) => k !== "brand").map((k) => `"${k}": ""`).join(", ")}}}
Fill EVERY field and EVERY highlight that applies to this garment, using short values (1-4 words). When you are not certain (for example fabric, blouse fabric, loom type), give your most likely estimate from the look of the photo instead of leaving it empty. The seller will check them.
Leave a highlight empty only if it cannot apply to this garment. For a saree, leave fit_shape, neck, sleeve_length, sleeve_styling, add_on and type empty, and give the saree length (for example "5.5 m") in length.`;

  // NVIDIA purane model band karta rehta hai, isliye ek ke baad dusra try karo.
  // Vercel me NVIDIA_VISION_MODEL daal kar bina code badle naya model laga sakte hain.
  const models = nvidiaModels();
  const deadline = Date.now() + 55_000;
  const tried: string[] = [];

  for (const model of models) {
    const left = deadline - Date.now();
    if (left < 8_000) break;
    try {
      const res = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          temperature: 0.4,
          max_tokens: 2500,
          // Nemotron pehle lambi "soch" likhta hai jisme jawab adhoora reh jata hai, use band karo
          ...(model.includes("nemotron") && { chat_template_kwargs: { enable_thinking: false } }),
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
        signal: AbortSignal.timeout(left),
      });

      if (res.status === 429) return fail("AI abhi busy hai. 1 minute baad try kijiye.", 429);
      if (res.status === 401 || res.status === 403) {
        return fail(`NVIDIA key reject hui (${res.status}). Nayi key banakar Vercel me NVIDIA_API_KEY badliye.`, 502);
      }
      if (!res.ok) {
        tried.push(`${model}: ${res.status}`);
        continue;
      }

      const json = await res.json();
      const finish: string = json.choices?.[0]?.finish_reason ?? "?";
      const text: string = (json.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "");
      const match = text.match(/\{[\s\S]*\}/);
      if (match) {
        try {
          const listing = JSON.parse(match[0]);
          if (listing.title && listing.description) return Response.json(listing);
        } catch {}
      }
      // Agli baar wajah pata chale
      tried.push(`${model}: jawab samajh nahi aaya [${finish}] "${text.trim().slice(0, 150)}"`);
    } catch (e) {
      tried.push(`${model}: ${(e as Error).name === "TimeoutError" ? "time out" : "connection error"}`);
    }
  }

  return fail(`AI se listing nahi bani. ${tried.join(" | ")}`, 502);
}
