"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { InkBlot, Seal, TINT } from "@kimono/ui";
import type { Change, ChangeAuthor, ChangelogRelease } from "@/lib/changelog";
import { Crossing } from "@/components/crossing";
import { LineIcon } from "@/components/line-icon";
import { Portrait } from "@/components/portrait";
import { earlierReleases } from "./actions";
import type { AreaFace, LoadedChangelog } from "./load";

/**
 * The releases, newest first. A release is its number, one line saying when
 * it came out, how much changed and who wrote it, and (when it brought one) a
 * new phone app or Kimono Watch to get. Under that, what's new and then what's
 * fixed, each with the changes of one area together, headed by the area as
 * Settings heads a row: an ink blot and a name. A change is a line; one with
 * more to say opens to say it.
 *
 * It is one scroll: the page arrives with the latest few releases and earlier
 * ones are fetched a few at a time as the foot of the list comes near, so it
 * stays as quick with a hundred releases as with one; what's off screen isn't
 * laid out (content-visibility).
 */
type Shown = ChangelogRelease & { authors: ChangeAuthor[] };
type Icon = Parameters<typeof LineIcon>[0]["name"];

/* An area's mark, as a Settings row has one. Its app's colour when there is one. */
const marks: Record<string, { icon: Icon; tint: string }> = {
  ai: { icon: "send", tint: "#6f6a8a" }, watch: { icon: "film", tint: TINT.suo }, music: { icon: "music", tint: "#8a6a4d" }, // kata: identity
  books: { icon: "book", tint: TINT.secondary }, notes: { icon: "reader", tint: TINT.moss }, drive: { icon: "folder", tint: "#5a6672" }, // kata: identity
  times: { icon: "moon", tint: TINT.moss }, tools: { icon: "cog", tint: TINT.quiet }, phone: { icon: "phone", tint: TINT.quiet },
  kimono: { icon: "home", tint: TINT.suo }, upkeep: { icon: "gear", tint: TINT.quiet },
};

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
    {releases.map((release, place) => <Release key={release.version} release={release} areas={first.areas} tab={area} latest={place === 0} />)}
    {/* Where JavaScript can't watch the scroll, the button still fetches. */}
    {next !== null ? <div className="wn-more" ref={foot}><Seal tone="quiet" type="button" onClick={more} busy={loading}>Earlier versions</Seal></div> : null}
  </>;
}

function Release({ release, areas, tab, latest }: { release: Shown; areas: LoadedChangelog["areas"]; tab?: string; latest: boolean }) {
  /* One person wrote it all: said once, under the number. Several: each line says who. */
  const writers = [...new Set(release.groups.flatMap((group) => group.changes.map((change) => change.by)))];
  const amount = [release.count ? `${release.count} ${release.count === 1 ? "change" : "changes"}` : "", release.fixes ? `${release.fixes} ${release.fixes === 1 ? "fix" : "fixes"}` : ""].filter(Boolean).join(", ");
  const apps = [release.phone ? "phone app" : "", release.watchApp ? "Kimono Watch" : ""].filter(Boolean);
  return <section className="wn-release">
    <h2>{release.version}{release.title ? <span className="wn-title">{release.title}</span> : null}</h2>
    <p className="wn-about">
      {[release.date, amount].filter(Boolean).join(" · ")}
      {writers.length === 1 ? <> · <By author={release.authors[writers[0]]} /></> : null}
    </p>
    {apps.length ? latest
      ? <Crossing kind="kakejiku" className="wn-get" href="/get-app"><LineIcon name="phone" /><span>Comes with a new {apps.join(" and a new ")}</span><i aria-hidden="true" /></Crossing>
      : <p className="wn-got"><LineIcon name="phone" />Came with a new {apps.join(" and a new ")}</p> : null}
    {(["new", "fixes"] as const).map((kind) => {
      const groups = release.groups.filter((group) => group.kind === kind);
      return groups.length ? <div key={kind} className="wn-kind">
        <h3>{kind === "new" ? "New" : "Fixes"}</h3>
        {groups.map((group) => <Group key={group.area} area={group.area} face={tab ? undefined : areas[group.area]} changes={group.changes} authors={writers.length > 1 ? release.authors : undefined} />)}
      </div> : null;
    })}
  </section>;
}

/* One area's changes in a release. Its name heads it under All; in its own tab the tab already says it. */
function Group({ area, face, changes, authors }: { area: string; face?: AreaFace; changes: Change[]; authors?: ChangeAuthor[] }) {
  const mark = marks[area] ?? marks.kimono;
  return <div className="wn-group">
    {face ? <h4><InkBlot tint={face.accent ?? mark.tint} seed={area}><LineIcon name={mark.icon} /></InkBlot>{face.name}</h4> : null}
    <ul>
      {changes.map((change, index) => {
        const line = <>
          <span className="wn-what">{change.title}</span>
          {authors ? <By author={authors[change.by]} /> : null}
          {change.body ? <span className="wn-open" aria-hidden="true" /> : null}
        </>;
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
    <Portrait name={author.person.name} username={author.person.username} picture={author.person.picture} size={18} frame={false} />{author.person.name}
  </Crossing>;
  /* eslint-disable-next-line no-restricted-syntax -- their own Kimono opens beside this one, in a new tab; there is no crossing to make. */
  if (author.profile) return <a className="wn-by" href={author.profile} target="_blank" rel="noreferrer">{author.name}</a>;
  /* eslint-disable-next-line no-restricted-syntax -- a GitHub profile opens beside Kimono, in a new tab; there is no crossing to make. */
  if (author.github) return <a className="wn-by" href={`https://github.com/${author.github}`} target="_blank" rel="noreferrer">{author.github}</a>;
  return <span className="wn-by">{author.name}</span>;
}
