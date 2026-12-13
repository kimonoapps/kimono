/*
 * Kimono's own tab icon: the branch in sakura red with no square (plum on paper for the phone's home screen),
 * drawn again for each size rather than shrunk — the stem and twigs thicken as the
 * square gets smaller.
 * Writes public/brand/favicon.svg, favicon-16/32/48.png, favicon.ico and
 * apple-touch-icon.png, and the iPhone app's icon. Run after changing the drawing:
 *
 *   node scripts/brand-favicons.mjs
 */
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const sharp = createRequire(import.meta.url)("sharp");
const out = join(here, "../public/brand");

const PLUM = "#4e2b37";
/* The tab icon has no square behind it, so it takes a sakura red that reads on a light and a dark tab strip alike. */
const TAB = "#c04d68";
const GROUND = "#f7f1e8";
/* The branch as Kata draws it (packages/ui/src/bloom.tsx), one outline in a 1 12 111 106 box. The stem and twigs get sturdier as the icon gets smaller; the blossom stays as it is. */
const branch = {
  fine: "M91.4 43.4 L93.1 43.5 L94 43.5 L95.7 43.2 L96.5 43 L97.3 42.8 L98.1 42.4 L98.8 42 L99.5 41.6 L100.1 41 L100.8 40.3 L101.5 39.3 L102.1 38.4 L102.5 37.6 L103.1 36.4 L103.5 35.1 L103.8 34.1 L103.2 33.2 L102.5 32.4 L101.6 31.5 L100.8 30.8 L99.9 30.1 L98.6 29.4 L97.8 28.9 L96.9 28.6 L95.9 28.4 L95 28.2 L94.1 28.1 L93.2 28.1 L92.3 28.1 L91.4 28.3 L90.5 28.5 L89.6 28.7 L88.7 29.1 L87.7 29.5 L88.6 28 L88.9 27.1 L89.5 25.4 L89.7 24.6 L89.9 22.9 L89.9 22 L89.8 21.2 L89.7 20.4 L89.5 19.6 L89.2 18.8 L88.4 17.3 L87.7 16.3 L86.8 15.3 L86.1 14.6 L85.1 13.8 L83.9 13 L82.9 13.3 L81.7 13.8 L80.6 14.4 L79.6 15 L79 15.5 L77.9 16.4 L77.3 17.1 L76.7 17.9 L76.2 18.7 L75.7 19.5 L75.3 20.4 L75 21.3 L74.8 22.2 L74.6 23.1 L74.5 24 L74.4 25 L74.4 25.9 L74.5 26.9 L74.7 28 L74 27.2 L72.7 25.8 L71.3 24.7 L70.6 24.2 L69 23.4 L68.2 23.1 L67.4 22.9 L66.5 22.7 L65.7 22.6 L64.8 22.6 L64 22.6 L62.7 22.9 L61.1 23.5 L59.9 24.1 L59.1 24.6 L57.9 25.4 L56.8 26.3 L56.8 27.3 L56.9 28.7 L57.2 30 L57.5 31.1 L57.8 31.9 L58.4 33.2 L58.9 34.1 L59.4 34.9 L60 35.6 L60.7 36.3 L61.4 36.9 L62.2 37.5 L63 38 L63.8 38.4 L64.7 38.8 L65.6 39.1 L66.5 39.3 L68.3 39.6 L67.1 40.2 L65.5 41.1 L64.1 42.2 L62.9 43.4 L62.3 44.1 L61.8 44.8 L61.4 45.5 L61.1 46.3 L60.8 47.1 L60.5 47.9 L60.4 48.9 L60.4 50.5 L60.6 52.1 L60.8 53.1 L61 54 L61.6 55.6 L62.8 56 L64.2 56.3 L65.5 56.4 L67.1 56.3 L63.5 61.4 L59.6 66.5 L59.1 67 L58.5 67.2 L57.9 67.3 L57.3 67.2 L56.9 67.1 L56.4 66.8 L56.1 66.5 L55.8 66.1 L51.8 56.2 L50.7 54.1 L48.6 50.1 L48.3 49.9 L47.9 49.9 L45.9 51 L45.8 51.3 L45.8 51.6 L47.3 54.4 L49.5 58.9 L50.5 61.1 L51.3 63.5 L52.3 67.6 L52.7 70.2 L53.1 74.1 L53 74.7 L52.8 75.2 L52.6 75.6 L51 77.6 L48.4 80.5 L46.3 82.8 L43.7 85.5 L40.9 88 L37.6 90.8 L34.3 93.5 L31.4 95.7 L29.1 97.3 L26.7 98.8 L24.8 99.9 L22.2 101.2 L19.6 102.4 L16.9 103.5 L13.4 104.8 L9.6 106.2 L9.4 106.3 L9.2 106.6 L9.3 106.9 L13 116.7 L13.1 116.9 L13.4 117 L13.7 117 L17.1 115.5 L20.1 114 L23.7 111.9 L27.8 109.3 L31.7 106.6 L35.5 103.8 L38.9 101.1 L39.3 100.8 L39.7 100.7 L41.2 100.4 L42.6 100.4 L44.1 100.7 L45.4 101.1 L46.8 101.7 L48.1 102.4 L50 103.9 L51.5 105.3 L51.8 105.4 L52.2 105.2 L53.7 103.7 L53.8 103.4 L53.8 103.1 L53.1 102.4 L52.2 101.6 L50 99.9 L48.2 98.8 L46.3 97.9 L45.8 97.5 L45.3 96.9 L45.2 96.1 L45.2 95.4 L45.5 94.7 L45.8 94.3 L50.8 88.9 L53.4 85.8 L55 83.9 L56.5 82 L59 78.6 L62.8 72.8 L67.6 65.2 L70.9 59.5 L74.6 53 L75.7 51.8 L76.3 51 L76.8 50.2 L77.6 48.7 L77.7 50 L77.9 50.8 L78.4 52.6 L78.7 53.4 L79.4 54.9 L79.9 55.6 L80.4 56.2 L81 56.8 L81.6 57.4 L82.3 57.9 L83 58.3 L84.5 58.9 L85.7 59.3 L86.7 59.4 L88 59.6 L89.3 59.6 L90.7 59.5 L91.4 58.7 L91.9 57.8 L92.3 57 L92.7 56 L93.1 54.9 L93.3 54.1 L93.5 53.1 L93.6 52.2 L93.6 51.2 L93.6 50.3 L93.4 49.4 L93.2 48.5 L92.9 47.6 L92.6 46.7 L92.2 45.9 L91.7 45.1 L91.1 44.4 L90.1 43.2Z",
  small: "M91.6 43 L93.3 43.1 L94.2 43.1 L95.9 42.9 L96.7 42.7 L97.4 42.4 L98.2 42.1 L98.9 41.7 L99.6 41.2 L100.2 40.7 L100.9 40 L101.6 39 L102.1 38.1 L102.6 37.3 L103.1 36.1 L103.6 34.8 L103.8 33.8 L103.2 32.9 L102.6 32.2 L101.7 31.3 L100.9 30.6 L100 29.9 L98.8 29.2 L97.9 28.8 L97 28.4 L96.1 28.2 L95.2 28 L94.3 27.9 L93.4 27.9 L92.5 27.9 L91.6 28.1 L90.7 28.3 L89.8 28.5 L88.9 28.9 L88 29.3 L88.8 27.8 L89.2 27 L89.7 25.3 L89.9 24.4 L90.1 22.8 L90.1 21.9 L90.1 21.1 L89.9 20.3 L89.7 19.5 L89.5 18.7 L88.7 17.3 L87.9 16.3 L87.1 15.3 L86.4 14.6 L85.4 13.8 L84.2 13 L83.3 13.3 L82.1 13.8 L80.9 14.4 L80 15 L79.4 15.5 L78.3 16.4 L77.7 17.1 L77.1 17.8 L76.5 18.6 L76.1 19.4 L75.7 20.3 L75.4 21.2 L75.2 22.1 L75 23 L74.9 23.9 L74.8 24.8 L74.9 25.8 L74.9 26.7 L75.1 27.8 L74.5 27 L73.2 25.7 L71.8 24.6 L71 24.1 L69.5 23.3 L68.7 23 L67.9 22.8 L67 22.6 L66.2 22.5 L65.4 22.5 L64.5 22.5 L63.3 22.8 L61.7 23.4 L60.5 23.9 L59.7 24.4 L58.6 25.2 L57.5 26.1 L57.5 27.2 L57.6 28.5 L57.8 29.8 L58.1 30.9 L58.4 31.6 L59 32.9 L59.5 33.8 L60 34.6 L60.6 35.3 L61.3 36 L62 36.6 L62.7 37.2 L63.5 37.7 L64.4 38.1 L65.2 38.5 L66.1 38.8 L67.1 39 L68.8 39.3 L67.6 39.8 L66 40.8 L64.6 41.8 L64 42.4 L62.9 43.7 L62.4 44.4 L62 45.1 L61.6 45.9 L61.3 46.7 L61.1 47.5 L61 48.4 L61 49.4 L61 50.3 L61.1 51.3 L61.3 52.3 L61.5 53.2 L61.8 54.2 L62.2 55.1 L63.2 55.4 L64.1 55.6 L65 55.8 L66.1 55.8 L63 60 L59.3 65 L59 65.3 L58.8 65.4 L58.4 65.4 L58.2 65.4 L57.8 65.2 L57.6 64.8 L56.8 62.9 L56.1 61.3 L54.4 57.1 L53.6 55.2 L52.4 52.8 L50.2 48.8 L49.9 48.5 L49.5 48.3 L49 48.1 L48.5 48.2 L48 48.3 L46.2 49.4 L45.7 49.8 L45.4 50.2 L45.3 50.6 L45.3 51.1 L45.4 51.5 L47 54.7 L49.1 58.9 L50 61 L50.8 63.3 L51.7 66.8 L52.1 69 L52.3 70.6 L52.5 73.3 L52.5 73.6 L52.4 73.8 L52.2 74.1 L50.2 76.6 L47.7 79.4 L45.7 81.6 L43.1 84.2 L40.4 86.6 L37.7 88.9 L34.4 91.6 L31.6 93.7 L29.3 95.2 L27 96.7 L25.2 97.7 L22.8 99 L20.2 100.2 L17.6 101.2 L14.1 102.5 L10.3 103.9 L9.9 104.1 L9.7 104.3 L9.4 104.7 L9.2 105.1 L9.2 105.6 L9.3 106 L13 115.9 L13.4 116.4 L13.8 116.8 L14.3 116.9 L14.8 117 L15.3 116.9 L18.8 115.4 L20.3 114.6 L22.5 113.4 L24.7 112.2 L26.8 110.9 L29.5 109.1 L32.7 106.9 L36.6 104.2 L38.5 102.7 L40.5 101 L40.8 100.8 L42.1 100.6 L43 100.6 L44.4 100.8 L45.2 101 L46.7 101.5 L47.9 102.2 L49.6 103.5 L50.5 104.3 L51.3 105.1 L51.7 105.3 L52.2 105.5 L52.7 105.5 L53.3 105.3 L53.7 105 L55.3 103.5 L55.6 103.1 L55.7 102.7 L55.8 102.2 L55.7 101.8 L55.5 101.4 L55.1 100.8 L54 99.8 L52.9 98.9 L51.6 97.9 L49.7 96.7 L47.5 95.7 L47.3 95.4 L47.2 95.1 L47.2 94.7 L47.3 94.3 L51.9 89.4 L55 85.8 L56.6 83.9 L58.1 81.9 L60.6 78.5 L64.4 72.8 L69.6 64.4 L72 60.4 L75.8 53.6 L78.1 49.7 L78.5 51.2 L78.7 52.1 L79.4 53.6 L79.8 54.4 L80.3 55.1 L80.8 55.7 L81.3 56.3 L81.9 56.9 L82.6 57.4 L83.3 57.8 L84.2 58.2 L85.4 58.6 L86.3 58.8 L87.6 59 L88.6 59 L89.9 59 L91 58.9 L91.6 58.1 L92.1 57.2 L92.5 56.4 L92.9 55.5 L93.3 54.4 L93.5 53.6 L93.7 52.6 L93.8 51.7 L93.8 50.7 L93.7 49.8 L93.6 48.9 L93.4 48 L93.1 47.2 L92.8 46.3 L92.4 45.5 L91.9 44.7 L91.4 44 L90.3 42.8Z",
  tiny: "M91.8 42.7 L93.5 42.8 L94.4 42.7 L96 42.5 L96.8 42.3 L97.6 42 L98.3 41.7 L99 41.3 L99.7 40.9 L100.3 40.4 L100.9 39.6 L101.7 38.6 L102.2 37.8 L102.7 37 L103.2 35.8 L103.6 34.5 L103.9 33.6 L103.3 32.7 L102.7 31.9 L101.8 31 L101 30.4 L100.1 29.7 L98.9 29 L98 28.6 L97.1 28.2 L96.2 28 L95.3 27.8 L94.5 27.7 L93.6 27.7 L92.7 27.8 L91.8 27.9 L90.9 28.1 L90 28.3 L89.2 28.7 L88.2 29.1 L89 27.6 L89.4 26.8 L90 25.1 L90.1 24.3 L90.3 22.6 L90.3 21.8 L90.3 21 L90.1 20.2 L89.9 19.4 L89.7 18.6 L88.9 17.2 L88.2 16.2 L87.3 15.3 L86.6 14.6 L85.6 13.8 L84.5 13 L83.6 13.3 L82.4 13.8 L81.2 14.4 L80.3 15 L79.7 15.4 L78.7 16.3 L78 17 L77.4 17.8 L76.9 18.6 L76.5 19.4 L76.1 20.2 L75.8 21.1 L75.6 21.9 L75.4 22.8 L75.3 23.8 L75.2 24.7 L75.2 25.6 L75.3 26.6 L75.5 27.7 L74.9 26.8 L73.6 25.5 L72.2 24.4 L71.5 23.9 L69.9 23.2 L69.2 22.9 L68.3 22.6 L67.5 22.5 L66.7 22.4 L65.9 22.4 L65.1 22.4 L63.8 22.7 L62.3 23.2 L61.1 23.8 L60.2 24.3 L59.1 25.1 L58.1 26 L58.1 27 L58.2 28.3 L58.4 29.6 L58.7 30.7 L59 31.4 L59.6 32.7 L60.1 33.6 L60.6 34.3 L61.2 35.1 L61.9 35.7 L62.6 36.3 L63.3 36.9 L64.1 37.4 L64.9 37.8 L65.7 38.2 L66.6 38.4 L67.5 38.7 L69.3 39 L68.1 39.5 L66.5 40.4 L65.2 41.5 L64.5 42.1 L63.4 43.3 L62.9 44 L62.5 44.8 L62.2 45.5 L61.9 46.3 L61.7 47.1 L61.6 48 L61.5 49 L61.6 49.9 L61.7 50.8 L61.8 51.8 L62.1 52.7 L62.4 53.7 L62.7 54.6 L63.9 55 L65.1 55.2 L62 59.4 L59.2 63.3 L56.1 55.8 L55.3 53.9 L54.3 52 L52.3 48.3 L52 47.8 L51.8 47.5 L51.2 47 L50.5 46.6 L49.7 46.5 L49.1 46.5 L48.6 46.7 L48.1 46.9 L46.2 47.9 L45.9 48.1 L45.5 48.5 L45.1 49 L44.9 49.8 L44.8 50.5 L44.9 51.3 L45.1 51.8 L46.6 54.6 L48.7 58.9 L49.5 60.9 L50.3 62.8 L51 66 L51.5 68.2 L51.7 69.8 L51.9 72.6 L49.5 75.6 L47.5 77.8 L45.5 79.9 L43 82.5 L40.4 84.8 L37.2 87.5 L34 90.1 L31.3 92.1 L29.1 93.6 L27.4 94.6 L25.6 95.6 L23.2 96.8 L20.8 98 L18.2 99 L14.8 100.3 L10.9 101.7 L10.4 102 L9.8 102.5 L9.4 103.1 L9.2 103.9 L9.1 104.6 L9.2 105.2 L13 115.1 L13.2 115.5 L13.6 116 L14.2 116.5 L14.9 116.9 L15.6 117 L16.4 116.9 L17.2 116.7 L19.6 115.6 L22.7 114.1 L24.9 112.9 L27 111.6 L29.7 109.9 L33.1 107.7 L35.6 105.9 L38.2 104.1 L40.1 102.6 L42 100.9 L43.3 100.8 L44.5 100.9 L45.3 101 L46.7 101.5 L47.7 102 L48.8 102.8 L50.1 103.9 L51.3 105 L51.8 105.3 L52.4 105.5 L53.1 105.6 L53.9 105.5 L54.6 105.2 L55.2 104.8 L56.9 103.2 L57.2 102.8 L57.4 102.3 L57.6 101.8 L57.6 101.2 L57.5 100.4 L57.3 99.8 L56.9 99.2 L56.1 98.4 L55 97.4 L53.6 96.4 L52.5 95.6 L51.4 94.9 L50.4 94.3 L49.3 93.8 L53.5 89.3 L56.6 85.7 L58.2 83.8 L59.7 81.8 L62.2 78.4 L66 72.7 L71.1 64.4 L74 59.6 L77.2 53.8 L78.9 51 L79.4 52.4 L79.7 53.2 L80.1 53.9 L80.6 54.6 L81.1 55.2 L81.6 55.8 L82.2 56.3 L82.9 56.8 L83.6 57.3 L84.4 57.6 L85.3 57.9 L86.3 58.2 L87.2 58.3 L88.2 58.4 L89.5 58.5 L90.8 58.4 L91.2 58.4 L91.8 57.6 L92.3 56.7 L92.7 55.9 L93.1 55 L93.5 53.9 L93.7 53.1 L93.8 52.2 L94 51.2 L94 50.3 L93.9 49.4 L93.8 48.5 L93.6 47.6 L93.3 46.8 L93 45.9 L92.5 45.1 L92.1 44.3 L91.6 43.6 L90.5 42.5Z",
};
const box = { x0: 1, y0: 12, x1: 112, y1: 118 };

