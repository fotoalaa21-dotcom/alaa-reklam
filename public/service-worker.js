const CACHE_NAME = 'alaa-reklam-v4';
const STATIC_CACHE_NAME = 'alaa-static-v4';
const IMAGE_CACHE_NAME = 'alaa-images-v4';

// Essential Static Assets to Cache (same-origin only)
const CORE_STATIC_ASSETS = [
  '/manifest.json',
  '/icon.svg'
];

// Max items in image cache to prevent storage bloat
const MAX_CACHED_IMAGES = 120;

async function trimCache(cacheName, maxItems) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length > maxItems) {
      await cache.delete(keys[0]);
      await trimCache(cacheName, maxItems);
    }
  } catch (err) {
    console.warn('[SW] Cache trim error:', err);
  }
}

// 1. Install Event: Resilient Pre-caching
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      console.log('[SW] Installing enhanced Service Worker v4...');
      const cache = await caches.open(STATIC_CACHE_NAME);
      
      await Promise.allSettled(
        CORE_STATIC_ASSETS.map(async (url) => {
          try {
            const response = await fetch(url, { cache: 'no-cache' });
            if (response.ok) {
              await cache.put(url, response);
            }
          } catch (err) {
            console.warn('[SW] Could not pre-cache asset:', url, err);
          }
        })
      );
      
      return self.skipWaiting();
    })()
  );
});

// 2. Activate Event: Clean up outdated caches & claim clients
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const allowedCaches = [STATIC_CACHE_NAME, IMAGE_CACHE_NAME, CACHE_NAME];
      const cacheKeys = await caches.keys();
      
      await Promise.all(
        cacheKeys.map(async (key) => {
          if (!allowedCaches.includes(key)) {
            console.log('[SW] Deleting old cache:', key);
            return caches.delete(key);
          }
        })
      );
      
      return self.clients.claim();
    })()
  );
});

