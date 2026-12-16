import "server-only";

import { friendsDb } from "./friends";
import { developerOf, setDeveloper } from "./friends/model";

/*
 * Developer mode: one switch per account, in Settings, that shows the technical
 * side of every app at once. Off, Kimono speaks plainly (Kimono AI shows its
 * thought process the way Claude does); on, it also shows the machinery (each
 * tool call with what it was given and what came back, and whatever else is put
 * behind it later). Kept with the account, so the phone and the web agree.
 */
export function developerMode(username: string): boolean {
  try { return developerOf(friendsDb(), username); } catch { return false; }
}

export function setDeveloperMode(username: string, on: boolean) {
  setDeveloper(friendsDb(), username, on);
}
