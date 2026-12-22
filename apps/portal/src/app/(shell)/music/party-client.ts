"use client";

import { CLOSE, leadAfter, step } from "@/lib/music/keep-time";
import { clockOffset, type ClockSample } from "@/lib/watch/together";
import type { ChatLine, PartyView } from "@/lib/music/party";
import type { Person, Track } from "./api";

/*
 * 共 One player in a listen party: it listens to the party's changes, says
 * when it has each song ready, and keeps its audio on the shared timeline
 * (lib/music/keep-time.ts: loosely: it starts together, and only
 * someone well out of place jumps). It knows nothing of React; the player
 * (./player.tsx) holds one while you're in a party and draws what it says.
 */

export type PartyEvents = {
  view(view: PartyView): void;
  chat(lines: ChatLine[], fresh: boolean): void;
  react(username: string, emoji: string): void;
  people(people: Person[]): void;
  ended(): void;
  problem(text: string): void;
};

const streamOf = (t: Track) => `/api/v1/music/stream?key=${encodeURIComponent(t.key)}`;

/** This tab's name in parties: each tab is a player of its own. */
export function clientId() {
  try {
    const known = sessionStorage.getItem("km-client");
    if (known) return known;
    const made = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
    sessionStorage.setItem("km-client", made);
    return made;
  } catch { return crypto.randomUUID().replace(/-/g, "").slice(0, 20); }
}

export class PartyPlayer {
  view: PartyView | null = null;
  private source: EventSource | null = null;
  private offset = 0;
  private loadedKey: string | null = null;
  private reportedKey: string | null = null;
  /** The party moved (a seek, a new song), and this player hasn't followed yet. */
  private moved = true;
  /** When it last jumped (this tab's clock), how far ahead jumps aim, and whether the last one's landing is still to be measured. */
  private jumped = -Infinity;
  private lead = 0;
  private landing = false;
  private retries = 0;
  /** What the audio was given to play, and the next song, fetched whole before its turn so it starts with no wait. */
  private playing: { key: string; url: string } | null = null;
  private ahead: { key: string; url: string | null } | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  /** The browser won't start sound until you press something: play here starts it, rather than pausing everyone. */
  blocked = false;
  private startTimer: ReturnType<typeof setTimeout> | null = null;
  private driftTimer: ReturnType<typeof setInterval> | null = null;
  private stopped = false;

  constructor(readonly id: string, readonly client: string, private audio: HTMLAudioElement, private on: PartyEvents) {}

  /** The server's time now, by this tab's clock and the measured offset. */
  serverNow() { return Date.now() + this.offset; }

  async start() {
    await this.measureClock();
    if (this.stopped) return;
    this.source = new EventSource(`/api/v1/music/party/${encodeURIComponent(this.id)}?client=${this.client}`);
    this.source.addEventListener("state", (e) => this.apply(JSON.parse((e as MessageEvent).data) as PartyView));
    let first = true;
    this.source.addEventListener("chat", (e) => { this.on.chat((JSON.parse((e as MessageEvent).data) as { lines: ChatLine[] }).lines, !first); first = false; });
    this.source.addEventListener("react", (e) => { const r = JSON.parse((e as MessageEvent).data) as { username: string; emoji: string }; this.on.react(r.username, r.emoji); });
    this.source.addEventListener("ended", () => { this.stop(); this.on.ended(); });
    this.source.addEventListener("ping", (e) => { const now = (JSON.parse((e as MessageEvent).data) as { now: number }).now; if (Math.abs(now - this.serverNow()) > 1500) void this.measureClock(); });
    this.audio.addEventListener("canplay", this.onCanPlay);
    this.audio.addEventListener("error", this.onError);
    document.addEventListener("visibilitychange", this.onSeen);
    this.driftTimer = setInterval(() => this.keepTime(), 1000);
    fetch(`/api/v1/music/party/${encodeURIComponent(this.id)}`).then((r) => r.json()).then((b: { people?: Person[] }) => { if (b.people) this.on.people(b.people); }).catch(() => null);
  }

