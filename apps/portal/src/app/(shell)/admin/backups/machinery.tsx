import { Choice, Seal } from "@kimono/ui";
import { Crossing, CrossingSeal } from "@/components/crossing";
import { JointSwitch } from "@/components/joint-switch";
import type { BackupConfig, BackupCopy, BackupRun, BackupStatus } from "@/lib/backups";

export const when = (iso?: string) => iso ? new Date(iso).toUTCString().replace(/:\d\d GMT$/, " UTC") : null;

const DAY = 24 * 60 * 60 * 1000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Tue 1 Dec, 03:45 UTC" */
export function short(iso?: string) {
  if (!iso) return null;
  const date = new Date(iso);
  return `${DAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}, ${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")} UTC`;
}
/** "10 days ago", "in 4 hours" */
export function ago(iso: string | undefined, now: number) {
  if (!iso) return null;
  const delta = Date.parse(iso) - now;
  const minutes = Math.round(Math.abs(delta) / 60000);
  const [value, unit] = minutes < 1 ? [0, ""] : minutes < 60 ? [minutes, "minute"] : minutes < 36 * 60 ? [Math.round(minutes / 60), "hour"] : [Math.round(minutes / 1440), "day"];
  if (!unit) return "just now";
  const text = `${value} ${unit}${value === 1 ? "" : "s"}`;
  return delta < 0 ? `${text} ago` : `in ${text}`;
}
export function duration(start?: string, end?: string) {
  if (!start || !end) return null;
  const seconds = Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 1000));
  return seconds < 60 ? `${seconds} s` : seconds < 3600 ? `${Math.round(seconds / 60)} min` : `${(seconds / 3600).toFixed(1)} h`;
}
export function size(bytes?: number) {
  if (!bytes) return null;
  const units = ["B", "KB", "MB", "GB", "TB"];
  const power = Math.min(units.length - 1, Math.floor(Math.log10(bytes) / 3));
  return `${(bytes / 1000 ** power).toFixed(power > 1 ? 1 : 0)} ${units[power]}`;
}

/** The run log, or one reconstructed from the single status an older server keeps. */
export function runsOf(status: BackupStatus | null): BackupRun[] {
  if (!status) return [];
  if (status.runs?.length) return status.runs;
  const runs: BackupRun[] = [];
  const failedLast = status.state === "failed" && status.lastAttempt && (!status.lastSuccess || status.lastAttempt > status.lastSuccess);
  if (status.state === "running" && status.lastAttempt) runs.push({ action: "backup", trigger: "schedule", startedAt: status.lastAttempt, outcome: "running", message: status.message });
  if (failedLast) runs.push({ action: "backup", trigger: "schedule", startedAt: status.lastAttempt!, finishedAt: status.updatedAt, outcome: "failed", message: status.message });
  if (status.lastSuccess) runs.push({ action: "backup", trigger: "schedule", startedAt: status.lastSuccess, outcome: "ok", snapshot: status.snapshots?.[0]?.id, bytes: status.snapshots?.[0]?.summary?.total_bytes_processed });
  return runs;
}

/** "immich/thumbnails" as a person would say it: Immich's thumbnails. */
export function itemsNamed(ids: string[], names: Map<string, string>) {
  return ids.map((id) => { const [app, item] = id.split("/"); return `${names.get(app) || app}’s ${(item || "").replace(/-/g, " ")}`; }).join(", ");
}

