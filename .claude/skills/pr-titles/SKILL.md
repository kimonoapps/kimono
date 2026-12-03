---
name: pr-titles
description: Write a Kimono pull request title (or the commit name a squash will keep) so it is filed under the right tab in Settings → What's new. Use whenever opening or retitling a pull request in this repository, writing a commit that will land on main, or when asked why a change shows under the wrong area in What's new.
---

# Pull request titles

The title of a pull request becomes a line in Settings → What's new, and its
scope picks the tab: `feat(ai): …` shows under Kimono AI. Read
`docs/pr-titles.md` for the full table before writing a title; this is the
short form.

1. Pick the **type**: `feat` for something new, `fix` for a repair, `perf`;
   `ci`, `chore`, `build`, `test`, `docs`, `refactor`, `style`, `revert` for
   work nobody sees (these go under "Under the hood" whatever the scope).
2. Pick the **scope** from the area the change belongs to: `ai`, `watch`,
   `music`, `books`, `notes`, `drive`, `times`, `tools`, `phone` (also
   `android`, `ios`). Across several apps, or Home, profiles, friends,
   settings, admin: `portal` or no scope, which files under Kimono.
3. Write the rest as one plain sentence about what is different for the person
   using it, not how it was built. No file names, no component names.

Examples:

- `feat(ai): temporary chats that delete themselves after half an hour idle`
- `fix(watch): the TV friends row shows who is watching again`
- `feat(phone): a bottom bar pill you can hold and slide`
- `feat: sharing is one sheet everywhere, with view or edit for each person`
- `ci(ios): build the iPhone app on pull requests`

A scope that is not in the table is not an error; the change just lands under
Kimono. To add an area, edit `apps/portal/src/lib/changelog-areas.ts` and the
table in `docs/pr-titles.md` together.
