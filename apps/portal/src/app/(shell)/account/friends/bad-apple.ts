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
type Box = { x: number; y: number; w: number; h: number };

const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
/* How long the page has to come apart before the music. */
const LEAD = 900;
/* How far (of the screen's diagonal) an element travels to play a new piece. */
const REACH = 0.3;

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
  for (let f = 0, o = 20; f < frames; f++) { at[f] = o; o += 2 + view.getUint16(o, true) * 6; }
  return { gw: view.getUint16(6, true), gh: view.getUint16(8, true), fps: view.getFloat32(10, true), frames, tracks: view.getUint16(18, true), at, view };
}

/* ── Which elements dance ───────────────────────────────────────────── */

function visible(el: Element, r: DOMRect): boolean {
  if (r.width < 14 || r.height < 14) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
}
function piece(el: Element): boolean {
  if (Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim())) return true;
  if (/^(IMG|SVG|CANVAS|VIDEO|PICTURE|BUTTON|A|H1|H2|H3|P|INPUT|TEXTAREA|SELECT|LABEL|Q|NAV)$/i.test(el.tagName)) return true;
  const cs = getComputedStyle(el);
  const bg = cs.backgroundColor;
  return (bg !== "transparent" && !/rgba\(.*,\s*0\)$/.test(bg)) || cs.backgroundImage !== "none" || cs.boxShadow !== "none" || parseFloat(cs.borderTopWidth) > 0;
}
/** The outermost things that read as one piece: a widget, a button, the name. Big containers are opened up instead. */
function gather(root: Element, max = 140): HTMLElement[] {
  const vw = innerWidth, vh = innerHeight, picked: HTMLElement[] = [];
  const walk = (el: Element) => {
    if (picked.length >= max || el.closest("[data-bad-apple]")) return;
    const r = el.getBoundingClientRect();
    if (r.bottom < -vh || r.top > vh * 2.5 || !visible(el, r)) return;
    const huge = r.width > vw * 0.92 || r.height > vh * 0.85 || r.width * r.height > vw * vh * 0.3;
    const kids = Array.from(el.children);
    const inner = kids.filter(piece).length;
    /* A big box is opened up into what's in it, unless there's nothing in it to open (a banner): then it moves whole. */
    if (piece(el) && (huge ? el.children.length === 0 : !(r.width * r.height > vw * vh * 0.12 && inner >= 3))) { picked.push(el as HTMLElement); return; }
    kids.forEach(walk);
  };
  Array.from(root.children).forEach(walk);
  return picked.sort((a, b) => { const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(); return q.width * q.height - p.width * p.height; });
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
    const m = color.match(/[\d.]+/g);
    if (!m || (m[3] !== undefined && Number(m[3]) < 0.9)) continue;
    const [r, g, b] = m.map(Number);
    return { color, dark: 0.2126 * r + 0.7152 * g + 0.0722 * b < 128 };
  }
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  return { color: dark ? "#111" : "#fff", dark };
}

const lerp = (a: Box, b: Box, t: number): Box => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t });

let playing: (() => void) | null = null;

/* A piece is a real element of the page or, only when a frame needs more pieces than the page has, a copy of one. */
type Piece = { el: HTMLElement; home: Box; aspect: number; real: boolean; cur: Box; track: number; since: number; gone: boolean; waiting: boolean };

