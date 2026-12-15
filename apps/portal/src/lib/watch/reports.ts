import type { DatabaseSync } from "node:sqlite";

/**
 * Debug reports a phone sends when Watch won't load: what the app knew about
 * itself, the server and the failing request, for an admin to read under
 * Kimono Watch → Reports. Nothing secret is kept: anything that looks like a
 * token, cookie or password is blanked here too, whatever the app sent.
 */
export type WatchReport = {
  id: number;
  at: number;
  username: string | null;
  app: { version: string; build: string };
  device: { platform: string; os: string; model: string };
  server: { url: string; reachable: boolean | null; note: string };
  failure: { path: string; status: number; error: string } | null;
  /** Sent from the player: what the device decodes and the copy that wouldn't play. Older reports have none. */
  playback?: { player: string; decodes: string; copy: string } | null;
  where: string;
  log: string[];
};

const keep = 200;
const most = { line: 400, lines: 200, text: 300 };

function ready(db: DatabaseSync) {
  db.exec("CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, username TEXT, body TEXT NOT NULL)");
}

/** Blanks bearer tokens, cookies, passwords and token-like query values. */
export function scrub(text: string): string {
  return text
    .replace(/(bearer|basic)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 [hidden]")
    .replace(/((?:access_|refresh_|id_)?token|password|secret|cookie|session|authorization|key)(["']?\s*[:=]\s*["']?)[^\s"'&,;}]+/gi, "$1$2[hidden]")
    .replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g, "[hidden]");
}

const str = (v: unknown, max = most.text) => scrub(typeof v === "string" ? v : v == null ? "" : String(v)).slice(0, max);

/** Keeps a report (the oldest go past [keep]); [raw] is the app's JSON. */
export function saveReport(db: DatabaseSync, username: string | null, raw: Record<string, unknown>, now = Date.now()): number {
  ready(db);
  const o = (v: unknown) => (v && typeof v === "object" ? v as Record<string, unknown> : {});
  const app = o(raw.app), device = o(raw.device), server = o(raw.server), failure = raw.failure ? o(raw.failure) : null, playback = raw.playback ? o(raw.playback) : null;
  const body: Omit<WatchReport, "id" | "at" | "username"> = {
    app: { version: str(app.version, 40), build: str(app.build, 40) },
    device: { platform: str(device.platform, 20), os: str(device.os, 60), model: str(device.model, 80) },
    server: { url: str(server.url, 200).replace(/[?#].*$/, ""), reachable: typeof server.reachable === "boolean" ? server.reachable : null, note: str(server.note) },
    failure: failure ? { path: str(failure.path, 200), status: Number(failure.status) || 0, error: str(failure.error) } : null,
    playback: playback ? { player: str(playback.player, 40), decodes: str(playback.decodes), copy: str(playback.copy, 200) } : null,
    where: str(raw.where, 40),
    log: (Array.isArray(raw.log) ? raw.log : []).slice(-most.lines).map((line) => str(line, most.line)),
  };
  const id = Number(db.prepare("INSERT INTO reports (at, username, body) VALUES (?, ?, ?)").run(now, username, JSON.stringify(body)).lastInsertRowid);
  db.prepare("DELETE FROM reports WHERE id <= ?").run(id - keep);
  return id;
}

/** Reports, newest first. */
export function reports(db: DatabaseSync): WatchReport[] {
  ready(db);
  return (db.prepare("SELECT id, at, username, body FROM reports ORDER BY id DESC").all() as Array<{ id: number; at: number; username: string | null; body: string }>)
    .map((row) => ({ id: row.id, at: row.at, username: row.username, ...JSON.parse(row.body) }));
}

export function dropReport(db: DatabaseSync, id: number) {
  ready(db);
  db.prepare("DELETE FROM reports WHERE id = ?").run(id);
}
