// This worker caches only our public branding files, never user or reader data.
const VERSION = "violet-2";
const CACHE = "moe-" + VERSION;
const PATHS = [
  "/moe-logo.svg", "/moe-logo.png", "/moe-logo.jpg", "/moe-logo.webp",
  "/icon-32.png", "/icon-180.png", "/icon-192.png", "/icon-512.png", "/icon-maskable-512.png"
];
const versioned = path => path + "?v=" + VERSION;
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(PATHS.map(path => new Request(versioned(path), {cache:"reload"})));
    // Only branding is cached; updating this worker cannot interrupt user data.
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    for (const name of await caches.keys()) {
      if (name !== CACHE && (name === "moe-1" || /^moe-violet-/.test(name))) {
        await caches.delete(name);
      }
    }
  })());
});
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin || !PATHS.includes(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const current = versioned(url.pathname);
    return await cache.match(current) || fetch(new Request(current, {cache:"reload"}));
  })());
});
