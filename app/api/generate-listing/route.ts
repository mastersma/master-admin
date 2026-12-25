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

  // Teeno store ka text milta julta na bane: har store ka apna title kram aur description ka andaaz
  const brand = String(body.brand ?? "").toLowerCase();
  const style = brand.includes("misha")
    ? "Title starts with the print or work, then fabric and product type, and ends with the colour (\"in ...\"). Description opens with the occasion and how to style it (jewellery, blouse, hairstyle)."
    : brand.includes("suti")
      ? "Title starts with the fabric (if known) or product type, then \"with\" the print or work, then colour and border. Description opens with the colour combination and how it looks when draped, and uses short simple sentences."
      : "Title starts with the colour, then print or work, fabric and product type. Description opens with the design and craft details of body, border and pallu.";
  const prompt = `You write product listings for "${body.brand}", an Indian online saree and ethnic wear store.
Look at the photo and write a listing. Do not copy example wording. Facts and notes from the seller always override what you see. Never invent certifications, awards or wash care claims in the title or description.
Facts from the seller (may be empty): ${JSON.stringify(body.facts ?? {})}
Seller notes (follow these if given): ${JSON.stringify(String(body.notes ?? "").slice(0, 500))}
Focus keyword for this store (may be empty): ${JSON.stringify(String(body.focusKeyword ?? "").slice(0, 80))}
If a focus keyword is given, use that exact phrase: put it near the start of "title" and "meta_title", once in "meta_description", and once or twice naturally inside the first 100 words of "description" (never stuff it, keep the text natural). If it is empty, set "focus_keyword" to the 2-4 word phrase a shopper would most likely search for this product (for example "banarasi silk saree"), and use it the same way.
Choose "category" as the closest match from this list (empty only if the list is empty or nothing fits): ${JSON.stringify(body.categories ?? [])}
THIS STORE'S STYLE (it decides the title word order and how the description opens): ${style}
TITLE parts: main colour, print or work, fabric, product type (Saree, Kurti...), border, "with Blouse Piece", arranged as this store's style says. Leave out any part you do not have. If the whole title would pass 70 characters, drop the border first, then the blouse part. No store or brand name and no filler words such as Stunning, Beautiful, Elegant, Latest, Trendy or Best.
DESCRIPTION, plain text with a blank line between parts: the first two sentences follow this store's style and make clear what the product is. Then cover, in your own order for this store, the design (body, border and pallu as seen in the photo) and the occasions. Then fabric, length and blouse, only as far as they are known. End with one line saying the actual colour may differ slightly because of lighting and screen.
TRUTH rules for title, description, meta_title, meta_description and focus_keyword (these override the focus keyword and the guessing rule for highlights below): name a fabric only if it is in the seller facts or notes. Write "handloom", "handwoven", "pure", "Banarasi" or any other weaving-place or authenticity claim only if the seller facts or notes say so. Mention the blouse piece, length and wash care only if the seller notes say so.
These titles are already used by other stores. Keep the same facts but use a clearly different title, opening and wording: ${JSON.stringify(body.avoid ?? [])}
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
