import "server-only";
/*
 * Discord linked to a Kimono account: Discord's sign-in asks for what its Social SDK needs for a
 * status, and it's finished here with PKCE. Kept in discord.db: the link (tokens, who it is) and
 * which apps the status shows, chosen beside each "right now" row in Who sees what.
 */
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { portalOrigin } from "../account";
import type { PresenceApp } from "../presence";
import { stateDir } from "../state";
import { API, APP_ID, available } from "./config";
import { helper } from "./helper";
import { nudge } from "./status";

/** What Discord's Social SDK asks for a status (its default presence scopes), and who you are. */
const SCOPES = "openid sdk.social_layer_presence identify";
const DAY = 24 * 60 * 60 * 1000;
const TEN_MINUTES = 10 * 60 * 1000;

export type Row = { username: string; discord_id: string; discord_name: string; avatar: string | null; access: string; refresh: string; expires: number; on: number; music: number; watch: number; books: number };

/** `music`, `watch` and `books` say which apps the status shows (Who sees what, on the rows of what you have on right now); `on` is any of them. */
export type DiscordLink = { available: boolean; linked: false } | { available: true; linked: true; name: string; avatar: string | null; on: boolean; music: boolean; watch: boolean; books: boolean };

const g = globalThis as unknown as { kimonoDiscord?: DatabaseSync };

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

export const user = (username: string) => username.toLowerCase();
export const rowOf = (username: string) => db().prepare("SELECT * FROM links WHERE username = ?").get(user(username)) as Row | undefined;
const forget = (username: string) => db().prepare("DELETE FROM links WHERE username = ?").run(user(username));
/** The apps whose "right now" the status shows. */
export const appsShown = (row: Row): PresenceApp[] => (["music", "watch", "books"] as const).filter((app) => row[app] === 1);
/** Everyone whose status shows something. */
export const linked = () => (db().prepare("SELECT username FROM links WHERE music = 1 OR watch = 1 OR books = 1").all() as { username: string }[]).map((r) => r.username);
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
    ? { available: true, linked: true, name: row.discord_name, avatar: row.avatar, on: appsShown(row).length > 0, music: row.music === 1, watch: row.watch === 1, books: row.books === 1 }
    : { available: true, linked: false };
}

/** Which apps the status shows, keeping the link; `on` sets all of them. */
export async function changeDiscord(username: string, change: { on?: boolean; music?: boolean; watch?: boolean; books?: boolean }): Promise<DiscordLink> {
  const row = rowOf(username);
  if (!row) throw new DiscordProblem("Link Discord first.", 409);
  const music = change.music ?? change.on ?? row.music === 1, watch = change.watch ?? change.on ?? row.watch === 1, books = change.books ?? change.on ?? row.books === 1;
  db().prepare("UPDATE links SET music = ?, watch = ?, books = ? WHERE username = ?").run(music ? 1 : 0, watch ? 1 : 0, books ? 1 : 0, row.username);
  helper().show(row.username, null);
  void nudge(username);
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

/* ── Signing in ───────────────────────────────────────────────────────── */

/** The access token, renewed a day before it runs out; null once Discord won't renew it (the link is dropped). */
export async function access(row: Row): Promise<string | null> {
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
