import { auth } from "@/auth";
import { badAppleMedia, badAppleSize, dropBadApple, isBadAppleFile, readBadApple, writeBadApple } from "@/lib/bad-apple-media";

/*
 * The music and the MV an administrator uploaded for the profile's Bad Apple, at the addresses
 * its player asks for. Signed-in people only. It sits outside /api/v1 so the upload streams
 * straight to disk (src/proxy.ts would copy the body, and keep only the start of a big one).
 */
type Context = { params: Promise<{ file: string }> };

async function answer(request: Request, { params }: Context, body: boolean) {
  const { file } = await params;
  if (!isBadAppleFile(file)) return new Response("Not found", { status: 404 });
  const session = await auth();
  if (!session?.user) return new Response("Sign in first", { status: 401 });
  const size = await badAppleSize(file);
  if (!size) return new Response("Not found", { status: 404 });
  const headers: Record<string, string> = { "Content-Type": badAppleMedia[file].type, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" };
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

/** An administrator, asking from Kimono's own pages. */
async function admin(request: Request) {
  const origin = request.headers.get("origin");
  const host = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "").split(",")[0].trim();
  if (!origin || new URL(origin).host !== host) return false;
  const session = await auth();
  return session?.user?.role === "owner" || session?.user?.role === "admin";
}

export async function PUT(request: Request, { params }: Context) {
  const { file } = await params;
  if (!isBadAppleFile(file)) return new Response("Not found", { status: 404 });
  if (!await admin(request)) return new Response("Only administrators can do that.", { status: 403 });
  if (!request.body) return new Response("That file is empty.", { status: 400 });
  try { await writeBadApple(file, request.body); } catch (error) {
    return new Response(error instanceof Error && /too big|empty/.test(error.message) ? error.message : "That didn't upload.", { status: 400 });
  }
  return new Response(null, { status: 204 });
}

export async function DELETE(request: Request, { params }: Context) {
  const { file } = await params;
  if (!isBadAppleFile(file)) return new Response("Not found", { status: 404 });
  if (!await admin(request)) return new Response("Only administrators can do that.", { status: 403 });
  await dropBadApple(file);
  return new Response(null, { status: 204 });
}
