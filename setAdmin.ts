import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

// Initialize Firebase Admin SDK
if (getApps().length === 0) {
  initializeApp({
    projectId: process.env.VITE_FIREBASE_PROJECT_ID || 'alaa-reklam'
  });
}

const auth = getAuth();
const TARGET_EMAIL = process.argv[2] || 'fotoalaa21@gmail.com';

async function grantAdminClaim() {
  try {
    console.log(`🔍 Looking up user in Firebase Auth with email: ${TARGET_EMAIL}...`);
    const user = await auth.getUserByEmail(TARGET_EMAIL);
    
    await auth.setCustomUserClaims(user.uid, { admin: true });
    
    console.log(`\n✅ SUCCESS! Granted { admin: true } custom claim to user.`);
    console.log(`   Email: ${user.email}`);
    console.log(`   UID:   ${user.uid}`);
    console.log(`\n💡 Important: The user must sign out and sign back in (or refresh their ID token) for the new claims to take effect in the app and security rules.`);
  } catch (error: any) {
    console.error(`\n❌ ERROR setting admin claim:`, error.message || error);
    if (error.code === 'auth/user-not-found') {
      console.error(`Please ensure the user with email '${TARGET_EMAIL}' has registered/created an account in Firebase Auth first.`);
    }
  }
}

grantAdminClaim();
