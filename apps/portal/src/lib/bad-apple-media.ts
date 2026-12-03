import "server-only";

import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { stateDir } from "./state";

/**
 * The music and the MV for the profile's Bad Apple (account/friends/bad-apple.ts).
 * Neither ships with Kimono: an administrator uploads them (Admin, Bad Apple) and
 * they're kept with the server's state, served at the address the player asks for.
 */
export const badAppleMedia = {
  "audio.m4a": { type: "audio/mp4", limit: 30 * 1024 * 1024 },
  "video.mp4": { type: "video/mp4", limit: 300 * 1024 * 1024 },
} as const;
export type BadAppleFile = keyof typeof badAppleMedia;
export const isBadAppleFile = (name: string): name is BadAppleFile => Object.hasOwn(badAppleMedia, name);

const dir = join(stateDir, "bad-apple");

export async function badAppleSize(file: BadAppleFile): Promise<number | null> {
  try { return (await stat(join(dir, file))).size; } catch { return null; }
}

/** Streams an upload to disk; too big a one is refused and nothing is kept of it. */
export async function writeBadApple(file: BadAppleFile, body: ReadableStream<Uint8Array>) {
  const { limit } = badAppleMedia[file];
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const temporary = join(dir, `${file}.new`);
  let size = 0;
  const count = new Transform({ transform(chunk: Buffer, _encoding, done) { size += chunk.length; done(size > limit ? new Error("That file is too big.") : null, chunk); } });
  try {
    await pipeline(Readable.fromWeb(body as import("node:stream/web").ReadableStream<Uint8Array>), count, createWriteStream(temporary, { mode: 0o600 }));
    if (!size) throw new Error("That file is empty.");
    await rename(temporary, join(dir, file));
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

export async function dropBadApple(file: BadAppleFile) {
  await rm(join(dir, file), { force: true });
}

/** A stretch of the file, for a player that asks for a range. */
export function readBadApple(file: BadAppleFile, start: number, end: number): ReadableStream<Uint8Array> {
  return Readable.toWeb(createReadStream(join(dir, file), { start, end })) as unknown as ReadableStream<Uint8Array>;
}
