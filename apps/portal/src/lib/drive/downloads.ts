import "server-only";

import type { DatabaseSync } from "node:sqlite";

/*
 * Who downloaded which file, and when: Drive kept no such log, and Kimono Wrapped
 * counts them. Only a file's first byte counts (a whole file, or a range from 0),
 * once per person per file every ten minutes, so seeking through a video or a
 * player asking twice is one download.
 */
const made = new WeakSet<DatabaseSync>();

function ensure(db: DatabaseSync) {
  if (made.has(db)) return;
  db.exec(`CREATE TABLE IF NOT EXISTS downloads (username TEXT NOT NULL, node_id TEXT NOT NULL, size INTEGER NOT NULL, at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS downloads_user ON downloads (username, at)`);
  made.add(db);
}

export function noteDownload(db: DatabaseSync, request: Request, username: string, node: { id: string; size: number | null }) {
  try {
    if (request.method !== "GET") return;
    const range = request.headers.get("range");
    if (range && !/^bytes=0-/.test(range.trim())) return;
    ensure(db);
    const user = username.trim().toLowerCase(), now = Date.now();
    const recent = db.prepare("SELECT 1 FROM downloads WHERE username = ? AND node_id = ? AND at > ?").get(user, node.id, now - 10 * 60_000);
    if (!recent) db.prepare("INSERT INTO downloads (username, node_id, size, at) VALUES (?, ?, ?, ?)").run(user, node.id, node.size ?? 0, now);
  } catch {
    /* Counting never gets in the way of the file. */
  }
}
