import { auth } from "@/auth";
import { AppShell } from "@/components/app-shell";
import { Crossing } from "@/components/crossing";
import { LineIcon } from "@/components/line-icon";
import { AppBloom, InkBlot, InkCard, Seal, TINT, PageHeader, BackGlyph } from "@kimono/ui";
import { appIdentity, appRegistry } from "@/lib/apps";
import { getPlatformSettings } from "@/lib/settings";
import { scanAppDefinitions } from "@/lib/definitions";
import { backupCatalog } from "@/lib/backup-catalog";
import { appBackupSelection, forgetGoneBackupItems, goneBackupItems, readBackupConfig, readBackupStatus, requestBackup, saveBackups } from "@/lib/backups";
import { redirect } from "next/navigation";
import { ACTION, ago, backupHealth, Copies, duration, itemsNamed, reasonFor, RestoreSheet, runsOf, short, size, StorageSheet } from "./machinery";
import { BackupRefresh } from "./refresh";

export const metadata = { title: "Backups · Admin" };

async function requireAdmin() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["owner", "admin"].includes(session.user.role)) redirect("/");
  return session;
}

/**
 * Backups (design/mockups/m3-everywhere.html): the state of things leads, then
 * the apps in one list with what each keeps. Storage and schedule are a calm
 * card you rarely touch; changing them and restoring open as sheets, because
 * they're occasional, careful tasks. What each app keeps is chosen on its page.
 */
