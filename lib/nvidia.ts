// NVIDIA purane model band karta rehta hai. Chalu list: https://integrate.api.nvidia.com/v1/models
// Naya model Vercel me NVIDIA_VISION_MODEL me daal do, wo sabse pehle try hoga.
// Photo dekhne wale models
const VISION_MODELS = [
  "nvidia/nemotron-3.5-super-vl-120b-a12b",
  "minimaxai/minimax-m3.1-flash",
  "qwen/qwen4-35b-a3b",
  "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
  "moonshotai/kimi-k3.1-pro",
  "stepfun-ai/step-5-preview",
];

// Sirf text wale kaam (category chunna) ke liye
export const TEXT_MODELS = [
  "nvidia/nemotron-3.5-lightning-30b-a3b",
  "z-ai/glm-5.3-flash",
  "qwen/qwen4-35b-a3b",
  "nvidia/nemotron-3.5-super-vl-120b-a12b",
];

export function nvidiaModels() {
  return [process.env.NVIDIA_VISION_MODEL?.trim(), ...VISION_MODELS].filter(Boolean) as string[];
}

// GEMINI_API_KEY set ho to Google ke free aur tez models sabse pehle, NVIDIA backup
const GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

// GROQ_API_KEY set ho to Groq ka free model sabse pehle (photo bhi padhta hai)
const GROQ_MODEL = "qwen/qwen3.8-27b";

type Ask<T> = {
  key: string;
  content: unknown;
  maxTokens: number;
  temperature: number;
  totalMs: number; // route ke maxDuration se kam rakhiye
  models?: string[];
  hedgeMs: number; // itni der me jawab na aaye to agla model bhi saath me chalao
  read: (json: Record<string, unknown>) => T | undefined; // kaam ka jawab na ho to undefined
};

export type Answer<T> = { data: T } | { error: string; status: number };

// Slow model ko roke bina agla model shuru karte hain, jo pehle sahi jawab de wahi lete hain.
// Isse ek 503 ya atka hua model baaki fallback ka time nahi kha sakta.
export function askNvidia<T>({ key, content, maxTokens, temperature, totalMs, hedgeMs, read, models: list }: Ask<T>): Promise<Answer<T>> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const models = [...new Set([...(groqKey ? [GROQ_MODEL] : []), ...(geminiKey ? GEMINI_MODELS : []), ...(list ?? nvidiaModels())])];
  const stop = new AbortController();
  const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(totalMs)]);
  const tried: string[] = [];

  return new Promise((resolve) => {
    let next = 0;
    let running = 0;
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = (answer: Answer<T>) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      stop.abort();
      resolve(answer);
    };

    const start = () => {
      clearTimeout(timer);
      if (done || signal.aborted || next >= models.length) return;
      const model = models[next++];
      running++;
      timer = setTimeout(start, hedgeMs);
      void attempt(model).finally(() => {
        running--;
        if (done) return;
        start(); // fail hua to turant agla
        if (!running) {
          const busy = tried.some((t) => t.endsWith(": 429"));
          finish({ error: tried.join(" | "), status: busy ? 429 : 502 });
        }
      });
    };

    async function attempt(model: string) {
      const gemini = model.startsWith("gemini-");
      const groq = model === GROQ_MODEL;
      const url = groq
        ? "https://api.groq.com/openai/v1/chat/completions"
        : gemini
        ? "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
        : "https://integrate.api.nvidia.com/v1/chat/completions";
      try {
        const send = () => fetch(url, {
          method: "POST",
          headers: { Authorization: `Bearer ${groq ? groqKey : gemini ? geminiKey : key}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            temperature,
            // Kimi hamesha pehle sochta hai, use zyada jagah chahiye
            max_tokens: model.includes("kimi") ? Math.max(maxTokens, 8_000) : maxTokens,
            // Nemotron pehle lambi "soch" likhta hai jisme jawab adhoora reh jata hai, use band karo
            ...(!groq && /nemotron|qwen/.test(model) && { chat_template_kwargs: { enable_thinking: false } }),
            // Groq free plan me har minute ke token kam hain: soch band aur jawab chhota
            ...(groq && { reasoning_effort: "none", max_tokens: Math.min(maxTokens, 1_800) }),
            messages: [{ role: "user", content }],
          }),
          signal,
        });
        let res = await send();
        // 503 matlab model thodi der ke liye busy hai, ek baar aur try karo
        if (res.status === 503) {
          await new Promise((r) => setTimeout(r, 3_000));
          res = await send();
        }
        if (!gemini && !groq && (res.status === 401 || res.status === 403)) {
          return finish({ error: `NVIDIA key reject hui (${res.status}). Nayi key banakar Vercel me NVIDIA_API_KEY badliye.`, status: 502 });
        }
        if (!res.ok) {
          tried.push(`${model}: ${res.status}`);
          return;
        }
        const data = read(await res.json());
        if (data !== undefined) return finish({ data });
        tried.push(`${model}: jawab samajh nahi aaya`);
      } catch (e) {
        tried.push(`${model}: ${(e as Error).name === "TimeoutError" ? "time out" : "connection error"}`);
      }
    }

    start();
  });
}

// Model ke jawab me se JSON nikalo
export function replyJson(json: Record<string, unknown>) {
  const choices = json.choices as { message?: { content?: string } }[] | undefined;
  const text = (choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "");
  try {
    return JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? "");
  } catch {
    return undefined;
  }
}
