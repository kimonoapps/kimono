import "server-only";
import sharp from "sharp";
import { image, watchDb } from "./index";
import { getTitle } from "./model";

/*
 * A show or film as an object, for places that only take a picture (Discord's status): a disc case
 * standing like Books' book (lib/books/book-art.ts), the same lean, light and shadow. The poster sits
 * under the case's clear sleeve, framed by its dark plastic, with the spine on the left and the top
 * edge behind. 512 px square, transparent around the case.
 */

const SIZE = 512;
const W = 272, H = 384, K = 0.1; /* front width and height; how much its top edge climbs to the right */
const D = { x: -28, y: -17 }; /* the case's depth, going back to the upper left: slimmer than a book */
const RIM = 9; /* the plastic around the poster */
const X0 = (SIZE - (W - D.x)) / 2 - D.x;
const Y0 = (SIZE - (H + W * K - D.y)) / 2 + W * K - D.y;

const PLASTIC = "#24272e", EDGE = "#40444d";

const pt = (p: number[]) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;

/** The poster as a data URL, from Kimono's image cache; null when the title has none. */
async function posterOf(path: string | null): Promise<string | null> {
  if (!path?.startsWith("/")) return null;
  try {
    const answer = await image("w500", path.slice(1).split("/"));
    if (!answer.ok) return null;
    const png = await sharp(Buffer.from(await answer.arrayBuffer())).resize((W - 2 * RIM) * 2, (H - 2 * RIM) * 2, { fit: "cover" }).png().toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch { return null; }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function svgOf(name: string, poster: string | null): string {
  const tl = [X0, Y0], tr = [X0 + W, Y0 - W * K], br = [X0 + W, Y0 - W * K + H], bl = [X0, Y0 + H];
  const back = (p: number[]) => [p[0] + D.x, p[1] + D.y];
  const face = `matrix(1 ${-K} 0 1 ${X0} ${Y0})`;
  const iw = W - 2 * RIM, ih = H - 2 * RIM;
  const words = name.length > 40 ? `${name.slice(0, 39)}…` : name;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
  <defs>
    <linearGradient id="light" x1="0" x2="1" y1="0" y2="0">
      <stop offset="0" stop-color="#000" stop-opacity=".22"/><stop offset=".05" stop-color="#fff" stop-opacity=".1"/>
      <stop offset=".12" stop-color="#000" stop-opacity=".04"/><stop offset="1" stop-color="#000" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="sleeve" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".38" stop-color="#fff" stop-opacity=".03"/>
      <stop offset=".4" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="spine" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".3"/><stop offset=".7" stop-color="#fff" stop-opacity=".06"/><stop offset="1" stop-color="#000" stop-opacity=".1"/></linearGradient>
    <radialGradient id="shade" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
    <clipPath id="front"><rect x="0" y="0" width="${W}" height="${H}" rx="7"/></clipPath>
    <clipPath id="window"><rect x="${RIM}" y="${RIM}" width="${iw}" height="${ih}" rx="2"/></clipPath>
  </defs>
  <ellipse cx="${SIZE / 2}" cy="${(bl[1] + br[1]) / 2 + 6}" rx="${W * .62}" ry="18" fill="url(#shade)"/>
  <polygon points="${[back(tl), tl, bl, back(bl)].map(pt).join(" ")}" fill="${PLASTIC}" stroke="${PLASTIC}" stroke-width="1" stroke-linejoin="round"/>
  <polygon points="${[back(tl), tl, bl, back(bl)].map(pt).join(" ")}" fill="url(#spine)"/>
  <polygon points="${[back(tl), back(tr), tr, tl].map(pt).join(" ")}" fill="${EDGE}" stroke="${EDGE}" stroke-width="1" stroke-linejoin="round"/>
  <g transform="${face}">
    <g clip-path="url(#front)">
      <rect width="${W}" height="${H}" fill="${PLASTIC}"/>
      <g clip-path="url(#window)">
        ${poster
          ? `<image x="${RIM}" y="${RIM}" width="${iw}" height="${ih}" preserveAspectRatio="xMidYMid slice" xlink:href="${poster}"/>`
          : `<rect x="${RIM}" y="${RIM}" width="${iw}" height="${ih}" fill="#3a3d45"/>
             <text x="${W / 2}" y="${H * .42}" text-anchor="middle" font-family="Georgia, serif" font-size="26" fill="#ece8df">${esc(words)}</text>`}
      </g>
      <rect width="${W}" height="${H}" fill="url(#light)"/>
      <rect width="${W}" height="${H}" fill="url(#sleeve)"/>
      <rect x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="6.5" fill="none" stroke="#fff" stroke-opacity=".1" stroke-width="1.5"/>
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
  const png = await sharp(Buffer.from(svgOf(title.name, await posterOf(title.poster)))).png().toBuffer();
  if (made.size > 200) made.delete(made.keys().next().value!);
  made.set(id, png);
  return png;
}
