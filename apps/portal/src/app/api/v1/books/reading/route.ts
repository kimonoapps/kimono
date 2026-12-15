import { apiError, apiJson, apiUser, crossSite, readJson, unauthorized } from "@/lib/api-v1";
import { readerSays } from "@/lib/books/reading";
import { nudge } from "@/lib/discord";

export const dynamic = "force-dynamic";

/**
 * `{ reader, key }`: this reader (a tab, a phone) has the book open, said as it opens and every
 * half minute while it's on screen; `{ reader, key: null }`: it closed, or left the screen.
 * Your Discord status reads while a book is open and stops as it closes (lib/books/reading.ts).
 */
export async function POST(request: Request) {
  const refused = crossSite(request);
  if (refused) return refused;
  const user = await apiUser();
  if (!user) return unauthorized();
  const read = await readJson(request);
  if ("response" in read) return read.response;
  const body = (read.body ?? {}) as { reader?: unknown; key?: unknown };
  const reader = typeof body.reader === "string" ? body.reader.slice(0, 64) : "";
  if (!reader) return apiError(400, "Which reader? Say its id.");
  if (body.key !== null && typeof body.key !== "string") return apiError(400, "Which book? A key, or null once it's closed.");
  readerSays(user.username, reader, body.key);
  void nudge(user.username);
  return apiJson({ ok: true });
}
