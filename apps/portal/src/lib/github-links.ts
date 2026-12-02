import "server-only";

import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { serialize, writeFileAtomic } from "./serial";
import { stateDir } from "./state";

/**
 * 繋 Whose GitHub is whose: a person says which GitHub account is theirs
 * (Settings → GitHub), and What's new then leads from their commits to their
 * profile. One GitHub account belongs to one person here; it is their word,
 * not GitHub's, so the first to say it keeps it until they let it go.
 */
const path = join(stateDir, "github-links.json");

/** A GitHub username as typed ("@Me", "github.com/me") made plain, or null when it can't be one. */
export function githubLogin(raw: string): string | null {
  const typed = raw.trim().replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "").replace(/^@/, "").replace(/\/+$/, "");
  return /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(typed) ? typed : null;
}

type Link = { username: string; login: string };

/** GitHub account (lowercase) → who here it belongs to, and the account as they typed it. */
async function links(): Promise<Record<string, Link>> {
  try {
    const parsed = JSON.parse(await readFile(path, "utf8")) as { links?: Record<string, Link> };
    return parsed.links && typeof parsed.links === "object" ? parsed.links : {};
  } catch {
    return {};
  }
}

/** GitHub account (lowercase) → Kimono username. */
export async function githubOwners(): Promise<Map<string, string>> {
  return new Map(Object.entries(await links()).map(([login, link]) => [login, link.username]));
}

/** The GitHub account this person has said is theirs. */
export async function githubOf(username: string): Promise<string | null> {
  const mine = username.toLowerCase();
  return Object.values(await links()).find((link) => link.username === mine)?.login ?? null;
}

/** Links (or, with nothing typed, unlinks) this person's GitHub. Says why when it can't. */
export async function linkGithub(username: string, raw: string): Promise<{ ok: true } | { ok: false; why: string }> {
  const mine = username.toLowerCase();
  const login = raw.trim() ? githubLogin(raw) : "";
  if (login === null) return { ok: false, why: "That isn\u2019t a GitHub username." };
  return serialize(path, async () => {
    const all = await links();
    const taken = login ? all[login.toLowerCase()] : undefined;
    if (taken && taken.username !== mine) return { ok: false as const, why: "Someone else here has linked that GitHub account." };
    const next = Object.fromEntries(Object.entries(all).filter(([, link]) => link.username !== mine));
    if (login) next[login.toLowerCase()] = { username: mine, login };
    await mkdir(stateDir, { recursive: true, mode: 0o700 });
    await writeFileAtomic(path, `${JSON.stringify({ links: next }, null, 2)}\n`, 0o600);
    return { ok: true as const };
  });
}
