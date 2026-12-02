#!/usr/bin/env node
/* Writes the Portal's changelog (Settings → What's new) from the repository's
   own history: for every release from 0.40.0 on, the names of the commits
   that went into it. The release workflow runs this before building the
   Portal image, so an image always carries the list up to its own tag. */
import { execFileSync } from "node:child_process";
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

const releases = [];
tags.forEach((entry, index) => {
  if (compare(entry.n, first) < 0) return;
  const range = index ? `${tags[index - 1].tag}..${entry.tag}` : entry.tag;
  const changes = git("log", "--no-merges", "--format=%s", range)
    .split("\n")
    .map((subject) => subject.replace(/\s*\(#\d+\)$/, "").trim())
    .filter(Boolean);
  releases.push({ version: entry.n.join("."), date: git("log", "-1", "--format=%cs", entry.tag), changes });
});

releases.reverse();
writeFileSync(out, `${JSON.stringify(releases, null, 1)}\n`);
console.log(`${releases.length} release${releases.length === 1 ? "" : "s"} written to ${out}`);
