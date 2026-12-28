const shellCache = "agrocic-field-shell-v1";
const shellUrl = "/app";

function publicAsset(url) {
  return url.origin === self.location.origin &&
    (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/images/"));
}

self.addEventListener("message", event => {
  if (event.data?.type !== "save-field-shell" || !event.ports[0]) return;
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(shellCache);
      const shell = await fetch(shellUrl, { credentials: "omit", cache: "no-store" });
      if (!shell.ok || shell.redirected) throw new Error("Unavailable workspace");
      const assetPaths = new Set(event.data.assets.map(url => new URL(url, self.location.origin)).filter(publicAsset).map(url => url.href));
      // Keep the original chat artwork available with the downloaded field workspace.
      for (const path of ["/images/gallito.webp", "/images/agrocic-chat-wallpaper.svg"]) {
        assetPaths.add(new URL(path, self.location.origin).href);
      }
      const html = await shell.clone().text();
      for (const match of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"#]+)"/g)) {
        assetPaths.add(new URL(match[1], self.location.origin).href);
      }
      await cache.addAll([...assetPaths].map(url => new Request(url, { credentials: "omit" })));
      await cache.put(shellUrl, shell);
      await self.clients.claim();
      event.ports[0].postMessage(true);
    } catch {
      event.ports[0].postMessage(false);
    }
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate" && url.pathname === shellUrl) {
    event.respondWith(fetch(request).catch(async () =>
      (await caches.open(shellCache)).match(shellUrl).then(response => response ?? Response.error())));
  } else if (publicAsset(url)) {
    event.respondWith(fetch(request).catch(async () =>
      (await caches.open(shellCache)).match(request).then(response => response ?? Response.error())));
  }
});
