import express from "express";
import type { ServerContext } from "../context";
import { extractPrivateFinancialFields, SENSITIVE_PRODUCT_FINANCIAL_KEYS } from "../../utils/productFinancialIsolation";

export function registerSupplierCostsRoutes(app: express.Express, ctx: ServerContext) {
  const {
    adminDb,
    requireAdmin,
    requireRoles,
    getFriendlyServerErrorMessage,
    isServerFirestoreQuotaError,
    activateServerFirestoreQuotaCooldown,
    trackServerFirestoreOp,
  } = ctx;

  // 🔐 Authenticated Admin/Finance Supplier & Wholesale Costs Endpoint (RAM-cached 5m, 0 client quota reads)
  // Merges legacy /products/{id}/private_financials/costs + /products/{id}.variants[] costs + /settings/supplierCosts (+ shards)
  // so 100% of product & variant wholesale prices and suppliers are ALWAYS visible even before one-time migration runs.
  const SERVER_SUPPLIER_COSTS_TTL_MS = 5 * 60 * 1000;
  let serverSupplierCostsCache: {
    costs: Record<string, Record<string, any>>;
    productCount: number;
    pricedProductCount: number;
    variantCostCount: number;
    updatedAt: number;
    source: string;
  } | null = null;
  let serverSupplierCostsInFlight: Promise<NonNullable<typeof serverSupplierCostsCache>> | null = null;

  const invalidateServerSupplierCostsCache = () => {
    serverSupplierCostsCache = null;
  };

  const mergeSupplierCostEntry = (
    base: Record<string, any> | undefined,
    incoming: Record<string, any> | undefined
  ): Record<string, any> => {
    const merged: Record<string, any> = { ...(base || {}) };
    if (!incoming || typeof incoming !== 'object') return merged;
    for (const [k, v] of Object.entries(incoming)) {
      if (k === 'variantFinancials' && v && typeof v === 'object') {
        const nextVarMap: Record<string, Record<string, any>> = { ...(merged.variantFinancials || {}) };
        for (const [vk, vv] of Object.entries(v as Record<string, any>)) {
          if (vv && typeof vv === 'object') {
            nextVarMap[vk] = { ...(nextVarMap[vk] || {}), ...vv };
          }
        }
        if (Object.keys(nextVarMap).length > 0) {
          merged.variantFinancials = nextVarMap;
        }
        continue;
      }
      if (v === undefined || v === null || v === '') continue;
      // Do not overwrite a positive numeric wholesale cost with 0 from a sparse/unhydrated entry
      if (typeof v === 'number' && v === 0 && typeof merged[k] === 'number' && merged[k] > 0) {
        continue;
      }
      merged[k] = v;
    }
    return merged;
  };

  const buildCompleteSupplierCostsFromDb = async () => {
    if (!adminDb) {
      throw new Error("اتصال قاعدة البيانات على السيرفر غير مهيأ حالياً.");
    }
    const SHARD_ID_RE = /^supplierCosts_[0-9]+$/;
    const mergedCosts: Record<string, Record<string, any>> = {};
    let variantCostCount = 0;

    // 1. Read products collection to recover legacy top-level & variant-level wholesale costs/suppliers
    const productsSnap = await adminDb.collection('products').get();
    trackServerFirestoreOp?.("supplier-costs:products-all", "read", Math.max(1, productsSnap.size));
    for (const pDoc of productsSnap.docs) {
      const pData = pDoc.data() || {};
      const topExtracted = extractPrivateFinancialFields(pData);
      if (topExtracted) {
        mergedCosts[pDoc.id] = mergeSupplierCostEntry(mergedCosts[pDoc.id], topExtracted);
      }
      if (Array.isArray(pData.variants) && pData.variants.length > 0) {
        const varMap: Record<string, Record<string, any>> = {};
        for (const v of pData.variants) {
          if (!v || typeof v !== 'object') continue;
          const vPriv: Record<string, any> = {};
          let vHas = false;
          for (const key of SENSITIVE_PRODUCT_FINANCIAL_KEYS) {
            const val = v[key];
            if (val !== undefined && val !== null && val !== '') {
              if (Array.isArray(val) && val.length === 0) continue;
              vPriv[key] = val;
              vHas = true;
            }
          }
          if (vHas) {
            const vKey = String(v.id || v.sku || '').trim();
            if (vKey) {
              varMap[vKey] = vPriv;
              variantCostCount++;
            }
          }
        }
        if (Object.keys(varMap).length > 0) {
          mergedCosts[pDoc.id] = mergeSupplierCostEntry(mergedCosts[pDoc.id], { variantFinancials: varMap });
        }
      }
    }

    // 2. Read ALL legacy private_financials/costs subcollection docs in a single collectionGroup query
    const pfSnap = await adminDb.collectionGroup('private_financials').get();
    for (const pfDoc of pfSnap.docs) {
      const prodId = pfDoc.ref.parent.parent?.id;
      if (!prodId) continue;
      const extracted = extractPrivateFinancialFields(pfDoc.data() || {});
      if (extracted) {
        mergedCosts[prodId] = mergeSupplierCostEntry(mergedCosts[prodId], extracted);
      }
    }

    // 3. Layer consolidated settings/supplierCosts (+ any shards) on top so newest edits always win
    const primarySnap = await adminDb.collection('settings').doc('supplierCosts').get();
    if (primarySnap.exists) {
      const primaryData = primarySnap.data() || {};
      const absorbConsolidated = (docRaw: Record<string, any>) => {
        const mapObj = docRaw.costs && typeof docRaw.costs === 'object' ? docRaw.costs : docRaw;
        for (const [rawKey, entry] of Object.entries(mapObj)) {
          if (
            rawKey === 'updatedAt' || rawKey === 'migratedAt' || rawKey === 'count' ||
            rawKey === 'chunkCount' || rawKey === 'sharded' || rawKey === 'shardIds' ||
            rawKey === 'shardCount' || rawKey === 'shardIndex' || rawKey === 'totalBytes' || rawKey === 'maxDocBytes'
          ) {
            continue;
          }
          const extracted = extractPrivateFinancialFields(entry as Record<string, any>);
          if (extracted) {
            mergedCosts[rawKey] = mergeSupplierCostEntry(mergedCosts[rawKey], extracted);
          }
        }
      };
      absorbConsolidated(primaryData);
      const shardIds: string[] = Array.isArray(primaryData.shardIds)
        ? primaryData.shardIds.filter((id: unknown): id is string => typeof id === 'string' && SHARD_ID_RE.test(id))
        : [];
      if (shardIds.length > 0) {
        const shardRefs = shardIds.map((sid) => adminDb.collection('settings').doc(sid));
        const shardSnaps = await adminDb.getAll(...shardRefs);
        for (const sSnap of shardSnaps) {
          if (sSnap.exists) absorbConsolidated(sSnap.data() || {});
        }
      }
    }

    let pricedProductCount = 0;
    for (const entry of Object.values(mergedCosts)) {
      const hasTopPrice =
        Number(entry.costPriceTRY) > 0 ||
        Number(entry.costPriceUSD) > 0 ||
        Number(entry.supplierTurmatsanCostTRY) > 0 ||
        Number(entry.supplierSentezCostTRY) > 0 ||
        Number(entry.supplierToramanCostTRY) > 0 ||
        Number(entry.supplierVinilturkCostTRY) > 0 ||
        Number(entry.supplierVinilturkCostUSD) > 0 ||
        Number(entry.supplierTeknobaskiCostTRY) > 0 ||
        Number(entry.supplierTeknobaskiCostUSD) > 0 ||
        Number(entry.supplierPrestijCostTRY) > 0 ||
        Number(entry.supplierPrestijCostUSD) > 0 ||
        Number(entry.supplierRifCostTRY) > 0 ||
        Number(entry.supplierRifCostUSD) > 0;
      const hasVarPrice =
        entry.variantFinancials &&
        Object.values(entry.variantFinancials).some(
          (vv: any) =>
            Number(vv?.costPriceTRY) > 0 ||
            Number(vv?.costPriceUSD) > 0 ||
            Number(vv?.supplierTurmatsanCostTRY) > 0 ||
            Number(vv?.supplierSentezCostTRY) > 0 ||
            Number(vv?.supplierToramanCostTRY) > 0 ||
            Number(vv?.supplierVinilturkCostTRY) > 0 ||
            Number(vv?.supplierTeknobaskiCostTRY) > 0 ||
            Number(vv?.supplierPrestijCostTRY) > 0 ||
            Number(vv?.supplierRifCostTRY) > 0
        );
      if (hasTopPrice || hasVarPrice) pricedProductCount++;
    }

    return {
      costs: mergedCosts,
      productCount: Object.keys(mergedCosts).length,
      pricedProductCount,
      variantCostCount,
      updatedAt: Date.now(),
      source: 'merged_live_db',
    };
  };

  app.get("/api/admin/supplier-costs", requireRoles(['super_admin', 'accountant', 'finance']), async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    const callerRole = (req as any).user?.role;
    if (!['super_admin', 'accountant', 'finance'].includes(callerRole)) {
      return res.status(403).json({
        success: false,
        error: "تم رفض الوصول: أسعار الجملة وتكاليف الموردين مقصورة على المدير العام والمحاسبة فقط.",
      });
    }
    if (!adminDb) {
      return res.status(503).json({
        success: false,
        error: "اتصال قاعدة البيانات على السيرفر غير مهيأ حالياً.",
      });
    }
    try {
      const forceRefresh = req.query.refresh === '1' || req.query.nocache === '1';
      const now = Date.now();
      if (
        !forceRefresh &&
        serverSupplierCostsCache &&
        now - serverSupplierCostsCache.updatedAt < SERVER_SUPPLIER_COSTS_TTL_MS
      ) {
        return res.json({
          success: true,
          cached: true,
          ...serverSupplierCostsCache,
        });
      }
      if (!serverSupplierCostsInFlight || forceRefresh) {
        serverSupplierCostsInFlight = buildCompleteSupplierCostsFromDb()
          .then((result) => {
            serverSupplierCostsCache = result;
            return result;
          })
          .finally(() => {
            serverSupplierCostsInFlight = null;
          });
      }
      const data = await serverSupplierCostsInFlight;
      return res.json({
        success: true,
        cached: false,
        ...data,
      });
    } catch (err: any) {
      console.error("❌ [GET /api/admin/supplier-costs] Error:", err);
      return res.status(500).json({
        success: false,
        error: getFriendlyServerErrorMessage(err, "تعذر جلب أسعار الجملة والموردين من قاعدة البيانات."),
      });
    }
  });

  // 🔐 Super-Admin One-Time Migration: Consolidate /products/{id}/private_financials/costs -> /settings/supplierCosts (+ <800KB shards)
  app.post("/api/admin/migrate-supplier-costs", requireAdmin, async (req, res) => {
    invalidateServerSupplierCostsCache();
    const callerRole = (req as any).user?.role;
    if (callerRole !== 'super_admin') {
      return res.status(403).json({
        success: false,
        error: "تم رفض الوصول: هذه العملية مقصورة على المدير العام (super_admin) فقط.",
      });
    }

    if (!adminDb) {
      return res.status(503).json({
        success: false,
        error: "اتصال قاعدة البيانات على السيرفر غير مهيأ حالياً.",
      });
    }

    const MAX_ALLOWED_BYTES = 800 * 1024; // 800 KB hard ceiling requested
    const SAFE_SHARD_TARGET_BYTES = 750 * 1024; // Leave 50 KB headroom for Firestore metadata/overhead
    const SHARD_ID_RE = /^supplierCosts_[0-9]+$/;

    try {
      const productsSnap = await adminDb.collection('products').select().get();
      trackServerFirestoreOp?.("supplier-costs:migrate-products-select", "read", Math.max(1, productsSnap.size));
      const totalProducts = productsSnap.size;

      const migratedCosts: Record<string, Record<string, any>> = {};
      let migratedCount = 0;
      let skippedCount = 0;

      const docRefs = productsSnap.docs.map((pDoc) =>
        adminDb.collection('products').doc(pDoc.id).collection('private_financials').doc('costs')
      );

      // Batch read in chunks of 100 using adminDb.getAll(...) — NEVER deletes any legacy doc
      const chunkSize = 100;
      for (let i = 0; i < docRefs.length; i += chunkSize) {
        const chunkRefs = docRefs.slice(i, i + chunkSize);
        if (chunkRefs.length === 0) continue;
        const snapshots = await adminDb.getAll(...chunkRefs);
        trackServerFirestoreOp?.("supplier-costs:migrate-private-financials", "read", Math.max(1, snapshots.length));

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
          if (!productId) {
            skippedCount += 1;
            continue;
          }

          migratedCosts[productId] = data;
          migratedCount += 1;
        }
      }

      // Check existing consolidated document (+ any existing shards) to merge safely and guarantee < 800KB per doc
      const mergedAllCosts: Record<string, Record<string, any>> = {};
      const existingPrimarySnap = await adminDb.collection('settings').doc('supplierCosts').get();
      if (existingPrimarySnap.exists) {
        const existingData = existingPrimarySnap.data() || {};
        if (existingData.costs && typeof existingData.costs === 'object') {
          for (const [k, v] of Object.entries(existingData.costs)) {
            if (v && typeof v === 'object') mergedAllCosts[k] = v as Record<string, any>;
          }
        }
        const existingShardIds: string[] = Array.isArray(existingData.shardIds)
          ? existingData.shardIds.filter((id: unknown): id is string => typeof id === 'string' && SHARD_ID_RE.test(id))
          : [];
        if (existingShardIds.length > 0) {
          const existingShardRefs = existingShardIds.map((sid) => adminDb.collection('settings').doc(sid));
          const existingShardSnaps = await adminDb.getAll(...existingShardRefs);
          for (const sSnap of existingShardSnaps) {
            if (!sSnap.exists) continue;
            const sData = sSnap.data() || {};
            if (sData.costs && typeof sData.costs === 'object') {
              for (const [k, v] of Object.entries(sData.costs)) {
                if (v && typeof v === 'object') mergedAllCosts[k] = v as Record<string, any>;
              }
            }
          }
        }
      }

      // Apply newly migrated entries on top of existing consolidated entries (merge semantics, zero data loss)
      for (const [k, v] of Object.entries(migratedCosts)) {
        mergedAllCosts[k] = v;
      }

      const nowIso = new Date().toISOString();
      const totalMergedEntries = Object.keys(mergedAllCosts).length;
      const singleDocCandidate = {
        costs: mergedAllCosts,
        count: totalMergedEntries,
        sharded: false,
        shardIds: [] as string[],
        shardCount: 1,
        migratedAt: nowIso,
        updatedAt: nowIso,
      };
      const singleDocBytes = Buffer.byteLength(JSON.stringify(singleDocCandidate), 'utf8');

      if (singleDocBytes <= SAFE_SHARD_TARGET_BYTES) {
        // Fits safely inside 1 single document (< 750KB, well below 800KB ceiling)
        const finalPayload = {
          costs: migratedCosts,
          count: totalMergedEntries,
          sharded: false,
          shardIds: [] as string[],
          shardCount: 1,
          totalBytes: singleDocBytes,
          maxDocBytes: singleDocBytes,
          migratedAt: nowIso,
          updatedAt: nowIso,
        };
        await adminDb.collection('settings').doc('supplierCosts').set(finalPayload, { merge: true });

        return res.json({
          success: true,
          totalProducts,
          migratedCount,
          skippedCount,
          totalConsolidatedCount: totalMergedEntries,
          documentSizeBytes: singleDocBytes,
          maxDocSizeBytes: singleDocBytes,
          maxAllowedBytes: MAX_ALLOWED_BYTES,
          sharded: false,
          shardCount: 1,
          shardIds: ['supplierCosts'],
          migratedAt: nowIso,
        });
      }

      // Approaching/exceeding 800KB -> automatically partition into multiple < 750KB shard documents
      const chunks: Array<Record<string, Record<string, any>>> = [{}];
      let currentChunkBytes = 512; // Reserve overhead for metadata fields
      for (const [prodId, costData] of Object.entries(mergedAllCosts)) {
        const entryBytes = Buffer.byteLength(JSON.stringify({ [prodId]: costData }), 'utf8') + 16;
        if (currentChunkBytes + entryBytes > SAFE_SHARD_TARGET_BYTES && Object.keys(chunks[chunks.length - 1]).length > 0) {
          chunks.push({});
          currentChunkBytes = 512;
        }
        chunks[chunks.length - 1][prodId] = costData;
        currentChunkBytes += entryBytes;
      }

      const extraShardIds: string[] = [];
      let totalBytesAcrossShards = 0;
      let maxDocBytes = 0;

      // Write shards 1..N-1 first so primary pointer always references ready documents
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
        totalBytesAcrossShards += shardBytes;
        if (shardBytes > maxDocBytes) maxDocBytes = shardBytes;
        await adminDb.collection('settings').doc(shardId).set(shardPayload, {
          mergeFields: ['costs', 'shardIndex', 'count', 'migratedAt', 'updatedAt'],
        });
      }

      const primaryPayload = {
        costs: chunks[0],
        count: totalMergedEntries,
        chunkCount: Object.keys(chunks[0]).length,
        sharded: true,
        shardIds: extraShardIds,
        shardCount: chunks.length,
        migratedAt: nowIso,
        updatedAt: nowIso,
      };
      const primaryBytes = Buffer.byteLength(JSON.stringify(primaryPayload), 'utf8');
      totalBytesAcrossShards += primaryBytes;
      if (primaryBytes > maxDocBytes) maxDocBytes = primaryBytes;

      await adminDb.collection('settings').doc('supplierCosts').set(
        {
          ...primaryPayload,
          totalBytes: totalBytesAcrossShards,
          maxDocBytes,
        },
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

      return res.json({
        success: true,
        totalProducts,
        migratedCount,
        skippedCount,
        totalConsolidatedCount: totalMergedEntries,
        documentSizeBytes: totalBytesAcrossShards,
        maxDocSizeBytes: maxDocBytes,
        maxAllowedBytes: MAX_ALLOWED_BYTES,
        sharded: true,
        shardCount: chunks.length,
        shardIds: ['supplierCosts', ...extraShardIds],
        migratedAt: nowIso,
      });
    } catch (err: any) {
      if (isServerFirestoreQuotaError(err)) {
        activateServerFirestoreQuotaCooldown(err);
        return res.status(429).json({
          success: false,
          quotaExhausted: true,
          error: "تعذّر ترحيل تكاليف الموردين لأن حصة قاعدة البيانات اليومية منتهية (RESOURCE_EXHAUSTED). يرجى المحاولة بعد تجدد الحصة.",
        });
      }
      const errMsg = String(err?.message || err || '');
      if (err?.code === 7 || errMsg.includes('PERMISSION_DENIED')) {
        return res.status(403).json({
          success: false,
          error: "تعذّر الوصول إلى قاعدة البيانات من السيرفر (PERMISSION_DENIED). يرجى التحقق من صلاحيات حساب الخدمة في IAM.",
        });
      }
      console.error("❌ [migrate-supplier-costs] Migration error:", err);
      return res.status(500).json({
        success: false,
        error: "حدث خطأ غير متوقع أثناء ترحيل تكاليف الموردين.",
      });
    }
  });

  ctx.invalidateServerSupplierCostsCache = invalidateServerSupplierCostsCache;
}
