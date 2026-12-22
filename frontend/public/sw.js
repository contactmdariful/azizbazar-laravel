// One-time cleanup of any old offline-cache (Workbox) buckets left over from a previous
// service worker, then stays registered (no self-unregister) so web push notifications work.
function isWorkboxCacheForThisRegistration(name) {
  const hasWorkboxBucket = /(^|-)precache-v\d+-|(^|-)runtime-|(^|-)googleAnalytics-/.test(name);
  return (hasWorkboxBucket && name.endsWith(self.registration.scope)) || name === "supabase-storage" || name === "google-fonts";
}
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.allSettled(names.filter(isWorkboxCacheForThisRegistration).map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  ),
);

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: "Aziz Bazar", body: event.data ? event.data.text() : "" }; }
  const title = data.title || "Aziz Bazar";
  const options = {
    body: data.body || "",
    icon: "/pwa-512x512.png",
    badge: "/pwa-512x512.png",
    data: { url: data.url || "/" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const absolute = new URL(url, self.location.origin).href;
      const existing = wins.find((w) => w.url === absolute);
      if (existing) { return existing.focus(); }
      return self.clients.openWindow(absolute);
    })(),
  );
});
