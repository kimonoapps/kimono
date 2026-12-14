import "server-only";
/**
 * Your Discord status, from your Kimono account: "Listening to" what Music
 * plays, "Watching" what Watch plays, on whichever device or the web.
 *
 * Discord is linked once, to the account (Settings › Discord): Discord's
 * sign-in asks for what its Social SDK uses for a status, and it's finished
 * here with PKCE (the Discord app is a public client, so there's no secret to
 * keep). From then on Kimono's Discord helper (infra/compose/server/discord-status,
 * Discord's Social SDK, one client per person) shows what Music's queue and
 * Watch's players report, so no device needs Discord.
 *
 * The helper is reached at KIMONO_DISCORD_URL (host:port) with KIMONO_DISCORD_KEY;
 * without them Discord isn't offered.
 */
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { Socket } from "node:net";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { portalOrigin } from "./account";
import { stateDir } from "./state";

const APP_ID = "1580036008488214531";
const API = "https://discord.com/api/v10";
/** What Discord's Social SDK asks for a status (its default presence scopes), and who you are. */
const SCOPES = "openid sdk.social_layer_presence identify";
const DAY = 24 * 60 * 60 * 1000;
const TEN_MINUTES = 10 * 60 * 1000;
/** Music's players report every fifteen seconds while a song plays. */
const MUSIC_LIVE = 60 * 1000;
/** A book is being read for this long after its last page turn (readers save progress as pages turn, not on a clock). */
const BOOK_LIVE = 10 * 60 * 1000;
/** The SDK client's state once it's signed in and connected. */
const READY = 3;

type Row = { username: string; discord_id: string; discord_name: string; avatar: string | null; access: string; refresh: string; expires: number; on: number; music: number; watch: number; books: number };

/** `music`, `watch` and `books` say which apps the status shows (Who sees what, on the rows of what you have on right now); `on` is any of them. */
export type DiscordLink = { available: boolean; linked: false } | { available: true; linked: true; name: string; avatar: string | null; on: boolean; music: boolean; watch: boolean; books: boolean };

const helperAddress = () => process.env.KIMONO_DISCORD_URL?.trim() || "";
const helperKey = () => process.env.KIMONO_DISCORD_KEY?.trim() || "";
const available = () => Boolean(helperAddress() && helperKey());

const g = globalThis as unknown as { kimonoDiscord?: DatabaseSync; kimonoDiscordTick?: NodeJS.Timeout; kimonoDiscordHelper?: Helper };

/* The schema, brought up to date whenever new code meets an open database (a hot reload keeps the connection). */
let migrated: DatabaseSync | null = null;
function db() {
  if (!g.kimonoDiscord) {
    mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    g.kimonoDiscord = new DatabaseSync(join(stateDir, "discord.db"));
  }
  const opened = g.kimonoDiscord;
  if (migrated !== opened) {
    opened.exec(`PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS links (username TEXT PRIMARY KEY, discord_id TEXT NOT NULL, discord_name TEXT NOT NULL, access TEXT NOT NULL, refresh TEXT NOT NULL, expires INTEGER NOT NULL,
  "on" INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS pending (state TEXT PRIMARY KEY, username TEXT NOT NULL, verifier TEXT NOT NULL, at INTEGER NOT NULL);`);
    const columns = (opened.prepare("PRAGMA table_info(links)").all() as { name: string }[]).map((c) => c.name);
    if (!columns.includes("avatar")) opened.exec("ALTER TABLE links ADD COLUMN avatar TEXT");
    if (!columns.includes("music")) opened.exec("ALTER TABLE links ADD COLUMN music INTEGER NOT NULL DEFAULT 1");
    if (!columns.includes("watch")) opened.exec("ALTER TABLE links ADD COLUMN watch INTEGER NOT NULL DEFAULT 1");
    if (!columns.includes("books")) opened.exec("ALTER TABLE links ADD COLUMN books INTEGER NOT NULL DEFAULT 1");
    migrated = opened;
  }
  return opened;
}

const user = (username: string) => username.toLowerCase();
const rowOf = (username: string) => db().prepare("SELECT * FROM links WHERE username = ?").get(user(username)) as Row | undefined;
const forget = (username: string) => db().prepare("DELETE FROM links WHERE username = ?").run(user(username));
const callback = () => `${portalOrigin()}/api/v1/discord/callback`;

export class DiscordProblem extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

/* ── Linking ───────────────────────────────────────────────────────────── */

