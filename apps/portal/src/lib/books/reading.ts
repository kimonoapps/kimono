import "server-only";

/**
 * Who has a book open right now, for their Discord status. Kimono's readers (web and phone) say so
 * as a book opens, again every half minute while it's on screen, and as it closes or leaves the
 * screen; a reader that goes quiet (a tab killed, a phone asleep) counts as closed after [QUIET].
 * A Kimono Read e-reader only sends its place as pages turn, so its last page turn stands in for
 * an open book for a while after ([E_READER]).
 */
const QUIET = 75_000;
const E_READER = 10 * 60_000;

type Open = { key: string; seen: number };
const g = globalThis as unknown as { kimonoBookReaders?: Map<string, Map<string, Open>>; kimonoEReaderTurns?: Map<string, Open> };
/** username → the reader (a tab, a phone) → the book open in it. */
const readers = (g.kimonoBookReaders ??= new Map());
/** username → the book last turned on a Kimono Read e-reader. */
const eReaders = (g.kimonoEReaderTurns ??= new Map());
const who = (username: string) => username.trim().toLowerCase();

/** A reader has [key] open (or still open), or closed it ([key] null). */
export function readerSays(username: string, reader: string, key: string | null, now = Date.now()) {
  const u = who(username);
  const mine = readers.get(u) ?? new Map<string, Open>();
  if (key) mine.set(reader, { key, seen: now });
  else mine.delete(reader);
  if (mine.size) readers.set(u, mine);
  else readers.delete(u);
}

/** A page turned on a Kimono Read e-reader. */
export function eReaderTurned(username: string, key: string, now = Date.now()) {
  eReaders.set(who(username), { key, seen: now });
}

/** The book open now: in a Kimono reader that's still there, else one turned on an e-reader lately. Null for none. */
export function bookOpen(username: string, now = Date.now()): Open | null {
  const u = who(username);
  const mine = readers.get(u);
  let newest: Open | null = null;
  for (const [reader, open] of mine ?? []) {
    if (now - open.seen > QUIET) mine!.delete(reader);
    else if (!newest || open.seen > newest.seen) newest = open;
  }
  if (newest) return newest;
  const turned = eReaders.get(u);
  return turned && now - turned.seen <= E_READER ? turned : null;
}
