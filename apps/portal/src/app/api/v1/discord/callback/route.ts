import { NextResponse } from "next/server";
import { portalOrigin } from "@/lib/account";
import { DiscordProblem, finishLink } from "@/lib/discord";

export const dynamic = "force-dynamic";

/** Discord's sign-in comes back here (its `state` says whose it was), then on to a page saying how it went. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const state = q.get("state") ?? "", code = q.get("code");
  const to = (outcome: string) => NextResponse.redirect(`${portalOrigin()}/discord/linked?${new URLSearchParams({ outcome })}`, 303);
  if (!code) return to(q.get("error") === "access_denied" ? "cancelled" : "failed");
  try {
    await finishLink(state, code);
    return to("linked");
  } catch (e) {
    if (e instanceof DiscordProblem) console.error("kimono: Discord link:", e.message);
    else console.error("kimono: Discord link:", e);
    return to("failed");
  }
}
