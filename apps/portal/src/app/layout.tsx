import { CrossingProvider } from "@/components/crossing";
import { InkIconDefs } from "@/components/line-icon";
import { NameTips } from "@/components/name-tips";
import { appearanceScript } from "@/components/appearance";
import { appIcons } from "@/lib/app-favicon";
import type { Metadata } from "next";
import "@kimono/ui/kata.css";
import "./globals.css";
import "./shell.css";
import "./m3.css";

export const metadata: Metadata = {
  title: {
    default: "Kimono",
    template: "%s · Kimono",
  },
  description: "A private home for your household's apps and shared services.",
  /* Kimono's bloom, drawn as every app's tab icon is (lib/app-favicon.ts). */
  icons: appIcons("kimono"),
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    /* The page's light or dark is set on <html> by the script before it paints (see components/appearance.tsx). */
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: appearanceScript }} /></head>
      {/* Browser extensions (ColorZilla, password managers) add attributes to <body> before React loads; only <body>'s own attributes are let off, nothing inside it. */}
      <body suppressHydrationWarning><InkIconDefs /><CrossingProvider>{children}</CrossingProvider><NameTips /></body>
    </html>
  );
}
