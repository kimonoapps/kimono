import type { ElementType, HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

/*
 * 字 Type roles (ADR 0007). Every piece of text wears one: a face and a
 * weight from tokens.css. The size stays with the element, so a name can be
 * 15px on a poster and 46px in the greeting and still be the same name.
 */

export type TypeRole = "name" | "headline" | "title" | "label" | "body" | "caption" | "mono" | "arabic";

/** Text in one role (`kind`, since `role` is ARIA's). `as` picks the element, a span by default. */
export function Type({ kind, as: Tag = "span", className, children, ...rest }: { kind: TypeRole; as?: ElementType; children?: ReactNode } & HTMLAttributes<HTMLElement>) {
  return <Tag className={cx(`k-type-${kind}`, className)} {...rest}>{children}</Tag>;
}

/** A name: the greeting, the wordmark, an app's name, a film's or show's title. */
export function Name(props: { as?: ElementType; children?: ReactNode } & HTMLAttributes<HTMLElement>) {
  return <Type kind="name" {...props} />;
}
