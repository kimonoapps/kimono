export const metadata = { title: "Discord" };

const said = {
  linked: ["Discord is linked", "Your status shows what you play in Kimono, on any device. You can close this and go back."],
  cancelled: ["Discord isn't linked", "You can link it any time from Settings."],
  failed: ["That didn't work", "Discord didn't link. Try again from Settings."],
} as const;

/** Where Discord's sign-in lands, in whatever browser it opened in (a phone's included, signed in or not). */
export default async function DiscordLinked({ searchParams }: { searchParams: Promise<{ outcome?: string }> }) {
  const { outcome } = await searchParams;
  const [title, line] = said[outcome === "linked" || outcome === "cancelled" ? outcome : "failed"];
  return <main className="discord-linked">
    <h1>{title}</h1>
    <p>{line}</p>
    <style>{`.discord-linked { max-width: 480px; margin: 0 auto; padding: 96px 24px; color: var(--k-on-surface); text-align: center; }
.discord-linked h1 { font: var(--k-weight-headline) 32px/1.15 var(--k-face-headline); margin: 0 0 12px; }
.discord-linked p { font: var(--k-weight-body) 16px/1.6 var(--k-face-body); color: var(--k-on-surface-variant); margin: 0; }`}</style>
  </main>;
}
