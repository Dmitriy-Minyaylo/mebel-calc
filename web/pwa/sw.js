// Приложение открывается из памяти устройства сразу, без ожидания сети. Новая версия скачивается в фоне, о ней говорит плашка «Есть обновление».
// VERSION подставляется при сборке, VENDOR — отпечаток библиотек: пока они те же, заново не скачиваются.
const VERSION = 'app-__VERSION__', VENDOR = 'lib-__VENDOR__';
const FILES = ['index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
const LIBS = ['vendor/html2canvas.min.js', 'vendor/jspdf.umd.min.js', 'vendor/qrcode.js', 'vendor/jsQR.js'];
const fresh = f => fetch(new Request(f, { cache: 'reload' })).then(r => { if (!r.ok) throw new Error(f); return r; });
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(VERSION), page = await fresh('index.html');
  // Сервер ещё отдаёт прошлую страницу: не запоминаем её под новым номером, браузер попробует позже.
  if (!(await page.clone().text()).includes("'__VERSION__'")) { await caches.delete(VERSION); throw new Error('old page'); }
  await c.put('index.html', page);
  await Promise.all(FILES.slice(1).map(async f => c.put(f, await fresh(f))));
  const v = await caches.open(VENDOR);
  await Promise.all(LIBS.map(async f => { if (!await v.match(f)) await v.put(f, await fresh(f)); }));
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION && k !== VENDOR).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url), root = new URL('./', self.location).pathname;
  if (url.origin !== location.origin || url.pathname.endsWith('version.json')) return;
  const page = e.request.mode === 'navigate' && (url.pathname === root || url.pathname === root + 'index.html');
  e.respondWith((async () => {
    const hit = page ? await caches.match('index.html') : await caches.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    const r = await fetch(e.request);
    if (r.ok && url.pathname.includes('/vendor/')) (await caches.open(VENDOR)).put(e.request, r.clone());
    return r;
  })());
});
