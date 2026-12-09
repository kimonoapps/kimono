/*
 * Kimono's own tab icon: the branch in sakura red with no square (plum on paper for the phone's home screen),
 * drawn again for each size rather than shrunk — the line thickens as the
 * square gets smaller.
 * Writes public/brand/favicon.svg, favicon-16/32/48.png, favicon.ico and
 * apple-touch-icon.png. Run after changing the drawing:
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
/* The branch as KimonoBranch draws it (KIMONO_BRANCH_PATH in packages/ui/src/bloom.tsx): one outline in a 1 12 111 106 box. */
const branch = "M91.4 43.4 L93.1 43.5 L94 43.5 L95.7 43.2 L96.5 43 L97.3 42.8 L98.1 42.4 L98.8 42 L99.5 41.6 L100.1 41 L100.8 40.3 L101.5 39.3 L102.1 38.4 L102.5 37.6 L103.1 36.4 L103.5 35.1 L103.8 34.1 L103.2 33.2 L102.5 32.4 L101.6 31.5 L100.8 30.8 L99.9 30.1 L98.6 29.4 L97.8 28.9 L96.9 28.6 L95.9 28.4 L95 28.2 L94.1 28.1 L93.2 28.1 L92.3 28.1 L91.4 28.3 L90.5 28.5 L89.6 28.7 L88.7 29.1 L87.7 29.5 L88.6 28 L88.9 27.1 L89.5 25.4 L89.7 24.6 L89.9 22.9 L89.9 22 L89.8 21.2 L89.7 20.4 L89.5 19.6 L89.2 18.8 L88.4 17.3 L87.7 16.3 L86.8 15.3 L86.1 14.6 L85.1 13.8 L83.9 13 L82.9 13.3 L81.7 13.8 L80.6 14.4 L79.6 15 L79 15.5 L77.9 16.4 L77.3 17.1 L76.7 17.9 L76.2 18.7 L75.7 19.5 L75.3 20.4 L75 21.3 L74.8 22.2 L74.6 23.1 L74.5 24 L74.4 25 L74.4 25.9 L74.5 26.9 L74.7 28 L74 27.2 L72.7 25.8 L71.3 24.7 L70.6 24.2 L69 23.4 L68.2 23.1 L67.4 22.9 L66.5 22.7 L65.7 22.6 L64.8 22.6 L64 22.6 L62.7 22.9 L61.1 23.5 L59.9 24.1 L59.1 24.6 L57.9 25.4 L56.8 26.3 L56.8 27.3 L56.9 28.7 L57.2 30 L57.5 31.1 L57.8 31.9 L58.4 33.2 L58.9 34.1 L59.4 34.9 L60 35.6 L60.7 36.3 L61.4 36.9 L62.2 37.5 L63 38 L63.8 38.4 L64.7 38.8 L65.6 39.1 L66.5 39.3 L68.3 39.6 L67.1 40.2 L65.5 41.1 L64.1 42.2 L62.9 43.4 L62.3 44.1 L61.8 44.8 L61.4 45.5 L61.1 46.3 L60.8 47.1 L60.5 47.9 L60.4 48.9 L60.4 50.5 L60.6 52.1 L60.8 53.1 L61 54 L61.6 55.6 L62.8 56 L64.2 56.3 L65.5 56.4 L67.1 56.3 L63.5 61.4 L59.6 66.5 L59.1 67 L58.5 67.2 L57.9 67.3 L57.3 67.2 L56.9 67.1 L56.4 66.8 L56.1 66.5 L55.8 66.1 L51.8 56.2 L50.7 54.1 L48.6 50.1 L48.3 49.9 L47.9 49.9 L45.9 51 L45.8 51.3 L45.8 51.6 L47.3 54.4 L49.5 58.9 L50.5 61.1 L51.3 63.5 L52.3 67.6 L52.7 70.2 L53.1 74.1 L53 74.7 L52.8 75.2 L52.6 75.6 L51 77.6 L48.4 80.5 L46.3 82.8 L43.7 85.5 L40.9 88 L37.6 90.8 L34.3 93.5 L31.4 95.7 L29.1 97.3 L26.7 98.8 L24.8 99.9 L22.2 101.2 L19.6 102.4 L16.9 103.5 L13.4 104.8 L9.6 106.2 L9.4 106.3 L9.2 106.6 L9.3 106.9 L13 116.7 L13.1 116.9 L13.4 117 L13.7 117 L17.1 115.5 L20.1 114 L23.7 111.9 L27.8 109.3 L31.7 106.6 L35.5 103.8 L38.9 101.1 L39.3 100.8 L39.7 100.7 L41.2 100.4 L42.6 100.4 L44.1 100.7 L45.4 101.1 L46.8 101.7 L48.1 102.4 L50 103.9 L51.5 105.3 L51.8 105.4 L52.2 105.2 L53.7 103.7 L53.8 103.4 L53.8 103.1 L53.1 102.4 L52.2 101.6 L50 99.9 L48.2 98.8 L46.3 97.9 L45.8 97.5 L45.3 96.9 L45.2 96.1 L45.2 95.4 L45.5 94.7 L45.8 94.3 L50.8 88.9 L53.4 85.8 L55 83.9 L56.5 82 L59 78.6 L62.8 72.8 L67.6 65.2 L70.9 59.5 L74.6 53 L75.7 51.8 L76.3 51 L76.8 50.2 L77.6 48.7 L77.7 50 L77.9 50.8 L78.4 52.6 L78.7 53.4 L79.4 54.9 L79.9 55.6 L80.4 56.2 L81 56.8 L81.6 57.4 L82.3 57.9 L83 58.3 L84.5 58.9 L85.7 59.3 L86.7 59.4 L88 59.6 L89.3 59.6 L90.7 59.5 L91.4 58.7 L91.9 57.8 L92.3 57 L92.7 56 L93.1 54.9 L93.3 54.1 L93.5 53.1 L93.6 52.2 L93.6 51.2 L93.6 50.3 L93.4 49.4 L93.2 48.5 L92.9 47.6 L92.6 46.7 L92.2 45.9 L91.7 45.1 L91.1 44.4 L90.1 43.2Z";
const box = { x0: 3.4, y0: 12, x1: 109.6, y1: 118 };

