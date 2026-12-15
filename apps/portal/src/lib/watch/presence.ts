import "server-only";
import { portalOrigin, publicOrigin } from "../account";
import { kimonoUrl, type Presence } from "../presence";
import { watchingNow } from "./friends-live";
import { watchDb } from "./index";

/**
 * The episode or film playing now: a show with the episode's name then S1:E3, a film with its year.
 * Its picture is the title as a disc case (app/watch-art) where that can be fetched.
 * Watch together joins their watch party; out of one, Ask to join asks them from Watch's Friends.
 */
export function watchPresence(username: string, now: number): Presence | null {
  const w = watchingNow(username, portalOrigin(), now);
  if (!w) return null;
  const start = now - Math.round(w.position * 1000);
  const episode = w.season || w.episode
    ? (watchDb().prepare("SELECT name FROM episodes WHERE title_id = ? AND season = ? AND number = ?").get(w.title.id, w.season, w.episode) as { name: string } | undefined)?.name ?? ""
    : "";
  const page = `/watch/title/${encodeURIComponent(w.title.id).replace(/%3A/gi, ":")}`;
  const play = w.season || w.episode ? `${page}/s${w.season}e${w.episode}` : `${page}/play`;
  const lines = w.label ? [episode, w.label] : [w.title.year ? String(w.title.year) : ""];
  return {
    app: "watch", verb: "watching", subject: w.title.name, lines: lines.filter(Boolean),
    art: { url: publicOrigin() ? `${publicOrigin()}/watch-art/${encodeURIComponent(w.title.id)}.png` : w.title.poster, caption: w.title.name },
    time: { start, end: w.duration > 0 ? start + Math.round(w.duration * 1000) : null },
    open: kimonoUrl(page),
    join: w.partyId
      ? { label: "Watch together", url: kimonoUrl(`${play}?party=${encodeURIComponent(w.partyId)}`) }
      : { label: "Ask to join", url: kimonoUrl(`/watch/friends?ask=${encodeURIComponent(username.toLowerCase())}`) },
    at: w.at,
  };
}
