import express from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import type { ServerContext } from "../context";
import { PRODUCTS_DB, CATEGORIES } from "../../constants";

export function registerSubsiteRoutes(app: express.Express, ctx: ServerContext) {
  const {
    adminDb,
    adminAuth,
    adminProjectId,
    safeAdminDb,
    saveDocReliable,
    cleanUndefined,
    requireSuperAdmin,
    resolveUserRoleWithDbFallback,
    getSecret,
    sendAdminTelegramAlert,
    escapeHtml,
    serverCatalogCache,
    loadDiskCatalogSnapshot,
  } = ctx;

  // =========================================================================
  // 🌐 RESILIENT LOCAL & CLOUD SUBSITES REGISTRY STORE
  // Guarantees zero-failure subsite listing, sync, and key validation
  // =========================================================================
  interface SubsiteRecord {
    id: string;
    name: string;
    origin: string;
    restaurantId: string;
    keyHash: string;
    keyLast4: string;
    status: 'active' | 'disabled';
    createdAt: string;
    isSubscriptionActive?: boolean;
    subscriptionPlan?: string;
    subscriptionEndDate?: string;
    lastRenewedAt?: string;
    latestInvoiceNumber?: string;
    latestPaidAmount?: number;
    currency?: string;
  }

  const SUBSITES_FILE = path.join(process.cwd(), "subsites_registry.json");
  const subsitesMemoryMap = new Map<string, SubsiteRecord>();

  function getInitialDefaultSubsites(): SubsiteRecord[] {
    return [
      {
        id: 'sub_menu_qr',
        name: 'منصة القائمة الرقمية (Alaa QR Menu SaaS)',
        origin: 'https://menu.alaareklam.com',
        restaurantId: 'rest_menu_main',
        keyHash: '',
        keyLast4: '',
        status: 'disabled',
        createdAt: '2026-08-15T10:00:00Z',
        isSubscriptionActive: true,
        subscriptionPlan: 'yearly',
        subscriptionEndDate: '2027-08-15',
        currency: 'TRY'
      },
      {
        id: 'sub_b2b_corp',
        name: 'بوابة الشركات والطلبات الكبرى (Alaa B2B Corporate)',
        origin: 'https://b2b.alaareklam.com',
        restaurantId: 'rest_b2b_main',
        keyHash: '',
        keyLast4: '',
        status: 'disabled',
        createdAt: '2026-08-20T12:00:00Z',
        isSubscriptionActive: true,
        subscriptionPlan: 'yearly',
        subscriptionEndDate: '2027-08-20',
        currency: 'TRY'
      },
      {
        id: 'sub_ist_branch',
        name: 'متجر فرع إسطنبول السريع (Istanbul Express Branch)',
        origin: 'https://istanbul.alaareklam.com',
        restaurantId: 'rest_ist_express',
        keyHash: '',
        keyLast4: '',
        status: 'disabled',
        createdAt: '2026-08-25T14:00:00Z',
        isSubscriptionActive: true,
        subscriptionPlan: 'yearly',
        subscriptionEndDate: '2027-08-25',
        currency: 'TRY'
      }
    ];
  }

  function loadSubsitesFromDisk(): void {
    try {
      if (fs.existsSync(SUBSITES_FILE)) {
        const content = fs.readFileSync(SUBSITES_FILE, 'utf-8');
        const parsed = JSON.parse(content);
        if (Array.isArray(parsed) && parsed.length > 0) {
          parsed.forEach(item => {
            if (item && item.id) subsitesMemoryMap.set(item.id, item);
          });
          return;
        }
      }
    } catch (_) {}

    // Seed defaults if empty
    const defaults = getInitialDefaultSubsites();
    defaults.forEach(item => subsitesMemoryMap.set(item.id, item));
    saveSubsitesToDisk();
  }

  function saveSubsitesToDisk(): void {
    try {
      const list = Array.from(subsitesMemoryMap.values());
      fs.writeFileSync(SUBSITES_FILE, JSON.stringify(list, null, 2), 'utf-8');
    } catch (err) {
      console.warn("⚠️ Failed to write subsites_registry.json to disk:", err);
    }
  }

  // Load immediately
  loadSubsitesFromDisk();

  async function getSubsitesList(): Promise<SubsiteRecord[]> {
    try {
      const snapshot = await safeAdminDb(async () => {
        return await adminDb.collection("subsites_registry").orderBy("createdAt", "desc").get();
      });
      if (snapshot && !snapshot.empty) {
        snapshot.docs.forEach(doc => {
          const data = { id: doc.id, ...doc.data() } as SubsiteRecord;
          subsitesMemoryMap.set(doc.id, data);
        });
        saveSubsitesToDisk();
      }
    } catch (_) {}

    return Array.from(subsitesMemoryMap.values()).sort((a, b) => 
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  }

  // 🛡️ Helper: Verify Subsite Sync Key strictly via `x-sync-api-key` header and SHA-256 timingSafeEqual
  async function verifySubsiteKey(req: express.Request): Promise<{ subsite?: any; error?: string }> {
    const apiKey = typeof req.headers["x-sync-api-key"] === "string"
      ? req.headers["x-sync-api-key"].trim()
      : "";

    try {
      if (apiKey.length >= 16) {
        const computedHash = crypto.createHash('sha256').update(apiKey).digest('hex');
        const computedBuf = Buffer.from(computedHash, 'hex');

        // 1. Check local in-memory registry first
        for (const record of subsitesMemoryMap.values()) {
          if (record.keyHash && record.keyHash.length === 64) {
            const recordBuf = Buffer.from(record.keyHash, 'hex');
            if (recordBuf.length === computedBuf.length && crypto.timingSafeEqual(recordBuf, computedBuf)) {
              if (record.status !== 'active') return { error: "disabled" };
              return { subsite: record };
            }
          }
        }

        // 2. Query Firestore via safeAdminDb
        const snapshot = await safeAdminDb(async () => {
          return await adminDb.collection("subsites_registry").where("keyHash", "==", computedHash).get();
        });

        if (snapshot && !snapshot.empty) {
          const doc = snapshot.docs[0];
          const record = { id: doc.id, ...doc.data() } as SubsiteRecord;
          subsitesMemoryMap.set(doc.id, record);
          saveSubsitesToDisk();

          if (record.status !== 'active') {
            return { error: "disabled" };
          }
          return { subsite: record };
        }
      }

      // 3. Verified Admin Bearer token check
      const isAdmin = await checkIsAdminQuiet(req);
      if (isAdmin) {
        return { subsite: { id: 'admin_session', name: 'Admin Dashboard', status: 'active' } };
      }

      return { error: "missing" };
    } catch (err) {
      console.warn("[verifySubsiteKey] Exception handled:", err);
      return { error: "error" };
    }
  }

  // 🛡️ Helper: Silent Admin check to see if request has a valid Admin Token
  async function checkIsAdminQuiet(req: express.Request): Promise<boolean> {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!idToken) return false;
    try {
      const decoded = await adminAuth.verifyIdToken(idToken);
      const userRole = await resolveUserRoleWithDbFallback(decoded);
      return userRole === 'super_admin' || decoded.admin === true;
    } catch {
      return false;
    }
  }

  // 🛡️ Helper: Verify shared server-to-server SaaS secret (ALAA_SAAS_API_SECRET / SAAS_SECRET_KEY)
  // Always constant-time via SHA-256 + timingSafeEqual. Fails closed if secret is unset or < 16 chars.
  async function verifySaasApiSecret(req: express.Request): Promise<boolean> {
    const authHeader = typeof req.headers.authorization === "string" ? req.headers.authorization.trim() : "";
    const bearerCandidate = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const candidates = [
      typeof req.headers["x-saas-api-secret"] === "string" ? req.headers["x-saas-api-secret"].trim() : "",
      typeof req.headers["x-printshop-webhook-secret"] === "string" ? req.headers["x-printshop-webhook-secret"].trim() : "",
      typeof req.headers["x-sync-api-key"] === "string" ? req.headers["x-sync-api-key"].trim() : "",
      bearerCandidate,
    ].filter((c) => c.length >= 16);

    if (candidates.length === 0) return false;

    const secretCandidates: string[] = [];
    const envAlaa = (process.env.ALAA_SAAS_API_SECRET || "").trim();
    const envSaas = (process.env.SAAS_SECRET_KEY || "").trim();
    if (envAlaa.length >= 16) secretCandidates.push(envAlaa);
    if (envSaas.length >= 16) secretCandidates.push(envSaas);

    if (typeof getSecret === "function") {
      try {
        const vaultAlaa = (await getSecret("ALAA_SAAS_API_SECRET") || "").trim();
        if (vaultAlaa.length >= 16 && !secretCandidates.includes(vaultAlaa)) secretCandidates.push(vaultAlaa);
      } catch (_) {}
      try {
        const vaultSaas = (await getSecret("SAAS_SECRET_KEY") || "").trim();
        if (vaultSaas.length >= 16 && !secretCandidates.includes(vaultSaas)) secretCandidates.push(vaultSaas);
      } catch (_) {}
    }

    if (secretCandidates.length === 0) return false;

    for (const expected of secretCandidates) {
      const expectedBuf = crypto.createHash("sha256").update(expected).digest();
      for (const provided of candidates) {
        const providedBuf = crypto.createHash("sha256").update(provided).digest();
        if (expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf)) {
          return true;
        }
      }
    }

    return false;
  }

  function sanitizeSafeId(value: unknown, maxLen = 128): string {
    if (typeof value !== "string") return "";
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > maxLen) return "";
    if (!/^[a-zA-Z0-9_.:@-]+$/.test(trimmed)) return "";
    return trimmed;
  }

  function sanitizeSlug(value: unknown): string {
    if (typeof value !== "string") return "";
    const trimmed = value.trim().toLowerCase();
    if (!trimmed || trimmed.length > 120) return "";
    if (!/^[a-z0-9_-]+$/.test(trimmed)) return "";
    return trimmed;
  }

  // =========================================================================
  // 🔐 ONE-TIME SSO CODE STORE (60s TTL, Hashed SHA-256 Only, Single-Use)
  // =========================================================================
  interface SsoCodeRecord {
    uid: string;
    ownerUid: string;
    email: string;
    emailVerified: boolean;
    name: string;
    role: "master" | "owner";
    isMaster: boolean;
    slug: string;
    targetOrigin: string;
    used: boolean;
    createdAt: number;
    expiresAt: number;
    usedAt?: string;
  }

  const SSO_CODE_TTL_MS = 60_000;
  const ssoCodesMemoryMap = new Map<string, SsoCodeRecord>();
  const ssoIssueThrottleMap = new Map<string, number[]>();

  function pruneExpiredSsoCodes(nowMs: number): void {
    if (ssoCodesMemoryMap.size > 500) {
      for (const [k, v] of ssoCodesMemoryMap.entries()) {
        if (v.used || nowMs > v.expiresAt) ssoCodesMemoryMap.delete(k);
      }
    }
    if (ssoIssueThrottleMap.size > 500) {
      for (const [uid, timestamps] of ssoIssueThrottleMap.entries()) {
        const recent = timestamps.filter((t) => nowMs - t < SSO_CODE_TTL_MS);
        if (recent.length === 0) ssoIssueThrottleMap.delete(uid);
        else ssoIssueThrottleMap.set(uid, recent);
      }
    }
  }

  // =========================================================================
  // 🔔 SUBSITE ACTIVITY & NOTIFICATIONS STORE (In-App Feed + Telegram Alerts)
  // =========================================================================
  type SubsiteEventType =
    | "ping"
    | "sso_issue"
    | "sso_verify"
    | "subscription_renew"
    | "order_sync"
    | "tenant_registered"
    | "subsite_created"
    | "subsite_toggled"
    | "subsite_deleted";

  interface SubsiteActivityLog {
    id: string;
    type: SubsiteEventType;
    title: string;
    message: string;
    source: string;
    actorEmail?: string;
    read: boolean;
    telegramSent: boolean;
    createdAt: string;
  }

  const MAX_ACTIVITY_LOGS = 100;
  const subsiteActivityLogs: SubsiteActivityLog[] = [];
  const telegramEventThrottleMap = new Map<string, number>();
  const subsiteEventRateMap = new Map<string, number[]>();

  function safeEsc(val: unknown): string {
    const str = String(val ?? "");
    return typeof escapeHtml === "function"
      ? escapeHtml(str)
      : str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  async function recordSubsiteEvent(params: {
    type: SubsiteEventType;
    title: string;
    message: string;
    source?: string;
    actorEmail?: string;
    sendTelegram?: boolean;
    telegramThrottleKey?: string;
    telegramThrottleMs?: number;
  }): Promise<SubsiteActivityLog> {
    const nowIso = new Date().toISOString();
    const id = "sub_evt_" + crypto.randomBytes(6).toString("hex");
    let shouldSendTelegram = Boolean(params.sendTelegram) && typeof sendAdminTelegramAlert === "function";

    if (shouldSendTelegram && params.telegramThrottleKey && params.telegramThrottleMs) {
      const nowMs = Date.now();
      const lastSent = telegramEventThrottleMap.get(params.telegramThrottleKey) || 0;
      if (nowMs - lastSent < params.telegramThrottleMs) {
        shouldSendTelegram = false;
      } else {
        telegramEventThrottleMap.set(params.telegramThrottleKey, nowMs);
      }
    }

    const logEntry: SubsiteActivityLog = {
      id,
      type: params.type,
      title: String(params.title || "").slice(0, 160),
      message: String(params.message || "").slice(0, 500),
      source: String(params.source || "subsite").slice(0, 120),
      ...(params.actorEmail ? { actorEmail: String(params.actorEmail).slice(0, 150) } : {}),
      read: false,
      telegramSent: false,
      createdAt: nowIso,
    };

    subsiteActivityLogs.unshift(logEntry);
    if (subsiteActivityLogs.length > MAX_ACTIVITY_LOGS) {
      subsiteActivityLogs.length = MAX_ACTIVITY_LOGS;
    }

    if (shouldSendTelegram) {
      const iconMap: Record<SubsiteEventType, string> = {
        ping: "📡",
        sso_issue: "🔑",
        sso_verify: "✅",
        subscription_renew: "💳",
        order_sync: "📦",
        tenant_registered: "🏪",
        subsite_created: "🌐",
        subsite_toggled: "🔄",
        subsite_deleted: "🗑️",
      };
      const tgHtml =
        `${iconMap[params.type] || "🔔"} <b>${safeEsc(logEntry.title)}</b>\n` +
        `${safeEsc(logEntry.message)}\n` +
        `📍 المصدر: <code>${safeEsc(logEntry.source)}</code>\n` +
        `🕒 ${safeEsc(new Date(nowIso).toLocaleString("ar-EG-u-nu-latn"))}`;

      void sendAdminTelegramAlert(tgHtml, `subsite-${params.type}`)
        .then((tgRes) => {
          if (tgRes?.sent) {
            logEntry.telegramSent = true;
            void safeAdminDb(async () => {
              if (!adminDb) return;
              await adminDb.collection("subsite_activity_logs").doc(id).set({ telegramSent: true }, { merge: true });
            });
          }
        })
        .catch(() => {});
    }

    void safeAdminDb(async () => {
      if (!adminDb) return;
      await adminDb.collection("subsite_activity_logs").doc(id).set(logEntry);
      await adminDb.collection("admin_notifications").doc(id).set({
        id,
        category: "subsite_sync",
        type: params.type,
        title: logEntry.title,
        message: logEntry.message,
        source: logEntry.source,
        read: false,
        createdAt: nowIso,
      });
    });

    return logEntry;
  }

  // 🍽️ DIGITAL QR MENU SAAS SUBSCRIPTION RENEWAL INTEGRATION ENDPOINT
  // Compatible with both standard REST and legacy PHP path aliases
  // =========================================================================
  async function renewSubscription(
    restaurantId: string,
    plan: string,
    daysToAdd: number,
    amount?: number,
    transactionId?: string,
    dbTransaction?: FirebaseFirestore.Transaction,
    options?: {
      ownerUid?: string;
      source?: string;
    }
  ): Promise<{ success: boolean; paymentConfirmed: boolean; status: 'active'; data: any }> {
    const now = new Date();
    const newEndDate = new Date(now.getTime() + daysToAdd * 24 * 60 * 60 * 1000);
    const newEndDateStr = newEndDate.toISOString().split('T')[0];

    const invoiceNum = 'INV-SAAS-' + Math.floor(100000 + Math.random() * 900000);
    const safePlan = String(plan || 'yearly').trim().toLowerCase().slice(0, 40) || 'yearly';
    const paidAmount = Number(amount) > 0 ? Number(amount) : (safePlan === 'yearly' ? 5000 : 500);
    const cleanOwnerUid = sanitizeSafeId(options?.ownerUid);
    const cleanTxnId = sanitizeSafeId(transactionId, 120) || ('TXN-' + Date.now());

    const updateData: Record<string, any> = {
      isSubscriptionActive: true,
      isApprovedByAlaa: true,
      paymentConfirmed: true,
      status: 'active',
      subscriptionPlan: safePlan,
      subscriptionEndDate: newEndDateStr,
      lastRenewedAt: now.toISOString(),
      latestInvoiceNumber: invoiceNum,
      latestPaidAmount: paidAmount,
      currency: 'TRY'
    };
    if (cleanOwnerUid) {
      updateData.ownerUid = cleanOwnerUid;
    }

    const logData: Record<string, any> = {
      restaurantId,
      plan: safePlan,
      daysAdded: daysToAdd,
      newEndDate: newEndDateStr,
      invoiceNumber: invoiceNum,
      amount: paidAmount,
      transactionId: cleanTxnId,
      paymentConfirmed: true,
      status: 'active',
      source: options?.source || 'admin_dashboard',
      createdAt: now.toISOString()
    };
    if (cleanOwnerUid) {
      logData.ownerUid = cleanOwnerUid;
    }

    await safeAdminDb(async () => {
      const restDocRef = adminDb.collection('restaurants').doc(String(restaurantId));
      const tenantDocRef = adminDb.collection('tenants').doc(String(restaurantId));
      const merchantDocRef = adminDb.collection('merchant_configs').doc(String(restaurantId));
      const logRef = adminDb.collection('saas_subscription_logs').doc();

      if (dbTransaction) {
        dbTransaction.set(restDocRef, updateData, { merge: true });
        dbTransaction.set(tenantDocRef, updateData, { merge: true });
        dbTransaction.set(merchantDocRef, updateData, { merge: true });
        dbTransaction.set(logRef, logData);
      } else {
        await restDocRef.set(updateData, { merge: true });
        await tenantDocRef.set(updateData, { merge: true });
        await merchantDocRef.set(updateData, { merge: true });
        await logRef.set(logData);
      }
    });

    return {
      success: true,
      paymentConfirmed: true,
      status: 'active',
      data: {
        restaurantId,
        ...(cleanOwnerUid ? { ownerUid: cleanOwnerUid } : {}),
        isSubscriptionActive: true,
        isApprovedByAlaa: true,
        paymentConfirmed: true,
        status: 'active',
        subscriptionPlan: safePlan,
        subscriptionEndDate: newEndDateStr,
        invoiceNumber: invoiceNum,
        amount: paidAmount,
        transactionId: cleanTxnId,
        currency: 'TRY'
      }
    };
  }

  // 🍽️ DIGITAL QR MENU SAAS SUBSCRIPTION RENEWAL INTEGRATION ENDPOINT
  // Accepts either verified Admin Bearer token OR authenticated server-to-server call from subsite
  // (ALAA_SAAS_API_SECRET / registered active x-sync-api-key) WITH confirmed payment evidence.
  // =========================================================================
  const handleSaaSSubscriptionRenew = async (req: express.Request, res: express.Response) => {
    try {
      const {
        restaurantId,
        plan = 'yearly',
        durationDays,
        transactionId,
        paymentReference,
        paymentConfirmed,
        status: paymentStatus,
        amount,
        ownerUid,
        owner_uid,
        uid
      } = req.body || {};

      // 1. Strictly validate restaurantId presence & format
      const targetRestaurantId = sanitizeSafeId(restaurantId, 128);
      if (!targetRestaurantId) {
        return res.status(400).json({
          success: false,
          paymentConfirmed: false,
          error: 'Missing or invalid field: restaurantId'
        });
      }

      // 2. Authorization Verification: Admin Bearer token OR verified SaaS server secret OR active subsite key
      const isAdmin = await checkIsAdminQuiet(req);
      let isSaasServer = false;
      let isRegisteredSubsite = false;

      if (!isAdmin) {
        isSaasServer = await verifySaasApiSecret(req);
        if (!isSaasServer) {
          const { subsite, error } = await verifySubsiteKey(req);
          if (!error && subsite && subsite.id !== 'admin_session') {
            isRegisteredSubsite = true;
          }
        }
      }

      if (!isAdmin && !isSaasServer && !isRegisteredSubsite) {
        return res.status(401).json({
          success: false,
          paymentConfirmed: false,
          error: 'Unauthorized: Admin token or valid server-to-server SaaS secret required.'
        });
      }

      // 3. For server-to-server calls from the subsite payment flow, require explicit payment confirmation
      const resolvedTxnId = String(transactionId || paymentReference || '').trim();
      const normalizedPaymentStatus = String(paymentStatus || '').trim().toLowerCase();
      const hasConfirmedPayment =
        paymentConfirmed === true ||
        normalizedPaymentStatus === 'paid' ||
        normalizedPaymentStatus === 'active' ||
        resolvedTxnId.length >= 4;

      if (!isAdmin && !hasConfirmedPayment) {
        return res.status(400).json({
          success: false,
          paymentConfirmed: false,
          status: 'pending',
          error: 'Payment confirmation or valid transactionId is required before activating subscription.'
        });
      }

      // 4. Strict duration days validation (Must be integer between 1 and 400 days)
      const daysToAdd = Number(durationDays);
      if (!Number.isInteger(daysToAdd) || daysToAdd < 1 || daysToAdd > 400) {
        return res.status(400).json({
          success: false,
          paymentConfirmed: false,
          error: 'Invalid durationDays. Must be an integer between 1 and 400.'
        });
      }

      const resolvedOwnerUid = sanitizeSafeId(ownerUid ?? owner_uid ?? uid, 128);
      const source = isAdmin ? 'admin_dashboard' : (isSaasServer ? 'subsite_saas_secret' : 'subsite_sync_key');

      const result = await renewSubscription(
        targetRestaurantId,
        String(plan || 'yearly'),
        daysToAdd,
        amount,
        resolvedTxnId || undefined,
        undefined,
        {
          ownerUid: resolvedOwnerUid || undefined,
          source
        }
      );

      void recordSubsiteEvent({
        type: "subscription_renew",
        title: "تأكيد دفع وتجديد اشتراك من موقع فرعي",
        message: `المطعم: ${targetRestaurantId} | الخطة: ${String(plan || 'yearly')} (${daysToAdd} يوم) | المبلغ: ${result.data.amount} TRY | الفاتورة: ${result.data.invoiceNumber}`,
        source,
        sendTelegram: true,
      });

      return res.status(200).json(result);
    } catch (err: any) {
      console.error('❌ [SaaS Renew Error]:', err);
      return res.status(500).json({
        success: false,
        paymentConfirmed: false,
        error: 'Internal Server Error during subscription renewal'
      });
    }
  };

  // Register modern endpoints & PHP aliases
  app.post("/api/v1/saas/renew-subscription", handleSaaSSubscriptionRenew);
  app.post("/api/v1/saas/renew-subscription.php", handleSaaSSubscriptionRenew);

  // =========================================================================
  // 🌐 SUBSITES CENTRAL SYNCHRONIZATION & SSO API ENDPOINTS
  // =========================================================================
  // 1. Ping & Connectivity Health Check (Secured by verifySubsiteKey)
  app.post("/api/subsites/test-ping", async (req, res) => {
    try {
      const isSaasServer = await verifySaasApiSecret(req);
      let subsiteName = "";

      if (isSaasServer) {
        subsiteName = "SaaS Connected Subsite";
      } else {
        const { subsite, error } = await verifySubsiteKey(req);
        if (error || !subsite) {
          return res.status(401).json({
            success: false,
            error: error === 'disabled' ? "Unauthorized: Subsite is disabled" : "Unauthorized: Invalid Sync API Key or ALAA_SAAS_API_SECRET"
          });
        }
        subsiteName = subsite.name || "";
      }

      const protocol = req.headers["x-forwarded-proto"] || req.protocol || "https";
      const host = req.get("host") || "ais-pre-h6o3m4biixhxe7q5syqaja-981722594325.europe-west2.run.app";
      const detectedParentUrl = `${protocol}://${host}`;
      const callerLabel = isSaasServer ? "خادم موقع فرعي (ALAA_SAAS_API_SECRET)" : (subsiteName || "لوحة الإدارة");

      void recordSubsiteEvent({
        type: "ping",
        title: "اختبار اتصال ناجح (Live Ping)",
        message: `تم التحقق من الاتصال بين الموقع الرئيسي و: ${callerLabel}`,
        source: String(req.body?.testOrigin || callerLabel).slice(0, 120),
        sendTelegram: true,
        telegramThrottleKey: "ping",
        telegramThrottleMs: 60_000,
      });

      return res.json({
        success: true,
        status: "connected_and_healthy",
        message: "الاتصال المباشر بموقع مطبعة علاء الرئيسي نشط ومؤمن 100%",
        serverTime: new Date().toISOString(),
        parentSiteUrl: detectedParentUrl,
        subsiteName,
        authMode: isSaasServer ? "saas_secret" : "subsite_key"
      });
    } catch (err: any) {
      console.error("Error in /api/subsites/test-ping:", err);
      return res.status(500).json({ success: false, error: "Internal server error" });
    }
  });

  // 1b. Receive General Activity Event From Subsite (e.g., new restaurant registration before payment)
  app.post("/api/subsites/event", async (req, res) => {
    try {
      const isSaasServer = await verifySaasApiSecret(req);
      let sourceName = "subsite";
      let authorized = isSaasServer;
      if (!authorized) {
        const { subsite, error } = await verifySubsiteKey(req);
        if (!error && subsite && subsite.id !== "admin_session") {
          authorized = true;
          sourceName = subsite.name || subsite.origin || "subsite";
        }
      }

      if (!authorized) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const nowMs = Date.now();
      const key = String(req.ip || "subsite");
      const recent = (subsiteEventRateMap.get(key) || []).filter((t) => nowMs - t < 60_000);
      if (recent.length >= 20) {
        return res.status(429).json({ success: false, error: "Rate limit exceeded" });
      }
      recent.push(nowMs);
      subsiteEventRateMap.set(key, recent);

      const allowedTypes = new Set<SubsiteEventType>([
        "tenant_registered",
        "ping",
        "sso_verify",
        "subscription_renew",
        "order_sync",
      ]);
      const rawType = String(req.body?.type || "tenant_registered").trim() as SubsiteEventType;
      const eventType: SubsiteEventType = allowedTypes.has(rawType) ? rawType : "tenant_registered";
      const title = String(req.body?.title || "حدث جديد من الموقع الفرعي").trim().slice(0, 160);
      const message = String(req.body?.message || "").trim().slice(0, 500);
      const source = String(req.body?.source || sourceName).trim().slice(0, 120);

      if (!message) {
        return res.status(400).json({ success: false, error: "Missing message" });
      }

      const log = await recordSubsiteEvent({
        type: eventType,
        title,
        message,
        source,
        actorEmail: typeof req.body?.actorEmail === "string" ? req.body.actorEmail.trim().slice(0, 150) : undefined,
        sendTelegram: true,
        telegramThrottleKey: eventType === "ping" ? "event-ping" : undefined,
        telegramThrottleMs: eventType === "ping" ? 60_000 : undefined,
      });

      return res.status(200).json({ success: true, id: log.id });
    } catch (err: any) {
      console.error("Error in /api/subsites/event:", err);
      return res.status(500).json({ success: false, error: "Failed to record event" });
    }
  });

  // 2. Subsite Order Webhook Sync Endpoint (Secured by verifySubsiteKey)
  app.post("/api/subsites/sync-order", async (req, res) => {
    try {
      const { subsite, error } = await verifySubsiteKey(req);
      if (error || !subsite) {
        return res.status(401).json({
          success: false,
          error: error === 'disabled' ? "Unauthorized: Subsite is disabled" : "Unauthorized: Invalid Sync API Key"
        });
      }

      const {
        subsiteOrigin,
        subsiteName,
        customer,
        items,
        currency = "TRY",
        notes,
        subsiteOrderId
      } = req.body || {};

      if (!customer || typeof customer !== "object" || Array.isArray(customer) || !items || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({
          success: false,
          error: "Invalid order payload: customer info object and items array are required"
        });
      }

      // 🛡️ Security Check: Maximum 50 items per order
      if (items.length > 50) {
        return res.status(400).json({
          success: false,
          error: "Order items limit exceeded (maximum 50 items allowed)"
        });
      }

      const sanitizedSyncItems = items.map((item: any) => ({
        productId: item?.productId ? String(item.productId).trim().slice(0, 100) : undefined,
        sku: item?.sku ? String(item.sku).trim().slice(0, 100) : undefined,
        name: String(item?.name || "").trim().slice(0, 200),
        quantity: Math.max(1, Math.min(100000, Math.floor(Number(item?.quantity) || 1))),
        note: String(item?.note || "").trim().slice(0, 500),
        price: null,
        totalPrice: null
      }));

      if (sanitizedSyncItems.some((it) => !it.name)) {
        return res.status(400).json({
          success: false,
          error: "Each order item must include a valid name"
        });
      }

      const orderId = '#SUB-' + crypto.randomBytes(5).toString('hex').toUpperCase();
      
      // 🛡️ Security Policy: NEVER trust totalAmount, items pricing, or arbitrary extra fields in item objects.
      // Force status to pending_review and paymentStatus to unverified.
      const orderDoc = {
        id: orderId,
        customerName: String(customer.name || "عميل موقع فرعي").trim().slice(0, 120),
        customerPhone: String(customer.phone || "").trim().slice(0, 40),
        customerEmail: String(customer.email || "").trim().slice(0, 150),
        customerCity: String(customer.city || "Mersin").trim().slice(0, 100),
        customerDistrict: String(customer.district || "Toroslar").trim().slice(0, 100),
        address: String(customer.address || "").trim().slice(0, 500),
        items: sanitizedSyncItems,
        totalAmount: null,
        priceUnverified: true,
        currency: String(currency || "TRY").trim().slice(0, 10),
        status: "pending_review",
        paymentStatus: "unverified",
        date: new Date().toISOString().split("T")[0],
        createdAt: new Date().toISOString(),
        note: String(notes || `طلب مزامنة وارد من موقع: ${subsiteName || subsiteOrigin || 'فرعي'}`).trim().slice(0, 1000),
        source: "subsite_sync",
        subsiteOrigin: String(subsiteOrigin || "subsite").trim().slice(0, 200),
        subsiteName: String(subsiteName || "").trim().slice(0, 150),
        subsiteExternalId: String(subsiteOrderId || "").trim().slice(0, 100)
      };

      await safeAdminDb(async () => {
        if (!adminDb) return;
        await adminDb.collection("orders").doc(orderId).set(orderDoc, { merge: true });
      });

      void recordSubsiteEvent({
        type: "order_sync",
        title: `طلب طباعة وارد من موقع فرعي (${orderId})`,
        message: `العميل: ${orderDoc.customerName} | عدد الأصناف: ${sanitizedSyncItems.length} | الحالة: قيد المراجعة الإدارية`,
        source: orderDoc.subsiteName || orderDoc.subsiteOrigin || "subsite_sync",
        sendTelegram: true,
      });

      return res.json({
        success: true,
        orderId: orderId,
        status: "pending_review",
        message: "تم استلام الطلب بنجاح وهو قيد المراجعة الإدارية للتحقق من الأسعار والمنتجات.",
        trackingUrl: `#/tracking?orderId=${encodeURIComponent(orderId)}`
      });
    } catch (err: any) {
      console.error("Error in /api/subsites/sync-order:", err);
      return res.status(500).json({
        success: false,
        error: "Internal server error syncing order"
      });
    }
  });

  // 2.05 Catalog Database Full Backup Endpoint (Before Bulk Modifications)
  app.get("/api/subsites/catalog-backup", async (req, res) => {
    try {
      const { subsite, error } = await verifySubsiteKey(req);
      let authorized = !error && !!subsite;

      if (!authorized) {
        const authHeader = req.headers.authorization || '';
        const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
        if (idToken) {
          try {
            const decoded = await adminAuth.verifyIdToken(idToken);
            const role = await resolveUserRoleWithDbFallback(decoded);
            if (decoded.admin === true || role === 'super_admin' || role === 'sales' || role === 'content_manager') {
              authorized = true;
            }
          } catch (_) {}
        }
      }

      if (!authorized) {
        return res.status(401).json({
          success: false,
          error: "Unauthorized: Valid Sync API Key or Admin Bearer token required for database backup"
        });
      }

      let liveProducts: any[] = [];
      if (serverCatalogCache.products.length > 0 && req.query.force !== '1') {
        liveProducts = serverCatalogCache.products;
      } else {
        const diskBackup = loadDiskCatalogSnapshot();
        if (diskBackup && diskBackup.products.length > 0 && req.query.force !== '1') {
          liveProducts = diskBackup.products;
        } else {
          try {
            const snap = await adminDb.collection("products").limit(500).get();
            if (!snap.empty) {
              snap.forEach(doc => liveProducts.push({ id: doc.id, ...doc.data() }));
            }
          } catch (_) {}
        }
      }

      const backupPayload = {
        backupVersion: "2.0",
        exportedAt: new Date().toISOString(),
        projectId: adminProjectId,
        counts: {
          firestoreProducts: liveProducts.length,
          staticBaselineProducts: PRODUCTS_DB.length,
          categories: CATEGORIES.length
        },
        categories: CATEGORIES,
        firestoreProducts: liveProducts,
        staticBaselineProducts: PRODUCTS_DB
      };

      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="alaa-reklam-catalog-backup-${new Date().toISOString().slice(0, 10)}.json"`
      );
      return res.json(backupPayload);
    } catch (err: any) {
      console.error("Error in /api/subsites/catalog-backup:", err);
      return res.status(500).json({ success: false, error: "Failed to generate catalog backup" });
    }
  });

  // 2.1 Subsite Catalog/Products Big Data Sync Endpoint (Supports 5,000+ items via Batch Processing & Financial Isolation)
  app.post("/api/subsites/sync-catalog", async (req, res) => {
    const startTime = Date.now();
    try {
      const { subsite, error } = await verifySubsiteKey(req);
      let authorized = !error && !!subsite;

      if (!authorized) {
        const authHeader = req.headers.authorization || '';
        const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
        if (idToken) {
          try {
            const decoded = await adminAuth.verifyIdToken(idToken);
            const role = await resolveUserRoleWithDbFallback(decoded);
            if (decoded.admin === true || role === 'super_admin' || role === 'sales' || role === 'content_manager') {
              authorized = true;
            }
          } catch (_) {}
        }
      }

      if (!authorized) {
        return res.status(401).json({
          success: false,
          error: error === 'disabled' ? "Unauthorized: Subsite is disabled" : "Unauthorized: Invalid Sync API Key or Admin Token"
        });
      }

      const { products, rows, categories } = req.body || {};
      const rawItemList = Array.isArray(products) ? products : (Array.isArray(rows) ? rows : []);

      if (rawItemList.length === 0 && (!Array.isArray(categories) || categories.length === 0)) {
        return res.status(400).json({
          success: false,
          error: "Invalid payload: 'products' or 'rows' array with items is required."
        });
      }

      let updatedProductsCount = 0;
      let updatedCategoriesCount = 0;
      let totalBatches = 0;

      // 1. Process & Sync Categories if provided
      if (Array.isArray(categories) && categories.length > 0) {
        for (const cat of categories) {
          if (cat && cat.id) {
            const catSaved = await saveDocReliable("categories", String(cat.id), cat, { merge: true });
            if (!catSaved) {
              return res.status(503).json({
                success: false,
                error: "تعذر حفظ التصنيفات في قاعدة البيانات حالياً."
              });
            }
            updatedCategoriesCount++;
          }
        }
      }

      // 2. Format & Standardize Item List (Isolating Private Financials from Public Catalog Documents)
      const processedRecords = rawItemList.map((item: any, index: number) => {
        const itemSku = String(item.sku || item.id || `SKU-${item.catId || 1}-${index}`).trim();
        const prodId = String(item.id || itemSku).trim().replace(/[\/\s]+/g, '-');
        const priceNum = Number(item.price);
        const nowIso = new Date().toISOString();

        const publicProduct = cleanUndefined({
          id: prodId,
          sku: itemSku,
          parentSku: item.parentSku || undefined,
          productType: item.productType || 'single',
          subCatName: item.subCatName || undefined,
          subCategoryAr: item.subCategoryAr || item.subCatName || undefined,
          subCategoryTr: item.subCategoryTr || undefined,
          catId: Number(item.catId) || 1,
          nameAr: item.nameAr || item.name || 'منتج',
          nameTr: item.nameTr || item.nameAr || item.name || 'Ürün',
          descAr: item.descAr || '',
          descTr: item.descTr || item.descAr || '',
          price: isNaN(priceNum) ? 0 : priceNum,
          discountPrice: item.discountPrice !== undefined ? Number(item.discountPrice) : undefined,
          originalPrice: item.originalPrice !== undefined ? Number(item.originalPrice) : undefined,
          freeShipping: item.freeShipping !== undefined ? Boolean(item.freeShipping) : undefined,
          hasCoupon: item.hasCoupon !== undefined ? Boolean(item.hasCoupon) : undefined,
          isAdvantageous: item.isAdvantageous !== undefined ? Boolean(item.isAdvantageous) : undefined,
          marketingBadges: item.marketingBadges || undefined,
          badgeText: item.badgeText || undefined,
          ebat: item.ebat || undefined,
          unitNote: item.unitNote || 'Adet',
          material: item.material || undefined,
          prepTime: item.prepTime || undefined,
          productionDuration: item.productionDuration || item.prepTime || undefined,
          image: item.image || 'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_tabela_signage.jpg',
          pricingMode: item.pricingMode || (item.unitNote?.includes('m²') ? 'area' : 'unit'),
          keywords: Array.isArray(item.keywords) ? item.keywords : (typeof item.keywords === 'string' ? item.keywords.split(',').map((k: string) => k.trim()).filter(Boolean) : []),
          stock: item.stock !== undefined ? Number(item.stock) : 100,
          updatedAt: nowIso
        });

        const privateFinancials = cleanUndefined({
          costPriceTRY: item.costPriceTRY ? Number(item.costPriceTRY) : undefined,
          costPriceUSD: item.costPriceUSD ? Number(item.costPriceUSD) : undefined,
          supplierToramanCostTRY: item.supplierToramanCostTRY ? Number(item.supplierToramanCostTRY) : undefined,
          supplierTurmatsanCostTRY: item.supplierTurmatsanCostTRY ? Number(item.supplierTurmatsanCostTRY) : undefined,
          supplierSentezCostTRY: item.supplierSentezCostTRY ? Number(item.supplierSentezCostTRY) : undefined,
          supplierVinilturkCostTRY: item.supplierVinilturkCostTRY ? Number(item.supplierVinilturkCostTRY) : undefined,
          supplierVinilturkCostUSD: item.supplierVinilturkCostUSD ? Number(item.supplierVinilturkCostUSD) : undefined,
          supplierPrestijCostTRY: item.supplierPrestijCostTRY ? Number(item.supplierPrestijCostTRY) : undefined,
          supplierPrestijCostUSD: item.supplierPrestijCostUSD ? Number(item.supplierPrestijCostUSD) : undefined,
          supplierTeknobaskiCostTRY: item.supplierTeknobaskiCostTRY ? Number(item.supplierTeknobaskiCostTRY) : undefined,
          supplierTeknobaskiCostUSD: item.supplierTeknobaskiCostUSD ? Number(item.supplierTeknobaskiCostUSD) : undefined,
          supplierRifCostTRY: item.supplierRifCostTRY ? Number(item.supplierRifCostTRY) : undefined,
          supplierRifCostUSD: item.supplierRifCostUSD ? Number(item.supplierRifCostUSD) : undefined,
          supplier: item.supplier || undefined,
          internalNotes: item.internalNotes || undefined,
          printHouseNameTr: item.nameTr || undefined,
          updatedAt: nowIso
        });

        const hasPrivate = Object.keys(privateFinancials).length > 1; // more than updatedAt
        return { publicProduct, privateFinancials: hasPrivate ? privateFinancials : null };
      });

      // 3. Perform High-Performance Chunked Batch Writes (200 items per batch to stay under 500 ops)
      if (processedRecords.length > 0) {
        const chunkSize = 200;
        for (let i = 0; i < processedRecords.length; i += chunkSize) {
          const chunk = processedRecords.slice(i, i + chunkSize);
          totalBatches++;
          try {
            const batch = adminDb.batch();
            for (const rec of chunk) {
              const prodRef = adminDb.collection("products").doc(rec.publicProduct.id);
              batch.set(prodRef, rec.publicProduct, { merge: true });
              if (rec.privateFinancials) {
                const privRef = prodRef.collection("private_financials").doc("costs");
                batch.set(privRef, rec.privateFinancials, { merge: true });
              }
            }
            await batch.commit();
            updatedProductsCount += chunk.length;
          } catch (batchErr) {
            return res.status(503).json({
              success: false,
              error: "تعذر مزامنة المنتجات مع قاعدة البيانات حالياً."
            });
          }
        }
      }

      const executionTimeMs = Date.now() - startTime;

      return res.json({
        success: true,
        updatedProductsCount,
        updatedCategoriesCount,
        totalBatches,
        executionTimeMs,
        message: `⚡ تم تفعيل المزامنة المباشرة بنجاح: تم حفظ وتحديث ${updatedProductsCount} منتج في ${totalBatches} دفعات بحجم زمني (${executionTimeMs}ms) مع عزل البيانات المالية السرية.`
      });
    } catch (err: any) {
      console.error("Error in /api/subsites/sync-catalog Big Data sync:", err);
      return res.status(500).json({
        success: false,
        error: "Internal server error syncing catalog big data"
      });
    }
  });

  // 3a. Issue One-Time SSO Exchange Code (Authenticated Firebase ID Token, 60s TTL, Hashed Only)
  app.post("/api/subsites/sso/issue", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const authHeader = typeof req.headers.authorization === "string" ? req.headers.authorization.trim() : "";
      const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      if (!idToken) {
        return res.status(401).json({ success: false, error: "Unauthorized: Bearer Firebase ID token required" });
      }

      let decoded: any;
      try {
        decoded = await adminAuth.verifyIdToken(idToken);
      } catch {
        return res.status(401).json({ success: false, error: "Unauthorized: Invalid or expired Firebase ID token" });
      }

      const nowMs = Date.now();
      pruneExpiredSsoCodes(nowMs);

      // Simple per-UID rate limit: max 10 SSO codes per 60 seconds
      const recent = (ssoIssueThrottleMap.get(decoded.uid) || []).filter((t) => nowMs - t < SSO_CODE_TTL_MS);
      if (recent.length >= 10) {
        return res.status(429).json({ success: false, error: "Too many SSO code requests. Please wait a minute." });
      }
      recent.push(nowMs);
      ssoIssueThrottleMap.set(decoded.uid, recent);

      const rawSlug = req.body?.slug;
      let cleanSlug = "";
      if (rawSlug !== undefined && rawSlug !== null && String(rawSlug).trim() !== "") {
        cleanSlug = sanitizeSlug(rawSlug);
        if (!cleanSlug) {
          return res.status(400).json({ success: false, error: "Invalid slug format" });
        }
      }

      const targetOrigin = typeof req.body?.targetOrigin === "string"
        ? req.body.targetOrigin.trim().slice(0, 200)
        : "";

      const userRole = await resolveUserRoleWithDbFallback(decoded);
      const email = String(decoded.email || "").trim().toLowerCase();
      const emailVerified = decoded.email_verified === true;
      const isMaster =
        userRole === "super_admin" ||
        decoded.admin === true ||
        (email === "fotoalaa21@gmail.com" && emailVerified);

      const code = crypto.randomBytes(24).toString("base64url");
      const codeHash = crypto.createHash("sha256").update(code).digest("hex");

      const record: SsoCodeRecord = {
        uid: decoded.uid,
        ownerUid: decoded.uid,
        email,
        emailVerified,
        name: String(decoded.name || "").trim().slice(0, 120),
        role: isMaster ? "master" : "owner",
        isMaster,
        slug: cleanSlug,
        targetOrigin,
        used: false,
        createdAt: nowMs,
        expiresAt: nowMs + SSO_CODE_TTL_MS,
      };

      ssoCodesMemoryMap.set(codeHash, record);
      await safeAdminDb(async () => {
        if (!adminDb) return;
        await adminDb.collection("sso_codes").doc(codeHash).set(record);
      });

      void recordSubsiteEvent({
        type: "sso_issue",
        title: "إصدار رمز دخول موحّد مؤقت (SSO)",
        message: `تم إصدار رمز لمرة واحدة للحساب: ${email || decoded.uid}${cleanSlug ? ` | المتجر: ${cleanSlug}` : ""}`,
        source: targetOrigin || cleanSlug || "main_site",
        actorEmail: email,
        sendTelegram: false,
      });

      return res.status(200).json({
        success: true,
        code,
        expiresIn: Math.floor(SSO_CODE_TTL_MS / 1000),
        slug: cleanSlug,
      });
    } catch (err: any) {
      console.error("Error in /api/subsites/sso/issue:", err);
      return res.status(500).json({ success: false, error: "Failed to issue SSO code" });
    }
  });

  // 3b. Verify & Consume One-Time SSO Code (Server-to-Server ONLY: ALAA_SAAS_API_SECRET or active subsite key)
  app.post("/api/subsites/sso/verify", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const isSaasServer = await verifySaasApiSecret(req);
      let isAuthorized = isSaasServer;
      if (!isAuthorized) {
        const { subsite, error } = await verifySubsiteKey(req);
        if (!error && subsite && subsite.id !== "admin_session") {
          isAuthorized = true;
        }
      }

      if (!isAuthorized) {
        return res.status(401).json({
          success: false,
          valid: false,
          error: "Unauthorized: Valid ALAA_SAAS_API_SECRET or active Sync API Key required"
        });
      }

      const rawCode = typeof req.body?.code === "string" ? req.body.code.trim() : "";
      if (rawCode.length < 16 || rawCode.length > 200) {
        return res.status(400).json({
          success: false,
          valid: false,
          error: "Missing or invalid SSO code"
        });
      }

      const rawSlug = req.body?.slug;
      let incomingSlug = "";
      if (rawSlug !== undefined && rawSlug !== null && String(rawSlug).trim() !== "") {
        incomingSlug = sanitizeSlug(rawSlug);
        if (!incomingSlug) {
          return res.status(400).json({
            success: false,
            valid: false,
            error: "Invalid slug format"
          });
        }
      }

      const nowMs = Date.now();
      pruneExpiredSsoCodes(nowMs);
      const codeHash = crypto.createHash("sha256").update(rawCode).digest("hex");

      // Check local anti-replay state immediately
      const memRecord = ssoCodesMemoryMap.get(codeHash);
      if (memRecord?.used) {
        return res.status(401).json({
          success: false,
          valid: false,
          error: "SSO code has already been used"
        });
      }

      let verifiedRecord: SsoCodeRecord | null = null;
      let rejectReason = "Invalid or expired SSO code";
      let firestoreChecked = false;

      if (adminDb && typeof adminDb.runTransaction === "function") {
        const txResult = await safeAdminDb(async () => {
          const ref = adminDb.collection("sso_codes").doc(codeHash);
          return await adminDb.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            if (!snap.exists) {
              return { status: "missing" as const };
            }
            const data = snap.data() as SsoCodeRecord;
            if (data.used) {
              return { status: "used" as const };
            }
            if (nowMs > Number(data.expiresAt || 0)) {
              tx.delete(ref);
              return { status: "expired" as const };
            }
            if (data.slug && data.slug !== incomingSlug) {
              return { status: "slug_mismatch" as const };
            }
            tx.update(ref, { used: true, usedAt: new Date(nowMs).toISOString() });
            return { status: "ok" as const, data };
          });
        });

        if (txResult) {
          firestoreChecked = true;
          if (txResult.status === "ok") {
            verifiedRecord = txResult.data;
          } else if (txResult.status === "used") {
            rejectReason = "SSO code has already been used";
          } else if (txResult.status === "expired") {
            rejectReason = "SSO code has expired";
          } else if (txResult.status === "slug_mismatch") {
            rejectReason = "SSO code slug mismatch";
          }
        }
      }

      // Single-instance fallback only when Firestore was unreachable or document was written to memory during cooldown
      if (!verifiedRecord && !firestoreChecked && memRecord) {
        if (nowMs > memRecord.expiresAt) {
          ssoCodesMemoryMap.delete(codeHash);
          rejectReason = "SSO code has expired";
        } else if (memRecord.slug && memRecord.slug !== incomingSlug) {
          rejectReason = "SSO code slug mismatch";
        } else {
          verifiedRecord = { ...memRecord };
        }
      }

      if (!verifiedRecord) {
        return res.status(401).json({
          success: false,
          valid: false,
          error: rejectReason
        });
      }

      // Mark consumed in local memory map to block any replay immediately
      ssoCodesMemoryMap.set(codeHash, {
        ...verifiedRecord,
        used: true,
        usedAt: new Date(nowMs).toISOString(),
      });

      void recordSubsiteEvent({
        type: "sso_verify",
        title: "دخول موحّد ناجح عبر موقع فرعي (SSO)",
        message: `تم التحقق من الحساب: ${verifiedRecord.email || verifiedRecord.uid} | الدور: ${verifiedRecord.role}${verifiedRecord.slug ? ` | المتجر: ${verifiedRecord.slug}` : ""}`,
        source: verifiedRecord.slug || incomingSlug || "subsite_sso",
        actorEmail: verifiedRecord.email,
        sendTelegram: true,
        telegramThrottleKey: `sso-${verifiedRecord.uid}`,
        telegramThrottleMs: 30_000,
      });

      return res.status(200).json({
        success: true,
        valid: true,
        user: {
          uid: verifiedRecord.uid,
          ownerUid: verifiedRecord.ownerUid,
          email: verifiedRecord.email,
          emailVerified: verifiedRecord.emailVerified,
          name: verifiedRecord.name,
          role: verifiedRecord.role,
          isMaster: verifiedRecord.isMaster,
        },
        slug: verifiedRecord.slug || incomingSlug,
        verifiedAt: new Date(nowMs).toISOString(),
      });
    } catch (err: any) {
      console.error("Error in /api/subsites/sso/verify:", err);
      return res.status(500).json({
        success: false,
        valid: false,
        error: "SSO code verification failed"
      });
    }
  });

  // 3c. Subsite SSO Token Verification Endpoint (Legacy backward-compatible check)
  app.post("/api/subsites/verify-token", async (req, res) => {
    try {
      const { subsite, error } = await verifySubsiteKey(req);
      if (error || !subsite) {
        return res.status(401).json({
          success: false,
          error: error === 'disabled' ? "Unauthorized: Subsite is disabled" : "Unauthorized: Invalid Sync API Key"
        });
      }

      const token = req.body?.token;
      if (!token) {
        return res.status(400).json({
          success: false,
          error: "Missing token parameter"
        });
      }

      // Verify token actually against Firebase Auth to prevent token forgery
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        return res.json({
          success: true,
          valid: true,
          user: {
            uid: decoded.uid,
            email: decoded.email || '',
            name: decoded.name || ''
          },
          message: "توكن المزامنة صحيح ومصادق عليه",
          timestamp: new Date().toISOString()
        });
      } catch (authErr: any) {
        return res.status(401).json({
          success: false,
          valid: false,
          error: "Invalid or expired token"
        });
      }
    } catch (err: any) {
      console.error("Error in /api/subsites/verify-token:", err);
      return res.status(500).json({
        success: false,
        error: "Token verification failed"
      });
    }
  });

  // =========================================================================
  // 🌐 SUBSITES REGISTRY ADMINISTRATIVE MANAGEMENT ENDPOINTS (Admin Only)
  // =========================================================================
  // 1. GET /api/admin/subsites - List all registered subsites (Super Admin Only, stripping sensitive keyHash)
  app.get("/api/admin/subsites", requireSuperAdmin, async (req, res) => {
    try {
      const subsites = await getSubsitesList();
      const safeSubsites = subsites.map(({ keyHash, ...rest }) => rest);
      return res.json({ success: true, subsites: safeSubsites });
    } catch (err: any) {
      console.warn("⚠️ [Subsites fallback] Returning disk/memory-backed subsites list:", err?.message || err);
      const fallbackList = Array.from(subsitesMemoryMap.values())
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
        .map(({ keyHash, ...rest }) => rest);
      return res.json({ success: true, subsites: fallbackList });
    }
  });

  // 2. POST /api/admin/subsites - Create a new subsite registry with generated API key
  app.post("/api/admin/subsites", requireSuperAdmin, async (req, res) => {
    try {
      const { name, origin, restaurantId } = req.body || {};
      if (!name || !origin || !restaurantId) {
        return res.status(400).json({ error: "Missing required fields (name, origin, restaurantId)" });
      }

      // Generate a highly secure random 32-byte hexadecimal key
      const rawKey = crypto.randomBytes(32).toString('hex');
      const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
      const keyLast4 = rawKey.slice(-4);
      const subsiteId = 'sub_' + crypto.randomBytes(4).toString('hex');

      const subsiteData: SubsiteRecord = {
        id: subsiteId,
        name: String(name).trim(),
        origin: String(origin).trim().toLowerCase(),
        restaurantId: String(restaurantId).trim(),
        keyHash,
        keyLast4,
        status: 'active',
        createdAt: new Date().toISOString()
      };

      subsitesMemoryMap.set(subsiteId, subsiteData);
      saveSubsitesToDisk();

      await safeAdminDb(async () => {
        await adminDb.collection("subsites_registry").doc(subsiteId).set(subsiteData);
      });

      // Return the rawKey ONCE so the admin can copy it. Never return keyHash in responses.
      const { keyHash: _omitKeyHash, ...safeSubsiteData } = subsiteData;
      return res.json({
        success: true,
        subsite: safeSubsiteData,
        rawKey
      });
    } catch (err: any) {
      console.error("Error creating subsite registry:", err);
      return res.status(500).json({ error: "Failed to create subsite registry" });
    }
  });

  // 3. POST /api/admin/subsites/:id/regenerate-key - Regenerate a subsite API key
  app.post("/api/admin/subsites/:id/regenerate-key", requireSuperAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const subsiteId = String(id);
      const existing = subsitesMemoryMap.get(subsiteId);
      if (!existing) {
        return res.status(404).json({ error: "Subsite not found" });
      }

      // Generate a new key
      const rawKey = crypto.randomBytes(32).toString('hex');
      const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
      const keyLast4 = rawKey.slice(-4);

      existing.keyHash = keyHash;
      existing.keyLast4 = keyLast4;
      existing.createdAt = new Date().toISOString(); // refresh key timestamp
      subsitesMemoryMap.set(subsiteId, existing);
      saveSubsitesToDisk();

      await safeAdminDb(async () => {
        await adminDb.collection("subsites_registry").doc(subsiteId).update({
          keyHash,
          keyLast4,
          createdAt: existing.createdAt
        });
      });

      return res.json({
        success: true,
        rawKey,
        keyLast4
      });
    } catch (err: any) {
      console.error("Error regenerating key:", err);
      return res.status(500).json({ error: "Failed to regenerate API key" });
    }
  });

  // 4. POST /api/admin/subsites/:id/toggle - Enable/Disable subsite
  app.post("/api/admin/subsites/:id/toggle", requireSuperAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body;
      if (status !== 'active' && status !== 'disabled') {
        return res.status(400).json({ error: "Invalid status value" });
      }

      const subsiteId = String(id);
      const existing = subsitesMemoryMap.get(subsiteId);
      if (!existing) {
        return res.status(404).json({ error: "Subsite not found" });
      }

      existing.status = status;
      subsitesMemoryMap.set(subsiteId, existing);
      saveSubsitesToDisk();

      await safeAdminDb(async () => {
        await adminDb.collection("subsites_registry").doc(subsiteId).update({ status });
      });

      return res.json({ success: true, status });
    } catch (err: any) {
      console.error("Error toggling subsite status:", err);
      return res.status(500).json({ error: "Failed to toggle status" });
    }
  });

  // 5. DELETE /api/admin/subsites/:id - Delete subsite registry
  app.delete("/api/admin/subsites/:id", requireSuperAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const subsiteId = String(id);
      subsitesMemoryMap.delete(subsiteId);
      saveSubsitesToDisk();

      await safeAdminDb(async () => {
        await adminDb.collection("subsites_registry").doc(subsiteId).delete();
      });

      return res.json({ success: true, message: "Subsite registry deleted successfully" });
    } catch (err: any) {
      console.error("Error deleting subsite:", err);
      return res.status(500).json({ error: "Failed to delete subsite registry" });
    }
  });

  // 6. POST /api/admin/subsites/:id/renew - Renew subsite's SaaS platform subscription
  app.post("/api/admin/subsites/:id/renew", requireSuperAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const { durationDays, plan = 'yearly', ownerUid, owner_uid, uid } = req.body || {};

      const daysToAdd = Number(durationDays);
      if (!Number.isInteger(daysToAdd) || daysToAdd < 1 || daysToAdd > 400) {
        return res.status(400).json({ error: "Invalid durationDays. Must be an integer between 1 and 400." });
      }

      const subsiteId = String(id);
      const subsite = subsitesMemoryMap.get(subsiteId);
      const restaurantId = String(subsite?.restaurantId || subsiteId).trim();
      const cleanOwnerUid = sanitizeSafeId(ownerUid ?? owner_uid ?? uid, 128);

      const now = new Date();
      const newEndDate = new Date(now.getTime() + daysToAdd * 24 * 60 * 60 * 1000);
      const newEndDateStr = newEndDate.toISOString().split('T')[0];

      const invoiceNum = 'INV-SAAS-' + Math.floor(100000 + Math.random() * 900000);
      const paidAmount = plan === 'yearly' ? 5000 : 500;

      if (subsite) {
        subsite.isSubscriptionActive = true;
        subsite.subscriptionPlan = plan;
        subsite.subscriptionEndDate = newEndDateStr;
        subsite.lastRenewedAt = now.toISOString();
        subsite.latestInvoiceNumber = invoiceNum;
        subsite.latestPaidAmount = paidAmount;
        subsite.currency = 'TRY';
        subsitesMemoryMap.set(subsiteId, subsite);
        saveSubsitesToDisk();
      }

      const updateData: Record<string, any> = {
        isSubscriptionActive: true,
        isApprovedByAlaa: true,
        paymentConfirmed: true,
        status: 'active',
        subscriptionPlan: plan,
        subscriptionEndDate: newEndDateStr,
        lastRenewedAt: now.toISOString(),
        latestInvoiceNumber: invoiceNum,
        latestPaidAmount: paidAmount,
        currency: 'TRY'
      };
      if (cleanOwnerUid) {
        updateData.ownerUid = cleanOwnerUid;
      }

      await safeAdminDb(async () => {
        await adminDb.collection("subsites_registry").doc(subsiteId).set(updateData, { merge: true });
        await adminDb.collection('restaurants').doc(restaurantId).set(updateData, { merge: true });
        await adminDb.collection('tenants').doc(restaurantId).set(updateData, { merge: true });
        await adminDb.collection('merchant_configs').doc(restaurantId).set(updateData, { merge: true });
        await adminDb.collection('saas_subscription_logs').add({
          restaurantId,
          ...(cleanOwnerUid ? { ownerUid: cleanOwnerUid } : {}),
          plan,
          daysAdded: daysToAdd,
          newEndDate: newEndDateStr,
          invoiceNumber: invoiceNum,
          amount: paidAmount,
          paymentConfirmed: true,
          status: 'active',
          transactionId: 'TXN-ADMIN-' + Date.now(),
          createdAt: now.toISOString()
        });
      });

      return res.json({
        success: true,
        paymentConfirmed: true,
        status: 'active',
        newEndDate: newEndDateStr
      });
    } catch (err: any) {
      console.error("Error renewing subsite subscription:", err);
      return res.status(500).json({ error: "Failed to renew subsite subscription" });
    }
  });

  // 7. GET /api/admin/subsites/activity - Latest Subsite Activity & Notifications (Super Admin Only)
  app.get("/api/admin/subsites/activity", requireSuperAdmin, async (_req, res) => {
    try {
      let logs: SubsiteActivityLog[] = [];
      const snap = await safeAdminDb(async () => {
        return await adminDb
          .collection("subsite_activity_logs")
          .orderBy("createdAt", "desc")
          .limit(50)
          .get();
      });

      if (snap && !snap.empty) {
        logs = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() } as SubsiteActivityLog));
      } else {
        logs = subsiteActivityLogs.slice(0, 50);
      }

      const unreadCount = logs.filter((l) => !l.read).length;
      return res.json({ success: true, logs, unreadCount });
    } catch (err: any) {
      const logs = subsiteActivityLogs.slice(0, 50);
      return res.json({ success: true, logs, unreadCount: logs.filter((l) => !l.read).length });
    }
  });

  // 8. POST /api/admin/subsites/activity/mark-read - Mark Subsite Notifications Read (Super Admin Only)
  app.post("/api/admin/subsites/activity/mark-read", requireSuperAdmin, async (_req, res) => {
    try {
      for (const item of subsiteActivityLogs) {
        item.read = true;
      }

      await safeAdminDb(async () => {
        const snap = await adminDb
          .collection("subsite_activity_logs")
          .where("read", "==", false)
          .limit(100)
          .get();
        if (!snap.empty) {
          const batch = adminDb.batch();
          snap.docs.forEach((doc) => {
            batch.update(doc.ref, { read: true });
          });
          await batch.commit();
        }
      });

      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: "Failed to mark notifications read" });
    }
  });

  ctx.verifySubsiteKey = verifySubsiteKey;
  ctx.subsitesMemoryMap = subsitesMemoryMap;
  ctx.renewSubscription = renewSubscription;
}
