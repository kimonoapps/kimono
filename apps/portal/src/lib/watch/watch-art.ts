import "server-only";
import { join } from "node:path";
import sharp from "sharp";
import { image, watchDb } from "./index";
import { getTitle } from "./model";

/*
 * A show or film as an object, for places that only take a picture (Discord's status): a DVD case
 * standing like Books' book (lib/books/book-art.ts), the same lean, light and shadow. The paper insert
 * sits under the case's clear sleeve and wraps round the spine, where the title is printed; the black
 * plastic shows as a thin rim, the hinge groove near the spine and the case's top. 512 px square,
 * transparent around the case.
 */

const SIZE = 512;
const W = 266, H = 376, K = 0.1; /* front width and height (a DVD case's 135 × 190); how much its top edge climbs to the right */
const D = { x: -30, y: -18 }; /* the case's depth, going back to the upper left */
const RIM = 5; /* the plastic around the insert */
const LIP = 7; /* the plastic at the spine's top and foot */
const HINGE = 13; /* how far in from the spine the front's hinge groove runs */
const X0 = (SIZE - (W - D.x)) / 2 - D.x;
const Y0 = (SIZE - (H + W * K - D.y)) / 2 + W * K - D.y;

const PLASTIC = "#1f2228", TOP = "#3a3e47";

/* Kimono's display face, for the spine (as Books' spine). */
const FACE = join(process.cwd(), "public/fonts/shippori-mincho-600-latin.ttf");

const pt = (p: number[]) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;

/** The poster as a data URL, and the insert's colour for the spine; null when the title has none. */
async function posterOf(path: string | null): Promise<{ data: string; spine: string } | null> {
  if (!path?.startsWith("/")) return null;
  try {
    const answer = await image("w500", path.slice(1).split("/"));
    if (!answer.ok) return null;
    const picture = sharp(Buffer.from(await answer.arrayBuffer()));
    const png = await picture.clone().resize((W - 2 * RIM) * 2, (H - 2 * RIM) * 2, { fit: "cover" }).png().toBuffer();
    const { dominant } = await picture.stats();
    return { data: `data:image/png;base64,${png.toString("base64")}`, spine: hex(dominant.r * .6, dominant.g * .6, dominant.b * .6) };
  } catch { return null; }
}

/** Light words on a dark spine, dark on a light one. */
function inkFor(colour: string): string {
  const n = parseInt(colour.slice(1), 16);
  const lum = .2126 * (n >> 16) + .7152 * ((n >> 8) & 255) + .0722 * (n & 255);
  return lum < 120 ? "#f1e9d8" : "#2a221d";
}