/** Where to send someone to link their Discord: Discord's own sign-in, coming back to this server. Sign-ins under way are kept in `pending` for ten minutes. */
export function linkUrl(username: string): string {
  if (!available()) throw new DiscordProblem("Discord isn't set up on this Kimono.", 503);
  const now = Date.now();
  db().prepare("DELETE FROM pending WHERE at < ?").run(now - TEN_MINUTES);
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  db().prepare("INSERT INTO pending (state, username, verifier, at) VALUES (?, ?, ?, ?)").run(state, user(username), verifier, now);
  const q = new URLSearchParams({
    client_id: APP_ID, response_type: "code", scope: SCOPES, redirect_uri: callback(), state, prompt: "consent",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
  });
  return `https://discord.com/oauth2/authorize?${q}`;
}

type Tokens = { access_token: string; refresh_token: string; expires_in: number; scope: string };

async function token(params: Record<string, string>): Promise<Tokens> {
  const res = await fetch(`${API}/oauth2/token`, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: APP_ID, ...params }), signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new DiscordProblem(`Discord said no (${res.status}): ${(await res.text()).slice(0, 200)}`, 502);
  return await res.json() as Tokens;
}

/** Discord came back with `code` for `state`: the account is linked, its status on. Returns whose it is. */
export async function finishLink(state: string, code: string): Promise<string> {
  const p = db().prepare("SELECT username, verifier, at FROM pending WHERE state = ?").get(state) as { username: string; verifier: string; at: number } | undefined;
  db().prepare("DELETE FROM pending WHERE state = ?").run(state);
  if (!p || Date.now() - p.at > TEN_MINUTES) throw new DiscordProblem("That Discord sign-in ran out. Try again from Settings.");
  const t = await token({ grant_type: "authorization_code", code, redirect_uri: callback(), code_verifier: p.verifier });
  const me = await fetch(`${API}/users/@me`, { headers: { authorization: `Bearer ${t.access_token}` }, signal: AbortSignal.timeout(15_000) });
  if (!me.ok) throw new DiscordProblem(`Discord said no (${me.status}).`, 502);
  const who = await me.json() as { id: string; username: string; global_name?: string | null; avatar?: string | null };
  const avatar = who.avatar ? `https://cdn.discordapp.com/avatars/${who.id}/${who.avatar}.png?size=128` : null;
  db().prepare(`INSERT INTO links (username, discord_id, discord_name, avatar, access, refresh, expires, "on") VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    ON CONFLICT (username) DO UPDATE SET discord_id = excluded.discord_id, discord_name = excluded.discord_name, avatar = excluded.avatar, access = excluded.access, refresh = excluded.refresh,
    expires = excluded.expires, "on" = 1`)
    .run(p.username, who.id, who.global_name || who.username, avatar, t.access_token, t.refresh_token, Date.now() + t.expires_in * 1000);
  helper().forget(p.username);
  void nudge(p.username);
  return p.username;
}

export function discordOf(username: string): DiscordLink {
  if (!available()) return { available: false, linked: false };
  const row = rowOf(username);
  return row
    ? { available: true, linked: true, name: row.discord_name, avatar: row.avatar, on: showsAny(row), music: row.music === 1, watch: row.watch === 1, books: row.books === 1 }
    : { available: true, linked: false };
}

/** Which apps the status shows, keeping the link; `on` sets both. */
export async function changeDiscord(username: string, change: { on?: boolean; music?: boolean; watch?: boolean; books?: boolean }): Promise<DiscordLink> {
  const row = rowOf(username);
  if (!row) throw new DiscordProblem("Link Discord first.", 409);
  const music = change.music ?? change.on ?? row.music === 1, watch = change.watch ?? change.on ?? row.watch === 1, books = change.books ?? change.on ?? row.books === 1;
  db().prepare("UPDATE links SET music = ?, watch = ?, books = ? WHERE username = ?").run(music ? 1 : 0, watch ? 1 : 0, books ? 1 : 0, row.username);
  helper().show(row.username, null);
  if (music || watch || books) void nudge(username);
  else helper().clear(row.username);
  return discordOf(username);
}

/** Unlinks Discord: the status goes and Discord forgets Kimono's tokens. */
export async function unlinkDiscord(username: string): Promise<DiscordLink> {
  const row = rowOf(username);
  if (!row) return discordOf(username);
  helper().drop(row.username);
  forget(row.username);
  await fetch(`${API}/oauth2/token/revoke`, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: APP_ID, token: row.refresh, token_type_hint: "refresh_token" }), signal: AbortSignal.timeout(15_000),
  }).catch(() => {});
  return discordOf(username);
}

/* ── The helper ────────────────────────────────────────────────────────── */

/** One line to the helper: its fields can't hold tabs or line breaks. */
const field = (s: string | number | null | undefined) => String(s ?? "").replace(/[\t\r\n]+/g, " ");

