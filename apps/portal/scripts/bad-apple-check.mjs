#!/usr/bin/env node
/*
 * How close the profile's Bad Apple!! gets to the real MV, frame by frame, at full contrast.
 *
 *   node scripts/bad-apple-check.mjs <video> [--url http://localhost:3000/p/kimono-test] [--every 2]
 *        [--from 0] [--to <frame>] [--size 1024x768] [--out dir] [--playwright <path to playwright>]
 *
 * Opens the profile in headless Chromium, types the code, turns the wheel all the way, then steps the player one
 * frame at a time (window.badAppleFrame) and screenshots every `--every`th frame. Each screenshot and the matching
 * MV frame go down to the 128×96 grid and through the same threshold; where they differ is the error. The frame
 * data on its own (frames-*.bin.gz, drawn as plain rectangles and ellipses) is scored too, so a miss can be put
 * down to the decomposition (the data never had it) or to the page (the data had it, the elements didn't show it).
 *
 * Writes to --out (default bad-apple-check/): report.html (score over time, the worst moments as real / data /
 * page / difference), compare.mp4 (MV | page, side by side) and scores.json.
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { createRequire } from "node:module";

const args = process.argv.slice(2);
const flag = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const video = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
if (!video) { console.error("usage: node scripts/bad-apple-check.mjs <video> [--url …] [--every 2] [--from 0] [--to N] [--out dir]"); process.exit(1); }
const URL_ = flag("url", "http://localhost:3000/p/kimono-test");
const EVERY = Number(flag("every", "2"));
const [VW, VH] = flag("size", "1024x768").split("x").map(Number);
const OUT = resolve(flag("out", "bad-apple-check"));
const GW = 128, GH = 96, N = GW * GH, FPS = 30;
mkdirSync(OUT, { recursive: true });

/* ── The real MV, on the grid ─────────────────────────────────────────── */
const grey = (input, extra = []) => new Promise((res, rej) => {
  const ff = spawn("ffmpeg", ["-v", "error", ...extra, "-i", input, "-vf", `fps=${FPS},scale=${GW}:${GH}:flags=area,format=gray`, "-f", "rawvideo", "-"], { stdio: ["ignore", "pipe", "inherit"] });
  const parts = [];
  ff.stdout.on("data", (d) => parts.push(d));
  ff.on("exit", (c) => (c ? rej(new Error(`ffmpeg ${c}`)) : res(Buffer.concat(parts))));
});
console.error("reading the MV…");
const real = await grey(video);
const realFrames = Math.floor(real.length / N);

/* ── The frame data, drawn plainly ────────────────────────────────────── */
const load = (name) => {
  const b = gunzipSync(readFileSync(new URL(`../public/bad-apple/frames-${name}.bin.gz`, import.meta.url)));
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const frames = v.getUint32(14, true), at = new Uint32Array(frames);
  for (let f = 0, o = 20; f < frames; f++) { at[f] = o; o += 3 + v.getUint16(o + 1, true) * 6; }
  return { v, at, frames };
};
/* A dark page: the elements are the MV's white (frames-light). */
const clip = load("light");
const paint = (src, f, ink, mask) => {
  const v = src.v;
  let o = src.at[f];
  const count = v.getUint16(o + 1, true); o += 3;
  for (let i = 0; i < count; i++, o += 6) {
    const round = (v.getUint16(o, true) & 0x8000) !== 0;
    const x = v.getUint8(o + 2), y = v.getUint8(o + 3), w = v.getUint8(o + 4), h = v.getUint8(o + 5);
    for (let yy = y; yy < Math.min(GH, y + h); yy++) for (let xx = x; xx < Math.min(GW, x + w); xx++) {
      if (round) { const dx = (xx + 0.5 - x - w / 2) / (w / 2), dy = (yy + 0.5 - y - h / 2) / (h / 2); if (dx * dx + dy * dy > 1) continue; }
      mask[yy * GW + xx] = ink;
    }
  }
};
const dataMask = (f) => {
  const m = new Uint8Array(N);
  paint(clip, f, 1, m);
  return m;
};

/* ── The page, frame by frame ─────────────────────────────────────────── */
const req = createRequire(import.meta.url);
const pw = flag("playwright") ? req(resolve(flag("playwright"))) : await import("playwright").catch(() => null);
if (!pw) { console.error("needs playwright: install it, or pass --playwright <path to node_modules/playwright>"); process.exit(1); }
const FROM = Number(flag("from", "0")), TO = Math.min(Number(flag("to", String(clip.frames))), clip.frames, realFrames);