export default async function BackupsPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string; queued?: string; sheet?: string; runs?: string; copies?: string }> }) {
  const session = await requireAdmin();
  const [settings, scan, config, status, query] = await Promise.all([getPlatformSettings(), scanAppDefinitions(), readBackupConfig(), readBackupStatus(), searchParams]);
  const catalog = backupCatalog(settings, scan.definitions);
  const registry = new Map(appRegistry(settings, scan.definitions).map(app => [app.id, app]));
  const names = new Map(Object.values(settings.apps).map((app) => [app.id, registry.get(app.id)?.name || app.name]));
  const now = Date.now();
  const health = backupHealth(config, status, names, now);
  const runs = runsOf(status);
  const shownRuns = query.runs === "all" ? runs : runs.slice(0, 8);
  const order = ["problem", "private", "disabled"];

  const cards = Object.values(settings.apps).filter((app) => app.definitionId !== "kimono-portal").map((app) => {
    const registered = registry.get(app.id);
    const base = {
      id: app.id,
      name: registered?.name || app.name,
      description: registered?.description || "App definition is unavailable",
      iconUrl: registered?.iconUrl,
      identity: registered ? appIdentity(registered) : null,
    };
    const selection = appBackupSelection(config, catalog, app.id);
    const count = `${selection.items.length} item${selection.items.length === 1 ? "" : "s"}`;
    /* An app built into Kimono, with no services of its own, keeps its data in Kimono's own state, so it is in every copy that keeps Kimono itself. */
    const builtIn = registered?.source === "native" && !scan.definitions.find((definition) => definition.metadata.id === app.definitionId)?.spec.services.length;
    const card = !selection.items.length
      ? !builtIn
        ? { state: "disabled", dot: "k-ink-dot", label: "Unprotected", detail: "Declares nothing to back up" }
        : !config
          ? { state: "private", dot: "k-ink-dot", label: "Waiting", detail: "Kept with Kimono itself; add storage to keep it" }
          : config.platform
            ? { state: "private", dot: "k-ink-dot k-running", label: "Protected", detail: "Kept with Kimono itself" }
            : { state: "problem", dot: "k-ink-dot k-wants", label: "Not kept", detail: "Kimono itself is switched off" }
      : !selection.enabled
        ? { state: "disabled", dot: "k-ink-dot", label: "Off", detail: `${count} available` }
        : !selection.kept.length
          ? { state: "problem", dot: "k-ink-dot k-wants", label: "Nothing kept", detail: "Every item is switched off" }
          : !config
            ? { state: "private", dot: "k-ink-dot", label: "Waiting", detail: `${selection.kept.length} of ${count} chosen; add storage to keep them` }
          : { state: "private", dot: "k-ink-dot k-running", label: "Protected", detail: selection.kept.length === selection.items.length ? selection.kept.map((item) => item.label).join(", ") : `${selection.kept.length} of ${count}` };
    return { ...base, rank: order.indexOf(card.state), ...card };
  }).toSorted((left, right) => left.rank - right.rank || left.name.localeCompare(right.name));
  const protectedCount = cards.filter((card) => card.label === "Protected").length;

  async function save(form: FormData) {
    "use server";
    await requireAdmin();
    try { await saveBackups(form); }
    catch (error) { redirect(`/admin/backups?error=${encodeURIComponent(error instanceof Error ? error.message : "Backup settings could not be saved")}`); }
    redirect("/admin/backups?saved=1");
  }
  async function run(form: FormData) {
    "use server";
    await requireAdmin();
    const action = String(form.get("action"));
    try {
      if (action !== "backup" && action !== "check" && action !== "restore") throw new Error("Unknown operation");
      await requestBackup(action, String(form.get("snapshot") || ""), String(form.get("appId") || ""));
    } catch (error) { redirect(`/admin/backups?error=${encodeURIComponent(error instanceof Error ? error.message : "Operation could not be queued")}`); }
    redirect("/admin/backups?queued=1");
  }

  /** Drops the choices an app no longer offers, then backs up what's left. */
  async function mend() {
    "use server";
    await requireAdmin();
    try {
      await forgetGoneBackupItems();
      await requestBackup("backup");
    } catch (error) { redirect(`/admin/backups?error=${encodeURIComponent(error instanceof Error ? error.message : "That could not be removed")}`); }
    redirect("/admin/backups?queued=1");
  }

  const gone = goneBackupItems(config, catalog);
  const busy = status?.state === "running";
  const ready = Boolean(config?.recoverySaved) && !busy;
  const hero = {
    running: { background: "var(--k-tertiary-container)", color: "var(--k-on-tertiary-container)", ink: TINT.moss, icon: "check" as const },
    wants: { background: "var(--k-primary-container)", color: "var(--k-on-primary-container)", ink: TINT.suo, icon: "bell" as const },
    private: { background: "var(--k-container)", color: "var(--k-on-surface)", ink: TINT.plum, icon: "archive" as const },
    quiet: { background: "var(--k-container)", color: "var(--k-on-surface)", ink: TINT.plum, icon: "cloud" as const },
  }[health.state];
  const heroCard = <div className="hero backup-hero" style={{ background: hero.background, color: hero.color }}>
    <InkBlot tint={hero.ink} seed={`backup-${health.state}`} strong><LineIcon name={hero.icon} /></InkBlot>
    <span><h2 style={{ color: hero.color }}>{health.title}</h2><p>{health.line}</p>{"sub" in health && health.sub ? <p className="hero-sub">{health.sub}</p> : null}</span>
  </div>;

  return <AppShell user={session.user} brandColors={settings.brand.colors} active="admin">
    <div className="page backups-page">
      <BackupRefresh active={busy || Boolean(query.queued)} />
      <PageHeader back={<Crossing kind="kakejiku" className="k-back" href="/admin" aria-label="Back to Admin"><BackGlyph /></Crossing>} title="Backups">
        {config ? <div className="end">
          <Crossing kind="kakejiku" className="k-seal k-tone-quiet" href="/admin/backups?sheet=restore">Restore a copy</Crossing>
          <form action={run}><Seal name="action" value="backup" type="submit" disabled={!ready}>{busy ? "Backing up" : "Back up now"}</Seal></form>
        </div> : null}
      </PageHeader>
      {query.error ? <p role="alert" className="app-notice is-error">{query.error}</p> : null}
      {query.saved ? <p role="status" className="app-notice">Backup settings saved.</p> : null}
      {query.queued ? <p role="status" className="app-notice">Queued. This page follows along.</p> : null}
      {scan.errors.map((error) => <p className="app-notice is-error" key={error}>{error}</p>)}

      {health.state === "running" || health.state === "wants" ? <InkCard colour={hero.ink} seed="backup-hero">{heroCard}</InkCard> : heroCard}

      <div className="cols backup-cols">
        <div className="stack">
          {config ? <div><div className="label">Recent runs</div>
            {shownRuns.length ? <div className="k-list">
              {shownRuns.map((run) => {
                const what = run.action === "backup" ? run.trigger === "schedule" ? "Nightly backup" : "Backup you started" : ACTION[run.action];
                const failed = run.outcome === "failed" || run.outcome === "interrupted";
                const label = run.outcome === "running" ? "Running" : run.outcome === "ok" ? "Done" : run.outcome === "interrupted" ? "Stopped" : run.attempts && run.attempts > 1 ? `Failed ${run.attempts}×` : "Failed";
                const facts = failed ? reasonFor(run, names) : [run.outcome === "running" ? `started ${ago(run.startedAt, now)}` : duration(run.startedAt, run.finishedAt), run.bytes ? `${size(run.bytes)}${run.added ? `, ${size(run.added)} new` : ""}` : null, run.skipped?.length ? `left out ${itemsNamed(run.skipped, names)}, gone from its app` : null].filter(Boolean).join(" · ");
                /* The newest run that tripped on a choice its app dropped offers the way out, already open. */
                const mendable = gone.length > 0 && run === shownRuns[0] && (run.skipped?.length || /no longer declared/.test(run.message || ""));
                const row = <>
                  <span className="k-list-text"><b>{short(run.startedAt)}</b><small>{what}{facts ? ` · ${facts}` : ""}</small></span>
                  <span className={run.outcome === "ok" || run.outcome === "running" ? "k-ink-dot k-running" : "k-ink-dot k-wants"}>{label}</span>
                </>;
                const key = `${run.startedAt}-${run.action}`;
                return failed && (run.message || run.detail) ? <details className="run-row" key={key} open={Boolean(mendable)}>
                  <summary className="k-list-row">{row}</summary>
                  <div className="run-why">
                    {run.attempts && run.attempts > 1 ? <p>Tried {run.attempts} times, last {short(run.finishedAt)}.</p> : null}
                    {run.message ? <p>{run.message}</p> : null}
                    {run.detail ? <pre>{run.detail}</pre> : null}
                    {mendable ? <form action={mend}><Seal type="submit" disabled={busy}>Remove it and back up now</Seal></form> : null}
                  </div>
                </details> : mendable ? <div className="run-row" key={key}>
                  <div className="k-list-row">{row}</div>
                  <div className="run-why"><form action={mend}><Seal type="submit" disabled={busy}>Stop choosing it</Seal></form></div>
                </div> : <div className="k-list-row run-row" key={key}>{row}</div>;
              })}
            </div> : <p className="lead">Runs appear here after the first backup.</p>}
            {query.runs !== "all" && runs.length > shownRuns.length ? <Crossing kind="kakejiku" className="txt runs-more" href="/admin/backups?runs=all">See all {runs.length}</Crossing> : null}
          </div> : null}
          {status?.snapshots?.length ? <div><div className="label">Copies kept · {status.snapshots.length}</div>
            <Copies copies={query.copies === "all" ? status.snapshots : status.snapshots.slice(0, 6)} names={names} />
            {query.copies !== "all" && status.snapshots.length > 6 ? <Crossing kind="kakejiku" className="txt runs-more" href="/admin/backups?copies=all">See all {status.snapshots.length}</Crossing> : null}
          </div> : null}
        <div><div className="label">{config ? `Apps · ${protectedCount} of ${cards.length} protected` : "Apps · nothing kept yet"}</div>
          <div className="k-list">
            {cards.map((card) => <Crossing className="k-list-row" kind="kakejiku" href={`/admin/apps/${card.id}?view=backups`} key={card.id}>
              {card.identity ? <AppBloom className="bloom" identity={card.identity} glyphHref={card.iconUrl || undefined} size="mark" /> : <InkBlot tint={TINT.quiet} seed={card.id}><LineIcon name="folder" /></InkBlot>}
              <span className="k-list-text"><b>{card.name}</b><small>{card.detail}</small></span>
              <span className={card.dot}>{card.label}</span>
            </Crossing>)}
          </div></div>
        </div>
        <div className="stack"><div className="label">Where and when</div>
          <div className="card backup-where">
            {config ? <>
              <div className="where-row"><InkBlot tint={TINT.secondary} seed="b2"><LineIcon name="cloud" /></InkBlot><span><b>Backblaze B2</b><small><code>{config.bucket}</code> · folder <code>{config.prefix}</code></small></span><Crossing kind="kakejiku" className="txt" href="/admin/backups?sheet=storage">Change</Crossing></div>
              <div className="where-row"><span><b>{config.enabled ? `Nightly at ${String(config.hourUTC).padStart(2, "0")}:00 UTC` : "Schedule paused"}</b><small>Keeps {config.daily} daily, {config.weekly} weekly, {config.monthly} monthly</small></span><span className={config.enabled ? "k-ink-dot k-running" : "k-ink-dot"}>{config.enabled ? "On" : "Paused"}</span></div>
              <div className="where-row"><span><b>Kimono itself</b><small>Settings, accounts and the apps built into Kimono</small></span>{config.platform ? <span className="k-ink-dot k-running">Kept</span> : <Crossing kind="kakejiku" className="txt" href="/admin/backups?sheet=storage">Turn on</Crossing>}</div>
              <div className="where-row"><span><b>Recovery kit</b><small>{config.recoverySaved ? "Stored off this server" : "Not confirmed yet; nothing runs until it is"}</small></span>{config.recoverySaved ? <span className="chip t-ter">Saved</span> : <Crossing kind="kakejiku" className="txt" href="/admin/backups?sheet=storage">Confirm</Crossing>}</div>
              <div className="where-row"><span><b>Copies kept</b><small>{status?.snapshots?.length ? `${status.snapshots.length} · newest ${short(status.snapshots[0].time)} · oldest ${short(status.snapshots[status.snapshots.length - 1].time)}` : "None yet"}</small></span><Crossing kind="kakejiku" className="txt" href="/admin/backups?sheet=restore">Restore</Crossing></div>
              <form action={run} className="where-row"><span><b>Stored data</b><small>{status?.lastCheck ? `Last checked ${ago(status.lastCheck, now)}, ${short(status.lastCheck)}` : "Never checked"}</small></span><button className="txt" name="action" value="check" type="submit" disabled={!ready}>Check now</button></form>
            </> : <>
              <p className="lead">Kimono keeps nightly, encrypted copies in a Backblaze B2 bucket you own.</p>
              <Crossing kind="kakejiku" className="k-seal" href="/admin/backups?sheet=storage">Set up storage</Crossing>
            </>}
          </div></div>
      </div>

      {query.sheet === "storage" ? <StorageSheet config={config} save={save} /> : null}
      {query.sheet === "restore" ? <RestoreSheet status={status} run={run} apps={cards.filter((card) => card.label !== "Unprotected").map((card) => ({ id: card.id, name: card.name }))} /> : null}
    </div>
  </AppShell>;
}
