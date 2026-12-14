import { apiError, apiJson, apiUser, crossSite, readJson, unauthorized } from "@/lib/api-v1";
import { discordOf, DiscordProblem, turnDiscord, unlinkDiscord } from "@/lib/discord";

export const dynamic = "force-dynamic";

const answer = async (f: () => Promise<unknown>) => {
  try { return apiJson(await f()); } catch (e) {
    if (e instanceof DiscordProblem) return apiError(e.status, e.message);
    throw e;
  }
};

/** `{ linked, name, on }`: whether Discord is linked to your account, as whom, and whether your status shows what you play. */
export async function GET() {
  const user = await apiUser();
  if (!user) return unauthorized();
  return apiJson(discordOf(user.username));
}

/** `{ on }`: your Discord status on or off, keeping the link. */
export async function PUT(request: Request) {
  const refused = crossSite(request);
  if (refused) return refused;
  const user = await apiUser();
  if (!user) return unauthorized();
  const read = await readJson(request);
  if ("response" in read) return read.response;
  const on = (read.body as { on?: unknown } | null)?.on;
  if (typeof on !== "boolean") return apiError(400, "On or off?");
  return answer(() => turnDiscord(user.username, on));
}

/** Unlinks Discord from your account. */
export async function DELETE(request: Request) {
  const refused = crossSite(request);
  if (refused) return refused;
  const user = await apiUser();
  if (!user) return unauthorized();
  return answer(() => unlinkDiscord(user.username));
}
