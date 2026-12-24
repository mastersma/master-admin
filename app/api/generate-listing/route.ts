import { createClient } from "@/lib/supabase/server";
import { HIGHLIGHT_KEYS } from "@/lib/product-types";
import { askNvidia, replyJson } from "@/lib/nvidia";

export const maxDuration = 180;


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

  const answer = await askNvidia({
    key,
    content: [
      { type: "text", text: prompt },
      { type: "image_url", image_url: { url: image } },
    ],
    maxTokens: 2500,
    temperature: 0.4,
    totalMs: 170_000,
    hedgeMs: 10_000,
    read: (json) => {
      const listing = replyJson(json);
      return listing?.title && listing?.description ? listing : undefined;
    },
  });
  if ("data" in answer) return Response.json(answer.data);
  return fail(`AI se listing nahi bani. ${answer.error}`, answer.status);
}