/** Why a run failed, in plain words. The tools' own output stays in the fold. */
export function reasonFor(run: BackupRun, names: Map<string, string>) {
  if (run.outcome === "interrupted") return "Stopped partway, probably by a server restart or update.";
  const message = run.message || "";
  const text = `${message}\n${run.detail || ""}`.toLowerCase();
  const item = /^([a-z0-9-]+)\/([a-z0-9-]+):/.exec(message);
  const what = item ? `${names.get(item[1]) || item[1]} (${item[2]})` : "An app";
  if (/access key id|invalidaccesskeyid|access denied|unauthori[sz]ed|\b40[13]\b|invalid credentials|bad_auth/.test(text)) return "Backblaze refused the key. Check the key ID and application key.";
  if (/wrong password|no key found|exit status 12/.test(text)) return "The storage’s password doesn’t match this server. The recovery kit has the right one.";
  if (/no such host|i\/o timeout|connection refused|network is unreachable|timeout|tls handshake|connection reset/.test(text)) return "Couldn’t reach Backblaze. The server’s connection or DNS was down.";
  if (/already locked|unable to create lock|exit status 11/.test(text)) return "The storage was locked by another backup that hadn’t finished.";
  if (/no space left/.test(text)) return "The server ran out of disk space while preparing the copy.";
  if (/data volume is unavailable|source volume does not exist/.test(text)) return `${what}’s data isn’t there. The app may never have been started.`;
  if (/expected one running/.test(text)) return `${what} isn’t running, so its database couldn’t be exported.`;
  if (/export failed/.test(text)) return `${what} couldn’t be exported.`;
  if (/no longer declared/.test(text)) {
    const gone = /selected backup item (.+?) is no longer declared/.exec(message)?.[1].split(/,\s*/) ?? [];
    return gone.length ? `Chosen for backup, but gone from its app: ${itemsNamed(gone, names)}. Remove it and the rest backs up.` : "Something chosen for backup no longer exists in its app. Remove it and the rest backs up.";
  }
  if (/no backup items are selected/.test(text)) return "Nothing is chosen to back up.";
  if (/retention failed/.test(text)) return "The copy was saved, but old copies couldn’t be cleared out.";
  if (/integrity check failed/.test(text)) return run.action === "check" ? "Some stored data failed its check." : "The copy was saved, but stored data failed its check.";
  if (/platform backup failed/.test(text)) return "Kimono’s own settings and accounts couldn’t be exported.";
  if (/cannot open backup repository/.test(text)) return "Couldn’t open the backup storage.";
  if (/settings are invalid/.test(text)) return message;
  const plain = message.replace(/: exit status \d+$/, "").replace(/: exit status \d+/g, "");
  return plain ? plain[0].toUpperCase() + plain.slice(1) : "It failed without saying why.";
}

const METHOD: Record<string, string> = { files: "files", postgres: "database", sqlite: "database", settings: "settings" };

/**
 * The copies in storage, newest first, each unfolding to what it holds: every
 * app's items with how they were exported and how large, Kimono's own
 * settings, and anything left out. A copy the server hasn't read yet is only
 * its date and size.
 */
export function Copies({ copies, names }: { copies: BackupCopy[]; names: Map<string, string> }) {
  return <div className="k-list">
    {copies.map((copy) => {
      const holds = copy.holds;
      const apps = new Map<string, NonNullable<BackupCopy["holds"]>["items"]>();
      for (const item of holds?.items ?? []) apps.set(item.appId, [...(apps.get(item.appId) ?? []), item]);
      const called = (id: string) => names.get(id) || apps.get(id)?.[0]?.appName || id;
      const who = [...[...apps.keys()].map(called), ...(holds?.platform ? ["Kimono itself"] : [])];
      const row = <>
        <span className="k-list-text"><b>{short(copy.time)}</b><small>{[size(copy.summary?.total_bytes_processed), holds ? who.join(", ") || "Nothing" : "Contents not read yet"].filter(Boolean).join(" · ")}</small></span>
      </>;
      return holds ? <details className="run-row" key={copy.id}>
        <summary className="k-list-row">{row}</summary>
        <div className="run-why copy-holds">
          {[...apps].map(([id, items]) => <p key={id}><b>{called(id)}</b>{items.map((item) => [item.label || item.id.split("/")[1], METHOD[item.method] && (item.label || "").toLowerCase() !== METHOD[item.method] ? METHOD[item.method] : null, size(item.bytes)].filter(Boolean).join(", ")).join(" · ")}</p>)}
          {holds.platform ? <p><b>Kimono itself</b>Settings, accounts and the apps built into Kimono</p> : null}
          {holds.skipped?.length ? <p><b>Left out</b>{itemsNamed(holds.skipped, names)}, gone from its app</p> : null}
          <p className="copy-id">Copy {copy.id.slice(0, 8)}</p>
        </div>
      </details> : <div className="k-list-row run-row" key={copy.id}>{row}</div>;
    })}
  </div>;
}