/* extra line weight so the branch survives at tab size, margin inside the square, corner radius */
const drawings = {
  tiny: { weight: 5, margin: 3, ink: TAB },
  small: { weight: 2.4, margin: 2, ink: TAB },
  large: { weight: 0, margin: 16, radius: 0, ground: GROUND, ink: PLUM },
};

function svg({ weight, margin, radius = 0, ground, ink }) {
  const scale = (100 - 2 * margin) / Math.max(box.x1 - box.x0, box.y1 - box.y0);
  const dx = (100 - (box.x1 - box.x0) * scale) / 2 - box.x0 * scale;
  const dy = (100 - (box.y1 - box.y0) * scale) / 2 - box.y0 * scale;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">`
    + (ground ? `<rect width="100" height="100" rx="${radius}" fill="${ground}"/>` : "")
    + `<path fill="${ink}" stroke="${ink}" stroke-width="${weight}" stroke-linejoin="round" transform="translate(${dx.toFixed(2)} ${dy.toFixed(2)}) scale(${scale.toFixed(4)})" d="${branch}"/>`
    + `</svg>`;
}

const png = (drawing, size) => sharp(Buffer.from(svg(drawings[drawing])), { density: Math.ceil((size / 100) * 72 * 4) }).resize(size, size).png().toBuffer();

writeFileSync(join(out, "favicon.svg"), `<!-- Kimono's branch in sakura red, no square behind it (scripts/brand-favicons.mjs). -->\n${svg(drawings.small)}\n`);
const icons = { 16: await png("tiny", 16), 32: await png("small", 32), 48: await png("small", 48) };
for (const [size, data] of Object.entries(icons)) writeFileSync(join(out, `favicon-${size}.png`), data);
writeFileSync(join(out, "apple-touch-icon.png"), await png("large", 180));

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
