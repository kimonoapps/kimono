import "server-only";
import { kimonoUrl, type Presence } from "../presence";
import { getQueue } from "./index";
import { positionOf } from "./party";
import { partyWith } from "./party-live";

/** Music's players save the queue every fifteen seconds while a song plays: a minute without means it stopped. */
const LIVE = 60 * 1000;

/** A song's own address: /music/song/<Deezer id>, or yt-<video> for one only YouTube has. */
const songPath = (key: string) => `/music/song/${key.startsWith("dz:") ? key.slice(3) : key.replace(/^yt:/, "yt-")}`;

/**
 * The song playing now: its title, then the artists, then the album. In a listen party it's the
 * party's song on the party's clock (players don't save their own queue while in one), with Listen
 * together when it's their own; otherwise the queue they last saved, with Ask to join (lib/music/asks). Only a listen
 * party is listening together: a shared playlist isn't.
 */
export function musicPresence(username: string, now: number): Presence | null {
  const party = partyWith(username, now);
  const queue = getQueue(username);
  const saved = queue ? Date.parse(queue.updatedAt) : 0;
  const playing = party
    ? (party.playing || party.waiting) && party.tracks[party.index] ? { track: party.tracks[party.index], start: now - Math.round(positionOf(party, now) * 1000), at: now } : null
    : queue?.playing && queue.tracks[queue.index] && now - saved < LIVE ? { track: queue.tracks[queue.index], start: saved - Math.round(queue.position * 1000), at: saved } : null;
  if (!playing) return null;
  const { track: t, start, at } = playing;
  return {
    app: "music", verb: "listening", subject: t.title,
    lines: [t.artists.map((a) => a.name).join(", "), t.album?.title ?? ""].filter(Boolean),
    art: { url: t.album?.cover ?? null, caption: t.album?.title ?? t.title },
    time: { start, end: t.duration > 0 ? start + t.duration * 1000 : null },
    open: kimonoUrl(songPath(t.key)),
    /* A guest's party is open to the host's friends, not theirs: their own friends ask, and they let them in. */
    join: party && party.open && party.host === username.toLowerCase()
      ? { label: "Listen together", url: kimonoUrl(`/music/party/${encodeURIComponent(party.id)}`) }
      : { label: "Ask to join", url: kimonoUrl(`/music?ask=${encodeURIComponent(username.toLowerCase())}`) },
    at,
  };
}
