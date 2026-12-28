/* Nexus service worker — push notifications + storage image cache */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

/* Public storage images (avatars, attachments, covers) — stale-while-
 * revalidate (1.110.0). Repeat views paint instantly from the cache
 * instead of re-downloading from Supabase on every open, which is the
 * app's biggest repeat egress line while the org is over quota. The
 * background refresh keeps changed files (a new avatar at the same
 * URL) from going stale for more than one view. Signed URLs are never
 * cached (they carry expiring tokens); only /object/public/ GETs.
 * The cache is bounded: oldest entries drop past IMG_CACHE_MAX. */
const IMG_CACHE = "nexus-storage-v1";
const IMG_CACHE_MAX = 150;
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.destination !== "image" || req.headers.has("range")) return; // songs and videos ask for a piece at a time, which a cache can't hold
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  if (!url.pathname.includes("/storage/v1/object/public/")) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(IMG_CACHE);
      const hit = await cache.match(req);
      const refresh = fetch(req)
        .then(async (res) => {
          if (res.ok || res.type === "opaque") {
            await cache.put(req, res.clone());
            const keys = await cache.keys();
            for (const k of keys.slice(0, Math.max(0, keys.length - IMG_CACHE_MAX))) await cache.delete(k);
          }
          return res;
        })
        .catch(() => null);
      if (hit) {
        event.waitUntil(refresh);
        return hit;
      }
      const res = await refresh;
      return res ?? Response.error();
    })(),
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Nexus", body: event.data ? event.data.text() : "New message" };
  }
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const looking = wins.some((c) => c.focused && c.visibilityState === "visible");
      const ios = /iPhone|iPad|iPod/.test(self.navigator.userAgent);
      // already looking at Nexus → the app plays its own sound; iOS requires every push to show something
      if (looking && !ios) return;
      await self.registration.showNotification(data.title || "Nexus", {
        body: data.body || "New message",
        icon: data.icon || "/icon-1024.png",
        badge: "/icon-1024.png",
        tag: data.tag || undefined,
        renotify: !!data.tag,
        data: { url: data.url || "/", conversation_id: data.conversation_id || null },
        vibrate: [60, 40, 60],
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of wins) {
        if (new URL(c.url).origin === self.location.origin) {
          c.postMessage({ type: "nexus:open", url, conversation_id: event.notification.data?.conversation_id });
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    })(),
  );
});
