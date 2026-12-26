/* Aura mobile shell — service worker.
   Caches the app shell so the till opens instantly and survives a dropped line.
   Never touches Supabase or any other cross-origin API: sales and data stay live. */

/* The deploy step swaps CDTmYsKG for the build id in build.txt, so every deploy
   gets a fresh cache name and a phone picks up the new shell on its next load. */
var VERSION = 'aura-shell-CDTmYsKG';
var BASE = '/aura-staging';
/* Empty on purpose: the fixes live in source now, so no chunk needs rewriting after a build.
   Kept so a future deploy-time patch has a list to add to. */
var PATCHED = [];

var SHELL = [
  BASE + '/',
  BASE + '/index.html',
  BASE + '/manifest.webmanifest',
  BASE + '/pwa.css',
  BASE + '/pwa.js',
  BASE + '/icon-192.png',
  BASE + '/icon-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(VERSION).then(function (cache) {
      return Promise.all(SHELL.map(function (url) {
        return cache.add(new Request(url, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) {
        return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('message', function (event) {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

function isAsset(path) {
  return path.indexOf(BASE + '/assets/') === 0 || /\.(js|css|png|jpg|jpeg|svg|webp|woff2?|ttf)$/.test(path);
}

function isFont(host) {
  return host === 'fonts.googleapis.com' || host === 'fonts.gstatic.com';
}

/* Fresh copy when the line is up; the cached copy if it is down or slow.
   navFallback is the app shell, and it is only ever used for page loads —
   never for a data or text request, or the app would get HTML where it expects data. */
function networkFirst(request, navFallback) {
  return caches.match(request).then(function (cached) {
    var network = fetch(request).then(function (res) {
      if (res && res.ok && res.type === 'basic') {
        var copy = res.clone();
        caches.open(VERSION).then(function (c) { c.put(request, copy); });
      }
      return res;
    }).catch(function () {
      if (cached) return cached;
      if (navFallback) {
        return caches.match(navFallback).then(function (shell) {
          return shell || new Response('', { status: 504, statusText: 'offline' });
        });
      }
      return new Response('', { status: 504, statusText: 'offline' });
    });

    if (!cached) return network;

    var timer;
    var slow = new Promise(function (resolve) {
      timer = setTimeout(function () { resolve(cached); }, 4000);
    });
    return Promise.race([network, slow]).then(function (res) {
      clearTimeout(timer);
      return res;
    });
  });
}

/* my own shell files change with a deploy: skip the browser's HTTP cache for them
   so a new build lands on the next load instead of waiting out the 10 minute max-age */
function isShellFile(path) {
  if (PATCHED.indexOf(path) >= 0) return true;
  return path === BASE + '/pwa.js' || path === BASE + '/pwa.css' ||
    path === BASE + '/manifest.webmanifest' || path === BASE + '/build.txt' ||
    path === BASE + '/' || path === BASE + '/index.html';
}

/* serve from cache at once, refresh in the background */
function staleWhileRevalidate(request) {
  return caches.match(request).then(function (hit) {
    var network = fetch(request).then(function (res) {
      if (res && (res.ok || res.type === 'opaque')) {
        var copy = res.clone();
        caches.open(VERSION).then(function (c) { c.put(request, copy); });
      }
      return res;
    }).catch(function () { return hit; });
    return hit || network;
  });
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;

  var url;
  try { url = new URL(request.url); } catch (e) { return; }

  if (isFont(url.hostname)) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf(BASE + '/') !== 0) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, BASE + '/index.html'));
    return;
  }
  if (isShellFile(url.pathname)) {
    event.respondWith(networkFirst(new Request(request.url, { cache: 'reload', mode: 'same-origin', credentials: 'same-origin' })));
    return;
  }
  if (isAsset(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }
  event.respondWith(networkFirst(request));
});