export const ACTION = { backup: "Backup", check: "Integrity check", restore: "Restore" } as const;

/** Where backups stand: a title that answers "am I covered?", and one line on why. */
export function backupHealth(config: BackupConfig | null, status: BackupStatus | null, names: Map<string, string> = new Map(), now = Date.now()) {
  if (!config) return { state: "quiet" as const, label: "Not set up", title: "Not set up yet", line: "Add storage, then save the recovery kit." };
  const runs = runsOf(status);
  const latest = runs[0];
  const lastBackup = runs.find((run) => run.action === "backup" && run.outcome !== "running");
  const good = status?.lastSuccess;
  const goodLine = good ? `Last good copy ${ago(good, now)}, ${short(good)}.` : "No copy has been saved yet.";
  const hour = `${String(config.hourUTC).padStart(2, "0")}:00 UTC`;
  const today = new Date(now); today.setUTCHours(config.hourUTC, 0, 0, 0);
  const scheduled = today.getTime() > now ? today.getTime() - DAY : today.getTime();
  const coveredTonight = good && Date.parse(good) >= scheduled;
  const next = coveredTonight || !config.enabled ? new Date(scheduled + DAY).toISOString() : status?.lastAttempt ? new Date(Math.max(now, Date.parse(status.lastAttempt) + 60 * 60 * 1000)).toISOString() : new Date(now).toISOString();
  const nextLine = config.enabled ? coveredTonight ? `Next at ${hour}, ${ago(next, now)}.` : `Retries every hour; next ${ago(next, now) === "just now" ? "any moment" : ago(next, now)}.` : "Nightly backups are paused.";

  if (latest?.outcome === "running") return { state: "running" as const, label: "Working", title: { backup: "Backing up now", check: "Checking stored data", restore: "Restoring a copy" }[latest.action], line: `Started ${ago(latest.startedAt, now)}. ${goodLine}` };
  if (lastBackup && lastBackup.outcome !== "ok" && (!good || lastBackup.startedAt > good)) {
    const tries = lastBackup.attempts && lastBackup.attempts > 1 ? ` ${lastBackup.attempts} tries since ${short(lastBackup.startedAt)}.` : "";
    return { state: "wants" as const, label: "Failed", title: "The last backup failed", line: reasonFor(lastBackup, names), sub: `${goodLine}${tries} ${nextLine}` };
  }
  const stalled = config.enabled && config.recoverySaved && !coveredTonight && now - scheduled > 2 * 60 * 60 * 1000 && (!status?.lastAttempt || now - Date.parse(status.lastAttempt) > 2 * 60 * 60 * 1000);
  if (stalled) return { state: "wants" as const, label: "Stalled", title: status?.lastAttempt && now - Date.parse(status.lastAttempt) > 1.5 * DAY ? "Backups have stopped running" : "Tonight’s backup never started", line: `Nothing has tried since ${status?.lastAttempt ? `${short(status.lastAttempt)}, ${ago(status.lastAttempt, now)}` : "setup"}. The server’s backup worker may not be running.`, sub: goodLine };
  if (!config.enabled) return { state: "private" as const, label: "Paused", title: config.recoverySaved ? "Paused" : "Save the recovery kit", line: config.recoverySaved ? `Nothing runs on its own. ${goodLine}` : "Download the recovery kit, keep it off this server, then confirm it." };
  const copy = runs.find((run) => run.action === "backup" && run.outcome === "ok");
  return { state: "running" as const, label: "Nightly", title: good ? `Backed up ${ago(good, now)}` : "Waiting for the first backup", line: [good ? short(good) : null, size(copy?.bytes), nextLine].filter(Boolean).join(" · ") };
}

