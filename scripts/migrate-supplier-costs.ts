/**
 * One-Time Migration Script: Consolidate Product Supplier Costs
 * ----------------------------------------------------------------------
 * Reads all legacy `/products/{productId}/private_financials/costs` documents
 * and writes them into ONE single consolidated Firestore document:
 *   `/settings/supplierCosts` -> `{ costs: { [safeId]: {...} }, count, migratedAt, updatedAt }`
 *
 * This reduces Admin product supplier-cost loading from ~220 Firestore reads to 1 read!
 *
 * Run once (after daily Firestore quota resets):
 *   npx tsx scripts/migrate-supplier-costs.ts
 */

import fs from 'fs';
import path from 'path';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

async function main() {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    throw new Error('Missing firebase-applet-config.json in project root.');
  }
  const appletConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
  const projectId = appletConfig.projectId || process.env.GOOGLE_CLOUD_PROJECT;
  const databaseId = appletConfig.firestoreDatabaseId || '(default)';

  if (!getApps().length) {
    initializeApp({ projectId });
  }

  const db = databaseId && databaseId !== '(default)'
    ? getFirestore(getApps()[0], databaseId)
    : getFirestore(getApps()[0]);

  console.log(`🚀 Starting one-time supplier costs migration on project [${projectId}] db [${databaseId}]...`);

  const productsSnap = await db.collection('products').select().get();
  console.log(`📦 Found ${productsSnap.size} product documents to inspect.`);

  const consolidatedCosts: Record<string, Record<string, any>> = {};
  let migratedCount = 0;
  let skippedCount = 0;

  const docRefs = productsSnap.docs.map((pDoc) =>
    db.collection('products').doc(pDoc.id).collection('private_financials').doc('costs')
  );

  // Batch read in chunks of 100 using db.getAll(...)
  const chunkSize = 100;
  for (let i = 0; i < docRefs.length; i += chunkSize) {
    const chunkRefs = docRefs.slice(i, i + chunkSize);
    const snapshots = await db.getAll(...chunkRefs);

    for (const snap of snapshots) {
      if (!snap.exists) {
        skippedCount += 1;
        continue;
      }
      const data = snap.data();
      if (!data || Object.keys(data).length === 0) {
        skippedCount += 1;
        continue;
      }
      const productId = snap.ref.parent.parent?.id;
      if (!productId) continue;

      consolidatedCosts[productId] = data;
      migratedCount += 1;
    }
  }

  const nowIso = new Date().toISOString();
  const SAFE_SHARD_TARGET_BYTES = 750 * 1024; // Strictly under 800KB ceiling
  const candidate = {
    costs: consolidatedCosts,
    count: migratedCount,
    sharded: false,
    shardIds: [] as string[],
    shardCount: 1,
    migratedAt: nowIso,
    updatedAt: nowIso,
  };
  const singleDocBytes = Buffer.byteLength(JSON.stringify(candidate), 'utf8');

  if (singleDocBytes <= SAFE_SHARD_TARGET_BYTES) {
    await db.collection('settings').doc('supplierCosts').set(
      {
        ...candidate,
        totalBytes: singleDocBytes,
        maxDocBytes: singleDocBytes,
      },
      { merge: true }
    );
    console.log(`✅ Migration completed successfully!`);
    console.log(`   • Consolidated products with supplier costs: ${migratedCount}`);
    console.log(`   • Products without private cost docs: ${skippedCount}`);
    console.log(`   • Document size: ${singleDocBytes} bytes (${(singleDocBytes / 1024).toFixed(1)} KB)`);
    console.log(`   • Destination document: /settings/supplierCosts (1 single read forever!)`);
  } else {
    const chunks: Array<Record<string, Record<string, any>>> = [{}];
    let currentBytes = 512;
    for (const [prodId, costData] of Object.entries(consolidatedCosts)) {
      const entryBytes = Buffer.byteLength(JSON.stringify({ [prodId]: costData }), 'utf8') + 16;
      if (currentBytes + entryBytes > SAFE_SHARD_TARGET_BYTES && Object.keys(chunks[chunks.length - 1]).length > 0) {
        chunks.push({});
        currentBytes = 512;
      }
      chunks[chunks.length - 1][prodId] = costData;
      currentBytes += entryBytes;
    }

    const extraShardIds: string[] = [];
    let totalBytes = 0;
    let maxDocBytes = 0;
    for (let idx = 1; idx < chunks.length; idx++) {
      const shardId = `supplierCosts_${idx}`;
      extraShardIds.push(shardId);
      const shardPayload = {
        costs: chunks[idx],
        shardIndex: idx,
        count: Object.keys(chunks[idx]).length,
        migratedAt: nowIso,
        updatedAt: nowIso,
      };
      const shardBytes = Buffer.byteLength(JSON.stringify(shardPayload), 'utf8');
      totalBytes += shardBytes;
      if (shardBytes > maxDocBytes) maxDocBytes = shardBytes;
      await db.collection('settings').doc(shardId).set(shardPayload, {
        mergeFields: ['costs', 'shardIndex', 'count', 'migratedAt', 'updatedAt'],
      });
    }

    const primaryPayload = {
      costs: chunks[0],
      count: migratedCount,
      chunkCount: Object.keys(chunks[0]).length,
      sharded: true,
      shardIds: extraShardIds,
      shardCount: chunks.length,
      migratedAt: nowIso,
      updatedAt: nowIso,
    };
    const primaryBytes = Buffer.byteLength(JSON.stringify(primaryPayload), 'utf8');
    totalBytes += primaryBytes;
    if (primaryBytes > maxDocBytes) maxDocBytes = primaryBytes;

    await db.collection('settings').doc('supplierCosts').set(
      { ...primaryPayload, totalBytes, maxDocBytes },
      {
        mergeFields: [
          'costs',
          'count',
          'chunkCount',
          'sharded',
          'shardIds',
          'shardCount',
          'totalBytes',
          'maxDocBytes',
          'migratedAt',
          'updatedAt',
        ],
      }
    );

    console.log(`✅ Sharded migration completed successfully (${chunks.length} docs, max ${maxDocBytes} bytes < 800KB)!`);
    console.log(`   • Consolidated products with supplier costs: ${migratedCount}`);
    console.log(`   • Products without private cost docs: ${skippedCount}`);
    console.log(`   • Total bytes across shards: ${totalBytes} bytes (${(totalBytes / 1024).toFixed(1)} KB)`);
  }
}

main().catch((err) => {
  console.error('❌ Migration failed:', err?.message || err);
  process.exit(1);
});
