import "server-only";

import written from "./changelog.json";
import { changeAreas, upkeep, upkeepTypes, type ChangeArea } from "./changelog-areas";
import { listAccounts } from "./directory";
import { portalOrigin } from "./account";
import { peopleNamed } from "./people";

/**
 * 記 What changed in each Kimono, from 0.40.0 on: the names of the commits in
 * every release, filed by area (changelog-areas) and who wrote each.
 * scripts/changelog.mjs writes changelog.json from the repository's history,
 * and the release workflow runs it before the image is built. Read a few
 * releases at a time: the list only ever grows.
 */
type Written = { version: string; title?: string; date: string; phone?: boolean; watchApp?: boolean; changes: { text: string; author: string; email?: string; github?: string; kimono?: string }[] };

/**
 * Who wrote a change: someone here (the commit's email is their account's, or
 * their GitHub profile links to their profile on this Kimono), their profile
 * on another Kimono, or a name, with their GitHub when it's known.
 */
export type ChangeAuthor = { name: string; github?: string; profile?: string; person?: { username: string; name: string; picture: string | null } };
/** What's new, or what's fixed: a release says them apart. */
export type ChangeKind = "new" | "fixes";
/** A change as it reads: what it's about, then the rest of the sentence. */
export type Change = { title: string; body: string; fix: boolean; by: number };
/**
 * A release: whether it came with a new phone app or a new Kimono Watch, the
 * areas it touched (all of them, whichever tab is open) and how much changed,
 * then its changes: what's new, then what's fixed, the ones in one area together.
 */
export type ChangelogRelease = {
  version: string; title: string | null; date: string;
  phone: boolean; watchApp: boolean;
  areas: string[]; count: number; fixes: number;
  groups: { kind: ChangeKind; area: string; changes: Change[] }[];
};
/** `authors` is everyone on this page once; a change points at its author by place. */
export type ChangelogPage = { releases: ChangelogRelease[]; authors: ChangeAuthor[]; next: number | null };

const perPage = 6;
const day = new Intl.DateTimeFormat("en", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const byScope = new Map(changeAreas.flatMap((area) => area.scopes.map((scope) => [scope, area.id] as const)));

/**
 * A commit's name, filed and read: "feat(ai): temporary chats" is Kimono AI's;
 * a title from before scopes ("Watch together: a pill sits…") is filed by the
 * area it opens with. What it's about is its lead, or its first clause.
 */
function shape(raw: string): { area: string; title: string; body: string; fix: boolean } {
  let text = raw.trim(), area = "kimono", fix = false;
  const prefix = /^([a-z]+)(?:\(([^)]+)\))?!?:\s*/i.exec(text);
  if (prefix && /^(feat|fix|perf|refactor|style|docs|test|build|ci|chore|revert)$/i.test(prefix[1])) {
    text = text.slice(prefix[0].length);
    fix = /^fix$/i.test(prefix[1]);
    area = upkeepTypes.includes(prefix[1].toLowerCase()) ? upkeep.id : byScope.get(prefix[2]?.trim().toLowerCase() ?? "") ?? "kimono";
  } else {
    const opening = text.toLowerCase();
    area = changeAreas.find((one) => one.id !== "kimono" && [one.name.toLowerCase(), ...one.scopes].some((word) => opening.startsWith(word) && !/[a-z]/.test(opening.charAt(word.length))))?.id ?? "kimono";
  }
  const colon = text.indexOf(": ");
  let title = text, body = "";
  if (colon > 0 && colon <= 40 && !/[.;]/.test(text.slice(0, colon))) [title, body] = [text.slice(0, colon), text.slice(colon + 2)];
  else {
    const end = text.slice(24).search(/(: |; |\. )/);
    if (end >= 0 && end + 24 <= 110) [title, body] = [text.slice(0, end + 24), text.slice(end + 26)];
  }
  return { area, title: upper(title.trim()), body: upper(body.trim()), fix };
}

/* Read and filed once: the file is part of the build. */
const order = [...changeAreas.map((area) => area.id), upkeep.id];
const releases = (written as Written[]).map((release) => {
  const changes = release.changes.map((change) => ({ ...change, ...shape(change.text) }));
  const seen = changes.filter((change) => change.area !== upkeep.id);
  return {
    ...release, changes,
    /* What a release is, said once: counted over everything people can see in it. */
    summary: { areas: order.filter((id) => seen.some((change) => change.area === id)), count: seen.length, fixes: seen.filter((change) => change.fix).length },
  };
});

