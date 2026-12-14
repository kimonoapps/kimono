import { apiError, apiJson, apiUser, crossSite, readJson, unauthorized } from "@/lib/api-v1";
import { changeDiscord, discordOf, DiscordProblem, unlinkDiscord } from "@/lib/discord";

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

/** `{ on?, music?, watch?, books? }`: your Discord status on or off, and which apps it shows, keeping the link. */
export async function PUT(request: Request) {
  const refused = crossSite(request);
  if (refused) return refused;
  const user = await apiUser();
  if (!user) return unauthorized();
  const read = await readJson(request);
  if ("response" in read) return read.response;
  const body = (read.body ?? {}) as Record<string, unknown>;
  const change: { on?: boolean; music?: boolean; watch?: boolean; books?: boolean } = {};
  for (const k of ["on", "music", "watch", "books"] as const) if (typeof body[k] === "boolean") change[k] = body[k] as boolean;
  if (!Object.keys(change).length) return apiError(400, "On or off?");
  return answer(() => changeDiscord(user.username, change));
}

/** Unlinks Discord from your account. */
export async function DELETE(request: Request) {
  const refused = crossSite(request);
  if (refused) return refused;
  const user = await apiUser();
  if (!user) return unauthorized();
  return answer(() => unlinkDiscord(user.username));
}
