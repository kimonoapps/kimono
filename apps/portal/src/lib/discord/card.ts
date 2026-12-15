import "server-only";
import { publicOrigin } from "../account";
import type { Presence, PresenceApp } from "../presence";

/*
 * A Presence laid out as Discord's card. Discord gives a card a heading ("Listening to …",
 * "Watching …"), two lines under it, a picture with a small one in its corner, and a clock.
 * Listening cards also print the picture's words as a third line; Watching cards don't.
 *
 *   Listening   Listening to Kimono Music · song · artists · (album, from the picture's words)
 *   Watching    Watching Kimono Watch · show · episode's name · S1:E3   (a film: · film · year)
 *   Reading     Watching Kimono Books · Reading <book> · authors · 37%   (Discord has no "Reading")
 */

/** Discord's activity types. */
const LISTENING = 2, WATCHING = 3;

export type Card = {
  type: typeof LISTENING | typeof WATCHING;
  /** Which line the member list shows beside your name: the first line (the song, show or book) unless a card says otherwise. */
  shown: "heading" | "details" | "state";
  heading: string;
  details: string;
  state: string;
  picture: string;
  pictureWords: string;
  /** The app's own icon, in the picture's corner, and its name. */
  badge: string;
  badgeWords: string;
  start: number;
  end: number;
  /** Up to two buttons: joining in first, when there's something to join, then Open in Kimono. */
  buttons: { label: string; url: string }[];
};

const names: Record<PresenceApp, string> = { music: "Kimono Music", watch: "Kimono Watch", books: "Kimono Books" };

/** Where Discord fetches the apps' icons: this server's own when it's public, else Kimono's site (the same icons). */
const KIMONO_SITE = "https://www.kimonolabs.dev";
const badgeOf = (app: PresenceApp) => `${publicOrigin() || KIMONO_SITE}/app-icon/${app}/512.png`;

/** Discord takes 2 to 128 characters a line. */
const cut = (s: string | undefined) => {
  const t = (s ?? "").trim();
  return t.length > 128 ? `${t.slice(0, 127)}…` : t;
};

export function cardOf(p: Presence): Card {
  const app = names[p.app];
  const [first, second] = p.lines;
  const base = {
    picture: p.art.url ?? "", pictureWords: cut(p.art.caption), badge: badgeOf(p.app), badgeWords: app,
    start: p.time?.start ?? 0, end: p.time?.end ?? 0, shown: "details" as const,
    buttons: [...(p.join ? [p.join] : []), { label: "Open in Kimono", url: p.open }],
  };
  switch (p.verb) {
    case "listening":
      return { ...base, type: LISTENING, heading: app, details: cut(p.subject), state: cut(first), pictureWords: cut(second ?? p.art.caption) };
    case "watching":
      /* The show (or film) in bold, which is also what the member list shows; an episode's name and S1:E3 share the line under it. */
      return { ...base, type: WATCHING, heading: app, details: cut(p.subject), state: cut(p.lines.join(" · ")) };
    case "reading":
      return { ...base, type: WATCHING, heading: app, details: cut(`Reading ${p.subject}`), state: cut(p.lines.join(" · ")) };
  }
}
