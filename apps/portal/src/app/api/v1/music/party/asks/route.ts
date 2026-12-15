import { apiJson, apiUser, crossSite, readJson, unauthorized } from "@/lib/api-v1";
import { music } from "@/lib/music";
import { answerListenAsk, askToListen, listenAsksOf } from "@/lib/music/asks";

export const dynamic = "force-dynamic";

/** Asks to listen along: `{ incoming, outgoing }`, those to you still waiting and your own (with each answer). */
export async function GET() {
  const user = await apiUser();
  if (!user) return unauthorized();
  return music(async () => apiJson(await listenAsksOf(user.username)));
}

/** `{ to }` asks a friend who's playing music to listen along (answers `{ ask }`); `{ id, yes, partyId? }` answers one; `{ id, cancel: true }` takes yours back. */
export async function POST(request: Request) {
  const refused = crossSite(request);
  if (refused) return refused;
  const user = await apiUser();
  if (!user) return unauthorized();
  const read = await readJson(request);
  if ("response" in read) return read.response;
  const body = (read.body ?? {}) as { to?: unknown; id?: unknown; yes?: unknown; partyId?: unknown; cancel?: unknown };
  return music(async () => {
    if (typeof body.to === "string") return apiJson({ ask: await askToListen(user.username, body.to) }, 201);
    answerListenAsk(user.username, String(body.id ?? ""), { yes: body.yes === true, partyId: typeof body.partyId === "string" ? body.partyId : null, cancel: body.cancel === true });
    return apiJson({ ok: true });
  });
}
