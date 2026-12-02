import { Crossing } from "@/components/crossing";
import { LineIcon } from "@/components/line-icon";
import { changelogPage } from "@/lib/changelog";
import { accountContext } from "../../account-frame";
import { Releases } from "./releases";

export const metadata = { title: "What’s new · You" };

/* What's new: every release from 0.40.0 on, and what went into it. */
export default async function ChangelogPage() {
  await accountContext();
  const first = await changelogPage();
  return <div className="you">
    <div className="topbar"><Crossing kind="kakejiku" className="back" href="/account/settings" aria-label="Back to Settings"><LineIcon name="back" /></Crossing><h1>What’s new</h1></div>
    {first.releases.length ? <Releases first={first} /> : <p style={{ color: "var(--on-surface-variant)", padding: "0 0 14px 12px" }}>Nothing yet.</p>}
  </div>;
}
