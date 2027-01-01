/**
 * Automated Unit Tests for Phase 1 Critical Subsite & Subscription Fixes
 * Uses strictly in-memory Firestore mocks and a temp working directory (zero production writes).
 * Run via: npm run test:subsites
 */

import express from "express";
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import {
  registerSubsiteRoutes,
  CRITICAL_WRITE_FAILURE_MESSAGE,
  SUBSITE_KEY_CACHE_TTL_MS,
  computeNextSubscriptionEndDate,
  computeSubscriptionStatus,
  computeSubscriptionCounts,
  sortSubsitesByUrgency,
  buildDeterministicRenewalLogId,
  buildDeterministicSubsiteOrderId,
  buildDeterministicEventDocId,
  buildDailyStatsDocId,
  buildAlertStateDocId,
  ALERT_DEDUP_WINDOW_MS,
  validateSafeExternalHttpsUrl,
  probeSubsiteServerHealth,
  isPrivateOrReservedIp,
  getDateKeyInTimeZone,
  CLEANUP_BATCH_LIMIT,
} from "../server/routes/subsiteRoutes";
import { registerPaymentRoutes } from "../server/routes/paymentRoutes";
import { registerAdminVaultRoutes } from "../server/routes/adminVaultRoutes";
import {
  computeNextPacificMidnightReset,
  trackServerFirestoreOp,
  getServerFirestoreMeterSnapshot,
  resetServerFirestoreMeterForTest,
} from "../utils/serverFirestoreMeter";

let passed = 0;
let failed = 0;

function assertTest(name: string, condition: boolean, details?: string) {
  if (condition) {
    passed++;
    console.log(`✅ [PASS] ${name}`);
  } else {
    failed++;
    console.error(`❌ [FAIL] ${name}${details ? ` — ${details}` : ""}`);
  }
}

type DocData = Record<string, any>;

class InMemoryFirestore {
  collections = new Map<string, Map<string, DocData>>();
  failMode: null | "quota" | "error" = null;
  readFailMode: null | "quota" | "error" = null;
  queriedWithWhere: string[] = [];

  private getCol(name: string): Map<string, DocData> {
    let col = this.collections.get(name);
    if (!col) {
      col = new Map<string, DocData>();
      this.collections.set(name, col);
    }
    return col;
  }

  seed(colName: string, docId: string, data: DocData) {
    this.getCol(colName).set(docId, structuredClone(data));
  }

  readDoc(colName: string, docId: string): DocData | undefined {
    const val = this.getCol(colName).get(docId);
    return val ? structuredClone(val) : undefined;
  }

  count(colName: string): number {
    return this.getCol(colName).size;
  }

  private maybeThrowWrite() {
    if (this.failMode === "quota") {
      const err: any = new Error("RESOURCE_EXHAUSTED: Quota exceeded");
      err.code = 8;
      throw err;
    }
    if (this.failMode === "error") {
      const err: any = new Error("UNAVAILABLE: Internal failure");
      err.code = 14;
      throw err;
    }
  }

  private maybeThrowRead() {
    if (this.readFailMode === "quota") {
      const err: any = new Error("RESOURCE_EXHAUSTED: Quota exceeded");
      err.code = 8;
      throw err;
    }
    if (this.readFailMode === "error") {
      const err: any = new Error("UNAVAILABLE: Read failure");
      err.code = 14;
      throw err;
    }
  }

  makeDocRef(colName: string, docId: string) {
    const db = this;
    return {
      id: docId,
      path: `${colName}/${docId}`,
      _colName: colName,
      async get() {
        db.maybeThrowRead();
        const data = db.getCol(colName).get(docId);
        return {
          id: docId,
          exists: data !== undefined,
          data: () => (data ? structuredClone(data) : undefined),
        };
      },
      async set(data: DocData, opts?: { merge?: boolean }) {
        db.maybeThrowWrite();
        const col = db.getCol(colName);
        const existing = opts?.merge && col.has(docId) ? col.get(docId)! : {};
        const next: DocData = { ...existing };
        for (const [k, v] of Object.entries(data || {})) {
          if (v && typeof v === "object" && "operand" in v && typeof (v as any).operand === "number" && (v as any).constructor?.name === "NumericIncrementTransform") {
            next[k] = (typeof existing[k] === "number" ? existing[k] : 0) + (v as any).operand;
          } else {
            next[k] = structuredClone(v);
          }
        }
        col.set(docId, next);
      },
      async create(data: DocData) {
        db.maybeThrowWrite();
        const col = db.getCol(colName);
        if (col.has(docId)) {
          const err: any = new Error("ALREADY_EXISTS: Document already exists");
          err.code = 6;
          throw err;
        }
        col.set(docId, structuredClone(data));
      },
      async update(data: DocData) {
        db.maybeThrowWrite();
        const col = db.getCol(colName);
        if (!col.has(docId)) {
          const err: any = new Error("NOT_FOUND");
          err.code = 5;
          throw err;
        }
        col.set(docId, { ...col.get(docId)!, ...structuredClone(data) });
      },
      async delete() {
        db.maybeThrowWrite();
        db.getCol(colName).delete(docId);
      },
    };
  }

  collection(colName: string) {
    const db = this;
    const makeQuery = (filters: Array<{ field: string; op: string; value: any }> = [], maxLimit?: number) => ({
      where(field: string, op: string, value: any) {
        db.queriedWithWhere.push(`${colName}:${field}`);
        return makeQuery([...filters, { field, op, value }], maxLimit);
      },
      orderBy() {
        return makeQuery(filters, maxLimit);
      },
      limit(n: number) {
        return makeQuery(filters, n);
      },
      async get() {
        db.maybeThrowRead();
        const col = db.getCol(colName);
        const docs: any[] = [];
        for (const [id, data] of col.entries()) {
          const matches = filters.every((f) => {
            if (f.op === "==") return data[f.field] === f.value;
            if (f.op === "<") return data[f.field] !== undefined && data[f.field] < f.value;
            return false;
          });
          if (matches) {
            docs.push({
              id,
              exists: true,
              ref: db.makeDocRef(colName, id),
              data: () => structuredClone(data),
            });
          }
          if (maxLimit !== undefined && docs.length >= maxLimit) break;
        }
        return { empty: docs.length === 0, size: docs.length, docs, forEach: (cb: any) => docs.forEach(cb) };
      },
      count() {
        return {
          async get() {
            db.maybeThrowRead();
            const col = db.getCol(colName);
            let cnt = 0;
            for (const data of col.values()) {
              const matches = filters.every((f) => {
                if (f.op === "==") return data[f.field] === f.value;
                if (f.op === "<") return data[f.field] !== undefined && data[f.field] < f.value;
                return false;
              });
              if (matches) cnt++;
            }
            return { data: () => ({ count: cnt }) };
          },
        };
      },
    });

    return {
      doc(docId?: string) {
        const id = docId || `auto_${crypto.randomBytes(6).toString("hex")}`;
        return db.makeDocRef(colName, id);
      },
      async add(data: DocData) {
        const id = `auto_${crypto.randomBytes(6).toString("hex")}`;
        await db.makeDocRef(colName, id).set(data);
        return { id };
      },
      ...makeQuery(),
    };
  }

  async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    this.maybeThrowWrite();
    const staged: Array<() => void> = [];
    const db = this;
    const tx = {
      async get(refOrQuery: any) {
        if (refOrQuery && !refOrQuery._colName && typeof refOrQuery.get === "function") {
          return await refOrQuery.get();
        }
        const col = db.getCol(refOrQuery._colName);
        const data = col.get(refOrQuery.id);
        return {
          id: refOrQuery.id,
          exists: data !== undefined,
          data: () => (data ? structuredClone(data) : undefined),
        };
      },
      create(ref: any, data: DocData) {
        staged.push(() => {
          const col = db.getCol(ref._colName);
          if (col.has(ref.id)) {
            const err: any = new Error("ALREADY_EXISTS: Document already exists");
            err.code = 6;
            throw err;
          }
          col.set(ref.id, structuredClone(data));
        });
      },
      set(ref: any, data: DocData, opts?: { merge?: boolean }) {
        staged.push(() => {
          const col = db.getCol(ref._colName);
          if (opts?.merge && col.has(ref.id)) {
            col.set(ref.id, { ...col.get(ref.id)!, ...structuredClone(data) });
          } else {
            col.set(ref.id, structuredClone(data));
          }
        });
      },
      update(ref: any, data: DocData) {
        staged.push(() => {
          const col = db.getCol(ref._colName);
          col.set(ref.id, { ...(col.get(ref.id) || {}), ...structuredClone(data) });
        });
      },
      delete(ref: any) {
        staged.push(() => db.getCol(ref._colName).delete(ref.id));
      },
    };
    const result = await fn(tx);
    // Commit staged writes
    for (const op of staged) op();
    return result;
  }

  batch() {
    const db = this;
    const ops: Array<() => void> = [];
    return {
      set(ref: any, data: DocData, opts?: { merge?: boolean }) {
        ops.push(() => {
          const col = db.getCol(ref._colName);
          if (opts?.merge && col.has(ref.id)) {
            col.set(ref.id, { ...col.get(ref.id)!, ...structuredClone(data) });
          } else {
            col.set(ref.id, structuredClone(data));
          }
        });
      },
      update(ref: any, data: DocData) {
        ops.push(() => {
          const col = db.getCol(ref._colName);
          col.set(ref.id, { ...(col.get(ref.id) || {}), ...structuredClone(data) });
        });
      },
      delete(ref: any) {
        ops.push(() => {
          db.getCol(ref._colName).delete(ref.id);
        });
      },
      async commit() {
        db.maybeThrowWrite();
        for (const op of ops) op();
      },
    };
  }
}

async function invokeApp(
  app: express.Express,
  method: "GET" | "POST" | "DELETE",
  urlPath: string,
  opts?: { headers?: Record<string, string>; body?: any }
): Promise<{ status: number; json: any }> {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, "127.0.0.1", async () => {
      try {
        const addr = server.address() as any;
        const resp = await fetch(`http://127.0.0.1:${addr.port}${urlPath}`, {
          method,
          headers: {
            "Content-Type": "application/json",
            ...(opts?.headers || {}),
          },
          body: method === "POST" ? JSON.stringify(opts?.body ?? {}) : undefined,
        });
        const json = await resp.json().catch(() => ({}));
        resolve({ status: resp.status, json });
      } catch (err) {
        reject(err);
      } finally {
        server.close();
      }
    });
  });
}

