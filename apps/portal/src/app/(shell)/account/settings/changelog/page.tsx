// eslint-disable-next-line no-restricted-imports -- moving between What's new's tabs changes the list, not the place; a crossing would slide the whole page for it.
import Link from "next/link";
import { Crossing } from "@/components/crossing";
import { LineIcon } from "@/components/line-icon";
import { accountContext } from "../../account-frame";
import { changelogTabs, loadChangelog } from "./load";
import { Releases } from "./releases";
import { newestRelease } from "@/lib/changelog";
import { WhatsNewSeen } from "@/components/whats-new-note";
import "./changelog.css";

export const metadata = { title: "What’s new · You" };

/* What's new: every release from 0.40.0 on and what went into it, all together or one area at a time (?in=ai). */
export default async function ChangelogPage({ searchParams }: { searchParams: Promise<{ in?: string }> }) {
  const { session } = await accountContext();
  const tabs = changelogTabs();
  const asked = (await searchParams).in;
  const area = tabs.find((tab) => tab.id === asked)?.id;
  const first = await loadChangelog(session.user.username, 0, area);
  const here = "/account/settings/changelog";
  return <div className="you whats-new">
    <WhatsNewSeen version={newestRelease()} />
    <div className="topbar"><Crossing kind="kakejiku" className="back" href="/account/settings" aria-label="Back to Settings"><LineIcon name="back" /></Crossing><h1>What’s new</h1></div>
    {tabs.length > 1 ? <nav className="tabs wn-tabs" aria-label="Areas">
      <Link href={here} scroll={false} aria-current={area ? undefined : "page"}>All</Link>
      {tabs.map((tab) => <Link key={tab.id} href={`${here}?in=${tab.id}`} scroll={false} aria-current={area === tab.id ? "page" : undefined}>{tab.name}</Link>)}
    </nav> : null}
    {first.releases.length ? <Releases key={area ?? "all"} first={first} area={area} /> : <p style={{ color: "var(--k-on-surface-variant)", padding: "0 0 14px 12px" }}>Nothing yet.</p>}
  </div>;
}
