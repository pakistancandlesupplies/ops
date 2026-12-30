// Service worker for "install as app" only. It does NOT touch any network request
// (no fetch handler), so the app always loads straight from the internet.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
