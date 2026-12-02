"use client";

import { useState, useTransition } from "react";
import { Seal } from "@kimono/ui";
import type { ChangelogPage } from "@/lib/changelog";
import { earlierReleases } from "./actions";

/**
 * The releases, newest first. The page arrives with the latest few and the
 * rest are asked for a few at a time, so it stays as quick with a hundred
 * releases as with one; what's off screen isn't laid out (content-visibility).
 */
export function Releases({ first }: { first: ChangelogPage }) {
  const [releases, setReleases] = useState(first.releases);
  const [next, setNext] = useState(first.next);
  const [loading, startLoading] = useTransition();

  const more = () => startLoading(async () => {
    if (next === null) return;
    const page = await earlierReleases(next);
    setReleases((shown) => [...shown, ...page.releases]);
    setNext(page.next);
  });

  return <>
    {releases.map((release) => <section className="release" key={release.version}>
      <h2>{release.version}{release.date ? <small>{release.date}</small> : null}</h2>
      <ul>{release.changes.map((change, index) => <li key={index}>{change}</li>)}</ul>
    </section>)}
    {next !== null ? <div className="release-more"><Seal tone="quiet" type="button" onClick={more} busy={loading}>Earlier versions</Seal></div> : null}
  </>;
}
