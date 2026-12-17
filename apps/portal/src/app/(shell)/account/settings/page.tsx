import { redirect } from "next/navigation";
import { InkBlot, TINT, PageHeader, BackGlyph } from "@kimono/ui";
import { listSessions } from "@/lib/account";
import { signOutCompletely } from "@/lib/sign-out";
import { runningVersion } from "@/lib/kimono-release";
import { twoStepMethods } from "@/lib/two-step";
import { Crossing } from "@/components/crossing";
import { LineIcon } from "@/components/line-icon";
import { AppearanceRow } from "@/components/appearance";
import { accountContext } from "../account-frame";
import { InvisibleRow } from "../friends/friends-ui";
import { DiscordRows } from "./discord-rows";
import { DeveloperRow } from "@/components/developer-row";
import { developerMode } from "@/lib/developer";
import "../friends/friends.css";

export const metadata = { title: "Settings · You" };

/* Settings: the account's own things, off You's gear. Your profile itself is changed on You. */
export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { session, account } = await accountContext();
  const { saved } = await searchParams;
  const twoStep = await twoStepMethods(session.user.username).then((methods) => methods.length ? "On" : "Off", () => undefined);
  const signIns = await listSessions(session.user).then((list) => list.length, () => null);

  const row = (href: string, icon: Parameters<typeof LineIcon>[0]["name"], tint: string, title: string, detail?: string) =>
    <Crossing kind="kakejiku" className="k-list-row" href={href}>
      <InkBlot tint={tint} seed={title}><LineIcon name={icon} /></InkBlot>
      <span className="k-list-text"><b>{title}</b>{detail ? <small>{detail}</small> : null}</span><span className="k-list-go" />
    </Crossing>;

  return <div className="you you-settings-page">
    <PageHeader back={<Crossing kind="kakejiku" className="k-back" href="/account" aria-label="Back to You"><BackGlyph /></Crossing>} title="Settings" />
    {saved ? <p className="admin-notice success" role="status">Saved.</p> : null}

    <div className="label">Sign-in</div>
    <div className="k-list">
      {row("/account/details", "user", TINT.suo, "Email", account.email || "Add an email")}
      {row("/account/password", "lock", TINT.secondary, "Password")}
      {row("/account/two-step", "shield", TINT.moss, "Two-step sign-in", twoStep)}
      {row("/account/devices", "laptop", TINT.moss, "Signed-in devices", signIns === null ? undefined : signIns === 1 ? "1 right now" : `${signIns} right now`)}
    </div>

    <div className="label">Privacy</div>
    <div className="k-list"><InvisibleRow /></div>

    <DiscordRows />

    <div className="label">Personalization</div>
    <div className="k-list">
      <AppearanceRow />
      <DeveloperRow on={developerMode(session.user.username)} />
    </div>

    <div className="label">Your phone</div>
    <div className="k-list">{row("/get-app", "phone", TINT.quiet, "Get the Kimono app", "Android and iPhone")}</div>

    <div className="label">Kimono</div>
    <div className="k-list">
      {row("/account/settings/changelog", "clock", "#6f6a8a", "What’s new", runningVersion() ?? undefined)} {/* kata: identity */}
    </div>

    <div className="k-list you-signout">
      <form action={async () => { "use server"; await signOutCompletely(); redirect("/login"); }}>
        <button className="k-list-row k-danger" type="submit">
          <InkBlot tint={TINT.suo} seed="sign out"><LineIcon name="door" /></InkBlot>
          <span className="k-list-text"><b>Sign out</b></span>
        </button>
      </form>
    </div>
    <p className="you-version">Kimono {runningVersion() ?? "development build"}</p>
  </div>;
}
