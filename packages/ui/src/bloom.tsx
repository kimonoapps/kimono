"use client";

import { useId, type ReactNode, type SVGProps } from "react";
import { type BloomIdentityInput } from "./bloom-identity";
import { inkBloomMarkup } from "./ink-bloom";
import { cx } from "./cx";

export { createBloomIdentity, petalPath, veinPath, type BloomIdentity, type BloomIdentityInput } from "./bloom-identity";

/**
 * The one bloom renderer. Every mark an app shows — launcher tile, header
 * lockup, favicon — is this drawing at a different size. There is deliberately
 * no second one: two renderers is how the tile and the lockup drift apart.
 */
export function BloomMark({ identity: input, children, centre = 20, ...props }: SVGProps<SVGSVGElement> & {
  identity: BloomIdentityInput;
  children?: ReactNode;
  /** Radius of the heart. Larger leaves room for a glyph. */
  centre?: number;
}) {
  const unique = useId().replaceAll(":", "");
  /* Drawn in ink and wash by the same function the server uses (bloom-svg.ts). */
  return <svg viewBox="0 0 100 100" aria-hidden="true" {...props}>
    <g dangerouslySetInnerHTML={{ __html: inkBloomMarkup(input, centre, unique) }}/>
    {/* The glyph is brushed too: the bloom's fine ink wobble, inside the heart. */}
    <g className="app-bloom-glyph" clipPath={`url(#bloom-centre-clip-${unique})`}><g filter={`url(#ink-fine-${unique})`}>{children}</g></g>
  </svg>;
}

/** Reusable Kimono sakura mon. The five petals share one geometry and the
 * centre uses a folded collar motif, so it stays recognisable from favicon to hero. */
export function SakuraMon({ className = "" }: { className?: string }) {
  const inkId = `sakura-ink-${useId().replaceAll(":", "")}`;
  const petals = [0, 72, 144, 216, 288];

  return (
    <svg className={cx("sakura-mon", className)} viewBox="0 0 100 100" fill="none" aria-hidden="true">
      <defs>
        <filter id={inkId} x="-15%" y="-15%" width="130%" height="130%">
          <feTurbulence type="fractalNoise" baseFrequency=".035 .09" numOctaves="2" seed="17" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale=".7" />
        </filter>
      </defs>
      <g filter={`url(#${inkId})`}>
        {petals.map((rotation) => (
          <g key={rotation} transform={`rotate(${rotation} 50 50)`}>
            <path className="sakura-mon-petal-shadow" d="M50 47 C36 39 31 21 41 10 C45 5 50 3 50 3 C50 3 56 5 60 10 C70 21 64 39 50 47Z" />
            <path className="sakura-mon-petal" d="M50 45 C39 38 34 23 42 13 C45 9 48 7 50 6 C52 7 55 9 58 13 C66 23 61 38 50 45Z" />
            <path className="sakura-mon-vein" d="M50 41 C48 30 49 19 50 10" />
          </g>
        ))}
      </g>
      <circle className="sakura-mon-centre" cx="50" cy="50" r="12" />
      <path className="sakura-mon-collar" d="M42 45 L50 52 L58 45 L55 59 L50 64 L45 59Z" />
      <circle className="sakura-mon-dot" cx="50" cy="50" r="2.5" />
    </svg>
  );
}

/**
 * Kimono's own mark: the ink branch drawn as one solid form, in whatever colour
 * the surrounding text is. It is inline SVG rather than an image so the header
 * and the sign-in page cannot drift apart — both render this, at any size.
 */
