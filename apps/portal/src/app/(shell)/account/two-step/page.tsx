import { redirect } from "next/navigation";
import { InkBlot, Seal, TINT, PageHeader, BackGlyph } from "@kimono/ui";
import { Crossing, CrossingSeal } from "@/components/crossing";
import { LineIcon } from "@/components/line-icon";
import { auth } from "@/auth";
import { verifyIdentityPassword } from "@/lib/directory";
import { removeTwoStep, twoStepMethods, twoStepSetupUrl, type TwoStepMethod } from "@/lib/two-step";
import { accountContext } from "../account-frame";
import { RefreshOnReturn } from "./refresh-on-return";

export const metadata = { title: "Two-step sign-in · You" };

const names: Record<TwoStepMethod["kind"], string> = {
  totp: "Authenticator app", webauthn: "Passkey or security key", static: "Recovery codes", duo: "Duo", sms: "Text message", email: "Email code",
};
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });

/* Two-step sign-in: the methods asked for after the password, one taken away only with the password. */
export default async function TwoStepPage({ searchParams }: { searchParams: Promise<{ remove?: string; removed?: string; error?: string }> }) {
  const { session } = await accountContext();
  const query = await searchParams;
  let methods: TwoStepMethod[] = [];
  let unavailable: string | null = null;
  try { methods = await twoStepMethods(session.user.username); }
  catch { unavailable = "Your sign-in methods could not be listed right now."; }
  const setup = twoStepSetupUrl();
  const removing = methods.find((method) => `${method.kind}:${method.id}` === query.remove);

  async function remove(form: FormData) {
    "use server";
    const current = await auth();
    if (!current?.user?.username) redirect("/login");
    const [kind, id] = String(form.get("method") || "").split(":");
    const back = (error: string) => redirect(`/account/two-step?remove=${encodeURIComponent(`${kind}:${id}`)}&error=${encodeURIComponent(error)}`);
    let right = false;
    try { right = await verifyIdentityPassword(current.user.username, String(form.get("password") || "")); }
    catch { back("Your password couldn't be checked. Try again in a moment."); }
    if (!right) back("That isn't your password.");
    let removed = false;
    try { removed = await removeTwoStep(current.user.username, kind, id); }
    catch { back("It couldn't be removed. Try again in a moment."); }
    redirect(removed ? "/account/two-step?removed=1" : "/account/two-step");
  }

  return <div className="you" style={{ maxWidth: 560 }}>
    <RefreshOnReturn />
    <PageHeader back={<Crossing kind="kakejiku" className="k-back" href="/account/settings" aria-label="Back to Settings"><BackGlyph /></Crossing>} title="Two-step sign-in" />
    {query.removed ? <p className="admin-notice success" role="status">Removed.</p> : null}
    {query.error && !removing ? <p className="admin-notice error" role="alert">{query.error}</p> : null}
    <p style={{ color: "var(--k-on-surface-variant)", padding: "0 0 14px 12px" }}>
      {unavailable ?? (methods.length ? "Signing in asks for your password, then a code." : "Ask for a code from an app on your phone as well as your password when you sign in.")}
    </p>

    {methods.length ? <div className="k-list">{methods.map((method) => <div className="k-list-row" key={`${method.kind}:${method.id}`}>
      <InkBlot tint={method.kind === "totp" ? TINT.moss : TINT.secondary} seed={method.id}><LineIcon name={method.kind === "webauthn" ? "key" : "shield"} /></InkBlot>
      <span className="k-list-text">
        <b>{method.name && method.name.toLowerCase() !== "totp device" ? method.name : names[method.kind]}</b>
        <small>{[method.created ? `Added ${day.format(method.created)}` : "", method.used ? `last used ${day.format(method.used)}` : ""].filter(Boolean).join(", ")}</small>
      </span>
      {removing === method ? null : <CrossingSeal tone="danger" compact href={`/account/two-step?remove=${encodeURIComponent(`${method.kind}:${method.id}`)}`}>Remove</CrossingSeal>}
    </div>)}</div> : null}

    {removing ? <form action={remove} className="k-list" style={{ marginTop: 16, padding: 16, display: "grid", gap: 12 }}>
      <input type="hidden" name="method" value={`${removing.kind}:${removing.id}`} />
      <label className="field"><small>Your password, to remove {names[removing.kind].toLowerCase()}</small><input type="password" name="password" autoComplete="current-password" required autoFocus /></label>
      {query.error ? <p className="admin-notice error" role="alert" style={{ margin: 0 }}>{query.error}</p> : null}
      <div style={{ display: "flex", gap: 8 }}>
        <Seal tone="danger" type="submit">Remove</Seal>
        <CrossingSeal tone="quiet" href="/account/two-step">Keep it</CrossingSeal>
      </div>
    </form> : null}

    {setup && !unavailable && !methods.some((method) => method.kind === "totp") ? <div style={{ marginTop: 20 }}>
      <CrossingSeal href={setup} target="_blank" rel="noreferrer">Set up an authenticator app</CrossingSeal>
    </div> : null}
  </div>;
}