  stop() {
    this.stopped = true;
    this.source?.close();
    this.audio.removeEventListener("canplay", this.onCanPlay);
    this.audio.removeEventListener("error", this.onError);
    document.removeEventListener("visibilitychange", this.onSeen);
    if (this.ahead?.url) URL.revokeObjectURL(this.ahead.url);
    this.ahead = null;
    /* The song plays on after the party; its copy goes when another takes its place. */
    const { url } = this.playing ?? {};
    if (url?.startsWith("blob:")) this.audio.addEventListener("emptied", () => URL.revokeObjectURL(url), { once: true });
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.startTimer) clearTimeout(this.startTimer);
    if (this.driftTimer) clearInterval(this.driftTimer);
  }

  /** NTP-style: a few round trips to the server's clock, the steadiest kept. */
  private async measureClock() {
    const samples: ClockSample[] = [];
    for (let i = 0; i < 4; i++) {
      const sent = Date.now();
      const r = await fetch("/api/v1/music/clock", { cache: "no-store" }).then((x) => x.json() as Promise<{ now: number }>).catch(() => null);
      if (r) samples.push({ sent, received: Date.now(), server: r.now });
    }
    const got = clockOffset(samples);
    if (got) this.offset = got.offset;
  }

  async send(body: Record<string, unknown>): Promise<boolean> {
    const res = await fetch(`/api/v1/music/party/${encodeURIComponent(this.id)}`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ client: this.client, seq: this.view?.seq ?? 0, ...body }),
    }).catch(() => null);
    if (!res) { this.on.problem("The party didn't hear that."); return false; }
    const answer = await res.json().catch(() => null) as { state?: PartyView; error?: string; reason?: string } | null;
    if (answer?.state && !this.stopped) this.apply(answer.state);
    if (res.status === 409 && answer?.reason === "stale") return false;
    if (!res.ok && answer?.error) this.on.problem(answer.error);
    return res.ok;
  }

  private report(state: "loading" | "ready", key: string) {
    /* Ready comes with how long the audio really is: the party moves on when it ends, not when its listing says. */
    const { duration } = this.audio;
    void this.send({ type: "status", state, key, ...(state === "ready" && Number.isFinite(duration) ? { duration } : {}) });
  }

  private onCanPlay = () => {
    const song = this.song();
    if (song && this.loadedKey === song.key && this.reportedKey !== song.key) { this.reportedKey = song.key; this.retries = 0; this.report("ready", song.key); }
  };

  /* A song that stops arriving gets another go, twice, before it's left silent. */
  private onError = () => {
    if (this.stopped || !this.loadedKey || this.retries >= 2) return;
    const key = this.loadedKey;
    this.retries += 1;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => { const song = this.song(); if (!this.stopped && song && song.key === key) this.load(song); }, 1500 * this.retries);
  };

  /* Back in front after a while away (a tab put to sleep, a laptop closed): the clock and the party as they are now, rather than when the line comes back. */
  private onSeen = () => {
    if (document.hidden || this.stopped) return;
    void this.measureClock().then(() => fetch(`/api/v1/music/party/${encodeURIComponent(this.id)}`)).then((r) => r.ok ? r.json() as Promise<{ state?: PartyView }> : null)
      .then((b) => { if (b?.state) this.apply(b.state); }).catch(() => null);
  };

  /* In a song's last stretch the next one is fetched whole. */
  private fetchAhead() {
    const next = this.view?.tracks[this.view.index + 1];
    if (!next || this.ahead?.key === next.key || this.playing?.key === next.key) return;
    if (this.ahead?.url) URL.revokeObjectURL(this.ahead.url);
    const mine: { key: string; url: string | null } = this.ahead = { key: next.key, url: null };
    fetch(streamOf(next)).then((r) => (r.ok ? r.blob() : null)).then((copy) => { if (copy && this.ahead === mine && !this.stopped) mine.url = URL.createObjectURL(copy); }).catch(() => null);
  }

  private load(song: Track) {
    this.jumped = -Infinity;
    this.landing = false;
    const was = this.playing?.url;
    /* The copy fetched ahead, once: a song that has to be tried again is asked of the server. */
    const copy = this.ahead?.key === song.key ? this.ahead.url : null;
    if (copy) this.ahead = null;
    this.playing = { key: song.key, url: copy ?? streamOf(song) };
    this.audio.src = this.playing.url;
    if (was?.startsWith("blob:")) URL.revokeObjectURL(was);
    this.audio.preload = "auto";
    this.audio.load();
  }

  private play() {
    this.audio.play().then(() => { this.blocked = false; }, (error: unknown) => {
      /* Pausing or loading another song also turns a play down: only the browser wanting a press is worth saying, once. */
      if (this.stopped || !(error instanceof DOMException) || error.name !== "NotAllowedError" || this.blocked) return;
      this.blocked = true;
      this.on.problem("Press play to hear the party.");
    });
  }

  /** Play pressed while the browser was holding the sound back. */
  unblock() { this.blocked = false; this.keepTime(); }

  song(): Track | null { return this.view ? this.view.tracks[this.view.index] ?? null : null; }

  /** A newer state from the party: the right song, at the right place, playing or not. */
  apply(view: PartyView) {
    /* A reply that arrives after leaving (to the "leave" itself, say) mustn't bring the party back. */
    if (this.stopped) return;
    if (this.view && view.seq < this.view.seq) return;
    const was = this.view;
    this.view = view;
    /* A jump to follow it is wanted at once. */
    if (!was || was.position !== view.position || was.at !== view.at) this.moved = true;
    this.on.view(view);
    const song = this.song();
    if (!song) { this.audio.pause(); return; }
    if (this.loadedKey !== song.key) {
      this.loadedKey = song.key;
      this.reportedKey = null;
      this.retries = 0;
      /* Already on this song (you started the party from it): it plays straight on. */
      if (this.audio.getAttribute("src") === streamOf(song) && !this.audio.error) { this.playing = { key: song.key, url: streamOf(song) }; this.jumped = -Infinity; this.landing = false; }
      else this.load(song);
      if (this.audio.readyState >= 3) this.onCanPlay(); else this.report("loading", song.key);
    }
    this.keepTime();
  }

  /** Where the party says the song is now, in seconds (negative: it starts in that long). */
  private expected() {
    const v = this.view!;
    return v.playing ? v.position + (this.serverNow() - v.at) / 1000 : v.position;
  }

  private keepTime() {
    const v = this.view;
    if (!v || this.stopped || !this.song()) return;
    if (this.startTimer) { clearTimeout(this.startTimer); this.startTimer = null; }
    if (v.waiting || !v.playing) {
      if (!this.audio.paused) this.audio.pause();
      if (!v.waiting && this.audio.readyState >= 1 && Math.abs(this.audio.currentTime - v.position) > 0.5) this.audio.currentTime = v.position;
      return;
    }
    const want = this.expected();
    if (want < 0) {
      /* It starts a moment from now, for everyone at once. */
      if (!this.audio.paused) this.audio.pause();
      if (this.audio.readyState >= 1 && Math.abs(this.audio.currentTime - v.position) > 0.05) this.audio.currentTime = v.position;
      this.startTimer = setTimeout(() => {
        /* A tab in the background runs its timers late: it comes in where the party is, not behind it and hurrying. */
        const late = this.expected();
        if (late - v.position > CLOSE && this.audio.readyState >= 1) this.audio.currentTime = late;
        this.play();
      }, -want * 1000);
      return;
    }
    if (this.audio.readyState < 1) return;
    if (this.audio.duration - want < 40) this.fetchAhead();
    const busy = this.audio.seeking || this.audio.readyState < 3;
    const at = this.audio.currentTime;
    /* The last jump is being heard: how late it landed is how far ahead the next one aims. */
    if (this.landing && !busy && !this.audio.paused) { this.landing = false; this.lead = leadAfter(this.lead, at - want); }
    const next = step({ want, at, length: this.audio.duration, ended: this.audio.ended, busy, paused: this.audio.paused, moved: this.moved, sinceJump: performance.now() - this.jumped, lead: this.lead });
    if (next.rest) return;
    if (next.seek !== null || !busy) this.moved = false;
    if (next.seek !== null) { this.audio.currentTime = next.seek; this.jumped = performance.now(); this.landing = true; }
    if (this.audio.paused) this.play();
  }
}
