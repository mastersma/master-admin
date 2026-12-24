// Shared NVIDIA NIM vision helper for every "AI looks at a product photo" route
// (admin generate-listing, detect-variant-color, vendor AI listing).
//
// Why this exists:
//  1. NVIDIA keeps retiring free-tier models. One hard-coded model (the old
//     meta/llama-3.2-11b-vision-instruct) means the whole feature dies the day
//     it is retired or gets slow. We now try several models one after another,
//     and NVIDIA_VISION_MODEL (Vercel env) can put a new model first without a
//     code change. Same list the Master admin uses.
//  2. Vercel kills the function at maxDuration (60s) and sends a NON-JSON
//     "504" page, which the admin panel shows as "AI took too long to
//     respond". The old code gave image fetch 10s + NVIDIA 55s = 65s, so it
//     could run past 60s. Everything here shares ONE deadline instead.
//  3. Big photos make the vision call slow, so the photo is shrunk first.

const NIM_ENDPOINT = 'https://integrate.api.nvidia.com/v1/chat/completions';

const DEFAULT_MODELS = [
  'nvidia/nemotron-3.5-super-vl-120b-a12b',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  'meta/muse-glimmer-30b',
  'google/diffusiongemma-26b-a4b-it',
  // Old model kept as the very last fallback in case it still works.
  'meta/llama-3.2-11b-vision-instruct',
];

/** Time budget: stay safely inside Vercel's 60s maxDuration. */
export function makeDeadline(totalMs = 55_000) {
  return Date.now() + totalMs;
}

/**
 * Fetches a photo and returns a base64 data: URI. The photo is shrunk to max
 * 1024px JPEG with sharp (already a dependency) so the vision call is faster;
 * if sharp is unavailable the original is sent, unless it is too big.
 */
export async function fetchImageAsDataUri(imageUrl: string, maxFetchMs = 8_000): Promise<string | null> {
  const res = await fetch(imageUrl, { signal: AbortSignal.timeout(maxFetchMs) });
  if (!res.ok) return null;
  const original = Buffer.from(await res.arrayBuffer());
  const mimeType = res.headers.get('content-type') || 'image/jpeg';

  try {
    const sharpModule: any = await import('sharp');
    const sharp = sharpModule.default ?? sharpModule;
    const small: Buffer = await sharp(original)
      .rotate()
      .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
    return `data:image/jpeg;base64,${small.toString('base64')}`;
  } catch (err) {
    console.error('[nvidia-vision] image resize failed, using original:', err);
    if (original.length > 3_000_000) return null; // too heavy to send inline
    return `data:${mimeType};base64,${original.toString('base64')}`;
  }
}

export type VisionResult<T> =
  | { ok: true; data: T; model: string }
  | { ok: false; kind: 'rate_limited' | 'auth' | 'failed'; message: string; tried: string[] };

/** Pulls the first JSON object out of a model reply (handles <think>, ``` fences, prose). */
export function extractJson(text: string): any | undefined {
  const cleaned = text
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/^\s*```(json)?/i, '')
    .replace(/```\s*$/, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return undefined;
    try {
      return JSON.parse(match[0]);
    } catch {
      return undefined;
    }
  }
}

/**
 * Calls NVIDIA vision models one after another until one returns a JSON object
 * that passes `accept`. Never throws.
 */
export async function runNvidiaVision<T = any>(opts: {
  apiKey: string;
  prompt: string;
  imageDataUri?: string | null;
  maxTokens: number;
  temperature?: number;
  deadline: number; // from makeDeadline()
  accept: (parsed: any) => boolean;
}): Promise<VisionResult<T>> {
  const models = [process.env.NVIDIA_VISION_MODEL?.trim(), ...DEFAULT_MODELS].filter(
    (m, i, all): m is string => !!m && all.indexOf(m) === i
  );
  const tried: string[] = [];

  const content: unknown = opts.imageDataUri
    ? [
        { type: 'text', text: opts.prompt },
        { type: 'image_url', image_url: { url: opts.imageDataUri } },
      ]
    : opts.prompt;

  for (const model of models) {
    const left = opts.deadline - Date.now();
    if (left < 8_000) break;
    // One slow model must not eat the whole budget, or the fallbacks never run.
    const budget = Math.min(left, 30_000);

    try {
      const res = await fetch(NIM_ENDPOINT, {
        method: 'POST',
        headers: { Authorization: `Bearer ${opts.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content }],
          temperature: opts.temperature ?? 0.4,
          max_tokens: opts.maxTokens,
          // Nemotron writes a long "thinking" first and the JSON gets cut off.
          ...(model.includes('nemotron') && { chat_template_kwargs: { enable_thinking: false } }),
        }),
        signal: AbortSignal.timeout(budget),
      });

      if (res.status === 429) {
        return { ok: false, kind: 'rate_limited', message: 'AI is rate-limited right now (free tier). Wait a minute and try again.', tried };
      }
      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          kind: 'auth',
          message: `NVIDIA key was rejected (${res.status}). Create a new key and update NVIDIA_API_KEY in Vercel.`,
          tried,
        };
      }
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        console.error('[nvidia-vision]', model, res.status, body.slice(0, 300));
        tried.push(`${model}: ${res.status}`);
        continue;
      }

      const json: any = await res.json();
      const finish: string = json?.choices?.[0]?.finish_reason ?? '?';
      const text: string = json?.choices?.[0]?.message?.content ?? '';
      const parsed = extractJson(text);
      if (parsed && opts.accept(parsed)) return { ok: true, data: parsed as T, model };

      console.error('[nvidia-vision]', model, 'unusable reply', finish, text.slice(0, 300));
      tried.push(`${model}: unusable reply [${finish}]`);
    } catch (e) {
      const name = (e as Error).name;
      tried.push(`${model}: ${name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'connection error'}`);
    }
  }

  console.error('[nvidia-vision] all models failed:', tried.join(' | '));
  return { ok: false, kind: 'failed', message: 'AI could not generate this right now. Please try again.', tried };
}
