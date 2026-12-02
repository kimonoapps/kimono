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
 */

export type WrappedItem = { title: string; subtitle?: string; image?: string | null; count?: string };
export type WrappedSlide = {
  kind: "intro" | "stat" | "top" | "persona" | "recap";
  /** The slide's ink: a hex colour the phone paints the whole story page with. */
  color: string;
  kicker: string;
  big?: string;
  unit?: string;
  line: string;
  items?: WrappedItem[];
  image?: string | null;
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
const one = (value: number, word: string, many = `${word}s`) => `${n(value)} ${value === 1 ? word : many}`;
function bytes(size: number) {
  const units = ["bytes", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (size >= 1000 && i < units.length - 1) { size /= 1000; i++; }
  return `${i === 0 ? Math.round(size) : size.toFixed(size < 10 ? 1 : 0)} ${units[i]}`;
}
const pick = <T,>(list: T[], seed: number) => list[Math.abs(Math.floor(seed)) % list.length];
const hourWord = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "am" : "pm"}`;

type Ai = { messages: number; chats: number; dollars: number; model: string | null; hour: number | null; busiest: { title: string; asks: number } | null };
type DriveStats = { uploads: number; uploadBytes: number; biggest: { name: string; size: number } | null; downloads: number; downloadBytes: number };
type Song = { key: string; title: string; artist: string; cover: string | null; plays: number };
type MusicStats = { minutes: number; plays: number; songs: number; artists: number; top: Song[]; artist: { name: string; minutes: number; picture: string | null } | null; album: { title: string; artist: string; cover: string | null; plays: number } | null };
type BookStats = { read: { title: string; authors: string; cover: string | null }[]; pages: number; reading: number };
type WatchStats = { minutes: number; shows: number; episodes: number; movies: number; top: { name: string; episodes: number; poster: string | null } | null; genre: string | null };

async function aiOf(user: string, from: number, to: number, tz: number): Promise<Ai | null> {
  const db = await dbOf("code/code.db", async () => (await import("./code")).db());
  if (!db) return null;
  return safely(() => {
    const asks = `FROM events e JOIN workspaces w ON w.id = e.workspace_id
      WHERE json_extract(e.data, '$.kind') = 'ask' AND lower(coalesce(json_extract(e.data, '$.by'), w.owner)) = ? AND e.at >= ? AND e.at < ?`;
    const messages = (db.prepare(`SELECT COUNT(*) AS c ${asks}`).get(user, from, to) as { c: number }).c;
    const chats = (db.prepare("SELECT COUNT(*) AS c FROM workspaces WHERE lower(owner) = ? AND created_at >= ? AND created_at < ?").get(user, from, to) as { c: number }).c;
    const dollars = (db.prepare("SELECT COALESCE(SUM(weight), 0) AS s FROM usage WHERE lower(username) = ? AND at >= ? AND at < ?").get(user, from, to) as { s: number }).s;
    const model = (db.prepare(`SELECT json_extract(e.data, '$.model') AS m, COUNT(*) AS c FROM events e JOIN workspaces w ON w.id = e.workspace_id
      WHERE json_extract(e.data, '$.kind') = 'done' AND lower(w.owner) = ? AND e.at >= ? AND e.at < ? AND m IS NOT NULL GROUP BY m ORDER BY c DESC LIMIT 1`).get(user, from, to) as { m: string } | undefined)?.m ?? null;
    const hour = (db.prepare(`SELECT CAST(((e.at / 60000 + ?) / 60) % 24 AS INTEGER) AS h, COUNT(*) AS c ${asks} GROUP BY h ORDER BY c DESC LIMIT 1`).get(tz, user, from, to) as { h: number } | undefined)?.h ?? null;
    const busiest = db.prepare(`SELECT w.title AS title, COUNT(*) AS asks ${asks} GROUP BY w.id ORDER BY asks DESC LIMIT 1`).get(user, from, to) as { title: string; asks: number } | undefined;
    return { messages, chats, dollars, model, hour, busiest: busiest && busiest.title ? busiest : null };
  });
}

async function driveOf(user: string, from: number, to: number): Promise<DriveStats | null> {
  const drive = await import("./drive");
  const file = join(drive.root, "drive.db");
  if (!existsSync(file)) return null;
  let db: DatabaseSync;
  try { db = drive.db(); } catch { return null; }
  return safely(() => {
    const up = db.prepare("SELECT COUNT(*) AS c, COALESCE(SUM(size), 0) AS s FROM nodes WHERE kind = 'file' AND lower(created_by) = ? AND created_at >= ? AND created_at < ?").get(user, from, to) as { c: number; s: number };
    const biggest = db.prepare("SELECT name, size FROM nodes WHERE kind = 'file' AND lower(created_by) = ? AND created_at >= ? AND created_at < ? ORDER BY size DESC LIMIT 1").get(user, from, to) as { name: string; size: number } | undefined;
    let down = { c: 0, s: 0 };
    try { down = db.prepare("SELECT COUNT(*) AS c, COALESCE(SUM(size), 0) AS s FROM downloads WHERE username = ? AND at >= ? AND at < ?").get(user, from, to) as { c: number; s: number }; } catch { /* not counted yet */ }
    return { uploads: up.c, uploadBytes: up.s, biggest: biggest ?? null, downloads: down.c, downloadBytes: down.s };
  });
}

async function musicOf(user: string, from: number, to: number): Promise<MusicStats | null> {
  const db = await dbOf("music/music.db", async () => (await import("./music")).musicDb());
  if (!db) return null;
  return safely(() => {
    const rows = db.prepare("SELECT track, artists, seconds FROM plays WHERE username = ? AND played_at >= ? AND played_at < ?").all(user, from, to) as { track: string; artists: string; seconds: number }[];
    if (!rows.length) return { minutes: 0, plays: 0, songs: 0, artists: 0, top: [], artist: null, album: null };
    const track = db.prepare("SELECT data FROM tracks WHERE key = ?");
    const trackOf = (key: string) => {
      const row = track.get(key) as { data: string } | undefined;
      try { return row ? JSON.parse(row.data) as { title?: string; artists?: { name?: string; picture?: string | null }[]; album?: { key?: string; title?: string; cover?: string | null } } : null; } catch { return null; }
    };
    let seconds = 0, plays = 0;
    const songs = new Map<string, number>();
    const artists = new Map<string, { minutes: number; picture: string | null }>();
    for (const row of rows) {
      seconds += row.seconds;
      if (row.seconds >= 30) { plays++; songs.set(row.track, (songs.get(row.track) ?? 0) + 1); }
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
    const album = [...albums.values()].sort((a, b) => b.plays - a.plays)[0] ?? null;
    const artist = [...artists].sort((a, b) => b[1].minutes - a[1].minutes)[0];
    return { minutes: seconds / 60, plays, songs: songs.size, artists: artists.size, top, artist: artist ? { name: artist[0], ...artist[1] } : null, album };
  });
}

async function booksOf(user: string, from: number, to: number): Promise<BookStats | null> {
  const db = await dbOf("books/books.db", async () => (await import("./books")).booksDb());
  if (!db) return null;
  const { getBook } = await import("./books");
  return safely(() => {
    const read = db.prepare("SELECT key FROM shelf WHERE username = ? AND state = 'read' AND updated_at >= ? AND updated_at < ? ORDER BY updated_at").all(user, from, to) as { key: string }[];
    const reading = (db.prepare("SELECT COUNT(*) AS c FROM shelf WHERE username = ? AND state = 'reading'").get(user) as { c: number }).c;
    let pages = 0;
    const list = read.flatMap(({ key }) => {
      const book = getBook(key);
      if (!book) return [];
      pages += book.pages ?? 0;
      return [{ title: book.title, authors: book.authors.join(", "), cover: book.cover ?? null }];
    });
    return { read: list, pages, reading };
  });
}

async function watchOf(user: string, from: number, to: number): Promise<WatchStats | null> {
  const db = await dbOf("watch/watch.db", async () => (await import("./watch")).watchDb());
  if (!db) return null;
  return safely(() => {
    const rows = db.prepare(`SELECT p.title_id AS id, p.position AS position, p.duration AS duration, t.kind AS kind, t.name AS name, t.genres AS genres, t.poster AS poster
      FROM progress p LEFT JOIN titles t ON t.id = p.title_id WHERE lower(p.username) = ? AND p.updated_at >= ? AND p.updated_at < ?`).all(user, from, to) as
      { id: string; position: number; duration: number; kind: string | null; name: string | null; genres: string | null; poster: string | null }[];
    let seconds = 0, episodes = 0;
    const shows = new Map<string, { name: string; episodes: number; poster: string | null }>();
    const movies = new Set<string>();
    const genres = new Map<string, number>();
    for (const r of rows) {
      const heard = Math.max(0, Math.min(r.position, r.duration > 0 ? r.duration : r.position));
      seconds += heard;
      const watched = r.duration > 0 ? r.position / r.duration >= 0.6 : r.position > 600;
      if (r.kind === "movie") { if (watched) movies.add(r.id); }
      else if (watched) {
        episodes++;
        const was = shows.get(r.id) ?? { name: r.name ?? "A show", episodes: 0, poster: r.poster };
        shows.set(r.id, { ...was, episodes: was.episodes + 1 });
      }
      let list: string[] = [];
      try { list = JSON.parse(r.genres ?? "[]"); } catch { /* none */ }
      for (const g of list) if (typeof g === "string") genres.set(g, (genres.get(g) ?? 0) + heard);
    }
    const top = [...shows.values()].sort((a, b) => b.episodes - a.episodes)[0] ?? null;
    const genre = [...genres].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    return { minutes: seconds / 60, shows: shows.size, episodes, movies: movies.size, top, genre };
  });
}

async function friendsMadeOf(user: string, from: number, to: number): Promise<number | null> {
  const db = await dbOf("friends.db", async () => (await import("./friends")).friendsDb());
  if (!db) return null;
  return safely(() => (db.prepare("SELECT COUNT(*) AS c FROM friends WHERE state = 'friends' AND (lower(a) = ? OR lower(b) = ?) AND at >= ? AND at < ?").get(user, user, from, to) as { c: number }).c);
}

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

function hourLine(hour: number) {
  if (hour < 5) return `Most of your chats happened around ${hourWord(hour)}. Go to sleep. Please.`;
  if (hour < 9) return `Peak chatting at ${hourWord(hour)}. Early bird gets the answers.`;
  if (hour < 13) return `You hit Kimono AI hardest around ${hourWord(hour)}. Coffee and questions, a classic.`;
  if (hour < 18) return `Prime time: ${hourWord(hour)}. The afternoon slump never stood a chance.`;
  if (hour < 22) return `Most chats around ${hourWord(hour)}. Dinner, then deep questions.`;
  return `Around ${hourWord(hour)}, most nights. The best ideas show up after dark, apparently.`;
}

function watchLine(minutes: number) {
  const hours = minutes / 60;
  if (hours < 2) return "One movie's worth, give or take. Sparing with the popcorn.";
  if (hours < 50) return `${n(hours)} hours on the couch. Perfectly healthy. Totally normal.`;
  if (hours < 300) return `${n(hours)} hours. "Are you still watching?" Yes. Always yes.`;
  return `${n(hours)} hours. The couch has a permanent imprint of you now.`;
}

export async function wrappedFor(username: string, tz = 0, now = new Date()): Promise<Wrapped> {
  const { open, year, until } = wrappedWindow(now);
  const empty: Wrapped = { available: false, year, until: until.toISOString(), title: `Kimono Wrapped ${year}`, slides: [], recap: [], share: "" };
  if (!open) return empty;
  const user = username.trim().toLowerCase();
  const from = new Date(year, 0, 1).getTime(), to = new Date(year + 1, 0, 1).getTime();
  const [ai, drive, music, books, watch, friends] = await Promise.all([
    aiOf(user, from, to, tz), driveOf(user, from, to), musicOf(user, from, to), booksOf(user, from, to), watchOf(user, from, to), friendsMadeOf(user, from, to),
  ]);
  const seed = [...user].reduce((s, c) => s * 31 + c.charCodeAt(0), year) % 997;
  const slides: WrappedSlide[] = [];
  const recap: WrappedRecap[] = [];

  slides.push({ kind: "intro", color: INK.night, kicker: `Kimono Wrapped ${year}`, big: String(year), line: pick([
    "We counted everything. Yes, everything. Let's see what you've been up to.",
    "Grab a snack. Your year in Kimono is about to get personal.",
    "No judgement. Okay, a little judgement. Tap to begin.",
  ], seed) });

  if (music && music.minutes >= 1) {
    slides.push({ kind: "stat", color: INK.gold, kicker: "Kimono Music", big: n(music.minutes), unit: "minutes listened", line: musicLine(music.minutes) });
    recap.push({ label: "Minutes of music", value: n(music.minutes) });
    if (music.top.length) {
      const first = music.top[0];
      slides.push({ kind: "top", color: INK.wine, kicker: "Your top song", big: first.title, unit: first.artist, image: first.cover,
        line: first.plays >= 50 ? `You played it ${one(first.plays, "time")}. It's not a phase, it's a personality.` : `${one(first.plays, "play")}. On repeat, but tastefully.`,
        items: music.top.map((s, i) => ({ title: `${i + 1}. ${s.title}`, subtitle: s.artist, image: s.cover, count: one(s.plays, "play") })) });
      recap.push({ label: "Top song", value: first.title });
    }
    if (music.artist) {
      slides.push({ kind: "stat", color: INK.plum, kicker: "Your top artist", big: music.artist.name, image: music.artist.picture, unit: `${n(music.artist.minutes)} minutes together`,
        line: music.artist.minutes > 600 ? `${music.artist.name} should probably send you a thank-you card.` : `You and ${music.artist.name}: a quiet, committed relationship.` });
      recap.push({ label: "Top artist", value: music.artist.name });
    }
    if (music.album) {
      slides.push({ kind: "stat", color: INK.rust, kicker: "Your top album", big: music.album.title, unit: music.album.artist, image: music.album.cover,
        line: `${one(music.album.plays, "play")} off this one. Front to back, no skips (we assume).` });
      recap.push({ label: "Top album", value: music.album.title });
    }
    if (music.artists > 1) slides.push({ kind: "stat", color: INK.sea, kicker: "Range", big: n(music.artists), unit: `artists, ${one(music.songs, "different song")}`,
      line: music.artists > 300 ? "Genre? You don't know her. You listen to everything." : music.artists > 60 ? "Eclectic. Your playlists are a mood board." : "Loyal. You know what you like and you like it a lot." });
  }

  if (watch && watch.minutes >= 1) {
    slides.push({ kind: "stat", color: INK.ink, kicker: "Kimono Watch", big: n(watch.minutes), unit: "minutes watched", line: watchLine(watch.minutes) });
    recap.push({ label: "Minutes watched", value: n(watch.minutes) });
    if (watch.shows || watch.movies) {
      slides.push({ kind: "stat", color: INK.teal, kicker: "Shows & movies", big: n(watch.shows + watch.movies), unit: [watch.shows ? one(watch.shows, "show") : null, watch.episodes ? one(watch.episodes, "episode") : null, watch.movies ? one(watch.movies, "movie") : null].filter(Boolean).join(" · "),
        line: watch.episodes > 100 ? "\"Just one more episode\" said a hundred-plus times. We counted." : watch.genre ? `Mostly ${watch.genre}. We see you.` : "A curated watcher. Quality over quantity." });
      recap.push({ label: "Shows watched", value: n(watch.shows) });
    }
    if (watch.top) {
      slides.push({ kind: "stat", color: INK.night, kicker: "Your most-watched show", big: watch.top.name, image: watch.top.poster, unit: one(watch.top.episodes, "episode"),
        line: watch.top.episodes >= 20 ? `${watch.top.episodes} episodes. You're basically a cast member.` : "A solid comfort show. Everyone needs one." });
      recap.push({ label: "Top show", value: watch.top.name });
    }
  }

  if (ai && (ai.messages || ai.chats)) {
    slides.push({ kind: "stat", color: INK.teal, kicker: "Kimono AI", big: n(ai.messages), unit: `messages across ${one(ai.chats, "chat")}`, line: aiLine(ai.messages) });
    recap.push({ label: "AI messages", value: n(ai.messages) });
    if (ai.dollars > 0) {
      const credits = Math.round(ai.dollars * 100);
      slides.push({ kind: "stat", color: INK.moss, kicker: "AI credits used", big: n(credits), unit: `credits · $${ai.dollars.toFixed(2)} at API prices`,
        line: ai.dollars > 100 ? "Good thing this isn't on your card. Your Kimono's admin may want a word." : ai.dollars > 10 ? "Enough tokens to fill a small library. Worth every one." : "Light on the tokens. Efficient. Respect." });
      recap.push({ label: "AI credits", value: n(credits) });
    }
    if (ai.hour !== null) slides.push({ kind: "stat", color: INK.night, kicker: "When you chat", big: hourWord(ai.hour), unit: ai.model ? `mostly with ${ai.model}` : undefined, line: hourLine(ai.hour) });
    if (ai.busiest && ai.busiest.asks >= 5) slides.push({ kind: "stat", color: INK.plum, kicker: "Your longest conversation", big: ai.busiest.title, unit: one(ai.busiest.asks, "message"),
      line: "Some chats are just chats. This one was a saga." });
  }

  if (drive && (drive.uploads || drive.downloads)) {
    slides.push({ kind: "stat", color: INK.sea, kicker: "Kimono Drive", big: n(drive.uploads), unit: `files uploaded · ${bytes(drive.uploadBytes)}`,
      line: drive.uploads > 1_000 ? "Marie Kondo would like a word. Several, actually." : drive.uploads > 100 ? "A healthy digital pantry. Nothing expired. Probably." : "Selective. Only the finest files make it to your Drive.",
      items: [
        ...(drive.downloads ? [{ title: `${n(drive.downloads)} downloaded`, subtitle: `${bytes(drive.downloadBytes)}, counted since we started counting`, count: "⬇" }] : []),
        ...(drive.biggest ? [{ title: drive.biggest.name, subtitle: `Your biggest upload, ${bytes(drive.biggest.size)}`, count: "🏋" }] : []),
      ] });
    recap.push({ label: "Files uploaded", value: n(drive.uploads) });
    if (drive.downloads) recap.push({ label: "Files downloaded", value: n(drive.downloads) });
  }

  if (books && (books.read.length || books.reading)) {
    slides.push({ kind: "top", color: INK.moss, kicker: "Kimono Books", big: n(books.read.length), unit: books.pages ? `books read · about ${n(books.pages)} pages` : "books read",
      line: books.read.length === 0 ? `None finished, ${one(books.reading, "book")} on the go. The bookmarks are patient.` : books.read.length >= 12 ? "A book a month or more. Your eyes deserve a holiday." : "Every page counts. Literally, we counted them.",
      items: books.read.slice(-5).reverse().map((b) => ({ title: b.title, subtitle: b.authors, image: b.cover })) });
    recap.push({ label: "Books read", value: n(books.read.length) });
  }

  if (friends) slides.push({ kind: "stat", color: INK.rose, kicker: "Friends", big: n(friends), unit: `new ${friends === 1 ? "friend" : "friends"} on Kimono`, line: friends > 5 ? "Social butterfly status: confirmed." : "Small circle, strong signal." });

  /* Who you were, by what you did most: each app's hours, roughly comparable. */
  const weights: [string, string, number][] = [
    ["The Headphone Hermit", "Music was your whole personality this year, and honestly? Iconic.", (music?.minutes ?? 0) / 60],
    ["The Couch Captain", "You and the couch had a beautiful year together.", (watch?.minutes ?? 0) / 60],
    ["The Prompt Whisperer", "If it could be asked, you asked Kimono AI. Twice.", (ai?.messages ?? 0) / 6],
    ["The Bookworm", "Pages turned, worlds visited, sleep postponed.", (books?.read.length ?? 0) * 8],
    ["The Digital Hoarder", "Every file, safely kept. Just in case. You never know.", (drive?.uploads ?? 0) / 20],
  ];
  const [persona, why, score] = weights.sort((a, b) => b[2] - a[2])[0];
  const person = score > 0 ? [persona, why] : ["The Mysterious One", "You barely left a trace. We respect the privacy."];
  slides.push({ kind: "persona", color: INK.wine, kicker: "Your Kimono personality", big: person[0], line: person[1] });
  recap.unshift({ label: "Personality", value: person[0] });

  slides.push({ kind: "recap", color: INK.night, kicker: `Kimono Wrapped ${year}`, line: "That's a wrap. Same time next year?" });
  const share = [`My Kimono Wrapped ${year} 🎁`, ...recap.map((r) => `${r.label}: ${r.value}`), "#KimonoWrapped"].join("\n");
  return { available: true, year, until: until.toISOString(), title: `Kimono Wrapped ${year}`, slides, recap, share };
}

export const wrappedCacheMs = 15 * 60_000;
