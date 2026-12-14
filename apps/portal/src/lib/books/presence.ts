import "server-only";
import { publicOrigin } from "../account";
import { kimonoUrl, type Presence } from "../presence";
import { readingNow } from "./index";

/** Readers save progress as pages turn, not on a clock: a book is being read for ten minutes after the last turn. */
const LIVE = 10 * 60 * 1000;

/** The book being read now: its authors, then how far. Its picture is the book itself (app/book-art) where that can be fetched. */
export function booksPresence(username: string, now: number): Presence | null {
  const b = readingNow(username, now - LIVE);
  if (!b) return null;
  const origin = publicOrigin();
  return {
    app: "books", verb: "reading", subject: b.title,
    lines: [b.authors.join(", "), b.fraction > 0 ? `${Math.round(b.fraction * 100)}%` : ""].filter(Boolean),
    art: { url: origin ? `${origin}/book-art/${encodeURIComponent(b.key)}.png` : b.cover, caption: b.title },
    time: null, open: kimonoUrl(`/books?b=${encodeURIComponent(b.key)}`), join: null, at: b.at,
  };
}
