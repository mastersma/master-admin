// NVIDIA purane model band karta rehta hai. Naya model Vercel me NVIDIA_VISION_MODEL me daal do,
// wo sabse pehle try hoga. Baaki list fallback hai.
const MODELS = [
  "nvidia/nemotron-3.5-super-vl-120b-a12b",
  "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
  "meta/muse-glimmer-30b",
  "google/diffusiongemma-26b-a4b-it",
];

export function nvidiaModels() {
  return [process.env.NVIDIA_VISION_MODEL?.trim(), ...MODELS].filter(Boolean) as string[];
}
