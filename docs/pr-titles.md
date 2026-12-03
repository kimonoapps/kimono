# Pull request titles

A pull request is squashed into one commit, and its title becomes that commit's
name. Settings → What's new lists those names for every release, so the title
is what people read, and its prefix decides where it is filed.

## The shape

```
type(scope): what changed, as someone using Kimono would say it
```

- **type** is required (the `pr-title` check refuses a title without one):
  `feat`, `fix`, `perf`, `refactor`, `style`, `docs`, `test`, `build`, `ci`,
  `chore`, `revert`.
- **scope** files the change under a tab in What's new. Leave it out and the
  change lands under Kimono.
- **the rest** is one plain sentence about what is different now, not how it
  was done. A short lead before a second colon becomes the line's heading:
  `feat(watch): Watch together: a pill takes you back to the party`.

## Scopes and their tabs

| Scope | Tab in What's new |
| --- | --- |
| `ai` (or `code`) | Kimono AI |
| `watch` (or `tv`) | Watch |
| `music` | Music |
| `books` | Books |
| `notes` | Notes |
| `drive` | Drive |
| `times` (or `prayer`) | Times |
| `tools` | Tools |
| `phone`, `android`, `ios` | Phone app |
| `portal`, `web`, `home`, `friends`, `profile`, `account`, `admin`, `vpn`, `server`, `cli`, none, or anything not listed | Kimono |

`feat(ai): temporary chats` shows under **Kimono AI**; `fix(watch): TV friends
row compiles again` shows under **Watch**, marked Fix.

## Types and what they do

- `feat`, `perf`: listed in the scope's tab.
- `fix`: the same, marked Fix and listed after what's new.
- `ci`, `chore`, `build`, `test`, `docs`, `refactor`, `style`, `revert`: work
  nobody sees. Whatever the scope, these go under **Under the hood**, at the
  end of All and in no tab. So `ci(ios): …` is not a Phone app change.

## Choosing

- One change, one area: use that area's scope.
- A change across several apps (sharing, portraits, links): no scope, or
  `portal`; it files under Kimono.
- A phone-only change to one app (Watch on Android): the app's scope, `watch`.
  `phone` is for the phone app itself: its bar, keyboard, installs, updates.

## Adding an area

The table lives in `apps/portal/src/lib/changelog-areas.ts`. Add the area
there (its tab name, its scopes, its app's id) and add its row here. A tab
appears once a release has a change filed under it.

## Giving a release a title

A release is its number unless you name it. Tag it with a message and that
message is its title, in What's new, on Home and in the phone's update prompt:

```bash
git tag -a v0.41.0 -m "Watch together"
```

A plain `git tag v0.41.0` has no title. Renaming the GitHub release later also
works; the next release picks the new name up.

## Who wrote it

Each change names its author. It opens their Kimono profile when:

- the commit's email is their account's email on the Kimono you're reading, or
- their GitHub profile links to it: add `https://<your kimono>/p/<username>`
  under "Social accounts" (or as the website) on GitHub. It works from any
  Kimono, and the next release picks it up.

Otherwise it opens their GitHub.

