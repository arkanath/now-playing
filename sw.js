// Minimal service worker so Chrome offers "Install app"; it caches nothing, so updates show up immediately.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
