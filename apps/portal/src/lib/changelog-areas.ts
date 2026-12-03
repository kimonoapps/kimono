/**
 * 棚 Where a change is filed in What's new. The scope of a pull request's
 * title decides it: "feat(ai): …" goes under Kimono AI, "fix(watch): …" under
 * Watch. docs/pr-titles.md is the same table for people writing titles: keep
 * the two in step.
 */
export type ChangeArea = {
  /** The tab's address (?in=ai) and the scope people usually write. */
  id: string;
  name: string;
  /** Every scope that files a change here. */
  scopes: string[];
  /** The Kimono app whose mark and colour the area wears, when it is one. */
  app?: string;
};

export const changeAreas: ChangeArea[] = [
  { id: "ai", name: "Kimono AI", scopes: ["ai", "code"], app: "kimono-code" },
  { id: "watch", name: "Watch", scopes: ["watch", "tv"], app: "kimono-watch" },
  { id: "music", name: "Music", scopes: ["music"], app: "kimono-music" },
  { id: "books", name: "Books", scopes: ["books"], app: "kimono-books" },
  { id: "notes", name: "Notes", scopes: ["notes"], app: "kimono-notes" },
  { id: "drive", name: "Drive", scopes: ["drive"], app: "kimono-drive" },
  { id: "times", name: "Times", scopes: ["times", "prayer"], app: "kimono-prayer" },
  { id: "tools", name: "Tools", scopes: ["tools"], app: "kimono-tools" },
  { id: "phone", name: "Phone app", scopes: ["phone", "android", "ios"] },
  /* Everything else people see: Home, profiles, friends, sharing, settings, admin. Also where a title with no scope, or one not listed, lands. */
  { id: "kimono", name: "Kimono", scopes: ["portal", "web", "home", "friends", "profile", "account", "admin", "vpn", "server", "cli"] },
];

/** Work nobody sees (ci, chore, build, test, docs, refactor, style, revert), whatever its scope: listed last under All, in no tab. */
export const upkeep: ChangeArea = { id: "upkeep", name: "Under the hood", scopes: [] };
export const upkeepTypes = ["ci", "chore", "build", "test", "docs", "refactor", "style", "revert"];
