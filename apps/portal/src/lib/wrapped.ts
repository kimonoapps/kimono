import "server-only";

import { existsSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { stateDir } from "./state";

/*
 * 包 Kimono Wrapped: your year in Kimono, told as a story, for a few weeks at the
 * turn of the year (December, and January until the 15th, about the year just
 * gone). Everything is counted from what the apps already keep; nothing new is
 * collected for it but Drive's downloads (lib/drive/downloads.ts), which start
 * counting the day it shipped. The words are written here, so the phone (and
 * one day the web) only draws the slides.
 *
 * Each app gives its numbers; a few slides set one app's against another's
 * (songs played while Kimono AI was busy, the days you showed up at all); and
 * a fixed set of scenarios, each with its own test, picks your personality and
 * the badges you earned.
 */

/** `value` sizes a bar; `hit` marks the one that matters (the peak hour, the right answer). */
export type WrappedItem = { title: string; subtitle?: string; image?: string | null; count?: string; value?: number; hit?: boolean };
/*
 * How a slide is drawn, so the story never shows the same page twice in a row:
 * a number on its own (stat), the big minutes with words racing past (marquee),
 * your member number counting down to you (rank), the year's days as dots
 * (calendar), the hours as bars (clock), a guess before the answer (quiz), two
 * numbers fighting for the screen (split), lines landing one at a time (stack),
 * a chat (chat), a cover under a spotlight (spotlight), a top five counted down
 * (countdown), tombstones (graveyard), book spines (shelf), stickers (badges),
 * or a few numbers as tiles in a grid, the hit item the punchline (bento).
 * A phone that doesn't know a kind draws it as a stat.
 */
export type WrappedSlide = {
  kind: "intro" | "stat" | "top" | "persona" | "recap" | "marquee" | "rank" | "calendar" | "clock" | "quiz" | "split" | "stack" | "chat" | "spotlight" | "countdown" | "graveyard" | "shelf" | "badges" | "bento";
  /** The slide's ink: a hex colour the phone paints the whole story page with. */
  color: string;
  kicker: string;
  big?: string;
  unit?: string;
  line: string;
  items?: WrappedItem[];
  image?: string | null;
  /** rank: where the count starts (everyone), before it falls to you. */
  from?: number;
  /** calendar: the days of the year you showed up, 0 for the 1st of January. */
  grid?: number[];
  /** What it asks before the answer shows: a quiz asks with its items; any other kind asks with [choices] first. */
  question?: string;
  /** The answers to pick from, the right one marked hit: the slide waits for a guess, then plays. */
  choices?: WrappedItem[];
};
export type WrappedRecap = { label: string; value: string };
export type Wrapped = {
  available: boolean;
  year: number;
  /** The last day it can be opened, ISO. */
  until: string;
  title: string;
  slides: WrappedSlide[];
  recap: WrappedRecap[];
  /** What Share sends: the recap in words. */
  share: string;
};

const DAY = 86_400_000;

/** Open from the 1st of December until the end of the 15th of January, about December's year. KIMONO_WRAPPED=always opens it any day, to try. */
export function wrappedWindow(now = new Date()): { open: boolean; year: number; until: Date } {
  const month = now.getMonth();
  const year = month === 11 ? now.getFullYear() : now.getFullYear() - 1;
  const until = new Date(year + 1, 0, 15, 23, 59, 59);
  const open = process.env.KIMONO_WRAPPED === "always" || month === 11 || (month === 0 && now.getDate() <= 15);
  return { open, year, until };
}

/* Each app's database, if this Kimono has ever opened it: a recap doesn't make an app's files exist. */
async function dbOf(file: string, open: () => Promise<DatabaseSync>): Promise<DatabaseSync | null> {
  if (!existsSync(join(stateDir, file))) return null;
  try { return await open(); } catch { return null; }
}

function safely<T>(work: () => T): T | null {
  try { return work(); } catch (problem) { console.warn("[wrapped]", problem); return null; }
}

const n = (value: number) => Math.round(value).toLocaleString("en-US");
const one = (value: number, word: string, many = `${word}s`) => `${n(value)} ${Math.round(value) === 1 ? word : many}`;
function bytes(size: number) {
  const units = ["bytes", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (size >= 1000 && i < units.length - 1) { size /= 1000; i++; }
  return `${i === 0 ? Math.round(size) : size.toFixed(size < 10 ? 1 : 0)} ${units[i]}`;
}
function compact(value: number) {
  if (value >= 1e9) return `${(value / 1e9).toFixed(1)}B`;
  if (value >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
  if (value >= 1e4) return `${Math.round(value / 1e3)}K`;
  return n(value);
}
const pick = <T,>(list: T[], seed: number) => list[Math.abs(Math.floor(seed)) % list.length];
const hourWord = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "am" : "pm"}`;
const ordinal = (k: number) => `${k}${k % 100 >= 11 && k % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][k % 10] ?? "th"}`;

/* ── what each app kept ── */

type Ai = {
  messages: number; chats: number; dollars: number; tokens: number; up: number; down: number; stopped: number;
  model: string | null; busiest: { title: string; asks: number } | null;
  asks: number[]; turns: [number, number][];
};
type DriveStats = { uploads: number; uploadBytes: number; biggest: { name: string; size: number } | null; downloads: number; downloadBytes: number; times: number[] };
type Song = { key: string; title: string; artist: string; cover: string | null; plays: number };
type MusicStats = {
  minutes: number; plays: number; skips: number; songs: number; artists: number; top: Song[];
  artist: { name: string; minutes: number; picture: string | null } | null; album: { title: string; artist: string; cover: string | null; plays: number } | null;
  times: number[];
};
type BookStats = { read: { title: string; authors: string; cover: string | null }[]; pages: number; reading: number; abandoned: number };
type WatchStats = {
  minutes: number; shows: number; episodes: number; movies: number; bailed: number;
  pilots: string[]; top: { name: string; episodes: number; poster: string | null } | null; genre: string | null; times: number[];
};

async function aiOf(user: string, from: number, to: number): Promise<Ai | null> {
  const db = await dbOf("code/code.db", async () => (await import("./code")).db());
  if (!db) return null;
  return safely(() => {
    const mine = "JOIN workspaces w ON w.id = e.workspace_id";
    const asked = `json_extract(e.data, '$.kind') = 'ask' AND lower(coalesce(json_extract(e.data, '$.by'), w.owner)) = ? AND e.at >= ? AND e.at < ?`;
    const asks = (db.prepare(`SELECT e.at AS at FROM events e ${mine} WHERE ${asked}`).all(user, from, to) as { at: number }[]).map((r) => r.at);
    const chats = (db.prepare("SELECT COUNT(*) AS c FROM workspaces WHERE lower(owner) = ? AND created_at >= ? AND created_at < ?").get(user, from, to) as { c: number }).c;
    const dollars = (db.prepare("SELECT COALESCE(SUM(weight), 0) AS s FROM usage WHERE lower(username) = ? AND at >= ? AND at < ?").get(user, from, to) as { s: number }).s;
    /* Every turn reads its whole conversation again: the context it ended on, summed, is about what it went through. */
    const done = db.prepare(`SELECT COALESCE(SUM(json_extract(e.data, '$.context.used')), 0) AS tokens,
        SUM(CASE WHEN json_extract(e.data, '$.cancelled') THEN 1 ELSE 0 END) AS stopped
      FROM events e ${mine} WHERE json_extract(e.data, '$.kind') = 'done' AND lower(w.owner) = ? AND e.at >= ? AND e.at < ?`).get(user, from, to) as { tokens: number; stopped: number | null };
    const model = (db.prepare(`SELECT json_extract(e.data, '$.model') AS m, COUNT(*) AS c FROM events e ${mine}
      WHERE json_extract(e.data, '$.kind') = 'done' AND lower(w.owner) = ? AND e.at >= ? AND e.at < ? AND json_extract(e.data, '$.model') IS NOT NULL
      GROUP BY m ORDER BY c DESC LIMIT 1`).get(user, from, to) as { m: string } | undefined)?.m ?? null;
    const busiest = db.prepare(`SELECT w.title AS title, COUNT(*) AS asks FROM events e ${mine} WHERE ${asked} GROUP BY w.id ORDER BY asks DESC LIMIT 1`).get(user, from, to) as { title: string; asks: number } | undefined;
    let up = 0, down = 0;
    try {
      for (const r of db.prepare("SELECT rating, COUNT(*) AS c FROM ai_ratings WHERE lower(username) = ? AND at >= ? AND at < ? GROUP BY rating").all(user, from, to) as { rating: number; c: number }[]) {
        if (r.rating > 0) up = r.c; else down = r.c;
      }
    } catch { /* a Kimono from before ratings */ }
    const turns = (db.prepare(`SELECT t.started_at AS a, t.ended_at AS b FROM turns t JOIN workspaces w ON w.id = t.workspace_id
      WHERE lower(w.owner) = ? AND t.started_at >= ? AND t.started_at < ? AND t.ended_at IS NOT NULL ORDER BY t.started_at`).all(user, from, to) as { a: number; b: number }[]).map((r) => [r.a, r.b] as [number, number]);
    return { messages: asks.length, chats, dollars, tokens: done.tokens, stopped: done.stopped ?? 0, up, down, model, busiest: busiest?.title ? busiest : null, asks, turns };
  });
}

async function driveOf(user: string, from: number, to: number): Promise<DriveStats | null> {
  const drive = await import("./drive");
  if (!existsSync(join(drive.root, "drive.db"))) return null;
  let db: DatabaseSync;
  try { db = drive.db(); } catch { return null; }
  return safely(() => {
    const files = db.prepare("SELECT name, size, created_at FROM nodes WHERE kind = 'file' AND lower(created_by) = ? AND created_at >= ? AND created_at < ?").all(user, from, to) as { name: string; size: number | null; created_at: number }[];
    let down = { c: 0, s: 0 };
    try { down = db.prepare("SELECT COUNT(*) AS c, COALESCE(SUM(size), 0) AS s FROM downloads WHERE username = ? AND at >= ? AND at < ?").get(user, from, to) as { c: number; s: number }; } catch { /* not counted yet */ }
    const biggest = files.reduce<{ name: string; size: number } | null>((big, f) => (f.size ?? 0) > (big?.size ?? -1) ? { name: f.name, size: f.size ?? 0 } : big, null);
    return { uploads: files.length, uploadBytes: files.reduce((s, f) => s + (f.size ?? 0), 0), biggest, downloads: down.c, downloadBytes: down.s, times: files.map((f) => f.created_at) };
  });
}

async function musicOf(user: string, from: number, to: number): Promise<MusicStats | null> {
  const db = await dbOf("music/music.db", async () => (await import("./music")).musicDb());
  if (!db) return null;
  return safely(() => {
    const rows = db.prepare("SELECT track, artists, seconds, played_at FROM plays WHERE username = ? AND played_at >= ? AND played_at < ?").all(user, from, to) as { track: string; artists: string; seconds: number; played_at: number }[];
    const track = db.prepare("SELECT data FROM tracks WHERE key = ?");
    const trackOf = (key: string) => {
      const row = track.get(key) as { data: string } | undefined;
      try { return row ? JSON.parse(row.data) as { title?: string; artists?: { name?: string; picture?: string | null }[]; album?: { key?: string; title?: string; cover?: string | null } } : null; } catch { return null; }
    };
    let seconds = 0, plays = 0, skips = 0;
    const songs = new Map<string, number>();
    const artists = new Map<string, { minutes: number; picture: string | null }>();
    for (const row of rows) {
      seconds += row.seconds;
      if (row.seconds >= 30) { plays++; songs.set(row.track, (songs.get(row.track) ?? 0) + 1); } else skips++;
      let list: { name?: string; picture?: string | null }[] = [];
      try { list = JSON.parse(row.artists); } catch { /* none */ }
      for (const a of list) if (a?.name) {
        const was = artists.get(a.name) ?? { minutes: 0, picture: null };
        artists.set(a.name, { minutes: was.minutes + row.seconds / 60, picture: was.picture ?? a.picture ?? null });
      }
    }
    const ranked = [...songs].sort((a, b) => b[1] - a[1]);
    const top: Song[] = ranked.slice(0, 5).map(([key, count]) => {
      const t = trackOf(key);
      return { key, title: t?.title ?? "A song", artist: t?.artists?.map((a) => a.name).filter(Boolean).join(", ") ?? "", cover: t?.album?.cover ?? null, plays: count };
    });
    const albums = new Map<string, { title: string; artist: string; cover: string | null; plays: number }>();
    for (const [key, count] of ranked.slice(0, 400)) {
      const t = trackOf(key);
      const id = t?.album?.key ?? t?.album?.title;
      if (!id || !t?.album?.title) continue;
      const was = albums.get(id) ?? { title: t.album.title, artist: t.artists?.[0]?.name ?? "", cover: t.album.cover ?? null, plays: 0 };
      albums.set(id, { ...was, plays: was.plays + count });
    }
    const artist = [...artists].sort((a, b) => b[1].minutes - a[1].minutes)[0];
    return {
      minutes: seconds / 60, plays, skips, songs: songs.size, artists: artists.size, top,
      artist: artist ? { name: artist[0], ...artist[1] } : null, album: [...albums.values()].sort((a, b) => b.plays - a.plays)[0] ?? null,
      times: rows.map((r) => r.played_at).sort((a, b) => a - b),
    };
  });
}

async function booksOf(user: string, from: number, to: number): Promise<BookStats | null> {
  const db = await dbOf("books/books.db", async () => (await import("./books")).booksDb());
  if (!db) return null;
  const { getBook } = await import("./books");
  return safely(() => {
    const read = db.prepare("SELECT key FROM shelf WHERE username = ? AND state = 'read' AND updated_at >= ? AND updated_at < ? ORDER BY updated_at").all(user, from, to) as { key: string }[];
    const reading = (db.prepare("SELECT COUNT(*) AS c FROM shelf WHERE username = ? AND state = 'reading'").get(user) as { c: number }).c;
    /* Started this year, left under a tenth of the way in, and not touched for two months. */
    const abandoned = (db.prepare("SELECT COUNT(*) AS c FROM shelf WHERE username = ? AND state = 'reading' AND fraction < 0.1 AND added_at >= ? AND updated_at < ?").get(user, from, Date.now() - 60 * DAY) as { c: number }).c;
    let pages = 0;
    const list = read.flatMap(({ key }) => {
      const book = getBook(key);
      if (!book) return [];
      pages += book.pages ?? 0;
      return [{ title: book.title, authors: book.authors.join(", "), cover: book.cover ?? null }];
    });
    return { read: list, pages, reading, abandoned };
  });
}

async function watchOf(user: string, from: number, to: number): Promise<WatchStats | null> {
  const db = await dbOf("watch/watch.db", async () => (await import("./watch")).watchDb());
  if (!db) return null;
  return safely(() => {
    const rows = db.prepare(`SELECT p.title_id AS id, p.season AS season, p.episode AS episode, p.position AS position, p.duration AS duration, p.updated_at AS at,
        t.kind AS kind, t.name AS name, t.genres AS genres, t.poster AS poster
      FROM progress p LEFT JOIN titles t ON t.id = p.title_id WHERE lower(p.username) = ? AND p.updated_at >= ? AND p.updated_at < ?`).all(user, from, to) as
      { id: string; season: number; episode: number; position: number; duration: number; at: number; kind: string | null; name: string | null; genres: string | null; poster: string | null }[];
    let seconds = 0, episodes = 0, bailed = 0;
    const shows = new Map<string, { name: string; episodes: number; poster: string | null; started: number; first: boolean }>();
    const movies = new Set<string>();
    const genres = new Map<string, number>();
    for (const r of rows) {
      const heard = Math.max(0, Math.min(r.position, r.duration > 0 ? r.duration : r.position));
      seconds += heard;
      const watched = r.duration > 0 ? r.position / r.duration >= 0.6 : r.position > 600;
      if (r.kind === "movie") { if (watched) movies.add(r.id); else if (r.position > 300) bailed++; }
      else {
        const was = shows.get(r.id) ?? { name: r.name ?? "A show", episodes: 0, poster: r.poster, started: 0, first: false };
        shows.set(r.id, { ...was, episodes: was.episodes + (watched ? 1 : 0), started: was.started + 1, first: was.first || (r.season <= 1 && r.episode <= 1) });
        if (watched) episodes++;
      }
      let list: string[] = [];
      try { list = JSON.parse(r.genres ?? "[]"); } catch { /* none */ }
      for (const g of list) if (typeof g === "string") genres.set(g, (genres.get(g) ?? 0) + heard);
    }
    /* The pilot graveyard: shows where you got exactly one episode in, the first, and never came back. */
    const pilots = [...shows.values()].filter((s) => s.started === 1 && s.first).map((s) => s.name);
    const watchedShows = [...shows.values()].filter((s) => s.episodes > 0);
    return {
      minutes: seconds / 60, shows: watchedShows.length, episodes, movies: movies.size, bailed, pilots,
      top: watchedShows.sort((a, b) => b.episodes - a.episodes)[0] ?? null,
      genre: [...genres].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
      times: rows.map((r) => r.at),
    };
  });
}

async function friendsMadeOf(user: string, from: number, to: number): Promise<number | null> {
  const db = await dbOf("friends.db", async () => (await import("./friends")).friendsDb());
  if (!db) return null;
  return safely(() => (db.prepare("SELECT COUNT(*) AS c FROM friends WHERE state = 'friends' AND (lower(a) = ? OR lower(b) = ?) AND at >= ? AND at < ?").get(user, user, from, to) as { c: number }).c);
}

/* ── setting one app against another ── */

/** How many of `times` fall inside one of `spans` (both sorted by start). */
function within(times: number[], spans: [number, number][]) {
  let count = 0, s = 0;
  for (const t of times) {
    while (s < spans.length && spans[s][1] < t) s++;
    if (s < spans.length && spans[s][0] <= t) count++;
  }
  return count;
}

/** The days you did anything, in your own time zone, and the longest run of them in a row. */
function daysOf(times: number[], tz: number) {
  const days = [...new Set(times.map((t) => Math.floor((t + tz * 60_000) / DAY)))].sort((a, b) => a - b);
  let best = days.length ? 1 : 0, run = 1;
  for (let i = 1; i < days.length; i++) { run = days[i] === days[i - 1] + 1 ? run + 1 : 1; best = Math.max(best, run); }
  return { days: days.length, streak: best };
}

const hourOf = (t: number, tz: number) => Math.floor(((t / 60_000 + tz) / 60) % 24 + 24) % 24;

/* ── the words ── */

/*
 * Kimono's own colours (packages/ui tokens): lacquer and plum by night, suō and
 * sakura in between, washes, paper and wood by day. The phone writes plum on
 * the light ones and cream on the dark ones, so slides can swap back and forth.
 */
const INK = {
  urushi: "#2a1d22", plum: "#4e2b37", pad: "#5f2535", deep: "#7e3448", suo: "#a84d63", sakura: "#d77b8c",
  blush: "#f2cbd2", paper: "#fcf4ef", wood: "#dcc090", moss: "#5c7150", mossDeep: "#3e5236",
};

/*
 * The voice: a friend roasting you in the group chat. Lowercase, a bit unhinged,
 * never actually mean. Kicker and recap labels stay tidy; the lines don't.
 */
function musicLine(minutes: number) {
  const hours = minutes / 60, days = minutes / 1440;
  if (minutes < 60) return "that's like one bus ride. we're not mad, just a little disappointed";
  if (minutes < 1_000) return `${n(hours)} hours of music. respectable, no notes`;
  if (minutes < 10_000) return `${days.toFixed(1)} whole days of audio. your headphones could use a day off`;
  if (minutes < 50_000) return `${n(days)} days. kimono music should honestly be paying you`;
  return `${n(days)} days of music. that's not a hobby anymore, that's a lifestyle`;
}

function aiLine(messages: number) {
  if (messages < 20) return "a shy start. you and kimono ai are still getting to know each other";
  if (messages < 200) return "you and kimono ai are basically friends now";
  if (messages < 1_000) return "kimono ai probably knows more about you than your group chat does";
  return "you talked so much it could write your biography. it kind of already did 💀";
}

function tokenLine(tokens: number) {
  if (tokens < 1e5) return "barely a dent. the servers didn't even notice";
  if (tokens < 1e6) return "that's about the whole lord of the rings. read by a robot. for you";
  if (tokens < 1e7) return "a few bookshelves' worth of words. most of them you saying \"no, the other one\"";
  if (tokens < 1e8) return "every harry potter book, about a hundred times over. wasted? a little";
  return "somewhere a data centre is running a bit warmer because of you";
}

function hourLine(hour: number) {
  if (hour < 5) return `your busiest hour was ${hourWord(hour)}. please go to sleep 😭`;
  if (hour < 9) return `peak hour: ${hourWord(hour)}. a morning person. we don't get it, but respect`;
  if (hour < 13) return `busiest around ${hourWord(hour)}. coffee and kimono, a classic`;
  if (hour < 18) return `${hourWord(hour)} was your time. pretending to be productive, we see you`;
  if (hour < 22) return `around ${hourWord(hour)}, mostly. dinner, then kimono. a routine`;
  return `${hourWord(hour)}, most nights. the best ideas show up after dark, apparently`;
}

