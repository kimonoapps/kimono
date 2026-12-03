"use server";

import { auth } from "@/auth";
import { changeAreas } from "@/lib/changelog-areas";
import { loadChangelog, type LoadedChangelog } from "./load";

/** The next few earlier releases, for someone signed in. */
export async function earlierReleases(from: number, area?: string): Promise<LoadedChangelog> {
  const session = await auth();
  if (!session?.user?.username) return { releases: [], authors: [], areas: {}, next: null };
  return loadChangelog(session.user.username, Number(from), changeAreas.find((one) => one.id === area)?.id);
}
