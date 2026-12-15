import { apiJson, apiUser, crossSite, readLimited } from "@/lib/api-v1";
import { watchDb } from "@/lib/watch";
import { saveReport } from "@/lib/watch/reports";

const recent = globalThis as unknown as { kimonoWatchReports?: number[] };

/**
 * A phone's debug report, sent when Watch won't load. Signed in or not: a
 * broken sign-in is one of the things it reports, so a few an hour come in
 * without one. Admins read them under Kimono Watch → Reports.
 */
export async function POST(request: Request) {
  const refused = crossSite(request);
  if (refused) return refused;
  const user = await apiUser().catch(() => null);
  if (!user) {
    const now = Date.now();
    const hour = (recent.kimonoWatchReports ?? []).filter((at) => now - at < 60 * 60 * 1000);
    if (hour.length >= 20) return apiJson({ error: "Too many reports just now. Try again later." }, 429);
    recent.kimonoWatchReports = [...hour, now];
  }
  const body = await readLimited(request, 128 * 1024);
  if (!body) return apiJson({ error: "That report is too big." }, 413);
  let raw: unknown;
  try { raw = JSON.parse(new TextDecoder().decode(body)); } catch { return apiJson({ error: "That report couldn't be read." }, 400); }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return apiJson({ error: "That report couldn't be read." }, 400);
  return apiJson({ id: saveReport(watchDb(), user?.username ?? null, raw as Record<string, unknown>) });
}
