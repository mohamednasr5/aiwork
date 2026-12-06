/* sw.js — مكتب الوكلاء: service worker بسيط وآمن
   - أيقونات وmanifest: كاش أولًا (سريع ويعمل أوفلاين)
   - صفحة التطبيق: من الشبكة دايمًا (التطبيق realtime — الكاش القديم بيكسر الاتصال)
   - Firebase وأي دوماين تاني: يعدي عادي من غير تدخل */
const C = 'aioffice-v1';
const ASSETS = [
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon-180.png'
];
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(C).then(c => Promise.allSettled(ASSETS.map(a => c.add(a)))));
});
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.endsWith('.html') || u.pathname.endsWith('/') || u.pathname.endsWith('.webmanifest')) return;
  e.respondWith(
    caches.match(e.request).then(hit => hit || fetch(e.request).then(n => {
      const cp = n.clone();
      caches.open(C).then(c => c.put(e.request, n)).catch(() => {});
      return cp;
    }))
  );
});
