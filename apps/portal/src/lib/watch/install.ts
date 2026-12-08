/*
 * Watch as an installed web app: its manifest and its service worker, served
 * from app/(shell)/watch/manifest.webmanifest and app/(shell)/watch/sw.js.
 * Only Watch installs; the rest of the Portal stays a website.
 *
 * Watch is always night (watch.css, Kata's .k-night), whatever the house is,
 * so the window it opens in and the bar above it are night too.
 */

/** Kata's night page (--k-container-lowest), what .kw is painted on. */
export const watchNight = "#130d0b";
/* Night's ink, and Watch's paper button (.kw-btn.kw-primary). */
const ink = "#efe0da", faint = "#b9a69f", paper = "#f4e9e1", paperInk = "#1b1412";

export const watchScope = "/watch";

/** What the definition says Watch is called; the manifest reads it rather than repeat it. */
export type WatchNames = { name: string; shortName: string; description: string };

export function watchManifest({ name, shortName, description }: WatchNames) {
  const icon = (file: string, size: number, purpose: "any" | "maskable") => ({ src: `/app-icon/watch/${file}`, sizes: `${size}x${size}`, type: "image/png", purpose });
  return {
    /* The id stays put even if the start page moves, so an installed Watch is never installed twice. */
    id: watchScope,
    name,
    short_name: shortName,
    description,
    lang: "en",
    start_url: watchScope,
    scope: watchScope,
    display: "standalone",
    background_color: watchNight,
    theme_color: watchNight,
    categories: ["entertainment"],
    icons: [icon("192.png", 192, "any"), icon("512.png", 512, "any"), icon("maskable.png", 512, "maskable")],
  };
}

/*
 * The service worker is as small as installing allows. Watch is signed in and
 * streams, so nothing of it is kept: a stale page or chunk would outlive a
 * sign-out or a deploy, and video is no use offline anyway. It answers only
 * navigations into /watch, straight from the network (navigation preload, so
 * starting the worker doesn't hold the page up), and only when the network
 * fails does it answer itself, with the page below. The API, streams and
 * pictures (all under /api/v1, outside the scope) and anything not a GET are
 * never touched. A new worker takes over at once, so none is left behind.
 */
export function watchServiceWorker(bloom: string): string {
  return `/* Kimono Watch's service worker (lib/watch/install.ts). */
const offline = ${JSON.stringify(offlinePage(bloom))};
const inScope = (url) => url.origin === location.origin && /^\\/watch(?:\\/|$)/.test(url.pathname);
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil((async () => {
  if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
  await self.clients.claim();
})()));
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.mode !== "navigate" || request.method !== "GET" || !inScope(new URL(request.url))) return;
  event.respondWith((async () => {
    try {
      return (await event.preloadResponse) || (await fetch(request));
    } catch {
      return new Response(offline, { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    }
  })());
});
`;
}

/* Self-contained, since nothing else can be fetched: system fonts, the bloom inline. It tries again by itself when the connection returns. */
function offlinePage(bloom: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="${watchNight}"><title>Kimono Watch</title><style>
html{color-scheme:dark;background:${watchNight}}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;box-sizing:border-box;background:${watchNight};color:${ink};font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased;text-align:center}
main{display:grid;justify-items:center;gap:12px;max-width:340px}
svg{width:96px;height:96px;margin-bottom:8px}
h1{margin:0;font-size:22px;font-weight:800}
p{margin:0;color:${faint}}
button{margin-top:12px;height:44px;padding:0 24px;border:0;border-radius:8px;background:${paper};color:${paperInk};font:inherit;font-weight:700;cursor:pointer}
button:hover{background:#fff}
</style></head><body><main>${bloom}<h1>Watch can&rsquo;t reach Kimono</h1><p>This device seems to be offline. Watch opens again as soon as the connection is back.</p><button type="button" onclick="location.reload()">Try again</button></main><script>addEventListener("online",()=>location.reload())</script></body></html>`;
}
