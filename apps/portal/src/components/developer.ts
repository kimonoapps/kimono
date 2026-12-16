"use client";

import { useSyncExternalStore } from "react";

/*
 * Developer mode on the page (lib/developer.ts keeps it with the account): read
 * once, and told at once when Settings flips it, so a chat opened after shows
 * the change without a reload.
 */
const store = { on: false, loaded: false, listeners: new Set<() => void>() };
const tell = () => store.listeners.forEach((listener) => listener());

export function useDeveloper(): boolean {
  return useSyncExternalStore((listener) => {
    store.listeners.add(listener);
    if (!store.loaded) {
      store.loaded = true;
      fetch("/api/v1/me/developer").then((r) => r.ok ? r.json() : { on: false }).then((body: { on?: boolean }) => { store.on = body.on === true; tell(); }, () => { /* not signed in, or not reachable: off */ });
    }
    return () => { store.listeners.delete(listener); };
  }, () => store.on, () => false);
}

/** Turns it on or off for the account; the page follows straight away, and goes back if it couldn't be saved. */
export async function setDeveloper(on: boolean): Promise<void> {
  const was = store.on;
  store.on = on; store.loaded = true; tell();
  const response = await fetch("/api/v1/me/developer", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ on }) }).catch(() => null);
  if (!response?.ok) { store.on = was; tell(); throw new Error("Developer mode couldn't be changed."); }
}
