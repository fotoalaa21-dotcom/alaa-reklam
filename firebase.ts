import { initializeApp, getApps, getApp } from "firebase/app";
import { 
  getFirestore, 
  initializeFirestore, 
  persistentLocalCache, 
  persistentMultipleTabManager, 
  setLogLevel,
  doc,
  getDocFromServer
} from "firebase/firestore";
import { getAuth, setPersistence, browserLocalPersistence } from "firebase/auth";
import { getStorage } from "firebase/storage";
import { getAnalytics, isSupported } from "firebase/analytics";
import config from './firebase-applet-config.json';

// Silence Firestore verbose/offline warning logs in browser
try {
  setLogLevel('silent');
} catch (_) {}

const metaEnv = (import.meta as any).env || {};

const firebaseConfig = {
  apiKey: metaEnv.VITE_FIREBASE_API_KEY || config.apiKey,
  authDomain: metaEnv.VITE_FIREBASE_AUTH_DOMAIN || config.authDomain,
  projectId: metaEnv.VITE_FIREBASE_PROJECT_ID || config.projectId,
  storageBucket: metaEnv.VITE_FIREBASE_STORAGE_BUCKET || config.storageBucket,
  messagingSenderId: metaEnv.VITE_FIREBASE_MESSAGING_SENDER_ID || config.messagingSenderId,
  appId: metaEnv.VITE_FIREBASE_APP_ID || config.appId,
  measurementId: metaEnv.VITE_GA_MEASUREMENT_ID || metaEnv.VITE_FIREBASE_MEASUREMENT_ID || config.measurementId
};

// Initialize Firebase App
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

console.log("Firebase initialized with project:", firebaseConfig.projectId);

// Helper to get or initialize Firestore safely with custom database ID
function getOrCreateFirestore() {
  const customDbId = config.firestoreDatabaseId || "ai-studio-alaacompany-f0eaaa0b-31d4-4643-9e86-314de25de0ae";
  try {
    return initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager()
      })
    }, customDbId);
  } catch (err) {
    try {
      return getFirestore(app, customDbId);
    } catch (_) {
      return getFirestore(app, customDbId);
    }
  }
}

export const db = getOrCreateFirestore();

// Validate Firestore connection on initial browser boot without interrupting UX
if (typeof window !== 'undefined') {
  getDocFromServer(doc(db, 'test', 'connection')).catch((error) => {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Please check your Firebase configuration.");
    }
  });
}

export const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch(() => {});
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
