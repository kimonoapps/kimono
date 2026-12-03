import "server-only";

import written from "./changelog.json";
import { listAccounts } from "./directory";
import { githubOwners } from "./github-links";
import { peopleNamed } from "./people";

/**
 * 記 What changed in each Kimono, from 0.40.0 on: the names of the commits in
 * every release and who wrote each. scripts/changelog.mjs writes
 * changelog.json from the repository's history, and the release workflow runs
 * it before the image is built. Read a few releases at a time: the list only
 * ever grows.
 */
type Written = { version: string; date: string; changes: { text: string; author: string; email?: string; github?: string }[] };

/** Who wrote a change: someone here (the commit's email is their account's, or their GitHub is linked), or a name, with their GitHub when it's known. */
export type ChangeAuthor = { name: string; github?: string; person?: { username: string; name: string; picture: string | null } };
export type ChangelogRelease = { version: string; date: string; changes: { text: string; by: number }[] };
/** `authors` is everyone on this page once; a change points at its author by place. */
export type ChangelogPage = { releases: ChangelogRelease[]; authors: ChangeAuthor[]; next: number | null };

const releases = written as Written[];
const perPage = 6;
const day = new Intl.DateTimeFormat("en", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Releases newest first, `perPage` of them starting at `from`; `next` is where the following page starts. */
export async function changelogPage(from = 0): Promise<ChangelogPage> {
  const start = Number.isInteger(from) && from > 0 ? from : 0;
  const authors: ChangeAuthor[] = [], emails: (string | undefined)[] = [], places = new Map<string, number>();
  const page = releases.slice(start, start + perPage).map((release) => {
    const at = new Date(`${release.date}T00:00:00Z`);
    return {
      version: release.version,
      date: Number.isNaN(at.getTime()) ? "" : day.format(at),
      changes: release.changes.map((change) => {
        const key = change.email ?? (change.github ? `@${change.github.toLowerCase()}` : change.author);
        if (!places.has(key)) {
          places.set(key, authors.push({ name: change.author, github: change.github }) - 1);
          emails.push(change.email);
        }
        return { text: change.text, by: places.get(key)! };
      }),
    };
  });

  /* The authors who are people here: a commit written under an account's email
     is that person's; failing that, a GitHub account linked in Settings. The
     email itself stays on the server. */
  const byEmail = emails.some(Boolean) ? new Map((await listAccounts()).filter((account) => account.email).map((account) => [account.email.toLowerCase(), account.username])) : new Map<string, string>();
  const owners = authors.some((author) => author.github) ? await githubOwners().catch(() => new Map<string, string>()) : new Map<string, string>();
  const whose = authors.map((author, place) => byEmail.get(emails[place] ?? "") ?? owners.get(author.github?.toLowerCase() ?? ""));
  const usernames = whose.flatMap((username) => username ?? []);
  const here = usernames.length ? await peopleNamed(usernames).catch(() => []) : [];
  authors.forEach((author, place) => {
    const person = here.find((one) => one.username === whose[place]);
    if (person) author.person = { username: person.username, name: person.name, picture: person.picture };
  });
  return { releases: page, authors, next: start + perPage < releases.length ? start + perPage : null };
}
