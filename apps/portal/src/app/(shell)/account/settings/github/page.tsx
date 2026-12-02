import { redirect } from "next/navigation";
import { Seal } from "@kimono/ui";
import { auth } from "@/auth";
import { githubOf, linkGithub } from "@/lib/github-links";
import { Crossing } from "@/components/crossing";
import { LineIcon } from "@/components/line-icon";
import { accountContext } from "../../account-frame";

export const metadata = { title: "GitHub · You" };

/* Your GitHub account: with it linked, What's new leads from your commits to your profile. */
export default async function GithubPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { session } = await accountContext();
  const { error } = await searchParams;
  const linked = await githubOf(session.user.username);

  async function save(form: FormData) {
    "use server";
    const current = await auth();
    if (!current?.user?.username) redirect("/login");
    const result = await linkGithub(current.user.username, form.get("unlink") ? "" : String(form.get("github") ?? ""));
    redirect(result.ok ? "/account/settings?saved=1" : `/account/settings/github?error=${encodeURIComponent(result.why)}`);
  }

  return <div className="you" style={{ maxWidth: 560 }}>
    <div className="topbar"><Crossing kind="kakejiku" className="back" href="/account/settings" aria-label="Back to Settings"><LineIcon name="back" /></Crossing><h1>GitHub</h1></div>
    <form className="stack" style={{ gap: 12 }} action={save}>
      {error ? <p className="admin-notice error" role="alert">{error}</p> : null}
      <label className="field"><small>GitHub username</small><input name="github" defaultValue={linked ?? ""} maxLength={60} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="yourname" /></label>
      <p style={{ color: "var(--on-surface-variant)", fontSize: 14 }}>What’s new shows you beside the changes you wrote.</p>
      <Seal type="submit" className="full">Save</Seal>
      {linked ? <Seal type="submit" tone="quiet" className="full" name="unlink" value="1">Unlink</Seal> : null}
    </form>
  </div>;
}
