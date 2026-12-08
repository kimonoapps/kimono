import type { Metadata, Viewport } from "next";
import { appIcons } from "@/lib/app-favicon";
import { watchNight } from "@/lib/watch/install";
import { SharingAsk } from "@/components/sharing-ask";
import { WatchInstall } from "./install";

/*
 * Watch's own tab icon, on every page of it (app/app-icon/[app]/[file]/route.ts),
 * and what makes it an app to install (./manifest.webmanifest, ./sw.js). Its
 * page is always night, so the bar above it is too: on an iPhone's home screen,
 * a black status bar the page starts below, rather than one it would run under.
 */
export const metadata: Metadata = {
  icons: appIcons("watch"),
  manifest: "/watch/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Watch", statusBarStyle: "black" },
};
export const viewport: Viewport = { themeColor: watchNight };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}<SharingAsk app="watch" /><WatchInstall /></>;
}
