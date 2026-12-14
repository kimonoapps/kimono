import "server-only";
/**
 * Your Discord status, from your Kimono account: "Listening to" what Music
 * plays, "Watching" what Watch plays, on whichever device or the web.
 *
 * Discord is linked once, to the account (Settings › Discord): an OAuth
 * sign-in with Discord's `activities.write`, finished here with PKCE (the
 * Discord app is a public client, so there's no secret to keep). From then on
 * the server sets the status itself through Discord's headless sessions, from
 * what Music's queue and Watch's players report, so no device needs Discord.
 *
 * A headless session lasts twenty minutes, so one that's still right is sent
 * again every ten; nothing playing deletes it.
 */
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { portalOrigin } from "./account";
import { stateDir } from "./state";

const APP_ID = "1580036008488214531";
const API = "https://discord.com/api/v10";
const SCOPES = "identify activities.write";
const DAY = 24 * 60 * 60 * 1000;
/** Sent again this often while it's unchanged, inside Discord's twenty minutes. */
const RESEND = 10 * 60 * 1000;
/** Music's players report every fifteen seconds while a song plays. */
const MUSIC_LIVE = 60 * 1000;

type Row = { username: string; discord_id: string; discord_name: string; access: string; refresh: string; expires: number; on: number; session: string | null; shown: string | null; shown_at: number };

export type DiscordLink = { linked: false } | { linked: true; name: string; on: boolean };

const g = globalThis as unknown as { kimonoDiscord?: DatabaseSync; kimonoDiscordTick?: NodeJS.Timeout };

function db() {
  if (!g.kimonoDiscord) {
    mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    const opened = new DatabaseSync(join(stateDir, "discord.db"));
    opened.exec(`PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS links (username TEXT PRIMARY KEY, discord_id TEXT NOT NULL, discord_name TEXT NOT NULL, access TEXT NOT NULL, refresh TEXT NOT NULL, expires INTEGER NOT NULL,
  "on" INTEGER NOT NULL DEFAULT 1, session TEXT, shown TEXT, shown_at INTEGER NOT NULL DEFAULT 0);`);
    g.kimonoDiscord = opened;
  }
  return g.kimonoDiscord;
}

const user = (username: string) => username.toLowerCase();
const rowOf = (username: string) => db().prepare("SELECT * FROM links WHERE username = ?").get(user(username)) as Row | undefined;
const callback = () => `${portalOrigin()}/api/v1/discord/callback`;

export class DiscordProblem extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

/* ── Linking ───────────────────────────────────────────────────────────── */

/** Sign-ins under way: the `state` Discord hands back names who started it. Ten minutes each. */
const pending = new Map<string, { username: string; verifier: string; at: number }>();

/** Where to send someone to link their Discord: Discord's own sign-in, coming back to this server. */
export function linkUrl(username: string): string {
  const now = Date.now();
  for (const [k, p] of pending) if (now - p.at > 10 * 60 * 1000) pending.delete(k);
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  pending.set(state, { username: user(username), verifier, at: now });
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
  if (!res.ok) throw new DiscordProblem(`Discord said no (${res.status}).`, 502);
  return await res.json() as Tokens;
}

/** Discord came back with `code` for `state`: the account is linked, its status on. Returns whose it is. */
export async function finishLink(state: string, code: string): Promise<string> {
  const p = pending.get(state);
  pending.delete(state);
  if (!p || Date.now() - p.at > 10 * 60 * 1000) throw new DiscordProblem("That Discord sign-in ran out. Try again from Settings.");
  const t = await token({ grant_type: "authorization_code", code, redirect_uri: callback(), code_verifier: p.verifier });
  if (!t.scope.split(" ").includes("activities.write")) throw new DiscordProblem("Discord didn't allow Kimono to set your status.");
  const me = await fetch(`${API}/users/@me`, { headers: { authorization: `Bearer ${t.access_token}` }, signal: AbortSignal.timeout(15_000) });
  if (!me.ok) throw new DiscordProblem(`Discord said no (${me.status}).`, 502);
  const who = await me.json() as { id: string; username: string; global_name?: string | null };
  const old = rowOf(p.username);
  if (old?.session) await endSession(old).catch(() => {});
  db().prepare(`INSERT INTO links (username, discord_id, discord_name, access, refresh, expires, "on", session, shown, shown_at) VALUES (?, ?, ?, ?, ?, ?, 1, NULL, NULL, 0)
    ON CONFLICT (username) DO UPDATE SET discord_id = excluded.discord_id, discord_name = excluded.discord_name, access = excluded.access, refresh = excluded.refresh,
    expires = excluded.expires, "on" = 1, session = NULL, shown = NULL, shown_at = 0`)
    .run(p.username, who.id, who.global_name || who.username, t.access_token, t.refresh_token, Date.now() + t.expires_in * 1000);
  void nudge(p.username);
  return p.username;
}

