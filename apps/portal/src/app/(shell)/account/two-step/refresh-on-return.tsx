"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Setting up happens in its own tab: coming back here shows what it added. */
export function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    const back = () => { if (document.visibilityState === "visible") router.refresh(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [router]);
  return null;
}
