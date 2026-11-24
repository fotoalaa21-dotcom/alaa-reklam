/**
 * 🔄 سكربت ترحيل بيانات userId في الرسائل والشكاوى القديمة
 * Adds missing userId field to legacy support_messages and complaints docs
 * Run via: npx tsx scripts/migrate-userid.ts
 */

import path from 'path';
import fs from 'fs';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

let adminProjectId = process.env.VITE_FIREBASE_PROJECT_ID || 'alaa-reklam';
let adminDatabaseId: string | undefined = undefined;

try {
  const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    if (config.projectId) adminProjectId = config.projectId;
    if (config.firestoreDatabaseId) adminDatabaseId = config.firestoreDatabaseId;
  }
} catch (e) {
  console.warn('⚠️ Could not load database configuration:', e);
}

if (getApps().length === 0) {
  initializeApp({
    projectId: adminProjectId
  });
}

const db = adminDatabaseId ? getFirestore(getApps()[0], adminDatabaseId) : getFirestore();
db.settings({ ignoreUndefinedProperties: true });

async function migrateSupportMessages(): Promise<number> {
  console.log('🔄 Checking support_messages collection...');
  const snapshot = await db.collection('support_messages').get();
  let updatedCount = 0;

  for (const docSnap of snapshot.docs) {
    const data = docSnap.data();
    if (!data.userId) {
      let resolvedUserId = '';
      if (data.senderId && data.senderId !== 'admin') {
        resolvedUserId = data.senderId;
      } else if (data.recipientId && data.recipientId !== 'admin') {
        resolvedUserId = data.recipientId;
      } else {
        resolvedUserId = data.senderId || 'unknown_user';
      }

      await docSnap.ref.update({
        userId: resolvedUserId,
        migratedAt: new Date().toISOString()
      });
      updatedCount++;
    }
  }

  console.log(`✅ Migrated ${updatedCount} support_messages documents with userId.`);
  return updatedCount;
}

async function migrateComplaints(): Promise<number> {
  console.log('🔄 Checking complaints collection...');
  const snapshot = await db.collection('complaints').get();
  let updatedCount = 0;

  for (const docSnap of snapshot.docs) {
    const data = docSnap.data();
    if (!data.userId) {
      let resolvedUserId = '';

      if (data.customerEmail) {
        const userQuery = await db.collection('users')
          .where('email', '==', data.customerEmail.toLowerCase())
          .limit(1)
          .get();
        if (!userQuery.empty) {
          resolvedUserId = userQuery.docs[0].id;
        }
      }

      if (!resolvedUserId && data.orderId) {
        const orderSnap = await db.collection('orders').doc(data.orderId).get();
        if (orderSnap.exists && orderSnap.data()?.userId) {
          resolvedUserId = orderSnap.data()!.userId;
        }
      }

      if (!resolvedUserId) {
        resolvedUserId = data.customerEmail ? `legacy_${data.customerEmail}` : docSnap.id;
      }

      await docSnap.ref.update({
        userId: resolvedUserId,
        migratedAt: new Date().toISOString()
      });
      updatedCount++;
    }
  }

  console.log(`✅ Migrated ${updatedCount} complaints documents with userId.`);
  return updatedCount;
}

async function main() {
  console.log('🚀 Starting userId migration for legacy Firestore collections...');
  try {
    const suppCount = await migrateSupportMessages();
    const cmpCount = await migrateComplaints();
    console.log(`🎉 Migration successfully finished. Total updated: ${suppCount + cmpCount}`);
  } catch (err) {
    console.error('❌ Migration failed:', err);
    process.exit(1);
  }
}

if (process.argv[1] && process.argv[1].endsWith('migrate-userid.ts')) {
  main();
}
