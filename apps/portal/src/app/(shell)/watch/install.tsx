"use client";

import { useEffect } from "react";

/*
 * Signs Watch up for its service worker (./sw.js), which is what lets it be
 * installed and opened offline to a page that says so. Not in development:
 * there a worker would outlive restarts and stand in front of the dev server.
 */
export function WatchInstall() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/watch/sw.js", { scope: "/watch" }).catch((error) => console.warn("Watch can't be installed here:", error instanceof Error ? error.message : error));
  }, []);
  return null;
}
