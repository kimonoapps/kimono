#!/usr/bin/env node
/*
 * Turns a Bad Apple!! video into the choreography the profile easter egg plays
 * (public/bad-apple/frames-*.bin.gz, audio.m4a with --audio).
 *
 *   node scripts/bad-apple.mjs <video> [--grid 128x96] [--cap 400] [--fps 30] [--audio <wav|video>]
 *
 * Two files: frames-dark.bin.gz tiles the black of the MV, frames-light.bin.gz
 * the white. The page keeps its own background as one colour and its elements
 * make the other: a light page uses the dark tiling, a dark page the light one.
 *
 * Every frame is thresholded on a grid, then the silhouette is covered with as
 * few shapes as it takes: at each step the biggest rectangle and the biggest
 * ellipse that fit inside it are weighed, and whichever covers more of what's
 * left wins. Rectangles are played by boxy elements (cards, the banner),
 * ellipses by round ones (the portrait, round buttons), so a head is one circle,
 * not a staircase of blocks. Each shape is matched to one of its kind in the
 * frame before (nearest centre, similar size), so it keeps its track id.
 *
 * Format (little endian): "BAPL" u8 version=3, u8 pad, u16 gridW, u16 gridH,
 * f32 fps, u32 frames, u16 maxTracks, then per frame u8 share (how much of the
 * frame is this colour, of 255), u16 count and count x
 * (u16 track | 0x8000 for an ellipse, u8 x, u8 y, u8 w, u8 h: the shape's box).
 * Gzipped; the page inflates it.
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args.splice(i, 2)[1] : fallback; };
const [GW, GH] = flag("grid", "128x96").split("x").map(Number);
const CAP = Number(flag("cap", "400"));
const FPS = Number(flag("fps", "30"));
const THRESHOLD = Number(flag("threshold", "128"));
/* Longest side of a piece in cells (255: never split, fewest shapes). */
const MAX = Number(flag("max", "255"));
/* Pieces smaller than this many cells are left out: fewer copies for a speck of difference. */
const MIN = Number(flag("min", "7"));
/* ...but a frame with few pieces keeps its small bits down to this size, so a small figure keeps its arms and head. */
const FINE = Number(flag("fine", "2"));
const BUDGET = Number(flag("budget", "30"));
/* How much of an ellipse may fall outside the silhouette: shapes are only roughly round. */
const SPILL = Number(flag("spill", "0.06"));
/* How much of a block carried over from the last frame may fall outside before it has to move: a little, so it holds still. */
const KEEP_SPILL = Number(flag("keep-spill", "0.05"));
/* ...and never more than this many cells, however big the piece: a field-sized block's 5% would swallow a whole small figure. */
const SPILL_CELLS = Number(flag("spill-cells", "4"));
/* A frame with more than this share of the elements' colour keeps its small bits too, however many pieces it has (0: every frame, so edges stay sharp on either background). */
const DENSE = Number(flag("dense", "0"));
const audio = flag("audio", null);
const out = flag("out", join(dirname(fileURLToPath(import.meta.url)), "../public/bad-apple"));
const input = args[0];
if (!input || GW > 255 || GH > 255) {
  console.error("usage: node scripts/bad-apple.mjs <video> [--grid 128x96] [--cap 400] [--fps 30] [--audio <file>] [--out dir]");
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
/* Inside the ellipse that fills box (x, y, w, h)? Cell centres are tested. */
const inEllipse = (x, y, bx, by, bw, bh) => { const dx = (x + 0.5 - bx - bw / 2) / (bw / 2), dy = (y + 0.5 - by - bh / 2) / (bh / 2); return dx * dx + dy * dy <= 1; };
const dist = new Int32Array(GW * GH);
/** The biggest ellipse inside the silhouette over what's still uncovered: started from the largest uncovered square, then each side pushed out while the ellipse stays inside. */
function ellipse(ink, all) {
  /* Chebyshev distance to the nearest uncovered gap: the half side of the biggest square centred on each cell. */
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const i = y * GW + x;
    dist[i] = !ink[i] ? 0 : x === 0 || y === 0 ? 1 : 1 + Math.min(dist[i - 1], dist[i - GW], dist[i - GW - 1], x + 1 < GW ? dist[i - GW + 1] : 0);
  }
  for (let y = GH - 1; y >= 0; y--) for (let x = GW - 1; x >= 0; x--) {
    const i = y * GW + x;
    if (!dist[i]) continue;
    const r = x === GW - 1 || y === GH - 1 ? 1 : 1 + Math.min(dist[i + 1], dist[i + GW], dist[i + GW + 1], x > 0 ? dist[i + GW - 1] : 0);
    if (r < dist[i]) dist[i] = r;
  }
  let best = 0, bi = 0;
  for (let i = 0; i < dist.length; i++) if (dist[i] > best) { best = dist[i]; bi = i; }
  if (best < 3) return null;
  const cx = bi % GW, cy = (bi / GW) | 0;
  const r = { x: cx - best + 1, y: cy - best + 1, w: 2 * best - 1, h: 2 * best - 1, round: true };
  const fits = (bx, by, bw, bh) => {
    if (bx < 0 || by < 0 || bx + bw > GW || by + bh > GH) return false;
    let out = 0, area = 0;
    for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) if (inEllipse(x, y, bx, by, bw, bh)) { area++; if (!all[y * GW + x]) out++; }
    return out <= Math.min(area * SPILL, SPILL_CELLS);
  };
  for (let grew = true; grew;) {
    grew = false;
    if (fits(r.x - 1, r.y, r.w + 1, r.h)) { r.x--; r.w++; grew = true; }
    if (fits(r.x, r.y, r.w + 1, r.h)) { r.w++; grew = true; }
    if (fits(r.x, r.y - 1, r.w, r.h + 1)) { r.y--; r.h++; grew = true; }
    if (fits(r.x, r.y, r.w, r.h + 1)) { r.h++; grew = true; }
  }
  return r;
}
function gain(r, ink) {
  let n = 0;
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (ink[y * GW + x] && (!r.round || inEllipse(x, y, r.x, r.y, r.w, r.h))) n++;
  return n;
}
function tile(gray, dark, prev) {
  const all = new Uint8Array(GW * GH);
  let left = 0;
  for (let i = 0; i < all.length; i++) if ((gray[i] < THRESHOLD) === dark) { all[i] = 1; left++; }
  const ink = all.slice();
  const dense = left > all.length * DENSE;
  const rects = [];
  const full = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (!all[y * GW + x]) return false; return true; };
  const cover = (r) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      const i = y * GW + x;
      if (ink[i] && (!r.round || inEllipse(x, y, r.x, r.y, r.w, r.h))) { ink[i] = 0; left--; }
    }
  };

  /* Last frame's shapes first: one that still fits stays exactly as it was; one that doesn't is nudged or
     trimmed a cell or two until it does, and any shape may grow a cell a side. Shapes change slowly and
     keep their element; new ones only cover what's left. */
  const holes = new Int32Array((GW + 1) * (GH + 1));
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) holes[(y + 1) * (GW + 1) + x + 1] = (all[y * GW + x] ? 0 : 1) + holes[y * (GW + 1) + x + 1] + holes[(y + 1) * (GW + 1) + x] - holes[y * (GW + 1) + x];
  const fits = (r) => {
    if (r.x < 0 || r.y < 0 || r.w < 2 || r.h < 2 || r.x + r.w > GW || r.y + r.h > GH) return false;
    if (!r.round) {
      const n = holes[(r.y + r.h) * (GW + 1) + r.x + r.w] - holes[r.y * (GW + 1) + r.x + r.w] - holes[(r.y + r.h) * (GW + 1) + r.x] + holes[r.y * (GW + 1) + r.x];
      return n <= Math.min(r.w * r.h * KEEP_SPILL, SPILL_CELLS);
    }
    let out = 0, area = 0;
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (inEllipse(x, y, r.x, r.y, r.w, r.h)) { area++; if (!all[y * GW + x]) out++; }
    return out <= Math.min(area * SPILL, SPILL_CELLS);
  };
  for (const p of [...prev].sort((a, b) => b.w * b.h - a.w * a.h)) {
    let r = null;
    const base = { x: p.x, y: p.y, w: p.w, h: p.h, round: p.round };
    if (fits(base)) r = base;
    for (let d = 1; !r && d <= 2; d++) for (let dy = -d; !r && dy <= d; dy++) for (let dx = -d; !r && dx <= d; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
      const c = { ...base, x: base.x + dx, y: base.y + dy };
      if (fits(c)) r = c;
    }
    for (let t = 0, c = base; !r && t < 4; t++) {
      const sides = [{ ...c, x: c.x + 1, w: c.w - 1 }, { ...c, w: c.w - 1 }, { ...c, y: c.y + 1, h: c.h - 1 }, { ...c, h: c.h - 1 }];
      c = sides.find(fits) ?? sides[t % 4];
      if (fits(c)) r = c;
    }
    if (!r) continue;
    for (const g of [{ x: -1, w: 1 }, { w: 1 }, { y: -1, h: 1 }, { h: 1 }]) {
      const c = { ...r, x: r.x + (g.x ?? 0), y: r.y + (g.y ?? 0), w: r.w + (g.w ?? 0), h: r.h + (g.h ?? 0) };
      /* Only when the silhouette really spreads there: most of the new row or column is uncovered. */
      if (fits(c) && gain(c, ink) - gain(r, ink) >= 0.6 * (g.w ? r.h : r.w)) r = c;
    }
    if (gain(r, ink) < FINE) continue;
    r.id = p.id;
    cover(r);
    rects.push(r);
  }

  while (left > 0 && rects.length < CAP) {
    let r = largest(ink);
    if (!r || r.w * r.h < (rects.length < BUDGET || dense ? FINE : MIN)) break;
    /* Grow it over what's already covered as far as the shape allows: overlapping pieces, fewer of them. */
    for (let grew = true; grew;) {
      grew = false;
      if (r.x > 0 && full(r.x - 1, r.y, r.x, r.y + r.h)) { r.x--; r.w++; grew = true; }
      if (r.x + r.w < GW && full(r.x + r.w, r.y, r.x + r.w + 1, r.y + r.h)) { r.w++; grew = true; }
      if (r.y > 0 && full(r.x, r.y - 1, r.x + r.w, r.y)) { r.y--; r.h++; grew = true; }
      if (r.y + r.h < GH && full(r.x, r.y + r.h, r.x + r.w, r.y + r.h + 1)) { r.h++; grew = true; }
    }
    /* A round piece when it covers more than the best block: heads, the apple, curves. */
    const e = ellipse(ink, all);
    if (e && gain(e, ink) > gain(r, ink)) r = e;
    cover(r);
    if (r.round) { rects.push(r); continue; }
    /* Split big blocks into even pieces no longer than MAX on a side. */
    const nx = Math.ceil(r.w / MAX), ny = Math.ceil(r.h / MAX);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x0 = r.x + Math.round((i * r.w) / nx), x1 = r.x + Math.round(((i + 1) * r.w) / nx);
      const y0 = r.y + Math.round((j * r.h) / ny), y1 = r.y + Math.round(((j + 1) * r.h) / ny);
      rects.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
  }
  let ink0 = 0;
  for (let i = 0; i < all.length; i++) ink0 += all[i];
  return { rects, missed: left, share: ink0 / all.length };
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
      if (Boolean(a.round) !== Boolean(b.round)) continue;
      const d = Math.hypot(ax - (b.x + b.w / 2), ay - (b.y + b.h / 2));
      if (d > REACH) continue;
      pairs.push([d + 0.35 * (Math.abs(a.w - b.w) + Math.abs(a.h - b.h)), i, j]);
    }
  }
  pairs.sort((p, q) => p[0] - q[0]);
  const used = new Set();
  const taken = new Uint8Array(previous.length);
  /* Shapes carried over from last frame already have their id. */
  for (const r of rects) if (r.id !== undefined) { used.add(r.id); previous.forEach((b, j) => { if (b.id === r.id) taken[j] = 1; }); }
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
let count = 0, rectsTotal = 0, peak = 0, missedTotal = 0, round = 0;
const started = Date.now();
let last = [];
for (const gray of grays) {
  const { rects, missed, share } = tile(gray, dark, last);
  // Largest first already; tracking needs that order too, so big pieces claim matches first.
  track(rects);
  last = rects;
  const rec = Buffer.alloc(3 + rects.length * 6);
  rec[0] = Math.round(share * 255);
  rec.writeUInt16LE(rects.length, 1);
  rects.forEach((r, i) => { const o = 3 + i * 6; rec.writeUInt16LE(r.id | (r.round ? 0x8000 : 0), o); rec[o + 2] = r.x; rec[o + 3] = r.y; rec[o + 4] = r.w; rec[o + 5] = r.h; });
  chunks.push(rec);
  count++; rectsTotal += rects.length; round += rects.filter((r) => r.round).length; peak = Math.max(peak, rects.length); missedTotal += missed;
  if (count % 300 === 0) process.stderr.write(`\r${count} frames`);
}
const head = Buffer.alloc(20);
head.write("BAPL", 0, "ascii"); head[4] = 3; head.writeUInt16LE(GW, 6); head.writeUInt16LE(GH, 8);
head.writeFloatLE(FPS, 10); head.writeUInt32LE(count, 14); head.writeUInt16LE(tracking.max(), 18);
const raw = Buffer.concat([head, ...chunks]);
const gz = gzipSync(raw, { level: 9 });
writeFileSync(join(out, `frames-${name}.bin.gz`), gz);
console.error(`\r${name}: ${count} frames (${(count / FPS).toFixed(1)}s) at ${GW}x${GH}, ${(rectsTotal / count).toFixed(1)} pieces a frame (${(round / count).toFixed(1)} round), peak ${peak}, ${tracking.max()} tracks, ${(missedTotal / count).toFixed(1)} cells a frame left out; ${(gz.length / 1024).toFixed(0)} KB in ${((Date.now() - started) / 1000).toFixed(1)}s`);

}

if (audio) {
  await new Promise((res, rej) => spawn("ffmpeg", ["-v", "error", "-y", "-i", audio, "-vn", "-c:a", "aac", "-b:a", "128k", join(out, "audio.m4a")], { stdio: "inherit" }).on("exit", (c) => c ? rej(new Error(`ffmpeg ${c}`)) : res()));
  console.error("audio.m4a written");
}
