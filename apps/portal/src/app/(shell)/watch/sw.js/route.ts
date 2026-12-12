import { appFaviconSvg } from "@/lib/app-favicon";
import { getPlatformSettings } from "@/lib/settings";
import { watchIdentity } from "@/lib/watch/config";
import { watchScope, watchServiceWorker } from "@/lib/watch/install";

/*
 * Watch's service worker (lib/watch/install.ts), registered by ../install.tsx.
 * It lives under /watch but looks after /watch itself too, which a worker may
 * only do when its script says so (Service-Worker-Allowed). Browsers check
 * for a new worker on their own; no-cache makes each check reach the server.
 * The offline page carries Watch's bloom in its colours as set now.
 */
export async function GET() {
  const bloom = appFaviconSvg(await watchIdentity(await getPlatformSettings()), "small");
  return new Response(watchServiceWorker(bloom), { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache", "service-worker-allowed": watchScope } });
}