/* which line, margin inside the square, corner radius */
const drawings = {
  tiny: { line: "tiny", margin: 0, ink: TAB },
  small: { line: "small", margin: 1, ink: TAB },
  large: { line: "fine", margin: 16, radius: 0, ground: GROUND, ink: PLUM },
};

function svg({ line, margin, radius = 0, ground, ink }) {
  const scale = (100 - 2 * margin) / Math.max(box.x1 - box.x0, box.y1 - box.y0);
  const dx = (100 - (box.x1 - box.x0) * scale) / 2 - box.x0 * scale;
  const dy = (100 - (box.y1 - box.y0) * scale) / 2 - box.y0 * scale;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">`
    + (ground ? `<rect width="100" height="100" rx="${radius}" fill="${ground}"/>` : "")
    + `<path fill="${ink}" transform="translate(${dx.toFixed(2)} ${dy.toFixed(2)}) scale(${scale.toFixed(4)})" d="${branch[line]}"/>`
    + `</svg>`;
}

const png = (drawing, size) => sharp(Buffer.from(svg(drawings[drawing])), { density: Math.ceil((size / 100) * 72 * 4) }).resize(size, size).png().toBuffer();

writeFileSync(join(out, "favicon.svg"), `<!-- Kimono's branch in sakura red, no square behind it (scripts/brand-favicons.mjs). -->\n${svg(drawings.small)}\n`);
const icons = { 16: await png("tiny", 16), 32: await png("small", 32), 48: await png("small", 48) };
for (const [size, data] of Object.entries(icons)) writeFileSync(join(out, `favicon-${size}.png`), data);
writeFileSync(join(out, "apple-touch-icon.png"), await png("large", 180));
/* The iPhone app's icon is the same plum branch on paper; iOS wants it opaque. */
writeFileSync(join(here, "../../compose/iosApp/Kimono/Assets.xcassets/AppIcon.appiconset/icon-1024.png"),
  await sharp(Buffer.from(svg(drawings.large)), { density: Math.ceil((1024 / 100) * 72 * 4) }).resize(1024, 1024).flatten({ background: GROUND }).png().toBuffer());

/* An .ico is a directory of PNGs. */
const entries = Object.entries(icons);
const header = Buffer.alloc(6 + 16 * entries.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(entries.length, 4);
let offset = header.length;
entries.forEach(([size, data], index) => {
  const at = 6 + 16 * index;
  header.writeUInt8(Number(size), at);
  header.writeUInt8(Number(size), at + 1);
  header.writeUInt16LE(1, at + 4);
  header.writeUInt16LE(32, at + 6);
  header.writeUInt32LE(data.length, at + 8);
  header.writeUInt32LE(offset, at + 12);
  offset += data.length;
});
writeFileSync(join(out, "favicon.ico"), Buffer.concat([header, ...entries.map(([, data]) => data)]));
