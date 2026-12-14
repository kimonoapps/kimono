import { join } from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import { getBook } from "./index";

/*
 * A book as an object, for places that only take a picture (Discord's status): the cover leaning a
 * little, its spine on the left and the page block on top, as Books' own Book3D draws it. 512 px
 * square, transparent around the book. A book without a cover gets a cloth binding with its title.
 */

const SIZE = 512;
const W = 262, H = 392, K = 0.1; /* cover width and height; how much its top edge climbs to the right */
const D = { x: -40, y: -24 }; /* the book's depth, going back to the upper left */
const X0 = (SIZE - (W - D.x)) / 2 - D.x;
const Y0 = (SIZE - (H + W * K - D.y)) / 2 + W * K - D.y;

/* Cloth colours, as Book3D's. */
const cloths = [["#3f4a2c", "#e6ecd6"], ["#5b3242", "#f6dde3"], ["#2f3a52", "#dde4f3"], ["#6b4a22", "#f5e6cf"], ["#3c2f4f", "#e7def3"], ["#26443f", "#d7ece7"], ["#7a3b2e", "#f6ddd5"], ["#424242", "#ececec"]] as const;
function clothOf(key: string) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return cloths[Math.abs(h) % cloths.length];
}

/* Kimono's display face, for the spine (public/fonts; a TTF, which Pango can read where no fonts are installed). */
const FACE = join(process.cwd(), "public/fonts/shippori-mincho-600-latin.ttf");
const SCALE = 2; /* the spine's words are drawn at twice the size, for a sharp downscale */

/** One line of words in Kimono's face, fitted into `width` × `height` px, transparent around. */
async function words(text: string, colour: string, width: number, height: number): Promise<Buffer | null> {
  if (!text.trim()) return null;
  try {
    return await sharp({ text: { text: `<span foreground="${colour}">${esc(text)}</span>`, fontfile: FACE, font: "Shippori Mincho SemiBold", width, height, rgba: true } }).png().toBuffer();
  } catch { return null; }
}

/**
 * What's printed down the spine: the title from the top, the author at the foot, reading downwards
 * as an English spine does. Drawn flat (the spine's width across, its height down), then laid onto it.
 */
