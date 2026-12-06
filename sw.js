const IS_OLD_HOST = self.location.hostname === "psd-coder.github.io";
const NEW_ORIGIN = "https://code-to-markup.psdcoder.dev";

if (!IS_OLD_HOST) {
  importScripts(
    "https://cdn.jsdelivr.net/npm/workbox-sw@7/build/workbox-sw.js",
  );
}

// The app moved to code-to-markup.psdcoder.dev. On the old host the worker
// removes itself and sends open tabs to the new domain. Other projects share
// this origin, so only this app's caches are deleted.
if (IS_OLD_HOST) {
  self.addEventListener("install", () => self.skipWaiting());
  self.addEventListener("activate", (e) => {
    e.waitUntil(
      (async () => {
        const scope = self.registration.scope;
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith("app-") ||
                key.startsWith("cdn-") ||
                key.endsWith(scope),
            )
            .map((key) => caches.delete(key)),
        );
        const clients = await self.clients.matchAll({ type: "window" });
        await Promise.allSettled(
          clients.map((client) => {
            const url = new URL(client.url);
            const path = url.pathname.replace(/^\/code-to-markup/, "");
            return client.navigate(
              new URL(path + url.search + url.hash, NEW_ORIGIN).href,
            );
          }),
        );
        await self.registration.unregister();
      })(),
    );
  });
} else if (workbox) {
  const APP_CACHE = "app-v8";
  const CDN_CACHE = "cdn-v1";

  // Empty at the domain root, "/code-to-markup" when served under that path
  const BASE_PATH = self.location.pathname.replace(/\/sw\.js$/, "") || "";
  const PRECACHE_RESOURCES = [
    { url: `${BASE_PATH}/index.html`, revision: APP_CACHE },
    { url: `${BASE_PATH}/app.js`, revision: APP_CACHE },
    { url: `${BASE_PATH}/styles.css`, revision: APP_CACHE },
    { url: `${BASE_PATH}/manifest.json`, revision: APP_CACHE },
  ];

  workbox.setConfig({ debug: false }); // Enable debug mode
  workbox.navigationPreload.enable();
  workbox.precaching.cleanupOutdatedCaches();
  workbox.precaching.precacheAndRoute(PRECACHE_RESOURCES);

  // Navigation route for SPA - handles all navigation requests
  workbox.routing.registerRoute(
    new workbox.routing.NavigationRoute(
      workbox.precaching.createHandlerBoundToURL(`${BASE_PATH}/index.html`),
    ),
  );

  // Cache other same-origin resources
  workbox.routing.registerRoute(
    ({ request, url }) => {
      const isDocument = request.destination === "document";
      const isSameOrigin = url.origin === self.location.origin;

      return isSameOrigin && !isDocument;
    },
    new workbox.strategies.CacheFirst({
      cacheName: APP_CACHE,
      plugins: [
        new workbox.expiration.ExpirationPlugin({
          maxAgeSeconds: 30 * 24 * 60 * 60, // 30 days
          purgeOnQuotaError: true,
        }),
      ],
    }),
  );

  workbox.routing.registerRoute(
    ({ url }) => url.origin === "https://cdn.jsdelivr.net",
    new workbox.strategies.CacheFirst({
      cacheName: CDN_CACHE,
      plugins: [
        new workbox.expiration.ExpirationPlugin({
          maxAgeSeconds: 120 * 24 * 60 * 60, // 120 days
          purgeOnQuotaError: true,
        }),
      ],
    }),
  );

  self.addEventListener("message", (e) => {
    if (e.data?.type === "SKIP_WAITING") {
      self.skipWaiting();
    }
  });

  self.addEventListener("activate", (e) => {
    e.waitUntil(self.clients.claim());
  });
} else {
  console.log("Workbox failed to load");
}
