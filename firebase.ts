import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  setLogLevel,
  doc,
  getDocFromServer
} from "firebase/firestore";
import {
  getAuth,
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  inMemoryPersistence,
  browserPopupRedirectResolver,
} from "firebase/auth";
import { getStorage } from "firebase/storage";
import { getAnalytics, isSupported } from "firebase/analytics";
import config from './firebase-applet-config.json';
import { installLocalStorageQuotaGuard } from './utils/storageSafety';

// Proactively clear stale firestore_* / bloated keys and install QuotaExceededError protection
// BEFORE Firebase SDK initializes, preventing Firestore 12.x `INTERNAL ASSERTION FAILED (ID: b815)`.
installLocalStorageQuotaGuard();

// Silence Firestore verbose/offline warning logs in browser
try {
  setLogLevel('silent');
} catch (_) {}

const metaEnv = (import.meta as any).env || {};

// Always use provisioned firebase-applet-config.json so misconfigured/shifted
// VITE_FIREBASE_* env vars cannot corrupt appId, storageBucket, or messagingSenderId.
const firebaseConfig = {
  apiKey: config.apiKey,
  authDomain: config.authDomain,
  projectId: config.projectId,
  storageBucket: config.storageBucket,
  messagingSenderId: config.messagingSenderId,
  appId: config.appId,
  measurementId: config.measurementId
};

// Initialize Firebase App
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Initialize Firestore using in-memory local cache (memoryLocalCache) so Firestore never writes
// heavy multi-tab lease keys (`firestore_clients_*`) into localStorage or crashes on QuotaExceededError.
const customDbId = (config as { firestoreDatabaseId?: string }).firestoreDatabaseId || "ai-studio-alaacompany-f0eaaa0b-31d4-4643-9e86-314de25de0ae";
function getOrCreateFirestore() {
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        localCache: memoryLocalCache(),
      },
      customDbId
    );
  } catch (_) {
    try {
      return initializeFirestore(
        app,
        {
          experimentalAutoDetectLongPolling: true,
        },
        customDbId
      );
    } catch {
      return getFirestore(app, customDbId);
    }
  }
}

export const db = getOrCreateFirestore();

// Validate Firestore connection once per browser session on initial boot (zero doc reads)
async function testConnection() {
  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('alaa_fb_conn_checked_v1') === '1') {
      return;
    }
  } catch (_) {}

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
      try {
        if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('alaa_fb_conn_checked_v1', '1');
      } catch (_) {}
      return;
    } catch (error) {
      if (error instanceof Error && error.message.includes('the client is offline')) {
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 2500));
          continue;
        }
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          console.warn("Firestore connection still warming up; falling back to live listeners.");
        }
        return;
      }
      // Server responded (e.g. permission-denied on non-existent probe path) => online
      try {
        if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('alaa_fb_conn_checked_v1', '1');
      } catch (_) {}
      return;
    }
  }
}

if (typeof window !== 'undefined') {
  window.setTimeout(() => {
    void testConnection();
  }, 800);
}

// Initialize Firebase Auth with IndexedDB-first persistence and graceful in-memory fallback
// (avoids auth/internal-error when localStorage quota is full or blocked in embedded previews)
function getOrCreateAuth() {
  try {
    return initializeAuth(app, {
      popupRedirectResolver: browserPopupRedirectResolver,
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence,
      ],
    });
  } catch (_) {
    return getAuth(app);
  }
}

export const auth = getOrCreateAuth();
export const storage = getStorage(app);

// Analytics is managed via Google Tag (gtag.js) in App.tsx to ensure reliable, zero-error telemetry.
// Firebase SDK Analytics is only initialized if explicitly supported and requested without throwing.
export let analytics: any = null;
if (typeof window !== 'undefined') {
  try {
    isSupported().then((supported) => {
      if (supported && metaEnv.VITE_ENABLE_FIREBASE_ANALYTICS === 'true') {
        try {
          analytics = getAnalytics(app);
        } catch (err) {
          console.warn("[Firebase Analytics] Skipped initialization:", err);
        }
      }
    }).catch(() => {});
  } catch (_) {}
}

export default app;
