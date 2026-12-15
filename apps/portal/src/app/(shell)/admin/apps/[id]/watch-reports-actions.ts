"use server";

import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { watchDb } from "@/lib/watch";
import { dropReport } from "@/lib/watch/reports";

/** Clears a Watch debug report once it's been read. */
export async function clearReport(form: FormData) {
  const session = await auth();
  if (!session?.user || (session.user.role !== "owner" && session.user.role !== "admin")) redirect("/");
  dropReport(watchDb(), Number(form.get("id")));
  redirect("/admin/apps/kimono-watch?view=reports");
}
