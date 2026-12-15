import { apiError, apiJson, apiUser, crossSite, unauthorized } from "@/lib/api-v1";
import { DiscordProblem, linkUrl } from "@/lib/discord";

export const dynamic = "force-dynamic";

/** `{ url }`: Discord's sign-in, to open in a browser; it comes back to /api/v1/discord/callback and links Discord to your account. */
export async function POST(request: Request) {
  const refused = crossSite(request);
  if (refused) return refused;
  const user = await apiUser();
  if (!user) return unauthorized();
  try {
    return apiJson({ url: linkUrl(user.username) });
  } catch (e) {
    if (e instanceof DiscordProblem) return apiError(e.status, e.message);
    throw e;
  }
}