export function discordOf(username: string): DiscordLink {
  const row = rowOf(username);
  return row ? { linked: true, name: row.discord_name, on: row.on === 1 } : { linked: false };
}

/** Status on or off, keeping the link. */
export async function turnDiscord(username: string, on: boolean): Promise<DiscordLink> {
  const row = rowOf(username);
  if (!row) throw new DiscordProblem("Link Discord first.", 409);
  db().prepare(`UPDATE links SET "on" = ? WHERE username = ?`).run(on ? 1 : 0, row.username);
  if (on) void nudge(username);
  else await clear(row);
  return discordOf(username);
}

/** Unlinks Discord: the status goes and Discord forgets Kimono's tokens. */
export async function unlinkDiscord(username: string): Promise<DiscordLink> {
  const row = rowOf(username);
  if (!row) return { linked: false };
  await clear(row);
  await fetch(`${API}/oauth2/token/revoke`, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: APP_ID, token: row.refresh, token_type_hint: "refresh_token" }), signal: AbortSignal.timeout(15_000),
  }).catch(() => {});
  db().prepare("DELETE FROM links WHERE username = ?").run(row.username);
  return { linked: false };
}

/* ── The status ────────────────────────────────────────────────────────── */

type Activity = {
  application_id: string; name: string; type: 2 | 3; platform: "desktop"; status_display_type: 2;
  details: string; state?: string; timestamps?: { start: number; end?: number };
  assets?: { large_image: string; large_text?: string };
};

const cut = (s: string) => (s.length > 128 ? `${s.slice(0, 127)}…` : s);

/** What `username` has on now, the latest of Music and Watch; null for nothing. */
async function activityOf(username: string, now = Date.now()): Promise<{ activity: Activity; at: number } | null> {
  const found: { activity: Activity; at: number }[] = [];
  try {
    const { getQueue } = await import("./music");
    const q = getQueue(username);
    const t = q?.playing ? q.tracks[q.index] : null;
    const at = q ? Date.parse(q.updatedAt) : 0;
    if (t && now - at < MUSIC_LIVE) {
      const start = at - Math.round(q!.position * 1000);
      const artists = t.artists.map((a) => a.name).join(", ");
      found.push({ at, activity: {
        application_id: APP_ID, name: "Kimono Music", type: 2, platform: "desktop", status_display_type: 2,
        details: cut(t.title), ...(artists ? { state: cut(artists) } : {}),
        timestamps: { start, ...(t.duration > 0 ? { end: start + t.duration * 1000 } : {}) },
        ...(t.album?.cover ? { assets: { large_image: t.album.cover, ...(t.album.title ? { large_text: cut(t.album.title) } : {}) } } : {}),
      } });
    }
  } catch { /* Music off. */ }
  try {
    const { watchingNow } = await import("./watch/friends-live");
    const w = watchingNow(username, portalOrigin(), now);
    if (w) {
      const start = now - Math.round(w.position * 1000);
      found.push({ at: w.at, activity: {
        application_id: APP_ID, name: "Kimono Watch", type: 3, platform: "desktop", status_display_type: 2,
        details: cut(w.title.name), ...(w.label ? { state: cut(w.label) } : {}),
        timestamps: { start, ...(w.duration > 0 ? { end: start + Math.round(w.duration * 1000) } : {}) },
        ...(w.title.poster ? { assets: { large_image: w.title.poster, large_text: cut(w.title.name) } } : {}),
      } });
    }
  } catch { /* Watch off. */ }
  return found.sort((a, b) => b.at - a.at)[0] ?? null;
}

