import { PendingButton } from "@/components/pending-button";
import { watchDb } from "@/lib/watch";
import { reports } from "@/lib/watch/reports";
import { clearReport } from "./watch-reports-actions";

const when = (at: number) => new Date(at).toLocaleString("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });

/** Kimono Watch's Reports view: what phones sent when Watch wouldn't load, newest first. */
export function WatchReports({ open }: { open?: string }) {
  let all: ReturnType<typeof reports> = [];
  try { all = reports(watchDb()); } catch { all = []; }
  if (!all.length) return <p className="lead">No reports.</p>;
  return <div className="people">
    {all.map((r) => {
      const failed = r.failure ? `${r.failure.status || "no answer"} on ${r.failure.path}` : "no failed request";
      return <details className="person" key={r.id} id={`r-${r.id}`} open={open === String(r.id)}>
        <summary className="person-row">
          <span className="k-list-text"><b>{r.username ? `@${r.username}` : "Not signed in"} · {r.device.platform} {r.app.version}</b><small>{when(r.at)} · {failed}</small></span>
          {r.server.reachable === false ? <span className="k-ink-dot k-wants">Server unreachable</span> : null}
          <span className="k-list-go" />
        </summary>
        <div className="person-body">
          <section className="person-part">
            <dl className="wr-facts">
              <dt>App</dt><dd>{r.app.version} ({r.app.build})</dd>
              <dt>Device</dt><dd>{r.device.platform} {r.device.os} · {r.device.model}</dd>
              <dt>Server</dt><dd>{r.server.url} · {r.server.reachable == null ? "not checked" : r.server.reachable ? "reachable" : "unreachable"}{r.server.note ? ` · ${r.server.note}` : ""}</dd>
              <dt>Screen</dt><dd>{r.where || "—"}</dd>
              {r.playback ? <><dt>Player</dt><dd>{r.playback.player} · {r.playback.decodes || "—"}</dd><dt>Copy</dt><dd>{r.playback.copy || "—"}</dd></> : null}
              {r.failure ? <><dt>Failed</dt><dd>{r.failure.path} · {r.failure.status || "no answer"} · {r.failure.error || "—"}</dd></> : null}
            </dl>
            {r.log.length ? <pre className="wr-log">{r.log.join("\n")}</pre> : null}
            <form action={clearReport} className="person-give"><input type="hidden" name="id" value={r.id} /><PendingButton seal compact tone="quiet" pending="Clearing…">Clear</PendingButton></form>
          </section>
        </div>
      </details>;
    })}
  </div>;
}