/** Where copies go and when: an occasional task, so it lives in a sheet. */
export function StorageSheet({ config, save }: { config: BackupConfig | null; save: (form: FormData) => Promise<void> }) {
  return <div className="scrim open"><form className="sheet backup-sheet" action={save}>
    <span className="handle" />
    <h3>Where and when</h3>
    <p className="lead">Copies go to Backblaze B2. Changing the storage asks you to save a new recovery kit.</p>
    <label className="field"><small>Endpoint</small><input name="endpoint" type="url" required defaultValue={config?.endpoint || ""} placeholder="https://s3.us-west-004.backblazeb2.com" /></label>
    <div className="sheet-pair">
      <label className="field"><small>Bucket</small><input name="bucket" required defaultValue={config?.bucket || ""} /></label>
      <label className="field"><small>Folder</small><input name="prefix" required defaultValue={config?.prefix || "kimono"} /></label>
      <label className="field"><small>Key ID</small><input name="keyId" autoComplete="off" defaultValue={config?.keyId || ""} /></label>
      <label className="field"><small>Application key</small><input name="applicationKey" type="password" autoComplete="new-password" placeholder={config ? "Kept, leave blank" : ""} /></label>
    </div>
    <div className="pw-switch"><span><b>Nightly backups</b><small>Missed runs catch up</small></span><JointSwitch name="enabled" defaultChecked={config?.enabled || false} label="Nightly backups" /></div>
    <div className="pw-switch"><span><b>Keep Kimono itself</b><small>Settings, accounts and the apps built into Kimono</small></span><JointSwitch name="platform" defaultChecked={config?.platform ?? true} label="Keep Kimono itself" /></div>
    <div className="sheet-quad">
      <label className="field"><small>Hour, UTC</small><input type="number" name="hourUTC" min="0" max="23" required defaultValue={config?.hourUTC ?? 3} /></label>
      <label className="field"><small>Daily kept</small><input type="number" name="daily" min="1" max="365" required defaultValue={config?.daily ?? 7} /></label>
      <label className="field"><small>Weekly kept</small><input type="number" name="weekly" min="1" max="104" required defaultValue={config?.weekly ?? 4} /></label>
      <label className="field"><small>Monthly kept</small><input type="number" name="monthly" min="1" max="120" required defaultValue={config?.monthly ?? 6} /></label>
    </div>
    {config ? <div className="pw-switch"><span><b>Recovery kit is stored off this server</b><small><Crossing kind="kakejiku" external download href="/api/backups/recovery-kit">Download the kit</Crossing> first. Nothing runs until it&rsquo;s saved.</small></span><JointSwitch name="recoverySaved" defaultChecked={config.recoverySaved} label="Recovery kit is stored off this server" /></div> : null}
    <div className="sheet-actions">
      <Crossing kind="kakejiku" className="k-seal k-tone-quiet" href="/admin/backups">Cancel</Crossing>
      <Seal type="submit">Save</Seal>
    </div>
  </form></div>;
}

/** Restoring copies into a separate folder and never touches live data. */
export function RestoreSheet({ status, apps, run }: { status: BackupStatus | null; apps: Array<{ id: string; name: string }>; run: (form: FormData) => Promise<void> }) {
  const busy = status?.state === "running";
  return <div className="scrim open"><form className="sheet" action={run}>
    <span className="handle" />
    <h3>Restore a copy</h3>
    <p className="lead">Restoring copies into a separate folder and never touches live data.</p>
    {status?.snapshots?.length ? <>
      <Choice label="Snapshot" name="snapshot" defaultValue={status.snapshots[0]?.id} options={status.snapshots.map((snapshot) => ({ value: snapshot.id, label: `${when(snapshot.time)} · ${snapshot.id.slice(0, 6)}${snapshot.summary?.total_bytes_processed ? ` · ${(snapshot.summary.total_bytes_processed / 1024 ** 3).toFixed(1)} GiB` : ""}` }))} />
      <Choice label="Contents" name="appId" defaultValue="" options={[{ value: "", label: "Everything" }, ...apps.map((app) => ({ value: app.id, label: app.name }))]} />
    </> : <p className="lead">Snapshots appear here after the first backup.</p>}
    {status?.restorePath ? <p className="lead">Latest copy: <code>{status.restorePath}</code></p> : null}
    <div className="sheet-actions">
      <CrossingSeal tone="quiet" href="/admin/backups">Cancel</CrossingSeal>
      {status?.snapshots?.length ? <Seal name="action" value="restore" type="submit" disabled={busy}>Restore a copy</Seal> : null}
    </div>
  </form></div>;
}
