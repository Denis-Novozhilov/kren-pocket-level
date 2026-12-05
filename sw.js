const ROOT = new URL('./', self.location.href);
const PREFIX = 'kren-level-dev:' + ROOT.pathname + ':';
const CACHE = PREFIX + '0.0.9-juice.1';
const INDEX = new URL('index.html', ROOT).href;
const ASSETS = ['index.html','level.css','app.js','gauge.mjs','geometry.mjs','vials.mjs','preferences.mjs',
  'i18n.mjs','translations.mjs','manifest.webmanifest',
  'icons/icon-192.png','icons/icon-512.png','icons/maskable-512.png','icons/apple-touch.png']
  .map(file => new URL(file, ROOT).href);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS.map(url => new Request(url, {cache:'reload'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith(PREFIX) && k!==CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== ROOT.origin) return;
  const navigation = request.mode === 'navigate' && [ROOT.pathname,new URL(INDEX).pathname].includes(url.pathname);
  const resource = navigation ? INDEX : url.href;
  if (!navigation && !ASSETS.includes(resource)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const match = await cache.match(resource);
    return match || fetch(request);
  })());
});
