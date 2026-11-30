// WebCraft service worker.
// 1. "Virtual server": requests under ./site/ are answered from the site files that the
//    editor keeps in IndexedDB, so the Design canvas and Preview behave like a real website
//    (relative links, linked CSS/JS, CSS url() backgrounds, fonts and images all work).
// 2. Offline: the editor itself is cached after the first visit.

const CACHE = 'webcraft-app-v2';
const SCOPE = new URL(self.registration.scope);
const SITE_PREFIX = SCOPE.pathname + 'site/';

const MIME = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', json: 'application/json',
  txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', xml: 'application/xml', csv: 'text/csv',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', bmp: 'image/bmp',
  mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', pdf: 'application/pdf',
  webmanifest: 'application/manifest+json',
};

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('webcraft-app-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('webcraft', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'path' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getFile(path) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction('files').objectStore('files').get(path);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

function notFound(path) {
  const safe = path.replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const body = `<!doctype html><meta charset="utf-8"><title>Page not found</title>
<body style="font:18px/1.5 Arial,sans-serif;max-width:640px;margin:40px auto;padding:0 20px">
<h1>This page can't be found</h1>
<p>Your site has no file called <strong>${safe || '(empty)'}</strong>.</p>
<p>Check the link: is the file name spelt the same (capital letters count), and is it in the right folder?</p>`;
  return new Response(body, { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

async function serveSite(url) {
  let path = url.pathname.slice(SITE_PREFIX.length);
  try { path = decodeURIComponent(path); } catch { /* use as is */ }
  if (path === '' || path.endsWith('/')) path += 'index.html';
  let file = await getFile(path);
  if (!file && !/\.[a-z0-9]+$/i.test(path)) file = await getFile(path + '/index.html') || await getFile(path + '.html');
  if (!file) return notFound(path);
  const ext = (file.path.split('.').pop() || '').toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  return new Response(file.data, { status: 200, headers: { 'Content-Type': type, 'Cache-Control': 'no-store' } });
}

self.addEventListener('message', (event) => {
  if (event.data === 'ping' && event.ports[0]) event.ports[0].postMessage('pong');
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== SCOPE.origin) return;
  if (url.pathname.startsWith(SITE_PREFIX)) {
    event.respondWith(serveSite(url));
    return;
  }
  if (!url.pathname.startsWith(SCOPE.pathname)) return;
  // The editor itself: network first (so updates arrive), cached copy when offline.
  event.respondWith((async () => {
    try {
      // Pages are revalidated every time so a new version of WebCraft arrives straight away.
      const isPage = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/');
      const res = isPage ? await fetch(url.href, { cache: 'no-cache', credentials: 'same-origin' }) : await fetch(req);
      if (res.ok && res.type === 'basic') {
        const cache = await caches.open(CACHE);
        cache.put(req, res.clone());
      }
      return res;
    } catch (err) {
      const cached = await caches.match(req, { ignoreSearch: req.mode === 'navigate' });
      if (cached) return cached;
      if (req.mode === 'navigate') {
        const shell = await caches.match(SCOPE.pathname) || await caches.match(SCOPE.pathname + 'index.html');
        if (shell) return shell;
      }
      throw err;
    }
  })());
});
