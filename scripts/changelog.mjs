#!/usr/bin/env node
/* Writes the Portal's changelog (Settings → What's new) from the repository's
   own history: for every release from 0.40.0 on, the names of the commits
   that went into it and who wrote each. The release workflow runs this before building the
   Portal image, so an image always carries the list up to its own tag. */
import { execFileSync, spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "apps/portal/src/lib/changelog.json");
const first = [0, 40, 0];

const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).trim();
const numbers = (tag) => /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag)?.slice(1).map(Number) ?? null;
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

const tags = git("tag", "--list", "v[0-9]*")
  .split("\n")
  .map((tag) => ({ tag, n: numbers(tag) }))
  .filter((entry) => entry.n)
  .sort((a, b) => compare(a.n, b.n));

/* Who wrote a commit, as GitHub knows them. A GitHub no-reply address names
   the account outright; for any other address the release workflow asks
   GitHub once (it has a token), and without an answer the name stands alone. */
const repository = process.env.GITHUB_REPOSITORY, token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
const logins = new Map();
async function githubOf(email, sha) {
  const key = email.toLowerCase();
  if (logins.has(key)) return logins.get(key);
  let login = /^(?:\d+\+)?([a-z\d](?:[a-z\d-]{0,37}[a-z\d])?)@users\.noreply\.github\.com$/i.exec(email)?.[1] ?? null;
  if (!login && repository && token) {
    try {
      const response = await fetch(`https://api.github.com/repos/${repository}/commits/${sha}`, {
        headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "User-Agent": "kimono-changelog" },
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok) login = (await response.json()).author?.login ?? null;
    } catch { /* the name alone, then */ }
  }
  logins.set(key, login);
  return login;
}

/* Where an author's Kimono profile is, as their GitHub profile says: one of
   its links (social accounts, else the website field) that is a Kimono
   profile, https://<their kimono>/p/<username>. Only they can edit their
   GitHub profile, and the profile can be on any Kimono. */
const profiles = new Map();
const kimonoProfile = (url) => {
  try {
    const at = new URL(url);
    return /^https?:$/.test(at.protocol) && /^\/p\/[^/]+\/?$/.test(at.pathname) ? `${at.origin}${at.pathname.replace(/\/$/, "")}` : null;
  } catch { return null; }
};
async function profileOf(login) {
  if (!login) return null;
  const key = login.toLowerCase();
  if (profiles.has(key)) return profiles.get(key);
  let found = null;
  const ask = async (path) => {
    const response = await fetch(`https://api.github.com/users/${encodeURIComponent(login)}${path}`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "kimono-changelog", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(8000),
    });
    return response.ok ? response.json() : null;
  };
  try {
    const social = await ask("/social_accounts");
    found = (Array.isArray(social) ? social : []).map((link) => kimonoProfile(link.url)).find(Boolean) ?? null;
    if (!found) found = kimonoProfile((await ask(""))?.blog ?? "");
  } catch { /* their GitHub, then */ }
  profiles.set(key, found);
  return found;
}

/* Whether a release came with a new phone app, or a new Kimono Watch: the
   release workflow builds one only when these paths changed since the release
   before (its "Reuse the last build" steps), and offers the earlier build
   again otherwise. The same paths, so the two agree. */
const phonePaths = ["apps/compose", ":!apps/compose/watchAndroid", ":!apps/compose/watchShared", ":!apps/compose/watchIos", ".github/workflows/release-cli.yml"];
const watchPaths = ["apps/compose/watchAndroid", "apps/compose/watchIos", "apps/compose/watchShared", "apps/compose/gradle", "apps/compose/build.gradle.kts", "apps/compose/settings.gradle.kts", "apps/compose/gradle.properties", ".github/workflows/release-cli.yml"];
function touched(previous, tag, paths) {
  if (!previous) return true;
  return spawnSync("git", ["diff", "--quiet", previous, tag, "--", ...paths], { cwd: root }).status === 1;
}

/* A release's title, when it has one beyond its number: an annotated tag's
   message (git tag -a v0.41.0 -m "Watch together"), else the GitHub release's
   name. A title that only says the version again ("Kimono v0.4.0") isn't one. */
const named = (text) => {
  const title = text?.trim();
  return title && !/^(kimono |release )?v?\d+(\.\d+){1,3}$/i.test(title) ? title : null;
};
const tagTitles = new Map(git("for-each-ref", "refs/tags/v[0-9]*", "--format=%(refname:short)%1f%(objecttype)%1f%(contents:subject)")
  .split("\n").map((line) => line.split("\x1f")).filter(([, type]) => type === "tag").map(([tag, , subject]) => [tag, named(subject)]));
const releaseNames = new Map();
if (repository && token) {
  try {
    const response = await fetch(`https://api.github.com/repos/${repository}/releases?per_page=100`, {
      headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "User-Agent": "kimono-changelog" },
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) for (const release of await response.json()) releaseNames.set(release.tag_name, named(release.name));
  } catch { /* the tags' own titles, then */ }
}

const releases = [];
for (const [index, entry] of tags.entries()) {
  if (compare(entry.n, first) < 0) continue;
  const range = index ? `${tags[index - 1].tag}..${entry.tag}` : entry.tag;
  const changes = [];
  for (const line of git("log", "--no-merges", "--format=%H%x1f%an%x1f%ae%x1f%s", range).split("\n")) {
    const [sha, author, email, subject] = line.split("\x1f");
    const text = subject?.replace(/\s*\(#\d+\)$/, "").trim();
    if (!text) continue;
    const github = await githubOf(email, sha);
    /* The address a commit was written under finds its author's account on a
       Kimono (the Portal matches it to an account's email and never shows it);
       a GitHub no-reply address is nobody's email, so it's left out. */
    const address = /@users\.noreply\.github\.com$/i.test(email) ? null : email.trim().toLowerCase();
    const kimono = await profileOf(github);
    changes.push({ text, author, ...(address ? { email: address } : {}), ...(github ? { github } : {}), ...(kimono ? { kimono } : {}) });
  }
  const previous = index ? tags[index - 1].tag : null;
  const title = tagTitles.get(entry.tag) ?? releaseNames.get(entry.tag);
  releases.push({
    version: entry.n.join("."),
    ...(title ? { title } : {}),
    date: git("log", "-1", "--format=%cs", entry.tag),
    ...(touched(previous, entry.tag, phonePaths) ? { phone: true } : {}),
    ...(touched(previous, entry.tag, watchPaths) ? { watchApp: true } : {}),
    changes,
  });
}

releases.reverse();
writeFileSync(out, `${JSON.stringify(releases, null, 1)}\n`);
console.log(`${releases.length} release${releases.length === 1 ? "" : "s"} written to ${out}`);
