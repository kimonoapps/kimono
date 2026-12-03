import "server-only";

import { railApps } from "@/components/app-shell";
import { changelogAreas, changelogPage, type ChangelogPage } from "@/lib/changelog";
import { changeAreas, upkeep } from "@/lib/changelog-areas";

/** What an area is called, and its app's colour when this person has that app. */
export type AreaFace = { name: string; accent?: string };
export type LoadedChangelog = ChangelogPage & { areas: Record<string, AreaFace> };

/** The tabs: the areas that have changes. */
export const changelogTabs = () => changelogAreas().map((area) => ({ id: area.id, name: area.name }));

/** A page of What's new for this person: everything, or one area's changes. */
export async function loadChangelog(username: string, from = 0, area?: string): Promise<LoadedChangelog> {
  const [page, mine] = await Promise.all([changelogPage(from, area), railApps(username).catch(() => [])]);
  const areas = Object.fromEntries([...changeAreas, upkeep].map((one) => [one.id, { name: one.name, accent: mine.find((app) => app.id === one.app)?.accent }]));
  return { ...page, areas };
}
