"use client";

import { useState, useTransition } from "react";
import { AppBloom, Seal } from "@kimono/ui";
import type { Change, ChangeAuthor, ChangelogRelease } from "@/lib/changelog";
import { Crossing } from "@/components/crossing";
import { Portrait } from "@/components/portrait";
import { earlierReleases } from "./actions";
import type { AreaFace, LoadedChangelog } from "./load";

/**
 * The releases, newest first; in each, the changes of one area together under
 * its name (under All), or just the chosen area's.
 *
 * The page arrives with the latest few and the rest are asked for a few at a
 * time, so it stays as quick with a hundred releases as with one; what's off
 * screen isn't laid out (content-visibility).
 */
type Shown = ChangelogRelease & { authors: ChangeAuthor[] };

export function Releases({ first, area }: { first: LoadedChangelog; area?: string }) {
  const [releases, setReleases] = useState<Shown[]>(() => first.releases.map((release) => ({ ...release, authors: first.authors })));
  const [next, setNext] = useState(first.next);
  const [loading, startLoading] = useTransition();

  const more = () => startLoading(async () => {
    if (next === null) return;
    const page = await earlierReleases(next, area);
    setReleases((shown) => [...shown, ...page.releases.map((release) => ({ ...release, authors: page.authors }))]);
    setNext(page.next);
  });

  return <>
    {releases.map((release) => <section className="wn-release" key={release.version}>
      <h2>{release.version}{release.date ? <small>{release.date}</small> : null}</h2>
      {release.groups.map((group) => <Group key={group.area} face={area ? undefined : first.areas[group.area]} changes={group.changes} authors={release.authors} />)}
    </section>)}
    {next !== null ? <div className="wn-more"><Seal tone="quiet" type="button" onClick={more} busy={loading}>Earlier versions</Seal></div> : null}
  </>;
}

/* One area's changes in a release. Its name heads it under All; in its own tab the tab already says it. */
function Group({ face, changes, authors }: { face?: AreaFace; changes: Change[]; authors: ChangeAuthor[] }) {
  return <div className="wn-group">
    {face ? <h3>{face.app ? <span className="wn-mark"><AppBloom identity={face.app} glyphHref={face.app.glyphHref} size="mark" /></span> : null}{face.name}</h3> : null}
    <ul>
      {changes.map((change, index) => {
        const line = <><b>{change.title}</b>{change.body ? <span className="wn-chev" aria-hidden="true" /> : null}{change.fix ? <i>Fix</i> : null}<By author={authors[change.by]} /></>;
        /* One line each; a change with more to say opens to say it. */
        return <li key={index}>{change.body
          ? <details><summary>{line}</summary><p>{change.body}</p></details>
          : <div className="wn-line">{line}</div>}</li>;
      })}
    </ul>
  </div>;
}

/* Who wrote it: someone here goes to their profile; anyone else, to their GitHub when it's known. */
function By({ author }: { author?: ChangeAuthor }) {
  if (!author) return null;
  if (author.person) return <Crossing kind="kakejiku" className="wn-by" href={`/p/${encodeURIComponent(author.person.username)}`}>
    <Portrait name={author.person.name} username={author.person.username} picture={author.person.picture} size={20} frame={false} />{author.person.name}
  </Crossing>;
  /* eslint-disable-next-line no-restricted-syntax -- a GitHub profile opens beside Kimono, in a new tab; there is no crossing to make. */
  if (author.github) return <a className="wn-by" href={`https://github.com/${author.github}`} target="_blank" rel="noreferrer">{author.github}</a>;
  return <span className="wn-by">{author.name}</span>;
}
