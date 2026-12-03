/*
 * Bad Apple!!, played by the page. ↑↑↓↓←→←→BA on a profile and every widget and
 * piece of the page lifts off and becomes the MV, frame for frame.
 *
 * scripts/bad-apple.mjs tiles each frame of the MV exactly with rectangles and
 * gives each rectangle a track id that follows it from frame to frame. Here the
 * page's own elements play those rectangles: each new one takes the nearest free
 * element and it flies there, so it's the page itself moving. A copy is made
 * only when a frame needs more pieces than the page has. The page's background
 * stays as one colour of the MV.
 */

type Clip = { gw: number; gh: number; fps: number; frames: number; tracks: number; at: Uint32Array; view: DataView };
type Box = { x: number; y: number; w: number; h: number; round?: boolean; quiet?: boolean };

const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
/* The page turning into the MV's opening frame, after the code and before the music. */
const LEAD = 1600;
const VIDEO = "/bad-apple/video.mp4";

/** Calls `run` when the Konami code is typed (not while typing into a field). */
export function onKonami(run: () => void): () => void {
  let at = 0;
  const key = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    at = k === KONAMI[at] ? at + 1 : k === KONAMI[0] ? (at === 2 ? 2 : 1) : 0;
    if (at === KONAMI.length) { at = 0; run(); }
  };
  window.addEventListener("keydown", key);
  return () => window.removeEventListener("keydown", key);
}

async function loadClip(dark: boolean): Promise<Clip> {
  const res = await fetch(`/bad-apple/frames-${dark ? "dark" : "light"}.bin.gz`);
  if (!res.ok || !res.body) throw new Error(`frames ${res.status}`);
  const buf = await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const view = new DataView(buf);
  if (String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3)) !== "BAPL") throw new Error("not a clip");
  const frames = view.getUint32(14, true);
  const at = new Uint32Array(frames);
  for (let f = 0, o = 20; f < frames; f++) { at[f] = o; o += 3 + view.getUint16(o + 1, true) * 6; }
  return { gw: view.getUint16(6, true), gh: view.getUint16(8, true), fps: view.getFloat32(10, true), frames, tracks: view.getUint16(18, true), at, view };
}

/* ── Which elements dance ───────────────────────────────────────────── */

function visible(el: Element, r: DOMRect): boolean {
  if (r.width < 14 || r.height < 14) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
}
/** Has a box of its own you can see: a card, a banner, a button with a fill. */
function boxed(el: Element): boolean {
  const cs = getComputedStyle(el);
  const bg = cs.backgroundColor;
  return (rgba(bg)?.[3] ?? 0) > 0.05 || cs.backgroundImage !== "none" || cs.boxShadow !== "none" || parseFloat(cs.borderTopWidth) > 0;
}
function piece(el: Element): boolean {
  if (Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim())) return true;
  if (/^(IMG|SVG|CANVAS|VIDEO|PICTURE|BUTTON|A|H1|H2|H3|P|INPUT|TEXTAREA|SELECT|LABEL|Q|NAV)$/i.test(el.tagName)) return true;
  return boxed(el);
}
/** How much of its own rectangle an element covers: a square card all of it, a circle about 0.79, bare text or an icon little. */
function fillOf(el: Element, w: number, h: number): number {
  const solid = boxed(el) || /^(IMG|VIDEO|CANVAS|PICTURE)$/i.test(el.tagName);
  if (!solid) return 0.35;
  const raw = getComputedStyle(el).borderTopLeftRadius;
  const n = parseFloat(raw) || 0;
  const r = Math.min(raw.endsWith("%") ? (n / 100) * Math.min(w, h) : n, Math.min(w, h) / 2);
  return 1 - ((4 - Math.PI) * r * r) / (w * h);
}
/** A computed colour as [r, g, b] in 0–255 and alpha, whether the browser writes rgb(…) or color(srgb …) (0–1 channels). */
function rgba(color: string): [number, number, number, number] | null {
  const m = color.match(/-?[\d.]+/g);
  if (!m || m.length < 3) return null;
  const n = m.map(Number);
  const unit = color.startsWith("color(") ? 255 : 1;
  return [n[0] * unit, n[1] * unit, n[2] * unit, n[3] ?? 1];
}
const lum = (color: string): number | null => {
  const c = rgba(color);
  if (!c || c[3] < 0.5) return null;
  return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
};
/** How much an element stands out from the page (0 to 1): its own fill against the page's, or a middling guess for a picture or words. */
function contrastOf(el: Element, page: number): number {
  const own = lum(getComputedStyle(el).backgroundColor);
  if (own !== null) return Math.abs(own - page);
  return /^(IMG|VIDEO|CANVAS|PICTURE)$/i.test(el.tagName) ? 0.5 : 0.3;
}

