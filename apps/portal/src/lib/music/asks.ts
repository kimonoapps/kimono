import "server-only";
/**
 * Asking to listen along, as Watch together asks to join (lib/watch/friends-live.ts): a friend asks
 * someone who's playing music (the Ask to join on their Discord status), they're asked "Sami wants to
 * listen along", and a yes lets them into a listen party: the one they're in, or one they start from
 * what they play. The server does the letting in, so a yes always means the asker can join.
 *
 * A listen party is the only thing that's listening together: a playlist shared with you is made
 * together, not heard together, and has nothing to do with this.
 *
 * Kept in memory: an ask waits two minutes for an answer, and an answer a minute for the asker.
 */
import { randomBytes } from "node:crypto";
import { getQueue } from "./index";
import { MusicProblem } from "./model";
import { mayJoin } from "./party";
import { inviteInto, partyWith } from "./party-live";
import { sees } from "./social";

export type ListenAsk = { id: string; from: string; to: string; at: number; answer: "waiting" | "yes" | "no"; partyId: string | null; answeredAt: number | null };

/** Unanswered this long, it's let go; an answer stays this long for the asker to pick up; after a no, not again for this long. */
const WAIT = 2 * 60_000, KEEP = 60_000, AGAIN = 30_000;
/** Music's players save the queue every fifteen seconds while a song plays. */
const PLAYING = 60_000;

const g = globalThis as unknown as { kimonoListenAsks?: ListenAsk[] };
const live = (now: number) => (g.kimonoListenAsks = (g.kimonoListenAsks ?? []).filter((a) => (a.answer === "waiting" ? now - a.at < WAIT : now - (a.answeredAt ?? a.at) < KEEP)));
const keep = (asks: ListenAsk[]) => { g.kimonoListenAsks = asks; };
const lower = (u: string) => u.trim().toLowerCase();

async function people() {
  const { people: all, personIn } = await import("../friends");
  const everyone = await all();
  return (username: string) => personIn(everyone, username);
}

/**
 * Asks `to`, a friend, whether `from` can listen along. When `to` is already in a party `from` may
 * join, it's a yes at once. A friend who keeps what they play to themselves can be asked too, but
 * they're only ever asked: nothing here says whether they're playing or in a party until they answer.
 */
export async function askToListen(from: string, to: string): Promise<ListenAsk> {
  const f = lower(from), t = lower(to), now = Date.now();
  if (f === t) throw new MusicProblem("That's you.", 400);
  const { friendsOfUser } = await import("../friends");
  if (!friendsOfUser(t).includes(f)) throw new MusicProblem("You can only ask friends.", 403);
  const shown = await sees(f, t, "playing");
  const party = partyWith(t, now);
  const q = getQueue(t);
  if (shown && !party && (!q?.playing || now - Date.parse(q.updatedAt) > PLAYING)) throw new MusicProblem("They've stopped listening.", 409);
  const asks = live(now);
  const same = asks.filter((a) => a.from === f && a.to === t);
  const made = (answer: ListenAsk["answer"], partyId: string | null): ListenAsk =>
    ({ id: `l${randomBytes(9).toString("base64url")}`, from: f, to: t, at: now, answer, partyId, answeredAt: answer === "waiting" ? null : now });
  /* Their party's open to friends (or they've asked you already): straight in. */
  if (shown && party && mayJoin(party, f, friendsOfUser(party.host))) {
    const ask = made("yes", party.id);
    keep([...asks.filter((a) => !(a.from === f && a.to === t)), ask]);
    return ask;
  }
  const waiting = same.find((a) => a.answer === "waiting");
  if (waiting) return waiting;
  if (same.some((a) => a.answer === "no" && now - (a.answeredAt ?? 0) < AGAIN)) throw new MusicProblem("They said not now. Try again in a bit.", 429);
  const ask = made("waiting", null);
  keep([...asks.filter((a) => !(a.from === f && a.to === t)), ask]);
  return ask;
}

/** The asks to `username` still waiting, and their own (with each answer), with names and faces. */
export async function listenAsksOf(username: string) {
  const u = lower(username);
  const asks = live(Date.now());
  const who = await people();
  const view = (a: ListenAsk, other: string) => ({ ...a, person: who(other) });
  return {
    incoming: asks.filter((a) => a.to === u && a.answer === "waiting").map((a) => view(a, a.from)),
    outgoing: asks.filter((a) => a.from === u).map((a) => view(a, a.to)),
  };
}

/**
 * `to` answers: no, or yes with the party to let them into (one `to` hosts or is in; they're asked into
 * it here, so the asker's join can't be turned away). Or the asker takes it back with `cancel`.
 */
export function answerListenAsk(username: string, id: string, answer: { yes?: boolean; partyId?: string | null; cancel?: boolean }) {
  const u = lower(username), now = Date.now();
  const asks = live(now);
  if (answer.cancel) { keep(asks.filter((a) => !(a.id === id && a.from === u))); return; }
  const ask = asks.find((a) => a.id === id && a.to === u && a.answer === "waiting");
  if (!ask) throw new MusicProblem("They stopped asking.", 404);
  if (answer.yes && (!answer.partyId || !inviteInto(answer.partyId, u, [ask.from]))) throw new MusicProblem("That party has ended.", 409);
  keep(asks.map((a) => (a.id === id ? { ...a, answer: answer.yes ? "yes" : "no", partyId: answer.yes ? answer.partyId! : null, answeredAt: now } : a)));
}