const browser = await pw.chromium.launch();
const page = await browser.newPage({ viewport: { width: VW, height: VH } });
await page.goto(URL_, { waitUntil: "networkidle" });
await page.evaluate(() => { window.badAppleFrame = 0; });
await page.evaluate(() => {
  for (const k of ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"]) window.dispatchEvent(new KeyboardEvent("keydown", { key: k }));
});
await page.waitForSelector("[data-bad-apple]", { state: "attached", timeout: 20000 });
await page.evaluate(() => {
  window.dispatchEvent(new WheelEvent("wheel", { deltaY: 5000, cancelable: true }));
  /* The wheel's line and the dev-mode badge aren't part of the picture. */
  for (const el of document.querySelectorAll("body > div")) if (el.textContent?.startsWith("contrast:")) el.style.display = "none";
  document.querySelector("nextjs-portal")?.remove();
});

const shots = [];
const ff = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS / EVERY), "-i", "-",
  "-filter_complex", `[0]split[a][b];[a]scale=${GW}:${GH}:flags=area,format=gray[g];[b]scale=512:384,format=yuv420p[v]`,
  "-map", "[g]", "-f", "rawvideo", join(OUT, "page.gray"), "-map", "[v]", "-c:v", "libx264", "-crf", "24", join(OUT, "page.mp4")], { stdio: ["pipe", "inherit", "inherit"] });
