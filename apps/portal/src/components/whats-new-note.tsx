"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Crossing } from "@/components/crossing";

/*
 * 新 A new version, said once on Home: a line under the greeting that leads to
 * What's new, there until this browser has opened it for that version.
 */
const KEY = "kimono.whats-new";
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => { listeners.delete(listener); window.removeEventListener("storage", listener); };
};
const seen = () => { try { return window.localStorage.getItem(KEY); } catch { return null; } };
function markSeen(version: string) {
  try { window.localStorage.setItem(KEY, version); } catch { /* private windows keep nothing: the line stays */ }
  listeners.forEach((listener) => listener());
}

export function WhatsNewNote({ version, title, changes, more }: { version: string | null; title: string | null; changes: string[]; more: number }) {
  /* Nothing from the server: only this browser knows what it has seen. */
  const last = useSyncExternalStore(subscribe, seen, () => version);
  if (!version || last === version) return null;
  return <div className="home-new-row">
    <Crossing kind="kakejiku" className="home-new" href="/account/settings/changelog" onClick={() => markSeen(version)}>
      <span className="home-new-dot" aria-hidden="true" />
      <span><b>Kimono {version}{title ? `: ${title}` : ""}</b> · See what’s new</span>
      <i aria-hidden="true" />
    </Crossing>
    <button type="button" className="home-new-close" aria-label="Dismiss" onClick={() => markSeen(version)}>×</button>
    {changes.length ? <ul className="home-new-changes">
      {changes.map((change) => <li key={change}>{change}</li>)}
      {more ? <li className="home-new-more">and {more} more</li> : null}
    </ul> : null}
  </div>;
}

/** On What's new itself: this version has been seen. */
export function WhatsNewSeen({ version }: { version: string | null }) {
  useEffect(() => { if (version) markSeen(version); }, [version]);
  return null;
}
