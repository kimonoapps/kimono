/*
 * 共 How one player keeps to a listen party's timeline. Loosely: people apart
 * don't hear a second or two between them, but everyone hears a song sped up,
 * stretched or skipping. So the speed is never touched. A song starts together,
 * plays through untouched, and only someone well out of place jumps.
 *
 * - A song that has played through here stays put until the party moves on.
 *   Telling finished audio to play starts it again from the top.
 * - Audio that's fetching or still landing from a jump is left to it.
 * - A jump takes a moment to be heard, so the next one aims that much ahead.
 */

/** Seconds out before a song that's playing jumps; and when it's starting, or someone sought or skipped. */
export const LOOSE = 3, CLOSE = 1;
/** After a jump, how long (ms) before another. */
export const SETTLE = 4000;
/** The furthest ahead (seconds) a jump aims. */
const LEAD_AT_MOST = 3;

export type Playing = {
  /** Seconds into the song: where the party is, and where this player is. */
  want: number;
  at: number;
  /** How long the audio here is; 0 (or not a number) before it's known. */
  length: number;
  ended: boolean;
  /** Fetching, or not yet landed from a jump. */
  busy: boolean;
  /** Not playing yet: about to start. */
  paused: boolean;
  /** The party itself just moved (a seek, a new song) and this player hasn't followed yet. */
  moved: boolean;
  /** Milliseconds since the last jump (Infinity for none). */
  sinceJump: number;
  /** How far ahead jumps aim, in seconds. */
  lead: number;
};

/** `rest`: the song is over here, touch nothing. Otherwise be playing, having jumped to `seek` if it isn't null. */
export type Step = { rest: true } | { rest: false; seek: number | null };

export function step(p: Playing): Step {
  const length = Number.isFinite(p.length) && p.length > 0 ? p.length : Infinity;
  if (p.want >= length - 0.2) return { rest: true };
  const out = Math.abs(p.at - p.want) > (p.moved || p.paused ? CLOSE : LOOSE);
  const jump = out && (p.moved || p.sinceJump >= SETTLE);
  if (p.ended && !jump) return { rest: true };
  if (!jump || (p.busy && !p.moved)) return { rest: false, seek: null };
  return { rest: false, seek: Math.min(p.want + p.lead, length - 0.5) };
}

/** How far ahead to aim next time, from how far off (`at` − `want`) the last jump landed. */
export const leadAfter = (lead: number, drift: number) => Math.max(0, Math.min(LEAD_AT_MOST, lead - drift));
