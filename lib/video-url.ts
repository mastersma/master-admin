// Master me upload hui video (videos/...) ka pakka public link; bahar ka https link waisa hi.
export function publicVideoUrl(video: unknown): string | null {
  const v = typeof video === "string" ? video : "";
  if (v.startsWith("https://")) return v;
  const host = process.env.MASTER_PUBLIC_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (!v.startsWith("videos/") || !host) return null;
  return `${host.startsWith("http") ? host.replace(/\/+$/, "") : `https://${host}`}/api/video/${v.slice(7)}`;
}
