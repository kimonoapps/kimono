import { apiJson, apiUser, unauthorized } from "@/lib/api-v1";
import { music, offlineMix } from "@/lib/music";

export const dynamic = "force-dynamic";

/** `?limit=500&suggest=0`: what the phone keeps for no connection: your most played, then (unless suggest=0) songs like them. */
export async function GET(request: Request) {
  const user = await apiUser();
  if (!user) return unauthorized();
  const p = new URL(request.url).searchParams;
  const limit = Math.max(10, Math.min(1000, Number(p.get("limit")) || 500));
  return music(async (config) => apiJson(await offlineMix(config, user.username, limit, p.get("suggest") !== "0")));
}
