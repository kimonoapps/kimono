// Fails when a Portal stylesheet or component writes a colour of its own
// instead of reading Kata (a `--k-` role, or `theme` from @kimono/ui).
//   node apps/portal/scripts/check-colours.mjs
//
// Real art and objects keep their colours: whole files listed in ART below,
// or a single line marked `kata: art` (a picture, an object) or
// `kata: identity` (an app's declared colour) in a comment on that line.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("../src/", import.meta.url).pathname;

/** Files that are drawings, not interface. */
const ART = new Set([
  "app/(shell)/books/book3d.css",          // the 3D book
  "app/(shell)/books/book3d.tsx",          // its cover palette
  "app/(shell)/books/reader.tsx",          // the reader's page themes (paper, sepia, night)
  "app/(shell)/account/friends/widgets.css", // tickets, sticky notes, clocks, devices, vinyl
  "app/(shell)/account/friends/widgets.tsx",
  "components/title-art.css",              // record sleeves and discs
  "components/friend-now.css",             // the spinning record
  "components/sakura-art.tsx",             // the login's painted sakura
  "app/(shell)/account/friends/bad-apple.ts", // the Bad Apple film, black and white by design
]);

const COLOUR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(\s*\d/g;
const MARK = /kata:\s*(art|identity)/;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (/\.(css|tsx|ts)$/.test(name)) yield path;
  }
}

const problems = [];
for (const path of walk(root)) {
  const file = relative(root, path);
  if (ART.has(file) || file.startsWith("app/api/") || !/^(app|components)\//.test(file)) continue;
  const lines = readFileSync(path, "utf8").split("\n");
  lines.forEach((line, i) => {
    if (MARK.test(line)) return;
    const code = line.replace(/\/\*.*?\*\//g, "").replace(/^\s*(\/\/|\*).*$/, "");
    /* `#123` in prose, issue numbers and url fragments aren't colours */
    const found = [...code.matchAll(COLOUR)].map((m) => m[0]).filter((hit) => !/^#\d{1,3}$/.test(hit) || /color|background|fill|stroke|tint|ink|colour/i.test(code));
    if (found.length) problems.push(`${file}:${i + 1}  ${found.join(" ")}  ${line.trim().slice(0, 100)}`);
  });
}

if (problems.length) {
  console.error(`${problems.length} raw colours outside Kata. Read a --k- role or theme from @kimono/ui, or mark real art with \`kata: art\`:\n`);
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("check-colours: every colour comes from Kata.");