async function spineWords(title: string, author: string, ink: string): Promise<string | null> {
  const across = Math.round(-D.x * SCALE), down = H * SCALE;
  const [t, a] = await Promise.all([words(title, ink, Math.round(down * .62), Math.round(across * .42)), words(author, ink, Math.round(down * .26), Math.round(across * .3))]);
  if (!t && !a) return null;
  const layers: OverlayOptions[] = [];
  const turned = async (png: Buffer, top: number) => {
    const r = await sharp(png).rotate(90).png().toBuffer({ resolveWithObject: true });
    layers.push({ input: r.data, left: Math.max(0, Math.round((across - r.info.width) / 2)), top });
  };
  if (t) await turned(t, Math.round(down * .06));
  if (a) {
    const h = (await sharp(a).metadata()).width ?? 0;
    await turned(a, Math.round(down * .94 - h));
  }
  const png = await sharp({ create: { width: across, height: down, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(layers).png().toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}

/** Light words on a dark spine, dark on a light one. */
function inkFor(colour: string): string {
  const n = parseInt(colour.slice(1), 16);
  const lum = .2126 * (n >> 16) + .7152 * ((n >> 8) & 255) + .0722 * (n & 255);
  return lum < 120 ? "#f1e9d8" : "#2a221d";
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const pt = (x: number, y: number) => `${x.toFixed(1)},${y.toFixed(1)}`;
const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;

async function coverOf(url: string | null): Promise<{ data: string; spine: string } | null> {
  if (!url) return null;
  try {
    const answer = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!answer.ok) return null;
    const image = sharp(Buffer.from(await answer.arrayBuffer()));
    const png = await image.clone().resize(W * 2, H * 2, { fit: "cover" }).png().toBuffer();
    /* The spine takes the cover's colour, darker, as a binding wrapping round. */
    const { dominant } = await image.stats();
    return { data: `data:image/png;base64,${png.toString("base64")}`, spine: hex(dominant.r * .55, dominant.g * .55, dominant.b * .55) };
  } catch { return null; }
}

function svgOf(title: string, author: string, key: string, cover: { data: string; spine: string } | null, printed: string | null): string {
  const [cloth, ink] = clothOf(key);
  const tl = [X0, Y0], tr = [X0 + W, Y0 - W * K], br = [X0 + W, Y0 - W * K + H], bl = [X0, Y0 + H];
  const back = (p: number[]) => [p[0] + D.x, p[1] + D.y];
  const spine = cover?.spine ?? cloth;
  /* The face maps the flat cover onto the leaning one: x stays, y climbs K for every x. */
  const face = `matrix(1 ${-K} 0 1 ${X0} ${Y0})`;
  const lines = Array.from({ length: 9 }, (_, i) => {
    const f = (i + 1) / 10;
    const a = [tl[0] + D.x * f, tl[1] + D.y * f], b = [tr[0] + D.x * f, tr[1] + D.y * f];
    return `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="#d9cfbb" stroke-width="1"/>`;
  }).join("");
  const words = title.length > 40 ? `${title.slice(0, 39)}…` : title;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
  <defs>
    <linearGradient id="light" x1="0" x2="1" y1="0" y2="0">
      <stop offset="0" stop-color="#000" stop-opacity=".28"/><stop offset=".06" stop-color="#fff" stop-opacity=".14"/>
      <stop offset=".12" stop-color="#000" stop-opacity=".06"/><stop offset="1" stop-color="#000" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="spine" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".25"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
    <radialGradient id="shade" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
    <clipPath id="face"><rect x="0" y="0" width="${W}" height="${H}" rx="3"/></clipPath>
  </defs>
  <ellipse cx="${SIZE / 2}" cy="${(bl[1] + br[1]) / 2 + 6}" rx="${W * .62}" ry="18" fill="url(#shade)"/>
  <polygon points="${[back(tl), tl, bl, back(bl)].map((p) => pt(p[0], p[1])).join(" ")}" fill="${spine}"/>
  <polygon points="${[back(tl), tl, bl, back(bl)].map((p) => pt(p[0], p[1])).join(" ")}" fill="url(#spine)"/>
  ${printed ? `<image x="0" y="0" width="${-D.x}" height="${H}" transform="matrix(1 ${(D.y / D.x).toFixed(3)} 0 1 ${back(tl)[0].toFixed(1)} ${back(tl)[1].toFixed(1)})" xlink:href="${printed}"/>` : ""}
  <polygon points="${[back(tl), back(tr), tr, tl].map((p) => pt(p[0], p[1])).join(" ")}" fill="#f4eee1"/>
  ${lines}
  <g transform="${face}">
    <g clip-path="url(#face)">
      ${cover
        ? `<image x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice" xlink:href="${cover.data}"/>`
        : `<rect width="${W}" height="${H}" fill="${cloth}"/>
           <text x="${W / 2}" y="${H * .38}" text-anchor="middle" font-family="Georgia, serif" font-size="26" fill="${ink}">${esc(words)}</text>
           <text x="${W / 2}" y="${H * .38 + 40}" text-anchor="middle" font-family="Georgia, serif" font-size="17" fill="${ink}" opacity=".8">${esc(author)}</text>`}
      <rect width="${W}" height="${H}" fill="url(#light)"/>
    </g>
  </g>
</svg>`;
}

const made = new Map<string, Buffer>();

/** The PNG for the book with [key], or null for a book Kimono doesn't know. */
export async function bookArt(key: string): Promise<Buffer | null> {
  const kept = made.get(key);
  if (kept) return kept;
  const book = getBook(key);
  if (!book) return null;
  const cover = await coverOf(book.cover);
  const author = book.authors[0] ?? "";
  const printed = await spineWords(book.title, author, inkFor(cover?.spine ?? clothOf(key)[0]));
  const png = await sharp(Buffer.from(svgOf(book.title, author, key, cover, printed))).png().toBuffer();
  if (made.size > 200) made.delete(made.keys().next().value!);
  made.set(key, png);
  return png;
}
