"use client";

import { useEffect, useState } from "react";
import { InkBlot, TINT } from "@kimono/ui";
import { JointSwitch } from "@/components/joint-switch";
import { LineIcon } from "@/components/line-icon";

type Link = { available: boolean; linked: false } | { available: true; linked: true; name: string; on: boolean };

const send = (method: string, path: string, body?: unknown) =>
  fetch(path, { method, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) })
    .then((r) => (r.ok ? r.json() : Promise.reject(r)));

/** Discord, linked to the account: your status shows what you play in Kimono, on any device or here. */
export function DiscordRows() {
  const [link, setLink] = useState<Link | null>(null);
  const [busy, setBusy] = useState(false);
  const label = <div className="label">Discord</div>;
  useEffect(() => {
    const load = () => send("GET", "/api/v1/discord").then(setLink, () => {});
    load();
    /* Back from Discord's sign-in in another tab. */
    addEventListener("focus", load);
    return () => removeEventListener("focus", load);
  }, []);
  const connect = () => {
    setBusy(true);
    send("POST", "/api/v1/discord/link").then(({ url }: { url: string }) => { location.href = url; }, () => setBusy(false));
  };
  if (link === null || !link.available) return null;
  if (!link.linked) return <>{label}<div className="k-list">
    <button className="k-list-row" type="button" disabled={busy} onClick={connect}>
      <InkBlot tint={TINT.secondary} seed="discord"><LineIcon name="music" /></InkBlot>
      <span className="k-list-text"><b>Link Discord</b><small>Your status shows what you play</small></span>
      <LineIcon name="out" />
    </button>
  </div></>;
  return <>{label}<div className="k-list">
    <div className="k-list-row">
      <InkBlot tint={TINT.secondary} seed="discord"><LineIcon name="music" /></InkBlot>
      <span className="k-list-text"><b>Show on Discord</b><small>As {link.name}</small></span>
      <JointSwitch name="discord" defaultChecked={link.on} label="Show on Discord"
        onChange={(on) => { void send("PUT", "/api/v1/discord", { on }).then(setLink, () => {}); }} />
    </div>
    <button className="k-list-row" type="button" disabled={busy}
      onClick={() => { setBusy(true); void send("DELETE", "/api/v1/discord").then(setLink, () => {}).finally(() => setBusy(false)); }}>
      <InkBlot tint={TINT.quiet} seed="unlink discord"><LineIcon name="user" /></InkBlot>
      <span className="k-list-text"><b>Unlink Discord</b></span>
    </button>
  </div></>;
}