// 3. Fetch Event: Multi-Tier Performance Caching Strategy
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Ignore non-GET requests (POST, PUT, DELETE, etc.)
  if (request.method !== 'GET') {
    return;
  }

  // Bypass chrome extensions or non-http protocols
  if (!url.protocol.startsWith('http')) {
    return;
  }

  // NEVER intercept cross-origin CDN styles, Google Fonts, FontAwesome, or external images
  // Letting the browser handle cross-origin assets directly avoids CSP/CORS/opaque cache issues
  if (url.origin !== self.location.origin) {
    return;
  }

  // CRITICAL: NEVER intercept Vite dev server, ES module source imports, or AI Studio preview requests,
  // while still allowing production hashed build assets (/assets/*.js, /assets/*.css) to reach Strategy D1.
  const isLocalOrPreviewHost =
    url.hostname === 'localhost' ||
    url.hostname === '127.0.0.1' ||
    url.hostname.startsWith('ais-dev-') ||
    url.hostname.startsWith('ais-pre-');
  const isProductionHashedAsset =
    url.pathname.startsWith('/assets/') &&
    /\.(js|css|webp|png|jpg|jpeg|svg|woff2?)(\?|$)/i.test(url.pathname);

  if (
    isLocalOrPreviewHost ||
    (!isProductionHashedAsset && (
      request.destination === 'script' ||
      request.destination === 'worker' ||
      request.destination === 'style' ||
      /\.(tsx?|jsx?|mts|css|json)(\?|$)/i.test(url.pathname)
    )) ||
    url.pathname.startsWith('/@') ||
    url.pathname.includes('/@vite/') ||
    url.pathname.includes('/@fs/') ||
    url.pathname.includes('__vite_ping') ||
    url.pathname.includes('hot-update') ||
    url.pathname.includes('__aistudio_internal') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/components/') ||
    url.pathname.startsWith('/utils/') ||
    url.pathname.startsWith('/hooks/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.searchParams.has('v') ||
    url.searchParams.has('t') ||
    url.searchParams.has('import')
  ) {
    return; // Let browser fetch directly from server without SW interference
  }

  // 🔒 NETWORK ONLY (Strictly No SW Caching for Private & Financial Routes/Endpoints)
  const isPrivateNetworkOnly = 
    Boolean(request.headers.get('authorization')) ||
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('checkout') ||
    url.pathname.includes('/profile') ||
    url.pathname.includes('/orders') ||
    url.pathname.includes('/payment') ||
    url.pathname.includes('/admin');

  if (isPrivateNetworkOnly) {
    return; // Let browser fetch directly from network with fresh auth headers & no SW caching
  }

  // Strategy A: Local Static Images
  const isImageRequest = 
    request.destination === 'image' ||
    url.pathname.match(/\.(jpg|jpeg|png|gif|webp|svg|ico)$/i);

  if (isImageRequest) {
    event.respondWith(
      (async () => {
        const imageCache = await caches.open(IMAGE_CACHE_NAME);
        const cachedResponse = await imageCache.match(request);

        if (cachedResponse) {
          fetch(request)
            .then((networkResponse) => {
              if (networkResponse && networkResponse.status === 200) {
                imageCache.put(request, networkResponse.clone());
                trimCache(IMAGE_CACHE_NAME, MAX_CACHED_IMAGES);
              }
            })
            .catch(() => {});

          return cachedResponse;
        }

        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.status === 200) {
            imageCache.put(request, networkResponse.clone());
            trimCache(IMAGE_CACHE_NAME, MAX_CACHED_IMAGES);
          }
          return networkResponse;
        } catch (err) {
          return new Response(
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300" style="background:#f8fafc;display:flex;align-items:center;justify-content:center;">
              <rect width="100%" height="100%" fill="#f1f5f9"/>
              <text x="50%" y="45%" dominant-baseline="middle" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="900" fill="#f97316" font-size="18">علاء ريكلام</text>
              <text x="50%" y="58%" dominant-baseline="middle" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="600" fill="#64748b" font-size="12">Foto Alâ Matbaa</text>
            </svg>`,
            { headers: { 'Content-Type': 'image/svg+xml' } }
          );
        }
      })()
    );
    return;
  }

  // Strategy C: HTML Navigation & App Shell (Network First with Cache Fallback)
  if (request.mode === 'navigate' || (request.headers.get('accept') && request.headers.get('accept').includes('text/html'))) {
    event.respondWith(
      (async () => {
        try {
          // Try network first to always get the latest build
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.status === 200) {
            const cache = await caches.open(STATIC_CACHE_NAME);
            cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        } catch (err) {
          // If offline or network dropped, serve cached shell
          const cached = await caches.match(request) || await caches.match('/') || await caches.match('/index.html');
          if (cached) return cached;

          return new Response(
            `<!DOCTYPE html>
            <html lang="ar" dir="rtl">
            <head>
              <meta charset="UTF-8">
              <meta name="viewport" content="width=device-width, initial-scale=1.0">
              <title>وضع عدم الاتصال | علاء ريكلام</title>
              <style>
                body { font-family: system-ui, sans-serif; background: #f8fafc; color: #18181b; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; text-align: center; }
                .card { background: white; border-radius: 24px; padding: 32px; max-width: 420px; box-shadow: 0 10px 25px rgba(0,0,0,0.05); border: 1px solid #e2e8f0; }
                h1 { font-size: 20px; color: #18181b; margin-top: 16px; font-weight: 800; }
                p { color: #64748b; font-size: 14px; line-height: 1.6; }
                .btn { background: #f97316; color: white; border: none; padding: 12px 24px; border-radius: 12px; font-weight: bold; cursor: pointer; margin-top: 16px; }
              </style>
            </head>
            <body>
              <div class="card">
                <div style="font-size: 48px;">📶</div>
                <h1>أنت غير متصل بالإنترنت</h1>
                <p>يرجى التحقق من اتصالك بالإنترنت وإعادة المحاولة لتصفح كامل منتجات وخدمات مطبعة العلاء.</p>
                <a href="" class="btn" style="display:inline-block;text-decoration:none;">إعادة المحاولة 🔄</a>
              </div>
            </body>
            </html>`,
            { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        }
      })()
    );
    return;
  }

  // Strategy D1: Immutable Hashed Build Assets (/assets/*.js, /assets/*.css, /assets/*.webp) — Cache-First
  if (url.origin === self.location.origin && url.pathname.startsWith('/assets/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE_NAME);
        const cached = await cache.match(request);
        if (cached) return cached;
        const networkResponse = await fetch(request);
        if (networkResponse && networkResponse.status === 200) {
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      })()
    );
    return;
  }

  // Strategy D2: Other standard assets (Network First with fallback)
  event.respondWith(
    fetch(request).catch(() => caches.match(request))
  );
});
