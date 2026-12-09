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

/* `ready` is how many frames have arrived so far: it plays while the rest are still coming in. */
type Clip = { gw: number; gh: number; fps: number; frames: number; tracks: number; at: Uint32Array; view: DataView; ready: number };
type Box = { x: number; y: number; w: number; h: number; round?: boolean };

const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
/* The line at the foot of the page while it plays, and the sign before it. */
const PILL = "position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147483647;pointer-events:none;color:#fff;background:rgba(0,0,0,.6);padding:6px 10px;border-radius:6px;font:var(--k-weight-caption) 13px/1 var(--k-face-caption);letter-spacing:.01em;white-space:nowrap";
/* The page building the MV's opening frame, after the code and before the music. */
const LEAD = 2200;
/* Where it starts, in seconds into the MV. */
const START = 2.3;
const VIDEO = "/bad-apple/media/video.mp4";

/**
 * Calls `run` when the Konami code is typed, in one go: a pause of more than a couple of seconds, a key
 * held down, a shortcut or anything typed into a field starts it over. (Before, keys typed into a field
 * were passed over, so arrows pressed around a page now and a "b" and an "a" much later could set it off.)
 */
export function onKonami(run: () => void): () => void {
  let at = 0, last = 0;
  const key = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    const typing = Boolean(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.closest?.("[role=textbox]")));
    const skip = typing || e.repeat || e.metaKey || e.ctrlKey || e.altKey || typeof e.key !== "string";
    if (skip || e.timeStamp - last > 2000) at = 0;
    last = e.timeStamp;
    if (skip) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    at = k === KONAMI[at] ? at + 1 : k === KONAMI[0] ? (at === 2 ? 2 : 1) : 0;
    if (at === KONAMI.length) { at = 0; run(); }
  };
  window.addEventListener("keydown", key);
  return () => window.removeEventListener("keydown", key);
}

/*
 * The frames are read as they arrive, and it's handed over as soon as the ones up to `until` seconds are there
 * (the opening frame is in the first hundredth of the file), so the page starts building it almost at once;
 * the rest fill in behind while it plays.
 */
async function loadClip(dark: boolean, until: number): Promise<Clip> {
  const res = await fetch(`/bad-apple/frames-${dark ? "dark" : "light"}.bin.gz`);
  if (!res.ok || !res.body) throw new Error(`frames ${res.status}`);
  const reader = res.body.pipeThrough(new DecompressionStream("gzip")).getReader();
  let bytes = new Uint8Array(1 << 20), size = 0, next = 20;
  let clip: Clip | null = null;
  const take = (chunk: Uint8Array) => {
    if (size + chunk.length > bytes.length) {
      const more = new Uint8Array(Math.max(bytes.length * 2, size + chunk.length));
      more.set(bytes.subarray(0, size)); bytes = more;
      if (clip) clip.view = new DataView(bytes.buffer);
    }
    bytes.set(chunk, size); size += chunk.length;
    if (!clip) {
      if (size < 20) return;
      const view = new DataView(bytes.buffer);
      if (String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== "BAPL") throw new Error("not a clip");
      const frames = view.getUint32(14, true);
      clip = { gw: view.getUint16(6, true), gh: view.getUint16(8, true), fps: view.getFloat32(10, true), frames, tracks: view.getUint16(18, true), at: new Uint32Array(frames), view, ready: 0 };
    }
    const c = clip;
    while (c.ready < c.frames && next + 3 <= size) {
      const end = next + 3 + c.view.getUint16(next + 1, true) * 6;
      if (end > size) break;
      c.at[c.ready++] = next; next = end;
    }
  };
  const enough = () => clip !== null && clip.ready >= Math.min(clip.frames, Math.ceil(until * clip.fps));
  let over = false;
  while (!over && !enough()) {
    const { done, value } = await reader.read();
    if (done) over = true; else take(value);
  }
  const got = clip as Clip | null;
  if (!got || !got.ready) throw new Error("no frames");
  /* The rest, behind it. If the line drops, it ends where the frames do. */
  if (over) got.frames = got.ready;
  else void (async () => {
    try { for (;;) { const { done, value } = await reader.read(); if (done) break; take(value); } } catch { /* ends early */ }
    got.frames = got.ready;
  })();
  return got;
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

/** How solid an element is (0 to 1): a picture or an opaque card all the way, a see-through card as much as its fill, bare words or an outline hardly. */
function opaqueOf(el: Element): number {
  if (/^(IMG|VIDEO|CANVAS|PICTURE)$/i.test(el.tagName)) return 1;
  const cs = getComputedStyle(el);
  if (cs.backgroundImage !== "none") return 1;
  return Math.max(0.1, rgba(cs.backgroundColor)?.[3] ?? 0) * Number(cs.opacity);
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
let mono = 0;
/** A filter that takes an element toward pure white or pure black as `mono` goes to 1: greyed, flattened to mid grey, then pushed to one end. */
const tone = (white: boolean, level = mono, own = white ? 0.9 : 0.1) => {
  if (level <= 0) return "none";
  /* Grey comes first; the push to pure white or black only takes over near the end of the wheel. */
  const t = level * level;
  /*
   * Every piece lands about where a card of the right colour would: a dark card playing the MV's white is lifted
   * (a light one playing its black is dimmed) by as much as it's off, so the figure is one even colour from
   * whatever cards play it.
   */
  const at = (l: number) => 0.5 + (l - 0.5) * (1 - t);
  const off = white ? Math.max(1, at(0.9) / Math.max(at(own), 0.05)) : Math.min(1, at(0.1) / Math.max(at(own), 0.05));
  const even = 1 + (off - 1) * Math.min(1, level * 1.5);
  return `grayscale(${level}) contrast(${1 - t}) brightness(${(white ? 1 + t : 1 - t) * even})`;
};


const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
/* Out past the spot and back, for a copy popping out. */
const back = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
const lerp = (a: Box, b: Box, t: number): Box => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t });
const dot = (b: Box): Box => ({ x: b.x + b.w / 2, y: b.y + b.h / 2, w: 0, h: 0 });

