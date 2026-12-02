import { apiJson, apiUser, unauthorized } from "@/lib/api-v1";
import { wrappedCacheMs, wrappedFor, type Wrapped } from "@/lib/wrapped";

export const dynamic = "force-dynamic";

/* Counting a year takes a moment: one person's recap is kept a little while. */
const kept = globalThis as unknown as { kimonoWrapped?: Map<string, { at: number; body: Wrapped }> };

/** `?tz=<minutes east of UTC>`: your Kimono Wrapped, or `{ available: false }` outside its weeks. */
export async function GET(request: Request) {
  const user = await apiUser();
  if (!user) return unauthorized();
  const tzRaw = Number(new URL(request.url).searchParams.get("tz") ?? 0);
  const tz = Number.isFinite(tzRaw) ? Math.max(-840, Math.min(840, Math.round(tzRaw))) : 0;
  const cache = (kept.kimonoWrapped ??= new Map());
  const id = `${user.username.toLowerCase()}:${tz}`;
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < wrappedCacheMs) return apiJson(hit.body);
  const body = await wrappedFor(user.username, tz);
  cache.set(id, { at: Date.now(), body });
  return apiJson(body);
}