async function runTests() {
  console.log("\n==============================================================");
  console.log("🛡️ ALAA REKLAM — PHASE 1 SUBSITE & SUBSCRIPTION CRITICAL TESTS");
  console.log("==============================================================\n");

  const origCwd = process.cwd();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "alaa-subsite-test-"));
  const origSaasSecret = process.env.ALAA_SAAS_API_SECRET;
  const origDateNow = Date.now;
  let fakeNowOffsetMs = 0;
  Date.now = () => origDateNow() + fakeNowOffsetMs;

  process.env.ALAA_SAAS_API_SECRET = "saas_master_secret_for_unit_tests_12345";

  try {
    process.chdir(tmpDir);

    // 0. Pure helper unit tests
    const fixedNow = new Date("2026-12-25T10:00:00Z");
    assertTest(
      "computeNextSubscriptionEndDate stacks onto future end date (no lost days on early renewal)",
      computeNextSubscriptionEndDate("2027-01-25", 30, fixedNow) === "2027-02-24",
      computeNextSubscriptionEndDate("2027-01-25", 30, fixedNow)
    );
    assertTest(
      "computeNextSubscriptionEndDate starts from today when current end date is expired",
      computeNextSubscriptionEndDate("2025-01-01", 30, fixedNow) === "2027-01-24",
      computeNextSubscriptionEndDate("2025-01-01", 30, fixedNow)
    );
    assertTest(
      "Deterministic IDs are stable for identical inputs and differ across sites/transactions",
      buildDeterministicSubsiteOrderId("sub_a", "ORD-1") === buildDeterministicSubsiteOrderId("sub_a", "ORD-1") &&
        buildDeterministicSubsiteOrderId("sub_a", "ORD-1") !== buildDeterministicSubsiteOrderId("sub_b", "ORD-1") &&
        buildDeterministicRenewalLogId("TXN-99") === buildDeterministicRenewalLogId("TXN-99") &&
        buildDeterministicRenewalLogId("TXN-99") !== buildDeterministicRenewalLogId("TXN-100")
    );

    // Setup mocked server app
    const db = new InMemoryFirestore();
    const telegramAlerts: Array<{ html: string; tag: string }> = [];
    let quotaCooldownUntil = 0;

    const rawKeyA = "key_subsite_alpha_1234567890abcdef";
    const hashKeyA = crypto.createHash("sha256").update(rawKeyA).digest("hex");
    const rawKeyCatalog = "key_subsite_catalog_1234567890abcd";
    const hashKeyCatalog = crypto.createHash("sha256").update(rawKeyCatalog).digest("hex");

    db.seed("subsites_registry", "sub_alpha", {
      id: "sub_alpha",
      name: "Alpha Subsite",
      origin: "https://alpha.example.com",
      restaurantId: "rest_alpha",
      keyHash: hashKeyA,
      keyLast4: rawKeyA.slice(-4),
      status: "active",
      allowCatalogSync: false,
      createdAt: "2026-01-01T00:00:00Z",
      subscriptionEndDate: "2027-02-01",
    });
    db.seed("subsites_registry", "sub_catalog", {
      id: "sub_catalog",
      name: "Catalog Subsite",
      origin: "https://catalog.example.com",
      restaurantId: "rest_catalog",
      keyHash: hashKeyCatalog,
      keyLast4: rawKeyCatalog.slice(-4),
      status: "active",
      allowCatalogSync: true,
      createdAt: "2026-01-02T00:00:00Z",
    });
    db.seed("subsites_registry", "sub_disabled_match", {
      id: "sub_disabled_match",
      name: "Disabled Match Subsite",
      origin: "https://disabled.example.com",
      restaurantId: "rest_disabled_match",
      keyHash: "",
      keyLast4: "",
      status: "disabled",
      createdAt: "2026-01-03T00:00:00Z",
    });

    db.seed("subscription_requests", "REQ-FAIL-1", {
      id: "REQ-FAIL-1",
      restaurantId: "rest_orphan",
      email: "owner@example.com",
      plan: "monthly",
      status: "pending",
      createdAt: "2026-12-20T00:00:00Z",
    });
    db.seed("subscription_requests", "REQ-OK-ORPHAN", {
      id: "REQ-OK-ORPHAN",
      restaurantId: "rest_orphan_ok",
      email: "owner2@example.com",
      plan: "monthly",
      status: "pending",
      createdAt: "2026-12-21T00:00:00Z",
    });
    db.seed("subscription_requests", "REQ-OK-MATCHED", {
      id: "REQ-OK-MATCHED",
      restaurantId: "rest_disabled_match",
      email: "owner3@example.com",
      plan: "yearly",
      status: "pending",
      createdAt: "2026-12-22T00:00:00Z",
    });

    const app = express();
    app.use(express.json());

    const ctx: any = {
      adminDb: db,
      adminAuth: {
        verifyIdToken: async (token: string) => {
          if (token === "admin_token") return { uid: "admin1", email: "admin@example.com", admin: true };
          throw new Error("invalid token");
        },
      },
      adminProjectId: "test-project",
      getFirestoreQuotaCooldownUntil: () => quotaCooldownUntil,
      setFirestoreQuotaCooldownUntil: (ms: number) => { quotaCooldownUntil = ms; },
      isServerFirestoreQuotaError: (err: any) => err?.code === 8 || String(err?.message || "").includes("RESOURCE_EXHAUSTED"),
      activateServerFirestoreQuotaCooldown: () => { quotaCooldownUntil = Date.now() + 30 * 60 * 1000; },
      safeAdminDb: async (fn: any) => {
        try { return await fn(); } catch { return null; }
      },
      saveDocReliable: async () => true,
      addDocReliable: async () => ({ id: "mock" }),
      cleanUndefined: (o: any) => o,
      requireSuperAdmin: (req: any, res: any, next: any) => {
        if (req.headers.authorization === "Bearer admin_token") {
          req.user = { uid: "admin1", email: "admin@example.com", admin: true };
          return next();
        }
        return res.status(401).json({ error: "Unauthorized" });
      },
      requireRoles: () => (_req: any, _res: any, next: any) => next(),
      resolveUserRoleWithDbFallback: async (decoded: any) => (decoded.admin ? "super_admin" : "customer"),
      getSecret: async () => "",
      sendAdminTelegramAlert: async (html: string, tag: string) => {
        telegramAlerts.push({ html, tag });
        return { sent: true };
      },
      escapeHtml: (s: any) => String(s ?? ""),
      serverCatalogCache: { products: [], updatedAt: 0, source: "mock" },
      loadDiskCatalogSnapshot: () => null,
      subscriptionRequestsRateLimiter: (_req: any, _res: any, next: any) => next(),
      orderTrackRateLimiter: (_req: any, _res: any, next: any) => next(),
      paymentStartRateLimiter: (_req: any, _res: any, next: any) => next(),
      createRateLimiter: () => (_req: any, _res: any, next: any) => next(),
      verifyOrderTrackingToken: () => false,
      getFriendlyServerErrorMessage: () => "error",
      recordSecurityIncident: async () => {},
      subsitesMemoryMap: new Map(),
      renewSubscription: async () => ({ success: false }),
    };

    registerSubsiteRoutes(app, ctx);
    registerPaymentRoutes(app, ctx);

    // 1. Subsite key cannot submit request for another restaurant
    const crossTenantRes = await invokeApp(app, "POST", "/api/v1/saas/renew-subscription", {
      headers: { "x-sync-api-key": rawKeyA },
      body: {
        restaurantId: "rest_other",
        plan: "monthly",
        durationDays: 30,
        transactionId: "TXN-CROSS-1",
        paymentConfirmed: true,
      },
    });
    assertTest(
      "Subsite x-sync-api-key CANNOT submit renewal request for a different restaurantId (403)",
      crossTenantRes.status === 403 &&
        crossTenantRes.json.success === false &&
        crossTenantRes.json.paymentConfirmed === false &&
        db.count("saas_subscription_logs") === 0 &&
        db.count("subscription_requests") === 3,
      `status=${crossTenantRes.status}, logs=${db.count("saas_subscription_logs")}, reqs=${db.count("subscription_requests")}`
    );

    // 1b. Invalid or missing plan rejected with 400 for subsite / SaaS secret callers
    const badPlanRes = await invokeApp(app, "POST", "/api/v1/saas/renew-subscription", {
      headers: { "x-sync-api-key": rawKeyA },
      body: {
        restaurantId: "rest_alpha",
        plan: "weekly",
        transactionId: "TXN-BAD-PLAN",
      },
    });
    const missingPlanRes = await invokeApp(app, "POST", "/api/v1/saas/renew-subscription.php", {
      headers: { "x-saas-api-secret": process.env.ALAA_SAAS_API_SECRET! },
      body: {
        restaurantId: "rest_alpha",
        transactionId: "TXN-MISSING-PLAN",
      },
    });
    assertTest(
      "Subsite / SaaS secret renew-subscription rejects non-monthly/yearly or missing plan with 400",
      badPlanRes.status === 400 &&
        missingPlanRes.status === 400 &&
        db.count("subscription_requests") === 3,
      `badPlan=${badPlanRes.status}, missingPlan=${missingPlanRes.status}`
    );

    // 2. Subsite key creates a PENDING request (HTTP 202) and does NOT renew/mutate restaurants/tenants/merchant_configs/subsites_registry
    telegramAlerts.length = 0;
    const subsiteReq1 = await invokeApp(app, "POST", "/api/v1/saas/renew-subscription", {
      headers: { "x-sync-api-key": rawKeyA },
      body: {
        restaurantId: "rest_alpha",
        plan: "monthly",
        durationDays: 30,
        transactionId: "TXN-ALPHA-REQ-1",
        amount: 500,
        paymentConfirmed: true,
      },
    });
    const req1Id = String(subsiteReq1.json?.requestId || "");
    const req1Doc = req1Id ? db.readDoc("subscription_requests", req1Id) : undefined;
    const alertsAfterReq1 = telegramAlerts.length;

    // Repeated call (including via .php alias) returns the same existing pending request and does NOT alert twice
    const subsiteReq2 = await invokeApp(app, "POST", "/api/v1/saas/renew-subscription.php", {
      headers: { "x-sync-api-key": rawKeyA },
      body: {
        restaurantId: "rest_alpha",
        plan: "yearly",
        transactionId: "TXN-ALPHA-REQ-2",
        amount: 5000,
      },
    });

    assertTest(
      "Subsite x-sync-api-key creates pending subscription_request (HTTP 202), sends 1 Telegram alert, and never mutates subscription dates/subsites",
      subsiteReq1.status === 202 &&
        subsiteReq1.json.success === false &&
        subsiteReq1.json.paymentConfirmed === false &&
        subsiteReq1.json.status === "pending" &&
        Boolean(req1Id) &&
        typeof subsiteReq1.json.message === "string" &&
        subsiteReq1.json.message.includes("بانتظار موافقة") &&
        req1Doc?.id === req1Id &&
        req1Doc?.restaurantId === "rest_alpha" &&
        req1Doc?.plan === "monthly" &&
        req1Doc?.status === "pending" &&
        typeof req1Doc?.createdAt === "string" &&
        req1Doc?.email === "" &&
        req1Doc?.source === "subsite_sync_key" &&
        req1Doc?.paymentReference === "TXN-ALPHA-REQ-1" &&
        req1Doc?.claimedAmount === 500 &&
        db.readDoc("restaurants", "rest_alpha") === undefined &&
        db.count("tenants") === 0 &&
        db.count("merchant_configs") === 0 &&
        db.readDoc("subsites_registry", "sub_alpha")?.subscriptionEndDate === "2027-02-01" &&
        db.count("saas_subscription_logs") === 0 &&
        alertsAfterReq1 === 1,
      `status=${subsiteReq1.status}, body=${JSON.stringify(subsiteReq1.json)}, doc=${JSON.stringify(req1Doc)}, alerts=${alertsAfterReq1}`
    );
    assertTest(
      "Repeated subsite renewal call for same restaurantId returns existing pending requestId and sends no second alert",
      subsiteReq2.status === 202 &&
        subsiteReq2.json.success === false &&
        subsiteReq2.json.paymentConfirmed === false &&
        subsiteReq2.json.status === "pending" &&
        subsiteReq2.json.requestId === req1Id &&
        db.count("subscription_requests") === 4 &&
        telegramAlerts.length === alertsAfterReq1,
      `req1=${req1Id}, req2=${subsiteReq2.json.requestId}, count=${db.count("subscription_requests")}, alerts=${telegramAlerts.length}`
    );

    // 2b. ALAA_SAAS_API_SECRET (.php alias) creates pending request too, and owner can approve it via AdminSubscriptionRequests API
    const saasPendingRes = await invokeApp(app, "POST", "/api/v1/saas/renew-subscription.php", {
      headers: { "x-saas-api-secret": process.env.ALAA_SAAS_API_SECRET! },
      body: {
        restaurantId: "rest_saas_any",
        plan: "yearly",
        email: "owner-saas@example.com",
        amount: 5000,
        paymentReference: "PAY-SAAS-999",
        paymentConfirmed: true,
      },
    });
    const saasReqId = String(saasPendingRes.json?.requestId || "");
    const saasReqDoc = saasReqId ? db.readDoc("subscription_requests", saasReqId) : undefined;
    const saasPendingDup = await invokeApp(app, "POST", "/api/v1/saas/renew-subscription", {
      headers: { "x-saas-api-secret": process.env.ALAA_SAAS_API_SECRET! },
      body: {
        restaurantId: "rest_saas_any",
        plan: "yearly",
        amount: 5000,
        paymentReference: "PAY-SAAS-1000",
      },
    });
    assertTest(
      "ALAA_SAAS_API_SECRET creates single pending request (202) with source/paymentReference/claimedAmount without direct activation",
      saasPendingRes.status === 202 &&
        saasPendingRes.json.success === false &&
        saasPendingRes.json.paymentConfirmed === false &&
        saasPendingRes.json.status === "pending" &&
        Boolean(saasReqId) &&
        saasReqDoc?.email === "owner-saas@example.com" &&
        saasReqDoc?.source === "subsite_saas_secret" &&
        saasReqDoc?.paymentReference === "PAY-SAAS-999" &&
        saasReqDoc?.claimedAmount === 5000 &&
        db.readDoc("restaurants", "rest_saas_any") === undefined &&
        saasPendingDup.status === 202 &&
        saasPendingDup.json.requestId === saasReqId &&
        telegramAlerts.length === 2,
      `status=${saasPendingRes.status}, saasReqDoc=${JSON.stringify(saasReqDoc)}, alerts=${telegramAlerts.length}`
    );

    const approveSaasPending = await invokeApp(app, "POST", `/api/admin/subscription-requests/${saasReqId}/approve`, {
      headers: { Authorization: "Bearer admin_token" },
    });
    assertTest(
      "Owner can approve SaaS-submitted pending request via /api/admin/subscription-requests/:id/approve",
      approveSaasPending.status === 200 &&
        approveSaasPending.json.success === true &&
        db.readDoc("subscription_requests", saasReqId)?.status === "approved" &&
        Boolean(db.readDoc("restaurants", "rest_saas_any")?.subscriptionEndDate),
      `status=${approveSaasPending.status}, reqStatus=${db.readDoc("subscription_requests", saasReqId)?.status}`
    );

    // 2c. Admin direct renewal works cleanly (stacks days, deduplicates transactionId, rejects cross-restaurant transactionId 409)
    const renew1 = await invokeApp(app, "POST", "/api/v1/saas/renew-subscription", {
      headers: { Authorization: "Bearer admin_token" },
      body: {
        restaurantId: "rest_alpha",
        plan: "monthly",
        durationDays: 30,
        transactionId: "TXN-ALPHA-DUP-1",
        paymentConfirmed: true,
      },
    });
    const endDateAfterFirst = db.readDoc("restaurants", "rest_alpha")?.subscriptionEndDate;
    const alertsCountAfterFirstRenew = telegramAlerts.length;

    const renew2 = await invokeApp(app, "POST", "/api/v1/saas/renew-subscription", {
      headers: { Authorization: "Bearer admin_token" },
      body: {
        restaurantId: "rest_alpha",
        plan: "monthly",
        durationDays: 30,
        transactionId: "TXN-ALPHA-DUP-1",
        paymentConfirmed: true,
      },
    });
    const endDateAfterSecond = db.readDoc("restaurants", "rest_alpha")?.subscriptionEndDate;

    const txnConflict = await invokeApp(app, "POST", "/api/v1/saas/renew-subscription", {
      headers: { Authorization: "Bearer admin_token" },
      body: {
        restaurantId: "rest_different_conflict",
        plan: "monthly",
        durationDays: 30,
        transactionId: "TXN-ALPHA-DUP-1",
        paymentConfirmed: true,
      },
    });

    assertTest(
      "Admin direct renewal renews restaurantId and stacks days onto existing future endDate (2027-02-01 + 30 = 2027-03-03)",
      renew1.status === 200 && renew1.json.success === true && endDateAfterFirst === "2027-03-03",
      `status=${renew1.status}, endDate=${endDateAfterFirst}`
    );
    assertTest(
      "Duplicate admin renew-subscription with same transactionId does NOT renew twice or re-alert",
      renew2.status === 200 &&
        renew2.json.duplicate === true &&
        endDateAfterSecond === endDateAfterFirst &&
        telegramAlerts.length === alertsCountAfterFirstRenew,
      `dup=${renew2.json.duplicate}, end=${endDateAfterSecond}`
    );
    assertTest(
      "Reusing same transactionId for a different restaurantId in admin direct renew returns 409 conflict",
      txnConflict.status === 409,
      `status=${txnConflict.status}`
    );

    // 3. Duplicate sync-order does not create two orders + no PII in logs/Telegram
    telegramAlerts.length = 0;
    const orderPayload = {
      subsiteOrderId: "EXT-ORDER-777",
      subsiteOrigin: "https://alpha.example.com",
      subsiteName: "Alpha Subsite",
      customer: {
        name: "SECRET_CUSTOMER_NAME",
        phone: "+905551234567",
        email: "secret-customer@example.com",
        address: "SECRET_STREET_123",
      },
      items: [{ name: "Business Cards", quantity: 1000 }],
    };
    const orderRes1 = await invokeApp(app, "POST", "/api/subsites/sync-order", {
      headers: { "x-sync-api-key": rawKeyA },
      body: orderPayload,
    });
    await new Promise((r) => setTimeout(r, 20));
    const alertsAfterOrder1 = telegramAlerts.length;
    const orderRes2 = await invokeApp(app, "POST", "/api/subsites/sync-order", {
      headers: { "x-sync-api-key": rawKeyA },
      body: orderPayload,
    });
    const combinedAlerts = telegramAlerts.map((a) => a.html).join("\n");
    assertTest(
      "Duplicate sync-order (same site + subsiteOrderId) returns duplicate=true and creates only 1 order",
      orderRes1.status === 200 &&
        orderRes2.status === 200 &&
        orderRes1.json.orderId === orderRes2.json.orderId &&
        orderRes2.json.duplicate === true &&
        db.count("orders") === 1 &&
        telegramAlerts.length === alertsAfterOrder1,
      `id1=${orderRes1.json.orderId}, id2=${orderRes2.json.orderId}, orders=${db.count("orders")}`
    );
    assertTest(
      "sync-order Telegram alert contains zero customer PII (name, phone, email, address)",
      !combinedAlerts.includes("SECRET_CUSTOMER_NAME") &&
        !combinedAlerts.includes("+905551234567") &&
        !combinedAlerts.includes("secret-customer@example.com") &&
        !combinedAlerts.includes("SECRET_STREET_123"),
      combinedAlerts
    );

    // 4. allowCatalogSync gating on catalog-backup and sync-catalog
    const backupDenied = await invokeApp(app, "GET", "/api/subsites/catalog-backup", {
      headers: { "x-sync-api-key": rawKeyA },
    });
    const backupAllowed = await invokeApp(app, "GET", "/api/subsites/catalog-backup", {
      headers: { "x-sync-api-key": rawKeyCatalog },
    });
    const syncCatalogDenied = await invokeApp(app, "POST", "/api/subsites/sync-catalog", {
      headers: { "x-sync-api-key": rawKeyA },
      body: { products: [] },
    });
    assertTest(
      "catalog-backup and sync-catalog return 403 for subsite key without allowCatalogSync=true and allow when true",
      backupDenied.status === 403 && backupAllowed.status === 200 && syncCatalogDenied.status === 403,
      `backupDenied=${backupDenied.status}, backupAllowed=${backupAllowed.status}, syncDenied=${syncCatalogDenied.status}`
    );

    // 5. Approve does NOT create a fake subsite doc using restaurantId, and keeps disabled status when matched
    const approveOrphan = await invokeApp(app, "POST", "/api/admin/subscription-requests/REQ-OK-ORPHAN/approve", {
      headers: { Authorization: "Bearer admin_token" },
    });
    assertTest(
      "approve without matching subsite does NOT create subsites_registry/{restaurantId} and returns subsiteId=null",
      approveOrphan.status === 200 &&
        approveOrphan.json.subsiteId === null &&
        db.readDoc("subsites_registry", "rest_orphan_ok") === undefined &&
        db.readDoc("subscription_requests", "REQ-OK-ORPHAN")?.status === "approved",
      JSON.stringify(approveOrphan.json)
    );

    const approveMatched = await invokeApp(app, "POST", "/api/admin/subscription-requests/REQ-OK-MATCHED/approve", {
      headers: { Authorization: "Bearer admin_token" },
    });
    assertTest(
      "approve WITH matching subsite updates subscriptionEndDate without re-enabling disabled API key status",
      approveMatched.status === 200 &&
        approveMatched.json.subsiteId === "sub_disabled_match" &&
        db.readDoc("subsites_registry", "sub_disabled_match")?.status === "disabled" &&
        Boolean(db.readDoc("subsites_registry", "sub_disabled_match")?.subscriptionEndDate),
      JSON.stringify(db.readDoc("subsites_registry", "sub_disabled_match"))
    );

    // 6. Failed writes return 503 with exact Arabic message, no false success, deduped Telegram alerts, no state mutation
    telegramAlerts.length = 0;
    db.failMode = "quota";
    quotaCooldownUntil = 0;

    const failOrderRes = await invokeApp(app, "POST", "/api/subsites/sync-order", {
      headers: { "x-sync-api-key": rawKeyA },
      body: { ...orderPayload, subsiteOrderId: "EXT-ORDER-FAIL-1" },
    });
    const failOrderRes2 = await invokeApp(app, "POST", "/api/subsites/sync-order", {
      headers: { "x-sync-api-key": rawKeyA },
      body: { ...orderPayload, subsiteOrderId: "EXT-ORDER-FAIL-2" },
    });
    const syncOrderFailAlerts = telegramAlerts.filter((a) => a.tag === "subsite-write-fail-sync-order").length;
    assertTest(
      "Failed sync-order write returns 503 with Arabic message, creates no order, and deduplicates Telegram alert",
      failOrderRes.status === 503 &&
        failOrderRes.json.error === CRITICAL_WRITE_FAILURE_MESSAGE &&
        failOrderRes2.status === 503 &&
        db.count("orders") === 1 &&
        syncOrderFailAlerts === 1,
      `s1=${failOrderRes.status}, msg=${failOrderRes.json.error}, orders=${db.count("orders")}, alerts=${syncOrderFailAlerts}`
    );

    const subReqCountBefore503 = db.count("subscription_requests");
    const failRenewRes = await invokeApp(app, "POST", "/api/v1/saas/renew-subscription", {
      headers: { "x-saas-api-secret": process.env.ALAA_SAAS_API_SECRET! },
      body: {
        restaurantId: "rest_fail_503",
        plan: "monthly",
        durationDays: 30,
        transactionId: "TXN-FAIL-503",
        paymentConfirmed: true,
      },
    });
    const failAdminDirectRes = await invokeApp(app, "POST", "/api/v1/saas/renew-subscription", {
      headers: { Authorization: "Bearer admin_token" },
      body: {
        restaurantId: "rest_alpha",
        plan: "monthly",
        durationDays: 30,
        transactionId: "TXN-ADMIN-FAIL-503",
      },
    });
    const failAdminRenewRes = await invokeApp(app, "POST", "/api/admin/subsites/sub_alpha/renew", {
      headers: { Authorization: "Bearer admin_token" },
      body: { durationDays: 30, plan: "monthly" },
    });
    const failApproveRes = await invokeApp(app, "POST", "/api/admin/subscription-requests/REQ-FAIL-1/approve", {
      headers: { Authorization: "Bearer admin_token" },
    });

    assertTest(
      "Failed renew-subscription (request & admin direct), admin renew, and approve all return 503 and leave DB/memory unchanged",
      failRenewRes.status === 503 &&
        failRenewRes.json.success === false &&
        failRenewRes.json.paymentConfirmed === false &&
        failRenewRes.json.error === CRITICAL_WRITE_FAILURE_MESSAGE &&
        db.count("subscription_requests") === subReqCountBefore503 &&
        failAdminDirectRes.status === 503 &&
        failAdminDirectRes.json.error === CRITICAL_WRITE_FAILURE_MESSAGE &&
        failAdminRenewRes.status === 503 &&
        failAdminRenewRes.json.error === CRITICAL_WRITE_FAILURE_MESSAGE &&
        failApproveRes.status === 503 &&
        failApproveRes.json.error === CRITICAL_WRITE_FAILURE_MESSAGE &&
        db.readDoc("subscription_requests", "REQ-FAIL-1")?.status === "pending" &&
        db.readDoc("restaurants", "rest_alpha")?.subscriptionEndDate === "2027-03-03",
      `renew=${failRenewRes.status}, adminDirect=${failAdminDirectRes.status}, adminRenew=${failAdminRenewRes.status}, approve=${failApproveRes.status}`
    );

    // 7. verifySubsiteKey 60s cache TTL + quota fallback
    db.failMode = null;
    quotaCooldownUntil = 0;

    // Warm cache
    const warmVerify = await ctx.verifySubsiteKey({ headers: { "x-sync-api-key": rawKeyA } });
    assertTest("verifySubsiteKey warms cache for active key", !warmVerify.error && warmVerify.subsite?.id === "sub_alpha");

    // Disable key in Firestore directly (simulating another server instance)
    db.seed("subsites_registry", "sub_alpha", {
      ...db.readDoc("subsites_registry", "sub_alpha")!,
      status: "disabled",
    });

    // Advance past 60s TTL
    fakeNowOffsetMs += SUBSITE_KEY_CACHE_TTL_MS + 1000;
    const afterTtlVerify = await ctx.verifySubsiteKey({ headers: { "x-sync-api-key": rawKeyA } });
    assertTest(
      "verifySubsiteKey rejects disabled key after 60s cache TTL expires",
      afterTtlVerify.error === "disabled",
      JSON.stringify(afterTtlVerify)
    );

    // Test quota fallback on expired cache for sub_catalog
    const warmCat = await ctx.verifySubsiteKey({ headers: { "x-sync-api-key": rawKeyCatalog } });
    assertTest("verifySubsiteKey warms cache for sub_catalog", !warmCat.error && warmCat.subsite?.id === "sub_catalog");
    fakeNowOffsetMs += SUBSITE_KEY_CACHE_TTL_MS + 1000;
    db.readFailMode = "quota";
    const quotaFallbackVerify = await ctx.verifySubsiteKey({ headers: { "x-sync-api-key": rawKeyCatalog } });
    assertTest(
      "verifySubsiteKey falls back to last known cached record when Firestore read fails due to quota",
      !quotaFallbackVerify.error && quotaFallbackVerify.subsite?.id === "sub_catalog",
      JSON.stringify(quotaFallbackVerify)
    );

    // ------------------------------------------------------------------
    // Phase 2 Tests: Live Subsites Dashboard & Status Calculation
    // ------------------------------------------------------------------
    db.readFailMode = null;
    db.failMode = null;
    quotaCooldownUntil = 0;

    // 8. computeSubscriptionStatus in Europe/Istanbul (UTC+3 crosses midnight at 21:00Z)
    const istanbulMidnightPlus30 = new Date("2026-12-25T21:30:00Z"); // 2026-12-26 00:30 TRT
    const sExpiredTz = computeSubscriptionStatus("2026-12-25", istanbulMidnightPlus30);
    const sToday = computeSubscriptionStatus("2026-12-26", istanbulMidnightPlus30);
    const sSoon14 = computeSubscriptionStatus("2027-01-09", istanbulMidnightPlus30);
    const sActive15 = computeSubscriptionStatus("2027-01-10", istanbulMidnightPlus30);
    const sUnknownEmpty = computeSubscriptionStatus("", istanbulMidnightPlus30);
    const sUnknownInvalid = computeSubscriptionStatus("2026-02-31", istanbulMidnightPlus30);

    assertTest(
      "computeSubscriptionStatus respects Europe/Istanbul timezone boundaries (expired/expiring_soon/active/unknown)",
      sExpiredTz.status === "expired" && sExpiredTz.daysRemaining === -1 &&
        sToday.status === "expiring_soon" && sToday.daysRemaining === 0 &&
        sSoon14.status === "expiring_soon" && sSoon14.daysRemaining === 14 &&
        sActive15.status === "active" && sActive15.daysRemaining === 15 &&
        sUnknownEmpty.status === "unknown" && sUnknownEmpty.daysRemaining === null &&
        sUnknownInvalid.status === "unknown" && sUnknownInvalid.daysRemaining === null,
      JSON.stringify({ sExpiredTz, sToday, sSoon14, sActive15, sUnknownEmpty, sUnknownInvalid })
    );

    // 9. Sorting & counts
    const sortedTest = sortSubsitesByUrgency([
      { id: "u", subscriptionStatus: "unknown" as const, daysRemaining: null, createdAt: "2026-01-01" },
      { id: "a", subscriptionStatus: "active" as const, daysRemaining: 40, createdAt: "2026-01-02" },
      { id: "s10", subscriptionStatus: "expiring_soon" as const, daysRemaining: 10, createdAt: "2026-01-03" },
      { id: "s2", subscriptionStatus: "expiring_soon" as const, daysRemaining: 2, createdAt: "2026-01-04" },
      { id: "e1", subscriptionStatus: "expired" as const, daysRemaining: -1, createdAt: "2026-01-05" },
      { id: "e20", subscriptionStatus: "expired" as const, daysRemaining: -20, createdAt: "2026-01-06" },
    ]);
    const countsTest = computeSubscriptionCounts(sortedTest);
    assertTest(
      "sortSubsitesByUrgency puts expired then expiring_soon then active then unknown, and counts match",
      sortedTest.map((x) => x.id).join(",") === "e20,e1,s2,s10,a,u" &&
        countsTest.total === 6 &&
        countsTest.expired === 2 &&
        countsTest.expiring_soon === 2 &&
        countsTest.active === 1 &&
        countsTest.unknown === 1,
      JSON.stringify({ order: sortedTest.map((x) => x.id), countsTest })
    );

    // 10. Empty Firestore + clean temp dir must NOT seed the 3 default subsites
    const emptyTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "alaa-subsites-empty-"));
    try {
      process.chdir(emptyTmpDir);
      const emptyDb = new InMemoryFirestore();
      const emptyApp = express();
      emptyApp.use(express.json());
      const tgSentLog: string[] = [];
      const emptyCtx: any = {
        adminDb: emptyDb,
        adminAuth: { verifyIdToken: async () => ({ uid: "admin_1", email: "fotoalaa21@gmail.com" }) },
        adminProjectId: "test-project",
        safeAdminDb: async (fn: any) => fn(),
        saveDocReliable: async () => {},
        cleanUndefined: (obj: any) => obj,
        requireSuperAdmin: (_req: any, _res: any, next: any) => next(),
        resolveUserRoleWithDbFallback: async () => ({ role: "super_admin" }),
        getSecret: () => "test-secret",
        sendAdminTelegramAlert: async (html: string) => {
          tgSentLog.push(html);
          return { sent: true };
        },
        escapeHtml: (s: string) => s,
        serverCatalogCache: null,
        loadDiskCatalogSnapshot: () => null,
        getFirestoreQuotaCooldownUntil: () => 0,
        activateServerFirestoreQuotaCooldown: () => {},
        isServerFirestoreQuotaError: (e: any) => e?.code === 8,
      };
      registerSubsiteRoutes(emptyApp, emptyCtx);

      const emptyListRes = await invokeApp(emptyApp, "GET", "/api/admin/subsites", {
        headers: { Authorization: "Bearer admin_token" },
      });
      assertTest(
        "Empty Firestore does NOT seed default subsites and returns stale=false",
        emptyListRes.status === 200 &&
          emptyListRes.json.success === true &&
          Array.isArray(emptyListRes.json.subsites) &&
          emptyListRes.json.subsites.length === 0 &&
          emptyListRes.json.stale === false &&
          typeof emptyListRes.json.lastUpdated === "string" &&
          emptyListRes.json.counts?.total === 0,
        JSON.stringify(emptyListRes.json)
      );

      // Seed one expired subsite (even with stored isSubscriptionActive=true) + one expiring_soon + one active
      const pastDate = new Date(Date.now() - 5 * 86_400_000).toISOString().split("T")[0];
      const soonDate = new Date(Date.now() + 7 * 86_400_000).toISOString().split("T")[0];
      const farDate = new Date(Date.now() + 90 * 86_400_000).toISOString().split("T")[0];
      emptyDb.seed("subsites_registry", "s_exp", {
        name: "Expired Site",
        origin: "https://exp.example.com",
        restaurantId: "rest_exp",
        keyHash: "secret_hash_exp",
        keyLast4: "1111",
        status: "active",
        isSubscriptionActive: true,
        subscriptionEndDate: pastDate,
      });
      emptyDb.seed("subsites_registry", "s_soon", {
        name: "Soon Site",
        origin: "https://soon.example.com",
        restaurantId: "rest_soon",
        keyHash: "secret_hash_soon",
        keyLast4: "2222",
        status: "active",
        subscriptionEndDate: soonDate,
      });
      emptyDb.seed("subsites_registry", "s_act", {
        name: "Active Site",
        origin: "https://act.example.com",
        restaurantId: "rest_act",
        keyHash: "secret_hash_act",
        keyLast4: "3333",
        status: "disabled",
        subscriptionEndDate: farDate,
      });

      const liveListRes = await invokeApp(emptyApp, "GET", "/api/admin/subsites", {
        headers: { Authorization: "Bearer admin_token" },
      });
      const liveIds = (liveListRes.json.subsites || []).map((s: any) => s.id);
      const noneHaveKeyHash = (liveListRes.json.subsites || []).every((s: any) => !("keyHash" in s));
      const expItem = (liveListRes.json.subsites || []).find((s: any) => s.id === "s_exp");
      assertTest(
        "GET /api/admin/subsites computes status from subscriptionEndDate (ignoring isSubscriptionActive), strips keyHash, and sorts by urgency",
        liveListRes.status === 200 &&
          liveListRes.json.stale === false &&
          liveIds.join(",") === "s_exp,s_soon,s_act" &&
          expItem?.subscriptionStatus === "expired" &&
          noneHaveKeyHash &&
          liveListRes.json.counts?.expired === 1 &&
          liveListRes.json.counts?.expiring_soon === 1 &&
          liveListRes.json.counts?.active === 1,
        JSON.stringify(liveListRes.json)
      );

      // 11. Firestore read failure marks response stale=true with lastUpdated preserved
      emptyDb.readFailMode = "quota";
      const staleListRes = await invokeApp(emptyApp, "GET", "/api/admin/subsites", {
        headers: { Authorization: "Bearer admin_token" },
      });
      assertTest(
        "GET /api/admin/subsites returns stale=true and preserves lastUpdated when Firestore read fails",
        staleListRes.status === 200 &&
          staleListRes.json.stale === true &&
          staleListRes.json.lastUpdated === liveListRes.json.lastUpdated &&
          staleListRes.json.subsites?.length === 3,
        JSON.stringify(staleListRes.json)
      );
      emptyDb.readFailMode = null;

      // 12. Create returns rawKey once, Toggle / Regenerate-key / Delete work, and quota failures return 503 without mutating memory
      const createRes = await invokeApp(emptyApp, "POST", "/api/admin/subsites", {
        headers: { Authorization: "Bearer admin_token" },
        body: { name: "New Site", origin: "https://new.example.com", restaurantId: "rest_new" },
      });
      const newId = createRes.json.subsite?.id;
      assertTest(
        "POST /api/admin/subsites returns rawKey once and strips keyHash",
        createRes.status === 200 &&
          createRes.json.success === true &&
          typeof createRes.json.rawKey === "string" &&
          createRes.json.rawKey.length === 64 &&
          !("keyHash" in (createRes.json.subsite || {})) &&
          Boolean(emptyDb.readDoc("subsites_registry", newId)),
        JSON.stringify(createRes.json)
      );

      const toggleRes = await invokeApp(emptyApp, "POST", `/api/admin/subsites/${newId}/toggle`, {
        headers: { Authorization: "Bearer admin_token" },
        body: { status: "disabled" },
      });
      assertTest(
        "POST /api/admin/subsites/:id/toggle updates Firestore status",
        toggleRes.status === 200 && emptyDb.readDoc("subsites_registry", newId)?.status === "disabled",
        JSON.stringify(toggleRes.json)
      );

      const regenRes = await invokeApp(emptyApp, "POST", `/api/admin/subsites/${newId}/regenerate-key`, {
        headers: { Authorization: "Bearer admin_token" },
      });
      assertTest(
        "POST /api/admin/subsites/:id/regenerate-key returns new rawKey and updates keyLast4",
        regenRes.status === 200 &&
          typeof regenRes.json.rawKey === "string" &&
          regenRes.json.rawKey !== createRes.json.rawKey &&
          emptyDb.readDoc("subsites_registry", newId)?.keyLast4 === regenRes.json.rawKey.slice(-4),
        JSON.stringify(regenRes.json)
      );

      // Quota failure on delete must return 503 and NOT delete from DB/memory
      emptyDb.failMode = "quota";
      const failCreateRes = await invokeApp(emptyApp, "POST", "/api/admin/subsites", {
        headers: { Authorization: "Bearer admin_token" },
        body: { name: "Fail Site", origin: "https://fail.example.com", restaurantId: "rest_fail" },
      });
      const failDelRes = await invokeApp(emptyApp, "DELETE", `/api/admin/subsites/${newId}`, {
        headers: { Authorization: "Bearer admin_token" },
      });
      assertTest(
        "Failed create/delete return 503 without mutating memory or DB",
        failCreateRes.status === 503 &&
          failCreateRes.json.error === CRITICAL_WRITE_FAILURE_MESSAGE &&
          failDelRes.status === 503 &&
          failDelRes.json.error === CRITICAL_WRITE_FAILURE_MESSAGE &&
          Boolean(emptyDb.readDoc("subsites_registry", newId)) &&
          emptyCtx.subsitesMemoryMap.has(newId),
        JSON.stringify({ failCreate: failCreateRes.status, failDel: failDelRes.status })
      );

      emptyDb.failMode = null;
      const delRes = await invokeApp(emptyApp, "DELETE", `/api/admin/subsites/${newId}`, {
        headers: { Authorization: "Bearer admin_token" },
      });
      assertTest(
        "DELETE /api/admin/subsites/:id deletes from Firestore and memory",
        delRes.status === 200 &&
          !emptyDb.readDoc("subsites_registry", newId) &&
          !emptyCtx.subsitesMemoryMap.has(newId),
        JSON.stringify(delRes.json)
      );

      // ------------------------------------------------------------------
      // Phase 3 Tests: Events, Heartbeat, Monitor Probe & Daily Stats
      // ------------------------------------------------------------------
      const monKeyRaw = crypto.randomBytes(32).toString("hex");
      const monKeyHash = crypto.createHash("sha256").update(monKeyRaw).digest("hex");
      emptyDb.seed("subsites_registry", "sub_mon", {
        name: "Monitored Site",
        origin: "https://mon.example.com",
        restaurantId: "rest_mon",
        keyHash: monKeyHash,
        keyLast4: monKeyRaw.slice(-4),
        status: "active",
      });
      emptyDb.seed("subsites_registry", "sub_disabled", {
        name: "Disabled Site",
        origin: "https://off.example.com",
        restaurantId: "rest_off",
        keyHash: "",
        keyLast4: "",
        status: "disabled",
      });

      tgSentLog.length = 0;

      // 13. /api/subsites/event rejects unknown type (400) and missing eventId (400)
      const badTypeRes = await invokeApp(emptyApp, "POST", "/api/subsites/event", {
        headers: { "x-sync-api-key": monKeyRaw },
        body: { type: "unknown_bogus", eventId: "e_bad_1", message: "hello" },
      });
      const noEventIdRes = await invokeApp(emptyApp, "POST", "/api/subsites/event", {
        headers: { "x-sync-api-key": monKeyRaw },
        body: { type: "error", message: "missing event id" },
      });
      assertTest(
        "POST /api/subsites/event rejects unknown type (400) and missing eventId (400)",
        badTypeRes.status === 400 && noEventIdRes.status === 400,
        JSON.stringify({ badType: badTypeRes.status, noEventId: noEventIdRes.status })
      );

      // 14. New event types accepted, source derived strictly from key identity (ignoring req.body.source), eventId deduplicated
      const tgBeforeEvt = tgSentLog.length;
      const errEvt1 = await invokeApp(emptyApp, "POST", "/api/subsites/event", {
        headers: { "x-sync-api-key": monKeyRaw },
        body: {
          type: "error",
          eventId: "evt-err-001",
          source: "SPOOFED_SOURCE",
          title: "DB Timeout",
          message: "Query failed",
          actorEmail: "secret@customer.example",
        },
      });
      const errEvtDup = await invokeApp(emptyApp, "POST", "/api/subsites/event", {
        headers: { "x-sync-api-key": monKeyRaw },
        body: {
          type: "error",
          eventId: "evt-err-001",
          source: "SPOOFED_SOURCE",
          title: "DB Timeout",
          message: "Query failed",
        },
      });
      const syncFailEvt = await invokeApp(emptyApp, "POST", "/api/subsites/event", {
        headers: { "x-sync-api-key": monKeyRaw },
        body: { type: "sync_failed", eventId: "evt-sync-001", message: "Webhook failed" },
      });
      const quotaEvt = await invokeApp(emptyApp, "POST", "/api/subsites/event", {
        headers: { "x-sync-api-key": monKeyRaw },
        body: { type: "quota_exceeded", eventId: "evt-quota-001", message: "Quota hit" },
      });
      const secEvt = await invokeApp(emptyApp, "POST", "/api/subsites/event", {
        headers: { "x-sync-api-key": monKeyRaw },
        body: { type: "security_alert", eventId: "evt-sec-001", message: "Suspicious burst" },
      });
      const opEvt = await invokeApp(emptyApp, "POST", "/api/subsites/event", {
        headers: { "x-sync-api-key": monKeyRaw },
        body: { type: "operation_failed", eventId: "evt-op-001", message: "Print job failed" },
      });

      const expectedDocId = buildDeterministicEventDocId("sub_mon", "evt-err-001");
      const savedErrDoc = emptyDb.readDoc("subsite_activity_logs", expectedDocId);
      const todayKey = getDateKeyInTimeZone(new Date(), "Europe/Istanbul");
      const statsDoc = emptyDb.readDoc("subsite_daily_stats", buildDailyStatsDocId("sub_mon", todayKey));
      const tgNewCount = tgSentLog.length - tgBeforeEvt;

      assertTest(
        "POST /api/subsites/event accepts new types, ignores spoofed source, omits actorEmail, deduplicates eventId, and increments daily stats once",
        errEvt1.status === 200 &&
          errEvt1.json.duplicate === false &&
          errEvtDup.status === 200 &&
          errEvtDup.json.duplicate === true &&
          syncFailEvt.status === 200 &&
          quotaEvt.status === 200 &&
          secEvt.status === 200 &&
          opEvt.status === 200 &&
          savedErrDoc?.source === "Monitored Site" &&
          !("actorEmail" in (savedErrDoc || {})) &&
          statsDoc?.errors === 4 &&
          statsDoc?.syncFailures === 1 &&
          tgNewCount === 5,
        JSON.stringify({ savedErrDoc, statsDoc, tgNewCount })
      );

      // 15. /api/subsites/heartbeat accepts ONLY subsite key (rejects SAAS secret and admin token) and leaves unmeasured fields null
      const hbSaasRes = await invokeApp(emptyApp, "POST", "/api/subsites/heartbeat", {
        headers: { "x-saas-api-secret": process.env.ALAA_SAAS_API_SECRET || "" },
        body: { serverOk: true },
      });
      const hbAdminRes = await invokeApp(emptyApp, "POST", "/api/subsites/heartbeat", {
        headers: { Authorization: "Bearer admin_token" },
        body: { serverOk: true },
      });
      const hbBadTypeRes = await invokeApp(emptyApp, "POST", "/api/subsites/heartbeat", {
        headers: { "x-sync-api-key": monKeyRaw },
        body: { dbOk: "yes" },
      });
      const hbPartialRes = await invokeApp(emptyApp, "POST", "/api/subsites/heartbeat", {
        headers: { "x-sync-api-key": monKeyRaw },
        body: { serverOk: true },
      });
      const statusAfterHb = emptyDb.readDoc("subsite_status", "sub_mon");
      assertTest(
        "POST /api/subsites/heartbeat requires subsite key only, rejects non-boolean, and does not overwrite unmeasured dbOk/operationsOk",
        hbSaasRes.status === 401 &&
          hbAdminRes.status === 401 &&
          hbBadTypeRes.status === 400 &&
          hbPartialRes.status === 200 &&
          statusAfterHb?.serverOk === true &&
          statusAfterHb?.dbOk === undefined &&
          statusAfterHb?.operationsOk === undefined,
        JSON.stringify({ hbSaas: hbSaasRes.status, hbAdmin: hbAdminRes.status, hbBad: hbBadTypeRes.status, statusAfterHb })
      );

      // 16. /api/subsites/test-ping does NOT modify dbOk or operationsOk
      const pingRes = await invokeApp(emptyApp, "POST", "/api/subsites/test-ping", {
        headers: { "x-sync-api-key": monKeyRaw },
        body: {},
      });
      const statusAfterPing = emptyDb.readDoc("subsite_status", "sub_mon");
      assertTest(
        "POST /api/subsites/test-ping does NOT modify dbOk or operationsOk",
        pingRes.status === 200 &&
          statusAfterPing?.dbOk === undefined &&
          statusAfterPing?.operationsOk === undefined,
        JSON.stringify(statusAfterPing)
      );

      // 17. SSRF URL validator & HTTPS probe block http, internal IPs, private DNS, and redirects
      const allowPub = await validateSafeExternalHttpsUrl("https://mon.example.com", async () => [{ address: "93.184.216.34" }]);
      const blockHttp = await validateSafeExternalHttpsUrl("http://mon.example.com", async () => [{ address: "93.184.216.34" }]);
      const blockLocalhost = await validateSafeExternalHttpsUrl("https://localhost/health");
      const blockMeta = await validateSafeExternalHttpsUrl("https://169.254.169.254/latest/meta-data/");
      const blockPrivateDns = await validateSafeExternalHttpsUrl("https://evil.example.com", async () => [{ address: "10.0.0.5" }]);
      const blockRedirectProbe = await probeSubsiteServerHealth("https://mon.example.com", {
        dnsLookupFn: async () => [{ address: "93.184.216.34" }],
        fetchImpl: (async (_url: any, init: any) => {
          if (init?.redirect !== "manual") {
            throw new Error("redirect must be manual");
          }
          return { status: 302 } as Response;
        }) as typeof fetch,
      });
      assertTest(
        "SSRF-safe HTTPS probe allows public https, blocks http/internal/private DNS, and treats 3xx as serverOk=true with reason=redirect without following",
        allowPub.ok === true &&
          blockHttp.ok === false &&
          blockLocalhost.ok === false &&
          blockMeta.ok === false &&
          blockPrivateDns.ok === false &&
          isPrivateOrReservedIp("::ffff:127.0.0.1") === true &&
          blockRedirectProbe.serverOk === true &&
          blockRedirectProbe.httpStatus === 302 &&
          blockRedirectProbe.reason === "redirect",
        JSON.stringify({ allowPub, blockHttp, blockLocalhost, blockMeta, blockPrivateDns, blockRedirectProbe })
      );

      // 18. /api/internal/monitor-tick enforces MONITOR_TICK_SECRET and checks ONLY active subsites (serverOk only)
      const origMonitorSecret = process.env.MONITOR_TICK_SECRET;
      try {
        delete process.env.MONITOR_TICK_SECRET;
        const tickUnconfRes = await invokeApp(emptyApp, "POST", "/api/internal/monitor-tick");
        process.env.MONITOR_TICK_SECRET = "mon_tick_super_secret_123456";
        const tickUnauthRes = await invokeApp(emptyApp, "POST", "/api/internal/monitor-tick", {
          headers: { "x-monitor-secret": "wrong_secret_123456789" },
        });

        const probedUrls: string[] = [];
        emptyCtx.probeSubsiteServerHealth = async (url: string) => {
          probedUrls.push(url);
          if (url.includes("mon.example.com")) {
            return { serverOk: false, httpStatus: 503, latencyMs: 120, reason: "http_503" };
          }
          return { serverOk: true, httpStatus: 200, latencyMs: 50 };
        };

        const tickOkRes = await invokeApp(emptyApp, "POST", "/api/internal/monitor-tick", {
          headers: { "x-monitor-secret": process.env.MONITOR_TICK_SECRET },
        });
        const monStatusAfterTick = emptyDb.readDoc("subsite_status", "sub_mon");
        assertTest(
          "POST /api/internal/monitor-tick fails closed without secret, rejects wrong secret, probes only active subsites, and leaves dbOk/operationsOk unmeasured",
          tickUnconfRes.status === 503 &&
            tickUnauthRes.status === 401 &&
            tickOkRes.status === 200 &&
            probedUrls.includes("https://mon.example.com") &&
            !probedUrls.includes("https://off.example.com") &&
            monStatusAfterTick?.serverOk === false &&
            monStatusAfterTick?.serverHttpStatus === 503 &&
            monStatusAfterTick?.dbOk === undefined &&
            monStatusAfterTick?.operationsOk === undefined,
          JSON.stringify({ tickUnconf: tickUnconfRes.status, tickUnauth: tickUnauthRes.status, probedUrls, monStatusAfterTick })
        );

        // 19. GET /api/admin/subsites attaches health (unmeasured=null) and today's dailyStats
        const enrichedListRes = await invokeApp(emptyApp, "GET", "/api/admin/subsites", {
          headers: { Authorization: "Bearer admin_token" },
        });
        const monItem = (enrichedListRes.json.subsites || []).find((s: any) => s.id === "sub_mon");
        assertTest(
          "GET /api/admin/subsites includes health tri-states (null when unmeasured) and dailyStats",
          enrichedListRes.status === 200 &&
            monItem?.health?.serverOk === false &&
            monItem?.health?.dbOk === null &&
            monItem?.health?.operationsOk === null &&
            monItem?.health?.syncStatus === "failed" &&
            monItem?.dailyStats?.errors === 4 &&
            monItem?.dailyStats?.syncFailures === 1,
          JSON.stringify(monItem)
        );

        // ------------------------------------------------------------------
        // Phase 4 Tests: Centralized Telegram Alerts & 6h Dedup
        // ------------------------------------------------------------------
        const savedTgLenBeforeP4 = tgSentLog.length;

        // 20. 6h dedup via subsite_alert_state (Firestore + in-memory fallback when quota fails)
        const dupErr2 = await invokeApp(emptyApp, "POST", "/api/subsites/event", {
          headers: { "x-sync-api-key": monKeyRaw },
          body: { type: "error", eventId: "evt-err-002-within-6h", message: "Still failing" },
        });
        const alertStateDoc = emptyDb.readDoc("subsite_alert_state", buildAlertStateDocId("sub_mon", "error"));
        const suppressedWithin6h = tgSentLog.length === savedTgLenBeforeP4;

        // Advance past 6 hours and simulate Firestore quota read failure (memory mirror still works)
        fakeNowOffsetMs += ALERT_DEDUP_WINDOW_MS + 5_000;
        const after6hErr = await invokeApp(emptyApp, "POST", "/api/subsites/event", {
          headers: { "x-sync-api-key": monKeyRaw },
          body: { type: "error", eventId: "evt-err-003-after-6h", message: "Still failing after 6h" },
        });
        const sentAfter6h = tgSentLog.length === savedTgLenBeforeP4 + 1;

        // Now force Firestore read failure during cooldown and ensure memory dedup still suppresses repeat
        emptyDb.readFailMode = "quota";
        const dupErrQuota = await invokeApp(emptyApp, "POST", "/api/subsites/event", {
          headers: { "x-sync-api-key": monKeyRaw },
          body: { type: "error", eventId: "evt-err-004-quota-dedup", message: "Repeat under quota" },
        });
        emptyDb.readFailMode = null;
        const suppressedUnderQuota = tgSentLog.length === savedTgLenBeforeP4 + 1;

        assertTest(
          "subsite_alert_state suppresses duplicate error alerts for 6h, sends after 6h, and keeps deduping in memory during Firestore quota errors",
          dupErr2.status === 200 &&
            Boolean(alertStateDoc) &&
            suppressedWithin6h &&
            after6hErr.status === 200 &&
            sentAfter6h &&
            dupErrQuota.status === 200 &&
            suppressedUnderQuota,
          JSON.stringify({ alertStateDoc, suppressedWithin6h, sentAfter6h, suppressedUnderQuota })
        );

        // 21. Per-subsite ping throttle key (site A ping must NOT suppress site B ping)
        const siteBKeyRaw = crypto.randomBytes(32).toString("hex");
        const siteBKeyHash = crypto.createHash("sha256").update(siteBKeyRaw).digest("hex");
        emptyDb.seed("subsites_registry", "sub_beta_ping", {
          name: "Beta Ping Site",
          origin: "https://beta-ping.example.com",
          restaurantId: "rest_beta_ping",
          keyHash: siteBKeyHash,
          keyLast4: siteBKeyRaw.slice(-4),
          status: "active",
        });
        fakeNowOffsetMs += 120_000;
        const tgBeforePings = tgSentLog.length;
        await invokeApp(emptyApp, "POST", "/api/subsites/test-ping", {
          headers: { "x-sync-api-key": monKeyRaw },
          body: {},
        });
        await new Promise((r) => setTimeout(r, 25));
        const tgAfterPingA = tgSentLog.length;
        await invokeApp(emptyApp, "POST", "/api/subsites/test-ping", {
          headers: { "x-sync-api-key": siteBKeyRaw },
          body: {},
        });
        await new Promise((r) => setTimeout(r, 25));
        const tgAfterPingB = tgSentLog.length;
        assertTest(
          "POST /api/subsites/test-ping throttles per subsite (site A ping does not suppress site B)",
          tgAfterPingA === tgBeforePings + 1 && tgAfterPingB === tgBeforePings + 2,
          JSON.stringify({ tgBeforePings, tgAfterPingA, tgAfterPingB })
        );

        // 22. monitor-tick: 1 failed check does NOT alert site_down; 2 consecutive failed checks DO alert; recovery sends site_recovered
        const twoFailKeyRaw = crypto.randomBytes(32).toString("hex");
        emptyDb.seed("subsites_registry", "sub_twofail", {
          name: "TwoFail Site",
          origin: "https://twofail.example.com",
          restaurantId: "rest_twofail",
          keyHash: crypto.createHash("sha256").update(twoFailKeyRaw).digest("hex"),
          keyLast4: twoFailKeyRaw.slice(-4),
          status: "active",
        });
        let twoFailShouldPass = false;
        emptyCtx.probeSubsiteServerHealth = async (url: string) => {
          if (url.includes("twofail.example.com")) {
            return twoFailShouldPass
              ? { serverOk: true, httpStatus: 200, latencyMs: 42 }
              : { serverOk: false, httpStatus: 502, latencyMs: 95, reason: "http_502" };
          }
          return { serverOk: true, httpStatus: 200, latencyMs: 40 };
        };
        const countDownAlerts = () => tgSentLog.filter((m) => m.includes("TwoFail Site") && m.includes("توقف موقع فرعي")).length;
        const countUpAlerts = () => tgSentLog.filter((m) => m.includes("TwoFail Site") && m.includes("عودة موقع فرعي")).length;

        // Clear any prior serverOk on sub_mon by making others pass
        await invokeApp(emptyApp, "POST", "/api/internal/monitor-tick", {
          headers: { "x-monitor-secret": process.env.MONITOR_TICK_SECRET },
        });
        const downAfter1 = countDownAlerts();
        const statusFail1 = emptyDb.readDoc("subsite_status", "sub_twofail");

        await invokeApp(emptyApp, "POST", "/api/internal/monitor-tick", {
          headers: { "x-monitor-secret": process.env.MONITOR_TICK_SECRET },
        });
        const downAfter2 = countDownAlerts();
        const statusFail2 = emptyDb.readDoc("subsite_status", "sub_twofail");

        // 3rd consecutive failure inside 6h must be suppressed
        await invokeApp(emptyApp, "POST", "/api/internal/monitor-tick", {
          headers: { "x-monitor-secret": process.env.MONITOR_TICK_SECRET },
        });
        const downAfter3 = countDownAlerts();

        // Recovery must reset consecutiveServerFailures and send site_recovered
        twoFailShouldPass = true;
        await invokeApp(emptyApp, "POST", "/api/internal/monitor-tick", {
          headers: { "x-monitor-secret": process.env.MONITOR_TICK_SECRET },
        });
        const upAfterRec = countUpAlerts();
        const statusRecovered = emptyDb.readDoc("subsite_status", "sub_twofail");

        assertTest(
          "monitor-tick alerts site_down strictly after 2 consecutive failures, deduplicates within 6h, and sends site_recovered on recovery",
          downAfter1 === 0 &&
            statusFail1?.consecutiveServerFailures === 1 &&
            downAfter2 === 1 &&
            statusFail2?.consecutiveServerFailures === 2 &&
            downAfter3 === 1 &&
            upAfterRec === 1 &&
            statusRecovered?.consecutiveServerFailures === 0,
          JSON.stringify({ downAfter1, downAfter2, downAfter3, upAfterRec, statusFail1, statusFail2, statusRecovered })
        );

        // 23. Subscription milestones: 14 days, 3 days, expired (<= 0 days), deduped per subscriptionEndDate
        const dayKeyPlus = (days: number) =>
          getDateKeyInTimeZone(new Date(new Date().getTime() + days * 86_400_000), "Europe/Istanbul");
        emptyDb.seed("subsites_registry", "sub_m14", {
          name: "Sub14 Site",
          origin: "https://m14.example.com",
          restaurantId: "rest_m14",
          keyHash: "",
          keyLast4: "",
          status: "disabled",
          subscriptionEndDate: dayKeyPlus(14),
        });
        emptyDb.seed("subsites_registry", "sub_m3", {
          name: "Sub3 Site",
          origin: "https://m3.example.com",
          restaurantId: "rest_m3",
          keyHash: "",
          keyLast4: "",
          status: "disabled",
          subscriptionEndDate: dayKeyPlus(3),
        });
        emptyDb.seed("subsites_registry", "sub_m0", {
          name: "Sub0 Site",
          origin: "https://m0.example.com",
          restaurantId: "rest_m0",
          keyHash: "",
          keyLast4: "",
          status: "disabled",
          subscriptionEndDate: dayKeyPlus(0),
        });

        const milestoneTick1 = await invokeApp(emptyApp, "POST", "/api/internal/monitor-tick", {
          headers: { "x-monitor-secret": process.env.MONITOR_TICK_SECRET },
        });
        const milestoneTick2 = await invokeApp(emptyApp, "POST", "/api/internal/monitor-tick", {
          headers: { "x-monitor-secret": process.env.MONITOR_TICK_SECRET },
        });
        const m1 = milestoneTick1.json.subscriptionAlertsSent || [];
        const m2 = milestoneTick2.json.subscriptionAlertsSent || [];
        assertTest(
          "monitor-tick alerts subscription milestones (14d, 3d, expired) once per cycle without spamming",
          m1.some((x: any) => x.subsiteId === "sub_m14" && x.alertType === "sub_expiring_14d") &&
            m1.some((x: any) => x.subsiteId === "sub_m3" && x.alertType === "sub_expiring_3d") &&
            m1.some((x: any) => x.subsiteId === "sub_m0" && x.alertType === "sub_expired") &&
            !m2.some((x: any) => x.subsiteId === "sub_m14") &&
            !m2.some((x: any) => x.subsiteId === "sub_m3") &&
            !m2.some((x: any) => x.subsiteId === "sub_m0"),
          JSON.stringify({ m1, m2 })
        );

        // 24. Security alerts in verifySubsiteKey: disabled key attempt + 5 repeated invalid keys (no raw key leaked!)
        const disabledKeyRaw = crypto.randomBytes(32).toString("hex");
        emptyDb.seed("subsites_registry", "sub_sec_off", {
          name: "Disabled Key Site",
          origin: "https://sec-off.example.com",
          restaurantId: "rest_sec_off",
          keyHash: crypto.createHash("sha256").update(disabledKeyRaw).digest("hex"),
          keyLast4: disabledKeyRaw.slice(-4),
          status: "disabled",
        });
        const tgBeforeSec = tgSentLog.length;
        const disabledRes = await invokeApp(emptyApp, "POST", "/api/subsites/heartbeat", {
          headers: { "x-sync-api-key": disabledKeyRaw },
          body: { serverOk: true },
        });
        await new Promise((r) => setTimeout(r, 25));

        const bogusRawKey = "SUPER_INVALID_KEY_DO_NOT_LEAK_999999";
        for (let i = 0; i < 5; i++) {
          await invokeApp(emptyApp, "POST", "/api/subsites/heartbeat", {
            headers: { "x-sync-api-key": bogusRawKey },
            body: { serverOk: true },
          });
        }
        await new Promise((r) => setTimeout(r, 25));
        const secAlerts = tgSentLog.slice(tgBeforeSec);
        const sawDisabledKeyAlert = secAlerts.some((m) => m.includes("مفتاح موقع معطّل") && m.includes("Disabled Key Site"));
        const sawInvalidKeyBurst = secAlerts.some((m) => m.includes("محاولات متكررة بمفتاح API غير صحيح"));
        const leakedRawKey = secAlerts.some((m) => m.includes(bogusRawKey) || m.includes(disabledKeyRaw));
        assertTest(
          "verifySubsiteKey alerts on disabled key use and >=5 invalid key attempts without leaking raw API keys",
          disabledRes.status === 401 && sawDisabledKeyAlert && sawInvalidKeyBurst && !leakedRawKey,
          JSON.stringify({ disabledStatus: disabledRes.status, sawDisabledKeyAlert, sawInvalidKeyBurst, leakedRawKey })
        );

        // 25. POST /api/admin/subsites/test-alert sends real Telegram test message & reports failures honestly
        const testAlertOk = await invokeApp(emptyApp, "POST", "/api/admin/subsites/test-alert", {
          headers: { Authorization: "Bearer admin_token" },
        });
        assertTest(
          "POST /api/admin/subsites/test-alert dispatches Telegram test alert for Super Admin",
          testAlertOk.status === 200 && testAlertOk.json.success === true && testAlertOk.json.sent === true,
          JSON.stringify(testAlertOk.json)
        );

        // 26. Zero customer PII across all Telegram alerts sent during tests
        const anyPiiLeaked = tgSentLog.some(
          (m) => m.includes("secret@customer.example") || m.includes(bogusRawKey) || m.includes(disabledKeyRaw)
        );
        assertTest(
          "Zero customer PII or raw API keys leaked into any Telegram alert",
          !anyPiiLeaked,
          "Found sensitive data in Telegram alert log"
        );

        // ------------------------------------------------------------------
        // Phase 5 Tests: Quota Meter, Dynamic Reset, Standard Limits & Cleanup
        // ------------------------------------------------------------------
        // 27. Dynamic Pacific-midnight reset -> 11:00 TRT in winter (PST) & 10:00 TRT in summer (PDT)
        const winterReset = computeNextPacificMidnightReset(new Date("2026-01-15T12:00:00Z"));
        const summerReset = computeNextPacificMidnightReset(new Date("2026-07-15T12:00:00Z"));
        assertTest(
          "computeNextPacificMidnightReset calculates 11:00 TRT in winter (PST) and 10:00 TRT in summer (PDT)",
          winterReset.istanbulTimeLabel === "11:00" &&
            winterReset.pacificOffsetLabel === "PST (UTC-8)" &&
            summerReset.istanbulTimeLabel === "10:00" &&
            summerReset.pacificOffsetLabel === "PDT (UTC-7)",
          JSON.stringify({ winterReset, summerReset })
        );

        // 28. Backend per-instance in-memory Firestore usage meter
        resetServerFirestoreMeterForTest();
        trackServerFirestoreOp("catalog-hydration:limit-500", "read", 120);
        trackServerFirestoreOp("supplier-costs:products-all", "read", 120);
        trackServerFirestoreOp("media:webp-upgrade-products-all", "write", 15);
        trackServerFirestoreOp("monitor-tick:cleanup-sso-codes", "delete", 4);
        const meterSnap = getServerFirestoreMeterSnapshot();
        assertTest(
          "serverFirestoreMeter tracks reads/writes/deletes per route accurately and marks backend_instance_memory scope",
          meterSnap.scope === "backend_instance_memory" &&
            meterSnap.totalReads === 240 &&
            meterSnap.totalWrites === 15 &&
            meterSnap.totalDeletes === 4 &&
            meterSnap.routes[0]?.route === "catalog-hydration:limit-500",
          JSON.stringify(meterSnap)
        );

        // 29. Daily bounded retention cleanup in monitor-tick (runs once/day, max 400 batch, protects core collections)
        const cleanupDb = new InMemoryFirestore();
        const cleanupApp = express();
        cleanupApp.use(express.json());
        const cleanupCtx: any = {
          ...emptyCtx,
          adminDb: cleanupDb,
          probeSubsiteServerHealth: async () => ({ serverOk: true, httpStatus: 200, latencyMs: 30 }),
        };
        registerSubsiteRoutes(cleanupApp, cleanupCtx);

        const old40Iso = new Date(Date.now() - 40 * 86_400_000).toISOString();
        const recent5Iso = new Date(Date.now() - 5 * 86_400_000).toISOString();
        const old100Date = getDateKeyInTimeZone(new Date(Date.now() - 100 * 86_400_000), "Europe/Istanbul");
        const recent10Date = getDateKeyInTimeZone(new Date(Date.now() - 10 * 86_400_000), "Europe/Istanbul");

        cleanupDb.seed("subsite_activity_logs", "act_old", { createdAt: old40Iso, type: "ping" });
        cleanupDb.seed("subsite_activity_logs", "act_new", { createdAt: recent5Iso, type: "ping" });
        cleanupDb.seed("admin_notifications", "act_old", { createdAt: old40Iso, category: "subsite_sync" });
        cleanupDb.seed("admin_notifications", "notif_other_old", { createdAt: old40Iso, category: "order_alert" });
        cleanupDb.seed("admin_notifications", "act_new", { createdAt: recent5Iso, category: "subsite_sync" });
        cleanupDb.seed("subsite_daily_stats", "stat_old", { date: old100Date, orders: 2 });
        cleanupDb.seed("subsite_daily_stats", "stat_new", { date: recent10Date, orders: 5 });
        cleanupDb.seed("sso_codes", "sso_expired", { expiresAt: new Date().getTime() - 5000, used: false });
        cleanupDb.seed("sso_codes", "sso_valid", { expiresAt: new Date().getTime() + 60_000, used: false });
        // Protected collections MUST never be deleted
        cleanupDb.seed("orders", "ord_keep", { createdAt: old40Iso });
        cleanupDb.seed("products", "prod_keep", { createdAt: old40Iso });
        cleanupDb.seed("users", "user_keep", { createdAt: old40Iso });
        cleanupDb.seed("saas_subscription_logs", "sublog_keep", { createdAt: old40Iso });
        cleanupDb.seed("subsites_registry", "sub_keep", {
          name: "Keep Subsite",
          origin: "https://keep.example.com",
          restaurantId: "rest_keep",
          keyHash: "",
          keyLast4: "",
          status: "disabled",
        });

        // Seed 405 old activity logs to verify CLEANUP_BATCH_LIMIT (400) cap
        for (let i = 0; i < 405; i++) {
          cleanupDb.seed("subsite_activity_logs", `act_bulk_${i}`, { createdAt: old40Iso, type: "ping" });
        }

        cleanupDb.queriedWithWhere.length = 0;
        const cleanupTick1 = await invokeApp(cleanupApp, "POST", "/api/internal/monitor-tick", {
          headers: { "x-monitor-secret": process.env.MONITOR_TICK_SECRET },
        });
        const cleanupTick2 = await invokeApp(cleanupApp, "POST", "/api/internal/monitor-tick", {
          headers: { "x-monitor-secret": process.env.MONITOR_TICK_SECRET },
        });
        const c1 = cleanupTick1.json.cleanup;
        const c2 = cleanupTick2.json.cleanup;
        const queriedAdminNotifsByDate = cleanupDb.queriedWithWhere.some((q) => q.startsWith("admin_notifications:"));

        assertTest(
          "monitor-tick daily cleanup deletes expired logs/stats/sso_codes within 400 cap, deletes matching admin_notifications IDs without querying by date, keeps core docs, and runs once per day",
          c1?.ran === true &&
            c1.deleted.subsite_activity_logs === CLEANUP_BATCH_LIMIT &&
            c1.deleted.admin_notifications === CLEANUP_BATCH_LIMIT &&
            c1.deleted.subsite_daily_stats === 1 &&
            c1.deleted.sso_codes === 1 &&
            !queriedAdminNotifsByDate &&
            !cleanupDb.readDoc("admin_notifications", "act_old") &&
            c2?.ran === false &&
            Boolean(cleanupDb.readDoc("subsite_activity_logs", "act_new")) &&
            Boolean(cleanupDb.readDoc("admin_notifications", "notif_other_old")) &&
            Boolean(cleanupDb.readDoc("admin_notifications", "act_new")) &&
            Boolean(cleanupDb.readDoc("subsite_daily_stats", "stat_new")) &&
            Boolean(cleanupDb.readDoc("sso_codes", "sso_valid")) &&
            Boolean(cleanupDb.readDoc("orders", "ord_keep")) &&
            Boolean(cleanupDb.readDoc("products", "prod_keep")) &&
            Boolean(cleanupDb.readDoc("users", "user_keep")) &&
            Boolean(cleanupDb.readDoc("saas_subscription_logs", "sublog_keep")) &&
            cleanupDb.count("subsites_registry") === 1,
          JSON.stringify({ c1, c2, queriedAdminNotifsByDate })
        );

        // 31. Empty subsitesMemoryMap + ALAA_SAAS_API_SECRET renewal finds subsite by restaurantId inside transaction and updates subscriptionEndDate
        const coldTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "alaa-cold-mem-"));
        const prevCwdForCold = process.cwd();
        try {
          process.chdir(coldTmpDir);
          const coldDb = new InMemoryFirestore();
          coldDb.seed("subsites_registry", "sub_cold_mem", {
            id: "sub_cold_mem",
            name: "Cold Memory Subsite",
            origin: "https://cold.example.com",
            restaurantId: "rest_cold_mem",
            keyHash: "",
            keyLast4: "",
            status: "active",
            subscriptionEndDate: "2027-02-10",
            createdAt: "2026-01-01T00:00:00Z",
          });
          const coldApp = express();
          coldApp.use(express.json());
          const coldCtx: any = {
            ...emptyCtx,
            adminDb: coldDb,
            adminAuth: {
              verifyIdToken: async (token: string) => {
                if (token === "admin_token") return { uid: "admin_1", email: "fotoalaa21@gmail.com", admin: true };
                throw new Error("invalid token");
              },
            },
            resolveUserRoleWithDbFallback: async (decoded: any) => (decoded?.admin ? "super_admin" : "customer"),
            subsitesMemoryMap: new Map(),
          };
          registerSubsiteRoutes(coldApp, coldCtx);
          // Explicitly guarantee memory map is empty before renewal
          coldCtx.subsitesMemoryMap.clear();
          const coldSaasReqRes = await invokeApp(coldApp, "POST", "/api/v1/saas/renew-subscription", {
            headers: { "x-saas-api-secret": process.env.ALAA_SAAS_API_SECRET! },
            body: {
              restaurantId: "rest_cold_mem",
              plan: "monthly",
              durationDays: 30,
              transactionId: "TXN-COLD-REQ-1",
              paymentConfirmed: true,
            },
          });
          const subsiteUntouchedAfterSaasReq = coldDb.readDoc("subsites_registry", "sub_cold_mem")?.subscriptionEndDate;

          const coldRenewRes = await invokeApp(coldApp, "POST", "/api/v1/saas/renew-subscription", {
            headers: { Authorization: "Bearer admin_token" },
            body: {
              restaurantId: "rest_cold_mem",
              plan: "monthly",
              durationDays: 30,
              transactionId: "TXN-COLD-MEM-1",
              paymentConfirmed: true,
            },
          });
          const coldSubsiteAfter = coldDb.readDoc("subsites_registry", "sub_cold_mem");
          assertTest(
            "renew-subscription with empty memory map: ALAA_SAAS_API_SECRET queues pending request (202) without touching subsite, while admin direct renew finds subsite in Firestore and updates subscriptionEndDate",
            coldSaasReqRes.status === 202 &&
              subsiteUntouchedAfterSaasReq === "2027-02-10" &&
              coldRenewRes.status === 200 &&
              coldRenewRes.json.success === true &&
              coldRenewRes.json.subsiteUpdated === true &&
              coldSubsiteAfter?.subscriptionEndDate === "2027-03-12",
            JSON.stringify({
              saasStatus: coldSaasReqRes.status,
              subsiteUntouchedAfterSaasReq,
              status: coldRenewRes.status,
              body: coldRenewRes.json,
              coldSubsiteAfter,
            })
          );
        } finally {
          process.chdir(prevCwdForCold);
          try {
            fs.rmSync(coldTmpDir, { recursive: true, force: true });
          } catch {}
        }

        // 32. booking_created event increments bookings counter in subsite_daily_stats and deduplicates repeat eventId
        const bookingBefore =
          emptyDb.readDoc("subsite_daily_stats", buildDailyStatsDocId("sub_mon", todayKey))?.bookings || 0;
        const bookingEvt1 = await invokeApp(emptyApp, "POST", "/api/subsites/event", {
          headers: { "x-sync-api-key": monKeyRaw },
          body: { type: "booking_created", eventId: "evt-booking-001", message: "New booking created" },
        });
        const bookingEvtDup = await invokeApp(emptyApp, "POST", "/api/subsites/event", {
          headers: { "x-sync-api-key": monKeyRaw },
          body: { type: "booking_created", eventId: "evt-booking-001", message: "New booking created" },
        });
        const bookingAfter =
          emptyDb.readDoc("subsite_daily_stats", buildDailyStatsDocId("sub_mon", todayKey))?.bookings || 0;
        assertTest(
          "POST /api/subsites/event accepts booking_created and increments daily bookings counter once",
          bookingEvt1.status === 200 &&
            bookingEvt1.json.duplicate === false &&
            bookingEvtDup.status === 200 &&
            bookingEvtDup.json.duplicate === true &&
            bookingAfter === bookingBefore + 1,
          JSON.stringify({ bookingBefore, bookingAfter, bookingEvt1: bookingEvt1.json, bookingEvtDup: bookingEvtDup.json })
        );

        // 30. /api/admin/firestore-quota returns Standard limits (20,000 writes), databaseIsNamed, nextQuotaReset, backendMeter
        const origVaultCwd = process.cwd();
        const vaultTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "alaa-quota-test-"));
        try {
          fs.writeFileSync(
            path.join(vaultTmpDir, "firebase-applet-config.json"),
            JSON.stringify({
              projectId: "test-proj",
              firestoreDatabaseId: "named-test-db",
            }),
            "utf8"
          );
          process.chdir(vaultTmpDir);
          const quotaApp = express();
          quotaApp.use(express.json());
          registerAdminVaultRoutes(quotaApp, {
            ...emptyCtx,
            adminDb: emptyDb,
            adminProjectId: "test-proj",
            adminDatabaseId: "named-test-db",
            trackServerFirestoreOp,
            getServerFirestoreMeterSnapshot,
          });
          const quotaRes = await invokeApp(quotaApp, "GET", "/api/admin/firestore-quota", {
            headers: { Authorization: "Bearer admin_token" },
          });
          assertTest(
            "GET /api/admin/firestore-quota returns 20,000 dailyWrites, databaseIsNamed=true, dynamic nextQuotaReset, and backendMeter",
            quotaRes.status === 200 &&
              quotaRes.json.sparkLimits?.dailyReads === 50000 &&
              quotaRes.json.sparkLimits?.dailyWrites === 20000 &&
              quotaRes.json.sparkLimits?.dailyDeletes === 20000 &&
              quotaRes.json.databaseIsNamed === true &&
              Boolean(quotaRes.json.nextQuotaReset?.istanbulTimeLabel) &&
              quotaRes.json.backendMeter?.scope === "backend_instance_memory",
            JSON.stringify(quotaRes.json)
          );
        } finally {
          process.chdir(origVaultCwd);
          try {
            fs.rmSync(vaultTmpDir, { recursive: true, force: true });
          } catch {}
        }
      } finally {
        if (origMonitorSecret === undefined) delete process.env.MONITOR_TICK_SECRET;
        else process.env.MONITOR_TICK_SECRET = origMonitorSecret;
      }
    } finally {
      process.chdir(tmpDir);
      try {
        fs.rmSync(emptyTmpDir, { recursive: true, force: true });
      } catch {}
    }
  } finally {
    Date.now = origDateNow;
    if (origSaasSecret === undefined) delete process.env.ALAA_SAAS_API_SECRET;
    else process.env.ALAA_SAAS_API_SECRET = origSaasSecret;
    process.chdir(origCwd);
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }

  console.log("\n--------------------------------------------------------------");
  console.log(`🛡️ SUBSITE CRITICAL TEST SUMMARY: ${passed} Passed | ${failed} Failed`);
  console.log("--------------------------------------------------------------\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test suite crashed:", err);
  process.exit(1);
});
