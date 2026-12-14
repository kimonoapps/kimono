import "server-only";
/**
 * Asking to listen along: a friend asks someone who's playing music (the Ask to join on their
 * Discord status), they're asked "Sami wants to listen along", and a yes starts a party from what
 * they're playing with the asker in it (or asks them into the one they're in). Kept in memory:
 * an ask lives two minutes.
 */
import { randomBytes } from "node:crypto";
import { getQueue } from "./index";
import { MusicProblem } from "./model";

export type ListenAsk = { id: string; from: string; to: string; at: number; answer: "waiting" | "yes" | "no"; partyId: string | null; answeredAt: number | null };

/** Unanswered this long, it's let go; an answer stays this long for the asker to pick up; after a no, not again for this long. */
const WAIT = 2 * 60_000, KEEP = 60_000, AGAIN = 30_000;
/** Music's players save the queue every fifteen seconds while a song plays. */
const PLAYING = 60_000;

const g = globalThis as unknown as { kimonoListenAsks?: ListenAsk[] };
const live = (now: number) => (g.kimonoListenAsks = (g.kimonoListenAsks ?? []).filter((a) => (a.answer === "waiting" ? now - a.at < WAIT : now - (a.answeredAt ?? a.at) < KEEP)));

async function people() {
  const { people: all, personIn } = await import("../friends");
  const everyone = await all();
  return (username: string) => personIn(everyone, username);
}

/** Asks `to`, a friend who's playing something, whether `from` can listen along. */
export async function askToListen(from: string, to: string): Promise<ListenAsk> {
  const f = from.toLowerCase(), t = to.toLowerCase(), now = Date.now();
  if (f === t) throw new MusicProblem("That's you.", 400);
  const { friendsOfUser } = await import("../friends");
  if (!(await friendsOfUser(t)).includes(f)) throw new MusicProblem("You can only ask friends.", 403);
  const q = getQueue(t);
  if (!q?.playing || now - Date.parse(q.updatedAt) > PLAYING) throw new MusicProblem("They've stopped listening.", 409);
  const asks = live(now);
  const same = asks.filter((a) => a.from === f && a.to === t);
  const waiting = same.find((a) => a.answer === "waiting");
  if (waiting) return waiting;
  if (same.some((a) => a.answer === "no" && now - (a.answeredAt ?? 0) < AGAIN)) throw new MusicProblem("They said not now. Try again in a bit.", 429);
  const made: ListenAsk = { id: `l${randomBytes(9).toString("base64url")}`, from: f, to: t, at: now, answer: "waiting", partyId: null, answeredAt: null };
  g.kimonoListenAsks = [...asks.filter((a) => !(a.from === f && a.to === t)), made];
  return made;
}

/** The asks to `username` still waiting, and their own (with each answer), with names and faces. */
export async function listenAsksOf(username: string) {
  const u = username.toLowerCase();
  const asks = live(Date.now());
  const who = await people();
  const view = (a: ListenAsk, other: string) => ({ ...a, person: who(other) });
  return {
    incoming: asks.filter((a) => a.to === u && a.answer === "waiting").map((a) => view(a, a.from)),
    outgoing: asks.filter((a) => a.from === u).map((a) => view(a, a.to)),
  };
}

/** `to` answers (yes with the party they've started or asked them into), or the asker takes it back. */
export function answerListenAsk(username: string, id: string, answer: { yes?: boolean; partyId?: string | null; cancel?: boolean }) {
  const u = username.toLowerCase(), now = Date.now();
  const asks = live(now);
  if (answer.cancel) { g.kimonoListenAsks = asks.filter((a) => !(a.id === id && a.from === u)); return; }
  const ask = asks.find((a) => a.id === id && a.to === u && a.answer === "waiting");
  if (!ask) throw new MusicProblem("They stopped asking.", 404);
  if (answer.yes && !answer.partyId) throw new MusicProblem("Which party?", 400);
  g.kimonoListenAsks = asks.map((a) => (a.id === id ? { ...a, answer: answer.yes ? "yes" : "no", partyId: answer.yes ? answer.partyId! : null, answeredAt: now } : a));
}