/** The branch as one outline: stem, two twigs and the blossom drawn in a single line, in a 1 12 111 106 box. */
export const KIMONO_BRANCH_PATH = "M91.4 43.4 L93.1 43.5 L94 43.5 L95.7 43.2 L96.5 43 L97.3 42.8 L98.1 42.4 L98.8 42 L99.5 41.6 L100.1 41 L100.8 40.3 L101.5 39.3 L102.1 38.4 L102.5 37.6 L103.1 36.4 L103.5 35.1 L103.8 34.1 L103.2 33.2 L102.5 32.4 L101.6 31.5 L100.8 30.8 L99.9 30.1 L98.6 29.4 L97.8 28.9 L96.9 28.6 L95.9 28.4 L95 28.2 L94.1 28.1 L93.2 28.1 L92.3 28.1 L91.4 28.3 L90.5 28.5 L89.6 28.7 L88.7 29.1 L87.7 29.5 L88.6 28 L88.9 27.1 L89.5 25.4 L89.7 24.6 L89.9 22.9 L89.9 22 L89.8 21.2 L89.7 20.4 L89.5 19.6 L89.2 18.8 L88.4 17.3 L87.7 16.3 L86.8 15.3 L86.1 14.6 L85.1 13.8 L83.9 13 L82.9 13.3 L81.7 13.8 L80.6 14.4 L79.6 15 L79 15.5 L77.9 16.4 L77.3 17.1 L76.7 17.9 L76.2 18.7 L75.7 19.5 L75.3 20.4 L75 21.3 L74.8 22.2 L74.6 23.1 L74.5 24 L74.4 25 L74.4 25.9 L74.5 26.9 L74.7 28 L74 27.2 L72.7 25.8 L71.3 24.7 L70.6 24.2 L69 23.4 L68.2 23.1 L67.4 22.9 L66.5 22.7 L65.7 22.6 L64.8 22.6 L64 22.6 L62.7 22.9 L61.1 23.5 L59.9 24.1 L59.1 24.6 L57.9 25.4 L56.8 26.3 L56.8 27.3 L56.9 28.7 L57.2 30 L57.5 31.1 L57.8 31.9 L58.4 33.2 L58.9 34.1 L59.4 34.9 L60 35.6 L60.7 36.3 L61.4 36.9 L62.2 37.5 L63 38 L63.8 38.4 L64.7 38.8 L65.6 39.1 L66.5 39.3 L68.3 39.6 L67.1 40.2 L65.5 41.1 L64.1 42.2 L62.9 43.4 L62.3 44.1 L61.8 44.8 L61.4 45.5 L61.1 46.3 L60.8 47.1 L60.5 47.9 L60.4 48.9 L60.4 50.5 L60.6 52.1 L60.8 53.1 L61 54 L61.6 55.6 L62.8 56 L64.2 56.3 L65.5 56.4 L67.1 56.3 L63.5 61.4 L59.6 66.5 L59.1 67 L58.5 67.2 L57.9 67.3 L57.3 67.2 L56.9 67.1 L56.4 66.8 L56.1 66.5 L55.8 66.1 L51.8 56.2 L50.7 54.1 L48.6 50.1 L48.3 49.9 L47.9 49.9 L45.9 51 L45.8 51.3 L45.8 51.6 L47.3 54.4 L49.5 58.9 L50.5 61.1 L51.3 63.5 L52.3 67.6 L52.7 70.2 L53.1 74.1 L53 74.7 L52.8 75.2 L52.6 75.6 L51 77.6 L48.4 80.5 L46.3 82.8 L43.7 85.5 L40.9 88 L37.6 90.8 L34.3 93.5 L31.4 95.7 L29.1 97.3 L26.7 98.8 L24.8 99.9 L22.2 101.2 L19.6 102.4 L16.9 103.5 L13.4 104.8 L9.6 106.2 L9.4 106.3 L9.2 106.6 L9.3 106.9 L13 116.7 L13.1 116.9 L13.4 117 L13.7 117 L17.1 115.5 L20.1 114 L23.7 111.9 L27.8 109.3 L31.7 106.6 L35.5 103.8 L38.9 101.1 L39.3 100.8 L39.7 100.7 L41.2 100.4 L42.6 100.4 L44.1 100.7 L45.4 101.1 L46.8 101.7 L48.1 102.4 L50 103.9 L51.5 105.3 L51.8 105.4 L52.2 105.2 L53.7 103.7 L53.8 103.4 L53.8 103.1 L53.1 102.4 L52.2 101.6 L50 99.9 L48.2 98.8 L46.3 97.9 L45.8 97.5 L45.3 96.9 L45.2 96.1 L45.2 95.4 L45.5 94.7 L45.8 94.3 L50.8 88.9 L53.4 85.8 L55 83.9 L56.5 82 L59 78.6 L62.8 72.8 L67.6 65.2 L70.9 59.5 L74.6 53 L75.7 51.8 L76.3 51 L76.8 50.2 L77.6 48.7 L77.7 50 L77.9 50.8 L78.4 52.6 L78.7 53.4 L79.4 54.9 L79.9 55.6 L80.4 56.2 L81 56.8 L81.6 57.4 L82.3 57.9 L83 58.3 L84.5 58.9 L85.7 59.3 L86.7 59.4 L88 59.6 L89.3 59.6 L90.7 59.5 L91.4 58.7 L91.9 57.8 L92.3 57 L92.7 56 L93.1 54.9 L93.3 54.1 L93.5 53.1 L93.6 52.2 L93.6 51.2 L93.6 50.3 L93.4 49.4 L93.2 48.5 L92.9 47.6 L92.6 46.7 L92.2 45.9 L91.7 45.1 L91.1 44.4 L90.1 43.2Z";

/**
 * `weight` thickens the whole line a little, in the drawing's own units, so the
 * twigs survive where the mark is small (a header, the rail). Leave it at 0
 * where the branch is drawn large.
 */
export function KimonoBranch({ className = "", weight = 2.5 }: { className?: string; weight?: number }) {
  return (
    <svg className={cx("kimono-branch", className)} viewBox="1 12 111 106" fill="currentColor" aria-hidden="true">
      <path d={KIMONO_BRANCH_PATH} stroke="currentColor" strokeWidth={weight} strokeLinejoin="round" />
    </svg>
  );
}

/** The product lockup: the mark, and the name beside it. */
export function KimonoMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className={cx("kimono-mark", compact && "kimono-mark-compact")} aria-label="Kimono">
      <span className="kimono-mark-symbol"><KimonoBranch /></span>
      {!compact ? <span className="kimono-mark-word">kimono</span> : null}
    </span>
  );
}
