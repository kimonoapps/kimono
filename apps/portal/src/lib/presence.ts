import "server-only";
/**
 * What someone is doing in a Kimono app right now, said once in a shape of its own and shown
 * wherever it's wanted (Discord's status, lib/discord). Each app says what it has on in its own
 * presence file (music/presence.ts, watch/presence.ts, books/presence.ts); this picks the newest.
 */
import { portalOrigin } from "./account";

export type PresenceApp = "music" | "watch" | "books";

export type Presence = {
  app: PresenceApp;
  verb: "listening" | "watching" | "reading";
  /** The thing itself: the song, the show or film, the book. */
  subject: string;
  /** What's under it, most telling first: the artist then the album; the episode's name then S1:E3; the author then how far. */
  lines: string[];
  /** Its picture (a cover, a poster) and the words that go with it. */
  art: { url: string | null; caption: string };
  /** When it started and when it ends, epoch milliseconds; null where there's no clock (a book). */
  time: { start: number; end: number | null } | null;
  /** Where it opens in Kimono, on this server. */
  open: string;
  /** Where someone joins in (a listening or watch party), when there's one to join. */
  join: { label: string; url: string } | null;
  /** When the app last heard of it: the newest of several wins. */
  at: number;
};

/** A Kimono path made a whole address on this server. */
export const kimonoUrl = (path: string) => `${portalOrigin()}${path}`;

const sources: Record<PresenceApp, () => Promise<(username: string, now: number) => Presence | null | Promise<Presence | null>>> = {
  music: async () => (await import("./music/presence")).musicPresence,
  watch: async () => (await import("./watch/presence")).watchPresence,
  books: async () => (await import("./books/presence")).booksPresence,
};

/** What `username` has on now in the apps given, the newest of them; null for nothing. An app that fails says nothing. */
export async function presenceOf(username: string, apps: PresenceApp[], now = Date.now()): Promise<Presence | null> {
  const found = await Promise.all(apps.map(async (app) => {
    try { return (await sources[app]())(username, now); } catch { return null; }
  }));
  return found.filter((p): p is Presence => p !== null).sort((a, b) => b.at - a.at)[0] ?? null;
}
