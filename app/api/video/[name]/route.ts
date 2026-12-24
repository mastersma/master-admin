import { viewUrl } from "@/lib/r2";

// Store ki website ko video ka pakka link: har baar R2 ke naye signed link par bhej deta hai.
// Sirf Master me upload hui videos (videos/<uuid>.mp4|webm), isliye login nahi maangta.
export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!/^[0-9a-f-]{36}\.(mp4|webm)$/.test(name)) return new Response("Not found", { status: 404 });
  return new Response(null, { status: 302, headers: { Location: await viewUrl(`videos/${name}`), "Cache-Control": "no-store" } });
}
