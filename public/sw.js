// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
/**
 * Service Worker for Perks Reminder PWA (v4)
 * Caches only offline shell assets and immutable static files.
 * Never intercepts auth, API, RSC payloads, sync pages, or dynamic HTML.
 */

const STATIC_CACHE = 'perks-reminder-static-v4';
const IMAGE_CACHE = 'perks-reminder-images-v4';
const CURRENT_CACHES = new Set([STATIC_CACHE, IMAGE_CACHE]);

const STATIC_ASSETS = [
  '/offline',
  '/favicon.png',
  '/icons/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/manifest.json',
];

const BYPASS_PREFIXES = [
  '/api/',
  '/auth/',
  '/integrations/',
  '/_next/image',
  '/_next/webpack-hmr',
];

const STATIC_PREFIXES = [
  '/images/',
  '/icons/',
  '/favicon',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(STATIC_CACHE).then((cache) =>
        Promise.all(
          STATIC_ASSETS.map((asset) =>
            cache.add(asset).catch(() => {})
          )
        )
      ),
      self.skipWaiting(),
    ])
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      caches.keys().then((cacheNames) =>
        Promise.all(
          cacheNames.map((cacheName) => {
            if (!CURRENT_CACHES.has(cacheName)) {
              return caches.delete(cacheName);
            }
            return Promise.resolve(false);
          })
        )
      ),
      self.clients.claim(),
    ])
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept API, auth, sync handoffs, Next/Image, or Next.js RSC requests.
  if (
    BYPASS_PREFIXES.some((prefix) => url.pathname.startsWith(prefix)) ||
    url.searchParams.has('_rsc')
  ) {
    return;
  }

  // Always load navigations from network; fall back to /offline only when offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(STATIC_CACHE);
        return (await cache.match('/offline')) || Response.error();
      })
    );
    return;
  }

  // Cache static card art, icons, and favicons cleanly with generous capacity.
  if (STATIC_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    event.respondWith(cacheFirstAsset(request, IMAGE_CACHE, 120));
    return;
  }
});

async function cacheFirstAsset(request, cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  const networkResponse = await fetch(request);
  if (networkResponse.ok) {
    const keys = await cache.keys();
    if (keys.length >= maxEntries) {
      await cache.delete(keys[0]);
    }
    cache.put(request, networkResponse.clone()).catch(() => {});
  }
  return networkResponse;
}

self.addEventListener('push', (event) => {
  if (!event.data) return;
  const data = event.data.json();
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/favicon.png',
      badge: '/icons/icon-192.png',
      actions: [
        { action: 'view', title: 'View Benefits' },
        { action: 'dismiss', title: 'Dismiss' },
      ],
      data: data.url,
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'view') {
    event.waitUntil(clients.openWindow(event.notification.data || '/benefits'));
  }
});
