import "server-only";

import type { AppIdentity } from "@kimono/ui";
import { railApps } from "@/components/app-shell";
import { changelogAreas, changelogPage, type ChangelogPage } from "@/lib/changelog";
import { changeAreas, upkeep } from "@/lib/changelog-areas";

/** What an area is called, and its app's mark when this person has that app. */
export type AreaFace = { name: string; app?: AppIdentity & { glyphHref?: string } };
export type LoadedChangelog = ChangelogPage & { areas: Record<string, AreaFace> };

/** The tabs: the areas that have changes. */
export const changelogTabs = () => changelogAreas().map((area) => ({ id: area.id, name: area.name }));

/** A page of What's new for this person: everything, or one area's changes. */
export async function loadChangelog(username: string, from = 0, area?: string): Promise<LoadedChangelog> {
  const [page, mine] = await Promise.all([changelogPage(from, area), railApps(username).catch(() => [])]);
  const areas = Object.fromEntries([...changeAreas, upkeep].map((one) => {
    const app = mine.find((candidate) => candidate.id === one.app);
    return [one.id, { name: one.name, app: app ? { id: app.id, name: app.name, accent: app.accent, glyph: app.glyph, glyphHref: app.iconUrl || undefined } : undefined }];
  }));
  return { ...page, areas };
}
