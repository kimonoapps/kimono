/**
 * 型 Kata's theme, as one typed object for components that style in TS.
 *
 * Every entry is a CSS value that refers to a Kata role (`var(--k-…)`), and
 * every derived shade is a `color-mix()` the browser resolves. Nothing is a
 * hex worked out in JS, so a shade read here follows light and dark, and an
 * app's accent, on its own. Stylesheets keep using the `--k-` roles directly;
 * this is the same vocabulary for `style={{ … }}` and for marks drawn in JS.
 *
 *   style={{ color: theme.accent.text, background: theme.accent.wash(12) }}
 *   <InkBlot tint={theme.role.moss} … />
 *
 * Where a hex is unavoidable (a bloom or crest SVG served to the phone as a
 * file, the Compose app's tokens) use `accentRamp()` or KataTokens.kt.
 */

const v = (name: string) => `var(--k-${name})`;
const pct = (amount: number) => `${Math.round(Math.min(100, Math.max(0, amount)) * 10) / 10}%`;

/** `amount` percent of `colour` in `toward`, mixed by the browser. */
export function mix(colour: string, toward: string, amount: number) {
  return `color-mix(in oklab, ${colour} ${pct(amount)}, ${toward})`;
}

/**
 * The operations every colour in the theme carries. Prefer `deepen` and
 * `soften`: they move towards the text and towards the page, so "deeper" stays
 * more legible by night too. `darken` and `lighten` are literal, for an
 * object (a shadow under a disc, a glint on a seal) that is dark or light
 * whatever the theme.
 */
export type Shade = {
  /** The colour itself. */
  toString(): string;
  readonly value: string;
  /** Towards the text: more contrast in either theme. 0–1. */
  deepen(by: number): string;
  /** Towards the page: quieter in either theme. 0–1. */
  soften(by: number): string;
  /** Towards black. 0–1. */
  darken(by: number): string;
  /** Towards white. 0–1. */
  lighten(by: number): string;
  /** A wash: `percent` of the colour over the page. */
  wash(percent: number): string;
  /** See-through: `percent` of the colour over nothing. */
  alpha(percent: number): string;
};

function shade(value: string): Shade {
  return {
    value,
    toString: () => value,
    deepen: (by) => mix(value, v("on-surface"), 100 - by * 100),
    soften: (by) => mix(value, v("surface"), 100 - by * 100),
    darken: (by) => mix(value, "black", 100 - by * 100),
    lighten: (by) => mix(value, "white", 100 - by * 100),
    wash: (percent) => `color-mix(in srgb, ${value} ${pct(percent)}, ${v("container-lowest")})`,
    alpha: (percent) => `color-mix(in srgb, ${value} ${pct(percent)}, transparent)`,
  };
}

export const theme = {
  /** The current app's colour, set once by `<AccentScope>` round its pages; suō in the house. */
  accent: {
    ...shade(v("app-accent")),
    /** Coloured text and links in the app's colour, softened by night. */
    text: shade(v("app-text")),
    /** The selection marker and a mark's ink. */
    mark: shade(v("app-mark")),
    /** Deeper, for pressed seals and danger. */
    deep: shade(v("accent-deep")),
    /** The palest wash: the petal tip, a chosen row. */
    pale: shade(v("accent-pale")),
    /** Text and icons on an accent fill. */
    on: v("on-accent"),
    container: v("primary-container"),
    onContainer: v("on-primary-container"),
  },

  /** Kata's named pigments, as roles: they shift by night like everything else. */
  role: {
    suo: shade(v("suo")),
    suoDeep: shade(v("suo-deep")),
    sakura: shade(v("sakura")),
    plum: shade(v("plum")),
    moss: shade(v("moss")),
    mossDeep: shade(v("moss-deep")),
    wood: shade(v("wood")),
    woodEdge: shade(v("wood-edge")),
    urushi: shade(v("urushi")),
    secondary: shade(v("secondary")),
    tertiary: shade(v("tertiary")),
  },

  /** Hierarchy is a step in tone: page, then containers from lowest to highest. */
  surface: {
    page: v("surface"),
    lowest: v("container-lowest"),
    low: v("container-low"),
    base: v("container"),
    high: v("container-high"),
    highest: v("container-highest"),
    /** What floats: menus, dialogs, popovers. */
    raised: v("container-high"),
    inverse: v("inverse-surface"),
    onInverse: v("on-inverse-surface"),
    /** Darkens a sheet's backdrop or a photo's controls. */
    scrim: (percent: number) => `color-mix(in srgb, ${v("scrim")} ${pct(percent)}, transparent)`,
  },

  ink: {
    text: shade(v("on-surface")),
    soft: shade(v("on-surface-variant")),
    faint: shade(v("faint")),
    /** Lighter-than-paper, for knocked-out marks. */
    paper: v("paper-lift"),
  },

  line: {
    hair: v("hair"),
    deep: v("hair-deep"),
    width: v("hairline"),
  },

  radius: {
    xs: v("r-xs"), s: v("r-s"), m: v("r-m"), l: v("r-l"), lPlus: v("r-l-plus"),
    xl: v("r-xl"), xlPlus: v("r-xl-plus"), xxl: v("r-2xl"), full: v("r-full"),
  },

  shadow: {
    /** An object resting on its ground: a thumb, a cover, a picked segment. */
    rest: v("shadow-rest"),
    /** A surface floating above the page. */
    raised: v("shadow-raised"),
    /** The base a seal stands on. */
    hanko: v("shadow-hanko"),
    /** The colour a hand-tuned shadow mixes from: plum by day, black at night. */
    ink: (percent: number) => `color-mix(in srgb, ${v("shadow-ink")} ${pct(percent)}, transparent)`,
  },

  motion: {
    state: v("t-state"),
    fold: v("t-fold"),
    seat: v("t-seat"),
    spring: v("spring"),
    springFast: v("spring-fast"),
    settle: v("ease-settle"),
    leave: v("ease-leave"),
  },
} as const;

export type Theme = typeof theme;
