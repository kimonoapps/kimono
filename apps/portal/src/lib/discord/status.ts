import "server-only";
import { presenceOf } from "../presence";
import { cardOf } from "./card";
import { available } from "./config";
import { helper } from "./helper";
import { access, appsShown, linked, rowOf, user } from "./link";

const busy = new Set<string>();

/** Brings one person's status up to date: their client signed in, then what they have on (or nothing) shown. */
export async function nudge(username: string) {
  const u = user(username);
  if (busy.has(u) || !available()) return;
  busy.add(u);
  try {
    const row = rowOf(u);
    const apps = row ? appsShown(row) : [];
    if (!row || !apps.length) return;
    const bearer = await access(row);
    if (!bearer || !helper().signIn(u, bearer)) return;
    const presence = await presenceOf(u, apps);
    helper().show(u, presence && cardOf(presence));
  } catch (e) {
    console.error(`kimono: Discord status for ${u}:`, e);
  } finally {
    busy.delete(u);
  }
}

const g = globalThis as unknown as { kimonoDiscordTick?: NodeJS.Timeout };

/** Everyone's status, every fifteen seconds (started once, at boot). */
export function startDiscordStatus() {
  if (g.kimonoDiscordTick || !available()) return;
  helper().onReady = (who) => void nudge(who);
  const tick = () => { for (const u of linked()) void nudge(u); };
  g.kimonoDiscordTick = setInterval(tick, 15_000);
  g.kimonoDiscordTick.unref();
  setTimeout(tick, 2000).unref();
}

/* Reloaded in development: the running loop is the old code's, so this code's takes its place. */
if (g.kimonoDiscordTick) {
  clearInterval(g.kimonoDiscordTick);
  g.kimonoDiscordTick = undefined;
  startDiscordStatus();
}
