import { Crossing } from "@/components/crossing";
import { accountContext } from "../account-frame";
import { PasswordForm } from "./password-form";
import { PageHeader, BackGlyph } from "@kimono/ui";

export const metadata = { title: "Password · You" };

export default async function PasswordPage() {
  const { account } = await accountContext();
  return <div className="you" style={{ maxWidth: 560 }}>
    <PageHeader back={<Crossing kind="kakejiku" className="k-back" href="/account/settings" aria-label="Back to Settings"><BackGlyph /></Crossing>} title="Password" />
    <PasswordForm username={account.username} name={account.name} />
  </div>;
}
