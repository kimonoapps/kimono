import "server-only";
import { publicOrigin } from "../account";
import { kimonoUrl, type Presence } from "../presence";
import { openBook } from "./index";
import { bookOpen } from "./reading";

/** The book open now (reading.ts): its authors, then how far. Its picture is the book itself (app/book-art) where that can be fetched. */
export function booksPresence(username: string, now: number): Presence | null {
  const open = bookOpen(username, now);
  const b = open ? openBook(username, open.key) : null;
  if (!open || !b) return null;
  const origin = publicOrigin();
  return {
    app: "books", verb: "reading", subject: b.title,
    lines: [b.authors.join(", "), b.fraction > 0 ? `${Math.round(b.fraction * 100)}%` : ""].filter(Boolean),
    art: { url: origin ? `${origin}/book-art/${encodeURIComponent(b.key)}.png` : b.cover, caption: b.title },
    time: null, open: kimonoUrl(`/books?b=${encodeURIComponent(b.key)}`), join: null, at: open.seen,
  };
}