/** Plays it on the page; resolves when it's over (the end, Escape, or a click). */
export async function playBadApple(root: Element = document.querySelector("main") ?? document.body): Promise<void> {
  if (playing) { playing(); return; }
  const paper = paperOf(root);
  /* The page's own background is one colour of the MV; its elements, as they are, are the other. */
  const clipP = loadClip(!paper.dark);
  const audio = new Audio("/bad-apple/audio.m4a");
  audio.preload = "auto";
  const els = gather(root);
  let clip: Clip;
  try { clip = await clipP; } catch { return; }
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

  const pieces: Piece[] = els.map((el) => {
    const r = el.getBoundingClientRect();
    const home = { x: r.left, y: r.top, w: r.width, h: r.height };
    set(el, "transform-origin", "0 0");
    set(el, "translate", "none"); set(el, "rotate", "none"); set(el, "scale", "none");
    set(el, "transition", "none");
    set(el, "will-change", "transform");
    set(el, "position", getComputedStyle(el).position === "static" ? "relative" : getComputedStyle(el).position);
    set(el, "z-index", "2147483000");
    set(el, "pointer-events", "none");
    return { el, home, aspect: Math.log(home.w / home.h), real: true, cur: { ...home }, track: -1, since: 0, gone: false, waiting: true };
  });

  /* Copies live in their own layer, frozen so they look right anywhere. */
  const layer = document.createElement("div");
  layer.dataset.badApple = "";
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:fixed;inset:0;z-index:2147483001;pointer-events:none;overflow:hidden;contain:strict";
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
    return { el, home: src.home, aspect: src.aspect, real: false, cur: { x: at.x + at.w / 2, y: at.y + at.h / 2, w: 0, h: 0 }, track: -1, since: 0, gone: false, waiting: false };
  };
  const draw = (p: Piece) => {
    const c = p.cur, h = p.home;
    const tx = p.real ? c.x - h.x : c.x, ty = p.real ? c.y - h.y : c.y;
    p.el.style.setProperty("transform", `translate3d(${tx}px,${ty}px,0) scale(${Math.max(c.w, 0.001) / h.w},${Math.max(c.h, 0.001) / h.h})`, "important");
  };

  const scale = Math.min(innerWidth / clip.gw, innerHeight / clip.gh);
  const ox = (innerWidth - clip.gw * scale) / 2, oy = (innerHeight - clip.gh * scale) / 2;
  const diag = Math.hypot(innerWidth, innerHeight);
  const boxes = (f: number) => {
    const out = new Map<number, Box>();
    const v = clip.view;
    let o = clip.at[Math.min(Math.max(f, 0), clip.frames - 1)];
    const count = v.getUint16(o, true); o += 2;
    for (let i = 0; i < count; i++, o += 6) {
      const x0 = Math.round(ox + v.getUint8(o + 2) * scale), y0 = Math.round(oy + v.getUint8(o + 3) * scale);
      const x1 = Math.round(ox + (v.getUint8(o + 2) + v.getUint8(o + 4)) * scale), y1 = Math.round(oy + (v.getUint8(o + 3) + v.getUint8(o + 5)) * scale);
      /* A hair of overlap so neighbours don't show a seam. */
      out.set(v.getUint16(o, true), { x: x0 - 0.5, y: y0 - 0.5, w: x1 - x0 + 1, h: y1 - y0 + 1 });
    }
    return out;
  };

  /* Who plays a track that just appeared: the free piece nearest to it and closest in shape, the page's own elements first; a copy only when none is free. */
  const byTrack = new Map<number, Piece>();
  const cast = (track: number, at: Box, now: number) => {
    const aspect = Math.log(Math.max(at.w, 1) / Math.max(at.h, 1));
    let best: Piece | null = null, cost = Infinity;
    for (const p of pieces) {
      if (p.track >= 0) continue;
      const d = Math.hypot(p.cur.x + p.cur.w / 2 - (at.x + at.w / 2), p.cur.y + p.cur.h / 2 - (at.y + at.h / 2)) / diag;
      /* Nothing crosses the screen to get there; past this a copy grows in place instead. */
      if (d > REACH) continue;
      /* The nearest free piece, near enough in shape; the page's own elements win a near tie. */
      const c = d + 0.04 * Math.abs(p.aspect - aspect) - (p.real ? 0.05 : 0) - (p.waiting ? 0.03 : 0);
      if (c < cost) { cost = c; best = p; }
    }
    if (!best) {
      let like = pieces[0];
      for (const p of pieces) if (p.real && Math.abs(p.aspect - aspect) < Math.abs(like.aspect - aspect)) like = p;
      best = copyOf(like, at);
      pieces.push(best);
    }
    best.track = track; best.since = now; best.gone = false; best.waiting = false;
    byTrack.set(track, best);
  };

  const block = (e: Event) => { e.preventDefault(); };
  return new Promise<void>((resolve) => {
    let stop = false, ending = 0;
    const end = () => { stop = true; };
    playing = end;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") end(); };
    const click = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); end(); };
    window.addEventListener("keydown", key);
    window.addEventListener("click", click, true);
    window.addEventListener("wheel", block, { passive: false });
    window.addEventListener("touchmove", block, { passive: false });
    const finish = () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("click", click, true);
      window.removeEventListener("wheel", block);
      window.removeEventListener("touchmove", block);
      audio.pause();
      layer.remove();
      for (const p of pieces) if (p.real) p.el.style.removeProperty("transform");
      restore.reverse().forEach((r) => r());
      playing = null;
      resolve();
    };

    /* The music after a beat, so the page has a moment to come apart; its clock leads when there is music. */
    let anchor = performance.now() + LEAD;
    let music = false;
    audio.addEventListener("playing", () => { music = true; anchor = performance.now() - audio.currentTime * 1000; });
    const cue = setTimeout(() => { if (!stop) audio.play().catch(() => { music = false; }); }, LEAD);

    let fa = -1, fb = -1, A = new Map<number, Box>(), B = new Map<number, Box>();
    let last = performance.now();
    const step = () => {
      const now = performance.now(), dt = Math.min(64, now - last);
      last = now;
      if (music && !audio.paused) {
        const want = audio.currentTime * 1000, have = now - anchor;
        if (Math.abs(want - have) > 60) anchor = now - want;
      }
      const ft = Math.max(0, ((now - anchor) / 1000) * clip.fps);
      const f = Math.floor(ft), a = ft - f;
      if (!stop && f >= clip.frames) stop = true;
      if (stop && !ending) {
        ending = now; clearTimeout(cue); audio.pause();
        for (const p of pieces) { p.track = -1; p.since = now; }
        byTrack.clear();
      }

      if (!ending) {
        if (f !== fa) { fa = f; A = f === fb ? B : boxes(f); }
        if (f + 1 !== fb) { fb = f + 1; B = boxes(f + 1); }
        /* Tracks that ended free their pieces; new ones take the nearest free piece. Biggest first, so the page's own elements get the big shapes. */
        /* A track that ended, or that jumps far in one frame, is a new piece: its element is freed rather than sent across. */
        for (const [track, p] of byTrack) {
          const box = A.get(track);
          if (!box || Math.hypot(box.x + box.w / 2 - (p.cur.x + p.cur.w / 2), box.y + box.h / 2 - (p.cur.y + p.cur.h / 2)) > diag * 0.15 && now - p.since > 400) { p.track = -1; byTrack.delete(track); }
        }
        for (const [track, box] of A) if (!byTrack.has(track)) cast(track, box, now);
      }

      let moving = false;
      for (const p of pieces) {
        let target: Box, tau: number;
        if (ending) { target = p.real ? p.home : { x: p.cur.x + p.cur.w / 2, y: p.cur.y + p.cur.h / 2, w: 0, h: 0 }; tau = p.real ? 170 : 60; }
        else if (p.track >= 0) {
          const box = A.get(p.track)!, next = B.get(p.track);
          const near = next && Math.hypot(next.x - box.x, next.y - box.y) < diag * 0.15;
          target = next && near ? lerp(box, next, a) : box;
          /* Just cast: it travels there; once there it holds the frame tightly. */
          tau = 24 + 70 * Math.exp(-(now - p.since) / 120);
        } else if (p.waiting) { target = p.home; tau = 1; }
        /* Until the MV first needs it, an element stays where it lives on the page. */
        else { target = { x: p.cur.x + p.cur.w / 2, y: p.cur.y + p.cur.h / 2, w: 0, h: 0 }; tau = 45; }
        const k = 1 - Math.exp(-dt / tau), c = p.cur;
        c.x += (target.x - c.x) * k; c.y += (target.y - c.y) * k; c.w += (target.w - c.w) * k; c.h += (target.h - c.h) * k;
        const off = Math.abs(target.x - c.x) + Math.abs(target.y - c.y) + Math.abs(target.w - c.w) + Math.abs(target.h - c.h);
        if (off > 0.5) moving = true;
        draw(p);
      }

      if (ending && (!moving || now - ending > 3000)) { finish(); return; }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
