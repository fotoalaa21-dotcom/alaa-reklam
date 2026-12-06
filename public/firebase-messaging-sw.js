// Firebase Cloud Messaging Background Service Worker
importScripts('https://www.gstatic.com/firebasejs/9.22.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.22.0/firebase-messaging-compat.js');

// Initialize Firebase App in Service Worker
const firebaseConfig = {
  apiKey: "AIzaSyDFoYu8jVW-OpIAV9KkX4od204KZ1vrNyo",
  authDomain: "alaa-reklam.firebaseapp.com",
  projectId: "alaa-reklam",
  storageBucket: "alaa-reklam.firebasestorage.app",
  messagingSenderId: "483590776479",
  appId: "1:483590776479:web:e9a5a6654669368265a4aa"
};

firebase.initializeApp(firebaseConfig);

let messaging = null;
try {
  messaging = firebase.messaging();
} catch (e) {
  console.warn('[FCM SW] Firebase Messaging not supported in this SW environment:', e);
}

if (messaging) {
  // Handle background messages
  messaging.onBackgroundMessage((payload) => {
    console.log('[FCM SW] Received background push message:', payload);
    const notificationTitle = payload?.notification?.title || payload?.data?.title || 'شركة علاء ريكلام - Alaa Reklam';
    const notificationOptions = {
      body: payload?.notification?.body || payload?.data?.body || 'لديك تحديث جديد بشأن طلبك أو عروضنا المميزة.',
      icon: '/icon.svg',
      badge: '/icon.svg',
      data: payload?.data || {},
      actions: [
        { action: 'open', title: 'عرض التفاصيل' }
      ]
    };

    self.registration.showNotification(notificationTitle, notificationOptions);
  });
}

// Notification click event handler (strictly restricted to same-origin paths)
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = event.notification?.data?.url;
  let urlToOpen = '/';
  if (typeof rawUrl === 'string' && rawUrl.trim() && !rawUrl.trim().startsWith('//')) {
    try {
      const resolved = new URL(rawUrl.trim(), self.location.origin);
      if (resolved.origin === self.location.origin && (resolved.protocol === 'https:' || resolved.protocol === 'http:')) {
        urlToOpen = resolved.pathname + resolved.search + resolved.hash;
      }
    } catch (_) {
      urlToOpen = '/';
    }
  }

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (let i = 0; i < windowClients.length; i++) {
        const client = windowClients[i];
        if (client.url === urlToOpen && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(urlToOpen);
      }
    })
  );
});
