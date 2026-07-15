import { initializeApp, getApps, getApp } from "firebase/app";
import { initializeFirestore, doc, getDocFromServer } from "firebase/firestore";
import { getAuth, setPersistence, browserSessionPersistence } from "firebase/auth";
import { getStorage } from "firebase/storage";

// Firebase Configuration provided by user
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyDFoYu8jVW-OpIAV9KkX4od204KZ1vrNyo",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "alaa-reklam.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "alaa-reklam",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "alaa-reklam.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "483590776479",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:483590776479:web:e9a5a6654669368265a4aa",
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "G-TVF2TR5WE6"
};

// Initialize Firebase App
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Export Firebase services with named database support
const dbId = import.meta.env.VITE_FIREBASE_DATABASE_ID || "ai-studio-alaacompany-f0eaaa0b-31d4-4643-9e86-314de25de0ae";
export const db = initializeFirestore(app, {
  databaseId: dbId,
  experimentalForceLongPolling: true
});
export const auth = getAuth(app);
setPersistence(auth, browserSessionPersistence).catch((err) => {
  console.warn("Failed to set Firebase Auth session persistence:", err);
});
export const storage = getStorage(app);

// Critical connection test as mandated by the Firebase skill
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn("Please check your Firebase configuration or network status. Firestore client is operating in offline mode.");
    }
  }
}
testConnection();

export default app;
