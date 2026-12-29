// Version and static asset allowlist are generated during the probe build.
const prefix = "aria-probe-";
const cacheName = prefix + version;
const paths = Object.keys(assets);
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(
        paths.map(
          (path) =>
            new Request(path, {
              integrity: assets[path],
              cache: "reload",
              credentials: "omit",
              redirect: "error",
            }),
        ),
      );
      // Do not skip waiting. An active practice page keeps its matching version.
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith(prefix) && name !== cacheName)
          await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.search ||
    request.headers.has("Authorization") ||
    !paths.includes(url.pathname)
  )
    return;
  event.respondWith(
    (async () => {
      const cached = await (await caches.open(cacheName)).match(url.pathname);
      return cached || fetch(request);
    })(),
  );
});
self.addEventListener("message", (event) => {
  if (event.data !== "check" || !event.ports[0]) return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      const responses = await Promise.all(
        paths.map((path) => cache.match(path)),
      );
      event.ports[0].postMessage({
        version,
        ready: responses.every(Boolean),
        count: paths.length,
      });
    })(),
  );
});