function watchLine(minutes: number) {
  const hours = minutes / 60;
  if (hours < 2) return "basically one movie. you're touching more grass than the rest of us";
  if (hours < 50) return `${n(hours)} hours on the couch. totally normal. very healthy.`;
  if (hours < 300) return `${n(hours)} hours. "are you still watching?" yes. always yes`;
  return `${n(hours)} hours. the couch has your shape pressed into it now 🛋️`;
}

/*
 * The scenarios: a fixed set, each with a test on the year's numbers and a
 * strength (how far past its bar you went). The strongest is your personality;
 * the next few are badges.
 */
type Facts = {
  member: { number: number; of: number } | null;
  ai: Ai | null; drive: DriveStats | null; music: MusicStats | null; books: BookStats | null; watch: WatchStats | null; friends: number;
  night: number; apps: number; days: number; whileAi: number;
  /** Asked for the iPhone app and never got in, or got in and barely showed up. */
  testflight: { never: boolean } | null;
};
type Scenario = { name: string; line: string; badge: string; strength: (f: Facts) => number };
const SCENARIOS: Scenario[] = [
  { name: "Commitment Issues", badge: "📺", line: "one episode and you never texted back. classic situationship", strength: (f) => (f.watch?.pilots.length ?? 0) / 3 },
  { name: "Broken Sleep Schedule", badge: "🦉", line: "most of your kimono happened after midnight. your sleep schedule is in shambles", strength: (f) => f.night / 0.25 },
  { name: "Certified Yapper", badge: "🗣️", line: "you and kimono ai talked all year. it knows your whole life story at this point", strength: (f) => (f.ai?.messages ?? 0) / 300 },
  { name: "Stop Button Speedrunner", badge: "🛑", line: "you cut kimono ai off mid-sentence so many times. let it finish!", strength: (f) => (f.ai?.stopped ?? 0) / 15 },
  { name: "In Your Hater Era", badge: "👎", line: "more thumbs down than up. kimono ai is trying its best, okay?", strength: (f) => f.ai && f.ai.down > f.ai.up ? f.ai.down / 5 : 0 },
  { name: "Kimono AI's Biggest Fan", badge: "👍", line: "thumbs up on everything. kimono ai blushes every time you open a chat", strength: (f) => f.ai && f.ai.up > f.ai.down ? f.ai.up / 8 : 0 },
  { name: "Couch Potato Supreme", badge: "🛋️", line: "you and the couch had a beautiful year together", strength: (f) => (f.watch?.minutes ?? 0) / 60 / 50 },
  { name: "Credits Dodger", badge: "🚪", line: "walked out halfway, every time. those movies never stood a chance", strength: (f) => (f.watch?.bailed ?? 0) / 3 },
  { name: "Headphones Permanently On", badge: "🎧", line: "music was basically your whole personality this year", strength: (f) => (f.music?.minutes ?? 0) / 60 / 50 },
  { name: "Goldfish Brain", badge: "⏭️", line: "30 seconds was too long for you. every single song 🫠", strength: (f) => f.music && f.music.plays + f.music.skips >= 40 ? (f.music.skips / (f.music.plays + f.music.skips)) / 0.4 : 0 },
  { name: "Broken Record", badge: "🔁", line: "one song lived rent free in your head all year. your neighbours know it too", strength: (f) => f.music && f.music.plays >= 30 && f.music.top[0] ? (f.music.top[0].plays / f.music.plays) / 0.15 : 0 },
  { name: "Chaos Multitasker", badge: "🤹", line: "music on, kimono ai working, you doing six things at once. productivity, allegedly", strength: (f) => f.whileAi / 20 },
  { name: "Bookworm", badge: "📚", line: "you read actual books this year. main character behaviour", strength: (f) => (f.books?.read.length ?? 0) / 5 },
  { name: "Server Filler", badge: "🗄️", line: "you saved every file \"just in case\". the server is full and it's your fault", strength: (f) => (f.drive?.uploads ?? 0) / 200 },
  { name: "Kimono Explorer", badge: "🧭", line: "ai, shows, books, files. you've been everywhere", strength: (f) => f.apps >= 4 ? f.apps / 4 : 0 },
  { name: "Chronically Online", badge: "📅", line: "you showed up more days than not. go outside for a bit, we'll wait 🌱", strength: (f) => f.days / 180 },
  { name: "Kimono OG", badge: "🏛️", line: "you were here before it was cool, and you'll make sure everyone knows", strength: (f) => f.member && f.member.number <= 3 && f.member.of > 3 ? 1.2 : 0 },
  { name: "TestFlight Ghoster", badge: "🛫", line: "begged for the iphone app, got the invite, then left it on delivered 🥀", strength: (f) => f.testflight ? (f.testflight.never ? 1.6 : f.days < 7 ? 1.3 : 0) : 0 },
  { name: "Social Butterfly", badge: "🦋", line: "new friends left and right. the rizz is real", strength: (f) => f.friends / 5 },
];

