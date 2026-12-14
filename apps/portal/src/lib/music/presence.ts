import "server-only";
import type { Presence } from "../presence";
import { getQueue } from "./index";

/** Music's players save the queue every fifteen seconds while a song plays: a minute without means it stopped. */
const LIVE = 60 * 1000;

/** The song playing now: its title, then the artists, then the album. */
export function musicPresence(username: string, now: number): Presence | null {
  const q = getQueue(username);
  const t = q?.playing ? q.tracks[q.index] : null;
  const at = q ? Date.parse(q.updatedAt) : 0;
  if (!q || !t || now - at >= LIVE) return null;
  const start = at - Math.round(q.position * 1000);
  return {
    app: "music", verb: "listening", subject: t.title,
    lines: [t.artists.map((a) => a.name).join(", "), t.album?.title ?? ""].filter(Boolean),
    art: { url: t.album?.cover ?? null, caption: t.album?.title ?? t.title },
    time: { start, end: t.duration > 0 ? start + t.duration * 1000 : null }, at,
  };
}