/**
 * The connection to Kimono's Discord helper, kept open and opened again when it
 * drops. It remembers, per person, which token the helper has, whether their
 * client is ready and what it shows, so each tick only sends what changed.
 */
class Helper {
  private socket: Socket | null = null;
  private opening = false;
  private told = new Map<string, string>();
  private ready = new Set<string>();
  private shown = new Map<string, string>();
  /** When Discord last turned someone's client away: not tried again for a minute. */
  private refused = new Map<string, number>();

  private open() {
    if (this.socket || this.opening || !available()) return;
    this.opening = true;
    const [host, port] = helperAddress().split(":");
    const socket = new Socket();
    let held = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      held += chunk;
      for (let nl = held.indexOf("\n"); nl >= 0; nl = held.indexOf("\n")) {
        this.heard(held.slice(0, nl).split("\t"));
        held = held.slice(nl + 1);
      }
    });
    socket.on("error", () => {});
    socket.on("close", () => {
      if (this.socket === socket) this.socket = null;
      this.opening = false;
      /* A helper that restarted has no clients: everyone is told again. */
      this.told.clear(); this.ready.clear(); this.shown.clear();
    });
    socket.connect(Number(port) || 7480, host || "discord-status", () => {
      this.opening = false;
      this.socket = socket;
      socket.write(`key\t${field(helperKey())}\n`);
    });
  }

  private heard([what, who, a, b]: string[]) {
    if (!who) return;
    if (what === "status") {
      if (Number(a) === READY) { this.ready.add(who); this.shown.delete(who); void nudge(who); }
      else {
        this.ready.delete(who);
        /* Disconnected with an error (a token Discord won't take): signed in again on a later tick. */
        if (Number(a) === 0 && Number(b) !== 0) { this.told.delete(who); this.refused.set(who, Date.now()); }
      }
    } else if (what === "failed") console.error(`kimono: Discord status for ${who}: ${a}`);
  }

  private send(line: (string | number | null | undefined)[]) {
    this.open();
    if (!this.socket) return false;
    this.socket.write(`${line.map(field).join("\t")}\n`);
    return true;
  }

  /** Signs their client in with `access`, unless it already has it. True once it's ready to show something. */
  signIn(who: string, access: string): boolean {
    if (this.told.get(who) !== access) {
      if (Date.now() - (this.refused.get(who) ?? 0) < 60_000) return false;
      if (this.send(["connect", who, access])) { this.told.set(who, access); this.ready.delete(who); }
      return false;
    }
    return this.ready.has(who);
  }

  show(who: string, a: Activity | null) {
    const key = a ? JSON.stringify([a.type, a.name, a.details, a.state, a.image, Math.round(a.start / 5000)]) : "";
    if (this.shown.get(who) === key) return;
    const sent = a ? this.send(["show", who, a.type, a.details, a.state, a.start, a.end, a.image, a.imageText, a.name, logo(a.app), appNames[a.app]]) : this.send(["clear", who]);
    if (sent) this.shown.set(who, key);
  }

  clear(who: string) { this.send(["clear", who]); this.shown.set(who, ""); }
  drop(who: string) { this.send(["drop", who]); this.forget(who); }
  forget(who: string) { this.told.delete(who); this.ready.delete(who); this.shown.delete(who); this.refused.delete(who); }
}

const helper = () => (g.kimonoDiscordHelper ??= new Helper());

/* ── The status ────────────────────────────────────────────────────────── */

/** Whether the status shows anything at all. */
/** What the app's icon in the corner says. */
const appNames = { music: "Kimono Music", watch: "Kimono Watch", books: "Kimono Books" } as const;
const showsAny = (row: Row) => row.music === 1 || row.watch === 1 || row.books === 1;

/** 2 is "Listening to", 3 "Watching" (a book too: Discord has no "Reading"); times in epoch milliseconds, `end` 0 for none. */
type Activity = { type: 2 | 3; details: string; state: string; start: number; end: number; image: string; imageText: string; app: "music" | "watch" | "books"; name: string };

/** The app's own icon (its inked bloom, app/app-icon), in the corner of the cover; only where Discord can fetch it (not a local address). */
function logo(app: Activity["app"]): string {
  const origin = portalOrigin();
  return origin.startsWith("https://") ? `${origin.replace(/\/$/, "")}/app-icon/${app}/512.png` : "";
}

/** The book drawn as an object (app/book-art), where Discord can fetch it (not a local address). */
function bookArtOf(key: string): string {
  const origin = portalOrigin();
  return origin.startsWith("https://") ? `${origin.replace(/\/$/, "")}/book-art/${encodeURIComponent(key)}.png` : "";
}

const cut = (s: string) => (s.length > 128 ? `${s.slice(0, 127)}…` : s);

