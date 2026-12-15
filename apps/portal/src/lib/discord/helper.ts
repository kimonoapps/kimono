import "server-only";
import { Socket } from "node:net";
import type { Card } from "./card";
import { available, helperAddress, helperKey } from "./config";

/** The SDK client's state once it's signed in and connected. */
const READY = 3;

/** One line to the helper: its fields can't hold tabs or line breaks. */
const field = (s: string | number | null | undefined) => String(s ?? "").replace(/[\t\r\n]+/g, " ");

/**
 * The connection to Kimono's Discord helper (its protocol: infra/compose/server/discord-status/
 * discord_status.c), kept open and opened again when it drops. It remembers, per person, which
 * token the helper has, whether their client is ready and which card it shows, so each update only
 * sends what changed. `onReady` hears when someone's client is ready to show a card.
 */
export class Helper {
  private socket: Socket | null = null;
  private opening = false;
  private told = new Map<string, string>();
  private ready = new Set<string>();
  private shown = new Map<string, string>();
  /** When Discord last turned someone's client away: not tried again for a minute. */
  private refused = new Map<string, number>();
  onReady: (who: string) => void = () => {};

  private open() {
    if (this.socket || this.opening || !available()) return;
    this.opening = true;
    const [host, port] = helperAddress().split(":");
    const socket = new Socket();
    let held = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      held += chunk;
      for (let nl = held.indexOf("\n"); nl >= 0; nl = held.indexOf("\n")) {
        this.heard(held.slice(0, nl).split("\t"));
        held = held.slice(nl + 1);
      }
    });
    socket.on("error", () => {});
    socket.on("close", () => {
      if (this.socket === socket) this.socket = null;
      this.opening = false;
      /* A helper that restarted has no clients: everyone is told again. */
      this.told.clear(); this.ready.clear(); this.shown.clear();
    });
    socket.connect(Number(port) || 7480, host || "discord-status", () => {
      this.opening = false;
      this.socket = socket;
      socket.write(`key\t${field(helperKey())}\n`);
    });
  }

  private heard([what, who, a, b]: string[]) {
    if (!who) return;
    if (what === "status") {
      if (Number(a) === READY) { this.ready.add(who); this.shown.delete(who); this.onReady(who); }
      else {
        this.ready.delete(who);
        /* Disconnected with an error (a token Discord won't take): signed in again on a later update. */
        if (Number(a) === 0 && Number(b) !== 0) { this.told.delete(who); this.refused.set(who, Date.now()); }
      }
    } else if (what === "failed") console.error(`kimono: Discord status for ${who}: ${a}`);
  }

  private send(line: (string | number | null | undefined)[]) {
    this.open();
    if (!this.socket) return false;
    this.socket.write(`${line.map(field).join("\t")}\n`);
    return true;
  }

  /** Signs their client in with `access`, unless it already has it. True once it's ready to show a card. */
  signIn(who: string, access: string): boolean {
    if (this.told.get(who) !== access) {
      if (Date.now() - (this.refused.get(who) ?? 0) < 60_000) return false;
      if (this.send(["connect", who, access])) { this.told.set(who, access); this.ready.delete(who); }
      return false;
    }
    return this.ready.has(who);
  }

  /** Shows `card` on their status, or clears it for null; nothing is sent when it's what's shown already. */
  show(who: string, card: Card | null) {
    /* The clock is compared to five seconds: a player's reports drift a little. */
    const key = card ? JSON.stringify({ ...card, start: Math.round(card.start / 5000), end: Math.round(card.end / 5000) }) : "";
    if (this.shown.get(who) === key) return;
    const sent = card
      ? this.send(["show", who, card.shown === "details" ? card.type : `${card.type}/${card.shown === "heading" ? "name" : "state"}`, card.details, card.state, card.start, card.end, card.picture, card.pictureWords, card.heading, card.badge, card.badgeWords, ...card.buttons.flatMap((b) => [b.label, b.url])])
      : this.send(["clear", who]);
    if (sent) this.shown.set(who, key);
  }

  drop(who: string) { this.send(["drop", who]); this.forget(who); }
  forget(who: string) { this.told.delete(who); this.ready.delete(who); this.shown.delete(who); this.refused.delete(who); }
}

const g = globalThis as unknown as { kimonoDiscordHelper?: Helper };
/** One connection for the server, kept across development reloads. */
export const helper = () => (g.kimonoDiscordHelper ??= new Helper());