/** A circle or an oval (the portrait, a round button): it plays the round pieces. */
const isRound = (fill: number) => fill > 0.7 && fill < 0.9;

/**
 * The outermost things that read as one piece: a widget card moves whole, as do
 * the banner, a button, the name. Only page-sized boxes are opened up into what's
 * in them; those come back as `opened`, so their own background can step aside.
 */
function gather(root: Element, max = 140): { picked: HTMLElement[]; opened: HTMLElement[] } {
  const vw = innerWidth, vh = innerHeight, picked: HTMLElement[] = [], opened: HTMLElement[] = [];
  const walk = (el: Element) => {
    if (picked.length >= max || el.closest("[data-bad-apple]")) return;
    const r = el.getBoundingClientRect();
    if (r.bottom < -vh || r.top > vh * 2.5 || !visible(el, r)) return;
    const page = r.width > vw * 0.97 || r.height > vh * 0.85;
    const kids = Array.from(el.children);
    const card = boxed(el);
    if (card && (!page || kids.length === 0)) { picked.push(el as HTMLElement); return; }
    if (!card && !page && piece(el) && !(r.width * r.height > vw * vh * 0.12 && kids.filter(piece).length >= 3)) { picked.push(el as HTMLElement); return; }
    if (card) opened.push(el as HTMLElement);
    kids.forEach(walk);
  };
  Array.from(root.children).forEach(walk);
  picked.sort((a, b) => { const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(); return q.width * q.height - p.width * p.height; });
  return { picked, opened };
}

/* ── Frozen copies: every computed style inlined, so a copy looks right anywhere ── */

let pseudo = 0;
function freeze(src: Element, rules: string[]): Element {
  const copy = src.cloneNode(false) as Element;
  if (src instanceof HTMLCanvasElement) {
    const img = document.createElement("img");
    try { img.src = src.toDataURL(); } catch { /* tainted: an empty frame is fine */ }
    img.style.cssText = `width:${src.clientWidth}px;height:${src.clientHeight}px;display:block`;
    return img;
  }
  if (src instanceof HTMLElement || src instanceof SVGElement) {
    const cs = getComputedStyle(src);
    const style = (copy as HTMLElement).style;
    for (let i = 0; i < cs.length; i++) { const p = cs[i]; style.setProperty(p, cs.getPropertyValue(p)); }
    style.setProperty("transition", "none"); style.setProperty("animation", "none");
    for (const which of ["::before", "::after"] as const) {
      const ps = getComputedStyle(src, which);
      if (!ps.content || ps.content === "none" || ps.content === "normal") continue;
      const cls = `ba-p${++pseudo}`;
      copy.classList.add(cls);
      let body = "";
      for (let i = 0; i < ps.length; i++) body += `${ps[i]}:${ps.getPropertyValue(ps[i])};`;
      rules.push(`.${cls}${which}{${body}transition:none;animation:none}`);
    }
    copy.removeAttribute("id");
  }
  for (const child of Array.from(src.childNodes)) copy.appendChild(child.nodeType === 1 ? freeze(child as Element, rules) : child.cloneNode(false));
  return copy;
}

/** The page's own colour, and whether it's dark. */
function paperOf(root: Element): { color: string; dark: boolean } {
  for (let el: Element | null = root; el; el = el.parentElement) {
    const color = getComputedStyle(el).backgroundColor;
    const c = rgba(color);
    if (!c || c[3] < 0.9) continue;
    return { color, dark: 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] < 128 };
  }
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  return { color: dark ? "#111" : "#fff", dark };
}


