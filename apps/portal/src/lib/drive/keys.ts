import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { stateDir } from "../state";

/**
 * 鍵 Drive keys: a long-lived token for a program that keeps one folder of
 * Kimono Drive up to date, like a diary on a usb stick that saves a copy
 * every time it closes.
 *
 * The phone app's token stands for the whole person, so a program carrying
 * one could read every app's API. A key stands for one folder instead: it
 * may start uploads, send their bytes, and read what is in that folder, and
 * nothing else in Kimono (lib/api-v1.ts holds that line). It is the writing
 * counterpart of a Kimono Reader's device token, which may only read.
 *
 * Only the key's hash is kept, so a lost key is replaced, never recovered.
 * The person can rename or revoke one from their account, and signing out
 * everywhere ends it too.
 */

const root = process.env.KIMONO_DRIVE_KEYS_DIR || join(stateDir, "drive-keys");
const g = globalThis as unknown as { kimonoDriveKeysDb?: DatabaseSync };

export const KEY_PREFIX = "kd_";

export class DriveKeyProblem extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

function db(): DatabaseSync {
  if (!g.kimonoDriveKeysDb) {
    mkdirSync(root, { recursive: true, mode: 0o700 });
    const database = new DatabaseSync(join(root, "drive-keys.db"));
    database.exec(`
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS keys (
  id TEXT PRIMARY KEY, username TEXT NOT NULL, name TEXT NOT NULL, folder_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, last_used_at INTEGER, revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS keys_user ON keys (username, created_at);
`);
    g.kimonoDriveKeysDb = database;
  }
  return g.kimonoDriveKeysDb;
}

const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const now = () => Date.now();

function cleanName(value: unknown): string {
  const name = typeof value === "string" ? value.trim().slice(0, 60) : "";
  if (!name) throw new DriveKeyProblem("Give the key a name, so you know what to revoke later.");
  return name;
}

/** The caller has already checked the folder is theirs to write to. */
export function mintKey(username: string, nameValue: unknown, folderId: string): { key: DriveKey; token: string } {
  const name = cleanName(nameValue);
  const token = KEY_PREFIX + randomBytes(32).toString("base64url");
  const id = randomBytes(9).toString("base64url");
  const t = now();
  db().prepare("INSERT INTO keys (id, username, name, folder_id, token_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(id, username.toLowerCase(), name, folderId, sha(token), t);
  return { key: { id, name, folder: folderId, madeAt: new Date(t).toISOString(), lastUsed: null }, token };
}

export type DriveKeyToken = { id: string; username: string; folder: string; createdAt: number };

export function verifyKey(token: string): DriveKeyToken | null {
  if (!token.startsWith(KEY_PREFIX) || token.length > 128) return null;
  const row = db().prepare("SELECT id, username, folder_id, created_at, last_used_at FROM keys WHERE token_hash = ? AND revoked_at IS NULL").get(sha(token)) as
    { id: string; username: string; folder_id: string; created_at: number; last_used_at: number | null } | undefined;
  if (!row) return null;
  const t = now();
  /* Once a minute is plenty for "last seen". */
  if (!row.last_used_at || t - row.last_used_at > 60_000) db().prepare("UPDATE keys SET last_used_at = ? WHERE id = ?").run(t, row.id);
  return { id: row.id, username: row.username, folder: row.folder_id, createdAt: row.created_at };
}

export type DriveKey = { id: string; name: string; folder: string; madeAt: string; lastUsed: string | null };

export function listKeys(username: string): DriveKey[] {
  const rows = db().prepare("SELECT id, name, folder_id, created_at, last_used_at FROM keys WHERE username = ? AND revoked_at IS NULL ORDER BY created_at").all(username.toLowerCase()) as
    { id: string; name: string; folder_id: string; created_at: number; last_used_at: number | null }[];
  return rows.map((r) => ({
    id: r.id, name: r.name, folder: r.folder_id,
    madeAt: new Date(r.created_at).toISOString(),
    lastUsed: r.last_used_at ? new Date(r.last_used_at).toISOString() : null,
  }));
}

export function renameKey(username: string, id: string, nameValue: unknown) {
  const name = cleanName(nameValue);
  const result = db().prepare("UPDATE keys SET name = ? WHERE id = ? AND username = ? AND revoked_at IS NULL").run(name, id, username.toLowerCase());
  if (!result.changes) throw new DriveKeyProblem("That key isn't yours.", 404);
}

/** Revoking stops the key at its next request; nothing it already wrote is touched. */
export function revokeKey(username: string, id: string) {
  const result = db().prepare("UPDATE keys SET revoked_at = ? WHERE id = ? AND username = ? AND revoked_at IS NULL").run(now(), id, username.toLowerCase());
  if (!result.changes) throw new DriveKeyProblem("That key isn't yours.", 404);
}