/* The intro's sounds, made on the spot: a pop for each piece of the opening frame, a note higher each time. */
function sfx() {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  let ctx: AudioContext | null = null;
  try { ctx = AC ? new AC() : null; } catch { ctx = null; }
  const out = ctx?.createGain() ?? null;
  if (ctx && out) { out.gain.value = 0.2; out.connect(ctx.destination); void ctx.resume().catch(() => {}); }
  const NOTES = [523.25, 587.33, 659.25, 783.99, 880];
  return {
    pop(i: number, pan: number) {
      if (!ctx || !out) return;
      const t = ctx.currentTime, f = NOTES[i % 5] * 2 ** (Math.floor(i / 5) % 3);
      const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
      o.type = "triangle";
      o.frequency.setValueAtTime(f * 0.55, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.04);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
      o.connect(g).connect(p).connect(out);
      o.start(t); o.stop(t + 0.26);
    },
    close() { void ctx?.close().catch(() => {}); },
  };
}

/* A piece is a real element of the page or, only when a frame needs more pieces than the page has, a copy of one. */
type Piece = { tone?: string; el: HTMLElement; home: Box; aspect: number; fill: number; round: boolean; seen: number; lum: number; opaque: number; real: boolean; src: HTMLElement; cur: Box; track: number; since: number; gone: boolean; waiting: boolean };

/* While one is getting ready (the frames take a moment to arrive), the code typed again doesn't start a second. */
let starting = false;
/* What a run has changed on the page so far, to put back if it breaks before it can end itself. */
let undo: (() => void)[] | null = null;

/** Plays it on the page; resolves when it's over (the end, Escape, or a click). The code again while it plays ends it. */
export async function playBadApple(root: Element = document.querySelector("main") ?? document.body): Promise<void> {
  if (playing) { playing(); return; }
  /* Only on a page that's showing: a tab out of sight draws nothing, so it would sit there playing the music and start, part-way in, when next looked at. */
  if (starting || document.hidden) return;
  starting = true;
  try { await perform(root); } catch (error) {
    undo?.reverse().forEach((put) => { try { put(); } catch { /* the rest still go back */ } });
    document.querySelectorAll("[data-bad-apple]").forEach((made) => made.remove());
    playing = null;
    console.error(error);
  } finally { starting = false; undo = null; }
}