/** The newest release's version: what Home says is new. */
export const newestRelease = (): string | null => releases[0]?.version ?? null;

/** A release's title, when it was given one. */
export const releaseTitle = (version: string | null): string | null => releases.find((one) => one.version === version)?.title ?? null;

/**
 * What a phone's update prompt says came with a version: a few of that
 * release's changes (the newest release's when that version has none of its
 * own), the phone's first, what's new before what's fixed. `more` is how many
 * it left out.
 */
export function releaseNotes(version: string | null, limit = 6, phoneFirst = true): { changes: string[]; more: number } {
  const release = releases.find((one) => one.version === version) ?? releases[0];
  if (!release) return { changes: [], more: 0 };
  const seen = release.changes.filter((change) => change.area !== upkeep.id);
  const rank = (change: (typeof seen)[number]) => (phoneFirst && change.area === "phone" ? 0 : 2) + Number(change.fix);
  const titles = [...new Set([...seen].sort((a, b) => rank(a) - rank(b)).map((change) => change.title))];
  return { changes: titles.slice(0, limit), more: Math.max(0, titles.length - limit) };
}

/** The areas that have a change in any release, in tab order. */
export function changelogAreas(): ChangeArea[] {
  const used = new Set(releases.flatMap((release) => release.changes.map((change) => change.area)));
  return changeAreas.filter((area) => used.has(area.id));
}

/**
 * Releases newest first, `perPage` of them starting at `from`; `next` is where
 * the following page starts. With `area`, only that area's changes, and only
 * the releases that have any.
 */
export async function changelogPage(from = 0, area?: string): Promise<ChangelogPage> {
  const start = Number.isInteger(from) && from > 0 ? from : 0;
  const within = area ? releases.map((release) => ({ ...release, changes: release.changes.filter((change) => change.area === area) })).filter((release) => release.changes.length) : releases;
  const authors: ChangeAuthor[] = [], emails: (string | undefined)[] = [], places = new Map<string, number>();
  const page = within.slice(start, start + perPage).map((release) => {
    const at = new Date(`${release.date}T00:00:00Z`);
    const groups = new Map<string, Change[]>();
    for (const change of release.changes) {
      const key = change.email ?? (change.github ? `@${change.github.toLowerCase()}` : change.author);
      if (!places.has(key)) {
        places.set(key, authors.push({ name: change.author, github: change.github, ...(change.kimono ? { profile: change.kimono } : {}) }) - 1);
        emails.push(change.email);
      }
      const group = `${change.fix ? "fixes" : "new"}:${change.area}`;
      groups.set(group, [...groups.get(group) ?? [], { title: change.title, body: change.body, fix: change.fix, by: places.get(key)! }]);
    }
    return {
      version: release.version, title: release.title ?? null,
      phone: Boolean(release.phone), watchApp: Boolean(release.watchApp),
      ...release.summary,
      date: Number.isNaN(at.getTime()) ? "" : day.format(at),
      /* What's new, then what's fixed; within each, area by area, in the order it was written. */
      groups: (["new", "fixes"] as const).flatMap((kind) => order.filter((id) => groups.has(`${kind}:${id}`)).map((id) => ({ kind, area: id, changes: groups.get(`${kind}:${id}`)! }))),
    };
  });

  /* The authors who are people here: a commit written under an account's
     email is that person's; failing that, their GitHub profile's link to a
     profile on this Kimono. The email itself stays on the server. */
  const byEmail = emails.some(Boolean) ? new Map((await listAccounts()).filter((account) => account.email).map((account) => [account.email.toLowerCase(), account.username])) : new Map<string, string>();
  /* This Kimono's address with or without www is the same place: a profile linked either way is someone here. */
  const bare = (url: string) => url.replace(/^(https?:\/\/)www\./i, "$1");
  const here = bare(`${portalOrigin()}/p/`);
  const whose = authors.map((author, place) => byEmail.get(emails[place] ?? "") ?? (author.profile && bare(author.profile).startsWith(here) ? decodeURIComponent(bare(author.profile).slice(here.length)) : undefined));
  const usernames = whose.flatMap((username) => username ?? []);
  const people = usernames.length ? await peopleNamed(usernames).catch(() => []) : [];
  authors.forEach((author, place) => {
    const person = people.find((one) => one.username === whose[place]);
    if (person) author.person = { username: person.username, name: person.name, picture: person.picture };
  });
  return { releases: page, authors, next: start + perPage < within.length ? start + perPage : null };
}