/** What `username` has on now, the latest of Music, Watch and Books (those `row` shows); null for nothing. */
async function activityOf(row: Row, now = Date.now()): Promise<Activity | null> {
  const username = row.username;
  const found: { activity: Activity; at: number }[] = [];
  if (row.music === 1) try {
    const { getQueue } = await import("./music");
    const q = getQueue(username);
    const t = q?.playing ? q.tracks[q.index] : null;
    const at = q ? Date.parse(q.updatedAt) : 0;
    if (q && t && now - at < MUSIC_LIVE) {
      const start = at - Math.round(q.position * 1000);
      /* Song and artist only, like Spotify's card: Discord would print the album as a third line. */
      found.push({ at, activity: {
        type: 2, details: cut(t.title), state: cut(t.artists.map((a) => a.name).join(", ")),
        start, end: t.duration > 0 ? start + t.duration * 1000 : 0, image: t.album?.cover ?? "", imageText: cut(t.album?.title ?? ""), app: "music", name: "Kimono Music",
      } });
    }
  } catch { /* Music off. */ }
  if (row.watch === 1) try {
    const { watchingNow } = await import("./watch/friends-live");
    const w = watchingNow(username, portalOrigin(), now);
    if (w) {
      const start = now - Math.round(w.position * 1000);
      /* An episode reads in three lines: "Watching <show>" on top, then S1:E3, then its name; a film, its name and year. */
      const { watchDb } = await import("./watch");
      const episode = w.season || w.episode
        ? (watchDb().prepare("SELECT name FROM episodes WHERE title_id = ? AND season = ? AND number = ?").get(w.title.id, w.season, w.episode) as { name: string } | undefined)?.name ?? ""
        : "";
      found.push({ at: w.at, activity: {
        type: 3, details: cut(w.label ?? w.title.name), state: cut(w.label ? episode : w.title.year ? String(w.title.year) : ""),
        start, end: w.duration > 0 ? start + Math.round(w.duration * 1000) : 0, image: w.title.poster ?? "", imageText: cut(w.title.name), app: "watch",
        name: w.label ? cut(w.title.name) : "Kimono Watch",
      } });
    }
  } catch { /* Watch off. */ }
  if (row.books === 1) try {
    const { readingNow } = await import("./books");
    const b = readingNow(username, now - BOOK_LIVE);
    if (b) {
      const far = b.fraction > 0 ? ` · ${Math.round(b.fraction * 100)}%` : "";
      found.push({ at: b.at, activity: {
        type: 3, details: cut(`Reading ${b.title}`), state: cut(`${b.authors.join(", ") || "Kimono Books"}${far}`),
        start: 0, end: 0, image: bookArtOf(b.key) || (b.cover ?? ""), imageText: cut(b.title), app: "books", name: "Kimono Books",
      } });
    }
  } catch { /* Books off. */ }
  return found.sort((a, b) => b.at - a.at)[0]?.activity ?? null;
}

/** The access token, renewed a day before it runs out; null once Discord won't renew it (the link is dropped). */
async function access(row: Row): Promise<string | null> {
  if (row.expires - Date.now() > DAY) return row.access;
  try {
    const t = await token({ grant_type: "refresh_token", refresh_token: row.refresh });
    db().prepare("UPDATE links SET access = ?, refresh = ?, expires = ? WHERE username = ?").run(t.access_token, t.refresh_token, Date.now() + t.expires_in * 1000, row.username);
    return t.access_token;
  } catch (e) {
    console.error(`kimono: renewing ${row.username}'s Discord sign-in:`, e instanceof Error ? e.message : e);
    if (row.expires < Date.now()) { helper().drop(row.username); forget(row.username); }
    return null;
  }
}

const busy = new Set<string>();

/** Brings one person's status up to date: signed in, then what's on (or nothing) shown. */
export async function nudge(username: string) {
  const u = user(username);
  if (busy.has(u) || !available()) return;
  busy.add(u);
  try {
    const row = rowOf(u);
    if (!row || !showsAny(row)) return;
    const bearer = await access(row);
    if (!bearer || !helper().signIn(u, bearer)) return;
    helper().show(u, await activityOf(row));
  } catch (e) {
    console.error(`kimono: Discord status for ${u}:`, e);
  } finally {
    busy.delete(u);
  }
}

/** Everyone's status, every fifteen seconds (started once, at boot). */
export function startDiscordStatus() {
  if (g.kimonoDiscordTick || !available()) return;
  const tick = () => {
    let rows: { username: string }[] = [];
    try { rows = db().prepare(`SELECT username FROM links WHERE music = 1 OR watch = 1 OR books = 1`).all() as { username: string }[]; } catch { return; }
    for (const r of rows) void nudge(r.username);
  };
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
