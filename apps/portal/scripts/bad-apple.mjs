#!/usr/bin/env node
/*
 * Turns a Bad Apple!! video into the choreography the profile easter egg plays
 * (public/bad-apple/frames-*.bin.gz, audio.m4a with --audio).
 *
 *   node scripts/bad-apple.mjs <video> [--grid 96x72] [--cap 400] [--fps 30] [--audio <wav|video>]
 *
 * Two files: frames-dark.bin.gz tiles the black of the MV, frames-light.bin.gz
 * the white. The page keeps its own background as one colour and its elements
 * make the other: a light page uses the dark tiling, a dark page the light one.
 *
 * Every frame is thresholded on a grid, then the black silhouette is tiled exactly
 * with rectangles: greedy, largest first, so a frame is a few big blocks and a
 * fringe of small ones. Each rectangle is matched to one in the frame before
 * (nearest centre, similar size), so it keeps its track id; on the page a track id
 * is one element, so the same widget follows the same piece of silhouette. More
 * rectangles than elements means elements get duplicated.
 *
 * Format (little endian): "BAPL" u8 version=1, u8 pad, u16 gridW, u16 gridH,
 * f32 fps, u32 frames, u16 maxTracks, then per frame u16 count and count x
 * (u16 track, u8 x, u8 y, u8 w, u8 h). Gzipped; the page inflates it.
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args.splice(i, 2)[1] : fallback; };
const [GW, GH] = flag("grid", "96x72").split("x").map(Number);
const CAP = Number(flag("cap", "400"));
const FPS = Number(flag("fps", "30"));
const THRESHOLD = Number(flag("threshold", "128"));
/* Longest side of a piece in cells, so no element is stretched over half the screen. */
const MAX = Number(flag("max", "32"));
/* Pieces smaller than this many cells are left out: fewer copies for a speck of difference. */
const MIN = Number(flag("min", "2"));
const audio = flag("audio", null);
const out = flag("out", join(dirname(fileURLToPath(import.meta.url)), "../public/bad-apple"));
const input = args[0];
if (!input || GW > 255 || GH > 255) {
  console.error("usage: node scripts/bad-apple.mjs <video> [--grid 96x72] [--cap 400] [--fps 30] [--audio <file>] [--out dir]");
  process.exit(1);
}

/* ── Frames from ffmpeg: area-averaged down to the grid, grey, raw ───── */
async function* frames() {
  const ff = spawn("ffmpeg", ["-v", "error", "-i", input, "-vf", `fps=${FPS},scale=${GW}:${GH}:flags=area,format=gray`, "-f", "rawvideo", "-"], { stdio: ["ignore", "pipe", "inherit"] });
  const size = GW * GH;
  let buf = Buffer.alloc(0);
  for await (const chunk of ff.stdout) {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= size) { yield buf.subarray(0, size); buf = buf.subarray(size); }
  }
}

/* ── Exact tiling: repeatedly take the largest all-ink rectangle ──────── */
const heights = new Int32Array(GW);
const stack = new Int32Array(GW + 1);
function largest(ink) {
  heights.fill(0);
  let best = 0, bx = 0, by = 0, bw = 0, bh = 0;
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++) heights[x] = ink[y * GW + x] ? heights[x] + 1 : 0;
    let top = 0;
    for (let x = 0; x <= GW; x++) {
      const h = x < GW ? heights[x] : 0;
      while (top > 0 && heights[stack[top - 1]] >= h) {
        const hh = heights[stack[--top]];
        const left = top > 0 ? stack[top - 1] + 1 : 0;
        const area = hh * (x - left);
        if (area > best) { best = area; bx = left; bw = x - left; bh = hh; by = y - hh + 1; }
      }
      stack[top++] = x;
    }
  }
  return best ? { x: bx, y: by, w: bw, h: bh } : null;
}
function tile(gray, dark) {
  const all = new Uint8Array(GW * GH);
  let left = 0;
  for (let i = 0; i < all.length; i++) if ((gray[i] < THRESHOLD) === dark) { all[i] = 1; left++; }
  const ink = all.slice();
  const rects = [];
  const full = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (!all[y * GW + x]) return false; return true; };
  while (left > 0 && rects.length < CAP) {
    const r = largest(ink);
    if (!r || r.w * r.h < MIN) break;
    /* Grow it over what's already covered as far as the shape allows: overlapping pieces, fewer of them. */
    for (let grew = true; grew;) {
      grew = false;
      if (r.x > 0 && full(r.x - 1, r.y, r.x, r.y + r.h)) { r.x--; r.w++; grew = true; }
      if (r.x + r.w < GW && full(r.x + r.w, r.y, r.x + r.w + 1, r.y + r.h)) { r.w++; grew = true; }
      if (r.y > 0 && full(r.x, r.y - 1, r.x + r.w, r.y)) { r.y--; r.h++; grew = true; }
      if (r.y + r.h < GH && full(r.x, r.y + r.h, r.x + r.w, r.y + r.h + 1)) { r.h++; grew = true; }
    }
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) { const i = y * GW + x; if (ink[i]) { ink[i] = 0; left--; } }
    /* Split big blocks into even pieces no longer than MAX on a side. */
    const nx = Math.ceil(r.w / MAX), ny = Math.ceil(r.h / MAX);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x0 = r.x + Math.round((i * r.w) / nx), x1 = r.x + Math.round(((i + 1) * r.w) / nx);
      const y0 = r.y + Math.round((j * r.h) / ny), y1 = r.y + Math.round(((j + 1) * r.h) / ny);
      rects.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
  }
  return { rects, missed: left };
}

