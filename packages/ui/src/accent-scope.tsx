import type { CSSProperties, HTMLAttributes } from "react";
import { cx } from "./cx";

/**
 * Sets an app's one colour round its pages. Everything inside (seals, links,
 * selection, containers, the theme object's `accent`) takes it, and every
 * shade is derived by the browser, so it follows light and dark on its own.
 */
export function AccentScope({ accent, className, style, ...rest }: { accent: string } & HTMLAttributes<HTMLDivElement>) {
  return <div className={cx("k-accent", className)} style={{ ...accentStyle(accent), ...style }} {...rest} />;
}

/** The scope's style, for a wrapper that is already some other element: add the `k-accent` class too. */
export function accentStyle(accent: string): CSSProperties {
  return { "--k-accent-seed": accent } as CSSProperties;
}
