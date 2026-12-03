import "server-only";

import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { stateDir } from "./state";

/**
 * The music and the MV for the profile's Bad Apple (account/friends/bad-apple.ts).
 * Neither ships with Kimono: they're put by hand in the server's state, as
 * bad-apple/audio.m4a and bad-apple/video.mp4, and served at the address the player asks for.
 */
export const badAppleMedia = {
  "audio.m4a": { type: "audio/mp4" },
  "video.mp4": { type: "video/mp4" },
} as const;
export type BadAppleFile = keyof typeof badAppleMedia;
export const isBadAppleFile = (name: string): name is BadAppleFile => Object.hasOwn(badAppleMedia, name);

const dir = join(stateDir, "bad-apple");

export async function badAppleSize(file: BadAppleFile): Promise<number | null> {
  try { return (await stat(join(dir, file))).size; } catch { return null; }
}

/** A stretch of the file, for a player that asks for a range. */
export function readBadApple(file: BadAppleFile, start: number, end: number): ReadableStream<Uint8Array> {
  return Readable.toWeb(createReadStream(join(dir, file), { start, end })) as unknown as ReadableStream<Uint8Array>;
}
