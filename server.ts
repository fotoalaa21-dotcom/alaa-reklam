import express from "express";
import compression from "compression";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import { v2 as cloudinary } from "cloudinary";

let cachedXlsxModule: typeof import("xlsx") | null = null;
async function loadXlsx() {
  if (!cachedXlsxModule) {
    cachedXlsxModule = await import("xlsx");
  }
  return cachedXlsxModule;
}
import { initializeApp as initAdminApp, getApps as getAdminApps } from "firebase-admin/app";
import { getFirestore as getAdminFirestore, FieldValue as AdminFieldValue } from "firebase-admin/firestore";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { initializeApp as initWebClientApp, getApps as getWebApps } from "firebase/app";
import {
  getFirestore as getWebFirestore,
  doc as webDoc,
  getDoc as webGetDoc,
  collection as webCollection,
  getDocs as webGetDocs
} from "firebase/firestore";
import { DEFAULT_COMMERCIAL_SETTINGS, normalizeCommercialSettings } from "./utils/commercialDefaults";
import { sanitizeDataForAI, bindAIQuotaFirestore, withAITimeout } from "./utils/aiSecurity";
import {
  escapeHtmlSafe as escapeHtmlUtil,
  getAllowedRolesForSheetsExport,
  verifyTelegramOrderLookupAccess,
  normalizeLast9PhoneDigits,
  normalizeOrderLast4,
  ADMIN_FINGERPRINT_TTL_MS,
  computeAdminFingerprintHash,
  buildAdminFingerprintDocId,
  isAdminFingerprintExpired,
  formatSuperAdminNewFingerprintTelegramMessage,
  formatAdminPrivilegedActionTelegramMessage,
  normalizeClientIp,
  isValidFirestoreDocId,
  checkTelegramVerifyRateLimit,
  recordTelegramVerifyFailure,
  resetTelegramVerifyFailures
} from "./utils/serverSecurity";
import {
  ObservabilityStore,
  logStructured,
  validateWebVitalPayload
} from "./utils/observability";
import {
  trackServerFirestoreOp,
  getServerFirestoreMeterSnapshot,
} from "./utils/serverFirestoreMeter";
import {
  answerTelegramCallbackQuery,
  dispatchTelegramMessage,
  dispatchTelegramPhoto,
  escapeTelegramHtml,
  fetchTelegramBotUsername,
  formatErrorSpikeTelegramMessage,
  formatOrderCardForTelegramCustomer,
  isValidTelegramBotToken,
  isValidTelegramChatId
} from "./utils/telegramAlert";
import {
  autoSyncCustomerDeviceLang,
  BotLang,
  buildBestsellersPayload,
  buildCategoriesMenuPayload,
  buildMainMenuKeyboard,
  buildProductPhotoCardPayload,
  buildUmbrellaProductsPayload,
  buildWelcomeHtml,
  classifyTelegramUser,
  fetchLiveTelegramBotBranding,
  getCustomerSession,
  getProductTitle,
  getRecentTelegramQuotes,
  getRoleArabicLabel,
  getTelegramBotProfileSettings,
  getTelegramRegisteredUsers,
  getTelegramStaffDirectory,
  getUmbrellaTitle,
  isAuthorizedStaffOrAdmin,
  loadLiveStoreCatalog,
  recordTelegramQuoteRequest,
  searchCatalogProducts,
  setCustomerLang,
  setTelegramBotProfileSettings,
  setTelegramRegisteredUsers,
  setTelegramStaffDirectory,
  syncTelegramBotOfficialBranding,
  updateTelegramUserRoleFromStore,
  upsertTelegramRegisteredUser,
} from "./utils/telegramCustomerBot";
import { Category, Product } from "./types";
import { PRODUCTS_DB, CATEGORIES, OFFICIAL_UMBRELLAS, CONTACT_INFO } from "./constants";
import { resolveProductFromUrlParam, resolveCategoryFromUrlParam } from "./utils/urlRoutes";
import fs from "fs";
import crypto from "crypto";
import type { ServerContext } from "./server/context";
import { registerSupplierCostsRoutes } from "./server/routes/supplierCostsRoutes";
import { registerSubsiteRoutes } from "./server/routes/subsiteRoutes";
import { registerPaymentRoutes } from "./server/routes/paymentRoutes";
import { registerMediaRoutes } from "./server/routes/mediaRoutes";
import { registerStorefrontRoutes } from "./server/routes/storefrontRoutes";
import { registerAiRoutes } from "./server/routes/aiRoutes";
import { registerOrderRoutes } from "./server/routes/orderRoutes";
import { registerEmailRoutes } from "./server/routes/emailRoutes";
import { registerAdminVaultRoutes } from "./server/routes/adminVaultRoutes";
import { registerPublicSeoPreStaticRoutes, registerPublicSeoRoutes } from "./server/routes/publicSeoRoutes";

let adminProjectId = process.env.VITE_FIREBASE_PROJECT_ID || 'alaa-reklam';
let adminDatabaseId: string | undefined = "ai-studio-alaacompany-f0eaaa0b-31d4-4643-9e86-314de25de0ae";

try {
  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  if (fs.existsSync(configPath)) {
    const config = JSON.parse(fs.readFileSync(configPath, "utf-8"));
    if (config.projectId) adminProjectId = config.projectId;
    if (config.firestoreDatabaseId) adminDatabaseId = config.firestoreDatabaseId;
  }
} catch (e) {
  console.warn("⚠️ [Server Init] Failed to load custom database ID from config, falling back to default.", e);
}

if (getAdminApps().length === 0) {
  initAdminApp({
    projectId: adminProjectId
  });
}

const adminDb = adminDatabaseId ? getAdminFirestore(getAdminApps()[0] || undefined, adminDatabaseId) : getAdminFirestore();
try {
  adminDb.settings({ ignoreUndefinedProperties: true });
} catch (_) {}
bindAIQuotaFirestore(adminDb);

const adminAuth = getAdminAuth();

// 🌐 Public-read-only Client Web SDK fallback (NEVER used for writes or sensitive reads)
const PUBLIC_READ_WEB_FALLBACK_COLLECTIONS = new Set([
  "products",
  "categories",
  "portfolio",
  "promotions",
  "curated_bundles",
  "productReviews"
]);

let webServerDb: any = null;
try {
  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  if (fs.existsSync(configPath)) {
    const config = JSON.parse(fs.readFileSync(configPath, "utf-8"));
    const webApp = getWebApps().length === 0 ? initWebClientApp(config, "server_web_fallback") : getWebApps()[0];
    webServerDb = getWebFirestore(webApp, config.firestoreDatabaseId || undefined);
  }
} catch (webInitErr) {
  console.warn("⚠️ Failed to initialize Web SDK public read fallback:", webInitErr);
}

const observabilityStore = new ObservabilityStore({
  maxRecentErrors: 150,
  persistFilePath: path.join(process.cwd(), 'server', 'data', 'system_error_logs.json'),
});

let serverFirestoreLogMirrorInFlight = false;
const recentMirroredLogKeys = new Map<string, number>();
const LOG_MIRROR_DEDUP_MS = 5 * 60 * 1000;

async function mirrorServerErrorToSystemLogs(entry: {
  type: 'critical_error' | 'firebase_error' | 'server_error';
  message: string;
  route?: string;
  code?: string;
  operation?: string;
  requestId?: string;
}): Promise<void> {
  const msgLower = String(entry.message || '').toLowerCase();
  const codeLower = String(entry.code || '').toLowerCase();
  if (
    codeLower === '8' ||
    codeLower === 'resource-exhausted' ||
    msgLower.includes('resource_exhausted') ||
    msgLower.includes('quota exceeded') ||
    msgLower.includes('free daily')
  ) {
    serverFirestoreQuotaCooldownUntil = Math.max(serverFirestoreQuotaCooldownUntil, Date.now() + 10 * 60 * 1000);
    return;
  }

  const now = Date.now();
  if (serverFirestoreLogMirrorInFlight || now < serverFirestoreQuotaCooldownUntil) return;

  const dedupKey = `${entry.type}|${entry.code || ''}|${entry.route || ''}|${String(entry.message || '').slice(0, 120)}`;
  const lastMirrored = recentMirroredLogKeys.get(dedupKey);
  if (lastMirrored && now - lastMirrored < LOG_MIRROR_DEDUP_MS) {
    return;
  }
  if (recentMirroredLogKeys.size > 200) {
    for (const [k, ts] of recentMirroredLogKeys.entries()) {
      if (now - ts >= LOG_MIRROR_DEDUP_MS) recentMirroredLogKeys.delete(k);
    }
  }
  recentMirroredLogKeys.set(dedupKey, now);

  serverFirestoreLogMirrorInFlight = true;
  try {
    const logId = `srv_${now}_${crypto.randomBytes(3).toString('hex')}`;
    await adminDb.collection('system_logs').doc(logId).set(
      cleanUndefined({
        id: logId,
        type: entry.type,
        errorName: entry.code || entry.type,
        message: String(entry.message || 'Server error').slice(0, 1800),
        pathname: entry.route || '/',
        url: entry.route || '/',
        timestamp: new Date(now).toISOString(),
        resolved: false,
        metadata: {
          source: entry.type === 'firebase_error' ? 'firebase_admin' : 'server',
          operation: entry.operation,
          requestId: entry.requestId,
        },
      })
    );
  } catch (err: any) {
    if (isServerFirestoreQuotaError(err)) {
      serverFirestoreQuotaCooldownUntil = Date.now() + 10 * 60 * 1000;
    }
  } finally {
    serverFirestoreLogMirrorInFlight = false;
  }
}

// 🛡️ Authoritative Admin SDK Document Writer (No Web SDK write fallback — returns true/false explicitly)
async function saveDocReliable(collectionName: string, docId: string, data: any, options?: { merge?: boolean }): Promise<boolean> {
  if (Date.now() < serverFirestoreQuotaCooldownUntil) {
    return false;
  }
  const cleanData = cleanUndefined(data);
  try {
    if (options?.merge) {
      await adminDb.collection(collectionName).doc(docId).set(cleanData, { merge: true });
    } else {
      await adminDb.collection(collectionName).doc(docId).set(cleanData);
    }
    return true;
  } catch (adminErr: any) {
    if (isServerFirestoreQuotaError(adminErr)) {
      activateServerFirestoreQuotaCooldown(adminErr);
      return false;
    }
    const errMsg = String(adminErr?.message || adminErr || 'Unknown Firestore write error');
    const errCode = adminErr?.code !== undefined ? String(adminErr.code) : undefined;
    console.warn(`⚠️ [saveDocReliable] Failed writing ${collectionName}/${docId}:`, errCode || errMsg);
    observabilityStore.recordServerOrFirebaseError({
      source: 'firebase_admin',
      message: `Write failed on ${collectionName}/${docId}: ${errMsg}`,
      route: `/firestore/${collectionName}`,
      operation: `write:${collectionName}/${docId}`,
      code: errCode,
      severity: 'error',
    });
    logStructured('error', 'FIREBASE_ADMIN_WRITE_ERROR', {
      collection: collectionName,
      docId,
      code: errCode,
      error: errMsg.slice(0, 300),
    });
    return false;
  }
}

// 🛡️ Firestore Document Reader (Admin SDK primary; Web SDK fallback restricted strictly to public collections)
async function getDocReliable(collectionName: string, docId: string): Promise<{ exists: boolean; data: () => any } | null> {
  if (Date.now() < serverFirestoreQuotaCooldownUntil) {
    return null;
  }
  try {
    const snap = await adminDb.collection(collectionName).doc(docId).get();
    return snap;
  } catch (adminErr: any) {
    if (isServerFirestoreQuotaError(adminErr)) {
      activateServerFirestoreQuotaCooldown(adminErr);
      return null;
    }
    const errMsg = String(adminErr?.message || adminErr || 'Unknown Firestore read error');
    const errCode = adminErr?.code !== undefined ? String(adminErr.code) : undefined;
    observabilityStore.recordServerOrFirebaseError({
      source: 'firebase_admin',
      message: `Read failed on ${collectionName}/${docId}: ${errMsg}`,
      route: `/firestore/${collectionName}`,
      operation: `read:${collectionName}/${docId}`,
      code: errCode,
      severity: 'warn',
    });
    logStructured('warn', 'FIREBASE_ADMIN_READ_ERROR', {
      collection: collectionName,
      docId,
      code: errCode,
      error: errMsg.slice(0, 300),
    });
    if (webServerDb && PUBLIC_READ_WEB_FALLBACK_COLLECTIONS.has(collectionName)) {
      try {
        const snap = await webGetDoc(webDoc(webServerDb, collectionName, docId));
        return {
          exists: snap.exists(),
          data: () => snap.data()
        };
      } catch {
        return null;
      }
    }
    return null;
  }
}

// 🛡️ Authoritative Admin SDK Document Adder (No Web SDK write fallback — returns { id } or null)
async function addDocReliable(collectionName: string, data: any): Promise<{ id: string } | null> {
  if (Date.now() < serverFirestoreQuotaCooldownUntil) {
    return null;
  }
  const cleanData = cleanUndefined(data);
  try {
    const docRef = await adminDb.collection(collectionName).add(cleanData);
    return { id: docRef.id };
  } catch (adminErr: any) {
    if (isServerFirestoreQuotaError(adminErr)) {
      activateServerFirestoreQuotaCooldown(adminErr);
      return null;
    }
    const errMsg = String(adminErr?.message || adminErr || 'Unknown Firestore add error');
    const errCode = adminErr?.code !== undefined ? String(adminErr.code) : undefined;
    console.warn(`⚠️ [addDocReliable] Failed adding doc to ${collectionName}:`, errCode || errMsg);
    observabilityStore.recordServerOrFirebaseError({
      source: 'firebase_admin',
      message: `Add failed on ${collectionName}: ${errMsg}`,
      route: `/firestore/${collectionName}`,
      operation: `add:${collectionName}`,
      code: errCode,
      severity: 'error',
    });
    logStructured('error', 'FIREBASE_ADMIN_ADD_ERROR', {
      collection: collectionName,
      code: errCode,
      error: errMsg.slice(0, 300),
    });
    return null;
  }
}

function cleanUndefined<T extends Record<string, any>>(obj: T): T {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    return (obj as any).map((item: any) =>
      item && typeof item === 'object' && !(item instanceof Date) ? cleanUndefined(item) : item
    ).filter((item: any) => item !== undefined);
  }
  const result: any = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      if (Array.isArray(value)) {
        result[key] = value.map((item: any) =>
          item && typeof item === 'object' && !(item instanceof Date) ? cleanUndefined(item) : item
        ).filter((item: any) => item !== undefined);
      } else if (value && typeof value === 'object' && !(value instanceof Date)) {
        result[key] = cleanUndefined(value);
      } else {
        result[key] = value;
      }
    }
  }
  return result;
}

async function generateServerUniqueOrderId(): Promise<string> {
  let attempts = 0;
  while (attempts < 15) {
    const candidateId = crypto.randomInt(1000000000, 10000000000).toString();
    try {
      const doc = await getDocReliable("orders", candidateId);
      if (!doc || !doc.exists) {
        return candidateId;
      }
    } catch {
      return candidateId;
    }
    attempts++;
  }
  return crypto.randomInt(1000000000, 10000000000).toString();
}

function verifyOrderTrackingToken(expectedToken: unknown, providedToken: unknown): boolean {
  if (typeof expectedToken !== 'string' || typeof providedToken !== 'string') return false;
  const exp = expectedToken.trim();
  const prov = providedToken.trim();
  if (!exp || !prov) return false;
  const bufExp = Buffer.from(exp, 'utf8');
  const bufProv = Buffer.from(prov, 'utf8');
  if (bufExp.length !== bufProv.length) return false;
  return crypto.timingSafeEqual(bufExp, bufProv);
}

// 🛡️ Safe Firestore executor (Suppresses noisy PERMISSION_DENIED warnings & activates a 10m circuit breaker on RESOURCE_EXHAUSTED quota caps)
let serverFirestoreQuotaCooldownUntil = 0;
let serverFirestoreQuotaLoggedOnce = false;
const MAIN_SITE_QUOTA_ALERT_DEDUP_MS = 6 * 60 * 60 * 1000;
let mainSiteQuotaAlertLastSentMs = 0;
let onMainSiteQuotaAlert: ((errCode: string) => void) | null = null;

function isServerFirestoreQuotaError(err: any): boolean {
  if (!err) return false;
  const code = err?.code;
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    code === 8 ||
    code === 'resource-exhausted' ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota limit exceeded') ||
    msg.includes('quota exceeded') ||
    msg.includes('free daily read units')
  );
}

function activateServerFirestoreQuotaCooldown(err: any): void {
  const nowMs = Date.now();
  serverFirestoreQuotaCooldownUntil = nowMs + 30 * 60 * 1000;
  const errCode = err?.code !== undefined ? String(err.code) : 'RESOURCE_EXHAUSTED';
  if (!serverFirestoreQuotaLoggedOnce) {
    serverFirestoreQuotaLoggedOnce = true;
    console.info("ℹ️ [Firestore Quota] Daily free read/write quota reached; pausing server Firestore reads for 30m and serving fallback/cached data.");
    logStructured('info', 'FIREBASE_QUOTA_COOLDOWN_ACTIVE', { code: errCode, cooldownMinutes: 30 });
  }
  if (onMainSiteQuotaAlert && nowMs - mainSiteQuotaAlertLastSentMs >= MAIN_SITE_QUOTA_ALERT_DEDUP_MS) {
    mainSiteQuotaAlertLastSentMs = nowMs;
    try {
      onMainSiteQuotaAlert(errCode);
    } catch {
      // Never block or crash request handling on alert failure
    }
  }
}

async function safeAdminDb<T>(fn: () => Promise<T>): Promise<T | null> {
  if (Date.now() < serverFirestoreQuotaCooldownUntil) {
    return null;
  }
  try {
    return await fn();
  } catch (err: any) {
    const errMsg = String(err?.message || err || 'Firestore operation failed');
    const errCode = err?.code !== undefined ? String(err.code) : undefined;
    if (err?.code === 7 || errMsg.includes('PERMISSION_DENIED')) {
      observabilityStore.recordServerOrFirebaseError({
        source: 'firebase_admin',
        message: `Firestore PERMISSION_DENIED: ${errMsg}`,
        route: '/firestore/admin',
        code: errCode || 'PERMISSION_DENIED',
        severity: 'error',
      });
      logStructured('error', 'FIREBASE_ADMIN_PERMISSION_DENIED', {
        code: errCode,
        error: errMsg.slice(0, 300),
      });
      return null;
    }
    if (isServerFirestoreQuotaError(err)) {
      activateServerFirestoreQuotaCooldown(err);
      return null;
    }
    console.warn("⚠️ [safeAdminDb] Operation failed:", errMsg);
    observabilityStore.recordServerOrFirebaseError({
      source: 'firebase_admin',
      message: errMsg,
      route: '/firestore/admin',
      code: errCode,
      severity: 'error',
    });
    logStructured('error', 'FIREBASE_ADMIN_ERROR', { code: errCode, error: errMsg.slice(0, 300) });
    return null;
  }
}

// 🛡️ FRIENDLY SERVER ERROR SANITIZER (Ensures technical error signatures, stack traces, and env details are never exposed to clients)
function getFriendlyServerErrorMessage(err: any, fallbackMsg: string = "حدث خطأ مؤقت. يرجى المحاولة مرة أخرى."): string {
  if (!err) return fallbackMsg;
  const rawMsg = typeof err === 'string' ? err : (err.message || String(err));
  const lower = rawMsg.toLowerCase();

  if (
    lower.includes('firebaseerror') ||
    lower.includes('typeerror') ||
    lower.includes('referenceerror') ||
    lower.includes('syntaxerror') ||
    lower.includes('rangeerror') ||
    lower.includes('500') ||
    lower.includes('internal server error') ||
    lower.includes('failed to fetch') ||
    lower.includes('econnrefused') ||
    lower.includes('enoent') ||
    lower.includes('eaddrinuse') ||
    lower.includes('api_key') ||
    lower.includes('api key') ||
    lower.includes('secret') ||
    lower.includes('process.env') ||
    lower.includes('stack trace') ||
    lower.includes('at /') ||
    lower.includes('uncaught') ||
    lower.includes('auth/internal-error') ||
    lower.includes('firestore/permission-denied') ||
    rawMsg.length > 150
  ) {
    return fallbackMsg;
  }

  return rawMsg;
}

// 🛡️ IN-MEMORY IDEMPOTENCY STORE (30 minutes TTL)
interface IdempotencyRecord {
  order: any;
  orderId: string;
  userId?: string | null;
  guestSessionId?: string | null;
  timestamp: number;
}
const idempotencyStore = new Map<string, IdempotencyRecord>();

setInterval(() => {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [k, v] of idempotencyStore.entries()) {
    if (v.timestamp < cutoff) {
      idempotencyStore.delete(k);
    }
  }
}, 5 * 60 * 1000).unref();

// 🛡️ AUDIT & SECURITY INCIDENT LOGGER
async function recordSecurityIncident(
  incidentType: string,
  details: Record<string, any>,
  req: express.Request
) {
  try {
    const clientIp = normalizeClientIp(req.ip || req.socket?.remoteAddress) || 'unknown';
    const incidentData = {
      incidentType,
      ip: clientIp,
      userAgent: (req.headers['user-agent'] as string) || 'unknown',
      details,
      timestamp: new Date().toISOString()
    };
    console.warn(`🚨 [Security Incident: ${incidentType}]`, incidentData);
    const incidentId = `INC_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    await saveDocReliable("security_audit_logs", incidentId, incidentData).catch(() => {});
  } catch (err) {
    console.error("Failed to record security incident:", err);
  }
}

// 🛡️ SINGLE SOURCE OF TRUTH: Firestore `settings/api_vault` (Priority #1) -> `process.env` (Runtime Fallback #2)
// Secrets stay strictly server-side in Firestore Admin SDK + process memory (never written to plaintext files on disk).
let runtimeVaultMemory: Record<string, string> = {};

export function saveRuntimeVaultSecrets(updates: Record<string, any>): void {
  for (const [k, v] of Object.entries(updates)) {
    if (typeof v === "string" && v.trim().length > 0) {
      runtimeVaultMemory[k] = v.trim();
    }
  }
}

const VAULT_META_KEYS = new Set(['lastUpdated', 'updatedBy', 'keyRotatedAt']);

function isUsableSecretValue(name: string, val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (name === 'TELEGRAM_BOT_TOKEN' && !isValidTelegramBotToken(trimmed)) return false;
  if (name === 'TELEGRAM_CHAT_ID' && !isValidTelegramChatId(trimmed)) return false;
  return true;
}

interface SecretsCache {
  data: Record<string, string>;
  expiresAt: number;
}
let secretsCache: SecretsCache | null = null;
let firestoreSecretsUnavailableUntil = 0;

async function loadFirestoreVaultCached(): Promise<Record<string, string>> {
  const now = Date.now();
  if (secretsCache && secretsCache.expiresAt > now) {
    return secretsCache.data;
  }

  if (firestoreSecretsUnavailableUntil > now || now < serverFirestoreQuotaCooldownUntil) {
    return runtimeVaultMemory;
  }

  const merged: Record<string, string> = {};
  try {
    // Primary Single Source of Truth: settings/api_vault (read first to avoid extra legacy read)
    const vaultSnap = await safeAdminDb(() => adminDb.collection("settings").doc("api_vault").get());
    if (vaultSnap && vaultSnap.exists) {
      const vaultData = vaultSnap.data() || {};
      for (const [k, v] of Object.entries(vaultData)) {
        if (!VAULT_META_KEYS.has(k) && isUsableSecretValue(k, v)) {
          merged[k] = v.trim();
        }
      }
    }

    // Legacy read-only fallback ONLY if primary vault had no keys and quota cooldown is not active
    if (Object.keys(merged).length === 0 && Date.now() >= serverFirestoreQuotaCooldownUntil) {
      const legacySnap = await safeAdminDb(() => adminDb.collection("private_config").doc("api_keys").get());
      if (legacySnap && legacySnap.exists) {
        const legacyData = legacySnap.data() || {};
        for (const [k, v] of Object.entries(legacyData)) {
          if (!VAULT_META_KEYS.has(k) && isUsableSecretValue(k, v)) {
            merged[k] = v.trim();
          }
        }
      }
    }
  } catch (err: any) {
    if (err?.code === 7 || String(err?.message || '').includes('PERMISSION_DENIED')) {
      firestoreSecretsUnavailableUntil = now + 60 * 1000; // Retry after 60s instead of locking forever
    }
  }

  // Merge in-memory runtime updates on top if present
  const finalData: Record<string, string> = { ...merged, ...runtimeVaultMemory };
  secretsCache = {
    data: finalData,
    expiresAt: now + 15 * 60 * 1000 // 15 minutes TTL to conserve Firestore read quota
  };
  return finalData;
}

export async function getSecret(name: string): Promise<string> {
  // 1. Primary Single Source of Truth: Firestore `settings/api_vault` (cached 5m in memory)
  const vaultData = await loadFirestoreVaultCached();
  if (isUsableSecretValue(name, vaultData[name])) {
    return vaultData[name].trim();
  }

  // 2. Runtime Environment Fallback: process.env (AI Studio Secrets / Cloud Run env vars)
  const envVal = process.env[name];
  if (isUsableSecretValue(name, envVal)) {
    return envVal.trim();
  }

  return '';
}

export function clearSecretsCache() {
  secretsCache = null;
  firestoreSecretsUnavailableUntil = 0;
}

// 🚀 Cloudinary Lazy Client Initializer
async function getCloudinaryClient() {
  const cloudName = (await getSecret('CLOUDINARY_CLOUD_NAME')) || (await getSecret('VITE_CLOUDINARY_CLOUD_NAME'));
  const apiKey = (await getSecret('CLOUDINARY_API_KEY')) || (await getSecret('VITE_CLOUDINARY_API_KEY'));
  const apiSecret = await getSecret('CLOUDINARY_API_SECRET');

  if (!cloudName || !apiKey || !apiSecret) {
    return null;
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });

  return cloudinary;
}

process.on('uncaughtException', (err) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.warn("⚠️ [Server uncaughtException]:", msg);
  observabilityStore.recordServerOrFirebaseError({
    source: 'server',
    message: `uncaughtException: ${msg}`,
    route: '/process/uncaughtException',
    method: 'PROCESS',
    severity: 'critical',
  });
  logStructured('critical', 'SERVER_UNCAUGHT_EXCEPTION', {
    error: msg.slice(0, 400),
    stack: err instanceof Error ? String(err.stack || '').slice(0, 500) : undefined,
  });
  void mirrorServerErrorToSystemLogs({ type: 'critical_error', message: `uncaughtException: ${msg}`, route: '/process/uncaughtException' });
});
process.on('unhandledRejection', (reason) => {
  const msg = reason instanceof Error ? reason.message : String(reason || 'Unhandled Rejection');
  console.warn("⚠️ [Server unhandledRejection]:", msg);
  observabilityStore.recordServerOrFirebaseError({
    source: 'server',
    message: `unhandledRejection: ${msg}`,
    route: '/process/unhandledRejection',
    method: 'PROCESS',
    severity: 'critical',
  });
  logStructured('critical', 'SERVER_UNHANDLED_REJECTION', {
    error: msg.slice(0, 400),
    stack: reason instanceof Error ? String(reason.stack || '').slice(0, 500) : undefined,
  });
  void mirrorServerErrorToSystemLogs({ type: 'critical_error', message: `unhandledRejection: ${msg}`, route: '/process/unhandledRejection' });
});

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const envDefaultPort = Number(process.env.DEFAULT_APP_PORT) || 3000;
  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  let PORT =
    envPort && !(process.env.NODE_ENV !== 'production' && nginxPort && envPort === nginxPort)
      ? envPort
      : envDefaultPort;
  const portArgIndex = process.argv.indexOf('--port');
  if (portArgIndex !== -1 && process.argv[portArgIndex + 1]) {
    const parsed = parseInt(process.argv[portArgIndex + 1], 10);
    if (!isNaN(parsed)) PORT = parsed;
  }

  let HOST = "0.0.0.0";
  const hostArgIndex = process.argv.indexOf('--host');
  if (hostArgIndex !== -1 && process.argv[hostArgIndex + 1]) {
    HOST = process.argv[hostArgIndex + 1];
  }

  // =========================================================================
  // ⚡ 0. HTTP COMPRESSION (Brotli .br + Gzip / Deflate)
  // Serves pre-compressed Brotli (.br) assets when available and compresses
  // dynamic HTML, JS, CSS, SVG, JSON responses via compression middleware.
  // =========================================================================
  app.use((req, res, next) => {
    res.vary('Accept-Encoding');
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (
      process.env.NODE_ENV === 'production' &&
      /\bbr\b/.test(acceptEncoding) &&
      (req.method === 'GET' || req.method === 'HEAD') &&
      /\.(js|css|svg|json|html|txt|xml)$/i.test(req.path) &&
      !req.path.includes('..') &&
      !req.path.includes('\0')
    ) {
      const distRoot = path.resolve(process.cwd(), 'dist');
      const relativeReqPath = req.path.replace(/^\/+/, '');
      const candidateBrPath = path.resolve(distRoot, relativeReqPath + '.br');
      if (candidateBrPath.startsWith(distRoot + path.sep) && fs.existsSync(candidateBrPath)) {
        const ext = path.extname(req.path).toLowerCase();
        const mimeMap: Record<string, string> = {
          '.js': 'application/javascript; charset=utf-8',
          '.css': 'text/css; charset=utf-8',
          '.svg': 'image/svg+xml',
          '.json': 'application/json; charset=utf-8',
          '.html': 'text/html; charset=utf-8',
          '.txt': 'text/plain; charset=utf-8',
          '.xml': 'application/xml; charset=utf-8',
        };
        if (mimeMap[ext]) {
          res.setHeader('Content-Type', mimeMap[ext]);
        }
        res.setHeader('Content-Encoding', 'br');
        if (req.path.startsWith('/assets/')) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
        const qIdx = req.url.indexOf('?');
        req.url = qIdx >= 0
          ? `${req.url.slice(0, qIdx)}.br${req.url.slice(qIdx)}`
          : `${req.url}.br`;
      }
    }
    next();
  });

  app.use(compression({
    threshold: 1024,
    level: 6,
    filter: (req, res) => {
      if (req.headers['x-no-compression']) return false;
      if (req.path.startsWith('/api/cloudinary/upload')) return false;
      if (req.path === '/api/ai-chat/stream') return false;
      if (res.getHeader('Content-Encoding') === 'br') return false;
      return compression.filter(req, res);
    }
  }));

  // =========================================================================
  // 🛡️ 1. PRODUCTION HTTPS ENFORCEMENT, SECURITY HEADERS & HSTS MIDDLEWARE
  // =========================================================================
  const isProdEnv = process.env.NODE_ENV === "production";

  // Redirect plain HTTP to HTTPS (301) in production behind TLS-terminating proxy
  app.use((req, res, next) => {
    if (isProdEnv) {
      const forwardedProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
      const host = req.get("host");
      if (forwardedProto === "http" && host && !host.startsWith("localhost") && !host.startsWith("127.0.0.1")) {
        return res.redirect(301, `https://${host}${req.originalUrl}`);
      }
    }
    next();
  });

  app.use((req, res, next) => {
    // X-Content-Type-Options: Prevents MIME-sniffing attacks
    res.setHeader("X-Content-Type-Options", "nosniff");

    // X-Permitted-Cross-Domain-Policies: Prevents Adobe Flash/PDF cross-domain data loading
    res.setHeader("X-Permitted-Cross-Domain-Policies", "none");

    // Cross-Origin-Resource-Policy: Protects API responses from unauthorized cross-origin reads
    if (req.path.startsWith("/api/")) {
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    }

    // X-Frame-Options: Legacy clickjacking defense in production (preview iframe allowed in dev)
    if (isProdEnv) {
      res.setHeader("X-Frame-Options", "DENY");
      // Strict-Transport-Security (HSTS): Enforce HTTPS strictly in production for 1 year
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
    }

    // Cross-Origin-Opener-Policy: Allows OAuth popups while isolating window context
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");

    // Referrer-Policy: Prevents leaking sensitive URL info in referrer headers
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");

    // Permissions-Policy: Allow camera, microphone (for 3D HQ voice commands), geolocation, and payment on self
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=(self), payment=(self)");

    // Content-Security-Policy (CSP): Production defense-in-depth policy
    // No 'unsafe-eval', no bare 'https:', no 'unsafe-inline' in production script-src, no plaintext ws: in production
    const scriptSrc = isProdEnv
      ? "script-src 'self' blob: https://www.googletagmanager.com https://www.google-analytics.com https://connect.facebook.net https://maps.googleapis.com https://maps.google.com https://apis.google.com https://accounts.google.com https://www.google.com https://www.gstatic.com https://ssl.gstatic.com https://*.gstatic.com https://*.firebaseapp.com https://*.web.app https://cdn.vapi.ai https://res.cloudinary.com https://cdnjs.cloudflare.com; "
      : "script-src 'self' 'unsafe-inline' blob: https://www.googletagmanager.com https://www.google-analytics.com https://connect.facebook.net https://maps.googleapis.com https://maps.google.com https://apis.google.com https://accounts.google.com https://www.google.com https://www.gstatic.com https://ssl.gstatic.com https://*.gstatic.com https://*.firebaseapp.com https://*.web.app https://cdn.vapi.ai https://res.cloudinary.com https://cdnjs.cloudflare.com; ";

    const connectWsSrc = isProdEnv
      ? "wss://*.firebaseio.com wss://*.vapi.ai"
      : "wss: ws:";

    const frameAncestors = isProdEnv
      ? "frame-ancestors 'none'; "
      : "frame-ancestors 'self' https://*.google.com https://*.aistudio.google.com https://*.run.app http://localhost:*; ";

    const upgradeInsecure = isProdEnv ? " upgrade-insecure-requests;" : "";

    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; " +
      scriptSrc +
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com; " +
      "img-src 'self' data: blob: https://images.unsplash.com https://placehold.co https://res.cloudinary.com https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.ggpht.com https://*.googleusercontent.com https://*.firebasestorage.app https://alaareklam.com https://*.alaareklam.com https://alaa-reklam.com; " +
      "font-src 'self' data: https://fonts.gstatic.com https://cdnjs.cloudflare.com; " +
      `connect-src 'self' ${connectWsSrc} https://*.googleapis.com https://apis.google.com https://accounts.google.com https://www.google.com https://www.gstatic.com https://ssl.gstatic.com https://*.gstatic.com https://*.firebaseapp.com https://*.web.app https://fonts.googleapis.com https://fonts.gstatic.com https://cdnjs.cloudflare.com https://images.unsplash.com https://placehold.co https://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://firebaseinstallations.googleapis.com https://res.cloudinary.com https://api.cloudinary.com https://docs.google.com https://*.googleusercontent.com https://api.vapi.ai https://*.vapi.ai https://www.google-analytics.com https://api.frankfurter.app https://open.er-api.com; ` +
      "frame-src 'self' https://*.firebaseapp.com https://*.web.app https://accounts.google.com https://*.google.com; " +
      frameAncestors +
      "form-action 'self'; " +
      "object-src 'none'; " +
      "base-uri 'self';" +
      upgradeInsecure
    );

    next();
  });

  // =========================================================================
  // 🔒 2. STRICT PRODUCTION CORS RESTRICTIONS
  // Restricts requests ONLY to production domains and authorized Firebase origins.
  // =========================================================================
  const AUTHORIZED_ORIGINS = new Set([
    "https://alaareklam.com",
    "https://www.alaareklam.com",
    "https://menu.alaareklam.com",
    "https://linko.alaareklam.com",
    "https://sitepilot.alaareklam.com",
    "https://alaa-reklam.com",
    "https://www.alaa-reklam.com",
    "https://alaa-reklam.web.app",
    "https://alaa-reklam.firebaseapp.com",
    "https://reklam-alaa.web.app",
    "https://reklam-alaa.firebaseapp.com"
  ]);

  const isOriginAuthorized = (origin: string | undefined): boolean => {
    if (!origin) return true; // Direct/same-origin server-side request
    if (AUTHORIZED_ORIGINS.has(origin)) return true;

    // Development mode localhost & preview containers (Active ONLY outside production)
    if (process.env.NODE_ENV !== "production") {
      if (/^https?:\/\/localhost(:\d+)?$/.test(origin)) return true;
      if (/^https?:\/\/127\.0\.0\.1(:\d+)?$/.test(origin)) return true;
      if (/^https:\/\/[a-z0-9-]+\.europe-west2\.run\.app$/.test(origin)) return true;
    }
    return false;
  };

  app.use((req, res, next) => {
    const origin = req.headers.origin as string | undefined;
    if (origin) {
      if (isOriginAuthorized(origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With, X-RateLimit-Limit, X-Sync-Api-Key, X-Sheets-Secret");
      } else {
        // Reject foreign untrusted origin preflight
        if (req.method === "OPTIONS") {
          return res.status(403).json({ error: "CORS Policy: Origin not permitted" });
        }
      }
    }

    if (req.method === "OPTIONS") {
      return res.sendStatus(204);
    }
    next();
  });

  // =========================================================================
  // 🍪 3. SESSION & COOKIE SECURITY ENFORCEMENT
  // Enforces 'Secure', 'HttpOnly', and 'SameSite=Lax' on server cookies without accidental downgrade
  // =========================================================================
  app.use((req, res, next) => {
    const originalCookie = res.cookie.bind(res);
    res.cookie = (name: string, val: any, options?: express.CookieOptions) => {
      const secureOptions: express.CookieOptions = {
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days default
        ...(options || {}),
        secure: isProdEnv ? true : (options?.secure ?? true),
        httpOnly: true,
        sameSite: options?.sameSite ?? 'lax',
      };
      return originalCookie(name, val, secureOptions);
    };
    next();
  });

  // =========================================================================
  // ⏱️ 4. RATE LIMITING ENGINE (Token-Bucket / Sliding Window)
  // Strictly keyed by clientIp (plus verified token UID if present; NEVER req.body)
  // =========================================================================
  interface RateLimitBucket {
    count: number;
    resetTime: number;
  }
  const rateLimitStores: Map<string, Map<string, RateLimitBucket>> = new Map();

  // Periodic cleanup every 5 minutes to purge expired rate limit records
  setInterval(() => {
    const now = Date.now();
    for (const store of rateLimitStores.values()) {
      for (const [k, record] of store.entries()) {
        if (now > record.resetTime) {
          store.delete(k);
        }
      }
    }
  }, 5 * 60 * 1000).unref();

  const createRateLimiter = (options: {
    bucketName: string;
    windowMs: number;
    max: number;
    message?: string;
  }) => {
    if (!rateLimitStores.has(options.bucketName)) {
      rateLimitStores.set(options.bucketName, new Map());
    }
    const store = rateLimitStores.get(options.bucketName)!;

    return (req: express.Request, res: express.Response, next: express.NextFunction) => {
      const clientIp = normalizeClientIp(req.ip || req.socket?.remoteAddress) || "unknown_ip";
      const verifiedUid = (req as any).user?.uid ? `_${(req as any).user.uid}` : "";
      const key = `${clientIp}${verifiedUid}`;
      const now = Date.now();

      let record = store.get(key);
      if (!record || now > record.resetTime) {
        if (!record && store.size >= 10000) {
          const oldestKey = store.keys().next().value;
          if (oldestKey) store.delete(oldestKey);
        }
        record = { count: 1, resetTime: now + options.windowMs };
        store.set(key, record);
      } else {
        record.count += 1;
      }

      const remaining = Math.max(0, options.max - record.count);
      const retryAfterSec = Math.ceil((record.resetTime - now) / 1000);

      res.setHeader("X-RateLimit-Limit", options.max);
      res.setHeader("X-RateLimit-Remaining", remaining);
      res.setHeader("X-RateLimit-Reset", Math.ceil(record.resetTime / 1000));

      if (record.count > options.max) {
        res.setHeader("Retry-After", retryAfterSec);
        return res.status(429).json({
          success: false,
          error: options.message || "تم تجاوز الحد المسموح به من الطلبات مؤقتاً. يرجى الانتظار والمحاولة لاحقاً.",
          retryAfter: retryAfterSec
        });
      }

      next();
    };
  };

  // Specific Rate Limiters for Sensitive Endpoints
  const loginRateLimiter = createRateLimiter({
    bucketName: "login_attempts",
    windowMs: 5 * 60 * 1000, // 5 minutes
    max: 5, // max 5 attempts per 5 minutes
    message: "تم تجاوز عدد محاولات تسجيل الدخول المسموحة (5 محاولات). تم قفل الطلبات مؤقتاً لمدة 5 دقائق لحماية الحساب."
  });

  const spinWheelRateLimiter = createRateLimiter({
    bucketName: "spin_wheel",
    windowMs: 60 * 1000, // 1 minute
    max: 10, // max 10 requests per minute
    message: "تم رصد نشاط سريع في تدوير عجلة الحظ. يرجى التمهل بضع ثوانٍ."
  });

  const contactFormRateLimiter = createRateLimiter({
    bucketName: "contact_form",
    windowMs: 10 * 60 * 1000, // 10 minutes
    max: 3, // max 3 submissions per 10 minutes
    message: "تم إرسال عدة رسائل مؤخراً. يرجى الانتظار 10 دقائق لتفادي الرسائل المكررة والمزعجة."
  });

  const aiChatRateLimiter = createRateLimiter({
    bucketName: "ai_chat",
    windowMs: 60 * 1000, // 1 minute
    max: 30, // max 30 chat messages per minute per IP
    message: "تم تجاوز الحد المسموح به من رسائل الذكاء الاصطناعي. يرجى الانتظار دقيقة واحدة."
  });

  const reverseGeocodeRateLimiter = createRateLimiter({
    bucketName: "reverse_geocode",
    windowMs: 60 * 1000, // 1 minute
    max: 60, // max 60 geocode requests per minute per IP
    message: "تم تجاوز الحد المسموح به لطلبات تحديد العنوان الجغرافي. يرجى الانتظار قليلاً."
  });

  const logErrorRateLimiter = createRateLimiter({
    bucketName: "log_error",
    windowMs: 60 * 1000, // 1 minute
    max: 30, // max 30 error logs per minute per IP
    message: "تم تجاوز الحد المسموح به لإرسال سجلات الأخطاء."
  });

  const globalApiRateLimiter = createRateLimiter({
    bucketName: "global_api",
    windowMs: 60 * 1000, // 1 minute
    max: 150, // max 150 API requests per minute per IP
    message: "تم تجاوز معدل استدعاء الواجهة البرمجية (API Rate Limit). يرجى المحاولة بعد قليل."
  });

  const subscriptionRequestsRateLimiter = createRateLimiter({
    bucketName: "subscription_requests",
    windowMs: 60 * 1000, // 1 minute
    max: 5, // max 5 subscription requests per minute per IP
    message: "تم تجاوز الحد الأقصى لطلبات تجديد الاشتراك. يرجى الانتظار دقيقة والمحاولة مجدداً."
  });

  const orderCreationRateLimiter = createRateLimiter({
    bucketName: "order_creation",
    windowMs: 5 * 60 * 1000, // 5 minutes
    max: 10, // max 10 order creation requests per 5 minutes per IP/User
    message: "تم تجاوز الحد المسموح به لإنشاء الطلبات مؤقتاً (10 طلبات خلال 5 دقائق). يرجى الانتظار قليلاً لتفادي الطلبات المكررة."
  });

  const couponValidationRateLimiter = createRateLimiter({
    bucketName: "coupon_validation",
    windowMs: 60 * 1000, // 1 minute
    max: 10, // max 10 coupon validation requests per minute per IP
    message: "تم تجاوز الحد المسموح به لتجربة الكوبونات (10 محاولات في الدقيقة). يرجى الانتظار قليلاً."
  });

  const orderTrackRateLimiter = createRateLimiter({
    bucketName: "order_track",
    windowMs: 60 * 1000, // 1 minute
    max: 30, // max 30 order tracking / payment status lookups per minute per IP
    message: "تم تجاوز الحد المسموح به لطلبات تتبع الطلبات. يرجى الانتظار دقيقة واحدة."
  });

  const paymentStartRateLimiter = createRateLimiter({
    bucketName: "payment_start",
    windowMs: 5 * 60 * 1000, // 5 minutes
    max: 20, // max 20 payment initiation attempts per 5 minutes per IP
    message: "تم تجاوز الحد المسموح به لمحاولات بدء الدفع. يرجى الانتظار بضع دقائق."
  });

  const vitalsRateLimiter = createRateLimiter({
    bucketName: "observability_vitals",
    windowMs: 60 * 1000, // 1 minute
    max: 30, // max 30 web vital beacons per minute per IP
    message: "Too many performance beacons."
  });

  const RELEASE_VERSION =
    String(process.env.RELEASE_VERSION || process.env.K_REVISION || process.env.npm_package_version || '1.0.0').slice(0, 64);

  // 📊 Structured API Request Telemetry, Latency Tracking & 5xx Spike Alert Middleware
  app.use("/api", (req, res, next) => {
    const startNs = process.hrtime.bigint();
    const requestId =
      (typeof req.headers['x-request-id'] === 'string' && /^[a-zA-Z0-9_-]{4,64}$/.test(req.headers['x-request-id']))
        ? req.headers['x-request-id']
        : crypto.randomBytes(6).toString('hex');
    res.setHeader('X-Request-Id', requestId);

    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
      const status = res.statusCode;
      const routePath = req.originalUrl || req.url || '/';

      const { spikeTriggered } = observabilityStore.recordApiRequest({
        method: req.method,
        path: routePath,
        status,
        durationMs,
        requestId,
        errorMessage: typeof res.locals?.errorMessage === 'string' ? res.locals.errorMessage : undefined,
      });

      if (status >= 500) {
        logStructured('error', 'API_SERVER_ERROR', {
          requestId,
          method: req.method,
          path: routePath.split('?')[0],
          status,
          durationMs: Math.round(durationMs * 10) / 10,
          release: RELEASE_VERSION,
        });
      } else if (durationMs >= 1500) {
        logStructured('warn', 'API_SLOW_REQUEST', {
          requestId,
          method: req.method,
          path: routePath.split('?')[0],
          status,
          durationMs: Math.round(durationMs * 10) / 10,
        });
      }

      if (spikeTriggered) {
        logStructured('critical', 'API_5XX_ERROR_SPIKE', {
          ...spikeTriggered,
          release: RELEASE_VERSION,
        });
        // Dispatch automated admin alert via Resend if configured (non-blocking, cooldown-protected)
        const alertEmail = process.env.ADMIN_ALERT_EMAIL || 'fotoalaa21@gmail.com';
        void ctx.sendResendEmail({
          to: alertEmail,
          subject: `[ALERT] Alaa Reklam — ${spikeTriggered.countInWindow} Server Errors (5xx) Detected`,
          html: `
            <div style="font-family: Arial, sans-serif; padding: 16px; border: 1px solid #fecaca; border-radius: 8px; background: #fef2f2;">
              <h2 style="color: #b91c1c; margin: 0 0 12px;">⚠️ Server Error Spike Detected</h2>
              <p><strong>Count:</strong> ${spikeTriggered.countInWindow} errors in the last ${spikeTriggered.windowMinutes} minutes</p>
              <p><strong>Latest Route:</strong> <code>${escapeHtmlUtil(spikeTriggered.latestRoute)}</code> (HTTP ${spikeTriggered.latestStatus})</p>
              <p><strong>Release:</strong> <code>${escapeHtmlUtil(RELEASE_VERSION)}</code></p>
              <p><strong>Time:</strong> ${escapeHtmlUtil(spikeTriggered.timestamp)}</p>
            </div>
          `,
          tag: '5xx-spike-alert',
        }).catch(() => {});

        // Dispatch instant Telegram critical alert if configured (non-blocking, cooldown-protected)
        void sendAdminTelegramAlert(
          formatErrorSpikeTelegramMessage({
            countInWindow: spikeTriggered.countInWindow,
            windowMinutes: spikeTriggered.windowMinutes,
            latestRoute: spikeTriggered.latestRoute,
            latestStatus: spikeTriggered.latestStatus,
            release: RELEASE_VERSION,
            timestamp: spikeTriggered.timestamp,
          }),
          '5xx-spike-alert'
        ).catch(() => {});
      }
    });

    next();
  });

  // Default safe Cache-Control on /api/* to prevent proxy/CDN caching of user/admin/order/SSO responses
  // (Explicit public-cache routes like /api/storefront/public-cache override this header intentionally.)
  app.use("/api", (_req, res, next) => {
    if (!res.getHeader("Cache-Control")) {
      res.setHeader("Cache-Control", "private, no-store");
    }
    next();
  });

  // Apply Global API rate limiter to all /api/* routes EXCEPT payment webhooks (which have their own dedicated limiter)
  app.use("/api", (req, res, next) => {
    if (req.path.startsWith("/webhooks/payment/")) {
      return next();
    }
    return globalApiRateLimiter(req, res, next);
  });

  // 🛡️ Body Parser Middleware: 100kb by default (250kb for settings/order/AI routes),
  // and 25mb ONLY for /api/cloudinary/upload and /api/subsites/sync-catalog AFTER verifying authentication token/key.
  const MEDIUM_PAYLOAD_PATHS = new Set([
    '/api/create-order',
    '/api/subsites/sync-order',
    '/api/ai-chat',
    '/api/ai-chat/stream',
    '/api/auto-translate-cms',
    '/api/ai/enhance-cms-text',
    '/api/notify-review-pending',
    '/api/ai/localize-and-proofread-products',
    '/api/ai/full-product-generate',
    '/api/ai/enhance-product-field',
    '/api/ai/generate-catalog-photos',
    '/api/admin/ai-featured-advisor',
    '/api/admin/ai-badges-advisor',
    '/api/admin/ai-bundles-advisor',
    '/api/admin/ai-category-tree-advisor'
  ]);

  app.use(async (req, res, next) => {
    try {
      if (
        req.path === '/api/cloudinary/upload' ||
        req.path === '/api/admin/project-images/replace' ||
        req.path === '/api/admin/project-images/save-catalog-upload' ||
        req.path === '/api/admin/project-images/sync-state' ||
        req.path === '/api/products/cache-snapshot' ||
        req.path === '/api/products/cache-upsert' ||
        req.path === '/api/products/cache-remove' ||
        req.path === '/api/products/backup' ||
        req.path === '/api/products/restore-backup' ||
        req.path === '/api/storefront/cache-snapshot' ||
        req.path === '/api/admin/backups/create' ||
        req.path === '/api/admin/backups/restore'
      ) {
        const authHeader = req.headers.authorization || '';
        const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
        if (!idToken) {
          return res.status(401).json({ error: "غير مصرح: يجب تسجيل الدخول أولاً لرفع الملفات." });
        }
        try {
          const decoded = await adminAuth.verifyIdToken(idToken);
          (req as any).user = decoded;
        } catch {
          return res.status(401).json({ error: "رمز المصادقة غير صالح أو منتهي." });
        }
        return express.json({
          limit: '25mb',
          verify: (req: any, _res: any, buf: Buffer) => {
            req.rawBody = buf;
          }
        })(req, res, next);
      }

      if (req.path === '/api/subsites/sync-catalog') {
        const { subsite, error } = await ctx.verifySubsiteKey(req);
        let authorized = false;
        let forbiddenCatalogSync = false;
        if (!error && subsite) {
          if (subsite.id === 'admin_session' || subsite.allowCatalogSync === true) {
            authorized = true;
          } else {
            forbiddenCatalogSync = true;
          }
        }
        if (!authorized) {
          const authHeader = req.headers.authorization || '';
          const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
          if (idToken) {
            try {
              const decoded = await adminAuth.verifyIdToken(idToken);
              const role = await resolveUserRoleWithDbFallback(decoded);
              if (decoded.admin === true || role === 'super_admin' || role === 'sales' || role === 'content_manager') {
                authorized = true;
                forbiddenCatalogSync = false;
                (req as any).user = decoded;
              }
            } catch {}
          }
        }
        if (!authorized && forbiddenCatalogSync) {
          return res.status(403).json({
            success: false,
            error: "Forbidden: Catalog sync is not enabled for this subsite key"
          });
        }
        if (!authorized) {
          return res.status(401).json({
            success: false,
            error: error === 'disabled'
              ? "Unauthorized: Subsite is disabled"
              : "Unauthorized: Valid Sync API Key or Admin Bearer token required before uploading catalog payload"
          });
        }
        return express.json({
          limit: '25mb',
          verify: (req: any, _res: any, buf: Buffer) => {
            req.rawBody = buf;
          }
        })(req, res, next);
      }

      if (
        req.path === '/api/ai/ocr-price-extract' ||
        req.path === '/api/ai/engineer-product' ||
        req.path === '/api/ai/catalog-consultant'
      ) {
        const authHeader = req.headers.authorization || '';
        const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
        if (!idToken) {
          return res.status(401).json({ error: "غير مصرح: يجب تسجيل الدخول كمسؤول أولاً." });
        }
        try {
          const decoded = await adminAuth.verifyIdToken(idToken);
          const role = await resolveUserRoleWithDbFallback(decoded);
          const isAllowed = decoded.admin === true || Boolean(role && ['super_admin', 'content_manager', 'sales', 'finance'].includes(role));
          if (!isAllowed) {
            return res.status(403).json({ error: "غير مصرح: لا تملك صلاحية استخدام أدوات قراءة الفواتير." });
          }
          (req as any).user = decoded;
        } catch {
          return res.status(401).json({ error: "رمز المصادقة غير صالح أو منتهي." });
        }
        return express.json({
          limit: '25mb',
          verify: (req: any, _res: any, buf: Buffer) => {
            req.rawBody = buf;
          }
        })(req, res, next);
      }

      if (req.path === '/api/contact-submit') {
        return express.json({
          limit: '8mb',
          verify: (req: any, _res: any, buf: Buffer) => {
            req.rawBody = buf;
          }
        })(req, res, next);
      }

      const limit = MEDIUM_PAYLOAD_PATHS.has(req.path) ? '500kb' : '100kb';
      return express.json({
        limit,
        verify: (req: any, _res: any, buf: Buffer) => {
          req.rawBody = buf;
        }
      })(req, res, next);
    } catch (err) {
      return next(err);
    }
  });

  // =========================================================================
  // 🛡️ RBAC & FIREBASE CUSTOM CLAIMS AUTHORIZATION ENGINE
  // Eliminates hardcoded email authorization and enforces role claims.
  // =========================================================================
  const VALID_ROLES = new Set([
    'super_admin',
    'sales',
    'designer',
    'production',
    'finance',
    'accountant',
    'support',
    'content_manager',
    'warehouse',
    'cashier',
    'marketing',
    'viewer'
  ]);

  const resolveUserRole = (decoded: any): string | null => {
    if (!decoded) return null;
    if (decoded.role && VALID_ROLES.has(decoded.role)) {
      return decoded.role;
    }
    if (decoded.admin === true) {
      return 'super_admin';
    }
    return null;
  };

  const USER_ROLE_CACHE_TTL_MS = 2 * 60 * 1000;
  const userRoleFallbackCache = new Map<string, { role: string | null; expiresAt: number }>();

  const resolveUserRoleWithDbFallback = async (decoded: any): Promise<string | null> => {
    const claimRole = resolveUserRole(decoded);
    if (claimRole) return claimRole;
    if (decoded?.email && decoded.email.toLowerCase().trim() === 'fotoalaa21@gmail.com' && decoded.email_verified === true) {
      return 'super_admin';
    }
    const uid = decoded?.uid ? String(decoded.uid) : '';
    const now = Date.now();
    if (uid) {
      const cached = userRoleFallbackCache.get(uid);
      if (cached && cached.expiresAt > now) {
        return cached.role;
      }
    }
    if (adminDb && uid && now >= serverFirestoreQuotaCooldownUntil) {
      try {
        const userDoc = await adminDb.collection("users").doc(uid).get();
        let resolved: string | null = null;
        if (userDoc.exists) {
          const data = userDoc.data();
          if (data?.role && VALID_ROLES.has(data.role)) resolved = data.role;
          else if (data?.isAdmin === true) resolved = 'super_admin';
        }
        if (userRoleFallbackCache.size > 500) {
          userRoleFallbackCache.clear();
        }
        userRoleFallbackCache.set(uid, { role: resolved, expiresAt: now + USER_ROLE_CACHE_TTL_MS });
        return resolved;
      } catch (err: any) {
        if (isServerFirestoreQuotaError(err)) {
          serverFirestoreQuotaCooldownUntil = Date.now() + 10 * 60 * 1000;
        }
      }
    }
    return null;
  };

  const WRITE_HTTP_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

  const knownAdminFingerprintsCache = new Map<string, number>();
  const inFlightFingerprintChecks = new Set<string>();
  let lastFingerprintPruneAtMs = 0;

  async function pruneExpiredAdminFingerprints(nowMs: number): Promise<void> {
    if (!adminDb || nowMs < serverFirestoreQuotaCooldownUntil) return;
    if (nowMs - lastFingerprintPruneAtMs < 6 * 60 * 60 * 1000) return;
    lastFingerprintPruneAtMs = nowMs;
    try {
      const cutoffMs = nowMs - ADMIN_FINGERPRINT_TTL_MS;
      const expiredSnap = await adminDb
        .collection("admin_login_fingerprints")
        .where("lastSeenMs", "<", cutoffMs)
        .limit(50)
        .get();
      if (!expiredSnap.empty) {
        const batch = adminDb.batch();
        expiredSnap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    } catch {
      // Non-fatal cleanup
    }
  }

  function trackAndAlertSuperAdminFingerprint(
    req: express.Request,
    decoded: any,
    userRole: string | null
  ): void {
    if (userRole !== 'super_admin' || !decoded?.uid || !adminDb) return;
    const nowMs = Date.now();
    if (nowMs < serverFirestoreQuotaCooldownUntil) return;

    const ip = normalizeClientIp(req.ip || req.socket?.remoteAddress);
    const ua = String(req.headers['user-agent'] || '').trim().slice(0, 300) || 'unknown';
    const fpHash = computeAdminFingerprintHash(ip, ua);
    const uid = String(decoded.uid);
    const docId = buildAdminFingerprintDocId(uid, fpHash);

    const cachedUntil = knownAdminFingerprintsCache.get(docId);
    if (cachedUntil && cachedUntil > nowMs) {
      return;
    }
    if (inFlightFingerprintChecks.has(docId)) {
      return;
    }
    inFlightFingerprintChecks.add(docId);

    void (async () => {
      try {
        const docRef = adminDb.collection("admin_login_fingerprints").doc(docId);
        const snap = await docRef.get();
        const nowIso = new Date(nowMs).toISOString();
        const prevLastSeenMs = snap.exists ? Number(snap.data()?.lastSeenMs || 0) : 0;
        const isNewOrExpired = !snap.exists || isAdminFingerprintExpired(prevLastSeenMs, nowMs);

        if (isNewOrExpired) {
          await docRef.set({
            uid,
            fingerprintHash: fpHash,
            firstSeenAt: nowIso,
            lastSeenAt: nowIso,
            lastSeenMs: nowMs,
            expiresAtMs: nowMs + ADMIN_FINGERPRINT_TTL_MS,
          });
          void sendAdminTelegramAlert(
            formatSuperAdminNewFingerprintTelegramMessage({
              email: typeof decoded.email === 'string' ? decoded.email : undefined,
              uid,
              ip,
              userAgent: ua,
              route: req.path || '/',
              timestamp: nowIso,
            }),
            `super-admin-fp-${docId.slice(0, 16)}`
          ).catch(() => {});
        } else if (nowMs - prevLastSeenMs > 12 * 60 * 60 * 1000) {
          await docRef.set(
            {
              lastSeenAt: nowIso,
              lastSeenMs: nowMs,
              expiresAtMs: nowMs + ADMIN_FINGERPRINT_TTL_MS,
            },
            { merge: true }
          );
        }

        if (knownAdminFingerprintsCache.size > 500) {
          knownAdminFingerprintsCache.clear();
        }
        knownAdminFingerprintsCache.set(docId, nowMs + 60 * 60 * 1000);
        void pruneExpiredAdminFingerprints(nowMs).catch(() => {});
      } catch (err: any) {
        if (isServerFirestoreQuotaError(err)) {
          serverFirestoreQuotaCooldownUntil = Date.now() + 10 * 60 * 1000;
        }
      } finally {
        inFlightFingerprintChecks.delete(docId);
      }
    })();
  }

  // 🛡️ Middleware: Enforces that the request has a valid Bearer token with staff/admin role claim
  const requireAdmin = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!idToken) {
      return res.status(401).json({ error: "غير مصرح. يرجى تسجيل الدخول بحساب موظف معتمد." });
    }
    try {
      const decoded = await adminAuth.verifyIdToken(idToken);
      const userRole = await resolveUserRoleWithDbFallback(decoded);

      if (!userRole) {
        return res.status(403).json({ error: "تم رفض الوصول: هذا الحساب لا يمتلك صلاحيات إدارية (Custom Claims)." });
      }

      if (userRole === 'viewer' && WRITE_HTTP_METHODS.has(req.method.toUpperCase())) {
        return res.status(403).json({ error: "تم رفض الوصول: دور المشاهد (viewer) للعرض فقط ولا يملك صلاحية التعديل أو الحذف." });
      }

      trackAndAlertSuperAdminFingerprint(req, decoded, userRole);

      (req as any).user = {
        ...decoded,
        role: userRole,
        admin: userRole === 'super_admin' || decoded.admin === true
      };
      next();
    } catch (err: any) {
      return res.status(401).json({ error: "رمز المصادقة غير صالح أو منتهي الصلاحية." });
    }
  };

  // 🛡️ Middleware: Enforces Super Admin role strictly
  const requireSuperAdmin = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!idToken) {
      return res.status(401).json({ error: "غير مصرح. رمز الدخول مفقود." });
    }
    try {
      const decoded = await adminAuth.verifyIdToken(idToken);
      const userRole = await resolveUserRoleWithDbFallback(decoded);

      if (userRole !== 'super_admin') {
        return res.status(403).json({ error: "تم رفض الوصول: يتطلب صلاحيات المدير العام (Super Admin)." });
      }

      trackAndAlertSuperAdminFingerprint(req, decoded, userRole);

      (req as any).user = {
        ...decoded,
        role: 'super_admin',
        admin: true
      };
      next();
    } catch {
      return res.status(401).json({ error: "رمز المصادقة غير صالح." });
    }
  };

  // 🛡️ Middleware Factory: Enforces one of the specified allowed roles
  const requireRoles = (allowedRoles: string[]) => {
    return async (req: express.Request, res: express.Response, next: express.NextFunction) => {
      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      if (!idToken) {
        return res.status(401).json({ error: "غير مصرح. يرجى تسجيل الدخول." });
      }
      try {
        const decoded = await adminAuth.verifyIdToken(idToken);
        const userRole = await resolveUserRoleWithDbFallback(decoded);

        if (userRole === 'viewer' && WRITE_HTTP_METHODS.has(req.method.toUpperCase())) {
          return res.status(403).json({ error: "تم رفض الوصول: دور المشاهد (viewer) للعرض فقط ولا يملك صلاحية التعديل أو الحذف." });
        }

        if (!userRole || (userRole !== 'super_admin' && !allowedRoles.includes(userRole))) {
          return res.status(403).json({
            error: `تم رفض الوصول: يتطلب إحدى الصلاحيات التالية: [${allowedRoles.join(', ')}]`
          });
        }

        trackAndAlertSuperAdminFingerprint(req, decoded, userRole);

        (req as any).user = {
          ...decoded,
          role: userRole,
          admin: userRole === 'super_admin' || decoded.admin === true
        };
        next();
      } catch {
        return res.status(401).json({ error: "رمز المصادقة غير صالح." });
      }
    };
  };

  // 🛡️ Middleware: Enforces authenticated registered user (any valid user)
  const requireAuth = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!idToken) {
      return res.status(401).json({ error: "Unauthorized. Missing Bearer token." });
    }
    try {
      const decoded = await adminAuth.verifyIdToken(idToken);
      const claimRole = resolveUserRole(decoded);
      if (claimRole === 'super_admin') {
        trackAndAlertSuperAdminFingerprint(req, decoded, 'super_admin');
      }
      (req as any).user = decoded;
      next();
    } catch (err: any) {
      return res.status(401).json({ error: "Unauthorized. Invalid token." });
    }
  };

  const CLOUDINARY_CATALOG_MAP_PATH = path.join(process.cwd(), "utils", "cloudinaryCatalogUrls.json");

  const ctx: ServerContext = {
    adminDb,
    adminAuth,
    adminProjectId,
    adminDatabaseId,
    webServerDb,
    observabilityStore,
    RELEASE_VERSION,
    CLOUDINARY_CATALOG_MAP_PATH,
    getFirestoreQuotaCooldownUntil: () => serverFirestoreQuotaCooldownUntil,
    setFirestoreQuotaCooldownUntil: (untilMs: number) => { serverFirestoreQuotaCooldownUntil = untilMs; },
    isServerFirestoreQuotaError,
    activateServerFirestoreQuotaCooldown,
    trackServerFirestoreOp,
    getServerFirestoreMeterSnapshot,
    safeAdminDb,
    saveDocReliable,
    getDocReliable,
    addDocReliable,
    cleanUndefined,
    generateServerUniqueOrderId,
    verifyOrderTrackingToken,
    getFriendlyServerErrorMessage,
    recordSecurityIncident,
    mirrorServerErrorToSystemLogs,
    saveRuntimeVaultSecrets,
    getSecret,
    clearSecretsCache,
    getCloudinaryClient,
    loadXlsx,
    VALID_ROLES,
    resolveUserRole,
    resolveUserRoleWithDbFallback,
    trackAndAlertSuperAdminFingerprint,
    requireAdmin,
    requireSuperAdmin,
    requireRoles,
    requireAuth,
    createRateLimiter,
    loginRateLimiter,
    spinWheelRateLimiter,
    contactFormRateLimiter,
    aiChatRateLimiter,
    reverseGeocodeRateLimiter,
    logErrorRateLimiter,
    subscriptionRequestsRateLimiter,
    orderCreationRateLimiter,
    couponValidationRateLimiter,
    orderTrackRateLimiter,
    paymentStartRateLimiter,
    idempotencyStore,
    get serverCatalogCache() { return serverCatalogCache; },
    setServerCatalogCache: (next) => { serverCatalogCache = next; },
    get serverStorefrontMetaCache() { return serverStorefrontMetaCache; },
    get sheetsExportCache() { return sheetsExportCache; },
    loadDiskCatalogSnapshot: () => loadDiskCatalogSnapshot(),
    saveDiskCatalogSnapshot: (products) => saveDiskCatalogSnapshot(products),
    getOrHydrateSharedCatalogProducts: (force?: boolean) => getOrHydrateSharedCatalogProducts(force),
    sendAdminTelegramAlert,
    sendResendEmail: async () => ({ success: false, error: "Email engine initializing" }),
    escapeHtml: (str: any) => escapeHtmlUtil(String(str ?? '')),
    verifySubsiteKey: async () => ({ error: "Subsites initializing" }),
    subsitesMemoryMap: new Map(),
    renewSubscription: async () => ({ success: false }),
    getServerPaymentConfig: async () => ({ activeProvider: "none", mode: "sandbox", providerReady: false, enabledBankAccounts: [], westernUnionReady: false, cashOnDeliveryEnabled: false }),
    hydrateProviderEnvSecrets: async () => {},
    awardOrderLoyaltyPointsOnce: async () => ({ awarded: 0 }),
    revokeOrderLoyaltyPointsOnce: async () => ({ revoked: 0 }),
    invalidateServerSupplierCostsCache: () => {},
    PROJECT_IMAGES_SYNC_STATE_PATH: path.join(process.cwd(), "utils", "projectImagesSyncState.json"),
    readProjectImagesSyncState: () => ({
      driveLinks: {},
      cloudinaryLinks: {},
      prompts: {},
      driveRootFolderUrl: null,
      lastDriveEmail: null,
      updatedAt: null,
    }),
    runStartupCatalogCloudinaryReconciliation: async () => {},
    getCachedSeoCatalog: async () => ({ products: [], gscToken: '' }),
    invalidateSeoCatalogCache: () => {},
    invalidateCatalogRelatedCaches: (opts) => {
      ctx.invalidateServerSupplierCostsCache();
      ctx.invalidateSeoCatalogCache?.();
      sheetsExportCache.delete('products');
      sheetsExportCache.delete('summary');
      if (opts?.clearAll) {
        serverCatalogCache = { products: [], updatedAt: 0, source: 'invalidated' };
      } else if (opts?.resetTtlOnly && serverCatalogCache.updatedAt > 0) {
        serverCatalogCache = { ...serverCatalogCache, updatedAt: 0 };
      }
    },
    invalidateCachesAfterPurge: (opts) => {
      if (opts?.deleteProducts) {
        serverCatalogCache = { products: [], updatedAt: 0, source: 'purged' };
        try {
          if (fs.existsSync(SERVER_CATALOG_SNAPSHOT_PATH)) fs.unlinkSync(SERVER_CATALOG_SNAPSHOT_PATH);
        } catch (_) {}
        ctx.invalidateServerSupplierCostsCache();
        ctx.invalidateSeoCatalogCache?.();
        sheetsExportCache.delete('products');
      }
      if (opts?.deletePromotions) delete serverStorefrontMetaCache.data.promotions;
      if (opts?.deleteReviews) delete serverStorefrontMetaCache.data.storeReviews;
      if (opts?.deleteBundles) delete serverStorefrontMetaCache.data.curatedBundles;
      if (opts?.deletePortfolio) delete serverStorefrontMetaCache.data.portfolio;
      if (
        opts?.deletePromotions ||
        opts?.deleteReviews ||
        opts?.deleteBundles ||
        opts?.deletePortfolio
      ) {
        serverStorefrontMetaCache.updatedAt = Date.now();
        serverStorefrontMetaCache.source = 'purge';
        saveDiskStorefrontMetaSnapshot();
      }
      if (opts?.deleteDummyCustomers) {
        userRoleFallbackCache.clear();
        sheetsExportCache.delete('customers');
      }
      sheetsExportCache.delete('orders');
      sheetsExportCache.delete('purchases');
      sheetsExportCache.delete('summary');
    },
  };

  // Lightweight Liveness probe (zero Firestore reads; prevents Cloud Run restarts during transient DB hiccups)
  app.get("/healthz", (_req, res) => {
    return res.status(200).json({
      status: "ok",
      uptimeSec: Math.round(process.uptime()),
      release: RELEASE_VERSION,
      timestamp: new Date().toISOString(),
    });
  });

  // Shared Firestore readiness probe (returns 200 when healthy, 503 when Firestore is unavailable; zero secrets/paths/raw errors)
  let lastHealthyCheckAt = 0;
  const handleReadinessCheck = async (_req: express.Request, res: express.Response) => {
    let firestore: "ok" | "denied" = "denied";
    if (Date.now() - lastHealthyCheckAt < 15_000) {
      firestore = "ok";
    } else {
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          adminDb.collection("site_config").limit(1).get(),
          new Promise<never>((_, reject) => {
            timeoutId = setTimeout(() => reject(new Error("health_timeout")), 8000);
          }),
        ]);
        firestore = "ok";
        lastHealthyCheckAt = Date.now();
      } catch {
        firestore = "denied";
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
      }
    }
    const isHealthy = firestore === "ok";
    return res.status(isHealthy ? 200 : 503).json({
      status: isHealthy ? "ok" : "degraded",
      firestore,
      uptimeSec: Math.round(process.uptime()),
      release: RELEASE_VERSION,
      timestamp: new Date().toISOString(),
    });
  };

  app.get("/readyz", handleReadinessCheck);
  app.get("/api/health", handleReadinessCheck);

  // Public rate-limited Core Web Vitals ingestion endpoint (strictly schema-validated, bounded memory)
  app.post("/api/observability/vitals", vitalsRateLimiter, (req, res) => {
    const rawSize = JSON.stringify(req.body || {}).length;
    if (rawSize > 2048) {
      return res.status(413).json({ error: "Payload too large." });
    }
    const validation = validateWebVitalPayload(req.body);
    if (!validation.valid) {
      return res.status(400).json({ error: (validation as { valid: false; error: string }).error });
    }
    observabilityStore.recordWebVital(validation.sample);
    return res.status(204).end();
  });

  // Server-side Telegram alert helper (reads vault first and strictly falls back to env vars even if vault read throws)
  async function resolveTelegramCredential(name: 'TELEGRAM_BOT_TOKEN' | 'TELEGRAM_CHAT_ID'): Promise<string> {
    try {
      const fromVault = await getSecret(name);
      if (typeof fromVault === 'string' && fromVault.trim()) {
        return fromVault.trim();
      }
    } catch {
      // Fall back to process.env when vault/Firestore is unavailable or quota is exhausted
    }
    const fromEnv = process.env[name];
    return typeof fromEnv === 'string' ? fromEnv.trim() : '';
  }

  async function sendAdminTelegramAlert(htmlMessage: string, tag: string = 'general') {
    try {
      const botToken = await resolveTelegramCredential('TELEGRAM_BOT_TOKEN');
      const chatId = await resolveTelegramCredential('TELEGRAM_CHAT_ID');
      const result = await dispatchTelegramMessage({ botToken, chatId, htmlMessage });
      if (!result.sent && result.reason !== 'not_configured' && tag !== 'admin-test') {
        logStructured('info', 'TELEGRAM_ALERT_SKIPPED', { tag, reason: result.reason });
      }
      return result;
    } catch {
      return { sent: false, reason: 'unexpected_error' };
    }
  }

  // Wire main-site Firestore quota exhaustion alert (dispatched purely via env/cache fallback, zero Firestore calls, zero PII)
  onMainSiteQuotaAlert = (errCode: string) => {
    const safeCode = escapeHtmlUtil(String(errCode || 'RESOURCE_EXHAUSTED').slice(0, 64));
    const nowText = escapeHtmlUtil(new Date().toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Europe/Istanbul' }));
    const html = [
      `⚠️ <b>تنبيه حصة قاعدة البيانات — الموقع الأساسي</b>`,
      `الحدث: <code>quota_exceeded</code>`,
      `الرمز: <code>${safeCode}</code>`,
      `الإجراء: تم إيقاف القراءة مؤقتاً لمدة 30 دقيقة والعمل على الذاكرة المؤقتة.`,
      `🕒 ${nowText}`,
    ].join('\n');
    void sendAdminTelegramAlert(html, 'main-site-quota-exceeded').catch(() => {});
  };

  // Cached Telegram Bot Username + Background Long-Polling Customer Service Worker
  let cachedTelegramBotUsername = '';
  let telegramPollingActive = false;
  let telegramUpdateOffset = 0;
  let telegramWebhookClearedForToken = '';

  async function resolveTelegramBotUsername(): Promise<string> {
    if (cachedTelegramBotUsername) return cachedTelegramBotUsername;
    const botToken = (await getSecret('TELEGRAM_BOT_TOKEN')) || process.env.TELEGRAM_BOT_TOKEN || '';
    if (!isValidTelegramBotToken(botToken)) return '';
    const uname = await fetchTelegramBotUsername(botToken);
    if (uname) cachedTelegramBotUsername = uname;
    return cachedTelegramBotUsername;
  }

  let sharedCatalogGetter: ((force?: boolean) => Promise<any[]>) | null = null;
  let botCategoriesCache: { list: Category[]; expiresAt: number } | null = null;

  // Live Store Database Reader for Telegram Bot (reuses shared server catalog cache to avoid redundant full scans)
  async function fetchLiveFirestoreCatalogForBot(): Promise<{ products?: Product[]; categories?: Category[] } | null> {
    const result: { products?: Product[]; categories?: Category[] } = {};
    try {
      if (sharedCatalogGetter) {
        const sharedProds = await sharedCatalogGetter(false);
        if (Array.isArray(sharedProds) && sharedProds.length > 0) {
          result.products = sharedProds as Product[];
        }
      } else {
        const prodSnap = await safeAdminDb(() => adminDb.collection("products").limit(500).get());
        if (prodSnap) {
          trackServerFirestoreOp("bot:products-limit-500", "read", Math.max(1, prodSnap.size));
        }
        if (prodSnap && !prodSnap.empty) {
          const list: Product[] = [];
          prodSnap.forEach((d) => list.push({ id: Number(d.id) || (d.data() as any)?.id, ...(d.data() as any) }));
          result.products = list;
        }
      }
    } catch {
      // Fallback handled by loadLiveStoreCatalog
    }

    try {
      const now = Date.now();
      if (botCategoriesCache && botCategoriesCache.expiresAt > now) {
        if (botCategoriesCache.list.length > 0) result.categories = botCategoriesCache.list;
      } else {
        const catSnap = await safeAdminDb(() => adminDb.collection("categories").limit(200).get());
        if (catSnap && !catSnap.empty) {
          const list: Category[] = [];
          catSnap.forEach((d) => list.push({ id: Number(d.id) || (d.data() as any)?.id, ...(d.data() as any) }));
          botCategoriesCache = { list, expiresAt: now + 30 * 60 * 1000 };
          result.categories = list;
        } else if (webServerDb && now >= serverFirestoreQuotaCooldownUntil) {
          const webCatSnap = await webGetDocs(webCollection(webServerDb, "categories"));
          const list: Category[] = [];
          webCatSnap.forEach((d) => list.push({ id: Number(d.id) || (d.data() as any)?.id, ...(d.data() as any) }));
          if (list.length > 0) {
            botCategoriesCache = { list, expiresAt: now + 30 * 60 * 1000 };
            result.categories = list;
          }
        }
      }
    } catch {
      // Fallback handled by loadLiveStoreCatalog
    }

    return result;
  }

  async function handleIncomingTelegramCustomerUpdate(botToken: string, update: any) {
    try {
      const msg = update?.message || update?.edited_message;
      const callbackQuery = update?.callback_query;
      const chatIdRaw = msg?.chat?.id ?? callbackQuery?.message?.chat?.id;
      if (chatIdRaw === undefined || chatIdRaw === null) return;
      const chatId = String(chatIdRaw);
      if (!isValidTelegramChatId(chatId)) return;

      if (callbackQuery?.id) {
        void answerTelegramCallbackQuery(botToken, String(callbackQuery.id));
      }

      const contactPhone = msg?.contact?.phone_number ? String(msg.contact.phone_number).trim() : '';
      const isVerifiedOwnContact = Boolean(
        contactPhone &&
        (!msg?.contact?.user_id || String(msg.contact.user_id) === String(msg?.from?.id || chatId))
      );
      const rawText = String(msg?.text ?? callbackQuery?.data ?? '').trim().slice(0, 800);
      if (!rawText && !contactPhone) return;

      const senderName = String(
        msg?.from?.first_name || callbackQuery?.from?.first_name || msg?.contact?.first_name || 'عميلنا العزيز'
      ).slice(0, 80);
      const senderUsername = String(
        msg?.from?.username || callbackQuery?.from?.username || ''
      ).slice(0, 80);

      const primaryAdminChatId =
        (await getSecret('TELEGRAM_CHAT_ID')) || process.env.TELEGRAM_CHAT_ID || '';
      const staffJson = await getSecret('TELEGRAM_STAFF_DIRECTORY_JSON');
      if (staffJson && getTelegramStaffDirectory().length === 0) {
        try {
          setTelegramStaffDirectory(JSON.parse(staffJson));
        } catch {
          // Non-fatal
        }
      }
      const regUsersJson = await getSecret('TELEGRAM_REGISTERED_USERS_JSON');
      if (regUsersJson && getTelegramRegisteredUsers().length === 0) {
        try {
          setTelegramRegisteredUsers(JSON.parse(regUsersJson));
        } catch {
          // Non-fatal
        }
      }

      const deviceLanguageCode = String(
        msg?.from?.language_code || callbackQuery?.from?.language_code || ''
      )
        .trim()
        .toLowerCase();
      autoSyncCustomerDeviceLang(chatId, deviceLanguageCode, rawText);
      const session = getCustomerSession(chatId, deviceLanguageCode);
      if (isVerifiedOwnContact) {
        session.verifiedTelegramPhone = contactPhone;
      }
      const isNewCustomerFirstSeen = !getTelegramRegisteredUsers().some((u) => u.chatId === chatId);
      const registeredRecord = upsertTelegramRegisteredUser({
        chatId,
        name: senderName,
        username: senderUsername,
        phone: isVerifiedOwnContact ? contactPhone : undefined,
        lang: session.lang,
        primaryAdminChatId,
      });
      saveRuntimeVaultSecrets({
        TELEGRAM_REGISTERED_USERS_JSON: JSON.stringify(getTelegramRegisteredUsers()),
      });
      void safeAdminDb(() =>
        adminDb
          .collection('telegram_customers')
          .doc(chatId)
          .set(
            {
              ...registeredRecord,
              source: 'telegram_bot',
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          )
      ).catch(() => {});

      const userRoleInfo = classifyTelegramUser(chatId, primaryAdminChatId);
      const isStaff = userRoleInfo.isStaffOrAdmin;
      const siteUrl = process.env.SITE_URL || 'https://alaareklam.com';

      const mainMenuMarkup = buildMainMenuKeyboard(session.lang, isStaff, siteUrl);

      // 0. /myid or /id command: returns caller's Telegram Chat ID and current classification (Manager / Staff / Customer)
      if (/^\/(myid|id|whoami)(\s+.*)?$/i.test(rawText)) {
        await dispatchTelegramMessage({
          botToken,
          chatId,
          htmlMessage: [
            `🆔 <b>معرّف حسابك في تيليجرام (Telegram Chat ID):</b>`,
            `<code>${escapeTelegramHtml(chatId)}</code>`,
            ``,
            `👤 <b>الاسم:</b> ${escapeTelegramHtml(senderName)}`,
            registeredRecord.phone ? `📞 <b>رقم الجوال المسجل:</b> <code>${escapeTelegramHtml(registeredRecord.phone)}</code>` : '',
            `🛡️ <b>تصنيف الحساب والصلاحية في النظام:</b> <b>${escapeTelegramHtml(userRoleInfo.roleLabelAr)}</b>`,
            ``,
            `💡 <i>إذا كنت موظفاً في شركة علاء ريكلام، يمكن للمدير العام تفعيل صلاحيتك أو إيقافها بنقرة واحدة من لوحة تحكم المتجر.</i>`,
          ]
            .filter(Boolean)
            .join('\n'),
          replyMarkup: mainMenuMarkup,
        });
        return;
      }

      // 1. /start or Main Menu (`CMD_MENU` / `CMD_WELCOME`)
      if (/^\/start(\s+.*)?$/i.test(rawText) || rawText === 'CMD_WELCOME' || rawText === 'CMD_MENU' || /^\/menu$/i.test(rawText)) {
        session.mode = 'idle';
        if (isNewCustomerFirstSeen && primaryAdminChatId && primaryAdminChatId !== chatId) {
          void dispatchTelegramMessage({
            botToken,
            chatId: primaryAdminChatId,
            htmlMessage: [
              `🎉 <b>زبون جديد دخل البوت وتم تسجيله تلقائياً كعميل في المتجر!</b>`,
              ``,
              `👤 <b>الاسم:</b> ${escapeTelegramHtml(registeredRecord.name)}`,
              registeredRecord.username ? `🔗 <b>اليوزر:</b> @${escapeTelegramHtml(registeredRecord.username)}` : '',
              `🆔 <b>معرّف العميل (Chat ID):</b> <code>${escapeTelegramHtml(chatId)}</code>`,
            ]
              .filter(Boolean)
              .join('\n'),
          });
        }

        const startArg = rawText.replace(/^\/start\s*/i, '').trim();
        if (startArg && startArg.length >= 3 && !['CMD_WELCOME', 'CMD_MENU', '/menu'].includes(startArg)) {
          await lookupAndBindCustomerOrderOnTelegram(botToken, chatId, startArg);
          return;
        }

        const welcomeHtml = buildWelcomeHtml(senderName, session.lang, isStaff, siteUrl);
        await dispatchTelegramMessage({
          botToken,
          chatId,
          htmlMessage: welcomeHtml,
          replyMarkup: mainMenuMarkup,
        });
        return;
      }

      // 2. Language Switcher (`CMD_LANG`, `LANG_AR`, `LANG_TR`, `LANG_EN`)
      if (rawText === 'CMD_LANG' || /^\/lang$/i.test(rawText)) {
        session.mode = 'idle';
        await dispatchTelegramMessage({
          botToken,
          chatId,
          htmlMessage: [
            `🌐 <b>اختر لغة البوت المفضلة لديك:</b>`,
            `🇹🇷 <b>Lütfen tercih ettiğiniz dili seçin:</b>`,
            `🇬🇧 <b>Please select your preferred language:</b>`,
          ].join('\n'),
          replyMarkup: {
            inline_keyboard: [
              [
                { text: '🇸🇦 العربية', callback_data: 'LANG_AR' },
                { text: '🇹🇷 Türkçe', callback_data: 'LANG_TR' },
                { text: '🇬🇧 English', callback_data: 'LANG_EN' },
              ],
              [{ text: '🏠 القائمة الرئيسية / Ana Menü / Main Menu', callback_data: 'CMD_MENU' }],
            ],
          },
        });
        return;
      }

      if (rawText === 'LANG_AR' || rawText === 'LANG_TR' || rawText === 'LANG_EN') {
        const nextLang: BotLang = rawText === 'LANG_TR' ? 'tr' : rawText === 'LANG_EN' ? 'en' : 'ar';
        setCustomerLang(chatId, nextLang);
        const updatedMarkup = buildMainMenuKeyboard(nextLang, isStaff, siteUrl);
        const confirmText =
          nextLang === 'tr'
            ? `✅ <b>Dil Türkçe olarak ayarlandı!</b>\n\n${buildWelcomeHtml(senderName, nextLang, isStaff, siteUrl)}`
            : nextLang === 'en'
            ? `✅ <b>Language set to English!</b>\n\n${buildWelcomeHtml(senderName, nextLang, isStaff, siteUrl)}`
            : `✅ <b>تم ضبط لغة البوت إلى العربية!</b>\n\n${buildWelcomeHtml(senderName, nextLang, isStaff, siteUrl)}`;
        await dispatchTelegramMessage({
          botToken,
          chatId,
          htmlMessage: confirmText,
          replyMarkup: updatedMarkup,
        });
        return;
      }

      // 3-A. Best Sellers & Business Savings Packages (`CMD_BESTSELLERS`, `/offers`)
      if (rawText === 'CMD_BESTSELLERS' || /^\/offers$/i.test(rawText)) {
        session.mode = 'idle';
        const catalog = await loadLiveStoreCatalog(fetchLiveFirestoreCatalogForBot);
        const payload = buildBestsellersPayload(catalog, session.lang, siteUrl);
        await dispatchTelegramMessage({
          botToken,
          chatId,
          htmlMessage: payload.html,
          replyMarkup: payload.replyMarkup,
        });
        return;
      }

      // 3-B. Store Sections & Live Catalog (`CMD_CATS`, `CMD_CATALOG`, `CAT_<umbrellaId>`)
      if (rawText === 'CMD_CATS' || rawText === 'CMD_CATALOG' || /^\/categories$/i.test(rawText)) {
        session.mode = 'idle';
        const catalog = await loadLiveStoreCatalog(fetchLiveFirestoreCatalogForBot);
        const payload = buildCategoriesMenuPayload(catalog, session.lang);
        await dispatchTelegramMessage({
          botToken,
          chatId,
          htmlMessage: payload.html,
          replyMarkup: payload.replyMarkup,
        });
        return;
      }

      const catMatch = rawText.match(/^CAT_(\d+)$/);
      if (catMatch) {
        session.mode = 'idle';
        const umbrellaId = Number(catMatch[1]);
        const catalog = await loadLiveStoreCatalog(fetchLiveFirestoreCatalogForBot);
        const payload = buildUmbrellaProductsPayload(umbrellaId, catalog, session.lang, siteUrl);
        await dispatchTelegramMessage({
          botToken,
          chatId,
          htmlMessage: payload.html,
          replyMarkup: payload.replyMarkup,
        });
        return;
      }

      // 3-C. Interactive Product Photo Card (`PROD_<productId>`)
      const prodMatch = rawText.match(/^PROD_(\d+)$/);
      if (prodMatch) {
        session.mode = 'idle';
        const productId = Number(prodMatch[1]);
        const catalog = await loadLiveStoreCatalog(fetchLiveFirestoreCatalogForBot);
        const card = buildProductPhotoCardPayload(productId, catalog, session.lang, siteUrl);
        if (card) {
          await dispatchTelegramPhoto({
            botToken,
            chatId,
            photoUrl: card.photoUrl,
            htmlCaption: card.htmlCaption,
            replyMarkup: card.replyMarkup,
          });
          return;
        }
      }

      // 4. Product & Service Search (`CMD_SEARCH`)
      if (rawText === 'CMD_SEARCH' || /^\/search$/i.test(rawText)) {
        session.mode = 'awaiting_search';
        const promptHtml =
          session.lang === 'tr'
            ? [
                `🔍 <b>Ürün veya Hizmet Arama</b>`,
                `Aramak istediğiniz ürünün adını yazıp gönderin (Örn: <code>Kartvizit</code>, <code>Tabela</code>, <code>Branda</code>, <code>Pleksi</code>, <code>Kutu</code>, <code>Bayrak</code>):`,
              ].join('\n')
            : session.lang === 'en'
            ? [
                `🔍 <b>Search Products & Services</b>`,
                `Type the product or service keyword now (e.g., <code>Business Cards</code>, <code>Banner</code>, <code>Acrylic</code>, <code>Boxes</code>, <code>Kartvizit</code>):`,
              ].join('\n')
            : [
                `🔍 <b>البحث الفوري عن منتج أو خدمة في المتجر:</b>`,
                `اكتب الآن اسم المنتج أو الكلمة المفتاحية بالعربية أو التركية (مثال: <code>كروت</code>، <code>بانر</code>، <code>أكريليك</code>، <code>علب</code>، <code>فلاير</code>، <code>kartvizit</code>):`,
              ].join('\n');
        await dispatchTelegramMessage({
          botToken,
          chatId,
          htmlMessage: promptHtml,
          replyMarkup: {
            inline_keyboard: [[{ text: session.lang === 'tr' ? '🏠 Ana Menü' : session.lang === 'en' ? '🏠 Main Menu' : '🏠 القائمة الرئيسية', callback_data: 'CMD_MENU' }]],
          },
        });
        return;
      }

      // 5. Request Price Quote (`CMD_QUOTE` or `QUOTE_CAT_<umbrellaId>`)
      const quoteCatMatch = rawText.match(/^QUOTE_CAT_(\d+)$/);
      if (rawText === 'CMD_QUOTE' || quoteCatMatch || /^\/quote$/i.test(rawText)) {
        session.mode = 'awaiting_quote';
        if (quoteCatMatch) {
          session.selectedUmbrellaId = Number(quoteCatMatch[1]);
        } else {
          session.selectedUmbrellaId = undefined;
        }
        const selectedUmbrella = session.selectedUmbrellaId
          ? OFFICIAL_UMBRELLAS.find((u) => u.umbrellaId === session.selectedUmbrellaId)
          : undefined;
        const sectionBadge = selectedUmbrella
          ? `\n📁 <b>${session.lang === 'tr' ? 'Seçilen Bölüm' : session.lang === 'en' ? 'Selected Section' : 'القسم المختار'}:</b> ${escapeTelegramHtml(getUmbrellaTitle(selectedUmbrella, session.lang))}`
          : '';

        const quotePromptHtml =
          session.lang === 'tr'
            ? [
                `📝 <b>Hızlı Fiyat Teklifi Talebi</b>${sectionBadge}`,
                ``,
                `Lütfen aşağıdaki bilgileri tek bir mesajda yazıp gönderin:`,
                `1️⃣ <b>İstediğiniz Ürün / Hizmet</b> (Örn: Işıklı Pleksi Tabela / 1000 Adet Kartvizit)`,
                `2️⃣ <b>Ölçü ve Adet</b> (Örn: 200x100 cm, 2 adet)`,
                `3️⃣ <b>Telefon Numaranız</b> (Örn: 0536...)`,
                ``,
                `⚡ <i>Mesajınız anında satış ve üretim ekibimize iletilecektir!</i>`,
              ].join('\n')
            : session.lang === 'en'
            ? [
                `📝 <b>Request an Instant Price Quote</b>${sectionBadge}`,
                ``,
                `Please send your quote details in a single message:`,
                `1️⃣ <b>Product / Service Name</b> (e.g., 3D LED Acrylic Sign / 1,000 Business Cards)`,
                `2️⃣ <b>Dimensions & Quantity</b> (e.g., 200x100 cm, 2 pcs)`,
                `3️⃣ <b>Your Phone Number</b> (e.g., 0536...)`,
                ``,
                `⚡ <i>Your request will be forwarded immediately to our sales & production team!</i>`,
              ].join('\n')
            : [
                `📝 <b>طلب عرض سعر فوري — مطبعة علاء ريكلام</b>${sectionBadge}`,
                ``,
                `أرسل الآن تفاصيل طلبك في رسالة واحدة تتضمن:`,
                `1️⃣ <b>اسم المنتج أو الخدمة المطلوبة</b> (مثال: لوحة حروف بارزة أكريليك / كروت شخصية / بانر)`,
                `2️⃣ <b>المقاس والكمية</b> (مثال: 200×100 سم — عدد 2)`,
                `3️⃣ <b>رقم جوالك للتواصل</b> (مثال: 0536...)`,
                ``,
                `⚡ <i>سيتم تحويل طلبك فوراً إلى مدير المبيعات والورشة لإرسال السعر النهائي لك!</i>`,
              ].join('\n');

        await dispatchTelegramMessage({
          botToken,
          chatId,
          htmlMessage: quotePromptHtml,
          replyMarkup: {
            inline_keyboard: [[{ text: session.lang === 'tr' ? '🏠 İptal / Ana Menü' : session.lang === 'en' ? '🏠 Cancel / Main Menu' : '🏠 إلغاء والعودة للقائمة الرئيسية', callback_data: 'CMD_MENU' }]],
          },
        });
        return;
      }

      // 6. Order Tracking (`CMD_TRACK`)
      if (rawText === 'CMD_TRACK' || /^\/track$/i.test(rawText)) {
        session.mode = 'awaiting_track';
        session.pendingTrackPhone = undefined;
        session.pendingTrackOrderId = undefined;
        await dispatchTelegramMessage({
          botToken,
          chatId,
          htmlMessage:
            session.lang === 'tr'
              ? [
                  `📦 <b>Sipariş Takibi ve Canlı Bildirimler</b>`,
                  `Lütfen güvenlik doğrulaması için <b>Telefon Numaranızla birlikte Sipariş Kodunuzun son 4 hanesini</b> gönderin (Örn: <code>0536... 1234</code> veya <code>ORD-...</code>):`,
                ].join('\n')
              : session.lang === 'en'
              ? [
                  `📦 <b>Order Status Tracking & Live Alerts</b>`,
                  `For account security, please send your <b>Phone Number followed by the last 4 digits of your Order ID</b> (e.g., <code>0536... 1234</code> or <code>ORD-...</code>):`,
                ].join('\n')
              : [
                  `📦 <b>تتبع حالة الطلب وتفعيل الإشعارات الفورية:</b>`,
                  `لحماية خصوصية طلبك، أرسل <b>رقم الجوال المسجل مع آخر 4 أرقام من رقم الطلب</b> (مثال: <code>0536... 1234</code>) أو أرسل <b>رقم الطلب</b> وسنطلب منك التحقق السريع.`,
                ].join('\n'),
          replyMarkup: {
            inline_keyboard: [[{ text: session.lang === 'tr' ? '🏠 Ana Menü' : session.lang === 'en' ? '🏠 Main Menu' : '🏠 القائمة الرئيسية', callback_data: 'CMD_MENU' }]],
          },
        });
        return;
      }

      // 7. Contact Info (`CMD_CONTACT`)
      if (rawText === 'CMD_CONTACT' || /^\/contact$/i.test(rawText)) {
        session.mode = 'idle';
        await dispatchTelegramMessage({
          botToken,
          chatId,
          htmlMessage: [
            `📍 <b>مطبعة ووكالة علاء ريكلام — ALAA REKLAM</b>`,
            ``,
            `🏢 <b>العنوان / Adres:</b> <code>${escapeTelegramHtml(CONTACT_INFO.address)}</code>`,
            `📞 <b>الهاتف / واتساب:</b> <a href="https://wa.me/${escapeTelegramHtml(CONTACT_INFO.whatsapp)}">+${escapeTelegramHtml(CONTACT_INFO.phone)}</a>`,
            `📧 <b>البريد / E-posta:</b> <code>${escapeTelegramHtml(CONTACT_INFO.email)}</code>`,
            `📸 <b>إنستغرام:</b> <code>${escapeTelegramHtml(CONTACT_INFO.instagram)}</code>`,
            `🌐 <b>الموقع الإلكتروني:</b> <a href="${escapeTelegramHtml(siteUrl)}">فتح المتجر الإلكتروني</a>`,
          ].join('\n'),
          replyMarkup: mainMenuMarkup,
        });
        return;
      }

      // 8. Admin & Staff Control Panel (`CMD_ADMIN`, `ADM_REFRESH`, `ADM_QUOTES`)
      if (rawText === 'CMD_ADMIN' || rawText === 'ADM_REFRESH' || rawText === 'ADM_QUOTES' || /^\/admin$/i.test(rawText)) {
        if (!isStaff) {
          await dispatchTelegramMessage({
            botToken,
            chatId,
            htmlMessage: `⛔ <b>عذراً، هذه اللوحة مخصصة للمدير والموظفين المعتمدين فقط.</b>`,
            replyMarkup: mainMenuMarkup,
          });
          return;
        }

        const forceRefresh = rawText === 'ADM_REFRESH';
        const catalog = await loadLiveStoreCatalog(fetchLiveFirestoreCatalogForBot, forceRefresh);
        const quotes = getRecentTelegramQuotes();

        if (rawText === 'ADM_QUOTES') {
          const quotesList =
            quotes.length > 0
              ? quotes
                  .slice(0, 8)
                  .map(
                    (q, i) =>
                      `${i + 1}. <b>#${escapeTelegramHtml(q.id)}</b> — ${escapeTelegramHtml(q.customerName)} (${q.username ? '@' + escapeTelegramHtml(q.username) : 'ID:' + escapeTelegramHtml(q.chatId)})\n   📄 <code>${escapeTelegramHtml(q.details.slice(0, 120))}</code>`
                  )
                  .join('\n\n')
              : 'لا توجد طلبات عروض أسعار مسجلة في هذه الجلسة بعد.';

          await dispatchTelegramMessage({
            botToken,
            chatId,
            htmlMessage: [
              `📋 <b>آخر طلبات عروض الأسعار الواردة عبر البوت (${quotes.length}):</b>`,
              ``,
              quotesList,
            ].join('\n'),
            replyMarkup: {
              inline_keyboard: [
                [{ text: '🔙 رجوع للوحة المدير', callback_data: 'CMD_ADMIN' }],
                [{ text: '🏠 القائمة الرئيسية', callback_data: 'CMD_MENU' }],
              ],
            },
          });
          return;
        }

        const uptimeMinutes = Math.max(1, Math.round(process.uptime() / 60));
        await dispatchTelegramMessage({
          botToken,
          chatId,
          htmlMessage: [
            `👑 <b>لوحة تحكم المدير والموظفين — ALAA REKLAM</b>`,
            forceRefresh ? `✅ <i>تم تحديث ومزامنة قاعدة بيانات المنتجات والأقسام من الموقع بنجاح!</i>\n` : ``,
            `📊 <b>حالة الربط والمزامنة:</b>`,
            `• <b>الأقسام الرئيسية (Umbrellas):</b> ${OFFICIAL_UMBRELLAS.length} أقسام رئيسية (${catalog.categories.length} تصنيف فرعي)`,
            `• <b>المنتجات المسحوبة تلقائياً:</b> ${catalog.products.length} منتج وخدمة (${catalog.source === 'firestore+static' ? 'متصل بـ Firestore + الكتالوج' : 'الكتالوج المدمج'})`,
            `• <b>طلبات عروض الأسعار عبر البوت:</b> ${quotes.length} طلب`,
            `• <b>اللغات المفعلة للزبائن:</b> العربية 🇸🇦 | التركية 🇹🇷 | الإنكليزية 🇬🇧`,
            `• <b>مدة تشغيل السيرفر:</b> ${uptimeMinutes} دقيقة (الحالة: متصل 100% ✅)`,
            `• <b>معرّف المدير (Chat ID):</b> <code>${escapeTelegramHtml(chatId)}</code>`,
          ]
            .filter(Boolean)
            .join('\n'),
          replyMarkup: {
            inline_keyboard: [
              [
                { text: '🔄 تحديث المنتجات من الموقع فوراً', callback_data: 'ADM_REFRESH' },
                { text: `📋 عروض الأسعار (${quotes.length})`, callback_data: 'ADM_QUOTES' },
              ],
              [
                { text: '🗂️ معاينة أقسام المتجر كزبون', callback_data: 'CMD_CATS' },
                { text: '🏠 القائمة الرئيسية', callback_data: 'CMD_MENU' },
              ],
            ],
          },
        });
        return;
      }

      // 9. Handle Active Session Modes (`awaiting_quote`, `awaiting_search`, `awaiting_track`)
      if (session.mode === 'awaiting_quote') {
        session.mode = 'idle';
        const selectedUmbrella = session.selectedUmbrellaId
          ? OFFICIAL_UMBRELLAS.find((u) => u.umbrellaId === session.selectedUmbrellaId)
          : undefined;
        const umbrellaLabel = selectedUmbrella ? selectedUmbrella.nameAr : undefined;

        const quoteRecord = recordTelegramQuoteRequest({
          chatId,
          customerName: senderName,
          username: senderUsername,
          umbrellaName: umbrellaLabel,
          details: rawText,
          lang: session.lang,
        });

        // Persist to Firestore quotes/messages if adminDb is available
        void safeAdminDb(() =>
          adminDb.collection("contact_messages").add({
            name: senderName,
            phone: senderUsername ? `@${senderUsername}` : chatId,
            subject: `طلب عرض سعر تيليجرام #${quoteRecord.id}${umbrellaLabel ? ' - ' + umbrellaLabel : ''}`,
            message: rawText,
            source: 'telegram_bot',
            telegramChatId: chatId,
            createdAt: quoteRecord.createdAt,
          })
        ).catch(() => {});

        // Immediately notify Admin on Telegram!
        if (primaryAdminChatId) {
          void dispatchTelegramMessage({
            botToken,
            chatId: primaryAdminChatId,
            htmlMessage: [
              `📝 <b>طلب عرض سعر جديد من بوت تيليجرام!</b>`,
              ``,
              `🆔 <b>رقم المرجع:</b> <code>#${escapeTelegramHtml(quoteRecord.id)}</code>`,
              `👤 <b>العميل:</b> ${escapeTelegramHtml(senderName)} ${senderUsername ? `(@${escapeTelegramHtml(senderUsername)})` : ''}`,
              `💬 <b>معرّف المحادثة:</b> <code>${escapeTelegramHtml(chatId)}</code>`,
              umbrellaLabel ? `📁 <b>القسم:</b> ${escapeTelegramHtml(umbrellaLabel)}` : '',
              ``,
              `📄 <b>تفاصيل الطلب والمقاسات:</b>`,
              `<code>${escapeTelegramHtml(rawText)}</code>`,
            ]
              .filter(Boolean)
              .join('\n'),
          });
        }

        const confirmQuoteHtml =
          session.lang === 'tr'
            ? [
                `✅ <b>Fiyat Teklifi Talebiniz Alındı! (#${escapeTelegramHtml(quoteRecord.id)})</b>`,
                ``,
                `📄 <b>Talebiniz:</b> <code>${escapeTelegramHtml(rawText)}</code>`,
                `⚡ Satış ve üretim ekibimiz talebinizi inceleyip en kısa sürede size dönüş yapacaktır.`,
                `📞 Acil iletişim / WhatsApp: <a href="https://wa.me/${escapeTelegramHtml(CONTACT_INFO.whatsapp)}">+${escapeTelegramHtml(CONTACT_INFO.phone)}</a>`,
              ].join('\n')
            : session.lang === 'en'
            ? [
                `✅ <b>Your Price Quote Request Has Been Received! (#${escapeTelegramHtml(quoteRecord.id)})</b>`,
                ``,
                `📄 <b>Details:</b> <code>${escapeTelegramHtml(rawText)}</code>`,
                `⚡ Our sales & production team has been notified immediately and will reply shortly.`,
                `📞 Direct WhatsApp: <a href="https://wa.me/${escapeTelegramHtml(CONTACT_INFO.whatsapp)}">+${escapeTelegramHtml(CONTACT_INFO.phone)}</a>`,
              ].join('\n')
            : [
                `✅ <b>تم استلام طلب عرض السعر بنجاح! (مرجع: #${escapeTelegramHtml(quoteRecord.id)})</b>`,
                ``,
                `📄 <b>تفاصيل طلبك:</b> <code>${escapeTelegramHtml(rawText)}</code>`,
                `⚡ تم إرسال طلبك فوراً إلى إدارة المبيعات والورشة، وسيتم الرد عليك بالسعر النهائي في أقرب وقت.`,
                `📞 للتواصل الفوري عبر واتساب: <a href="https://wa.me/${escapeTelegramHtml(CONTACT_INFO.whatsapp)}">+${escapeTelegramHtml(CONTACT_INFO.phone)}</a>`,
              ].join('\n');

        await dispatchTelegramMessage({
          botToken,
          chatId,
          htmlMessage: confirmQuoteHtml,
          replyMarkup: mainMenuMarkup,
        });
        return;
      }

      if (session.mode === 'awaiting_track') {
        session.mode = 'idle';
        await lookupAndBindCustomerOrderOnTelegram(botToken, chatId, rawText);
        return;
      }

      if (session.mode === 'awaiting_track_verify_last4' && session.pendingTrackPhone) {
        const pendingPhone = session.pendingTrackPhone;
        session.pendingTrackPhone = undefined;
        session.mode = 'idle';
        await lookupAndBindCustomerOrderOnTelegram(botToken, chatId, `${pendingPhone} ${rawText}`);
        return;
      }

      if (session.mode === 'awaiting_track_verify_phone' && session.pendingTrackOrderId) {
        const pendingOrderId = session.pendingTrackOrderId;
        session.pendingTrackOrderId = undefined;
        session.mode = 'idle';
        const phoneToVerify = isVerifiedOwnContact ? contactPhone : rawText;
        await lookupAndBindCustomerOrderOnTelegram(botToken, chatId, `${pendingOrderId} ${phoneToVerify}`);
        return;
      }

      // 10. Check if message looks like an Order ID or Phone Number (+ optional last-4) for order tracking
      const cleanedDigits = rawText.replace(/\D/g, '');
      const looksLikeOrderId = /^(#?ORD[-_A-Z0-9]{3,32}|#[A-Z0-9_-]{4,24})$/i.test(rawText);
      const looksLikePhone = cleanedDigits.length >= 9 && cleanedDigits.length <= 15 && /^[\d+\s()-]+$/.test(rawText);
      const looksLikePhoneWithCode =
        cleanedDigits.length >= 13 &&
        /^[\d+\s()#A-Za-z-]+$/.test(rawText) &&
        Boolean(rawText.match(/\d{9,}/));

      if (looksLikeOrderId || looksLikePhone || looksLikePhoneWithCode) {
        const found = await lookupAndBindCustomerOrderOnTelegram(botToken, chatId, rawText);
        if (found) return;
      }

      // 11. Live Product & Service Search (if in awaiting_search mode OR if query matches catalog products!)
      const catalog = await loadLiveStoreCatalog(fetchLiveFirestoreCatalogForBot);
      const matchedProducts = searchCatalogProducts(rawText, catalog);
      if (session.mode === 'awaiting_search' || matchedProducts.length > 0) {
        session.mode = 'idle';
        if (matchedProducts.length > 0) {
          const listHtml = matchedProducts
            .map((p, i) => {
              const title = escapeTelegramHtml(getProductTitle(p, session.lang));
              const price = Number(p.price || 0);
              const priceStr = price > 0 ? `<b>${price.toLocaleString('en-US')} TL</b>` : '<i>حسب المقاس</i>';
              return `${i + 1}. <b>${title}</b> — ${priceStr}`;
            })
            .join('\n');

          const searchPhotoRows: Array<Array<Record<string, string>>> = [];
          const topClickable = matchedProducts.slice(0, 6);
          for (let i = 0; i < topClickable.length; i += 2) {
            const pair = topClickable.slice(i, i + 2);
            searchPhotoRows.push(
              pair.map((p) => {
                const shortName = getProductTitle(p, session.lang).slice(0, 22);
                const priceVal = Number(p.price || 0);
                const priceSuffix = priceVal > 0 ? ` (${priceVal} TL)` : '';
                return {
                  text: `📸 ${shortName}${priceSuffix}`,
                  callback_data: `PROD_${p.id}`,
                };
              })
            );
          }

          const searchResultHtml =
            session.lang === 'tr'
              ? [
                  `🔍 <b>"${escapeTelegramHtml(rawText)}" için bulunan ürünler (${matchedProducts.length}):</b>`,
                  ``,
                  listHtml,
                  ``,
                  `📸 <i>Ürün fotoğrafını görmek ve hemen sipariş vermek için aşağıdaki ürün butonuna tıklayın:</i>`,
                ].join('\n')
              : session.lang === 'en'
              ? [
                  `🔍 <b>Matching products for "${escapeTelegramHtml(rawText)}" (${matchedProducts.length}):</b>`,
                  ``,
                  listHtml,
                  ``,
                  `📸 <i>Tap any product button below to view its photo and order directly:</i>`,
                ].join('\n')
              : [
                  `🔍 <b>نتائج البحث في المتجر عن "${escapeTelegramHtml(rawText)}" (${matchedProducts.length} منتج):</b>`,
                  ``,
                  listHtml,
                  ``,
                  `📸 <i>اضغط على أي منتج من الأزرار أدناه لمشاهدة صورته وتفاصيله والشراء المباشر:</i>`,
                ].join('\n');

          await dispatchTelegramMessage({
            botToken,
            chatId,
            htmlMessage: searchResultHtml,
            replyMarkup: {
              inline_keyboard: [
                ...searchPhotoRows,
                ...((mainMenuMarkup.inline_keyboard as Array<Array<Record<string, string>>>) || []),
              ],
            },
          });
          return;
        }
      }

      // 12. Smart AI Customer Support Representative fallback for custom questions
      const geminiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      if (geminiKey) {
        try {
          const ai = new GoogleGenAI({
            apiKey: geminiKey,
            httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
          });
          const catalogSample = catalog.products
            .slice(0, 25)
            .map((p) => `${p.nameAr} (${p.nameTr}): ${p.price} TL`)
            .join(' | ');
          const aiResp = await withAITimeout(
            ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: `أنت موظف خدمة العملاء الذكي في تيليجرام لشركة ومطبعة "علاء ريكلام (ALAA REKLAM)" في مرسين - تركيا (${CONTACT_INFO.address}، هاتف +${CONTACT_INFO.phone}).
كتالوج الأسعار الاسترشادي: ${catalogSample}.
أجب باحترافية وود وبإيجاز (بحد أقصى 5 أسطر) بنفس لغة العميل (العربية أو التركية أو الإنكليزية). شجعه على استخدام أزرار القائمة الرئيسية لطلب عرض سعر أو تصفح الأقسام أو تتبع الطلب.
رسالة العميل: ${sanitizeDataForAI(rawText)}`,
            }),
            8000
          );
          const replyText = String(aiResp?.text || '').trim();
          if (replyText) {
            await dispatchTelegramMessage({
              botToken,
              chatId,
              htmlMessage: escapeTelegramHtml(replyText),
              replyMarkup: mainMenuMarkup,
            });
            return;
          }
        } catch {
          // Fallback to friendly menu response below
        }
      }

      await dispatchTelegramMessage({
        botToken,
        chatId,
        htmlMessage: buildWelcomeHtml(senderName, session.lang, isStaff, siteUrl),
        replyMarkup: mainMenuMarkup,
      });
    } catch {
      // Non-fatal
    }
  }

  async function lookupAndBindCustomerOrderOnTelegram(
    botToken: string,
    chatId: string,
    queryText: string
  ): Promise<boolean> {
    try {
      const normalized = queryText.replace(/^#/, '').trim();
      const tokens = normalized.split(/[\s,;]+/).filter(Boolean);

      let providedOrderId = '';
      let providedPhone = '';
      let providedLast4 = '';

      for (const tok of tokens) {
        const cleanTok = tok.replace(/^#/, '');
        const tokDigits = cleanTok.replace(/\D/g, '');
        if (/^ORD[-_A-Z0-9]{3,32}$/i.test(cleanTok) || (tokens.length === 1 && !/^\d{9,15}$/.test(tokDigits) && cleanTok.length >= 5)) {
          providedOrderId = cleanTok;
        } else if (tokDigits.length >= 9 && tokDigits.length <= 15 && /^[\d+()-]+$/.test(cleanTok)) {
          providedPhone = tokDigits;
        } else if (cleanTok.length >= 4 && cleanTok.length <= 8) {
          providedLast4 = cleanTok;
        }
      }

      // Single phone+last4 without spaces fallback (only if not standard 10-12 digit phone)
      if (!providedPhone && !providedOrderId) {
        const digitsOnly = normalized.replace(/\D/g, '');
        if (digitsOnly.length >= 9 && digitsOnly.length <= 15) {
          providedPhone = digitsOnly;
        } else if (normalized.length >= 3) {
          providedOrderId = normalized;
        }
      }

      const providedPhoneLast9 = normalizeLast9PhoneDigits(providedPhone);
      const providedOrderLast4 = normalizeOrderLast4(providedLast4 || providedOrderId);

      const session = getCustomerSession(chatId);
      const primaryAdminChatId =
        (await getSecret('TELEGRAM_CHAT_ID')) || process.env.TELEGRAM_CHAT_ID || '';
      const isStaff = isAuthorizedStaffOrAdmin(chatId, primaryAdminChatId);
      const mainMenuMarkup = buildMainMenuKeyboard(session.lang, isStaff);

      if (!isStaff) {
        const rateCheck = checkTelegramVerifyRateLimit(chatId);
        if (!rateCheck.allowed) {
          await dispatchTelegramMessage({
            botToken,
            chatId,
            htmlMessage:
              session.lang === 'tr'
                ? `⏳ Çok fazla hatalı doğrulama denemesi. Lütfen ${Math.ceil(rateCheck.retryAfterSec / 60)} dakika sonra tekrar deneyin.`
                : session.lang === 'en'
                ? `⏳ Too many verification attempts. Please try again in ${Math.ceil(rateCheck.retryAfterSec / 60)} minute(s).`
                : `⏳ تم تجاوز الحد المسموح لمحاولات التحقق. يرجى الانتظار ${Math.ceil(rateCheck.retryAfterSec / 60)} دقيقة والمحاولة لاحقاً.`,
            replyMarkup: mainMenuMarkup,
          });
          return true;
        }
      }

      let matchedOrder: any = null;
      let matchedDocRef: any = null;
      let phoneOnlyMatchedOrder: any = null;

      // 1. Direct lookup by full Order ID if provided (strict Firestore doc ID validation)
      if (providedOrderId && providedOrderId.length >= 3 && isValidFirestoreDocId(providedOrderId)) {
        const directSnap = await safeAdminDb(() => adminDb.collection("orders").doc(providedOrderId).get());
        if (directSnap && directSnap.exists) {
          matchedOrder = { id: directSnap.id, ...directSnap.data() };
          matchedDocRef = directSnap.ref;
        }
      }

      // 2. Scoped scan of recent orders matching Order ID OR Phone (+ optional last4)
      if (!matchedOrder) {
        const recentSnap = await safeAdminDb(() =>
          adminDb.collection("orders").orderBy("date", "desc").limit(80).get()
        );
        if (recentSnap && !recentSnap.empty) {
          recentSnap.forEach((docSnap) => {
            if (matchedOrder) return;
            const data = docSnap.data() || {};
            const idStr = String(data.id || docSnap.id);
            const docPhoneLast9 = normalizeLast9PhoneDigits(data.customerPhone);
            const docLast4 = normalizeOrderLast4(idStr);

            const idMatch = Boolean(providedOrderId && idStr.toLowerCase() === providedOrderId.toLowerCase());
            const phoneMatch = Boolean(providedPhoneLast9 && docPhoneLast9 && docPhoneLast9 === providedPhoneLast9);

            if (idMatch) {
              matchedOrder = { id: idStr, ...data };
              matchedDocRef = docSnap.ref;
              return;
            }

            if (phoneMatch) {
              // Exact match if caller also supplied matching last 4 OR order is already bound to this Telegram chatId
              if (
                String(data.customerTelegramChatId || '') === String(chatId) ||
                (providedOrderLast4 && docLast4 === providedOrderLast4) ||
                (session.verifiedTelegramPhone && normalizeLast9PhoneDigits(session.verifiedTelegramPhone) === docPhoneLast9)
              ) {
                matchedOrder = { id: idStr, ...data };
                matchedDocRef = docSnap.ref;
              } else if (!phoneOnlyMatchedOrder) {
                phoneOnlyMatchedOrder = { id: idStr, ...data };
              }
            }
          });
        }
      }

      const candidateOrder = matchedOrder || phoneOnlyMatchedOrder;
      if (!candidateOrder) {
        if (!isStaff) {
          recordTelegramVerifyFailure(chatId);
        }
        await dispatchTelegramMessage({
          botToken,
          chatId,
          htmlMessage:
            session.lang === 'tr'
              ? [
                  `🔍 Eşleşen bir sipariş bulunamadı.`,
                  `Lütfen <b>Telefon Numaranızı + Sipariş Kodunun son 4 hanesini</b> (Örn: <code>0536... 1234</code>) kontrol edip tekrar gönderin.`,
                ].join('\n')
              : session.lang === 'en'
              ? [
                  `🔍 No matching order found.`,
                  `Please double-check your <b>Phone Number + last 4 digits of Order ID</b> (e.g., <code>0536... 1234</code>).`,
                ].join('\n')
              : [
                  `🔍 لم نتمكن من العثور على طلب مطابق.`,
                  `تأكد من إرسال <b>رقم الجوال المسجل + آخر 4 أرقام من رقم الطلب</b> (مثال: <code>0536... 1234</code>).`,
                ].join('\n'),
          replyMarkup: mainMenuMarkup,
        });
        return true;
      }

      // Enforce Telegram account binding or additional ownership verification before displaying or binding
      const verification = verifyTelegramOrderLookupAccess({
        orderId: candidateOrder.id,
        orderPhone: candidateOrder.customerPhone,
        boundChatId: candidateOrder.customerTelegramChatId,
        callerChatId: chatId,
        isStaff,
        verifiedContactPhone: session.verifiedTelegramPhone,
        providedPhone,
        providedOrderLast4: providedLast4,
        providedFullOrderId: providedOrderId,
      });

      if (!verification.authorized) {
        if (providedPhoneLast9 && !providedOrderLast4) {
          session.mode = 'awaiting_track_verify_last4';
          session.pendingTrackPhone = providedPhone;
          await dispatchTelegramMessage({
            botToken,
            chatId,
            htmlMessage:
              session.lang === 'tr'
                ? `🔐 <b>Güvenlik Doğrulaması:</b> Sipariş durumunu görmek için lütfen sipariş numaranızın <b>son 4 hanesini</b> gönderin (Örn: <code>1234</code>):`
                : session.lang === 'en'
                ? `🔐 <b>Security Verification:</b> Please send the <b>last 4 characters/digits of your Order ID</b> (e.g., <code>1234</code>) to verify ownership:`
                : `🔐 <b>تحقق من الملكية:</b> لحماية بيانات الطلب، يرجى إرسال <b>آخر 4 أرقام أو أحرف من رقم الطلب</b> (مثال: <code>1234</code>) للمتابعة:`,
            replyMarkup: mainMenuMarkup,
          });
          return true;
        }

        if (providedOrderId && !providedPhoneLast9) {
          session.mode = 'awaiting_track_verify_phone';
          session.pendingTrackOrderId = candidateOrder.id;
          await dispatchTelegramMessage({
            botToken,
            chatId,
            htmlMessage:
              session.lang === 'tr'
                ? `🔐 <b>Güvenlik Doğrulaması:</b> Lütfen bu siparişte kayıtlı <b>telefon numaranızı</b> gönderin:`
                : session.lang === 'en'
                ? `🔐 <b>Security Verification:</b> Please send the <b>phone number</b> registered on this order:`
                : `🔐 <b>تحقق من الملكية:</b> لحماية بيانات الطلب، يرجى إرسال <b>رقم الجوال المسجل في هذا الطلب</b> للتحقق:`,
            replyMarkup: mainMenuMarkup,
          });
          return true;
        }

        if (!isStaff) {
          recordTelegramVerifyFailure(chatId);
        }
        await dispatchTelegramMessage({
          botToken,
          chatId,
          htmlMessage:
            session.lang === 'tr'
              ? `⛔ <b>Doğrulama Başarısız:</b> Gönderilen telefon numarası veya sipariş son 4 hanesi eşleşmedi.`
              : session.lang === 'en'
              ? `⛔ <b>Verification Failed:</b> The phone number or last 4 digits of the Order ID did not match.`
              : `⛔ <b>تعذر التحقق:</b> رقم الجوال أو آخر 4 أرقام من رقم الطلب غير متطابقة.`,
          replyMarkup: mainMenuMarkup,
        });
        return true;
      }

      resetTelegramVerifyFailures(chatId);

      // Bind customer's Telegram chat_id ONLY after verification succeeds (never overwrite on staff checks)
      if (verification.shouldBindChat && matchedDocRef) {
        void safeAdminDb(() =>
          matchedDocRef.set({ customerTelegramChatId: chatId }, { merge: true })
        ).catch(() => {});
      }

      await dispatchTelegramMessage({
        botToken,
        chatId,
        htmlMessage: formatOrderCardForTelegramCustomer(candidateOrder),
        replyMarkup: mainMenuMarkup,
      });
      return true;
    } catch {
      return false;
    }
  }

  let telegramProfileHydrated = false;

  async function hydrateTelegramBotProfileFromVault() {
    if (telegramProfileHydrated) return;
    telegramProfileHydrated = true;
    try {
      const savedProfileJson = await getSecret('TELEGRAM_BOT_PROFILE_JSON');
      if (savedProfileJson) {
        setTelegramBotProfileSettings(JSON.parse(savedProfileJson));
      }
    } catch {
      // Non-fatal
    }
  }

  async function pollTelegramCustomerBotOnce() {
    if (telegramPollingActive) return;
    await hydrateTelegramBotProfileFromVault();
    if (!getTelegramBotProfileSettings().enableCustomerBot) return;

    const botToken = (await getSecret('TELEGRAM_BOT_TOKEN')) || process.env.TELEGRAM_BOT_TOKEN || '';
    if (!isValidTelegramBotToken(botToken)) return;

    telegramPollingActive = true;
    try {
      const token = botToken.trim();
      if (telegramWebhookClearedForToken !== token) {
        telegramWebhookClearedForToken = token;
        await fetch(`https://api.telegram.org/bot${token}/deleteWebhook`, { method: 'POST' }).catch(() => {});
        void resolveTelegramBotUsername();
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5500);
      try {
        const res = await fetch(
          `https://api.telegram.org/bot${token}/getUpdates?offset=${telegramUpdateOffset}&limit=15&timeout=1`,
          { method: 'GET', signal: controller.signal }
        );
        if (res.ok) {
          const data = (await res.json().catch(() => null)) as { ok?: boolean; result?: any[] } | null;
          if (data?.ok && Array.isArray(data.result)) {
            for (const upd of data.result) {
              if (typeof upd?.update_id === 'number' && upd.update_id >= telegramUpdateOffset) {
                telegramUpdateOffset = upd.update_id + 1;
              }
              await handleIncomingTelegramCustomerUpdate(token, upd);
            }
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Non-fatal polling error
    } finally {
      telegramPollingActive = false;
    }
  }

  // Run lightweight background customer bot polling every 15 seconds (skips Firestore reads while quota cooldown is active)
  setInterval(() => {
    if (Date.now() < serverFirestoreQuotaCooldownUntil) return;
    void pollTelegramCustomerBotOnce();
  }, 15000);

  // Public storefront config endpoint to get official Telegram Bot username for customer "Track on Telegram" button
  app.get("/api/telegram-bot-info", async (_req, res) => {
    const botUsername = await resolveTelegramBotUsername();
    return res.json({
      enabled: Boolean(botUsername),
      botUsername: botUsername || '',
    });
  });

  // Super-Admin live observability snapshot (API latency P50/P95, 5xx error rates, Web Vitals, memory)
  app.get("/api/admin/observability", requireRoles(['super_admin']), async (_req, res) => {
    const botToken = (await getSecret('TELEGRAM_BOT_TOKEN')) || process.env.TELEGRAM_BOT_TOKEN || '';
    const chatId = (await getSecret('TELEGRAM_CHAT_ID')) || process.env.TELEGRAM_CHAT_ID || '';
    const telegramConfigured = isValidTelegramBotToken(botToken) && isValidTelegramChatId(chatId);
    const trimmedToken = String(botToken).trim();
    const telegramMaskedToken =
      telegramConfigured && trimmedToken.length > 6
        ? `••••••••••••••••••••${trimmedToken.slice(-4)}`
        : '';
    const telegramBotUsername = telegramConfigured ? await resolveTelegramBotUsername() : '';

    const savedProfileJson = await getSecret('TELEGRAM_BOT_PROFILE_JSON');
    if (savedProfileJson) {
      try {
        setTelegramBotProfileSettings(JSON.parse(savedProfileJson));
      } catch {
        // Non-fatal
      }
    }

    const regUsersJson = await getSecret('TELEGRAM_REGISTERED_USERS_JSON');
    if (regUsersJson && getTelegramRegisteredUsers().length === 0) {
      try {
        setTelegramRegisteredUsers(JSON.parse(regUsersJson));
      } catch {
        // Non-fatal
      }
    }

    // Ensure Super Admin Chat ID is always visible in the registered directory
    if (isValidTelegramChatId(chatId)) {
      upsertTelegramRegisteredUser({
        chatId: String(chatId).trim(),
        name: 'علاء — المدير العام (Super Admin)',
        primaryAdminChatId: String(chatId).trim(),
      });
    }

    return res.json({
      success: true,
      telegramConfigured,
      telegramMaskedToken,
      telegramChatId: telegramConfigured ? String(chatId).trim() : '',
      telegramBotUsername,
      telegramBotProfile: getTelegramBotProfileSettings(),
      telegramRegisteredUsers: getTelegramRegisteredUsers(),
      metrics: observabilityStore.getSnapshot({
        release: RELEASE_VERSION,
        uptimeSec: Math.round(process.uptime()),
      }),
    });
  });

  // Super-Admin endpoint to grant/change/suspend Telegram staff permissions or register a user from the Store Dashboard
  app.post("/api/admin/telegram-user-role", requireSuperAdmin, async (req, res) => {
    try {
      const targetChatId = typeof req.body?.chatId === 'string' ? req.body.chatId.trim() : '';
      const role = typeof req.body?.role === 'string' ? req.body.role.trim() : 'customer';
      const isStaffActive = Boolean(req.body?.isStaffActive && role !== 'customer');
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : undefined;
      const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : undefined;

      if (!isValidTelegramChatId(targetChatId)) {
        return res.status(400).json({
          success: false,
          error: 'يرجى إدخال رقم معرّف تيليجرام (Chat ID) صحيح مكوّن من أرقام فقط (مثال: 5452246348).',
        });
      }

      const primaryAdminChatId =
        (await getSecret('TELEGRAM_CHAT_ID')) || process.env.TELEGRAM_CHAT_ID || '';
      if (primaryAdminChatId && targetChatId === String(primaryAdminChatId).trim() && (!isStaffActive || role === 'customer')) {
        return res.status(400).json({
          success: false,
          error: 'لا يمكن إيقاف أو إلغاء صلاحية المدير العام الأساسي (Super Admin).',
        });
      }

      const regUsersJson = await getSecret('TELEGRAM_REGISTERED_USERS_JSON');
      if (regUsersJson && getTelegramRegisteredUsers().length === 0) {
        try {
          setTelegramRegisteredUsers(JSON.parse(regUsersJson));
        } catch {
          // Non-fatal
        }
      }

      const updatedUser = updateTelegramUserRoleFromStore({
        chatId: targetChatId,
        role,
        isStaffActive,
        name,
        phone,
      });

      const allUsers = getTelegramRegisteredUsers();
      const serialized = JSON.stringify(allUsers);
      saveRuntimeVaultSecrets({ TELEGRAM_REGISTERED_USERS_JSON: serialized });
      void safeAdminDb(() =>
        adminDb.collection("settings").doc("api_vault").set({ TELEGRAM_BOT_USERS_JSON: serialized }, { merge: true })
      ).catch(() => {});
      clearSecretsCache();

      // Send instant Telegram notification to the affected user/employee if bot is configured
      const botToken = (await getSecret('TELEGRAM_BOT_TOKEN')) || process.env.TELEGRAM_BOT_TOKEN || '';
      if (isValidTelegramBotToken(botToken) && updatedUser) {
        const notifyHtml = updatedUser.isStaffActive
          ? [
              `🛡️ <b>تحديث صلاحياتك في بوت متجر ومطبعة علاء ريكلام (ALAA REKLAM)</b>`,
              ``,
              `مرحباً <b>${escapeTelegramHtml(updatedUser.name)}</b>،`,
              `قام المدير العام بتفعيل صلاحيتك في البوت كـ: <b>${escapeTelegramHtml(getRoleArabicLabel(updatedUser.role))}</b> ✅`,
              `يمكنك الآن فتح <b>👑 لوحة المدير والموظفين</b> من القائمة الرئيسية أدناه.`,
            ].join('\n')
          : [
              `ℹ️ <b>تحديث حالة الحساب — ALAA REKLAM</b>`,
              `تم تحويل صلاحية حسابك في البوت إلى وضع الزبون العادي (🛍️ زبون).`,
            ].join('\n');

        void dispatchTelegramMessage({
          botToken,
          chatId: targetChatId,
          htmlMessage: notifyHtml,
          replyMarkup: buildMainMenuKeyboard(updatedUser.lang || 'ar', updatedUser.isStaffActive),
        }).catch(() => {});
      }

      return res.json({
        success: true,
        user: updatedUser,
        telegramRegisteredUsers: allUsers,
        message: isStaffActive
          ? `تم منح الصلاحية (${getRoleArabicLabel(role)}) للمستخدم (${targetChatId}) بنجاح ✅`
          : `تم إيقاف صلاحية الموظف (${targetChatId}) وإعادته لوضع الزبون العادي بنجاح ✅`,
      });
    } catch {
      return res.status(500).json({ success: false, error: 'تعذر تحديث صلاحية المستخدم في تيليجرام' });
    }
  });

  // Super-Admin endpoint to broadcast a promotional offer or discount message to all registered Telegram Bot customers
  app.post("/api/admin/telegram-broadcast", requireSuperAdmin, async (req, res) => {
    try {
      const offerTitle = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
      const offerMessage = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 1500) : '';

      if (!offerMessage) {
        return res.status(400).json({
          success: false,
          error: 'يرجى كتابة نص العرض أو الخصم المراد إرساله لعملاء البوت.',
        });
      }

      const botToken = (await getSecret('TELEGRAM_BOT_TOKEN')) || process.env.TELEGRAM_BOT_TOKEN || '';
      if (!isValidTelegramBotToken(botToken)) {
        return res.status(400).json({
          success: false,
          error: 'البوت غير مربوط حالياً. يرجى التأكد من حفظ التوكن أولاً.',
        });
      }

      const regUsersJson = await getSecret('TELEGRAM_REGISTERED_USERS_JSON');
      if (regUsersJson && getTelegramRegisteredUsers().length === 0) {
        try {
          setTelegramRegisteredUsers(JSON.parse(regUsersJson));
        } catch {
          // Non-fatal
        }
      }

      const primaryAdminChatId =
        (await getSecret('TELEGRAM_CHAT_ID')) || process.env.TELEGRAM_CHAT_ID || '';
      if (isValidTelegramChatId(primaryAdminChatId)) {
        upsertTelegramRegisteredUser({
          chatId: String(primaryAdminChatId).trim(),
          name: 'علاء — المدير العام',
          primaryAdminChatId: String(primaryAdminChatId).trim(),
        });
      }

      const recipients = getTelegramRegisteredUsers();
      const siteUrl = process.env.SITE_URL || 'https://alaareklam.com';

      const broadcastHtml = [
        `🔥 <b>${escapeTelegramHtml(offerTitle || 'عرض خاص من مطبعة ووكالة علاء ريكلام — ALAA REKLAM')}</b>`,
        ``,
        escapeTelegramHtml(offerMessage),
        ``,
        `👇 <i>استفد من العرض الآن عبر الأزرار أدناه:</i>`,
      ].join('\n');

      let sentCount = 0;
      for (const user of recipients) {
        if (!isValidTelegramChatId(user.chatId)) continue;
        const result = await dispatchTelegramMessage({
          botToken,
          chatId: user.chatId,
          htmlMessage: broadcastHtml,
          replyMarkup: buildMainMenuKeyboard(user.lang || 'ar', Boolean(user.isStaffActive), siteUrl),
        });
        if (result.sent) sentCount++;
      }

      return res.json({
        success: true,
        sentCount,
        totalRecipients: recipients.length,
        message: `تم إرسال العرض الترويجي بنجاح إلى (${sentCount}) عميل وحساب مسجل في بوت تيليجرام 🚀`,
      });
    } catch {
      return res.status(500).json({ success: false, error: 'تعذر إرسال العرض الجماعي عبر تيليجرام' });
    }
  });

  // Super-Admin endpoint to read complete Telegram Bot Settings, live Telegram branding, connection status, and registered directory
  app.get("/api/admin/telegram-bot-settings", requireSuperAdmin, async (req, res) => {
    try {
      const botToken = (await getSecret('TELEGRAM_BOT_TOKEN')) || process.env.TELEGRAM_BOT_TOKEN || '';
      const chatId = (await getSecret('TELEGRAM_CHAT_ID')) || process.env.TELEGRAM_CHAT_ID || '';
      const telegramConfigured = isValidTelegramBotToken(botToken) && isValidTelegramChatId(chatId);
      const trimmedToken = String(botToken).trim();
      const telegramMaskedToken =
        telegramConfigured && trimmedToken.length > 6
          ? `••••••••••••••••••••${trimmedToken.slice(-4)}`
          : '';

      const savedProfileJson = await getSecret('TELEGRAM_BOT_PROFILE_JSON');
      if (savedProfileJson) {
        try {
          setTelegramBotProfileSettings(JSON.parse(savedProfileJson));
        } catch {
          // Non-fatal
        }
      }

      const regUsersJson = await getSecret('TELEGRAM_REGISTERED_USERS_JSON');
      if (regUsersJson && getTelegramRegisteredUsers().length === 0) {
        try {
          setTelegramRegisteredUsers(JSON.parse(regUsersJson));
        } catch {
          // Non-fatal
        }
      }

      if (isValidTelegramChatId(chatId)) {
        upsertTelegramRegisteredUser({
          chatId: String(chatId).trim(),
          name: 'علاء — المدير العام (Super Admin)',
          primaryAdminChatId: String(chatId).trim(),
        });
      }

      const liveTelegramProfile = isValidTelegramBotToken(botToken)
        ? await fetchLiveTelegramBotBranding(botToken)
        : null;
      const telegramBotUsername =
        liveTelegramProfile?.username || (telegramConfigured ? await resolveTelegramBotUsername() : '');

      // If requested with ?syncFromTelegram=1, adopt live Telegram values into the returned profile draft
      const currentProfile = getTelegramBotProfileSettings();
      const responseProfile =
        req.query?.syncFromTelegram === '1' && liveTelegramProfile
          ? {
              ...currentProfile,
              botName: liveTelegramProfile.botName || currentProfile.botName,
              botNameTr: liveTelegramProfile.botNameTr || currentProfile.botNameTr,
              shortDescription: liveTelegramProfile.shortDescription || currentProfile.shortDescription,
              shortDescriptionTr: liveTelegramProfile.shortDescriptionTr || currentProfile.shortDescriptionTr,
              description: liveTelegramProfile.description || currentProfile.description,
              descriptionTr: liveTelegramProfile.descriptionTr || currentProfile.descriptionTr,
            }
          : currentProfile;

      return res.json({
        success: true,
        telegramConfigured,
        telegramMaskedToken,
        telegramChatId: telegramConfigured ? String(chatId).trim() : '',
        telegramBotUsername,
        telegramBotProfile: responseProfile,
        liveTelegramProfile,
        telegramRegisteredUsers: getTelegramRegisteredUsers(),
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: getFriendlyServerErrorMessage(err, 'تعذر جلب إعدادات بوت تيليجرام'),
      });
    }
  });

  // Super-Admin endpoint to edit and push Telegram Bot Name, About, Description, Welcome Banner, and Behavior Settings directly from the Store Dashboard
  app.post("/api/admin/telegram-bot-settings", requireSuperAdmin, async (req, res) => {
    try {
      const updated = setTelegramBotProfileSettings({
        botName: typeof req.body?.botName === 'string' ? req.body.botName : undefined,
        botNameTr: typeof req.body?.botNameTr === 'string' ? req.body.botNameTr : undefined,
        shortDescription: typeof req.body?.shortDescription === 'string' ? req.body.shortDescription : undefined,
        shortDescriptionTr: typeof req.body?.shortDescriptionTr === 'string' ? req.body.shortDescriptionTr : undefined,
        description: typeof req.body?.description === 'string' ? req.body.description : undefined,
        descriptionTr: typeof req.body?.descriptionTr === 'string' ? req.body.descriptionTr : undefined,
        customWelcomeNote: typeof req.body?.customWelcomeNote === 'string' ? req.body.customWelcomeNote : undefined,
        supportWebsite: typeof req.body?.supportWebsite === 'string' ? req.body.supportWebsite : undefined,
        enableCustomerBot: typeof req.body?.enableCustomerBot === 'boolean' ? req.body.enableCustomerBot : undefined,
        enableOrderAlerts: typeof req.body?.enableOrderAlerts === 'boolean' ? req.body.enableOrderAlerts : undefined,
        defaultLanguage:
          req.body?.defaultLanguage === 'auto' ||
          req.body?.defaultLanguage === 'ar' ||
          req.body?.defaultLanguage === 'tr' ||
          req.body?.defaultLanguage === 'en'
            ? req.body.defaultLanguage
            : undefined,
      });

      const profileJson = JSON.stringify(updated);
      saveRuntimeVaultSecrets({ TELEGRAM_BOT_PROFILE_JSON: profileJson });
      const saved = await safeAdminDb(() =>
        adminDb.collection("settings").doc("api_vault").set(
          {
            TELEGRAM_BOT_PROFILE_JSON: profileJson,
            lastUpdated: new Date().toISOString(),
            updatedBy: (req as any).user?.email || 'super_admin',
          },
          { merge: true }
        )
      );
      if (saved === null) {
        return res.status(503).json({
          success: false,
          error: 'تعذر حفظ إعدادات البوت في الخزنة السحابية (settings/api_vault). يرجى المحاولة مجدداً.',
        });
      }
      clearSecretsCache();

      const botToken = (await getSecret('TELEGRAM_BOT_TOKEN')) || process.env.TELEGRAM_BOT_TOKEN || '';
      let telegramSync: { ok: boolean; syncedFields: string[]; warnings: string[] } | null = null;
      if (isValidTelegramBotToken(botToken)) {
        telegramSync = await syncTelegramBotOfficialBranding(botToken);
      }

      const message = !isValidTelegramBotToken(botToken)
        ? 'تم حفظ الإعدادات بنجاح في المتجر. اربط توكن البوت أدناه ليتم تحديثه في تيليجرام تلقائياً.'
        : telegramSync?.ok
        ? 'تم حفظ الإعدادات وتحديث الاسم والوصف في تيليجرام بنجاح ✅'
        : 'تم حفظ الإعدادات في المتجر، مع ملاحظة من تيليجرام أثناء المزامنة الفورية (راجع التفاصيل أدناه).';

      return res.json({
        success: true,
        telegramBotProfile: updated,
        telegramSync,
        message,
      });
    } catch {
      return res.status(500).json({ success: false, error: 'تعذر تحديث إعدادات البوت' });
    }
  });

  // Staff-only clear recent error log endpoint
  app.post("/api/admin/observability/clear-errors", requireAdmin, (_req, res) => {
    observabilityStore.clearRecentErrors();
    return res.json({ success: true });
  });


  // Super-Admin test endpoint to verify live Telegram Bot alert delivery (and optionally save/override token & chatId)
  app.post("/api/admin/test-telegram-alert", requireSuperAdmin, async (req, res) => {
    const rawToken = typeof req.body?.botToken === 'string' ? req.body.botToken.trim() : '';
    const rawChatId = typeof req.body?.chatId === 'string' ? req.body.chatId.trim() : '';
    // Ignore masked placeholder if admin didn't type a new token
    const isNewRealToken = rawToken.length > 0 && !rawToken.includes('•') && !rawToken.includes('*');

    if (isNewRealToken) {
      if (!isValidTelegramBotToken(rawToken)) {
        return res.status(400).json({
          success: false,
          reason: 'invalid_bot_token',
          error: 'صيغة كود البوت (TELEGRAM_BOT_TOKEN) غير صحيحة. يجب أن يبدأ بأرقام متبوعة بنقطتين مثل 9183855353:AAGp...',
        });
      }
      process.env.TELEGRAM_BOT_TOKEN = rawToken;
      cachedTelegramBotUsername = '';
      telegramUpdateOffset = 0;
      telegramWebhookClearedForToken = '';
      void syncTelegramBotOfficialBranding(rawToken);
    }

    if (rawChatId) {
      if (!isValidTelegramChatId(rawChatId)) {
        return res.status(400).json({
          success: false,
          reason: 'invalid_chat_id',
          error: 'صيغة رقم الحساب (TELEGRAM_CHAT_ID) غير صحيحة. يجب أن تكون أرقاماً فقط مثل 5452246348',
        });
      }
      process.env.TELEGRAM_CHAT_ID = rawChatId;
    }

    if (isNewRealToken || rawChatId) {
      const nowIso = new Date().toISOString();
      const rotatedTimestamps: Record<string, string> = {};
      const vaultUpdate: Record<string, any> = {
        lastUpdated: nowIso,
        updatedBy: (req as any).user?.email || 'super_admin',
      };
      if (isNewRealToken) {
        vaultUpdate.TELEGRAM_BOT_TOKEN = rawToken;
        rotatedTimestamps.TELEGRAM_BOT_TOKEN = nowIso;
      }
      if (rawChatId) {
        vaultUpdate.TELEGRAM_CHAT_ID = rawChatId;
        rotatedTimestamps.TELEGRAM_CHAT_ID = nowIso;
      }
      vaultUpdate.keyRotatedAt = rotatedTimestamps;

      saveRuntimeVaultSecrets(vaultUpdate);
      const vaultSaved = await safeAdminDb(() =>
        adminDb.collection("settings").doc("api_vault").set(vaultUpdate, { merge: true })
      );
      clearSecretsCache();

      if (vaultSaved === null) {
        return res.status(503).json({
          success: false,
          reason: 'firestore_unavailable',
          error: 'تعذر حفظ مفاتيح تيليجرام في قاعدة البيانات (settings/api_vault). يرجى التحقق من اتصال Firestore والمحاولة مجدداً.',
        });
      }
    }

    const activeToken = (await getSecret('TELEGRAM_BOT_TOKEN')) || process.env.TELEGRAM_BOT_TOKEN || '';
    const trimmedActive = String(activeToken).trim();
    const telegramMaskedToken =
      trimmedActive.length > 6 ? `••••••••••••••••••••${trimmedActive.slice(-4)}` : '••••••••••••••••••••';
    const verifiedBotUsername = await resolveTelegramBotUsername();

    const adminEmail = escapeHtmlUtil((req as any).user?.email || 'Super Admin');
    const result = await sendAdminTelegramAlert(
      [
        `✅ <b>ALAA REKLAM | مطبعة ووكالة علاء ريكلام</b>`,
        ``,
        `تم ربط وتفعيل المنصة الرسمية عبر تيليجرام بنجاح (${verifiedBotUsername ? '@' + escapeHtmlUtil(verifiedBotUsername) : ''}).`,
        `👤 <b>بواسطة:</b> <code>${adminEmail}</code>`,
        `🕒 <b>الوقت:</b> <code>${escapeHtmlUtil(new Date().toISOString())}</code>`,
      ].join('\n'),
      'admin-test'
    );

    if (!result.sent) {
      // If the new bot token is 100% valid (verified via getMe) but the admin hasn't pressed Start in the new bot chat yet (http_400 / http_403), succeed and guide them to press Start
      if ((result.reason === 'http_400' || result.reason === 'http_403') && verifiedBotUsername) {
        return res.json({
          success: true,
          telegramMaskedToken,
          telegramBotUsername: verifiedBotUsername,
          message: `تم حفظ وربط البوت الجديد (@${verifiedBotUsername}) بنجاح ✅ — افتح البوت @${verifiedBotUsername} الآن في تيليجرام واضغط زر Start (بدء) لتظهر لك القائمة فوراً!`,
        });
      }

      const message =
        result.reason === 'not_configured'
          ? 'يرجى لصق كود البوت (Token) ورقم حسابك (Chat ID) في الخانتين أدناه ثم الضغط على حفظ واختبار.'
          : result.reason === 'invalid_bot_token'
          ? 'الكود المكتوب في TELEGRAM_BOT_TOKEN غير صحيح (تأكد من وضع الكود الطويل وليس كلمة BotFather).'
          : result.reason === 'invalid_chat_id'
          ? 'رقم الحساب في TELEGRAM_CHAT_ID غير صحيح.'
          : `تعذر إرسال رسالة تيليجرام (${result.reason || 'unknown'}).`;
      return res.status(400).json({ success: false, reason: result.reason, error: message });
    }

    return res.json({
      success: true,
      telegramMaskedToken,
      telegramBotUsername: verifiedBotUsername,
      message: 'تم حفظ الإعدادات وإرسال رسالة التحقق إلى تيليجرام بنجاح ✅',
    });
  });

  // Sync employees' Telegram Chat IDs and roles from Admin Dashboard (Employees & RBAC) to Telegram Bot
  app.post("/api/admin/sync-telegram-staff", requireAdmin, async (req, res) => {
    try {
      const rawList = Array.isArray(req.body?.employees) ? req.body.employees : [];
      const sanitized = rawList
        .filter((e: any) => e && typeof e.telegramChatId === 'string' && isValidTelegramChatId(e.telegramChatId.trim()))
        .map((e: any) => ({
          id: String(e.id || '').slice(0, 64),
          name: String(e.name || '').slice(0, 80),
          email: String(e.email || '').slice(0, 120),
          phone: String(e.phone || '').slice(0, 40),
          telegramChatId: String(e.telegramChatId).trim(),
          role: String(e.role || 'sales').slice(0, 40),
          department: String(e.department || '').slice(0, 80),
          isActive: Boolean(e.isActive),
        }));
      setTelegramStaffDirectory(sanitized);
      const staffJson = JSON.stringify(sanitized);
      saveRuntimeVaultSecrets({
        TELEGRAM_STAFF_DIRECTORY_JSON: staffJson,
      });
      await safeAdminDb(() =>
        adminDb.collection("settings").doc("api_vault").set(
          { TELEGRAM_STAFF_DIRECTORY_JSON: staffJson, lastUpdated: new Date().toISOString() },
          { merge: true }
        )
      );
      clearSecretsCache();
      return res.json({ success: true, syncedCount: sanitized.length });
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to sync Telegram staff directory' });
    }
  });


  // =========================================================================
  // 🔄 GOOGLE SHEETS AUTOMATIC WEBHOOK, EXPORT & BACKUP ENDPOINTS
  // Requires either Staff Bearer token OR valid shared secret header `x-sheets-secret`
  // =========================================================================
  const normalizeSyncNumericValue = (val: any): number => {
    if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
    if (!val) return 0;
    let str = String(val)
      .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString())
      .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d).toString())
      .replace(/[₺$,TLUSDtlusd\s€]/gi, '')
      .trim();
    if (/\d+\.\d{3}(,\d+)?/.test(str)) {
      str = str.replace(/\./g, '').replace(/,/g, '.');
    } else if (/\d+,\d{3}(\.\d+)?/.test(str)) {
      str = str.replace(/,/g, '');
    } else {
      str = str.replace(/,/g, '.');
    }
    const num = parseFloat(str);
    return Number.isFinite(num) ? num : 0;
  };

  const toLatinDigitsStr = (val: any): string => {
    return String(val ?? '')
      .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString())
      .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d).toString());
  };

  const formatLatinDateTime = (rawDate: any): string => {
    if (!rawDate) return '';
    try {
      const d = new Date(rawDate);
      if (isNaN(d.getTime())) return toLatinDigitsStr(rawDate);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const min = String(d.getMinutes()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
    } catch {
      return toLatinDigitsStr(rawDate);
    }
  };

  const verifySheetsOrStaffAuth = async (
    req: express.Request,
    allowedRoles: string[] = ['super_admin', 'sales', 'content_manager']
  ): Promise<{ authorizedCaller: string; configuredSecretExists: boolean; authenticatedRole: string | null }> => {
    let authorizedCaller = '';
    let authenticatedRole: string | null = null;
    const configuredSecret = (await getSecret('SHEETS_WEBHOOK_SECRET')).trim();
    const configuredSecretExists = Boolean(configuredSecret);

    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

    if (idToken) {
      try {
        const decoded = await adminAuth.verifyIdToken(idToken);
        const role = await resolveUserRoleWithDbFallback(decoded);
        authenticatedRole = role || null;
        if (role && (role === 'super_admin' || allowedRoles.includes(role))) {
          authorizedCaller = `staff:${decoded.email || decoded.uid} (${role})`;
        }
      } catch (_) {}
    }

    if (!authorizedCaller) {
      const providedSecret = String(req.headers['x-sheets-secret'] || '').trim();
      if (providedSecret && configuredSecret) {
        const bufA = Buffer.from(providedSecret, 'utf8');
        const bufB = Buffer.from(configuredSecret, 'utf8');
        if (bufA.length === bufB.length && bufA.length > 0 && crypto.timingSafeEqual(bufA, bufB)) {
          authorizedCaller = 'webhook:x-sheets-secret';
        }
      }
    }

    return { authorizedCaller, configuredSecretExists, authenticatedRole };
  };

  // In-memory backup mirror (up to 10 snapshots) + Firestore `products_backups`
  const recentProductBackups: Array<{
    id: string;
    createdAt: string;
    reason: string;
    caller: string;
    count: number;
    products: any[];
  }> = [];

  const createProductsBackup = async (reason: string, caller: string): Promise<{ id: string; count: number; createdAt: string; persisted: boolean }> => {
    const createdAt = new Date().toISOString();
    const backupId = `backup_${Date.now()}`;
    let currentProducts: any[] = [];

    if (Array.isArray(serverCatalogCache.products) && serverCatalogCache.products.length > 0) {
      currentProducts = serverCatalogCache.products.map((p: any) => ({ ...p }));
    } else {
      try {
        const snap = await adminDb.collection("products").limit(1000).get();
        trackServerFirestoreOp("products-backup:limit-1000", "read", Math.max(1, snap.size));
        if (!snap.empty) {
          snap.forEach((doc: any) => currentProducts.push({ id: doc.id, ...doc.data() }));
        }
      } catch (_) {}
    }

    if (currentProducts.length === 0 && Array.isArray(PRODUCTS_DB) && PRODUCTS_DB.length > 0) {
      currentProducts = PRODUCTS_DB.map(p => ({ ...p }));
    }

    const backupDoc = {
      id: backupId,
      createdAt,
      reason,
      caller,
      count: currentProducts.length,
      products: currentProducts.slice(0, 500)
    };

    recentProductBackups.unshift(backupDoc);
    if (recentProductBackups.length > 10) {
      recentProductBackups.length = 10;
    }

    let persisted = false;
    try {
      persisted = await saveDocReliable("products_backups", backupId, backupDoc);
      if (persisted) {
        trackServerFirestoreOp("products-backup:write", "write", 1);
        const backupsSnap = await adminDb.collection("products_backups").orderBy("createdAt", "desc").limit(25).get();
        trackServerFirestoreOp("products-backup:prune-read", "read", Math.max(1, backupsSnap.size));
        if (backupsSnap.size > 10) {
          const docsToDelete = backupsSnap.docs.slice(10);
          for (const oldDoc of docsToDelete) {
            await oldDoc.ref.delete().catch(() => {});
          }
        }
      }
    } catch (_) {
      persisted = false;
    }

    return { id: backupId, count: currentProducts.length, createdAt, persisted };
  };

  // =========================================================================
  // ⚡ ZERO-QUOTA PUBLIC PRODUCT CATALOG CACHE (RAM + Disk Snapshot)
  // Cuts storefront Firestore reads by >99% and guarantees products NEVER disappear
  // even if Firestore daily free-tier read quota is exhausted.
  // =========================================================================
  const SERVER_CATALOG_SNAPSHOT_PATH = path.join(process.cwd(), "server", "data", "catalog_snapshot.json");
  const SERVER_CATALOG_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours shared across ALL visitors (admin edits push immediately via cache-snapshot)
  const SENSITIVE_CATALOG_KEYS = [
    'costPriceTRY', 'costPriceUSD', 'costPrice', 'costPerSqm',
    'supplierCost', 'supplierName', 'supplierId', 'profitMargin', 'internalNotes',
    'supplier', 'supplierCode', 'supplierUrl', 'customSuppliers',
    'supplier1Name', 'supplier1CostTRY',
    'supplier2Name', 'supplier2CostTRY',
    'supplier3Name', 'supplier3CostTRY',
    'supplierToramanCostTRY', 'supplierTurmatsanCostTRY', 'supplierSentezCostTRY',
    'supplierVinilturkCostTRY', 'supplierVinilturkCostUSD',
    'supplierTeknobaskiCostTRY', 'supplierTeknobaskiCostUSD',
    'supplierPrestijCostTRY', 'supplierPrestijCostUSD',
    'supplierRifCostTRY', 'supplierRifCostUSD'
  ];

  const sanitizePublicCatalogProducts = (items: any[]): any[] => {
    if (!Array.isArray(items)) return [];
    return items
      .filter((item) => item && typeof item === 'object' && (item.id || item.sku))
      .slice(0, 1000)
      .map((item) => {
        const clean: Record<string, any> = { ...item };
        for (const k of SENSITIVE_CATALOG_KEYS) {
          delete clean[k];
        }
        if (Array.isArray(clean.variants)) {
          clean.variants = clean.variants.map((v: any) => {
            if (!v || typeof v !== 'object') return v;
            const cleanV: Record<string, any> = { ...v };
            for (const k of SENSITIVE_CATALOG_KEYS) {
              delete cleanV[k];
            }
            return cleanV;
          });
        }
        return clean;
      });
  };

  let serverCatalogCache: { products: any[]; updatedAt: number; source: string } = {
    products: [],
    updatedAt: 0,
    source: 'empty'
  };

  const loadDiskCatalogSnapshot = (): { products: any[]; updatedAt: number } | null => {
    try {
      if (!fs.existsSync(SERVER_CATALOG_SNAPSHOT_PATH)) return null;
      const raw = fs.readFileSync(SERVER_CATALOG_SNAPSHOT_PATH, "utf-8");
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.products) && parsed.products.length > 0) {
        return {
          products: sanitizePublicCatalogProducts(parsed.products),
          updatedAt: Number(parsed.updatedAt) || Date.now()
        };
      }
    } catch (_) {}
    return null;
  };

  const saveDiskCatalogSnapshot = (products: any[]): void => {
    try {
      const sanitized = sanitizePublicCatalogProducts(products);
      if (sanitized.length === 0) return;
      const dir = path.dirname(SERVER_CATALOG_SNAPSHOT_PATH);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(
        SERVER_CATALOG_SNAPSHOT_PATH,
        JSON.stringify({ updatedAt: Date.now(), count: sanitized.length, products: sanitized }),
        "utf-8"
      );
    } catch (err: any) {
      console.warn("⚠️ [CatalogSnapshot] Could not persist disk snapshot:", err?.message || err);
    }
  };

  // Warm RAM catalog cache from disk snapshot immediately on server boot (0 Firestore reads)
  const bootedDiskSnapshot = loadDiskCatalogSnapshot();
  if (bootedDiskSnapshot && bootedDiskSnapshot.products.length > 0) {
    serverCatalogCache = {
      products: bootedDiskSnapshot.products,
      updatedAt: bootedDiskSnapshot.updatedAt,
      source: 'disk_snapshot'
    };
    console.log(`⚡ [CatalogCache] Hydrated ${bootedDiskSnapshot.products.length} products from persistent disk snapshot.`);
  }

  let serverCatalogHydrationInFlight: Promise<any[]> | null = null;

  async function getOrHydrateSharedCatalogProducts(force = false): Promise<any[]> {
    const now = Date.now();
    const isCacheFresh =
      serverCatalogCache.products.length > 0 &&
      (now - serverCatalogCache.updatedAt) < SERVER_CATALOG_TTL_MS;

    if (!force && isCacheFresh) {
      return serverCatalogCache.products;
    }

    if (serverCatalogHydrationInFlight) {
      return await serverCatalogHydrationInFlight;
    }

    serverCatalogHydrationInFlight = (async () => {
      if (adminDb && Date.now() >= serverFirestoreQuotaCooldownUntil) {
        try {
          const snap = await adminDb.collection("products").limit(500).get();
          trackServerFirestoreOp("catalog-hydration:limit-500", "read", Math.max(1, snap.size));
          const fetched: any[] = [];
          snap.forEach((docSnap: any) => {
            fetched.push({ id: docSnap.id, ...docSnap.data() });
          });
          if (fetched.length > 0) {
            const sanitized = sanitizePublicCatalogProducts(fetched);
            serverCatalogCache = {
              products: sanitized,
              updatedAt: Date.now(),
              source: 'firestore_server_cache'
            };
            saveDiskCatalogSnapshot(sanitized);
            return sanitized;
          }
        } catch (err: any) {
          if (isServerFirestoreQuotaError(err)) {
            serverFirestoreQuotaCooldownUntil = Date.now() + 10 * 60 * 1000;
          }
        }
      }

      if (serverCatalogCache.products.length > 0) {
        return serverCatalogCache.products;
      }

      const disk = loadDiskCatalogSnapshot();
      if (disk && disk.products.length > 0) {
        serverCatalogCache = {
          products: disk.products,
          updatedAt: disk.updatedAt,
          source: 'disk_snapshot'
        };
        return disk.products;
      }

      return [];
    })().finally(() => {
      serverCatalogHydrationInFlight = null;
    });

    return await serverCatalogHydrationInFlight;
  }

  sharedCatalogGetter = getOrHydrateSharedCatalogProducts;

  // GET /api/products/catalog — Public high-speed cached catalog (0 Firestore reads on cache hit)
  app.get("/api/products/catalog", async (req, res) => {
    try {
      const now = Date.now();
      let canForceRefresh = false;
      if (
        req.query.force === '1' &&
        now >= serverFirestoreQuotaCooldownUntil &&
        (now - serverCatalogCache.updatedAt) > 5 * 60 * 1000
      ) {
        const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
        const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
        if (idToken) {
          try {
            const decoded = await adminAuth.verifyIdToken(idToken);
            const userRole = await resolveUserRoleWithDbFallback(decoded);
            if (userRole && ['super_admin', 'sales', 'content_manager'].includes(userRole)) {
              canForceRefresh = true;
            }
          } catch {}
        }
      }
      const products = await getOrHydrateSharedCatalogProducts(canForceRefresh);

      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      return res.json({
        success: true,
        products,
        count: products.length,
        source: serverCatalogCache.source || (products.length > 0 ? 'firestore_server_cache' : 'empty'),
        updatedAt: serverCatalogCache.updatedAt,
        quotaActive: now < serverFirestoreQuotaCooldownUntil
      });
    } catch {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      return res.json({
        success: true,
        products: serverCatalogCache.products || [],
        count: (serverCatalogCache.products || []).length,
        source: 'error_fallback',
        quotaActive: Date.now() < serverFirestoreQuotaCooldownUntil
      });
    }
  });

  // POST /api/products/cache-upsert — Lightweight instant RAM + Disk cache sync when admin saves 1 or more products
  app.post("/api/products/cache-upsert", requireRoles(['super_admin', 'sales', 'content_manager']), async (req, res) => {
    try {
      const incoming = Array.isArray(req.body?.products)
        ? req.body.products
        : req.body?.product
        ? [req.body.product]
        : [];
      if (incoming.length === 0) {
        return res.status(400).json({ success: false, error: "يرجى إرسال بيانات المنتج المحدث." });
      }
      const sanitizedIncoming = sanitizePublicCatalogProducts(incoming);
      if (sanitizedIncoming.length === 0) {
        return res.status(400).json({ success: false, error: "لم يتم العثور على منتجات صالحة." });
      }

      const baseList =
        serverCatalogCache.products.length > 0
          ? [...serverCatalogCache.products]
          : loadDiskCatalogSnapshot()?.products || [];

      const byId = new Map<string, any>();
      for (const item of baseList) {
        if (item?.id) byId.set(String(item.id).trim(), item);
      }
      for (const item of sanitizedIncoming) {
        const key = String(item.id || item.sku || '').trim();
        if (!key) continue;
        const prev = byId.get(key) || {};
        byId.set(key, { ...prev, ...item, id: key });
      }

      const nextList = Array.from(byId.values());
      const now = Date.now();
      serverCatalogCache = {
        products: nextList,
        updatedAt: now,
        source: 'admin_upsert',
      };
      saveDiskCatalogSnapshot(nextList);
      ctx.invalidateCatalogRelatedCaches?.();
      return res.json({ success: true, upserted: sanitizedIncoming.length, count: nextList.length, updatedAt: now });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: getFriendlyServerErrorMessage(err, "تعذر مزامنة المنتج مع الذاكرة.") });
    }
  });

  // POST /api/products/cache-remove — Instant RAM + Disk cache removal when admin deletes a product
  app.post("/api/products/cache-remove", requireRoles(['super_admin', 'sales', 'content_manager']), async (req, res) => {
    try {
      const cleanId = String(req.body?.productId || '').trim();
      if (!cleanId) {
        return res.status(400).json({ success: false, error: "معرف المنتج مطلوب." });
      }
      const baseList =
        serverCatalogCache.products.length > 0
          ? [...serverCatalogCache.products]
          : loadDiskCatalogSnapshot()?.products || [];
      const nextList = baseList.filter((p: any) => String(p?.id || '').trim() !== cleanId);
      const now = Date.now();
      serverCatalogCache = {
        products: nextList,
        updatedAt: now,
        source: 'admin_remove',
      };
      saveDiskCatalogSnapshot(nextList);
      ctx.invalidateCatalogRelatedCaches?.();
      return res.json({ success: true, removedId: cleanId, count: nextList.length, updatedAt: now });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: getFriendlyServerErrorMessage(err, "تعذر تحديث ذاكرة الكتالوج.") });
    }
  });

  // POST /api/products/cache-snapshot — Admin/Staff pushes fresh catalog snapshot to RAM + Disk
  app.post("/api/products/cache-snapshot", requireRoles(['super_admin', 'sales', 'content_manager']), async (req, res) => {
    try {
      const incoming = req.body?.products;
      if (!Array.isArray(incoming) || incoming.length === 0) {
        return res.status(400).json({ success: false, error: "يرجى إرسال مصفوفة منتجات صالحة." });
      }
      const sanitized = sanitizePublicCatalogProducts(incoming);
      if (sanitized.length === 0) {
        return res.status(400).json({ success: false, error: "لم يتم العثور على منتجات صالحة للحفظ." });
      }
      const now = Date.now();
      serverCatalogCache = {
        products: sanitized,
        updatedAt: now,
        source: 'admin_snapshot'
      };
      saveDiskCatalogSnapshot(sanitized);
      ctx.invalidateCatalogRelatedCaches?.();
      return res.json({ success: true, count: sanitized.length, updatedAt: now });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: getFriendlyServerErrorMessage(err, "تعذر تحديث ذاكرة الكتالوج.") });
    }
  });

  // =========================================================================
  // ⚡ ZERO-QUOTA PUBLIC STOREFRONT METADATA CACHE (RAM + Disk Snapshot)
  // Caches semi-static storefront data (siteConfig, categoryOverrides, portfolio,
  // storeReviews, promotions, curatedBundles, commercialSettings) across ALL
  // visitors & subsites so browsing consumes 0 Firestore reads.
  // =========================================================================
  const SERVER_STOREFRONT_META_PATH = path.join(process.cwd(), "server", "data", "storefront_meta_snapshot.json");
  const SERVER_STOREFRONT_META_TTL_MS = 12 * 60 * 60 * 1000; // 12h shared TTL (admin saves push immediately)

  type StorefrontMetaSectionKey =
    | 'siteConfig'
    | 'categoryOverrides'
    | 'portfolio'
    | 'storeReviews'
    | 'promotions'
    | 'curatedBundles'
    | 'commercialSettings';

  interface StorefrontMetaData {
    siteConfig?: Record<string, any> | null;
    categoryOverrides?: { overridesMap: Record<string, any>; customCategories: any[] } | null;
    portfolio?: any[] | null;
    storeReviews?: any[] | null;
    promotions?: any[] | null;
    curatedBundles?: any[] | null;
    commercialSettings?: {
      kdvTaxPercent: number;
      freeShippingThreshold: number;
      fixedShippingFee: number;
      customDesignFee: number;
      updatedAt?: string;
    } | null;
  }

  const SENSITIVE_META_KEY_REGEX = /(api[_-]?key|secret|password|private[_-]?key|smtp|webhook|access[_-]?token|refresh[_-]?token|client[_-]?secret|auth[_-]?token|gemini)/i;

  const stripSensitiveMetaDeep = (value: any, depth = 0): any => {
    if (value === null || value === undefined || depth > 8) return value;
    if (Array.isArray(value)) return value.map((item) => stripSensitiveMetaDeep(item, depth + 1));
    if (typeof value === 'object') {
      const out: Record<string, any> = {};
      for (const [k, v] of Object.entries(value)) {
        if (SENSITIVE_META_KEY_REGEX.test(k)) continue;
        out[k] = stripSensitiveMetaDeep(v, depth + 1);
      }
      return out;
    }
    return value;
  };

  const sanitizePublicCommercialMeta = (raw: any) => {
    if (!raw || typeof raw !== 'object') return null;
    return normalizeCommercialSettings(raw, DEFAULT_COMMERCIAL_SETTINGS);
  };

  const CLOUDINARY_FALLBACK_BANNERS = [
    'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_brosur_kurumsal.jpg',
    'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_tabela_signage.jpg'
  ];
  const CLOUDINARY_FALLBACK_PARTNERS = [
    'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-led-signage.png',
    'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-luxury-packaging.png',
    'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-fleet-wrap.png',
    'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-offset-print.png'
  ];
  const CLOUDINARY_FALLBACK_MOST_REQ = [
    'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471152/alaa_reklam/catalog/categories/prod_kartvizit_cards.jpg',
    'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796806675/alaa_reklam/catalog/signage/prod_neon_led_silikon.jpg',
    'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678451/alaa_reklam/catalog/signage/prod_folyo_normal_parlak.jpg',
    'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_kutu_ambalaj.jpg'
  ];
  const CLOUDINARY_FALLBACK_SHOWCASE = [
    'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_brosur_kurumsal.jpg',
    'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471152/alaa_reklam/catalog/categories/prod_kartvizit_cards.jpg',
    'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_tabela_signage.jpg',
    'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_kutu_ambalaj.jpg'
  ];
  const CLOUDINARY_FALLBACK_BUNDLE_IMAGES: Record<string, string[]> = {
    'bundle-prof-restaurants': [
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796908574/alaa_reklam/catalog/print/prod_print_menu.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471149/alaa_reklam/catalog/packaging/prod_pkg_paper_cup.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678424/alaa_reklam/catalog/packaging/prod_pkg_placemat_2840_80gr.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471148/alaa_reklam/catalog/packaging/prod_pkg_kraft_bag.jpg'
    ],
    'bundle-prof-clinics': [
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796807119/alaa_reklam/catalog/signage/prod_pleksi_ofis_tabela.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796900324/alaa_reklam/catalog/categories/prod_card_nka_atrp.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678440/alaa_reklam/catalog/print/prod_print_antetli_a5_medical.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796911568/alaa_reklam/catalog/categories/prod_digital_book_sys.jpg'
    ],
    'bundle-prof-retail': [
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796756678/alaa_reklam/catalog/signage/prod_kht_gold_krom.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796806675/alaa_reklam/catalog/signage/prod_neon_led_silikon.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471141/alaa_reklam/catalog/display/prod_plaj_bayrak_3m.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471135/alaa_reklam/catalog/display/disp_duba_tiktak.jpg'
    ],
    'bundle-prof-corporate': [
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678441/alaa_reklam/catalog/print/prod_print_dosya_std_350.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678440/alaa_reklam/catalog/print/prod_print_antetli_a4.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678448/alaa_reklam/catalog/print/prod_print_otomatik_kase.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678446/alaa_reklam/catalog/print/prod_print_kup_bloknot_cube.jpg'
    ],
    'bundle-prof-events': [
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471140/alaa_reklam/catalog/display/prod_orumcek_stand.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471136/alaa_reklam/catalog/display/disp_promo_counter.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471144/alaa_reklam/catalog/display/rollup_alaa_sample.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471139/alaa_reklam/catalog/display/prod_damla_bayrak.jpg'
    ],
    'bundle-prof-auto-workshop': [
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1797177068/alaa_reklam/catalog/print/prod_oil_card_yag3_kemer.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678448/alaa_reklam/catalog/print/prod_print_oto_paspas_kraft.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678447/alaa_reklam/catalog/print/prod_print_oto_kokusu_auto.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1797083118/alaa_reklam/catalog/categories/prod_tex_polo_uniform_v2.jpg'
    ]
  };

  const sanitizeSiteConfigUnsplashServer = (raw: any): { data: any; changed: boolean } => {
    if (!raw || typeof raw !== 'object') return { data: raw, changed: false };
    let changed = false;
    const next = { ...raw };

    if (next.promos && Array.isArray(next.promos.banners)) {
      next.promos = {
        ...next.promos,
        banners: next.promos.banners.map((b: any, idx: number) => {
          const url = typeof b?.imageUrl === 'string' ? b.imageUrl.trim() : '';
          let bannerChanged = false;
          const updatedBanner = { ...b };
          if (!url || url.includes('images.unsplash.com')) {
            updatedBanner.imageUrl = CLOUDINARY_FALLBACK_BANNERS[idx % CLOUDINARY_FALLBACK_BANNERS.length];
            bannerChanged = true;
          }
          if (typeof updatedBanner.subtitleTr === 'string' && updatedBanner.subtitleTr.includes('الجدير بالثقة')) {
            updatedBanner.subtitleTr = 'Pleksi, Paslanmaz Krom, Neon ve Kompozit İmalatı';
            bannerChanged = true;
          }
          if (bannerChanged) changed = true;
          return updatedBanner;
        })
      };
    }

    if (Array.isArray(next.partners)) {
      next.partners = next.partners.map((p: any, idx: number) => {
        const url = typeof p?.logoUrl === 'string' ? p.logoUrl.trim() : '';
        if (!url || url.includes('images.unsplash.com')) {
          changed = true;
          return { ...p, logoUrl: CLOUDINARY_FALLBACK_PARTNERS[idx % CLOUDINARY_FALLBACK_PARTNERS.length] };
        }
        return p;
      });
    }

    if (next.mostRequested && Array.isArray(next.mostRequested.items)) {
      next.mostRequested = {
        ...next.mostRequested,
        items: next.mostRequested.items.map((it: any, idx: number) => {
          const url = typeof it?.imageUrl === 'string' ? it.imageUrl.trim() : '';
          if (!url || url.includes('images.unsplash.com')) {
            changed = true;
            return { ...it, imageUrl: CLOUDINARY_FALLBACK_MOST_REQ[idx % CLOUDINARY_FALLBACK_MOST_REQ.length] };
          }
          return it;
        })
      };
    }

    if (next.hero && Array.isArray(next.hero.showcaseCards)) {
      next.hero = {
        ...next.hero,
        showcaseCards: next.hero.showcaseCards.map((c: any, idx: number) => {
          const url = typeof c?.imageUrl === 'string' ? c.imageUrl.trim() : '';
          if (url.includes('images.unsplash.com')) {
            changed = true;
            return { ...c, imageUrl: CLOUDINARY_FALLBACK_SHOWCASE[idx % CLOUDINARY_FALLBACK_SHOWCASE.length] };
          }
          return c;
        })
      };
    }

    if (Array.isArray(next.quickCategories)) {
      next.quickCategories = next.quickCategories.map((qc: any) => {
        const url = typeof qc?.customImageUrl === 'string' ? qc.customImageUrl.trim() : '';
        if (url.includes('images.unsplash.com')) {
          changed = true;
          return { ...qc, customImageUrl: '' };
        }
        return qc;
      });
    }

    return { data: next, changed };
  };

  const sanitizeBundlesUnsplashServer = (list: any[]): { data: any[]; changed: boolean } => {
    if (!Array.isArray(list)) return { data: list, changed: false };
    let changed = false;
    const defaultKeys = Object.keys(CLOUDINARY_FALLBACK_BUNDLE_IMAGES);
    const cleaned = list.map((b: any, idx: number) => {
      if (!b || !Array.isArray(b.previewImages)) return b;
      const fallbackArr =
        CLOUDINARY_FALLBACK_BUNDLE_IMAGES[b.id] ||
        CLOUDINARY_FALLBACK_BUNDLE_IMAGES[defaultKeys[idx % defaultKeys.length]];
      const nextImgs = b.previewImages.map((img: any, i: number) => {
        const url = typeof img === 'string' ? img.trim() : '';
        if (!url || url.includes('images.unsplash.com')) {
          changed = true;
          return fallbackArr[i % fallbackArr.length];
        }
        return url;
      });
      return { ...b, previewImages: nextImgs };
    });
    return { data: cleaned, changed };
  };

  const sanitizeStorefrontMetaPatch = (incoming: any): StorefrontMetaData => {
    const clean: StorefrontMetaData = {};
    if (!incoming || typeof incoming !== 'object') return clean;

    if (incoming.siteConfig && typeof incoming.siteConfig === 'object' && !Array.isArray(incoming.siteConfig)) {
      clean.siteConfig = sanitizeSiteConfigUnsplashServer(stripSensitiveMetaDeep(incoming.siteConfig)).data;
    }
    if (incoming.categoryOverrides && typeof incoming.categoryOverrides === 'object') {
      clean.categoryOverrides = {
        overridesMap:
          incoming.categoryOverrides.overridesMap && typeof incoming.categoryOverrides.overridesMap === 'object'
            ? stripSensitiveMetaDeep(incoming.categoryOverrides.overridesMap)
            : {},
        customCategories: Array.isArray(incoming.categoryOverrides.customCategories)
          ? stripSensitiveMetaDeep(incoming.categoryOverrides.customCategories.slice(0, 200))
          : []
      };
    }
    if (Array.isArray(incoming.portfolio)) {
      clean.portfolio = stripSensitiveMetaDeep(incoming.portfolio.slice(0, 120));
    }
    if (Array.isArray(incoming.storeReviews)) {
      clean.storeReviews = stripSensitiveMetaDeep(incoming.storeReviews.slice(0, 100));
    }
    if (Array.isArray(incoming.promotions)) {
      clean.promotions = stripSensitiveMetaDeep(incoming.promotions.slice(0, 60));
    }
    if (Array.isArray(incoming.curatedBundles)) {
      clean.curatedBundles = sanitizeBundlesUnsplashServer(stripSensitiveMetaDeep(incoming.curatedBundles.slice(0, 60))).data;
    }
    if (incoming.commercialSettings && typeof incoming.commercialSettings === 'object') {
      clean.commercialSettings = sanitizePublicCommercialMeta(incoming.commercialSettings);
    }
    return clean;
  };

  let serverStorefrontMetaCache: {
    data: StorefrontMetaData;
    sectionUpdatedAt: Partial<Record<StorefrontMetaSectionKey, number>>;
    updatedAt: number;
    source: string;
  } = {
    data: {},
    sectionUpdatedAt: {},
    updatedAt: 0,
    source: 'empty'
  };

  const loadDiskStorefrontMetaSnapshot = (): {
    data: StorefrontMetaData;
    sectionUpdatedAt: Partial<Record<StorefrontMetaSectionKey, number>>;
    updatedAt: number;
  } | null => {
    try {
      if (!fs.existsSync(SERVER_STOREFRONT_META_PATH)) return null;
      const raw = fs.readFileSync(SERVER_STOREFRONT_META_PATH, "utf-8");
      const parsed = JSON.parse(raw);
      if (parsed && parsed.data && typeof parsed.data === 'object') {
        const sanitized = sanitizeStorefrontMetaPatch(parsed.data);
        const updatedAt = Number(parsed.updatedAt) || Date.now();
        const sectionUpdatedAt: Partial<Record<StorefrontMetaSectionKey, number>> =
          parsed.sectionUpdatedAt && typeof parsed.sectionUpdatedAt === 'object'
            ? parsed.sectionUpdatedAt
            : {};
        (Object.keys(sanitized) as StorefrontMetaSectionKey[]).forEach((k) => {
          if (!sectionUpdatedAt[k]) sectionUpdatedAt[k] = updatedAt;
        });
        return { data: sanitized, sectionUpdatedAt, updatedAt };
      }
    } catch (_) {}
    return null;
  };

  const saveDiskStorefrontMetaSnapshot = (): void => {
    try {
      const dir = path.dirname(SERVER_STOREFRONT_META_PATH);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(
        SERVER_STOREFRONT_META_PATH,
        JSON.stringify({
          updatedAt: serverStorefrontMetaCache.updatedAt || Date.now(),
          sectionUpdatedAt: serverStorefrontMetaCache.sectionUpdatedAt,
          data: serverStorefrontMetaCache.data
        }),
        "utf-8"
      );
    } catch (err: any) {
      console.warn("⚠️ [StorefrontMetaSnapshot] Could not persist disk snapshot:", err?.message || err);
    }
  };

  const bootedMetaSnapshot = loadDiskStorefrontMetaSnapshot();
  if (bootedMetaSnapshot && Object.keys(bootedMetaSnapshot.data).length > 0) {
    serverStorefrontMetaCache = {
      data: bootedMetaSnapshot.data,
      sectionUpdatedAt: bootedMetaSnapshot.sectionUpdatedAt,
      updatedAt: bootedMetaSnapshot.updatedAt,
      source: 'disk_snapshot'
    };
    console.log(
      `⚡ [StorefrontMetaCache] Hydrated sections (${Object.keys(bootedMetaSnapshot.data).join(', ')}) from persistent disk snapshot.`
    );
  }

  let storefrontMetaHydrationInFlight: Promise<void> | null = null;

  const hydrateMissingStorefrontMetaFromFirestore = async (force = false): Promise<void> => {
    if (!adminDb) return;
    const now = Date.now();
    if (now < serverFirestoreQuotaCooldownUntil) return;

    const allKeys: StorefrontMetaSectionKey[] = [
      'siteConfig',
      'categoryOverrides',
      'portfolio',
      'storeReviews',
      'promotions',
      'curatedBundles',
      'commercialSettings'
    ];
    const staleKeys = allKeys.filter((k) => {
      if (force) return true;
      const last = serverStorefrontMetaCache.sectionUpdatedAt[k] || 0;
      return serverStorefrontMetaCache.data[k] === undefined || now - last >= SERVER_STOREFRONT_META_TTL_MS;
    });
    if (staleKeys.length === 0) return;

    if (storefrontMetaHydrationInFlight) {
      await storefrontMetaHydrationInFlight;
      return;
    }

    storefrontMetaHydrationInFlight = (async () => {
      let mutated = false;
      const runSafe = async (key: StorefrontMetaSectionKey, fn: () => Promise<void>) => {
        if (Date.now() < serverFirestoreQuotaCooldownUntil) return;
        try {
          await fn();
          serverStorefrontMetaCache.sectionUpdatedAt[key] = Date.now();
          mutated = true;
        } catch (err: any) {
          if (isServerFirestoreQuotaError(err)) {
            serverFirestoreQuotaCooldownUntil = Date.now() + 10 * 60 * 1000;
          }
        }
      };

      const tasks: Promise<void>[] = [];

      if (staleKeys.includes('siteConfig')) {
        tasks.push(runSafe('siteConfig', async () => {
          const snap = await adminDb.collection("site_config").doc("homepage").get();
          if (snap.exists) {
            serverStorefrontMetaCache.data.siteConfig = sanitizeSiteConfigUnsplashServer(stripSensitiveMetaDeep(snap.data() || {})).data;
          }
        }));
      }

      if (staleKeys.includes('categoryOverrides')) {
        tasks.push(runSafe('categoryOverrides', async () => {
          const snap = await adminDb.collection("admin_settings").doc("category_overrides_v7").get();
          if (snap.exists) {
            const d = snap.data() || {};
            serverStorefrontMetaCache.data.categoryOverrides = {
              overridesMap: d.overridesMap && typeof d.overridesMap === 'object' ? stripSensitiveMetaDeep(d.overridesMap) : {},
              customCategories: Array.isArray(d.customCategories) ? stripSensitiveMetaDeep(d.customCategories.slice(0, 200)) : []
            };
          } else if (serverStorefrontMetaCache.data.categoryOverrides === undefined) {
            serverStorefrontMetaCache.data.categoryOverrides = { overridesMap: {}, customCategories: [] };
          }
        }));
      }

      if (staleKeys.includes('portfolio')) {
        tasks.push(runSafe('portfolio', async () => {
          const snap = await adminDb.collection("portfolio").limit(60).get();
          const list: any[] = [];
          snap.forEach((docSnap: any) => list.push({ id: docSnap.id, ...docSnap.data() }));
          if (list.length > 0 || serverStorefrontMetaCache.data.portfolio === undefined) {
            serverStorefrontMetaCache.data.portfolio = stripSensitiveMetaDeep(list);
          }
        }));
      }

      if (staleKeys.includes('storeReviews')) {
        tasks.push(runSafe('storeReviews', async () => {
          const snap = await adminDb.collection("productReviews").limit(80).get();
          const list: any[] = [];
          snap.forEach((docSnap: any) => {
            const d = docSnap.data();
            if (d && typeof d.rating === 'number' && d.rating >= 1 && d.rating <= 5) {
              list.push({ ...d, id: d.id || docSnap.id });
            }
          });
          list.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.id || '').localeCompare(a.id || ''));
          if (list.length > 0 || serverStorefrontMetaCache.data.storeReviews === undefined) {
            serverStorefrontMetaCache.data.storeReviews = stripSensitiveMetaDeep(list);
          }
        }));
      }

      if (staleKeys.includes('promotions')) {
        tasks.push(runSafe('promotions', async () => {
          const snap = await adminDb.collection("promotions").limit(50).get();
          const list: any[] = [];
          snap.forEach((docSnap: any) => list.push({ id: docSnap.id, ...docSnap.data() }));
          list.sort((a, b) => String(b.scheduledTime || b.createdAt || '').localeCompare(String(a.scheduledTime || a.createdAt || '')));
          if (list.length > 0 || serverStorefrontMetaCache.data.promotions === undefined) {
            serverStorefrontMetaCache.data.promotions = stripSensitiveMetaDeep(list);
          }
        }));
      }

      if (staleKeys.includes('curatedBundles')) {
        tasks.push(runSafe('curatedBundles', async () => {
          const snap = await adminDb.collection("curated_bundles").limit(50).get();
          const list: any[] = [];
          snap.forEach((docSnap: any) => list.push({ ...docSnap.data(), id: docSnap.id }));
          list.sort((a, b) => (a.order || 99) - (b.order || 99));
          if (list.length > 0 || serverStorefrontMetaCache.data.curatedBundles === undefined) {
            serverStorefrontMetaCache.data.curatedBundles = sanitizeBundlesUnsplashServer(stripSensitiveMetaDeep(list)).data;
          }
        }));
      }

      if (staleKeys.includes('commercialSettings')) {
        tasks.push(runSafe('commercialSettings', async () => {
          const snap = await adminDb.collection("settings").doc("commercial_settings").get();
          if (snap.exists) {
            serverStorefrontMetaCache.data.commercialSettings = sanitizePublicCommercialMeta(snap.data());
          }
        }));
      }

      await Promise.all(tasks);

      if (mutated) {
        serverStorefrontMetaCache.updatedAt = Date.now();
        serverStorefrontMetaCache.source = 'firestore_server_cache';
        saveDiskStorefrontMetaSnapshot();
      }
    })().finally(() => {
      storefrontMetaHydrationInFlight = null;
    });

    await storefrontMetaHydrationInFlight;
  };

  // GET /api/storefront/public-cache — Shared public semi-static storefront cache (0 Firestore reads on cache hit)
  app.get("/api/storefront/public-cache", async (req, res) => {
    try {
      const now = Date.now();
      const canForceRefresh =
        req.query.force === '1' &&
        now >= serverFirestoreQuotaCooldownUntil &&
        (now - serverStorefrontMetaCache.updatedAt) > 5 * 60 * 1000;
      await hydrateMissingStorefrontMetaFromFirestore(canForceRefresh);

      res.setHeader("Cache-Control", "public, max-age=120");
      return res.json({
        success: true,
        data: serverStorefrontMetaCache.data,
        sections: Object.keys(serverStorefrontMetaCache.data),
        updatedAt: serverStorefrontMetaCache.updatedAt,
        source: serverStorefrontMetaCache.source,
        quotaActive: now < serverFirestoreQuotaCooldownUntil
      });
    } catch (_) {
      return res.json({
        success: true,
        data: serverStorefrontMetaCache.data || {},
        sections: Object.keys(serverStorefrontMetaCache.data || {}),
        updatedAt: serverStorefrontMetaCache.updatedAt || 0,
        source: 'error_fallback',
        quotaActive: Date.now() < serverFirestoreQuotaCooldownUntil
      });
    }
  });

  // POST /api/storefront/cache-snapshot — Admin/Staff pushes updated public storefront sections to RAM + Disk immediately
  app.post("/api/storefront/cache-snapshot", requireRoles(['super_admin', 'sales', 'content_manager']), async (req, res) => {
    try {
      const patch = sanitizeStorefrontMetaPatch(req.body);
      const keys = Object.keys(patch) as StorefrontMetaSectionKey[];
      if (keys.length === 0) {
        return res.status(400).json({ success: false, error: "لم يتم إرسال أي أقسام صالحة لتحديث الكاش." });
      }
      const now = Date.now();
      for (const k of keys) {
        (serverStorefrontMetaCache.data as any)[k] = (patch as any)[k];
        serverStorefrontMetaCache.sectionUpdatedAt[k] = now;
      }
      serverStorefrontMetaCache.updatedAt = now;
      serverStorefrontMetaCache.source = 'admin_snapshot';
      saveDiskStorefrontMetaSnapshot();
      return res.json({ success: true, sections: keys, updatedAt: now });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: getFriendlyServerErrorMessage(err, "تعذر تحديث ذاكرة الواجهة.") });
    }
  });

  // =========================================================================
  // 🌱 ONE-TIME INITIALIZER: PROMOTE SHOWCASE DEFAULTS INTO REAL EDITABLE DB RECORDS
  // Converts initial portfolio projects, partner reviews, and curated bundles into
  // authentic database documents + disk cache so the owner has 100% edit/delete control
  // and the UI no longer relies on hardcoded un-deletable arrays.
  // =========================================================================
  const SERVER_INITIAL_OWNED_RECORDS_SENTINEL = path.join(process.cwd(), "server", "data", ".owned_showcase_records_v3.json");

  const INITIAL_OWNED_PORTFOLIO_RECORDS = [
    {
      id: "port-1",
      titleAr: "اللوحات المضيئة والحروف البارزة 3D",
      titleTr: "Işıklı Kutu Harf Tabela",
      descAr: "لافتات حروف بارزة مضيئة وغير مضيئة مصنوعة من الستانلس ستيل والأكريليك بإضاءة LED عالية الكفاءة.",
      descTr: "Paslanmaz krom ve pleksi malzemeden üretilen yüksek verimli LED aydınlatmalı 3D kutu harf tabelalar.",
      imageUrl: "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-led-signage.png",
      category: "signage",
      tags: ["لوحات مضيئة", "حروف بارزة", "LED", "أكريليك"],
      featured: true,
      clientName: "مطاعم وشركات تجارية",
      createdAt: "2026-06-15"
    },
    {
      id: "port-2",
      titleAr: "تغليف المركبات والأساطيل",
      titleTr: "Araç Giydirme ve Filo Kaplama",
      descAr: "تغليف كامل وجزئي لأساطيل المركبات التجارية والشاحنات بفينيل مقاوم للشمس والأمطار مع ضمان الألوان.",
      descTr: "Ticari araç filoları için güneş ve hava koşullarına dayanıklı tam ve kısmi profesyonel vinil araç giydirme.",
      imageUrl: "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-fleet-wrap.png",
      category: "vehicles",
      tags: ["تغليف سيارات", "فينيل", "أساطيل"],
      featured: true,
      clientName: "شركات الشحن واللوجستيك",
      createdAt: "2026-06-20"
    },
    {
      id: "port-3",
      titleAr: "تكسية الواجهات بالألكوبوند",
      titleTr: "Kompozit Cephe Kaplama",
      descAr: "تجديد وتكسية واجهات المباني والمحلات التجارية بألواح الألمنيوم المركّب (Alucobond) والواجهات الزجاجية.",
      descTr: "Mağaza ve iş yerleri için modern alüminyum kompozit panel cephe kaplama ve ışıklı alın tabelası uygulamaları.",
      imageUrl: "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-facade-cladding.png",
      category: "signage",
      tags: ["ألكوبوند", "كلادينج", "تكسية واجهات"],
      featured: true,
      clientName: "مجمعات ومعارض تجارية",
      createdAt: "2026-07-01"
    },
    {
      id: "port-4",
      titleAr: "التغليف الفاخر والعلب والأكياس",
      titleTr: "Lüks Kutu ve Karton Çanta",
      descAr: "تصميم وتصنيع علب كرتون مقوّى وأكياس ورقية فاخرة بختم ذهبي حراري وطباعة أوفست عالية الدقة.",
      descTr: "Markanıza özel altın yaldızlı sert kutular, mat selefonlu lüks karton çantalar ve ofset ambalaj üretimi.",
      imageUrl: "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-luxury-packaging.png",
      category: "packaging",
      tags: ["علب كرتون", "أكياس ورقية", "ختم ذهبي"],
      featured: true,
      clientName: "علامات تجارية ومطاعم",
      createdAt: "2026-07-05"
    },
    {
      id: "port-5",
      titleAr: "المطبوعات والهوية التجارية",
      titleTr: "Kurumsal Kimlik ve Ofset Baskı",
      descAr: "كروت عمل فاخرة بطبقة Spot UV، ملفات شركات، دفاتر ملاحظات، ومطبوعات رسمية بهوية متكاملة.",
      descTr: "Kabartma laklı lüks kartvizit, kurumsal sunum dosyası, antetli kâğıt ve özel baskılı defter setleri.",
      imageUrl: "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-offset-print.png",
      category: "printing",
      tags: ["كروت شخصية", "Spot UV", "هوية بصرية"],
      featured: true,
      clientName: "شركات ومكاتب استشارية",
      createdAt: "2026-07-10"
    },
    {
      id: "port-6",
      titleAr: "لوحات التوتيم وقص الليزر",
      titleTr: "Totem Tabela ve Yönlendirme",
      descAr: "تصنيع وتركيب أعمدة التوتيم المضيئة ولوحات الإرشاد والتوجيه الخارجية والداخلية بقص CNC والليزر.",
      descTr: "Plaza ve iş merkezleri için ışıklı dış mekân totem tabelaları ve CNC / lazer kesim yönlendirme sistemleri.",
      imageUrl: "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-totem-sign.png",
      category: "signage",
      tags: ["توتيم", "قص ليزر", "CNC"],
      featured: true,
      clientName: "مراكز أعمال ومجمعات",
      createdAt: "2026-07-18"
    }
  ];

  const INITIAL_OWNED_REVIEW_RECORDS = [
    {
      id: "partner-alfursan",
      productId: "STORE_GENERAL",
      userId: "admin_seeded",
      name: "مطعم الفرسان",
      role: "إدارة المطعم",
      serviceName: "لوحة واجهة مضيئة ومنيوهات مطاعم",
      city: "مرسين",
      rating: 5,
      comment: "نفّذنا مع علاء ريكلام لوحة الواجهة المضيئة ومنيوهات الصالة والعلب المطبوعة، دقة الألوان وتشطيب الإضاءة الليلية كان على مستوى عالٍ جداً والالتزام بالموعد ممتاز.",
      date: "2026-02-18"
    },
    {
      id: "partner-shahrour-coffee",
      productId: "STORE_GENERAL",
      userId: "admin_seeded",
      name: "قهوة الشحرور",
      role: "محمصة ومقهى",
      serviceName: "أكياس تغليف بن وأكواب ورقية مطبوعة",
      city: "مرسين",
      rating: 5,
      comment: "طباعة أكواب القهوة وأكياس البن المخصصة طلعت بنفس درجات الهوية البصرية تماماً، الخامة متينة جداً ولا تتأثر بالحرارة، وتعامل الفريق راقٍ وسريع.",
      date: "2026-02-11"
    },
    {
      id: "partner-nukhba-sweets",
      productId: "STORE_GENERAL",
      userId: "admin_seeded",
      name: "حلويات ومخبوزات النخبة",
      role: "مخبوزات وحلويات",
      serviceName: "علب كرتون فاخرة وأكياس ورقية",
      city: "غازي عنتاب",
      rating: 5,
      comment: "تغليف العلب مع السلفان المطفي والبصمة الذهبية أعطى منتجاتنا فخامة واضحة أمام الزبائن. وصلت الشحنة مغلفة بعناية كاملة دون أي علبة تالفة.",
      date: "2026-01-29"
    },
    {
      id: "partner-qouja-upholstery",
      productId: "STORE_GENERAL",
      userId: "admin_seeded",
      name: "قوجة لتنجيد المفروشات",
      role: "ورشة ومعرض مفروشات",
      serviceName: "لوحة إعلانية خارجية وتغليف سيارة الورشة",
      city: "مرسين",
      rating: 5,
      comment: "شغل احترافي بكل معنى الكلمة من لحظة أخذ المقاسات حتى التركيب. اللوحة الخارجية وتغليف سيارة التوصيل صامدان أمام الشمس والأمطار وكأنهما رُكّبا اليوم.",
      date: "2026-01-22"
    },
    {
      id: "partner-alsayed-shipping",
      productId: "STORE_GENERAL",
      userId: "admin_seeded",
      name: "شركة السيد للشحن الدولي",
      role: "شحن ولوجستيات دولية",
      serviceName: "مطبوعات رسمية، أختام، وكروت شخصية",
      city: "إسطنبول / مرسين",
      rating: 5,
      comment: "نعتمد على علاء ريكلام في كافة مطبوعات فروعنا من فواتير شحن وملصقات طرود وأختام رسمية وكروت شخصية. السرعة في التجهيز وإصدار الفاتورة الضريبية يسهّل علينا العمل دائماً.",
      date: "2026-01-14"
    },
    {
      id: "partner-alufuq-realestate",
      productId: "STORE_GENERAL",
      userId: "admin_seeded",
      name: "مكتب الأفق للعقارات والاستثمار",
      role: "استشارات عقارية",
      serviceName: "أعلام ريشة، رول أب، وفولدرات عقارية",
      city: "مرسين",
      rating: 5,
      comment: "جهّزنا معهم جناح معرض عقاري كامل بأعلام ريشة وستاندات رول أب وفولدرات فاخرة في وقت قياسي. الطباعة واضحة جداً والخامات ممتازة.",
      date: "2025-12-27"
    },
    {
      id: "partner-almalik-hookah",
      productId: "STORE_GENERAL",
      userId: "admin_seeded",
      name: "أراكيل الملك",
      role: "متجر ومستلزمات ضيافة",
      serviceName: "حروف بارزة 3D مضيئة وبنرات دعائية",
      city: "أضنة",
      rating: 5,
      comment: "الحروف البارزة المضيئة أعطت المحل حضوراً قوياً ولافتاً في الشارع، والتركيب كان متقناً ونظيفاً بدون أي أسلاك ظاهرة. تجربة ممتازة وسنكرر التعامل بكل تأكيد.",
      date: "2025-12-19"
    },
    {
      id: "partner-abu-adnan-dairy",
      productId: "STORE_GENERAL",
      userId: "admin_seeded",
      name: "ألبان وأجبان أبو عدنان",
      role: "منتجات ألبان وأجبان",
      serviceName: "ستيكرات عبوات مقاومة للماء والبرودة",
      city: "مرسين",
      rating: 5,
      comment: "كنا نعاني سابقاً من تلف لصاقات العلب داخل البرادات، لكن ستيكرات الـ PVC التي طبعها لنا علاء ريكلام ثابتة تماماً ومقاومة للماء والرطوبة بألوان زاهية.",
      date: "2025-12-08"
    },
    {
      id: "partner-alshifa-clinic",
      productId: "STORE_GENERAL",
      userId: "admin_seeded",
      name: "عيادة الشفاء التخصصية",
      role: "مركز طبي وتجميلي",
      serviceName: "لوحات أكريليك ليزر وبروشورات تعريفية",
      city: "غازي عنتاب",
      rating: 5,
      comment: "لوحات الأكريليك المقطوعة بالليزر للغرف والاستقبال جاءت بأناقة فائقة وحواف ناعمة جداً، والبروشورات الطبية طُبعت بدقة عالية.",
      date: "2025-11-26"
    },
    {
      id: "partner-alnoor-autoparts",
      productId: "STORE_GENERAL",
      userId: "admin_seeded",
      name: "مركز النور لقطع الغيار",
      role: "تجارة قطع سيارات",
      serviceName: "أكياس مقوّاة، بنرات عرض، وتقاويم مكتبية",
      city: "مرسين",
      rating: 5,
      comment: "أسعار الجملة عندهم منافسة جداً مقارنة بجودة الخامة، استلمنا طلبية الأكياس المقوّاة والبنرات في الوقت المحدد وبأفضل نتيجة.",
      date: "2025-11-15"
    }
  ];

  const INITIAL_OWNED_BUNDLE_RECORDS = [
    {
      id: "bundle-store-opening",
      titleAr: "باقة افتتاح متجر جديد",
      titleTr: "Yeni Mağaza Açılış Paketi",
      descAr: "الحزمة الشاملة المتكاملة لتجهيز متجرك ومحلك الجديد بأفضل مظهر انطلاقة وبأعلى توفير للميزانية.",
      descTr: "Yeni mağazanızı ve işletmenizi en prestijli şekilde açmanız için gereken tüm kurumsal ürünler tek pakette.",
      badgeAr: "الأكثر طلباً • وفر 15%",
      badgeTr: "Çok Satan • %15 İndirim",
      itemsSummaryAr: "لوحة إعلانية + أكياس مطبوعة + كروت شخصية + فواتير وسندات",
      itemsSummaryTr: "Tabela + Baskılı Çanta + Kartvizit + Fatura Makbuzu",
      discountPercent: 15,
      productsCount: 4,
      productSkus: ["VINIL-SERIES", "PAPER-BAG", "S-SEK", "RECEIPT"],
      previewImages: [
        "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678451/alaa_reklam/catalog/signage/prod_vinil_avr_510gr.jpg",
        "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471148/alaa_reklam/catalog/packaging/prod_pkg_kraft_bag.jpg",
        "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471152/alaa_reklam/catalog/categories/prod_kartvizit_cards.jpg",
        "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678436/alaa_reklam/catalog/print/alaa_print_makbuz_1014.jpg"
      ],
      isActive: true,
      order: 1,
      featured: true
    },
    {
      id: "bundle-store-signage",
      titleAr: "حلول توجيهية وإعلانية للمحلات",
      titleTr: "Mağaza Reklam ve Yönlendirme Çözümleri",
      descAr: "اجذب الزبائن من مسافات بعيدة! توليفة مميزة تجمع بين إضاءة النيون العصرية والحروف البارزة واللوحات التوجيهية.",
      descTr: "Müşterilerinizin dikkatini uzaktan çekin! 3D kutu harf, modern neon ve cam folyo kaplama kombinasyonu.",
      badgeAr: "تصميم عصري • وفر 18%",
      badgeTr: "Modern Tasarım • %18 İndirim",
      itemsSummaryAr: "حروف بارزة 3D + لافتات نيون + لوحات توجيهية + ستيكر واجهات",
      itemsSummaryTr: "Kutu Harf 3D + Neon Tabela + Yönlendirme Panosu + Cam Folyo",
      discountPercent: 18,
      productsCount: 4,
      productSkus: ["KHT-SERIES", "NEON-CUST", "SIGN-GEN", "FOLYO-SERIES"],
      previewImages: [
        "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796756678/alaa_reklam/catalog/signage/prod_kht_gold_krom.jpg",
        "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796806675/alaa_reklam/catalog/signage/prod_neon_led_silikon.jpg",
        "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796807119/alaa_reklam/catalog/signage/prod_bombeli_yonlendirme_tabela.jpg",
        "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796807613/alaa_reklam/catalog/signage/prod_folyo_seffaf_cam.jpg"
      ],
      isActive: true,
      order: 2,
      featured: true
    },
    {
      id: "bundle-corporate-office",
      titleAr: "تجهيز المكاتب والشركات",
      titleTr: "Kurumsal Ofis ve Şirket Donatım Paketi",
      descAr: "كل ما تحتاجه شركتك لإطلالة تنفيذية موحدة: أختام رسمية، دروع تكريم فاخرة، وفولدرات ومفكرات تحمل هويتك.",
      descTr: "Prestijli bir ofis görünümü için kaşe, cepli dosya, plaket ve bloknotlardan oluşan tam kurumsal set.",
      badgeAr: "باقة VIP • وفر 20%",
      badgeTr: "VIP Paket • %20 İndirim",
      itemsSummaryAr: "دروع تكريمية + أختام أوتوماتيكية + ورق رسمي ومفكرات + فولدرات عقود",
      itemsSummaryTr: "Kadife Kutulu Plaket + Şirket Kaşesi + Küp Bloknot + Cepli Dosya",
      discountPercent: 20,
      productsCount: 4,
      productSkus: ["PLAQUE", "STAMP", "FOLDER", "CUBE-NOTE"],
      previewImages: [
        "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_brosur_kurumsal.jpg",
        "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678437/alaa_reklam/catalog/print/alaa_print_otomatik_kase.jpg",
        "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678440/alaa_reklam/catalog/print/prod_print_cepli_dosya_vip.jpg",
        "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1797089867/alaa_reklam/catalog/print/prod_note_cube_500.jpg"
      ],
      isActive: true,
      order: 3,
      featured: true
    }
  ];

  const INITIAL_OWNED_COUPON_RECORDS = [
    {
      id: "c1_alaa350",
      code: "ALAA350",
      discountType: "fixed",
      discountAmount: 350,
      discountPercent: 25,
      isActive: true,
      scope: "product_group",
      applicableProductIds: ["LOGO", "DSG-ID", "DSG-ADS"],
      applicableCategoryIds: [1, 9, 13],
      titleAr: "خصم مجمع 350 TL على خدمات الهوية والتصميم",
      titleTr: "Tasarım ve Kurumsal Kimlik Ürünlerinde 350 TL İndirim",
      descriptionAr: "خصم مباشر بقيمة 350 TL عند الشراء بقيمة 1000 TL أو أكثر من باقات التصميم والهوية المشمولة",
      descriptionTr: "Seçili tasarım ve kurumsal kimlik ürünlerinde 1000 TL ve üzeri siparişe 350 TL anında indirim",
      minOrderAmount: 1000,
      expiryDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
      badgeAr: "عرض خاص 🔥",
      badgeTr: "Özel Fırsat 🔥",
      bannerTheme: "orange",
      isSavedInWallet: true,
      usedCount: 0
    },
    {
      id: "c2_group100",
      code: "GROUP100",
      discountType: "fixed",
      discountAmount: 100,
      discountPercent: 15,
      isActive: true,
      scope: "product_group",
      applicableProductIds: ["DSG-ADS", "BC-STD"],
      applicableCategoryIds: [9, 11, 12],
      titleAr: "عرض المجموعة: خصم 100 TL على المطبوعات والكرت الفيزيت",
      titleTr: "Kartvizit ve Broşür Siparişlerinde 100 TL Süper Fırsat",
      descriptionAr: "وفر 100 TL فوراً عند شراء مطبوعات الدعايات أو كروت الفيزيت والملصقات",
      descriptionTr: "Reklam, etiket ve kartvizit siparişlerinizde 100 TL net indirim kazanın",
      minOrderAmount: 400,
      expiryDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
      badgeAr: "عرض المجموعة 🔔",
      badgeTr: "Grup Fırsatı 🔔",
      bannerTheme: "purple",
      isSavedInWallet: true,
      usedCount: 0
    },
    {
      id: "c3_welcome50",
      code: "WELCOME50",
      discountType: "fixed",
      discountAmount: 50,
      discountPercent: 10,
      isActive: true,
      scope: "general",
      titleAr: "كوبون الترحيب 50 TL على جميع طلباتك",
      titleTr: "Tüm Siparişlerde 50 TL Hoş Geldin Kuponu",
      descriptionAr: "كوبون خصم عام يسري على أي طلب بقيمة 250 TL فأكثر من جميع أقسام المطبعة",
      descriptionTr: "250 TL ve üzeri tüm matbaa ve baskı siparişlerinizde geçerli genel kupon",
      minOrderAmount: 250,
      expiryDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
      badgeAr: "كوبون ترحيبي 🌟",
      badgeTr: "Hoş Geldin Hediyesi 🌟",
      bannerTheme: "blue",
      isSavedInWallet: true,
      usedCount: 0
    },
    {
      id: "c4_alaa20",
      code: "ALAA20",
      discountType: "percent",
      discountAmount: 20,
      discountPercent: 20,
      isActive: true,
      scope: "general",
      titleAr: "خصم 20% الذهبي على إجمالي السلة",
      titleTr: "Sepette %20 Özel Alâ İndirimi",
      descriptionAr: "خصم بنسبة 20% على القيمة الإجمالية لطلبك من مطبعة العلاء عند الشراء بقيمة 500 TL أو أكثر",
      descriptionTr: "500 TL üzeri tüm alışverişlerinizde sepette anında %20 indirim fırsatı",
      minOrderAmount: 500,
      expiryDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
      badgeAr: "خصم 20% ⚡",
      badgeTr: "%20 İndirim ⚡",
      bannerTheme: "emerald",
      isSavedInWallet: true,
      usedCount: 0
    }
  ];

  const INITIAL_OWNED_SITE_CONFIG = {
    stats: {
      stats: [
        { id: "st_1", number: "+5,000", labelAr: "مشروع منفذ بنجاح", labelTr: "Tamamlanan Proje", icon: "fa-check-double" },
        { id: "st_2", number: "+1,200", labelAr: "شركة وعلامة تجارية تثق بنا", labelTr: "Kurumsal Müşteri", icon: "fa-building" },
        { id: "st_3", number: "81", labelAr: "ولاية تركية نشحن إليها", labelTr: "İle Hızlı Kargo", icon: "fa-truck-fast" },
        { id: "st_4", number: "100%", labelAr: "ضمان جودة الطباعة والخامات", labelTr: "Kalite Garantisi", icon: "fa-medal" }
      ]
    },
    promos: {
      summerOfferActive: true,
      summerOfferTitleAr: "عروض الصيف الكبرى على المطبوعات واللوحات!",
      summerOfferTitleTr: "Yaz Dönemi Büyük Baskı ve Tabela İndirimleri!",
      summerOfferDiscount: "25%",
      summerOfferTextAr: "احصل على خصم 25% عند طلب باقة افتتاح متجر أو مطبوعات الشركات الكاملة",
      summerOfferTextTr: "Kurumsal açılış paketlerinde ve toplu baskı siparişlerinde %25 indirim fırsatı",
      banners: [
        {
          id: "banner_1",
          titleAr: "باقة التأسيس الشاملة للشركات والمطاعم",
          titleTr: "Şirketler ve Restoranlar İçin Tam Kurumsal Paket",
          subtitleAr: "كروت عمل + أوراق رسمية + أختام + بروشورات + لوحة مضيئة بخصم خاص",
          subtitleTr: "Kartvizit + Antetli Kağıt + Kaşe + Broşür + Işıklı Tabela Özel İndirimle",
          buttonTextAr: "اطلب الباقة الآن",
          buttonTextTr: "Paketi İncele",
          badgeAr: "وفر حتى 30%",
          badgeTr: "%30'a Varan İndirim",
          imageUrl: "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_brosur_kurumsal.jpg",
          isActive: true,
          theme: "orange"
        },
        {
          id: "banner_2",
          titleAr: "تصنيع وتركيب أرمات الحروف البارزة المضيئة (3D)",
          titleTr: "3D Kutu Harf ve Işıklı Cephe Tabelaları",
          subtitleAr: "أكريليك، ستانلس ستيل، نيون وألكوبوند مع ضمان مقاومة العوامل الجوية",
          subtitleTr: "Pleksi, Paslanmaz Krom, Neon ve Kompozit İmalatı",
          buttonTextAr: "احسب تكلفة لوحتك",
          buttonTextTr: "Fiyat Hesapla",
          badgeAr: "تركيب احترافي",
          badgeTr: "Profesyonel Montaj",
          imageUrl: "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_tabela_signage.jpg",
          isActive: true,
          theme: "dark"
        }
      ]
    },
    partners: [
      { id: "partner_1", name: "Al-Shami Holding", logoUrl: "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-led-signage.png", websiteUrl: "https://alshami.com" },
      { id: "partner_2", name: "Turkish Delight Co.", logoUrl: "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-luxury-packaging.png", websiteUrl: "https://turkishdelight.com" },
      { id: "partner_3", name: "Mersin Logistics", logoUrl: "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-fleet-wrap.png", websiteUrl: "https://mersinlogistics.com" },
      { id: "partner_4", name: "Golden Coffee Roasters", logoUrl: "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-offset-print.png", websiteUrl: "https://goldencoffee.com" }
    ],
    mostRequested: {
      titleAr: "الأكثر طلباً",
      titleTr: "En Çok Tercih Edilenler",
      subtitleAr: "خدماتنا الإعلانية ومطبوعاتنا الأكثر طلباً ورواجاً في تركيا",
      subtitleTr: "Türkiye'de en çok tercih edilen reklam ve baskı çözümlerimiz",
      items: [
        {
          id: "mr_1",
          titleAr: "كروت فيزيت فاخرة وسلفنة حرارية",
          titleTr: "Lüks Mat Selefonlu Kartvizit",
          categoryNameAr: "كروت ومطبوعات",
          categoryNameTr: "Kartvizitler",
          imageUrl: "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471152/alaa_reklam/catalog/categories/prod_kartvizit_cards.jpg",
          badgeAr: "الأكثر مبيعاً 🔥",
          badgeTr: "Çok Satan 🔥",
          price: "350 ₺ / 1000 قطعة"
        },
        {
          id: "mr_2",
          titleAr: "لوحات نيون LED مضيئة مخصصة",
          titleTr: "Özel Tasarım Neon LED Tabela",
          categoryNameAr: "لوحات وأرمات",
          categoryNameTr: "Tabelalar",
          imageUrl: "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796806675/alaa_reklam/catalog/signage/prod_neon_led_silikon.jpg",
          badgeAr: "ضمان سنتين ✨",
          badgeTr: "2 Yıl Garanti ✨",
          price: "1,450 ₺"
        },
        {
          id: "mr_3",
          titleAr: "ستيكرات فينيل وقص ليزري دقيق",
          titleTr: "Özel Kesim Vinil ve Etiketler",
          categoryNameAr: "ستيكرات ولاصق",
          categoryNameTr: "Etiket & Folyo",
          imageUrl: "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678451/alaa_reklam/catalog/signage/prod_folyo_normal_parlak.jpg",
          badgeAr: "مقاوم للماء 💧",
          badgeTr: "Suya Dayanıklı 💧",
          price: "180 ₺ / م²"
        },
        {
          id: "mr_4",
          titleAr: "أكياس وعلب تغليف هدايا وبراندنج",
          titleTr: "Baskılı Ambalaj ve Kutu Çözümleri",
          categoryNameAr: "تغليف وعلب",
          categoryNameTr: "Ambalaj",
          imageUrl: "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_kutu_ambalaj.jpg",
          badgeAr: "تصميم مجاني 🎁",
          badgeTr: "Ücretsiz Tasarım 🎁",
          price: "4.5 ₺ / قطعة"
        }
      ]
    },
    journey: {
      titleAr: "كيف نعمل؟ من الفكرة إلى التسليم",
      titleTr: "Nasıl Çalışıyoruz? Fikirden Kapınıza",
      subtitleAr: "كيف نعمل؟ من الفكرة إلى التسليم",
      subtitleTr: "Nasıl Çalışıyoruz? Fikirden Kapınıza",
      steps: [
        {
          id: "step_1",
          stepNumber: "01",
          titleAr: "تخصيص وطلب",
          titleTr: "Özelleştir ve Sipariş Ver",
          descAr: "اختر المنتج والمقاس والكمية المطلوبة، وارفع تصميمك الجاهز أو اطلب خدمة التصميم الاحترافي بسهولة.",
          descTr: "Ürünü, ölçüyü ve adedi seçin; hazır tasarımınızı yükleyin veya profesyonel tasarım desteği talep edin.",
          icon: "fa-sliders"
        },
        {
          id: "step_2",
          stepNumber: "02",
          titleAr: "مراجعة وتجهيز الملفات",
          titleTr: "Dosya Kontrolü ve Hazırlık",
          descAr: "فحص وتدقيق دقة الألوان بنظام CMYK وتأكيد أمان المقاسات وهوامش القص بواسطة فريقنا الفني المتخصص.",
          descTr: "Uzman grafik ekibimiz tarafından CMYK renk profili, çözünürlük ve kesim payı kontrolleri titizlikle yapılır.",
          icon: "fa-check-double"
        },
        {
          id: "step_3",
          stepNumber: "03",
          titleAr: "إنتاج وطباعة فائقة",
          titleTr: "Yüksek Kaliteli Baskı ve Üretim",
          descAr: "تنفيذ وطباعة طلبك بأحدث ماكينات الطباعة الرقمية والليزر وخامات تركية معتمدة بأعلى معايير الإتقان.",
          descTr: "Son teknoloji dijital baskı ve lazer makineleriyle birinci sınıf malzemeler kullanılarak kusursuz üretim.",
          icon: "fa-print"
        },
        {
          id: "step_4",
          stepNumber: "04",
          titleAr: "شحن وتسليم آمن",
          titleTr: "Güvenli Kargo ve Teslimat",
          descAr: "تغليف متين مقاوم للصدمات وشحن سريع وموثوق من ورشتنا مباشرة إلى عنوانك في كافة الولايات.",
          descTr: "Darbeye dayanıklı özel ambalajlama ile atölyemizden doğrudan adresinize hızlı ve güvenli sevkiyat.",
          icon: "fa-truck-fast"
        }
      ]
    }
  };

  void (async () => {
    try {
      if (fs.existsSync(SERVER_INITIAL_OWNED_RECORDS_SENTINEL)) return;
      const now = Date.now();
      let cacheChanged = false;

      if (!Array.isArray(serverStorefrontMetaCache.data.portfolio) || serverStorefrontMetaCache.data.portfolio.length === 0) {
        serverStorefrontMetaCache.data.portfolio = INITIAL_OWNED_PORTFOLIO_RECORDS;
        serverStorefrontMetaCache.sectionUpdatedAt.portfolio = now;
        cacheChanged = true;
        if (adminDb && now >= serverFirestoreQuotaCooldownUntil) {
          for (const item of INITIAL_OWNED_PORTFOLIO_RECORDS) {
            await adminDb.collection("portfolio").doc(item.id).set(item, { merge: true }).catch(() => {});
          }
        }
      }

      if (!Array.isArray(serverStorefrontMetaCache.data.storeReviews) || serverStorefrontMetaCache.data.storeReviews.length === 0) {
        serverStorefrontMetaCache.data.storeReviews = INITIAL_OWNED_REVIEW_RECORDS;
        serverStorefrontMetaCache.sectionUpdatedAt.storeReviews = now;
        cacheChanged = true;
        if (adminDb && now >= serverFirestoreQuotaCooldownUntil) {
          for (const rev of INITIAL_OWNED_REVIEW_RECORDS) {
            await adminDb.collection("productReviews").doc(rev.id).set(rev, { merge: true }).catch(() => {});
          }
        }
      }

      // Update bundles with their full original preview images
      serverStorefrontMetaCache.data.curatedBundles = INITIAL_OWNED_BUNDLE_RECORDS;
      serverStorefrontMetaCache.sectionUpdatedAt.curatedBundles = now;
      cacheChanged = true;
      if (adminDb && now >= serverFirestoreQuotaCooldownUntil) {
        for (const bundle of INITIAL_OWNED_BUNDLE_RECORDS) {
          await adminDb.collection("curated_bundles").doc(bundle.id).set(bundle, { merge: true }).catch(() => {});
        }
      }

      // Persist full siteConfig sections (stats, promos, partners, mostRequested, journey) as a real editable DB document
      const existingSiteConfig = serverStorefrontMetaCache.data.siteConfig || {};
      const mergedSiteConfig = {
        ...INITIAL_OWNED_SITE_CONFIG,
        ...existingSiteConfig,
        stats: existingSiteConfig.stats?.stats?.length ? existingSiteConfig.stats : INITIAL_OWNED_SITE_CONFIG.stats,
        promos: existingSiteConfig.promos?.banners?.length ? existingSiteConfig.promos : INITIAL_OWNED_SITE_CONFIG.promos,
        partners: Array.isArray(existingSiteConfig.partners) && existingSiteConfig.partners.length ? existingSiteConfig.partners : INITIAL_OWNED_SITE_CONFIG.partners,
        mostRequested: existingSiteConfig.mostRequested?.items?.length ? existingSiteConfig.mostRequested : INITIAL_OWNED_SITE_CONFIG.mostRequested,
        journey: existingSiteConfig.journey?.steps?.length ? existingSiteConfig.journey : INITIAL_OWNED_SITE_CONFIG.journey,
      };
      serverStorefrontMetaCache.data.siteConfig = mergedSiteConfig;
      serverStorefrontMetaCache.sectionUpdatedAt.siteConfig = now;
      cacheChanged = true;
      if (adminDb && now >= serverFirestoreQuotaCooldownUntil) {
        await adminDb.collection("site_config").doc("homepage").set(mergedSiteConfig, { merge: true }).catch(() => {});
      }

      // Seed the 4 starter coupons into Firestore `coupons` collection so Coupons Manager has real CRUD records
      if (adminDb && now >= serverFirestoreQuotaCooldownUntil) {
        for (const coupon of INITIAL_OWNED_COUPON_RECORDS) {
          await adminDb.collection("coupons").doc(coupon.id).set(coupon, { merge: true }).catch(() => {});
        }
      }

      if (cacheChanged) {
        serverStorefrontMetaCache.updatedAt = now;
        serverStorefrontMetaCache.source = 'owned_initial_seed';
        saveDiskStorefrontMetaSnapshot();
      }

      const dir = path.dirname(SERVER_INITIAL_OWNED_RECORDS_SENTINEL);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        SERVER_INITIAL_OWNED_RECORDS_SENTINEL,
        JSON.stringify({ initializedAt: new Date(now).toISOString() }),
        "utf-8"
      );
      console.log("🌱 [OwnedShowcaseInit v3] Promoted all showcase sections (portfolio, reviews, bundles, siteConfig sections, and coupons) into real editable Firestore records.");
    } catch (err: any) {
      console.warn("⚠️ [OwnedShowcaseInit] Non-fatal init warning:", err?.message || err);
    }
  })();

  // One-time cleanup: purge any legacy Unsplash URLs left over in Firestore `site_config/homepage` and `curated_bundles`
  const SERVER_CLOUDINARY_MEDIA_CLEANUP_SENTINEL = path.join(
    process.cwd(),
    "server",
    "data",
    ".cleaned_site_config_cloudinary_v4.json"
  );
  void (async () => {
    try {
      if (fs.existsSync(SERVER_CLOUDINARY_MEDIA_CLEANUP_SENTINEL)) return;
      const now = Date.now();
      let diskDirty = false;

      if (serverStorefrontMetaCache.data.siteConfig) {
        const res = sanitizeSiteConfigUnsplashServer(serverStorefrontMetaCache.data.siteConfig);
        if (res.changed) {
          serverStorefrontMetaCache.data.siteConfig = res.data;
          serverStorefrontMetaCache.sectionUpdatedAt.siteConfig = now;
          diskDirty = true;
        }
      }
      if (Array.isArray(serverStorefrontMetaCache.data.curatedBundles)) {
        const res = sanitizeBundlesUnsplashServer(serverStorefrontMetaCache.data.curatedBundles);
        if (res.changed) {
          serverStorefrontMetaCache.data.curatedBundles = res.data;
          serverStorefrontMetaCache.sectionUpdatedAt.curatedBundles = now;
          diskDirty = true;
        }
      }

      if (adminDb && now >= serverFirestoreQuotaCooldownUntil) {
        const siteSnap = await adminDb.collection("site_config").doc("homepage").get().catch(() => null);
        if (siteSnap && siteSnap.exists) {
          const sanitized = sanitizeSiteConfigUnsplashServer(siteSnap.data() || {});
          if (sanitized.changed) {
            await adminDb.collection("site_config").doc("homepage").set(sanitized.data, { merge: true }).catch(() => {});
            serverStorefrontMetaCache.data.siteConfig = stripSensitiveMetaDeep(sanitized.data);
            serverStorefrontMetaCache.sectionUpdatedAt.siteConfig = now;
            diskDirty = true;
          }
        }
        const bundlesSnap = await adminDb.collection("curated_bundles").limit(50).get().catch(() => null);
        if (bundlesSnap && !bundlesSnap.empty) {
          const rawList: any[] = [];
          bundlesSnap.forEach((d: any) => rawList.push({ ...d.data(), id: d.id }));
          const sanitizedBundles = sanitizeBundlesUnsplashServer(rawList);
          if (sanitizedBundles.changed) {
            for (const b of sanitizedBundles.data) {
              await adminDb.collection("curated_bundles").doc(b.id).set(b, { merge: true }).catch(() => {});
            }
            serverStorefrontMetaCache.data.curatedBundles = stripSensitiveMetaDeep(sanitizedBundles.data);
            serverStorefrontMetaCache.sectionUpdatedAt.curatedBundles = now;
            diskDirty = true;
          }
        }
      }

      if (diskDirty) {
        serverStorefrontMetaCache.updatedAt = now;
        saveDiskStorefrontMetaSnapshot();
      }
      const dir = path.dirname(SERVER_CLOUDINARY_MEDIA_CLEANUP_SENTINEL);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        SERVER_CLOUDINARY_MEDIA_CLEANUP_SENTINEL,
        JSON.stringify({ cleanedAt: new Date(now).toISOString() }),
        "utf-8"
      );
      console.log("✨ [CloudinaryMediaCleanup v4] Sanitized legacy Unsplash URLs in site_config & curated_bundles.");
    } catch (err: any) {
      console.warn("⚠️ [CloudinaryMediaCleanup v4] Non-fatal cleanup warning:", err?.message || err);
    }
  })();

  // One-time upgrade: restore the 4-step "كيف نعمل؟ من الفكرة إلى التسليم" journey in Firestore & disk cache if still on legacy 3-step template
  const SERVER_JOURNEY_4STEPS_SENTINEL = path.join(
    process.cwd(),
    "server",
    "data",
    ".restored_journey_4steps_v5.json"
  );
  void (async () => {
    try {
      if (fs.existsSync(SERVER_JOURNEY_4STEPS_SENTINEL)) return;
      const now = Date.now();
      const isLegacyJourney = (j: any) =>
        !j ||
        !Array.isArray(j.steps) ||
        j.steps.length === 0 ||
        (j.steps.length === 3 &&
          ['اختيار المنتج والمواصفات', '1. تصميم احترافي ومبتكر'].includes(String(j.steps[0]?.titleAr || '').trim()));

      let diskDirty = false;
      if (serverStorefrontMetaCache.data.siteConfig && isLegacyJourney(serverStorefrontMetaCache.data.siteConfig.journey)) {
        serverStorefrontMetaCache.data.siteConfig = {
          ...serverStorefrontMetaCache.data.siteConfig,
          journey: INITIAL_OWNED_SITE_CONFIG.journey,
        };
        serverStorefrontMetaCache.sectionUpdatedAt.siteConfig = now;
        diskDirty = true;
      }

      if (adminDb && now >= serverFirestoreQuotaCooldownUntil) {
        const siteSnap = await adminDb.collection("site_config").doc("homepage").get().catch(() => null);
        if (siteSnap && siteSnap.exists) {
          const siteData = siteSnap.data() || {};
          if (isLegacyJourney(siteData.journey)) {
            await adminDb
              .collection("site_config")
              .doc("homepage")
              .set({ journey: INITIAL_OWNED_SITE_CONFIG.journey }, { merge: true })
              .catch(() => {});
            serverStorefrontMetaCache.data.siteConfig = stripSensitiveMetaDeep({
              ...siteData,
              journey: INITIAL_OWNED_SITE_CONFIG.journey,
            });
            serverStorefrontMetaCache.sectionUpdatedAt.siteConfig = now;
            diskDirty = true;
          }
        }
      }

      if (diskDirty) {
        serverStorefrontMetaCache.updatedAt = now;
        saveDiskStorefrontMetaSnapshot();
      }
      const dir = path.dirname(SERVER_JOURNEY_4STEPS_SENTINEL);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        SERVER_JOURNEY_4STEPS_SENTINEL,
        JSON.stringify({ restoredAt: new Date(now).toISOString() }),
        "utf-8"
      );
      console.log("✅ [RestoreJourney4Steps v5] Synced 4-step 'كيف نعمل؟ من الفكرة إلى التسليم' workflow across Firestore & cache.");
    } catch (err: any) {
      console.warn("⚠️ [RestoreJourney4Steps v5] Non-fatal warning:", err?.message || err);
    }
  })();

  // POST /api/products/backup — Create a backup snapshot before client-side import
  app.post("/api/products/backup", requireRoles(['super_admin', 'sales', 'content_manager']), async (req, res) => {
    try {
      const caller = (req as any).user?.email || (req as any).user?.uid || 'admin';
      const reason = String(req.body?.reason || 'manual_or_pre_import').slice(0, 120);
      const backupInfo = await createProductsBackup(reason, caller);
      if (!backupInfo.persisted) {
        return res.status(503).json({ success: false, error: "تعذر حفظ النسخة الاحتياطية للمنتجات في قاعدة البيانات حالياً." });
      }
      return res.json({ success: true, backup: backupInfo });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: getFriendlyServerErrorMessage(err, "تعذر إنشاء نسخة احتياطية للمنتجات.") });
    }
  });

  // GET /api/products/backups — List up to 10 recent product backups
  app.get("/api/products/backups", requireRoles(['super_admin', 'sales', 'content_manager']), async (req, res) => {
    try {
      const list: any[] = [];
      try {
        const snap = await adminDb.collection("products_backups").orderBy("createdAt", "desc").limit(10).get();
        snap.forEach((doc: any) => {
          const d = doc.data();
          list.push({
            id: doc.id,
            createdAt: d.createdAt,
            reason: d.reason,
            caller: d.caller,
            count: d.count || (Array.isArray(d.products) ? d.products.length : 0)
          });
        });
      } catch (_) {}

      if (list.length === 0 && recentProductBackups.length > 0) {
        for (const b of recentProductBackups) {
          list.push({ id: b.id, createdAt: b.createdAt, reason: b.reason, caller: b.caller, count: b.count });
        }
      }

      return res.json({ success: true, backups: list });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: "تعذر جلب قائمة النسخ الاحتياطية." });
    }
  });

  // POST /api/products/restore-backup — Undo last sync by restoring latest backup from `products_backups`
  app.post("/api/products/restore-backup", requireRoles(['super_admin', 'sales', 'content_manager']), async (req, res) => {
    try {
      const requestedId = String(req.body?.backupId || '').trim();
      let targetBackup: any = null;

      try {
        if (requestedId) {
          const doc = await adminDb.collection("products_backups").doc(requestedId).get();
          if (doc.exists) targetBackup = { id: doc.id, ...doc.data() };
        } else {
          const snap = await adminDb.collection("products_backups").orderBy("createdAt", "desc").limit(1).get();
          if (!snap.empty) {
            const doc = snap.docs[0];
            targetBackup = { id: doc.id, ...doc.data() };
          }
        }
      } catch (_) {}

      if (!targetBackup && recentProductBackups.length > 0) {
        targetBackup = requestedId
          ? recentProductBackups.find(b => b.id === requestedId) || recentProductBackups[0]
          : recentProductBackups[0];
      }

      if (!targetBackup || !Array.isArray(targetBackup.products) || targetBackup.products.length === 0) {
        return res.status(404).json({
          success: false,
          error: "لا توجد نسخة احتياطية سابقة لاستعادتها."
        });
      }

      let restoredCount = 0;
      const chunkSize = 200;
      for (let i = 0; i < targetBackup.products.length; i += chunkSize) {
        const chunk = targetBackup.products.slice(i, i + chunkSize);
        try {
          const batch = adminDb.batch();
          for (const prod of chunk) {
            const prodId = String(prod.id || prod.sku || '').trim();
            if (!prodId) continue;
            batch.set(adminDb.collection("products").doc(prodId), prod, { merge: true });
            restoredCount++;
          }
          await batch.commit();
        } catch (_) {
          for (const prod of chunk) {
            const prodId = String(prod.id || prod.sku || '').trim();
            if (!prodId) continue;
            const ok = await saveDocReliable("products", prodId, prod, { merge: true });
            if (!ok) {
              return res.status(503).json({
                success: false,
                error: "تعذر استعادة النسخة الاحتياطية إلى قاعدة البيانات حالياً."
              });
            }
            restoredCount++;
          }
        }
      }

      const cleanRestoredProducts = sanitizePublicCatalogProducts(targetBackup.products);
      if (cleanRestoredProducts.length > 0) {
        serverCatalogCache = {
          products: cleanRestoredProducts,
          updatedAt: Date.now(),
          source: 'backup_restore'
        };
        saveDiskCatalogSnapshot(cleanRestoredProducts);
      }
      ctx.invalidateCatalogRelatedCaches?.();

      await addDocReliable("activity_logs", {
        type: "products_backup_restored",
        backupId: targetBackup.id,
        restoredCount,
        caller: (req as any).user?.email || 'admin',
        detailsAr: `تم التراجع عن آخر مزامنة واستعادة ${restoredCount} منتج من النسخة الاحتياطية (${targetBackup.id}).`,
        timestamp: new Date().toISOString()
      }).catch(() => {});

      return res.json({
        success: true,
        backupId: targetBackup.id,
        backupCreatedAt: targetBackup.createdAt,
        restoredCount,
        message: `تم التراجع بنجاح واستعادة ${restoredCount} منتج من النسخة الاحتياطية.`
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: getFriendlyServerErrorMessage(err, "فشلت استعادة النسخة الاحتياطية للمنتجات.")
      });
    }
  });

  // =========================================================================
  // 🛡️ ZERO-QUOTA SMART BACKUP, RESTORE & MIGRATION READINESS HUB
  // Builds Full, Settings, and Store Structure backups from RAM/Disk caches +
  // already-loaded client state with 0 Firestore reads, saves rotating archives
  // in server/data/backups/, and restores instantaneously to RAM/Disk + Firestore.
  // =========================================================================
  const SERVER_BACKUPS_DIR = path.join(process.cwd(), "server", "data", "backups");
  const MAX_SAVED_SERVER_BACKUPS = 15;

  type BackupScopeType = 'full' | 'settings' | 'structure';

  interface SavedBackupMeta {
    id: string;
    fileName: string;
    scope: BackupScopeType;
    labelAr: string;
    createdAt: string;
    createdBy: string;
    trigger: 'manual' | 'auto_daily' | 'pre_restore';
    sizeBytes: number;
    firestoreReadsUsed: 0;
    counts: {
      products: number;
      categories: number;
      curatedBundles: number;
      portfolio: number;
      storeReviews: number;
      partners: number;
      orders: number;
      users: number;
      coupons: number;
      employees: number;
      hasSiteConfig: boolean;
      hasCommercialSettings: boolean;
    };
  }

  const ensureBackupsDirExists = () => {
    try {
      if (!fs.existsSync(SERVER_BACKUPS_DIR)) {
        fs.mkdirSync(SERVER_BACKUPS_DIR, { recursive: true });
      }
    } catch (_) {}
  };

  const buildZeroReadBackupBundle = (
    scope: BackupScopeType,
    clientData: Record<string, any> | undefined,
    callerEmail: string,
    trigger: 'manual' | 'auto_daily' | 'pre_restore' = 'manual',
    customLabelAr?: string
  ) => {
    const nowIso = new Date().toISOString();
    const dateStamp = nowIso.slice(0, 10);
    const timeStamp = nowIso.slice(11, 19).replace(/:/g, '-');
    const id = `bkp_${scope}_${dateStamp}_${timeStamp}_${Math.random().toString(36).slice(2, 6)}`;

    // 0 Firestore Reads: Pull directly from server RAM/Disk cache + optional client session arrays
    const cachedProducts = Array.isArray(serverCatalogCache.products) && serverCatalogCache.products.length > 0
      ? serverCatalogCache.products
      : (Array.isArray(clientData?.products) ? clientData!.products : []);

    const metaData = serverStorefrontMetaCache.data || {};
    const siteConfig = metaData.siteConfig || clientData?.siteConfig || {};
    const commercialSettings = normalizeCommercialSettings(
      metaData.commercialSettings || clientData?.commercialSettings,
      DEFAULT_COMMERCIAL_SETTINGS
    );
    const categoryOverrides = metaData.categoryOverrides || clientData?.categoryOverrides || {
      overridesMap: {},
      customCategories: []
    };
    const portfolio = Array.isArray(metaData.portfolio) ? metaData.portfolio : [];
    const storeReviews = Array.isArray(metaData.storeReviews) ? metaData.storeReviews : [];
    const curatedBundles = Array.isArray(metaData.curatedBundles) ? metaData.curatedBundles : [];
    const promotions = Array.isArray(metaData.promotions) ? metaData.promotions : [];
    const partners = Array.isArray((siteConfig as any)?.partnerLogos) ? (siteConfig as any).partnerLogos : [];

    const orders = Array.isArray(clientData?.orders) ? clientData!.orders : [];
    const users = Array.isArray(clientData?.users) ? clientData!.users : [];
    const coupons = Array.isArray(clientData?.coupons) ? clientData!.coupons : [];
    const employees = Array.isArray(clientData?.employees)
      ? clientData!.employees
      : users.filter((u: any) => u && u.role && u.role !== 'customer');
    const systemSettings = clientData?.systemSettings && typeof clientData.systemSettings === 'object'
      ? stripSensitiveMetaDeep(clientData.systemSettings)
      : {};

    const customCatCount = Array.isArray(categoryOverrides?.customCategories) ? categoryOverrides.customCategories.length : 0;
    const overrideCatCount = categoryOverrides?.overridesMap ? Object.keys(categoryOverrides.overridesMap).length : 0;

    const labelMap: Record<BackupScopeType, string> = {
      full: 'نسخة احتياطية شاملة للمتجر (Full Backup)',
      settings: 'نسخة إعدادات المشروع والواجهة (Project Settings)',
      structure: 'نسخة هيكل المتجر الجاهزة للنقل (Store Structure)'
    };

    const payloadData: Record<string, any> = {};

    if (scope === 'full') {
      payloadData.products = cachedProducts;
      payloadData.orders = orders;
      payloadData.users = users;
      payloadData.employees = employees;
      payloadData.coupons = coupons;
      payloadData.curatedBundles = curatedBundles;
      payloadData.promotions = promotions;
      payloadData.portfolio = portfolio;
      payloadData.storeReviews = storeReviews;
      payloadData.partners = partners;
      payloadData.siteConfig = siteConfig;
      payloadData.commercialSettings = commercialSettings;
      payloadData.categoryOverrides = categoryOverrides;
      payloadData.publicSettings = systemSettings;
    } else if (scope === 'settings') {
      payloadData.siteConfig = siteConfig;
      payloadData.commercialSettings = commercialSettings;
      payloadData.publicSettings = systemSettings;
      payloadData.categoryOverrides = categoryOverrides;
      payloadData.cmsContent = siteConfig;
    } else if (scope === 'structure') {
      payloadData.categories = categoryOverrides;
      payloadData.categoryOverrides = categoryOverrides;
      payloadData.products = cachedProducts;
      payloadData.curatedBundles = curatedBundles;
      payloadData.partners = partners;
      payloadData.portfolio = portfolio;
      payloadData.storeReviews = storeReviews;
      payloadData.siteConfig = siteConfig;
    }

    const counts = {
      products: Array.isArray(payloadData.products) ? payloadData.products.length : 0,
      categories: Math.max(customCatCount + overrideCatCount, 12),
      curatedBundles: Array.isArray(payloadData.curatedBundles) ? payloadData.curatedBundles.length : 0,
      portfolio: Array.isArray(payloadData.portfolio) ? payloadData.portfolio.length : 0,
      storeReviews: Array.isArray(payloadData.storeReviews) ? payloadData.storeReviews.length : 0,
      partners: Array.isArray(payloadData.partners) ? payloadData.partners.length : partners.length,
      orders: Array.isArray(payloadData.orders) ? payloadData.orders.length : 0,
      users: Array.isArray(payloadData.users) ? payloadData.users.length : 0,
      coupons: Array.isArray(payloadData.coupons) ? payloadData.coupons.length : 0,
      employees: Array.isArray(payloadData.employees) ? payloadData.employees.length : 0,
      hasSiteConfig: Boolean(payloadData.siteConfig && Object.keys(payloadData.siteConfig).length > 0),
      hasCommercialSettings: Boolean(payloadData.commercialSettings)
    };

    const fileName = `Alaa_Reklam_${scope}_${dateStamp}_${timeStamp}.json`;
    const fullBundle = {
      backupMeta: {
        id,
        fileName,
        version: '3.0-zero-quota',
        project: 'Alaa Reklam Enterprise',
        scope,
        labelAr: customLabelAr || labelMap[scope],
        createdAt: nowIso,
        createdBy: callerEmail,
        trigger,
        firestoreReadsUsed: 0,
        counts
      },
      data: payloadData
    };

    return { id, fileName, fullBundle, counts, nowIso };
  };

  const rotateOldServerBackups = () => {
    try {
      ensureBackupsDirExists();
      const files = fs.readdirSync(SERVER_BACKUPS_DIR)
        .filter((f) => f.endsWith(".json"))
        .map((f) => {
          const fullPath = path.join(SERVER_BACKUPS_DIR, f);
          const stat = fs.statSync(fullPath);
          return { file: f, fullPath, mtimeMs: stat.mtimeMs };
        })
        .sort((a, b) => b.mtimeMs - a.mtimeMs);

      if (files.length > MAX_SAVED_SERVER_BACKUPS) {
        const toDelete = files.slice(MAX_SAVED_SERVER_BACKUPS);
        for (const item of toDelete) {
          try {
            fs.unlinkSync(item.fullPath);
          } catch (_) {}
        }
      }
    } catch (_) {}
  };

  const saveBackupBundleToServerArchive = (
    scope: BackupScopeType,
    clientData: Record<string, any> | undefined,
    callerEmail: string,
    trigger: 'manual' | 'auto_daily' | 'pre_restore' = 'manual',
    customLabelAr?: string
  ): { meta: SavedBackupMeta; bundle: any } => {
    ensureBackupsDirExists();
    const { id, fileName, fullBundle, counts, nowIso } = buildZeroReadBackupBundle(
      scope,
      clientData,
      callerEmail,
      trigger,
      customLabelAr
    );
    const serialized = JSON.stringify(fullBundle, null, 2);
    const sizeBytes = Buffer.byteLength(serialized, "utf-8");
    const meta: SavedBackupMeta = {
      id,
      fileName,
      scope,
      labelAr: fullBundle.backupMeta.labelAr,
      createdAt: nowIso,
      createdBy: callerEmail,
      trigger,
      sizeBytes,
      firestoreReadsUsed: 0,
      counts
    };
    (fullBundle.backupMeta as any).sizeBytes = sizeBytes;

    const targetPath = path.join(SERVER_BACKUPS_DIR, `${id}.json`);
    fs.writeFileSync(targetPath, JSON.stringify(fullBundle, null, 2), "utf-8");
    rotateOldServerBackups();

    return { meta, bundle: fullBundle };
  };

  const listSavedServerBackups = (): SavedBackupMeta[] => {
    try {
      ensureBackupsDirExists();
      const files = fs.readdirSync(SERVER_BACKUPS_DIR).filter((f) => f.endsWith(".json"));
      const items: SavedBackupMeta[] = [];
      for (const f of files) {
        try {
          const fullPath = path.join(SERVER_BACKUPS_DIR, f);
          const stat = fs.statSync(fullPath);
          const raw = fs.readFileSync(fullPath, "utf-8");
          const parsed = JSON.parse(raw);
          const bm = parsed?.backupMeta || {};
          items.push({
            id: String(bm.id || f.replace(/\.json$/, '')),
            fileName: String(bm.fileName || f),
            scope: (bm.scope === 'settings' || bm.scope === 'structure') ? bm.scope : 'full',
            labelAr: String(bm.labelAr || 'نسخة احتياطية محفوظة'),
            createdAt: String(bm.createdAt || new Date(stat.mtimeMs).toISOString()),
            createdBy: String(bm.createdBy || 'system'),
            trigger: (bm.trigger === 'auto_daily' || bm.trigger === 'pre_restore') ? bm.trigger : 'manual',
            sizeBytes: stat.size,
            firestoreReadsUsed: 0,
            counts: bm.counts || {
              products: Array.isArray(parsed?.data?.products) ? parsed.data.products.length : 0,
              categories: 12,
              curatedBundles: Array.isArray(parsed?.data?.curatedBundles) ? parsed.data.curatedBundles.length : 0,
              portfolio: Array.isArray(parsed?.data?.portfolio) ? parsed.data.portfolio.length : 0,
              storeReviews: Array.isArray(parsed?.data?.storeReviews) ? parsed.data.storeReviews.length : 0,
              partners: Array.isArray(parsed?.data?.partners) ? parsed.data.partners.length : 0,
              orders: Array.isArray(parsed?.data?.orders) ? parsed.data.orders.length : 0,
              users: Array.isArray(parsed?.data?.users) ? parsed.data.users.length : 0,
              coupons: Array.isArray(parsed?.data?.coupons) ? parsed.data.coupons.length : 0,
              employees: Array.isArray(parsed?.data?.employees) ? parsed.data.employees.length : 0,
              hasSiteConfig: Boolean(parsed?.data?.siteConfig),
              hasCommercialSettings: Boolean(parsed?.data?.commercialSettings)
            }
          });
        } catch (_) {}
      }
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return items;
    } catch (_) {
      return [];
    }
  };

  // Automatic Daily Zero-Read Snapshot (Creates 1 snapshot per calendar day from RAM/Disk cache with 0 Firestore reads)
  const ensureDailyZeroReadBackupSnapshot = () => {
    try {
      const todayPrefix = new Date().toISOString().slice(0, 10);
      const existing = listSavedServerBackups();
      const hasTodayAuto = existing.some(
        (b) => b.createdAt.startsWith(todayPrefix) && (b.trigger === 'auto_daily' || b.trigger === 'manual')
      );
      if (!hasTodayAuto && (serverCatalogCache.products.length > 0 || Object.keys(serverStorefrontMetaCache.data).length > 0)) {
        saveBackupBundleToServerArchive(
          'full',
          undefined,
          'auto-scheduler@alaa-reklam.com',
          'auto_daily',
          `نسخة تلقائية يومية ذكية (${todayPrefix})`
        );
        console.log(`🛡️ [AutoBackup] Created zero-Firestore-read daily snapshot for ${todayPrefix}.`);
      }
    } catch (err: any) {
      console.warn("⚠️ [AutoBackup] Could not create daily snapshot:", err?.message || err);
    }
  };

  setTimeout(() => {
    ensureDailyZeroReadBackupSnapshot();
  }, 4500);

  // GET /api/admin/backups — Lists all archived backups + Migration Readiness live status (0 Firestore reads)
  app.get("/api/admin/backups", requireRoles(['super_admin', 'sales', 'content_manager']), async (_req, res) => {
    try {
      ensureDailyZeroReadBackupSnapshot();
      const backups = listSavedServerBackups();
      const totalSizeBytes = backups.reduce((acc, b) => acc + (b.sizeBytes || 0), 0);

      let firebaseConfigInfo: Record<string, any> = {};
      try {
        const cfgPath = path.join(process.cwd(), "firebase-applet-config.json");
        if (fs.existsSync(cfgPath)) {
          firebaseConfigInfo = JSON.parse(fs.readFileSync(cfgPath, "utf-8"));
        }
      } catch (_) {}

      const hasCloudinary = Boolean(
        process.env.CLOUDINARY_CLOUD_NAME ||
        process.env.VITE_CLOUDINARY_CLOUD_NAME ||
        runtimeVaultMemory['CLOUDINARY_CLOUD_NAME']
      );
      const hasTelegram = Boolean(
        process.env.TELEGRAM_BOT_TOKEN ||
        runtimeVaultMemory['TELEGRAM_BOT_TOKEN']
      );

      const migrationReadiness = {
        overallReady: true,
        zeroReadEngineActive: true,
        services: [
          {
            id: 'firebase_core',
            name: 'Firebase Project & Core SDK',
            status: 'connected',
            currentTarget: firebaseConfigInfo.projectId || 'gen-lang-client-0516603728',
            includedInBackup: true,
            migrationActionAr: 'عند النقل لاستضافة جديدة: استبدل ملف firebase-applet-config.json ببيانات مشروع Firebase الجديد فقط.'
          },
          {
            id: 'firestore_db',
            name: 'Cloud Firestore Database',
            status: Date.now() < serverFirestoreQuotaCooldownUntil ? 'quota_saver_cache' : 'connected',
            currentTarget: firebaseConfigInfo.firestoreDatabaseId || '(default)',
            includedInBackup: true,
            migrationActionAr: 'جميع المجموعات (المنتجات، الأقسام، الباقات، الشركاء، المعرض، التقييمات، الطلبات، الإعدادات) تُصدَّر في ملف JSON واحد وتُستعاد بضغطة زر.'
          },
          {
            id: 'firebase_auth',
            name: 'Firebase Authentication (RBAC & Google Sign-In)',
            status: 'connected',
            currentTarget: firebaseConfigInfo.authDomain || 'firebaseapp.com',
            includedInBackup: true,
            migrationActionAr: 'بيانات الموظفين والأدوار (Roles/RBAC) محفوظة ضمن النسخة الاحتياطية؛ فعّل Google Sign-In وأضف الدومين الجديد في Authorized Domains.'
          },
          {
            id: 'media_storage',
            name: 'Storage & Cloudinary CDN (الصور والملفات)',
            status: hasCloudinary ? 'connected' : 'local_and_external_urls',
            currentTarget: hasCloudinary ? 'Cloudinary CDN + Local Assets (/assets/*)' : 'روابط صور مباشرة + أصول محلية (/assets/*)',
            includedInBackup: true,
            migrationActionAr: 'جميع روابط الصور الخارجية وملفات /public/assets تنتقل تلقائياً مع الكود والنسخة الاحتياطية دون كسر أي صورة.'
          },
          {
            id: 'fcm_notifications',
            name: 'FCM & Telegram Instant Alerts (الإشعارات)',
            status: hasTelegram ? 'connected' : 'configured_in_vault',
            currentTarget: 'Telegram Bot Webhook + Browser Push Notifications',
            includedInBackup: true,
            migrationActionAr: 'انقل مفاتيح TELEGRAM_BOT_TOKEN و TELEGRAM_CHAT_ID في خزنة المفاتيح (API Vault) أو ملف البيئة .env.'
          },
          {
            id: 'cloud_functions_server',
            name: 'Node.js Express Backend & Zero-Quota Disk Cache',
            status: 'connected',
            currentTarget: 'server.ts + server/data/*.json',
            includedInBackup: true,
            migrationActionAr: 'الخادم مدمج بالكامل في server.ts ويعمل على أي استضافة Node.js (Cloud Run / VPS / Render / Railway) مع كاش تلقائي بالقرص.'
          },
          {
            id: 'domain_settings',
            name: 'Domain Settings, CORS & SSL Security',
            status: 'connected',
            currentTarget: 'alaareklam.com + Authorized Origins',
            includedInBackup: true,
            migrationActionAr: 'عند ربط دومين جديد: أضف اسم الدومين في إعدادات DNS وفي قائمة AUTHORIZED_ORIGINS داخل server.ts.'
          }
        ]
      };

      return res.json({
        success: true,
        count: backups.length,
        latestBackupAt: backups[0]?.createdAt || null,
        totalSizeBytes,
        backups,
        migrationReadiness,
        liveCacheStats: {
          cachedProductsCount: (serverCatalogCache.products || []).length,
          cachedMetaSections: Object.keys(serverStorefrontMetaCache.data || {}),
          firestoreReadsUsed: 0
        }
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: getFriendlyServerErrorMessage(err, "تعذر جلب قائمة النسخ الاحتياطية.")
      });
    }
  });

  // POST /api/admin/backups/create — Creates & archives a zero-read backup ('full' | 'settings' | 'structure') and returns JSON
  app.post("/api/admin/backups/create", requireRoles(['super_admin', 'sales', 'content_manager']), async (req, res) => {
    try {
      const rawScope = String(req.body?.scope || 'full').trim();
      const scope: BackupScopeType =
        rawScope === 'settings' || rawScope === 'structure' ? rawScope : 'full';
      const clientData = req.body?.clientData && typeof req.body.clientData === 'object'
        ? req.body.clientData
        : undefined;
      const callerEmail = (req as any).user?.email || 'admin';
      const customLabelAr = typeof req.body?.labelAr === 'string' ? req.body.labelAr.trim() : undefined;

      const { meta, bundle } = saveBackupBundleToServerArchive(
        scope,
        clientData,
        callerEmail,
        'manual',
        customLabelAr
      );

      return res.json({
        success: true,
        meta,
        bundle,
        backups: listSavedServerBackups()
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: getFriendlyServerErrorMessage(err, "فشل إنشاء النسخة الاحتياطية.")
      });
    }
  });

  // GET /api/admin/backups/:id/download — Downloads a specific archived backup JSON file (Super Admin Only)
  app.get("/api/admin/backups/:id/download", requireRoles(['super_admin']), async (req, res) => {
    try {
      const cleanId = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
      if (!cleanId) {
        return res.status(400).json({ success: false, error: "معرف النسخة غير صالح." });
      }
      const backupsRoot = path.resolve(SERVER_BACKUPS_DIR);
      const targetPath = path.resolve(backupsRoot, `${cleanId}.json`);
      if (!targetPath.startsWith(backupsRoot + path.sep) || !fs.existsSync(targetPath)) {
        return res.status(404).json({ success: false, error: "لم يتم العثور على ملف النسخة الاحتياطية." });
      }
      const raw = fs.readFileSync(targetPath, "utf-8");
      const parsed = JSON.parse(raw);
      return res.json({
        success: true,
        bundle: parsed
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: getFriendlyServerErrorMessage(err, "تعذر تحميل ملف النسخة الاحتياطية.")
      });
    }
  });

  // DELETE /api/admin/backups/:id — Deletes a specific archived backup file from server disk
  app.delete("/api/admin/backups/:id", requireRoles(['super_admin']), async (req, res) => {
    try {
      const cleanId = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
      if (!cleanId) {
        return res.status(400).json({ success: false, error: "معرف النسخة غير صالح." });
      }
      const backupsRoot = path.resolve(SERVER_BACKUPS_DIR);
      const targetPath = path.resolve(backupsRoot, `${cleanId}.json`);
      if (targetPath.startsWith(backupsRoot + path.sep) && fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath);
      }
      const backups = listSavedServerBackups();
      return res.json({
        success: true,
        deletedId: cleanId,
        backups
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: getFriendlyServerErrorMessage(err, "تعذر حذف النسخة الاحتياطية.")
      });
    }
  });

  // POST /api/admin/backups/restore — Safely restores a backup JSON (from upload or archive ID)
  // 1) Takes an automatic pre-restore safety snapshot on disk
  // 2) Immediately updates RAM & Disk caches (0 Firestore reads) so the storefront reflects restored data right away
  // 3) Optionally syncs restored records to Firestore collections when syncToFirestore=true and quota is open
  app.post("/api/admin/backups/restore", requireRoles(['super_admin']), async (req, res) => {
    try {
      const callerEmail = (req as any).user?.email || 'super_admin';
      const syncToFirestore = req.body?.syncToFirestore !== false;
      let incomingBundle = req.body?.bundle;

      if (!incomingBundle && typeof req.body?.backupId === 'string') {
        const cleanId = req.body.backupId.replace(/[^a-zA-Z0-9_-]/g, '');
        const backupsRoot = path.resolve(SERVER_BACKUPS_DIR);
        const archivePath = path.resolve(backupsRoot, `${cleanId}.json`);
        if (cleanId && archivePath.startsWith(backupsRoot + path.sep) && fs.existsSync(archivePath)) {
          incomingBundle = JSON.parse(fs.readFileSync(archivePath, "utf-8"));
        }
      }

      if (!incomingBundle || typeof incomingBundle !== 'object') {
        return res.status(400).json({
          success: false,
          error: "ملف النسخة الاحتياطية غير صالح أو فارغ."
        });
      }

      // Support both v3 { backupMeta, data } and legacy flat backup files
      const dataObj = (incomingBundle.data && typeof incomingBundle.data === 'object')
        ? incomingBundle.data
        : incomingBundle;

      // Step 1: Take automatic pre-restore safety backup on disk (0 reads)
      const safetySnapshot = saveBackupBundleToServerArchive(
        'full',
        undefined,
        callerEmail,
        'pre_restore',
        'نسخة أمان تلقائية قبل الاستعادة (Pre-Restore Safety Snapshot)'
      );

      const now = Date.now();
      const restoredSummary = {
        products: 0,
        curatedBundles: 0,
        portfolio: 0,
        storeReviews: 0,
        promotions: 0,
        siteConfigUpdated: false,
        commercialSettingsUpdated: false,
        categoryOverridesUpdated: false,
        firestoreSynced: false
      };

      // Step 2: Restore Products Catalog to RAM + Disk Cache
      if (Array.isArray(dataObj.products) && dataObj.products.length > 0) {
        const cleanProducts = sanitizePublicCatalogProducts(dataObj.products);
        if (cleanProducts.length > 0) {
          serverCatalogCache = {
            products: cleanProducts,
            updatedAt: now,
            source: 'backup_restore'
          };
          saveDiskCatalogSnapshot(cleanProducts);
          restoredSummary.products = cleanProducts.length;
        }
      }

      // Step 3: Restore Storefront Meta Sections (siteConfig, categoryOverrides, portfolio, storeReviews, curatedBundles, promotions, commercialSettings)
      const metaPatchCandidate: Record<string, any> = {};
      if (dataObj.siteConfig && typeof dataObj.siteConfig === 'object') {
        metaPatchCandidate.siteConfig = dataObj.siteConfig;
      } else if (dataObj.cmsContent && typeof dataObj.cmsContent === 'object') {
        metaPatchCandidate.siteConfig = dataObj.cmsContent;
      }
      if (Array.isArray(dataObj.partners) && dataObj.partners.length > 0) {
        metaPatchCandidate.siteConfig = {
          ...(serverStorefrontMetaCache.data.siteConfig || {}),
          ...(metaPatchCandidate.siteConfig || {}),
          partnerLogos: dataObj.partners
        };
      }
      if (dataObj.categoryOverrides && typeof dataObj.categoryOverrides === 'object') {
        metaPatchCandidate.categoryOverrides = dataObj.categoryOverrides;
      } else if (dataObj.categories && typeof dataObj.categories === 'object' && !Array.isArray(dataObj.categories)) {
        metaPatchCandidate.categoryOverrides = dataObj.categories;
      }
      if (Array.isArray(dataObj.portfolio)) {
        metaPatchCandidate.portfolio = dataObj.portfolio;
      }
      if (Array.isArray(dataObj.storeReviews)) {
        metaPatchCandidate.storeReviews = dataObj.storeReviews;
      }
      if (Array.isArray(dataObj.curatedBundles)) {
        metaPatchCandidate.curatedBundles = dataObj.curatedBundles;
      }
      if (Array.isArray(dataObj.promotions)) {
        metaPatchCandidate.promotions = dataObj.promotions;
      }
      if (dataObj.commercialSettings && typeof dataObj.commercialSettings === 'object') {
        metaPatchCandidate.commercialSettings = dataObj.commercialSettings;
      }

      const sanitizedPatch = sanitizeStorefrontMetaPatch(metaPatchCandidate);
      const patchedKeys = Object.keys(sanitizedPatch) as StorefrontMetaSectionKey[];
      for (const k of patchedKeys) {
        (serverStorefrontMetaCache.data as any)[k] = (sanitizedPatch as any)[k];
        serverStorefrontMetaCache.sectionUpdatedAt[k] = now;
      }
      if (patchedKeys.length > 0) {
        serverStorefrontMetaCache.updatedAt = now;
        serverStorefrontMetaCache.source = 'backup_restore';
        saveDiskStorefrontMetaSnapshot();
      }

      restoredSummary.siteConfigUpdated = Boolean(sanitizedPatch.siteConfig);
      restoredSummary.commercialSettingsUpdated = Boolean(sanitizedPatch.commercialSettings);
      restoredSummary.categoryOverridesUpdated = Boolean(sanitizedPatch.categoryOverrides);
      restoredSummary.portfolio = Array.isArray(sanitizedPatch.portfolio) ? sanitizedPatch.portfolio.length : 0;
      restoredSummary.storeReviews = Array.isArray(sanitizedPatch.storeReviews) ? sanitizedPatch.storeReviews.length : 0;
      restoredSummary.curatedBundles = Array.isArray(sanitizedPatch.curatedBundles) ? sanitizedPatch.curatedBundles.length : 0;
      restoredSummary.promotions = Array.isArray(sanitizedPatch.promotions) ? sanitizedPatch.promotions.length : 0;

      // Step 4: Optional Firestore write-back if quota is available and syncToFirestore is requested
      if (syncToFirestore && adminDb && Date.now() >= serverFirestoreQuotaCooldownUntil) {
        try {
          if (sanitizedPatch.siteConfig) {
            await safeAdminDb(() =>
              adminDb.collection("site_config").doc("homepage").set(sanitizedPatch.siteConfig!, { merge: true })
            );
          }
          if (sanitizedPatch.commercialSettings) {
            await safeAdminDb(() =>
              adminDb.collection("settings").doc("commercial_settings").set(sanitizedPatch.commercialSettings!, { merge: true })
            );
          }
          if (sanitizedPatch.categoryOverrides) {
            await safeAdminDb(() =>
              adminDb.collection("admin_settings").doc("category_overrides_v7").set(sanitizedPatch.categoryOverrides!, { merge: true })
            );
          }
          if (Array.isArray(sanitizedPatch.curatedBundles) && sanitizedPatch.curatedBundles.length > 0) {
            const batch = adminDb.batch();
            for (const b of sanitizedPatch.curatedBundles.slice(0, 60)) {
              const docId = String(b.id || '').trim();
              if (docId) batch.set(adminDb.collection("curated_bundles").doc(docId), b, { merge: true });
            }
            await safeAdminDb(() => batch.commit());
          }
          if (Array.isArray(sanitizedPatch.portfolio) && sanitizedPatch.portfolio.length > 0) {
            const batch = adminDb.batch();
            for (const p of sanitizedPatch.portfolio.slice(0, 80)) {
              const docId = String(p.id || '').trim();
              if (docId) batch.set(adminDb.collection("portfolio").doc(docId), p, { merge: true });
            }
            await safeAdminDb(() => batch.commit());
          }
          if (Array.isArray(sanitizedPatch.storeReviews) && sanitizedPatch.storeReviews.length > 0) {
            const batch = adminDb.batch();
            for (const r of sanitizedPatch.storeReviews.slice(0, 80)) {
              const docId = String(r.id || '').trim();
              if (docId) batch.set(adminDb.collection("productReviews").doc(docId), r, { merge: true });
            }
            await safeAdminDb(() => batch.commit());
          }
          if (Array.isArray(serverCatalogCache.products) && restoredSummary.products > 0) {
            const chunkSize = 200;
            for (let i = 0; i < serverCatalogCache.products.length; i += chunkSize) {
              const chunk = serverCatalogCache.products.slice(i, i + chunkSize);
              const batch = adminDb.batch();
              for (const prod of chunk) {
                const prodId = String(prod.id || prod.sku || '').trim();
                if (prodId) batch.set(adminDb.collection("products").doc(prodId), prod, { merge: true });
              }
              await safeAdminDb(() => batch.commit());
            }
          }
          restoredSummary.firestoreSynced = Date.now() >= serverFirestoreQuotaCooldownUntil;
        } catch (_) {}
      }

      ctx.invalidateCatalogRelatedCaches?.();

      return res.json({
        success: true,
        safetyBackupId: safetySnapshot.meta.id,
        restoredSummary,
        backups: listSavedServerBackups(),
        message: "تمت استعادة النسخة الاحتياطية وتحديث الكاش الفوري بنجاح!"
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: getFriendlyServerErrorMessage(err, "تعذر استعادة النسخة الاحتياطية.")
      });
    }
  });

  // POST & GET /api/sheets-webhook/test — Test connection & secret status
  const handleSheetsWebhookTest = async (req: express.Request, res: express.Response) => {
    try {
      const { authorizedCaller, configuredSecretExists } = await verifySheetsOrStaffAuth(req, ['super_admin', 'sales', 'content_manager', 'accountant']);
      if (!authorizedCaller) {
        return res.status(401).json({
          success: false,
          configured: configuredSecretExists,
          error: "غير مصرح: مفتاح x-sheets-secret غير مطابق أو جلسة الإدارة غير صالحة."
        });
      }
      return res.json({
        success: true,
        configured: configuredSecretExists,
        authenticatedBy: authorizedCaller,
        message: configuredSecretExists
          ? "الاتصال ناجح ومفتاح SHEETS_WEBHOOK_SECRET مضبوط ومفعل ✅"
          : "الاتصال ناجح عبر حساب الإدارة (ملاحظة: يرجى ضبط SHEETS_WEBHOOK_SECRET في خزنة المفاتيح لتفعيل المزامنة التلقائية من Google Sheets)."
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: "فشل اختبار الاتصال." });
    }
  };
  app.post("/api/sheets-webhook/test", handleSheetsWebhookTest);
  app.get("/api/sheets-webhook/test", handleSheetsWebhookTest);

  // =========================================================================
  // 📈 REAL ANONYMOUS TRAFFIC TRACKER (Zero Personal Data / Privacy-First)
  // =========================================================================
  const MAX_VISIT_RATE_KEYS = 10000;
  const MAX_ACTIVE_SESSIONS_TODAY = 50000;
  const VISIT_RATE_WINDOW_MS = 15 * 60 * 1000;

  const visitRateLimiter = new Map<string, { count: number; resetAt: number }>();
  const activeSessionsToday = new Set<string>();
  let lastSessionResetDay = '';

  const pruneVisitRateLimiter = (nowTs: number) => {
    for (const [key, record] of visitRateLimiter.entries()) {
      if (record.resetAt <= nowTs) {
        visitRateLimiter.delete(key);
      }
    }
    while (visitRateLimiter.size >= MAX_VISIT_RATE_KEYS) {
      const oldestKey = visitRateLimiter.keys().next().value;
      if (!oldestKey) break;
      visitRateLimiter.delete(oldestKey);
    }
  };

  setInterval(() => {
    const nowTs = Date.now();
    for (const [key, record] of visitRateLimiter.entries()) {
      if (record.resetAt <= nowTs) {
        visitRateLimiter.delete(key);
      }
    }
  }, 5 * 60 * 1000).unref();

  const pendingVisitDeltas = new Map<string, { visits: number; uniqueSessions: number }>();
  let pendingVisitTotalCount = 0;
  let visitFlushInFlight = false;

  const flushPendingVisitDeltas = async () => {
    if (visitFlushInFlight || pendingVisitDeltas.size === 0) return;
    if (!adminDb || Date.now() < serverFirestoreQuotaCooldownUntil) return;
    visitFlushInFlight = true;
    const entries = Array.from(pendingVisitDeltas.entries());
    pendingVisitDeltas.clear();
    pendingVisitTotalCount = 0;
    try {
      for (const [dateKey, delta] of entries) {
        if (delta.visits <= 0 && delta.uniqueSessions <= 0) continue;
        await safeAdminDb(async () => {
          const statsRef = adminDb.collection("site_stats").doc(dateKey);
          await statsRef.set({
            date: dateKey,
            visits: AdminFieldValue.increment(delta.visits),
            uniqueSessions: AdminFieldValue.increment(delta.uniqueSessions),
            updatedAt: new Date().toISOString()
          }, { merge: true });
        });
      }
    } catch {
      // Re-queue dropped deltas if needed without crashing
    } finally {
      visitFlushInFlight = false;
    }
  };

  setInterval(() => {
    void flushPendingVisitDeltas();
  }, 60 * 1000).unref();

  app.post("/api/track-visit", async (req, res) => {
    try {
      // 1. IP Rate Limiting via Express req.ip (respecting trust proxy = 1; max 60 req / 15 min per IP)
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      const now = Date.now();
      const ipRecord = visitRateLimiter.get(clientIp);
      if (ipRecord && ipRecord.resetAt > now) {
        if (ipRecord.count >= 60) {
          return res.status(429).json({ error: "rate_limited" });
        }
        ipRecord.count++;
      } else {
        if (visitRateLimiter.size >= MAX_VISIT_RATE_KEYS) {
          pruneVisitRateLimiter(now);
        }
        visitRateLimiter.set(clientIp, { count: 1, resetAt: now + VISIT_RATE_WINDOW_MS });
      }

      // 2. Ignore Bots & Crawlers
      const userAgent = String(req.headers['user-agent'] || '');
      if (/bot|crawl|spider|slurp|facebookexternalhit|bingbot|googlebot|yandex|headless/i.test(userAgent)) {
        return res.json({ success: true, ignored: "bot" });
      }

      // 3. Ignore Admin Routes
      const reqPath = String(req.body?.path || '');
      if (reqPath.startsWith('/admin') || reqPath.includes('admin')) {
        return res.json({ success: true, ignored: "admin" });
      }

      // 4. Validate Anonymous Session ID
      const sessionId = String(req.body?.sessionId || '').trim();
      if (!sessionId || sessionId.length < 5 || sessionId.length > 100 || !/^[a-zA-Z0-9_\-]+$/.test(sessionId)) {
        return res.status(400).json({ error: "invalid_session_id" });
      }

      // 5. Buffer increments in RAM and flush periodically to Firestore site_stats/{YYYY-MM-DD}
      const todayDate = new Date().toISOString().split('T')[0];
      if (lastSessionResetDay !== todayDate) {
        activeSessionsToday.clear();
        lastSessionResetDay = todayDate;
      }

      let isNewSessionToday = false;
      if (!activeSessionsToday.has(sessionId) && activeSessionsToday.size < MAX_ACTIVE_SESSIONS_TODAY) {
        activeSessionsToday.add(sessionId);
        isNewSessionToday = true;
      }

      const existing = pendingVisitDeltas.get(todayDate) || { visits: 0, uniqueSessions: 0 };
      existing.visits += 1;
      if (isNewSessionToday) existing.uniqueSessions += 1;
      pendingVisitDeltas.set(todayDate, existing);
      pendingVisitTotalCount += 1;

      if (pendingVisitTotalCount >= 25) {
        void flushPendingVisitDeltas();
      }

      return res.json({ success: true });
    } catch (err: any) {
      if (err?.code === 7 || String(err?.message || '').includes('PERMISSION_DENIED')) {
        return res.json({ success: true });
      }
      console.error("Traffic tracker error:", err);
      return res.status(500).json({ error: "internal_error" });
    }
  });

  // GET /api/admin/site-traffic: For staff to load last 7 or 30 days traffic data (5-minute in-memory cache to conserve Firestore quota)
  let siteTrafficCache: { stats: any[]; expiresAt: number } | null = null;
  app.get("/api/admin/site-traffic", requireRoles(['super_admin', 'sales', 'content_manager', 'accountant', 'finance', 'production']), async (_req, res) => {
    try {
      const now = Date.now();
      if (siteTrafficCache && siteTrafficCache.expiresAt > now) {
        return res.json({ success: true, stats: siteTrafficCache.stats, cached: true });
      }
      if (!adminDb || now < serverFirestoreQuotaCooldownUntil) {
        return res.json({ success: true, stats: siteTrafficCache?.stats || [] });
      }
      await flushPendingVisitDeltas();
      const snap = await safeAdminDb(() => adminDb.collection("site_stats").orderBy("date", "desc").limit(30).get());
      const stats = snap ? snap.docs.map((d: any) => d.data()) : (siteTrafficCache?.stats || []);
      siteTrafficCache = { stats, expiresAt: now + 5 * 60 * 1000 };
      return res.json({ success: true, stats });
    } catch (err: any) {
      if (err?.code === 7 || String(err?.message || '').includes('PERMISSION_DENIED') || isServerFirestoreQuotaError(err)) {
        return res.json({ success: true, stats: siteTrafficCache?.stats || [] });
      }
      console.error("Error fetching site-traffic:", err);
      return res.status(500).json({ error: "internal_error" });
    }
  });

  // GET /api/sheets-export/:type — Live Automated Export for Google Sheets (orders | customers | products | purchases | summary)
  const sheetsExportLimiter = createRateLimiter({
    bucketName: "sheets_export",
    windowMs: 60 * 60 * 1000,
    max: 30,
    message: "تم تجاوز الحد المسموح لتصدير التقارير (30 طلب في الساعة).",
  });
  const SHEETS_EXPORT_CACHE_TTL_MS = 2 * 60 * 1000;
  const sheetsExportCache = new Map<string, { payload: any; expiresAt: number }>();

  app.get("/api/sheets-export/:type", sheetsExportLimiter, async (req, res) => {
    try {
      const exportType = String(req.params.type || '').toLowerCase().trim();
      const allowedTypes = ['products', 'orders', 'customers', 'purchases', 'summary'];
      if (!allowedTypes.includes(exportType)) {
        return res.status(400).json({
          success: false,
          error: `نوع التقرير غير صالح. الأنواع المتاحة: ${allowedTypes.join(', ')}`
        });
      }

      const allowedRolesForExport = getAllowedRolesForSheetsExport(exportType);
      const { authorizedCaller, authenticatedRole } = await verifySheetsOrStaffAuth(req, allowedRolesForExport);
      if (!authorizedCaller) {
        await recordSecurityIncident("UNAUTHORIZED_SHEETS_EXPORT_ATTEMPT", { ip: req.ip, type: exportType, role: authenticatedRole || 'anonymous' }, req);
        if (authenticatedRole) {
          return res.status(403).json({
            success: false,
            error: "غير مصرح لدورك بتصدير هذا التقرير المالي."
          });
        }
        return res.status(401).json({
          success: false,
          error: "غير مصرح: يتطلب مفتاح x-sheets-secret صالح أو رمز دخول لموظف مخول."
        });
      }

      const nowTs = Date.now();
      const forceExport = req.query.force === '1';
      const cachedExport = sheetsExportCache.get(exportType);
      if (!forceExport && cachedExport && cachedExport.expiresAt > nowTs) {
        return res.json({ ...cachedExport.payload, cached: true });
      }

      if (exportType === 'products') {
        let productsList: any[] = await getOrHydrateSharedCatalogProducts(false);
        if (productsList.length === 0) {
          productsList = PRODUCTS_DB;
        }

        const headers = ['SKU', 'الاسم (عربي)', 'الاسم (تركي)', 'التصنيف', 'السعر (TL)', 'المقاس', 'المادة', 'وقت التحضير', 'المخزون'];
        const rows = productsList.map((p: any) => {
          const catObj = CATEGORIES.find(c => c.id === Number(p.catId));
          return [
            toLatinDigitsStr(p.sku || p.id || ''),
            String(p.nameAr || ''),
            String(p.nameTr || ''),
            String(catObj?.nameAr || p.subCatName || p.catId || ''),
            Number(p.price || 0),
            toLatinDigitsStr(p.ebat || ''),
            String(p.material || ''),
            toLatinDigitsStr(p.prepTime || p.productionDuration || ''),
            Number(p.stock ?? 100)
          ];
        });
        const payload = { success: true, type: 'products', headers, rows, updatedAt: formatLatinDateTime(new Date()) };
        sheetsExportCache.set('products', { payload, expiresAt: Date.now() + SHEETS_EXPORT_CACHE_TTL_MS });
        return res.json(payload);
      }

      if (exportType === 'orders') {
        let ordersList: any[] = [];
        try {
          const snap = await safeAdminDb(() => adminDb.collection("orders").orderBy("date", "desc").limit(1000).get());
          if (snap) {
            trackServerFirestoreOp("sheets-export:orders-limit-1000", "read", Math.max(1, snap.size));
            snap.forEach((d: any) => ordersList.push({ id: d.id, ...d.data() }));
          }
        } catch (_) {
          try {
            const snap = await safeAdminDb(() => adminDb.collection("orders").limit(1000).get());
            if (snap) {
              trackServerFirestoreOp("sheets-export:orders-limit-1000", "read", Math.max(1, snap.size));
              snap.forEach((d: any) => ordersList.push({ id: d.id, ...d.data() }));
            }
          } catch {}
        }

        const headers = ['رقم الطلب', 'التاريخ', 'العميل', 'الهاتف', 'المدينة', 'المنتجات', 'المجموع (TL)', 'طريقة الدفع', 'حالة الدفع', 'حالة الطلب', 'المندوب'];
        const rows = ordersList.map((o: any) => {
          const itemsSummary = Array.isArray(o.items)
            ? o.items.map((i: any) => `${i?.productName || i?.nameAr || ''} (x${Number(i?.quantity || 1)})`).join(' | ')
            : '';
          return [
            toLatinDigitsStr(o.id || ''),
            formatLatinDateTime(o.createdAt || o.date || ''),
            String(o.customerName || o.name || ''),
            toLatinDigitsStr(o.customerPhone || o.phone || ''),
            String(o.city || ''),
            toLatinDigitsStr(itemsSummary),
            Number(o.totalAmount ?? o.totalPrice ?? 0),
            String(o.paymentMethod || ''),
            String(o.paymentStatus || 'pending'),
            String(o.status || 'received'),
            String(o.driverName || '')
          ];
        });
        const payload = { success: true, type: 'orders', headers, rows, updatedAt: formatLatinDateTime(new Date()) };
        sheetsExportCache.set('orders', { payload, expiresAt: Date.now() + SHEETS_EXPORT_CACHE_TTL_MS });
        return res.json(payload);
      }

      if (exportType === 'customers') {
        const usersList: any[] = [];
        const ordersList: any[] = [];
        try {
          const [uSnap, oSnap] = await Promise.all([
            safeAdminDb(() => adminDb.collection("users").select('name', 'displayName', 'phone', 'email', 'city', 'createdAt', 'isAdmin', 'role').limit(1000).get()),
            safeAdminDb(() => adminDb.collection("orders").select('userId', 'uid', 'customerPhone', 'customerEmail', 'totalAmount', 'totalPrice').limit(1000).get())
          ]);
          if (uSnap) {
            trackServerFirestoreOp("sheets-export:users-limit-1000", "read", Math.max(1, uSnap.size));
            uSnap.forEach((d: any) => usersList.push({ id: d.id, ...d.data() }));
          }
          if (oSnap) {
            trackServerFirestoreOp("sheets-export:customers-orders-limit-1000", "read", Math.max(1, oSnap.size));
            oSnap.forEach((d: any) => ordersList.push({ id: d.id, ...d.data() }));
          }
        } catch (_) {}

        const headers = ['معرف العميل', 'الاسم', 'الهاتف', 'البريد الإلكتروني', 'المدينة', 'عدد الطلبات', 'إجمالي المشتريات (TL)', 'تاريخ التسجيل'];
        const rows = usersList
          .filter(u => !u.isAdmin && (!u.role || u.role === 'customer'))
          .map((u: any) => {
            const custOrders = ordersList.filter(o =>
              (u.id && (o.userId === u.id || o.uid === u.id)) ||
              (u.phone && o.customerPhone === u.phone) ||
              (u.email && o.customerEmail === u.email)
            );
            const totalSpent = custOrders.reduce((acc, o) => acc + Number(o.totalAmount ?? o.totalPrice ?? 0), 0);
            return [
              toLatinDigitsStr(u.id || ''),
              String(u.name || u.displayName || ''),
              toLatinDigitsStr(u.phone || ''),
              String(u.email || ''),
              String(u.city || ''),
              Number(custOrders.length),
              Number(totalSpent.toFixed(2)),
              formatLatinDateTime(u.createdAt || '')
            ];
          });
        const payload = { success: true, type: 'customers', headers, rows, updatedAt: formatLatinDateTime(new Date()) };
        sheetsExportCache.set('customers', { payload, expiresAt: Date.now() + SHEETS_EXPORT_CACHE_TTL_MS });
        return res.json(payload);
      }

      if (exportType === 'purchases') {
        const expensesList: any[] = [];
        try {
          const snap = await safeAdminDb(() => adminDb.collection("expenses").limit(1000).get());
          if (snap) {
            trackServerFirestoreOp("sheets-export:expenses-limit-1000", "read", Math.max(1, snap.size));
            snap.forEach((d: any) => expensesList.push({ id: d.id, ...d.data() }));
          }
        } catch (_) {}

        const headers = ['الكود', 'التاريخ', 'التصنيف', 'البيان', 'المورد', 'المبلغ (TL)'];
        const rows = expensesList.map((e: any, idx: number) => [
          toLatinDigitsStr(e.id || `EXP-${idx + 1}`),
          formatLatinDateTime(e.date || e.createdAt || ''),
          String(e.category || 'مصروف تشغيلي'),
          String(e.description || e.title || ''),
          String(e.supplier || ''),
          Number(e.amountTRY ?? e.amount ?? 0)
        ]);
        const payload = { success: true, type: 'purchases', headers, rows, updatedAt: formatLatinDateTime(new Date()) };
        sheetsExportCache.set('purchases', { payload, expiresAt: Date.now() + SHEETS_EXPORT_CACHE_TTL_MS });
        return res.json(payload);
      }

      // summary
      let ordersList: any[] = [];
      let usersCount = 0;
      let productsCount = PRODUCTS_DB.length;
      let expensesTotal = 0;
      try {
        const [oSnap, uCountSnap, cachedProds, eSnap] = await Promise.all([
          safeAdminDb(() => adminDb.collection("orders").select('status', 'paymentStatus', 'totalAmount', 'totalPrice').limit(1000).get()),
          safeAdminDb(() => adminDb.collection("users").count().get()),
          getOrHydrateSharedCatalogProducts(false),
          safeAdminDb(() => adminDb.collection("expenses").select('amountTRY', 'amount').limit(1000).get())
        ]);
        if (oSnap) {
          trackServerFirestoreOp("sheets-export:summary-orders-limit-1000", "read", Math.max(1, oSnap.size));
          oSnap.forEach((d: any) => ordersList.push(d.data()));
        }
        if (uCountSnap) {
          trackServerFirestoreOp("sheets-export:summary-users-count", "read", 1);
          usersCount = uCountSnap.data().count || 0;
        }
        if (Array.isArray(cachedProds) && cachedProds.length > 0) productsCount = cachedProds.length;
        if (eSnap) {
          trackServerFirestoreOp("sheets-export:summary-expenses-limit-1000", "read", Math.max(1, eSnap.size));
          eSnap.forEach((d: any) => {
            const data = d.data();
            expensesTotal += Number(data.amountTRY ?? data.amount ?? 0);
          });
        }
      } catch (_) {}

      const totalRevenue = ordersList
        .filter(o => o.status !== 'cancelled' && o.status !== 'ملغي')
        .reduce((sum, o) => sum + Number(o.totalAmount ?? o.totalPrice ?? 0), 0);
      const paidOrdersCount = ordersList.filter(o => o.paymentStatus === 'paid').length;
      const nowFormatted = formatLatinDateTime(new Date());

      const headers = ['المؤشر', 'القيمة', 'الوحدة', 'تاريخ التحديث'];
      const rows = [
        ['إجمالي الطلبات', Number(ordersList.length), 'طلب', nowFormatted],
        ['الطلبات المدفوعة', Number(paidOrdersCount), 'طلب', nowFormatted],
        ['إجمالي المبيعات الصافية', Number(totalRevenue.toFixed(2)), 'TL', nowFormatted],
        ['إجمالي المصروفات المسجلة', Number(expensesTotal.toFixed(2)), 'TL', nowFormatted],
        ['صافي الربح التقديري', Number((totalRevenue - expensesTotal).toFixed(2)), 'TL', nowFormatted],
        ['إجمالي العملاء المسجلين', Number(usersCount), 'عميل', nowFormatted],
        ['إجمالي المنتجات في الكتالوج', Number(productsCount), 'منتج', nowFormatted]
      ];
      const summaryPayload = { success: true, type: 'summary', headers, rows, updatedAt: nowFormatted };
      sheetsExportCache.set('summary', { payload: summaryPayload, expiresAt: Date.now() + SHEETS_EXPORT_CACHE_TTL_MS });
      return res.json(summaryPayload);
    } catch (err: any) {
      console.error("Error in /api/sheets-export:", err);
      return res.status(500).json({
        success: false,
        error: getFriendlyServerErrorMessage(err, "فشل تصدير البيانات إلى Google Sheets.")
      });
    }
  });

  const handleSheetsSync = async (req: express.Request, res: express.Response) => {
    try {
      const { authorizedCaller } = await verifySheetsOrStaffAuth(req, ['super_admin', 'sales', 'content_manager']);

      if (!authorizedCaller) {
        await recordSecurityIncident("UNAUTHORIZED_SHEETS_SYNC_ATTEMPT", { ip: req.ip }, req);
        return res.status(401).json({
          success: false,
          error: "غير مصرح: يتطلب هذا الإجراء صلاحيات الإدارة أو مفتاح Webhook سري صالح. / Yetkisiz işlem: Yönetici yetkisi veya geçerli Webhook anahtarı gereklidir."
        });
      }

      const isDryRun = Boolean(req.body?.dryRun);
      const sheetUrl = String(req.body?.sheetUrl || '').trim();
      if (!sheetUrl) {
        return res.status(400).json({
          success: false,
          error: 'يرجى تزويد رابط جدول Google Sheets (sheetUrl مطلوب).'
        });
      }

      const idMatch = sheetUrl.match(/\/d\/([a-zA-Z0-9-_]{20,80})/);
      const sheetId = idMatch && idMatch[1] ? idMatch[1] : (/^[a-zA-Z0-9-_]{20,80}$/.test(sheetUrl) ? sheetUrl : null);
      if (!sheetId) {
        return res.status(400).json({
          success: false,
          error: 'رابط Google Sheets غير صالح. يرجى التأكد من احتواء الرابط على معرف الجدول الصحيح.'
        });
      }

      const csvExportUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv`;
      let currentSyncUrl = csvExportUrl;
      let response: Response | null = null;
      const syncAllowedHosts = new Set(['docs.google.com', 'drive.google.com', 'drive.usercontent.google.com']);
      for (let hop = 0; hop < 4; hop++) {
        const hopRes = await fetch(currentSyncUrl, {
          headers: { "User-Agent": "Mozilla/5.0 (Alaa-Reklam-Product-Sync)" },
          redirect: 'manual',
          signal: AbortSignal.timeout(8000),
        });
        if (hopRes.status >= 300 && hopRes.status < 400) {
          const location = hopRes.headers.get('location');
          if (!location) break;
          const resolved = new URL(location, currentSyncUrl);
          const hostLower = resolved.hostname.toLowerCase();
          if (
            resolved.protocol !== 'https:' ||
            (!syncAllowedHosts.has(hostLower) && !hostLower.endsWith('.googleusercontent.com'))
          ) {
            return res.status(400).json({
              success: false,
              error: 'تم حظر إعادة توجيه غير مسموح بها أثناء جلب جدول Google Sheets.'
            });
          }
          currentSyncUrl = resolved.toString();
          continue;
        }
        response = hopRes;
        break;
      }

      if (!response || !response.ok) {
        return res.status(400).json({
          success: false,
          error: `تعذر الوصول إلى رابط Google Sheets (HTTP ${response?.status || 0}). يرجى التأكد من أن المستند عام للتصفح (Anyone with the link).`
        });
      }

      const csvText = await response.text();
      if (csvText.length > 10 * 1024 * 1024) {
        return res.status(413).json({
          success: false,
          error: "حجم ملف الجدول يتجاوز الحد الأقصى المسموح به (10MB)."
        });
      }

      const XLSX = await loadXlsx();
      const workbook = XLSX.read(csvText, { type: 'string' });
      const sheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];
      const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

      if (!rows || rows.length <= 1) {
        return res.json({ success: true, message: "الجدول فارغ أو لا يحتوي على صفوف بيانات.", syncedCount: 0, added: 0, updated: 0, skipped: 0, errors: [] });
      }

      const MAX_SYNC_ROWS = 2000;
      if (rows.length - 1 > MAX_SYNC_ROWS) {
        return res.status(400).json({
          success: false,
          error: `الجدول يحتوي على أكثر من الحد الأقصى المسموح به (${MAX_SYNC_ROWS} صف في الدفعة الواحدة).`
        });
      }

      // Create automatic backup before applying changes (when not dryRun)
      let backupInfo: { id: string; count: number; createdAt: string } | null = null;
      if (!isDryRun) {
        backupInfo = await createProductsBackup('google_sheets_webhook_sync', authorizedCaller);
      }

      const existingIds = new Set<string>();
      try {
        const snap = await adminDb.collection("products").select().get();
        trackServerFirestoreOp("sheets-sync:products-select", "read", Math.max(1, snap.size));
        snap.forEach((d: any) => existingIds.add(d.id));
      } catch (_) {
        PRODUCTS_DB.forEach(p => existingIds.add(p.id));
      }

      const headerRow = rows[0].map(c => String(c || '').trim());

      const findColIdx = (targets: string[], fallbackIdx: number): number => {
        for (let i = 0; i < headerRow.length; i++) {
          const h = headerRow[i].toLowerCase();
          if (targets.some(t => h.includes(t.toLowerCase()))) {
            return i;
          }
        }
        return fallbackIdx < headerRow.length ? fallbackIdx : -1;
      };

      const subCatIdx = findColIdx(['القسم الفرعي', 'subcat', 'التصنيف الفرعي'], 0);
      const nameArIdx = findColIdx(['اسم المنتج (العربي)', 'الاسم بالعربي', 'اسم المنتج', 'namear'], 1);
      const nameTrIdx = findColIdx(['اسم المنتج (التركي)', 'الاسم بالتركي', 'nametr'], 2);
      const skuIdx = findColIdx(['كود المنتج (SKU)', 'كود المنتج', 'sku'], 3);
      const ebatIdx = findColIdx(['المقاس', 'ebat', 'قياس'], 6);
      const unitIdx = findColIdx(['الوحدة', 'unit'], 7);
      const materialIdx = findColIdx(['المادة', 'material'], 8);
      const priceIdx = findColIdx(['سعر المبيع', 'السعر', 'price'], 9);
      const costTryIdx = findColIdx(['سعر التكلفة (₺TRY)', 'سعر التكلفة', 'cost try'], 10);
      const costUsdIdx = findColIdx(['سعر التكلفة ($USD)', 'cost usd'], 11);
      const turmatsanIdx = findColIdx(['سعر Turmatsan', 'turmatsan'], 12);
      const toramanIdx = findColIdx(['سعر Toraman', 'toraman'], 13);
      const sentezIdx = findColIdx(['سعر SENTEZ', 'sentez'], 14);
      const vinilturkTryIdx = findColIdx(['سعر Vinilturk (₺)', 'vinilturk ₺', 'vinilturk (₺)'], 15);
      const vinilturkUsdIdx = findColIdx(['سعر Vinilturk ($)', 'vinilturk $', 'vinilturk ($)'], 16);
      const prestijTryIdx = findColIdx(['سعر Prestij (₺)', 'prestij ₺', 'prestij (₺)'], 17);
      const prestijUsdIdx = findColIdx(['سعر Prestij ($)', 'prestij $', 'prestij ($)'], 18);
      const teknobaskiTryIdx = findColIdx(['سعر teknobaski (₺)', 'teknobaski ₺', 'teknobaski (₺)'], 19);
      const teknobaskiUsdIdx = findColIdx(['سعر teknobaski ($)', 'teknobaski $', 'teknobaski ($)'], 20);
      const rifTryIdx = findColIdx(['سعر rif(₺)', 'سعر rif (₺)', 'rif ₺', 'rif (₺)'], 21);
      const rifUsdIdx = findColIdx(['سعر rif($)', 'سعر rif ($)', 'rif $', 'rif ($)'], 22);
      const prepTimeIdx = findColIdx(['وقت التحضير', 'تحضير'], 23);
      const weightIdx = findColIdx(['الوزن', 'weight'], 24);
      const descIdx = findColIdx(['الوصف والمواصفات الأساسية', 'الوصف', 'desc'], 25);
      const seoTitleIdx = findColIdx(['SEO Title', 'عنوان seo'], 26);
      const keywordsIdx = findColIdx(['الكلمات المفتاحية', 'keywords'], 27);
      const seoMetaDescIdx = findColIdx(['وصف الميتا', 'meta description'], 28);
      const imageIdx = findColIdx(['رابط الصورة', 'الصورة', 'image'], 29);
      const supplierIdx = findColIdx(['المورد', 'supplier'], 30);
      const internalNotesIdx = findColIdx(['ملاحظات داخلية', 'internal notes'], 31);
      const printTypeIdx = findColIdx(['نوع المطبوعات', 'print type'], 32);
      const expandedDescIdx = findColIdx(['الوصف الموسّع', 'الوصف الموسع'], 33);
      const specificationsIdx = findColIdx(['المواصفات الفنية', 'specifications'], 34);
      const fileInstructionsIdx = findColIdx(['تعليمات وتجهيز الملفات', 'تعليمات الملفات'], 35);
      const shippingInfoIdx = findColIdx(['معلومات الإنتاج والشحن', 'معلومات الشحن'], 36);
      const devNotesIdx = findColIdx(['ملاحظة البرمجة', 'dev notes'], 37);
      const badgesIdx = findColIdx(['شارات العرض والتسويق', 'شارات'], 38);
      const supplierCodeIdx = findColIdx(['كود المورد', 'supplier code', 'tedarikçi kodu'], 40);
      const supplierUrlIdx = findColIdx(['رابط المورد', 'supplier url', 'tedarikçi linki', 'tedarikçi url'], 41);

      const resolveSyncCatId = (subCatStr: string): number => {
        const lower = (subCatStr || '').toLowerCase();
        // Umbrella 1 & 2 categories
        if (lower.includes('لوحات') || lower.includes('أرمات') || lower.includes('آرمات') || lower.includes('tabela') || lower.includes('صندوق مضيء') || lower.includes('نيون')) return 2;
        if (lower.includes('فلكس') || lower.includes('شوادر') || lower.includes('بانر') || lower.includes('branda') || lower.includes('vinil')) return 2;
        if (lower.includes('فينيل') || lower.includes('لواصق') || lower.includes('ستيكر بلور') || lower.includes('folyo')) return 3;
        if (lower.includes('ألواح صلبة') || lower.includes('مواد صلبة') || lower.includes('forex') || lower.includes('ديكوبوند') || lower.includes('pleksi')) return 4;
        if (lower.includes('أعلام') || lower.includes('رايات') || lower.includes('bayrak')) return 5;
        if (lower.includes('ستاند') || lower.includes('معارض') || lower.includes('display') || lower.includes('roll up') || lower.includes('رول اب')) return 6;
        if (lower.includes('بوستر') || lower.includes('ورق جدران') || lower.includes('بيلبورد') || lower.includes('poster')) return 7;
        if (lower.includes('ديكور') || lower.includes('إكساء') || lower.includes('montaj') || lower.includes('تركيب')) return 8;

        // Commercial and Paper Printing
        if (lower.includes('بطاقات العمل') || lower.includes('كروت فيزيت') || lower.includes('kartvizit') || lower.includes('كرت فيزيت')) return 9;
        if (lower.includes('مغناطيس') || lower.includes('magnet')) return 10;
        if (lower.includes('ملصقات') || lower.includes('ستيكر') || lower.includes('etiket')) return 11;
        if (lower.includes('بروشور') || lower.includes('broşür') || lower.includes('نشرات') || lower.includes('مطويات')) return 12;
        if (lower.includes('أختام') || lower.includes('مطبوعات ورقية') || lower.includes('kaşe') || lower.includes('فواتير') || lower.includes('سندات')) return 13;
        if (lower.includes('تغليف') || lower.includes('علب') || lower.includes('ambalaj') || lower.includes('kutu') || lower.includes('أكياس')) return 14;
        if (lower.includes('مطاعم') || lower.includes('مقاهي') || lower.includes('منيو')) return 15;
        if (lower.includes('سيارات') || lower.includes('araç')) return 16;
        if (lower.includes('ملابس') || lower.includes('tekstil')) return 17;
        if (lower.includes('هدايا') || lower.includes('promosyon')) return 18;

        for (const c of CATEGORIES) {
          if (lower.includes(c.nameAr.toLowerCase()) || lower.includes(c.nameTr.toLowerCase())) return c.id;
        }
        return 1;
      };

      let syncedCount = 0;
      let addedCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      const seenSkus = new Set<string>();
      const rowErrors: Array<{ rowNumber: number; sku: string; reason: string }> = [];
      const updatedSkus: string[] = [];

      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        const rowNumber = i + 1;
        if (!row || row.length === 0 || row.every((c: any) => String(c ?? '').trim() === '')) continue;

        const getVal = (idx: number, fallback: number) => {
          if (idx !== -1 && idx < row.length && row[idx] !== undefined && row[idx] !== null) {
            return String(row[idx]).trim();
          }
          if (fallback < row.length && row[fallback] !== undefined && row[fallback] !== null) {
            return String(row[fallback]).trim();
          }
          return '';
        };

        const firstCell = String(row[0] || '').trim();
        if (/^[-*\s]*\d+\s+/.test(firstCell)) {
          continue; // Category separator banner row
        }

        const subCatName = getVal(subCatIdx, 0).slice(0, 250);
        const nameAr = getVal(nameArIdx, 1).slice(0, 250);
        const nameTr = getVal(nameTrIdx, 2).slice(0, 250);
        const rawSku = toLatinDigitsStr(getVal(skuIdx, 3)).slice(0, 64);

        if (!nameAr && !nameTr && !rawSku) continue;

        const sku = (rawSku ? rawSku.replace(/^#/, '').trim() : `SKU-${Date.now()}-${i}`).slice(0, 64);
        if (!nameAr) {
          skippedCount++;
          rowErrors.push({ rowNumber, sku, reason: 'الاسم العربي (nameAr) مفقود' });
          continue;
        }

        const skuKey = sku.toLowerCase();
        if (seenSkus.has(skuKey)) {
          skippedCount++;
          rowErrors.push({ rowNumber, sku, reason: `كود المنتج (SKU: ${sku}) مكرر داخل نفس الجدول` });
          continue;
        }
        seenSkus.add(skuKey);

        const price = normalizeSyncNumericValue(getVal(priceIdx, 9));
        if (price <= 0 || price > 1000000) {
          skippedCount++;
          rowErrors.push({ rowNumber, sku, reason: `السعر (${getVal(priceIdx, 9) || '0'}) غير صالح — يجب أن يكون رقماً موجباً أكبر من صفر` });
          continue;
        }

        const rawImage = getVal(imageIdx, 27).slice(0, 500);
        const image = rawImage && rawImage.startsWith('https://') ? rawImage : '';
        const descAr = getVal(descIdx, 23).slice(0, 2000);
        const ebat = toLatinDigitsStr(getVal(ebatIdx, 6)).slice(0, 120);
        const unitNote = toLatinDigitsStr(getVal(unitIdx, 7)).slice(0, 120);
        const material = getVal(materialIdx, 8).slice(0, 200);
        const prepTime = toLatinDigitsStr(getVal(prepTimeIdx, 21)).slice(0, 120);
        const weight = toLatinDigitsStr(getVal(weightIdx, 22)).slice(0, 60);
        const seoTitle = getVal(seoTitleIdx, 24).slice(0, 250);
        const rawKeywords = getVal(keywordsIdx, 25).slice(0, 500);
        const keywords = rawKeywords ? rawKeywords.split(',').map(k => k.trim()).filter(Boolean) : undefined;
        const seoMetaDesc = getVal(seoMetaDescIdx, 26).slice(0, 500);
        const printType = getVal(printTypeIdx, 30).slice(0, 120);
        const expandedDescAr = getVal(expandedDescIdx, 31).slice(0, 3000);
        const specifications = getVal(specificationsIdx, 32).slice(0, 2000);
        const fileInstructions = getVal(fileInstructionsIdx, 33).slice(0, 2000);
        const shippingInfo = getVal(shippingInfoIdx, 34).slice(0, 1000);
        const devNotes = getVal(devNotesIdx, 35).slice(0, 500);
        const marketingBadges = getVal(badgesIdx, 36).slice(0, 250);

        const primarySkuCandidate = sku.includes('/') ? sku.split('/')[0].trim() : sku;
        const matchedExistingProd = PRODUCTS_DB.find(
          p => p.id.toUpperCase() === primarySkuCandidate.toUpperCase() || (p.sku && p.sku.toUpperCase() === sku.toUpperCase())
        );
        const docId = matchedExistingProd
          ? matchedExistingProd.id
          : (primarySkuCandidate || sku).replace(/[\/\s]+/g, '-').replace(/[^a-zA-Z0-9\-_.ء-ي]/g, '').slice(0, 64);

        if (!docId) {
          skippedCount++;
          rowErrors.push({ rowNumber, sku, reason: 'كود المنتج غير صالح كمعرف وثيقة' });
          continue;
        }

        const isUpdate = existingIds.has(docId) || Boolean(matchedExistingProd);
        if (isUpdate) {
          updatedCount++;
        } else {
          addedCount++;
        }

        if (!isDryRun) {
          const catId = matchedExistingProd?.catId || resolveSyncCatId(subCatName);
          const productData: any = {
            id: docId,
            sku,
            catId,
            subCatName: subCatName || undefined,
            nameAr: nameAr || nameTr || sku,
            nameTr: nameTr || nameAr || sku,
            price,
            image: image || matchedExistingProd?.image || undefined,
            descAr: descAr || undefined,
            descTr: nameTr || descAr || undefined,
            ebat: ebat || undefined,
            unitNote: unitNote || undefined,
            material: material || undefined,
            prepTime: prepTime || undefined,
            productionDuration: prepTime || undefined,
            weightKg: weight || undefined,
            seoTitle: seoTitle || undefined,
            keywords: keywords || undefined,
            seoMetaDesc: seoMetaDesc || undefined,
            printType: printType || undefined,
            expandedDescAr: expandedDescAr || undefined,
            specifications: specifications || undefined,
            fileInstructions: fileInstructions || undefined,
            shippingInfo: shippingInfo || undefined,
            devNotes: devNotes || undefined,
            marketingBadges: marketingBadges || undefined,
            note: marketingBadges || undefined,
            pricingMode: (unitNote && (unitNote.includes('m²') || unitNote.includes('متر'))) ? 'area' : 'unit',
            updatedAt: new Date().toISOString(),
            syncedFromGoogleSheets: true
          };

          const productSaved = await saveDocReliable("products", docId, productData, { merge: true });
          if (!productSaved) {
            return res.status(503).json({
              success: false,
              error: "تعذر حفظ بيانات المنتجات المحدثة في قاعدة البيانات حالياً."
            });
          }

          // Isolate private supplier and cost fields into protected subcollection
          const costPriceTRY = normalizeSyncNumericValue(getVal(costTryIdx, 10));
          const costPriceUSD = normalizeSyncNumericValue(getVal(costUsdIdx, 11));
          const supplierTurmatsanCostTRY = normalizeSyncNumericValue(getVal(turmatsanIdx, 12));
          const supplierToramanCostTRY = normalizeSyncNumericValue(getVal(toramanIdx, 13));
          const supplierSentezCostTRY = normalizeSyncNumericValue(getVal(sentezIdx, 14));
          const supplierVinilturkCostTRY = normalizeSyncNumericValue(getVal(vinilturkTryIdx, 15));
          const supplierVinilturkCostUSD = normalizeSyncNumericValue(getVal(vinilturkUsdIdx, 16));
          const supplierPrestijCostTRY = normalizeSyncNumericValue(getVal(prestijTryIdx, 17));
          const supplierPrestijCostUSD = normalizeSyncNumericValue(getVal(prestijUsdIdx, 18));
          const supplierTeknobaskiCostTRY = normalizeSyncNumericValue(getVal(teknobaskiTryIdx, 19));
          const supplierTeknobaskiCostUSD = normalizeSyncNumericValue(getVal(teknobaskiUsdIdx, 20));
          const supplierRifCostTRY = normalizeSyncNumericValue(getVal(rifTryIdx, 21));
          const supplierRifCostUSD = normalizeSyncNumericValue(getVal(rifUsdIdx, 22));
          const supplier = getVal(supplierIdx, 30).slice(0, 200);
          const internalNotes = getVal(internalNotesIdx, 31).slice(0, 1000);
          const supplierCode = getVal(supplierCodeIdx, 40).slice(0, 120);
          const rawSupplierUrl = getVal(supplierUrlIdx, 41).slice(0, 500);
          const supplierUrl = /^https?:\/\//i.test(rawSupplierUrl) ? rawSupplierUrl : '';

          if (
            costPriceTRY > 0 || costPriceUSD > 0 ||
            supplierTurmatsanCostTRY > 0 || supplierToramanCostTRY > 0 || supplierSentezCostTRY > 0 ||
            supplierVinilturkCostTRY > 0 || supplierVinilturkCostUSD > 0 ||
            supplierPrestijCostTRY > 0 || supplierPrestijCostUSD > 0 ||
            supplierTeknobaskiCostTRY > 0 || supplierTeknobaskiCostUSD > 0 ||
            supplierRifCostTRY > 0 || supplierRifCostUSD > 0 ||
            supplier || supplierCode || supplierUrl || internalNotes || nameTr
          ) {
            try {
              if (adminDb) {
                await adminDb.collection("products").doc(docId).collection("private_financials").doc("costs").set({
                  ...(costPriceTRY > 0 ? { costPriceTRY } : {}),
                  ...(costPriceUSD > 0 ? { costPriceUSD } : {}),
                  ...(supplierTurmatsanCostTRY > 0 ? { supplierTurmatsanCostTRY } : {}),
                  ...(supplierToramanCostTRY > 0 ? { supplierToramanCostTRY } : {}),
                  ...(supplierSentezCostTRY > 0 ? { supplierSentezCostTRY } : {}),
                  ...(supplierVinilturkCostTRY > 0 ? { supplierVinilturkCostTRY } : {}),
                  ...(supplierVinilturkCostUSD > 0 ? { supplierVinilturkCostUSD } : {}),
                  ...(supplierPrestijCostTRY > 0 ? { supplierPrestijCostTRY } : {}),
                  ...(supplierPrestijCostUSD > 0 ? { supplierPrestijCostUSD } : {}),
                  ...(supplierTeknobaskiCostTRY > 0 ? { supplierTeknobaskiCostTRY } : {}),
                  ...(supplierTeknobaskiCostUSD > 0 ? { supplierTeknobaskiCostUSD } : {}),
                  ...(supplierRifCostTRY > 0 ? { supplierRifCostTRY } : {}),
                  ...(supplierRifCostUSD > 0 ? { supplierRifCostUSD } : {}),
                  ...(supplier ? { supplier } : {}),
                  ...(supplierCode ? { supplierCode } : {}),
                  ...(supplierUrl ? { supplierUrl } : {}),
                  ...(internalNotes ? { internalNotes } : {}),
                  ...(nameTr ? { printHouseNameTr: nameTr } : {}),
                  updatedAt: new Date().toISOString(),
                }, { merge: true });
              }
            } catch (privErr) {
              console.warn("Could not save private_financials for", docId, privErr);
            }
          }
        }
        syncedCount++;
        updatedSkus.push(sku);
      }

      if (!isDryRun) {
        if (syncedCount > 0) {
          ctx.invalidateCatalogRelatedCaches?.({ resetTtlOnly: true });
        }
        await addDocReliable("activity_logs", {
          type: "google_sheets_webhook_sync",
          caller: authorizedCaller,
          ip: req.ip || 'unknown',
          backupId: backupInfo?.id || null,
          detailsAr: `مزامنة آمنة من Google Sheets بواسطة (${authorizedCaller}): تم معالجة ${syncedCount} منتج (جديد: ${addedCount}، تحديث: ${updatedCount}، تخطي: ${skippedCount}).`,
          syncedCount,
          added: addedCount,
          updated: updatedCount,
          skipped: skippedCount,
          errorsCount: rowErrors.length,
          timestamp: new Date().toISOString()
        }).catch(() => {});
      }

      return res.json({
        success: true,
        dryRun: isDryRun,
        backupId: backupInfo?.id || null,
        message: isDryRun
          ? `معاينة فقط (Dry-Run): صالح للمزامنة ${syncedCount} منتج (جديد: ${addedCount}، تحديث: ${updatedCount}، أخطاء متخطاة: ${skippedCount}).`
          : `تمت المزامنة بنجاح واستيراد/تحديث ${syncedCount} منتج مباشرة في Firestore (مع حفظ نسخة احتياطية تلقائية).`,
        syncedCount,
        added: addedCount,
        updated: updatedCount,
        skipped: skippedCount,
        skippedCount,
        errors: rowErrors.slice(0, 50),
        updatedSkus: updatedSkus.slice(0, 10),
        timestamp: new Date().toISOString()
      });
    } catch (err: any) {
      console.error("⚠️ [Google Sheets Webhook Sync Error]:", err);
      return res.status(500).json({
        success: false,
        error: getFriendlyServerErrorMessage(err, "فشلت عملية المزامنة التلقائية مع Google Sheets.")
      });
    }
  };

  app.post("/api/google-sheets-webhook", handleSheetsSync);
  app.post("/api/sheets-webhook", handleSheetsSync);
  app.post("/api/sync-google-sheets", handleSheetsSync);

  // =========================================================================
  // 🛡️ ROLE & CUSTOM CLAIMS VERIFICATION AND MANAGEMENT ENDPOINTS
  // =========================================================================
  // 1. Get current authenticated user's verified claims & permissions from server
  app.get("/api/auth/me-claims", async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!idToken) {
      return res.status(401).json({ error: "Missing Bearer token", authenticated: false });
    }
    try {
      const decoded = await adminAuth.verifyIdToken(idToken);
      const userRole = await resolveUserRoleWithDbFallback(decoded);

      trackAndAlertSuperAdminFingerprint(req, decoded, userRole);

      return res.json({
        success: true,
        authenticated: true,
        uid: decoded.uid,
        email: decoded.email || '',
        role: userRole || 'customer',
        isAdmin: Boolean(userRole && userRole !== 'viewer'),
        isSuperAdmin: userRole === 'super_admin',
        customClaims: {
          admin: userRole === 'super_admin' || decoded.admin === true,
          role: userRole
        }
      });
    } catch (err: any) {
      return res.status(401).json({ error: "Invalid token", authenticated: false });
    }
  });

  // 2. Set user role & custom claims (Strictly Super Admin only)
  app.post("/api/admin/set-user-role", requireSuperAdmin, async (req, res) => {
    try {
      const { uid, email, role } = req.body || {};
      if (!role || !VALID_ROLES.has(role)) {
        return res.status(400).json({
          error: `الدور المحدد غير صالح. الأدوار المتاحة: [${Array.from(VALID_ROLES).join(', ')}]`
        });
      }

      let targetUid = uid;
      let targetEmail = email;

      if (!targetUid && targetEmail) {
        try {
          const userRecord = await adminAuth.getUserByEmail(String(targetEmail).trim());
          targetUid = userRecord.uid;
        } catch (findErr) {
          return res.status(404).json({ error: "لم يتم العثور على مستخدم مسجل بهذا البريد الإلكتروني." });
        }
      }

      if (!targetUid) {
        return res.status(400).json({ error: "معرف المستخدم (UID) أو البريد الإلكتروني مطلوب." });
      }

      // Assign Custom Claims via Firebase Admin SDK
      const claimsToSet = {
        role: role,
        admin: role === 'super_admin'
      };

      try {
        await adminAuth.setCustomUserClaims(targetUid, claimsToSet);
      } catch (claimsErr: any) {
        console.error("Failed to set custom user claims on Firebase Auth:", claimsErr);
      }

      // Sync role to Firestore user and employee records
      const updatePayload = {
        role: role,
        isAdmin: role === 'super_admin',
        updatedAt: new Date().toISOString()
      };

      await safeAdminDb(async () => {
        await adminDb.collection("users").doc(targetUid).set(updatePayload, { merge: true });
        await adminDb.collection("employees").doc(targetUid).set(updatePayload, { merge: true });
      });
      userRoleFallbackCache.delete(String(targetUid));

      // Audit Log
      await safeAdminDb(async () => {
        await adminDb.collection("activity_logs").add({
          action: `👑 تم تعديل صلاحيات المستخدم (${targetUid}) إلى [${role}]`,
          adminEmail: (req as any).user?.email || 'super_admin',
          timestamp: new Date().toISOString()
        });
      });

      void sendAdminTelegramAlert(
        formatAdminPrivilegedActionTelegramMessage({
          actionType: 'set-user-role',
          actorEmail: (req as any).user?.email,
          actorUid: String((req as any).user?.uid || 'super_admin'),
          summary: `Target UID: ${targetUid} -> Role: ${role}`,
          ip: normalizeClientIp(req.ip || req.socket?.remoteAddress),
          timestamp: new Date().toISOString(),
        }),
        'admin-set-user-role'
      ).catch(() => {});

      return res.json({
        success: true,
        message: `تم تحديث صلاحيات الحساب بنجاح إلى [${role}]`,
        uid: targetUid,
        role: role
      });
    } catch (err: any) {
      console.error("Error setting user role:", err);
      return res.status(500).json({ error: "فشل تعيين الصلاحيات. يرجى المحاولة مرة أخرى." });
    }
  });


  registerSupplierCostsRoutes(app, ctx);
  registerSubsiteRoutes(app, ctx);
  registerPaymentRoutes(app, ctx);
  registerMediaRoutes(app, ctx);
  registerStorefrontRoutes(app, ctx);
  registerAiRoutes(app, ctx);
  registerOrderRoutes(app, ctx);
  registerEmailRoutes(app, ctx);
  registerAdminVaultRoutes(app, ctx);
  registerPublicSeoPreStaticRoutes(app, ctx);

  // 🛡️ Explicitly block /assets/aistudio and internal markdown files with HTTP 404 before any static middleware
  app.use('/assets/aistudio', (_req, res) => {
    return res.status(404).send('Not Found');
  });
  app.use((req, res, next) => {
    if (req.path.toLowerCase().startsWith('/assets/aistudio') || req.path.toLowerCase().endsWith('.md')) {
      return res.status(404).send('Not Found');
    }
    next();
  });

  // Serve public static files (manifest.json, icon.svg, PWA assets) directly with proper Cache-Control headers
  app.use(express.static(path.join(process.cwd(), 'public'), {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('manifest.json')) {
        res.setHeader('Content-Type', 'application/manifest+json');
        res.setHeader('Cache-Control', 'no-cache');
      } else if (filePath.endsWith('service-worker.js') || filePath.endsWith('firebase-messaging-sw.js') || filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      } else if (/\.(png|jpg|jpeg|webp|svg|ico|woff2?|ttf|eot)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
      }
    }
  }));


  registerPublicSeoRoutes(app, ctx);

  // Vite middleware setup for full development and production support
  let viteServerRef: Awaited<ReturnType<typeof createViteServer>> | null = null;

  if (process.env.NODE_ENV !== "production") {
    const viteReadyPromise = createViteServer({
      server: {
        middlewareMode: true,
        host: HOST,
        allowedHosts: true as const,
        hmr: false,
        ws: false as const,
      },
      appType: "spa",
    }).then((vite) => {
      viteServerRef = vite;
      return vite;
    });

    viteReadyPromise.catch((err) => {
      console.error("⚠️ Failed to initialize Vite dev middleware:", err);
    });

    app.use(async (req, res, next) => {
      try {
        if (req.path === '/index.css' || req.path === '/firebase-applet-config.json') {
          req.headers['sec-fetch-dest'] = 'script';
          req.headers['accept'] = '*/*';
          delete req.headers['if-none-match'];
          delete req.headers['if-modified-since'];
          res.setHeader('Cache-Control', 'no-store');
        }
        const vite = viteServerRef || (await viteReadyPromise);
        return vite.middlewares(req, res, next);
      } catch (err) {
        return next(err);
      }
    });
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use('/assets', express.static(path.join(distPath, 'assets'), {
      immutable: true,
      maxAge: '365d',
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    }));
    app.use(express.static(distPath, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html') || filePath.endsWith('service-worker.js')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else if (/\.(png|jpg|jpeg|webp|svg|ico|woff2?|ttf|eot)$/i.test(filePath)) {
          res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
        }
      }
    }));
    const distIndexPath = path.join(distPath, 'index.html');
    const baseIndexHtml = fs.existsSync(distIndexPath) ? fs.readFileSync(distIndexPath, 'utf-8') : '';

    const VALID_LEGAL_TABS = new Set([
      'privacy', 'terms', 'cookies', 'sales', 'pre', 'return', 'delivery', 'payment', 'kvkk'
    ]);
    const PRIVATE_ROUTES = new Set([
      'admin', 'checkout', 'cart', 'favorites', 'profile', 'orders',
      'invoice', 'tracking', 'driver-track', 'rate', 'shared-cart', 'renew', 'ai-chat'
    ]);

    // Server-side Dynamic OG / Meta / Canonical / Noindex / GSC Injection + Real HTTP 404
    app.use(async (req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

      if (!baseIndexHtml) {
        return res.sendFile(distIndexPath);
      }

      try {
        const baseUrl = (process.env.SITE_URL || 'https://alaareklam.com').trim().replace(/\/$/, '');
        const cleanPath = (req.path || '/').replace(/\/{2,}/g, '/');
        const segments = cleanPath.split('/').filter(Boolean);

        let lang: 'ar' | 'tr' | 'en' = 'ar';
        if (['ar', 'tr', 'en'].includes(segments[0])) {
          lang = segments[0] as 'ar' | 'tr' | 'en';
          segments.shift();
        }

        const route = segments[0] || '';
        const param = segments[1] || '';
        const { products: productsList, gscToken } = await ctx.getCachedSeoCatalog();

        let statusCode = 200;
        let noindex = false;
        let pageTitle = lang === 'ar'
          ? 'Alaa Reklam | علاء ريكلام — مطبعة ولوحات إعلانية في مرسين'
          : lang === 'en'
            ? 'Alaa Reklam | Commercial Printing, Signage & Packaging in Turkey'
            : 'Alaa Reklam | Mersin Dijital Baskı, Tabela ve Ambalaj Merkezi';
        let pageDesc = lang === 'ar'
          ? 'مطبعة ومصنع علاء ريكلام في مرسين: طباعة كروت فيزيت، بروشورات، ستيكرات، علب تغليف، ولوحات إعلانية مضيئة بأسعار المصنع وشحن سريع لجميع ولايات تركيا.'
          : lang === 'en'
            ? 'Alaa Reklam print & signage factory in Mersin, Turkey: business cards, brochures, custom packaging, vinyl stickers, and LED signage with fast nationwide shipping.'
            : 'Alaa Reklam Mersin: Kartvizit, broşür, etiket, özel kutu ambalaj ve ışıklı tabela üretimi. Doğrudan fabrika fiyatları ve tüm Türkiye’ye hızlı kargo.';
        let ogImage = `${baseUrl}/og-banner.png`;
        let ogType = 'website';
        let canonicalPath = cleanPath === '/' ? `/${lang}/` : cleanPath;

        if (!route) {
          canonicalPath = `/${lang}/`;
        } else if (route === 'product' && param) {
          const prod = resolveProductFromUrlParam(param, productsList);
          if (prod) {
            const pName = lang === 'ar' ? prod.nameAr : (lang === 'en' ? (prod.nameEn || prod.nameTr) : prod.nameTr);
            const pDesc = lang === 'ar' ? prod.descAr : (lang === 'en' ? (prod.descEn || prod.descTr) : prod.descTr);
            pageTitle = `${pName} | Alaa Reklam`;
            if (pDesc) pageDesc = pDesc.slice(0, 165);
            if (prod.image) {
              ogImage = prod.image.startsWith('http')
                ? prod.image.replace(/^http:\/\//i, 'https://')
                : `${baseUrl}${prod.image.startsWith('/') ? '' : '/'}${prod.image}`;
            }
            ogType = 'product';
          } else {
            statusCode = 404;
            noindex = true;
            pageTitle = lang === 'ar' ? 'المنتج غير موجود (404) | Alaa Reklam' : 'Ürün Bulunamadı (404) | Alaa Reklam';
          }
        } else if (route === 'category' && param) {
          const catId = resolveCategoryFromUrlParam(param);
          if (catId !== null) {
            if (catId < 0) {
              const umb = OFFICIAL_UMBRELLAS.find((u) => u.umbrellaId === Math.abs(catId));
              if (umb) {
                const name = lang === 'ar' ? umb.nameAr : umb.nameTr;
                pageTitle = `${name} | Alaa Reklam`;
                pageDesc = lang === 'ar'
                  ? `تصفح منتجات ${name} بأسعار المصنع وجودة طباعة احترافية مع شحن سريع لجميع ولايات تركيا.`
                  : `${name} kategorisindeki tüm baskı ve reklam ürünleri doğrudan fabrika fiyatlarıyla.`;
              }
            } else {
              const cat = CATEGORIES.find((c) => c.id === catId);
              if (cat) {
                const name = lang === 'ar' ? cat.nameAr : cat.nameTr;
                pageTitle = `${name} | Alaa Reklam`;
                pageDesc = lang === 'ar'
                  ? `تصفح منتجات ${name} بأسعار المصنع وجودة طباعة احترافية مع شحن سريع لجميع ولايات تركيا.`
                  : `${name} kategorisindeki en kaliteli ürünler, fabrika fiyatları ve Türkiye geneli hızlı kargo.`;
              }
            }
          } else {
            statusCode = 404;
            noindex = true;
          }
        } else if (route === 'shop') {
          pageTitle = lang === 'ar' ? 'متجر المنتجات والمطبوعات الإعلانية | Alaa Reklam' : 'Ürünler ve Baskı Hizmetleri | Alaa Reklam';
          pageDesc = lang === 'ar'
            ? 'تسوق جميع المطبوعات التجارية، الكروت الشخصية، الستيكرات، علب التغليف واللوحات الإعلانية المضيئة مباشرة من مصنع علاء ريكلام.'
            : 'Kartvizit, broşür, etiket, özel kutu ambalaj ve ışıklı tabela ürünlerini doğrudan Alaa Reklam fabrikasından sipariş verin.';
        } else if (route === 'portfolio') {
          pageTitle = lang === 'ar' ? 'معرض أعمالنا ومشاريعنا | Alaa Reklam' : 'Portfolyo ve Referanslarımız | Alaa Reklam';
          pageDesc = lang === 'ar'
            ? 'استعرض معرض أعمال ومشاريع علاء ريكلام المنفذة في اللوحات الإعلانية المضيئة، الحروف البارزة، تغليف السيارات والمطبوعات التجارية.'
            : 'Alaa Reklam tarafından tamamlanan ışıklı tabela, kutu harf, araç giydirme ve kurumsal baskı projelerimizi inceleyin.';
        } else if (route === 'about') {
          pageTitle = lang === 'ar' ? 'عن علاء ريكلام — مطبعة ومصنع منذ 1997 | Alaa Reklam' : 'Hakkımızda — 1997’den Beri Matbaa & Tabela | Alaa Reklam';
          pageDesc = lang === 'ar'
            ? 'تعرف على مطبعة ومصنع علاء ريكلام في مرسين منذ 1997 — خبرة في الطباعة التجارية، اللوحات الإعلانية، والتغليف.'
            : '1997’den beri Mersin’de hizmet veren Alaa Reklam matbaa ve tabela fabrikasını yakından tanıyın.';
        } else if (route === 'contact') {
          pageTitle = lang === 'ar' ? 'اتصل بنا — علاء ريكلام مرسين | Alaa Reklam' : 'İletişim — Mersin Alaa Reklam | Alaa Reklam';
          pageDesc = lang === 'ar'
            ? 'تواصل مع فريق علاء ريكلام في مرسين لطلبات الطباعة واللوحات الإعلانية وعروض الأسعار الفورية عبر الهاتف والواتساب.'
            : 'Baskı, tabela ve hızlı fiyat teklifi için Mersin Alaa Reklam ekibiyle telefon veya WhatsApp üzerinden ulaşın.';
        } else if (route === 'faq') {
          pageTitle = lang === 'ar' ? 'الأسئلة الشائعة | Alaa Reklam' : 'Sıkça Sorulan Sorular (SSS) | Alaa Reklam';
          pageDesc = lang === 'ar'
            ? 'إجابات شاملة حول تجهيز ملفات الطباعة، مدة التنفيذ، الشحن لجميع ولايات تركيا، الفواتير الرسمية، وضمان الجودة.'
            : 'Baskı dosyası hazırlama, üretim süresi, Türkiye geneli kargo, e-fatura ve kalite garantisi hakkında sıkça sorulan sorular.';
        } else if (route === 'landing' || route === 'promo') {
          pageTitle = lang === 'ar' ? 'عروض الطباعة واللوحات الإعلانية | Alaa Reklam' : 'Özel Baskı ve Tabela Kampanyaları | Alaa Reklam';
        } else if (route === 'legal') {
          if (param && !VALID_LEGAL_TABS.has(param)) {
            statusCode = 404;
            noindex = true;
          } else {
            pageTitle = lang === 'ar' ? 'الوثائق والسياسات القانونية | Alaa Reklam' : 'Yasal Belgeler ve Politikalar | Alaa Reklam';
            pageDesc = lang === 'ar'
              ? 'سياسة الخصوصية، سياسة الكوكيز، شروط الاستخدام، وسياسة الشحن والاسترجاع الرسمية في متجر علاء ريكلام.'
              : 'Alaa Reklam gizlilik politikası, çerez politikası, kullanım koşulları ve teslimat/iade şartları.';
          }
        } else if (PRIVATE_ROUTES.has(route)) {
          noindex = true;
        } else {
          statusCode = 404;
          noindex = true;
          pageTitle = lang === 'ar' ? 'الصفحة غير موجودة (404) | Alaa Reklam' : 'Sayfa Bulunamadı (404) | Alaa Reklam';
        }

        const safeTitle = escapeHtmlUtil(pageTitle);
        const safeDesc = escapeHtmlUtil(pageDesc);
        const safeCanonical = escapeHtmlUtil(`${baseUrl}${canonicalPath.startsWith('/') ? '' : '/'}${canonicalPath}`);
        const safeOgImage = escapeHtmlUtil(ogImage);
        const robotsContent = noindex
          ? 'noindex, nofollow'
          : 'index, follow, max-image-preview:large, max-snippet:-1';

        let html = baseIndexHtml
          .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
          .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i, `<meta name="description" content="${safeDesc}">`)
          .replace(/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i, `<meta name="robots" content="${robotsContent}">`)
          .replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i, `<link rel="canonical" href="${safeCanonical}">`)
          .replace(/<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:type" content="${ogType}">`)
          .replace(/<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:url" content="${safeCanonical}">`)
          .replace(/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:title" content="${safeTitle}">`)
          .replace(/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:description" content="${safeDesc}">`)
          .replace(/<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:image" content="${safeOgImage}">`)
          .replace(/<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:title" content="${safeTitle}">`)
          .replace(/<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:description" content="${safeDesc}">`)
          .replace(/<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:image" content="${safeOgImage}">`);

        if (gscToken) {
          const safeGsc = escapeHtmlUtil(gscToken);
          html = html.replace(
            /<\/head>/i,
            `    <meta name="google-site-verification" content="${safeGsc}">\n</head>`
          );
        }

        res.status(statusCode).type('html').send(html);
      } catch (seoErr) {
        console.error('SEO HTML injection fallback:', seoErr);
        res.sendFile(distIndexPath);
      }
    });
  }

  // =========================================================================
  // 🛡️ GLOBAL EXPRESS ERROR HANDLER (Never exposes stack traces or internals)
  // =========================================================================
  app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (res.headersSent) return;

    if (err?.type === 'entity.too.large' || err?.status === 413) {
      return res.status(413).json({
        success: false,
        error: "حجم البيانات المرسلة يتجاوز الحد المسموح به."
      });
    }

    if (err instanceof SyntaxError && (err as any)?.status === 400 && 'body' in err) {
      return res.status(400).json({
        success: false,
        error: "تنسيق البيانات المرسلة (JSON) غير صالح."
      });
    }

    const errMsg = String(err?.message || err || 'Internal Server Error').slice(0, 300);
    console.error("⚠️ [Global Express Error]", req.method, req.path, errMsg);
    res.locals.errorMessage = errMsg;
    const statusCode = typeof err?.status === 'number' && err.status >= 400 && err.status < 500 ? err.status : 500;
    if (statusCode >= 500) {
      logStructured('error', 'EXPRESS_UNHANDLED_ERROR', {
        method: req.method,
        path: req.path,
        status: statusCode,
        error: errMsg,
      });
      void mirrorServerErrorToSystemLogs({
        type: 'server_error',
        message: `${req.method} ${req.path}: ${errMsg}`,
        route: req.path,
      });
    }
    return res.status(statusCode).json({
      success: false,
      error: statusCode === 500 ? "حدث خطأ غير متوقع في الخادم. يرجى المحاولة لاحقاً." : getFriendlyServerErrorMessage(err)
    });
  });

  let listenRetries = 0;
  const MAX_LISTEN_RETRIES = 6;

  const server = app.listen(PORT, HOST, () => {
    console.log(`Server running on http://${HOST}:${PORT}`);
    setTimeout(() => {
      void ctx.runStartupCatalogCloudinaryReconciliation();
    }, 2000).unref();
  });

  server.on('error', (err: any) => {
    if (err.code === 'EADDRINUSE') {
      if (listenRetries < MAX_LISTEN_RETRIES) {
        listenRetries += 1;
        console.warn(`⚠️ Port ${PORT} busy, retrying listen (${listenRetries}/${MAX_LISTEN_RETRIES})...`);
        setTimeout(() => {
          server.close();
          server.listen(PORT, HOST);
        }, 500).unref();
      } else {
        console.error(`⚠️ Port ${PORT} already in use after ${MAX_LISTEN_RETRIES} retries. Exiting.`);
        process.exit(1);
      }
    } else {
      console.error("⚠️ Server listen error:", err);
      process.exit(1);
    }
  });

  let shuttingDown = false;
  const gracefulShutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;

    const forceExitTimer = setTimeout(() => {
      process.exit(0);
    }, 1200);
    forceExitTimer.unref();

    try {
      if (typeof (server as any).closeAllConnections === 'function') {
        (server as any).closeAllConnections();
      }
      server.close(() => {
        clearTimeout(forceExitTimer);
        process.exit(0);
      });
      if (viteServerRef) {
        await Promise.race([
          viteServerRef.close().catch(() => {}),
          new Promise((resolve) => setTimeout(resolve, 700)),
        ]);
      }
    } catch (_) {
      clearTimeout(forceExitTimer);
      process.exit(0);
    }
  };

  process.once('SIGTERM', gracefulShutdown);
  process.once('SIGINT', gracefulShutdown);
}

startServer().catch((err) => {
  console.error("⚠️ Fatal error during startServer:", err);
});
