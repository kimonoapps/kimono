# The Kimono hand — how things should look

Read this before you draw, style or review anything in Kimono: a page, a
widget, an icon, a logo, store art, a print. `docs/design-system.md` (Kata) is
the contract for tokens and components. This page is the taste behind it, in
the owner's words where possible, with the examples that got it right and the
ones that got sent back.

## The one idea

**Kimono looks drawn by a person, not generated.** It should feel like ink and
watercolour on paper, made by someone with a brush who was being careful, not
by a program placing shapes.

Every time something was sent back as "too AI", it was for the same reasons:

- **Perfect geometry.** Identical petals, true circles, even spacing, shapes
  mirrored or copied around a centre. A person drawing freehand never gets
  these exactly right. In the owner's words, a human "would never make this
  mistake, because it's not drawing with shapes but rather freehanded".
- **Perfect gradients and see-through layers.** Smooth gradients, soft glows,
  semi-transparent flowers with neat outlines. Real watercolour is a flat,
  uneven wash that pools darker at its edge, blooms where the water crept back,
  and shows paper grain.
- **Outlines on everything.** Clean, even strokes around every shape. Ink
  lines swell and thin, run dry, and lift off the paper now and then.
- **Faded, empty backgrounds.** A plain fade behind something "doesn't have
  the ink effect, that's lame". Give it paper, a wash or a sakura, something
  painted.

## But don't shout about it

Imperfection is a seasoning. The goal is "feels like the original with
imperfections", **not** "look at me, I'm inky".

- Pick the faint end. When we redrew the branch with three strengths of
  imperfection, the middle one won (B): the petals are visibly not identical,
  but it still reads as the same clean logo. The strongest one (C) was "too
  imperfect", and an earlier wobbly-outline version was "too cartoony".
- Keep edges crisp. Vary the *shapes* (a petal a little shorter, a stem that
  swells, a tip that goes its own way), not the edge into a wobble that looks
  like a rendering bug.
- Keep it flat. Logos and marks have to survive a 3D-printed engraving and a
  16px favicon. No texture is needed for them to read.
- **Not everything needs to be inked.** Ink is what makes a mark feel
  made by hand, and it only works if it's rare. A brushed icon beside a
  brushed divider beside brushed text is noise, and the page reads as a
  filter, not a hand. Ask whether a thing is a *mark* (something people
  recognise Kimono by: the branch, an app's flower, the wordmark, a drawn
  moment) or *furniture* (a control, a container, a line of text). Marks get
  the hand; furniture stays plain, so the marks have something quiet to sit
  on. When unsure, leave it plain.
- **Controls, containers and body text are never brushed.** The brush is for
  marks: blots, rings, petals, portraits, a card that matters, art. Kata's M3
  roles stay underneath.

## Consistency beats a nice idea

- **One brand everywhere.** The same wordmark, fonts and colours on the web,
  the phone, the TV, Steam and in print. Swapping the font or texturing the
  type on one surface was called "unacceptable". If a surface's type looks
  wrong, fix it with layout, or change the type for everything at once (a
  katagami sheet, then an ADR).
- **Two faces, one weight per role.** Shippori Mincho names things. Zen Maru
  Gothic does the work. No third font, and no weight ramps: nothing is bolder
  than its role ("you're overbolding everything"). Section headings under a
  title are the reading face in bold.
- **Apps use Kata's components.** An app "avoids creating components as much
  as possible but maintains its general feel". If two apps need something, it
  goes in `packages/ui`. An app's own CSS is for its colour, its art and its
  real objects, not its controls.
- **A style forgives what's missing, not what doesn't belong.** Once a piece
  has a style, everything in it is judged by that style. Leaving detail out is
  fine when the style itself leaves it out: nobody expects anatomically exact
  petals in sumi-e, so a petal of three brush marks reads as right. What isn't
  forgiven is anything the style would never make. A sumi-e painting has no
  perfectly round shapes, no perfect gradients, no clean vector outlines, so
  one of those stands out at once as "made by a computer", however small it
  is. Ask of every part: would someone painting in this style have made it
  this way? Simple is fine; foreign isn't.
