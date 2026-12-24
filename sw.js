/* Build replaces the shell list and content version. Auth/API data is never cached. */
const CACHE = 'seyit-shell-__VERSION__';
const SHELL = __SHELL__;
const base = new URL('./', self.location.href);
const urls = new Set(SHELL.map(path => new URL(path, base).href));
const VALID_TABS = new Set(['today', 'tasks', 'prayers']);
const validTab = v => (typeof v === 'string' && VALID_TABS.has(v) ? v : null);

async function matchShellCache(href) {
  const keys = await caches.keys();
  for (const k of keys) {
    if (!k.startsWith('seyit-shell-')) continue;
    const hit = await (await caches.open(k)).match(href);
    if (hit) return hit;
  }
  return undefined;
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll([...urls]))
      .then(() => (typeof self.skipWaiting === 'function' ? self.skipWaiting() : undefined)),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => {
      // Açık sayfanın eski parçaları 404 olmasın diye bir önceki seyit-shell önbelleğini sakla.
      const old = keys.filter(k => k.startsWith('seyit-shell-') && k !== CACHE);
      return Promise.all(old.slice(0, -1).map(k => caches.delete(k)));
    }).then(() => (self.clients && typeof self.clients.claim === 'function' ? self.clients.claim() : undefined)),
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Network first for data; offline data and its queue are persisted by the adapter.
  if (url.origin !== base.origin) {
    event.respondWith(fetch(req));
    return;
  }
  if (req.mode === 'navigate') {
    if (!url.pathname.startsWith(base.pathname)) return;
    const key = new URL('index.html', base).href;
    event.respondWith(caches.open(CACHE).then(async cache => {
      try {
        const response = await fetch(req);
        if (!response.ok) throw new Error('navigation');
        return response;
      } catch (error) {
        const fallback = await cache.match(key);
        if (fallback) return fallback;
        throw error;
      }
    }));
    return;
  }
  if (urls.has(url.href)) {
    event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(url.href)) ?? fetch(req)));
    return;
  }
  if (url.pathname.startsWith(base.pathname)) {
    event.respondWith(matchShellCache(url.href).then(hit => hit ?? fetch(req)));
    return;
  }
  event.respondWith(fetch(req));
});

self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* düz metin */ }
  const title = typeof data.title === 'string' && data.title ? data.title : 'Seyit';
  const tab = validTab(data.tab);
  const at = Number.isFinite(data.at) ? data.at : null;
  // Geç ulaşan bildirimde "30 dakika kaldı" gibi eskimiş metin gösterilmez.
  const text = at !== null && Date.now() - at > 3 * 60_000 && typeof data.late === 'string' ? data.late : data.body;
  event.waitUntil(self.registration.showNotification(title, {
    body: typeof text === 'string' ? text : '',
    renotify: true, // aynı etiketli eski bildirimin yerine geçerken de haber verir
    ...(at !== null ? { timestamp: at } : {}),
    icon: new URL('icon-192.png', base).href,
    tag: typeof data.tag === 'string' && data.tag ? data.tag : 'seyit-push',
    data: tab ? { tab } : {},
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const tab = validTab(event.notification.data && event.notification.data.tab);
  const root = new URL('./', base).href;
  const target = tab ? new URL(`./?tab=${tab}`, base).href : root;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => c.url.startsWith(root));
    if (open) {
      if (tab && typeof open.postMessage === 'function') open.postMessage({ type: 'goto-tab', tab });
      return open.focus();
    }
    return self.clients.openWindow(target);
  }));
});
