import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { viewUrl } from '@/lib/r2';
import { COLOR_PRESETS } from '@/lib/color-presets';
import { fetchImageAsDataUri, makeDeadline, runNvidiaVision } from '@/lib/nvidia-vision';

// Same free-tier NVIDIA NIM vision model already used by /api/admin/generate-listing
// (see that route for why the 11B model + 60s duration are used on Hobby plan).
export const maxDuration = 60;

interface DetectedColor {
  color: string;
  colorHex: string;
}

function buildPrompt(existingColors: string[]) {
  const presetNames = COLOR_PRESETS.map((c) => c.name).join(', ');
  const existingBlock =
    existingColors.length > 0
      ? `\n\nThis specific product already has these colour variants: ${existingColors.join(', ')}. Do NOT reuse any of these exact names for a different photo — if this shade is close to one of them, pick a more precise, distinguishing name instead (e.g. if "Blue" is taken, call a different blue shade "Steel Blue" or "Cobalt Blue", whichever actually matches what you see).`
      : '';
  return `You are a merchandiser for an Indian ethnic-wear store (sarees, lehengas, kurtis). Look at the attached product photo and identify the main garment's dominant colour — ignore the background, model's skin tone, and any props.

Our colour library (for reference/inspiration only — you are NOT limited to it): ${presetNames}.

Be precise, not generic. A store often stocks several distinct shades of the same base colour (e.g. Navy Blue, Sky Blue, Royal Blue, Steel Blue, Denim Blue, Cobalt Blue are all "blue" but must stay distinguishable as separate products). If the photo's shade is clearly a specific, more precise variant of a library colour, use that more precise two-word name (e.g. "Steel Blue", not just "Blue") instead of defaulting to the broad/generic library name. Only use a bare, one-word library name like "Blue", "Green" or "Pink" when the shade genuinely is that plain, unremarkable, textbook colour with no distinct undertone worth naming. When unsure between a generic and a specific name, prefer the specific one.${existingBlock}

Respond with ONLY a JSON object (no markdown fences, no preamble) with these exact keys:
{
  "color": "the most precise natural colour name for this exact shade (1-3 words, e.g. 'Peacock Blue', 'Steel Blue', 'Coral Pink') — favour specificity over matching the library exactly, and never reuse a name already listed above",
  "colorHex": "a precise hex code (e.g. '#6D071A') for the exact shade you see in the photo"
}

CRITICAL OUTPUT RULE: Reply with the raw JSON object ONLY. Your entire reply must start with { and end with }.`;
}

export async function POST(req: Request) {
  await requireAdmin();

  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: 'AI colour detection is not configured. Add NVIDIA_API_KEY to your environment (free key at build.nvidia.com).' },
      { status: 500 }
    );
  }

  const body = await req.json().catch(() => ({}));
  // Sirf Master ki apni upload hui photo (R2 key) padhte hain
  const key = typeof body?.imageKey === 'string' ? body.imageKey : '';
  const imageUrl = /^products\/[\w-]+\.(webp|jpg)$/.test(key) ? await viewUrl(key) : '';
  const existingColors = Array.isArray(body?.existingColors)
    ? (body.existingColors as unknown[]).filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
    : [];
  if (!imageUrl) {
    return NextResponse.json({ error: 'Give a variant photo to detect the colour from.' }, { status: 400 });
  }

  try {
    const deadline = makeDeadline(55_000);
    const imageDataUri = await fetchImageAsDataUri(imageUrl).catch(() => null);
    if (!imageDataUri) {
      return NextResponse.json({ error: 'Could not read that image. Try a different photo.' }, { status: 400 });
    }

    const result = await runNvidiaVision<DetectedColor>({
      apiKey,
      prompt: buildPrompt(existingColors),
      imageDataUri,
      maxTokens: 400,
      temperature: 0.2,
      deadline,
      accept: (p) => !!p && typeof p.color === 'string' && p.color.trim() !== '',
    });
    if (!result.ok) {
      return NextResponse.json(
        { error: result.message, details: result.tried },
        { status: result.kind === 'rate_limited' ? 429 : 502 }
      );
    }
    const parsed = result.data;

    // Guard against a malformed/missing hex from the model — fall back to a
    // neutral grey so the colour-swatch input never breaks, the admin can
    // still adjust it manually.
    const hex = /^#([0-9a-f]{3}){1,2}$/i.test(parsed.colorHex || '') ? parsed.colorHex : '#8C8C8C';

    return NextResponse.json({ color: parsed.color.trim(), colorHex: hex });
  } catch (err) {
    console.error('[detect-variant-color] error:', err);
    const timedOut = err instanceof Error && err.name === 'AbortError';
    return NextResponse.json(
      {
        error: timedOut
          ? 'AI is taking too long to respond (free tier can be slow). Please try again in a minute.'
          : 'Could not detect the colour right now. Please try again.',
      },
      { status: timedOut ? 504 : 500 }
    );
  }
}
