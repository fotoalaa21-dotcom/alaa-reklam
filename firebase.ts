import { initializeApp, getApps, getApp } from "firebase/app";
import { 
  getFirestore, 
  initializeFirestore, 
  persistentLocalCache, 
  persistentMultipleTabManager, 
  setLogLevel 
} from "firebase/firestore";
import { getAuth, setPersistence, browserSessionPersistence } from "firebase/auth";
import { getStorage } from "firebase/storage";

// Silence Firestore verbose/offline warning logs in browser
try {
  setLogLevel('silent');
} catch (_) {}

const metaEnv = (import.meta as any).env || {};

const firebaseApiKey = metaEnv.VITE_FIREBASE_API_KEY;
if (!firebaseApiKey) {
  console.warn("VITE_FIREBASE_API_KEY is missing from environment variables!");
}

// Firebase Configuration provided by user
const firebaseConfig = {
  apiKey: firebaseApiKey || "",
  authDomain: metaEnv.VITE_FIREBASE_AUTH_DOMAIN || "alaa-reklam.firebaseapp.com",
  projectId: metaEnv.VITE_FIREBASE_PROJECT_ID || "alaa-reklam",
  storageBucket: metaEnv.VITE_FIREBASE_STORAGE_BUCKET || "alaa-reklam.firebasestorage.app",
  messagingSenderId: metaEnv.VITE_FIREBASE_MESSAGING_SENDER_ID || "483590776479",
  appId: metaEnv.VITE_FIREBASE_APP_ID || "1:483590776479:web:e9a5a6654669368265a4aa",
  measurementId: metaEnv.VITE_GA_MEASUREMENT_ID || metaEnv.VITE_FIREBASE_MEASUREMENT_ID || ""
};

// Initialize Firebase App
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Helper to get or initialize Firestore safely
function getOrCreateFirestore() {
  const customDbId = metaEnv.VITE_FIREBASE_DATABASE_ID;
  try {
    if (customDbId) {
      return initializeFirestore(app, {
        experimentalAutoDetectLongPolling: true,
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager()
        })
      }, customDbId);
    } else {
      return initializeFirestore(app, {
        experimentalAutoDetectLongPolling: true,
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager()
        })
      });
    }
  } catch (err) {
    try {
      return customDbId ? getFirestore(app, customDbId) : getFirestore(app);
    } catch (_) {
      return getFirestore(app);
    }
  }
}

export const db = getOrCreateFirestore();

export const auth = getAuth(app);
setPersistence(auth, browserSessionPersistence).catch(() => {});
export const storage = getStorage(app);

export default app;
