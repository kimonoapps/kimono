# Kata audit — December 2026

Which Portal styling was hand-rolled, what in 型 Kata replaces it, and what
Kata was missing. Type (`font*`, `line-height`) is out of scope here; the type
roles work owns it.

Counts are from the inventory taken before the migration (declarations with a
raw value). "Done" means the app now reads Kata for it; anything still raw is
listed under exceptions.

## By app

| App | Hand-rolled | Replaced by | Status |
| --- | --- | --- | --- |
| Shell, Home (`shell.css`, `globals.css`) | 22 hex, 23 rgb, 28 shadows, 37 radii, 30 durations; a second alias layer in `m3.css` (`--primary`, `--sc-*`, `--r-*`, `--mo-*`); ~230 dead paper-era rules | Kata roles, `--k-r-*`, `--k-shadow-*`, `--k-t-*` and eases; `.app-frame.in-app` re-declares `--k-primary` | Done. Alias layer gone except the font aliases |
| Watch (`watch.css`) | 32 hex, 100 rgb, 37 shadows, 113 radii, 82 durations; its own night palette | `.k-night` tokens (shades, washes, white, gold) | Done. Night palette is Kata's night |
| Books (`books.css`, `book3d.css`) | 17 hex, 21 rgb, 22 shadows, 72 radii; four error reds | Roles; errors are `--k-suo`; UI shadows `--k-shadow-rest` | Done. The 3D book stays the object it is |
| Music (`music.css`, `party.css`) | 23 hex, 9 rgb, 27 shadows, 24 radii; accent hex copied into marks | Roles; marks read `--k-app-accent`; errors `--k-suo` | Done |
| Drive (`drive.css`) | 10 hex, 7 rgb, 14 shadows, 12 radii; 211 dead rules | Roles; seal base `--k-shadow-hanko`; folders wood | Done |
| Times (`prayer.css`) | 34 hex, 18 radii, 38 private variables | Roles for the UI | Done. Sky, lamp and ensō are art |
| Notes (`notes.css`) | 4 hex, 5 rgb, 18 shadows, 39 radii; a private snackbar (`.nt-snack`) | Roles; Kata `Toast` | Done |
| Kimono AI (`code.css`) | 31 hex, 23 rgb, 60 shadows, 125 radii, 45 durations; undefined `--k-error` / `--k-outline` / `--k-inverse-on-surface` falling back to raw values; 161 dead rules | Roles; diffs read moss and suō washes; photo controls `--k-scrim` | Done |
| Admin (`m3.css`, `feedback.css`) | 65 hex, 11 rgb, 42 radii; joint switch in raw wood hex; hold-to-confirm in Material red | Wood tokens; `--k-suo` | Done (colours). Controls: see below |
| You, Friends (`account.css`, `friends.css`, `widgets.css`, `recommend-sheet.css`, `changelog.css`) | 104 hex, 48 rgb, 43 shadows, 86 radii; 110 dead rules | Roles; `--k-faint`; `--k-scrim` | Done. Widgets keep their objects |
| Tools (`tools.css`) | 10 hex, 2 rgb, 9 radii; key drawer in raw plum | `--k-urushi`, wood edge | Done |
| Kimono Reader (`read.css`) | `#bbb` border, `rgba(0,0,0,.05)`, a generic pill link | `--k-hair-deep`, `--k-scrim`; Kata `SealLink` | Done |
| Shared components (`file-preview.css`, `title-art.css`, `friend-now.css`, `share-*.css`, `ink-sheet.tsx`) | code pane in raw darks; aliases | urushi family; roles | Done. Vinyl and disc are objects |
| TSX across the Portal | ~70 copied role hexes in `tint` / `colour` props | `TINT` from `@kimono/ui` | Done |

## What Kata was missing, and now has

| Gap | Added |
| --- | --- |
| A colour to darken with | `--k-scrim` |
| Material's named roles, used everywhere as private aliases | `--k-primary`, `--k-on-primary`, `--k-secondary`, `--k-tertiary`, `--k-inverse-surface`, `--k-on-inverse-surface` (night values too) |
| Corners between the M3 steps that apps kept using | `--k-r-l-plus` 20px, `--k-r-xl-plus` 32px, `--k-r-2xl` 48px |
| A shadow for an object resting on its ground | `--k-shadow-rest` |
| A colour for hand-tuned shadows that holds at night | `--k-shadow-ink` (plum by day, black at night) |
| A quick spring for small snapping things | `--k-spring-fast` |
| Role colours for marks drawn in JS | `TINT` in `packages/ui/src/ink.ts` |

`KataTokens.kt` was regenerated with `apps/compose/scripts/tokens.mjs`.

## Private controls

These still have Portal CSS of their own. Each has a Kata counterpart, but
swapping changes how many screens look, so none was swapped blind.

| Control | Uses | Kata counterpart | Note |
| --- | --- | --- | --- |
| `JointSwitch` (`.joint`, `m3.css`) | 7 files | `Joint` | **Decision needed.** The Portal's is an M3 switch with a half-lap thumb; Kata's is the text-block joint with profiles. Either Kata gains `<Joint variant="switch">`, or the Portal moves to the profiled joint |
| `.row`, `.seg` | 94, 26 | `Rows` / `Row` | Same look; a mechanical swap per page |
| `.field`, `.search` | 67, 16 | `Field`, `SearchField` | Same look |
| `.tabs`, `.filter`, `.opt` | 9, 2, 11 | `Choice` | `.filter` chips carry counts, which `Choice` lacks |
| `.empty` | 51 | `EmptyState` | Same look |
| `.sheet` | 64 | `InkSheet` / `Tray` | Most sheets already render `InkSheet`; the class is layout |
| `.hold` | 1 | `HoldSeal` (Portal) | Should move into Kata beside `Seal` |
| `.chip` | 8 | `Chip` | Same look |
| `.cd-roundbutton`, `.cd-iconbutton`, `.kb-btn` | 35, 7, 10 | `Seal` (compact) | App buttons; check each keeps the hanko base |
| Scroller (`components/scroller.tsx`, `.k-scroller` in `globals.css`) | shell-wide | none | Candidate to move into Kata as-is (it is not a new visual class) |

## Exceptions — raw values that stay

Objects and pictures, not interface:

- Login sun-disc and colour folds, the brush-dab scrollbar radius (`globals.css`)
- Times' sky scenes, lamp and ensō (`prayer.css`)
- The 3D book, its cover palette (`book3d.css`, `book3d.tsx`), the reader's page themes (`reader.tsx`), Books' `--star`, `--page`, `--page-ink`
- Vinyl and record discs (`title-art.css`, `friend-now.css`, `widgets.css`)
- Widgets' tickets, notes, clocks, devices, plank and sticky (`widgets.css`, `widgets.tsx`)
- Notes' notebook ink palette and Friends' colour swatches (user-picked colours)
- Silkscreen's crimson (the device's colour)

Identity colours, named once at the app's root:

- Music `--k-app-accent: #946c25`
- Drive `--dv-code`, `--dv-notes` (other apps shown inside Drive)
- Friends `--fr-base` for Music `#2e5e8a` (does not match Music's own accent; worth settling)
- Changelog area tints and a few admin tints not in Kata's roles (`#6f6a8a`, `#c25a00`, `#5c4f7a`, `#c48a45`)

Animation delays and the long entrance or loop durations (above 650ms,
infinite pulses) stay as written: they are choreography, not a scale.
