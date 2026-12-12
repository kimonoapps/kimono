import { CrossingProvider } from "@/components/crossing";
import { InkIconDefs } from "@/components/line-icon";
import { NameTips } from "@/components/name-tips";
import { appearanceScript } from "@/components/appearance";
import type { Metadata } from "next";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import "@kimono/ui/kata.css";
import "./globals.css";
import "./shell.css";
import "./m3.css";

/* The brand icons keep their names and are cached for a day and reused for a week more, and browsers keep
   tab icons longer still, so a redrawn mark went unseen. Their addresses carry a stamp of the drawing, which
   changes when it does. */
const mark = (() => {
  try { return `?v=${createHash("sha1").update(readFileSync(join(process.cwd(), "public/brand/favicon.svg"))).digest("hex").slice(0, 8)}`; }
  catch { return ""; }
})();

export const metadata: Metadata = {
  title: {
    default: "Kimono",
    template: "%s · Kimono",
  },
  description: "A private home for your household's apps and shared services.",
  icons: {
    icon: [
      { url: `/brand/favicon.svg${mark}`, type: "image/svg+xml" },
      { url: `/brand/favicon-48.png${mark}`, sizes: "48x48", type: "image/png" },
      { url: `/brand/favicon-32.png${mark}`, sizes: "32x32", type: "image/png" },
      { url: `/brand/favicon-16.png${mark}`, sizes: "16x16", type: "image/png" },
    ],
    shortcut: `/brand/favicon.ico${mark}`,
    apple: { url: `/brand/apple-touch-icon.png${mark}`, sizes: "180x180" },
  },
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
