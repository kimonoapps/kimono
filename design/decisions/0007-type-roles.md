# ADR 0007: Type roles — every piece of text wears one

- Status: Accepted
- Date: 2026-12-08
- Sheet: `specimens/15-display-type.html`

## Context

ADR 0005 chose the faces and ADR 0006 the phone's scale, but nothing made a
page use them. Each app set its own type: the Portal's CSS had 687 `font`,
`font-family` and `font-weight` declarations across 27 files, of which only
about 16 used Kata's type classes. Apps kept their own aliases (`--display`
in Watch and `m3.css`, `--b-display` in Books, `--ui`, `--sans`), Books
hard-coded `"Shippori Mincho"`, and `m3.css` named families that the Portal
never loads under those names. Weights ran from 400 to 800, with 800 on
Watch's titles.

On 2026-12-08 the owner tried Hina Mincho for names. Previewing it meant
overriding about a dozen one-off selectors, and the owner called the CSS
"extremely inconsistent and everything is all slopped up instead of
everything using Kata". Bold titles and a weight ramp were ruled out on the
same sheet (`motifs.md`).

## Decision

Type is a set of **roles**. Each role is one face token and one weight token
in `packages/ui/src/styles/tokens.css`, and nothing else in Kata or the Portal
names a family or a weight.

| Role | Face | Weight | For |
| --- | --- | --- | --- |
| name | `--k-face-name` → Mincho | `--k-weight-name` 600 | the greeting, the Kimono wordmark, an app's name in its lockup, a film's or show's title |
| headline | `--k-face-headline` → Mincho | `--k-weight-headline` 600 | a page's title, a section's headline, an empty state's line |
| title | `--k-face-title` → Gothic | `--k-weight-title` 700 | a row's, a card's or a dialog's title; a seal's word |
| label | `--k-face-label` → Gothic | `--k-weight-label` 700 | labels, tabs, chips, counts at 13px and under |
| body | `--k-face-body` → Gothic | `--k-weight-body` 400 | everything read |
| caption | `--k-face-caption` → Gothic | `--k-weight-caption` 500 | secondary lines: a date, a size, who |
| mono | `--k-face-mono` → `--k-mono` | `--k-weight-mono` 400 | an address, a number, code |
| arabic | `--k-face-arabic` → Scheherazade | `--k-weight-arabic` 400 | Quranic text and hadith |

- **Name** is its own role so the title face can change in one place. It
  points at Shippori Mincho until sheet 15 settles; switching to Hina is
  `--k-face-name` and `--k-weight-name`, and the font file in `faces.css`.
- A declaration keeps its size and line height and takes its face and weight
  from a role: `font: var(--k-weight-title) 15px/1.25 var(--k-face-title)`.
- `.k-type-name`, `.k-type-headline`, `.k-type-title`, `.k-type-label`,
  `.k-type-body`, `.k-type-caption`, `.k-type-mono` and `.k-type-arabic` set a
  role and no size. `<Type kind="…">` and `<Name>` in `@kimono/ui` render them.
  The set pieces `.k-display`, `.k-title`, `.k-heading`, `.k-label` and
  `.k-caption` add the scale's sizes.
- The `@font-face` rules move from the Portal into Kata (`styles/faces.css`).
- The Books reader's reading fonts are the reader's choice and stay outside
  the roles.

## Consequences

- App aliases (`--display`, `--b-display`, `--ui`, `--sans`, `--mono`,
  `--cd-ar`) and hard-coded family names are gone. `m3.css`'s `--display` and
  `--sans` named "Shippori Mincho" and "Zen Maru Gothic", which the Portal
  never loads, so text using them fell back to Hiragino; it now gets Kimono's
  faces.
- Zen Maru Gothic ships 400, 500 and 700, and Shippori only 600, so 600, 650
  and 800 on Gothic already drew as 700 and on Mincho as 600. Folding them into
  the roles changes nothing on screen. What does change is what was heavier
  than its role: mono set at 500–700 is now 400.
- Watch no longer loads Shippori's 800 cut from Google Fonts. Its titles never
  used it: they asked for `--k-display`, which names Kimono's own 600 face.
- A grep for `font-family`, `font-weight` or a `font:` shorthand outside
  `tokens.css` and `faces.css` should find only role tokens and `inherit`.
