import { watchArt } from "@/lib/watch/watch-art";

/* A show or film drawn as a disc case (lib/watch/watch-art.ts), for Discord's status: open to anyone, as a poster is. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const png = await watchArt(decodeURIComponent(id).replace(/\.png$/, ""));
  if (!png) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" } });
}
