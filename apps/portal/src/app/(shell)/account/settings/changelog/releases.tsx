"use client";

import { useEffect, useRef, useState, useTransition } from "react";
// eslint-disable-next-line no-restricted-imports -- an area's name in a release opens that area's tab: the list changes, not the place.
import Link from "next/link";
import { AppBloom, Seal } from "@kimono/ui";
import type { Change, ChangeAuthor, ChangelogRelease } from "@/lib/changelog";
import { Crossing } from "@/components/crossing";
import { LineIcon } from "@/components/line-icon";
import { Portrait } from "@/components/portrait";
import { earlierReleases } from "./actions";
import type { AreaFace, LoadedChangelog } from "./load";

/**
 * The releases, newest first; in each, the changes of one area together under
 * its name (under All), or just the chosen area's.
 *
 * Each release first says what it is: whether it came with a new phone app or
 * a new Kimono Watch, the areas it touched, how much changed.
 *
 * It is one scroll: the page arrives with the latest few releases and earlier
 * ones are fetched a few at a time as the foot of the list comes near, so it
 * stays as quick with a hundred releases as with one; what's off screen isn't
 * laid out (content-visibility).
 */
type Shown = ChangelogRelease & { authors: ChangeAuthor[] };

export function Releases({ first, area }: { first: LoadedChangelog; area?: string }) {
  const [releases, setReleases] = useState<Shown[]>(() => first.releases.map((release) => ({ ...release, authors: first.authors })));
  const [next, setNext] = useState(first.next);
  const [loading, startLoading] = useTransition();

  /* Asked for once per page, however often the foot comes into view meanwhile. */
  const asking = useRef(false);
  const more = () => {
    if (next === null || asking.current) return;
    asking.current = true;
    startLoading(async () => {
      try {
        const page = await earlierReleases(next, area);
        setReleases((shown) => [...shown, ...page.releases.map((release) => ({ ...release, authors: page.authors }))]);
        setNext(page.next);
      } finally { asking.current = false; }
    });
  };

  /* The foot of the list: earlier releases are on their way before you reach it. */
  const foot = useRef<HTMLDivElement>(null);
  const reach = useRef(more);
  useEffect(() => { reach.current = more; });
  useEffect(() => {
    const element = foot.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const watch = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) reach.current(); }, { rootMargin: "0px 0px 600px 0px" });
    watch.observe(element);
    return () => watch.disconnect();
  }, [next]);

  return <>
    {releases.map((release) => <section className="wn-release" key={release.version}>
      <h2>{release.version}{release.date ? <small>{release.date}</small> : null}</h2>
      <Summary release={release} areas={first.areas} tab={area} />
      {release.groups.map((group) => <Group key={group.area} face={area ? undefined : first.areas[group.area]} changes={group.changes} authors={release.authors} />)}
    </section>)}
    {/* Where JavaScript can't watch the scroll, the button still fetches. */}
    {next !== null ? <div className="wn-more" ref={foot}><Seal tone="quiet" type="button" onClick={more} busy={loading}>Earlier versions</Seal></div> : null}
  </>;
}

/* What a release is before its lines: new apps to install, where it changed things, how much. */
function Summary({ release, areas, tab }: { release: Shown; areas: LoadedChangelog["areas"]; tab?: string }) {
  const amount = [`${release.count} ${release.count === 1 ? "change" : "changes"}`, release.fixes ? `${release.fixes} ${release.fixes === 1 ? "fix" : "fixes"}` : ""].filter(Boolean).join(", ");
  return <div className="wn-summary">
    {release.phone ? <span className="wn-app"><LineIcon name="phone" />New phone app</span> : null}
    {release.watchApp ? <span className="wn-app"><LineIcon name="film" />New Kimono Watch</span> : null}
    {tab ? null : release.areas.map((id) => <Link key={id} className="wn-area" href={`/account/settings/changelog?in=${id}`} scroll={false}>{areas[id]?.name ?? id}</Link>)}
    {release.count ? <span className="wn-amount">{amount}</span> : null}
  </div>;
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
