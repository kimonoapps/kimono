"use client";

import { useState, useTransition } from "react";
import { Seal } from "@kimono/ui";
import type { ChangeAuthor, ChangelogPage } from "@/lib/changelog";
import { Crossing } from "@/components/crossing";
import { Portrait } from "@/components/portrait";
import { earlierReleases } from "./actions";

/**
 * The releases, newest first. The page arrives with the latest few and the
 * rest are asked for a few at a time, so it stays as quick with a hundred
 * releases as with one; what's off screen isn't laid out (content-visibility).
 */
export function Releases({ first }: { first: ChangelogPage }) {
  const [releases, setReleases] = useState(first.releases);
  const [next, setNext] = useState(first.next);
  /* Each page brings its own authors; a release remembers which page it came with. */
  const [authors, setAuthors] = useState<Record<string, ChangeAuthor[]>>(() => Object.fromEntries(first.releases.map((release) => [release.version, first.authors])));
  const [loading, startLoading] = useTransition();

  const more = () => startLoading(async () => {
    if (next === null) return;
    const page = await earlierReleases(next);
    setReleases((shown) => [...shown, ...page.releases]);
    setAuthors((known) => ({ ...known, ...Object.fromEntries(page.releases.map((release) => [release.version, page.authors])) }));
    setNext(page.next);
  });

  return <>
    {releases.map((release) => <section className="release" key={release.version}>
      <h2>{release.version}{release.date ? <small>{release.date}</small> : null}</h2>
      <ul>{release.changes.map((change, index) => <li key={index}>{change.text}<By author={authors[release.version]?.[change.by]} /></li>)}</ul>
    </section>)}
    {next !== null ? <div className="release-more"><Seal tone="quiet" type="button" onClick={more} busy={loading}>Earlier versions</Seal></div> : null}
  </>;
}

/* Who wrote it: someone here goes to their profile; anyone else, to their GitHub when it's known. */
function By({ author }: { author?: ChangeAuthor }) {
  if (!author) return null;
  if (author.person) return <Crossing kind="kakejiku" className="release-by" href={`/p/${encodeURIComponent(author.person.username)}`}>
    <Portrait name={author.person.name} username={author.person.username} picture={author.person.picture} size={18} frame={false} />{author.person.name}
  </Crossing>;
  /* eslint-disable-next-line no-restricted-syntax -- a GitHub profile opens beside Kimono, in a new tab; there is no crossing to make. */
  if (author.github) return <a className="release-by" href={`https://github.com/${author.github}`} target="_blank" rel="noreferrer">{author.github}</a>;
  return <span className="release-by">{author.name}</span>;
}