export async function wrappedFor(username: string, tz = 0, now = new Date()): Promise<Wrapped> {
  const { open, year, until } = wrappedWindow(now);
  const empty: Wrapped = { available: false, year, until: until.toISOString(), title: `Kimono Wrapped ${year}`, slides: [], recap: [], share: "" };
  if (!open) return empty;
  const user = username.trim().toLowerCase();
  const from = new Date(year, 0, 1).getTime(), to = new Date(year + 1, 0, 1).getTime();
  const [ai, drive, music, books, watch, friendsMade, member] = await Promise.all([
    aiOf(user, from, to), driveOf(user, from, to), musicOf(user, from, to), booksOf(user, from, to), watchOf(user, from, to), friendsMadeOf(user, from, to),
    import("./directory").then((d) => d.memberNumber(user)).catch(() => null),
  ]);
  const testflight = await import("./testflight").then(async (t) => {
    const never = await t.askedButNeverJoined(user);
    if (never) return { never: true };
    const mine = await t.myTestflight(user).catch(() => null);
    return mine?.apps.some((a) => a.bundleId === t.mainApp && a.status !== "not requested" && a.status !== "declined") ? { never: false } : null;
  }).catch(() => null);
  const friends = friendsMade ?? 0;
  const seed = [...user].reduce((s, c) => s * 31 + c.charCodeAt(0), year) % 997;

  /* Everything you did, as moments: for the days, the streak and the hours. */
  const moments = [...(ai?.asks ?? []), ...(music?.times ?? []), ...(watch?.times ?? []), ...(drive?.times ?? [])];
  const { days, streak } = daysOf(moments, tz);
  const hours = new Array(24).fill(0) as number[];
  for (const t of moments) hours[hourOf(t, tz)]++;
  const peak = moments.length ? hours.indexOf(Math.max(...hours)) : null;
  const night = moments.length ? hours.slice(0, 5).reduce((s, c) => s + c, 0) / moments.length : 0;
  const whileAi = music && ai ? within(music.times, ai.turns) : 0;
  const apps = [ai?.messages, drive?.uploads, music?.plays, books?.read.length || books?.reading, watch?.minutes].filter((v) => (v ?? 0) > 0).length;
  const facts: Facts = { member, ai, drive, music, books, watch, friends, night, apps, days, whileAi, testflight };

  const slides: WrappedSlide[] = [];
  const recap: WrappedRecap[] = [];

  slides.push({ kind: "intro", color: INK.urushi, kicker: `Kimono Wrapped ${year}`, big: String(year), line: pick([
    "ok we counted literally everything. let's see what you've been up to",
    "grab a snack. your year in kimono is about to get personal",
    "no judgement. okay, a little judgement. tap to start 🌸",
  ], seed) });

  if (member) {
    const joined = member.joined ? new Date(member.joined) : null;
    const share = member.number / Math.max(1, member.of);
    const others = [1, 2, Math.ceil(member.of / 2), member.of, member.number + 3].filter((k, i, all) => k !== member.number && k >= 1 && all.indexOf(k) === i).slice(0, 2);
    const numbers = [member.number, ...others].sort((a, b) => ((a * 7 + seed) % 5) - ((b * 7 + seed) % 5));
    slides.push({ kind: "rank", color: INK.blush, kicker: "Member number", big: `#${member.number}`, from: member.of,
      ...(member.of >= 3 ? { question: "guess which member number you were", choices: numbers.map((k) => ({ title: `#${k}`, hit: k === member.number })) } : {}), unit: `of ${one(member.of, "person", "people")} on this Kimono${joined ? ` · since ${joined.toLocaleString("en-US", { month: "long", year: "numeric" })}` : ""}`,
      line: member.number === 1 ? "number one. you didn't join kimono, kimono joined you" : member.number <= 3 ? `${ordinal(member.number)} through the door. founding member energy` : share <= 0.5 ? "early enough to say you were here before it was cool" : "fashionably late, but you made it. welcome in" });
    recap.push({ label: "Member", value: `#${member.number} of ${member.of}` });
  }

  if (days) {
    const jan1 = Date.UTC(year, 0, 1);
    const grid = [...new Set(moments.map((t) => Math.floor((t + tz * 60_000 - jan1) / DAY)))].filter((d) => d >= 0 && d < 366).sort((a, b) => a - b);
    slides.push({ kind: "calendar", color: INK.moss, kicker: "Showing up", big: n(days), grid, unit: `days with Kimono · longest streak ${one(streak, "day")}`,
      line: days > 250 ? "most of the year. you're basically part of the furniture" : days > 100 ? "a regular. kimono would save you a seat if it had chairs" : days > 20 ? "a casual drop-in kind of thing. it's working" : "rare appearances, like a comet. a very busy comet ☄️" });
    if (peak !== null) slides.push({ kind: "clock", color: INK.urushi, kicker: "Your hour", big: hourWord(peak),
      question: "when do you think you were most active?",
      choices: [{ title: "mornings ☀️", hit: peak >= 5 && peak < 12 }, { title: "afternoons", hit: peak >= 12 && peak < 18 }, { title: "evenings", hit: peak >= 18 }, { title: "after midnight 🌙", hit: peak < 5 }], items: hours.map((c, h) => ({ title: hourWord(h), value: c, hit: h === peak })), unit: night > 0.15 ? `${Math.round(night * 100)}% of it between midnight and 5am` : "when you were most active", line: hourLine(peak) });
    recap.push({ label: "Days on Kimono", value: n(days) });
  }

  if (ai && (ai.messages || ai.chats)) {
    slides.push({ kind: "marquee", color: INK.suo, kicker: "Kimono AI", big: n(ai.messages), unit: `messages across ${one(ai.chats, "chat")}${ai.model ? ` · mostly ${ai.model}` : ""}`, line: aiLine(ai.messages) });
    recap.push({ label: "AI messages", value: n(ai.messages) });
    if (ai.tokens > 0) {
      const guesses = [compact(ai.tokens / 9), compact(ai.tokens), compact(ai.tokens * 7)];
      const order = [[0, 1, 2], [1, 2, 0], [2, 0, 1]][seed % 3];
      slides.push({ kind: "quiz", color: INK.paper, kicker: "Tokens wasted", question: "guess how many tokens you wasted on kimono ai 👀",
        items: order.map((i) => ({ title: guesses[i], hit: i === 1 })), big: compact(ai.tokens), unit: `tokens read and re-read${ai.dollars > 0 ? ` · $${ai.dollars.toFixed(2)} at API prices` : ""}`, line: tokenLine(ai.tokens) });
      recap.push({ label: "Tokens wasted", value: compact(ai.tokens) });
    }
    if (ai.up || ai.down) {
      const total = ai.up + ai.down;
      slides.push({ kind: "split", color: ai.down > ai.up ? INK.deep : INK.wood, kicker: "Your verdicts", big: `${n(ai.up)} 👍  ${n(ai.down)} 👎`,
        question: "did you give kimono ai more thumbs up or thumbs down?", choices: [{ title: "👍 more thumbs up", hit: ai.up >= ai.down }, { title: "👎 more thumbs down", hit: ai.down > ai.up }],
        items: [{ title: "👍", count: n(ai.up), value: ai.up, subtitle: "thumbs up", hit: ai.up >= ai.down }, { title: "👎", count: n(ai.down), value: ai.down, subtitle: "thumbs down", hit: ai.down > ai.up }], unit: `answers rated · ${Math.round((ai.up / total) * 100)}% thumbs up`,
        line: ai.down === 0 ? "not one thumbs down. either kimono ai nailed it every time or you're just nice" : ai.up === 0 ? "only thumbs down? kimono ai is in therapy now" : ai.down > ai.up ? "tough crowd. kimono ai has been taking notes. nervously." : "mostly thumbs up. kimono ai is framing those" });
      recap.push({ label: "Thumbs", value: `${ai.up} up · ${ai.down} down` });
    }
    if (ai.stopped >= 3) slides.push({ kind: "stack", color: INK.sakura, kicker: "The Stop button", big: n(ai.stopped),
      items: [{ title: "kimono ai was mid-answer." }, { title: "you hit stop." }, { title: `${one(ai.stopped, "time")}.` }, { title: "just let it finish!", hit: true }], unit: "times you cut Kimono AI off mid-sentence", line: ai.stopped > 30 ? "rude? efficient? we'll go with efficient" : "it was about to get to the good part 😭" });
    if (ai.busiest && ai.busiest.asks >= 8) slides.push({ kind: "chat", color: INK.blush, kicker: "Your longest conversation", big: ai.busiest.title, unit: one(ai.busiest.asks, "message"), line: "some chats are just chats. this one was a saga" });
  }

  if (watch && watch.minutes >= 1) {
    slides.push({ kind: "marquee", color: INK.plum, kicker: "Kimono Watch", big: n(watch.minutes), unit: "minutes watched", line: watchLine(watch.minutes) });
    recap.push({ label: "Minutes watched", value: n(watch.minutes) });
    if (watch.shows || watch.movies) {
      const tiles = ([
        watch.episodes ? { title: n(watch.episodes), subtitle: watch.episodes === 1 ? "episode" : "episodes" } : null,
        watch.shows ? { title: n(watch.shows), subtitle: watch.shows === 1 ? "show" : "shows" } : null,
        watch.movies ? { title: n(watch.movies), subtitle: watch.movies === 1 ? "movie" : "movies" } : null,
        { title: `${n(watch.minutes / 60)}h`, subtitle: "on the couch" },
      ] as (WrappedItem | null)[]).filter((i): i is WrappedItem => i !== null);
      slides.push({ kind: "bento", color: INK.wood, kicker: "Shows & movies", big: n(watch.shows + watch.movies),
        items: [...tiles, { title: watch.genre ? `mostly ${watch.genre.toLowerCase()}` : "zero regrets", hit: true }],
        unit: [watch.shows ? one(watch.shows, "show") : null, watch.episodes ? one(watch.episodes, "episode") : null, watch.movies ? one(watch.movies, "movie") : null].filter(Boolean).join(" · "),
        line: watch.episodes > 100 ? "\"just one more episode\", said a hundred times. we counted" : watch.genre ? `a ${watch.genre.toLowerCase()} fan, clearly. we see you` : "quality over quantity. respect" });
      recap.push({ label: "Shows watched", value: n(watch.shows) });
    }
    if (watch.top && watch.top.episodes >= 2) {
      slides.push({ kind: "spotlight", color: INK.urushi, kicker: "Your most-watched show", big: watch.top.name, image: watch.top.poster, unit: one(watch.top.episodes, "episode"),
        line: watch.top.episodes >= 20 ? `${watch.top.episodes} episodes. you're basically in the cast now` : "a comfort show. everyone needs one" });
      recap.push({ label: "Top show", value: watch.top.name });
    }
    if (watch.pilots.length >= 2) slides.push({ kind: "graveyard", color: INK.mossDeep, kicker: "The pilot graveyard", big: n(watch.pilots.length), unit: "shows you watched one episode of. ever.",
      line: watch.pilots.length >= 6 ? "commitment issues? in this economy? you gave each one exactly one chance 💀" : "one episode and done. they're still waiting for you to come back",
      items: watch.pilots.slice(0, 6).map((name) => ({ title: name, subtitle: "season 1, episode 1. the end.", count: "🪦" })) });
    if (watch.bailed >= 2) slides.push({ kind: "stack", color: INK.blush, kicker: "Walked out", big: n(watch.bailed),
      items: [{ title: "lights down." }, { title: "snacks out." }, { title: "halfway through…" }, { title: `gone. ${one(watch.bailed, "time")}.`, hit: true }], unit: "movies you started and never finished", line: "the credits never even got to meet you" });
  }

  if (drive && (drive.uploads || drive.downloads)) {
    slides.push({ kind: "bento", color: INK.suo, kicker: "Kimono Drive", big: n(drive.uploads), unit: `files uploaded · ${bytes(drive.uploadBytes)}`,
      line: drive.uploads > 1_000 ? "marie kondo would like a word" : drive.uploads > 100 ? "a healthy little digital pantry. nothing expired. probably." : "selective. only the best files make it in",
      items: [
        { title: n(drive.uploads), subtitle: drive.uploads === 1 ? "file uploaded" : "files uploaded" },
        { title: bytes(drive.uploadBytes), subtitle: "of stuff" },
        ...(drive.downloads ? [{ title: n(drive.downloads), subtitle: "downloaded" }] : []),
        ...(drive.biggest ? [{ title: bytes(drive.biggest.size), subtitle: `biggest: ${drive.biggest.name}` }] : []),
        ...(drive.biggest ? [{ title: "what's in there?", hit: true }] : []),
      ] });
    recap.push({ label: "Files uploaded", value: n(drive.uploads) });
    if (drive.downloads) recap.push({ label: "Files downloaded", value: n(drive.downloads) });
  }

  if (books && (books.read.length || books.reading)) {
    slides.push({ kind: books.read.length ? "shelf" : "stat", color: INK.wood, kicker: "Kimono Books", big: n(books.read.length), unit: books.pages ? `books read · about ${n(books.pages)} pages` : "books read",
      line: books.read.length === 0 ? `none finished, ${one(books.reading, "book")} on the go. the bookmarks are patient` : books.read.length >= 12 ? "a book a month or more. your eyes deserve a holiday" : "every page counts. literally, we counted them 📖",
      items: books.read.slice(-6).reverse().map((b) => ({ title: b.title, subtitle: b.authors, image: b.cover })) });
    recap.push({ label: "Books read", value: n(books.read.length) });
    if (books.abandoned >= 2) slides.push({ kind: "stack", color: INK.pad, kicker: "Chapter one club", big: n(books.abandoned),
      items: [{ title: "opened it." }, { title: "read a page." }, { title: "put it down." }, { title: `${one(books.abandoned, "book")}, still waiting.`, hit: true }], unit: "books you opened and quietly put down", line: "they looked great on the shelf though" });
  }

  /* Music last among the apps, and only if you used it: most people here don't. */
  if (music && music.plays >= 5) {
    slides.push({ kind: "marquee", color: INK.sakura, kicker: "Kimono Music", big: n(music.minutes), unit: "minutes listened", line: musicLine(music.minutes) });
    recap.push({ label: "Minutes of music", value: n(music.minutes) });
    if (music.top.length) {
      const first = music.top[0];
      const three = music.top.slice(0, 3);
      slides.push({ kind: "countdown", color: INK.urushi, kicker: "Your top song", big: first.title, unit: first.artist, image: first.cover,
        ...(three.length >= 2 ? { question: "which one do you think was your #1?", choices: three.map((t, i) => ({ title: t.title, subtitle: t.artist, hit: i === 0 })).sort((a, b) => ((a.title.length + seed) % 3) - ((b.title.length + seed) % 3)) } : {}),
        line: first.plays >= 50 ? `you played it ${one(first.plays, "time")}. it's not a phase, it's a personality` : `${one(first.plays, "play")}. on repeat, but tastefully`,
        items: music.top.map((s, i) => ({ title: `${i + 1}. ${s.title}`, subtitle: s.artist, image: s.cover, count: one(s.plays, "play") })) });
      recap.push({ label: "Top song", value: first.title });
    }
    if (music.artist) {
      slides.push({ kind: "spotlight", color: INK.blush, kicker: "Your top artist", big: music.artist.name, image: music.artist.picture, unit: `${n(music.artist.minutes)} minutes together`,
        line: music.artist.minutes > 600 ? `${music.artist.name} owes you a thank-you card. maybe some merch too` : `you and ${music.artist.name}: a quiet, committed relationship` });
      recap.push({ label: "Top artist", value: music.artist.name });
    }
    if (music.album) {
      slides.push({ kind: "spotlight", color: INK.deep, kicker: "Your top album", big: music.album.title, unit: music.album.artist, image: music.album.cover, line: `${one(music.album.plays, "play")} off this one. front to back, no skips (we're assuming)` });
      recap.push({ label: "Top album", value: music.album.title });
    }
    if (music.skips >= 20) slides.push({ kind: "split", color: INK.paper, kicker: "Skipped", big: n(music.skips),
      question: "did you skip more songs than you actually listened to?", choices: [{ title: "yeah, probably 😭", hit: music.skips > music.plays }, { title: "no way", hit: music.skips <= music.plays }],
      items: [{ title: "🎶", count: n(music.plays), value: music.plays, subtitle: "songs you let play", hit: music.plays >= music.skips }, { title: "⏭️", count: n(music.skips), value: music.skips, subtitle: "skipped in under 30s", hit: music.skips > music.plays }], unit: `songs bailed on in under 30 seconds · ${Math.round((music.skips / (music.plays + music.skips)) * 100)}% of everything`,
      line: music.skips > music.plays ? "you skipped more than you listened. the shuffle button is scared of you" : "picky. your ears have standards" });
  }

  /* Setting the apps against each other. */
  const cross: WrappedItem[] = [];
  if (whileAi >= 3) cross.push({ title: `${one(whileAi, "song")} while Kimono AI was working`, subtitle: "background music for your background tasks", count: "🎧" });
  const watchMin = watch?.minutes ?? 0, musicMin = music?.minutes ?? 0;
  if (watchMin >= 60 && musicMin >= 60) cross.push(watchMin > musicMin
    ? { title: `${(watchMin / musicMin).toFixed(1)}× more watching than listening`, subtitle: "your eyes did all the heavy lifting this year", count: "👀" }
    : { title: `${(musicMin / watchMin).toFixed(1)}× more listening than watching`, subtitle: "your ears worked overtime", count: "👂" });
  if (ai && watch && ai.messages >= 20 && watch.episodes >= 5) cross.push({ title: `${(ai.messages / watch.episodes).toFixed(1)} AI messages per episode watched`, subtitle: ai.messages > watch.episodes * 5 ? "more asking than watching. curious mind" : "a decent balance of brain and brainrot", count: "⚖️" });
  if (watch && books && watch.minutes >= 60 && books.read.length) cross.push({ title: `${n(watch.minutes / 60 / books.read.length)} hours of screen per book read`, subtitle: "the books aren't jealous. they're just… quiet", count: "📖" });
  if (drive && ai && drive.uploads >= 10 && ai.messages >= 10) cross.push({ title: `a file for every ${(ai.messages / drive.uploads).toFixed(1)} messages`, subtitle: "stash it, then ask about it. a workflow", count: "📎" });
  if (cross.length) slides.push({ kind: "top", color: INK.moss, kicker: "Connecting the dots", big: "meanwhile…", line: "what your apps were saying about you when you weren't looking 👀", items: cross.slice(0, 4) });

  /* The scenarios: the strongest is who you were; the next three are badges. */
  const earned = SCENARIOS.map((s) => ({ s, at: s.strength(facts) })).filter((x) => x.at >= 1).sort((a, b) => b.at - a.at);
  const persona = earned[0]?.s ?? { name: moments.length ? "NPC Behaviour" : "Who Even Are You", line: moments.length ? "you showed up, did the bare minimum, and left. honestly iconic" : "you barely left a trace. are you even real? 👻", badge: moments.length ? "🧍" : "👻", strength: () => 0 };
  const badges = earned.slice(1, 4).map((x) => x.s);
  if (friends) slides.push({ kind: "stat", color: INK.sakura, kicker: "Friends", big: n(friends), unit: `new ${friends === 1 ? "friend" : "friends"} on Kimono`, line: friends > 5 ? "social butterfly, confirmed 🦋" : "small circle, good energy" });
  if (badges.length) slides.push({ kind: "badges", color: INK.paper, kicker: "Badges earned", big: n(badges.length), unit: badges.length === 1 ? "badge" : "badges", line: "collected without even trying. or maybe you tried, we won't tell",
    items: badges.map((b) => ({ title: b.name, subtitle: b.line, count: b.badge })) });
  slides.push({ kind: "persona", color: INK.suo, kicker: "Your Kimono personality", big: `${persona.badge} ${persona.name}`, line: persona.line });
  recap.unshift({ label: "Personality", value: persona.name });

  slides.push({ kind: "recap", color: INK.urushi, kicker: `Kimono Wrapped ${year}`, line: "that's a wrap. same time next year? 🌸" });
  const share = [`my kimono wrapped ${year} 🌸`, ...recap.map((r) => `${r.label}: ${r.value}`), ...(badges.length ? [`badges: ${badges.map((b) => `${b.badge} ${b.name}`).join(", ")}`] : []), "#KimonoWrapped"].join("\n");
  return { available: true, year, until: until.toISOString(), title: `Kimono Wrapped ${year}`, slides, recap: recap.slice(0, 9), share };
}

export const wrappedCacheMs = 15 * 60_000;
