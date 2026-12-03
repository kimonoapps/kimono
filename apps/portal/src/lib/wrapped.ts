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
 * (countdown), tombstones (graveyard), book spines (shelf), stickers (badges).
 * A phone that doesn't know a kind draws it as a stat.
 */
export type WrappedSlide = {
  kind: "intro" | "stat" | "top" | "persona" | "recap" | "marquee" | "rank" | "calendar" | "clock" | "quiz" | "split" | "stack" | "chat" | "spotlight" | "countdown" | "graveyard" | "shelf" | "badges";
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
  /** quiz: what it asks before the answer shows. */
  question?: string;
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

const INK = { night: "#1d1830", wine: "#7b2d42", teal: "#1f6f78", gold: "#a8741a", moss: "#3f6b3a", plum: "#5b3a72", rust: "#a2482b", ink: "#22252b", rose: "#b5566f", sea: "#2b5d8a" };

function musicLine(minutes: number) {
  const hours = minutes / 60, days = minutes / 1440;
  if (minutes < 60) return "That's barely a road trip. We're not mad, just a little disappointed.";
  if (minutes < 1_000) return `That's ${n(hours)} hours. A respectable amount of vibing.`;
  if (minutes < 10_000) return `That's ${days.toFixed(1)} days of audio. Your headphones have asked to unionize.`;
  if (minutes < 50_000) return `${n(days)} whole days. Kimono Music should honestly be paying rent at this point.`;
  return `${n(days)} days. That's not listening, that's a lifestyle. Touch grass (with headphones on).`;
}

function aiLine(messages: number) {
  if (messages < 20) return "A cautious start. Kimono AI is still learning your name.";
  if (messages < 200) return "Enough to be on a first-name basis. Kimono AI says hi.";
  if (messages < 1_000) return "Kimono AI now knows you better than most of your group chats.";
  return "At this point Kimono AI could write your autobiography. It has, basically.";
}

function tokenLine(tokens: number) {
  if (tokens < 1e5) return "Barely a dent. The servers didn't even notice you.";
  if (tokens < 1e6) return "That's roughly the whole Lord of the Rings trilogy. Read by a robot. For you.";
  if (tokens < 1e7) return "Several bookshelves' worth of words, read and re-read. Mostly your typos.";
  if (tokens < 1e8) return "That's about every Harry Potter book, a hundred times over. Wasted? Only a little.";
  return "Somewhere a data centre is running a little warmer because of you.";
}

function hourLine(hour: number) {
  if (hour < 5) return `Your busiest hour was ${hourWord(hour)}. Go to sleep. Please.`;
  if (hour < 9) return `Peak hour: ${hourWord(hour)}. Early bird gets the answers.`;
  if (hour < 13) return `You were busiest around ${hourWord(hour)}. Coffee and Kimono, a classic.`;
  if (hour < 18) return `Prime time: ${hourWord(hour)}. The afternoon slump never stood a chance.`;
  if (hour < 22) return `Most of it around ${hourWord(hour)}. Dinner, then Kimono.`;
  return `Around ${hourWord(hour)}, most nights. The best ideas show up after dark, apparently.`;
}

function watchLine(minutes: number) {
  const hours = minutes / 60;
  if (hours < 2) return "One movie's worth, give or take. Sparing with the popcorn.";
  if (hours < 50) return `${n(hours)} hours on the couch. Perfectly healthy. Totally normal.`;
  if (hours < 300) return `${n(hours)} hours. "Are you still watching?" Yes. Always yes.`;
  return `${n(hours)} hours. The couch has a permanent imprint of you now.`;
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
  { name: "Commitment-Phobe", badge: "📺", line: "You start shows like other people start diets. One episode, a big speech, gone.", strength: (f) => (f.watch?.pilots.length ?? 0) / 3 },
  { name: "Sleep-Deprived Gremlin", badge: "🦉", line: "Most of your Kimono happened after midnight. Your circadian rhythm filed a missing-person report.", strength: (f) => f.night / 0.25 },
  { name: "Token-Waster", badge: "🔥", line: "If it could be asked, you asked Kimono AI. Twice. Then asked it to try again.", strength: (f) => (f.ai?.messages ?? 0) / 300 },
  { name: "Interrupter-in-Chief", badge: "🛑", line: "You hit Stop more than most people hit Send. Kimono AI never gets to finish a sentence.", strength: (f) => (f.ai?.stopped ?? 0) / 15 },
  { name: "Professional Hater", badge: "👎", line: "More thumbs down than up. Kimono AI is trying its best, you monster.", strength: (f) => f.ai && f.ai.down > f.ai.up ? f.ai.down / 5 : 0 },
  { name: "Shameless AI Simp", badge: "👍", line: "Thumbs up all year. Kimono AI blushes every time you open a chat.", strength: (f) => f.ai && f.ai.up > f.ai.down ? f.ai.up / 8 : 0 },
  { name: "Certified Couch Potato", badge: "🛋️", line: "You and the couch are legally common-law partners now.", strength: (f) => (f.watch?.minutes ?? 0) / 60 / 50 },
  { name: "Credits-Dodger", badge: "🚪", line: "You abandon movies halfway like they owe you money.", strength: (f) => (f.watch?.bailed ?? 0) / 3 },
  { name: "Earbud Goblin", badge: "🎧", line: "Music was your whole personality this year. Take the headphones off and say hi to someone.", strength: (f) => (f.music?.minutes ?? 0) / 60 / 50 },
  { name: "Goldfish Brain", badge: "⏭️", line: "Thirty seconds was too long for you. Every. Single. Song.", strength: (f) => f.music && f.music.plays + f.music.skips >= 40 ? (f.music.skips / (f.music.plays + f.music.skips)) / 0.4 : 0 },
  { name: "Broken Record", badge: "🔁", line: "One song carried your entire year. Your neighbours know every word against their will.", strength: (f) => f.music && f.music.plays >= 30 && f.music.top[0] ? (f.music.top[0].plays / f.music.plays) / 0.15 : 0 },
  { name: "Chaos Juggler", badge: "🤹", line: "Music on, Kimono AI working, you doing neither properly. Productivity, allegedly.", strength: (f) => f.whileAi / 20 },
  { name: "Insufferable Bookworm", badge: "📚", line: "You will tell people you read this many books. Unprompted. At parties.", strength: (f) => (f.books?.read.length ?? 0) / 5 },
  { name: "Cloud Hoarder", badge: "🗄️", line: "Every file, kept forever, just in case. The servers are begging for mercy.", strength: (f) => (f.drive?.uploads ?? 0) / 200 },
  { name: "Chronic App-Hopper", badge: "🧭", line: "AI, shows, files, books: you poked every corner of Kimono like a raccoon in a bin.", strength: (f) => f.apps >= 4 ? f.apps / 4 : 0 },
  { name: "Chronically Online", badge: "📅", line: "You showed up more days than not. Go outside. We'll still be here.", strength: (f) => f.days / 180 },
  { name: "Certified Fossil", badge: "🏛️", line: "One of the very first through the door. You'll be telling everyone you were here before it was cool.", strength: (f) => f.member && f.member.number <= 3 && f.member.of > 3 ? 1.2 : 0 },
  { name: "TestFlight Tourist", badge: "🛫", line: "Begged for the iPhone app, got the invite, then left it on read. It's still waiting at the gate.", strength: (f) => f.testflight ? (f.testflight.never ? 1.6 : f.days < 7 ? 1.3 : 0) : 0 },
  { name: "Friend Collector", badge: "🦋", line: "New friends left and right, like Pokémon. Gotta add 'em all.", strength: (f) => f.friends / 5 },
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

  slides.push({ kind: "intro", color: INK.night, kicker: `Kimono Wrapped ${year}`, big: String(year), line: pick([
    "We counted everything. Yes, everything. Let's see what you've been up to.",
    "Grab a snack. Your year in Kimono is about to get personal.",
    "No judgement. Okay, a little judgement. Tap to begin.",
  ], seed) });

  if (member) {
    const joined = member.joined ? new Date(member.joined) : null;
    const share = member.number / Math.max(1, member.of);
    slides.push({ kind: "rank", color: INK.plum, kicker: "Member number", big: `#${member.number}`, from: member.of, unit: `of ${one(member.of, "person", "people")} on this Kimono${joined ? ` · since ${joined.toLocaleString("en-US", { month: "long", year: "numeric" })}` : ""}`,
      line: member.number === 1 ? "Number one. You didn't join Kimono, Kimono joined you." : member.number <= 3 ? `The ${ordinal(member.number)} through the door. Founding-member energy.` : share <= 0.5 ? "Early enough to say you were here before it was cool." : "Fashionably late, but you made it. Welcome to the party." });
    recap.push({ label: "Member", value: `#${member.number} of ${member.of}` });
  }

  if (days) {
    const jan1 = Date.UTC(year, 0, 1);
    const grid = [...new Set(moments.map((t) => Math.floor((t + tz * 60_000 - jan1) / DAY)))].filter((d) => d >= 0 && d < 366).sort((a, b) => a - b);
    slides.push({ kind: "calendar", color: INK.sea, kicker: "Showing up", big: n(days), grid, unit: `days with Kimono · longest streak ${one(streak, "day")}`,
      line: days > 250 ? "Most of the year. At this point you're part of the furniture." : days > 100 ? "A regular. Kimono would save you a seat if it had chairs." : days > 20 ? "A drop-in kind of relationship. Casual, but it's working." : "Rare appearances. Like a comet. A very busy comet." });
    if (peak !== null) slides.push({ kind: "clock", color: INK.night, kicker: "Your hour", big: hourWord(peak), items: hours.map((c, h) => ({ title: hourWord(h), value: c, hit: h === peak })), unit: night > 0.15 ? `${Math.round(night * 100)}% of it between midnight and 5am` : "when you were busiest", line: hourLine(peak) });
    recap.push({ label: "Days on Kimono", value: n(days) });
  }

  if (ai && (ai.messages || ai.chats)) {
    slides.push({ kind: "marquee", color: INK.teal, kicker: "Kimono AI", big: n(ai.messages), unit: `messages across ${one(ai.chats, "chat")}${ai.model ? ` · mostly ${ai.model}` : ""}`, line: aiLine(ai.messages) });
    recap.push({ label: "AI messages", value: n(ai.messages) });
    if (ai.tokens > 0) {
      const guesses = [compact(ai.tokens / 9), compact(ai.tokens), compact(ai.tokens * 7)];
      const order = [[0, 1, 2], [1, 2, 0], [2, 0, 1]][seed % 3];
      slides.push({ kind: "quiz", color: INK.moss, kicker: "Tokens wasted", question: "How many tokens do you think you wasted on Kimono AI?",
        items: order.map((i) => ({ title: guesses[i], hit: i === 1 })), big: compact(ai.tokens), unit: `tokens read and re-read${ai.dollars > 0 ? ` · $${ai.dollars.toFixed(2)} at API prices` : ""}`, line: tokenLine(ai.tokens) });
      recap.push({ label: "Tokens wasted", value: compact(ai.tokens) });
    }
    if (ai.up || ai.down) {
      const total = ai.up + ai.down;
      slides.push({ kind: "split", color: ai.down > ai.up ? INK.rust : INK.gold, kicker: "Your verdicts", big: `${n(ai.up)} 👍  ${n(ai.down)} 👎`,
        items: [{ title: "👍", count: n(ai.up), value: ai.up, subtitle: "thumbs up", hit: ai.up >= ai.down }, { title: "👎", count: n(ai.down), value: ai.down, subtitle: "thumbs down", hit: ai.down > ai.up }], unit: `answers rated · ${Math.round((ai.up / total) * 100)}% thumbs up`,
        line: ai.down === 0 ? "Not a single thumbs down. Either Kimono AI was perfect or you're very kind." : ai.up === 0 ? "Only thumbs down. Kimono AI has been taking notes. Nervously." : ai.down > ai.up ? "Tough crowd. Kimono AI is in therapy now." : "Mostly happy. Kimono AI is framing your thumbs up." });
      recap.push({ label: "Thumbs", value: `${ai.up} up · ${ai.down} down` });
    }
    if (ai.stopped >= 3) slides.push({ kind: "stack", color: INK.rust, kicker: "The Stop button", big: n(ai.stopped),
      items: [{ title: "Kimono AI was talking." }, { title: "You hit Stop." }, { title: `${one(ai.stopped, "time")}.` }, { title: "Mid-sentence.", hit: true }], unit: "times you cut Kimono AI off mid-sentence", line: ai.stopped > 30 ? "Rude? Efficient? We'll call it efficient." : "It was about to get to the good part. Probably." });
    if (ai.busiest && ai.busiest.asks >= 8) slides.push({ kind: "chat", color: INK.plum, kicker: "Your longest conversation", big: ai.busiest.title, unit: one(ai.busiest.asks, "message"), line: "Some chats are just chats. This one was a saga." });
  }

  if (watch && watch.minutes >= 1) {
    slides.push({ kind: "marquee", color: INK.ink, kicker: "Kimono Watch", big: n(watch.minutes), unit: "minutes watched", line: watchLine(watch.minutes) });
    recap.push({ label: "Minutes watched", value: n(watch.minutes) });
    if (watch.shows || watch.movies) {
      slides.push({ kind: "stack", color: INK.teal, kicker: "Shows & movies", big: n(watch.shows + watch.movies),
        items: [watch.shows ? { title: one(watch.shows, "show") } : null, watch.episodes ? { title: one(watch.episodes, "episode") } : null, watch.movies ? { title: one(watch.movies, "movie") } : null, { title: watch.genre ? `Mostly ${watch.genre}.` : "Zero regrets.", hit: true }].filter((i): i is WrappedItem => Boolean(i)), unit: [watch.shows ? one(watch.shows, "show") : null, watch.episodes ? one(watch.episodes, "episode") : null, watch.movies ? one(watch.movies, "movie") : null].filter(Boolean).join(" · "),
        line: watch.episodes > 100 ? "\"Just one more episode\", said a hundred-plus times. We counted." : watch.genre ? `Mostly ${watch.genre}. We see you.` : "A curated watcher. Quality over quantity." });
      recap.push({ label: "Shows watched", value: n(watch.shows) });
    }
    if (watch.top && watch.top.episodes >= 2) {
      slides.push({ kind: "spotlight", color: INK.night, kicker: "Your most-watched show", big: watch.top.name, image: watch.top.poster, unit: one(watch.top.episodes, "episode"),
        line: watch.top.episodes >= 20 ? `${watch.top.episodes} episodes. You're basically a cast member.` : "A solid comfort show. Everyone needs one." });
      recap.push({ label: "Top show", value: watch.top.name });
    }
    if (watch.pilots.length >= 2) slides.push({ kind: "graveyard", color: INK.wine, kicker: "The pilot graveyard", big: n(watch.pilots.length), unit: "shows you watched one episode of. Ever.",
      line: watch.pilots.length >= 6 ? "Commitment issues? In this economy? You gave them each a fair shot. One shot." : "One episode and done. They're still waiting by the phone.",
      items: watch.pilots.slice(0, 5).map((name) => ({ title: name, subtitle: "Season 1, Episode 1. The end.", count: "🪦" })) });
    if (watch.bailed >= 2) slides.push({ kind: "stack", color: INK.rust, kicker: "Walked out", big: n(watch.bailed),
      items: [{ title: "Lights down." }, { title: "Popcorn out." }, { title: "Halfway through…" }, { title: `Gone. ${one(watch.bailed, "time")}.`, hit: true }], unit: "movies you started and never finished", line: "The credits never saw you coming. Or going." });
  }

  if (drive && (drive.uploads || drive.downloads)) {
    slides.push({ kind: "stat", color: INK.sea, kicker: "Kimono Drive", big: n(drive.uploads), unit: `files uploaded · ${bytes(drive.uploadBytes)}`,
      line: drive.uploads > 1_000 ? "Marie Kondo would like a word. Several, actually." : drive.uploads > 100 ? "A healthy digital pantry. Nothing expired. Probably." : "Selective. Only the finest files make it to your Drive.",
      items: [
        ...(drive.downloads ? [{ title: `${n(drive.downloads)} downloaded`, subtitle: `${bytes(drive.downloadBytes)}, since we started counting`, count: "⬇️" }] : []),
        ...(drive.biggest ? [{ title: drive.biggest.name, subtitle: `Your biggest upload, ${bytes(drive.biggest.size)}`, count: "🏋️" }] : []),
      ] });
    recap.push({ label: "Files uploaded", value: n(drive.uploads) });
    if (drive.downloads) recap.push({ label: "Files downloaded", value: n(drive.downloads) });
  }

  if (books && (books.read.length || books.reading)) {
    slides.push({ kind: books.read.length ? "shelf" : "stat", color: INK.moss, kicker: "Kimono Books", big: n(books.read.length), unit: books.pages ? `books read · about ${n(books.pages)} pages` : "books read",
      line: books.read.length === 0 ? `None finished, ${one(books.reading, "book")} on the go. The bookmarks are patient.` : books.read.length >= 12 ? "A book a month or more. Your eyes deserve a holiday." : "Every page counts. Literally, we counted them.",
      items: books.read.slice(-6).reverse().map((b) => ({ title: b.title, subtitle: b.authors, image: b.cover })) });
    recap.push({ label: "Books read", value: n(books.read.length) });
    if (books.abandoned >= 2) slides.push({ kind: "stack", color: INK.rust, kicker: "Chapter one club", big: n(books.abandoned),
      items: [{ title: "Opened it." }, { title: "Read a page." }, { title: "Put it down." }, { title: `${one(books.abandoned, "book")}, still waiting.`, hit: true }], unit: "books you opened and quietly put down", line: "They looked great on the shelf, though." });
  }

  /* Music last among the apps, and only if you used it: most people here don't. */
  if (music && music.plays >= 5) {
    slides.push({ kind: "marquee", color: INK.gold, kicker: "Kimono Music", big: n(music.minutes), unit: "minutes listened", line: musicLine(music.minutes) });
    recap.push({ label: "Minutes of music", value: n(music.minutes) });
    if (music.top.length) {
      const first = music.top[0];
      slides.push({ kind: "countdown", color: INK.wine, kicker: "Your top song", big: first.title, unit: first.artist, image: first.cover,
        line: first.plays >= 50 ? `You played it ${one(first.plays, "time")}. It's not a phase, it's a personality.` : `${one(first.plays, "play")}. On repeat, but tastefully.`,
        items: music.top.map((s, i) => ({ title: `${i + 1}. ${s.title}`, subtitle: s.artist, image: s.cover, count: one(s.plays, "play") })) });
      recap.push({ label: "Top song", value: first.title });
    }
    if (music.artist) {
      slides.push({ kind: "spotlight", color: INK.plum, kicker: "Your top artist", big: music.artist.name, image: music.artist.picture, unit: `${n(music.artist.minutes)} minutes together`,
        line: music.artist.minutes > 600 ? `${music.artist.name} should probably send you a thank-you card.` : `You and ${music.artist.name}: a quiet, committed relationship.` });
      recap.push({ label: "Top artist", value: music.artist.name });
    }
    if (music.album) {
      slides.push({ kind: "spotlight", color: INK.rust, kicker: "Your top album", big: music.album.title, unit: music.album.artist, image: music.album.cover, line: `${one(music.album.plays, "play")} off this one. Front to back, no skips (we assume).` });
      recap.push({ label: "Top album", value: music.album.title });
    }
    if (music.skips >= 20) slides.push({ kind: "split", color: INK.sea, kicker: "Skipped", big: n(music.skips),
      items: [{ title: "🎶", count: n(music.plays), value: music.plays, subtitle: "songs you let play", hit: music.plays >= music.skips }, { title: "⏭️", count: n(music.skips), value: music.skips, subtitle: "skipped in under 30s", hit: music.skips > music.plays }], unit: `songs bailed on in under 30 seconds · ${Math.round((music.skips / (music.plays + music.skips)) * 100)}% of everything`,
      line: music.skips > music.plays ? "You skipped more than you listened. The shuffle button is shaking." : "Picky. Your ears have standards." });
  }

  /* Setting the apps against each other. */
  const cross: WrappedItem[] = [];
  if (whileAi >= 3) cross.push({ title: `${one(whileAi, "song")} while Kimono AI was working`, subtitle: "Background music for your background tasks.", count: "🎧" });
  const watchMin = watch?.minutes ?? 0, musicMin = music?.minutes ?? 0;
  if (watchMin >= 60 && musicMin >= 60) cross.push(watchMin > musicMin
    ? { title: `${(watchMin / musicMin).toFixed(1)}× more watching than listening`, subtitle: "Your eyes did the heavy lifting this year.", count: "👀" }
    : { title: `${(musicMin / watchMin).toFixed(1)}× more listening than watching`, subtitle: "Your ears worked overtime.", count: "👂" });
  if (ai && watch && ai.messages >= 20 && watch.episodes >= 5) cross.push({ title: `${(ai.messages / watch.episodes).toFixed(1)} AI messages per episode watched`, subtitle: ai.messages > watch.episodes * 5 ? "More asking than watching. Curious mind." : "A fair balance of thinking and couch time.", count: "⚖️" });
  if (watch && books && watch.minutes >= 60 && books.read.length) cross.push({ title: `${n(watch.minutes / 60 / books.read.length)} hours of screen per book read`, subtitle: "The books are not jealous. They're just... quiet.", count: "📖" });
  if (drive && ai && drive.uploads >= 10 && ai.messages >= 10) cross.push({ title: `A file for every ${(ai.messages / drive.uploads).toFixed(1)} messages`, subtitle: "Stash it, then ask about it. A workflow.", count: "📎" });
  if (cross.length) slides.push({ kind: "top", color: INK.rose, kicker: "Connecting the dots", big: "Meanwhile…", line: "What your apps said about each other when you weren't looking.", items: cross.slice(0, 4) });

  /* The scenarios: the strongest is who you were; the next three are badges. */
  const earned = SCENARIOS.map((s) => ({ s, at: s.strength(facts) })).filter((x) => x.at >= 1).sort((a, b) => b.at - a.at);
  const persona = earned[0]?.s ?? { name: moments.length ? "Professional Lurker" : "Absolute Ghost", line: moments.length ? "You showed up, did the bare minimum, and left. Iconic, honestly." : "You barely left a trace. Are you even real? Blink twice.", badge: "🌙", strength: () => 0 };
  const badges = earned.slice(1, 4).map((x) => x.s);
  if (friends) slides.push({ kind: "stat", color: INK.rose, kicker: "Friends", big: n(friends), unit: `new ${friends === 1 ? "friend" : "friends"} on Kimono`, line: friends > 5 ? "Social butterfly status: confirmed." : "Small circle, strong signal." });
  if (badges.length) slides.push({ kind: "badges", color: INK.gold, kicker: "Badges earned", big: n(badges.length), unit: badges.length === 1 ? "badge" : "badges", line: "Collected without trying. Or maybe you tried.",
    items: badges.map((b) => ({ title: b.name, subtitle: b.line, count: b.badge })) });
  slides.push({ kind: "persona", color: INK.wine, kicker: "Your Kimono personality", big: `${persona.badge} ${persona.name}`, line: persona.line });
  recap.unshift({ label: "Personality", value: persona.name });

  slides.push({ kind: "recap", color: INK.night, kicker: `Kimono Wrapped ${year}`, line: "That's a wrap. Same time next year?" });
  const share = [`My Kimono Wrapped ${year} 🎁`, ...recap.map((r) => `${r.label}: ${r.value}`), ...(badges.length ? [`Badges: ${badges.map((b) => `${b.badge} ${b.name}`).join(", ")}`] : []), "#KimonoWrapped"].join("\n");
  return { available: true, year, until: until.toISOString(), title: `Kimono Wrapped ${year}`, slides, recap: recap.slice(0, 9), share };
}

export const wrappedCacheMs = 15 * 60_000;
