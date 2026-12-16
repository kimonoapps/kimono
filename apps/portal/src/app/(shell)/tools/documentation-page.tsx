import { headers } from "next/headers";
import "./tools.css";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getAppDefinition } from "@/lib/definitions";
import { getPlatformSettings } from "@/lib/settings";
import { appIdentity, appRegistry } from "@/lib/apps";
import { AppShell } from "@/components/app-shell";
import { toolCollections } from "./collections";
import { ToolsDocumentation } from "./tools-documentation";
import { PageHeader } from "@kimono/ui";
import { CrossingSeal } from "@/components/crossing";
import { developerMode } from "@/lib/developer";

export async function DocumentationPage({ selectedId, openKeyDrawer = false }: { selectedId?: string; openKeyDrawer?: boolean }) {
  const requestHeaders = await headers();
  const protocol = requestHeaders.get("x-forwarded-proto") === "https" ? "https" : "http";
  const origin = `${protocol}://${requestHeaders.get("host") || "localhost:3000"}`;
  const session = await auth(); if (!session?.user) redirect("/login");
  const [definition, settings] = await Promise.all([getAppDefinition("kimono-tools"), getPlatformSettings()]);
  if (!definition) notFound();
  const app = appRegistry(settings, [definition]).find(a => a.id === "kimono-tools");
  if (!app?.enabled) notFound();
  const apis = toolCollections(settings, definition);
  if (selectedId && !apis.some(item => item.api.id === selectedId)) notFound();
  /* A developer's app: its documentation, explorer and keys wait for developer mode (Settings). Keys already made keep working. */
  if (!developerMode(session.user.username)) return <AppShell user={session.user} brandColors={settings.brand.colors} app={appIdentity(app)}><div className="page tools-page">
    <PageHeader title="Kimono Tools" description="APIs for your own scripts and apps: live documentation, an explorer to try them, and keys. It's for developers, so it's in Developer mode." />
    <CrossingSeal href="/account/settings">Turn on Developer mode in Settings</CrossingSeal>
  </div></AppShell>;
  return <AppShell user={session.user} brandColors={settings.brand.colors} app={appIdentity(app)}><ToolsDocumentation key={selectedId || apis[0]?.api.id} openKeyDrawer={openKeyDrawer} apis={apis} selectedId={selectedId || apis[0]?.api.id || ""} administrator={["admin", "owner"].includes(session.user.role)} origin={origin} accent={app.accent} /></AppShell>;
}
