import "server-only";

import written from "./changelog.json";

/**
 * 記 What changed in each Kimono, from 0.40.0 on: the names of the commits in
 * every release. scripts/changelog.mjs writes changelog.json from the
 * repository's history, and the release workflow runs it before the image is
 * built. Read a few releases at a time: the list only ever grows.
 */
export type ChangelogRelease = { version: string; date: string; changes: string[] };
export type ChangelogPage = { releases: ChangelogRelease[]; next: number | null };

const releases = written as ChangelogRelease[];
const perPage = 6;
const day = new Intl.DateTimeFormat("en", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Releases newest first, `perPage` of them starting at `from`; `next` is where the following page starts. */
export function changelogPage(from = 0): ChangelogPage {
  const start = Number.isInteger(from) && from > 0 ? from : 0;
  const page = releases.slice(start, start + perPage).map((release) => {
    const at = new Date(`${release.date}T00:00:00Z`);
    return { ...release, date: Number.isNaN(at.getTime()) ? "" : day.format(at) };
  });
  return { releases: page, next: start + perPage < releases.length ? start + perPage : null };
}