let playing: (() => void) | null = null;
/* How black-and-white it is, 0 (the elements as they are) to 1 (only the MV's white and black); the scroll wheel sets it, and it's kept for next time. */
let mono = 0.7;
/** A filter that takes an element toward pure white or pure black as `mono` goes to 1: greyed, flattened to mid grey, then pushed to one end. */
const tone = (white: boolean, level = mono) => {
  if (level <= 0) return "none";
  /* Grey comes first; the push to pure white or black only takes over near the end of the wheel. */
  const t = level * level;
  return `grayscale(${level}) contrast(${1 - t}) brightness(${white ? 1 + t : 1 - t})`;
};

/* A piece is a real element of the page or, only when a frame needs more pieces than the page has, a copy of one. */
type Piece = { tone?: string; el: HTMLElement; home: Box; aspect: number; fill: number; round: boolean; seen: number; real: boolean; cur: Box; track: number; since: number; gone: boolean; waiting: boolean };

/** Plays it on the page; resolves when it's over (the end, Escape, or a click). */
export async function playBadApple(root: Element = document.querySelector("main") ?? document.body): Promise<void> {
  if (playing) { playing(); return; }
  const paper = paperOf(root);
  const pageLum = lum(paper.color) ?? (paper.dark ? 0.08 : 0.95);
  /* The page's own background is one colour of the MV; its elements, as they are, are the other. */
  const clipP = loadClip(!paper.dark);
  /* The other way round, for scenes that are mostly the elements' colour: see `flipped`. */
  const altP = loadClip(paper.dark);
  const audio = new Audio("/bad-apple/audio.m4a");
  audio.preload = "auto";
  /* The real MV, to play beside it (b); only where the file is there, like the music. */
  const hasVideo = fetch(VIDEO, { method: "HEAD" }).then((r) => r.ok, () => false);
  const { picked: els, opened: boxes0 } = gather(root);
  let clip: Clip, alt: Clip;
  try { [clip, alt] = await Promise.all([clipP, altP]); } catch { return; }
  if (!els.length) return;

  const restore: (() => void)[] = [];
  const set = (el: HTMLElement, prop: string, value: string) => {
    const was = el.style.getPropertyValue(prop), pri = el.style.getPropertyPriority(prop);
    el.style.setProperty(prop, value, "important");
    restore.push(() => { if (was) el.style.setProperty(prop, was, pri); else el.style.removeProperty(prop); });
  };
  /* Nothing clips them on the way: open up every box between them and the page. */
  const opened = new Set<HTMLElement>();
  for (const el of els) for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
    if (opened.has(a)) continue;
    opened.add(a);
    const cs = getComputedStyle(a);
    if (cs.overflow !== "visible") set(a, "overflow", "visible");
    if (cs.clipPath !== "none") set(a, "clip-path", "none");
    if (cs.contain !== "none") set(a, "contain", "none");
  }

  /* A box opened up into its pieces leaves no card behind. */
  for (const el of boxes0) { set(el, "background", "none"); set(el, "border-color", "transparent"); set(el, "box-shadow", "none"); }
  const pieces: Piece[] = els.map((el) => {
    const r = el.getBoundingClientRect();
    const home = { x: r.left, y: r.top, w: r.width, h: r.height };
    set(el, "transform-origin", "0 0");
    set(el, "translate", "none"); set(el, "rotate", "none"); set(el, "scale", "none");
    set(el, "transition", "none");
    set(el, "will-change", "transform");
    set(el, "position", getComputedStyle(el).position === "static" ? "relative" : getComputedStyle(el).position);
    /* Cards on top; round things and bare words under them and under the copies, so they don't take over. */
    set(el, "z-index", fillOf(el, r.width, r.height) >= 0.95 ? "2147483010" : "2147482990");
    set(el, "pointer-events", "none");
    set(el, "filter", "none");
    set(el, "box-shadow", getComputedStyle(el).boxShadow);
    return { el, home, aspect: Math.log(home.w / home.h), fill: fillOf(el, home.w, home.h), round: isRound(fillOf(el, home.w, home.h)), seen: contrastOf(el, pageLum), real: true, cur: { ...home }, track: -1, since: 0, gone: false, waiting: true };
  });

  /* Copies live in their own layer, frozen so they look right anywhere. */
  const layer = document.createElement("div");
  layer.dataset.badApple = "";
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:fixed;inset:0;z-index:2147483000;pointer-events:none;overflow:hidden;contain:strict";
  const rules: string[] = [];
  const sheet = document.createElement("style");
  layer.appendChild(sheet);
  document.body.appendChild(layer);
  const frozen = new Map<HTMLElement, HTMLElement>();
  const copyOf = (src: Piece, at: Box): Piece => {
    let t = frozen.get(src.el);
    if (!t) {
      t = freeze(src.el, rules) as HTMLElement;
      sheet.textContent = rules.join("\n");
      const st = t.style;
      st.cssText += `;position:absolute;left:0;top:0;margin:0;box-sizing:border-box;width:${src.home.w}px;height:${src.home.h}px;max-width:none;max-height:none;transform-origin:0 0;will-change:transform;translate:none;rotate:none;scale:none;visibility:visible`;
      frozen.set(src.el, t);
    }
    const el = t.cloneNode(true) as HTMLElement;
    layer.appendChild(el);
    return { el, home: src.home, aspect: src.aspect, fill: src.fill, round: src.round, seen: src.seen, real: false, cur: { x: at.x + at.w / 2, y: at.y + at.h / 2, w: 0, h: 0 }, track: -1, since: 0, gone: false, waiting: false };
  };
  const draw = (p: Piece) => {
    const c = p.cur, h = p.home;
    const tx = p.real ? c.x - h.x : c.x, ty = p.real ? c.y - h.y : c.y;
    p.el.style.setProperty("transform", `translate3d(${tx}px,${ty}px,0) scale(${Math.max(c.w, 0.001) / h.w},${Math.max(c.h, 0.001) / h.h})`, "important");
  };

  /* Grid to screen: the whole viewport, or its left half when the MV plays beside it. */
  let scale = 0, ox = 0, oy = 0;
  const fit = (side: boolean) => {
    const w = side ? innerWidth / 2 : innerWidth;
    scale = Math.min(w / clip.gw, innerHeight / clip.gh);
    ox = (w - clip.gw * scale) / 2; oy = (innerHeight - clip.gh * scale) / 2;
  };
  fit(false);
  /*
   * A scene that's mostly the elements' colour (a wide field with a small figure in it) is drawn the other way
   * round: a mosaic of the page's cards, near their own size, as a backdrop, and the figure on top of it in elements that match
   * the page. Otherwise the figure would only be the gap between pieces, and small figures get lost. It needs
   * both kinds of element on the page; it switches with a margin so a scene near half and half doesn't flicker.
   */
  const louds = pieces.filter((p) => p.seen >= 0.3 && p.fill >= 0.95);
  const canFlip = louds.length > 0 && pieces.some((p) => p.seen < 0.3 && p.fill >= 0.95);
  const flipped = new Uint8Array(clip.frames);
  for (let f = 0, on = 0; f < clip.frames; f++) {
    const share = clip.view.getUint8(clip.at[f]) / 255;
    on = canFlip && (on ? share > 0.45 : share > 0.55) ? 1 : 0;
    flipped[f] = on;
  }
  const back = document.createElement("div");
  back.setAttribute("aria-hidden", "true");
  back.style.cssText = "position:fixed;inset:0;z-index:2147482980;pointer-events:none;overflow:hidden;contain:strict";
  /* Under everything that plays: the page's own background, turning into the MV's pure black (or white) as it goes black-and-white. */
  const ground = document.createElement("div");
  ground.setAttribute("aria-hidden", "true");
  ground.style.cssText = `position:fixed;inset:0;z-index:2147482970;pointer-events:none;background:${paper.dark ? "#000" : "#fff"}`;
  document.body.appendChild(ground);
  /* The backdrop is the elements' side of the MV: white on a dark page, black on a light one. */
  /* A quiet line at the foot of the screen says what the wheel does and where it's at. */
  const hint = document.createElement("div");
  hint.setAttribute("aria-hidden", "true");
  hint.style.cssText = "position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147483647;pointer-events:none;color:#fff;mix-blend-mode:difference;font:500 13px/1 system-ui,sans-serif;letter-spacing:.01em;white-space:nowrap;opacity:.85";
  const value = document.createElement("span");
  value.style.cssText = "font-variant-numeric:tabular-nums";
  hint.append("contrast: ", value, " (use scrollwheel)");
  document.body.appendChild(hint);
  /* The real MV in the right half, the same size as the animation in the left, muted and kept on its clock. */
  const video = (await hasVideo) ? document.createElement("video") : null;
  if (video) {
    video.muted = true; video.playsInline = true; video.preload = "auto"; video.src = VIDEO;
    video.setAttribute("aria-hidden", "true");
    video.style.cssText = `position:fixed;left:${innerWidth / 2}px;top:0;width:${innerWidth / 2}px;height:${innerHeight}px;object-fit:contain;background:#000;z-index:2147483005;pointer-events:none;display:none`;
    document.body.appendChild(video);
    hint.append(" · b for side by side");
  }
  let side = false;
  /* `grown` is how far into the intro it is: the black-and-white comes in with the page turning into the MV. */
  let grown = 0;
  const retone = () => { ground.style.opacity = String(mono * grown); back.style.filter = tone(paper.dark, mono * grown); value.textContent = String(Math.round(mono * 100) / 100); };
  retone();
  document.body.appendChild(back);
  back.style.display = "none";
  const tiles: { tile: Piece; cell: Box }[] = [];
  if (canFlip) {
    /* Tiles about the size of the cards themselves, square-cornered so their meeting corners don't read as specks. */
    const W = clip.gw * scale, H = clip.gh * scale;
    const mid = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1];
    const cols = Math.min(6, Math.max(2, Math.round(W / mid(louds.map((p) => p.home.w))))), rows = Math.min(5, Math.max(2, Math.round(H / mid(louds.map((p) => p.home.h)))));
    for (let j = 0, k = 0; j < rows; j++) for (let i = 0; i < cols; i++, k++) {
      const tile = copyOf(louds[(k + j) % louds.length], { x: 0, y: 0, w: 0, h: 0 });
      back.appendChild(tile.el);
      tile.el.style.setProperty("border-radius", "0");
      tile.el.style.setProperty("box-shadow", "none");
      tile.el.style.setProperty("overflow", "hidden");
      const x0 = Math.round(ox + (i * W) / cols), x1 = Math.round(ox + ((i + 1) * W) / cols), y0 = Math.round(oy + (j * H) / rows), y1 = Math.round(oy + ((j + 1) * H) / rows);
      const cell = { x: x0 - 0.5, y: y0 - 0.5, w: x1 - x0 + 1, h: y1 - y0 + 1 };
      tile.cur = { x: cell.x + cell.w / 2, y: cell.y + cell.h / 2, w: 0, h: 0 };
      tiles.push({ tile, cell });
      draw(tile);
    }
  }

  const boxes = (f: number) => {
    const out = new Map<number, Box>();
    f = Math.min(Math.max(f, 0), clip.frames - 1);
    const quiet = flipped[f] === 1, src = quiet ? alt : clip;
    const v = src.view;
    let o = src.at[f];
    const count = v.getUint16(o + 1, true); o += 3;
    for (let i = 0; i < count; i++, o += 6) {
      const x0 = Math.round(ox + v.getUint8(o + 2) * scale), y0 = Math.round(oy + v.getUint8(o + 3) * scale);
      const x1 = Math.round(ox + (v.getUint8(o + 2) + v.getUint8(o + 4)) * scale), y1 = Math.round(oy + (v.getUint8(o + 3) + v.getUint8(o + 5)) * scale);
      /* A hair of overlap so neighbours don't show a seam. */
      const raw = v.getUint16(o, true);
      out.set((raw & 0x7fff) + (quiet ? 0x10000 : 0), { x: x0 - 0.5, y: y0 - 0.5, w: x1 - x0 + 1, h: y1 - y0 + 1, round: (raw & 0x8000) !== 0, quiet });
    }
    return out;
  };

  /* Who plays a track that just appeared: the free piece nearest to it and closest in shape, the page's own elements first; a copy only when none is free. */
  const byTrack = new Map<number, Piece>();
  const kinds = pieces.some((p) => p.round) && pieces.some((p) => !p.round && p.fill >= 0.95);
  const copies = new Map<HTMLElement, number>();
  const cast = (track: number, at: Box) => {
    const aspect = Math.log(Math.max(at.w, 1) / Math.max(at.h, 1));
    const area = (at.w * at.h) / (innerWidth * innerHeight);
    /* How far an element has to be resized to play it: an element near its size first. */
    const stretch = (p: Piece) => Math.abs(Math.log(Math.max(at.w, 1) / p.home.w)) + Math.abs(Math.log(Math.max(at.h, 1) / p.home.h));
    let best: Piece | null = null, cost = Infinity;
    for (const p of pieces) {
      if (p.track >= 0) continue;
      /* Round pieces to round elements, blocks to boxy ones (when the page has both kinds). */
      if (kinds && p.round !== Boolean(at.round)) continue;
      /* Whatever suits this piece's shape right now: proportions first, then filling its box (a card, not a circle or a word), then standing out from the page. Where it was doesn't matter; nothing travels. */
      const c = 0.5 * Math.abs(p.aspect - aspect) + 0.3 * stretch(p) + (at.round ? 0 : (1 - p.fill) * (1.2 + 12 * area)) + (at.quiet ? Math.min(1, p.seen * 2.5) : 1 - Math.min(1, p.seen * 2.5)) * (0.2 + 6 * area) - (p.real ? 0.1 : 0);
      if (c < cost) { cost = c; best = p; }
    }
    if (!best) {
      /* A copy of a rectangular element that stands out from the page; among those, the ones copied least, so it's the whole page. */
      const suit = (p: Piece) => 0.6 * Math.abs(p.aspect - aspect) + (at.round ? (p.round ? 0 : 10) : p.fill < 0.95 ? 10 : 0) + ((at.quiet ? p.seen >= 0.3 : p.seen < 0.3) ? 5 : 0) + 0.3 * stretch(p) + 0.15 * (copies.get(p.el) ?? 0);
      let like = pieces[0];
      for (const p of pieces) if (p.real && suit(p) < suit(like)) like = p;
      copies.set(like.el, (copies.get(like.el) ?? 0) + 1);
      best = copyOf(like, at);
      pieces.push(best);
    }
    best.track = track; best.gone = false; best.waiting = false;
    byTrack.set(track, best);
  };

  const block = (e: Event) => { e.preventDefault(); };
  /* Down for more black-and-white, about a tenth a notch; lines and pages count as the pixels they'd scroll. */
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    const px = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1);
    mono = Math.min(1, Math.max(0, mono + px / 1000));
    retone();
  };
  return new Promise<void>((resolve) => {
    let stop = false, ending = 0;
    const end = () => { stop = true; };
    playing = end;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") end();
      /* b: side by side with the real MV and back; the pieces snap into the new area. */
      else if (video && !e.repeat && e.key.toLowerCase() === "b") {
        side = !side; fit(side);
        video.style.display = side ? "" : "none";
        if (!side) video.pause();
        if (fa >= 0) A = boxes(fa);
      }
    };
    const click = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); end(); };
    window.addEventListener("keydown", key);
    window.addEventListener("click", click, true);
    window.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("touchmove", block, { passive: false });
    const finish = () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("click", click, true);
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("touchmove", block);
      audio.pause();
      video?.pause(); video?.remove();
      layer.remove();
      back.remove();
      ground.remove();
      hint.remove();
      for (const p of pieces) if (p.real) p.el.style.removeProperty("transform");
      restore.reverse().forEach((r) => r());
      playing = null;
      resolve();
    };

    /* The music after a beat, so the page has a moment to come apart; its clock leads when there is music. */
    /* ?bad-apple=<seconds> on the page starts it there, to check one scene without the whole song. */
    const from = Math.max(0, Number(new URLSearchParams(location.search).get("bad-apple")) || 0);
    let anchor = performance.now() + LEAD - from * 1000;
    let music = false;
    audio.addEventListener("playing", () => { music = true; anchor = performance.now() - audio.currentTime * 1000; });
    const cue = setTimeout(() => { if (stop) return; audio.currentTime = from; audio.play().catch(() => { music = false; }); }, LEAD);

    let fa = -1, A = new Map<number, Box>();
    const started = performance.now();
    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
    const lerp = (a: Box, b: Box, t: number): Box => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t });
    const dot = (b: Box): Box => ({ x: b.x + b.w / 2, y: b.y + b.h / 2, w: 0, h: 0 });
    const step = () => {
      const now = performance.now();
      if (music && !audio.paused) {
        const want = audio.currentTime * 1000, have = now - anchor;
        if (Math.abs(want - have) > 60) anchor = now - want;
      }
      /* The MV beside it follows the same clock: held on the first frame through the intro, then nudged back whenever it drifts. */
      if (video && side && !stop) {
        const t = music && !audio.paused ? audio.currentTime : (now - anchor) / 1000;
        const at = Math.max(from, t);
        if (!video.seeking && Math.abs(video.currentTime - at) > 0.1) video.currentTime = at;
        if (t < from) video.pause();
        else if (video.paused) video.play().catch(() => {});
      }
      const ft = Math.max(from * clip.fps, ((now - anchor) / 1000) * clip.fps);
      const f = Math.floor(ft);
      if (!stop && f >= clip.frames) stop = true;
      if (stop && !ending) {
        ending = now; clearTimeout(cue); audio.pause(); video?.pause();
        back.style.display = "none";
        for (const p of pieces) { p.track = -1; p.since = now; }
        byTrack.clear();
      }

      if (!ending) {
        if (f !== fa) { fa = f; A = boxes(f); back.style.display = flipped[Math.min(f, clip.frames - 1)] ? "" : "none"; }
        /* Tracks that ended free their pieces; new ones take the nearest free piece. Biggest first, so the page's own elements get the big shapes. */
        for (const [track, p] of byTrack) if (!A.has(track)) { p.track = -1; byTrack.delete(track); }
        for (const [track, box] of A) if (!byTrack.has(track)) cast(track, box);
      }

      /*
       * Right after the code, the page turns into the opening frame: every element eases from its place into its
       * piece, the ones the frame doesn't need fold into their middles, copies grow where they go. From the music
       * on, every piece is exactly where its frame has it; at the end everything is home at once.
       */
      const intro = ending ? 1 : Math.min(1, (now - started) / LEAD);
      /* The backdrop and the black-and-white come in with the intro too. */
      if (grown < 1) {
        grown = ease(intro);
        retone();
        for (const { tile, cell } of tiles) { tile.cur = lerp(dot(cell), cell, grown); draw(tile); }
      }
      for (const p of pieces) {
        const box = ending ? (p.real ? p.home : null) : p.track >= 0 ? A.get(p.track)! : null;
        if (intro < 1) {
          const e = ease(intro);
          p.cur = box ? lerp(p.real ? p.home : dot(box), box, e) : p.real ? lerp(p.home, dot(p.home), e) : dot(p.cur);
        } else p.cur = box ? { ...box } : { x: 0, y: 0, w: 0, h: 0 };
        /* A piece of the MV's white goes white, of its black goes black; an element still at home stays itself. */
        const playing = !ending && p.track >= 0 ? A.get(p.track) : null;
        const want = playing ? tone(paper.dark !== Boolean(playing.quiet), mono * grown) : "none";
        if (p.tone !== want) {
          p.tone = want;
          p.el.style.setProperty("filter", want, "important");
          /* A drop shadow would turn into a grey halo round the piece. */
          if (want !== "none") p.el.style.setProperty("box-shadow", "none", "important");
        }
        draw(p);
      }

      if (ending) { finish(); return; }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