async function perform(root: Element): Promise<void> {
  const paper = paperOf(root);
  const pageLum = lum(paper.color) ?? (paper.dark ? 0.08 : 0.95);
  /* The page's own background is one colour of the MV; its elements, as they are, are the other. */
  /* ?bad-apple=<seconds> on the page starts it there, to check one scene without the whole song. */
  const asked = Math.max(0, Number(new URLSearchParams(location.search).get("bad-apple")) || START);
  const clipP = loadClip(!paper.dark, asked + 1);
  const audio = new Audio("/bad-apple/media/audio.m4a");
  audio.preload = "auto";
  /* Started (silent) on the keypress itself, then held: some browsers only let a page play sound it asked for on a gesture, and by the time the music is due the keypress is long over. */
  let priming = true;
  audio.muted = true;
  audio.play().then(() => { if (priming) audio.pause(); }, () => {});
  /* The real MV, to play beside it (b); only where the file is there, like the music. */
  const hasVideo = fetch(VIDEO, { method: "HEAD" }).then((r) => r.ok, () => false);
  const { picked: els, opened: boxes0 } = gather(root);
  if (!els.length || document.hidden) { priming = false; audio.pause(); return; }
  /* It says it's loading at once, where the line will be; the intro below fills the wait for the frames. */
  const sign = document.createElement("div");
  sign.setAttribute("aria-hidden", "true");
  sign.style.cssText = PILL;
  sign.textContent = "loading…";
  sign.dataset.badApple = ""; document.body.appendChild(sign);
  const sound = sfx();
  let loaded: Clip | null = null, failed = false;
  clipP.then((c) => { loaded = c; }, () => { failed = true; });

  const restore: (() => void)[] = [];
  undo = restore;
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

  /* The page holds still underneath: every element's place is measured once, and the wheel is the contrast's. */
  set(document.documentElement, "overflow", "hidden");
  set(document.documentElement, "overscroll-behavior", "none");
  set(document.body, "overscroll-behavior", "none");
  /* Pinned where it was scrolled to, so there's nothing left to scroll, by the wheel or by anything else on the page. */
  const wasX = scrollX, wasY = scrollY;
  restore.push(() => scrollTo(wasX, wasY));
  set(document.body, "position", "fixed");
  set(document.body, "top", `${-wasY}px`);
  set(document.body, "left", `${-wasX}px`);
  set(document.body, "width", "100%");
  const hold = () => { if (scrollX || scrollY) scrollTo(0, 0); };
  addEventListener("scroll", hold);
  restore.push(() => removeEventListener("scroll", hold));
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
    return { el, home, aspect: Math.log(home.w / home.h), fill: fillOf(el, home.w, home.h), round: isRound(fillOf(el, home.w, home.h)), seen: contrastOf(el, pageLum), lum: lum(getComputedStyle(el).backgroundColor) ?? 0.5, opaque: opaqueOf(el), real: true, src: el, cur: { ...home }, track: -1, since: 0, gone: false, waiting: true };
  });

  /*
   * The page's little things (the portrait, an emoji, an icon) ride on the bigger pieces as decoration: they don't
   * play any of the MV's shape, so the edges stay with whatever fits them best, but the whole page looks to be in it.
   */
  const props: Piece[] = [];
  const solid = (text: string, font: string) => {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d"); if (!g) return 0;
    g.font = `48px ${font}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, 32, 34);
    const d = g.getImageData(16, 16, 32, 32).data;
    let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++;
    return n / (32 * 32);
  };
  const rounds = new Set<HTMLElement>();
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("img, svg, span, div, p"))) {
    if (props.length >= 16 || el.closest("[data-bad-apple]") || el.parentElement?.closest("svg")) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 16 || r.height < 16 || r.width > 140 || r.height > 140 || !visible(el, r)) continue;
    const text = (el.textContent ?? "").trim();
    const portrait = isRound(fillOf(el, r.width, r.height)) && boxed(el);
    const thing = portrait || el.tagName === "IMG" || (el.children.length === 0 && /^\p{Extended_Pictographic}/u.test(text) && text.length <= 4);
    if (!thing) continue;
    /* An emoji only if it's solid across its middle: a thin one (a music note) would let the page show through. */
    if (!portrait && el.tagName !== "IMG" && solid(text, getComputedStyle(el).fontFamily) < 0.8) continue;
    if (portrait) rounds.add(el);
    const home = { x: r.left, y: r.top, w: r.width, h: r.height };
    props.push({ el, home, aspect: Math.log(r.width / r.height), fill: 1, round: false, seen: 1, lum: 0.5, opaque: 1, real: false, src: el, cur: home, track: -2, since: 0, gone: false, waiting: false });
  }
  /* The page's solid light cards that aren't notes (the banner, a pill) tile in with them, stretched to their spot. */
  const tiles = new Set<HTMLElement>();
  for (const p of pieces) {
    if (!p.real || p.opaque < 0.5 || p.seen < 0.3 || p.round || (p.el.textContent ?? "").trim().length > 8) continue;
    tiles.add(p.el);
    props.push({ ...p, real: false, track: -2, cur: p.home });
  }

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
    return { el, home: src.home, aspect: src.aspect, fill: src.fill, round: src.round, seen: src.seen, lum: src.lum, opaque: src.opaque, real: false, src: src.el, cur: { x: at.x + at.w / 2, y: at.y + at.h / 2, w: 0, h: 0 }, track: -1, since: 0, gone: false, waiting: false };
  };
  const draw = (p: Piece) => {
    const c = p.cur, h = p.home;
    const tx = p.real ? c.x - h.x : c.x, ty = p.real ? c.y - h.y : c.y;
    p.el.style.setProperty("transform", `translate3d(${tx}px,${ty}px,0) scale(${Math.max(c.w, 0.001) / h.w},${Math.max(c.h, 0.001) / h.h})`, "important");
  };

  /*
   * While the frames load, the page's cards bounce one after another, round and round, as if
   * warming up; the copies come once it knows the opening frame (see the intro below).
   */
  let cancelled = false;
  playing = () => { cancelled = true; };
  const quit = (e: Event) => {
    if (e instanceof KeyboardEvent && e.key !== "Escape") return;
    e.preventDefault(); e.stopPropagation(); cancelled = true;
  };
  /* Put out of sight, it's off: nothing is drawn there, so it would only start when next looked at. */
  const gone = () => { if (document.hidden) cancelled = true; };
  window.addEventListener("keydown", quit);
  window.addEventListener("click", quit, true);
  document.addEventListener("visibilitychange", gone);
  await new Promise<void>((done) => {
    const t0 = performance.now();
    const order = pieces.slice().sort((p, q) => p.home.y - q.home.y || p.home.x - q.home.x);
    const tick = () => {
      const now = performance.now(), t = now - t0;
      if (cancelled || loaded || failed) {
        for (const p of pieces) { p.cur = { ...p.home }; draw(p); }
        done(); return;
      }
      order.forEach((p, i) => {
        const k = (t - i * 70) % (order.length * 70 + 400);
        const s = k >= 0 && k < 260 ? 1 + 0.07 * Math.sin((Math.PI * k) / 260) : 1, hm = p.home;
        p.cur = { x: hm.x - (hm.w * (s - 1)) / 2, y: hm.y - (hm.h * (s - 1)) / 2, w: hm.w * s, h: hm.h * s };
        draw(p);
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  window.removeEventListener("keydown", quit);
  window.removeEventListener("click", quit, true);
  document.removeEventListener("visibilitychange", gone);
  sign.remove();
  const got = loaded as Clip | null;
  if (cancelled || !got) {
    sound.close(); priming = false; audio.pause(); layer.remove();
    for (const p of pieces) if (p.real) p.el.style.removeProperty("transform");
    restore.reverse().forEach((r) => r());
    playing = null;
    return;
  }
  const clip: Clip = got;

  /* Grid to screen: the whole viewport, or its left half when the MV plays beside it. */
  let scale = 0, ox = 0, oy = 0;
  const place = (side: boolean) => {
    const w = side ? innerWidth / 2 : innerWidth;
    scale = Math.min(w / clip.gw, innerHeight / clip.gh);
    ox = (w - clip.gw * scale) / 2; oy = (innerHeight - clip.gh * scale) / 2;
  };
  place(false);
  /* Under everything that plays: the page's own background, turning into the MV's pure black (or white) as it goes black-and-white. */
  const ground = document.createElement("div");
  ground.setAttribute("aria-hidden", "true");
  ground.style.cssText = `position:fixed;inset:0;z-index:2147482970;pointer-events:none;background:${paper.dark ? "#000" : "#fff"}`;
  ground.dataset.badApple = ""; document.body.appendChild(ground);
  /* A quiet line at the foot of the screen says what the wheel does and where it's at. */
  const hint = document.createElement("div");
  hint.setAttribute("aria-hidden", "true");
  hint.style.cssText = PILL;
  const value = document.createElement("span");
  value.style.cssText = "font-variant-numeric:tabular-nums";
  const wait = document.createElement("span");
  hint.append(wait, "contrast: ", value, " (scroll)");
  hint.dataset.badApple = ""; document.body.appendChild(hint);
  /* The real MV in the right half, the same size as the animation in the left, muted and kept on its clock. */
  const video = (await hasVideo) ? document.createElement("video") : null;
  if (video) {
    video.muted = true; video.playsInline = true; video.preload = "auto"; video.src = VIDEO;
    video.setAttribute("aria-hidden", "true");
    video.style.cssText = `position:fixed;left:${innerWidth / 2}px;top:0;width:${innerWidth / 2}px;height:${innerHeight}px;object-fit:contain;background:#000;z-index:2147483005;pointer-events:none;display:none`;
    video.dataset.badApple = ""; document.body.appendChild(video);
    hint.append(" · b for side by side");
  }
  let side = false;
  /* `grown` is how far into the intro it is: the black-and-white comes in with the page turning into the MV. */
  let grown = 0;
  const retone = () => { ground.style.opacity = String(mono * grown); value.textContent = String(Math.round(mono * 100) / 100); };
  retone();
  /*
   * The pieces of a frame, on screen: the elements' side of the MV. A field with a small figure in it is a lot of
   * pieces with the figure left as the gap between them, the page's own background showing through.
   */
  const boxes = (f: number) => {
    const out = new Map<number, Box>();
    const v = clip.view;
    let o = clip.at[f];
    const count = v.getUint16(o + 1, true); o += 3;
    for (let i = 0; i < count; i++, o += 6) {
      const x0 = Math.round(ox + v.getUint8(o + 2) * scale), y0 = Math.round(oy + v.getUint8(o + 3) * scale);
      const x1 = Math.round(ox + (v.getUint8(o + 2) + v.getUint8(o + 4)) * scale), y1 = Math.round(oy + (v.getUint8(o + 3) + v.getUint8(o + 5)) * scale);
      /* A hair of overlap so neighbours don't show a seam. */
      const raw = v.getUint16(o, true);
      out.set(raw & 0x7fff, { x: x0 - 0.5, y: y0 - 0.5, w: x1 - x0 + 1, h: y1 - y0 + 1, round: (raw & 0x8000) !== 0 });
    }
    return out;
  };
  /* How much of a frame is the elements' side, in grid cells (roughly: pieces overlap). */
  const drawn = (f: number) => {
    const v = clip.view;
    let o = clip.at[f], area = 0;
    const count = v.getUint16(o + 1, true); o += 3;
    for (let i = 0; i < count; i++, o += 6) area += v.getUint8(o + 4) * v.getUint8(o + 5);
    return area;
  };

  /* Who plays a track that just appeared: the free piece nearest to it and closest in shape, the page's own elements first; a copy only when none is free. */
  const byTrack = new Map<number, Piece>();
  const kinds = pieces.some((p) => p.round) && pieces.some((p) => !p.round && p.fill >= 0.95);
  const copies = new Map<HTMLElement, number>();
  /*
   * How many pieces each element (itself or its copies) plays right now. A big piece in the middle of the figure
   * goes to one playing fewer, so the body isn't all one note; small ones, mostly edges, just take the best fit.
   */
  const live = new Map<HTMLElement, number>();
  const busy = (p: Piece, d: number) => live.set(p.src, Math.max(0, (live.get(p.src) ?? 0) + d));
  const cast = (track: number, at: Box) => {
    const aspect = Math.log(Math.max(at.w, 1) / Math.max(at.h, 1));
    const area = (at.w * at.h) / (innerWidth * innerHeight);
    /* How much a piece is the figure's body rather than an edge: the body takes turns across the page, edges take the best fit. */
    const mix = Math.min(1, area * 60);
    /* How far an element has to be resized to play it: an element near its size first (the body minds less). */
    const stretch = (p: Piece) => (Math.abs(Math.log(Math.max(at.w, 1) / p.home.w)) + Math.abs(Math.log(Math.max(at.h, 1) / p.home.h))) * (1 - 0.7 * mix);
    /* Solid and standing out from the page, whatever the wheel says, so turning it back down never leaves a dark card as a hole. */
    const fit = (p: Piece, seen: number) => p.opaque >= 0.5 && p.seen >= seen;
    /* Whatever suits this piece's shape right now: proportions first, then filling its box (a card, not a circle or a word), then standing out from the page, then (for the body) an element that isn't already everywhere. Where it was doesn't matter; nothing travels. */
    const costOf = (p: Piece) => 0.5 * Math.abs(p.aspect - aspect) + 0.3 * stretch(p) + (at.round ? 0 : (1 - p.fill) * (1.2 + 12 * area)) + (1 - Math.min(1, p.seen * 2.5)) * (0.2 + 6 * area) + (1 - p.opaque) * (1.5 + 12 * area) + mix * (live.get(p.src) ?? 0);
    let best: Piece | null = null, cost = Infinity;
    for (const p of pieces) {
      if (p.track >= 0) continue;
      /* Round pieces to round elements, blocks to boxy ones (when the page has both kinds). */
      if (kinds && p.round !== Boolean(at.round)) continue;
      /* Nothing see-through or nearly the page's own colour: it reads as a hole in the figure, not part of it. */
      if (!fit(p, 0.15)) continue;
      const c = costOf(p) - (p.real ? 0.1 : 0);
      if (c < cost) { cost = c; best = p; }
    }
    /*
     * A copy of a solid element that stands out from the page (never a dark or see-through one); among those, the
     * ones playing least right now. Made when nothing's free, or for the body when what's free is already everywhere.
     */
    const good = (p: Piece) => p.real && fit(p, 0.3);
    const suit = (p: Piece) => 0.6 * Math.abs(p.aspect - aspect) + (at.round ? (p.round ? 0 : 10) : p.fill < 0.95 ? 1.5 : 0) + (good(p) ? 0 : 100) + 0.3 * stretch(p) + 0.15 * (copies.get(p.el) ?? 0) + mix * (live.get(p.el) ?? 0);
    let like = pieces[0], score = Infinity;
    for (const p of pieces) if (p.real && suit(p) < score) { like = p; score = suit(p); }
    if (!best || (mix > 0.25 && good(like) && costOf(like) + 0.2 < cost)) {
      copies.set(like.el, (copies.get(like.el) ?? 0) + 1);
      best = copyOf(like, at);
      pieces.push(best);
    }
    best.track = track; best.gone = false; best.waiting = false;
    busy(best, 1);
    byTrack.set(track, best);
  };

  /*
   * Decoration: the bigger pieces each carry one of the page's little things, at its own size, somewhere inside
   * (never over an edge). A piece keeps its sticker while it lasts; the stickers take turns so every one shows up.
   */
  const deco = document.createElement("div");
  deco.setAttribute("aria-hidden", "true");
  deco.style.cssText = "position:fixed;inset:0;z-index:2147483020;pointer-events:none;overflow:hidden;contain:strict";
  deco.dataset.badApple = ""; document.body.appendChild(deco);
  const pool = new Map<HTMLElement, Piece[]>();
  const idle = new Set<Piece>();
  let decoLook = "";
  let layerLook = "";
  const shown = new Map<HTMLElement, number>(), used = new Map<HTMLElement, number>();
  /*
   * The page's other things lie on top of the figure, as big as they'll go without leaving it: the biggest circle
   * that fits inside gets one, then the biggest that fits in what's left (overlapping a little, the bigger one on
   * top), down to small ones. So what plays the shape underneath only shows at the edges and in the thin parts.
   * Each keeps its spot for as long as it still fits there.
   */
  type Disc = { x: number; y: number; r: number; s: Piece; prop: Piece };
  const MINR = 2.5, MAXR = 12, LAP = 0.55;
  const gw = clip.gw, gh = clip.gh;
  const depth = new Float32Array(gw * gh), room = new Float32Array(gw * gh);
  let discs: Disc[] = [];
  const pick = (cell: number) => {
    const h = (cell * 2654435761) >>> 0;
    let prop = props[0], best = Infinity;
    props.forEach((q, i) => { const r = (shown.get(q.el) ?? 0) * 4 + (used.get(q.el) ?? 0) * 0.05 + (((h >>> (i % 24)) & 7) / 8); if (r < best) { best = r; prop = q; } });
    let s = pool.get(prop.el)?.pop();
    if (s) s.el.style.display = "";
    if (!s) {
      s = copyOf(prop, { x: 0, y: 0, w: 0, h: 0 }); deco.appendChild(s.el);
      /* Crisp when it's scaled up: drawn at its new size, not stretched from a snapshot. */
      s.el.style.setProperty("will-change", "auto");
      if (tiles.has(prop.el)) { s.el.style.setProperty("border-radius", "0", "important"); s.el.style.setProperty("box-shadow", "none", "important"); }
    }
    if (!pool.has(prop.el)) pool.set(prop.el, []);
    shown.set(prop.el, (shown.get(prop.el) ?? 0) + 1);
    used.set(prop.el, (used.get(prop.el) ?? 0) + 1);
    return { s, prop };
  };
  const drop = (d: Disc) => {
    d.s.cur = { x: 0, y: 0, w: 0, h: 0 }; draw(d.s);
    d.s.el.style.display = "none";
    pool.get(d.prop.el)!.push(d.s);
    shown.set(d.prop.el, (shown.get(d.prop.el) ?? 1) - 1);
  };
  /* Once one is down, the next can only be so big this near it. */
  const claim = (d: Disc) => {
    const reach = Math.ceil(d.r * 3) + 2;
    for (let y = Math.max(0, Math.floor(d.y - reach)); y < Math.min(gh, d.y + reach); y++) for (let x = Math.max(0, Math.floor(d.x - reach)); x < Math.min(gw, d.x + reach); x++) {
      const lim = Math.hypot(x + 0.5 - d.x, y + 0.5 - d.y) / LAP - d.r;
      if (lim < room[y * gw + x]) room[y * gw + x] = lim;
    }
  };
  /* `enter`, during the intro, says where one is on its way from the thing it's a copy of to its spot. */
  const decorate = (frame: Map<number, Box>, enter?: (d: Disc, to: Box) => Box) => {
    if (!props.length) return;
    /* How deep inside the figure each grid cell is, from this frame's pieces. */
    depth.fill(0);
    for (const b of frame.values()) {
      const x0 = Math.max(0, Math.round((b.x - ox) / scale)), y0 = Math.max(0, Math.round((b.y - oy) / scale));
      const x1 = Math.min(gw, Math.round((b.x + b.w - ox) / scale)), y1 = Math.min(gh, Math.round((b.y + b.h - oy) / scale));
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        if (b.round) { const dx = (x + 0.5 - (x0 + x1) / 2) / ((x1 - x0) / 2), dy = (y + 0.5 - (y0 + y1) / 2) / ((y1 - y0) / 2); if (dx * dx + dy * dy > 1) continue; }
        depth[y * gw + x] = 1e3;
      }
    }
    const D = Math.SQRT2;
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const i = y * gw + x; if (!depth[i]) continue;
      const u = y ? depth[i - gw] : 0, l = x ? depth[i - 1] : 0, ul = y && x ? depth[i - gw - 1] : 0, ur = y && x < gw - 1 ? depth[i - gw + 1] : 0;
      depth[i] = Math.min(depth[i], u + 1, l + 1, ul + D, ur + D);
    }
    for (let y = gh - 1; y >= 0; y--) for (let x = gw - 1; x >= 0; x--) {
      const i = y * gw + x; if (!depth[i]) continue;
      const d = y < gh - 1 ? depth[i + gw] : 0, r = x < gw - 1 ? depth[i + 1] : 0, dr = y < gh - 1 && x < gw - 1 ? depth[i + gw + 1] : 0, dl = y < gh - 1 && x ? depth[i + gw - 1] : 0;
      depth[i] = Math.min(depth[i], d + 1, r + 1, dr + D, dl + D);
    }
    room.fill(1e3);
    const fits = (x: number, y: number) => { const i = Math.floor(y) * gw + Math.floor(x); return Math.min(depth[i] - 0.5, room[i], MAXR); };
    /* The ones already down stay where they are if they still fit, biggest first. */
    const kept: Disc[] = [];
    for (const d of discs.sort((p, q) => q.r - p.r)) {
      const r = fits(d.x, d.y);
      if (r < MINR || r < d.r * 0.75) { drop(d); continue; }
      d.r = r > d.r * 1.3 ? r : Math.min(r, d.r);
      claim(d); kept.push(d);
    }
    discs = kept;
    while (discs.length < 60) {
      let best = MINR, at = -1;
      for (let i = 0; i < depth.length; i++) { const r = Math.min(depth[i] - 0.5, room[i], MAXR); if (r > best) { best = r; at = i; } }
      if (at < 0) break;
      const d: Disc = { x: (at % gw) + 0.5, y: Math.floor(at / gw) + 0.5, r: best, ...pick(at) };
      claim(d); discs.push(d);
    }
    const look = tone(paper.dark, mono * grown);
    for (const d of discs) {
      const cx = ox + d.x * scale, cy = oy + d.y * scale, R = d.r * scale, hm = d.prop.home;
      /* A circle fills its spot; a square thing sits inside it; an emoji runs a little over, its corners being empty. */
      const span = rounds.has(d.prop.el) ? 2 * R : tiles.has(d.prop.el) ? R * Math.SQRT2 : 2 * R;
      const z = span / Math.max(hm.w, hm.h), w = tiles.has(d.prop.el) ? span : hm.w * z, h = tiles.has(d.prop.el) ? span : hm.h * z;
      const to = { x: cx - w / 2, y: cy - h / 2, w, h };
      d.s.cur = enter ? enter(d, to) : to;
      draw(d.s);
      d.s.el.style.zIndex = String(Math.round(d.r * 10));
    }
    /* One filter over the lot of them, not one each: that many was slowing it right down. */
    if (decoLook !== look) { decoLook = look; deco.style.filter = look; }
  };

  const block = (e: Event) => { e.preventDefault(); };
  /* Down for more black-and-white, about a tenth a notch; lines and pages count as the pixels they'd scroll. */
  const wheel = (e: WheelEvent) => {
    e.preventDefault(); e.stopPropagation();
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
        side = !side; place(side);
        video.style.display = side ? "" : "none";
        if (!side) video.pause();
        if (fa >= 0) A = boxes(fa);
      }
    };
    const click = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); end(); };
    window.addEventListener("keydown", key);
    window.addEventListener("click", click, true);
    window.addEventListener("wheel", wheel, { passive: false, capture: true });
    window.addEventListener("touchmove", block, { passive: false });
    let over = false;
    /* The tab put out of sight ends it there and then: nothing is drawn while it's away, so there's no way out to play. */
    const away = () => { if (document.hidden && !over) { stop = true; clearTimeout(cue); finish(); } };
    document.addEventListener("visibilitychange", away);
    const finish = () => {
      if (over) return;
      over = true;
      document.removeEventListener("visibilitychange", away);
      window.removeEventListener("keydown", key);
      window.removeEventListener("click", click, true);
      window.removeEventListener("wheel", wheel, { capture: true });
      window.removeEventListener("touchmove", block);
      audio.pause();
      video?.pause(); video?.remove();
      layer.remove();
      deco.remove();
      ground.remove();
      hint.remove();
      sound.close();
      for (const p of pieces) if (p.real) p.el.style.removeProperty("transform");
      restore.reverse().forEach((r) => r());
      undo = null;
      playing = null;
      resolve();
    };

    /* The music after a beat, so the page has a moment to come apart; its clock leads when there is music. */
    /*
     * The page builds the frame it starts on, and the MV and the music start there. Not the very start: the MV
     * opens on a still black and then a sliver of her at the edge; at START she's there, already moving.
     */
    const f0 = Math.min(Math.floor(asked * clip.fps), clip.ready - 1);
    let first = f0;
    while (first < Math.min(clip.ready - 1, f0 + clip.fps * 10) && drawn(first) < 0.1 * clip.gw * clip.gh) first++;
    if (drawn(first) < 0.1 * clip.gw * clip.gh) first = f0;
    const from = first / clip.fps, lead = LEAD, span = LEAD;
    let anchor = performance.now() + lead - from * 1000;
    let music = false;
    /*
     * The picture never waits for the music. If it's there when it's due, it comes in a little before the frame
     * is done, fading up, so it's there when the MV starts moving; if it's still arriving, the line says so and
     * it joins wherever the picture has got to. Coming in late after a seek, it is moved up to the picture (a
     * few tries), not the picture back to it.
     */
    const FADE = Math.min(1000, from * 1000);
    const here = () => Math.max(from - FADE / 1000, (performance.now() - anchor) / 1000);
    let tries = 0;
    audio.addEventListener("playing", () => {
      if (priming) return;
      if (here() - audio.currentTime > 0.15 && tries++ < 4) { audio.currentTime = here() + 0.1; return; }
      music = true; wait.textContent = "";
      anchor = performance.now() - audio.currentTime * 1000;
    });
    audio.addEventListener("error", () => { wait.textContent = ""; });
    const join = () => {
      if (stop || ending || music) return;
      priming = false; audio.muted = false;
      audio.currentTime = here();
      if (here() < from) audio.volume = 0;
      audio.play().catch(() => { wait.textContent = ""; });
    };
    const play = () => {
      if (stop) return;
      if (audio.readyState >= 3) { join(); return; }
      if (!audio.error) wait.textContent = "downloading music · ";
      audio.addEventListener("canplay", join, { once: true });
    };
    const cue = setTimeout(play, lead - FADE);

    let fa = -1, A = new Map<number, Box>();
    const started = performance.now();
    /*
     * The opening frame is built a piece at a time, top to bottom like a scanline, each with a note: an element
     * of the page moves into its piece, a copy pops out of the card it's a copy of and springs into its own.
     * What the frame doesn't need folds away first.
     */
    const lag = new Map<Piece, number>();
    const popped = new Set<Piece>();
    const SPAN = 0.72, MOVE = 1 - SPAN;
    let notes = 0, heardAt = 0;
    const step = () => {
      if (over) return;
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
      /* scripts/bad-apple-check.mjs steps it frame by frame through `window.badAppleFrame`, with no intro and no music. */
      const pin = (window as { badAppleFrame?: number }).badAppleFrame;
      const intro = ending || pin !== undefined ? 1 : Math.min(1, (now - started) / span);
      const f = pin ?? (intro < 1 ? first : Math.floor(ft));
      if (pin !== undefined) { clearTimeout(cue); audio.pause(); }
      if (audio.volume < 1) audio.volume = FADE > 0 ? Math.min(1, Math.max(0, 1 - (started + lead - now) / FADE)) : 1;
      if (!stop && f >= clip.frames) stop = true;
      if (stop && !ending) {
        ending = now; clearTimeout(cue); audio.pause(); video?.pause();
        for (const p of pieces) { p.track = -1; p.since = now; }
        byTrack.clear();
      }

      if (!ending) {
        if (f !== fa) {
          fa = f;
          /* Ahead of the frames on a slow line, it holds on the last one that's arrived. */
          const g = Math.min(Math.max(f, 0), clip.ready - 1);
          A = boxes(g);
        }
        /* Tracks that ended free their pieces; new ones take the nearest free piece. Biggest first, so the page's own elements get the big shapes. */
        for (const [track, p] of byTrack) if (!A.has(track)) { p.track = -1; busy(p, -1); byTrack.delete(track); }
        for (const [track, box] of A) if (!byTrack.has(track)) cast(track, box);
        if (!lag.size) {
          const cast0 = [...byTrack.entries()].sort(([a], [b]) => { const p = A.get(a)!, q = A.get(b)!; return p.y + p.h / 2 - (q.y + q.h / 2) || p.x - q.x; });
          cast0.forEach(([, p], i) => lag.set(p, (SPAN * i) / Math.max(1, cast0.length - 1)));
        }
      }

      /*
       * Right after the code, the page turns into the opening frame: every element eases from its place into its
       * piece, the ones the frame doesn't need fold into their middles, copies grow where they go. From the music
       * on, every piece is exactly where its frame has it; at the end everything is home at once.
       */
      /* The backdrop and the black-and-white come in with the intro too. */
      if (grown < 1) {
        grown = ease(intro);
        retone();
      }
      const shared = ending ? "none" : tone(paper.dark, mono * grown);
      if (layerLook !== shared) { layerLook = shared; layer.style.filter = shared; }
      for (const p of pieces) {
        const box = ending ? (p.real ? p.home : null) : p.track >= 0 ? A.get(p.track)! : null;
        if (intro < 1) {
          const l = lag.get(p) ?? 0, k = Math.min(1, Math.max(0, (intro - l) / MOVE));
          if (!box) p.cur = p.real ? lerp(p.home, dot(p.home), ease(Math.min(1, intro / 0.2))) : dot(p.cur);
          else p.cur = lerp(p.home, box, p.real ? ease(k) : back(k));
          if (box && intro >= l && !popped.has(p)) {
            popped.add(p);
            if (now - heardAt > 28) { heardAt = now; sound.pop(notes++, ((box.x + box.w / 2) / innerWidth) * 2 - 1); }
          }
        } else p.cur = box ? { ...box } : { x: 0, y: 0, w: 0, h: 0 };
        /* A piece of the MV's white goes white, of its black goes black; an element still at home stays itself. */
        const playing = !ending && p.track >= 0 ? A.get(p.track) : null;
        /* The copies share one filter, on their layer: one each was halving the frame rate. */
        const want = !p.real ? (shared === "none" ? "none" : "shared") : playing ? tone(paper.dark, mono * grown, p.lum) : "none";
        if (!p.real) {
          if (p.tone !== want) { p.tone = want; if (want !== "none") p.el.style.setProperty("box-shadow", "none", "important"); }
        } else if (p.tone !== want) {
          p.tone = want;
          p.el.style.setProperty("filter", want, "important");
          /* A drop shadow would turn into a grey halo round the piece. */
          if (want !== "none") p.el.style.setProperty("box-shadow", "none", "important");
        }
        draw(p);
        /* A copy with nothing to play isn't drawn at all, or they pile up and slow it down as it goes. */
        if (!p.real && intro >= 1 && idle.has(p) !== !box) { if (box) idle.delete(p); else idle.add(p); p.el.style.display = box ? "" : "none"; }
      }
      /* The stickers come on once the page has turned into the MV. */
      /*
       * The little things are part of the build too: each copy springs out of the apple, portrait or picture it's
       * a copy of and onto the figure, top to bottom with the rest, with its own note.
       */
      if (!ending) decorate(A, intro >= 1 ? undefined : (d, to) => {
        const l = SPAN * Math.min(1, Math.max(0, (to.y + to.h / 2) / innerHeight)), k = Math.min(1, Math.max(0, (intro - l) / MOVE));
        if (k > 0 && !popped.has(d.s)) {
          popped.add(d.s);
          if (now - heardAt > 28) { heardAt = now; sound.pop(notes++, ((to.x + to.w / 2) / innerWidth) * 2 - 1); }
        }
        return lerp(d.prop.home, to, back(k));
      });

      if (ending) { finish(); return; }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
