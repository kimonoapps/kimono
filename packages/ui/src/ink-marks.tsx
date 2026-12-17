"use client";

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { blotPath, brushAttributes, inkBrushD, inkFilters, inkRandom, inkMix, petalPathInk, petalSvg, ringPath, washGradient, paint, INK_PAPER, type InkPoint } from "./ink";
import { cx } from "./cx";

/* Seeds from a string, so the same thing is drawn the same way on the server and in the browser. */
function seedOf(text: string) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 16777619); }
  return hash >>> 0;
}

/**
 * A watercolour blot behind a line icon: the icon tile of a list row. Each
 * blot is its own puddle, tinted by role (suō, plum, moss) or by a colour.
 */
export function InkBlot({ tint = "var(--k-suo)", seed, strong = false, className, children }: {
  tint?: string;
  /** What the blot belongs to; it seeds the puddle's shape. */
  seed: string;
  /** Full colour, for a colour swatch rather than a tinted tile. */
  strong?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const unique = useId().replaceAll(":", "");
  const random = inkRandom(seedOf(seed));
  const gradient = strong
    ? washGradient(`blot-${unique}`, inkMix(tint, INK_PAPER, .15), tint, inkMix(tint, "black", .15), "50%", INK_PAPER)
    : washGradient(`blot-${unique}`, inkMix(tint, INK_PAPER, .7), inkMix(tint, INK_PAPER, .42), inkMix(tint, INK_PAPER, .08), "60%", INK_PAPER);
  return <span className={cx("k-ink-blot", className)}>
    <svg className="k-ink-wash" viewBox="0 0 54 54" aria-hidden="true" dangerouslySetInnerHTML={{ __html: `<defs>${inkFilters(unique, 9)}${gradient}</defs><path d="${blotPath(random, 27, 27, 21)}" fill="url(#blot-${unique})" filter="url(#ink-wash-${unique})" opacity=".92"></path>` }}/>
    {children}
  </span>;
}

/** A portrait's frame: a washed disc and an open brush ring, round a picture or an initial. */
export function InkPortraitFrame({ seed, tint = "var(--k-suo)", weight = 3, children, className }: {
  seed: string;
  tint?: string;
  /** Ring weight in the 100-unit box; small portraits need a heavier line to read. */
  weight?: number;
  children: ReactNode;
  className?: string;
}) {
  const unique = useId().replaceAll(":", "");
  const random = inkRandom(seedOf(seed));
  const ring = ringPath(random, 47, .25 + random() * .35);
  return <span className={cx("k-ink-portrait", className)}>
    <svg className="k-ink-wash" viewBox="0 0 100 100" aria-hidden="true" dangerouslySetInnerHTML={{ __html: `<defs>${inkFilters(unique, 11)}${washGradient(`pw-${unique}`, inkMix(tint, INK_PAPER, .82), inkMix(tint, INK_PAPER, .58), inkMix(tint, INK_PAPER, .3), "65%", INK_PAPER)}</defs>`
      + `<circle cx="50" cy="50" r="46" fill="url(#pw-${unique})" filter="url(#ink-wash-${unique})"></circle>`
      + `<path d="${ring}" fill="none" ${paint("stroke", "var(--k-plum)")} stroke-width="${weight}" stroke-linecap="round" opacity=".85" filter="url(#ink-brush-${unique})"></path>` }}/>
    {children}
  </span>;
}

/** Points along an arc round (cx, cy), from angle a0 to a1 (radians, y down). */
function arcPoints(cx: number, cy: number, r: number, a0: number, a1: number, n = 14): InkPoint[] {
  return Array.from({ length: n + 1 }, (_, k) => { const t = a0 + (a1 - a0) * k / n; return [cx + r * Math.cos(t), cy + r * Math.sin(t)] as InkPoint; });
}

/**
 * A sad face in ink and wash, for something that's gone or can't open: a
 * washed disc in an open brush ring, brows lifted at the middle, eyes cast
 * down, a frown, and one petal fallen beside it.
 */
export function InkSadFace({ seed = "sad", tint = "var(--k-suo)", className }: { seed?: string; tint?: string; className?: string }) {
  const unique = useId().replaceAll(":", "");
  const random = inkRandom(seedOf(seed));
  const ring = ringPath(random, 44, .3 + random() * .25);
  const ink = (points: InkPoint[], width: number) => `<path d="${inkBrushD(points, random, width, { lift: null, swell: .3, tip: .25 })}" ${paint("fill", "var(--k-plum)")} opacity=".88" filter="url(#ink-fine-${unique})"></path>`;
  const petal = petalPathInk(random);
  return <span className={cx("k-ink-sad", className)} role="img" aria-label="Sad face">
    <svg viewBox="0 0 120 120" aria-hidden="true" dangerouslySetInnerHTML={{ __html: `<defs>${inkFilters(unique, 13)}${washGradient(`sw-${unique}`, inkMix(tint, INK_PAPER, .84), inkMix(tint, INK_PAPER, .6), inkMix(tint, INK_PAPER, .34), "62%", INK_PAPER)}${washGradient(`sp-${unique}`, inkMix("#c75f78", "#ffffff", .78), inkMix("#c75f78", "#ffffff", .5), inkMix("#c75f78", "#ffffff", .15), "80%")}</defs>`
      + `<g transform="translate(6 4)">`
      + `<circle cx="50" cy="50" r="42" fill="url(#sw-${unique})" filter="url(#ink-wash-${unique})"></circle>`
      + `<path d="${ring}" fill="none" ${paint("stroke", "var(--k-plum)")} stroke-width="3.2" stroke-linecap="round" opacity=".85" filter="url(#ink-brush-${unique})"></path>`
      /* Brows: lifted where they meet. */
      + ink([[27, 36], [33, 34.5], [40, 31]], 2.6) + ink([[60, 31], [67, 34.5], [73, 36]], 2.6)
      /* Eyes cast down: two small closed arcs. */
      + ink(arcPoints(35, 42, 5.5, Math.PI * .15, Math.PI * .85, 8), 2.4) + ink(arcPoints(65, 42, 5.5, Math.PI * .15, Math.PI * .85, 8), 2.4)
      /* The frown. */
      + ink(arcPoints(50, 76, 13, Math.PI * 1.2, Math.PI * 1.8), 3)
      + `</g>`
      /* One petal, fallen. */
      + `<g transform="translate(104 108) rotate(112) scale(.24) translate(-50 -50)"><path d="${petal}" fill="url(#sp-${unique})" filter="url(#ink-wash-${unique})"></path><path d="${petal}" ${brushAttributes(random, unique, 2.6, "#c75f78")}></path></g>` }}/>
  </span>;
}

/** One hand-drawn petal, for hold-to-confirm and the moments that earn them. */
export function InkPetal({ seed, colour, className }: { seed: number; colour?: string; className?: string }) {
  return <span className={cx("k-ink-petal", className)} dangerouslySetInnerHTML={{ __html: petalSvg(seed, colour) }}/>;
}

/** An ink-and-wash outline round an important card: a broken brush line with the faintest wash at the rim. Kept for what matters; never every container. */
export function inkOutlineMarkup(width: number, height: number, radius: number, colour: string, seed: string) {
  const random = inkRandom(seedOf(seed)), unique = `o${seedOf(seed).toString(36)}`;
  const r = Math.min(radius, height / 2) + 3, step = 34, j = () => (random() - .5);
  const points: number[][] = [];
  const edge = (x0: number, y0: number, x1: number, y1: number) => { const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / step)); for (let k = 0; k < n; k++) points.push([x0 + (x1 - x0) * k / n + j(), y0 + (y1 - y0) * k / n + j()]); };
  const arc = (cx: number, cy: number, a0: number) => { for (let k = 0; k < 4; k++) { const t = a0 + k / 4 * Math.PI / 2; points.push([cx + r * Math.cos(t) + j(), cy + r * Math.sin(t) + j()]); } };
  const x0 = 2.5, y0 = 2.5, x1 = width - 2.5, y1 = height - 2.5;
  edge(x0 + r, y0, x1 - r, y0); arc(x1 - r, y0 + r, -Math.PI / 2); edge(x1, y0 + r, x1, y1 - r); arc(x1 - r, y1 - r, 0);
  edge(x1 - r, y1, x0 + r, y1); arc(x0 + r, y1 - r, Math.PI / 2); edge(x0, y1 - r, x0, y0 + r); arc(x0 + r, y0 + r, Math.PI);
  const start = Math.floor(random() * points.length), ordered = points.slice(start).concat(points.slice(0, start)), n = ordered.length;
  const mid = (p: number[], q: number[]) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  let d = "M" + mid(ordered[n - 1], ordered[0]).map((v) => v.toFixed(1)).join(" ");
  for (let k = 0; k < n; k++) { const p = ordered[k], m = mid(p, ordered[(k + 1) % n]); d += ` Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${m[0].toFixed(1)} ${m[1].toFixed(1)}`; }
  d += "Z";
  return `<defs>${inkFilters(unique, 15)}<filter id="rim-${unique}" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="3" seed="15" result="n"></feTurbulence><feDisplacementMap in="SourceGraphic" in2="n" scale="6" result="d"></feDisplacementMap><feGaussianBlur in="d" stdDeviation="3"></feGaussianBlur></filter></defs>`
    + `<path d="${d}" fill="none" ${paint("stroke", colour)} stroke-width="5" stroke-opacity=".06" filter="url(#rim-${unique})"></path>`
    + `<path d="${d}" fill="none" ${paint("stroke", colour)} stroke-width="${(2 + random() * .6).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${(220 + random() * 120).toFixed(0)} ${(8 + random() * 8).toFixed(0)}" opacity=".75" filter="url(#ink-fine-${unique})"></path>`;
}

/** A card that matters (needs attention, or good news) gets an ink-and-wash outline. Everyday cards don't. */
export function InkCard({ colour = "var(--k-suo)", seed, className, children }: { colour?: string; seed: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; h: number; r: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const measure = () => setBox({ w: el.offsetWidth + 8, h: el.offsetHeight + 8, r: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 24 });
    measure();
    const observer = new ResizeObserver(measure); observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref} className={cx("k-ink-card", className)}>
    {box ? <svg className="k-ink-card-line" viewBox={`0 0 ${box.w} ${box.h}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: inkOutlineMarkup(box.w, box.h, box.r, colour, seed) }}/> : null}
    {children}
  </div>;
}