/** The access token, renewed a day before it runs out; null once Discord won't renew it (the link is dropped). */
async function access(row: Row): Promise<string | null> {
  if (row.expires - Date.now() > DAY) return row.access;
  try {
    const t = await token({ grant_type: "refresh_token", refresh_token: row.refresh });
    const expires = Date.now() + t.expires_in * 1000;
    db().prepare("UPDATE links SET access = ?, refresh = ?, expires = ? WHERE username = ?").run(t.access_token, t.refresh_token, expires, row.username);
    Object.assign(row, { access: t.access_token, refresh: t.refresh_token, expires });
    return t.access_token;
  } catch (e) {
    if (e instanceof DiscordProblem && e.status === 502 && row.expires < Date.now()) db().prepare("DELETE FROM links WHERE username = ?").run(row.username);
    return null;
  }
}

async function call(row: Row, path: string, body: unknown): Promise<Response | null> {
  const bearer = await access(row);
  if (!bearer) return null;
  const res = await fetch(`${API}${path}`, {
    method: "POST", headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(15_000),
  });
  /* Unlinked on Discord's side (Authorized Apps): Kimono lets go too. */
  if (res.status === 401) db().prepare("DELETE FROM links WHERE username = ?").run(row.username);
  return res;
}

async function endSession(row: Row) {
  if (row.session) await call(row, "/users/@me/headless-sessions/delete", { token: row.session });
}

async function clear(row: Row) {
  await endSession(row).catch(() => {});
  db().prepare("UPDATE links SET session = NULL, shown = NULL, shown_at = 0 WHERE username = ?").run(row.username);
}

const busy = new Set<string>();

/** Brings one person's status up to date: sent when it changed or is due again, deleted when nothing's on. */
export async function nudge(username: string) {
  const u = user(username);
  if (busy.has(u)) return;
  busy.add(u);
  try {
    const row = rowOf(u);
    if (!row || row.on !== 1) return;
    const now = Date.now();
    const next = await activityOf(u, now);
    if (!next) { if (row.session) await clear(row); return; }
    const a = next.activity;
    /* The clock moves on its own: a jump of more than a few seconds (a seek) is a change. */
    const key = JSON.stringify([a.type, a.details, a.state, a.assets?.large_image, Math.round((a.timestamps?.start ?? 0) / 5000)]);
    if (key === row.shown && now - row.shown_at < RESEND) return;
    const res = await call(row, "/users/@me/headless-sessions", { activities: [a], ...(row.session ? { token: row.session } : {}) });
    if (!res) return;
    if (!res.ok) {
      /* The session ran out on Discord's side: a new one next time. */
      if (row.session) db().prepare("UPDATE links SET session = NULL, shown = NULL WHERE username = ?").run(u);
      else {
        console.error(`kimono: Discord status for ${u} refused (${res.status}): ${(await res.text()).slice(0, 300)}`);
        /* Not tried again for this until it's due. */
        db().prepare("UPDATE links SET shown = ?, shown_at = ? WHERE username = ?").run(key, now, u);
      }
      return;
    }
    const { token: session } = await res.json() as { token: string };
    db().prepare("UPDATE links SET session = ?, shown = ?, shown_at = ? WHERE username = ?").run(session, key, now, u);
  } catch (e) {
    console.error(`kimono: Discord status for ${u}:`, e);
  } finally {
    busy.delete(u);
  }
}

/** Everyone's status, every fifteen seconds (started once, at boot). */
export function startDiscordStatus() {
  if (g.kimonoDiscordTick) return;
  g.kimonoDiscordTick = setInterval(() => {
    let rows: { username: string }[] = [];
    try { rows = db().prepare(`SELECT username FROM links WHERE "on" = 1`).all() as { username: string }[]; } catch { return; }
    for (const r of rows) void nudge(r.username);
  }, 15_000);
  g.kimonoDiscordTick.unref();
}
