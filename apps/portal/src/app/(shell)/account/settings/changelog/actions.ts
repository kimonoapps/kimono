"use server";

import { auth } from "@/auth";
import { changelogPage, type ChangelogPage } from "@/lib/changelog";

/** The next few earlier releases, for someone signed in. */
export async function earlierReleases(from: number): Promise<ChangelogPage> {
  const session = await auth();
  if (!session?.user?.username) return { releases: [], authors: [], next: null };
  return changelogPage(Number(from));
}
