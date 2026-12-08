import { getAppDefinition } from "@/lib/definitions";
import { watchAppId } from "@/lib/watch/config";
import { watchManifest } from "@/lib/watch/install";

/*
 * What makes Watch installable (lib/watch/install.ts). Browsers fetch a
 * manifest without cookies, so this answers anyone: it says no more than the
 * app's public card. The name is the definition's, as the launcher shows it.
 */
export async function GET() {
  const metadata = (await getAppDefinition(watchAppId))?.metadata;
  const manifest = watchManifest({ name: metadata?.name ?? "Kimono Watch", shortName: metadata?.shortName ?? "Watch", description: metadata?.description ?? "Films, series and anime for the household, streamed on demand." });
  return new Response(JSON.stringify(manifest), { headers: { "content-type": "application/manifest+json; charset=utf-8", "cache-control": "public, max-age=3600, stale-while-revalidate=86400" } });
}
