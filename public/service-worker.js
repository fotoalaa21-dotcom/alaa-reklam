const CACHE_NAME = 'alaa-reklam-v2';
const STATIC_CACHE_NAME = 'alaa-static-v2';
const IMAGE_CACHE_NAME = 'alaa-images-v2';

// Essential Static Assets to Cache
const CORE_STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.svg',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css',
  'https://fonts.googleapis.com/css2?family=Cairo:wght@300;400;600;700;800&family=Roboto:wght@300;400;500;700&display=swap'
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
      console.log('[SW] Installing enhanced Service Worker...');
      const cache = await caches.open(STATIC_CACHE_NAME);
      
      // Resilient caching: add assets individually so one failure does not break installation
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
      
      // Immediately activate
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

  // CRITICAL: NEVER intercept Vite dev server, HMR, or AI Studio control plane requests
  if (
    url.pathname.startsWith('/@') ||
    url.pathname.includes('/@vite/') ||
    url.pathname.includes('/@fs/') ||
    url.pathname.includes('__vite_ping') ||
    url.pathname.includes('hot-update') ||
    url.pathname.includes('__aistudio_internal')
  ) {
    return; // Let browser fetch directly from server without SW interference
  }

  // 🔒 NETWORK ONLY (Strictly No SW Caching for Private & Financial Routes/Endpoints)
  const isPrivateNetworkOnly = 
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('checkout') ||
    url.pathname.includes('/profile') ||
    url.pathname.includes('/orders') ||
    url.pathname.includes('/payment') ||
    url.pathname.includes('/admin') ||
    url.hostname.includes('firestore.googleapis.com') ||
    url.hostname.includes('identitytoolkit.googleapis.com') ||
    url.hostname.includes('securetoken.googleapis.com');

  if (isPrivateNetworkOnly) {
    return; // Let browser fetch directly from network with fresh auth headers & no SW caching
  }

  // Strategy A: Critical Images (Unsplash, Placehold.co, Product CDN, Local SVG/PNG/JPG)
  const isImageRequest = 
    request.destination === 'image' ||
    url.pathname.match(/\.(jpg|jpeg|png|gif|webp|svg|ico)$/i) ||
    url.hostname.includes('unsplash.com') ||
    url.hostname.includes('images.unsplash.com') ||
    url.hostname.includes('placehold.co');

  if (isImageRequest) {
    event.respondWith(
      (async () => {
        const imageCache = await caches.open(IMAGE_CACHE_NAME);
        const cachedResponse = await imageCache.match(request);

        // Return from cache immediately if present (Cache First for speed)
        if (cachedResponse) {
          // Revalidate in background to keep fresh (Stale-While-Revalidate)
          fetch(request)
            .then((networkResponse) => {
              if (networkResponse && networkResponse.status === 200) {
                imageCache.put(request, networkResponse.clone());
                trimCache(IMAGE_CACHE_NAME, MAX_CACHED_IMAGES);
              }
            })
            .catch(() => {/* Ignore background network failure */});

          return cachedResponse;
        }

        // Not in cache: fetch from network and save to image cache
        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.status === 200) {
            imageCache.put(request, networkResponse.clone());
            trimCache(IMAGE_CACHE_NAME, MAX_CACHED_IMAGES);
          }
          return networkResponse;
        } catch (err) {
          // Fallback offline SVG placeholder
          return new Response(
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300" style="background:#f8fafc;display:flex;align-items:center;justify-content:center;">
              <rect width="100%" height="100%" fill="#f1f5f9"/>
              <text x="50%" y="45%" dominant-baseline="middle" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="900" fill="#f27a1a" font-size="18">علاء ريكلام</text>
              <text x="50%" y="58%" dominant-baseline="middle" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="600" fill="#64748b" font-size="12">Foto Alâ Matbaa</text>
            </svg>`,
            { headers: { 'Content-Type': 'image/svg+xml' } }
          );
        }
      })()
    );
    return;
  }

  // Strategy B: External Fonts & CDN Styles (Cache First with Stale-While-Revalidate)
  const isCdnAsset = 
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com') ||
    url.hostname.includes('cdnjs.cloudflare.com');

  if (isCdnAsset) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE_NAME);
        const cached = await cache.match(request);
        if (cached) return cached;

        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.status === 200) {
            cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        } catch (err) {
          return cached || new Response('', { status: 408, statusText: 'Offline' });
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
                body { font-family: system-ui, sans-serif; background: #f8fafc; color: #1e293b; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; text-align: center; }
                .card { background: white; border-radius: 24px; padding: 32px; max-width: 420px; box-shadow: 0 10px 25px rgba(0,0,0,0.05); border: 1px solid #e2e8f0; }
                h1 { font-size: 20px; color: #0f172a; margin-top: 16px; font-weight: 800; }
                p { color: #64748b; font-size: 14px; line-height: 1.6; }
                .btn { background: #f27a1a; color: white; border: none; padding: 12px 24px; border-radius: 12px; font-weight: bold; cursor: pointer; margin-top: 16px; }
              </style>
            </head>
            <body>
              <div class="card">
                <div style="font-size: 48px;">📶</div>
                <h1>أنت غير متصل بالإنترنت</h1>
                <p>يرجى التحقق من اتصالك بالإنترنت وإعادة المحاولة لتصفح كامل منتجات وخدمات مطبعة العلاء.</p>
                <button class="btn" onclick="window.location.reload()">إعادة المحاولة 🔄</button>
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

  // Strategy D: Other standard assets (Network First with fallback)
  event.respondWith(
    fetch(request).catch(() => caches.match(request))
  );
});