/* ── Tracking: greedy nearest match keeps ids stable ─────────────────── */
const REACH = Math.max(GW, GH) * 0.08;
function tracker() {
let previous = [];
let maxTracks = 0;
return { max: () => maxTracks, track(rects) {
  const pairs = [];
  for (let i = 0; i < rects.length; i++) {
    const a = rects[i], ax = a.x + a.w / 2, ay = a.y + a.h / 2;
    for (let j = 0; j < previous.length; j++) {
      const b = previous[j];
      const d = Math.hypot(ax - (b.x + b.w / 2), ay - (b.y + b.h / 2));
      if (d > REACH) continue;
      pairs.push([d + 0.35 * (Math.abs(a.w - b.w) + Math.abs(a.h - b.h)), i, j]);
    }
  }
  pairs.sort((p, q) => p[0] - q[0]);
  const used = new Set();
  const taken = new Uint8Array(previous.length);
  for (const [, i, j] of pairs) {
    if (rects[i].id !== undefined || taken[j]) continue;
    rects[i].id = previous[j].id; taken[j] = 1; used.add(previous[j].id);
  }
  /* New pieces take the lowest free id, but never one on screen a frame ago: that would read as the old piece jumping across to here. */
  const recent = new Set(previous.map((r) => r.id));
  let next = 0;
  for (const r of rects) {
    if (r.id !== undefined) continue;
    while (used.has(next) || recent.has(next)) next++;
    r.id = next; used.add(next);
  }
  for (const id of used) maxTracks = Math.max(maxTracks, id + 1);
  previous = rects;
  return rects;
} };
}

mkdirSync(out, { recursive: true });
const grays = [];
for await (const gray of frames()) grays.push(Buffer.from(gray));
for (const [name, dark] of [["dark", true], ["light", false]]) {
const tracking = tracker();
const track = tracking.track;
const chunks = [];
let count = 0, rectsTotal = 0, peak = 0, missedTotal = 0;
const started = Date.now();
for (const gray of grays) {
  const { rects, missed } = tile(gray, dark);
  // Largest first already; tracking needs that order too, so big pieces claim matches first.
  track(rects);
  const rec = Buffer.alloc(2 + rects.length * 6);
  rec.writeUInt16LE(rects.length, 0);
  rects.forEach((r, i) => { const o = 2 + i * 6; rec.writeUInt16LE(r.id, o); rec[o + 2] = r.x; rec[o + 3] = r.y; rec[o + 4] = r.w; rec[o + 5] = r.h; });
  chunks.push(rec);
  count++; rectsTotal += rects.length; peak = Math.max(peak, rects.length); missedTotal += missed;
  if (count % 300 === 0) process.stderr.write(`\r${count} frames`);
}
const head = Buffer.alloc(20);
head.write("BAPL", 0, "ascii"); head[4] = 1; head.writeUInt16LE(GW, 6); head.writeUInt16LE(GH, 8);
head.writeFloatLE(FPS, 10); head.writeUInt32LE(count, 14); head.writeUInt16LE(tracking.max(), 18);
const raw = Buffer.concat([head, ...chunks]);
const gz = gzipSync(raw, { level: 9 });
writeFileSync(join(out, `frames-${name}.bin.gz`), gz);
console.error(`\r${name}: ${count} frames (${(count / FPS).toFixed(1)}s) at ${GW}x${GH}, ${(rectsTotal / count).toFixed(1)} pieces a frame, peak ${peak}, ${tracking.max()} tracks, ${(missedTotal / count).toFixed(1)} cells a frame left out; ${(gz.length / 1024).toFixed(0)} KB in ${((Date.now() - started) / 1000).toFixed(1)}s`);

}

if (audio) {
  await new Promise((res, rej) => spawn("ffmpeg", ["-v", "error", "-y", "-i", audio, "-vn", "-c:a", "aac", "-b:a", "128k", join(out, "audio.m4a")], { stdio: "inherit" }).on("exit", (c) => c ? rej(new Error(`ffmpeg ${c}`)) : res()));
  console.error("audio.m4a written");
}
