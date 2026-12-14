import "server-only";
import { kimonoUrl, type Presence } from "../presence";
import { getQueue } from "./index";
import { partiesFor } from "./party-live";

/** Music's players save the queue every fifteen seconds while a song plays: a minute without means it stopped. */
const LIVE = 60 * 1000;

/** A song's own address: /music/song/<Deezer id>, or yt-<video> for one only YouTube has. */
const songPath = (key: string) => `/music/song/${key.startsWith("dz:") ? key.slice(3) : key.replace(/^yt:/, "yt-")}`;

/** The song playing now: its title, then the artists, then the album; Listen together while they're in a listening party, else Ask to join (lib/music/asks). */
export async function musicPresence(username: string, now: number): Promise<Presence | null> {
  const q = getQueue(username);
  const t = q?.playing ? q.tracks[q.index] : null;
  const at = q ? Date.parse(q.updatedAt) : 0;
  if (!q || !t || now - at >= LIVE) return null;
  const start = at - Math.round(q.position * 1000);
  const party = (await partiesFor(username)).find((p) => p.host.username === username.toLowerCase() || p.members.some((m) => m.username === username.toLowerCase()));
  return {
    app: "music", verb: "listening", subject: t.title,
    lines: [t.artists.map((a) => a.name).join(", "), t.album?.title ?? ""].filter(Boolean),
    art: { url: t.album?.cover ?? null, caption: t.album?.title ?? t.title },
    time: { start, end: t.duration > 0 ? start + t.duration * 1000 : null },
    open: kimonoUrl(songPath(t.key)),
    join: party
      ? { label: "Listen together", url: kimonoUrl(`/music/party/${encodeURIComponent(party.id)}`) }
      : { label: "Ask to join", url: kimonoUrl(`/music?ask=${encodeURIComponent(username.toLowerCase())}`) },
    at,
  };
}
