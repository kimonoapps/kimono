import { bookArt } from "@/lib/books/book-art";

/* A book drawn as an object (lib/books/book-art.ts), for Discord's status: open to anyone, as a cover is. */
export async function GET(_: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const png = await bookArt(decodeURIComponent(key).replace(/\.png$/, ""));
  if (!png) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" } });
}