const t0 = Date.now();
for (let f = FROM; f < TO; f++) {
  await page.evaluate((n) => new Promise((r) => { window.badAppleFrame = n; requestAnimationFrame(() => requestAnimationFrame(() => r())); }), f);
  if ((f - FROM) % EVERY) continue;
  const png = await page.screenshot({ type: "png" });
  shots.push(f);
  if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once("drain", r));
  if (shots.length % 100 === 0) console.error(`frame ${f}/${TO} · ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
ff.stdin.end();
await new Promise((r) => ff.on("exit", r));
await browser.close();

/* ── Scores ───────────────────────────────────────────────────────────── */
const pageGrey = readFileSync(join(OUT, "page.gray"));
const score = (a, b) => { let wrong = 0, extra = 0, miss = 0; for (let i = 0; i < N; i++) if (a[i] !== b[i]) { wrong++; if (b[i]) extra++; else miss++; } return { acc: 1 - wrong / N, extra: extra / N, miss: miss / N }; };
const rows = shots.map((f, k) => {
  const truth = new Uint8Array(N), drawn = new Uint8Array(N);
  for (let i = 0; i < N; i++) { truth[i] = real[f * N + i] >= 128 ? 1 : 0; drawn[i] = pageGrey[k * N + i] >= 128 ? 1 : 0; }
  const data = dataMask(f);
  return { f, t: f / FPS, page: score(truth, drawn), data: score(truth, data), truth, drawn, dataM: data };
});
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const pageAcc = mean(rows.map((r) => r.page.acc)), dataAcc = mean(rows.map((r) => r.data.acc));
console.error(`page ${(pageAcc * 100).toFixed(1)}% · data ${(dataAcc * 100).toFixed(1)}% · ${rows.length} frames`);

/* Worst moments: the worst frame in each second, then the worst of those, at least 3 s apart. */
const worst = [];
for (const r of [...rows].sort((a, b) => a.page.acc - b.page.acc)) {
  if (worst.length >= 16) break;
  if (worst.every((w) => Math.abs(w.t - r.t) >= 3)) worst.push(r);
}
worst.sort((a, b) => a.t - b.t);

/* Small BMPs, inline: the real frame, the data, the page, and the difference (red: drawn but black in the MV; blue: white in the MV, missing). */
const bmp = (px) => {
  const row = GW * 3, pad = (4 - (row % 4)) % 4, size = 54 + (row + pad) * GH, b = Buffer.alloc(size);
  b.write("BM", 0); b.writeUInt32LE(size, 2); b.writeUInt32LE(54, 10); b.writeUInt32LE(40, 14);
  b.writeInt32LE(GW, 18); b.writeInt32LE(-GH, 22); b.writeUInt16LE(1, 26); b.writeUInt16LE(24, 28);
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) { const [r, g, bl] = px(y * GW + x), o = 54 + y * (row + pad) + x * 3; b[o] = bl; b[o + 1] = g; b[o + 2] = r; }
  return `data:image/bmp;base64,${b.toString("base64")}`;
};
const mono = (m) => bmp((i) => (m[i] ? [255, 255, 255] : [0, 0, 0]));
const diff = (truth, got) => bmp((i) => (truth[i] === got[i] ? (truth[i] ? [70, 70, 70] : [0, 0, 0]) : got[i] ? [240, 60, 60] : [70, 140, 255]));
const pct = (x) => `${(x * 100).toFixed(1)}%`;
const clock = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;

/* Score over time, a second per point. */
const secs = [];
for (const r of rows) { const s = Math.floor(r.t); (secs[s] ??= { page: [], data: [] }).page.push(r.page.acc); secs[s].data.push(r.data.acc); }
const W = 1000, H = 160, lo = 0.6;
const line = (key) => secs.map((s, i) => s && `${(i / secs.length) * W},${H - ((mean(s[key]) - lo) / (1 - lo)) * H}`).filter(Boolean).join(" ");

const worstHtml = worst.map((r) => `
  <figure>
    <figcaption><b>${clock(r.t)}</b> <span>frame ${r.f}</span> <span>page ${pct(r.page.acc)} · data ${pct(r.data.acc)}</span>
      <span>${r.data.acc - r.page.acc > 0.03 ? "lost on the page" : r.page.acc - r.data.acc > -0.01 && r.data.acc < 0.93 ? "lost in the data" : "both"}</span></figcaption>
    <div class="row"><img src="${mono(r.truth)}" alt="MV"><img src="${mono(r.dataM)}" alt="data"><img src="${mono(r.drawn)}" alt="page"><img src="${diff(r.truth, r.drawn)}" alt="difference"></div>
  </figure>`).join("");

const scenes = secs.map((s, i) => s && { i, page: mean(s.page), data: mean(s.data) }).filter(Boolean).sort((a, b) => a.page - b.page).slice(0, 10);

writeFileSync(join(OUT, "report.html"), `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Bad Apple check</title>
<style>
  :root { color-scheme: light dark; --bg: #f6f5f2; --fg: #1d1c1a; --mute: #6d6a64; --line: #d9d6cf; --page: #c2410c; --data: #2563eb; --flip: #0000000d; }
  @media (prefers-color-scheme: dark) { :root { --bg: #161614; --fg: #ecebe8; --mute: #9b978f; --line: #34332f; --page: #fb923c; --data: #60a5fa; --flip: #ffffff0d; } }
  body { margin: 0; background: var(--bg); color: var(--fg); font: 15px/1.5 system-ui, sans-serif; }
  main { max-width: 1060px; margin: 0 auto; padding: 40px 24px 80px; }
  h1 { font-size: 22px; margin: 0 0 4px; } h2 { font-size: 16px; margin: 40px 0 12px; }
  .lede { color: var(--mute); margin: 0 0 24px; }
  .stats { display: flex; gap: 40px; } .stats b { display: block; font-size: 28px; font-variant-numeric: tabular-nums; }
  .stats span { color: var(--mute); font-size: 13px; }
  svg { width: 100%; height: auto; display: block; border-bottom: 1px solid var(--line); }
  .key { color: var(--mute); font-size: 13px; margin-top: 6px; } .key i { display: inline-block; width: 14px; height: 3px; vertical-align: middle; margin: 0 4px 0 12px; }
  figure { margin: 0 0 28px; } figcaption { display: flex; gap: 14px; flex-wrap: wrap; font-size: 13px; margin-bottom: 6px; } figcaption span { color: var(--mute); }
  .row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; } .row img { width: 100%; image-rendering: pixelated; display: block; }
  .heads { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; color: var(--mute); font-size: 12px; margin-bottom: 6px; }
  table { border-collapse: collapse; font-variant-numeric: tabular-nums; font-size: 14px; } td, th { padding: 4px 18px 4px 0; text-align: left; } th { color: var(--mute); font-weight: 500; }
</style>
<main>
  <h1>Bad Apple check</h1>
  <p class="lede">${rows.length} frames at full contrast, every ${EVERY === 1 ? "frame" : `${EVERY}nd frame`}, ${VW}×${VH}, scored on the 128×96 grid.</p>
  <div class="stats"><div><b>${pct(pageAcc)}</b><span>page matches the MV</span></div><div><b>${pct(dataAcc)}</b><span>frame data matches the MV</span></div><div><b>${pct(mean(rows.map((r) => r.page.extra)))}</b><span>drawn where it's black</span></div><div><b>${pct(mean(rows.map((r) => r.page.miss)))}</b><span>missing where it's white</span></div></div>
  <h2>Over time</h2>
  <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polyline points="${line("data")}" fill="none" stroke="var(--data)" stroke-width="1.5" vector-effect="non-scaling-stroke"/><polyline points="${line("page")}" fill="none" stroke="var(--page)" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>
  <div class="key">60% to 100%, a point a second<i style="background:var(--page)"></i>page<i style="background:var(--data)"></i>frame data</div>
  <h2>Worst seconds</h2>
  <table><tr><th>at</th><th>page</th><th>data</th></tr>${scenes.map((s) => `<tr><td>${clock(s.i)}</td><td>${pct(s.page)}</td><td>${pct(s.data)}</td></tr>`).join("")}</table>
  <h2>Worst moments</h2>
  <div class="heads"><span>MV</span><span>frame data</span><span>page</span><span>difference: red drawn but black, blue missing</span></div>
  ${worstHtml}
</main>`);
writeFileSync(join(OUT, "scores.json"), JSON.stringify({ page: pageAcc, data: dataAcc, frames: rows.map((r) => ({ f: r.f, page: r.page, data: r.data })) }));

/* MV and page side by side, at the page's pace. */
await new Promise((r) => spawn("ffmpeg", ["-v", "error", "-y", "-ss", String(FROM / FPS), "-i", video, "-i", join(OUT, "page.mp4"),
  "-filter_complex", `[0]fps=${FPS / EVERY},scale=512:384,format=yuv420p[a];[a][1]hstack=shortest=1`, "-c:v", "libx264", "-crf", "24", join(OUT, "compare.mp4")], { stdio: "inherit" }).on("exit", r));
console.error(`wrote ${join(OUT, "report.html")}`);