- **Colours come from the theme**, which follows day and night by itself
  (`--k-*` roles, `TINT` for marks drawn in JS). Never a copied hex.

## Personality, not costume

- **Playful, not functional.** A purely functional page is "lame". Each app
  is your space: put in at least one drawn object you can touch, like the 3D
  book or the spinning vinyl.
- **Draw the real object, plainly.** A 3D book next to plain words "does its
  purpose exactly". A cinema marquee with bulbs or a film strip on a blur is
  "trying too hard". No themed sets (neon, sprockets, REC dots, stamps).
- **Buttons are hanko seals and joinery**, never generic round pills or
  outlines. No gradient backgrounds, except in authored art.
- **Dialogs, sheets and menus** are held to the phone's ink-and-wash
  appearance dialog (commit `2043f86`), "the epitome of Kimono design".
- **Words are few** and never name the plumbing.

## Examples to copy

| What | Where | Why it's right |
| --- | --- | --- |
| The Kimono branch (logo) | `KimonoBranch` in `packages/ui/src/bloom.tsx`; `apps/portal/public/brand/kimono-branch.svg`; how it was drawn: `design/branch/` (`original.svg`, `c.svg`, `c-bud.svg`, `comparison.png`, `gen.py`) | Redrawn on 2026-12-09 from the clean original: a full flower turned a little left so it isn't head-on, a longer top twig and a shorter bottom one, petals that each differ slightly in length, width and angle, a stem that swells and thins, and a flat brush-cut foot. Imperfect at strength B, still flat enough to engrave. Small sizes get a sturdier stem (`9c037875`). |
| The wordmark | `DrawnInk` in `packages/ui/src/bloom.tsx` (`.k-drawn`), `EtchedWord` on the phone | The letters stay real text in the brand font, exactly as drawn. A thin rim of the same ink round them wavers and is chipped here and there, like a pen's outline. Only the rim is rough, so the word never bends. Same everywhere. |
| Brush lines | `inkBrushD`, `ringPath`, `blotPath`, `petalPathInk` in `packages/ui/src/ink.ts` | Width presses and eases on slow waves, the line drifts, the ends taper, and the brush lifts now and then. Seeded, so the server and the browser draw the same mark. |
| Ink marks | `InkBlot`, `InkPortraitFrame`, `InkPetal`, `InkCard`, `InkSadFace` in `packages/ui/src/ink-marks.tsx` | Wash plus an open brush ring (an ensō with a gap). `InkSadFace` (Books' shutdown note) is a washed disc, brows lifted at the middle, eyes cast down, a frown, and one petal fallen beside it. Use these before drawing anything new. |
| Watercolour lettering | Steam's Kimono Watch logo (`b382daf9`) | The effect is in the letters, not a shape behind them. Pale letters with the pigment pooled at their edges, blooms and grain, so they read on dark and on paper alike. An outline, a paper slip, a soft shadow and a dark-black version were each rejected first. |
| Sumi-e art | The Watch Steam art (Dec 2026) | Opaque petals with torn edges, uneven double-painted colour and no outlines. A sun that's a flat, uneven wash with a pooled rim, not a gradient. Ink ridges that fade to ragged mist. A carved red seal instead of a stamped icon. |
| Dialogs | Phone appearance dialog, `2043f86` | The bar for every dialog, sheet and menu, on the web too. |

### What they look like

Pictures of the examples above, taken from the running app or the art itself.
Look at them before you draw anything new.

**The branch, redrawn.** The original on the left. On the right is the one that
was kept: turned a little, petals that each differ, a stem that swells and
thins. It is shown small, on dark and engraved, because it has to work at all
three.

![The branch: original and redrawn, at size, small, on dark and engraved](style-philosophy/branch-redraw.jpg)

**The wordmark.** Real text in the brand font. The letters keep their exact
shape, and only a thin rim round them is chipped, as a pen's outline would be.
How it got there is a worked example further down.

![The kimono wordmark beside the branch](style-philosophy/wordmark.png)

**Ink marks in the app.** On the left is the rail: the branch, a brushed home
glyph, brush-stroke dividers, and each app's flower with uneven petals and a
dark centre. The greyed Books flower shows how a shut app looks. On the right
are an app card's flower and the settings rows' washed blots, each tinted and
never a perfect circle.

<p><img src="style-philosophy/rail.png" alt="The rail: branch, brushed home glyph, brush dividers, app flowers" height="420"> <img src="style-philosophy/app-card.png" alt="Kimono AI's card with its flower" width="300"> <img src="style-philosophy/ink-blots.png" alt="Settings rows with washed ink blots behind each icon" width="420"></p>

**A drawn moment: the sad face.** Books' shutdown note. It is a washed disc
inside an open brush ring, with brows lifted at the middle, eyes cast down and a
frown. One petal has fallen beside it. It is quiet, not a cartoon.

![The ink-and-wash sad face with a fallen petal, above the shutdown note](style-philosophy/sad-face.png)

**Watercolour lettering.** The Steam logo for Kimono Watch. The effect is in the
letters themselves: pale pigment pooled at their edges, with blooms and grain.
There is no shape, outline or shadow behind them.

![Kimono Watch's watercolour logo on dark](style-philosophy/watercolour-lettering.jpg)

**Sumi-e art, finished.** Watch's Steam art. The sun is a flat, uneven wash with a pooled
rim. The petals are opaque, with torn edges and no outlines. The ink ridges fade
to ragged mist.

![Kimono Watch's Steam art: wash sun, blossom branch, misty ridges](style-philosophy/steam-art.jpg)

## Two redraws, worked through

Each of these was sent back once. Here is what was wrong, why the new one is
better, and how it was made, so the same mistake isn't made twice.

### Watch's Steam flowers

![Steam art blossoms: the see-through, outlined first try beside the opaque, torn-edged redraw](style-philosophy/steam-flowers-before-after.jpg)

**What was sent back.** The first blossoms (left) were called AI-made: "the
transparency and perfect shape and outlines", "not inked enough", and the same
for the smooth gradients. Each of those is a sign of a program, not a painter:

- **See-through petals.** The branch shows through every flower. That's a
  layer at 60% opacity, which is how software stacks shapes. Pigment on paper
  covers what's under it, or pools darker where it overlaps.
- **Perfect shapes.** Five equal round petals at exactly 72° apart, the same
  flower stamped again and again at different sizes. Nobody paints the same
  flower twice.
- **Clean outlines.** An even line round every petal. A brush painting a petal
  doesn't trace it first; the edge is where the paint stopped.
- **Smooth gradients.** The sun fades evenly from rim to middle. Watercolour
  never does: it dries unevenly, darkest at its edge, with grain from the
  paper.

**Why the redraw is better.** It isn't that it has more detail. It's that
everything in it now belongs to the same style. The first try mixed two styles:
a sumi-e landscape with vector clip-art flowers and a gradient sun on top. The
painting around them made their perfect circles, clean outlines and smooth
fades stand out more, not less. The redraw paints the flowers and the sun the
way the mountains and branch are painted, so nothing breaks the style, and the
flowers can stay simple. They also look more like real sakura, which grow in
clusters of uneven, notched petals on short stems, with buds among them,
rather than as identical rosettes.

In detail: every one of those tells is gone, and nothing loud was added in its
place. The petals are opaque, so the flowers sit in front of the branch as real
ones would. Every petal is slightly different in size,
angle and tint. There are no outlines: each edge is where the pigment dried,
darker at the rim. Some flowers are buds. The art still reads as calm and
simple from across a room; the hand only shows up close, which is "strength B".

![The sun and branch before and after](style-philosophy/steam-sun-before-after.jpg)

**How it was made.** The art is painted in code, in
`apps/compose/watchDesktop/src/main/kotlin/app/kimono/watch/desktop/SteamArt.kt`,
seeded so it comes out the same every time. Three small tools do almost all of
the work, and they're the ones to reach for in anything painted:

- `ragged(path)` traces a shape the way a hand would. It walks the outline and
  pushes each point in or out by two slow waves and a little noise, so no edge
  is a clean curve and no two are alike.
- `pigment(shape)` lays opaque watercolour into a shape in five passes: a flat
  base coat; five uneven second coats in the deeper colour, where it went on
  twice; usually a back-run, a pale patch with a hard edge where water crept
  back; granulation, specks of dark and light pigment settled in the paper's
  tooth; and last, a pooled rim, a darker band along the edge where the wash
  dried.
- `blossom()` paints a flower petal by petal. Five petals, each turned 72° give
  or take 9°, scaled ±10%, tinted a little lighter or darker, each its own
  `ragged` shape filled with `pigment`. Then a dark centre, seven stamens drawn
  as tapering brush strokes with a blot at each tip, and about one in five
  comes out as a bud instead.

The sun is the same idea at a larger size. Four faint, slightly bigger passes
bleed out past the edge, then one `ragged` disc is filled with `pigment` with
an extra-strong pooled rim. That replaces the gradient.

![Watch's bloom before and after](style-philosophy/steam-bloom-before-after.jpg)

Watch's bloom in the logo changed for two reasons. The first one (left) was the
phone app's copy of the bloom, which leaves out the website's brush texture, so
its petals were smooth and matching and its outline even. A version repainted
just for Steam was tried and dropped, because Watch would then look different on
Steam than in Kimono. The one kept (right) is the website's own bloom, made by
the same code (`bloomSvg` in `packages/ui`) and rendered to `watch-bloom.png`.
It has the wobbly plum outline, the washed petals and the hand-drawn play mark.
The lesson: when the real mark already has the hand in it, use it; don't paint
a second one.

### The wordmark

![The scribbled wordmark, the etched one, and the chipped-rim one that was kept](style-philosophy/wordmark-before-after.png)

It took three tries. Left to right: scribbled, etched, and the one kept.

**Scribbled, sent back.** A filter bent the whole word with noise and
roughened every edge, to make it look written. It looked scribbled instead:
- **Noise isn't a hand.** Every letter moved by the same random field at the
  same strength. A person writing changes pressure with intent; a noise field
  doesn't, so the eye reads it as a glitch.
- **It damaged the type.** The brand font's letters are carefully drawn.
  Bending them made the word blurry when small and wobbly when large.

**Etched, sent back.** A text shadow made the letters look pressed into the
paper: light under each stroke, shade above. It was sharp, but it lost the
hand-made feel entirely, and the first version of it (an SVG filter built from
shifted copies of the letters) looked distorted at small sizes.

**Kept: a chipped rim.** The idea is to imagine the letters with a thin
outline in the same ink, and to rough up only that outline. The letters
themselves are untouched, so the word reads as cleanly as the font, while
the edge wavers and has small bits missing, as an inked outline would. This
is the "faint end" again: the hand shows close up, and from a distance it's
just the wordmark.

**How it was made.** On the web, one SVG filter, `DrawnInk` in
`packages/ui/src/bloom.tsx`, used by every wordmark through `.k-drawn`. The
text stays real text. The filter:

1. grows the letters by a hair (`feMorphology`, dilate .45px), in their own
   colour, so there is a rim to work on;
2. wavers that grown copy with slow noise (`feDisplacementMap`, .9px), so the
   rim's edge isn't a clean curve;
3. masks it with a second, coarse noise cut into hard on/off patches, so whole
   bits of the rim are missing: the chips;
4. lays the untouched letters on top.

The phone has no SVG filters, so `EtchedWord` draws the same thing: the
letters' outline as a thin stroke, drawn twice a hair apart so it wavers,
with small chips bitten out of it, and the letters filled on top.

The options compared before choosing are in
`design/specimens/16-wordmark-etched.html`.

## Before you show it

1. **Look at it rendered** on paper and at night, at its real size and at a
   small one. Don't judge from code.
2. **Ask: would a person drawing this by hand have made it this perfect?** If
   the answer is no, break the symmetry a little: vary one petal, tip one line,
   let a wash pool. If you're adding wobble to make it look inky, stop.
3. **Ask: is it the same brand as everywhere else?** Same fonts, same marks,
   colours from the theme, a Kata component where one exists.
4. **Show options side by side with the current one**, faint to strong, and say
   which you'd pick and why. Taste here is settled by comparison, not by
   argument.
