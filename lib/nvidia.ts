// NVIDIA purane model band karta rehta hai. Naya model Vercel me NVIDIA_VISION_MODEL me daal do,
// wo sabse pehle try hoga. Baaki list fallback hai.
export const MODELS = [
  "nvidia/nemotron-3.5-super-vl-120b-a12b",
  "nvidia/nemotron-3.5-bolt-e4b",
  "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
  "google/gemma-3-12b-it",
];

export function nvidiaModels() {
  return [process.env.NVIDIA_VISION_MODEL?.trim(), ...MODELS].filter(Boolean) as string[];
}

type Ask<T> = {
  key: string;
  content: unknown;
  maxTokens: number;
  temperature: number;
  totalMs: number; // Vercel ke 60s ke andar rehna hai
  hedgeMs: number; // itni der me jawab na aaye to agla model bhi saath me chalao
  read: (json: Record<string, unknown>) => T | undefined; // kaam ka jawab na ho to undefined
};

export type Answer<T> = { data: T } | { error: string; status: number };

// Slow model ko roke bina agla model shuru karte hain, jo pehle sahi jawab de wahi lete hain.
// Isse ek 503 ya atka hua model baaki fallback ka time nahi kha sakta.
export function askNvidia<T>({ key, content, maxTokens, temperature, totalMs, hedgeMs, read }: Ask<T>): Promise<Answer<T>> {
  const models = [...new Set(nvidiaModels())];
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
      try {
        const send = () => fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            temperature,
            max_tokens: maxTokens,
            // Nemotron pehle lambi "soch" likhta hai jisme jawab adhoora reh jata hai, use band karo
            ...(model.includes("nemotron") && { chat_template_kwargs: { enable_thinking: false } }),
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
        if (res.status === 401 || res.status === 403) {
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
