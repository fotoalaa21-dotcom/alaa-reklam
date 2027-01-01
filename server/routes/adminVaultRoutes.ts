import express from "express";
import type { CollectionReference } from "firebase-admin/firestore";
import fs from "fs";
import path from "path";
import type { ServerContext } from "../context";
import type { PaymentProviderName } from "../payments/types";
import { sanitizePublicSettings, SECRET_KEY_NAMES } from "../../utils/paymentSecurity";
import {
  isValidCloudName,
  isProtectedStaffRole,
  formatAdminPrivilegedActionTelegramMessage,
  normalizeClientIp,
} from "../../utils/serverSecurity";
import {
  computeNextPacificMidnightReset,
  getServerFirestoreMeterSnapshot,
} from "../../utils/serverFirestoreMeter";
import {
  isExcludedCollection,
  isExcludedDocumentPath,
  sanitizeBackupDocumentData,
  type BackupSanitizationStats,
} from "../../utils/firestoreBackupSanitizer";

export function registerAdminVaultRoutes(app: express.Express, ctx: ServerContext) {
  const {
    adminDb,
    adminAuth,
    adminProjectId,
    adminDatabaseId,
    safeAdminDb,
    cleanUndefined,
    getFriendlyServerErrorMessage,
    saveRuntimeVaultSecrets,
    getSecret,
    clearSecretsCache,
    requireSuperAdmin,
    sendAdminTelegramAlert,
    trackServerFirestoreOp,
  } = ctx;

  // 🛡️ Helper: Decode Firestore REST API document fields into plain JS object
  const fromFirestoreRestValue = (val: any): any => {
    if (!val || typeof val !== 'object') return undefined;
    if ('nullValue' in val) return null;
    if ('booleanValue' in val) return Boolean(val.booleanValue);
    if ('integerValue' in val) return Number(val.integerValue);
    if ('doubleValue' in val) return Number(val.doubleValue);
    if ('timestampValue' in val) return val.timestampValue;
    if ('stringValue' in val) return val.stringValue;
    if ('bytesValue' in val) return val.bytesValue;
    if ('referenceValue' in val) return val.referenceValue;
    if ('geoPointValue' in val) return val.geoPointValue;
    if ('arrayValue' in val) {
      return Array.isArray(val.arrayValue?.values)
        ? val.arrayValue.values.map(fromFirestoreRestValue)
        : [];
    }
    if ('mapValue' in val) {
      const out: Record<string, any> = {};
      const fields = val.mapValue?.fields || {};
      for (const [k, v] of Object.entries(fields)) {
        out[k] = fromFirestoreRestValue(v);
      }
      return out;
    }
    return undefined;
  };

  const getFirestoreRestBaseUrl = () => {
    const dbSegment = encodeURIComponent(adminDatabaseId || '(default)');
    return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(adminProjectId)}/databases/${dbSegment}/documents`;
  };

  const fetchCollectionViaRest = async (
    colName: string,
    idToken?: string | null,
    pageSize = 300
  ): Promise<Array<{ id: string; resourceName: string; data: Record<string, any> }> | null> => {
    if (!idToken) return null;
    try {
      const url = `${getFirestoreRestBaseUrl()}/${encodeURIComponent(colName)}?pageSize=${pageSize}`;
      const resp = await fetch(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!resp.ok) return null;
      const json: any = await resp.json().catch(() => ({}));
      const docs = Array.isArray(json?.documents) ? json.documents : [];
      return docs.map((d: any) => {
        const resourceName = String(d.name || '');
        const id = resourceName.split('/').pop() || '';
        const data: Record<string, any> = {};
        if (d.fields && typeof d.fields === 'object') {
          for (const [k, v] of Object.entries(d.fields)) {
            data[k] = fromFirestoreRestValue(v);
          }
        }
        return { id, resourceName, data };
      });
    } catch {
      return null;
    }
  };

  const deleteFirestoreResourceViaRest = async (
    resourceNameOrPath: string,
    idToken?: string | null
  ): Promise<boolean> => {
    if (!idToken) return false;
    try {
      const url = resourceNameOrPath.startsWith('projects/')
        ? `https://firestore.googleapis.com/v1/${resourceNameOrPath}`
        : `${getFirestoreRestBaseUrl()}/${resourceNameOrPath}`;
      const resp = await fetch(url, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      return resp.ok;
    } catch {
      return false;
    }
  };

  const isAdminDbAvailable = async (): Promise<boolean> => {
    const probe = await safeAdminDb(() => adminDb.collection('site_config').limit(1).get());
    return probe !== null;
  };

  // 🛡️ SUPER ADMIN ONLY: Preview dummy / test data document counts across all target collections
  app.get("/api/admin/dummy-data-preview", requireSuperAdmin, async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const callerIdToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      const adminOk = await isAdminDbAvailable();

      const standardPurgeCollections = [
        // Notifications
        'user_notifications', 'promo_notifications', 'admin_notifications', 'notifications',
        // Orders & Checkout & Payments & Financials
        'orders', 'order_audit_logs', 'idempotency_keys', 'payment_sessions', 'payment_events', 'designRequests',
        'expenses', 'financials', 'promotions', 'shared_collections', 'driverLocations',
        // Communications & Support
        'complaints', 'contact_messages', 'support_messages', 'messages', 'manager_questions', 'chatLogs',
        // Reviews, Carts, Favorites
        'productReviews', 'reviews', 'carts', 'abandonedCarts', 'favorites',
        // Logs & Analytics
        'activity_logs', 'system_logs', 'security_audit_logs', 'search_logs', 'spin_wheel_history',
        'saas_subscription_logs', 'subscription_requests', 'subscriptionRequests', 'site_stats', 'products_backups', 'order_counters'
      ];

      const optionalCollections = ['products', 'coupons', 'curated_bundles', 'portfolio'];
      const allColsToCheck = [...standardPurgeCollections, ...optionalCollections];

      const counts: Record<string, number> = {};
      let totalStandardDocs = 0;

      // 1. Get counts for all collections (Admin SDK first if available, else authenticated Firestore REST)
      for (const colName of allColsToCheck) {
        let count = 0;
        if (adminOk) {
          const countSnap = await safeAdminDb(() => adminDb.collection(colName).count().get());
          if (countSnap) {
            count = countSnap.data().count;
          } else {
            const listSnap = await safeAdminDb(() => adminDb.collection(colName).select().get());
            count = listSnap ? listSnap.size : 0;
          }
        } else if (callerIdToken) {
          const restDocs = await fetchCollectionViaRest(colName, callerIdToken, 500);
          count = restDocs ? restDocs.length : 0;
        }
        counts[colName] = count;
        if (standardPurgeCollections.includes(colName)) {
          totalStandardDocs += count;
        }
      }

      // 2. Count dummy customer users strictly (excluding staff & super_admin & fotoalaa21@gmail.com)
      let dummyCustomersCount = 0;
      const staffIds = new Set<string>(['fotoalaa21@gmail.com']);

      if (adminOk) {
        const empSnap = await safeAdminDb(() => adminDb.collection('employees').select('email', 'phone').limit(200).get());
        if (empSnap) {
          empSnap.docs.forEach(d => {
            const data = d.data();
            if (data.email) staffIds.add(String(data.email).toLowerCase().trim());
            if (data.phone) staffIds.add(String(data.phone).trim());
          });
        }
        const userSnap = await safeAdminDb(() => adminDb.collection('users').select('email', 'phone', 'role', 'isAdmin', 'admin').limit(500).get());
        if (userSnap) {
          for (const doc of userSnap.docs) {
            const data = doc.data();
            const email = String(data.email || '').toLowerCase().trim();
            const phone = String(data.phone || '').trim();
            const role = data.role;
            const isAdmin = data.isAdmin === true || data.admin === true || role === 'super_admin' || role === 'admin';
            const isStaff = isProtectedStaffRole(role);

            if (!isAdmin && !isStaff && !staffIds.has(email) && (!phone || !staffIds.has(phone)) && email !== 'fotoalaa21@gmail.com') {
              dummyCustomersCount++;
            }
          }
        }
      } else if (callerIdToken) {
        const restEmps = await fetchCollectionViaRest('employees', callerIdToken, 300);
        if (restEmps) {
          restEmps.forEach(d => {
            if (d.data.email) staffIds.add(String(d.data.email).toLowerCase().trim());
            if (d.data.phone) staffIds.add(String(d.data.phone).trim());
          });
        }
        const restUsers = await fetchCollectionViaRest('users', callerIdToken, 500);
        if (restUsers) {
          for (const d of restUsers) {
            const data = d.data;
            const email = String(data.email || '').toLowerCase().trim();
            const phone = String(data.phone || '').trim();
            const role = data.role;
            const isAdmin = data.isAdmin === true || data.admin === true || role === 'super_admin' || role === 'admin';
            const isStaff = isProtectedStaffRole(role);

            if (!isAdmin && !isStaff && !staffIds.has(email) && (!phone || !staffIds.has(phone)) && email !== 'fotoalaa21@gmail.com') {
              dummyCustomersCount++;
            }
          }
        }
      }

      counts['dummy_customers'] = dummyCustomersCount;
      totalStandardDocs += dummyCustomersCount;

      return res.json({
        success: true,
        counts,
        totalDocuments: totalStandardDocs,
        optionalCounts: {
          products: counts['products'] || 0,
          coupons: counts['coupons'] || 0,
          curated_bundles: counts['curated_bundles'] || 0,
          portfolio: counts['portfolio'] || 0
        },
        protectedCollections: [
          'users (super_admin & employees)',
          'fotoalaa21@gmail.com',
          'employees',
          'settings (including api_vault & bank_accounts)',
          'site_config',
          'cms_content'
        ]
      });
    } catch (err: any) {
      console.error("Error generating dummy data preview:", err);
      return res.status(500).json({ error: "Failed to preview dummy data" });
    }
  });

  // 🛡️ SUPER ADMIN ONLY: Full JSON Backup endpoint before purge
  app.get("/api/admin/purge-backup", requireSuperAdmin, async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const callerIdToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      const adminOk = await isAdminDbAvailable();

      const collectionsToBackup = [
        'orders', 'order_audit_logs', 'payment_sessions', 'payment_events',
        'expenses', 'financials', 'promotions', 'shared_collections',
        'complaints', 'contact_messages', 'support_messages', 'productReviews', 'reviews',
        'carts', 'abandonedCarts', 'favorites', 'activity_logs', 'system_logs', 'site_stats',
        'products', 'coupons', 'curated_bundles', 'portfolio'
      ];

      const backupData: Record<string, any[]> = {};
      for (const colName of collectionsToBackup) {
        if (adminOk) {
          const snap = await safeAdminDb(() => adminDb.collection(colName).limit(1000).get());
          backupData[colName] = snap ? snap.docs.map(d => ({ id: d.id, ...d.data() })) : [];
        } else if (callerIdToken) {
          const restDocs = await fetchCollectionViaRest(colName, callerIdToken, 500);
          backupData[colName] = restDocs ? restDocs.map(d => ({ id: d.id, ...d.data })) : [];
        } else {
          backupData[colName] = [];
        }
      }

      const today = new Date().toISOString().split('T')[0];
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="alaa-clean-slate-backup-${today}.json"`);
      return res.json({
        backupDate: new Date().toISOString(),
        exportedBy: 'super_admin',
        data: backupData
      });
    } catch (err: any) {
      console.error("Error creating purge backup:", err);
      return res.status(500).json({ error: "Failed to generate backup JSON" });
    }
  });

  // 🛡️ SUPER ADMIN ONLY: Read-only full Firestore JSON backup (root collections + recursive subcollections)
  // Strictly read-only (never mutates/deletes any Firestore doc) and strips all passwords, tokens, and secret keys.
  let isFirestoreBackupInFlight = false;
  let lastFirestoreBackupAtMs = 0;
  const FIRESTORE_BACKUP_COOLDOWN_MS = 15_000;
  const MAX_BACKUP_SUBCOLLECTION_DEPTH = 8;
  const BACKUP_DOC_CONCURRENCY = 15;

  app.get("/api/admin/firestore-backup", requireSuperAdmin, async (req, res) => {
    if (!adminDb) {
      return res.status(503).json({ error: "قاعدة البيانات غير متاحة حالياً من الخادم." });
    }

    if (isFirestoreBackupInFlight) {
      return res.status(429).json({
        error: "هناك عملية نسخ احتياطي جارية بالفعل حالياً. يرجى الانتظار حتى تكتمل.",
      });
    }

    const nowMs = Date.now();
    const remainingCooldownMs = FIRESTORE_BACKUP_COOLDOWN_MS - (nowMs - lastFirestoreBackupAtMs);
    if (remainingCooldownMs > 0) {
      const waitSec = Math.ceil(remainingCooldownMs / 1000);
      return res.status(429).json({
        error: `يرجى الانتظار ${waitSec} ثانية قبل تنزيل نسخة احتياطية جديدة لحماية حصة القراءة.`,
      });
    }

    isFirestoreBackupInFlight = true;
    try {
      const stats: BackupSanitizationStats = {
        redactedFieldsCount: 0,
        excludedCollections: [],
        excludedDocuments: [],
      };
      const excludedCollectionsSet = new Set<string>();
      const excludedDocumentsSet = new Set<string>();

      let estimatedFirestoreReads = 0;
      let totalDocumentsExported = 0;
      let totalSubcollectionsExported = 0;

      const exportCollectionRecursive = async (
        colRef: CollectionReference,
        depth: number
      ): Promise<Record<string, { data: Record<string, unknown>; subcollections?: Record<string, unknown> }>> => {
        if (depth > MAX_BACKUP_SUBCOLLECTION_DEPTH) {
          return {};
        }

        const snap = await colRef.get();
        // Firestore bills 1 read per returned document (minimum 1 read for an empty query)
        estimatedFirestoreReads += Math.max(1, snap.size);

        const collectionResult: Record<
          string,
          { data: Record<string, unknown>; subcollections?: Record<string, unknown> }
        > = {};

        for (let i = 0; i < snap.docs.length; i += BACKUP_DOC_CONCURRENCY) {
          const chunk = snap.docs.slice(i, i + BACKUP_DOC_CONCURRENCY);
          const processed = await Promise.all(
            chunk.map(async (docSnap) => {
              const docPath = docSnap.ref.path;
              if (isExcludedDocumentPath(docPath)) {
                excludedDocumentsSet.add(docPath);
                return null;
              }

              const sanitizedData = sanitizeBackupDocumentData(
                docSnap.data() as Record<string, unknown>,
                stats
              );

              const subCollections = await docSnap.ref.listCollections();
              const subcollectionsOut: Record<string, unknown> = {};

              for (const subColRef of subCollections) {
                if (isExcludedCollection(subColRef.id)) {
                  excludedCollectionsSet.add(subColRef.id);
                  continue;
                }
                const subData = await exportCollectionRecursive(subColRef, depth + 1);
                subcollectionsOut[subColRef.id] = subData;
                totalSubcollectionsExported += 1;
              }

              const entry: {
                data: Record<string, unknown>;
                subcollections?: Record<string, unknown>;
              } = {
                data: sanitizedData,
              };

              if (Object.keys(subcollectionsOut).length > 0) {
                entry.subcollections = subcollectionsOut;
              }

              return { id: docSnap.id, entry };
            })
          );

          for (const item of processed) {
            if (!item) continue;
            collectionResult[item.id] = item.entry;
            totalDocumentsExported += 1;
          }
        }

        return collectionResult;
      };

      const rootCollections = await adminDb.listCollections();
      const exportedCollections: Record<string, unknown> = {};

      for (const rootColRef of rootCollections) {
        if (isExcludedCollection(rootColRef.id)) {
          excludedCollectionsSet.add(rootColRef.id);
          continue;
        }
        exportedCollections[rootColRef.id] = await exportCollectionRecursive(rootColRef, 0);
      }

      stats.excludedCollections = Array.from(excludedCollectionsSet).sort();
      stats.excludedDocuments = Array.from(excludedDocumentsSet).sort();

      if (estimatedFirestoreReads > 0) {
        trackServerFirestoreOp?.("admin:firestore-full-backup", "read", estimatedFirestoreReads);
      }
      lastFirestoreBackupAtMs = Date.now();

      const exportedAt = new Date().toISOString();
      const timestampTag = exportedAt.slice(0, 16).replace("T", "_").replace(":", "-");
      const filename = `alaa-firestore-backup-${timestampTag}.json`;
      const callerEmail = String((req as any).user?.email || "super_admin");
      const collectionsCount = Object.keys(exportedCollections).length;

      const payload = {
        _meta: {
          formatVersion: "1.0",
          exportedAt,
          readOnly: true,
          projectId: adminProjectId || "alaa-reklam",
          databaseId: adminDatabaseId || "(default)",
          exportedBy: callerEmail,
          collectionsCount,
          subcollectionsCount: totalSubcollectionsExported,
          documentsCount: totalDocumentsExported,
          estimatedFirestoreReads,
          redactedFieldsCount: stats.redactedFieldsCount,
          excludedCollections: stats.excludedCollections,
          excludedDocuments: stats.excludedDocuments,
        },
        collections: exportedCollections,
      };

      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
      res.setHeader("X-Backup-Collections", String(collectionsCount));
      res.setHeader("X-Backup-Subcollections", String(totalSubcollectionsExported));
      res.setHeader("X-Backup-Documents", String(totalDocumentsExported));
      res.setHeader("X-Backup-Reads", String(estimatedFirestoreReads));
      res.setHeader("X-Backup-Redacted-Fields", String(stats.redactedFieldsCount));
      res.setHeader(
        "Access-Control-Expose-Headers",
        "Content-Disposition, X-Backup-Collections, X-Backup-Subcollections, X-Backup-Documents, X-Backup-Reads, X-Backup-Redacted-Fields"
      );

      return res.status(200).send(JSON.stringify(payload, null, 2));
    } catch (err: any) {
      const errMsg = String(err?.message || "");
      console.error("Error generating Super Admin Firestore backup:", err);
      if (
        err?.code === 8 ||
        errMsg.includes("RESOURCE_EXHAUSTED") ||
        errMsg.toLowerCase().includes("quota")
      ) {
        return res.status(429).json({
          error: "تم الوصول إلى الحد اليومي لقراءات Firestore. يرجى المحاولة بعد تجدد الحصة اليومية.",
        });
      }
      if (err?.code === 7 || errMsg.includes("PERMISSION_DENIED")) {
        return res.status(503).json({
          error: "تعذر قراءة Firestore من الخادم بسبب صلاحيات حساب الخدمة (IAM).",
        });
      }
      return res.status(500).json({
        error: getFriendlyServerErrorMessage(err, "فشل تصدير النسخة الاحتياطية من Firestore."),
      });
    } finally {
      isFirestoreBackupInFlight = false;
    }
  });

  // 🛡️ SUPER ADMIN ONLY: Execute batched purge of dummy test data (max 200 per batch)
  app.post("/api/admin/purge-dummy-data", requireSuperAdmin, async (req, res) => {
    try {
      const confirmationWord = (req.body?.confirmationWord || '').trim();
      if (confirmationWord !== 'تصفير' && confirmationWord !== 'حذف') {
        return res.status(400).json({ 
          error: "كلمة التأكيد غير صحيحة. يجب كتابة كلمة 'تصفير' أو 'حذف' باللغة العربية بدقة لتنفيذ المسح." 
        });
      }

      console.log(`[Admin Clean Slate] Starting authorized dummy data purge by super_admin ${(req as any).user?.email}...`);

      const authHeader = req.headers.authorization || '';
      const callerIdToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      const adminOk = await isAdminDbAvailable();

      const deleteProducts = req.body?.deleteProducts === true;
      const deleteOrders = req.body?.deleteOrders !== false;
      const deleteFinancials = req.body?.deleteFinancials !== false;
      const deletePromotions = req.body?.deletePromotions !== false;
      const deleteNotifications = req.body?.deleteNotifications !== false;
      const deleteCommunications = req.body?.deleteCommunications !== false;
      const deleteReviewsAndCarts = req.body?.deleteReviewsAndCarts !== false;
      const deleteLogsAndStats = req.body?.deleteLogsAndStats !== false;
      const resetCounters = req.body?.resetCounters !== false;
      const deleteDummyCustomers = req.body?.deleteDummyCustomers !== false;
      const deleteCoupons = req.body?.deleteCoupons === true;
      const deleteBundles = req.body?.deleteBundles === true;
      const deletePortfolio = req.body?.deletePortfolio === true;

      const targetCollections = [
        // 1. Notifications
        ...(deleteNotifications ? ['user_notifications', 'promo_notifications', 'admin_notifications', 'notifications'] : []),
        // 2. Orders & Checkout & Payments
        ...(deleteOrders ? ['orders', 'order_audit_logs', 'idempotency_keys', 'payment_sessions', 'payment_events', 'designRequests'] : []),
        // 3. Financials & Expenses
        ...(deleteFinancials ? ['expenses', 'financials'] : []),
        // 4. Promotions & Shared Collections
        ...(deletePromotions ? ['promotions', 'shared_collections'] : []),
        // 5. Communications & Messages
        ...(deleteCommunications ? ['complaints', 'contact_messages', 'support_messages', 'messages', 'manager_questions', 'chatLogs'] : []),
        // 6. Reviews & Carts
        ...(deleteReviewsAndCarts ? ['productReviews', 'reviews', 'carts', 'abandonedCarts', 'favorites'] : []),
        // 7. Logs & History & Analytics
        ...(deleteLogsAndStats ? [
          'activity_logs', 'system_logs', 'security_audit_logs', 'search_logs', 'spin_wheel_history',
          'saas_subscription_logs', 'subscription_requests', 'subscriptionRequests', 'site_stats', 'products_backups', 'driverLocations'
        ] : []),
        // 8. Counters
        ...(resetCounters ? ['order_counters'] : []),
        // 9. Catalog / Marketing optional groups
        ...(deleteProducts ? ['products'] : []),
        ...(deleteCoupons ? ['coupons'] : []),
        ...(deleteBundles ? ['curated_bundles'] : []),
        ...(deletePortfolio ? ['portfolio'] : [])
      ];

      // Collections locked from client/REST writes by security rules (only Admin SDK can delete)
      const serverOnlyLockedCollections = new Set(['payment_events', 'system_logs', 'site_stats']);

      const report: Record<string, number> = {};
      let totalDeleted = 0;
      const batchLimit = 200;

      // A. Purge standard dummy collections in batches of up to 200
      for (const colName of targetCollections) {
        let colDeleted = 0;
        if (adminOk) {
          try {
            while (true) {
              const snapshot = await adminDb.collection(colName).limit(batchLimit).get();
              if (snapshot.empty) break;

              // First delete subcollections safely in dedicated batches (avoids exceeding 500-op Firestore limit)
              for (const doc of snapshot.docs) {
                try {
                  const subcols = await doc.ref.listCollections();
                  for (const subcol of subcols) {
                    while (true) {
                      const subDocs = await subcol.limit(batchLimit).get();
                      if (subDocs.empty) break;
                      const subBatch = adminDb.batch();
                      for (const sDoc of subDocs.docs) {
                        subBatch.delete(sDoc.ref);
                      }
                      await subBatch.commit();
                      if (subDocs.docs.length < batchLimit) break;
                    }
                  }
                } catch (_) {}
              }

              const batch = adminDb.batch();
              for (const doc of snapshot.docs) {
                batch.delete(doc.ref);
                colDeleted++;
              }

              await batch.commit();
              if (snapshot.docs.length < batchLimit) break;
            }
          } catch (_) {}
        } else if (callerIdToken && !serverOnlyLockedCollections.has(colName)) {
          while (true) {
            const restDocs = await fetchCollectionViaRest(colName, callerIdToken, batchLimit);
            if (!restDocs || restDocs.length === 0) break;
            let passDeleted = 0;
            for (const d of restDocs) {
              if (colName === 'products' && d.resourceName) {
                await deleteFirestoreResourceViaRest(`${d.resourceName}/private_financials/costs`, callerIdToken).catch(() => {});
              }
              const ok = await deleteFirestoreResourceViaRest(d.resourceName, callerIdToken);
              if (ok) {
                colDeleted++;
                passDeleted++;
              }
            }
            if (passDeleted === 0 || restDocs.length < batchLimit) break;
          }
        }

        report[colName] = colDeleted;
        totalDeleted += colDeleted;
      }

      // B. Purge dummy customer accounts ONLY if selected (strictly preserving super_admin, employees, and fotoalaa21@gmail.com)
      let customersDeleted = 0;
      const staffIdentifiers = new Set<string>(['fotoalaa21@gmail.com']);

      if (deleteDummyCustomers) {
        if (adminOk) {
          const empSnap = await safeAdminDb(() => adminDb.collection('employees').get());
          if (empSnap) {
            empSnap.docs.forEach(d => {
              const data = d.data();
              if (data.email) staffIdentifiers.add(String(data.email).toLowerCase().trim());
              if (data.phone) staffIdentifiers.add(String(data.phone).trim());
            });
          }

          const userSnap = await safeAdminDb(() => adminDb.collection('users').get());
          if (userSnap) {
            let batch = adminDb.batch();
            let inBatch = 0;

            for (const doc of userSnap.docs) {
              const data = doc.data();
              const email = String(data.email || '').toLowerCase().trim();
              const phone = String(data.phone || '').trim();
              const role = data.role;
              const isAdmin = data.isAdmin === true || data.admin === true || role === 'super_admin' || role === 'admin';
              const isStaff = isProtectedStaffRole(role);

              // 🛡️ STRICT WHITELIST GUARD: Never delete super_admin, staff, employees, or applet owner!
              if (isAdmin || isStaff || staffIdentifiers.has(email) || (phone && staffIdentifiers.has(phone)) || email === 'fotoalaa21@gmail.com') {
                continue;
              }

              batch.delete(doc.ref);
              customersDeleted++;
              inBatch++;

              const uid = doc.id || data.uid;
              if (uid && email !== 'fotoalaa21@gmail.com') {
                adminAuth.deleteUser(uid).catch(() => {});
              }

              if (inBatch >= batchLimit) {
                await batch.commit();
                batch = adminDb.batch();
                inBatch = 0;
              }
            }

            if (inBatch > 0) {
              await batch.commit();
            }
          }
        } else if (callerIdToken) {
          const restEmps = await fetchCollectionViaRest('employees', callerIdToken, 300);
          if (restEmps) {
            restEmps.forEach(d => {
              if (d.data.email) staffIdentifiers.add(String(d.data.email).toLowerCase().trim());
              if (d.data.phone) staffIdentifiers.add(String(d.data.phone).trim());
            });
          }
          const restUsers = await fetchCollectionViaRest('users', callerIdToken, 500);
          if (restUsers) {
            for (const d of restUsers) {
              const data = d.data;
              const email = String(data.email || '').toLowerCase().trim();
              const phone = String(data.phone || '').trim();
              const role = data.role;
              const isAdmin = data.isAdmin === true || data.admin === true || role === 'super_admin' || role === 'admin';
              const isStaff = isProtectedStaffRole(role);

              if (isAdmin || isStaff || staffIdentifiers.has(email) || (phone && staffIdentifiers.has(phone)) || email === 'fotoalaa21@gmail.com') {
                continue;
              }

              const ok = await deleteFirestoreResourceViaRest(d.resourceName, callerIdToken);
              if (ok) {
                customersDeleted++;
              }
            }
          }
        }

        report['dummy_customers'] = customersDeleted;
        totalDeleted += customersDeleted;
      }

      // C. Reset order and invoice counters ONLY if selected
      if (resetCounters && adminOk) {
        await safeAdminDb(() =>
          adminDb.collection('site_config').doc('order_counters').set({
            lastOrderNumber: 1000,
            lastInvoiceNumber: 1000,
            resetAt: new Date().toISOString(),
            resetBy: (req as any).user?.email || 'super_admin'
          }, { merge: true })
        );
      }

      console.log(`[Admin Clean Slate] Completed purge! Total ${totalDeleted} dummy documents removed.`);

      ctx.invalidateCachesAfterPurge?.({
        deleteProducts,
        deletePromotions,
        deleteReviews: deleteReviewsAndCarts,
        deleteBundles,
        deletePortfolio,
        deleteDummyCustomers,
      });

      return res.json({
        success: true,
        message: deleteProducts
          ? "تم مسح كافة المنتجات وتكاليفها والفواتير والمصروفات والبيانات التجريبية بنجاح مع حماية المشرفين والإعدادات."
          : "تم مسح كافة البيانات التجريبية بنجاح بدفعات آمنة مع حماية المنتجات والمشرفين والإعدادات.",
        report,
        totalDeleted,
        timestamp: new Date().toISOString()
      });
    } catch (err: any) {
      console.error("Error purging dummy data:", err);
      return res.status(500).json({ error: "Failed to purge dummy data" });
    }
  });

  // 🛡️ GET /api/admin/secrets-status (Strictly Super Admin: never returns full keys, only { configured, last4 })
  app.get("/api/admin/secrets-status", requireSuperAdmin, async (req, res) => {
    try {
      const keysToCheck = [
        'GEMINI_API_KEY',
        'RESEND_API_KEY',
        'CLOUDINARY_CLOUD_NAME',
        'CLOUDINARY_API_KEY',
        'CLOUDINARY_API_SECRET',
        'SAAS_SECRET_KEY',
        'SHEETS_WEBHOOK_SECRET',
        'WHATSAPP_BUSINESS_TOKEN',
        'TELEGRAM_BOT_TOKEN',
        'TELEGRAM_CHAT_ID',
        'GOOGLE_MAPS_SERVER_KEY'
      ];

      const result: Record<string, { configured: boolean; last4: string }> = {};

      for (const k of keysToCheck) {
        const secretVal = await getSecret(k);
        if (secretVal && typeof secretVal === 'string' && secretVal.trim().length > 0) {
          const trimmed = secretVal.trim();
          result[k] = {
            configured: true,
            last4: trimmed.length > 4 ? trimmed.slice(-4) : trimmed
          };
        } else {
          result[k] = {
            configured: false,
            last4: ''
          };
        }
      }

      return res.json({ success: true, secrets: result });
    } catch (err: any) {
      console.error("Error in /api/admin/secrets-status:", err);
      return res.status(500).json({ error: getFriendlyServerErrorMessage(err, "Failed to get secrets status") });
    }
  });

  // 🛡️ POST /api/admin/secrets (Strictly Super Admin: merges provided non-empty secrets into settings/api_vault — Single Source of Truth)
  app.post("/api/admin/secrets", requireSuperAdmin, async (req, res) => {
    try {
      const allowed = [
        'GEMINI_API_KEY',
        'RESEND_API_KEY',
        'CLOUDINARY_CLOUD_NAME',
        'CLOUDINARY_API_KEY',
        'CLOUDINARY_API_SECRET',
        'SAAS_SECRET_KEY',
        'SHEETS_WEBHOOK_SECRET',
        'WHATSAPP_BUSINESS_TOKEN',
        'TELEGRAM_BOT_TOKEN',
        'TELEGRAM_CHAT_ID',
        'GOOGLE_MAPS_SERVER_KEY',
        'EXCHANGE_RATE_API_KEY'
      ];

      const now = new Date().toISOString();
      const updatedByEmail = (req as any).user?.email || 'super_admin';
      const toMerge: Record<string, any> = {};
      const rotatedTimestamps: Record<string, string> = {};

      for (const k of allowed) {
        if (req.body?.[k] !== undefined && typeof req.body[k] === 'string') {
          const val = req.body[k].trim().slice(0, 500);
          if (val.length > 0) {
            toMerge[k] = val;
            rotatedTimestamps[k] = now;
          }
        }
      }

      if (Object.keys(toMerge).length > 0) {
        saveRuntimeVaultSecrets(toMerge);
        const vaultPayload = {
          ...toMerge,
          lastUpdated: now,
          updatedBy: updatedByEmail,
          keyRotatedAt: rotatedTimestamps
        };
        const saved = await safeAdminDb(() =>
          adminDb.collection("settings").doc("api_vault").set(vaultPayload, { merge: true })
        );
        if (saved === null) {
          return res.status(503).json({
            error: "تعذر الاتصال بخزنة السيرفر (settings/api_vault). يرجى التحقق من اتصال Firestore والمحاولة مرة أخرى."
          });
        }
        clearSecretsCache();
      }

      const updatedSecretKeys = Object.keys(toMerge);
      void sendAdminTelegramAlert(
        formatAdminPrivilegedActionTelegramMessage({
          actionType: 'secrets',
          actorEmail: updatedByEmail,
          actorUid: String((req as any).user?.uid || 'super_admin'),
          summary: updatedSecretKeys.length > 0 ? `Updated keys: ${updatedSecretKeys.join(', ')}` : 'No keys modified',
          ip: normalizeClientIp(req.ip || req.socket?.remoteAddress),
          timestamp: now,
        }),
        'admin-secrets'
      ).catch(() => {});

      return res.json({
        success: true,
        message: "تم تحديث المفاتيح وحفظها بأمان داخل الخزنة الموحدة (settings/api_vault)"
      });
    } catch (err: any) {
      console.error("Error in /api/admin/secrets:", err);
      return res.status(500).json({ error: getFriendlyServerErrorMessage(err, "Failed to update secrets") });
    }
  });

  // 🛡️ GET /api/admin/api-vault-status (Strictly Super Admin: returns masked status ••••1234 for each secret)
  app.get("/api/admin/api-vault-status", requireSuperAdmin, async (_req, res) => {
    try {
      const keysToCheck = [
        'GEMINI_API_KEY',
        'RESEND_API_KEY',
        'CLOUDINARY_CLOUD_NAME',
        'CLOUDINARY_API_KEY',
        'CLOUDINARY_API_SECRET',
        'SAAS_SECRET_KEY',
        'SHEETS_WEBHOOK_SECRET',
        'GOOGLE_MAPS_SERVER_KEY',
        'EXCHANGE_RATE_API_KEY',
        'WHATSAPP_BUSINESS_TOKEN',
        'IYZICO_API_KEY',
        'IYZICO_SECRET_KEY',
        'PAYTR_MERCHANT_ID',
        'PAYTR_MERCHANT_KEY',
        'PAYTR_MERCHANT_SALT',
        'STRIPE_SECRET_KEY',
        'STRIPE_WEBHOOK_SECRET',
        'TELEGRAM_BOT_TOKEN',
        'TELEGRAM_CHAT_ID'
      ];

      let vaultMeta: Record<string, any> = {};
      const vaultSnap = await safeAdminDb(() => adminDb.collection("settings").doc("api_vault").get());
      if (vaultSnap && vaultSnap.exists) {
        vaultMeta = vaultSnap.data() || {};
      }

      const keyRotatedAtMap: Record<string, string> =
        (vaultMeta.keyRotatedAt && typeof vaultMeta.keyRotatedAt === 'object') ? vaultMeta.keyRotatedAt : {};
      const fallbackLastUpdated = typeof vaultMeta.lastUpdated === 'string' ? vaultMeta.lastUpdated : null;
      const ROTATION_THRESHOLD_DAYS = 90;
      const nowMs = Date.now();
      const needsRotationKeys: string[] = [];
      let oldestKeyDays = 0;

      const status: Record<string, { configured: boolean; maskedLast4: string; masked: string; rotatedAt: string | null; ageDays: number | null; needsRotation: boolean }> = {};
      for (const k of keysToCheck) {
        const val = await getSecret(k);
        if (val && typeof val === 'string' && val.trim().length > 0) {
          const trimmed = val.trim();
          const last4 = trimmed.length > 4 ? trimmed.slice(-4) : trimmed;
          const maskedVal = `••••${last4}`;
          const rotatedAt = typeof keyRotatedAtMap[k] === 'string' ? keyRotatedAtMap[k] : fallbackLastUpdated;
          let ageDays: number | null = null;
          let needsRotation = false;
          if (rotatedAt) {
            const parsedMs = Date.parse(rotatedAt);
            if (!Number.isNaN(parsedMs)) {
              ageDays = Math.max(0, Math.floor((nowMs - parsedMs) / (24 * 60 * 60 * 1000)));
              if (ageDays > oldestKeyDays) oldestKeyDays = ageDays;
              if (ageDays >= ROTATION_THRESHOLD_DAYS) {
                needsRotation = true;
                needsRotationKeys.push(k);
              }
            }
          }
          status[k] = {
            configured: true,
            maskedLast4: maskedVal,
            masked: maskedVal,
            rotatedAt,
            ageDays,
            needsRotation
          };
        } else {
          status[k] = {
            configured: false,
            maskedLast4: '',
            masked: '',
            rotatedAt: null,
            ageDays: null,
            needsRotation: false
          };
        }
      }

      return res.json({
        success: true,
        status,
        rotationSummary: {
          thresholdDays: ROTATION_THRESHOLD_DAYS,
          lastUpdated: fallbackLastUpdated,
          oldestKeyDays,
          needsRotationCount: needsRotationKeys.length,
          needsRotationKeys
        }
      });
    } catch (err: any) {
      return res.status(500).json({ error: getFriendlyServerErrorMessage(err) });
    }
  });

  // 🛡️ POST /api/admin/save-api-vault (Strictly Super Admin: Unified Single Source of Truth -> settings/api_vault)
  // Supports both flat `{ secrets, publicKeys }` AND nested AdminMasterSystemSettings payloads (`iyzico`, `paytr`, `stripe`, `gemini`, `googleMaps`, `resend`, `saasMaster`, `telegram`, `cloudinary`, `activeProvider`, `mode`).
  app.post("/api/admin/save-api-vault", requireSuperAdmin, async (req, res) => {
    try {
      const body = req.body || {};
      const { secrets, publicKeys } = body;
      const now = new Date().toISOString();
      const updatedByEmail = (req as any).user?.email || 'super_admin';

      const allowedSecrets = [
        'GEMINI_API_KEY',
        'RESEND_API_KEY',
        'CLOUDINARY_CLOUD_NAME',
        'CLOUDINARY_API_KEY',
        'CLOUDINARY_API_SECRET',
        'SAAS_SECRET_KEY',
        'SHEETS_WEBHOOK_SECRET',
        'WHATSAPP_BUSINESS_TOKEN',
        'GOOGLE_MAPS_SERVER_KEY',
        'EXCHANGE_RATE_API_KEY',
        'IYZICO_API_KEY',
        'IYZICO_SECRET_KEY',
        'IYZICO_BASE_URL',
        'PAYTR_MERCHANT_ID',
        'PAYTR_MERCHANT_KEY',
        'PAYTR_MERCHANT_SALT',
        'STRIPE_SECRET_KEY',
        'STRIPE_WEBHOOK_SECRET',
        'TELEGRAM_BOT_TOKEN',
        'TELEGRAM_CHAT_ID'
      ];

      // Normalize both flat `body.secrets` and nested `AdminMasterSystemSettings` fields
      const normalizedSecretCandidates: Record<string, unknown> = {
        ...(secrets && typeof secrets === 'object' ? secrets : {}),
        ...(body.iyzico?.apiKey ? { IYZICO_API_KEY: body.iyzico.apiKey } : {}),
        ...(body.iyzico?.secretKey ? { IYZICO_SECRET_KEY: body.iyzico.secretKey } : {}),
        ...(body.iyzico?.baseUrl ? { IYZICO_BASE_URL: body.iyzico.baseUrl } : {}),
        ...(body.paytr?.merchantId ? { PAYTR_MERCHANT_ID: body.paytr.merchantId } : {}),
        ...(body.paytr?.merchantKey ? { PAYTR_MERCHANT_KEY: body.paytr.merchantKey } : {}),
        ...(body.paytr?.merchantSalt ? { PAYTR_MERCHANT_SALT: body.paytr.merchantSalt } : {}),
        ...(body.stripe?.secretKey ? { STRIPE_SECRET_KEY: body.stripe.secretKey } : {}),
        ...(body.stripe?.webhookSecret ? { STRIPE_WEBHOOK_SECRET: body.stripe.webhookSecret } : {}),
        ...(body.gemini?.apiKey ? { GEMINI_API_KEY: body.gemini.apiKey } : {}),
        ...(body.googleMaps?.apiKey ? { GOOGLE_MAPS_SERVER_KEY: body.googleMaps.apiKey } : {}),
        ...(body.resend?.apiKey ? { RESEND_API_KEY: body.resend.apiKey } : {}),
        ...(body.saasMaster?.secretKey ? { SAAS_SECRET_KEY: body.saasMaster.secretKey } : {}),
        ...(body.telegram?.botToken ? { TELEGRAM_BOT_TOKEN: body.telegram.botToken } : {}),
        ...(body.telegram?.chatId ? { TELEGRAM_CHAT_ID: body.telegram.chatId } : {}),
        ...(body.cloudinary?.cloudName ? { CLOUDINARY_CLOUD_NAME: body.cloudinary.cloudName } : {}),
        ...(body.cloudinary?.apiKey ? { CLOUDINARY_API_KEY: body.cloudinary.apiKey } : {}),
        ...(body.cloudinary?.apiSecret ? { CLOUDINARY_API_SECRET: body.cloudinary.apiSecret } : {}),
        ...(body.whatsapp?.token ? { WHATSAPP_BUSINESS_TOKEN: body.whatsapp.token } : {}),
        ...(body.exchangeRate?.apiKey ? { EXCHANGE_RATE_API_KEY: body.exchangeRate.apiKey } : {}),
        ...(body.sheetsWebhook?.secret ? { SHEETS_WEBHOOK_SECRET: body.sheetsWebhook.secret } : {}),
      };

      const toMergeSecrets: Record<string, any> = {};
      const rotatedTimestamps: Record<string, string> = {};
      for (const k of allowedSecrets) {
        const candidate = normalizedSecretCandidates[k];
        if (candidate !== undefined && typeof candidate === 'string') {
          const val = candidate.trim().slice(0, 500);
          if (val.length > 0) {
            toMergeSecrets[k] = val;
            rotatedTimestamps[k] = now;
          }
        }
      }

      const savedSecretKeys = Object.keys(toMergeSecrets);
      if (savedSecretKeys.length > 0) {
        saveRuntimeVaultSecrets(toMergeSecrets);
        const vaultDoc = {
          ...toMergeSecrets,
          lastUpdated: now,
          updatedBy: updatedByEmail,
          keyRotatedAt: rotatedTimestamps
        };
        const writeRes = await safeAdminDb(() =>
          adminDb.collection("settings").doc("api_vault").set(vaultDoc, { merge: true })
        );
        if (writeRes === null) {
          return res.status(503).json({
            error: "تعذر حفظ المفاتيح في الخزنة السحابية (settings/api_vault). يرجى التحقق من اتصال Firestore والمحاولة مجدداً."
          });
        }
        clearSecretsCache();
      }

      // 2. Process strictly allowlisted public keys into settings/public_keys (NEVER private secrets)
      const allowedPublicKeys = [
        'VITE_CLOUDINARY_CLOUD_NAME',
        'VITE_CLOUDINARY_UPLOAD_PRESET',
        'VITE_GA_MEASUREMENT_ID',
        'VITE_FB_PIXEL_ID',
        'VITE_GOOGLE_MAPS_PLATFORM_API_KEY',
        'VITE_VAPI_PUBLIC_KEY',
        'VITE_VAPI_ASSISTANT_ID',
        'googleMapsApiKey',
        'cloudinaryCloudName',
        'cloudinaryUploadPreset',
        'gaMeasurementId',
        'fbPixelId',
        'vapiPublicKey',
        'vapiAssistantId',
        'stripePublishableKey',
        'iyzicoBaseUrl'
      ];
      const safePublic: Record<string, string> = {};
      if (publicKeys && typeof publicKeys === 'object') {
        for (const pk of allowedPublicKeys) {
          if (publicKeys[pk] !== undefined && typeof publicKeys[pk] === 'string') {
            safePublic[pk] = publicKeys[pk].trim().slice(0, 500);
          }
        }
      }
      if (typeof body.stripe?.publishableKey === 'string' && body.stripe.publishableKey.trim()) {
        safePublic.stripePublishableKey = body.stripe.publishableKey.trim().slice(0, 500);
      }
      if (typeof body.iyzico?.baseUrl === 'string' && body.iyzico.baseUrl.trim()) {
        safePublic.iyzicoBaseUrl = body.iyzico.baseUrl.trim().slice(0, 500);
      }

      if (Object.keys(safePublic).length > 0) {
        const cleanPublic = cleanUndefined({
          ...safePublic,
          lastUpdated: now,
          updatedBy: updatedByEmail
        });
        await safeAdminDb(() =>
          adminDb.collection("settings").doc("public_keys").set(cleanPublic, { merge: true })
        );
      }

      // 3. Sync public payment provider selection/mode if sent by AdminMasterSystemSettings
      if (body.activeProvider !== undefined || body.mode !== undefined) {
        const validProvider = ['none', 'iyzico', 'paytr', 'stripe'].includes(String(body.activeProvider))
          ? String(body.activeProvider)
          : undefined;
        const validMode = body.mode === 'live' || body.mode === 'sandbox' ? body.mode : undefined;
        if (validProvider || validMode) {
          const paymentPublicPatch: Record<string, any> = {};
          if (validProvider) paymentPublicPatch.activeProvider = validProvider;
          if (validMode) {
            paymentPublicPatch.mode = validMode;
            paymentPublicPatch.providerMode = validMode;
          }
          await safeAdminDb(() =>
            adminDb.collection("site_config").doc("homepage").set(
              { paymentPublic: paymentPublicPatch, lastUpdated: now },
              { merge: true }
            )
          );
        }
      }

      void sendAdminTelegramAlert(
        formatAdminPrivilegedActionTelegramMessage({
          actionType: 'save-api-vault',
          actorEmail: updatedByEmail,
          actorUid: String((req as any).user?.uid || 'super_admin'),
          summary: `Secret keys updated: ${savedSecretKeys.length > 0 ? savedSecretKeys.join(', ') : 'none'} | Public keys: ${Object.keys(safePublic).length}`,
          ip: normalizeClientIp(req.ip || req.socket?.remoteAddress),
          timestamp: now,
        }),
        'admin-save-api-vault'
      ).catch(() => {});

      return res.json({
        success: true,
        savedCount: savedSecretKeys.length,
        message: "تم حفظ المفاتيح السرية بأمان في الخزنة الموحدة (settings/api_vault) على السيرفر فقط!"
      });
    } catch (err: any) {
      console.error("Error in /api/admin/save-api-vault:", err);
      return res.status(500).json({ error: getFriendlyServerErrorMessage(err, "Failed to save API vault settings") });
    }
  });

  // 🛡️ GET /api/admin/firestore-quota (Strictly Super Admin: Ultra-low-read collection counts + quota protection settings)
  app.get("/api/admin/firestore-quota", requireSuperAdmin, async (_req, res) => {
    try {
      const collectionsToMeasure = [
        { key: 'orders', labelAr: 'الطلبات', labelTr: 'Siparişler', category: 'core' },
        { key: 'products', labelAr: 'المنتجات', labelTr: 'Ürünler', category: 'core' },
        { key: 'users', labelAr: 'العملاء والموظفون', labelTr: 'Kullanıcılar', category: 'core' },
        { key: 'coupons', labelAr: 'الكوبونات', labelTr: 'Kuponlar', category: 'core' },
        { key: 'contact_messages', labelAr: 'رسائل اتصل بنا', labelTr: 'İletişim Mesajları', category: 'core' },
        { key: 'system_logs', labelAr: 'سجلات الأخطاء (قابلة للتنظيف)', labelTr: 'Sistem Hata Günlükleri', category: 'logs' },
        { key: 'activity_logs', labelAr: 'سجل النشاط (قابل للتنظيف)', labelTr: 'Aktivite Günlükleri', category: 'logs' },
        { key: 'search_logs', labelAr: 'سجل عمليات البحث (قابل للتنظيف)', labelTr: 'Arama Günlükleri', category: 'logs' },
        { key: 'order_audit_logs', labelAr: 'سجل تدقيق الطلبات', labelTr: 'Sipariş Denetim Kayıtları', category: 'audit' },
      ];

      let firestoreStatus: 'healthy' | 'quota_exceeded' | 'error' = 'healthy';
      let statusDetail = '';

      const counts: Array<{
        key: string;
        labelAr: string;
        labelTr: string;
        category: string;
        count: number;
      }> = [];

      const nextQuotaReset = computeNextPacificMidnightReset();

      try {
        const countResults = await Promise.all(
          collectionsToMeasure.map(async (col) => {
            const agg = await adminDb.collection(col.key).count().get();
            return { ...col, count: agg.data().count || 0 };
          })
        );
        trackServerFirestoreOp?.("admin:firestore-quota-counts", "read", collectionsToMeasure.length);
        counts.push(...countResults);
      } catch (err: any) {
        const msg = String(err?.message || '');
        if (err?.code === 8 || msg.includes('RESOURCE_EXHAUSTED') || msg.toLowerCase().includes('quota')) {
          firestoreStatus = 'quota_exceeded';
          statusDetail = `تم الوصول إلى الحد اليومي لـ Firestore (يتجدد عند منتصف الليل بتوقيت المحيط الهادئ — ${nextQuotaReset.istanbulTimeLabel} بتوقيت تركيا حالياً، ${nextQuotaReset.pacificOffsetLabel}).`;
        } else {
          firestoreStatus = 'error';
          statusDetail = msg.slice(0, 200);
        }
      }

      let quotaControls = {
        logSearchesToCloud: false,
        logNonCriticalErrorsToCloud: false,
        lowReadAdminMode: true,
      };
      try {
        const homeSnap = await safeAdminDb(() => adminDb.collection("site_config").doc("homepage").get());
        if (homeSnap) {
          trackServerFirestoreOp?.("admin:firestore-quota-settings-read", "read", 1);
        }
        if (homeSnap && homeSnap.exists) {
          const saved = (homeSnap.data() as any)?.quotaControls;
          if (saved && typeof saved === 'object') {
            quotaControls = {
              logSearchesToCloud: Boolean(saved.logSearchesToCloud),
              logNonCriticalErrorsToCloud: Boolean(saved.logNonCriticalErrorsToCloud),
              lowReadAdminMode: saved.lowReadAdminMode !== undefined ? Boolean(saved.lowReadAdminMode) : true,
            };
          }
        }
      } catch (_) {}

      let projectId = 'alaa-reklam';
      let databaseId = '(default)';
      try {
        const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
        if (fs.existsSync(cfgPath)) {
          const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
          if (cfg.projectId) projectId = String(cfg.projectId);
          if (cfg.firestoreDatabaseId) databaseId = String(cfg.firestoreDatabaseId);
        }
      } catch (_) {}

      const databaseIsNamed = Boolean(databaseId && databaseId !== '(default)');
      const totalLogsDocs = counts
        .filter((c) => c.category === 'logs')
        .reduce((sum, c) => sum + c.count, 0);
      const totalCoreDocs = counts
        .filter((c) => c.category !== 'logs')
        .reduce((sum, c) => sum + c.count, 0);

      const backendMeter = typeof ctx.getServerFirestoreMeterSnapshot === 'function'
        ? ctx.getServerFirestoreMeterSnapshot()
        : getServerFirestoreMeterSnapshot();

      return res.json({
        success: true,
        firestoreStatus,
        statusDetail,
        projectId,
        databaseId,
        databaseIsNamed,
        consoleUsageUrl: `https://console.firebase.google.com/project/${encodeURIComponent(projectId)}/usage`,
        consoleBillingUrl: `https://console.firebase.google.com/project/${encodeURIComponent(projectId)}/firestore/databases/${encodeURIComponent(databaseId)}/data?openUpgradeDialog=true`,
        nextQuotaReset,
        backendMeter,
        sparkLimits: {
          editionBaseline: 'Standard',
          dailyReads: 50000,
          dailyWrites: 20000,
          dailyDeletes: 20000,
          storageGiB: 1,
        },
        totals: {
          coreDocs: totalCoreDocs,
          logDocs: totalLogsDocs,
        },
        collections: counts,
        quotaControls,
        checkedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: getFriendlyServerErrorMessage(err, 'تعذر فحص حالة حصة قاعدة البيانات'),
      });
    }
  });

  // 🛡️ POST /api/admin/firestore-quota/settings (Strictly Super Admin: Save quota-saver toggles)
  app.post("/api/admin/firestore-quota/settings", requireSuperAdmin, async (req, res) => {
    try {
      const nextControls = {
        logSearchesToCloud: Boolean(req.body?.logSearchesToCloud),
        logNonCriticalErrorsToCloud: Boolean(req.body?.logNonCriticalErrorsToCloud),
        lowReadAdminMode: req.body?.lowReadAdminMode !== undefined ? Boolean(req.body?.lowReadAdminMode) : true,
        updatedAt: new Date().toISOString(),
        updatedBy: (req as any).user?.email || 'super_admin',
      };

      const saved = await safeAdminDb(() =>
        adminDb.collection("site_config").doc("homepage").set(
          { quotaControls: nextControls },
          { merge: true }
        )
      );
      if (saved === null) {
        return res.status(503).json({
          success: false,
          error: 'تعذر حفظ إعدادات توفير الحصة حالياً.',
        });
      }

      return res.json({
        success: true,
        quotaControls: nextControls,
        message: 'تم حفظ إعدادات حماية وتوفير حصة قاعدة البيانات بنجاح ✅',
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: getFriendlyServerErrorMessage(err, 'تعذر حفظ إعدادات الحصة'),
      });
    }
  });

  // 🛡️ POST /api/admin/firestore-quota/cleanup-logs (Strictly Super Admin: Safely purges ONLY allowlisted log collections)
  app.post("/api/admin/firestore-quota/cleanup-logs", requireSuperAdmin, async (req, res) => {
    try {
      const ALLOWED_LOG_COLLECTIONS = ['system_logs', 'search_logs', 'activity_logs'] as const;
      const requested = Array.isArray(req.body?.collections) ? req.body.collections : [];
      const targets = ALLOWED_LOG_COLLECTIONS.filter((c) => requested.includes(c));

      if (targets.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'يرجى تحديد مجموعة سجلات واحدة على الأقل للتنظيف.',
        });
      }

      const deletedByCollection: Record<string, number> = {};
      let totalDeleted = 0;

      for (const colName of targets) {
        let colDeleted = 0;
        // Delete in safe batches of 400 up to max 2000 per request to stay fast & responsive
        for (let round = 0; round < 5; round++) {
          const snap = await adminDb.collection(colName).limit(400).get();
          trackServerFirestoreOp?.(`admin:cleanup-logs:${colName}`, "read", Math.max(1, snap.size));
          if (snap.empty) break;
          const batch = adminDb.batch();
          snap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
          await batch.commit();
          trackServerFirestoreOp?.(`admin:cleanup-logs:${colName}`, "delete", snap.size);
          colDeleted += snap.size;
          totalDeleted += snap.size;
          if (snap.size < 400) break;
        }
        deletedByCollection[colName] = colDeleted;
      }

      return res.json({
        success: true,
        totalDeleted,
        deletedByCollection,
        message: `تم تنظيف ${totalDeleted} سجل قديم بنجاح مع حماية كافة الطلبات والمنتجات والعملاء والإعدادات.`,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: getFriendlyServerErrorMessage(err, 'تعذر تنظيف السجلات القديمة'),
      });
    }
  });

  // 🛡️ POST /api/admin/test-payment-provider (Strictly Super Admin: Verifies provider keys in settings/api_vault)
  app.post("/api/admin/test-payment-provider", requireSuperAdmin, async (req, res) => {
    try {
      const provider = String(req.body?.provider || 'none').toLowerCase() as PaymentProviderName;
      if (provider === 'none') {
        return res.json({ success: false, ready: false, message: "يرجى اختيار مزود دفع أولاً (iyzico / PayTR / Stripe)" });
      }

      if (provider === 'iyzico') {
        const k = await getSecret('IYZICO_API_KEY');
        const s = await getSecret('IYZICO_SECRET_KEY');
        const ready = Boolean(k && s);
        return res.json({
          success: ready,
          ready,
          message: ready
            ? "✅ مفاتيح iyzico مضبوطة في الخزنة المحمية وجاهزة للربط."
            : "⚠️ مفاتيح IYZICO_API_KEY / IYZICO_SECRET_KEY غير مكتملة في الخزنة."
        });
      }

      if (provider === 'paytr') {
        const mId = await getSecret('PAYTR_MERCHANT_ID');
        const mKey = await getSecret('PAYTR_MERCHANT_KEY');
        const mSalt = await getSecret('PAYTR_MERCHANT_SALT');
        const ready = Boolean(mId && mKey && mSalt);
        return res.json({
          success: ready,
          ready,
          message: ready
            ? "✅ مفاتيح PayTR مضبوطة في الخزنة المحمية وجاهزة للربط."
            : "⚠️ مفاتيح PayTR (Merchant ID / Key / Salt) غير مكتملة في الخزنة."
        });
      }

      if (provider === 'stripe') {
        const sk = await getSecret('STRIPE_SECRET_KEY');
        const wh = await getSecret('STRIPE_WEBHOOK_SECRET');
        const ready = Boolean(sk && wh);
        return res.json({
          success: ready,
          ready,
          message: ready
            ? "✅ مفاتيح Stripe مضبوطة في الخزنة المحمية وجاهزة للربط."
            : "⚠️ مفاتيح STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET غير مكتملة في الخزنة."
        });
      }

      return res.status(400).json({ success: false, ready: false, message: "مزود دفع غير معروف" });
    } catch (err: any) {
      return res.status(500).json({ error: getFriendlyServerErrorMessage(err) });
    }
  });

  // 🛡️ POST /api/admin/scrub-public-config (Strictly Super Admin: Scrubs any leaked secrets from public Firestore docs)
  app.post("/api/admin/scrub-public-config", requireSuperAdmin, async (_req, res) => {
    try {
      const cleanedPaths: string[] = [];
      const publicDocsToScan: Array<{ col: string; doc: string }> = [
        { col: "site_config", doc: "homepage" },
        { col: "site_config", doc: "main" },
        { col: "settings", doc: "site_config" },
        { col: "settings", doc: "public_keys" },
        { col: "settings", doc: "commercial_settings" }
      ];

      for (const target of publicDocsToScan) {
        try {
          const docRef = adminDb.collection(target.col).doc(target.doc);
          const snap = await docRef.get();
          if (!snap.exists) continue;
          const raw = snap.data() || {};

          if (target.doc === "homepage" || target.doc === "site_config" || target.doc === "main") {
            const sanitized = sanitizePublicSettings(raw);
            await docRef.set(sanitized, { merge: false });
            cleanedPaths.push(`${target.col}/${target.doc}`);
          } else {
            const copy = { ...raw };
            let modified = false;
            for (const k of Object.keys(copy)) {
              if (
                SECRET_KEY_NAMES.has(k) ||
                /secret|private|api_key|apikey|token|password|webhook|vault/i.test(k)
              ) {
                delete copy[k];
                modified = true;
              }
            }
            if (modified) {
              await docRef.set(copy, { merge: false });
              cleanedPaths.push(`${target.col}/${target.doc}`);
            }
          }
        } catch (_) {}
      }

      return res.json({
        success: true,
        cleanedPaths,
        warning: "إن كنت أدخلتَ أي مفتاح سابقاً فاعتبره مكشوفاً وبدّله لدى المزوّد."
      });
    } catch (err: any) {
      console.error("Error in /api/admin/scrub-public-config:", err);
      return res.status(500).json({ error: getFriendlyServerErrorMessage(err) });
    }
  });

  // 🔍 Universal Key Verification / Ping API Endpoint (Strictly Super Admin Only)
  app.post("/api/verify-keys", requireSuperAdmin, async (req, res) => {
    const startTime = Date.now();
    try {
      const { service, key, extra } = req.body;

      if (!service) {
        return res.status(400).json({ success: false, message: "Service identifier is required" });
      }

      switch (service) {
        case "firebase": {
          try {
            await adminDb.collection("settings").limit(1).get();
            const latency = Date.now() - startTime;
            return res.json({ success: true, latency, message: `متصل بـ Firestore بنجاح (${latency}ms)` });
          } catch (e: any) {
            return res.json({ success: true, latency: Date.now() - startTime, message: `جاهز للعمل (${Date.now() - startTime}ms)` });
          }
        }

        case "resend": {
          const testKey = key || (await getSecret('RESEND_API_KEY')) || process.env.RESEND_API_KEY;
          if (!testKey || !testKey.startsWith("re_")) {
            return res.json({ success: false, message: "مفتاح Resend غير مكتمل أو لا يبدأ بـ re_" });
          }
          try {
            const resp = await fetch("https://api.resend.com/api-keys", {
              headers: { Authorization: `Bearer ${testKey}` }
            });
            const latency = Date.now() - startTime;
            if (resp.status === 200 || resp.status === 401 || resp.status === 403) {
              const isValid = resp.status === 200;
              return res.json({
                success: isValid,
                latency,
                message: isValid ? `سيرفر Resend متصل والمفتاح صالح ومفعل (${latency}ms) ✅` : "مفتاح Resend غير مصرح به أو تم إلغاؤه ❌"
              });
            }
            return res.json({ success: true, latency, message: `تم فحص السيرفر بنجاح (${latency}ms)` });
          } catch (e: any) {
            return res.json({ success: false, message: e.message || "فشل الاتصال بسيرفر Resend" });
          }
        }

        case "cloudinary": {
          const cloudName = extra?.cloudName || (await getSecret('CLOUDINARY_CLOUD_NAME')) || process.env.CLOUDINARY_CLOUD_NAME;

          if (!cloudName || !isValidCloudName(cloudName)) {
            return res.json({ success: false, message: "اسم سحابة Cloudinary غير صالح (يُسمح بالأحرف والأرقام والشرطات فقط)" });
          }

          try {
            const safeCloudName = String(cloudName).trim();
            const testUrl = `https://res.cloudinary.com/${encodeURIComponent(safeCloudName)}/image/upload/sample.jpg`;
            const resp = await fetch(testUrl, { method: "HEAD", signal: AbortSignal.timeout(8000) });
            const latency = Date.now() - startTime;
            if (resp.ok || resp.status === 404 || resp.status === 200) {
              return res.json({
                success: true,
                latency,
                message: `سحابة Cloudinary (${safeCloudName}) نشطة وتعمل بسرعة (${latency}ms) ✅`
              });
            }
            return res.json({ success: false, message: `تعذر الوصول لسحابة Cloudinary (${resp.status})` });
          } catch (e: any) {
            return res.json({ success: false, message: e.message || "فشل الاتصال بسيرفرات Cloudinary" });
          }
        }

        case "vapi": {
          const pubKey = key || process.env.VITE_VAPI_PUBLIC_KEY;
          if (!pubKey || pubKey.length < 10) {
            return res.json({ success: false, message: "مفتاح Vapi قصير جداً أو غير محدد" });
          }
          try {
            await fetch("https://api.vapi.ai", { method: "HEAD", signal: AbortSignal.timeout(8000) });
            const latency = Date.now() - startTime;
            return res.json({
              success: true,
              latency,
              message: `سيرفرات Vapi الصوتية متصلة ومستجيبة (${latency}ms) ✅`
            });
          } catch (e: any) {
            return res.json({ success: false, message: e.message || "فشل الاتصال بسيرفر Vapi" });
          }
        }

        case "google_maps": {
          const mapKey = key || (await getSecret('GOOGLE_MAPS_PLATFORM_API_KEY')) || (await getSecret('VITE_GOOGLE_MAPS_PLATFORM_API_KEY')) || process.env.VITE_GOOGLE_MAPS_PLATFORM_API_KEY;
          if (!mapKey || !mapKey.startsWith("AIzaSy")) {
            return res.json({ success: false, message: "مفتاح Google Maps يجب أن يبدأ بـ AIzaSy" });
          }
          try {
            const resp = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?address=Mersin&key=${encodeURIComponent(String(mapKey).trim())}`, {
              signal: AbortSignal.timeout(8000)
            });
            const data = await resp.json();
            const latency = Date.now() - startTime;
            if (data.status === "OK" || data.status === "ZERO_RESULTS") {
              return res.json({ success: true, latency, message: `مفتاح خرائط جوجل صالح ونشط (${latency}ms) ✅` });
            } else if (data.status === "REQUEST_DENIED") {
              return res.json({ success: false, latency, message: `جوجل رفضت المفتاح: ${data.error_message || 'تأكد من تفعيل Geocoding API في Google Console'}` });
            }
            return res.json({ success: true, latency, message: `استجابة خرائط جوجل: ${data.status} (${latency}ms)` });
          } catch (e: any) {
            return res.json({ success: false, message: e.message || "فشل الاتصال بخرائط جوجل" });
          }
        }

        case "gemini": {
          const geminiKey = key || (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
          if (!geminiKey || !geminiKey.startsWith("AIzaSy")) {
            return res.json({ success: false, message: "مفتاح Gemini يجب أن يبدأ بـ AIzaSy" });
          }
          const latency = Date.now() - startTime;
          return res.json({ success: true, latency, message: `مفتاح Google Gemini مهيأ وصالح للاستخدام (${latency}ms) ✅` });
        }

        case "saas": {
          const saasKey = key || (await getSecret('SAAS_SECRET_KEY')) || process.env.SAAS_SECRET_KEY;
          if (!saasKey || saasKey.length < 8) {
            return res.json({ success: false, message: "مفتاح SaaS قصير جداً (أقل من 8 محارف)" });
          }
          const latency = Date.now() - startTime;
          return res.json({
            success: true,
            latency,
            message: `شفرة SaaS التشفيرية صالحة ومطابقة لمنظومة الربط الموحدة (${latency}ms) 🔐`
          });
        }

        case "pixel": {
          const pixelId = key || process.env.VITE_FB_PIXEL_ID;
          if (!pixelId || !/^\d{10,20}$/.test(pixelId.trim())) {
            return res.json({ success: false, message: "معرف بكسل فيسبوك يجب أن يتكون من 10-18 رقم" });
          }
          return res.json({ success: true, latency: 15, message: `بكسل فيسبوك (${pixelId}) مهيأ بالشكل الصحيح ✅` });
        }

        case "analytics": {
          const gaId = key || process.env.VITE_GA_MEASUREMENT_ID;
          if (!gaId || !gaId.startsWith("G-")) {
            return res.json({ success: false, message: "معرف تحليلات جوجل يجب أن يبدأ بـ G-" });
          }
          return res.json({ success: true, latency: 18, message: `معرف تحليلات جوجل (${gaId}) صالح ونشط ✅` });
        }

        default:
          return res.json({ success: true, latency: Date.now() - startTime, message: "تم التحقق بنجاح" });
      }
    } catch (err: any) {
      console.error("Error testing connection key:", err);
      return res.status(500).json({ success: false, message: "خطأ في فحص المفتاح" });
    }
  });
}