/** The title printed down the spine, reading downwards, drawn flat (the spine's width across, its height down) at twice the size. */
async function spineWords(name: string, ink: string): Promise<string | null> {
  if (!name.trim()) return null;
  const across = -D.x * 2, down = (H - 2 * LIP) * 2;
  try {
    const flat = await sharp({ text: { text: `<span foreground="${ink}">${esc(name)}</span>`, fontfile: FACE, font: "Shippori Mincho SemiBold", width: Math.round(down * .8), height: Math.round(across * .46), rgba: true } }).png().toBuffer();
    const r = await sharp(flat).rotate(90).png().toBuffer({ resolveWithObject: true });
    const png = await sharp({ create: { width: across, height: down, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: r.data, left: Math.max(0, Math.round((across - r.info.width) / 2)), top: Math.round(down * .06) }]).png().toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch { return null; }
}

function svgOf(name: string, poster: { data: string; spine: string } | null, printed: string | null): string {
  const tl = [X0, Y0], tr = [X0 + W, Y0 - W * K], br = [X0 + W, Y0 - W * K + H], bl = [X0, Y0 + H];
  const back = (p: number[]) => [p[0] + D.x, p[1] + D.y];
  const face = `matrix(1 ${-K} 0 1 ${X0} ${Y0})`;
  /* The spine maps a flat strip (its width across, its height down) onto the side going back. */
  const side = `matrix(${(-D.x / -D.x).toFixed(3)} ${(D.y / D.x).toFixed(3)} 0 1 ${back(tl)[0].toFixed(1)} ${back(tl)[1].toFixed(1)})`;
  const sw = -D.x, iw = W - 2 * RIM, ih = H - 2 * RIM;
  const insert = poster?.spine ?? "#3a3d45";
  const words = name.length > 40 ? `${name.slice(0, 39)}…` : name;
  /* The hinge's knuckles along the top, going back. */
  const knuckles = [.3, .7].map((f) => {
    const a = [tl[0] + D.x * f, tl[1] + D.y * f], b = [tl[0] + D.x * f + 26, tl[1] + D.y * f - 26 * K];
    return `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="#000" stroke-opacity=".45" stroke-width="1.5"/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
  <defs>
    <linearGradient id="light" x1="0" x2="1" y1="0" y2="0">
      <stop offset="0" stop-color="#000" stop-opacity=".2"/><stop offset=".08" stop-color="#fff" stop-opacity=".08"/>
      <stop offset=".14" stop-color="#000" stop-opacity=".03"/><stop offset="1" stop-color="#000" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="sleeve" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".34" stop-color="#fff" stop-opacity=".05"/>
      <stop offset=".36" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="spine" x1="0" x2="1" y1="0" y2="0">
      <stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset=".55" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#000" stop-opacity=".15"/>
    </linearGradient>
    <radialGradient id="shade" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
    <clipPath id="front"><rect x="0" y="0" width="${W}" height="${H}" rx="9"/></clipPath>
    <clipPath id="window"><rect x="${RIM}" y="${RIM}" width="${iw}" height="${ih}" rx="4"/></clipPath>
    <clipPath id="strip"><rect x="0" y="0" width="${sw}" height="${H}" rx="4"/></clipPath>
  </defs>
  <ellipse cx="${SIZE / 2}" cy="${(bl[1] + br[1]) / 2 + 6}" rx="${W * .62}" ry="18" fill="url(#shade)"/>
  <g transform="${side}">
    <g clip-path="url(#strip)">
      <rect width="${sw}" height="${H}" fill="${PLASTIC}"/>
      <rect x="1.5" y="${LIP}" width="${sw - 3}" height="${H - 2 * LIP}" fill="${insert}"/>
      ${printed ? `<image x="0" y="${LIP}" width="${sw}" height="${H - 2 * LIP}" xlink:href="${printed}"/>` : ""}
      <rect width="${sw}" height="${H}" fill="url(#spine)"/>
    </g>
  </g>
  <polygon points="${[back(tl), back(tr), tr, tl].map(pt).join(" ")}" fill="${TOP}" stroke="${TOP}" stroke-width="1" stroke-linejoin="round"/>
  ${knuckles}
  <g transform="${face}">
    <rect width="${HINGE}" height="${H}" fill="${PLASTIC}"/>
    <g clip-path="url(#front)">
      <rect width="${W}" height="${H}" fill="${PLASTIC}"/>
      <g clip-path="url(#window)">
        ${poster
          ? `<image x="${RIM}" y="${RIM}" width="${iw}" height="${ih}" preserveAspectRatio="xMidYMid slice" xlink:href="${poster.data}"/>`
          : `<rect x="${RIM}" y="${RIM}" width="${iw}" height="${ih}" fill="${insert}"/>
             <text x="${W / 2}" y="${H * .42}" text-anchor="middle" font-family="Georgia, serif" font-size="26" fill="#ece8df">${esc(words)}</text>`}
      </g>
      <rect x="${HINGE - 1.5}" y="0" width="3" height="${H}" fill="#000" fill-opacity=".5"/>
      <rect x="${HINGE + 1.5}" y="0" width="1.5" height="${H}" fill="#fff" fill-opacity=".22"/>
      <rect width="${W}" height="${H}" fill="url(#light)"/>
      <rect width="${W}" height="${H}" fill="url(#sleeve)"/>
      <rect x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="8.5" fill="none" stroke="#fff" stroke-opacity=".12" stroke-width="1.5"/>
    </g>
  </g>
</svg>`;
}

const made = new Map<string, Buffer>();

/** The PNG for the title with [id], or null for a title Kimono doesn't know. */
export async function watchArt(id: string): Promise<Buffer | null> {
  const kept = made.get(id);
  if (kept) return kept;
  const title = getTitle(watchDb(), id);
  if (!title) return null;
  const poster = await posterOf(title.poster);
  const printed = await spineWords(title.name, inkFor(poster?.spine ?? "#3a3d45"));
  const png = await sharp(Buffer.from(svgOf(title.name, poster, printed))).png().toBuffer();
  if (made.size > 200) made.delete(made.keys().next().value!);
  made.set(id, png);
  return png;
}
