import { badAppleMedia, badAppleSize, isBadAppleFile, readBadApple } from "@/lib/bad-apple-media";

/*
 * The music and the MV for the profile's Bad Apple, at the addresses its player asks for,
 * from the server's state (lib/bad-apple-media.ts). Open like a public profile is: a visitor gets the music too.
 */
type Context = { params: Promise<{ file: string }> };

async function answer(request: Request, { params }: Context, body: boolean) {
  const { file } = await params;
  if (!isBadAppleFile(file)) return new Response("Not found", { status: 404 });
  const size = await badAppleSize(file);
  if (!size) return new Response("Not found", { status: 404 });
  const headers: Record<string, string> = { "Content-Type": badAppleMedia[file].type, "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" };
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    return new Response(body ? readBadApple(file, start, end) : null, { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) } });
  }
  return new Response(body ? readBadApple(file, 0, size - 1) : null, { headers: { ...headers, "Content-Length": String(size) } });
}

export const GET = (request: Request, context: Context) => answer(request, context, true);
export const HEAD = (request: Request, context: Context) => answer(request, context, false);
