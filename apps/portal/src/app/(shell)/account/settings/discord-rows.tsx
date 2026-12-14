"use client";

import { useEffect, useState } from "react";
import { InkBlot, TINT } from "@kimono/ui";
import { Crossing } from "@/components/crossing";
import { DiscordMark } from "@/components/discord-mark";
import { LineIcon } from "@/components/line-icon";
import { Portrait } from "@/components/portrait";

type Link = { available: boolean; linked: false } | { available: true; linked: true; name: string; avatar: string | null; music: boolean; watch: boolean; books: boolean };

const send = (method: string, path: string, body?: unknown) =>
  fetch(path, { method, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) })
    .then((r) => (r.ok ? r.json() : Promise.reject(r)));

/** Discord, linked to the account: who you're linked as, and the way to what it shows (in Who sees what). */
export function DiscordRows() {
  const [link, setLink] = useState<Link | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const load = () => send("GET", "/api/v1/discord").then(setLink, () => {});
    load();
    send("GET", "/api/v1/me").then((m: { username?: string }) => setMe(m.username ?? null), () => {});
    /* Back from Discord's sign-in in another tab. */
    addEventListener("focus", load);
    return () => removeEventListener("focus", load);
  }, []);
  const connect = () => {
    setBusy(true);
    send("POST", "/api/v1/discord/link").then(({ url }: { url: string }) => { location.href = url; }, () => setBusy(false));
  };
  if (link === null || !link.available) return null;
  const label = <div className="label">Discord</div>;
  if (!link.linked) return <>{label}<div className="k-list">
    <button className="k-list-row" type="button" disabled={busy} onClick={connect}>
      <InkBlot tint={TINT.secondary} seed="discord"><DiscordMark /></InkBlot>
      <span className="k-list-text"><b>Link Discord</b><small>Your status shows what you play</small></span>
      <LineIcon name="out" />
    </button>
  </div></>;
  const parts = [link.music ? "music" : "", link.watch ? "what you watch" : "", link.books ? "what you read" : ""].filter(Boolean);
  const shows = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0] ?? "";
  return <>{label}<div className="k-list">
    <div className="k-list-row">
      <Portrait name={link.name} picture={link.avatar} size={40} />
      <span className="k-list-text"><b>{link.name}</b><small>{shows ? `Shows your ${shows}` : "Shows nothing right now"}</small></span>
    </div>
    <Crossing kind="kakejiku" className="k-list-row" href={me ? `/account/people/${encodeURIComponent(me)}?sheet=privacy` : "/account"}>
      <InkBlot tint={TINT.secondary} seed="discord shows"><LineIcon name="eye" /></InkBlot>
      <span className="k-list-text"><b>Choose what shows</b><small>In Who sees what</small></span>
      <LineIcon name="out" />
    </Crossing>
    <button className="k-list-row" type="button" disabled={busy}
      onClick={() => { setBusy(true); void send("DELETE", "/api/v1/discord").then(setLink, () => {}).finally(() => setBusy(false)); }}>
      <InkBlot tint={TINT.quiet} seed="unlink discord"><LineIcon name="user" /></InkBlot>
      <span className="k-list-text"><b>Unlink Discord</b></span>
    </button>
  </div></>;
}
