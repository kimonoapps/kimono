import { apiJson, apiUser, unauthorized } from "@/lib/api-v1";
import { music, offlineMix } from "@/lib/music";

export const dynamic = "force-dynamic";

/** `?limit=500`: what the phone keeps for no connection: your most played, then songs like them. */
export async function GET(request: Request) {
  const user = await apiUser();
  if (!user) return unauthorized();
  const limit = Math.max(10, Math.min(1000, Number(new URL(request.url).searchParams.get("limit")) || 500));
  return music(async (config) => apiJson(await offlineMix(config, user.username, limit)));
}
