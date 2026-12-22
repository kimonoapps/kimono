/*
 * 質 Which of a video's audio to take, and what counts as a poor copy.
 *
 * YouTube's proper AAC is about 128 kbps. Beside it there can be a 48 kbps one
 * (thin and watery), a "stable volume" one with the life pressed out of it,
 * and dubs; and now and then only the poor ones are offered. What's fetched is
 * kept for good, so a poor copy would be how that song sounds from then on.
 */

/** Under this many bits a second, a copy is a poor one. */
export const POOR = 80_000;

type Offered = { bitrate?: number; is_drc?: boolean; is_original?: boolean };

/** The best of what's offered: the original language, not the pressed one, then the most bits. */
export function bestOf<F extends Offered>(formats: F[]): F | undefined {
  const rank = (f: F) => (f.is_original === false ? 0 : 2) + (f.is_drc ? 0 : 1);
  return [...formats].sort((a, b) => rank(b) - rank(a) || (b.bitrate ?? 0) - (a.bitrate ?? 0))[0];
}

/** Whether a kept file is a poor copy of a song this long. Unknown lengths are given the benefit of the doubt. */
export const poorCopy = (bytes: number, seconds: number) => seconds > 0 && bytes * 8 / seconds < POOR;
