const VERSION = '1.25.3';
const CACHE = `znk-cop-${VERSION}`;
const SHELL = [
  '/',
  '/styles.css',
  '/app.js',
  '/js/theme-init.js',
  '/js/consent.js',
  '/js/ui-effects.js',
  '/js/core.js',
  '/js/views.js',
  '/js/i18n.js',
  '/js/link-transfer.js',
  '/js/live-refresh.js',
  '/js/notification-prefs.js',
  '/js/notification-center.js',
  '/fonts/Montserrat-Regular.ttf',
  '/fonts/Montserrat-Medium.ttf',
  '/fonts/Montserrat-SemiBold.ttf',
  '/fonts/Montserrat-Bold.ttf',
  '/fonts/Montserrat-ExtraBold.ttf',
  '/fonts/jetbrains-mono-latin.woff2',
  '/logo-mark.png',
  '/favicon.ico',
  '/manifest.webmanifest',
  '/icons/favicon-32.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/badge-96.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname === '/sw.js') {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put('/', copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match('/').then((cached) => cached || new Response('ZNK COP est hors ligne.', {
          status: 503,
          headers: { 'content-type': 'text/plain; charset=utf-8' },
        }))),
    );
    return;
  }

  if (!/\.(?:js|css|woff2|ttf|png|webmanifest)$/.test(url.pathname) && !SHELL.includes(url.pathname)) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(request, { ignoreSearch: true })),
  );
});

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((character) => character.charCodeAt(0)));
}

async function resubscribe(oldSubscription = null) {
  try {
    const response = await fetch('/api/push/config', { credentials: 'include' });
    if (!response.ok) return;
    const config = await response.json();
    if (!config.publicKey) return;
    if (oldSubscription?.endpoint) {
      await fetch('/api/push/subscribe', {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'content-type': 'application/json', 'x-znk-client': 'dashboard' },
        body: JSON.stringify({ endpoint: oldSubscription.endpoint }),
      });
    }
    const subscription = await self.registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(config.publicKey),
    });
    await fetch('/api/push/subscribe', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', 'x-znk-client': 'dashboard' },
      body: JSON.stringify({ subscription: subscription.toJSON() }),
    });
  } catch (error) {
    console.warn('[sw] resubscribe', error);
  }
}

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(resubscribe(event.oldSubscription));
});

const pendingPushAcks = new Map();

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'ZNK COP', body: event.data ? event.data.text() : 'Nouvelle annonce.' };
  }
  const title = data.title || 'ZNK COP';
  const options = {
    body: data.body || '',
    icon: data.icon || '/icons/icon-192.png',
    badge: data.badge || '/icons/badge-96.png',
    image: data.image || undefined,
    tag: data.tag || 'znk-listing',
    renotify: Boolean(data.renotify),
    requireInteraction: Boolean(data.requireInteraction),
    silent: Boolean(data.silent),
    timestamp: Number(data.timestamp) || Date.now(),
    data: {
      url: data.url || '/',
      siteUrl: data.siteUrl || '/annonces',
      vintedUrl: data.vintedUrl || '',
      itemId: data.itemId || null,
      vintedId: data.vintedId || null,
      monitorName: data.monitorName || '',
      test: Boolean(data.test),
    },
    vibrate: data.silent ? [] : [80, 40, 80],
    actions: Array.isArray(data.actions) && data.actions.length ? data.actions : undefined,
  };
  const notificationId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  event.waitUntil(
    (async () => {
      const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const visible = clientsList.filter((client) => client.visibilityState === 'visible');
      // Une notification de test doit toujours apparaître dans le système.
      if (visible.length && !data.test) {
        const handled = await new Promise((resolve) => {
          const timer = setTimeout(() => {
            pendingPushAcks.delete(notificationId);
            resolve(false);
          }, 900);
          pendingPushAcks.set(notificationId, () => {
            clearTimeout(timer);
            pendingPushAcks.delete(notificationId);
            resolve(true);
          });
          for (const client of visible) {
            client.postMessage({ type: 'push:received', payload: data, notificationId });
          }
        });
        // L'application installée affiche déjà la carte personnalisée dans la page.
        if (handled) return;
      }
      await self.registration.showNotification(title, options);
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const target = event.action === 'site' ? data.siteUrl : data.url || data.siteUrl || '/';
  const url = new URL(target, self.location.origin);
  event.waitUntil(
    (async () => {
      const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (url.origin === self.location.origin) {
        for (const client of clientsList) {
          if ('focus' in client) {
            await client.focus();
            if ('navigate' in client && client.url !== url.href) {
              try {
                await client.navigate(url.href);
              } catch {}
            }
            client.postMessage({ type: 'push:clicked', data });
            return;
          }
        }
      }
      await self.clients.openWindow(url.href);
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'push:ack' && event.data.notificationId) {
    const resolve = pendingPushAcks.get(event.data.notificationId);
    if (resolve) resolve();
  }
});
