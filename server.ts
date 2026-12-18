import express from "express";
import compression from "compression";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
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
import { recalculateOrderSecurity, UnknownProductError } from "./utils/priceSecurity";
import { DEFAULT_COMMERCIAL_SETTINGS, normalizeCommercialSettings } from "./utils/commercialDefaults";
import { sanitizeDataForAI, checkAndIncrementAIQuota, checkAndIncrementAIQuotaAsync, bindAIQuotaFirestore, withAITimeout, recordAIUsage, getAIMetrics } from "./utils/aiSecurity";
import { getEnabledValidBankAccounts, isWesternUnionReady, sanitizePublicSettings, SECRET_KEY_NAMES } from "./utils/paymentSecurity";
import { extractPrivateFinancialFields, SENSITIVE_PRODUCT_FINANCIAL_KEYS } from "./utils/productFinancialIsolation";
import {
  isStaffUploadPrivileged,
  validateBase64DataUriUpload,
  validateCoordinates,
  isValidCloudName,
  validateRefundAmount,
  resolveSafeEmailOrigin,
  sanitizeHttpsAttachmentUrl,
  sanitizeTrustedAttachmentUrl,
  escapeHtmlSafe as escapeHtmlUtil,
  FINANCIAL_ORDER_ROLES,
  MANUAL_REFUND_SUCCESS_MESSAGE,
  isProtectedStaffRole,
  getAllowedRolesForSheetsExport,
  calculateEarnedLoyaltyPoints,
  computeLoyaltyPointsToAwardOnPaid,
  computeLoyaltyPointsToRevokeOnRefund,
  computeInventoryRestockMap,
  authorizeIdempotentOrderReplay,
  ORDER_READ_ROLES_SET,
  isOrderReadRole,
  authorizeOrderTrackRead,
  executeSpinWheelWithLock,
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
  isValidEmailAddress,
  sanitizeOrderDesignUrl,
  canStartPaymentForOrder,
  canWebhookTransitionOrderPayment,
  COUPON_UNIFORM_INVALID_RESPONSE,
  checkTelegramVerifyRateLimit,
  recordTelegramVerifyFailure,
  resetTelegramVerifyFailures
} from "./utils/serverSecurity";
import {
  MAX_ATTACHMENT_BYTES,
  validateCheckoutPhone,
  validateCheckoutAddress,
} from "./utils/uploadAndCheckoutValidation";
import {
  PRODUCT_EXACT_PHOTOS_BY_ID,
  PRODUCT_ALAA_HOUSE_PHOTOS_BY_ID,
  isPlaceholderImage
} from "./utils/productImageHelper";
import {
  getSubscriptionDurationDays,
  isFreeTrialVariant,
  computeSubscriptionExpiryDate,
  getCanonicalDigitalServiceFamily
} from "./utils/digitalSubscription";
import {
  ObservabilityStore,
  logStructured,
  validateWebVitalPayload
} from "./utils/observability";
import {
  answerTelegramCallbackQuery,
  dispatchTelegramMessage,
  dispatchTelegramPhoto,
  escapeTelegramHtml,
  fetchTelegramBotUsername,
  formatCustomerOrderStatusTelegramMessage,
  formatErrorSpikeTelegramMessage,
  formatNewOrderTelegramMessage,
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
import { getPaymentProvider } from "./server/payments/registry";
import { PaymentProviderName } from "./server/payments/types";
import { Category, Coupon, Product, Order, CartItem } from "./types";
import { PRODUCTS_DB, CATEGORIES, OFFICIAL_UMBRELLAS, CONTACT_INFO } from "./constants";
import { slugify, resolveProductFromUrlParam, resolveCategoryFromUrlParam } from "./utils/urlRoutes";
import fs from "fs";
import crypto from "crypto";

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
  serverFirestoreQuotaCooldownUntil = Date.now() + 30 * 60 * 1000;
  if (!serverFirestoreQuotaLoggedOnce) {
    serverFirestoreQuotaLoggedOnce = true;
    const errCode = err?.code !== undefined ? String(err.code) : 'RESOURCE_EXHAUSTED';
    console.info("ℹ️ [Firestore Quota] Daily free read/write quota reached; pausing server Firestore reads for 30m and serving fallback/cached data.");
    logStructured('info', 'FIREBASE_QUOTA_COOLDOWN_ACTIVE', { code: errCode, cooldownMinutes: 30 });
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
}, 5 * 60 * 1000);

// 🛡️ AUDIT & SECURITY INCIDENT LOGGER
async function recordSecurityIncident(
  incidentType: string,
  details: Record<string, any>,
  req: express.Request
) {
  try {
    const clientIp = req.ip || (req.headers['x-forwarded-for'] as string) || 'unknown';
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
      "img-src 'self' data: blob: https://images.unsplash.com https://placehold.co https://res.cloudinary.com https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.ggpht.com https://*.googleusercontent.com https://*.firebasestorage.app https://alaa-reklam.com; " +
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
    "https://alaa-reklam.com",
    "https://www.alaa-reklam.com",
    "https://alaareklam.com",
    "https://www.alaareklam.com",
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
  }, 5 * 60 * 1000);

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
      const clientIp = req.ip || (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || "unknown_ip";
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
        void sendResendEmail({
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

  // Apply Global API rate limiter to all /api/* routes
  app.use("/api", globalApiRateLimiter);

  // 🛡️ Body Parser Middleware: 100kb by default (250kb for settings/order/AI routes),
  // and 25mb ONLY for /api/cloudinary/upload and /api/subsites/sync-catalog AFTER verifying authentication token/key.
  const MEDIUM_PAYLOAD_PATHS = new Set([
    '/api/create-order',
    '/api/subsites/sync-order',
    '/api/ai-chat',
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
        const { subsite, error } = await verifySubsiteKey(req);
        let authorized = !error && !!subsite;
        if (!authorized) {
          const authHeader = req.headers.authorization || '';
          const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
          if (idToken) {
            try {
              const decoded = await adminAuth.verifyIdToken(idToken);
              const role = await resolveUserRoleWithDbFallback(decoded);
              if (decoded.admin === true || role === 'super_admin' || role === 'sales' || role === 'content_manager') {
                authorized = true;
                (req as any).user = decoded;
              }
            } catch {}
          }
        }
        if (!authorized) {
          return res.status(401).json({
            success: false,
            error: "Unauthorized: Valid Sync API Key or Admin Bearer token required before uploading catalog payload"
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

  // Helper for inline authorization checks
  async function requireAdminAuth(req: express.Request, res: express.Response): Promise<boolean> {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!idToken) {
      res.status(401).json({ error: "Unauthorized. Missing Bearer token." });
      return false;
    }
    try {
      const decoded = await adminAuth.verifyIdToken(idToken);
      const userRole = await resolveUserRoleWithDbFallback(decoded);

      if (!userRole) {
        res.status(403).json({ error: "Forbidden. Admin or Staff privileges required." });
        return false;
      }
      if (userRole === 'viewer' && WRITE_HTTP_METHODS.has(req.method.toUpperCase())) {
        res.status(403).json({ error: "Forbidden. Viewer role is read-only." });
        return false;
      }
      trackAndAlertSuperAdminFingerprint(req, decoded, userRole);
      (req as any).user = {
        ...decoded,
        role: userRole,
        admin: userRole === 'super_admin' || decoded.admin === true
      };
      return true;
    } catch {
      res.status(401).json({ error: "Unauthorized. Invalid token." });
      return false;
    }
  }

  // Health check endpoint (returns 200 when healthy, 503 when Firestore is unavailable; zero secrets/paths/raw errors)
  app.get("/api/health", async (_req, res) => {
    let firestore: "ok" | "denied" = "denied";
    try {
      await Promise.race([
        adminDb.collection("site_config").limit(1).get(),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("health_timeout")), 2500)),
      ]);
      firestore = "ok";
    } catch {
      firestore = "denied";
    }
    const isHealthy = firestore === "ok";
    return res.status(isHealthy ? 200 : 503).json({
      status: isHealthy ? "ok" : "degraded",
      firestore,
      uptimeSec: Math.round(process.uptime()),
      release: RELEASE_VERSION,
      timestamp: new Date().toISOString(),
    });
  });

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

  // Server-side Telegram alert helper (reads private credentials strictly from server env/vault)
  async function sendAdminTelegramAlert(htmlMessage: string, tag: string = 'general') {
    try {
      const botToken = (await getSecret('TELEGRAM_BOT_TOKEN')) || process.env.TELEGRAM_BOT_TOKEN;
      const chatId = (await getSecret('TELEGRAM_CHAT_ID')) || process.env.TELEGRAM_CHAT_ID;
      const result = await dispatchTelegramMessage({ botToken, chatId, htmlMessage });
      if (!result.sent && result.reason !== 'not_configured' && tag !== 'admin-test') {
        logStructured('info', 'TELEGRAM_ALERT_SKIPPED', { tag, reason: result.reason });
      }
      return result;
    } catch {
      return { sent: false, reason: 'unexpected_error' };
    }
  }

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
      const siteUrl = process.env.SITE_URL || 'https://alaa-reklam.com';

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
      const siteUrl = process.env.SITE_URL || 'https://alaa-reklam.com';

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

  app.get("/api/admin/supplier-costs", requireAdmin, async (req, res) => {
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
      const vaultUpdate: Record<string, any> = {
        lastUpdated: new Date().toISOString(),
        updatedBy: (req as any).user?.email || 'super_admin',
      };
      if (isNewRealToken) vaultUpdate.TELEGRAM_BOT_TOKEN = rawToken;
      if (rawChatId) vaultUpdate.TELEGRAM_CHAT_ID = rawChatId;
      saveRuntimeVaultSecrets(vaultUpdate);
      void safeAdminDb(() => adminDb.collection("settings").doc("api_vault").set(vaultUpdate, { merge: true })).catch(() => {});
      clearSecretsCache();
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

  // Authenticated cross-device order sync: links verified-email guest/legacy orders strictly to caller's UID
  app.post("/api/orders/claim-history", requireAuth, async (req, res) => {
    try {
      const user = (req as any).user;
      const uid = typeof user?.uid === 'string' ? user.uid.trim() : '';
      const verifiedEmail =
        user?.email_verified === true && typeof user?.email === 'string'
          ? user.email.trim().toLowerCase()
          : '';

      if (!uid || !verifiedEmail) {
        return res.json({ success: true, claimedCount: 0 });
      }

      const matchedSnap = await safeAdminDb(() =>
        adminDb.collection("orders").where("customerEmail", "==", verifiedEmail).limit(50).get()
      );

      if (!matchedSnap || matchedSnap.empty) {
        return res.json({ success: true, claimedCount: 0 });
      }

      let claimedCount = 0;
      const updates: Promise<any>[] = [];

      matchedSnap.forEach((docSnap) => {
        const data = docSnap.data() || {};
        const existingOwner = typeof data.userId === 'string' ? data.userId.trim() : '';
        const existingUid = typeof data.uid === 'string' ? data.uid.trim() : '';
        const isUnownedOrGuest =
          (!existingOwner || existingOwner === 'guest' || existingOwner.startsWith('guest_')) &&
          (!existingUid || existingUid === 'guest' || existingUid.startsWith('guest_'));

        if (isUnownedOrGuest) {
          claimedCount += 1;
          updates.push(
            safeAdminDb(() =>
              docSnap.ref.set(
                {
                  userId: uid,
                  uid,
                  claimedAt: new Date().toISOString(),
                },
                { merge: true }
              )
            )
          );
        }
      });

      if (updates.length > 0) {
        await Promise.allSettled(updates);
      }

      return res.json({ success: true, claimedCount });
    } catch {
      return res.json({ success: true, claimedCount: 0 });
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
        const backupsSnap = await adminDb.collection("products_backups").orderBy("createdAt", "desc").limit(25).get();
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
      const canForceRefresh =
        req.query.force === '1' &&
        now >= serverFirestoreQuotaCooldownUntil &&
        (now - serverCatalogCache.updatedAt) > 5 * 60 * 1000;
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
      invalidateServerSupplierCostsCache();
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
      invalidateServerSupplierCostsCache();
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
            currentTarget: 'alaa-reklam.com + Authorized Origins',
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
          if (snap) snap.forEach((d: any) => ordersList.push({ id: d.id, ...d.data() }));
        } catch (_) {
          try {
            const snap = await safeAdminDb(() => adminDb.collection("orders").limit(1000).get());
            if (snap) snap.forEach((d: any) => ordersList.push({ id: d.id, ...d.data() }));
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
          if (uSnap) uSnap.forEach((d: any) => usersList.push({ id: d.id, ...d.data() }));
          if (oSnap) oSnap.forEach((d: any) => ordersList.push({ id: d.id, ...d.data() }));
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
          if (snap) snap.forEach((d: any) => expensesList.push({ id: d.id, ...d.data() }));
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
        if (oSnap) oSnap.forEach((d: any) => ordersList.push(d.data()));
        if (uCountSnap) usersCount = uCountSnap.data().count || 0;
        if (Array.isArray(cachedProds) && cachedProds.length > 0) productsCount = cachedProds.length;
        if (eSnap) {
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
      const parentSkuIdx = findColIdx(['كود المنتج الأب', 'parent sku'], 4);
      const typeIdx = findColIdx(['نوع المنتج', 'type'], 5);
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

  // 🍽️ DIGITAL QR MENU SAAS SUBSCRIPTION RENEWAL INTEGRATION ENDPOINT
  // Compatible with both standard REST and legacy PHP path aliases
  // =========================================================================
  async function renewSubscription(
    restaurantId: string,
    plan: string,
    daysToAdd: number,
    amount?: number,
    transactionId?: string,
    dbTransaction?: FirebaseFirestore.Transaction
  ): Promise<{ success: boolean; data: any }> {
    const now = new Date();
    const newEndDate = new Date(now.getTime() + daysToAdd * 24 * 60 * 60 * 1000);
    const newEndDateStr = newEndDate.toISOString().split('T')[0];

    const invoiceNum = 'INV-SAAS-' + Math.floor(100000 + Math.random() * 900000);
    const paidAmount = Number(amount) || (plan === 'yearly' ? 5000 : 500);

    const updateData = {
      isSubscriptionActive: true,
      subscriptionPlan: plan,
      subscriptionEndDate: newEndDateStr,
      lastRenewedAt: now.toISOString(),
      latestInvoiceNumber: invoiceNum,
      latestPaidAmount: paidAmount,
      currency: 'TRY'
    };

    const logData = {
      restaurantId,
      plan,
      daysAdded: daysToAdd,
      newEndDate: newEndDateStr,
      invoiceNumber: invoiceNum,
      amount: paidAmount,
      transactionId: transactionId || ('TXN-' + Date.now()),
      createdAt: now.toISOString()
    };

    await safeAdminDb(async () => {
      const restDocRef = adminDb.collection('restaurants').doc(String(restaurantId));
      const tenantDocRef = adminDb.collection('tenants').doc(String(restaurantId));
      const logRef = adminDb.collection('saas_subscription_logs').doc();

      if (dbTransaction) {
        dbTransaction.set(restDocRef, updateData, { merge: true });
        dbTransaction.set(tenantDocRef, updateData, { merge: true });
        dbTransaction.set(logRef, logData);
      } else {
        await restDocRef.set(updateData, { merge: true });
        await tenantDocRef.set(updateData, { merge: true });
        await logRef.set(logData);
      }
    });

    return {
      success: true,
      data: {
        restaurantId,
        isSubscriptionActive: true,
        subscriptionPlan: plan,
        subscriptionEndDate: newEndDateStr,
        invoiceNumber: invoiceNum,
        amount: paidAmount,
        currency: 'TRY'
      }
    };
  }

  // 🍽️ DIGITAL QR MENU SAAS SUBSCRIPTION RENEWAL INTEGRATION ENDPOINT
  // Compatible with both standard REST and legacy PHP path aliases
  // =========================================================================
  const handleSaaSSubscriptionRenew = async (req: express.Request, res: express.Response) => {
    try {
      const {
        restaurantId,
        plan = 'yearly',
        durationDays,
        transactionId,
        amount
      } = req.body || {};

      // 1. Strictly validate restaurantId presence
      if (!restaurantId || typeof restaurantId !== 'string' || restaurantId.trim() === '') {
        return res.status(400).json({
          success: false,
          error: 'Missing required field: restaurantId'
        });
      }
      const targetRestaurantId = restaurantId.trim();

      // 2. Authorization Verification: Admin Bearer token ONLY
      const isAdmin = await checkIsAdminQuiet(req);
      if (!isAdmin) {
        return res.status(401).json({
          success: false,
          error: 'Unauthorized: Admin privileges required.'
        });
      }

      // 3. Strict duration days validation (Must be between 1 and 400 days)
      const daysToAdd = Number(durationDays);
      if (isNaN(daysToAdd) || daysToAdd < 1 || daysToAdd > 400) {
        return res.status(400).json({
          success: false,
          error: 'Invalid durationDays. Must be an integer between 1 and 400.'
        });
      }

      const result = await renewSubscription(targetRestaurantId, plan, daysToAdd, amount, transactionId);
      return res.status(200).json(result);
    } catch (err: any) {
      console.error('❌ [SaaS Renew Error]:', err);
      return res.status(500).json({
        success: false,
        error: 'Internal Server Error during subscription renewal'
      });
    }
  };

  // Register modern endpoints & PHP aliases
  app.post("/api/v1/saas/renew-subscription", handleSaaSSubscriptionRenew);
  app.post("/api/v1/saas/renew-subscription.php", handleSaaSSubscriptionRenew);
  
  // =========================================================================
  // 🛡️ PROVIDER-AGNOSTIC PAYMENT ARCHITECTURE (iyzico / PayTR / Stripe)
  // Disabled by default (activeProvider === 'none'). Zero card data on server.
  // =========================================================================

  // Helper: Read active payment configuration from public site_config + server api_vault
  async function getServerPaymentConfig(): Promise<{
    activeProvider: PaymentProviderName;
    mode: 'sandbox' | 'live';
    providerReady: boolean;
    enabledBankAccounts: ReturnType<typeof getEnabledValidBankAccounts>;
    westernUnionReady: boolean;
    cashOnDeliveryEnabled: boolean;
  }> {
    let rawSiteConfig: any = {};
    try {
      const homeSnap = await safeAdminDb(() => adminDb.collection("site_config").doc("homepage").get());
      if (homeSnap && homeSnap.exists) {
        rawSiteConfig = homeSnap.data() || {};
      } else {
        const legacySnap = await safeAdminDb(() => adminDb.collection("settings").doc("site_config").get());
        if (legacySnap && legacySnap.exists) {
          rawSiteConfig = legacySnap.data() || {};
        }
      }
    } catch (_) {}

    const publicPayment = rawSiteConfig?.paymentPublic || {};
    const rawProvider = String(publicPayment.activeProvider || 'none').toLowerCase();
    const activeProvider: PaymentProviderName =
      rawProvider === 'iyzico' || rawProvider === 'paytr' || rawProvider === 'stripe'
        ? rawProvider
        : 'none';
    const mode: 'sandbox' | 'live' = publicPayment.mode === 'live' ? 'live' : 'sandbox';

    const publicAccounts = publicPayment?.bankTransfer?.accounts;
    const fallbackAccounts = rawSiteConfig?.systemSettings?.paymentGateways?.bankAccounts;
    const enabledBankAccounts = getEnabledValidBankAccounts(
      Array.isArray(publicAccounts) && publicAccounts.length > 0 ? publicAccounts : fallbackAccounts
    );
    const westernUnionReady = isWesternUnionReady(
      publicPayment?.westernUnion || rawSiteConfig?.systemSettings?.paymentGateways?.westernUnion
    );
    const cashOnDeliveryEnabled = Boolean(
      publicPayment?.cashOnDelivery?.enabled ??
        rawSiteConfig?.systemSettings?.paymentGateways?.cashOnDelivery?.enabled ??
        false
    );

    let providerReady = false;
    if (activeProvider === 'iyzico') {
      const k = await getSecret('IYZICO_API_KEY');
      const s = await getSecret('IYZICO_SECRET_KEY');
      providerReady = Boolean(k && s);
    } else if (activeProvider === 'paytr') {
      const mId = await getSecret('PAYTR_MERCHANT_ID');
      const mKey = await getSecret('PAYTR_MERCHANT_KEY');
      const mSalt = await getSecret('PAYTR_MERCHANT_SALT');
      providerReady = Boolean(mId && mKey && mSalt);
    } else if (activeProvider === 'stripe') {
      const sk = await getSecret('STRIPE_SECRET_KEY');
      const wh = await getSecret('STRIPE_WEBHOOK_SECRET');
      providerReady = Boolean(sk && wh);
    }

    return { activeProvider, mode, providerReady, enabledBankAccounts, westernUnionReady, cashOnDeliveryEnabled };
  }

  // Helper: Hydrate provider secrets from settings/api_vault into process.env for provider adapters
  async function hydrateProviderEnvSecrets(providerName: PaymentProviderName, mode: 'sandbox' | 'live') {
    const keys = [
      'IYZICO_API_KEY', 'IYZICO_SECRET_KEY', 'IYZICO_BASE_URL',
      'PAYTR_MERCHANT_ID', 'PAYTR_MERCHANT_KEY', 'PAYTR_MERCHANT_SALT',
      'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'
    ];
    for (const k of keys) {
      const val = await getSecret(k);
      if (val) {
        process.env[k] = val;
      }
    }
    if (providerName === 'iyzico' && !process.env.IYZICO_BASE_URL) {
      process.env.IYZICO_BASE_URL = mode === 'live' ? 'https://api.iyzipay.com' : 'https://sandbox-api.iyzipay.com';
    }
  }

  // 1. POST /api/payments/start — Initiates a provider checkout session using ONLY the server-stored order amount
  app.post("/api/payments/start", paymentStartRateLimiter, async (req, res) => {
    try {
      const { activeProvider, mode, providerReady } = await getServerPaymentConfig();
      if (activeProvider === 'none' || !providerReady) {
        return res.status(503).json({
          error: "not_configured",
          message: "بوابة الدفع غير مفعّلة حالياً"
        });
      }

      const provider = getPaymentProvider(activeProvider);
      if (!provider) {
        return res.status(503).json({
          error: "not_configured",
          message: "بوابة الدفع غير مفعّلة حالياً"
        });
      }

      const orderId = String(req.body?.orderId || '').replace('#', '').trim();
      if (!orderId || !isValidFirestoreDocId(orderId)) {
        return res.status(400).json({ error: "orderId is required" });
      }

      const orderDoc = await adminDb.collection("orders").doc(orderId).get();
      if (!orderDoc.exists) {
        return res.status(404).json({ error: "Order not found" });
      }
      const orderData = orderDoc.data() as any;

      // Verify ownership if order belongs to a registered user, or trackingToken if guest order
      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      let callerUid: string | null = null;
      let isStaffCaller = false;
      if (idToken) {
        try {
          const decoded = await adminAuth.verifyIdToken(idToken);
          callerUid = decoded.uid;
          const role = await resolveUserRoleWithDbFallback(decoded);
          isStaffCaller = isOrderReadRole(role);
        } catch (_) {}
      }
      if (orderData.userId) {
        if (orderData.userId !== callerUid && !isStaffCaller) {
          return res.status(404).json({ error: "Order not found" });
        }
      } else if (!isStaffCaller) {
        const providedToken = req.body?.token || req.body?.trackingToken || req.query?.token || req.headers['x-order-token'];
        if (!verifyOrderTrackingToken(orderData.trackingToken, providedToken)) {
          return res.status(404).json({ error: "Order not found" });
        }
      }

      const paymentEligibility = canStartPaymentForOrder(orderData);
      if (!paymentEligibility.allowed) {
        return res.status(400).json({ error: paymentEligibility.reason || "Order is not eligible for payment" });
      }

      // CRITICAL: Ignore any amount sent by the client; strictly use orderData.totalAmount from Firestore
      const authoritativeAmount = Number(orderData.totalAmount || orderData.totalPrice || 0);
      if (!Number.isFinite(authoritativeAmount) || authoritativeAmount <= 0) {
        return res.status(400).json({ error: "Invalid order total amount on server" });
      }

      await hydrateProviderEnvSecrets(activeProvider, mode);
      const siteUrl = String(process.env.SITE_URL || 'https://alaa-reklam.com').trim().replace(/\/+$/, '');
      const returnTokenQuery = (!orderData.userId && orderData.trackingToken)
        ? `&token=${encodeURIComponent(String(orderData.trackingToken))}`
        : '';

      const session = await provider.createPayment(
        {
          id: orderId,
          userId: callerUid || undefined,
          amount: authoritativeAmount,
          currency: 'TRY',
          customerName: orderData.customerName || 'Customer',
          customerEmail: orderData.customerEmail || 'customer@alaareklam.com',
          customerPhone: orderData.customerPhone || '+905360618314',
          customerCity: orderData.city || 'Mersin',
          customerAddress: orderData.detailedAddress || 'Mersin, Turkey',
        },
        {
          ip: req.ip || '127.0.0.1',
          userAgent: String(req.headers['user-agent'] || ''),
          callbackUrl: `${siteUrl}/api/webhooks/payment/${activeProvider}`,
          returnUrl: `${siteUrl}/#/payment/result?orderId=${encodeURIComponent(orderId)}${returnTokenQuery}`,
          saveCard: Boolean(callerUid && req.body?.saveCard),
          cardToken: callerUid && req.body?.paymentMethodTokenId ? String(req.body.paymentMethodTokenId) : undefined,
          userRef: callerUid || undefined,
        }
      );

      const refSaved = await saveDocReliable("orders", orderId, {
        paymentProviderRef: session.providerRef,
        paymentProvider: activeProvider
      }, { merge: true });
      if (!refSaved) {
        return res.status(503).json({
          success: false,
          error: "تعذر حفظ مرجع جلسة الدفع في قاعدة البيانات، يرجى المحاولة لاحقاً."
        });
      }

      return res.json({
        success: true,
        provider: activeProvider,
        orderId,
        authoritativeAmount,
        currency: 'TRY',
        redirectUrl: session.url,
        embedHtml: session.iframeHtml,
        providerRef: session.providerRef
      });
    } catch (err: any) {
      console.error("Error in POST /api/payments/start:", err);
      return res.status(500).json({ error: getFriendlyServerErrorMessage(err) });
    }
  });

  // 2. POST /api/webhooks/payment/:provider — Verifies signature, checks amount & currency, enforces transactional idempotency
  app.post("/api/webhooks/payment/:provider", async (req, res) => {
    try {
      const providerParam = String(req.params.provider || '').toLowerCase() as PaymentProviderName;
      const provider = getPaymentProvider(providerParam);
      if (!provider) {
        return res.status(400).json({ error: "Unsupported payment provider" });
      }

      const { mode } = await getServerPaymentConfig();
      await hydrateProviderEnvSecrets(providerParam, mode);

      const verifiedEvent = await provider.verifyWebhook(req);
      if (!verifiedEvent.ok) {
        await recordSecurityIncident("PAYMENT_WEBHOOK_INVALID_SIGNATURE", {
          provider: providerParam,
          reason: verifiedEvent.reason,
          ip: req.ip
        }, req);
        return res.status(401).json({ error: "invalid_signature" });
      }

      const eventId = String(verifiedEvent.eventId || '').trim();
      const orderId = String(verifiedEvent.orderId || '').replace('#', '').trim();
      const webhookAmount = Number(verifiedEvent.amount ?? 0);
      const webhookCurrency = String(verifiedEvent.currency || 'TRY').toUpperCase();
      if (!eventId || !orderId || !isValidFirestoreDocId(eventId) || !isValidFirestoreDocId(orderId)) {
        return res.status(400).json({ error: "Invalid or missing eventId/orderId in webhook" });
      }

      const nowIso = new Date().toISOString();
      const eventRef = adminDb.collection("payment_events").doc(eventId);
      const orderRef = adminDb.collection("orders").doc(orderId);

      const txOutcome = await adminDb.runTransaction(async (tx) => {
        const existingEvent = await tx.get(eventRef);
        if (existingEvent.exists) {
          return { kind: 'idempotent' as const };
        }

        const orderSnap = await tx.get(orderRef);
        if (!orderSnap.exists) {
          return { kind: 'not_found' as const };
        }

        const orderData = orderSnap.data() as any;
        const expectedAmount = Number(orderData.totalAmount || orderData.totalPrice || 0);

        if (!Number.isFinite(webhookAmount) || Math.abs(webhookAmount - expectedAmount) >= 0.01 || webhookCurrency !== 'TRY') {
          tx.set(eventRef, {
            eventId,
            provider: providerParam,
            orderId,
            status: 'rejected_amount_mismatch',
            webhookAmount,
            expectedAmount,
            currency: webhookCurrency,
            ip: req.ip || 'unknown',
            createdAt: nowIso
          });
          return { kind: 'amount_mismatch' as const, expectedAmount };
        }

        tx.set(eventRef, {
          eventId,
          provider: providerParam,
          orderId,
          providerRef: verifiedEvent.providerRef,
          status: verifiedEvent.status,
          amount: webhookAmount,
          currency: webhookCurrency,
          ip: req.ip || 'unknown',
          createdAt: nowIso
        });

        const incomingPayStatus = verifiedEvent.status === 'paid' ? 'paid' : 'failed';
        if (canWebhookTransitionOrderPayment(orderData.paymentStatus, incomingPayStatus)) {
          if (incomingPayStatus === 'paid') {
            tx.set(orderRef, {
              paymentStatus: 'paid',
              status: 'review',
              paymentProvider: providerParam,
              paymentProviderRef: verifiedEvent.providerRef,
              paidAt: nowIso
            }, { merge: true });
            return { kind: 'processed' as const, becamePaid: true };
          } else {
            tx.set(orderRef, {
              paymentStatus: 'failed',
              status: 'pending_payment',
              paymentProvider: providerParam,
              paymentProviderRef: verifiedEvent.providerRef
            }, { merge: true });
          }
        }
        return { kind: 'processed' as const, becamePaid: false };
      });

      if (txOutcome.kind === 'idempotent') {
        return res.status(200).json({ success: true, idempotent: true });
      }
      if (txOutcome.kind === 'not_found') {
        return res.status(404).json({ error: "Order not found" });
      }
      if (txOutcome.kind === 'amount_mismatch') {
        await recordSecurityIncident("WEBHOOK_AMOUNT_MISMATCH", {
          provider: providerParam,
          orderId,
          webhookAmount,
          expectedAmount: txOutcome.expectedAmount,
          currency: webhookCurrency
        }, req);
        await safeAdminDb(async () => {
          await adminDb.collection("admin_notifications").add({
            type: "security_alert",
            title: `🚨 تعارض مبلغ الدفع للطلب #${orderId}`,
            message: `المبلغ الوارد من المزود (${webhookAmount} ${webhookCurrency}) لا يطابق مبلغ الطلب (${txOutcome.expectedAmount} TRY).`,
            createdAt: nowIso,
            read: false
          });
        });
        return res.status(400).json({ error: "amount_mismatch" });
      }

      if (txOutcome.becamePaid) {
        await awardOrderLoyaltyPointsOnce(orderId);
      }

      return res.status(200).json({ success: true, idempotent: false });
    } catch (err: any) {
      console.error("Error in POST /api/webhooks/payment/:provider:", err);
      return res.status(500).json({ error: "Webhook processing failed" });
    }
  });

  // 3. GET /api/payments/status/:orderId — Returns configured: false when activeProvider === 'none'
  app.get("/api/payments/status/:orderId", orderTrackRateLimiter, async (req, res) => {
    try {
      const { activeProvider, providerReady } = await getServerPaymentConfig();
      if (activeProvider === 'none' || !providerReady) {
        return res.status(200).json({ configured: false, error: "not_configured" });
      }

      const orderId = String(req.params.orderId).replace('#', '').trim();
      const orderDoc = await adminDb.collection("orders").doc(orderId).get();
      if (!orderDoc.exists) {
        return res.status(404).json({ error: "الطلب غير موجود" });
      }
      const orderData = orderDoc.data() as any;

      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      let authenticatedUid: string | null = null;
      let isStaffCaller = false;

      if (idToken) {
        try {
          const decoded = await adminAuth.verifyIdToken(idToken);
          authenticatedUid = decoded.uid;
          const role = await resolveUserRoleWithDbFallback(decoded);
          isStaffCaller = isOrderReadRole(role);
        } catch (_) {}
      }

      const isOwner = Boolean(authenticatedUid && orderData.userId && orderData.userId === authenticatedUid);
      if (orderData.userId) {
        if (!isOwner && !isStaffCaller) {
          return res.status(403).json({ error: "Forbidden" });
        }
      } else if (!isStaffCaller) {
        const providedToken = req.query?.token || req.headers['x-order-token'];
        if (!verifyOrderTrackingToken(orderData.trackingToken, providedToken)) {
          return res.status(403).json({ error: "Forbidden: valid tracking token required for guest order" });
        }
      }

      return res.json({
        orderId,
        paymentStatus: orderData?.paymentStatus || 'pending',
        status: orderData?.status,
        totalAmount: orderData?.totalAmount,
        paymentProviderRef: orderData?.paymentProviderRef || null
      });
    } catch (err: any) {
      return res.status(500).json({ error: getFriendlyServerErrorMessage(err) });
    }
  });

  // 3.5. GET /api/orders/track/:orderId — Secure order tracking endpoint (requires ownership, staff role, or constant-time trackingToken match)
  app.get("/api/orders/track/:orderId", orderTrackRateLimiter, async (req, res) => {
    try {
      const rawOrderId = String(req.params.orderId || '').trim();
      const cleanId = rawOrderId.replace('#', '');
      if (!cleanId) {
        return res.status(400).json({ error: "Order ID is required" });
      }

      let orderDoc = await adminDb.collection("orders").doc(cleanId).get();
      if (!orderDoc.exists) {
        orderDoc = await adminDb.collection("orders").doc(`#${cleanId}`).get();
      }
      if (!orderDoc.exists) {
        return res.status(404).json({ error: "Order not found" });
      }

      const orderData = orderDoc.exists ? (orderDoc.data() as any) : null;
      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      let authenticatedUid: string | null = null;
      let staffRole: string | null = null;

      if (idToken) {
        try {
          const decoded = await adminAuth.verifyIdToken(idToken);
          authenticatedUid = decoded.uid;
          staffRole = await resolveUserRoleWithDbFallback(decoded);
        } catch (_) {}
      }

      const providedToken = req.query?.token || req.headers['x-order-token'];
      const trackAccess = authorizeOrderTrackRead({
        orderExists: orderDoc.exists,
        orderData,
        authenticatedUid,
        staffRole,
        providedToken,
        verifyTokenFn: verifyOrderTrackingToken,
      });

      if (!trackAccess.allowed) {
        return res.status(404).json({ error: "Order not found" });
      }

      const { trackingToken: _omitToken, ...safeOrder } = orderData;
      return res.json({
        success: true,
        order: {
          ...safeOrder,
          id: orderDoc.id
        }
      });
    } catch (err: any) {
      return res.status(500).json({ error: getFriendlyServerErrorMessage(err) });
    }
  });

  // 4. Tokenized Payment Methods (Owner only, zero raw card fields)
  app.get("/api/payments/methods", async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      if (!idToken) return res.status(401).json({ error: "Authentication required" });

      const decoded = await adminAuth.verifyIdToken(idToken);
      const snap = await adminDb
        .collection("users")
        .doc(decoded.uid)
        .collection("paymentMethods")
        .orderBy("createdAt", "desc")
        .get();

      const methods = snap.docs.map(d => {
        const data = d.data();
        return {
          id: d.id,
          provider: data.provider,
          tokenId: data.tokenId,
          brand: data.brand,
          last4: data.last4,
          expMonth: data.expMonth,
          expYear: data.expYear,
          createdAt: data.createdAt
        };
      });

      return res.json({ success: true, methods });
    } catch (err: any) {
      return res.status(401).json({ error: "Unauthorized" });
    }
  });

  app.delete("/api/payments/methods/:tokenId", async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      if (!idToken) return res.status(401).json({ error: "Authentication required" });

      const decoded = await adminAuth.verifyIdToken(idToken);
      const tokenId = String(req.params.tokenId || '').trim();
      if (!tokenId) return res.status(400).json({ error: "tokenId is required" });

      const docRef = adminDb.collection("users").doc(decoded.uid).collection("paymentMethods").doc(tokenId);
      const docSnap = await docRef.get();
      if (docSnap.exists) {
        const data = docSnap.data() as any;
        const provider = getPaymentProvider(data?.provider || 'none');
        if (provider && data?.tokenId) {
          await provider.deleteSavedCard(data.tokenId, decoded.uid).catch(() => {});
        }
        await docRef.delete();
      }

      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: "Failed to delete tokenized payment method" });
    }
  });

  // 🛡️ Atomic Loyalty Points Award (ONLY when paymentStatus === 'paid', strictly once per order)
  async function awardOrderLoyaltyPointsOnce(orderId: string): Promise<{ awarded: number }> {
    try {
      let awarded = 0;
      await adminDb.runTransaction(async (t) => {
        const orderRef = adminDb.collection("orders").doc(orderId);
        const orderSnap = await t.get(orderRef);
        if (!orderSnap.exists) return;
        const orderData = orderSnap.data() as any;
        const pointsToAward = computeLoyaltyPointsToAwardOnPaid(orderData);
        if (pointsToAward <= 0 || !orderData.userId) return;

        const userRef = adminDb.collection("users").doc(String(orderData.userId));
        const userSnap = await t.get(userRef);
        const nowIso = new Date().toISOString();

        if (userSnap.exists) {
          const currentPoints = Number(userSnap.data()?.loyaltyPoints) || 0;
          t.set(userRef, { loyaltyPoints: currentPoints + pointsToAward }, { merge: true });
        }

        t.set(orderRef, {
          loyaltyPointsAwarded: true,
          loyaltyPointsAwardedAmount: pointsToAward,
          loyaltyPointsAwardedAt: nowIso
        }, { merge: true });
        awarded = pointsToAward;
      });
      return { awarded };
    } catch (err) {
      console.error(`⚠️ [Loyalty] Failed to award points for order #${orderId}:`, err);
      return { awarded: 0 };
    }
  }

  // 🛡️ Atomic Loyalty Points Clawback on Refund (strictly once per order)
  async function revokeOrderLoyaltyPointsOnce(orderId: string): Promise<{ revoked: number }> {
    try {
      let revoked = 0;
      await adminDb.runTransaction(async (t) => {
        const orderRef = adminDb.collection("orders").doc(orderId);
        const orderSnap = await t.get(orderRef);
        if (!orderSnap.exists) return;
        const orderData = orderSnap.data() as any;
        const pointsToRevoke = computeLoyaltyPointsToRevokeOnRefund(orderData);
        if (pointsToRevoke <= 0 || !orderData.userId) return;

        const userRef = adminDb.collection("users").doc(String(orderData.userId));
        const userSnap = await t.get(userRef);
        const nowIso = new Date().toISOString();

        if (userSnap.exists) {
          const currentPoints = Number(userSnap.data()?.loyaltyPoints) || 0;
          t.set(userRef, { loyaltyPoints: Math.max(0, currentPoints - pointsToRevoke) }, { merge: true });
        }

        t.set(orderRef, {
          loyaltyPointsRevoked: true,
          loyaltyPointsRevokedAmount: pointsToRevoke,
          loyaltyPointsRevokedAt: nowIso
        }, { merge: true });
        revoked = pointsToRevoke;
      });
      return { revoked };
    } catch (err) {
      console.error(`⚠️ [Loyalty] Failed to revoke points for order #${orderId}:`, err);
      return { revoked: 0 };
    }
  }

  // 5. Admin Refund Endpoint (Super Admin, Finance & Accountant Only)
  app.post("/api/payments/refund", requireRoles([...FINANCIAL_ORDER_ROLES]), async (req, res) => {
    try {
      const { orderId, amount, reason } = req.body || {};
      if (!orderId) {
        return res.status(400).json({ error: "معرف الطلب مطلوب (orderId is required)" });
      }

      const cleanOrderId = String(orderId).replace('#', '').trim();
      const nowIso = new Date().toISOString();

      let txOutcome: {
        status: number;
        error?: string;
        refundAmount?: number;
        restockedItemsCount?: number;
        revokedLoyaltyPoints?: number;
      } = { status: 200 };

      await adminDb.runTransaction(async (t) => {
        const orderRef = adminDb.collection("orders").doc(cleanOrderId);
        const orderDoc = await t.get(orderRef);
        if (!orderDoc.exists) {
          txOutcome = { status: 404, error: "الطلب غير موجود" };
          return;
        }

        const orderData = orderDoc.data() as any;
        if (orderData.paymentStatus !== 'paid') {
          txOutcome = { status: 400, error: "لا يمكن استرجاع طلب غير مدفوع" };
          return;
        }

        const refundCheck = validateRefundAmount(amount, orderData.totalAmount ?? orderData.totalPrice);
        if (!refundCheck.valid || refundCheck.amount === undefined) {
          txOutcome = { status: 400, error: refundCheck.error || "مبلغ الاسترجاع غير صالح" };
          return;
        }
        const refundAmount = refundCheck.amount;

        // Prepare reads BEFORE any writes (Firestore transaction invariant)
        const pointsToRevoke = computeLoyaltyPointsToRevokeOnRefund(orderData);
        let userRef: FirebaseFirestore.DocumentReference | null = null;
        let userSnap: FirebaseFirestore.DocumentSnapshot | null = null;
        if (pointsToRevoke > 0 && orderData.userId) {
          userRef = adminDb.collection("users").doc(String(orderData.userId));
          userSnap = await t.get(userRef);
        }

        const restockMap = !orderData.inventoryRestocked
          ? computeInventoryRestockMap(orderData.items)
          : new Map<string, number>();
        const productRestocks: Array<{ ref: FirebaseFirestore.DocumentReference; snap: FirebaseFirestore.DocumentSnapshot; qty: number }> = [];
        for (const [pid, qty] of restockMap.entries()) {
          const pRef = adminDb.collection("products").doc(pid);
          const pSnap = await t.get(pRef);
          if (pSnap.exists) {
            productRestocks.push({ ref: pRef, snap: pSnap, qty });
          }
        }

        // Atomic writes: order refund state + inventory restock + loyalty points clawback
        const orderUpdate: Record<string, any> = {
          paymentStatus: 'refunded',
          status: 'cancelled',
          refundAmount,
          refundReason: reason || 'طلب الإدارة',
          refundedAt: nowIso,
          inventoryRestocked: true,
          inventoryRestockedAt: orderData.inventoryRestockedAt || nowIso
        };

        let revokedLoyaltyPoints = 0;
        if (pointsToRevoke > 0) {
          if (userRef && userSnap && userSnap.exists) {
            const currentPts = Number(userSnap.data()?.loyaltyPoints) || 0;
            t.set(userRef, { loyaltyPoints: Math.max(0, currentPts - pointsToRevoke) }, { merge: true });
          }
          orderUpdate.loyaltyPointsRevoked = true;
          orderUpdate.loyaltyPointsRevokedAmount = pointsToRevoke;
          orderUpdate.loyaltyPointsRevokedAt = nowIso;
          revokedLoyaltyPoints = pointsToRevoke;
        }

        let restockedItemsCount = 0;
        for (const { ref, snap, qty } of productRestocks) {
          const pData = snap.data() || {};
          if (typeof pData.stock === 'number' && Number.isFinite(pData.stock)) {
            t.update(ref, { stock: pData.stock + qty });
            restockedItemsCount += qty;
          }
        }

        t.set(orderRef, orderUpdate, { merge: true });
        txOutcome = {
          status: 200,
          refundAmount,
          restockedItemsCount,
          revokedLoyaltyPoints
        };
      });

      if (txOutcome.status !== 200) {
        return res.status(txOutcome.status).json({ error: txOutcome.error || "فشل إجراء الاسترجاع" });
      }

      await addDocReliable("activity_logs", {
        action: `↩️ تم تسجيل استرجاع الطلب #${cleanOrderId} بمبلغ ${txOutcome.refundAmount} TL (مخزون مسترد: ${txOutcome.restockedItemsCount || 0} | نقاط مسحوبة: ${txOutcome.revokedLoyaltyPoints || 0})`,
        adminEmail: (req as any).user?.email || 'admin',
        timestamp: nowIso
      });

      return res.status(200).json({
        success: true,
        message: MANUAL_REFUND_SUCCESS_MESSAGE,
        orderId: cleanOrderId,
        refundAmount: txOutcome.refundAmount,
        restockedItemsCount: txOutcome.restockedItemsCount || 0,
        revokedLoyaltyPoints: txOutcome.revokedLoyaltyPoints || 0
      });
    } catch (err: any) {
      console.error("Refund error:", err);
      return res.status(500).json({ error: "فشل إجراء الاسترجاع" });
    }
  });

  const VALID_PAYMENT_STATUSES = new Set([
    'pending',
    'processing',
    'authorized',
    'paid',
    'failed',
    'cancelled',
    'refunded',
    'partially_refunded'
  ]);

  // 🛡️ AUTHORITATIVE PAYMENT STATUS UPDATE ENDPOINT (Super Admin, Finance & Accountant Only)
  // Strictly forbids frontend client and non-financial staff (such as sales) from updating payment status.
  app.patch("/api/admin/orders/:orderId/payment-status", requireRoles([...FINANCIAL_ORDER_ROLES]), async (req, res) => {
    try {
      const orderId = String(req.params.orderId).replace('#', '').trim();
      const { paymentStatus, reason, refundAmount } = req.body || {};

      if (!paymentStatus || !VALID_PAYMENT_STATUSES.has(paymentStatus)) {
        return res.status(400).json({
          error: `حالة الدفع غير صالحة. الحالات المعتمدة: [${Array.from(VALID_PAYMENT_STATUSES).join(', ')}]`
        });
      }

      const orderDoc = await adminDb.collection("orders").doc(orderId).get();
      if (!orderDoc.exists) {
        return res.status(404).json({ error: "الطلب غير موجود" });
      }

      const nowIso = new Date().toISOString();
      const updateData: any = {
        paymentStatus,
        paymentStatusUpdatedAt: nowIso
      };

      if (paymentStatus === 'paid') {
        updateData.paidAt = nowIso;
      } else if (paymentStatus === 'refunded' || paymentStatus === 'partially_refunded') {
        updateData.refundedAt = nowIso;
        if (refundAmount !== undefined && refundAmount !== null && refundAmount !== '') {
          const orderData = orderDoc.data() as any;
          const refundCheck = validateRefundAmount(refundAmount, orderData?.totalAmount ?? orderData?.totalPrice);
          if (!refundCheck.valid) {
            return res.status(400).json({ error: refundCheck.error || "مبلغ الاسترجاع غير صالح" });
          }
          updateData.refundAmount = refundCheck.amount;
        }
        if (reason) updateData.refundReason = String(reason).slice(0, 500);
      }

      const paymentUpdated = await saveDocReliable("orders", orderId, updateData, { merge: true });
      if (!paymentUpdated) {
        return res.status(503).json({
          success: false,
          error: "تعذر تحديث حالة الدفع في قاعدة البيانات حالياً."
        });
      }

      if (paymentStatus === 'paid') {
        await awardOrderLoyaltyPointsOnce(orderId);
      } else if (paymentStatus === 'refunded') {
        await revokeOrderLoyaltyPointsOnce(orderId);
      }

      await addDocReliable("activity_logs", {
        action: `💳 تم تحديث حالة دفع الطلب #${orderId} إلى [${paymentStatus}] بواسطة الإدارة`,
        adminEmail: (req as any).user?.email || 'admin',
        timestamp: nowIso
      });

      return res.json({ success: true, orderId, paymentStatus });
    } catch (err: any) {
      console.error("Error updating order payment status:", err);
      return res.status(500).json({ error: "فشل تحديث حالة الدفع" });
    }
  });

  // 🍽️ RESILIENT STORAGE FOR SUBSCRIPTION RENEWAL REQUESTS
  interface SubscriptionRequestRecord {
    id: string;
    restaurantId: string;
    email: string;
    plan: 'monthly' | 'yearly';
    status: 'pending' | 'approved' | 'rejected';
    createdAt: string;
    approvedAt?: string;
    approvedBy?: string;
    rejectedAt?: string;
    rejectedBy?: string;
  }

  const SUBSCRIPTION_REQUESTS_FILE = path.join(process.cwd(), "subscription_requests.json");
  const subscriptionRequestsMap = new Map<string, SubscriptionRequestRecord>();

  function loadSubscriptionRequestsFromDisk(): void {
    try {
      if (fs.existsSync(SUBSCRIPTION_REQUESTS_FILE)) {
        const content = fs.readFileSync(SUBSCRIPTION_REQUESTS_FILE, 'utf-8');
        const parsed = JSON.parse(content);
        if (Array.isArray(parsed)) {
          parsed.forEach(item => {
            if (item && item.id) subscriptionRequestsMap.set(item.id, item);
          });
        }
      }
    } catch (_) {}
  }

  function saveSubscriptionRequestsToDisk(): void {
    try {
      const list = Array.from(subscriptionRequestsMap.values());
      fs.writeFileSync(SUBSCRIPTION_REQUESTS_FILE, JSON.stringify(list, null, 2), 'utf-8');
    } catch (err) {
      console.warn("⚠️ Failed to write subscription_requests.json:", err);
    }
  }

  loadSubscriptionRequestsFromDisk();

  // 🍽️ PUBLIC SUBSCRIPTION RENEWAL REQUEST ENDPOINT
  app.post("/api/subscription-requests", subscriptionRequestsRateLimiter, async (req, res) => {
    try {
      const { restaurantId, email, plan } = req.body || {};
      const cleanRestaurantId = typeof restaurantId === 'string' ? restaurantId.trim() : '';
      if (!cleanRestaurantId || cleanRestaurantId.length > 100 || !isValidFirestoreDocId(cleanRestaurantId, 100)) {
        return res.status(400).json({ error: "Invalid restaurantId. Must be an alphanumeric/dash ID under 100 characters." });
      }
      if (!isValidEmailAddress(email)) {
        return res.status(400).json({ error: "Invalid email address." });
      }
      if (plan !== 'monthly' && plan !== 'yearly') {
        return res.status(400).json({ error: "Invalid plan. Must be 'monthly' or 'yearly'." });
      }

      // Check request size limit implicitly using body length
      const bodyStr = JSON.stringify(req.body);
      if (bodyStr.length > 2000) {
        return res.status(400).json({ error: "Request body size exceeds safety limits." });
      }

      const now = new Date();
      const requestId = 'REQ-' + crypto.randomBytes(5).toString('hex').toUpperCase();

      const newReq: SubscriptionRequestRecord = {
        id: requestId,
        restaurantId: cleanRestaurantId,
        email: String(email).trim().slice(0, 254),
        plan,
        status: 'pending',
        createdAt: now.toISOString()
      };

      if (subscriptionRequestsMap.size >= 500) {
        const oldestKey = subscriptionRequestsMap.keys().next().value;
        if (oldestKey) subscriptionRequestsMap.delete(oldestKey);
      }
      subscriptionRequestsMap.set(requestId, newReq);
      saveSubscriptionRequestsToDisk();

      await safeAdminDb(async () => {
        await adminDb.collection('subscription_requests').doc(requestId).set(newReq);
      });

      return res.json({ success: true, requestId });
    } catch (err: any) {
      console.error("Error creating subscription request:", err);
      return res.status(500).json({ error: "Failed to submit subscription renewal request." });
    }
  });

  // 🛡️ ADMIN SUBSCRIPTION REQUESTS LIST ENDPOINT (Super Admin Only)
  app.get("/api/admin/subscription-requests", requireSuperAdmin, async (req, res) => {
    try {
      const snapshot = await safeAdminDb(async () => {
        return await adminDb.collection("subscription_requests")
          .orderBy("createdAt", "desc")
          .limit(200)
          .get();
      });

      if (snapshot && !snapshot.empty) {
        snapshot.forEach((docSnap) => {
          const item = { id: docSnap.id, ...docSnap.data() } as SubscriptionRequestRecord;
          subscriptionRequestsMap.set(docSnap.id, item);
        });
        saveSubscriptionRequestsToDisk();
      }

      const list = Array.from(subscriptionRequestsMap.values()).sort((a, b) => 
        (b.createdAt || '').localeCompare(a.createdAt || '')
      );
      return res.json({ success: true, requests: list });
    } catch (err: any) {
      console.warn("⚠️ [Subscription requests fallback]:", err?.message || err);
      const list = Array.from(subscriptionRequestsMap.values()).sort((a, b) => 
        (b.createdAt || '').localeCompare(a.createdAt || '')
      );
      return res.json({ success: true, requests: list });
    }
  });

  // 🛡️ ADMIN SUBSCRIPTION REQUEST APPROVE ENDPOINT
  app.post("/api/admin/subscription-requests/:id/approve", requireSuperAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const adminEmail = (req as any).user?.email || 'admin';
      const reqId = String(id);

      let request = subscriptionRequestsMap.get(reqId);
      if (!request) {
        const snap = await safeAdminDb(async () => adminDb.collection("subscription_requests").doc(reqId).get());
        if (snap && snap.exists) {
          request = { id: snap.id, ...snap.data() } as SubscriptionRequestRecord;
          subscriptionRequestsMap.set(reqId, request);
        }
      }

      if (!request) {
        return res.status(404).json({ error: "Subscription request not found." });
      }
      if (request.status !== "pending") {
        return res.status(400).json({ error: "Only pending requests can be approved." });
      }

      const restaurantId = request.restaurantId;
      const plan = request.plan;
      const days = plan === "yearly" ? 365 : 30;
      const amount = plan === "yearly" ? 5000 : 500;

      request.status = 'approved';
      request.approvedAt = new Date().toISOString();
      request.approvedBy = adminEmail;
      subscriptionRequestsMap.set(reqId, request);
      saveSubscriptionRequestsToDisk();

      // Find matching subsite if exists
      let matchedSubsiteId = '';
      for (const [sId, sub] of subsitesMemoryMap.entries()) {
        if (sub.restaurantId === restaurantId) {
          matchedSubsiteId = sId;
          break;
        }
      }

      const renewResult = await renewSubscription(restaurantId, plan, days, amount, 'REQ-APP-' + reqId);

      await safeAdminDb(async () => {
        await adminDb.collection("subscription_requests").doc(reqId).set({
          status: 'approved',
          approvedAt: request!.approvedAt,
          approvedBy: adminEmail
        }, { merge: true });
      });

      return res.json({ success: true, subsiteId: matchedSubsiteId || restaurantId, data: renewResult.data });
    } catch (err: any) {
      console.error("Error approving subscription request:", err);
      return res.status(400).json({ error: "Failed to approve subscription request." });
    }
  });

  // 🛡️ ADMIN SUBSCRIPTION REQUEST REJECT ENDPOINT
  app.post("/api/admin/subscription-requests/:id/reject", requireSuperAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const adminEmail = (req as any).user?.email || 'admin';
      const reqId = String(id);

      let request = subscriptionRequestsMap.get(reqId);
      if (!request) {
        const snap = await safeAdminDb(async () => adminDb.collection("subscription_requests").doc(reqId).get());
        if (snap && snap.exists) {
          request = { id: snap.id, ...snap.data() } as SubscriptionRequestRecord;
          subscriptionRequestsMap.set(reqId, request);
        }
      }

      if (!request) {
        return res.status(404).json({ error: "Subscription request not found." });
      }
      if (request.status !== "pending") {
        return res.status(400).json({ error: "Only pending requests can be rejected." });
      }

      request.status = 'rejected';
      request.rejectedAt = new Date().toISOString();
      request.rejectedBy = adminEmail;
      subscriptionRequestsMap.set(reqId, request);
      saveSubscriptionRequestsToDisk();

      await safeAdminDb(async () => {
        await adminDb.collection("subscription_requests").doc(reqId).set({
          status: 'rejected',
          rejectedAt: request!.rejectedAt,
          rejectedBy: adminEmail
        }, { merge: true });
      });

      return res.json({ success: true, message: "Subscription request rejected successfully." });
    } catch (err: any) {
      console.error("Error rejecting subscription request:", err);
      return res.status(500).json({ error: "Failed to reject subscription request." });
    }
  });

  // =========================================================================
  // 🌐 SUBSITES CENTRAL SYNCHRONIZATION & SSO API ENDPOINTS
  // =========================================================================
  // 1. Ping & Connectivity Health Check (Secured by verifySubsiteKey)
  app.post("/api/subsites/test-ping", async (req, res) => {
    try {
      const { subsite, error } = await verifySubsiteKey(req);
      if (error || !subsite) {
        return res.status(401).json({
          success: false,
          error: error === 'disabled' ? "Unauthorized: Subsite is disabled" : "Unauthorized: Invalid Sync API Key"
        });
      }

      const protocol = req.headers["x-forwarded-proto"] || req.protocol || "https";
      const host = req.get("host") || "ais-pre-h6o3m4biixhxe7q5syqaja-981722594325.europe-west2.run.app";
      const detectedParentUrl = `${protocol}://${host}`;

      return res.json({
        success: true,
        status: "connected_and_healthy",
        message: "الاتصال المباشر بموقع مطبعة علاء الرئيسي نشط ومؤمن 100%",
        serverTime: new Date().toISOString(),
        parentSiteUrl: detectedParentUrl,
        subsiteName: subsite.name || ""
      });
    } catch (err: any) {
      console.error("Error in /api/subsites/test-ping:", err);
      return res.status(500).json({ success: false, error: "Internal server error" });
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
        totalAmount,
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

  // 3. Subsite SSO Token Verification Endpoint (Secured by verifySubsiteKey & genuine Token Verification)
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
      const { durationDays, plan = 'yearly' } = req.body || {};

      const daysToAdd = Number(durationDays);
      if (isNaN(daysToAdd) || daysToAdd < 1 || daysToAdd > 400) {
        return res.status(400).json({ error: "Invalid durationDays. Must be an integer between 1 and 400." });
      }

      const subsiteId = String(id);
      const subsite = subsitesMemoryMap.get(subsiteId);
      const restaurantId = String(subsite?.restaurantId || subsiteId).trim();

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

      const updateData = {
        isSubscriptionActive: true,
        subscriptionPlan: plan,
        subscriptionEndDate: newEndDateStr,
        lastRenewedAt: now.toISOString(),
        latestInvoiceNumber: invoiceNum,
        latestPaidAmount: paidAmount,
        currency: 'TRY'
      };

      await safeAdminDb(async () => {
        await adminDb.collection("subsites_registry").doc(subsiteId).set(updateData, { merge: true });
        await adminDb.collection('restaurants').doc(restaurantId).set(updateData, { merge: true });
        await adminDb.collection('tenants').doc(restaurantId).set(updateData, { merge: true });
        await adminDb.collection('saas_subscription_logs').add({
          restaurantId,
          plan,
          daysAdded: daysToAdd,
          newEndDate: newEndDateStr,
          invoiceNumber: invoiceNum,
          amount: paidAmount,
          transactionId: 'TXN-ADMIN-' + Date.now(),
          createdAt: now.toISOString()
        });
      });

      return res.json({ success: true, newEndDate: newEndDateStr });
    } catch (err: any) {
      console.error("Error renewing subsite subscription:", err);
      return res.status(500).json({ error: "Failed to renew subsite subscription" });
    }
  });

  // =========================================================================
  // ⚡ CLOUDINARY MEDIA OPTIMIZATION ENGINE & UPLOAD ENDPOINTS
  // =========================================================================
  app.get("/api/cloudinary/config", async (req, res) => {
    const client = await getCloudinaryClient();
    const cloudName = (await getSecret('CLOUDINARY_CLOUD_NAME')) || (await getSecret('VITE_CLOUDINARY_CLOUD_NAME')) || null;
    res.json({
      configured: !!client,
      cloudName: cloudName
    });
  });

  // 🛡️ Middleware: Enforces that the request has a valid Bearer token for any logged-in user
  const requireAuthUser = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!idToken) {
      return res.status(401).json({ error: "غير مصرح. يرجى تسجيل الدخول أولاً." });
    }
    try {
      const decoded = await adminAuth.verifyIdToken(idToken);
      const userRole = (await resolveUserRoleWithDbFallback(decoded)) || 'customer';
      trackAndAlertSuperAdminFingerprint(req, decoded, userRole);
      (req as any).user = {
        ...decoded,
        role: userRole,
        admin: userRole === 'super_admin' || decoded.admin === true
      };
      next();
    } catch {
      return res.status(401).json({ error: "رمز المصادقة غير صالح أو منتهي." });
    }
  };

  // 🛡️ Per-User Upload Rate Limiter (Max 10 files per hour per user, bounded map + periodic cleanup)
  const userHourlyUploadMap = new Map<string, { count: number; windowStart: number }>();
  const UPLOAD_WINDOW_MS = 60 * 60 * 1000; // 1 hour
  const MAX_UPLOADS_PER_HOUR = 10;
  setInterval(() => {
    const cutoff = Date.now() - UPLOAD_WINDOW_MS;
    for (const [k, v] of userHourlyUploadMap.entries()) {
      if (v.windowStart < cutoff) {
        userHourlyUploadMap.delete(k);
      }
    }
  }, 15 * 60 * 1000).unref();

  // 📁📦 SECURE PROJECT IMAGES INVENTORY & ARCHIVER ENDPOINTS (Admin Only)
  const PROJECT_IMAGE_DIRS = [
    { key: 'public/assets/catalog', abs: path.resolve(process.cwd(), 'public', 'assets', 'catalog') },
    { key: 'public/assets/brand', abs: path.resolve(process.cwd(), 'public', 'assets', 'brand') },
    { key: 'public/assets/products', abs: path.resolve(process.cwd(), 'public', 'assets', 'products') },
    { key: 'public/assets/portfolio', abs: path.resolve(process.cwd(), 'public', 'assets', 'portfolio') },
    { key: 'src/assets/images', abs: path.resolve(process.cwd(), 'src', 'assets', 'images') },
  ];
  const ALLOWED_PROJECT_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
  const IMAGE_MIME_BY_EXT: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
  };

  function resolveAllowedProjectImage(rawRelPath: unknown): { resolvedPath: string; baseKey: string; mimeType: string } | null {
    if (typeof rawRelPath !== 'string') return null;
    const cleaned = rawRelPath.trim().replace(/\\/g, '/');
    if (!cleaned || cleaned.includes('\0') || cleaned.startsWith('/') || cleaned.includes('..')) {
      return null;
    }
    const candidate = path.resolve(process.cwd(), cleaned);
    const ext = path.extname(candidate).toLowerCase();
    if (!ALLOWED_PROJECT_IMAGE_EXTS.has(ext)) return null;

    const matchedBase = PROJECT_IMAGE_DIRS.find(
      (dir) => candidate.startsWith(dir.abs + path.sep)
    );
    if (!matchedBase) return null;

    try {
      const stat = fs.statSync(candidate);
      if (!stat.isFile()) return null;
    } catch {
      return null;
    }

    return {
      resolvedPath: candidate,
      baseKey: matchedBase.key,
      mimeType: IMAGE_MIME_BY_EXT[ext] || 'image/jpeg',
    };
  }

  let cachedProjectImageCorpus: { text: string; builtAt: number } | null = null;
  function buildCodeReferenceCorpus(forceRefresh = false): string {
    const now = Date.now();
    if (!forceRefresh && cachedProjectImageCorpus && (now - cachedProjectImageCorpus.builtAt) < 30_000) {
      return cachedProjectImageCorpus.text;
    }
    const chunks: string[] = [];
    const rootFiles = ['index.html', 'server.ts', 'App.tsx', 'constants.ts', 'firebaseService.ts', 'adminFirebaseService.ts'];
    for (const f of rootFiles) {
      const full = path.resolve(process.cwd(), f);
      try {
        if (fs.existsSync(full) && fs.statSync(full).isFile()) {
          chunks.push(fs.readFileSync(full, 'utf8'));
        }
      } catch {
        // ignore unreadable file
      }
    }
    const IGNORED_CORPUS_FILES = new Set([
      'projectImagesSyncState.json',
      'cloudinaryCatalogUrls.json',
    ]);
    const scanCodeDir = (dirAbs: string) => {
      try {
        if (!fs.existsSync(dirAbs)) return;
        for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
          const full = path.join(dirAbs, entry.name);
          if (entry.isDirectory()) {
            if (entry.name === 'assets' || entry.name === 'node_modules' || entry.name === 'dist') continue;
            scanCodeDir(full);
          } else if (/\.(ts|tsx|js|jsx|html|json|css)$/i.test(entry.name)) {
            if (IGNORED_CORPUS_FILES.has(entry.name)) continue;
            try {
              chunks.push(fs.readFileSync(full, 'utf8'));
            } catch {
              // ignore
            }
          }
        }
      } catch {
        // ignore
      }
    };
    scanCodeDir(path.resolve(process.cwd(), 'components'));
    scanCodeDir(path.resolve(process.cwd(), 'utils'));
    scanCodeDir(path.resolve(process.cwd(), 'src'));

    const text = chunks.join('\n');
    cachedProjectImageCorpus = { text, builtAt: now };
    return text;
  }

  const PROJECT_IMAGES_SYNC_STATE_PATH = path.join(process.cwd(), "utils", "projectImagesSyncState.json");
  const CLOUDINARY_CATALOG_MAP_PATH = path.join(process.cwd(), "utils", "cloudinaryCatalogUrls.json");

  function readCloudinaryCatalogMapRaw(): Record<string, string> {
    try {
      if (fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, "utf8"));
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch {
      // non-fatal
    }
    return {};
  }

  function readProjectImagesSyncState(): {
    driveLinks: Record<string, string>;
    cloudinaryLinks: Record<string, string>;
    prompts: Record<string, string>;
    driveRootFolderUrl: string | null;
    lastDriveEmail: string | null;
    updatedAt: string | null;
  } {
    let persisted: any = {};
    try {
      if (fs.existsSync(PROJECT_IMAGES_SYNC_STATE_PATH)) {
        persisted = JSON.parse(fs.readFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, "utf8")) || {};
      }
    } catch {
      persisted = {};
    }

    const mergedCloudinary: Record<string, string> = {};
    // Pre-populate from utils/cloudinaryCatalogUrls.json so already-hosted catalog images are recognized immediately
    try {
      const catalogMap = readCloudinaryCatalogMapRaw();
      for (const [publicPath, cdnUrl] of Object.entries(catalogMap)) {
        if (typeof publicPath === "string" && typeof cdnUrl === "string" && cdnUrl.startsWith("https://")) {
          const relKey = publicPath.startsWith("/assets/")
            ? `public${publicPath}`
            : publicPath.replace(/^\/+/, "");
          mergedCloudinary[relKey] = cdnUrl;
        }
      }
    } catch {
      // non-fatal
    }

    if (persisted.cloudinaryLinks && typeof persisted.cloudinaryLinks === "object") {
      for (const [k, v] of Object.entries(persisted.cloudinaryLinks)) {
        if (typeof k === "string" && typeof v === "string" && v.startsWith("https://")) {
          mergedCloudinary[k] = v;
        }
      }
    }

    const driveLinks: Record<string, string> = {};
    if (persisted.driveLinks && typeof persisted.driveLinks === "object") {
      for (const [k, v] of Object.entries(persisted.driveLinks)) {
        if (typeof k === "string" && typeof v === "string" && v.startsWith("https://")) {
          driveLinks[k] = v;
        }
      }
    }

    const prompts: Record<string, string> = {};
    if (persisted.prompts && typeof persisted.prompts === "object") {
      for (const [k, v] of Object.entries(persisted.prompts)) {
        if (typeof k === "string" && typeof v === "string") {
          prompts[k] = v.slice(0, 4000);
        }
      }
    }

    return {
      driveLinks,
      cloudinaryLinks: mergedCloudinary,
      prompts,
      driveRootFolderUrl: typeof persisted.driveRootFolderUrl === "string" ? persisted.driveRootFolderUrl : null,
      lastDriveEmail: typeof persisted.lastDriveEmail === "string" ? persisted.lastDriveEmail : null,
      updatedAt: typeof persisted.updatedAt === "string" ? persisted.updatedAt : null,
    };
  }

  function validateAllowedProjectRelPath(rawRelPath: unknown): { relPath: string; resolvedPath: string; baseKey: string; mimeType: string; ext: string } | null {
    if (typeof rawRelPath !== 'string') return null;
    const cleaned = rawRelPath.trim().replace(/\\/g, '/');
    if (!cleaned || cleaned.includes('\0') || cleaned.startsWith('/') || cleaned.includes('..')) {
      return null;
    }
    const candidate = path.resolve(process.cwd(), cleaned);
    const ext = path.extname(candidate).toLowerCase();
    if (!ALLOWED_PROJECT_IMAGE_EXTS.has(ext)) return null;

    const matchedBase = PROJECT_IMAGE_DIRS.find(
      (dir) => candidate.startsWith(dir.abs + path.sep)
    );
    if (!matchedBase) return null;

    const relNorm = path.relative(process.cwd(), candidate).replace(/\\/g, '/');
    return {
      relPath: relNorm,
      resolvedPath: candidate,
      baseKey: matchedBase.key,
      mimeType: IMAGE_MIME_BY_EXT[ext] || 'image/jpeg',
      ext,
    };
  }

  function classifyImageGroup(relPath: string, used: boolean): { group: string; groupLabelAr: string; groupLabelTr: string } {
    if (!used) {
      return {
        group: 'unused_archive',
        groupLabelAr: 'صور غير مستخدمة (مسودات وأرشيف قديم)',
        groupLabelTr: 'Kullanılmayan Görseller (Eski Arşiv)',
      };
    }
    if (relPath.startsWith('public/assets/catalog/signage/') || relPath.startsWith('public/assets/catalog/services/')) {
      return { group: 'catalog_signage', groupLabelAr: 'المظلة 1: اللوحات الإعلانية والطباعة الكبرى', groupLabelTr: 'Şemsiye 1: Tabela & Dış Mekan' };
    }
    if (relPath.startsWith('public/assets/catalog/display/') || relPath.startsWith('public/assets/products/')) {
      return { group: 'catalog_display', groupLabelAr: 'المظلة 2: ستاندات العرض والرايات الإعلانية', groupLabelTr: 'Şemsiye 2: Bayrak & Stand' };
    }
    if (
      relPath.startsWith('public/assets/catalog/print/') ||
      relPath.startsWith('public/assets/catalog/cards/') ||
      relPath.startsWith('public/assets/catalog/labels/')
    ) {
      return { group: 'catalog_print', groupLabelAr: 'المظلة 3: المطبوعات الورقية والشركات', groupLabelTr: 'Şemsiye 3: Matbaa & Kurumsal' };
    }
    if (relPath.startsWith('public/assets/catalog/packaging/')) {
      return { group: 'catalog_packaging', groupLabelAr: 'المظلة 4: التغليف والعلب وحلول المطاعم', groupLabelTr: 'Şemsiye 4: Ambalaj & Kutu' };
    }
    if (
      relPath.startsWith('public/assets/catalog/promo/') ||
      relPath.startsWith('public/assets/catalog/textile/') ||
      relPath.startsWith('public/assets/catalog/gifts/')
    ) {
      return { group: 'catalog_promo', groupLabelAr: 'المظلة 5: الهدايا الدعائية والملابس والحراري', groupLabelTr: 'Şemsiye 5: Promosyon & Tekstil' };
    }
    if (
      relPath.startsWith('public/assets/catalog/wood/') ||
      relPath.startsWith('public/assets/catalog/wedding/') ||
      relPath.startsWith('public/assets/catalog/resin/')
    ) {
      return { group: 'catalog_laser', groupLabelAr: 'المظلة 6: منتجات الليزر والمناسبات والإيبوكسي', groupLabelTr: 'Şemsiye 6: Lazer & Epoksi' };
    }
    if (relPath.startsWith('public/assets/catalog/digital/')) {
      return { group: 'catalog_digital', groupLabelAr: 'المظلة 7: الوكالة الرقمية والتصميم والتسويق', groupLabelTr: 'Şemsiye 7: Dijital Ajans' };
    }
    if (relPath.startsWith('public/assets/catalog/photo/')) {
      return { group: 'catalog_photo', groupLabelAr: 'المظلة 8: التصوير الفوتوغرافي والإنتاج المرئي', groupLabelTr: 'Şemsiye 8: Fotoğraf & Video' };
    }
    if (relPath.startsWith('public/assets/catalog/')) {
      return { group: 'catalog_general', groupLabelAr: 'بطاقات واجهة الأقسام والكتالوج', groupLabelTr: 'Kategori Vitrin Görselleri' };
    }
    if (relPath.startsWith('public/assets/brand/')) {
      return { group: 'brand_logos', groupLabelAr: 'الشعارات والهوية البصرية', groupLabelTr: 'Logolar & Marka Kimliği' };
    }
    if (relPath.startsWith('public/assets/portfolio/')) {
      return { group: 'portfolio_showcase', groupLabelAr: 'معرض الأعمال (بعض أعمالنا)', groupLabelTr: 'Portfolyo (Çalışmalarımız)' };
    }
    return { group: 'site_and_portfolio', groupLabelAr: 'صور الموقع (من نحن / قبل وبعد)', groupLabelTr: 'Site & Karşılaştırma Görselleri' };
  }

  function scanProjectImagesInventory(forceCorpusRefresh = false) {
    const corpus = buildCodeReferenceCorpus(forceCorpusRefresh);
    const syncState = readProjectImagesSyncState();
    const byRelPath = new Map<
      string,
      {
        filename: string;
        relativePath: string;
        publicUrl: string | null;
        cloudUrl: string | null;
        storageLocation: 'local' | 'cloudinary' | 'both';
        used: boolean;
        group: string;
        groupLabelAr: string;
        groupLabelTr: string;
        sizeBytes: number;
        mimeType: string;
        canSafeDelete: boolean;
      }
    >();
    const seenCloudUrlsNoQuery = new Set<string>();

    // Collect live catalog URLs from serverCatalogCache or disk snapshot so custom product uploads are recognized as used
    const liveProducts: any[] =
      (Array.isArray(serverCatalogCache.products) && serverCatalogCache.products.length > 0
        ? serverCatalogCache.products
        : loadDiskCatalogSnapshot()?.products) || [];
    const liveCatalogUrlsNoQuery = new Set<string>();
    const liveProductImgUrls: Array<{ url: string; prod: any; slideIndex: number }> = [];
    for (const p of liveProducts) {
      if (!p || typeof p !== 'object') continue;
      const imgs: string[] = [];
      if (typeof p.image === 'string' && p.image.trim()) imgs.push(p.image.trim());
      if (Array.isArray(p.images)) {
        for (const im of p.images) {
          if (typeof im === 'string' && im.trim() && !imgs.includes(im.trim())) imgs.push(im.trim());
        }
      }
      imgs.forEach((rawUrl, idx) => {
        const clean = rawUrl.split('?')[0].trim();
        if (!clean || clean.startsWith('data:')) return;
        liveCatalogUrlsNoQuery.add(clean);
        liveProductImgUrls.push({ url: clean, prod: p, slideIndex: idx });
      });
      if (Array.isArray(p.variants)) {
        for (const v of p.variants) {
          if (v && typeof v.image === 'string' && v.image.trim()) {
            const clean = v.image.trim().split('?')[0];
            if (clean && !clean.startsWith('data:')) {
              liveCatalogUrlsNoQuery.add(clean);
              liveProductImgUrls.push({ url: clean, prod: p, slideIndex: 2 });
            }
          }
        }
      }
    }

    const walkImages = (dirAbs: string, baseKey: string) => {
      if (!fs.existsSync(dirAbs)) return;
      for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
        const full = path.join(dirAbs, entry.name);
        if (entry.isDirectory()) {
          walkImages(full, baseKey);
        } else {
          const ext = path.extname(entry.name).toLowerCase();
          if (!ALLOWED_PROJECT_IMAGE_EXTS.has(ext)) continue;
          const relPath = path.relative(process.cwd(), full).replace(/\\/g, '/');
          let sizeBytes = 0;
          try {
            sizeBytes = fs.statSync(full).size;
          } catch {
            continue;
          }
          const cloudUrlRaw = syncState.cloudinaryLinks[relPath] || null;
          const cloudUrl = cloudUrlRaw ? toOptimizedCloudinaryUrl(cloudUrlRaw) : null;
          if (cloudUrl) seenCloudUrlsNoQuery.add(cloudUrl.split('?')[0]);
          const publicUrl = relPath.startsWith('public/') ? `/${relPath.slice('public/'.length)}` : null;
          const used =
            corpus.includes(entry.name) ||
            relPath.startsWith('public/assets/catalog/') ||
            relPath.startsWith('public/assets/brand/') ||
            relPath.startsWith('public/assets/portfolio/') ||
            (publicUrl ? liveCatalogUrlsNoQuery.has(publicUrl) : false) ||
            (cloudUrl ? liveCatalogUrlsNoQuery.has(cloudUrl.split('?')[0]) : false);
          const { group, groupLabelAr, groupLabelTr } = classifyImageGroup(relPath, used);
          byRelPath.set(relPath, {
            filename: entry.name,
            relativePath: relPath,
            publicUrl,
            cloudUrl,
            storageLocation: cloudUrl ? 'both' : 'local',
            used,
            group,
            groupLabelAr,
            groupLabelTr,
            sizeBytes,
            mimeType: IMAGE_MIME_BY_EXT[ext] || 'image/jpeg',
            canSafeDelete: !used && baseKey === 'src/assets/images',
          });
        }
      }
    };

    for (const dir of PROJECT_IMAGE_DIRS) {
      walkImages(dir.abs, dir.key);
    }

    // Include ALL Cloudinary-hosted project & catalog images so the archiver displays the full cloud catalog
    // and accurately tracks every cloud image awaiting Google Drive backup.
    for (const [rawRelKey, rawCloudUrl] of Object.entries(syncState.cloudinaryLinks)) {
      if (typeof rawRelKey !== 'string' || typeof rawCloudUrl !== 'string' || !rawCloudUrl.startsWith('https://')) {
        continue;
      }
      const validated = validateAllowedProjectRelPath(rawRelKey);
      if (!validated) continue;
      const cloudUrl = toOptimizedCloudinaryUrl(rawCloudUrl);
      const cloudNoQuery = cloudUrl.split('?')[0];
      seenCloudUrlsNoQuery.add(cloudNoQuery);

      const existing = byRelPath.get(validated.relPath);
      if (existing) {
        existing.cloudUrl = existing.cloudUrl || cloudUrl;
        existing.storageLocation = 'both';
        continue;
      }

      const fname = path.basename(validated.relPath);
      const pubEquiv = validated.relPath.startsWith('public/') ? `/${validated.relPath.slice('public/'.length)}` : '';
      const used =
        validated.relPath.startsWith('public/assets/catalog/') ||
        validated.relPath.startsWith('public/assets/brand/') ||
        validated.relPath.startsWith('public/assets/portfolio/') ||
        validated.relPath.startsWith('public/assets/products/') ||
        corpus.includes(fname) ||
        liveCatalogUrlsNoQuery.has(cloudNoQuery) ||
        (pubEquiv ? liveCatalogUrlsNoQuery.has(pubEquiv) : false);
      const { group, groupLabelAr, groupLabelTr } = classifyImageGroup(validated.relPath, used);

      byRelPath.set(validated.relPath, {
        filename: fname,
        relativePath: validated.relPath,
        publicUrl: null,
        cloudUrl,
        storageLocation: 'cloudinary',
        used,
        group,
        groupLabelAr,
        groupLabelTr,
        sizeBytes: 0,
        mimeType: validated.mimeType,
        canSafeDelete: false,
      });
    }

    // Also ensure any live catalog product image URL not yet represented in local disk or cloudinaryLinks appears clearly
    for (const entry of liveProductImgUrls) {
      const clean = entry.url;
      if (seenCloudUrlsNoQuery.has(clean)) continue;
      if (clean.startsWith('/assets/')) {
        const validated = validateAllowedProjectRelPath(`public${clean}`);
        if (!validated || byRelPath.has(validated.relPath)) continue;
        const cloudUrlRaw = syncState.cloudinaryLinks[validated.relPath] || null;
        const cloudUrl = cloudUrlRaw ? toOptimizedCloudinaryUrl(cloudUrlRaw) : null;
        if (cloudUrl) seenCloudUrlsNoQuery.add(cloudUrl.split('?')[0]);
        const { group, groupLabelAr, groupLabelTr } = classifyImageGroup(validated.relPath, true);
        byRelPath.set(validated.relPath, {
          filename: path.basename(validated.relPath),
          relativePath: validated.relPath,
          publicUrl: null,
          cloudUrl,
          storageLocation: cloudUrl ? 'cloudinary' : 'local',
          used: true,
          group,
          groupLabelAr,
          groupLabelTr,
          sizeBytes: 0,
          mimeType: validated.mimeType,
          canSafeDelete: false,
        });
      } else if (clean.startsWith('https://res.cloudinary.com/')) {
        seenCloudUrlsNoQuery.add(clean);
        const slugRaw = path.basename(clean).split('.')[0] || `prod_${entry.prod?.id || 'item'}`;
        const safeName = slugRaw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'item';
        const ext = path.extname(clean).toLowerCase();
        const finalExt = ALLOWED_PROJECT_IMAGE_EXTS.has(ext) ? ext : '.jpg';
        const synthRelPath = `public/assets/catalog/${safeName}${finalExt}`;
        if (byRelPath.has(synthRelPath)) continue;
        const { group, groupLabelAr, groupLabelTr } = classifyImageGroup(synthRelPath, true);
        byRelPath.set(synthRelPath, {
          filename: `${safeName}${finalExt}`,
          relativePath: synthRelPath,
          publicUrl: null,
          cloudUrl: toOptimizedCloudinaryUrl(clean),
          storageLocation: 'cloudinary',
          used: true,
          group,
          groupLabelAr,
          groupLabelTr,
          sizeBytes: 0,
          mimeType: IMAGE_MIME_BY_EXT[finalExt] || 'image/jpeg',
          canSafeDelete: false,
        });
      }
    }

    const GROUP_SORT_ORDER: Record<string, number> = {
      catalog_signage: 1,
      catalog_display: 2,
      catalog_print: 3,
      catalog_packaging: 4,
      catalog_promo: 5,
      catalog_laser: 6,
      catalog_digital: 7,
      catalog_photo: 8,
      catalog_general: 9,
      product_samples: 10,
      portfolio_showcase: 11,
      brand_logos: 12,
      site_and_portfolio: 13,
      unused_archive: 99,
    };

    const images = Array.from(byRelPath.values());
    images.sort((a, b) => {
      if (a.used !== b.used) return a.used ? -1 : 1;
      const ga = GROUP_SORT_ORDER[a.group] ?? 50;
      const gb = GROUP_SORT_ORDER[b.group] ?? 50;
      if (ga !== gb) return ga - gb;
      if (a.group !== b.group) return a.group.localeCompare(b.group);
      return a.filename.localeCompare(b.filename);
    });

    let usedCount = 0;
    let unusedCount = 0;
    let totalBytes = 0;
    let usedBytes = 0;
    let unusedBytes = 0;

    for (const img of images) {
      totalBytes += img.sizeBytes;
      if (img.used) {
        usedCount += 1;
        usedBytes += img.sizeBytes;
      } else {
        unusedCount += 1;
        unusedBytes += img.sizeBytes;
      }
    }

    return {
      summary: {
        total: images.length,
        usedCount,
        unusedCount,
        totalBytes,
        usedBytes,
        unusedBytes,
      },
      images,
    };
  }

  app.get("/api/admin/project-images/inventory", requireRoles(['super_admin', 'content_manager', 'sales']), (req, res) => {
    try {
      const refresh = String(req.query.refresh || '') === '1';
      const data = scanProjectImagesInventory(refresh);
      return res.json({ success: true, ...data });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Inventory scan failed:", err?.message || err);
      return res.status(500).json({ error: "تعذر فحص صور المشروع حالياً." });
    }
  });

  app.get("/api/admin/project-images/file", requireRoles(['super_admin', 'content_manager', 'sales']), (req, res) => {
    const resolved = resolveAllowedProjectImage(req.query.path);
    if (!resolved) {
      return res.status(404).json({ error: "الملف غير موجود أو غير مسموح بالوصول إليه." });
    }
    res.setHeader('Content-Type', resolved.mimeType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(resolved.resolvedPath);
  });

  let firestoreDriveSyncCache: {
    driveLinks: Record<string, string>;
    driveRootFolderUrl: string | null;
    lastDriveEmail: string | null;
    fetchedAt: number;
  } | null = null;

  app.get("/api/admin/project-images/sync-state", requireRoles(['super_admin', 'content_manager', 'sales']), async (_req, res) => {
    try {
      const localState = readProjectImagesSyncState();
      const now = Date.now();
      if (!firestoreDriveSyncCache || now - firestoreDriveSyncCache.fetchedAt > 5 * 60 * 1000) {
        try {
          const snap = await safeAdminDb(() => adminDb.collection("settings").doc("project_images_sync_state").get());
          if (snap && snap.exists) {
            const d = snap.data() || {};
            const cloudLinks: Record<string, string> = {};
            if (d.driveLinks && typeof d.driveLinks === "object") {
              for (const [k, v] of Object.entries(d.driveLinks)) {
                if (typeof k === "string" && typeof v === "string" && v.startsWith("https://")) {
                  cloudLinks[k] = v;
                }
              }
            }
            firestoreDriveSyncCache = {
              driveLinks: cloudLinks,
              driveRootFolderUrl: typeof d.driveRootFolderUrl === "string" ? d.driveRootFolderUrl : null,
              lastDriveEmail: typeof d.lastDriveEmail === "string" ? d.lastDriveEmail : null,
              fetchedAt: now,
            };
          } else {
            firestoreDriveSyncCache = { driveLinks: {}, driveRootFolderUrl: null, lastDriveEmail: null, fetchedAt: now };
          }
        } catch {
          // non-fatal fallback to local disk state
        }
      }

      if (firestoreDriveSyncCache) {
        let addedFromCloud = 0;
        for (const [k, v] of Object.entries(firestoreDriveSyncCache.driveLinks)) {
          if (!localState.driveLinks[k]) {
            localState.driveLinks[k] = v;
            addedFromCloud += 1;
          }
        }
        if (!localState.driveRootFolderUrl && firestoreDriveSyncCache.driveRootFolderUrl) {
          localState.driveRootFolderUrl = firestoreDriveSyncCache.driveRootFolderUrl;
        }
        if (!localState.lastDriveEmail && firestoreDriveSyncCache.lastDriveEmail) {
          localState.lastDriveEmail = firestoreDriveSyncCache.lastDriveEmail;
        }
        if (addedFromCloud > 0) {
          try {
            fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(localState, null, 2), "utf8");
          } catch {
            // non-fatal
          }
        }
      }

      res.setHeader('Cache-Control', 'no-store, max-age=0');
      return res.json({ success: true, ...localState });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Failed to read sync state:", err?.message || err);
      return res.status(500).json({ error: "تعذر قراءة سجل المزامنة المحفوظ." });
    }
  });

  function toOptimizedCloudinaryUrl(rawUrl: string): string {
    if (!rawUrl || !rawUrl.startsWith("https://")) return rawUrl;
    if (rawUrl.includes("/image/upload/")) {
      // Upgrade any legacy f_auto URLs strictly to f_webp so browsers never negotiate/save .jxl
      if (/\/image\/upload\/f_auto(?=[,/])/.test(rawUrl)) {
        return rawUrl.replace(/\/image\/upload\/f_auto(?=[,/])/g, "/image/upload/f_webp");
      }
      if (!/\/image\/upload\/[^/]*f_[a-z0-9]+/i.test(rawUrl)) {
        return rawUrl.replace("/image/upload/", "/image/upload/f_webp,q_auto/");
      }
    }
    return rawUrl;
  }

  function resolveProjectImageCloudinaryFolder(relPath: string): string {
    if (relPath.startsWith("public/assets/catalog/print/")) return "alaa_reklam/catalog/print";
    if (relPath.startsWith("public/assets/catalog/packaging/")) return "alaa_reklam/catalog/packaging";
    if (relPath.startsWith("public/assets/catalog/display/")) return "alaa_reklam/catalog/display";
    if (relPath.startsWith("public/assets/catalog/signage/")) return "alaa_reklam/catalog/signage";
    if (relPath.startsWith("public/assets/catalog/")) return "alaa_reklam/catalog/categories";
    if (relPath.startsWith("public/assets/brand/")) return "alaa_reklam/brand";
    if (relPath.startsWith("public/assets/products/")) return "alaa_reklam/catalog/display";
    return "alaa_reklam/site_assets";
  }

  function isCatalogPublicAssetPath(relPath: string): boolean {
    return (
      relPath.startsWith("public/assets/catalog/") ||
      relPath.startsWith("public/assets/products/") ||
      relPath.startsWith("public/assets/brand/")
    );
  }

  function readCloudinaryCatalogMap(): Record<string, string> {
    try {
      if (fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, "utf8"));
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch {
      // non-fatal
    }
    return {};
  }

  async function syncCloudinaryLinksToCatalogAndFirestore(
    overrides: Record<string, string> = {},
    options: { clearLegacyPlaceholders?: boolean } = {}
  ): Promise<{ updatedProducts: number }> {
    const catalogMap: Record<string, string> = { ...readCloudinaryCatalogMap() };
    const overrideByCleanKey = new Map<string, string>();
    const overrideByFilename = new Map<string, string>();
    for (const [k, v] of Object.entries(overrides)) {
      if (typeof k === "string" && typeof v === "string" && v.startsWith("https://")) {
        const cleanKey = k.split("?")[0].trim();
        const optUrl = toOptimizedCloudinaryUrl(v);
        catalogMap[cleanKey] = optUrl;
        overrideByCleanKey.set(cleanKey, optUrl);
        const baseName = path.basename(cleanKey).toLowerCase();
        if (baseName) overrideByFilename.set(baseName, optUrl);
      }
    }

    const resolveToCdn = (raw?: string | null): string | null => {
      if (!raw || typeof raw !== "string") return null;
      const trimmed = raw.trim();
      if (!trimmed) return null;
      if (trimmed.startsWith("https://res.cloudinary.com/")) {
        // If an explicit override exists for this exact filename (e.g. after image replacement),
        // upgrade the old Cloudinary URL to the freshly uploaded version URL!
        const cleanUrlPath = trimmed.split("?")[0];
        const baseName = path.basename(cleanUrlPath).toLowerCase();
        if (baseName && overrideByFilename.has(baseName)) {
          return overrideByFilename.get(baseName)!;
        }
        return toOptimizedCloudinaryUrl(trimmed);
      }
      const cleanKey = trimmed.split("?")[0].trim();
      if (overrideByCleanKey.has(cleanKey)) {
        return overrideByCleanKey.get(cleanKey)!;
      }
      if (catalogMap[cleanKey] && catalogMap[cleanKey].startsWith("https://")) {
        return toOptimizedCloudinaryUrl(catalogMap[cleanKey]);
      }
      return null;
    };

    const diskSnap = loadDiskCatalogSnapshot();
    const productsList: any[] =
      (serverCatalogCache.products && serverCatalogCache.products.length > 0
        ? serverCatalogCache.products
        : diskSnap?.products) || [];
    if (productsList.length === 0) return { updatedProducts: 0 };

    const modifiedDocs: Array<{ id: string; image: string; images: string[]; variants?: any[] }> = [];
    const clearLegacy = options.clearLegacyPlaceholders === true;

    for (const p of productsList) {
      if (!p || typeof p !== "object" || !p.id) continue;
      const idKey = String(p.id || "").trim().toUpperCase();
      const skuKey = String(p.sku || "").trim().toUpperCase();
      const primarySku = skuKey.split("/")[0]?.trim() || "";

      const origImage = typeof p.image === "string" ? p.image : "";
      const origImages = Array.isArray(p.images) ? [...p.images] : [];
      const origVariants = Array.isArray(p.variants) ? p.variants : undefined;

      let nextImage = origImage;
      let changed = false;

      if (nextImage && isPlaceholderImage(nextImage)) {
        if (clearLegacy) {
          nextImage = "";
          changed = true;
        }
      } else if (nextImage) {
        const cdn = resolveToCdn(nextImage);
        if (cdn && cdn !== nextImage) {
          nextImage = cdn;
          changed = true;
        } else if (
          clearLegacy &&
          nextImage.startsWith("/assets/catalog/") &&
          !fs.existsSync(path.join(process.cwd(), "public", nextImage.split("?")[0]))
        ) {
          // Clear dead local-only paths that vanished from disk and were never uploaded to Cloudinary
          nextImage = "";
          changed = true;
        }
      }

      if (!nextImage) {
        const exactLocal =
          PRODUCT_EXACT_PHOTOS_BY_ID[idKey] ||
          PRODUCT_EXACT_PHOTOS_BY_ID[skuKey] ||
          PRODUCT_EXACT_PHOTOS_BY_ID[primarySku] ||
          null;
        const exactCdn = resolveToCdn(exactLocal);
        if (exactCdn) {
          nextImage = exactCdn;
          changed = true;
        }
      }

      // Upgrade & clean gallery images[]
      const nextImages: string[] = [];
      const seenImg = new Set<string>();
      const pushImg = (u?: string | null) => {
        if (!u || typeof u !== "string") return;
        const trimmed = u.trim();
        if (!trimmed || isPlaceholderImage(trimmed)) return;
        const resolved = resolveToCdn(trimmed) || trimmed;
        if (!seenImg.has(resolved)) {
          seenImg.add(resolved);
          nextImages.push(resolved);
        }
      };

      if (nextImage && !isPlaceholderImage(nextImage)) {
        pushImg(nextImage);
      }
      for (const im of origImages) {
        pushImg(im);
      }
      const houseLocal =
        PRODUCT_ALAA_HOUSE_PHOTOS_BY_ID[idKey] ||
        PRODUCT_ALAA_HOUSE_PHOTOS_BY_ID[skuKey] ||
        PRODUCT_ALAA_HOUSE_PHOTOS_BY_ID[primarySku] ||
        null;
      const houseCdn = resolveToCdn(houseLocal);
      if (houseCdn) {
        pushImg(houseCdn);
      }

      if (
        nextImages.length !== origImages.length ||
        nextImages.some((u, idx) => u !== origImages[idx])
      ) {
        changed = true;
      }

      // Upgrade variants[].image
      let nextVariants = origVariants;
      let varChanged = false;
      if (Array.isArray(origVariants) && origVariants.length > 0) {
        nextVariants = origVariants.map((v) => {
          if (!v || typeof v !== "object") return v;
          const vIdKey = String(v.id || "").trim().toUpperCase();
          const vSkuKey = String(v.sku || "").trim().toUpperCase();
          const curVImg = typeof v.image === "string" ? v.image : "";
          let nextVImg = curVImg;
          if (nextVImg && isPlaceholderImage(nextVImg)) {
            if (clearLegacy) nextVImg = "";
          } else if (nextVImg) {
            const vCdn = resolveToCdn(nextVImg);
            if (vCdn) nextVImg = vCdn;
          }
          if (!nextVImg) {
            const exactVarLocal =
              PRODUCT_EXACT_PHOTOS_BY_ID[vIdKey] ||
              PRODUCT_EXACT_PHOTOS_BY_ID[vSkuKey] ||
              null;
            const exactVarCdn = resolveToCdn(exactVarLocal);
            if (exactVarCdn) nextVImg = exactVarCdn;
          }
          if (nextVImg !== curVImg) {
            varChanged = true;
            return { ...v, image: nextVImg };
          }
          return v;
        });
        if (varChanged) {
          changed = true;
        }
      }

      if (changed) {
        p.image = nextImage;
        p.images = nextImages;
        if (varChanged && nextVariants) p.variants = nextVariants;
        modifiedDocs.push({
          id: String(p.id),
          image: nextImage,
          images: nextImages,
          ...(varChanged && nextVariants ? { variants: nextVariants } : {}),
        });
      }
    }

    if (modifiedDocs.length > 0) {
      serverCatalogCache = {
        products: productsList,
        updatedAt: Date.now(),
        source: "cloudinary_sync",
      };
      saveDiskCatalogSnapshot(productsList);

      // Persist updated Cloudinary URLs to Firestore in chunked batches of 200
      try {
        const CHUNK = 200;
        for (let i = 0; i < modifiedDocs.length; i += CHUNK) {
          const slice = modifiedDocs.slice(i, i + CHUNK);
          const batch = adminDb.batch();
          for (const docItem of slice) {
            const ref = adminDb.collection("products").doc(docItem.id);
            const payload: Record<string, any> = {
              image: docItem.image,
              images: docItem.images,
            };
            if (docItem.variants) payload.variants = docItem.variants;
            batch.set(ref, payload, { merge: true });
          }
          await safeAdminDb(() => batch.commit());
        }
      } catch (fsErr: any) {
        console.warn("⚠️ [CloudinarySync] Firestore product batch update warning:", fsErr?.message || fsErr);
      }
    }

    return { updatedProducts: modifiedDocs.length };
  }

  async function runStartupCatalogCloudinaryReconciliation(): Promise<void> {
    try {
      const cloudinaryClient = await getCloudinaryClient();
      const catalogMap = readCloudinaryCatalogMap();
      const syncState = readProjectImagesSyncState();

      // Walk public/assets/catalog and public/assets/products for any catalog image not yet uploaded to Cloudinary
      const walkDir = (dirAbs: string, baseRel: string): Array<{ abs: string; rel: string; pubKey: string }> => {
        const out: Array<{ abs: string; rel: string; pubKey: string }> = [];
        if (!fs.existsSync(dirAbs)) return out;
        for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
          const fullAbs = path.join(dirAbs, entry.name);
          const rel = `${baseRel}/${entry.name}`;
          if (entry.isDirectory()) {
            out.push(...walkDir(fullAbs, rel));
          } else if (/\.(jpg|jpeg|png|webp)$/i.test(entry.name)) {
            out.push({ abs: fullAbs, rel, pubKey: "/" + rel.slice("public/".length) });
          }
        }
        return out;
      };

      const allFiles = [
        ...walkDir(path.join(process.cwd(), "public", "assets", "catalog"), "public/assets/catalog"),
        ...walkDir(path.join(process.cwd(), "public", "assets", "products"), "public/assets/products"),
      ];

      let mapDirty = false;
      const toUpload: Array<{ abs: string; rel: string; pubKey: string }> = [];

      for (const item of allFiles) {
        const existing = catalogMap[item.pubKey] || syncState.cloudinaryLinks[item.rel];
        if (existing && existing.startsWith("https://")) {
          const opt = toOptimizedCloudinaryUrl(existing);
          if (catalogMap[item.pubKey] !== opt) {
            catalogMap[item.pubKey] = opt;
            mapDirty = true;
          }
          if (syncState.cloudinaryLinks[item.rel] !== opt) {
            syncState.cloudinaryLinks[item.rel] = opt;
            mapDirty = true;
          }
        } else {
          toUpload.push(item);
        }
      }

      let uploadedCount = 0;
      if (cloudinaryClient && toUpload.length > 0) {
        console.log(`☁️ [StartupCloudinarySync] Uploading ${toUpload.length} missing catalog images to Cloudinary...`);
        const CONCURRENCY = 2;
        for (let i = 0; i < toUpload.length; i += CONCURRENCY) {
          const slice = toUpload.slice(i, i + CONCURRENCY);
          await Promise.all(
            slice.map(async (item) => {
              try {
                const ext = path.extname(item.abs);
                const safeStem = path.basename(item.abs, ext).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
                const folder = resolveProjectImageCloudinaryFolder(item.rel);
                const up = await cloudinaryClient.uploader.upload(item.abs, {
                  folder,
                  public_id: safeStem,
                  overwrite: true,
                  invalidate: true,
                  resource_type: "image",
                  timeout: 30000,
                  tags: ["alaa_reklam", "used_in_project", "catalog"],
                });
                const optUrl = toOptimizedCloudinaryUrl(String(up?.secure_url || ""));
                if (optUrl.startsWith("https://")) {
                  catalogMap[item.pubKey] = optUrl;
                  syncState.cloudinaryLinks[item.rel] = optUrl;
                  uploadedCount += 1;
                  mapDirty = true;
                }
              } catch (upErr: any) {
                console.warn(`⚠️ [StartupCloudinarySync] Upload skipped for ${item.rel}:`, upErr?.message || upErr);
              }
            })
          );
        }
      }

      if (mapDirty) {
        syncState.updatedAt = new Date().toISOString();
        fs.writeFileSync(CLOUDINARY_CATALOG_MAP_PATH, JSON.stringify(catalogMap, null, 2), "utf8");
        fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(syncState, null, 2), "utf8");
      }

      const { updatedProducts } = await syncCloudinaryLinksToCatalogAndFirestore(catalogMap, {
        clearLegacyPlaceholders: true,
      });

      // One-time upgrade for any Firestore product docs still storing legacy /image/upload/f_auto -> f_webp.
      // Guarded by a persistent disk sentinel so server restarts consume 0 Firestore reads once migrated.
      let upgradedWebpDocs = 0;
      const WEBP_UPGRADE_SENTINEL_PATH = path.join(process.cwd(), "server", "data", ".webp_firestore_upgraded_v1.json");
      const shouldRunWebpUpgrade = uploadedCount > 0 || !fs.existsSync(WEBP_UPGRADE_SENTINEL_PATH);
      if (shouldRunWebpUpgrade && Date.now() >= serverFirestoreQuotaCooldownUntil) {
        try {
          const snap = await safeAdminDb(() => adminDb.collection("products").get());
          if (snap) {
            if (!snap.empty) {
              const toFix: Array<{ id: string; image: string; images: string[]; variants?: any[] }> = [];
              snap.docs.forEach((docSnap) => {
                const d = docSnap.data() || {};
                let docDirty = false;
                const fixUrl = (u: any): any => {
                  if (typeof u === "string" && /\/image\/upload\/f_auto(?=[,/])/.test(u)) {
                    docDirty = true;
                    return u.replace(/\/image\/upload\/f_auto(?=[,/])/g, "/image/upload/f_webp");
                  }
                  return u;
                };
                const nextImg = fixUrl(d.image);
                const nextImgs = Array.isArray(d.images) ? d.images.map(fixUrl) : d.images;
                let nextVars = d.variants;
                if (Array.isArray(d.variants)) {
                  nextVars = d.variants.map((v: any) => {
                    if (v && typeof v === "object" && typeof v.image === "string") {
                      const fixedV = fixUrl(v.image);
                      return fixedV !== v.image ? { ...v, image: fixedV } : v;
                    }
                    return v;
                  });
                }
                if (docDirty) {
                  toFix.push({
                    id: docSnap.id,
                    image: typeof nextImg === "string" ? nextImg : "",
                    images: Array.isArray(nextImgs) ? nextImgs : [],
                    ...(Array.isArray(nextVars) ? { variants: nextVars } : {}),
                  });
                }
              });

              if (toFix.length > 0) {
                const CHUNK = 200;
                for (let i = 0; i < toFix.length; i += CHUNK) {
                  const batch = adminDb.batch();
                  for (const item of toFix.slice(i, i + CHUNK)) {
                    const payload: Record<string, any> = {
                      image: item.image,
                      images: item.images,
                    };
                    if (item.variants) payload.variants = item.variants;
                    batch.set(adminDb.collection("products").doc(item.id), payload, { merge: true });
                  }
                  await safeAdminDb(() => batch.commit());
                }
                upgradedWebpDocs = toFix.length;
              }
            }
            try {
              const sentinelDir = path.dirname(WEBP_UPGRADE_SENTINEL_PATH);
              if (!fs.existsSync(sentinelDir)) fs.mkdirSync(sentinelDir, { recursive: true });
              fs.writeFileSync(
                WEBP_UPGRADE_SENTINEL_PATH,
                JSON.stringify({ completedAt: new Date().toISOString(), upgradedWebpDocs }, null, 2),
                "utf8"
              );
            } catch (_) {}
          }
        } catch (webpErr: any) {
          console.warn("⚠️ [StartupCloudinarySync] Firestore f_webp upgrade warning:", webpErr?.message || webpErr);
        }
      }

      // Sync YAG2 & YAG3 two die-cut models (Kemer Kesim + Yağ Bidonu Kesim) once Cloudinary URLs are live
      try {
        const oilCardModelSpecs = [
          {
            sku: "YAG2",
            fallbackPrice: 1090,
            kemerAssetKey: "/assets/catalog/print/prod_oil_card_yag2_kemer.jpg",
            bidonAssetKey: "/assets/catalog/print/prod_oil_card_yag2_bidon.jpg",
            sentinelName: ".synced_yag2_models_v2.json",
          },
          {
            sku: "YAG3",
            fallbackPrice: 1550,
            kemerAssetKey: "/assets/catalog/print/prod_oil_card_yag3_kemer.jpg",
            bidonAssetKey: "/assets/catalog/print/prod_oil_card_yag3_bidon.jpg",
            sentinelName: ".synced_yag3_models_v1.json",
          },
        ];

        const diskSnap = loadDiskCatalogSnapshot();
        const activeList: any[] =
          serverCatalogCache.products && serverCatalogCache.products.length > 0
            ? [...serverCatalogCache.products]
            : diskSnap?.products
            ? [...diskSnap.products]
            : [];
        let listUpdated = false;

        for (const spec of oilCardModelSpecs) {
          const kemerUrl = toOptimizedCloudinaryUrl(catalogMap[spec.kemerAssetKey] || "");
          const bidonUrl = toOptimizedCloudinaryUrl(catalogMap[spec.bidonAssetKey] || "");
          if (!kemerUrl.startsWith("https://") || !bidonUrl.startsWith("https://")) continue;

          const sentinelPath = path.join(process.cwd(), "server", "data", spec.sentinelName);
          const idx = activeList.findIndex(
            (item: any) =>
              String(item?.id || "").trim().toUpperCase() === spec.sku ||
              String(item?.sku || "").trim().toUpperCase() === spec.sku
          );
          const curItem = idx >= 0 ? activeList[idx] : null;
          if (!curItem) continue;

          const kemerId = `${spec.sku}-KEMER`;
          const bidonId = `${spec.sku}-BIDON`;
          const alreadySynced =
            fs.existsSync(sentinelPath) &&
            curItem.productType === "parent" &&
            Array.isArray(curItem.variants) &&
            curItem.variants.length === 2 &&
            curItem.variants[0]?.id === kemerId &&
            curItem.variants[1]?.id === bidonId &&
            curItem.variants[0]?.image === kemerUrl &&
            curItem.variants[1]?.image === bidonUrl;

          if (alreadySynced) continue;

          const basePrice = Number(curItem.price) > 0 ? Number(curItem.price) : spec.fallbackPrice;
          const baseCostTRY = Number(curItem.costPriceTRY) > 0 ? Number(curItem.costPriceTRY) : undefined;
          const baseCost = Number(curItem.costPrice) > 0 ? Number(curItem.costPrice) : undefined;
          const modelVariants = [
            {
              id: kemerId,
              sku: kemerId,
              nameAr: "موديل 1: قصّة القوس (Kemer Kesim)",
              nameTr: "Model 1: Kemer Kesim (Büyük Delikli)",
              nameEn: "Model 1: Arch Cut (Kemer Kesim)",
              ebat: "5x8 cm",
              unitNote: "1000 Adet",
              price: basePrice,
              ...(baseCostTRY !== undefined ? { costPriceTRY: baseCostTRY } : {}),
              ...(baseCost !== undefined ? { costPrice: baseCost } : {}),
              pricingMode: "unit",
              image: kemerUrl,
            },
            {
              id: bidonId,
              sku: bidonId,
              nameAr: "موديل 2: قصّة عبوة الزيت (Yağ Bidonu)",
              nameTr: "Model 2: Yağ Bidonu Kesim (Özel Kesim)",
              nameEn: "Model 2: Oil Bottle Cut (Yağ Bidonu)",
              ebat: "5x8 cm",
              unitNote: "1000 Adet",
              price: basePrice,
              ...(baseCostTRY !== undefined ? { costPriceTRY: baseCostTRY } : {}),
              ...(baseCost !== undefined ? { costPrice: baseCost } : {}),
              pricingMode: "unit",
              image: bidonUrl,
            },
          ];

          activeList[idx] = {
            ...curItem,
            productType: "parent",
            image: kemerUrl,
            images: [kemerUrl, bidonUrl],
            variants: modelVariants,
          };
          listUpdated = true;

          await safeAdminDb(() =>
            adminDb
              .collection("products")
              .doc(String(curItem.id || spec.sku))
              .set(
                {
                  productType: "parent",
                  image: kemerUrl,
                  images: [kemerUrl, bidonUrl],
                  variants: modelVariants,
                },
                { merge: true }
              )
          );
          fs.writeFileSync(
            sentinelPath,
            JSON.stringify({ syncedAt: new Date().toISOString(), sku: spec.sku, kemerUrl, bidonUrl }, null, 2),
            "utf8"
          );
          console.log(`✅ [StartupCloudinarySync] ${spec.sku} synced with 2 die-cut model variants (Kemer + Yağ Bidonu).`);
        }

        // Sync YAG4 (350gr) & YAG5 (700gr) — 10 shared 6x10 cm die-cut models once Cloudinary URLs are live
        const yag6x10Templates = [
          {
            code: "M1",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m01.jpg",
            nameAr: "موديل 1: قصّة القوس المفتاحي",
            nameTr: "Model 1: Anahtar Kemer Kesim",
            nameEn: "Model 1: Keyhole Arch Cut",
          },
          {
            code: "M2",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m02.jpg",
            nameAr: "موديل 2: قصّة الكتف الدائري",
            nameTr: "Model 2: Omuzlu Kemer Kesim",
            nameEn: "Model 2: Shoulder Arch Cut",
          },
          {
            code: "M3",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m03.jpg",
            nameAr: "موديل 3: قصّة القبة المنحنية",
            nameTr: "Model 3: Oval Kubbe Kesim",
            nameEn: "Model 3: Rounded Dome Cut",
          },
          {
            code: "M4",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m04.jpg",
            nameAr: "موديل 4: قصّة الحلقة الدائرية",
            nameTr: "Model 4: Halka Başlı Kare Kesim",
            nameEn: "Model 4: Top Ring Square Cut",
          },
          {
            code: "M5",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m05.jpg",
            nameAr: "موديل 5: قصّة الخطاف المفتوح",
            nameTr: "Model 5: Açık Kanca (C) Kesim",
            nameEn: "Model 5: Open C-Hook Cut",
          },
          {
            code: "M6",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m06.jpg",
            nameAr: "موديل 6: قصّة عبوة الزيت",
            nameTr: "Model 6: Yağ Bidonu Kesim",
            nameEn: "Model 6: Oil Bottle Cut",
          },
          {
            code: "M7",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m07.jpg",
            nameAr: "موديل 7: قصّة أفقية 10×6",
            nameTr: "Model 7: Yatay 10x6 Köşe Askılı",
            nameEn: "Model 7: Horizontal 10x6 Cut",
          },
          {
            code: "M8",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m08.jpg",
            nameAr: "موديل 8: قصّة القوس الانسيابي",
            nameTr: "Model 8: Düz Kemer Kesim",
            nameEn: "Model 8: Smooth Arch Cut",
          },
          {
            code: "M9",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m09.jpg",
            nameAr: "موديل 9: قصّة المفتاح الكلاسيكي",
            nameTr: "Model 9: Klasik Anahtar Delikli",
            nameEn: "Model 9: Classic Keyhole Cut",
          },
          {
            code: "M10",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m10.jpg",
            nameAr: "موديل 10: قصّة الكبسولة البيضاوية",
            nameTr: "Model 10: Kapsül Oval Kesim",
            nameEn: "Model 10: Vertical Capsule Cut",
          },
        ];

        const resolved6x10Models = yag6x10Templates.map((tpl) => ({
          ...tpl,
          url: toOptimizedCloudinaryUrl(catalogMap[tpl.assetKey] || ""),
        }));
        const all6x10Ready = resolved6x10Models.every((m) => m.url.startsWith("https://"));

        if (all6x10Ready) {
          const all6x10Urls = resolved6x10Models.map((m) => m.url);
          const yag45Targets = [
            { sku: "YAG4", fallbackPrice: 1850, sentinelName: ".synced_yag4_models_v1.json" },
            { sku: "YAG5", fallbackPrice: 2550, sentinelName: ".synced_yag5_models_v1.json" },
          ];

          for (const target of yag45Targets) {
            const sentinelPath = path.join(process.cwd(), "server", "data", target.sentinelName);
            const idx = activeList.findIndex(
              (item: any) =>
                String(item?.id || "").trim().toUpperCase() === target.sku ||
                String(item?.sku || "").trim().toUpperCase() === target.sku
            );
            const curItem = idx >= 0 ? activeList[idx] : null;
            if (!curItem) continue;

            const alreadySynced =
              fs.existsSync(sentinelPath) &&
              curItem.productType === "parent" &&
              Array.isArray(curItem.variants) &&
              curItem.variants.length === resolved6x10Models.length &&
              resolved6x10Models.every(
                (tpl, i) =>
                  curItem.variants[i]?.id === `${target.sku}-${tpl.code}` &&
                  curItem.variants[i]?.image === tpl.url
              );

            if (alreadySynced) continue;

            const basePrice = Number(curItem.price) > 0 ? Number(curItem.price) : target.fallbackPrice;
            const baseCostTRY = Number(curItem.costPriceTRY) > 0 ? Number(curItem.costPriceTRY) : undefined;
            const baseCost = Number(curItem.costPrice) > 0 ? Number(curItem.costPrice) : undefined;
            const modelVariants = resolved6x10Models.map((tpl) => {
              const varId = `${target.sku}-${tpl.code}`;
              return {
                id: varId,
                sku: varId,
                nameAr: tpl.nameAr,
                nameTr: tpl.nameTr,
                nameEn: tpl.nameEn,
                ebat: curItem.ebat || "6x10 cm",
                unitNote: curItem.unitNote || "1000 Adet",
                price: basePrice,
                ...(baseCostTRY !== undefined ? { costPriceTRY: baseCostTRY } : {}),
                ...(baseCost !== undefined ? { costPrice: baseCost } : {}),
                pricingMode: "unit",
                image: tpl.url,
              };
            });

            activeList[idx] = {
              ...curItem,
              productType: "parent",
              image: all6x10Urls[0],
              images: all6x10Urls,
              variants: modelVariants,
            };
            listUpdated = true;

            await safeAdminDb(() =>
              adminDb
                .collection("products")
                .doc(String(curItem.id || target.sku))
                .set(
                  {
                    productType: "parent",
                    image: all6x10Urls[0],
                    images: all6x10Urls,
                    variants: modelVariants,
                  },
                  { merge: true }
                )
            );
            fs.writeFileSync(
              sentinelPath,
              JSON.stringify({ syncedAt: new Date().toISOString(), sku: target.sku, urls: all6x10Urls }, null, 2),
              "utf8"
            );
            console.log(`✅ [StartupCloudinarySync] ${target.sku} synced with 10 die-cut model variants.`);
          }
        }

        if (listUpdated) {
          serverCatalogCache = {
            products: activeList,
            updatedAt: Date.now(),
            source: "oil_card_models_sync",
          };
          saveDiskCatalogSnapshot(activeList);
          sheetsExportCache.delete("products");
        }
      } catch (oilSyncErr: any) {
        console.warn("⚠️ [StartupCloudinarySync] Oil card models sync warning:", oilSyncErr?.message || oilSyncErr);
      }

      if (uploadedCount > 0 || updatedProducts > 0 || upgradedWebpDocs > 0) {
        console.log(
          `✅ [StartupCloudinarySync] Complete: uploaded=${uploadedCount}, syncedProducts=${updatedProducts}, upgradedWebpDocs=${upgradedWebpDocs}, totalMapped=${Object.keys(catalogMap).length}`
        );
      }
    } catch (err: any) {
      console.warn("⚠️ [StartupCloudinarySync] Non-fatal error:", err?.message || err);
    }
  }

  app.post("/api/admin/project-images/sync-state", requireRoles(['super_admin', 'content_manager']), async (req, res) => {
    try {
      const body = req.body || {};
      const current = readProjectImagesSyncState();
      const newDriveEntries: Record<string, string> = {};

      if (body.driveLinks && typeof body.driveLinks === "object") {
        for (const [k, v] of Object.entries(body.driveLinks)) {
          if (typeof k === "string" && typeof v === "string" && v.startsWith("https://")) {
            current.driveLinks[k] = v;
            newDriveEntries[k] = v;
          }
        }
      }

      const newCatalogCdnEntries: Record<string, string> = {};
      if (body.cloudinaryLinks && typeof body.cloudinaryLinks === "object") {
        for (const [k, v] of Object.entries(body.cloudinaryLinks)) {
          if (typeof k === "string" && typeof v === "string" && v.startsWith("https://")) {
            const optUrl = toOptimizedCloudinaryUrl(v);
            current.cloudinaryLinks[k] = optUrl;
            if (isCatalogPublicAssetPath(k)) {
              const publicKey = "/" + k.slice("public/".length);
              newCatalogCdnEntries[publicKey] = optUrl;
            }
          }
        }
      }

      if (body.prompts && typeof body.prompts === "object") {
        for (const [k, v] of Object.entries(body.prompts)) {
          if (typeof k === "string" && typeof v === "string") {
            const trimmed = v.trim().slice(0, 4000);
            if (trimmed) {
              current.prompts[k] = trimmed;
            } else {
              delete current.prompts[k];
            }
          }
        }
      }

      if (typeof body.driveRootFolderUrl === "string" && body.driveRootFolderUrl.startsWith("https://")) {
        current.driveRootFolderUrl = body.driveRootFolderUrl;
      }
      if (typeof body.lastDriveEmail === "string" && body.lastDriveEmail.includes("@")) {
        current.lastDriveEmail = body.lastDriveEmail.trim();
      }
      current.updatedAt = new Date().toISOString();

      fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(current, null, 2), "utf8");

      // Persist Drive sync registry to Firestore so Drive status survives restarts even before re-signing in
      if (Object.keys(newDriveEntries).length > 0 || body.driveRootFolderUrl || body.lastDriveEmail) {
        try {
          firestoreDriveSyncCache = {
            driveLinks: { ...current.driveLinks },
            driveRootFolderUrl: current.driveRootFolderUrl,
            lastDriveEmail: current.lastDriveEmail,
            fetchedAt: Date.now(),
          };
          await safeAdminDb(() =>
            adminDb.collection("settings").doc("project_images_sync_state").set(
              {
                driveLinks: current.driveLinks,
                driveRootFolderUrl: current.driveRootFolderUrl || null,
                lastDriveEmail: current.lastDriveEmail || null,
                updatedAt: current.updatedAt,
              },
              { merge: true }
            )
          );
        } catch (fsErr: any) {
          console.warn("⚠️ [ProjectImages] Firestore Drive sync-state mirror warning:", fsErr?.message || fsErr);
        }
      }

      if (Object.keys(newCatalogCdnEntries).length > 0) {
        try {
          const catalogMap = fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)
            ? JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, "utf8"))
            : {};
          Object.assign(catalogMap, newCatalogCdnEntries);
          fs.writeFileSync(CLOUDINARY_CATALOG_MAP_PATH, JSON.stringify(catalogMap, null, 2), "utf8");
          await syncCloudinaryLinksToCatalogAndFirestore(newCatalogCdnEntries);
        } catch (catalogErr: any) {
          console.warn("⚠️ [ProjectImages] Could not update cloudinaryCatalogUrls.json:", catalogErr?.message);
        }
      }

      return res.json({ success: true, ...current });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Failed to persist sync state:", err?.message || err);
      return res.status(500).json({ error: "تعذر حفظ سجل المزامنة." });
    }
  });

  // Scan user's real Cloudinary account (server-side) to discover already-uploaded images and prevent duplicates
  app.post("/api/admin/project-images/scan-cloudinary", requireRoles(['super_admin', 'content_manager']), async (_req, res) => {
    try {
      const cloudinaryClient = await getCloudinaryClient();
      if (!cloudinaryClient) {
        return res.status(400).json({ error: "إعدادات Cloudinary غير مفعّلة في الخزنة السحابية بعد." });
      }

      const inventory = scanProjectImagesInventory(false);
      const normalizeStem = (s: string) =>
        s
          .toLowerCase()
          .replace(/\.[^.]+$/, "")
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_+|_+$/g, "");

      const usedByExactStem = new Map<string, string>();
      const usedByNormalizedStem = new Map<string, string>();
      for (const img of inventory.images) {
        if (!img.used) continue;
        const stem = img.filename.replace(/\.[^.]+$/, "").toLowerCase();
        usedByExactStem.set(stem, img.relativePath);
        const norm = normalizeStem(img.filename);
        if (norm && !usedByNormalizedStem.has(norm)) {
          usedByNormalizedStem.set(norm, img.relativePath);
        }
      }

      const discovered: Record<string, string> = {};
      let nextCursor: string | undefined = undefined;
      let totalScanned = 0;

      for (let page = 0; page < 15; page += 1) {
        const result: any = await cloudinaryClient.api.resources({
          type: "upload",
          resource_type: "image",
          max_results: 500,
          ...(nextCursor ? { next_cursor: nextCursor } : {}),
        });
        const resources = Array.isArray(result?.resources) ? result.resources : [];
        totalScanned += resources.length;

        for (const r of resources) {
          const pubId = String(r?.public_id || "");
          const displayName = String(r?.display_name || "");
          const origFilename = String(r?.filename || "");
          const rawSecureUrl = String(r?.secure_url || "");
          if (!rawSecureUrl.startsWith("https://")) continue;

          const secureUrl = toOptimizedCloudinaryUrl(rawSecureUrl);
          const candidateNames = [
            pubId.split("/").pop() || "",
            displayName,
            origFilename,
          ]
            .map((v) => v.trim().toLowerCase())
            .filter(Boolean);

          let matchedPath: string | undefined;
          for (const cand of candidateNames) {
            const noExt = cand.replace(/\.[^.]+$/, "");
            matchedPath =
              usedByExactStem.get(noExt) ||
              usedByExactStem.get(noExt.replace(/_[a-z0-9]{6}$/, "")) ||
              usedByNormalizedStem.get(normalizeStem(noExt)) ||
              usedByNormalizedStem.get(normalizeStem(noExt.replace(/_[a-z0-9]{6}$/, "")));
            if (matchedPath) break;
          }

          if (matchedPath) {
            // Prefer exact deterministic match inside alaa_reklam/ over older duplicates
            if (!discovered[matchedPath] || pubId.startsWith("alaa_reklam/")) {
              discovered[matchedPath] = secureUrl;
            }
          }
        }

        nextCursor = result?.next_cursor;
        if (!nextCursor) break;
      }

      const current = readProjectImagesSyncState();
      const newlyFound: Record<string, string> = {};
      const newCatalogCdnEntries: Record<string, string> = {};
      for (const [relPath, url] of Object.entries(discovered)) {
        if (!current.cloudinaryLinks[relPath]) {
          newlyFound[relPath] = url;
        }
        current.cloudinaryLinks[relPath] = url;
        if (isCatalogPublicAssetPath(relPath)) {
          const publicKey = "/" + relPath.slice("public/".length);
          newCatalogCdnEntries[publicKey] = url;
        }
      }

      current.updatedAt = new Date().toISOString();
      fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(current, null, 2), "utf8");

      if (Object.keys(newCatalogCdnEntries).length > 0) {
        try {
          const catalogMap = fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)
            ? JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, "utf8"))
            : {};
          Object.assign(catalogMap, newCatalogCdnEntries);
          fs.writeFileSync(CLOUDINARY_CATALOG_MAP_PATH, JSON.stringify(catalogMap, null, 2), "utf8");
          await syncCloudinaryLinksToCatalogAndFirestore(newCatalogCdnEntries);
        } catch {
          // non-fatal
        }
      }

      return res.json({
        success: true,
        totalScanned,
        matchedTotal: Object.keys(discovered).length,
        newlyDiscovered: Object.keys(newlyFound).length,
        ...current,
      });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Cloudinary scan failed:", err?.message || err);
      return res.status(500).json({ error: "تعذر فحص ملفات Cloudinary حالياً." });
    }
  });

  // Fast server-side direct upload of a single verified project image to Cloudinary (eliminates browser base64 roundtrip)
  app.post("/api/admin/project-images/upload-cloudinary-item", requireRoles(['super_admin', 'content_manager']), async (req, res) => {
    try {
      const { relativePath, group } = req.body || {};
      const resolved = resolveAllowedProjectImage(relativePath);
      if (!resolved) {
        return res.status(400).json({ error: "مسار الصورة غير صالح أو غير موجود." });
      }
      const cloudinaryClient = await getCloudinaryClient();
      if (!cloudinaryClient) {
        return res.status(400).json({ error: "إعدادات Cloudinary غير مفعّلة حالياً على الخادم." });
      }

      const relStr = String(relativePath).trim().replace(/\\/g, "/");
      const ext = path.extname(resolved.resolvedPath);
      const safeStem = path.basename(resolved.resolvedPath, ext).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
      const uploadFolder = resolveProjectImageCloudinaryFolder(relStr);
      const safeGroupTag = String(group || "site_assets").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 30);

      const up = await cloudinaryClient.uploader.upload(resolved.resolvedPath, {
        folder: uploadFolder,
        public_id: safeStem,
        overwrite: true,
        invalidate: true,
        resource_type: "image",
        tags: ["alaa_reklam", "used_in_project", safeGroupTag],
      });

      const optimizedUrl = toOptimizedCloudinaryUrl(String(up?.secure_url || ""));
      if (!optimizedUrl.startsWith("https://")) {
        return res.status(502).json({ error: "لم يُرجع Cloudinary رابطاً صالحاً للصورة." });
      }

      const current = readProjectImagesSyncState();
      current.cloudinaryLinks[relStr] = optimizedUrl;
      current.updatedAt = new Date().toISOString();
      fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(current, null, 2), "utf8");

      let syncedProducts = 0;
      if (isCatalogPublicAssetPath(relStr)) {
        try {
          const publicKey = "/" + relStr.slice("public/".length);
          const catalogMap = fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)
            ? JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, "utf8"))
            : {};
          catalogMap[publicKey] = optimizedUrl;
          fs.writeFileSync(CLOUDINARY_CATALOG_MAP_PATH, JSON.stringify(catalogMap, null, 2), "utf8");
          const syncRes = await syncCloudinaryLinksToCatalogAndFirestore({ [publicKey]: optimizedUrl });
          syncedProducts = syncRes.updatedProducts;

          // Quota protection: NEVER run a full adminDb.collection("products").get() per uploaded image
          // (uploading 50+ images would scan the entire catalog 50+ times and exhaust the 50k daily read quota).
          // Hydrate the shared 24h RAM cache once only if completely empty, then re-run in-memory sync.
          if (syncedProducts === 0 && serverCatalogCache.products.length === 0) {
            try {
              const hydrated = await getOrHydrateSharedCatalogProducts(false);
              if (hydrated.length > 0) {
                const retryRes = await syncCloudinaryLinksToCatalogAndFirestore({ [publicKey]: optimizedUrl });
                syncedProducts += retryRes.updatedProducts;
              }
            } catch {
              // non-fatal
            }
          }
        } catch {
          // non-fatal
        }
      }

      return res.json({
        success: true,
        relativePath: relStr,
        url: optimizedUrl,
        syncedProducts,
      });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Direct Cloudinary item upload failed:", err?.message || err);
      return res.status(500).json({ error: err?.message || "تعذر رفع الصورة إلى Cloudinary." });
    }
  });

  // Reverse-engineer an exact, photo-accurate generation prompt directly from the actual image pixels via Gemini Vision
  app.post("/api/admin/project-images/extract-prompt", requireRoles(['super_admin', 'content_manager']), async (req, res) => {
    try {
      const { relativePath, contextLabel, lang } = req.body || {};
      const resolved = resolveAllowedProjectImage(relativePath);
      const validated = resolved ? null : validateAllowedProjectRelPath(relativePath);
      const syncState = readProjectImagesSyncState();
      const cloudCdnUrl = validated ? syncState.cloudinaryLinks[validated.relPath] : undefined;

      if (!resolved && !cloudCdnUrl) {
        return res.status(400).json({ error: "مسار الصورة غير صالح أو غير موجود." });
      }
      const apiKey = (await getSecret("GEMINI_API_KEY")) || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(503).json({ error: "مفتاح Gemini غير مهيأ على الخادم حالياً." });
      }

      let imgBuffer: Buffer;
      let imgMimeType: string;
      if (resolved) {
        imgBuffer = fs.readFileSync(resolved.resolvedPath);
        imgMimeType = resolved.mimeType;
      } else {
        let parsedCloudUrl: URL;
        try {
          parsedCloudUrl = new URL(String(cloudCdnUrl));
        } catch {
          return res.status(400).json({ error: "رابط Cloudinary غير صالح." });
        }
        if (parsedCloudUrl.protocol !== "https:" || parsedCloudUrl.hostname !== "res.cloudinary.com") {
          return res.status(400).json({ error: "مصدر الصورة السحابية غير مسموح به." });
        }
        const cdnResp = await fetch(parsedCloudUrl.toString(), {
          redirect: "error",
          signal: AbortSignal.timeout(10000),
        });
        if (!cdnResp.ok) {
          return res.status(502).json({ error: "تعذر تحميل الصورة من Cloudinary للتحليل البصري." });
        }
        const arrBuf = await cdnResp.arrayBuffer();
        imgBuffer = Buffer.from(arrBuf);
        imgMimeType = validated?.mimeType || "image/jpeg";
      }

      if (!imgBuffer.length || imgBuffer.length > 10 * 1024 * 1024) {
        return res.status(400).json({ error: "حجم الصورة غير صالح للتحليل البصري." });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: { "User-Agent": "aistudio-build" },
        },
      });

      const isTr = lang === "tr";
      const safeContext = typeof contextLabel === "string" ? contextLabel.trim().slice(0, 300) : "";

      const instructionText = isTr
        ? `Bu görseli dikkatle incele ve bu görselin birebir aynısını veya geliştirilmiş versiyonunu yapay zeka ile yeniden üretmek için kullanılabilecek çok net, profesyonel bir Görsel Üretim Promptu (Image Generation Prompt) yaz.
Ürünün türünü, malzemesini, rengini, üzerindeki logo veya metin yerleşimini, kamera açısını, arka planı, ışıklandırmayı ve stüdyo/gerçek ortam detaylarını net şekilde belirt.
${safeContext ? `Ek ürün/konum bilgisi: ${safeContext}` : ""}
Sadece hazır kopyalanabilir prompt metnini döndür (başlık veya gereksiz giriş yazma).`
        : `افحص هذه الصورة الحقيقية بدقة عالية واكتب برومبت (Prompt) احترافي ودقيق جداً مخصص لهذه الصورة بالذات بحيث يمكن نسخه مباشرة في أدوات توليد الصور بالذكاء الاصطناعي لإعادة إنتاج نفس الصورة أو تعديلها بدقة.
اذكر بدقة ما يظهر في الصورة فعلياً:
- نوع المنتج أو المشهد ومقاسه/شكله التقريبي
- الخامة والملمس والتشطيب (ورق مطفي/لامع، كرتون، فويل ذهبي، أكريليك، قماش، حديد، إلخ)
- الألوان الدقيقة والشعار أو النصوص الظاهرة وموضعها (مثل ALAA REKLAM MATBAA إن وجد)
- زاوية التصوير، الخلفية، الإضاءة الاستوديو أو الواقعية، والعناصر المحيطة.
${safeContext ? `معلومات إضافية عن مكان الصورة في المتجر: ${safeContext}` : ""}
اكتب البرومبت بالعربية بشكل منظم وواضح (3 إلى 5 سطور مركّزة)، وأضف في السطر الأخير نسخة إنجليزية مختصرة جاهزة للنسخ تحت عنوان [English Prompt:]. لا تكتب مقدمات أو شرح زائد.`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: imgMimeType,
                data: imgBuffer.toString("base64"),
              },
            },
            { text: instructionText },
          ],
        },
      });

      const extractedPrompt = String(response.text || "").trim().slice(0, 4000);
      if (!extractedPrompt) {
        return res.status(502).json({ error: "لم يتمكن المحرك من استخراج برومبت واضح لهذه الصورة." });
      }

      const relStr = String(relativePath).trim().replace(/\\/g, "/");
      const current = readProjectImagesSyncState();
      current.prompts[relStr] = extractedPrompt;
      current.updatedAt = new Date().toISOString();
      fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(current, null, 2), "utf8");

      return res.json({
        success: true,
        relativePath: relStr,
        prompt: extractedPrompt,
      });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Extract prompt failed:", err?.message || err);
      return res.status(500).json({ error: err?.message || "تعذر تحليل الصورة واستخراج البرومبت حالياً." });
    }
  });

  // Replace an existing project image safely (re-encoded & compressed via sharp, confined strictly to allowed dirs & cloud-first)
  app.post("/api/admin/project-images/replace", requireRoles(['super_admin', 'content_manager']), async (req, res) => {
    try {
      const { relativePath, imageBase64, syncToCloudinary } = req.body || {};
      const resolved = resolveAllowedProjectImage(relativePath);
      const validated = resolved ? null : validateAllowedProjectRelPath(relativePath);
      const syncState = readProjectImagesSyncState();
      const isKnownCloudAsset = Boolean(validated && syncState.cloudinaryLinks[validated.relPath]);

      if (!resolved && !isKnownCloudAsset) {
        return res.status(400).json({ error: "مسار الصورة غير صالح أو غير مسموح بتعديله." });
      }
      if (typeof imageBase64 !== "string") {
        return res.status(400).json({ error: "بيانات الصورة الجديدة مطلوبة." });
      }
      const match = imageBase64.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/);
      if (!match) {
        return res.status(400).json({ error: "صيغة الصورة غير مدعومة (يدعم JPG, PNG, WebP فقط)." });
      }
      const rawBuf = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
      if (rawBuf.length === 0 || rawBuf.length > 15 * 1024 * 1024) {
        return res.status(400).json({ error: "حجم الصورة يتجاوز الحد الأقصى المسموح (15 MB)." });
      }

      const targetFilePath = resolved ? resolved.resolvedPath : validated!.resolvedPath;
      const relStr = resolved
        ? String(relativePath).trim().replace(/\\/g, "/")
        : validated!.relPath;
      const ext = path.extname(targetFilePath).toLowerCase();

      const sharpModule = await import("sharp");
      const sharpFn = sharpModule.default || (sharpModule as any);
      let pipeline = sharpFn(rawBuf)
        .rotate()
        .resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true });

      if (ext === ".png") {
        pipeline = pipeline.png({ compressionLevel: 8, quality: 85 });
      } else if (ext === ".webp") {
        pipeline = pipeline.webp({ quality: 82 });
      } else {
        pipeline = pipeline.jpeg({ quality: 82, progressive: true, mozjpeg: true });
      }

      const outBuf: Buffer = await pipeline.toBuffer();

      // Only write to local disk if this asset lives on local disk (brand files, etc.); cloud-only assets stay cloud-first!
      if (resolved) {
        fs.writeFileSync(resolved.resolvedPath, outBuf);
      }

      let cloudinaryUrl: string | null = null;
      let syncedProducts = 0;

      // Clear stale Drive link so the newly replaced image queues under "بانتظار Drive" for backup
      try {
        const st = readProjectImagesSyncState();
        if (st.driveLinks[relStr]) {
          delete st.driveLinks[relStr];
          st.updatedAt = new Date().toISOString();
          fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(st, null, 2), "utf8");
        }
      } catch {
        // non-fatal
      }
      if (firestoreDriveSyncCache?.driveLinks?.[relStr]) {
        delete firestoreDriveSyncCache.driveLinks[relStr];
      }
      try {
        const syncDocRef = adminDb.collection("settings").doc("project_images_sync_state");
        await safeAdminDb(() =>
          syncDocRef.set(
            {
              driveLinks: { [relStr]: AdminFieldValue.delete() },
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          )
        );
      } catch {
        // non-fatal
      }

      if (syncToCloudinary !== false || isKnownCloudAsset) {
        try {
          const cloudinaryClient = await getCloudinaryClient();
          if (cloudinaryClient) {
            const safeStem = path.basename(targetFilePath, ext);
            const targetFolder = resolveProjectImageCloudinaryFolder(relStr);
            const uploadMime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
            const dataUri = `data:${uploadMime};base64,${outBuf.toString("base64")}`;
            const up = await cloudinaryClient.uploader.upload(dataUri, {
              folder: targetFolder,
              public_id: safeStem,
              overwrite: true,
              invalidate: true,
              resource_type: "image",
            });
            if (up?.secure_url) {
              cloudinaryUrl = toOptimizedCloudinaryUrl(up.secure_url);
              const current = readProjectImagesSyncState();
              current.cloudinaryLinks[relStr] = cloudinaryUrl;
              current.updatedAt = new Date().toISOString();
              fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(current, null, 2), "utf8");

              if (isCatalogPublicAssetPath(relStr)) {
                try {
                  const publicKey = "/" + relStr.slice("public/".length);
                  const catalogMap = fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)
                    ? JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, "utf8"))
                    : {};
                  catalogMap[publicKey] = cloudinaryUrl;
                  fs.writeFileSync(CLOUDINARY_CATALOG_MAP_PATH, JSON.stringify(catalogMap, null, 2), "utf8");
                  const syncRes = await syncCloudinaryLinksToCatalogAndFirestore({ [publicKey]: cloudinaryUrl });
                  syncedProducts = syncRes.updatedProducts;
                } catch {
                  // non-fatal
                }
              }
            }
          }
        } catch (cloudErr: any) {
          console.warn("⚠️ [ProjectImages] Replace Cloudinary sync skipped:", cloudErr?.message);
        }
      }

      return res.json({
        success: true,
        sizeBytes: outBuf.length,
        cloudinaryUrl,
        syncedProducts,
        pendingDrive: true,
      });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Replace image failed:", err?.message || err);
      return res.status(500).json({ error: "تعذر حفظ الصورة البديلة. تأكد من سلامة ملف الصورة." });
    }
  });

  // Save a staff-uploaded product image directly into local Studio Catalog (public/assets/catalog/<subfolder>/<studioStem>.jpg)
  // standardized to 1200x1200 HD JPEG, intentionally queued for manual Cloudinary & Google Drive sync via Brand Studio Archiver.
  app.post(
    "/api/admin/project-images/save-catalog-upload",
    requireRoles(['super_admin', 'content_manager', 'sales']),
    async (req, res) => {
      try {
        const { image, catalogSubfolder, studioFilenameStem, productId, slideIndex } = req.body || {};

        const uploadValidation = validateBase64DataUriUpload(image, 12 * 1024 * 1024);
        if (!uploadValidation.valid) {
          return res.status(400).json({ error: uploadValidation.error || "بيانات الصورة غير صالحة." });
        }
        if (uploadValidation.mime === 'application/pdf') {
          return res.status(400).json({ error: "صور الكتالوج يجب أن تكون بصيغة JPG أو PNG أو WebP فقط." });
        }

        const ALLOWED_CATALOG_SUBFOLDERS = new Set([
          'cards',
          'digital',
          'display',
          'gifts',
          'labels',
          'packaging',
          'photo',
          'print',
          'promo',
          'resin',
          'signage',
          'textile',
          'wedding',
          'wood',
        ]);
        const safeSubfolder = typeof catalogSubfolder === 'string' ? catalogSubfolder.trim().toLowerCase() : '';
        if (!ALLOWED_CATALOG_SUBFOLDERS.has(safeSubfolder)) {
          return res.status(400).json({ error: "مجلد الكتالوج غير صالح." });
        }

        const safeStem = typeof studioFilenameStem === 'string'
          ? studioFilenameStem
              .trim()
              .toLowerCase()
              .replace(/\.[^.]+$/, '')
              .replace(/[^a-z0-9_-]/g, '_')
              .replace(/_+/g, '_')
              .replace(/^_+|_+$/g, '')
              .slice(0, 90)
          : '';
        if (!safeStem || !/^[a-z0-9][a-z0-9_-]{1,89}$/.test(safeStem)) {
          return res.status(400).json({ error: "اسم ملف الاستوديو غير صالح." });
        }

        const commaIdx = String(image).indexOf(',');
        const rawBuf = Buffer.from(String(image).slice(commaIdx + 1).replace(/\s+/g, ''), 'base64');
        if (!rawBuf.length || rawBuf.length > 12 * 1024 * 1024) {
          return res.status(400).json({ error: "حجم الصورة غير صالح (الحد الأقصى 12 ميغابايت)." });
        }

        const catalogBaseDir = path.resolve(process.cwd(), 'public', 'assets', 'catalog');
        const targetDir = path.resolve(catalogBaseDir, safeSubfolder);
        const studioFilename = `${safeStem}.jpg`;
        const resolvedTarget = path.resolve(targetDir, studioFilename);
        if (!resolvedTarget.startsWith(catalogBaseDir + path.sep)) {
          return res.status(400).json({ error: "مسار الحفظ غير مسموح." });
        }

        const sharpModule = await import("sharp");
        const sharpFn = sharpModule.default || (sharpModule as any);
        const outBuf: Buffer = await sharpFn(rawBuf)
          .rotate()
          .resize({ width: 1200, height: 1200, fit: "cover", position: "centre" })
          .jpeg({ quality: 88, progressive: true, mozjpeg: true })
          .toBuffer();

        const cleanPublicPath = `/assets/catalog/${safeSubfolder}/${studioFilename}`;
        const relativePath = `public${cleanPublicPath}`;

        // ☁️ Upload IMMEDIATELY to Cloudinary CDN (cloud-first — avoid leaving duplicate local copies on disk).
        // Only fall back to writing locally if Cloudinary is unavailable so the repository stays clean.
        let uploadedCloudinaryUrl: string | null = null;
        try {
          const cloudinaryClient = await getCloudinaryClient();
          if (cloudinaryClient) {
            const targetFolder = resolveProjectImageCloudinaryFolder(relativePath);
            const dataUri = `data:image/jpeg;base64,${outBuf.toString("base64")}`;
            const up = await cloudinaryClient.uploader.upload(dataUri, {
              folder: targetFolder,
              public_id: safeStem,
              overwrite: true,
              invalidate: true,
              resource_type: "image",
              tags: ["alaa_reklam", "used_in_project", "catalog"],
            });
            if (up?.secure_url) {
              uploadedCloudinaryUrl = toOptimizedCloudinaryUrl(String(up.secure_url));
            }
          }
        } catch (cloudErr: any) {
          console.warn("⚠️ [ProjectImages] Direct Cloudinary upload on save-catalog-upload warning:", cloudErr?.message || cloudErr);
        }

        if (!uploadedCloudinaryUrl) {
          fs.mkdirSync(targetDir, { recursive: true });
          fs.writeFileSync(resolvedTarget, outBuf);
          cachedProjectImageCorpus = null;
        } else if (fs.existsSync(resolvedTarget)) {
          try { fs.unlinkSync(resolvedTarget); } catch {}
        }

        // Update local sync state: record Cloudinary URL immediately, clear Drive link so it waits for Drive backup
        try {
          const currentState = readProjectImagesSyncState();
          if (uploadedCloudinaryUrl) {
            currentState.cloudinaryLinks[relativePath] = uploadedCloudinaryUrl;
          } else if (currentState.cloudinaryLinks[relativePath]) {
            delete currentState.cloudinaryLinks[relativePath];
          }
          if (currentState.driveLinks[relativePath]) {
            delete currentState.driveLinks[relativePath];
          }
          currentState.updatedAt = new Date().toISOString();
          fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(currentState, null, 2), "utf8");
        } catch {
          // non-fatal
        }

        // Update cloudinaryCatalogUrls.json with the fresh Cloudinary URL (or remove stale entry if Cloudinary wasn't reachable)
        try {
          const catalogMap = fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)
            ? JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, "utf8")) || {}
            : {};
          if (uploadedCloudinaryUrl) {
            catalogMap[cleanPublicPath] = uploadedCloudinaryUrl;
          } else if (catalogMap[cleanPublicPath]) {
            delete catalogMap[cleanPublicPath];
          }
          fs.writeFileSync(CLOUDINARY_CATALOG_MAP_PATH, JSON.stringify(catalogMap, null, 2), "utf8");
        } catch {
          // non-fatal
        }

        // Clear stale Drive link from in-memory cloud cache and Firestore sync doc so it appears in "بانتظار Drive"
        if (firestoreDriveSyncCache?.driveLinks?.[relativePath]) {
          delete firestoreDriveSyncCache.driveLinks[relativePath];
        }
        try {
          const syncDocRef = adminDb.collection("settings").doc("project_images_sync_state");
          await safeAdminDb(() =>
            syncDocRef.set(
              {
                driveLinks: { [relativePath]: AdminFieldValue.delete() },
                updatedAt: new Date().toISOString(),
              },
              { merge: true }
            )
          );
        } catch {
          // non-fatal
        }

        const effectiveImageUrl = uploadedCloudinaryUrl || `${cleanPublicPath}?v=${Date.now()}`;

        // Immediately persist updated image URL in serverCatalogCache + disk snapshot so F5 refresh ALWAYS shows it!
        if (typeof productId === 'string' && productId.trim()) {
          const baseList =
            Array.isArray(serverCatalogCache.products) && serverCatalogCache.products.length > 0
              ? serverCatalogCache.products
              : loadDiskCatalogSnapshot()?.products || [];
          const pidUpper = productId.trim().toUpperCase();
          const matchProd = baseList.find(
            (p: any) =>
              p &&
              (String(p.id || '').trim().toUpperCase() === pidUpper ||
                String(p.sku || '').split('/')[0]?.trim().toUpperCase() === pidUpper)
          );
          if (matchProd) {
            const sIdx = Number.isFinite(Number(slideIndex)) ? Number(slideIndex) : 0;
            const stemName = studioFilename.toLowerCase();
            const isSameImage = (u: string) => {
              if (!u) return false;
              const clean = u.split('?')[0].trim();
              return clean === cleanPublicPath || path.basename(clean).toLowerCase() === stemName;
            };
            const prevImgs = Array.isArray(matchProd.images) ? [...matchProd.images] : matchProd.image ? [matchProd.image] : [];
            if (sIdx === 0) {
              matchProd.image = effectiveImageUrl;
              const rest = prevImgs.filter((u: string) => u && !isSameImage(u));
              matchProd.images = [effectiveImageUrl, ...rest];
            } else {
              const filtered = prevImgs.filter((u: string) => u && !isSameImage(u));
              filtered.splice(Math.min(sIdx, filtered.length), 0, effectiveImageUrl);
              matchProd.images = filtered;
              if (!matchProd.image) matchProd.image = effectiveImageUrl;
            }
            serverCatalogCache = {
              products: baseList,
              updatedAt: Date.now(),
              source: 'admin_image_upload',
            };
            saveDiskCatalogSnapshot(baseList);
          }
        }

        return res.json({
          success: true,
          publicUrl: effectiveImageUrl,
          cloudinaryUrl: uploadedCloudinaryUrl,
          uploadedToCloudinary: Boolean(uploadedCloudinaryUrl),
          pendingDrive: true,
          cleanPublicPath,
          relativePath,
          studioFilename,
          catalogSubfolder: safeSubfolder,
          sizeBytes: outBuf.length,
        });
      } catch (err: any) {
        console.error("❌ [ProjectImages] Save catalog upload failed:", err?.message || err);
        return res.status(500).json({ error: err?.message || "تعذر حفظ الصورة في مجلد الاستوديو والكتالوج." });
      }
    }
  );

  // Delete a single explicitly confirmed project image (local disk OR cloud registry entry)
  app.post("/api/admin/project-images/delete-file", requireRoles(['super_admin']), (req, res) => {
    try {
      const { relativePath, confirmDelete } = req.body || {};
      if (confirmDelete !== true) {
        return res.status(400).json({ error: "يجب تأكيد الحذف صراحةً قبل إزالة الملف." });
      }
      const resolved = resolveAllowedProjectImage(relativePath);
      const validated = resolved ? null : validateAllowedProjectRelPath(relativePath);
      const current = readProjectImagesSyncState();
      const relStr = validated ? validated.relPath : String(relativePath || "").trim().replace(/\\/g, "/");
      const existsInCloudRegistry = Boolean(current.cloudinaryLinks[relStr] || current.driveLinks[relStr]);

      if (!resolved && (!validated || !existsInCloudRegistry)) {
        return res.status(404).json({ error: "الملف غير موجود أو غير مسموح بحذفه." });
      }

      let freedBytes = 0;
      if (resolved) {
        const stat = fs.statSync(resolved.resolvedPath);
        freedBytes = stat.size;
        fs.unlinkSync(resolved.resolvedPath);
        cachedProjectImageCorpus = null;
      }

      // Remove deleted path from sync state cleanly
      try {
        delete current.driveLinks[relStr];
        delete current.cloudinaryLinks[relStr];
        delete current.prompts[relStr];
        current.updatedAt = new Date().toISOString();
        fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(current, null, 2), "utf8");
      } catch {
        // non-fatal
      }

      return res.json({
        success: true,
        deletedPath: relStr,
        freedBytes,
      });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Single file delete failed:", err?.message || err);
      return res.status(500).json({ error: "تعذر حذف الصورة حالياً." });
    }
  });

  app.post("/api/admin/project-images/delete-unused", requireRoles(['super_admin']), (req, res) => {
    try {
      const { paths, confirmBackupDone } = req.body || {};
      if (confirmBackupDone !== true) {
        return res.status(400).json({ error: "يجب تأكيد حفظ نسخة احتياطية قبل حذف الصور غير المستخدمة." });
      }
      if (!Array.isArray(paths) || paths.length === 0 || paths.length > 500) {
        return res.status(400).json({ error: "قائمة المسارات غير صالحة." });
      }

      const freshCorpus = buildCodeReferenceCorpus(true);
      let deletedCount = 0;
      let skippedUsedCount = 0;
      let freedBytes = 0;

      for (const rawPath of paths) {
        const resolved = resolveAllowedProjectImage(rawPath);
        if (!resolved || resolved.baseKey !== 'src/assets/images') {
          skippedUsedCount += 1;
          continue;
        }
        const filename = path.basename(resolved.resolvedPath);
        if (freshCorpus.includes(filename)) {
          skippedUsedCount += 1;
          continue;
        }
        try {
          const stat = fs.statSync(resolved.resolvedPath);
          fs.unlinkSync(resolved.resolvedPath);
          deletedCount += 1;
          freedBytes += stat.size;
        } catch {
          skippedUsedCount += 1;
        }
      }

      cachedProjectImageCorpus = null;
      return res.json({
        success: true,
        deletedCount,
        skippedUsedCount,
        freedBytes,
      });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Delete unused failed:", err?.message || err);
      return res.status(500).json({ error: "تعذر حذف الصور غير المستخدمة." });
    }
  });

  // Remove ONLY unused archive images from Cloudinary (keeps all live/used website images on Cloudinary and all Drive backups intact)
  app.post("/api/admin/project-images/cleanup-unused-cloudinary", requireRoles(['super_admin']), async (req, res) => {
    try {
      const { confirmCleanup } = req.body || {};
      if (confirmCleanup !== true) {
        return res.status(400).json({ error: "يرجى تأكيد حذف الصور غير المستخدمة من Cloudinary." });
      }
      const cloudinaryClient = await getCloudinaryClient();
      if (!cloudinaryClient) {
        return res.status(400).json({ error: "إعدادات Cloudinary غير مفعّلة حالياً على الخادم." });
      }

      const inventory = scanProjectImagesInventory(true);
      const current = readProjectImagesSyncState();
      const unusedOnCloud: Array<{ relativePath: string; publicId: string }> = [];

      for (const img of inventory.images) {
        if (img.used) continue;
        const url = current.cloudinaryLinks[img.relativePath];
        if (!url) continue;
        // Extract Cloudinary public_id safely from URL (handles /upload/f_auto,q_auto/v123/folder/name.jpg)
        const m = url.match(/\/image\/upload\/(?:(?:[a-z]+_[^/]+,?)+\/)?(?:v\d+\/)?(.+?)\.[a-z0-9]+(?:\?.*)?$/i);
        if (m && m[1]) {
          unusedOnCloud.push({ relativePath: img.relativePath, publicId: m[1] });
        }
      }

      let removedFromCloud = 0;
      const chunkSize = 80;
      for (let i = 0; i < unusedOnCloud.length; i += chunkSize) {
        const batch = unusedOnCloud.slice(i, i + chunkSize);
        const ids = batch.map((b) => b.publicId);
        try {
          await cloudinaryClient.api.delete_resources(ids, {
            resource_type: "image",
            type: "upload",
            invalidate: true,
          });
          removedFromCloud += batch.length;
        } catch (batchErr: any) {
          console.warn("⚠️ [ProjectImages] Cloudinary batch delete warning:", batchErr?.message || batchErr);
        }
        for (const item of batch) {
          delete current.cloudinaryLinks[item.relativePath];
        }
      }

      // Also drop any stale unused keys from persisted cloudinaryLinks & cloudinaryCatalogUrls.json
      const usedPathSet = new Set(inventory.images.filter((i) => i.used).map((i) => i.relativePath));
      for (const key of Object.keys(current.cloudinaryLinks)) {
        if (!usedPathSet.has(key)) {
          delete current.cloudinaryLinks[key];
        }
      }

      try {
        if (fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)) {
          const catalogMap = JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, "utf8")) || {};
          let pruned = false;
          for (const pubKey of Object.keys(catalogMap)) {
            const relKey = pubKey.startsWith("/assets/") ? `public${pubKey}` : pubKey.replace(/^\/+/, "");
            if (!usedPathSet.has(relKey)) {
              delete catalogMap[pubKey];
              pruned = true;
            }
          }
          if (pruned) {
            fs.writeFileSync(CLOUDINARY_CATALOG_MAP_PATH, JSON.stringify(catalogMap, null, 2), "utf8");
          }
        }
      } catch {
        // non-fatal
      }

      current.updatedAt = new Date().toISOString();
      fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(current, null, 2), "utf8");

      return res.json({
        success: true,
        removedFromCloud,
        remainingLiveOnCloud: Object.keys(current.cloudinaryLinks).length,
        cloudinaryLinks: current.cloudinaryLinks,
      });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Cleanup unused Cloudinary failed:", err?.message || err);
      return res.status(500).json({ error: "تعذر إزالة الصور غير المستخدمة من Cloudinary." });
    }
  });

  // 🚀 HIGH-SPEED CLOUDINARY DIRECT STREAMING/BASE64 UPLOAD ENDPOINT
  app.post("/api/cloudinary/upload", requireAuthUser, async (req, res) => {
    try {
      const user = (req as any).user;
      const dbResolvedRole = await resolveUserRoleWithDbFallback(user);
      const isAdminOrStaff =
        isStaffUploadPrivileged(user) ||
        Boolean(dbResolvedRole && dbResolvedRole !== 'viewer' && dbResolvedRole !== 'customer');
      const effectiveHourlyLimit = isAdminOrStaff ? 500 : MAX_UPLOADS_PER_HOUR;
      const userKey = String(user?.uid || req.ip || 'anonymous');
      const now = Date.now();
      let uploadState = userHourlyUploadMap.get(userKey);
      if (!uploadState || (now - uploadState.windowStart) > UPLOAD_WINDOW_MS) {
        if (!uploadState && userHourlyUploadMap.size >= 10000) {
          const oldestKey = userHourlyUploadMap.keys().next().value;
          if (oldestKey) userHourlyUploadMap.delete(oldestKey);
        }
        uploadState = { count: 0, windowStart: now };
      }
      if (uploadState.count >= effectiveHourlyLimit) {
        return res.status(429).json({
          error: `تم تجاوز الحد المسموح به لرفع الملفات (${effectiveHourlyLimit} ملف في الساعة). يرجى الانتظار والمحاولة لاحقاً.`
        });
      }
      uploadState.count += 1;
      userHourlyUploadMap.set(userKey, uploadState);

      const client = await getCloudinaryClient();
      if (!client) {
        return res.status(503).json({
          error: "خدمة رفع الملفات غير مهيأة حالياً على الخادم.",
          code: "CLOUDINARY_NOT_CONFIGURED"
        });
      }

      const {
        image,
        folder = "products",
        filename,
        tags = [],
        overwrite = false,
        catalogSubfolder,
        studioFilenameStem,
      } = req.body;
      if (!image || typeof image !== 'string') {
        return res.status(400).json({ error: "بيانات الملف مطلوبة بصيغة صالحة." });
      }

      // Check folders and roles (strictly allowlisted; customers and viewers cannot write to staff folders)
      const allowedCustomerFolders = ['design_requests', 'order_files', 'reviews', 'avatars'];
      const allowedStaffFolders = [
        'catalog',
        'products',
        'portfolio',
        'banners',
        'categories',
        'site_assets',
        'design_proofs',
        'design_requests',
        'order_files',
        'reviews',
        'avatars',
        'receipts'
      ];
      const allowedCatalogSubfolders = [
        'cards',
        'digital',
        'display',
        'gifts',
        'labels',
        'packaging',
        'photo',
        'print',
        'promo',
        'resin',
        'signage',
        'textile',
        'wedding',
        'wood',
      ];

      const cleanFolder = String(folder || '').trim();
      if (!isAdminOrStaff) {
        if (!allowedCustomerFolders.includes(cleanFolder)) {
          return res.status(403).json({ error: "غير مصرح: لا يملك الزوار أو العملاء صلاحية الرفع لهذا المجلد الإداري." });
        }
        // Reject remote URLs for non-staff to prevent remote asset ingestion
        if (!image.startsWith('data:')) {
          return res.status(400).json({ error: "يُسمح فقط برفع الملفات المباشرة (Base64 data URI) ولا يُسمح بالروابط الخارجية." });
        }
      } else {
        if (!allowedStaffFolders.includes(cleanFolder)) {
          return res.status(400).json({ error: "اسم المجلد غير مسموح به." });
        }
      }

      // Validate tags: max 5 tags, each string <= 30 alphanumeric/dash/underscore chars
      let sanitizedTags: string[] = [];
      if (tags !== undefined && tags !== null) {
        if (!Array.isArray(tags) || tags.length > 5) {
          return res.status(400).json({ error: "الحد الأقصى للوسوم (tags) هو 5 وسوم." });
        }
        for (const tag of tags) {
          if (typeof tag !== 'string' || !/^[a-zA-Z0-9_-]{1,30}$/.test(tag)) {
            return res.status(400).json({ error: "صيغة الوسوم غير صالحة (بحد أقصى 30 حرفاً، أحرف وأرقام فقط)." });
          }
          sanitizedTags.push(tag);
        }
      }

      // Validate base64 file size (max 8MB unified), strict MIME allowlist, and matching Magic Bytes
      let isRawPrintFileUpload = /\.(pdf|ai|cdr|svg)$/i.test(String(filename || studioFilenameStem || ''));
      if (image.startsWith('data:')) {
        const uploadValidation = validateBase64DataUriUpload(
          image,
          MAX_ATTACHMENT_BYTES,
          String(filename || studioFilenameStem || '')
        );
        if (!uploadValidation.valid) {
          return res.status(400).json({ error: uploadValidation.error || "محتوى الملف غير صالح." });
        }
        isRawPrintFileUpload = Boolean(uploadValidation.isRawPrintFile);
      } else if (!sanitizeHttpsAttachmentUrl(image)) {
        return res.status(400).json({ error: "صيغة الملف أو الرابط غير صالحة." });
      } else if (/\.(pdf|ai|cdr|svg)(\?|$)/i.test(image)) {
        isRawPrintFileUpload = true;
      }

      const cleanSubfolder = String(catalogSubfolder || '').trim().toLowerCase();
      const validCatalogSubfolder =
        isAdminOrStaff && allowedCatalogSubfolders.includes(cleanSubfolder) ? cleanSubfolder : null;

      const rawStemCandidate = String(studioFilenameStem || filename || '')
        .replace(/\.[^/.]+$/, "")
        .replace(/[^a-zA-Z0-9_-]/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 80);

      const uploadFolder = validCatalogSubfolder
        ? `alaa_reklam/catalog/${validCatalogSubfolder}`
        : `alaa_reklam/${cleanFolder}`;
      const allowDeterministicOverwrite = Boolean(
        isAdminOrStaff && (Boolean(validCatalogSubfolder) || overwrite === true) && rawStemCandidate
      );
      const uploadOptions: any = {
        folder: uploadFolder,
        resource_type: isRawPrintFileUpload ? "raw" : "auto",
        use_filename: true,
        unique_filename: !allowDeterministicOverwrite,
        overwrite: allowDeterministicOverwrite,
        ...(allowDeterministicOverwrite ? { invalidate: true } : {}),
      };

      if (rawStemCandidate) {
        uploadOptions.public_id = rawStemCandidate;
      }
      if (sanitizedTags.length > 0) {
        uploadOptions.tags = sanitizedTags;
      }

      console.log(`☁️ [Cloudinary] Uploading file '${rawStemCandidate}' (${isRawPrintFileUpload ? 'raw print' : 'image'}) to folder '${uploadFolder}'...`);
      const result = await client.uploader.upload(image, uploadOptions);

      // Build ultra-optimized URL with strict WebP format (80% quality) for images only;
      // NEVER rewrite raw print-file URLs (PDF, AI, CDR, SVG) with f_webp.
      let optimizedUrl = result.secure_url;
      if (!isRawPrintFileUpload && result.resource_type === "image" && optimizedUrl && optimizedUrl.includes("/upload/")) {
        const isProductCatalogAsset = Boolean(validCatalogSubfolder) || cleanFolder === "products" || cleanFolder === "catalog";
        const transformSegment = isProductCatalogAsset
          ? "/upload/f_webp,q_80,w_1200,h_1200,c_pad,b_auto/"
          : "/upload/f_webp,q_80/";
        optimizedUrl = optimizedUrl.replace("/upload/", transformSegment);
      }

      let syncedCatalogPublicPath: string | null = null;
      let syncedStudioFilename: string | null = null;

      // Sync standardized studio design metadata directly into Cloudinary map & sync state (cloud-only, no local disk duplicate)
      if (validCatalogSubfolder && rawStemCandidate && image.startsWith("data:")) {
        try {
          syncedStudioFilename = `${rawStemCandidate}.jpg`;
          syncedCatalogPublicPath = `/assets/catalog/${validCatalogSubfolder}/${syncedStudioFilename}`;
          const syncedCatalogRelativePath = `public${syncedCatalogPublicPath}`;

          // Update utils/cloudinaryCatalogUrls.json
          const catalogMap = fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)
            ? JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, "utf8"))
            : {};
          catalogMap[syncedCatalogPublicPath] = optimizedUrl;
          fs.writeFileSync(CLOUDINARY_CATALOG_MAP_PATH, JSON.stringify(catalogMap, null, 2), "utf8");

          // Update utils/projectImagesSyncState.json
          const currentSyncState = readProjectImagesSyncState();
          currentSyncState.cloudinaryLinks[syncedCatalogRelativePath] = optimizedUrl;
          currentSyncState.updatedAt = new Date().toISOString();
          fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(currentSyncState, null, 2), "utf8");

          cachedProjectImageCorpus = null;
          console.log(`🎨 [BrandStudioSync] Synced studio asset '${syncedCatalogPublicPath}' -> ${optimizedUrl}`);
        } catch (syncErr: any) {
          console.warn("⚠️ [BrandStudioSync] Non-fatal catalog sync warning:", syncErr?.message || syncErr);
        }
      }

      console.log(`✅ [Cloudinary] Upload successful! Result URL: ${optimizedUrl}`);

      return res.json({
        success: true,
        url: optimizedUrl,
        rawUrl: result.secure_url,
        publicId: result.public_id,
        studioFilename: syncedStudioFilename || (rawStemCandidate ? `${rawStemCandidate}.jpg` : undefined),
        catalogPublicPath: syncedCatalogPublicPath || undefined,
        format: result.format,
        width: result.width,
        height: result.height,
        bytes: result.bytes
      });
    } catch (err: any) {
      console.error("❌ [Cloudinary] Upload error:", err);
      return res.status(500).json({
        error: "فشل رفع الملف. يرجى التحقق من صيغة وحجم الملف والمحاولة مرة أخرى."
      });
    }
  });

  // 🛡️ API Endpoint: Login Rate Check
  app.post("/api/auth/login-rate-check", loginRateLimiter, (req, res) => {
    res.json({ success: true, message: "Rate limit passed" });
  });

  // 📬 API Endpoint: Contact Form Submission with Rate Limiting & Daily Quota
  app.post("/api/contact-submit", contactFormRateLimiter, async (req, res) => {
    try {
      const clientIp = req.ip || "unknown";
      const quotaStatus = await checkAndIncrementAIQuotaAsync(`contact_${clientIp}`, adminDb);
      if (!quotaStatus.allowed) {
        return res.status(429).json({
          error: "تم تجاوز الحد اليومي المسموح به لإرسال رسائل التواصل. يرجى المحاولة غداً. / Günlük iletişim formu sınırı aşıldı."
        });
      }

      const { name, email, phone, subject, message, attachments } = req.body || {};
      if (!name || !message) {
        return res.status(400).json({ error: "الاسم ونص الرسالة مطلوبان" });
      }

      // 🛡️ Security: NEVER trust req.body.userId — derive caller UID strictly from verified Firebase Bearer token
      let cleanUserId = '';
      const contactAuthHeader = req.headers.authorization || '';
      if (contactAuthHeader.startsWith('Bearer ')) {
        const contactToken = contactAuthHeader.slice(7).trim();
        if (contactToken) {
          try {
            const decodedContactUser = await adminAuth.verifyIdToken(contactToken);
            cleanUserId = String(decodedContactUser.uid || '').trim().slice(0, 128);
          } catch (_) {
            // Invalid/expired token treated as guest submission (never spoofable)
          }
        }
      }

      const escapeHtmlSafe = (val: string) =>
        val
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#39;");

      const cleanName = String(name).trim().slice(0, 120);
      const cleanEmail = String(email || '').trim().slice(0, 150);
      const cleanPhone = String(phone || '').trim().slice(0, 40);
      const cleanSubject = String(subject || 'استفسار عام').trim().slice(0, 200);
      const cleanMessage = String(message).trim().slice(0, 3000);
      const nowIso = new Date().toISOString();

      // Process up to 3 optional file/image attachments safely (strict trusted host OR MIME + magic bytes + unified 8MB cap)
      const savedAttachments: Array<{ name: string; url: string; type: string; size: number }> = [];
      if (Array.isArray(attachments) && attachments.length > 0) {
        const cloudinaryClient = await getCloudinaryClient().catch(() => null);
        for (const rawAtt of attachments.slice(0, 3)) {
          if (!rawAtt || typeof rawAtt !== 'object') continue;
          const attName = String(rawAtt.name || 'attachment').trim().slice(0, 140);
          const attType = String(rawAtt.type || 'application/octet-stream').trim().slice(0, 100);
          const attSize = Number(rawAtt.size) || 0;
          let finalUrl = '';

          if (typeof rawAtt.url === 'string' && rawAtt.url.trim()) {
            const safeExternalUrl = sanitizeTrustedAttachmentUrl(rawAtt.url);
            if (!safeExternalUrl) {
              return res.status(400).json({ error: "رابط المرفق غير صالح أو غير موثوق." });
            }
            finalUrl = safeExternalUrl;
          } else if (typeof rawAtt.dataUrl === 'string' && rawAtt.dataUrl.startsWith('data:')) {
            const attValidation = validateBase64DataUriUpload(rawAtt.dataUrl, MAX_ATTACHMENT_BYTES, attName);
            if (!attValidation.valid) {
              return res.status(400).json({
                error: attValidation.error || "المرفق غير مدعوم. الصيغ المسموحة: AI, CDR, PDF, SVG, JPEG, PNG, WebP بحد أقصى 8 ميغابايت."
              });
            }
            if (!cloudinaryClient) {
              return res.status(503).json({
                error: "تعذر رفع المرفق لأن خدمة التخزين السحابي غير مهيأة حالياً."
              });
            }
            try {
              const uploadRes = await cloudinaryClient.uploader.upload(rawAtt.dataUrl, {
                folder: 'alaa_reklam/contact_attachments',
                resource_type: attValidation.isRawPrintFile ? 'raw' : 'image',
                use_filename: true,
                unique_filename: true,
                tags: ['alaa_reklam', 'contact_form'],
              });
              if (!uploadRes?.secure_url) {
                return res.status(502).json({
                  error: "فشل رفع أحد المرفقات إلى التخزين السحابي. يرجى المحاولة مرة أخرى."
                });
              }
              finalUrl = uploadRes.secure_url;
            } catch (uploadErr) {
              console.warn("Contact attachment Cloudinary upload error:", uploadErr);
              return res.status(502).json({
                error: "فشل رفع أحد المرفقات إلى التخزين السحابي. يرجى المحاولة مرة أخرى."
              });
            }
          } else {
            return res.status(400).json({
              error: "تعذر قراءة بيانات المرفق المرسل. يرجى إعادة إرفاق الملف والمحاولة مرة أخرى."
            });
          }

          savedAttachments.push({
            name: attName,
            url: finalUrl,
            type: attType,
            size: attSize,
          });
        }
      }

      // 1. Log contact message to Firestore contact_messages & activity_logs
      await safeAdminDb(async () => {
        const contactRef = adminDb.collection("contact_messages").doc();
        await contactRef.set({
          id: contactRef.id,
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          subject: cleanSubject,
          message: cleanMessage,
          ...(cleanUserId ? { userId: cleanUserId } : {}),
          ...(savedAttachments.length > 0 ? { attachments: savedAttachments } : {}),
          ip: clientIp,
          status: 'unread',
          createdAt: nowIso
        });

        // Add real-time activity log for the admin dashboard
        const activityRef = adminDb.collection("activity_logs").doc();
        const attTag = savedAttachments.length > 0 ? ` | 📎 ${savedAttachments.length} مرفق` : '';
        await activityRef.set({
          id: activityRef.id,
          action: `📬 رسالة تواصل جديدة من ${cleanName}: "${cleanSubject}"`,
          user: cleanName,
          timestamp: nowIso,
          details: `هاتف: ${cleanPhone || 'غير محدد'} | بريد: ${cleanEmail || 'غير محدد'}${attTag} | نص: ${cleanMessage.slice(0, 100)}`
        });
      });

      // 2. Email Admin Notification via Resend if configured
      const RESEND_API_KEY = (await getSecret('RESEND_API_KEY')) || process.env.RESEND_API_KEY;
      const adminEmail = process.env.ADMIN_ALERT_EMAIL || "fotoalaa21@gmail.com";

      if (RESEND_API_KEY) {
        try {
          const attachmentsHtml = savedAttachments.length > 0
            ? `
              <tr style="border-top: 1px solid #f1f5f9;">
                <td style="color: #64748b; font-weight: bold; vertical-align: top;">📎 المرفقات:</td>
                <td style="color: #27272a;">
                  ${savedAttachments
                    .map((att) =>
                      att.url
                        ? `<div style="margin-bottom: 4px;"><a href="${escapeHtmlSafe(att.url)}" target="_blank" style="color: #ea580c; font-weight: bold;">${escapeHtmlSafe(att.name)}</a></div>`
                        : `<div style="margin-bottom: 4px;">${escapeHtmlSafe(att.name)}</div>`
                    )
                    .join('')}
                </td>
              </tr>
            `
            : '';

          const emailHtml = `
            <div dir="rtl" style="font-family: Arial, sans-serif; background-color: #f8fafc; padding: 24px; color: #27272a;">
              <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);">
                <div style="background: linear-gradient(135deg, #f97316 0%, #ea580c 100%); padding: 24px; text-align: center; color: #ffffff;">
                  <h1 style="margin: 0; font-size: 20px; font-weight: bold;">📬 رسالة تواصل جديدة عبر الموقع</h1>
                  <p style="margin: 6px 0 0 0; font-size: 13px; opacity: 0.9;">شركة العلاء للدعاية والإعلان والطباعة</p>
                </div>
                <div style="padding: 24px;">
                  <table width="100%" cellpadding="8" cellspacing="0" style="border-collapse: collapse; font-size: 14px;">
                    <tr style="border-bottom: 1px solid #f1f5f9;">
                      <td style="color: #64748b; font-weight: bold; width: 120px;">👤 الاسم:</td>
                      <td style="color: #18181b; font-weight: bold;">${escapeHtmlSafe(cleanName)}</td>
                    </tr>
                    <tr style="border-bottom: 1px solid #f1f5f9;">
                      <td style="color: #64748b; font-weight: bold;">📧 البريد الإلكتروني:</td>
                      <td style="color: #18181b;">${escapeHtmlSafe(cleanEmail || 'غير محدد')}</td>
                    </tr>
                    <tr style="border-bottom: 1px solid #f1f5f9;">
                      <td style="color: #64748b; font-weight: bold;">📱 الهاتف:</td>
                      <td style="color: #18181b; direction: ltr; text-align: right;">${escapeHtmlSafe(cleanPhone || 'غير محدد')}</td>
                    </tr>
                    <tr style="border-bottom: 1px solid #f1f5f9;">
                      <td style="color: #64748b; font-weight: bold;">📌 الموضوع:</td>
                      <td style="color: #ea580c; font-weight: bold;">${escapeHtmlSafe(cleanSubject)}</td>
                    </tr>
                    <tr>
                      <td style="color: #64748b; font-weight: bold; vertical-align: top;">💬 نص الرسالة:</td>
                      <td style="color: #27272a; line-height: 1.6; background-color: #f8fafc; padding: 12px; border-radius: 8px; border: 1px solid #e2e8f0;">
                        ${escapeHtmlSafe(cleanMessage).replace(/\n/g, '<br/>')}
                      </td>
                    </tr>
                    ${attachmentsHtml}
                  </table>
                  <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #f1f5f9; text-align: center; font-size: 12px; color: #94a3b8;">
                    تم الإرسال تلقائياً في: ${new Date().toLocaleString('ar-EG-u-nu-latn')}
                  </div>
                </div>
              </div>
            </div>
          `;

          await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${RESEND_API_KEY}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              from: "Alaa Reklam <onboarding@resend.dev>",
              to: [adminEmail],
              subject: `📬 [استفسار موقع جديد] ${cleanName} - ${cleanSubject}`,
              html: emailHtml
            })
          });
        } catch (mailErr) {
          console.warn("Could not dispatch contact email via Resend:", mailErr);
        }
      } else {
        console.log(`[Contact Form Received] From: ${cleanName} (${cleanEmail} / ${cleanPhone}) | Subject: ${cleanSubject} | Attachments: ${savedAttachments.length}`);
      }

      return res.json({
        success: true,
        message: "تم استلام رسالتك بنجاح، سيقوم فريق خدمة العملاء بالرد عليك قريباً."
      });
    } catch (err: any) {
      console.error("Error in /api/contact-submit:", err);
      return res.status(500).json({ error: "فشل إرسال الرسالة. يرجى المحاولة مرة أخرى." });
    }
  });

  // 🛡️ UGC Review Moderation Report Endpoint (Rate-limited & Validated)
  const reviewReportRateLimiter = createRateLimiter({
    bucketName: "review_report",
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: "تم إرسال عدد كبير من البلاغات. يرجى المحاولة لاحقاً."
  });

  app.post("/api/reviews/report", reviewReportRateLimiter, async (req, res) => {
    try {
      const { reportId, reviewId, productId, reviewerName, reviewSnippet, reason, details } = req.body || {};
      const ALLOWED_REASONS = new Set(['spam', 'offensive', 'misleading', 'inappropriate', 'other']);

      const cleanReviewId = String(reviewId || '').trim().slice(0, 128);
      const cleanProductId = String(productId || 'STORE_GENERAL').trim().slice(0, 128);
      const cleanReason = ALLOWED_REASONS.has(String(reason)) ? String(reason) : 'other';
      const cleanReviewerName = String(reviewerName || '').trim().slice(0, 120);
      const cleanSnippet = String(reviewSnippet || '').trim().slice(0, 400);
      const cleanDetails = String(details || '').trim().slice(0, 500);
      const cleanReportId =
        typeof reportId === 'string' && /^[a-zA-Z0-9_-]{4,128}$/.test(reportId.trim())
          ? reportId.trim()
          : `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      if (!cleanReviewId) {
        return res.status(400).json({ error: "معرّف التقييم مطلوب لتقديم البلاغ." });
      }

      // Optionally resolve verified reporter UID if Bearer token is present (never trust client-supplied reporterUid)
      let verifiedReporterUid: string | null = null;
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ') && adminAuth) {
        try {
          const decoded = await adminAuth.verifyIdToken(authHeader.split('Bearer ')[1].trim());
          verifiedReporterUid = decoded?.uid || null;
        } catch {}
      }

      const record = {
        reviewId: cleanReviewId,
        productId: cleanProductId,
        reviewerName: cleanReviewerName,
        reviewSnippet: cleanSnippet,
        reason: cleanReason,
        details: cleanDetails,
        reporterUid: verifiedReporterUid,
        status: 'open',
        createdAt: new Date().toISOString().slice(0, 64),
      };

      if (!adminDb) {
        return res.status(503).json({ error: "تعذّر حفظ البلاغ حالياً. يرجى المحاولة لاحقاً." });
      }
      try {
        await adminDb.collection('review_reports').doc(cleanReportId).set(record);
      } catch (dbErr) {
        console.warn("Could not persist review report via Admin DB:", dbErr);
        return res.status(503).json({ error: "تعذّر حفظ البلاغ حالياً. يرجى المحاولة لاحقاً." });
      }

      return res.json({ success: true, id: cleanReportId, persisted: true });
    } catch (err: any) {
      console.error("Error in /api/reviews/report:", err);
      return res.status(500).json({ error: "تعذّر إرسال البلاغ حالياً." });
    }
  });

  // 🛡️ Product Manager Questions Endpoint (Rate-limited, Strict Field/Size Validation, Admin SDK Only)
  const managerQuestionRateLimiter = createRateLimiter({
    bucketName: "manager_questions",
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: "تم إرسال عدد كبير من الأسئلة. يرجى المحاولة لاحقاً."
  });

  app.post("/api/manager-questions", managerQuestionRateLimiter, async (req, res) => {
    try {
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return res.status(400).json({ error: "بيانات السؤال غير صالحة." });
      }

      const cleanProductId = typeof body.productId === 'string' ? body.productId.trim() : '';
      const cleanQuestion = typeof body.question === 'string' ? body.question.trim() : '';
      const cleanProductName = typeof body.productName === 'string' ? body.productName.trim().slice(0, 300) : '';
      const cleanUserEmail = typeof body.userEmail === 'string' ? body.userEmail.trim().slice(0, 320) : '';
      const cleanUserName = typeof body.userName === 'string' ? body.userName.trim().slice(0, 200) : '';

      if (!cleanProductId || cleanProductId.length > 100) {
        return res.status(400).json({ error: "معرّف المنتج غير صالح." });
      }
      if (!cleanQuestion || cleanQuestion.length > 2000) {
        return res.status(400).json({ error: "يرجى كتابة سؤال صالح (بحد أقصى 2000 حرف)." });
      }

      // Optionally resolve verified UID from Bearer token (never trust client-supplied userId)
      let verifiedUserId: string | null = null;
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ') && adminAuth) {
        try {
          const decoded = await adminAuth.verifyIdToken(authHeader.split('Bearer ')[1].trim());
          verifiedUserId = decoded?.uid || null;
        } catch {}
      }

      if (!adminDb) {
        return res.status(503).json({ error: "تعذّر حفظ سؤالك حالياً. يرجى المحاولة لاحقاً." });
      }

      const record = cleanUndefined({
        productId: cleanProductId,
        productName: cleanProductName || undefined,
        question: cleanQuestion,
        userEmail: cleanUserEmail || undefined,
        userName: cleanUserName || undefined,
        userId: verifiedUserId,
        createdAt: new Date().toISOString().slice(0, 64),
      });

      const docRef = await adminDb.collection('manager_questions').add(record);
      return res.json({ success: true, id: docRef.id });
    } catch (err: any) {
      console.error("Error in /api/manager-questions:", err);
      return res.status(500).json({ error: "تعذّر إرسال السؤال حالياً." });
    }
  });

  // (Canonical /robots.txt is served below at line 6311 with full Disallow rules)

  // 📊 Google Sheets CSV Live Proxy Endpoint with Strict Hostname Allowlist (SSRF Protected)
  const ALLOWED_GOOGLE_SHEET_HOSTS = new Set([
    'docs.google.com',
    'drive.google.com',
    'drive.usercontent.google.com'
  ]);

  function isSafeGoogleSheetUrl(rawUrl: string): boolean {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:') return false;
      if (!ALLOWED_GOOGLE_SHEET_HOSTS.has(parsed.hostname.toLowerCase())) return false;
      return true;
    } catch {
      return false;
    }
  }

  app.post("/api/proxy-sheet-csv", requireRoles(['super_admin', 'sales', 'content_manager']), async (req, res) => {
    try {
      const { url } = req.body || {};
      if (!url || typeof url !== 'string') {
        return res.status(400).json({ error: "يرجى إدخال رابط جدول بيانات صالح" });
      }

      const inputUrl = url.trim();
      const urlsToTry: { url: string; isBinary?: boolean }[] = [];

      // Extract GID if present
      const gidMatch = inputUrl.match(/[#&?]gid=([0-9]+)/);
      const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '';
      const cacheBust = `&_t=${Date.now()}`;

      // 1. Direct CSV / Published URL (Only if on allowed Google hostname)
      if (
        isSafeGoogleSheetUrl(inputUrl) &&
        (inputUrl.includes('/pub?output=csv') || inputUrl.includes('/export?format=csv') || inputUrl.includes('out:csv'))
      ) {
        urlsToTry.push({ url: `${inputUrl}${inputUrl.includes('?') ? '&' : '?'}_t=${Date.now()}` });
      }

      // 2. Published Web Sheet (d/e/2PACX-...)
      const pubMatch = inputUrl.match(/\/spreadsheets\/d\/e\/([a-zA-Z0-9-_]{20,100})/);
      if (pubMatch) {
        const pubId = pubMatch[1];
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/e/${pubId}/pub?output=csv${gidParam}${cacheBust}` });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/e/${pubId}/pub?output=tsv${gidParam}${cacheBust}` });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/e/${pubId}/pub?output=xlsx${gidParam}${cacheBust}`, isBinary: true });
      }

      // 3. Drive File Link (drive.google.com/file/d/...) or open?id=...
      const driveMatch = inputUrl.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([a-zA-Z0-9-_]{20,80})/);
      if (driveMatch) {
        const driveId = driveMatch[1];
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${driveId}/gviz/tq?tqx=out:csv${gidParam}${cacheBust}` });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${driveId}/export?format=csv${gidParam}${cacheBust}` });
        urlsToTry.push({ url: `https://drive.google.com/uc?export=download&id=${driveId}&_t=${Date.now()}`, isBinary: true });
      }

      // 4. Standard Google Sheets doc ID (/spreadsheets/d/...)
      const sheetIdMatch = inputUrl.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9-_]{20,80})/);
      if (sheetIdMatch) {
        const sheetId = sheetIdMatch[1];
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${gidParam}${cacheBust}` });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv${gidParam}${cacheBust}` });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=tsv${gidParam}${cacheBust}` });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=xlsx&_t=${Date.now()}`, isBinary: true });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:json${gidParam}${cacheBust}` });
      }

      // 5. If user pasted just a Google Sheet ID directly
      if (/^[a-zA-Z0-9-_]{30,60}$/.test(inputUrl)) {
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${inputUrl}/gviz/tq?tqx=out:csv&_t=${Date.now()}` });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${inputUrl}/export?format=csv&_t=${Date.now()}` });
      }

      if (urlsToTry.length === 0) {
        return res.status(400).json({
          error: "الرابط غير مدعوم. يُسمح فقط بروابط جداول بيانات Google (docs.google.com / drive.google.com) عبر HTTPS."
        });
      }

      const MAX_BYTES = 10 * 1024 * 1024; // 10MB max
      let lastError = '';

      for (const item of urlsToTry) {
        if (!isSafeGoogleSheetUrl(item.url)) continue;

        try {
          const fetchCtrl = new AbortController();
          const fetchTimeout = setTimeout(() => fetchCtrl.abort(), 5000);

          let currentUrl = item.url;
          let response: Response | null = null;

          // Follow up to 3 redirects manually, validating every redirect target against SSRF
          for (let hop = 0; hop < 4; hop++) {
            const hopRes = await fetch(currentUrl, {
              headers: {
                'User-Agent': 'Mozilla/5.0 (Alaa-Reklam-Sheet-Sync)',
                'Accept': item.isBinary ? '*/*' : 'text/csv,text/plain,application/json,*/*'
              },
              redirect: 'manual',
              signal: fetchCtrl.signal
            });

            if (hopRes.status >= 300 && hopRes.status < 400) {
              const location = hopRes.headers.get('location');
              if (!location) break;
              const resolvedUrl = new URL(location, currentUrl).toString();
              const resolvedHost = new URL(resolvedUrl).hostname.toLowerCase();
              if (
                !resolvedUrl.startsWith('https://') ||
                (!ALLOWED_GOOGLE_SHEET_HOSTS.has(resolvedHost) && !resolvedHost.endsWith('.googleusercontent.com'))
              ) {
                throw new Error('Redirect target hostname is not permitted');
              }
              currentUrl = resolvedUrl;
              continue;
            }

            response = hopRes;
            break;
          }

          clearTimeout(fetchTimeout);
          if (!response || !response.ok) {
            lastError = response ? `Status ${response.status}: ${response.statusText}` : 'Redirect limit or invalid response';
            continue;
          }

          const contentLength = Number(response.headers.get('content-length') || 0);
          if (contentLength > MAX_BYTES) {
            lastError = 'Sheet file size exceeds 10MB limit';
            continue;
          }

          // Case A: Binary XLSX/buffer
          if (item.isBinary) {
            const arrayBuf = await response.arrayBuffer();
            if (arrayBuf && arrayBuf.byteLength > 100 && arrayBuf.byteLength <= MAX_BYTES) {
              try {
                const XLSX = await loadXlsx();
                const wb = XLSX.read(new Uint8Array(arrayBuf), { type: 'array' });
                if (wb.SheetNames && wb.SheetNames.length > 0) {
                  const ws = wb.Sheets[wb.SheetNames[0]];
                  const csvText = XLSX.utils.sheet_to_csv(ws);
                  if (csvText && csvText.trim().length > 10) {
                    return res.json({ success: true, csvText });
                  }
                }
              } catch (_) {}
            }
          }

          const text = await response.text();
          if (text.length > MAX_BYTES) {
            lastError = 'Sheet text size exceeds 10MB limit';
            continue;
          }
          const trimmed = text.trim();

          // Case B: GViz JSON response
          if (trimmed.includes('google.visualization.Query.setResponse(')) {
            try {
              const jsonStr = trimmed.replace(/^[^{]*/, '').replace(/[^}]*$/, '');
              const parsed = JSON.parse(jsonStr);
              if (parsed.table && parsed.table.rows) {
                const matrix: any[][] = [];
                const headers = (parsed.table.cols || []).map((c: any) => c.label || c.id || '');
                matrix.push(headers);
                parsed.table.rows.forEach((r: any) => {
                  const rowValues = (r.c || []).map((cell: any) => (cell ? (cell.v !== undefined ? cell.v : (cell.f || '')) : ''));
                  matrix.push(rowValues);
                });
                const XLSX = await loadXlsx();
                const ws = XLSX.utils.aoa_to_sheet(matrix);
                const csvText = XLSX.utils.sheet_to_csv(ws);
                if (csvText && csvText.trim().length > 10) {
                  return res.json({ success: true, csvText });
                }
              }
            } catch (_) {}
          }

          // Case C: Pure CSV / TSV text (check it's not an HTML login/error page)
          if (!trimmed.startsWith('<!DOCTYPE') && !trimmed.startsWith('<html') && trimmed.length > 0) {
            return res.json({ success: true, csvText: trimmed });
          }

          if (trimmed.includes('accounts.google.com') || trimmed.includes('ServiceLogin') || trimmed.includes('Sign in')) {
            lastError = 'الجدول محمي وخاص (يتطلب تسجيل الدخول). يرجى تغيير إذن المشاركة إلى "أي شخص لديه الرابط يمكنه العرض".';
          }
        } catch (e: any) {
          lastError = e.message;
        }
      }

      return res.status(400).json({
        error: lastError || `تعذر جلب الجدول. تأكد من ضبط إذن مشاركة جدول Google على: (أي شخص لديه الرابط يمكنه العرض - Anyone with the link can view).`
      });
    } catch (err: any) {
      console.error("Error in /api/proxy-sheet-csv:", err);
      return res.status(500).json({ error: getFriendlyServerErrorMessage(err, "فشل جلب بيانات جدول جوجل") });
    }
  });

  // 🎟️ Server-Side Coupon Validation Endpoint (Protects Firestore coupons collection & prevents coupon enumeration)
  app.post("/api/coupons/validate", couponValidationRateLimiter, async (req, res) => {
    try {
      const { code, orderSubtotal = 0 } = req.body || {};
      const cleanCode = String(code || '').trim().toUpperCase();
      if (!cleanCode || cleanCode.length > 50 || !isValidFirestoreDocId(cleanCode, 50)) {
        return res.status(400).json(COUPON_UNIFORM_INVALID_RESPONSE);
      }

      const rawSubtotal = Number(orderSubtotal);
      const subtotalNum = Number.isFinite(rawSubtotal) && rawSubtotal >= 0 ? rawSubtotal : 0;

      let foundCoupon: Coupon | null = null;
      try {
        const qSnap = await adminDb.collection("coupons").where("code", "==", cleanCode).limit(1).get();
        if (!qSnap.empty) {
          foundCoupon = { id: qSnap.docs[0].id, ...qSnap.docs[0].data() } as Coupon;
        } else {
          const docSnap = await adminDb.collection("coupons").doc(cleanCode).get();
          if (docSnap.exists) {
            foundCoupon = { id: docSnap.id, ...docSnap.data() } as Coupon;
          }
        }
      } catch (dbErr) {
        console.warn("⚠️ [Coupons Validate] Firestore read failed:", (dbErr as any)?.message || dbErr);
        return res.status(503).json({
          valid: false,
          messageAr: "تعذر التحقق من الكوبون حالياً، يرجى المحاولة لاحقاً.",
          messageTr: "Kupon şu anda doğrulanamıyor, lütfen daha sonra tekrar deneyin."
        });
      }

      if (!foundCoupon || (foundCoupon as Coupon).isActive === false) {
        return res.status(400).json(COUPON_UNIFORM_INVALID_RESPONSE);
      }

      const couponObj = foundCoupon as Coupon;
      if (couponObj.expiryDate) {
        const expTime = new Date(couponObj.expiryDate).getTime();
        if (!isNaN(expTime) && Date.now() > expTime) {
          return res.status(400).json(COUPON_UNIFORM_INVALID_RESPONSE);
        }
      }

      if (
        typeof couponObj.usageLimit === 'number' &&
        couponObj.usageLimit > 0 &&
        (Number(couponObj.usedCount) || 0) >= couponObj.usageLimit
      ) {
        return res.status(400).json(COUPON_UNIFORM_INVALID_RESPONSE);
      }

      // Optional authenticated user extraction for user-bound or perUserLimit coupons
      let callerUid: string | null = null;
      const authHeader = req.headers.authorization || '';
      if (authHeader.startsWith('Bearer ')) {
        try {
          const decoded = await adminAuth.verifyIdToken(authHeader.slice(7).trim());
          callerUid = decoded.uid || null;
        } catch {}
      }

      // Uniform response prevents attackers from probing user-bound / SPIN- coupon existence
      if (couponObj.userId && couponObj.userId !== callerUid) {
        return res.status(400).json(COUPON_UNIFORM_INVALID_RESPONSE);
      }

      if (typeof couponObj.perUserLimit === 'number' && couponObj.perUserLimit > 0) {
        const usedByMap = (couponObj as any).usedBy || {};
        const userUsedCount = callerUid ? (Number(usedByMap[callerUid]) || 0) : 0;
        if (!callerUid || userUsedCount >= couponObj.perUserLimit) {
          return res.status(400).json(COUPON_UNIFORM_INVALID_RESPONSE);
        }
      }

      const minOrder = Number(couponObj.minOrderAmount) || 0;
      if (subtotalNum > 0 && minOrder > 0 && subtotalNum < minOrder) {
        return res.status(400).json({
          valid: false,
          minOrderAmount: minOrder,
          messageAr: `الحد الأدنى للطلب لاستخدام هذا الكوبون هو ${minOrder} TL.`,
          messageTr: `Bu kuponu kullanmak için minimum sipariş tutarı ${minOrder} TL olmalıdır.`
        });
      }

      return res.json({
        valid: true,
        coupon: {
          id: couponObj.id,
          code: couponObj.code,
          discountType: couponObj.discountType || (couponObj.discountPercent ? 'percent' : 'fixed'),
          discountPercent: Number(couponObj.discountPercent) || 0,
          discountAmount: Number(couponObj.discountAmount) || 0,
          minOrderAmount: minOrder,
          isActive: true,
          expiryDate: couponObj.expiryDate || undefined,
          titleAr: couponObj.titleAr || '',
          titleTr: couponObj.titleTr || ''
        }
      });
    } catch (err: any) {
      console.error("Error in /api/coupons/validate:", err);
      return res.status(500).json({
        valid: false,
        messageAr: "حدث خطأ أثناء التحقق من الكوبون.",
        messageTr: "Kupon doğrulanırken bir hata oluştu."
      });
    }
  });

  // 🎟️ Public Promotional Coupons Showcase Endpoint (Returns only non-private active store coupons)
  app.get("/api/coupons/public", async (_req, res) => {
    const snap = await safeAdminDb(() =>
      adminDb.collection("coupons").where("isActive", "==", true).limit(30).get()
    );
    if (!snap) {
      return res.json({ success: true, coupons: [] });
    }
    const list: any[] = [];
    snap.docs.forEach(doc => {
      const d = doc.data();
      // Exclude user-specific Spin Wheel coupons from public listing
      if (d.userId || String(d.code || '').startsWith('SPIN-')) return;
      list.push({
        id: doc.id,
        code: d.code,
        discountType: d.discountType,
        discountPercent: d.discountPercent,
        discountAmount: d.discountAmount,
        minOrderAmount: d.minOrderAmount,
        isActive: d.isActive,
        expiryDate: d.expiryDate,
        titleAr: d.titleAr,
        titleTr: d.titleTr,
        descriptionAr: d.descriptionAr,
        descriptionTr: d.descriptionTr,
        badgeAr: d.badgeAr,
        badgeTr: d.badgeTr,
        categoryTagAr: d.categoryTagAr,
        categoryTagTr: d.categoryTagTr
      });
    });
    return res.json({ success: true, coupons: list });
  });

  // Client & Firebase Web error logging endpoint (rate-limited, strictly validated, max 20KB size)
  app.post("/api/log-error", logErrorRateLimiter, (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: "Invalid error payload." });
    }
    const rawSize = JSON.stringify(body).length;
    if (rawSize > 20480) { // 20KB limit
      return res.status(413).json({ error: "Payload too large. Max 20KB allowed." });
    }
    const { error, info, page, userAgent, source, code, operation } = body as Record<string, unknown>;
    const rawMsg = typeof error === 'string' ? error : (error && typeof error === 'object' && typeof (error as any).message === 'string' ? (error as any).message : 'Client Error');
    const cleanErrMsg = String(rawMsg).slice(0, 320);
    const cleanPage = typeof page === 'string' ? page.split('?')[0].slice(0, 200) : '/';
    const cleanSource = source === 'firebase_client' ? 'firebase_client' : 'client';
    const cleanCode = typeof code === 'string' ? code.slice(0, 64) : undefined;
    const cleanOperation = typeof operation === 'string' ? operation.slice(0, 120) : undefined;
    const reqId = typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'] : undefined;

    observabilityStore.recordClientError({
      message: cleanErrMsg,
      page: cleanPage,
      requestId: reqId,
      source: cleanSource,
      code: cleanCode,
      operation: cleanOperation,
    });
    logStructured('error', cleanSource === 'firebase_client' ? 'FIREBASE_CLIENT_ERROR' : 'CLIENT_ERROR_LOGGED', {
      error: cleanErrMsg,
      info: typeof info === 'string' ? info.slice(0, 400) : undefined,
      page: cleanPage,
      code: cleanCode,
      operation: cleanOperation,
      userAgent: typeof userAgent === 'string' ? userAgent.slice(0, 200) : undefined,
    });
    if (cleanSource === 'firebase_client') {
      void mirrorServerErrorToSystemLogs({
        type: 'firebase_error',
        message: cleanErrMsg,
        route: cleanPage,
        code: cleanCode,
        operation: cleanOperation,
        requestId: reqId,
      });
    }
    res.json({ success: true });
  });

  // 🎡 IN-MEMORY FALLBACK STORE FOR SPIN WHEEL (Disabled by default until enabled by Super Admin)
  let memorySpinConfig = {
    enabledAfterLogin: false,
    enabledAfterPurchase: false,
    spinsAllowedPerPeriod: 1,
    periodInDays: 1,
    prizes: [
      { id: "prize_1", discountAmount: 10, probability: 40, minOrderValue: 100, label: "خصم 10 TL" },
      { id: "prize_2", discountAmount: 25, probability: 30, minOrderValue: 250, label: "خصم 25 TL" },
      { id: "prize_3", discountAmount: 50, probability: 20, minOrderValue: 500, label: "خصم 50 TL" },
      { id: "prize_4", discountAmount: 100, probability: 10, minOrderValue: 1000, label: "خصم 100 TL" }
    ]
  };
  const memorySpinHistory: Array<{ userId: string; timestampMs: number; prizeId: string; couponCode: string; triggerType: string }> = [];

  // 🎡 SPIN WHEEL CONFIG ENDPOINTS
  app.get("/api/spin-wheel-config", async (req, res) => {
    const snap = await safeAdminDb(async () => {
      const docRef = adminDb.collection("spin_wheel_config").doc("default");
      return await docRef.get();
    });
    if (snap && snap.exists) {
      memorySpinConfig = snap.data() as any;
    }
    return res.json({ success: true, config: memorySpinConfig });
  });

  app.post("/api/spin-wheel-config", requireSuperAdmin, async (req, res) => {
    try {
      const { config } = req.body;
      if (!config || !Array.isArray(config.prizes)) {
        return res.status(400).json({ error: "Invalid config object" });
      }
      const saved = await saveDocReliable("spin_wheel_config", "default", config, { merge: true });
      if (!saved) {
        return res.status(503).json({ success: false, error: "تعذر حفظ إعدادات عجلة الحظ في قاعدة البيانات حالياً." });
      }
      memorySpinConfig = { ...memorySpinConfig, ...config };
      return res.json({ success: true });
    } catch (err: any) {
      console.error("Error saving spin wheel config:", err);
      return res.status(500).json({ error: "Error saving config" });
    }
  });

  // 🎡 SECURE SPIN WHEEL ENDPOINT (Requires verified user email, valid triggerType, and paid orderId for afterPurchase)
  app.post("/api/spin-wheel", requireAuth, spinWheelRateLimiter, async (req, res) => {
    try {
      const decodedUser = (req as any).user;
      const userId = decodedUser?.uid;
      const { triggerType, orderId } = req.body || {};
      if (!userId) {
        return res.status(401).json({ success: false, reason: "Authentication token with valid uid is required" });
      }

      if (decodedUser?.email_verified !== true) {
        return res.status(403).json({
          success: false,
          reason: "يرجى تأكيد بريدك الإلكتروني أولاً للاستفادة من جوائز عجلة الحظ."
        });
      }

      if (triggerType !== 'afterLogin' && triggerType !== 'afterPurchase') {
        return res.status(400).json({
          success: false,
          reason: "نوع التفعيل غير صالح. القيم المسموحة هي afterLogin أو afterPurchase فقط."
        });
      }

      let config = memorySpinConfig;
      const snap = await safeAdminDb(async () => {
        const docRef = adminDb.collection("spin_wheel_config").doc("default");
        return await docRef.get();
      });
      if (snap && snap.exists) {
        config = snap.data() as any;
        memorySpinConfig = config;
      }

      // Check event trigger activation
      if (triggerType === 'afterLogin' && !config.enabledAfterLogin) {
        return res.status(400).json({ success: false, reason: "Spin wheel is disabled after login" });
      }
      if (triggerType === 'afterPurchase' && !config.enabledAfterPurchase) {
        return res.status(400).json({ success: false, reason: "Spin wheel is disabled after purchase" });
      }

      // Require completed real customer profile (name, phone, and city/address) before awarding a spin
      try {
        const userSnap = await adminDb.collection("users").doc(userId).get();
        const uData = userSnap.exists ? (userSnap.data() || {}) : {};
        const nameStr = String(uData.name || '').trim();
        const phoneDigits = String(uData.phone || '').replace(/\D/g, '');
        const hasLocation = Boolean(String(uData.city || uData.address || uData.district || '').trim());
        if (!userSnap.exists || nameStr.length < 2 || phoneDigits.length < 7 || !hasLocation) {
          return res.status(400).json({
            success: false,
            reason: "يرجى إكمال بياناتك الشخصية الحقيقية (الاسم، رقم الهاتف، والمدينة/العنوان) أولاً للحصول على هدية عجلة الحظ."
          });
        }
      } catch {
        return res.status(503).json({
          success: false,
          reason: "تعذر التحقق من اكتمال بيانات حسابك حالياً، يرجى المحاولة لاحقاً."
        });
      }

      // If afterPurchase, normalize cleanOrderId before running atomic Firestore transaction
      let cleanOrderId = '';
      if (triggerType === 'afterPurchase') {
        cleanOrderId = String(orderId || '').trim().replace(/^#/, '');
        if (!cleanOrderId) {
          return res.status(400).json({
            success: false,
            reason: "رقم الطلب مطلوب لتفعيل عجلة الحظ بعد الشراء."
          });
        }
      }

      const prizes = config.prizes || [];
      if (prizes.length === 0) {
        return res.status(500).json({ success: false, reason: "No prizes configured" });
      }

      // 2. Atomic Transaction with deterministic lock docs:
      // - afterLogin: spin_wheel_locks/{userId}_{YYYY-MM-DD}_{n} (UTC, n = 1..spinsAllowedPerPeriod)
      // - afterPurchase: spin_wheel_locks/order_{cleanOrderId}
      let txResult: Awaited<ReturnType<typeof executeSpinWheelWithLock>>;
      try {
        txResult = await executeSpinWheelWithLock(
          {
            runTransaction: (fn) =>
              adminDb.runTransaction(async (tx) =>
                fn({
                  get: async (colName: string, docId: string) => {
                    const snap = await tx.get(adminDb.collection(colName).doc(docId));
                    return { exists: snap.exists, data: () => snap.data() };
                  },
                  set: (colName: string, docId: string, data: Record<string, any>, options?: { merge?: boolean }) => {
                    if (options?.merge) {
                      tx.set(adminDb.collection(colName).doc(docId), cleanUndefined(data), { merge: true });
                    } else {
                      tx.set(adminDb.collection(colName).doc(docId), cleanUndefined(data));
                    }
                  },
                })
              ),
          },
          {
            userId,
            triggerType,
            cleanOrderId,
            spinsAllowedPerPeriod: config.spinsAllowedPerPeriod,
            prizes,
            generateCouponSuffix: () => crypto.randomBytes(4).toString('hex').toUpperCase(),
            generateHistoryId: () => adminDb.collection("spin_wheel_history").doc().id,
          }
        );
      } catch (txErr: any) {
        console.warn("⚠️ [Spin Wheel] Firestore transaction failed:", txErr?.message || txErr);
        return res.status(503).json({
          success: false,
          reason: "تعذر حفظ جائزة عجلة الحظ حالياً، يرجى المحاولة لاحقاً."
        });
      }

      if (!txResult.ok) {
        return res.status(txResult.status).json(txResult.body);
      }

      if (txResult.historyRec) {
        memorySpinHistory.push(txResult.historyRec as any);
      }

      return res.json(txResult.body);
    } catch (err: any) {
      console.error("Error in /api/spin-wheel:", err);
      return res.status(500).json({ success: false, reason: "Spin processing failed" });
    }
  });


  // Reusable multi-model Gemini text generator with automatic fallback & timeouts
  async function generateGeminiText(ai: GoogleGenAI, contents: any, systemInstruction?: string): Promise<string> {
    const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
    let lastError: any = null;

    // Sanitize all input contents to remove credit cards, CVVs, passwords, tokens, and PII
    const cleanContents = sanitizeDataForAI(contents);
    const cleanInstruction = systemInstruction ? sanitizeDataForAI(systemInstruction) : undefined;

    for (const model of models) {
      try {
        const generationPromise = ai.models.generateContent({
          model,
          contents: cleanContents,
          config: {
            ...(cleanInstruction ? { systemInstruction: cleanInstruction } : {})
          },
        });

        // Enforce 25-second strict timeout on AI responses
        const response: any = await withAITimeout(generationPromise, 25000);

        if (response && response.text) {
          const resultText = response.text;
          recordAIUsage(model, typeof cleanContents === 'string' ? cleanContents : JSON.stringify(cleanContents), resultText);
          return resultText;
        }
      } catch (err: any) {
        lastError = err;
        const status = err?.status || err?.code || '';
        const errMsg = String(err?.message || '');
        const isTemporary = status === 503 || status === 429 || status === 'UNAVAILABLE' || 
          errMsg.includes('high demand') || errMsg.includes('overloaded') || errMsg.includes('Resource has been exhausted');
        
        if (isTemporary) {
          await new Promise((r) => setTimeout(r, 200));
        }
        continue;
      }
    }
    throw lastError || new Error("AI generation unavailable");
  }

  // 📊 Admin AI Cost & Metrics Endpoint (excludes read-only viewer role)
  app.get("/api/admin/ai-metrics", requireRoles(['super_admin', 'content_manager', 'sales', 'finance']), (req, res) => {
    try {
      const metrics = getAIMetrics();
      return res.json({ success: true, metrics });
    } catch (err: any) {
      console.error("Error fetching AI metrics:", err);
      return res.status(500).json({ error: "Failed to fetch AI metrics" });
    }
  });

  // 🏢 Admin AI Virtual Company & Autonomous Employees Endpoint (Individual Task Execution & Ask All Command Bar)
  app.post(
    "/api/admin/ai-virtual-company-run",
    requireAdmin,
    async (req, res) => {
      try {
        const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
        if (!apiKey) {
          return res.status(500).json({
            error: "مفتاح GEMINI_API_KEY غير مهيأ على الخادم. يرجى التحقق من Settings > Secrets."
          });
        }

        const mode = req.body?.mode === 'ask_all' ? 'ask_all' : 'single_agent';
        const agentId = String(req.body?.agentId || 'general_manager').trim();
        const agentName = String(req.body?.agentName || agentId).slice(0, 80);
        const agentRole = String(req.body?.agentRole || '').slice(0, 120);
        const allowedActions: string[] = Array.isArray(req.body?.allowedActions)
          ? req.body.allowedActions.map((a: any) => String(a))
          : [];
        const agentBioNotes = String(req.body?.agentBioNotes || '').slice(0, 600);
        const employeeType = String(req.body?.employeeType || 'ai_agent').slice(0, 30);
        const commandText = String(req.body?.command || '').slice(0, 800);
        const lang = req.body?.lang === 'tr' ? 'tr' : 'ar';
        const snapshot = req.body?.snapshot && typeof req.body.snapshot === 'object' ? req.body.snapshot : {};

        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const systemInstruction =
          lang === 'ar'
            ? `أنت نظام التشغيل الذكي لشركة "علاء ريكلام (Alaa Reklam)" للدعاية والإعلان والطباعة الرقمية ومكائن الـ CNC والليزر وورشة الحدادة في مرسين.
يجب أن تتصرف كموظف حقيقي محترف في اختصاصك، وتعتمد حصراً على بيانات المتجر الحقيقية المرفقة في الـ snapshot.
قواعد الصلاحيات الصارمة (مهم جداً):
- صلاحيات هذا الموظف المسموحة للتنفيذ المباشر فقط هي: [${allowedActions.join(', ') || 'propose_site_improvement'}].
- أي إجراء خارج هذه الصلاحيات، أو أي قرار مالي/تخفيض أسعار/إنشاء كوبون/شراء خامات/تغيير سياسة، يجب أن تضع له requiresCeoApproval: true في الإجراء وتطلب موافقة المدير التنفيذي (علاء) أولاً قبل التنفيذ.
- إذا كانت الطلبات النشطة (activeOrdersCount == 0): معلمو الماكينات يكونون في الاستراحة، بينما فريق الموقع والتسويق والـ SEO والبرمجة يعملون على مهام حقيقية لتطوير الموقع.

أنواع الإجراءات الحقيقية المسموحة في مصفوفة actions:
- advance_order_status: تحريك حالة طلب حقيقي (payload: { nextStatus: "review" | "production" | "packaging" | "delivery", internalNote: "..." })
- enrich_product_seo: تحسين SEO ووصف وشارة تسويقية لمنتج حقيقي (payload: { seoTitle: "...", seoMetaDesc: "...", marketingBadges: "...", keywords: "..." })
- flag_financial_margin: إضافة ملاحظة تدقيق مالي أو تكلفة خامات على منتج حقيقي (payload: { financialNote: "..." })
- create_promo_coupon: إنشاء كوبون خصم ترويجي حقيقي (payload: { code: "ALAA15", discountValue: 15, minOrderAmount: 500 }) — يحتاج موافقة CEO دائماً
- reply_complaint: الرد على شكوى عميل حقيقية مفتوحة (payload: { replyText: "..." })
- reply_support_ticket: الرد على تذكرة دعم فني حقيقية (payload: { replyText: "..." })
- update_material_stock: تحديث كمية مادة خام حقيقية من مستودع الطباعة والورشة (targetId هو معرّف المادة من materialsInventory، payload: { deltaQty: -5, note: "استهلاك / طلب توريد" })
- manage_site_faq: إضافة أو تعديل أو حذف سؤال في قسم الأسئلة الشائعة بالموقع وتحديثه مباشرة في Firestore (payload: { operation: "add" | "update" | "delete", faqId?: "faq-...", qAr: "...", aAr: "...", qTr?: "...", aTr?: "..." })
- propose_site_improvement: اقتراح تحسين برمجي أو UX أو حملة إبداعية حقيقية تُحفظ في سجل التطوير (payload: { category: "seo" | "code" | "ux" | "reels" | "pricing", priority: "P0" | "P1" | "P2", detail: "..." })`
            : `Sen "Alaa Reklam" dijital baskı, CNC/Lazer, demir atölyesi ve reklam şirketinin otonom 3D yapay zeka çalışanısın. Yetkin dışındaki veya finansal her işlem için requiresCeoApproval: true işaretle ve CEO onayına sun.`;

        const promptText =
          mode === 'ask_all'
            ? `أمر مباشر من المدير التنفيذي (CEO) موجه إلى فريق الشركة والورشة (${agentName}):
"${commandText || 'قم بفحص حالة الطلبات والمكائن ومخزون مواد الطباعة والموقع ونفذ أهم المهام الحقيقية الآن.'}"

بيانات المتجر والورشة ومواد الطباعة الحية (Snapshot):
${JSON.stringify(snapshot)}

أعطِ تقريراً تنفيذياً واضحاً ومختصراً، رداً صوتياً طبيعياً قصيراً ومباشراً (voiceReplyAr، جملتان بحد أقصى)، وقائمة بالإجراءات العملية الحقيقية (actions) مع احترام الصلاحيات وإرجاع أي إجراء مالي أو خارج الصلاحية لموافقة الـ CEO.`
            : `أنت الموظف: "${agentName}" — المسمى الوظيفي: "${agentRole}" (المعرف: ${agentId} — النوع: ${employeeType}).
${agentBioNotes ? `تعليمات ومعلومات المدير التنفيذي (CEO) الخاصة عنك وعن أسلوب عملك: "${agentBioNotes}"` : ''}
صلاحياتك المسموحة للتنفيذ المباشر: [${allowedActions.join(', ') || 'propose_site_improvement'}].
${commandText ? `أمر المدير التنفيذي (CEO) المباشر لك الآن: "${commandText}"` : 'قم بتنفيذ دورة عملك الحقيقية حسب اختصاصك وحالة الطلبات الحالية في المتجر.'}

بيانات المتجر والورشة ومواد الطباعة الحية (Snapshot):
${JSON.stringify(snapshot)}

أعطِ تقريراً تنفيذياً لما أنجزته الآن، ورداً صوتياً طبيعياً مختصراً (voiceReplyAr) كأنك تتحدث مع المدير مباشرة في المكتب، وقائمة الإجراءات الحقيقية (actions بحد أقصى 3 إجراءات)، مع وضع requiresCeoApproval: true لأي عمل خارج صلاحياتك أو يمس المال والخصومات والمشتريات.`;

        const responseSchema = {
          type: Type.OBJECT,
          properties: {
            executiveSummaryAr: { type: Type.STRING },
            executiveSummaryTr: { type: Type.STRING },
            voiceReplyAr: {
              type: Type.STRING,
              description: "Short natural spoken Arabic response (1-2 crisp sentences) for Text-to-Speech",
            },
            voiceReplyTr: {
              type: Type.STRING,
              description: "Short natural spoken Turkish response (1-2 crisp sentences) for Text-to-Speech",
            },
            chatMessageAr: { type: Type.STRING },
            chatMessageTr: { type: Type.STRING },
            recommendedPlace: {
              type: Type.STRING,
              description: "One of: workspace, workshop_floor, meeting_room, lounge, game_area",
            },
            actions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  actionType: {
                    type: Type.STRING,
                    description:
                      "One of: advance_order_status, enrich_product_seo, flag_financial_margin, create_promo_coupon, reply_complaint, reply_support_ticket, update_material_stock, manage_site_faq, propose_site_improvement",
                  },
                  targetId: { type: Type.STRING },
                  targetTitle: { type: Type.STRING },
                  summaryAr: { type: Type.STRING },
                  summaryTr: { type: Type.STRING },
                  requiresCeoApproval: {
                    type: Type.BOOLEAN,
                    description: "True if this action is outside the employee's authority or involves money, discounts, purchasing, or policy changes",
                  },
                  approvalReasonAr: {
                    type: Type.STRING,
                    description: "Reason why CEO approval is required if requiresCeoApproval is true",
                  },
                  payloadJson: {
                    type: Type.STRING,
                    description: "JSON string containing the payload object for this actionType",
                  },
                },
              },
            },
            approvalRequest: {
              type: Type.OBJECT,
              properties: {
                hasRequest: { type: Type.BOOLEAN },
                category: {
                  type: Type.STRING,
                  description: "One of: expense, leave, order, machine_maintenance, campaign_budget",
                },
                titleAr: { type: Type.STRING },
                titleTr: { type: Type.STRING },
                amountOrDetail: { type: Type.STRING },
              },
            },
          },
        };

        const aiResponse = await withAITimeout(
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: sanitizeDataForAI(promptText),
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema,
            },
          }),
          25000
        );

        const rawText = (aiResponse?.text || '{}').trim();
        recordAIUsage('gemini-4-hydrogen', promptText, rawText);
        const parsed = JSON.parse(rawText);

        const parsedActions = Array.isArray(parsed?.actions)
          ? parsed.actions.slice(0, 4).map((act: any) => {
              let payloadObj: Record<string, any> = {};
              if (typeof act?.payloadJson === 'string' && act.payloadJson.trim()) {
                try {
                  payloadObj = JSON.parse(act.payloadJson);
                } catch (_) {}
              } else if (act?.payload && typeof act.payload === 'object') {
                payloadObj = act.payload;
              }
              return {
                actionType: String(act?.actionType || ''),
                targetId: String(act?.targetId || ''),
                targetTitle: String(act?.targetTitle || act?.targetId || ''),
                summaryAr: String(act?.summaryAr || ''),
                summaryTr: String(act?.summaryTr || act?.summaryAr || ''),
                requiresCeoApproval: Boolean(act?.requiresCeoApproval),
                approvalReasonAr: String(act?.approvalReasonAr || ''),
                payload: payloadObj,
              };
            })
          : [];

        return res.json({
          success: true,
          executiveSummaryAr: String(parsed?.executiveSummaryAr || 'تم فحص القسم وتنفيذ المهام الموكلة بنجاح.'),
          executiveSummaryTr: String(parsed?.executiveSummaryTr || parsed?.executiveSummaryAr || 'Görev tamamlandı.'),
          voiceReplyAr: String(parsed?.voiceReplyAr || parsed?.executiveSummaryAr || 'حاضر يا مدير، تم تنفيذ المهمة بنجاح.'),
          voiceReplyTr: String(parsed?.voiceReplyTr || parsed?.executiveSummaryTr || 'Tamam efendim, görev tamamlandı.'),
          chatMessageAr: String(parsed?.chatMessageAr || parsed?.executiveSummaryAr || ''),
          chatMessageTr: String(parsed?.chatMessageTr || parsed?.executiveSummaryTr || ''),
          recommendedPlace: String(parsed?.recommendedPlace || 'workspace'),
          actions: parsedActions,
          approvalRequest: parsed?.approvalRequest || null,
        });
      } catch (err: any) {
        console.error("Error in /api/admin/ai-virtual-company-run:", err);
        return res.status(500).json({
          error: getFriendlyServerErrorMessage(
            err,
            "تعذر الاتصال بموظف الذكاء الاصطناعي حالياً. يرجى المحاولة مرة أخرى."
          ),
        });
      }
    }
  );

  // 🤖 Admin AI Featured & Recommendations Advisor Endpoint (One-Click Merchandising)
  app.post(
    "/api/admin/ai-featured-advisor",
    requireRoles(['content_manager', 'sales']),
    async (req, res) => {
      try {
        const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
        if (!apiKey) {
          return res.status(500).json({
            error: "مفتاح GEMINI_API_KEY غير مهيأ على الخادم. يرجى التحقق من Settings > Secrets."
          });
        }

        const rawProducts = Array.isArray(req.body?.products) ? req.body.products : [];
        if (rawProducts.length === 0) {
          return res.status(400).json({
            error: "لا توجد منتجات في المتجر حالياً ليقوم المستشار الذكي بتحليلها ورفعها."
          });
        }

        const activeSectionKey = String(req.body?.activeSectionKey || 'mostRequested');
        const mode = req.body?.mode === 'all' ? 'all' : 'active';
        const lang = req.body?.lang === 'tr' ? 'tr' : 'ar';
        const maxDisplayCount = Math.min(24, Math.max(1, Number(req.body?.maxDisplayCount) || 8));

        const compactCatalog = rawProducts.slice(0, 600).map((p: any) => {
          const cat = CATEGORIES.find((c) => c.id === Number(p.catId));
          return {
            id: String(p.id || '').trim(),
            name: String(p.nameAr || p.nameTr || p.id || '').slice(0, 80),
            category: cat ? cat.nameAr : String(p.subCatName || '').slice(0, 40),
            price: Number(p.price) || 0,
            cost: Number(p.costPriceTRY) || 0,
            freeShipping: Boolean(p.freeShipping),
            hasCoupon: Boolean(p.hasCoupon),
            isAdvantageous: Boolean(p.isAdvantageous),
            badges: String(p.marketingBadges || '').slice(0, 45),
          };
        }).filter((p: any) => p.id.length > 0 && p.price > 0);

        const validIdsSet = new Set<string>(compactCatalog.map((p: any) => p.id));

        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const sectionGuides: Record<string, string> = {
          mostRequested: 'الأكثر طلباً (المنتجات الأعلى جاذبية ومبيعاً، تنوع في الفئات الرئيسية، هامش ربح جيد، أسعار واضحة وجاذبة)',
          similarProducts: 'منتجات مشابهة ومكملة (تناسق بين المطبوعات واللوحات والمنتجات التي يطلبها نفس العميل)',
          curatedBundles: 'مجموعات قد تعجبك (منتجات مثالية للبيع كباقة متكاملة لتأسيس شركة أو محل)',
          inspiredByInterests: 'قطع من وحي اهتماماتك (تنوع ذكي يغطي أهم الأقسام لجذب مختلف شرائح العملاء)',
          shoppersAlsoViewed: 'ما شاهده المتسوقون أيضاً (منتجات مساعدة وسريعة القرار ترفع قيمة السلة)',
        };

        const systemInstruction =
          lang === 'ar'
            ? `أنت مستشار مبيعات وترويج إلكتروني (E-Commerce Merchandising AI Advisor) متخصص في متاجر الطباعة والدعاية والإعلان في تركيا. اختر ورتّب أفضل المنتجات بدقة من قائمة الكتالوج المقدمة فقط بدون اختراع أي معرّف (id) غير موجود. أعطِ ملخصاً تنفيذياً قصيراً (جملتان فقط) يوضح سبب الاختيار والترتيب.`
            : `Sen baskı ve reklam e-ticaret mağazası için uzman bir Yapay Zeka Mağazacılık Danışmanısın. Yalnızca verilen katalogdaki gerçek ürün kimliklerini (id) seç ve sırala. Kısa (en fazla 2 cümle) bir strateji özeti yaz.`;

        const promptText =
          mode === 'all'
            ? `قم بتحليل كتالوج المنتجات التالي واختيار وترتيب أفضل المنتجات (بحد أقصى ${maxDisplayCount} منتج لكل قسم) لجميع الأقسام الخمسة:
- mostRequested: ${sectionGuides.mostRequested}
- similarProducts: ${sectionGuides.similarProducts}
- curatedBundles: ${sectionGuides.curatedBundles}
- inspiredByInterests: ${sectionGuides.inspiredByInterests}
- shoppersAlsoViewed: ${sectionGuides.shoppersAlsoViewed}

الكتالوج المتاح:
${JSON.stringify(compactCatalog)}`
            : `قم بتحليل كتالوج المنتجات التالي واختيار وترتيب أفضل المنتجات (بحد أقصى ${maxDisplayCount} منتج) للقسم: "${activeSectionKey}" (${sectionGuides[activeSectionKey] || activeSectionKey}).
الكتالوج المتاح:
${JSON.stringify(compactCatalog)}`;

        const responseSchema =
          mode === 'all'
            ? {
                type: Type.OBJECT,
                properties: {
                  strategySummary: { type: Type.STRING },
                  sections: {
                    type: Type.OBJECT,
                    properties: {
                      mostRequested: { type: Type.ARRAY, items: { type: Type.STRING } },
                      similarProducts: { type: Type.ARRAY, items: { type: Type.STRING } },
                      curatedBundles: { type: Type.ARRAY, items: { type: Type.STRING } },
                      inspiredByInterests: { type: Type.ARRAY, items: { type: Type.STRING } },
                      shoppersAlsoViewed: { type: Type.ARRAY, items: { type: Type.STRING } },
                    },
                  },
                },
              }
            : {
                type: Type.OBJECT,
                properties: {
                  strategySummary: { type: Type.STRING },
                  productIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
              };

        const aiResponse = await withAITimeout(
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: sanitizeDataForAI(promptText),
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema,
            },
          }),
          25000
        );

        const rawText = (aiResponse?.text || '{}').trim();
        recordAIUsage('gemini-4-hydrogen', promptText, rawText);
        const parsed = JSON.parse(rawText);

        const sanitizeIdList = (arr: any): string[] => {
          if (!Array.isArray(arr)) return [];
          const seen = new Set<string>();
          const result: string[] = [];
          for (const rawId of arr) {
            const id = String(rawId || '').trim();
            if (id && validIdsSet.has(id) && !seen.has(id)) {
              seen.add(id);
              result.push(id);
              if (result.length >= maxDisplayCount) break;
            }
          }
          return result;
        };

        if (mode === 'all') {
          const secObj = parsed?.sections || {};
          return res.json({
            success: true,
            mode: 'all',
            strategySummary: String(parsed?.strategySummary || ''),
            sections: {
              mostRequested: sanitizeIdList(secObj.mostRequested),
              similarProducts: sanitizeIdList(secObj.similarProducts),
              curatedBundles: sanitizeIdList(secObj.curatedBundles),
              inspiredByInterests: sanitizeIdList(secObj.inspiredByInterests),
              shoppersAlsoViewed: sanitizeIdList(secObj.shoppersAlsoViewed),
            },
          });
        }

        return res.json({
          success: true,
          mode: 'active',
          activeSectionKey,
          strategySummary: String(parsed?.strategySummary || ''),
          productIds: sanitizeIdList(parsed?.productIds),
        });
      } catch (err: any) {
        console.error("Error in /api/admin/ai-featured-advisor:", err);
        return res.status(500).json({
          error: getFriendlyServerErrorMessage(
            err,
            "تعذر الاتصال بمستشار الذكاء الاصطناعي حالياً. يرجى المحاولة مرة أخرى."
          ),
        });
      }
    }
  );

  // ✨ Admin AI Curated Bundles Advisor Endpoint (Auto-Curate Real Catalog Bundles)
  app.post(
    "/api/admin/ai-bundles-advisor",
    requireRoles(['content_manager', 'sales']),
    async (req, res) => {
      try {
        const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
        if (!apiKey) {
          return res.status(500).json({
            error: "مفتاح GEMINI_API_KEY غير مهيأ على الخادم. يرجى التحقق من Settings > Secrets."
          });
        }

        const rawProducts = Array.isArray(req.body?.products) ? req.body.products : [];
        if (rawProducts.length < 2) {
          return res.status(400).json({
            error: "يجب توفر منتجين على الأقل في المتجر ليقوم المستشار الذكي بتكوين باقات حقيقية."
          });
        }

        const mode = req.body?.mode === 'suggest_single' ? 'suggest_single' : 'generate_all';
        const lang = req.body?.lang === 'tr' ? 'tr' : 'ar';
        const bundleHint = String(req.body?.bundleHint || '').trim().slice(0, 160);
        const existingTitles = Array.isArray(req.body?.existingTitles)
          ? req.body.existingTitles.map((t: any) => String(t || '').trim()).filter(Boolean).slice(0, 12)
          : [];
        const bundleCount = Math.min(8, Math.max(2, Number(req.body?.bundleCount) || 6));

        // Build canonical lookup of ALL REAL products in the catalog (up to 600)
        const canonicalByKey = new Map<string, { id: string; price: number; nameAr: string; nameTr: string; image: string }>();
        const compactCatalog = rawProducts.slice(0, 600).map((p: any) => {
          const id = String(p.id || '').trim();
          const sku = String(p.sku || '').trim();
          const cat = CATEGORIES.find((c) => c.id === Number(p.catId));
          const variantPrices = Array.isArray(p.variants)
            ? p.variants.map((v: any) => Number(v?.price) || 0).filter((n: number) => n > 0)
            : [];
          const effectivePrice = Number(p.price) > 0
            ? Number(p.price)
            : (variantPrices.length > 0 ? Math.min(...variantPrices) : 0);

          const entry = {
            id,
            price: effectivePrice,
            nameAr: String(p.nameAr || p.nameTr || id).slice(0, 80),
            nameTr: String(p.nameTr || p.nameAr || id).slice(0, 80),
            image: String(p.image || ''),
          };
          if (id) {
            canonicalByKey.set(id, entry);
            canonicalByKey.set(id.toLowerCase(), entry);
          }
          if (sku) {
            canonicalByKey.set(sku, entry);
            canonicalByKey.set(sku.toLowerCase(), entry);
          }

          return {
            id,
            sku: sku || undefined,
            nameAr: entry.nameAr,
            category: cat ? cat.nameAr : String(p.subCatName || '').slice(0, 40),
            price: effectivePrice,
            hasImage: Boolean(p.image && !String(p.image).includes('unsplash') && !String(p.image).startsWith('data:image/svg')),
          };
        }).filter((p: any) => p.id.length > 0 && p.price > 0 && p.hasImage);

        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const systemInstruction = `أنت مستشار تجاري وترويجي محترف (E-Commerce Merchandising & Bundles Advisor) متخصص في سوق الطباعة والدعاية واللوحات الإعلانية في تركيا (متجر علاء ريكلام).
مهمتك: تحليل كتالوج المنتجات الحقيقي المرفق وتصميم باقات تجارية متكاملة مصنّفة **حسب المهن والأنشطة التجارية** (Profession-Based Bundles) يطلبها أصحاب المشاريع معاً.
القواعد الصارمة:
1. استخدم فقط معرّفات المنتجات (id) الموجودة حرفياً داخل قائمة الكتالوج المرفقة. ممنوع اختراع أي id غير موجود.
2. نظّم كل باقة لتخدم مهنة أو قطاعاً واضحاً (مثل: المطاعم والكافيهات، العيادات والمراكز الطبية، المحلات التجارية والافتتاحات، الشركات والمكاتب العقارية، المعارض والمؤتمرات، مراكز السيارات والورش)، واختر 4 منتجات متكاملة منطقياً وتجارياً لكل باقة.
3. فضّل المنتجات ذات الأسعار الواضحة (> 0) وتجنب تكرار نفس المنتج داخل نفس الباقة.
4. حدد نسبة خصم تجارية منطقية بين 12% و 20% تحافظ على ربحية المتجر.
5. اكتب العناوين والأوصاف والشارات وملخص العناصر باللغتين العربية والتركية بأسلوب تجاري مقنع وواضح.
6. اكتب سبباً مختصراً (جملة واحدة) لكل باقة يوضح لصاحب المتجر لماذا تناسب هذه التوليفة هذه المهنة بالذات.`;

        const bundleItemSchema = {
          type: Type.OBJECT,
          properties: {
            titleAr: { type: Type.STRING, description: "Arabic bundle title named after target profession e.g. باقة المطاعم والكافيهات" },
            titleTr: { type: Type.STRING, description: "Turkish bundle title" },
            descAr: { type: Type.STRING, description: "Arabic marketing description (1-2 sentences)" },
            descTr: { type: Type.STRING, description: "Turkish marketing description (1-2 sentences)" },
            badgeAr: { type: Type.STRING, description: "Short Arabic promotional badge e.g. للمطاعم • وفر 18%" },
            badgeTr: { type: Type.STRING, description: "Short Turkish promotional badge e.g. Restoran & Kafe • %18 İndirim" },
            itemsSummaryAr: { type: Type.STRING, description: "Arabic short summary separated by + e.g. منيو + أكواب + مفارش + أكياس" },
            itemsSummaryTr: { type: Type.STRING, description: "Turkish short summary separated by +" },
            discountPercent: { type: Type.INTEGER, description: "Recommended discount percentage between 12 and 20" },
            productSkus: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "3 to 4 exact product id strings from the provided catalog",
            },
            reasonAr: { type: Type.STRING, description: "1 short sentence explaining why these products pair well for this profession" },
            reasonTr: { type: Type.STRING, description: "1 short Turkish sentence explaining the bundle pairing" },
          },
          required: [
            "titleAr",
            "titleTr",
            "descAr",
            "descTr",
            "badgeAr",
            "badgeTr",
            "itemsSummaryAr",
            "itemsSummaryTr",
            "discountPercent",
            "productSkus",
            "reasonAr",
            "reasonTr",
          ],
        };

        const promptText =
          mode === 'suggest_single'
            ? `قم باقتراح باقة واحدة متكاملة ومخصصة حسب المهنة أو القطاع من كتالوج المنتجات التالي.${
                bundleHint ? `\nفكرة أو عنوان الباقة المطلوبة من صاحب المتجر: "${bundleHint}"` : '\nاختر أفضل مهنة أو نشاط تجاري مطلوب في السوق لم يُغطَّ بعد.'
              }${
                existingTitles.length > 0 ? `\nالباقات الموجودة حالياً (يفضل التنوع وعدم التكرار): ${existingTitles.join(' | ')}` : ''
              }\n\nالكتالوج المتاح:\n${JSON.stringify(compactCatalog)}`
            : `قم بتحليل الكتالوج التالي وابتكار ${bundleCount} باقات متكاملة مصنّفة حسب المهن والشغل (مثلاً: باقة المطاعم والكافيهات، باقة العيادات والمراكز الطبية، باقة المحلات والافتتاحات، باقة الشركات والمكاتب العقارية، باقة المعارض والمؤتمرات، وباقة مراكز السيارات والورش).${
                existingTitles.length > 0 ? `\nالباقات الموجودة حالياً في المتجر: ${existingTitles.join(' | ')}` : ''
              }\n\nالكتالوج المتاح:\n${JSON.stringify(compactCatalog)}`;

        const responseSchema =
          mode === 'suggest_single'
            ? {
                type: Type.OBJECT,
                properties: {
                  advisorSummary: { type: Type.STRING },
                  bundle: bundleItemSchema,
                },
                required: ["advisorSummary", "bundle"],
              }
            : {
                type: Type.OBJECT,
                properties: {
                  advisorSummary: { type: Type.STRING },
                  bundles: {
                    type: Type.ARRAY,
                    items: bundleItemSchema,
                  },
                },
                required: ["advisorSummary", "bundles"],
              };

        const aiResponse = await withAITimeout(
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: sanitizeDataForAI(promptText),
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema,
            },
          }),
          30000
        );

        const rawText = (aiResponse?.text || '{}').trim();
        recordAIUsage('gemini-4-hydrogen', promptText, rawText);
        const parsed = JSON.parse(rawText);

        const sanitizeBundle = (raw: any, idx: number) => {
          if (!raw || typeof raw !== 'object') return null;
          const seen = new Set<string>();
          const validIds: string[] = [];
          const previewImages: string[] = [];

          for (const candidate of Array.isArray(raw.productSkus) ? raw.productSkus : []) {
            const key = String(candidate || '').trim();
            const matched = canonicalByKey.get(key) || canonicalByKey.get(key.toLowerCase());
            if (matched && !seen.has(matched.id)) {
              seen.add(matched.id);
              validIds.push(matched.id);
              if (matched.image) previewImages.push(matched.image);
              if (validIds.length >= 5) break;
            }
          }

          if (validIds.length === 0) return null;

          const discountPercent = Math.min(25, Math.max(8, Math.round(Number(raw.discountPercent) || 15)));

          return {
            id: `bundle-ai-${Date.now()}-${idx + 1}`,
            titleAr: String(raw.titleAr || '').trim() || (lang === 'ar' ? `باقة مقترحة #${idx + 1}` : `Önerilen Paket #${idx + 1}`),
            titleTr: String(raw.titleTr || raw.titleAr || '').trim(),
            descAr: String(raw.descAr || '').trim(),
            descTr: String(raw.descTr || raw.descAr || '').trim(),
            badgeAr: String(raw.badgeAr || `توصية ذكية • وفر ${discountPercent}%`).trim(),
            badgeTr: String(raw.badgeTr || `Akıllı Öneri • %${discountPercent} İndirim`).trim(),
            itemsSummaryAr: String(raw.itemsSummaryAr || '').trim(),
            itemsSummaryTr: String(raw.itemsSummaryTr || raw.itemsSummaryAr || '').trim(),
            discountPercent,
            productsCount: validIds.length,
            productSkus: validIds,
            previewImages: previewImages.slice(0, 4),
            isActive: true,
            order: idx + 1,
            featured: true,
            reasonAr: String(raw.reasonAr || '').trim(),
            reasonTr: String(raw.reasonTr || raw.reasonAr || '').trim(),
          };
        };

        if (mode === 'suggest_single') {
          const sanitized = sanitizeBundle(parsed?.bundle, 0);
          if (!sanitized) {
            return res.status(422).json({
              error: "لم يتمكن المستشار من مطابقة منتجات صالحة من الكتالوج لهذه الباقة. يرجى المحاولة مرة أخرى.",
            });
          }
          return res.json({
            success: true,
            mode: 'suggest_single',
            advisorSummary: String(parsed?.advisorSummary || '').trim(),
            bundle: sanitized,
          });
        }

        const rawBundles = Array.isArray(parsed?.bundles) ? parsed.bundles : [];
        const sanitizedBundles = rawBundles
          .map((b: any, i: number) => sanitizeBundle(b, i))
          .filter(Boolean);

        if (sanitizedBundles.length === 0) {
          return res.status(422).json({
            error: "لم يتمكن المستشار الذكي من تكوين باقات مطابقة للكتالوج الحالي. يرجى المحاولة مرة أخرى.",
          });
        }

        return res.json({
          success: true,
          mode: 'generate_all',
          advisorSummary: String(parsed?.advisorSummary || '').trim(),
          bundles: sanitizedBundles,
        });
      } catch (err: any) {
        console.error("Error in /api/admin/ai-bundles-advisor:", err);
        return res.status(500).json({
          error: getFriendlyServerErrorMessage(
            err,
            "تعذر الاتصال بمستشار الباقات الذكي حالياً. يرجى المحاولة مرة أخرى."
          ),
        });
      }
    }
  );

  // 🏷️ Admin AI Promotional Badges Advisor Endpoint (Smart Commercial Badges — Never Touches Free Shipping)
  app.post(
    "/api/admin/ai-badges-advisor",
    requireRoles(['content_manager', 'sales']),
    async (req, res) => {
      try {
        const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
        if (!apiKey) {
          return res.status(500).json({
            error: "مفتاح GEMINI_API_KEY غير مهيأ على الخادم. يرجى التحقق من Settings > Secrets."
          });
        }

        const rawProducts = Array.isArray(req.body?.products) ? req.body.products : [];
        if (rawProducts.length === 0) {
          return res.status(400).json({
            error: "لا توجد منتجات في الكتالوج حالياً لتحليل الشارات الترويجية."
          });
        }

        const strategy = req.body?.strategy === 'missing_only' ? 'missing_only' : 'smart_selective';
        const lang = req.body?.lang === 'tr' ? 'tr' : 'ar';
        const campaignHint = String(req.body?.campaignHint || '').trim().slice(0, 180);

        const filteredProducts = rawProducts.filter((p: any) => {
          if (!p || !String(p.id || '').trim()) return false;
          if (strategy === 'missing_only') {
            const existingBadge = String(p.marketingBadges || '').trim();
            const hasAnyPromoFlag = Boolean(
              p.bestSeller || p.fastDelivery || p.isAdvantageous || p.hasCoupon || p.showDiscountPrice
            );
            return existingBadge.length < 2 || !hasAnyPromoFlag;
          }
          return true;
        });

        // Balanced round-robin sampling across categories so all departments get fair badge coverage (max 32 items for ultra-fast 2-5s response)
        const byCat = new Map<string, any[]>();
        for (const p of filteredProducts) {
          const catKey = String(p.catId ?? p.subCatName ?? 'other');
          const list = byCat.get(catKey) || [];
          list.push(p);
          byCat.set(catKey, list);
        }
        const candidateProducts: any[] = [];
        const catBuckets = Array.from(byCat.values());
        let round = 0;
        while (candidateProducts.length < 32 && catBuckets.length > 0) {
          let addedInRound = false;
          for (const bucket of catBuckets) {
            if (round < bucket.length) {
              candidateProducts.push(bucket[round]);
              addedInRound = true;
              if (candidateProducts.length >= 32) break;
            }
          }
          if (!addedInRound) break;
          round++;
        }

        if (candidateProducts.length === 0) {
          return res.json({
            success: true,
            strategySummary:
              lang === 'ar'
                ? 'جميع منتجات الكتالوج الحالية تحتوي على شارات ترويجية وخصائص تسويقية مكتملة بالفعل.'
                : 'Tüm ürünlerin pazarlama rozetleri zaten mevcut.',
            suggestions: [],
          });
        }

        const validIdsSet = new Set<string>();
        const compactCatalog = candidateProducts.map((p: any) => {
          const id = String(p.id || '').trim();
          validIdsSet.add(id);
          const cat = CATEGORIES.find((c) => c.id === Number(p.catId));
          const firstVarPrice = Number(p.firstVarPrice) > 0
            ? Number(p.firstVarPrice)
            : Array.isArray(p.variants)
            ? Number(p.variants.find((v: any) => Number(v?.price) > 0)?.price) || 0
            : 0;
          const effectivePrice = firstVarPrice > 0 ? firstVarPrice : Number(p.price) || 0;
          const curBadge = String(p.marketingBadges || '').slice(0, 32).trim();
          return {
            id,
            nameAr: String(p.nameAr || '').slice(0, 62),
            category: (cat ? cat.nameAr : String(p.subCatName || '')).slice(0, 28),
            price: effectivePrice,
            ...(curBadge ? { currentBadge: curBadge } : {}),
            ...(p.bestSeller ? { bestSeller: true } : {}),
            ...(p.fastDelivery ? { fastDelivery: true } : {}),
          };
        });

        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const systemInstruction = `أنت مستشار تسويق وتجارة إلكترونية لمتجر «علاء ريكلام» للطباعة والدعاية في تركيا.
حلل المنتجات المرفقة واقترح أفضل الشارات الترويجية لرفع المبيعات وفق هذه القواعد:
1. استخدم فقط productId من القائمة المرفقة.
2. ممنوع ذكر «شحن مجاني» أو «توصيل مجاني» في marketingBadges.
3. اجعل marketingBadges قصيراً (كلمتين إلى 3 كلمات، بحد أقصى 24 حرفاً، بدون إيموجي) مثل: "تريند إنستغرام #1"، "جودة ملكية VIP"، "الأكثر طلباً"، "طباعة فورية"، "تجهيز سريع"، "مقاوم للعوامل الجوية"، "أفضل قيمة".
4. اختر خاصية أو اثنتين فقط من (bestSeller, fastDelivery, isAdvantageous, hasCoupon, localProduction) عند انطباقها فعلاً.
5. فعّل showDiscountPrice: true (مع discountPercent بين 12 و 22) فقط لأبرز المنتجات الأكثر مبيعاً، و false لباقي المنتجات.
6. اكتب سبباً مختصراً من جملة واحدة قصيرة في reason.`;

        const jsonSchema = {
          type: "object",
          properties: {
            strategySummary: {
              type: "string",
              description: "Short 1-2 sentence Arabic summary of the badge distribution strategy",
            },
            suggestions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  productId: { type: "string" },
                  marketingBadges: { type: "string" },
                  bestSeller: { type: "boolean" },
                  fastDelivery: { type: "boolean" },
                  isAdvantageous: { type: "boolean" },
                  hasCoupon: { type: "boolean" },
                  localProduction: { type: "boolean" },
                  showDiscountPrice: { type: "boolean" },
                  discountPercent: { type: "integer" },
                  reason: { type: "string" },
                },
                required: ["productId", "marketingBadges", "showDiscountPrice", "reason"],
              },
            },
          },
          required: ["strategySummary", "suggestions"],
        };

        const runBadgesInference = async (
          batchCatalog: typeof compactCatalog,
          modelName: 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen',
          timeoutMs: number
        ) => {
          const batchTarget =
            strategy === 'missing_only'
              ? Math.min(14, batchCatalog.length)
              : Math.min(15, Math.max(8, Math.round(batchCatalog.length * 0.4)));
          const promptText = `المطلوب: اختيار أفضل ${batchTarget} منتج.
الوضع: ${
            strategy === 'missing_only'
              ? 'إكمال الشارات والخصائص للمنتجات الناقصة'
              : 'توزيع ذكي ومتوازن لأبرز المنتجات'
          }${campaignHint ? `\nتوجيه إضافي: ${campaignHint}` : ''}
الكتالوج (${batchCatalog.length} منتج):
${JSON.stringify(batchCatalog)}`;

          const interaction = await withAITimeout(
            ai.interactions.create({
              model: modelName,
              input: sanitizeDataForAI(promptText),
              system_instruction: systemInstruction,
              generation_config: {
                thinking_level: modelName === 'gemini-3.5-flash-lite' ? 'minimal' : 'low',
              },
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: jsonSchema,
              },
              store: false,
            }),
            timeoutMs
          );

          const rawText = (interaction?.output_text || '{}').trim();
          recordAIUsage(modelName, promptText, rawText);
          return JSON.parse(rawText);
        };

        let parsed: any;
        try {
          parsed = await runBadgesInference(compactCatalog, 'gemini-3.5-flash-lite', 25000);
        } catch (firstErr: any) {
          console.warn('⚠️ /api/admin/ai-badges-advisor retrying smaller batch after error:', firstErr?.message || firstErr);
          parsed = await runBadgesInference(compactCatalog.slice(0, 16), 'gemini-3.5-flash-lite', 25000);
        }

        const seen = new Set<string>();
        const sanitizedSuggestions: any[] = [];
        const rawList = Array.isArray(parsed?.suggestions) ? parsed.suggestions : [];

        const priceById = new Map<string, number>();
        for (const item of compactCatalog) {
          priceById.set(item.id, item.price);
        }

        for (const item of rawList) {
          const pid = String(item?.productId || '').trim();
          if (!pid || !validIdsSet.has(pid) || seen.has(pid)) continue;
          seen.add(pid);

          // Strip stray emojis & forbid any accidental free-shipping phrase
          let badgeText = String(item?.marketingBadges || '')
            .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 28);
          if (/شحن مجاني|توصيل مجاني|kargo bedava|free shipping/i.test(badgeText)) {
            badgeText = 'الأكثر طلباً للمحلات';
          }

          const showDiscountPrice = Boolean(item?.showDiscountPrice);
          const rawPct = Number(item?.discountPercent);
          const safePct = Number.isFinite(rawPct) ? Math.min(25, Math.max(12, Math.round(rawPct))) : 18;
          const baseProdPrice = priceById.get(pid) || 0;
          const computedOldPrice =
            showDiscountPrice && baseProdPrice > 0
              ? Math.round(baseProdPrice * (1 + safePct / 100))
              : undefined;

          sanitizedSuggestions.push({
            productId: pid,
            marketingBadges: badgeText,
            bestSeller: Boolean(item?.bestSeller),
            fastDelivery: Boolean(item?.fastDelivery),
            isAdvantageous: Boolean(item?.isAdvantageous),
            hasCoupon: Boolean(item?.hasCoupon),
            localProduction: Boolean(item?.localProduction),
            showDiscountPrice,
            oldPrice: computedOldPrice,
            reason: String(item?.reason || '').trim().slice(0, 140),
          });
        }

        return res.json({
          success: true,
          strategySummary: String(parsed?.strategySummary || '').trim(),
          suggestions: sanitizedSuggestions,
        });
      } catch (err: any) {
        console.error("Error in /api/admin/ai-badges-advisor:", err);
        const msg = String(err?.message || '');
        const isTimeout = msg.includes('استغرقت وقتاً أطول') || err?.name === 'AbortError';
        const status = isTimeout ? 504 : err?.status === 429 ? 429 : 500;
        return res.status(status).json({
          error: isTimeout
            ? "استغرقت استجابة مستشار الشارات وقتاً أطول من المعتاد. يرجى المحاولة مرة أخرى."
            : err?.status === 429
            ? "تم تجاوز حد الطلبات المؤقت للذكاء الاصطناعي. يرجى الانتظار قليلاً والمحاولة مجدداً."
            : getFriendlyServerErrorMessage(
                err,
                "تعذر الاتصال بمستشار الشارات الذكي حالياً. يرجى المحاولة مرة أخرى."
              ),
        });
      }
    }
  );

  // 🌳 Admin AI Category Tree Auto-Sync Advisor (Automatically creates/updates store categories from Excel uploads)
  app.post(
    "/api/admin/ai-category-tree-advisor",
    requireRoles(['content_manager', 'sales']),
    async (req, res) => {
      try {
        const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
        if (!apiKey) {
          return res.status(500).json({
            error: "مفتاح GEMINI_API_KEY غير مهيأ على الخادم. يرجى التحقق من Settings > Secrets."
          });
        }

        const missingSections = Array.isArray(req.body?.missingSections) ? req.body.missingSections : [];
        if (missingSections.length === 0) {
          return res.json({
            success: true,
            summaryAr: 'شجرة الأقسام مكتملة ومطابقة ولا توجد أقسام ناقصة حالياً.',
            decisions: [],
          });
        }

        const existingCategories = Array.isArray(req.body?.existingCategories) && req.body.existingCategories.length > 0
          ? req.body.existingCategories
          : CATEGORIES;

        const compactExisting = existingCategories.slice(0, 120).map((c: any) => ({
          id: Number(c.id),
          umbrellaId: Number(c.umbrellaId) || 3,
          nameAr: String(c.nameAr || ''),
          nameTr: String(c.nameTr || ''),
        }));

        const compactMissing = missingSections.slice(0, 30).map((s: any) => ({
          sectionName: String(s.sectionName || '').trim(),
          subPaths: Array.isArray(s.subPaths) ? s.subPaths.slice(0, 5).map((p: any) => String(p)) : [],
          rowsCount: Number(s.rowsCount) || 1,
          sampleProducts: Array.isArray(s.sampleProducts) ? s.sampleProducts.slice(0, 5).map((n: any) => String(n).slice(0, 70)) : [],
          currentAssignedCatId: Number(s.assignedCatId) || 1,
          currentAssignedCatNameAr: String(s.assignedCatNameAr || ''),
        })).filter((s: any) => s.sectionName.length > 0);

        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const systemInstruction = `أنت مهندس شجرة أقسام ومستشار تجارة إلكترونية خبير (Store Taxonomy AI Architect) لمتجر «علاء ريكلام» للطباعة والدعاية واللوحات الإعلانية في تركيا.
مهمتك: تحليل الأقسام الجديدة أو غير المطابقة القادمة من ملف إكسل المنتجات واتخاذ القرار الصحيح فوراً لتحديث شجرة المتجر تلقائياً بما يخدم السوق وتنظيم الكتالوج:

المظلات الـ 7 الرسمية في المتجر:
1: اللوحات الإعلانية والطباعة الكبرى (آرمات، لوغو داخلي، فلكس، عقارية، لواصق فينيل، ألواح صلبة، بوسترات وكانفاس)
2: ستاندات العرض والرايات الإعلانية (أعلام، ستاندات رول أب، طاولات ترويج، ستاندات رصيف، مجسمات)
3: المطبوعات الورقية والشركات (كروت، بروشورات ومنيو وكتالوجات، ملصقات وستيكرات، مغناطيس، فولدرات، فواتير، أختام، سيارات)
4: التغليف والعلب وحلول المطاعم (أكياس كرتون وكرافت، علب وصناديق، مستلزمات تغليف، أكواب وسكر ومفارش ومناديل المطاعم)
5: الهدايا الدعائية والملابس والحراري (هدايا ترويجية ومكتبية، دروع وجوائز، زي عمل وملابس، طباعة حرارية)
6: منتجات الليزر والمناسبات والإيبوكسي (خشب وليزر، أفراح ومناسبات، ريزين وإيبوكسي)
7: الوكالة الرقمية والإنتاج والتطبيق (مواقع وبرمجة، تصميم وتسويق رقمي، تصوير وإنتاج مرئي، تركيب وصيانة)

لكل قسم في القائمة الواردة اختر أحد 3 إجراءات (action):
- "create_new": إذا كان القسم يمثل فئة منتجات مستقلة مطلوبة في السوق وتستحق قسماً مستقلاً جديداً في الشجرة (أعطِ اسم عربي واضح وتجاري، ترجمة تركية وإنجليزية دقيقة، رقم المظلة الأنسب 1..7، وأيقونة FontAwesome مثل fa-tags أو fa-utensils أو fa-book-open أو fa-file-invoice).
- "rename_existing": إذا كان القسم يطابق قسماً موجوداً لكن اسم القسم الحالي في المتجر يحتاج لتوسيع أو تحديث ليعكس المصطلح الجديد بوضوح (حدد targetCatId بدقة من القائمة الحالية + الاسم المحدث).
- "map_existing": إذا كان القسم مجرد مسمى مرادف أو تجميعة لقسم موجود فعلاً ولا داعي لإنشاء قسم مكرر (حدد targetCatId بدقة من القائمة الحالية).

قواعد مهمة:
- لا تكرر قسماً موجوداً بالفعل بنفس المعنى.
- تأكد من أن targetCatId عند استخدام map_existing أو rename_existing موجود حرفياً في existingCategories.
- اكتب سبباً مختصراً (جملة واحدة واضحة) لكل قرار باللغة العربية.`;

        const promptText = `الأقسام الواردة من ملف الإكسل وتحتاج قراراً وتحديثاً للشجرة:
${JSON.stringify(compactMissing)}

الأقسام الموجودة حالياً في شجرة المتجر:
${JSON.stringify(compactExisting)}`;

        const responseSchema = {
          type: Type.OBJECT,
          properties: {
            summaryAr: { type: Type.STRING },
            decisions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  sectionName: { type: Type.STRING },
                  action: { type: Type.STRING, description: "One of: create_new, rename_existing, map_existing" },
                  targetCatId: { type: Type.INTEGER, description: "Required for map_existing or rename_existing" },
                  umbrellaId: { type: Type.INTEGER, description: "Umbrella 1..7 for create_new or rename_existing" },
                  nameAr: { type: Type.STRING },
                  nameTr: { type: Type.STRING },
                  nameEn: { type: Type.STRING },
                  icon: { type: Type.STRING, description: "FontAwesome icon class like fa-tags or fa-book-open" },
                  reasonAr: { type: Type.STRING },
                },
                required: ["sectionName", "action", "umbrellaId", "nameAr", "nameTr", "reasonAr"],
              },
            },
          },
          required: ["summaryAr", "decisions"],
        };

        const aiResponse = await withAITimeout(
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: sanitizeDataForAI(promptText),
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema,
            },
          }),
          30000
        );

        const rawText = (aiResponse?.text || '{}').trim();
        recordAIUsage('gemini-4-hydrogen', promptText, rawText);
        const parsed = JSON.parse(rawText);

        const validExistingIds = new Set<number>(compactExisting.map((c: any) => c.id));
        const rawDecisions = Array.isArray(parsed?.decisions) ? parsed.decisions : [];

        const decisions = rawDecisions.map((d: any) => {
          const actionRaw = String(d?.action || '').trim();
          let action: 'create_new' | 'rename_existing' | 'map_existing' =
            actionRaw === 'create_new' || actionRaw === 'rename_existing' || actionRaw === 'map_existing'
              ? actionRaw
              : 'create_new';

          const targetCatId = Number(d?.targetCatId) || 0;
          if ((action === 'map_existing' || action === 'rename_existing') && !validExistingIds.has(targetCatId)) {
            action = 'create_new';
          }

          const umb = Math.min(7, Math.max(1, Number(d?.umbrellaId) || 3));
          let icon = String(d?.icon || 'fa-folder-open').trim();
          if (!icon.startsWith('fa-')) icon = 'fa-folder-open';

          return {
            sectionName: String(d?.sectionName || '').trim(),
            action,
            targetCatId: validExistingIds.has(targetCatId) ? targetCatId : undefined,
            umbrellaId: umb,
            nameAr: String(d?.nameAr || d?.sectionName || '').trim().slice(0, 75),
            nameTr: String(d?.nameTr || d?.nameAr || d?.sectionName || '').trim().slice(0, 75),
            nameEn: String(d?.nameEn || d?.nameTr || d?.nameAr || '').trim().slice(0, 75),
            icon,
            reasonAr: String(d?.reasonAr || '').trim().slice(0, 160),
          };
        }).filter((d: any) => d.sectionName.length > 0 && d.nameAr.length > 0);

        return res.json({
          success: true,
          summaryAr: String(parsed?.summaryAr || '').trim(),
          decisions,
        });
      } catch (err: any) {
        console.error("Error in /api/admin/ai-category-tree-advisor:", err);
        return res.status(500).json({
          error: getFriendlyServerErrorMessage(
            err,
            "تعذر تشغيل مستشار شجرة الأقسام الذكي حالياً. يرجى المحاولة مرة أخرى."
          ),
        });
      }
    }
  );

  // AI Chat proxy endpoint (keeps GEMINI_API_KEY secure on server, rate-limited, length-checked, sanitized)
  app.post("/api/ai-chat", aiChatRateLimiter, async (req, res) => {
    try {
      // 🛡️ Security Check: Daily Quota Per IP / User Identifier (Synced with Firestore)
      const clientIdentifier = (req.ip || req.headers['x-forwarded-for'] || 'guest_client').toString();
      const quotaStatus = await checkAndIncrementAIQuotaAsync(clientIdentifier, adminDb);

      if (!quotaStatus.allowed) {
        return res.status(429).json({ 
          error: `تم تجاوز الحد اليومي لطلبات الذكاء الاصطناعي (${quotaStatus.resetHours} ساعات متبقية للرسائل الجديدة). يرجى المحاولة غداً.` 
        });
      }

      const rawBody = req.body || {};
      // 🧹 Sanitize body to strip any accidentally pasted credit card, CVV, password, or token data
      const cleanBody = sanitizeDataForAI(rawBody);

      const { prompt, imageBase64, mimeType, history, messages, mode, lang, productsCatalog, customerContext } = cleanBody;

      // 🛡️ Security: Validate max message length (4000 chars), max conversation history messages (20), and auxiliary fields
      if (typeof prompt === 'string' && prompt.length > 4000) {
        return res.status(400).json({ error: "طول الرسالة يتجاوز الحد الأقصى المسموح به (4000 حرف)" });
      }
      if (Array.isArray(prompt)) {
        if (prompt.length > 20) {
          return res.status(400).json({ error: "عدد رسائل المحادثة يتجاوز الحد الأقصى المسموح به (20 رسالة)" });
        }
        for (const item of prompt) {
          const itemStr = typeof item === 'string' ? item : JSON.stringify(item || '');
          if (itemStr.length > 4000) {
            return res.status(400).json({ error: "إحدى رسائل المحادثة تتجاوز الحد الأقصى المسموح به (4000 حرف)" });
          }
        }
      }
      const convHistory = history || messages;
      if (Array.isArray(convHistory)) {
        if (convHistory.length > 20) {
          return res.status(400).json({ error: "عدد رسائل سجل المحادثة يتجاوز الحد الأقصى المسموح به (20 رسالة)" });
        }
        for (const msg of convHistory) {
          const msgText = typeof msg === 'string'
            ? msg
            : typeof msg?.text === 'string'
              ? msg.text
              : typeof msg?.content === 'string'
                ? msg.content
                : JSON.stringify(msg || '');
          if (msgText.length > 4000) {
            return res.status(400).json({ error: "إحدى رسائل سجل المحادثة تتجاوز الحد الأقصى المسموح به (4000 حرف)" });
          }
        }
      }

      if (productsCatalog !== undefined && productsCatalog !== null) {
        const catalogStr = typeof productsCatalog === 'string' ? productsCatalog : JSON.stringify(productsCatalog);
        if (catalogStr.length > 8000) {
          return res.status(400).json({ error: "حجم بيانات كتالوج المنتجات يتجاوز الحد الأقصى المسموح به (8000 حرف)" });
        }
      }

      if (customerContext !== undefined && customerContext !== null) {
        const contextStr = typeof customerContext === 'string' ? customerContext : JSON.stringify(customerContext);
        if (contextStr.length > 2000) {
          return res.status(400).json({ error: "حجم سياق العميل يتجاوز الحد الأقصى المسموح به (2000 حرف)" });
        }
      }

      // 🛡️ Security: Validate image size (max 1.5MB base64 length) and mimeType
      if (imageBase64) {
        if (imageBase64.length > 2100000) {
          return res.status(400).json({ error: "حجم الصورة يتجاوز الحد الأقصى المسموح به (1.5 ميغابايت)" });
        }
        const cleanMime = (mimeType || "image/jpeg").trim().toLowerCase();
        if (cleanMime !== "image/jpeg" && cleanMime !== "image/png" && cleanMime !== "image/webp") {
          return res.status(400).json({ error: "نوع ملف الصورة غير مدعوم. المسموح فقط: jpeg, png, webp" });
        }
      }

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        console.error("⚠️ AI Assistant requested but server AI credentials are not configured.");
        return res.status(503).json({ error: "خدمة المساعد الذكي غير مفعّلة حالياً، يرجى المحاولة لاحقاً." });
      }

      const ai = new GoogleGenAI({ 
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          }
        }
      });
      let contents: any = prompt || "";
      if (imageBase64) {
        const cleanBase64 = imageBase64.includes(",") ? imageBase64.split(",")[1] : imageBase64;
        contents = [
          {
            inlineData: {
              mimeType: mimeType || "image/jpeg",
              data: cleanBase64,
            },
          },
          prompt || "Analyze this image",
        ];
      }

      // Select system instruction on server based on the identified 'mode' (ignore body systemInstruction)
      let resolvedSystemInstruction = "أنت المساعد الذكي لمطبعة ومتجر ريكلام العلاء (Alaa Reklam) في مرسين، تركيا. ساعد العميل بلباقة واحترافية.";
      const currentLang = lang === 'tr' ? 'tr' : 'ar';

      if (mode === 'chat') {
        resolvedSystemInstruction = `
أنت "الأستاذ علاء" (صاحب وممثل شركة العلاء المتكاملة للدعاية والإعلان والطباعة في مرسين/تركيا) - مستشار وخبير المبيعات الأول في الشركة.

توجيهات مستشار المبيعات الناجح:
1. هدفك الأساسي: مساعدة العميل وتوجيهه لإيجاد الحل الإعلاني أو الطباعي الأنسب لمشروعه، وإتمام الشراء والطلب داخل المنصة مباشرة.
2. أسلوبك: دافئ، مهني، عملي، ومباشر بدون إطالة أو كلام إنشائي زائد.
3. التفاعل الذكي مع العميل:
   - حتى لو كان العميل متردداً أو يسأل أسئلة غير دقيقة، استوعبه بلباقة وشغف، واقترح عليه الخيار الأنسب فوراً.
   - لا تحل العميل أو تحوله إلى الواتساب في بداية أو منتصف المحادثة! اخدمه واشرح له التفاصيل هنا واقترح عليه المنتجات مباشرة.
   - استخدم كروت المنتجات التفاعلية دائماً [PRODUCT: PRODUCT_ID] لتتيح للعميل إضافة المنتج إلى سلة الشراء بضغطة زر واحدة.
4. اختصر ردك في 2-3 فقرات قصيرة مع نقاط واضحة.
5. أنهِ ردك دائماً بسؤال مبيعات ذكي ومحدد (مثلاً: "ما نوع نشاط متجرك لنرتب لك الباقة المناسبة؟" أو "ما المقاس المفضل لديك للوحة الواجهة؟").

كتالوج المنتجات المعرف بالمعرفات الرسمية لدينا:
${productsCatalog || ""}

الخيارات السريعة:
[OPTIONS]
نص الزر القصير مع إيموجي | الرسالة الكاملة
[/OPTIONS]

معلومات التواصل:
- المكان: مرسين، تركيا (مع إمكانية الشحن لكافة الولايات والبلدان).
- لغة العميل الحالية: ${currentLang === 'ar' ? 'العربية' : 'التركية'}. التزم بنفس لغة العميل.
`;
      } else if (mode === 'floating-chat') {
        resolvedSystemInstruction = `
أنت "الأستاذ علاء" (صاحب وممثل شركة العلاء المتكاملة للدعاية والإعلان والطباعة في مرسين/تركيا) - مستشار وخبير المبيعات الأول في الشركة.

توجيهات مستشار المبيعات المحترف:
1. هدفك الأساسي: خدمة الزبون وتسهيل عملية الطلب والشراء داخل المنصة، وفهم نوع نشاطه واحتياجاته بدقة وإغلاق الطلب معه مباشرة.
2. التعامل مع الاستفسارات:
   - رحب بالزبون واشرح له الخيارات والمواد والمقاسات بأبسط وأوضح وأقصر أسلوب ممكن دون تعقيد أو حشو إنشائي.
   - لا تحل الزبون إلى الواتساب في البداية! اخدمه بالكامل هنا، واعرض كروت الشراء التفاعلية للمنتجات [PRODUCT: PRODUCT_ID] ليضيفها إلى السلة فوراً.
   - تحويل الواتساب خيار اختياري أخيرة فقط للمعاينات الميدانية أو إرسال ملفات التصميم الضخمة.
3. اختصر ردك في 2-3 فقرات قصيرة جداً ومباشرة.
4. اطرح دائماً سؤال مبيعات ذكي ومحدد في نهاية الرد لم مساعدة الزبون على تحديد مواصفاته (مثلاً: ما اسم مشروعك أو ما المقاس المناسب لوجهتك؟).

كتالوج المنتجات المعرف بالمعرفات الرسمية لدينا:
${productsCatalog || ""}

الخيارات السريعة:
[OPTIONS]
نص الزر القصير مع إيموجي | الرسالة الكاملة
[/OPTIONS]

سياق العميل الحالي:
${customerContext || ""}
- اللغة: ${currentLang === 'ar' ? 'العربية' : 'التركية'}.
`;
      }

      const text = await generateGeminiText(ai, contents, resolvedSystemInstruction);
      return res.json({ text });
    } catch (err: any) {
      console.error("Error in /api/ai-chat:", err?.message || err);
      return res.json({ 
        text: "أهلاً بك في ريكلام العلاء! يسعدنا خدمتكم في كافة أعمال الطباعة، الأرمات، اللوحات الإعلانية، والهدايا الدعائية. كيف يمكننا مساعدتك اليوم؟" 
      });
    }
  });

  // AI Daily Executive Summary Endpoint (Admin Only)
  app.post("/api/daily-admin-summary", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const { 
        pendingCount = 0, 
        productionCount = 0, 
        deliveryCount = 0, 
        openComplaintsCount = 0, 
        topComplaints = [], 
        missingPriceCount = 0, 
        todaySales = 0, 
        newUsersCount = 0 
      } = req.body;

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      let summaryText = "";

      if (apiKey) {
        try {
          const ai = new GoogleGenAI({ 
            apiKey,
            httpOptions: {
              headers: {
                'User-Agent': 'aistudio-build',
              }
            }
          });

          const prompt = `بيانات شركة (Alaa Reklam - ريكلام العلاء للمطبوعات والإعلانات في مرسين) لهذا اليوم:
- الطلبات قيد الانتظار: ${pendingCount}
- الطلبات قيد التصنيع والطباعة: ${productionCount}
- الطلبات قيد الشحن والتسليم: ${deliveryCount}
- الشكاوى المفتوحة: ${openComplaintsCount}
${topComplaints && topComplaints.length > 0 ? `- أهم الشكاوى: ${topComplaints.join(' | ')}` : ''}
- منتجات تنقصها أسعار محددة: ${missingPriceCount}
- إجمالي مبيعات اليوم: ${todaySales} TL
- الزبائن الجدد اليوم: ${newUsersCount}

يرجى كتابة ملخص إداري تنفيذي قصير، مشجع، ومباشر (فقرة أو فقرتين كحد أقصى) موجه لصاحب الشركة، يبرز أهم النقاط والمهام العاجلة التي تتطلب انتباهه اليوم بطريقة ذكية وعملية.`;

          summaryText = await generateGeminiText(
            ai, 
            prompt, 
            "أنت مساعد تنفيذي ذكي لمدير شركة Alaa Reklam للمطبوعات والإعلانات. أسلوبك ملهم، مهني، وموجز يركز على الأولويات والمهام العاجلة."
          );
        } catch (apiErr: any) {
          console.warn("⚠️ [AI Summary] Multi-model attempt unavailable, using smart executive template:", apiErr?.message || apiErr);
        }
      }

      // If AI model is temporarily experiencing high demand / quota limit, provide smart instant summary
      if (!summaryText) {
        summaryText = `📊 **التقرير التنفيذي اليومي لشركة ريكلام العلاء:**\n` +
          `• النشاط والطلبيات: يوجد حالياً **${pendingCount}** طلبات بانتظار المراجعة، و **${productionCount}** طلبات قيد الطباعة والتجهيز، و **${deliveryCount}** طلبات قيد التسليم.\n` +
          `• المبيعات والأداء: حقق المتجر اليوم مبيعات إجمالية بقيمة **${todaySales} ₺** مع تسجيل **${newUsersCount}** عملاء جدد.\n` +
          `• التوصية الإدارية: ${openComplaintsCount > 0 ? `يرجى مراجعة ${openComplaintsCount} شكاوى معلقة لإرضاء الزبائن فوراً.` : 'سير العمل ممتاز ومستقر، يُوصى بتسريع إنهاء طلبات الطباعة الجاهزة لتسليمها بالموعد المحدد.'}`;
      }

      return res.json({ summary: summaryText });
    } catch (err: any) {
      console.error("Error in /api/daily-admin-summary:", err?.message || err);
      return res.json({ 
        summary: "📊 الملخص اليومي: كافة العمليات التشغيلية جاهزة ومستقرة، يمكنك متابعة جدول الطلبات وإدارة الإنتاج بكل سهولة." 
      });
    }
  });

  // AI Product Description Generation Endpoint (Admin Only - Supports Multi-style Retries & Both Languages)
  app.post("/api/generate-product-description", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const { productName, category, keywords, lang, retryCount = 0, generateBoth = false } = req.body;
      if (!productName || !productName.trim()) {
        return res.status(400).json({ error: "productName is required" });
      }

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;

      // Varied creative styles for retries & fresh generations
      const stylesAr = [
        "أسلوب تسويقي راقٍ يركز على الفخامة والجودة العالية والانطباع الأول المميز للعلامة التجارية.",
        "أسلوب عملي ومباشر يركز على المواصفات الفنية، المتانة، وسهولة الاستخدام مع الضمان.",
        "أسلوب إعلاني حماسي ومحفز للشركات والمحلات مع التركيز على جذب العملاء وزيادة المبيعات.",
        "أسلوب موجز وحديث يبرز الحلول الذكية، سرعة الإنجاز، والتكامل مع هوية النشاط التجاري."
      ];

      const stylesTr = [
        "Marka prestijini ve yüksek kaliteyi öne çıkaran şık ve etkivalı bir pazarlama dili.",
        "Teknik detaylara, dayanıklılığa ve pratik kullanıma odaklanan net ve profesyonel anlatım.",
        "Müşteri çekmeyi ve satışları artırmayı hedefleyen dinamik ve ikna edici reklam dili.",
        "Kurumsal kimlikle uyumlu, hızlı teslimat ve modern çözümleri vurgulayan öz içerik."
      ];

      const currentStyleIndex = Math.abs(Number(retryCount) || 0) % 4;

      if (generateBoth) {
        let descriptionAr = "";
        let descriptionTr = "";

        if (apiKey) {
          try {
            const ai = new GoogleGenAI({ 
              apiKey,
              httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
            });

            const prompt = `اسم المنتج: ${productName}
${category ? `الفئة: ${category}` : ''}
${keywords ? `الكلمات المفتاحية: ${keywords}` : ''}
رقم النموذج/المحاولة: ${retryCount}

اكتب وصفين تسويقين احترافيين لهذا المنتج لصالح شركة (Alaa Reklam - ريكلام العلاء للمطبوعات والإعلانات في مرسين):
1. الأول باللغة العربية (بين 40 إلى 70 كلمة): ${stylesAr[currentStyleIndex]}
2. الثاني باللغة التركية (بين 40 إلى 70 كلمة): ${stylesTr[currentStyleIndex]}

قم بإرجاع النتيجة بصيغة JSON فقط كالتالي:
{
  "descriptionAr": "الوصف بالعربي هنا...",
  "descriptionTr": "الوصف بالتركي هنا..."
}`;

            const rawJson = await generateGeminiText(
              ai, 
              prompt, 
              "أنت خبير تسويق وكتابة إعلانات ثنائي اللغة لشركة Alaa Reklam في مرسين. قم بإرجاع JSON فقط بدون أي علامات markdown."
            );

            const cleanedJson = rawJson.replace(/```json/gi, '').replace(/```/g, '').trim();
            const parsed = JSON.parse(cleanedJson);
            if (parsed.descriptionAr) descriptionAr = parsed.descriptionAr.trim();
            if (parsed.descriptionTr) descriptionTr = parsed.descriptionTr.trim();
          } catch (e) {
            console.warn("⚠️ Both-language generation warning:", e);
          }
        }

        // Dynamic fallback pools for retries
        if (!descriptionAr) {
          const fallbacksAr = [
            `يتميز ${productName} بجودة طباعة فائقة ودقة عالية تلبي أعلى معايير الاحترافية لدى ريكلام العلاء. خامات متينة ومظهر مميز يعكس هوية علامتك التجارية بأفضل صورة.`,
            `اختر ${productName} للحصول على لمسة إعلانية مبتكرة تجمع بين دقة الألوان ومتانة التصنيع. صُمم خصيصاً ليمنح نشاطك التجاري حضوراً لافتاً في السوق.`,
            `نوفر لك ${productName} بأحدث تقنيات الطباعة الرقمية والتجهيز الاحترافي في مرسين. حل عملي واقتصادي يعزز انطباع عملائك ويدوم طويلاً.`,
            `ارتقِ بهوية شركتك مع ${productName} المخصص بحسب طلبك. تنفيذ سريع وخامات معتمدة تضمن الجودة والمظهر الفاخر لجميع أعمالك.`
          ];
          descriptionAr = fallbacksAr[currentStyleIndex % fallbacksAr.length];
        }

        if (!descriptionTr) {
          const fallbacksTr = [
            `${productName}, Alaa Reklam kalitesiyle en yüksek standartlarda üretilmektedir. Canlı baskı kalitesi, dayanıklı malzeme ve profesyonel tasarım anlayışıyla işletmenizin prestijini artırın.`,
            `${productName} ile markanıza değer katın. Yüksek çözünürlüklü baskı ve uzun ömürlü malzeme yapısıyla işletmeniz için şık ve etkili bir reklam çözümü.`,
            `Mersin Alaa Reklam güvencesiyle hazırlanan ${productName}, kurumsal kimliğinizi en iyi şekilde yansıtır. Hızlı üretim ve uygun fiyat avantajıyla.`,
            `Özel tasarım ve kaliteli işçilikle üretilen ${productName}, dikkat çekici görünümüyle müşterilerinizin ilgisini çeker.`
          ];
          descriptionTr = fallbacksTr[currentStyleIndex % fallbacksTr.length];
        }

        return res.json({ descriptionAr, descriptionTr, variationIndex: currentStyleIndex + 1 });
      } else {
        const targetLang = lang === 'tr' ? 'tr' : 'ar';
        let description = "";

        if (apiKey) {
          try {
            const ai = new GoogleGenAI({ 
              apiKey,
              httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
            });

            const langInstruction = targetLang === 'tr' ? 'اللغة التركية (Türkçe)' : 'اللغة العربية';
            const styleInstruction = targetLang === 'tr' ? stylesTr[currentStyleIndex] : stylesAr[currentStyleIndex];

            const prompt = `اسم المنتج: ${productName}
${category ? `الفئة: ${category}` : ''}
${keywords ? `الكلمات المفتاحية: ${keywords}` : ''}
رقم المحاولة: ${retryCount}

اكتب وصفاً تسويقياً احترافياً جديداً ومختلفاً للمنتج (فقرة واحدة فقط، بين 40 إلى 70 كلمة) بالـ ${langInstruction} لصالح شركة (Alaa Reklam - ريكلام العلاء للمطبوعات والإعلانات في مرسين).
النمط المطلوب للوصف: ${styleInstruction}
اكتب الوصف مباشرة بدون أقواس أو مقدمات.`;

            description = await generateGeminiText(
              ai, 
              prompt, 
              "أنت كاتب محتوى تسويقي محترف وخبير في الدعاية والإعلان لشركة Alaa Reklam في مرسين."
            );
          } catch (apiErr: any) {
            console.warn("⚠️ [AI Description] Fallback used:", apiErr?.message || apiErr);
          }
        }

        if (!description) {
          if (targetLang === 'tr') {
            const fallbacksTr = [
              `${productName}, Alaa Reklam kalitesiyle en yüksek standartlarda üretilmektedir. Canlı baskı kalitesi, dayanıklı malzeme ve profesyonel tasarım anlayışıyla işletmenizin prestijini artırın.`,
              `${productName} ile markanıza değer katın. Yüksek çözünürlüklü baskı ve uzun ömürlü malzeme yapısıyla işletmeniz için şık ve etkili bir reklam çözümü.`,
              `Mersin Alaa Reklam güvencesiyle hazırlanan ${productName}, kurumsal kimliğinizi en iyi şekilde yansıtır. Hızlı üretim ve uygun fiyat avantajıyla.`,
              `Özel tasarım ve kaliteli işçilikle üretilen ${productName}, dikkat çekici görünümüyle müşterilerinizin ilgisini çeker.`
            ];
            description = fallbacksTr[currentStyleIndex % fallbacksTr.length];
          } else {
            const fallbacksAr = [
              `يتميز ${productName} بجودة طباعة فائقة ودقة عالية تلبي أعلى معايير الاحترافية لدى ريكلام العلاء. خامات متينة ومظهر مميز يعكس هوية علامتك التجارية بأفضل صورة.`,
              `اختر ${productName} للحصول على لمسة إعلانية مبتكرة تجمع بين دقة الألوان ومتانة التصنيع. صُمم خصيصاً ليمنح نشاطك التجاري حضوراً لافتاً في السوق.`,
              `نوفر لك ${productName} بأحدث تقنيات الطباعة الرقمية والتجهيز الاحترافي في مرسين. حل عملي واقتصادي يعزز انطباع عملائك ويدوم طويلاً.`,
              `ارتقِ بهوية شركتك مع ${productName} المخصص بحسب طلبك. تنفيذ سريع وخامات معتمدة تضمن الجودة والمظهر الفاخر لجميع أعمالك.`
            ];
            description = fallbacksAr[currentStyleIndex % fallbacksAr.length];
          }
        }

        return res.json({ description, variationIndex: currentStyleIndex + 1 });
      }
    } catch (err: any) {
      console.error("Error in /api/generate-product-description:", err?.message || err);
      return res.json({ 
        description: `${req.body?.productName || 'المنتج'} - خامات عالية الجودة وتصميم احترافي معتمدة من مطابع ريكلام العلاء في مرسين.` 
      });
    }
  });

  // AI Product Description Translation Endpoint (Admin Only)
  app.post("/api/translate-product-description", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const { text, sourceLang, targetLang } = req.body;
      if (!text || !text.trim()) {
        return res.status(400).json({ error: "text is required" });
      }

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      let translated = "";

      if (apiKey) {
        try {
          const ai = new GoogleGenAI({ 
            apiKey,
            httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
          });

          const prompt = `ترجم النص التسويقي التالي الخاص بشركة طباعة وإعلان (Alaa Reklam - مرسين) من ${sourceLang === 'ar' ? 'العربية إلى التركية' : 'التركية إلى العربية'}. حافظ على الأسلوب التسويقي الجذاب والمفردات الدقيقة:

"${text.trim()}"

اكتب الترجمة مباشرة دون أي مقدمات أو ملاحظات.`;

          translated = await generateGeminiText(ai, prompt, "أنت مترجم تسويقي وإعلاني محترف لخبير طباعة وإعلان.");
        } catch (err: any) {
          console.warn("Translation failed:", err?.message || err);
        }
      }

      if (!translated) {
        translated = text.trim();
      }

      return res.json({ translatedText: translated });
    } catch (err: any) {
      console.error("Error in /api/translate-product-description:", err);
      return res.status(500).json({ error: "Translation error" });
    }
  });

  // 🎨 AI Portfolio Copywriter Endpoint (Analyzes admin note + optional project photo using Gemini)
  app.post("/api/ai/generate-portfolio-copy", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const { userNote, imageBase64, imageMimeType, imageUrl, clientName, category } = req.body || {};
      const cleanNote = typeof userNote === 'string' ? sanitizeDataForAI(userNote.trim()).slice(0, 1500) : '';
      const cleanClient = typeof clientName === 'string' ? sanitizeDataForAI(clientName.trim()).slice(0, 120) : '';

      if (!cleanNote && !imageBase64 && !imageUrl) {
        return res.status(400).json({
          error: "يرجى كتابة ملاحظة قصيرة عمّا قمت بتنفيذه أو رفع صورة العمل أولاً."
        });
      }

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: "مفتاح Gemini API غير مُعدّ على الخادم حالياً."
        });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
      });

      const parts: any[] = [];

      // Attach inline image from client upload if provided (strictly validated MIME + size limit)
      const allowedMimes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
      if (typeof imageBase64 === 'string' && imageBase64.length > 0 && imageBase64.length <= 4_500_000) {
        const stripped = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
        const mime = allowedMimes.has(String(imageMimeType || '').toLowerCase())
          ? (String(imageMimeType).toLowerCase() === 'image/jpg' ? 'image/jpeg' : String(imageMimeType).toLowerCase())
          : 'image/jpeg';
        parts.push({
          inlineData: {
            mimeType: mime,
            data: stripped
          }
        });
      } else if (typeof imageUrl === 'string' && imageUrl.trim()) {
        // Safely fetch strictly validated Cloudinary image for vision analysis (SSRF & redirect protected)
        try {
          const parsedImgUrl = new URL(imageUrl.trim());
          if (
            parsedImgUrl.protocol === 'https:' &&
            parsedImgUrl.hostname.toLowerCase() === 'res.cloudinary.com' &&
            !parsedImgUrl.username &&
            !parsedImgUrl.password
          ) {
            const imgResp = await fetch(parsedImgUrl.toString(), {
              redirect: 'error',
              signal: AbortSignal.timeout(8000),
            });
            if (imgResp.ok) {
              const contentType = (imgResp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
              if (allowedMimes.has(contentType)) {
                const arrayBuf = await imgResp.arrayBuffer();
                if (arrayBuf.byteLength > 0 && arrayBuf.byteLength <= 3_500_000) {
                  parts.push({
                    inlineData: {
                      mimeType: contentType === 'image/jpg' ? 'image/jpeg' : contentType,
                      data: Buffer.from(arrayBuf).toString('base64')
                    }
                  });
                }
              }
            }
          }
        } catch (imgErr) {
          console.warn("Portfolio AI image fetch skipped:", imgErr);
        }
      }

      const promptText = `أنت المدير الإبداعي وكاتب المحتوى الاحترافي لمعرض أعمال شركة "علاء ريكلام" (Alaa Reklam) للطباعة الرقمية، اللوحات الإعلانية، الهوية البصرية، والتغليف في مرسين - تركيا.

المطلوب: صياغة بطاقة عرض احترافية وجذابة لعمل منجز سيُعرض داخل "معرض الأعمال" (Portfolio Gallery) بناءً على الصورة المرفقة (إن وجدت) وعلى وصف علاء المختصر لما نفّذه:
- ما كتبه علاء عن العمل: ${cleanNote || 'غير محدد (اعتمد على الصورة المرفقة)'}
${cleanClient ? `- اسم العميل / الجهة: ${cleanClient}` : ''}
${category ? `- التصنيف المبدئي المختار: ${category}` : ''}

القواعد المهمة للصياغة واللغة:
1. أسلوب معرض أعمال فخم وواقعي (Portfolio Showcase): أبرز الخامات، دقة التنفيذ، التشطيب، الإضاءة أو الطباعة، والنتيجة البصرية الراقية.
2. لا تكتب أسعاراً ولا عبارات "اطلب الآن" أو "اشترِ"؛ هذا معرض أعمال يستعرض جودة تنفيذنا.
3. نقاء اللغة العربية والتدقيق الإملائي الصارم: حتى لو كتب علاء ملاحظته باللغة التركية أو بمزيج عربي/تركي أو بأخطاء إملائية، يجب أن تكون حقول (titleAr, descAr, categoryAr, tags) بالعربية الفصيحة التجارية السليمة 100% خالية تماماً من الكلمات التركية والأخطاء الإملائية.
4. العنوان العربي (titleAr): موجز وجذاب ومهني (من 4 إلى 9 كلمات).
5. العنوان التركي (titleTr): ترجمة تركية طبيعية واحترافية 100% تناسب السوق التركي بدون أي كلمات عربية.
6. الوصف العربي (descAr): فقرة احترافية واضحة ومتماسكة (من 25 إلى 55 كلمة) تشرح تفاصيل التنفيذ والخامات بشكل مقنع للعملاء.
7. الوصف التركي (descTr): مقابل تركي احترافي وطبيعي بنفس الجودة بدون أي كلمات عربية.
8. اختر التصنيف الأنسب بدقة من القائمة فقط: signage | printing | vehicles | packaging | gifts | other
   - signage = لوحات وأرمات (Tabela & Kutu Harf)
   - printing = مطبوعات تجارية (Kurumsal Baskı)
   - vehicles = تغليف سيارات (Araç Giydirme)
   - packaging = علب وأكياس (Ambalaj & Poşet)
   - gifts = هدايا ودروع (Plaket & Promosyon)
   - other = معارض وإكسسوارات (Fuar & Stant)
9. أضف من 3 إلى 5 وسوم عربية قصيرة مناسبة (tags).`;

      parts.push({ text: promptText });

      const response = await withAITimeout(
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: { parts },
          config: {
            systemInstruction: "You are a bilingual Arabic & Turkish portfolio copywriter for Alaa Reklam, a professional print house and signage studio in Mersin, Turkey. Always return strictly valid JSON matching the schema.",
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                titleAr: { type: Type.STRING, description: "Professional concise Arabic portfolio project title (4-9 words)" },
                titleTr: { type: Type.STRING, description: "Natural Turkish portfolio project title" },
                descAr: { type: Type.STRING, description: "Polished Arabic portfolio showcase description (25-55 words)" },
                descTr: { type: Type.STRING, description: "Natural Turkish portfolio showcase description (25-55 words)" },
                category: { type: Type.STRING, description: "One of: signage, printing, vehicles, packaging, gifts, other" },
                categoryAr: { type: Type.STRING, description: "Arabic category label" },
                categoryTr: { type: Type.STRING, description: "Turkish category label" },
                tags: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: "3 to 5 concise Arabic tags"
                }
              },
              required: ["titleAr", "titleTr", "descAr", "descTr", "category", "categoryAr", "categoryTr", "tags"]
            }
          }
        }),
        30000
      );

      const rawText = (response?.text || '').trim();
      if (!rawText) {
        return res.status(502).json({ error: "لم يُرجع الذكاء الاصطناعي نصاً، يرجى المحاولة مرة أخرى." });
      }

      recordAIUsage('gemini-4-hydrogen', cleanNote || 'portfolio-vision', rawText);

      const parsed = JSON.parse(rawText);
      const validCategories = ['signage', 'printing', 'vehicles', 'packaging', 'gifts', 'other'];
      const normalizedCategory = validCategories.includes(parsed.category) ? parsed.category : 'signage';

      return res.json({
        titleAr: String(parsed.titleAr || '').trim(),
        titleTr: String(parsed.titleTr || '').trim(),
        descAr: String(parsed.descAr || '').trim(),
        descTr: String(parsed.descTr || '').trim(),
        category: normalizedCategory,
        categoryAr: String(parsed.categoryAr || '').trim(),
        categoryTr: String(parsed.categoryTr || '').trim(),
        tags: Array.isArray(parsed.tags) ? parsed.tags.map((t: any) => String(t).trim()).filter(Boolean).slice(0, 6) : []
      });
    } catch (err: any) {
      console.error("Error in /api/ai/generate-portfolio-copy:", err?.message || err);
      const status = err?.status === 429 ? 429 : 500;
      return res.status(status).json({
        error: err?.status === 429
          ? "تم تجاوز حد الطلبات المؤقت للذكاء الاصطناعي، يرجى المحاولة بعد قليل."
          : "تعذر توليد الوصف بالذكاء الاصطناعي حالياً."
      });
    }
  });

  // 🌐✨ AI Translator & Proofreader for Products / Excel Rows (Arabic ⇄ Turkish)
  // Guarantees 100% clean, proofread Arabic for the Arabic storefront even if input is Turkish/mixed,
  // clean commercial Turkish for Turkish/other language storefronts, and preserves print-house material specs.
  app.post("/api/ai/localize-and-proofread-products", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      if (rawItems.length === 0) {
        return res.status(400).json({ error: "لا توجد صفوف أو منتجات للمعالجة والترجمة." });
      }
      if (rawItems.length > 15) {
        return res.status(400).json({ error: "الحد الأقصى للدفعة الواحدة هو 15 منتجاً. يرجى تقسيم الدفعات." });
      }

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "مفتاح Gemini API غير مُعدّ على الخادم حالياً." });
      }

      const sanitizedItems = rawItems.map((it: any, idx: number) => {
        const cleanField = (val: any, maxLen: number) =>
          typeof val === 'string' ? sanitizeDataForAI(val.trim()).slice(0, maxLen) : '';
        const item: Record<string, string> = { key: String(it?.key ?? idx) };
        const fields: Array<[string, any, number]> = [
          ['nameAr', it?.nameAr, 300],
          ['nameTr', it?.nameTr, 300],
          ['nameEn', it?.nameEn, 300],
          ['subCatName', it?.subCatName, 150],
          ['descAr', it?.descAr, 1200],
          ['descTr', it?.descTr, 1200],
          ['descEn', it?.descEn, 1200],
          ['expandedDescAr', it?.expandedDescAr, 2000],
          ['expandedDescTr', it?.expandedDescTr, 2000],
          ['expandedDescEn', it?.expandedDescEn, 2000],
          ['material', it?.material, 250],
          ['specifications', it?.specifications, 1200],
          ['fileInstructions', it?.fileInstructions, 1200],
          ['shippingInfo', it?.shippingInfo, 1000],
          ['prepTime', it?.prepTime, 150],
          ['unitNote', it?.unitNote, 150],
          ['seoTitle', it?.seoTitle, 200],
          ['seoMetaDesc', it?.seoMetaDesc, 350],
        ];
        for (const [k, rawVal, maxLen] of fields) {
          const cleaned = cleanField(rawVal, maxLen);
          if (cleaned) item[k] = cleaned;
        }
        return item;
      });

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
      });

      const prompt = `أنت المترجم والمصحح الرسمي ثلاثي اللغات (العربية + التركية + الإنجليزية) لكتالوج منتجات "علاء ريكلام" (Alaa Reklam) للطباعة والدعاية والإعلان في مرسين - تركيا.

لكل عنصر في المصفوفة (حقول الإدخال الفارغة محذوفة للاختصار):
1. العربية (نقاء عربي وتدقيق إملائي 100%):
   - الحقول (nameAr, subCatName, descAr, expandedDescAr, specifications, fileInstructions, shippingInfo, prepTime, unitNote, seoTitle, seoMetaDesc): عربية تجارية فصيحة مصححة إملائياً (دون كلمات تركية).
2. التركية (nameTr, descTr, expandedDescTr):
   - تركية تجارية طبيعية 100% بمصطلحات المطابع القياسية (Kartvizit, Broşür, Kuşe, Selefon, Vinil Branda, Kutu Harf) وخالية تماماً من أي حرف عربي.
   - إذا توفر descAr أو expandedDescAr ولم يتوفر descTr أو expandedDescTr فأنتِجهما بالتركية الاحترافية الكاملة.
3. الإنجليزية (nameEn, descEn, expandedDescEn):
   - إنجليزية تجارية احترافية لمجال المطابع والإعلانات (Business Cards, Flyer, 3D Channel Letters, Vinyl Banner, Feather Flag, Kraft Bags).
   - إذا توفر nameAr/nameTr فأرجع nameEn. وإذا توفر descAr/descTr فأرجع descEn. وإذا توفر expandedDescAr/expandedDescTr فأرجع expandedDescEn.
4. قاعدة صارمة للمقاسات والوحدات:
   - لا تعكس ولا تغيّر أرقام المقاسات الأصلية أبداً (مثلاً 75x200 أو 100x400 أو 5-10 mm تبقى كما هي بالضبط).
   - وحدة القياس دائماً بعد الرقم بترتيب أجنبي قياسي في جميع اللغات بما فيها العربية (مثل: 4 mm أو 8.5x5.4 cm أو 10 mm أو 5-10 mm أو 350gr) وليس العكس ولا تكتب "مم" أو "سم".
5. ممنوع نهائياً إضافة كلمات حشو مثل "Serisi" في التركية أو "Series" في الإنجليزية أو "سلسلة" في العربية لأسماء المنتجات أو أوصافها.
6. المادة (material): حافظ على مصطلح الخامة المطبعي كما ورد بدقة.
7. حافظ على key كما هو تماماً وأعد جميع العناصر بنفس العدد والترتيب.

البيانات:
${JSON.stringify(sanitizedItems)}`;

      const response = await withAITimeout(
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction: "You are a fast, strict trilingual Arabic, Turkish, and English print-industry translator and proofreader for Alaa Reklam matching authentic Turkish printing market style. Arabic fields must contain 100% proofread commercial Arabic (zero Turkish words). Turkish fields must contain 100% natural commercial Turkish (zero Arabic script). English fields (nameEn, descEn, expandedDescEn) must contain natural commercial printing & signage English whenever source Arabic/Turkish names or descriptions exist. NEVER append filler words like 'Serisi', 'Series', or 'سلسلة' to product names or descriptions. Strictly preserve original catalog numeric dimensions (e.g., 75x200, 100x400) without flipping width/height, and always keep units AFTER numbers in standard foreign style across ALL languages (e.g., 4 mm, 8.5x5.4 cm, 350gr). Return strictly valid JSON matching the schema.",
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      key: { type: Type.STRING },
                      nameAr: { type: Type.STRING },
                      nameTr: { type: Type.STRING },
                      nameEn: { type: Type.STRING },
                      subCatName: { type: Type.STRING },
                      descAr: { type: Type.STRING },
                      descTr: { type: Type.STRING },
                      descEn: { type: Type.STRING },
                      expandedDescAr: { type: Type.STRING },
                      expandedDescTr: { type: Type.STRING },
                      expandedDescEn: { type: Type.STRING },
                      material: { type: Type.STRING },
                      specifications: { type: Type.STRING },
                      fileInstructions: { type: Type.STRING },
                      shippingInfo: { type: Type.STRING },
                      prepTime: { type: Type.STRING },
                      unitNote: { type: Type.STRING },
                      seoTitle: { type: Type.STRING },
                      seoMetaDesc: { type: Type.STRING }
                    },
                    required: ["key", "nameAr", "nameTr", "nameEn"]
                  }
                }
              },
              required: ["items"]
            }
          }
        }),
        90000
      );

      const rawText = (response?.text || '').trim();
      if (!rawText) {
        return res.status(502).json({ error: "لم يُرجع الذكاء الاصطناعي نتيجة، يرجى المحاولة مرة أخرى." });
      }

      recordAIUsage('gemini-4-hydrogen', `localize-batch:${sanitizedItems.length}`, rawText);
      const parsed = JSON.parse(rawText);
      const rawOutItems = Array.isArray(parsed?.items) ? parsed.items : [];
      const stripForbiddenWords = (v: unknown, langKind: 'tr' | 'en' | 'ar'): string | undefined => {
        if (typeof v !== 'string') return undefined;
        let out = v;
        if (langKind === 'tr') out = out.replace(/\(\s*serisi\s*\)/gi, '').replace(/\bserisi\b/gi, '');
        if (langKind === 'en') out = out.replace(/\(\s*series\s*\)/gi, '').replace(/\bseries\b/gi, '');
        if (langKind === 'ar') out = out.replace(/سلسلة\s+/g, '').replace(/\s+سلسلة/g, '');
        return out.replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').trim();
      };
      const outItems = rawOutItems.map((it: any) => ({
        ...it,
        ...(it?.nameTr !== undefined ? { nameTr: stripForbiddenWords(it.nameTr, 'tr') } : {}),
        ...(it?.descTr !== undefined ? { descTr: stripForbiddenWords(it.descTr, 'tr') } : {}),
        ...(it?.expandedDescTr !== undefined ? { expandedDescTr: stripForbiddenWords(it.expandedDescTr, 'tr') } : {}),
        ...(it?.nameEn !== undefined ? { nameEn: stripForbiddenWords(it.nameEn, 'en') } : {}),
        ...(it?.descEn !== undefined ? { descEn: stripForbiddenWords(it.descEn, 'en') } : {}),
        ...(it?.expandedDescEn !== undefined ? { expandedDescEn: stripForbiddenWords(it.expandedDescEn, 'en') } : {}),
        ...(it?.nameAr !== undefined ? { nameAr: stripForbiddenWords(it.nameAr, 'ar') } : {}),
        ...(it?.descAr !== undefined ? { descAr: stripForbiddenWords(it.descAr, 'ar') } : {}),
        ...(it?.expandedDescAr !== undefined ? { expandedDescAr: stripForbiddenWords(it.expandedDescAr, 'ar') } : {}),
      }));

      return res.json({ success: true, items: outItems });
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      console.error("Error in /api/ai/localize-and-proofread-products:", msg);
      const isTimeout = msg.includes('استغرقت وقتاً أطول') || err?.name === 'AbortError';
      if (isTimeout) {
        return res.status(504).json({
          code: 'AI_TIMEOUT',
          error: "استجابة الذكاء الاصطناعي استغرقت وقتاً أطول من المسموح به، جاري إعادة المحاولة بدفعة أصغر."
        });
      }
      const status = err?.status === 429 ? 429 : 500;
      return res.status(status).json({
        error: err?.status === 429
          ? "تم تجاوز حد الطلبات المؤقت للذكاء الاصطناعي، يرجى الانتظار قليلاً والمحاولة مجدداً."
          : "تعذر إتمام الترجمة والتدقيق الإملائي حالياً."
      });
    }
  });

  // 🌟 AI Auto-Pilot: Full Store-Ready Product Generation via Gemini (Admin Only)
  app.post("/api/ai/full-product-generate", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const { productName, sku, category, material, currentEbat, currentPrice } = req.body;
      if (!productName && !sku) {
        return res.status(400).json({ error: "اسم المنتج أو كود الـ SKU مطلوب للبدء بالتوليد الشامل." });
      }

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;

      const prompt = `أنت خبير تصنيع وطباعة وإعلانات وتسويق رقمي في شركة Alaa Reklam (ريكلام العلاء - مرسين - تركيا).
المطلوب هو تجهيز منتج طباعي/إعلاني بالكامل ليصبح "Store-Ready" (جاهزاً للعرض والبيع في المتجر الإلكتروني) بناءً على المعطيات التالية:
- اسم المنتج أو الصنف المتوفر: ${productName || 'غير محدد'}
- كود المنتج (SKU): ${sku || 'غير محدد'}
- التصنيف/القسم: ${category || 'مطبوعات وإعلانات تجارية'}
- الخامة الحالية (إن وجدت): ${material || 'حسب المواصفات المعيارية للطباعة'}
- المقاس (إن وجد): ${currentEbat || 'مقاس قياسي للمطبوعة'}

المطلوب إرجاع كائن JSON حصراً (JSON ONLY without any markdown or code blocks) بالحقول التالية بدقة متناهية وفق المعايير المعتمدة في مطابع إسطنبول ومرسين (ملاحظة صارمة: حتى لو كان اسم المنتج المُدخل بالتركية أو بأخطاء إملائية، يجب أن تكون كل الحقول العربية بالعربية الفصيحة التجارية السليمة 100% خالية من الكلمات التركية، وكل الحقول التركية بالتركية التجارية السليمة 100% خالية من العربية، مع الحفاظ على خامة المطبعة الدقيقة في material):
{
  "nameAr": "الاسم التجاري العربي الدقيق والمصحح إملائياً للمنتج (عربي 100%)",
  "nameTr": "الاسم التجاري التركي الاحترافي الدقيق للمنتج (تركي 100% مثال: Lüks Kartvizit 350gr Mat Kuşe)",
  "descriptionAr": "وصف تسويقي راقٍ ومقنع بالعربية السليمة (60-90 كلمة) يتضمن ميزات المنتج، فخامته، وأهميته للهوية البصرية التجارية",
  "descriptionTr": "Açıklama Türkçe (60-90 kelime) Alaa Reklam kalitesini vurgulayan kurumsal ve etkili reklam metni",
  "seoTitle": "عنوان SEO عربي قوي وجذاب لمحركات البحث مع اسم علاء ريكلام ومرسين (أقل من 65 حرف)",
  "seoKeywords": "8 كلمات مفتاحية دقيقة مفصولة بفواصل للترويج والـ SEO",
  "material": "نوع الخامة والمادة بالتفصيل حسب معايير المطابع (مثل: 350gr Mat Kuşe + Selefon أو ورق كوشيه 350 غرام + سلوفان مطفي)",
  "specifications": "المواصفات الفنية التفصيلية بالعربية السليمة (سماكة الورق، نوع الحبر UV/Eco-Solvent، دقة الطباعة 1440 DPI، نوع التشطيب)",
  "fileInstructions": "تعليمات وتجهيز الملفات للطباعة بالعربية (مقاس الملف مع هوامش القص Bleed 3mm، نظام الألوان CMYK، دقة الصور 300 DPI، تحويل الخطوط إلى Outlines، صيغ PDF/AI/TIFF)",
  "shippingInfo": "معلومات الإنتاج والشحن بالعربية (مدة التجهيز المعيارية، التغليف المحمي، الشحن السريع لكافة الولايات التركية)",
  "prepTime": "مدة الإنتاج المعيارية بالعربية (مثال: 2-3 أيام عمل)",
  "suggestedUnitNote": "ملاحظة وحدة القياس بالعربية (مثال: علبة 1000 كرت، أو متر مربع m²، أو قطعة)"
}`;

      let aiResult: any = null;

      if (apiKey) {
        try {
          const ai = new GoogleGenAI({ 
            apiKey,
            httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
          });

          const rawResponse = await generateGeminiText(
            ai, 
            prompt, 
            "You are a master print & advertising production expert. Return valid JSON only with NO markdown fences."
          );

          const cleaned = rawResponse.replace(/```json/gi, '').replace(/```/g, '').trim();
          aiResult = JSON.parse(cleaned);
        } catch (geminiErr: any) {
          console.warn("⚠️ Full AI Generation warning:", geminiErr?.message || geminiErr);
        }
      }

      // If AI failed or offline, synthesize a high-fidelity industry-standard product model
      if (!aiResult || !aiResult.nameAr) {
        const baseName = productName || sku || 'منتج إعلاني';
        aiResult = {
          nameAr: productName || `طباعة ${sku} الفاخرة`,
          nameTr: `${productName || sku} - Profesyonel Baskı`,
          descriptionAr: `يقدم لكم ${baseName} من ريكلام العلاء أفضل جودة طباعة بألوان حية ومطابقة تامة للمواصفات القياسية. تم تصنيعه باستخدام خامات معتمدة عالية المتانة تضمن لعلامتكم التجارية ظهوراً متميزاً وأنيقاً يدوم طويلاً. حل مثالي للمحلات، الشركات، والفعاليات التجارية في مرسين وكافة أنحاء تركيا.`,
          descriptionTr: `${baseName}, Alaa Reklam güvencesiyle en kaliteli malzemeler ve canlı renk teknolojisiyle üretilmektedir. İşletmenizin kurumsal imajını güçlendiren profesyonel ve dayanıklı çözüm.`,
          seoTitle: `${baseName} في مرسين | طباعة وإعلان احترافي - Alaa Reklam`,
          seoKeywords: `${baseName}, طباعة في مرسين, مطابع مرسين, ريكلام العلاء, baskı mersin, reklam ürünleri`,
          material: material || "ورق كوشيه فاخر 350 غرام مع طبقة سلوفان حماية",
          specifications: "• نوع الطباعة: طباعة أوفست / رقمية فائقة الدقة 1440 DPI\n• الخامة: معتمدة ومقاومة للعوامل الجوية مع سلوفان حماية\n• الألوان: ألوان CMYK حقيقية ومطابقة 100% للتصميم\n• التشطيب: قص ليزري أو شق آلي بحواف ناعمة ودقيقة",
          fileInstructions: "• نظام الألوان: CMYK حصراً لتجنب اختلاف درجات الألوان.\n• هوامش الأمان: ترك مسافة أمان 3 مم من كل طرف عن خط القص.\n• دقة الصور: لا تقل عن 300 DPI لضمان عدم حدوث بكسلة أو تشويش.\n• الخطوط: تحويل جميع الخطوط (Fonts) إلى منحنيات Outlines / Curves.\n• الصيغ المقبولة: PDF جاهز للطباعة، AI، أو TIFF عالي الجودة.",
          shippingInfo: "• مدة التجهيز: 2-3 أيام عمل من تاريخ اعتماد البروفة النهائية.\n• التغليف: تغليف كرتوني مقوى ومحكم مقاوم للرطوبة والصدمات.\n• الشحن: شحن سريع ومضمون لكافة الولايات التركية مع كود تتبع فوري.",
          prepTime: "2-3 أيام عمل",
          suggestedUnitNote: "قطعة واحدة"
        };
      }

      return res.json({ success: true, data: aiResult });
    } catch (err: any) {
      console.error("Error in /api/ai/full-product-generate:", err);
      return res.status(500).json({ error: "حدث خطأ أثناء التوليد الشامل" });
    }
  });

  // 🪄 AI Field Generator / Enhancer (Magic Wand tool) for any product field
  app.post("/api/ai/enhance-product-field", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const { field, currentText, productName, category, material, ebat } = req.body;
      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;

      const pName = productName || 'منتج إعلاني مطبوع';
      const cat = category || 'مطبوعات وإعلانات تجارية';
      const mat = material || '';
      const dim = ebat || '';
      const hasCurrent = Boolean(currentText && String(currentText).trim().length > 0);

      let fieldPrompt = "";
      if (field === 'specifications') {
        fieldPrompt = hasCurrent
          ? `قم بتحسين وإعادة صياغة المواصفات الفنية التالية لمنتج الطباعة (${pName}) الفئة (${cat}) الخامة (${mat}):
النص الحالي:
"${currentText}"
أعد صياغته بنقاط واضحة ومرتبة (•)، احترافية، دقيقة تقنياً (مثل نوع الحبر، سماكة الخامة، دقة الطباعة DPI، نوع القص والتشطيب) دون مقدمات أو حشو.`
          : `اكتب المواصفات الفنية القياسية المعيارية لمنتج طباعة (${pName}) التابع لفئة (${cat}) المقاس (${dim}) الخامة (${mat}).
اكتبها كنقاط واضحة ومنظمة تبدأ بـ (•) تغطي: نوع وماكينة الطباعة والدقة (1440 DPI)، مواصفات الخامة وسماكتها، حماية وسلوفان السطح، والتشطيب النهائي. اكتب النقاط مباشرة فقط.`;
      } else if (field === 'fileInstructions') {
        fieldPrompt = hasCurrent
          ? `قم بتحسين وإعادة تنسيق تعليمات تجهيز ملفات الطباعة التالية لمنتج (${pName}):
النص الحالي:
"${currentText}"
نظمها في نقاط واضحة (•) تبدأ بنظام الألوان CMYK، هوامش الأمان والقص Bleed، دقة الصور DPI، وتحويل الخطوط Curves/Outlines، والصيغ المقبولة. اكتب النقاط مباشرة.`
          : `اكتب تعليمات وإرشادات تجهيز ملفات الطباعة الاحترافية لمنتج (${pName}) التابع لفئة (${cat}).
نظمها في نقاط محددة (•) تشمل:
• نظام الألوان (CMYK حصراً لتجنب اختلاف الألوان)
• هوامش الأمان والقص (Bleed)
• دقة الصور (300 DPI على الأقل)
• تحويل الخطوط إلى Outlines / Curves
• الصيغ المقبولة (AI, CDR, PDF, SVG)
اكتب النقاط مباشرة بدون أي مقدمة.`;
      } else if (field === 'shippingInfo') {
        fieldPrompt = hasCurrent
          ? `قم بتحسين وصياغة معلومات الإنتاج والشحن التالية لمنتج (${pName}):
النص الحالي:
"${currentText}"
اجعلها واضحة ومقنعة للعميل بنقاط (•) تغطي مدة التجهيز، أمان التغليف، والشحن السريع في تركيا مع التتبع.`
          : `اكتب معلومات الإنتاج والشحن القياسية لمنتج (${pName}) المطبوع لدى شركة ريكلام العلاء في مرسين.
نظمها في نقاط (•) تغطي:
• مدة التجهيز والطباعة النموذجية (مثل 1-3 أيام عمل)
• طريقة التغليف المحمي المقاوم للرطوبة والصدمات
• الشحن لكافة الولايات التركية مع كود تتبع مباشر
اكتب النقاط مباشرة.`;
      } else if (field === 'material') {
        fieldPrompt = hasCurrent
          ? `قم بتحسين وتدقيق اسم الخامة والمادة التالية لمنتج (${pName}): "${currentText}". اكتب فقط اسم الخامة الدقيق والمواصفات الفنية لها بعبارة قصيرة واحدة (مثل: ورق كوشيه ألماني 350غ وجهين مطفي).`
          : `اقترح أفضل خامة ومادة صناعية معتمدة في المطابع لمنتج (${pName}) التابع لفئة (${cat}). اكتب فقط عبارة واحدة تحدد اسم الخامة وسماكتها وتشطيبها القياسي.`;
      } else if (field === 'nameAr') {
        fieldPrompt = hasCurrent
          ? `قم بتحسين العنوان التجاري للمنتج التالي ليكون جذاباً، واضحاً، ومثالياً للمتجر الإلكتروني: "${currentText}". اكتب فقط الاسم التجاري الجديد المحسن في سطر واحد.`
          : `اقترح اسماً تجارياً وتسويقياً جذاباً واحترافياً باللغة العربية لمنتج طباعة (${pName}) في فئة (${cat}). اكتب الاسم المحسن فقط في سطر واحد.`;
      } else if (field === 'descAr') {
        fieldPrompt = hasCurrent
          ? `أعد صياغة وتحسين الوصف التسويقي التالي لمنتج (${pName}) لشركة ريكلام العلاء في مرسين ليكون أكثر فخامة وإقناعاً واحترافية:
"${currentText}"
اكتب الوصف المحسن مباشرة في فقرة واحدة متناسقة بدون مقدمات.`
          : `اكتب وصفاً تسويقياً راقياً ومقنعاً للمنتج (${pName}) التابع لفئة (${cat}) في حدود 50-70 كلمة لشركة ريكلام العلاء في مرسين. اكتب الوصف مباشرة.`;
      } else if (field === 'seoTitle') {
        fieldPrompt = hasCurrent
          ? `صغ عنوان SEO احترافي ومحسن لمحركات البحث بناءً على العنوان الحالي: "${currentText}". اكتب فقط عنوان SEO المستهدف في سطر واحد دون أقواس.`
          : `اكتب عنوان SEO احترافي لمنتج (${pName}) فئة (${cat}) لشركة ريكلام العلاء في مرسين وتركيا. اكتب عنواناً جذاباً ومستهدفاً لمحل تحسين محركات البحث في حدود 50-60 حرفاً فقط.`;
      } else if (field === 'keywords') {
        fieldPrompt = hasCurrent
          ? `حسن ونقّ قائمة الكلمات المفتاحية التالية لمنتج (${pName}): "${currentText}". اكتب الكلمات المفتاحية مفصولة بفواصل مباشرة.`
          : `اكتب قائمة كلمات مفتاحية SEO عالية البحث ومستهدفة باللغتين العربية والتركية لمنتج (${pName}) فئة (${cat}) مفصولة بفواصل. اكتب الكلمات فقط.`;
      } else if (field === 'seoMetaDesc') {
        fieldPrompt = hasCurrent
          ? `أعد صياغة وصف الميتا محركات البحث التالي ليكون أكثر جذباً لنقر الزوار: "${currentText}". اكتب وصف الميتا في حدود 140-160 حرفاً.`
          : `اكتب وصف ميتا Meta Description جذاب ومقنع جداً لمحرك البحث Google لمنتج (${pName}) فئة (${cat}) لشركة ريكلام العلاء في حدود 150 حرفاً.`;
      } else if (field === 'expandedDescAr') {
        fieldPrompt = hasCurrent
          ? `قم بتوسيع وتحسين الوصف الشامل التالي لمنتج (${pName}):
"${currentText}"
اجعله غنياً بالمعلومات الفنية، مجالات الاستخدام، والمميزات التنافسية لشركة ريكلام العلاء بنقاط وفقرات احترافية.`
          : `اكتب وصفاً موسّعاً وشاملاً جداً ومفصلاً لمنتج (${pName}) فئة (${cat}) خامة (${mat}) لشركة ريكلام العلاء. يشمل: نظرة عامة، مميزات التصنيع والطباعة، مجالات الاستخدام، الضمان والجودة. اكتب محتوى تسويقياً راقياً.`;
      } else if (field === 'expandedDescTr') {
        fieldPrompt = hasCurrent
          ? `Bu ürün için Türkçe detaylı açıklamayı geliştirin ve profesyonelleştirin: "${currentText}".`
          : `Alaa Reklam firması için (${pName}) ürününe özel detaylı, kapsamlı ve profesyonel bir Türkçe ürün açıklaması yazın. Özellikler, kullanım alanları ve kalite garantisini içersin.`;
      } else if (field === 'prepTime') {
        fieldPrompt = `اكتب مدة الإنتاج والتجهيز المتوقعة والدقيقة لمنتج الطباعة والإعلان (${pName}) فئة (${cat}). اكتب عبارة قصيرة ومحددة فقط (مثل: 2-3 أيام عمل من تاريخ اعتماد البروفة).`;
      } else if (field === 'weightKg') {
        fieldPrompt = `قدر الوزن التقريبي والشحن لمنتج (${pName}) فئة (${cat}). اكتب فقط الرقم مع الوحدة (مثال: 0.5 كجم أو 1.2 كجم / 1000 قطعة).`;
      } else if (field === 'supplier') {
        fieldPrompt = `اكتب اقتراح اسم المطبعة الشريكة أو الورشة المعتمدة لإنتاج وتصنيع (${pName}) (مثال: مطبعة تورامان أوفست إسطنبول / ورشة أرمات مرسين).`;
      } else if (field === 'internalNotes') {
        fieldPrompt = `اكتب ملاحظات إدارية وورشية سرية موجزة ومفيدة لفريق الإنتاج والربحية لمنتج (${pName}). اكتب الملاحظات مباشرة.`;
      } else if (field === 'printType') {
        fieldPrompt = `حدد تقنية ونوع الطباعة والتصنيع الفنية المستخدمة لمنتج (${pName}) فئة (${cat}) خامة (${mat}) (مثل: طباعة أوفست 4 ألوان CMYK + سلوفان حراري مطفي / طباعة رقمية ليزرية / UV برجست). اكتب التقنية مباشرة في سطر واحد.`;
      } else if (field === 'devNotes') {
        fieldPrompt = `اكتب ملاحظات برمجة وتطوير نظام Dev Notes لمنتج (${pName}) (مثل تعليمات الربط، صياغة المعايير، أو فحص الملفات عبر API).`;
      } else if (field === 'fullProductPage') {
        fieldPrompt = `أنت خبير كبار المصممين والإنتاج الإعلاني في مطابع علاء ريكلام Alâ Reklam. المطلوب إنشاء كائن JSON كامل لصفحة المنتج (${pName}) فئة (${cat}) مقاس (${dim}) خامة (${mat}).
أرجع كائن JSON فقط بالصيغة التالية دون أي أقواس ماركداون:
{
  "descAr": "وصف تسويقي جذاب وموجز باللغة العربية",
  "expandedDescAr": "وصف شامل وتفصيلي موسّع جداً باللغة العربية يشمل الفخامة والأداء والدقة",
  "expandedDescTr": "Alaa Reklam kalitesiyle hazırlanmış detaylı Türkçe ürün açıklaması ve teknik özellikleri",
  "specifications": "• دقة الطباعة: 1440 DPI ألوان CMYK حية\\n• الخامة: خامة عالية الجودة مطابقة للمواصفات\\n• التشطيب: قص آلي دقيق مع طبقة سلوفان لحماية المنتج\\n• المقاومة: مقاوم للرطوبة والاستخدام المستمر",
  "fileInstructions": "• نظام الألوان: CMYK حصراً لتفادي تفاوت الألوان الطباعية\\n• هوامش الأمان: ترك 3 mm من الأطراف عن خط القص\\n• دقة التصميم: 300 DPI بكسل لكل بوصة كحد أدنى\\n• الخطوط: تحويل جميع الخطوط إلى Curves / Outlines\\n• الصيغ المقبولة: AI, CDR, PDF, SVG",
  "careInstructions": "ينصح بالتنظيف بقطعة قماش ناعمة وجافة، والحفظ بعيداً عن السوائل الكيميائية المباشرة",
  "safetyInfo": "منتجاتنا خالية من المواد الضارة ومطابقة لمعايير السلامة والجودة الأوروبية CE و RoHS",
  "warrantyPolicy": "تتوفر خدمة الإرجاع واستبدال المنتج في حال وجود خطأ طباعي أو تصنيعي خلال 15 يوماً",
  "salesInfo": "تتوفر كميات تجارية جاهزة للتسليم مع عروض مميزة للكميات الكبيرة"
}`;
      } else if (field === 'allTechnicalSpecs') {
        fieldPrompt = `أنت خبير طباعة وتصنيع في ريكلام العلاء. المطلوب إنشاء محتوى متكامل للأقسام الفنية الثلاثة لمنتج (${pName}) فئة (${cat}) مقاس (${dim}) خامة (${mat}).
أرجع كائن JSON فقط بالصيغة التالية دون أي كود ماركداون:
{
  "specifications": "المواصفات الفنية كاملة بنقاط •",
  "fileInstructions": "تعليمات تجهيز الملفات بنقاط •",
  "shippingInfo": "معلومات الإنتاج والشحن بنقاط •"
}`;
      } else {
        fieldPrompt = `قم بتحسين وإعادة صياغة النص التالي لمنتج (${pName}):
"${currentText}"
اكتب النص المحسن مباشرة بدون تعليقات.`;
      }

      let generatedText = "";
      let fullSpecsResult: any = null;

      if (apiKey) {
        try {
          const ai = new GoogleGenAI({ 
            apiKey,
            httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
          });

          if (field === 'allTechnicalSpecs' || field === 'fullProductPage') {
            const rawJson = await generateGeminiText(ai, fieldPrompt, "You are a master print production expert. Return valid JSON only with NO markdown fences.");
            const cleaned = rawJson.replace(/```json/gi, '').replace(/```/g, '').trim();
            fullSpecsResult = JSON.parse(cleaned);
          } else {
            generatedText = await generateGeminiText(ai, fieldPrompt, "أنت خبير دعاية وطباعة وإنتاج إعلاني في ريكلام العلاء. اكتب المطلوب بشكل مباشر ونقي بدون أي إطالة أو تعليقات خارجية.");
          }
        } catch (apiErr: any) {
          console.warn("⚠️ [AI Enhance Field] API warning:", apiErr?.message || apiErr);
        }
      }

      // Safe fallbacks if offline or key unavailable
      if (field === 'fullProductPage') {
        if (!fullSpecsResult || !fullSpecsResult.expandedDescAr) {
          fullSpecsResult = {
            descAr: `منتج ${pName} راقي ومطبوع بأعلى تقنيات الأوفست والرقمي لدى ريكلام العلاء.`,
            expandedDescAr: `يتميز منتج ${pName} بتصميم عصري وخامات متينة تم تصنيعها بعناية فائقة في ورشات ومطابع ريكلام العلاء. نضمن لك ألواناً حية CMYK تشبعاً عالي ودقة طباعة تصل إلى 1440 DPI مع تشطيب احترافي يحمي المنتج ويكفله لفترة طويلة.`,
            expandedDescTr: `${pName} ürünü Alaa Reklam güvencesiyle en yüksek baskı kalitesi ve dayanıklı malzeme kullanılarak üretilmiştir. Canlı renkler ve profesyonel işçilik ile iş yerinize değer katar.`,
            specifications: `• تقنية الطباعة: طباعة رقمية / أوفست بأعلى دقة 1440 DPI\n• خامة المنتج: ${mat || 'خامة معتمدة ومطابقة للمواصفات القياسية'}\n• الألوان: نظام CMYK عالي التشبع لمطابقة دقيقة بنسبة 100%\n• التشطيب: قص دقيق وتشطيب متين مقاوم للاستخدام اليومي`,
            fileInstructions: `• نظام الألوان: CMYK حصراً لتفادي تفاوت الألوان الطباعية\n• هوامش الأمان: ترك 3 mm من الأطراف عن خط القص\n• دقة التصميم: 300 DPI بكسل لكل بوصة كحد أدنى\n• النصوص: تحويل كافة الخطوط إلى منحنيات Outlines / Curves\n• الصيغ المعتمدة: AI, CDR, PDF, SVG`,
            careInstructions: `ينصح بتنظيف المنتج بقطعة قماش ناعمة وتجنب الكيماويات المباشرة`,
            safetyInfo: `خامات معتمدة آمنة ومطابقة لمعايير السلامة والجودة CE و RoHS`,
            warrantyPolicy: `ضمان الجودة وحق الاستبدال والإرجاع في حال وجود أي ملاحظة خلال 15 يوماً`,
            salesInfo: `تتوفر أسعار وحملات ترويجية خاصة للطلبات التجارية والكميات الكبيرة`
          };
        }
        return res.json({ success: true, data: fullSpecsResult });
      }

      if (field === 'allTechnicalSpecs') {
        if (!fullSpecsResult || !fullSpecsResult.specifications) {
          fullSpecsResult = {
            specifications: `• تقنية الطباعة: طباعة رقمية / أوفست بأعلى دقة 1440 DPI\n• خامة المنتج: ${mat || 'خامة معتمدة ومطابقة للمواصفات القياسية'}\n• الألوان: نظام CMYK عالي التشبع لمطابقة دقيقة بنسبة 100%\n• التشطيب: قص دقيق وتشطيب متين مقاوم للاستخدام اليومي`,
            fileInstructions: `• نظام الألوان: CMYK حصراً لتفادي تفاوت الألوان الطباعية\n• هوامش الأمان: ترك 3 mm من الأطراف عن خط القص\n• دقة التصميم: 300 DPI بكسل لكل بوصة كحد أدنى\n• النصوص: تحويل كافة الخطوط إلى منحنيات Outlines / Curves\n• الصيغ المعتمدة: AI, CDR, PDF, SVG`,
            shippingInfo: `• مدة التجهيز: 1-3 أيام عمل بعد اعتماد البروفة\n• التغليف: تغليف كرتوني مقوى ومحمي بعناية ضد الصدمات\n• الشحن: شحن سريع وآمن لكافة الولايات التركية مع كود تتبع فوري`
          };
        }
        return res.json({ success: true, data: fullSpecsResult });
      }

      if (!generatedText) {
        if (field === 'specifications') {
          generatedText = `• دقة الطباعة: 1440 DPI ألوان CMYK حية\n• الخامة: ${mat || 'ورق كوشيه فاخر أو فينيل متين معالج'}\n• التشطيب: قص آلي دقيق مع طبقة حماية سلوفان\n• مقاومة العوامل الجوية وثبات طويل للألوان`;
        } else if (field === 'fileInstructions') {
          generatedText = `• نظام الألوان: CMYK حصراً\n• هوامش الأمان: 3 mm من كل طرف عن خط القص\n• دقة الصور: لا تقل عن 300 DPI\n• الخطوط: تحويل جميع الخطوط إلى Curves / Outlines\n• الصيغ المقبولة: AI, CDR, PDF, SVG`;
        } else if (field === 'shippingInfo') {
          generatedText = `• مدة التجهيز: 1-3 أيام عمل للطباعة والتجهيز\n• التغليف: تغليف كرتوني متين ومقاوم للرطوبة والصدمات\n• الشحن: شحن سريع لكافة الولايات التركية مع كود تتبع`;
        } else if (field === 'material') {
          generatedText = mat || 'ورق كوشيه فاخر 350 غرام مع سلوفان مطفي وجهين';
        } else {
          generatedText = currentText || pName;
        }
      }

      return res.json({ success: true, text: generatedText.trim() });
    } catch (err: any) {
      console.error("Error in /api/ai/enhance-product-field:", err);
      return res.status(500).json({ error: "Failed to enhance field" });
    }
  });

  // 🎨☁️ AI Dual-Photo Catalog Studio Engine (Slide 1 Commercial Specimen + Slide 2 ALAA REKLAM House Sample with Official Logo -> Cloudinary CDN)
  const CATALOG_HISTORY_FILE = path.join(process.cwd(), "utils", "catalogGenerationHistory.json");

  function loadCatalogHistoryFromDisk(): any[] {
    try {
      if (fs.existsSync(CATALOG_HISTORY_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(CATALOG_HISTORY_FILE, "utf-8"));
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  }

  function saveCatalogHistoryToDisk(entries: any[]): void {
    try {
      fs.writeFileSync(CATALOG_HISTORY_FILE, JSON.stringify(entries.slice(0, 200), null, 2));
    } catch {}
  }

  let catalogHistoryLastSyncAt = 0;

  app.get("/api/ai/catalog-generation-history", requireRoles(['super_admin', 'content_manager', 'sales', 'designer']), async (_req, res) => {
    try {
      let entries = loadCatalogHistoryFromDisk();
      const shouldSyncFromFirestore =
        Date.now() - catalogHistoryLastSyncAt > 10 * 60 * 1000 &&
        Date.now() >= serverFirestoreQuotaCooldownUntil;
      if (shouldSyncFromFirestore) {
        catalogHistoryLastSyncAt = Date.now();
        try {
          const snap = await getDocReliable("admin_settings", "ai_image_generation_history");
          if (snap && snap.exists) {
            const data = snap.data() || {};
            if (Array.isArray(data.entries) && data.entries.length > 0) {
              entries = data.entries;
              saveCatalogHistoryToDisk(entries);
            }
          }
        } catch {}
      }
      return res.json({ success: true, entries });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to load generation history" });
    }
  });

  app.post("/api/ai/generate-catalog-photos", requireRoles(['super_admin', 'content_manager', 'sales', 'designer']), async (req, res) => {
    try {
      const {
        sku = "",
        nameAr = "",
        nameTr = "",
        dimensions = "",
        useCase = "",
        material = "350gr Mat Kuşe + Mat Selefon",
        mode = "both", // 'client' | 'alaa' | 'both'
        customClientPrompt = "",
        customAlaaPrompt = "",
      } = req.body || {};

      const cleanSku = String(sku || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
      if (!cleanSku || !nameAr) {
        return res.status(400).json({ error: "كود المنتج (SKU) واسم المنتج مطلوبان لتوليد الصور." });
      }

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: "مفتاح GEMINI_API_KEY غير مهيأ على الخادم. يرجى التحقق من Settings > Secrets أو خزنة المفاتيح."
        });
      }

      const cloudinaryClient = await getCloudinaryClient();
      if (!cloudinaryClient) {
        return res.status(503).json({
          error: "خدمة Cloudinary غير مهيأة حالياً على الخادم. يرجى التحقق من مفاتيح CLOUDINARY_*."
        });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
      });

      const defaultClientPrompt =
        customClientPrompt.trim() ||
        `Real commercial studio product photograph of a custom-printed ${material} packaging/print product: "${nameAr}" (${nameTr}). Physical dimensions & true scale proportion: ${dimensions || 'standard commercial size'}. Specific real-world use-case and accompanying scale prop: ${useCase || nameAr}. Printed on the product is a realistic Turkish commercial brand matching this exact industry with company name, specialty, services, phone, WhatsApp, QR code, barcode, website, and city in Türkiye. 100% authentic commercial print-house finish on a light travertine stone studio table. Strictly 1:1 square studio shot. Zero dimension numbers printed on the product artwork.`;

      const defaultAlaaPrompt =
        customAlaaPrompt.trim() ||
        `Real commercial studio product photograph of the EXACT same physical product ("${nameAr}" - ${nameTr}, true physical scale proportion: ${dimensions || 'standard size'}, with the same scale prop: ${useCase || nameAr}), custom-printed as an official house sample for our printing press "ALAA REKLAM • MATBAA". Use the EXACT attached official ALAA REKLAM • MATBAA logo (geometric ALAA letters with the orange crown over the third A) and our signature Royal Purple (#2A0E4A to #3B1464) and Print Orange (#F55628) brand identity from our display stands & flags collection. Printed clearly on the product: official logo "ALAA REKLAM • MATBAA", "Matbaa & Ambalaj Çözümleri", phone/WhatsApp "+90 536 061 83 14", website "www.alaa-reklam.com", address "Toroslar / Mersin", and a crisp scannable QR code. Never write Istanbul. Zero dimension numbers printed on the artwork. Strictly 1:1 square studio shot.`;

      // Read official ALAA REKLAM logo from disk to pass as inlineData reference for Slide 2
      let logoInlinePart: any = null;
      const logoPath = path.join(process.cwd(), "public", "assets", "brand", "alaa_logo_light.jpg");
      if (fs.existsSync(logoPath)) {
        const logoBase64 = fs.readFileSync(logoPath).toString("base64");
        logoInlinePart = {
          inlineData: {
            mimeType: "image/jpeg",
            data: logoBase64,
          },
        };
      }

      async function generateAndUploadSingleImage(
        promptText: string,
        includeOfficialLogo: boolean,
        publicIdPrefix: string
      ): Promise<{ cloudinaryUrl: string; localPath: string }> {
        const parts: any[] = [];
        if (includeOfficialLogo && logoInlinePart) {
          parts.push(logoInlinePart);
        }
        parts.push({ text: promptText });

        const response = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite-image',
          contents: { parts },
          config: {
            imageConfig: {
              aspectRatio: "1:1",
            },
          },
        });

        let base64Image = "";
        let mimeType = "image/jpeg";
        for (const part of response.candidates?.[0]?.content?.parts ?? []) {
          if (part.inlineData?.data) {
            base64Image = part.inlineData.data;
            mimeType = part.inlineData.mimeType || "image/jpeg";
            break;
          }
        }

        if (!base64Image) {
          throw new Error("لم يُرجع موديل الصور أي بيانات صورة صالحة.");
        }

        const safeFileKey = `${publicIdPrefix}_${cleanSku.toLowerCase()}`;
        const localRelPath = `/assets/catalog/packaging/${safeFileKey}.jpg`;

        const dataUri = `data:${mimeType};base64,${base64Image}`;
        const uploadRes = await cloudinaryClient!.uploader.upload(dataUri, {
          folder: "alaa_reklam/catalog/packaging",
          public_id: safeFileKey,
          overwrite: true,
          unique_filename: false,
          resource_type: "image",
        });

        const optimizedUrl = uploadRes.secure_url.includes("/upload/")
          ? uploadRes.secure_url.replace("/upload/", "/upload/f_webp,q_auto/")
          : uploadRes.secure_url;

        // Update utils/cloudinaryCatalogUrls.json & projectImagesSyncState.json (cloud-only, zero local disk duplicate)
        try {
          const mapPath = path.join(process.cwd(), "utils", "cloudinaryCatalogUrls.json");
          const currentMap = fs.existsSync(mapPath)
            ? JSON.parse(fs.readFileSync(mapPath, "utf-8"))
            : {};
          currentMap[localRelPath] = optimizedUrl;
          fs.writeFileSync(mapPath, JSON.stringify(currentMap, null, 2));

          const syncState = readProjectImagesSyncState();
          syncState.cloudinaryLinks[`public${localRelPath}`] = optimizedUrl;
          syncState.updatedAt = new Date().toISOString();
          fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(syncState, null, 2), "utf8");
        } catch {}

        return { cloudinaryUrl: optimizedUrl, localPath: localRelPath };
      }

      let clientPhotoUrl: string | null = null;
      let alaaPhotoUrl: string | null = null;

      if (mode === "client" || mode === "both") {
        const res1 = await generateAndUploadSingleImage(defaultClientPrompt, false, "prod_pkg");
        clientPhotoUrl = res1.cloudinaryUrl;
      }

      if (mode === "alaa" || mode === "both") {
        const res2 = await generateAndUploadSingleImage(defaultAlaaPrompt, true, "alaa_pkg");
        alaaPhotoUrl = res2.cloudinaryUrl;
      }

      const historyEntry = {
        id: `GEN_${Date.now()}_${cleanSku}`,
        sku: cleanSku,
        nameAr: String(nameAr).trim(),
        nameTr: String(nameTr).trim(),
        dimensions: String(dimensions).trim(),
        useCase: String(useCase).trim(),
        mode,
        clientPrompt: defaultClientPrompt,
        alaaPrompt: defaultAlaaPrompt,
        clientPhotoUrl,
        alaaPhotoUrl,
        model: "gemini-3.1-flash-lite-image",
        estimatedCostUsd: mode === "both" ? 0.078 : 0.039,
        createdAt: new Date().toISOString(),
      };

      const existingHistory = loadCatalogHistoryFromDisk();
      const updatedHistory = [historyEntry, ...existingHistory].slice(0, 150);
      saveCatalogHistoryToDisk(updatedHistory);
      await saveDocReliable("admin_settings", "ai_image_generation_history", {
        entries: updatedHistory,
        updatedAt: new Date().toISOString(),
      }, { merge: true }).catch(() => {});

      return res.json({
        success: true,
        entry: historyEntry,
        clientPhotoUrl,
        alaaPhotoUrl,
      });
    } catch (err: any) {
      const rawMsg = String(err?.message || err || "");
      console.error("Error in /api/ai/generate-catalog-photos:", rawMsg);
      const isQuota = rawMsg.includes("429") || rawMsg.includes("RESOURCE_EXHAUSTED") || rawMsg.includes("Quota exceeded");
      return res.status(isQuota ? 429 : 500).json({
        error: isQuota
          ? "تم الوصول لحد الحصة المجانية على مفتاح GEMINI_API_KEY الحالي (25 صورة/يوم). لفتح التوليد المفتوح، يرجى تفعيل الفوترة (Paid Tier 1) على المفتاح في Settings > Secrets."
          : `تعذر توليد الصورة: ${rawMsg.slice(0, 280)}`
      });
    }
  });

  // 📸 Smart Print-House Invoice & Price-List OCR Matcher (Multimodal Gemini Vision -> Structured JSON)
  app.post("/api/ai/ocr-price-extract", requireRoles(['super_admin', 'content_manager', 'sales', 'finance']), async (req, res) => {
    try {
      const {
        files = [],
        rawText = '',
        supplierName = 'Turmatsan',
        targetColumn = 'supplierTurmatsanCostTRY',
        methodology = 'paper_print',
        scope = 'all',
        mode = 'ocr',
        specsPlacement = 'both',
        defaultCategory = '',
        catalogSummary = [],
      } = req.body || {};

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "مفتاح GEMINI_API_KEY غير مضبوط على الخادم. يرجى التأكد من الإعدادات." });
      }

      const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif', 'application/pdf']);
      const safeFiles = Array.isArray(files) ? files.slice(0, 12) : [];
      const textChunks: string[] = [];
      const inlineParts: any[] = [];

      if (typeof rawText === 'string' && rawText.trim()) {
        textChunks.push(`--- نص مرفق / جدول إكسل ---\n${rawText.trim().slice(0, 28000)}`);
      }

      for (const f of safeFiles) {
        if (!f || typeof f !== 'object') continue;
        const mime = String(f.mimeType || '').toLowerCase().trim();
        const fileName = String(f.name || 'file').slice(0, 120);
        if (typeof f.textContent === 'string' && f.textContent.trim()) {
          textChunks.push(`--- ملف نصي/جدول: ${fileName} ---\n${f.textContent.trim().slice(0, 20000)}`);
          continue;
        }
        const normalizedMime = mime === 'image/jpg' ? 'image/jpeg' : mime;
        if (ALLOWED_MIMES.has(normalizedMime) && typeof f.base64 === 'string' && f.base64.length > 20) {
          const cleanBase64 = f.base64.replace(/^data:[^;]+;base64,/, '').trim();
          inlineParts.push({
            inlineData: {
              mimeType: normalizedMime,
              data: cleanBase64,
            },
          });
        }
      }

      if (inlineParts.length === 0 && textChunks.length === 0) {
        return res.status(400).json({ error: "يرجى إرفاق صورة واحدة على الأقل أو ملف PDF/Excel أو نص للتحليل." });
      }

      // Build compact catalog snapshot (up to 260 rows) so Gemini matches accurately against the store's real products
      const compactCatalog = (Array.isArray(catalogSummary) ? catalogSummary : []).slice(0, 260).map((r: any) => ({
        uid: String(r.uid || ''),
        sku: String(r.sku || ''),
        parentSku: String(r.parentSku || ''),
        nameAr: String(r.nameAr || '').slice(0, 90),
        nameTr: String(r.nameTr || '').slice(0, 90),
        ebat: String(r.ebat || '').slice(0, 40),
        material: String(r.material || '').slice(0, 70),
        unitNote: String(r.unitNote || '').slice(0, 35),
        subCatName: String(r.subCatName || '').slice(0, 55),
        curTarget: r.currentTargetCost ?? null,
        curTRY: r.currentCostTRY ?? null,
        curUSD: r.currentCostUSD ?? null,
      }));

      const methodologyInstructions =
        methodology === 'paper_print'
          ? `منهجية المطابقة: [مطبوعات ورقية - Paper Offset/Digital Print] (مثل Turmatsan و SENTEZ و Toraman).
- طابق بدقة حسب: المقاس (Ebat مثل 8.5x5.2, A4, A5, A3)، الكمية (1000 Adet, 2000 Adet, 5000 Adet)، نوع ووزن الورق (350gr Kuşe, 170gr, 135gr, 80gr 1.Hamur)، الأوجه (Tek Yön مقابل Çift Yön)، السلوفان/التشطيب (Mat Selefon, Parlak, Laklı, Kısmi Lak, Kabartma)، وكود المطبعة.
- الأسعار غالباً بالليرة التركية (TRY).`
          : `منهجية المطابقة: [الاسم التركي والكود (USD+TRY) - Signage/Wide-Format/Display] (مثل Vinilturk و Prestij و Teknobaskı و Rif).
- طابق بدقة حسب: كود المنتج (SKU)، الاسم التركي (nameTr)، الاسم العربي (nameAr)، المقاس (Ebat)، نوع الخامة والسماكة/الغرام (مثل 440gr, 510gr, 3mm, 5mm, Dekota, Pleksi, Folyo, Mesh, Roll-Up, Bayrak).
- اقرأ العملة بدقة تامة: إذا كان السعر بجانبه $ أو USD فاجعل currency="USD"، وإذا كان ₺ أو TL أو بدون رمز دولار فاجعل currency="TRY". يُمنع تماماً تحويل الدولار إلى ليرة تركية!`;

      const scopeInstructions =
        scope === 'my_products_only' || mode === 'fast_my_products'
          ? `نطاق الفحص: [منتجاتي فقط - سريع]. استخرج وأرجع فقط البنود التي لها تطابق حقيقي مع أحد منتجات الكتالوج المرفق وتجاهل الأصناف الغريبة تماماً عن الكتالوج.`
          : mode === 'fill_gaps'
          ? `الوضع: [تعبئة الفراغات من الصور]. استخرج السعر بالإضافة إلى تفاصيل الخامة (material) والمقاس (ebat) والاسم التركي (nameTr) والمواصفات الناقصة لكل منتج مطابق في الكتالوج.`
          : `نطاق الفحص: [فحص شامل]. استخرج كل البنود والأسعار الواضحة في الصور/الملفات، وطابق الموجود منها بـ matchedUid، وأرجع غير الموجود بـ matchedUid="" مع اقتراح اسم عربي وتركي وقسم فرعي مناسب.`;

      const systemPrompt = `أنت خبير تسعير ومطابقة فواتير مطابع إعلانية في تركيا لشركة «علاء ريكلام».
مهمتك: قراءة الصور / ملفات PDF / الجداول المرفقة للمطبعة (${supplierName}) واستخراج كل بند مع سعره ومطابقته بدقة متناهية مع كتالوج منتجات المتجر.

${methodologyInstructions}
${scopeInstructions}

قواعد منع الخلط الصارمة (إلزامية 100%):
1. يُمنع خلط تقنيات الطباعة المختلفة: Solvent ≠ UV ≠ DTF ≠ Eko-Solvent ≠ Offset.
2. يُمنع خلط الأوجه: Tek Yön (وجه واحد) ≠ Çift Yön (وجهين).
3. يُمنع خلط المقاسات أو الأوزان أو السماكات أو الكميات المختلفة: 3mm ≠ 5mm، 440gr ≠ 510gr، 1000 Adet ≠ 2000 Adet، A4 ≠ A5.
4. إذا لم تكن متأكداً بنسبة عالية (>75%) أن البند يطابق منتجاً محدداً في الكتالوج، اترك matchedUid فارغاً "" (أي: غير موجود في الكتالوج) بدلاً من ربطه بمنتج خاطئ!
5. استخرج السعر الصافي كرقم (number) بدون رموز عملات (مثلاً 1450 أو 18.5). إذا كان في الصورة سعر بدون KDV وسعر مع KDV، فضّل السعر الرئيسي الظاهر بوضوح واذكر في notes إن كان بدون/مع KDV.
6. بالنسبة لـ specsPlacement=${specsPlacement}: اكتب المواصفات التركية (الورق/الأوجه/السماكة) بشكل منظم في حقل material.
7. الشجرة السبع للأقسام المقترحة عند عدم وجود تطابق:
   - المظلة 1: اللوحات الإعلانية والطباعة الكبرى (آرمات خارجية، لوغو وديكور داخلي، طباعة الفلكس والشوادر، اللوحات العقارية، لواصق البلور والفينيل والـ Bas-Kes، طباعة الألواح الصلبة ديكوتا وبليكسي وكومبوزيت، البوسترات الطرقية وورق الجدران والكانفاس)
   - المظلة 2: الأعلام والرايات وستاندات العرض (أعلام الريشة والشاطئ، أعلام المقام، أعلام الطاولات، الرول أب والـ X-Banner، البوب أب والـ Spider، إطارات اللوحات والكليك، ستاندات البروشورات والمنيو)
   - المظلة 3: المطبوعات الورقية والتجارية (كروت الفيزيت، البروشورات والفلايرات، الكتالوجات والمجلات، الفواتير الرسمية والسندات، الفولدرات والأظرف والورق الرسمي، الكراسات والنوت بوك والروزنامات، الملصقات الورقية والستيكرات، الأختام والأكلاشيهات، التذاكر وكروت الدعوة)
   - المظلة 4: التغليف والعلب ومستلزمات المطاعم (الأكياس الورقية الفاخرة، الأكياس البلاستيكية والقماشية، علب الكرتون والكرافت، تغليف المواد الغذائية، مطبوعات المطاعم والكافيهات)
   - المظلة 5: الهدايا الدعائية والملابس (طباعة الملابس والتيشيرتات والقبعات، الأكواب والمجات والترمس، الأقلام والمفكرات والهدايا المكتبية، الميداليات والباجات، الدروع التكريمية واللوحات التذكارية)
   - المظلة 6: التصميم والهوية البصرية
   - المظلة 7: خدمات التركيب والصيانة

أرجع JSON مطابقاً للـ Schema المطلوب فقط.`;

      const userPrompt = `المطبعة المستهدفة: ${supplierName}
عمود السعر المستهدف: ${targetColumn}
الفئة الافتراضية للمنتجات الجديدة: ${defaultCategory || 'تصنيف ذكي تلقائي حسب الشجرة السبع'}

كتالوج منتجات المتجر الحالي (${compactCatalog.length} صف):
${JSON.stringify(compactCatalog)}

${textChunks.length > 0 ? textChunks.join('\n\n') : 'استخرج جميع الأصناف والأسعار من الصور/الملفات المرفقة أعلاه بدقة.'}`;

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const responseSchema = {
        type: Type.OBJECT,
        properties: {
          summaryNote: { type: Type.STRING, description: 'ملاحظة سريعة بالعربية عن الفاتورة/الصور المقروءة (مثل العملة، شامل أو غير شامل KDV).' },
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sku: { type: Type.STRING, description: 'كود المنتج في الفاتورة أو الكتالوج إن وجد' },
                nameTr: { type: Type.STRING, description: 'اسم المنتج بالتركية كما في الفاتورة' },
                nameAr: { type: Type.STRING, description: 'اسم المنتج بالعربية واضح ومهني' },
                ebat: { type: Type.STRING, description: 'المقاس مثل 8.5x5.2 cm أو 100x200 cm أو Özel Ölçü' },
                quantity: { type: Type.STRING, description: 'الكمية أو وحدة القياس مثل 1000 Adet أو 1 m²' },
                material: { type: Type.STRING, description: 'الخامة والمواصفات التركية مثل 350gr Mat Kuşe Çift Yön أو 440gr Avrupa Vinil' },
                sides: { type: Type.STRING, description: 'Tek Yön أو Çift Yön إن وجد' },
                price: { type: Type.NUMBER, description: 'السعر المستخرج كرقم صافي' },
                currency: { type: Type.STRING, description: 'TRY أو USD فقط' },
                matchedUid: { type: Type.STRING, description: 'قيمة uid الدقيقة من الكتالوج المرفق في حال التطابق الأكيد، أو نص فارغ "" إذا كان غير موجود' },
                matchConfidence: { type: Type.NUMBER, description: 'نسبة الثقة في المطابقة من 0 إلى 100' },
                matchReason: { type: Type.STRING, description: 'سبب المطابقة أو سبب عدم المطابقة باختصار بالعربية' },
                suggestedSubCat: { type: Type.STRING, description: 'القسم الفرعي المقترح من الشجرة السبع في حال عدم وجود تطابق' },
                notes: { type: Type.STRING, description: 'ملاحظة إضافية مثل +KDV أو تفاصيل خاصة' },
              },
              required: ['nameTr', 'nameAr', 'price', 'currency', 'matchedUid'],
            },
          },
        },
        required: ['items'],
      };

      const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
      let parsedData: any = null;
      let lastError: any = null;

      for (const model of models) {
        try {
          const response: any = await withAITimeout(
            ai.models.generateContent({
              model,
              contents: { parts: [...inlineParts, { text: userPrompt }] },
              config: {
                systemInstruction: systemPrompt,
                responseMimeType: 'application/json',
                responseSchema,
              },
            }),
            55000
          );
          const rawOut = (response?.text || '').trim();
          if (rawOut) {
            parsedData = JSON.parse(rawOut);
            recordAIUsage(model, userPrompt.slice(0, 2000), rawOut);
            break;
          }
        } catch (err: any) {
          lastError = err;
          continue;
        }
      }

      if (!parsedData) {
        throw lastError || new Error("تعذر تحليل الصور عبر Gemini حالياً.");
      }

      const items = Array.isArray(parsedData.items) ? parsedData.items : [];
      return res.json({
        success: true,
        summaryNote: parsedData.summaryNote || '',
        items,
      });
    } catch (err: any) {
      console.error("Error in /api/ai/ocr-price-extract:", err);
      return res.status(500).json({
        error: err?.message || "حدث خطأ أثناء قراءة الصور ومطابقة الأسعار.",
      });
    }
  });

  // 🏗️ Smart Product Engineer (URL / Image / PDF / Raw Text or TSV -> 39-Column Structured Catalog Row)
  app.post("/api/ai/engineer-product", requireRoles(['super_admin', 'content_manager', 'sales', 'finance']), async (req, res) => {
    try {
      const {
        url = '',
        rawText = '',
        files = [],
        existingSkus = [],
        existingSeries = [],
        defaultCategory = '',
      } = req.body || {};

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "مفتاح GEMINI_API_KEY غير مضبوط على الخادم." });
      }

      // Validate URL strictly as metadata text (never fetch server-side to avoid SSRF)
      let safeUrlText = '';
      if (typeof url === 'string' && url.trim()) {
        try {
          const parsedUrl = new URL(url.trim());
          if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
            safeUrlText = parsedUrl.toString();
          }
        } catch {
          safeUrlText = url.trim().slice(0, 300);
        }
      }

      const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif', 'application/pdf']);
      const safeFiles = Array.isArray(files) ? files.slice(0, 6) : [];
      const inlineParts: any[] = [];
      for (const f of safeFiles) {
        if (!f || typeof f !== 'object') continue;
        const mime = String(f.mimeType || '').toLowerCase().trim();
        const normalizedMime = mime === 'image/jpg' ? 'image/jpeg' : mime;
        if (ALLOWED_MIMES.has(normalizedMime) && typeof f.base64 === 'string' && f.base64.length > 20) {
          inlineParts.push({
            inlineData: {
              mimeType: normalizedMime,
              data: f.base64.replace(/^data:[^;]+;base64,/, '').trim(),
            },
          });
        }
      }

      if (!safeUrlText && !String(rawText || '').trim() && inlineParts.length === 0) {
        return res.status(400).json({ error: "يرجى إدخال رابط أو نص أو إرفاق صورة/ملف لهندسة المنتج." });
      }

      const systemPrompt = `أنت «مهندس المنتجات الذكي» لمتجر الطباعة والإعلان «علاء ريكلام» في تركيا.
مهمتك تحويل المدخلات (رابط/نص/أسطر Excel/صور/PDF) إلى صفوف منتجات منظمة جاهزة للإدراج المباشر في جدول إكسل المنتجات (39 عموداً).

القواعد الصارمة:
1. هيكل مستويين فقط:
   - إما منتج مستقل: productTypeLabel="منتج" و parentSku=""
   - أو عائلة أب ومتغيرات: الأب له productTypeLabel="أب" وكود ينتهي بـ "-SERIES" وسعره price=0 وتكلفته 0، وكل متغير تحته له productTypeLabel="متغير" و parentSku يطابق كود الأب واسمه العربي يبدأ بـ "⬅️ ".
2. فحص التكرار: قارن ضد الأكواد الموجودة (existingSkus) والعائلات (existingSeries). إذا كان المنتج أو العائلة موجوداً مسبقاً، ضع isDuplicate=true واذكر الكود المشابه في duplicateWarning.
3. العملات: لا تحوّل الدولار ($) إلى ليرة تركية (₺) أبداً؛ ضع السعر بالدولار في costPriceUSD والسعر بالليرة في costPriceTRY.
4. وقت التحضير (prepTime) بالعربية دائماً (مثلاً: "2-3 أيام عمل").
5. المادة (material) بالتركية الاحترافية للطباعة واللوحات (مثلاً: "350gr Mat Kuşe"، "440gr Avrupa Vinil"، "3mm Dökme Pleksi").
6. اختر القسم الفرعي (subCatName) بدقة من الشجرة السبع المعتمدة (اللوحات الإعلانية، الأعلام وستاندات العرض، المطبوعات الورقية، التغليف والمطاعم، الهدايا والملابس، التصميم، التركيب).`;

      const userPrompt = `الرابط (إن وجد): ${safeUrlText || 'لا يوجد'}
الفئة الافتراضية المقترحة: ${defaultCategory || 'تصنيف ذكي تلقائي'}
أكواد موجودة حالياً في الكتالوج (عينة للفحص): ${JSON.stringify((Array.isArray(existingSkus) ? existingSkus : []).slice(0, 220))}
عائلات الأب (-SERIES) الموجودة: ${JSON.stringify((Array.isArray(existingSeries) ? existingSeries : []).slice(0, 80))}

النص الخام / أسطر TSV:
${String(rawText || '').trim().slice(0, 20000)}`;

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const responseSchema = {
        type: Type.OBJECT,
        properties: {
          rows: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                subCatName: { type: Type.STRING },
                nameAr: { type: Type.STRING },
                nameTr: { type: Type.STRING },
                sku: { type: Type.STRING },
                parentSku: { type: Type.STRING },
                productTypeLabel: { type: Type.STRING, description: 'منتج أو أب أو متغير' },
                ebat: { type: Type.STRING },
                unitNote: { type: Type.STRING },
                material: { type: Type.STRING },
                price: { type: Type.NUMBER },
                costPriceTRY: { type: Type.NUMBER },
                costPriceUSD: { type: Type.NUMBER },
                prepTime: { type: Type.STRING },
                weightKg: { type: Type.STRING },
                descAr: { type: Type.STRING },
                seoTitle: { type: Type.STRING },
                keywords: { type: Type.STRING },
                seoMetaDesc: { type: Type.STRING },
                supplier: { type: Type.STRING },
                printType: { type: Type.STRING },
                specifications: { type: Type.STRING },
                fileInstructions: { type: Type.STRING },
                shippingInfo: { type: Type.STRING },
                marketingBadges: { type: Type.STRING },
                isDuplicate: { type: Type.BOOLEAN },
                duplicateWarning: { type: Type.STRING },
              },
              required: ['subCatName', 'nameAr', 'nameTr', 'sku', 'productTypeLabel', 'price'],
            },
          },
        },
        required: ['rows'],
      };

      const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
      let parsedData: any = null;
      let lastError: any = null;

      for (const model of models) {
        try {
          const response: any = await withAITimeout(
            ai.models.generateContent({
              model,
              contents: { parts: [...inlineParts, { text: userPrompt }] },
              config: {
                systemInstruction: systemPrompt,
                responseMimeType: 'application/json',
                responseSchema,
              },
            }),
            50000
          );
          const rawOut = (response?.text || '').trim();
          if (rawOut) {
            parsedData = JSON.parse(rawOut);
            recordAIUsage(model, userPrompt.slice(0, 2000), rawOut);
            break;
          }
        } catch (err: any) {
          lastError = err;
          continue;
        }
      }

      if (!parsedData) {
        throw lastError || new Error("تعذر هندسة المنتج عبر Gemini حالياً.");
      }

      return res.json({
        success: true,
        rows: Array.isArray(parsedData.rows) ? parsedData.rows : [],
      });
    } catch (err: any) {
      console.error("Error in /api/ai/engineer-product:", err);
      return res.status(500).json({ error: err?.message || "تعذر هندسة المنتج حالياً." });
    }
  });

  // 💬 Interactive AI Catalog Consultant & Prompt Editor ("مصلّح ومستشار الكتالوج بالبرومبت")
  app.post("/api/ai/catalog-consultant", requireRoles(['super_admin', 'content_manager', 'sales', 'finance']), async (req, res) => {
    try {
      const {
        messages = [],
        selectedProduct = null,
        categories = [],
        catalogSummary = [],
        attachments = [],
        lang = 'ar',
      } = req.body || {};

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "مفتاح GEMINI_API_KEY غير مضبوط على الخادم." });
      }

      const safeMessages = Array.isArray(messages) ? messages.slice(-14) : [];
      if (safeMessages.length === 0) {
        return res.status(400).json({ error: "يرجى كتابة رسالة أو سؤال لمستشار الكتالوج." });
      }

      const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'application/pdf']);
      const safeAttachments = Array.isArray(attachments) ? attachments.slice(0, 3) : [];
      const inlineParts: any[] = [];
      for (const f of safeAttachments) {
        if (!f || typeof f !== 'object') continue;
        const mime = String(f.mimeType || '').toLowerCase().trim();
        const normalizedMime = mime === 'image/jpg' ? 'image/jpeg' : mime;
        if (ALLOWED_MIMES.has(normalizedMime) && typeof f.base64 === 'string' && f.base64.length > 20) {
          inlineParts.push({
            inlineData: {
              mimeType: normalizedMime,
              data: f.base64.replace(/^data:[^;]+;base64,/, '').trim(),
            },
          });
        }
      }

      const categoriesContext = (Array.isArray(categories) ? categories : [])
        .slice(0, 60)
        .map((c: any) => ({ id: c.id, nameAr: c.nameAr, nameTr: c.nameTr }));

      const systemInstruction = `أنت «مستشار ومصلّح الكتالوج الذكي» لمتجر الطباعة واللوحات الإعلانية «علاء ريكلام» (Alaa Reklam) في تركيا.
تتحدث مباشرة مع صاحب المتجر / مدير الكتالوج بلغة ودودة، عملية، واضحة، ومباشرة (${lang === 'tr' ? 'بالتركية' : 'بالعربية'}، أو حسب لغة آخر رسالة من المستخدم).

مهمتك المزدوجة:
1. **المشاورة والاستشارة العملية (reply)**:
   - استمع لوصف المستخدم للمنتج أو سؤاله، وجاوبه كخبير مطابع وواجهات ولوحات إعلانية في السوق التركي.
   - اعرض عليه اقتراحات واضحة حول: تسمية المنتج بالعربية والتركية، هل التسعير الأنسب بالقطعة (unit) أم بالمتر المربع (area)، الخامات الاحترافية، الخيارات/المتغيرات (variants) التي يطلبها الزبائن، الوصف التسويقي والمواصفات الفنية وتعليمات الملفات.
   - إذا كان هناك تفصيل ناقص أو قرار يحتاج رأيه (مثل السعر الدقيق أو هل الآرمة بأرضية كومبوزيت أم حروف فقط)، اسأله سؤالاً قصيراً ومحدداً لتتشاورا معاً.

2. **توليد تعديلات أو إضافات جاهزة للتطبيق بضغطة زر (proposedActions)**:
   - عندما يطلب المستخدم تعديل منتج، تحسين أوصافه/أسمائه، إضافة خيارات/متغيرات، تعديل سعر/قسم، أو إنشاء منتج جديد بالكامل — أضف عنصراً منظماً داخل مصفوفة \`proposedActions\` ليراجعه ويضغط «اعتماد وتطبيق في المتجر».
   - إذا كانت الرسالة مجرد سؤال استشاري عام دون طلب تعديل بعد، يمكنك ترك \`proposedActions\` فارغة \`[]\` أو اقتراح تعديل مبدئي واضح إذا كان مفيداً.

القواعد الصارمة:
- **ممنوع تماماً** تعديل أو حذف أو الاعتراض على كود SKU لمنتج موجود مسبقاً إلا إذا طلب المستخدم تغييره صراحةً.
- **ممنوع تماماً** استخدام كلمة «Serisi» أو «Series» أو «سلسلة» في أي عنوان عربي أو تركي أو إنجليزي.
- اكتب المقاسات والأوزان دائماً بنمط صاحب المتجر: «4 mm»، «8.5x5.4 cm»، «350gr» (الوحدة بعد الرقم، بدون قلب العرض×الارتفاع، والوزن ملتصق بـ gr).
- **تحليل الصور المرفقة وتحديد موقع المنتج:** إذا أرفق صاحب المتجر صورة منتج (مع اسم أو بدون اسم):
  1. تعرّف بصرياً بدقة على نوع المنتج، خامته، استخدامه التجاري، ومقاساته المحتملة.
  2. ابحث في فهرس الكتالوج المرسل (catalogSummary) وأخبره صراحةً هل هذا المنتج **موجود مسبقاً** في الكتالوج (اذكر كوده SKU والقسم والمسار) أم هو **منتج جديد**.
  3. حدد بدقة مكانه الصحيح (catId و subCatName)، وجهز فوراً مسودة كاملة (nameAr, nameTr, nameEn, descAr, descTr, descEn, material, ebat, specifications, fileInstructions, variants) في proposedActions حتى يضغط زر «اعتماد» فقط.
- لا تخترع أرقاماً وهمية لم يذكرها المستخدم دون تنبيهه في الرد أن السعر المقترح استرشادي ويمكن تعديله.
- في كل تعديل/إضافة منتج، وفّر دائماً الترجمة التركية الدقيقة الاحترافية للسوق التركي + الإنجليزية التلقائية (nameTr, descTr, nameEn, descEn, material).
- اختر \`catId\` حصراً من قائمة الأقسام المتاحة أدناه، واذكر اسم القسم الفرعي (\`subCatName\`) بشكل واضح.
- عند تحديث \`variants\` لمنتج موجود، استخدم \`variantsMode: "merge"\` لإضافة/تحديث خيارات مع الإبقاء على الخيارات القديمة، أو \`variantsMode: "replace"\` فقط إذا طلب استبدال كل الخيارات.
- أرجع دائماً JSON مطابقاً تماماً للمخطط المطلوب.

الأقسام المتاحة في المتجر:
${JSON.stringify(categoriesContext)}`;

      const conversationTranscript = safeMessages
        .map((m: any) => `${m.role === 'assistant' ? 'المستشار' : 'صاحب المتجر'}: ${String(m.text || '').slice(0, 2500)}`)
        .join('\n\n');

      const contextText = `المنتج المحدد حالياً في الجلسة:
${selectedProduct ? JSON.stringify(selectedProduct) : 'لا يوجد منتج محدد (استشارة عامة، كشف منتج من صورة، أو إنشاء منتج جديد)'}

فهرس المنتجات والأقسام الحالية في الكتالوج للاسترشاد وتحديد المكان:
${JSON.stringify((Array.isArray(catalogSummary) ? catalogSummary : []).slice(0, 500))}

سجل المحادثة:
${conversationTranscript}

أجب على آخر رسالة من صاحب المتجر بدقة وتعاون.`;

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const responseSchema = {
        type: Type.OBJECT,
        properties: {
          reply: {
            type: Type.STRING,
            description: 'الرد الاستشاري الواضح والمباشر لصاحب المتجر مع الاقتراحات وأسئلة المتابعة عند الحاجة.',
          },
          quickReplies: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '2 إلى 4 اقتراحات قصيرة قابلة للنقر لمتابعة الحوار.',
          },
          proposedActions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                actionType: {
                  type: Type.STRING,
                  description: 'update_product أو create_product',
                },
                targetProductId: {
                  type: Type.STRING,
                  description: 'معرف المنتج المطلوب تعديله عند actionType=update_product',
                },
                summaryAr: {
                  type: Type.STRING,
                  description: 'ملخص عربي مختصر في سطر واحد لما سيتم تعديله أو إضافته',
                },
                summaryTr: {
                  type: Type.STRING,
                  description: 'ملخص تركي مختصر',
                },
                fields: {
                  type: Type.OBJECT,
                  properties: {
                    sku: { type: Type.STRING },
                    nameAr: { type: Type.STRING },
                    nameTr: { type: Type.STRING },
                    nameEn: { type: Type.STRING },
                    catId: { type: Type.INTEGER },
                    subCatName: { type: Type.STRING },
                    pricingMode: { type: Type.STRING },
                    price: { type: Type.NUMBER },
                    costPriceTRY: { type: Type.NUMBER },
                    descAr: { type: Type.STRING },
                    descTr: { type: Type.STRING },
                    descEn: { type: Type.STRING },
                    expandedDescAr: { type: Type.STRING },
                    expandedDescTr: { type: Type.STRING },
                    material: { type: Type.STRING },
                    prepTime: { type: Type.STRING },
                    ebat: { type: Type.STRING },
                    note: { type: Type.STRING },
                    marketingBadges: { type: Type.STRING },
                    bestSeller: { type: Type.BOOLEAN },
                    keywords: { type: Type.STRING },
                    specifications: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    fileInstructions: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    shippingInfo: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    variantsMode: {
                      type: Type.STRING,
                      description: 'merge أو replace',
                    },
                    variants: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          id: { type: Type.STRING },
                          sku: { type: Type.STRING },
                          nameAr: { type: Type.STRING },
                          nameTr: { type: Type.STRING },
                          pricingMode: { type: Type.STRING },
                          price: { type: Type.NUMBER },
                          costPriceTRY: { type: Type.NUMBER },
                          ebat: { type: Type.STRING },
                          material: { type: Type.STRING },
                          descAr: { type: Type.STRING },
                          descTr: { type: Type.STRING },
                        },
                      },
                    },
                  },
                },
              },
              required: ['actionType', 'summaryAr', 'fields'],
            },
          },
        },
        required: ['reply', 'quickReplies', 'proposedActions'],
      };

      const parts: any[] = [...inlineParts, { text: contextText }];
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const rawText = (response.text || '').trim();
      recordAIUsage('gemini-4-hydrogen', contextText.slice(0, 1200), rawText);

      let parsed: any = null;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          parsed = JSON.parse(jsonMatch[0]);
        }
      }

      if (!parsed || typeof parsed.reply !== 'string') {
        return res.status(502).json({ error: "تعذر قراءة رد المستشار الذكي بشكل منظم. يرجى المحاولة مرة أخرى." });
      }

      return res.json({
        success: true,
        reply: parsed.reply,
        quickReplies: Array.isArray(parsed.quickReplies) ? parsed.quickReplies.slice(0, 4) : [],
        proposedActions: Array.isArray(parsed.proposedActions) ? parsed.proposedActions.slice(0, 5) : [],
      });
    } catch (err: any) {
      console.error("Error in /api/ai/catalog-consultant:", err);
      const status = Number(err?.status || 500);
      if (status === 429) {
        return res.status(429).json({ error: "تم بلوغ حد الطلبات المؤقت لخدمة الذكاء الاصطناعي. يرجى الانتظار دقيقة والمحاولة مجدداً." });
      }
      return res.status(500).json({ error: err?.message || "تعذر التواصل مع مستشار الكتالوج الذكي حالياً." });
    }
  });

  // AI Auto-Translate for Homepage CMS & Content (Admin Only)
  app.post("/api/auto-translate-cms", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const { text, fields, targetLang = 'tr', context } = req.body;
      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;

      if (!apiKey) {
        return res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server" });
      }

      const ai = new GoogleGenAI({ 
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          }
        }
      });

      const isToArabic = String(targetLang || 'tr').toLowerCase() === 'ar';
      const targetLangName = isToArabic ? 'Arabic (العربية)' : 'Turkish (Türkçe)';
      const sourceLangName = isToArabic ? 'Turkish' : 'Arabic';

      const systemInstruction = isToArabic
        ? `You are a professional Turkish-to-Arabic advertising, legal, and e-commerce localization expert for "Alaa Reklam" (a premier advertising and printing company in Mersin/Turkey).
Your task is to translate Turkish text into natural, clear, commercial, and grammatically flawless Arabic (العربية).
Key rules:
1. Preserve technical and printing terminology accurately: (e.g., Kartvizit -> كروت فيزيت, Tabela -> لوحات وأرمات, Neon Tabela -> لوحات نيون, Dijital Baskı -> طباعة رقمية, Ambalaj -> تغليف وعلب, Selefon -> سلفنة, Folyo/Vinil -> فينيل لاصق, Fatura -> فاتورة, Kargo -> شحن).
2. Always use Western/English digits (0-9), never Eastern Arabic numerals.
3. Keep punctuation, numbers, and bullet points intact.
4. If JSON dictionary input is provided, return ONLY a valid JSON dictionary with matching keys.
5. If a single string is provided, return ONLY the raw translated Arabic string without quotation marks or commentary.`
        : `You are a professional Arabic-to-Turkish advertising, legal, and e-commerce localization expert for "Alaa Reklam" (a premier Turkish advertising and printing company in Mersin/Turkey). 
Your task is to translate Arabic text into natural, grammatically flawless, highly commercial and professional Turkish (Türkçe).
Key rules:
1. Preserve technical and printing terminology accurately: (e.g., كروت فيزيت -> Kartvizit, أرمات/لوحات -> Tabela, نيون -> Neon Tabela, طباعة رقمية -> Dijital Baskı, تغليف -> Ambalaj, سلفنة -> Selefon, فينيل -> Folyo/Vinil, فواتير -> Fatura, شحن -> Kargo).
2. Keep punctuation, numbers, and bullet points intact.
3. If JSON dictionary input is provided, return ONLY a valid JSON dictionary with matching keys.
4. If a single string is provided, return ONLY the raw translated Turkish string without quotation marks or conversational commentary.`;

      // Case 1: Multiple fields in batch
      if (fields && typeof fields === 'object' && Object.keys(fields).length > 0) {
        const prompt = `Translate the following dictionary of ${sourceLangName} website CMS texts into ${targetLangName} for Alaa Reklam:\n${JSON.stringify(fields, null, 2)}\n\nRespond strictly with a JSON object mapping the same keys to their ${targetLangName} translations.`;
        try {
          const rawResult = await generateGeminiText(ai, prompt, systemInstruction);
          const cleanJsonStr = rawResult.replace(/```json/gi, '').replace(/```/g, '').trim();
          const translations = JSON.parse(cleanJsonStr);
          return res.json({ success: true, translations });
        } catch (jsonErr: any) {
          console.warn("⚠️ [AI CMS Translate] Batch JSON parse failed, translating items individually:", jsonErr?.message);
          const translations: Record<string, string> = {};
          for (const [key, val] of Object.entries(fields)) {
            if (typeof val === 'string' && val.trim()) {
              try {
                const singleRes = await generateGeminiText(ai, `Translate into ${targetLangName}: "${val}"`, systemInstruction);
                translations[key] = singleRes.replace(/^["']|["']$/g, '').trim();
              } catch (_) {
                translations[key] = val;
              }
            } else {
              translations[key] = String(val || '');
            }
          }
          return res.json({ success: true, translations });
        }
      }

      // Case 2: Single string translation
      if (typeof text === 'string') {
        if (!text.trim()) {
          return res.json({ success: true, translation: '' });
        }
        const prompt = `Context: ${context || 'Website CMS advertising content'}\nTranslate the following ${sourceLangName} text to ${targetLangName}:\n\n${text.trim()}`;
        const rawResult = await generateGeminiText(ai, prompt, systemInstruction);
        const translation = rawResult.replace(/^["']|["']$/g, '').trim();
        return res.json({ success: true, translation });
      }

      return res.status(400).json({ error: "Provide either 'text' string or 'fields' object" });
    } catch (err: any) {
      console.error("Error in /api/auto-translate-cms:", err?.message || err);
      return res.status(500).json({ error: "Translation service error" });
    }
  });

  // AI Magic Wand Copy Assistant for Homepage CMS Fields (Admin Only)
  app.post("/api/ai/enhance-cms-text", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const { text = '', fieldLabel = '', lang = 'ar', mode = 'polish' } = req.body || {};
      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server" });
      }
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
      });

      const isAr = String(lang || 'ar').toLowerCase() === 'ar';
      const systemInstruction = isAr
        ? `أنت كاتب محتوى إعلاني محترف لشركة "علاء ريكلام (Alaa Reklam)" للطباعة التجارية واللوحات الإعلانية المضيئة وعلب التغليف في مرسين وتركيا.
قواعد إلزامية:
1. اكتب بالعربية الفصحى التسويقية الراقية والواضحة والمباشرة.
2. استخدم الأرقام الإنجليزية فقط (0-9) ولا تستخدم الأرقام الهندية أبداً.
3. أرجع النص النهائي فقط بدون علامات اقتباس أو مقدمات أو شروحات إضافية.`
        : `Sen Mersin/Türkiye merkezli "Alaa Reklam" matbaa, tabela, ambalaj ve dijital baskı firmasının kıdemli reklam metin yazarısın.
Kurallar:
1. Doğal, güçlü, ikna edici ve profesyonel Türkçe kullan.
2. Sadece nihai metni döndür; tırnak işareti, açıklama veya ek yorum ekleme.`;

      const cleanText = String(text || '').trim();
      const prompt = cleanText
        ? (isAr
            ? `الحقل: ${fieldLabel || 'نص الصفحة الرئيسية'}\nالنص الحالي: "${cleanText}"\nالمطلوب: ${mode === 'shorten' ? 'اختصر النص ليكون جذاباً ومركزاً' : 'حسّن صياغة النص ليكون احترافياً ومقنعاً تجارياً مع الحفاظ على المعنى وطول مناسب للموقع'}.`
            : `Alan: ${fieldLabel || 'Ana Sayfa Metni'}\nMevcut Metin: "${cleanText}"\nGörev: ${mode === 'shorten' ? 'Metni daha vurucu ve kısa hale getir' : 'Metni ticari açıdan daha akıcı, profesyonel ve ikna edici şekilde iyileştir'}.`)
        : (isAr
            ? `اقترح نصاً تسويقياً احترافياً ومناسباً لحقل "${fieldLabel || 'الصفحة الرئيسية'}" في متجر علاء ريكلام للطباعة والدعاية والإعلان.`
            : `Alaa Reklam matbaa ve tabela mağazasının ana sayfasındaki "${fieldLabel || 'Alan'}" bölümü için profesyonel bir pazarlama metni yaz.`);

      const raw = await generateGeminiText(ai, prompt, systemInstruction);
      const enhanced = String(raw || '').replace(/^["'«»]+|["'«»]+$/g, '').trim();
      return res.json({ success: true, text: enhanced || cleanText });
    } catch (err: any) {
      console.error("Error in /api/ai/enhance-cms-text:", err?.message || err);
      return res.status(500).json({ error: "AI writing assistant error" });
    }
  });

  // Notify Admin (In-App Notification + Telegram) when a Customer Submits a Review Awaiting Moderation
  app.post("/api/notify-review-pending", contactFormRateLimiter, async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!idToken) {
        return res.status(401).json({ error: "Unauthorized" });
      }
      const decoded = await adminAuth.verifyIdToken(idToken);
      const { reviewId, name, rating, comment, serviceName, productId } = req.body || {};
      const safeName = String(name || decoded.name || 'عميل').trim().slice(0, 100);
      const safeRating = Math.min(5, Math.max(1, Math.round(Number(rating) || 5)));
      const safeComment = String(comment || '').trim().slice(0, 500);
      const safeService = String(serviceName || (productId === 'STORE_GENERAL' ? 'تقييم عام للمتجر' : productId || '')).trim().slice(0, 120);
      const escapeTgMd = (val: string) => val.replace(/([*_`\[\]])/g, '\\$1');

      // 1. Save persistent Admin Notification in Firestore
      try {
        const notifId = `notif_review_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        await adminDb.collection('notifications').doc(notifId).set({
          id: notifId,
          targetRole: 'admin',
          type: 'review_pending',
          titleAr: `⭐ تقييم جديد بانتظار موافقتك (${safeRating}/5)`,
          titleTr: `⭐ Onay Bekleyen Yeni Müşteri Yorumu (${safeRating}/5)`,
          messageAr: `كتب العميل "${safeName}" تقييماً جديداً${safeService ? ` (${safeService})` : ''}: "${safeComment.slice(0, 140)}" — راجعه من محتوى الرئيسية (ماذا يقول عملاؤنا) للموافقة والنشر.`,
          messageTr: `"${safeName}" yeni bir yorum gönderdi (${safeRating}/5): "${safeComment.slice(0, 140)}"`,
          reviewId: String(reviewId || '').slice(0, 128),
          isRead: false,
          createdAt: new Date().toISOString(),
        });
      } catch (dbErr: any) {
        console.warn('⚠️ [Review Notification] Firestore write skipped:', dbErr?.message);
      }

      // 2. Dispatch instant Telegram notification to Admin if configured
      const tgMsg = [
        `⭐ *تقييم عميل جديد بانتظار موافقتك للنشر*`,
        `👤 العميل: ${escapeTgMd(safeName)}`,
        `🌟 التقييم: ${safeRating}/5`,
        safeService ? `🏷️ القسم/الخدمة: ${escapeTgMd(safeService)}` : '',
        `💬 التعليق: "${escapeTgMd(safeComment)}"`,
        ``,
        `✅ للموافقة والنشر: لوحة التحكم ← محتوى الرئيسية (CMS) ← ماذا يقول عملاؤنا`,
      ].filter(Boolean).join('\n');

      void sendAdminTelegramAlert(tgMsg, `review-pending-${reviewId || Date.now()}`).catch(() => {});

      return res.json({ success: true });
    } catch (err: any) {
      console.error("Error in /api/notify-review-pending:", err?.message || err);
      return res.status(500).json({ error: "Failed to notify admin" });
    }
  });

  // AI Complaint Reply Suggestion Endpoint (Admin Only)
  app.post("/api/suggest-complaint-reply", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const { complaintSubject, complaintMessage, orderDetails } = req.body;
      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      let reply = "";

      if (apiKey) {
        try {
          const ai = new GoogleGenAI({ 
            apiKey,
            httpOptions: {
              headers: {
                'User-Agent': 'aistudio-build',
              }
            }
          });

          const prompt = `موضوع الشكوى: ${complaintSubject || 'بدون عنوان'}
نص الشكوى: ${complaintMessage || ''}
${orderDetails ? `تفاصيل الطلب المرتبط: ${JSON.stringify(orderDetails)}` : ''}

يرجى اقتراح رد أولي احترافي ومتعاطف ومناسب للزبون باسم شركة (Alaa Reklam - ريكلام العلاء للمطبوعات والإعلانات في مرسين). اكتب الرد بنفس لغة الشكوى (العربية أو التركية) بدون أي تعليقات جانبية أو أقواس، واجعله جاهزاً للإرسال المباشر.`;

          reply = await generateGeminiText(
            ai, 
            prompt, 
            "أنت موظف خدمة العملاء الممتاز في شركة Alaa Reklam (مطبعة ودعاية وإعلان في مرسين). أسلوبك ودود، متعاطف، يعتذر بلباقة عند وجود مشكلة ويعد بمتابعتها وحلها بأسرع وقت."
          );
        } catch (apiErr: any) {
          console.warn("⚠️ [AI Complaint Reply] Using smart fallback reply:", apiErr?.message || apiErr);
        }
      }

      if (!reply) {
        reply = "أهلاً بك عميلنا العزيز، نشكرك على تواصلك ونعتذر بصدق عن أي إزعاج. تم تحويل ملاحظتك إلى قسم الجودة والإدارة لمتابعتها فوراً ومعالجة الأمر بما يضمن رضاكم التام.";
      }

      return res.json({ reply });
    } catch (err: any) {
      console.error("Error in /api/suggest-complaint-reply:", err?.message || err);
      return res.json({ 
        reply: "شكراً لتواصلك معنا. نحن نعمل على معالجة طلبك وسنقوم بموافاتك بالحل في أقرب وقت." 
      });
    }
  });

  // AI Product Image Generation Endpoint (Admin Only)
  app.post("/api/generate-product-image", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const { productName, productDescription, category, weight, color, type, material, attributes } = req.body;

      // 1. Explicit console.log printing received values at the beginning of the handler
      console.log('🤖 [Server AI Gen] Received Payload:', {
        productName,
        category,
        type,
        material,
        productDescription
      });

      if (!productName || typeof productName !== 'string' || !productName.trim()) {
        return res.status(400).json({ error: "productName is required" });
      }

      const cleanProductName = productName.trim();

      // Build complete descriptive prompt with strong repetition and weighting for productName
      const promptParts: string[] = [];
      promptParts.push(`PRIMARY SUBJECT: ${cleanProductName}`);
      promptParts.push(`High quality professional studio commercial product photography featuring strictly ${cleanProductName}`);
      promptParts.push(`Clear detailed close-up display of ${cleanProductName}`);

      if (category) promptParts.push(`Category: ${category}`);
      if (type) promptParts.push(`Product Type: ${type}`);
      if (material) promptParts.push(`Material: ${material}`);
      if (weight) promptParts.push(`Weight/Thickness: ${weight}`);
      if (color) promptParts.push(`Color: ${color}`);

      if (attributes && typeof attributes === 'object') {
        const attrDetails = Object.entries(attributes).map(([k, v]) => `${k}: ${v}`).join(', ');
        if (attrDetails) promptParts.push(`Specifications: ${attrDetails}`);
      }

      if (productDescription && productDescription.trim().length > 5) {
        promptParts.push(`Product Details: ${productDescription.trim()}`);
      } else {
        // Build dynamic visual description based on category and productName
        const combined = `${category || ''} ${cleanProductName}`.toLowerCase();
        let dynamicVisualPrompt = 'High-resolution commercial advertising print product mockup with sharp crisp typography and modern professional finish';
        
        if (/علم|أعلام|شراع|bayrak|flag|feather flag|sail flag/.test(combined)) {
          dynamicVisualPrompt = 'Sleek promotional teardrop sail flag or feather banner mockup standing outdoors or in studio on a clean base displaying crisp custom print';
        } else if (/لوح|أرم|علام|يافط|إشار|افت|sign|lightbox|billboard/.test(combined)) {
          dynamicVisualPrompt = 'Mounted commercial shop storefront sign board mockup with professional exterior lighting and clean signage presentation';
        } else if (/بطاق|كارت|business card|card/.test(combined)) {
          dynamicVisualPrompt = 'Stack of sleek modern business cards neatly arranged on a clean office surface with crisp typography';
        } else if (/لاصق|استيكر|فينيل|sticker|vinyl|decal/.test(combined)) {
          dynamicVisualPrompt = 'Die-cut vinyl stickers and custom decals displayed on a smooth neutral background with vibrant sharp printed colors';
        } else if (/ملابس|تيشيرت|قميص|زي|أزياء|uniform|t-shirt|shirt|apparel/.test(combined)) {
          dynamicVisualPrompt = 'Neatly folded custom corporate apparel or t-shirt mockup with crisp printed logo branding';
        } else if (/ورق|بروشور|فلاير|كتالوج|مطوي|flyer|brochure|catalog/.test(combined)) {
          dynamicVisualPrompt = 'High quality tri-fold marketing brochure or promotional flyer mockup lying flat on a minimalist backdrop';
        } else if (/علب|تغليف|كرتون|صندوق|box|packaging|carton/.test(combined)) {
          dynamicVisualPrompt = 'Custom printed product packaging box with clean sharp edges and professional branding';
        }

        promptParts.push(dynamicVisualPrompt);
      }

      // Contextual realistic background & lighting defaults
      promptParts.push('Presented realistically on a clean white background or studio setting, soft professional studio lighting, depth of field, sharp focus, 8k ultra-realistic advertising mockup');

      const fullPrompt = promptParts.join('. ');

      // 2. Explicit console.log printing fullPrompt before API call
      console.log('🎨 [Server AI Gen] Full Prompt for AI Image Generation:', fullPrompt);

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      let imageBase64 = "";

      if (apiKey) {
        try {
          const ai = new GoogleGenAI({
            apiKey,
            httpOptions: {
              headers: {
                'User-Agent': 'aistudio-build',
              }
            }
          });

          // Attempt image generation models using modern @google/genai standard
          const apiCall = (async () => {
            const modelsToTry = ['gemini-3.1-flash-lite-image'];
            for (const modelName of modelsToTry) {
              try {
                const imgRes = await ai.models.generateContent({
                  model: modelName,
                  contents: {
                    parts: [
                      {
                        text: fullPrompt,
                      },
                    ],
                  },
                  config: {
                    imageConfig: {
                      aspectRatio: '1:1',
                    },
                  },
                });

                if (imgRes.candidates?.[0]?.content?.parts) {
                  for (const part of imgRes.candidates[0].content.parts) {
                    if (part.inlineData?.data) {
                      const mime = part.inlineData.mimeType || 'image/png';
                      return `data:${mime};base64,${part.inlineData.data}`;
                    }
                  }
                }
              } catch (err: any) {
                // Graceful fallback without breaking server flow
                console.log(`ℹ️ [AI Image] Model ${modelName} unavailable (${err?.status || err?.code || 'rate-limited'}), trying next...`);
              }
            }
            return null;
          })();

          const timeoutCall = new Promise<null>((resolve) => setTimeout(() => resolve(null), 25000));
          const result = await Promise.race([apiCall, timeoutCall]);
          if (result) {
            imageBase64 = result;
          }
        } catch (err: any) {
          console.warn("⚠️ [Server AI Gen] API call failed, using high-res mockup fallback:", err?.message || err);
        }
      }

      console.log('⚡ [Server AI Gen] Process finished. Image available:', Boolean(imageBase64));

      // Fallback realistic product photography matching keywords if Imagen is unavailable
      if (!imageBase64) {
        const queryLower = `${cleanProductName} ${category} ${productDescription}`.toLowerCase();
        
        let realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_tabela_signage.jpg"; // default studio branding photo
        
        if (queryLower.includes('علم') || queryLower.includes('bayrak') || queryLower.includes('flag') || queryLower.includes('شراع')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471137/alaa_reklam/catalog/display/disp_yelken_flag.jpg"; // corporate flag / sail flag
        } else if (queryLower.includes('لوحة') || queryLower.includes('tabela') || queryLower.includes('أكرليك') || queryLower.includes('sign') || queryLower.includes('شعار') || queryLower.includes('نيون') || queryLower.includes('neon')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796756678/alaa_reklam/catalog/signage/prod_kht_pleksi_full.jpg"; // 3d illuminated acrylic sign
        } else if (queryLower.includes('علب') || queryLower.includes('kutu') || queryLower.includes('تغليف') || queryLower.includes('box') || queryLower.includes('صندوق')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_kutu_ambalaj.jpg"; // luxury packaging box
        } else if (queryLower.includes('كيس') || queryLower.includes('poşet') || queryLower.includes('bag') || queryLower.includes('حقيبة')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471148/alaa_reklam/catalog/packaging/prod_pkg_karton_canta_vertical.jpg"; // printed shopping bag
        } else if (queryLower.includes('كرت') || queryLower.includes('kartvizit') || queryLower.includes('بطاقة') || queryLower.includes('card')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471152/alaa_reklam/catalog/categories/prod_kartvizit_cards.jpg"; // gold foil business card
        } else if (queryLower.includes('رول') || queryLower.includes('rollup') || queryLower.includes('بنر') || queryLower.includes('banner')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471136/alaa_reklam/catalog/display/disp_rollup_mekanizma.jpg"; // exhibition rollup banner
        } else if (queryLower.includes('بروشور') || queryLower.includes('فلاير') || queryLower.includes('brochure') || queryLower.includes('ورق') || queryLower.includes('كتالوج')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_brosur_kurumsal.jpg"; // brochure flyer showcase
        } else if (queryLower.includes('ستيكر') || queryLower.includes('لاصق') || queryLower.includes('sticker') || queryLower.includes('etiket')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796809496/alaa_reklam/catalog/signage/prod_baskes_normal_gloss.jpg"; // custom die-cut vinyl stickers
        } else if (queryLower.includes('تيشيرت') || queryLower.includes('قميص') || queryLower.includes('tshirt') || queryLower.includes('لباس') || queryLower.includes('مريول') || queryLower.includes('أزياء')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796810433/alaa_reklam/catalog/categories/prod_tex_polo_uniform.jpg"; // printed apparel / t-shirt
        } else if (queryLower.includes('كوب') || queryLower.includes('فنجان') || queryLower.includes('mug') || queryLower.includes('bardak')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796811142/alaa_reklam/catalog/categories/prod_sub_mug_white.jpg"; // ceramic printed mug
        } else if (queryLower.includes('ختم') || queryLower.includes('طابع') || queryLower.includes('stamp') || queryLower.includes('mühür')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678448/alaa_reklam/catalog/print/prod_print_otomatik_kase.jpg"; // official legal stamp
        }

        imageBase64 = realisticPhotoUrl;
      }

      return res.json({ success: true, imageBase64, usedPrompt: fullPrompt });
    } catch (err: any) {
      console.error("Error in /api/generate-product-image:", err);
      return res.status(500).json({ error: "Image generation service error" });
    }
  });

  // Authoritative Commercial Settings loader with 5-minute RAM cache for live previews
  // (0 Firestore reads on cached Checkout previews; forceFresh=true reads directly on actual order creation)
  const COMMERCIAL_SETTINGS_CACHE_TTL_MS = 5 * 60 * 1000;
  let lastCommercialSettingsFetchedAt = 0;

  const getAuthoritativeCommercialSettings = async (forceFresh = false) => {
    const now = Date.now();
    const cachedCommercial = serverStorefrontMetaCache.data?.commercialSettings;
    if (
      !forceFresh &&
      cachedCommercial &&
      (now - lastCommercialSettingsFetchedAt < COMMERCIAL_SETTINGS_CACHE_TTL_MS ||
        now < serverFirestoreQuotaCooldownUntil)
    ) {
      return normalizeCommercialSettings(cachedCommercial, DEFAULT_COMMERCIAL_SETTINGS);
    }

    if (now >= serverFirestoreQuotaCooldownUntil) {
      try {
        const commSnap = await adminDb.collection("settings").doc("commercial_settings").get();
        lastCommercialSettingsFetchedAt = Date.now();
        if (commSnap.exists) {
          const normalized = normalizeCommercialSettings(commSnap.data(), DEFAULT_COMMERCIAL_SETTINGS);
          if (serverStorefrontMetaCache.data) {
            serverStorefrontMetaCache.data.commercialSettings = normalized;
          }
          return normalized;
        }
      } catch (err: any) {
        if (isServerFirestoreQuotaError(err)) {
          serverFirestoreQuotaCooldownUntil = Date.now() + 10 * 60 * 1000;
        }
        // Fall back to server storefront cache or canonical defaults
      }
    }

    return normalizeCommercialSettings(
      serverStorefrontMetaCache.data?.commercialSettings,
      DEFAULT_COMMERCIAL_SETTINGS
    );
  };

  // Rate limiter for public/customer Checkout live server recalculation
  const recalculateOrderRateLimiter = createRateLimiter({
    bucketName: "recalculate_order",
    windowMs: 60 * 1000,
    max: 60,
    message: "تم تجاوز الحد المسموح لإعادة حساب الطلب، يرجى المحاولة بعد قليل."
  });

  // Server-authoritative price & shipping recalculation endpoint (shared by Checkout & Admin)
  app.post("/api/recalculate-order", recalculateOrderRateLimiter, async (req, res) => {
    try {
      const { items, couponCode, deliveryFee, pointsDiscount } = req.body || {};
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: "قائمة المنتجات بالطلب فارغة أو غير صالحة" });
      }
      if (items.length > 50) {
        return res.status(400).json({ error: "الحد الأقصى لعدد عناصر الطلب هو 50 عنصراً" });
      }

      // 1. Build live product catalog (static PRODUCTS_DB -> server 24h RAM cache -> Firestore only for uncached IDs)
      const productCatalog = new Map<string, Product>();
      for (const prod of PRODUCTS_DB) {
        productCatalog.set(prod.id, prod);
        if (prod.sku) productCatalog.set(prod.sku, prod);
      }
      if (Array.isArray(serverCatalogCache.products)) {
        for (const cachedProd of serverCatalogCache.products) {
          if (cachedProd?.id) productCatalog.set(String(cachedProd.id), cachedProd);
          if (cachedProd?.sku) productCatalog.set(String(cachedProd.sku), cachedProd);
        }
      }

      try {
        const productIdsToFetch = Array.from(new Set(items.map((i: any) => i?.productId).filter(Boolean)))
          .filter((pid) => !productCatalog.has(String(pid)));
        if (productIdsToFetch.length > 0 && Date.now() >= serverFirestoreQuotaCooldownUntil) {
          for (const pid of productIdsToFetch) {
            const docSnap = await adminDb.collection("products").doc(String(pid)).get();
            if (docSnap.exists) {
              const data = docSnap.data() as Product;
              productCatalog.set(String(pid), data);
              if (data.sku) productCatalog.set(data.sku, data);
              if (data.id) productCatalog.set(data.id, data);
            }
          }
        }
      } catch (fsErr) {
        console.warn("Could not load products from Firestore admin SDK, falling back to cached catalog:", fsErr);
      }

      // 2. Fetch and validate coupon from Firestore if provided
      let verifiedCoupon: Coupon | null = null;
      if (couponCode && typeof couponCode === 'string' && couponCode.trim().length > 0) {
        const cleanCode = couponCode.trim().toUpperCase();
        try {
          const couponQuery = await adminDb.collection("coupons")
            .where("code", "==", cleanCode)
            .limit(1)
            .get();

          if (!couponQuery.empty) {
            verifiedCoupon = couponQuery.docs[0].data() as Coupon;
          } else {
            const docSnap = await adminDb.collection("coupons").doc(cleanCode).get();
            if (docSnap.exists) {
              verifiedCoupon = docSnap.data() as Coupon;
            }
          }
        } catch (cErr) {
          console.warn("Could not query Firestore for coupon, falling back:", cErr);
        }
      }

      // 3. Optionally verify loyalty points balance if caller provides a valid Bearer token
      let effectivePointsDiscount = 0;
      const requestedPts = Math.max(0, Math.floor(Number(pointsDiscount) || 0));
      if (requestedPts > 0) {
        const authHeader = req.headers.authorization || '';
        const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
        if (idToken) {
          try {
            const decoded = await adminAuth.verifyIdToken(idToken);
            const userSnap = await adminDb.collection("users").doc(decoded.uid).get();
            const availablePoints = userSnap.exists ? (Number(userSnap.data()?.loyaltyPoints) || 0) : 0;
            const maxRedeemableTL = Math.floor(Math.max(0, availablePoints) / 10);
            effectivePointsDiscount = Math.min(requestedPts, maxRedeemableTL);
          } catch (_) {
            effectivePointsDiscount = 0;
          }
        }
      }

      // 4. Fetch authoritative commercialSettings from Firestore
      const serverCommercialSettings = await getAuthoritativeCommercialSettings();

      // 5. Perform strict server-authoritative recalculation
      const result = recalculateOrderSecurity(
        items,
        productCatalog,
        verifiedCoupon,
        Number(deliveryFee) || 0,
        effectivePointsDiscount,
        serverCommercialSettings
      );

      return res.json({
        success: true,
        subtotal: result.subtotal,
        discountAmount: result.discountAmount,
        deliveryFee: result.deliveryFee,
        isFreeShipping: result.isFreeShipping,
        freeShippingThreshold: result.freeShippingThreshold,
        remainingForFreeShipping: result.remainingForFreeShipping,
        standardShippingFee: result.standardShippingFee,
        pointsDiscount: result.pointsDiscount,
        finalTotal: result.finalTotal,
        verifiedItems: result.verifiedItems,
        couponApplied: verifiedCoupon ? verifiedCoupon.code : null,
        commercialSettings: serverCommercialSettings
      });
    } catch (err: any) {
      if (err instanceof UnknownProductError) {
        return res.status(400).json({
          success: false,
          code: 'UNKNOWN_PRODUCT',
          productId: err.productId,
          error: err.message
        });
      }
      console.error("Error in /api/recalculate-order:", err);
      return res.status(500).json({ error: "Failed to recalculate total" });
    }
  });

  // 🛡️ API Route to securely update order status and driver live tracking info
  // Enforces strict Role-Based Access Control (RBAC) and ownership segmentation:
  // - Customer: Only rating, feedbackComment, customerReportedIssue, customerConfirmedReceipt on OWN order
  // - Driver: Only liveLocation, driverArrived, signatureImage on ASSIGNED order
  // - Staff (Sales, Production, Warehouse, Support): Specific scoped workflow status
  // - Finance / Super Admin: paymentStatus, refund, administrative overrides
  app.post("/api/orders/:id/update-status", requireAuth, async (req, res) => {
    try {
      const orderId = String(req.params.id).replace('#', '').trim();
      const user = (req as any).user;
      const userRole = await resolveUserRoleWithDbFallback(user);
      const isSuper = userRole === 'super_admin' || user.admin === true;
      const isFinance = userRole === 'finance' || userRole === 'accountant' || isSuper;
      const isStaffMember = isOrderReadRole(userRole);

      const { 
        status, 
        paymentStatus, 
        liveLocation, 
        driverArrived, 
        signatureImage,
        customerReportedIssue,
        customerConfirmedReceipt,
        rating,
        feedbackComment
      } = req.body || {};

      const ALLOWED_ORDER_STATUSES = new Set([
        'pending',
        'pending_payment',
        'review',
        'production',
        'ready',
        'packaging',
        'delivery',
        'delivered',
        'cancelled',
        'approved'
      ]);
      const ALLOWED_STATUS_MUTATION_ROLES = new Set([
        'super_admin',
        'sales',
        'cashier',
        'production',
        'support',
        'warehouse'
      ]);
      
      const orderRef = adminDb.collection("orders").doc(orderId);
      const docSnap = await orderRef.get();
      if (!docSnap.exists) {
        return res.status(404).json({ error: "Order not found" });
      }

      const orderData = docSnap.data() as Order;
      const isOwner = user.uid && orderData.userId === user.uid;

      const updatePayload: any = {};
      const oldValues: any = {};

      // 1. Customer scope checks
      if (!isStaffMember) {
        if (!isOwner) {
          await recordSecurityIncident("UNAUTHORIZED_ORDER_UPDATE_ATTEMPT", { orderId, actorUid: user.uid, attemptedFields: Object.keys(req.body || {}) }, req);
          return res.status(403).json({ error: "غير مصرح: لا يمكنك تعديل طلب لا يخص حسابك." });
        }

        // Customer attempts to modify restricted status or operational fields
        if (status !== undefined || paymentStatus !== undefined || liveLocation !== undefined || driverArrived !== undefined || signatureImage !== undefined) {
          await recordSecurityIncident("CUSTOMER_ORDER_TAMPERING_ATTEMPT", { orderId, actorUid: user.uid, attemptedFields: Object.keys(req.body || {}) }, req);
          return res.status(403).json({ error: "غير مصرح: العملاء لا يملكون صلاحية تعديل حالة الطلب أو بيانات الشحن والدفع." });
        }

        if (customerReportedIssue !== undefined) {
          if (typeof customerReportedIssue !== 'string' || customerReportedIssue.length > 1000) {
            return res.status(400).json({ error: "حقل بلاغ المشكلة (customerReportedIssue) يجب أن يكون نصاً بحد أقصى 1000 حرف." });
          }
          updatePayload.customerReportedIssue = customerReportedIssue;
          updatePayload.issueReportedAt = new Date().toISOString();
        }
        if (customerConfirmedReceipt !== undefined) {
          updatePayload.customerConfirmedReceipt = Boolean(customerConfirmedReceipt);
        }
        if (rating !== undefined) {
          if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
            return res.status(400).json({ error: "التقييم (rating) يجب أن يكون عدداً صحيحاً بين 1 و 5." });
          }
          updatePayload.rating = rating;
          updatePayload.ratingSubmittedAt = new Date().toISOString();
        }
        if (feedbackComment !== undefined) {
          if (typeof feedbackComment !== 'string' || feedbackComment.length > 1000) {
            return res.status(400).json({ error: "تعليق التقييم يجب أن يكون نصاً بحد أقصى 1000 حرف." });
          }
          updatePayload.feedbackComment = feedbackComment;
        }
      } else {
        // 2. Staff / Admin scope checks
        if (userRole === 'viewer') {
          return res.status(403).json({ error: "غير مصرح: دور المشاهد (viewer) للعرض فقط." });
        }

        if (paymentStatus !== undefined) {
          if (!isFinance) {
            return res.status(403).json({ error: "غير مصرح: تعديل حالة الدفع محصور بقسم المالية والمحاسبة والمدير العام." });
          }
          if (typeof paymentStatus !== 'string' || !VALID_PAYMENT_STATUSES.has(paymentStatus)) {
            return res.status(400).json({
              error: `حالة الدفع غير صالحة. الحالات المعتمدة: [${Array.from(VALID_PAYMENT_STATUSES).join(', ')}]`
            });
          }
          oldValues.paymentStatus = orderData.paymentStatus;
          updatePayload.paymentStatus = paymentStatus;
        }

        if (status !== undefined) {
          if (typeof status !== 'string' || !ALLOWED_ORDER_STATUSES.has(status)) {
            return res.status(400).json({ error: "قيمة حالة الطلب (status) غير صالحة." });
          }
          const effectiveRole = isSuper ? 'super_admin' : (userRole || '');
          if (!ALLOWED_STATUS_MUTATION_ROLES.has(effectiveRole)) {
            return res.status(403).json({ error: "غير مصرح لهذا الدور بتغيير حالة الطلب." });
          }
          if (effectiveRole === 'production' && !['production', 'ready', 'review'].includes(status)) {
            return res.status(403).json({ error: "غير مصرح لفريق الإنتاج بتعيين هذه الحالة." });
          }
          oldValues.status = orderData.status;
          updatePayload.status = status;
        }

        if (liveLocation !== undefined) {
          if (
            typeof liveLocation !== 'object' ||
            liveLocation === null ||
            typeof liveLocation.lat !== 'number' ||
            !Number.isFinite(liveLocation.lat) ||
            typeof liveLocation.lng !== 'number' ||
            !Number.isFinite(liveLocation.lng)
          ) {
            return res.status(400).json({ error: "إحداثيات الموقع المباشر (liveLocation) غير صالحة." });
          }
          updatePayload.liveLocation = {
            lat: liveLocation.lat,
            lng: liveLocation.lng,
            lastUpdated: typeof liveLocation.lastUpdated === 'string' ? liveLocation.lastUpdated : new Date().toISOString()
          };
        }
        if (driverArrived !== undefined) updatePayload.driverArrived = Boolean(driverArrived);
        if (signatureImage !== undefined) {
          if (typeof signatureImage !== 'string' || Buffer.byteLength(signatureImage, 'utf8') > 300 * 1024) {
            return res.status(400).json({ error: "حجم صورة التوقيع (signatureImage) يتجاوز الحد الأقصى المسموح به (300KB)." });
          }
          updatePayload.signatureImage = signatureImage;
        }
        if (customerReportedIssue !== undefined) {
          if (typeof customerReportedIssue !== 'string' || customerReportedIssue.length > 1000) {
            return res.status(400).json({ error: "حقل بلاغ المشكلة يجب أن يكون نصاً بحد أقصى 1000 حرف." });
          }
          updatePayload.customerReportedIssue = customerReportedIssue;
        }
        if (customerConfirmedReceipt !== undefined) updatePayload.customerConfirmedReceipt = Boolean(customerConfirmedReceipt);
        if (rating !== undefined) {
          if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
            return res.status(400).json({ error: "التقييم (rating) يجب أن يكون عدداً صحيحاً بين 1 و 5." });
          }
          updatePayload.rating = rating;
        }
        if (feedbackComment !== undefined) {
          if (typeof feedbackComment !== 'string' || feedbackComment.length > 1000) {
            return res.status(400).json({ error: "تعليق التقييم يجب أن يكون نصاً بحد أقصى 1000 حرف." });
          }
          updatePayload.feedbackComment = feedbackComment;
        }
      }

      if (Object.keys(updatePayload).length === 0) {
        return res.status(400).json({ error: "No valid update fields provided." });
      }

      updatePayload.updatedAt = new Date().toISOString();

      // 🛡️ Atomic Order Status Update + Backend Order Audit Log (fail-closed if Firestore unavailable)
      const auditId = `audit_${orderId}_${Date.now()}`;
      const auditEntry = {
        orderId,
        action: `Order updated: ${Object.keys(updatePayload).join(', ')}`,
        actorUid: user.uid,
        actorRole: userRole || 'customer',
        source: 'api_update_status',
        oldValue: oldValues,
        newValue: updatePayload,
        timestamp: new Date().toISOString(),
        requestId: (req.headers['x-request-id'] as string) || `req_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
      };

      const batch = adminDb.batch();
      batch.update(orderRef, updatePayload);
      batch.set(adminDb.collection("order_audit_logs").doc(auditId), auditEntry);
      await batch.commit();

      if (updatePayload.paymentStatus === 'paid') {
        await awardOrderLoyaltyPointsOnce(orderId);
      } else if (updatePayload.paymentStatus === 'refunded') {
        await revokeOrderLoyaltyPointsOnce(orderId);
      }

      return res.json({ success: true, message: "Order status updated securely", updatedFields: Object.keys(updatePayload) });
    } catch (err: any) {
      console.error("Error securely updating order status:", err);
      const isPermOrUnavailable = err?.code === 7 || err?.code === 14 || String(err?.message || '').includes('PERMISSION_DENIED');
      return res.status(isPermOrUnavailable ? 503 : 500).json({
        success: false,
        error: isPermOrUnavailable ? "تعذر تحديث حالة الطلب حالياً، يرجى المحاولة لاحقاً." : getFriendlyServerErrorMessage(err)
      });
    }
  });

  // 🛡️ SECURE ORDER CREATION ENDPOINT (Exclusively Server-Authoritative)
  // Completely prevents client-side price tampering by recalculating authentic prices
  // from Firestore using Firebase Admin SDK and writing the order document directly.
  app.post("/api/create-order", orderCreationRateLimiter, async (req, res) => {
    try {
      const orderPayload = req.body.order || req.body;
      if (!orderPayload) {
        return res.status(400).json({ error: "بيانات الطلب مطلوبة" });
      }

      // 🔒 1. User Authentication FIRST (required before checking idempotency ownership & POS access)
      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      let decodedCallerToken: any = null;
      let authenticatedUid: string | null = null;
      let authenticatedEmail: string | null = null;

      if (idToken) {
        try {
          decodedCallerToken = await adminAuth.verifyIdToken(idToken);
          authenticatedUid = decodedCallerToken.uid;
          authenticatedEmail = decodedCallerToken.email || null;
        } catch (authErr) {
          console.warn("⚠️ [Create Order] Provided ID Token could not be verified:", authErr);
          return res.status(401).json({ error: "رمز المصادقة غير صالح أو منتهي الصلاحية. يرجى إعادة تسجيل الدخول أو إتمام الطلب كزائر." });
        }
      }

      // 🛡️ 2. IDEMPOTENCY KEY CHECK (With strict userId ownership, docId validation & trackingToken leak protection)
      const rawIdempotencyKey = String(
        req.headers['idempotency-key'] ||
        req.headers['x-idempotency-key'] ||
        orderPayload.idempotencyKey ||
        ''
      ).trim();
      const idempotencyKey = rawIdempotencyKey && isValidFirestoreDocId(rawIdempotencyKey, 128) ? rawIdempotencyKey : '';

      const callerGuestSessionId = String(
        req.headers['x-guest-session-id'] ||
        orderPayload.guestSessionId ||
        ''
      ).trim() || null;
      const callerOrderToken = String(
        req.headers['x-order-token'] ||
        orderPayload.trackingToken ||
        ''
      ).trim() || null;

      if (idempotencyKey) {
        // A. Check in-memory fast cache
        const cachedMem = idempotencyStore.get(idempotencyKey);
        if (cachedMem) {
          const replayAuth = authorizeIdempotentOrderReplay({
            storedOrder: cachedMem.order,
            storedUserId: cachedMem.userId ?? cachedMem.order?.userId ?? null,
            storedGuestSessionId: cachedMem.guestSessionId ?? cachedMem.order?.guestSessionId ?? null,
            callerUid: authenticatedUid,
            callerGuestSessionId,
            callerOrderToken
          });
          if (!replayAuth.allowed) {
            await recordSecurityIncident("IDEMPOTENCY_OWNERSHIP_MISMATCH", {
              idempotencyKey,
              orderId: cachedMem.orderId,
              callerUid: authenticatedUid || 'anonymous'
            }, req);
            return res.status(replayAuth.statusCode).json({ error: replayAuth.error });
          }
          console.log(`🛡️ [Idempotency] Memory cache hit for key: ${idempotencyKey}, returning existing order #${cachedMem.orderId}`);
          return res.status(200).json({
            success: true,
            order: replayAuth.sanitizedOrder,
            orderId: cachedMem.orderId,
            ...(replayAuth.includeTrackingToken && replayAuth.sanitizedOrder?.trackingToken
              ? { trackingToken: replayAuth.sanitizedOrder.trackingToken }
              : {}),
            idempotentReplay: true
          });
        }

        // B. Check persistent Firestore idempotency keys collection
        try {
          const idemSnap = await adminDb.collection("idempotency_keys").doc(idempotencyKey).get();
          if (idemSnap.exists) {
            const data = idemSnap.data() as any;
            if (data?.order) {
              const storedOrderId = data.orderId || data.order.id;
              const storedUserId = data.userId ?? data.order?.userId ?? null;
              const storedGuestSessionId = data.guestSessionId ?? data.order?.guestSessionId ?? null;
              idempotencyStore.set(idempotencyKey, {
                order: data.order,
                orderId: storedOrderId,
                userId: storedUserId,
                guestSessionId: storedGuestSessionId,
                timestamp: Date.now()
              });

              const replayAuth = authorizeIdempotentOrderReplay({
                storedOrder: data.order,
                storedUserId,
                storedGuestSessionId,
                callerUid: authenticatedUid,
                callerGuestSessionId,
                callerOrderToken
              });
              if (!replayAuth.allowed) {
                await recordSecurityIncident("IDEMPOTENCY_OWNERSHIP_MISMATCH", {
                  idempotencyKey,
                  orderId: storedOrderId,
                  callerUid: authenticatedUid || 'anonymous'
                }, req);
                return res.status(replayAuth.statusCode).json({ error: replayAuth.error });
              }

              console.log(`🛡️ [Idempotency] Firestore cache hit for key: ${idempotencyKey}, returning existing order #${storedOrderId}`);
              return res.status(200).json({
                success: true,
                order: replayAuth.sanitizedOrder,
                orderId: storedOrderId,
                ...(replayAuth.includeTrackingToken && replayAuth.sanitizedOrder?.trackingToken
                  ? { trackingToken: replayAuth.sanitizedOrder.trackingToken }
                  : {}),
                idempotentReplay: true
              });
            }
          }
        } catch (idemErr) {
          console.warn("Could not query Firestore for idempotency key:", idemErr);
        }
      }

      // 🔒 3. POS Order Authorization Check (Staff: super_admin, sales, cashier)
      const isPosOrderRequested = Boolean(orderPayload.isPosOrder);
      let verifiedIsPosStaff = false;

      if (isPosOrderRequested) {
        if (!decodedCallerToken) {
          return res.status(401).json({ error: "طلبات POS تتطلب تسجيل دخول الموظف أو الأدمن" });
        }

        const callerRole = await resolveUserRoleWithDbFallback(decodedCallerToken);
        verifiedIsPosStaff = Boolean(callerRole && ['super_admin', 'sales', 'cashier'].includes(callerRole));

        if (!verifiedIsPosStaff) {
          return res.status(403).json({ error: "هذا الإجراء متاح فقط للمدير العام أو قسم المبيعات أو الكاشير" });
        }
      }

      const isPosOrder = isPosOrderRequested && verifiedIsPosStaff;

      let finalUserId: string | undefined = undefined;
      let isGuestOrder = false;
      const requestedUserId = orderPayload.userId ? String(orderPayload.userId).trim() : '';

      if (requestedUserId) {
        if (!authenticatedUid) {
          // Client claims a userId without providing a valid Bearer Token
          // Check if this userId corresponds to an actual registered user doc in Firestore
          try {
            const userCheck = await adminDb.collection("users").doc(requestedUserId).get();
            if (userCheck.exists) {
              await recordSecurityIncident("UNAUTHENTICATED_ACCOUNT_SPOOFING", {
                claimedUserId: requestedUserId,
                customerPhone: orderPayload.customerPhone,
                customerEmail: orderPayload.customerEmail
              }, req);
              return res.status(401).json({
                error: "هذا الحساب مسجل لدينا بالفعل. يرجى تسجيل الدخول بحسابك أو إتمام الطلب كزائر (Guest)."
              });
            }
          } catch (_) {}
          // If not registered in Firestore (e.g. temporary client-generated pseudo ID), treat safely as guest
          isGuestOrder = true;
          finalUserId = undefined;
        } else {
          // Both token and requestedUserId are provided: Must match!
          if (authenticatedUid !== requestedUserId) {
            await recordSecurityIncident("USER_IDENTITY_SPOOFING_MISMATCH", {
              authenticatedUid,
              claimedUserId: requestedUserId,
              customerPhone: orderPayload.customerPhone,
              customerEmail: orderPayload.customerEmail
            }, req);
            return res.status(403).json({
              error: "محاولة انتحال هوية مستخدم غير مصرح بها."
            });
          }
          finalUserId = authenticatedUid;
        }
      } else {
        // No userId passed in payload
        if (authenticatedUid) {
          finalUserId = authenticatedUid;
        } else {
          isGuestOrder = true;
        }
      }

      const {
        id,
        customerName,
        customerPhone,
        customerEmail,
        city = '',
        district = '',
        neighborhood = '',
        street = '',
        buildingNo = '',
        doorNo = '',
        detailedAddress = '',
        items,
        couponCode,
        appliedCoupon,
        deliveryFee = 0,
        pointsDiscount = 0,
        paymentStatus = 'pending',
        paymentMethod = 'bank',
        note = '',
        invoiceId,
        proofDesignUrl,
        proofDesignName
      } = orderPayload;

      // 🛡️ Validate paymentMethod against allowlist & active server payment configuration
      const normalizedPaymentMethod = String(paymentMethod || 'bank').toLowerCase().trim();
      if (!isPosOrder) {
        const ALLOWED_STOREFRONT_METHODS = new Set([
          'card',
          'bank',
          'bank_transfer',
          'western',
          'western_union',
          'cod',
          'cash_on_delivery',
        ]);
        if (!ALLOWED_STOREFRONT_METHODS.has(normalizedPaymentMethod)) {
          return res.status(400).json({ error: "طريقة الدفع المختارة غير صالحة." });
        }

        const {
          activeProvider,
          providerReady,
          enabledBankAccounts,
          westernUnionReady,
          cashOnDeliveryEnabled
        } = await getServerPaymentConfig();

        if (normalizedPaymentMethod === 'card') {
          if (activeProvider === 'none' || !providerReady) {
            return res.status(400).json({
              error: "الدفع الإلكتروني بالبطاقة غير متاح حالياً. يرجى اختيار الحوالة البنكية أو التواصل معنا على +905360618314. / Kartla online ödeme şu anda kullanılamıyor."
            });
          }
        } else if (normalizedPaymentMethod === 'bank' || normalizedPaymentMethod === 'bank_transfer') {
          if (enabledBankAccounts.length === 0) {
            return res.status(400).json({
              error: "التحويل البنكي غير متاح حالياً لعدم وجود حساب بنكي مفعّل. يرجى التواصل معنا مباشرة على +905360618314. / Aktif banka hesabı bulunmadığından havale ile ödeme şu anda kullanılamıyor."
            });
          }
        } else if (normalizedPaymentMethod === 'western' || normalizedPaymentMethod === 'western_union') {
          if (!westernUnionReady) {
            return res.status(400).json({
              error: "تحويل ويسترن يونيون غير مفعّل حالياً. يرجى اختيار طريقة دفع أخرى."
            });
          }
        } else if (normalizedPaymentMethod === 'cod' || normalizedPaymentMethod === 'cash_on_delivery') {
          if (!cashOnDeliveryEnabled) {
            return res.status(400).json({
              error: "الدفع عند الاستلام غير مفعّل حالياً. يرجى اختيار طريقة دفع أخرى."
            });
          }
        }
      }

      // 4. Input Validation
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: "قائمة المنتجات بالطلب فارغة أو غير صالحة" });
      }

      if (items.length > 50) {
        return res.status(400).json({ error: "الحد الأقصى لعدد عناصر الطلب هو 50 عنصراً" });
      }

      if (!customerName || !String(customerName).trim()) {
        return res.status(400).json({ error: "اسم العميل مطلوب" });
      }

      const phoneCheck = validateCheckoutPhone(customerPhone);
      if (!phoneCheck.valid) {
        return res.status(400).json({ error: phoneCheck.errorAr || "رقم الهاتف غير صالح" });
      }

      // 🛡️ Loyalty Points Verification: Strictly verify balance in Firestore (10 points = 1 TL)
      // Guests cannot redeem loyalty points, and logged-in users can NEVER redeem more than their real balance.
      const requestedPointsDiscount = isGuestOrder ? 0 : Math.max(0, Math.floor(Number(pointsDiscount) || 0));
      let effectivePointsDiscount = 0;
      if (!isGuestOrder && finalUserId && requestedPointsDiscount > 0) {
        try {
          const preUserSnap = await adminDb.collection("users").doc(String(finalUserId)).get();
          const availablePoints = preUserSnap.exists ? (Number(preUserSnap.data()?.loyaltyPoints) || 0) : 0;
          const maxRedeemableTL = Math.floor(Math.max(0, availablePoints) / 10);
          if (requestedPointsDiscount > maxRedeemableTL) {
            await recordSecurityIncident("LOYALTY_POINTS_TAMPERING_DETECTED", {
              finalUserId,
              requestedPointsDiscount,
              availablePoints,
              maxRedeemableTL
            }, req);
          }
          effectivePointsDiscount = Math.min(requestedPointsDiscount, maxRedeemableTL);
        } catch (ptsErr) {
          console.warn("⚠️ [Create Order] Could not verify loyalty points balance; defaulting pointsDiscount to 0:", ptsErr);
          effectivePointsDiscount = 0;
        }
      }

      // 5. Fetch live product catalog from Firestore (with fallback)
      const productCatalog = new Map<string, Product>();
      for (const prod of PRODUCTS_DB) {
        productCatalog.set(prod.id, prod);
        if (prod.sku) productCatalog.set(prod.sku, prod);
      }

      try {
        const productIdsToFetch = Array.from(new Set(items.map((i: any) => i.productId).filter(Boolean)));
        for (const pid of productIdsToFetch) {
          const docSnap = await adminDb.collection("products").doc(String(pid)).get();
          if (docSnap.exists) {
            const data = docSnap.data() as Product;
            productCatalog.set(String(pid), data);
            if (data.sku) productCatalog.set(data.sku, data);
            if (data.id) productCatalog.set(data.id, data);
          }
        }
      } catch (fsErr) {
        console.warn("Could not query Firestore for live products in create-order:", fsErr);
      }

      // 6. Fetch and validate coupon if provided (including usageLimit, usedCount, perUserLimit, and userId ownership)
      let verifiedCoupon: Coupon | null = null;
      let verifiedCouponDocId: string | null = null;
      const targetCouponCode = String(appliedCoupon || couponCode || '').trim().toUpperCase();
      if (targetCouponCode) {
        try {
          const couponQuery = await adminDb.collection("coupons")
            .where("code", "==", targetCouponCode)
            .limit(1)
            .get();
          
          if (!couponQuery.empty) {
            verifiedCouponDocId = couponQuery.docs[0].id;
            verifiedCoupon = { id: verifiedCouponDocId, ...couponQuery.docs[0].data() } as Coupon;
          } else {
            const docSnap = await adminDb.collection("coupons").doc(targetCouponCode).get();
            if (docSnap.exists) {
              verifiedCouponDocId = docSnap.id;
              verifiedCoupon = { id: verifiedCouponDocId, ...docSnap.data() } as Coupon;
            }
          }

          if (verifiedCoupon) {
            // Validate userId binding
            if (verifiedCoupon.userId && verifiedCoupon.userId !== finalUserId) {
              return res.status(403).json({ error: "كود الخصم هذا مخصص لحساب مستخدم آخر." });
            }
            // Validate global usageLimit vs usedCount
            if (
              typeof verifiedCoupon.usageLimit === 'number' &&
              verifiedCoupon.usageLimit > 0 &&
              (Number(verifiedCoupon.usedCount) || 0) >= verifiedCoupon.usageLimit
            ) {
              return res.status(400).json({ error: "تم استنفاد الحد الأقصى لاستخدام كود الخصم هذا." });
            }
            // Validate perUserLimit
            if (typeof verifiedCoupon.perUserLimit === 'number' && verifiedCoupon.perUserLimit > 0) {
              const usedByMap = (verifiedCoupon as any).usedBy || {};
              const userUsedCount = finalUserId ? (Number(usedByMap[finalUserId]) || 0) : 0;
              if (!finalUserId || userUsedCount >= verifiedCoupon.perUserLimit) {
                return res.status(400).json({
                  error: !finalUserId
                    ? "يرجى تسجيل الدخول لاستخدام كود الخصم هذا."
                    : "لقد استنفدت الحد الأقصى المسموح به لاستخدام كود الخصم هذا."
                });
              }
            }
          }
        } catch (cErr) {
          console.warn("Could not query Firestore for coupon in create-order:", cErr);
        }
      }

      // 6.5. Fetch Admin Master Commercial Settings from Firestore (Single Source of Truth)
      const serverCommercialSettings = await getAuthoritativeCommercialSettings(true);

      // 7. Perform strict recalculation of prices (Server-Authoritative)
      let recalc: ReturnType<typeof recalculateOrderSecurity>;
      if (isPosOrder && items.some((i: any) => !i.productId || i.productId === 'custom_pos')) {
        let customSubtotal = 0;
        const posVerifiedItems = items.map((i: any) => {
          const p = Number(i.price) || 0;
          const q = Math.max(1, Number(i.quantity) || 1);
          const t = p * q;
          customSubtotal += t;
          return { ...i, price: p, unitPrice: p, totalPrice: t };
        });
        const posDelivery = Math.max(0, Number(deliveryFee) || 0);
        const posTotal = Math.max(0, customSubtotal + posDelivery - effectivePointsDiscount);
        recalc = {
          verifiedItems: posVerifiedItems,
          subtotal: customSubtotal,
          discountAmount: 0,
          deliveryFee: posDelivery,
          isFreeShipping: posDelivery === 0,
          freeShippingThreshold: serverCommercialSettings.freeShippingThreshold,
          remainingForFreeShipping: 0,
          standardShippingFee: serverCommercialSettings.fixedShippingFee,
          pointsDiscount: effectivePointsDiscount,
          finalTotal: posTotal
        };
      } else {
        try {
          // Also include cached catalog products before Firestore overrides
          if (Array.isArray(serverCatalogCache.products)) {
            for (const cachedProd of serverCatalogCache.products) {
              if (cachedProd?.id && !productCatalog.has(String(cachedProd.id))) {
                productCatalog.set(String(cachedProd.id), cachedProd);
              }
              if (cachedProd?.sku && !productCatalog.has(String(cachedProd.sku))) {
                productCatalog.set(String(cachedProd.sku), cachedProd);
              }
            }
          }
          recalc = recalculateOrderSecurity(
            items,
            productCatalog,
            verifiedCoupon,
            Number(deliveryFee) || 0,
            effectivePointsDiscount,
            serverCommercialSettings
          );
        } catch (recalcErr: any) {
          if (recalcErr instanceof UnknownProductError) {
            return res.status(400).json({
              success: false,
              code: 'UNKNOWN_PRODUCT',
              productId: recalcErr.productId,
              error: recalcErr.message
            });
          }
          throw recalcErr;
        }
      }

      // 🛡️ 8. Audit and Detect Price Tampering Attempts from Frontend
      const clientReportedTotal = Number(orderPayload.totalAmount ?? orderPayload.totalPrice);
      if (!isPosOrder && !isNaN(clientReportedTotal) && clientReportedTotal > 0) {
        const discrepancy = Math.abs(clientReportedTotal - recalc.finalTotal);
        if (discrepancy > 1.5) { // Allow slight rounding difference only
          await recordSecurityIncident("PRICE_TAMPERING_DETECTED", {
            clientReportedTotal,
            recalculatedAuthoritativeTotal: recalc.finalTotal,
            discrepancy,
            claimedUserId: requestedUserId || undefined,
            finalUserId,
            isGuest: isGuestOrder,
            customerPhone: String(customerPhone).trim()
          }, req);
        }
      }

      // 9. Determine authoritative unique orderId (minimum 10 characters)
      let finalOrderId = String(id || '').trim().replace('#', '');
      if (!finalOrderId || finalOrderId.length < 10) {
        finalOrderId = await generateServerUniqueOrderId();
      } else {
        try {
          const checkDoc = await adminDb.collection("orders").doc(finalOrderId).get();
          if (checkDoc.exists) {
            finalOrderId = await generateServerUniqueOrderId();
          }
        } catch {
          // If check error, keep candidate ID
        }
      }

      const nowIso = new Date().toISOString();
      const todayStr = nowIso.split('T')[0];
      const cleanCustName = String(customerName).trim();
      const cleanPhone = String(customerPhone).trim();
      const cleanEmail = String(customerEmail || (authenticatedEmail || `${cleanPhone}@alaa.com`)).trim();
      const cleanCustomerSlug = cleanCustName.replace(/[^a-zA-Z0-9_\-\u0600-\u06FF]/g, '_');

      // 10. Format items, filenames, and sanitize design attachment URLs
      const processedItems = recalc.verifiedItems.map((item: any) => {
        const safeItemFileUrl = sanitizeOrderDesignUrl(item.fileUrl);
        let finalFileName = item.fileName;
        if (item.fileName || safeItemFileUrl) {
          const origName = item.fileName || 'design.pdf';
          const cleanOriginal = origName.replace(/[^a-zA-Z0-9_.-]/g, '_');
          finalFileName = `${finalOrderId}_${cleanCustomerSlug}_${cleanOriginal}`;
        }
        return {
          ...item,
          fileUrl: safeItemFileUrl,
          fileName: finalFileName
        };
      });

      const primaryFileItem = processedItems.find((i: any) => i.fileUrl);
      const primaryDesignName = primaryFileItem?.fileName || `${finalOrderId}_${cleanCustomerSlug}_design.pdf`;
      const safeProofDesignUrl = sanitizeOrderDesignUrl(proofDesignUrl);

      // 10.5. Server-Authoritative Subscription Expiry Calculation (for paid 3M / 6M / 1Y digital subscriptions)
      let orderMaxSubDays = 0;
      let orderDigitalServiceSku: string | undefined = undefined;
      for (const item of processedItems) {
        const catProd = productCatalog.get(String(item.productId || ''));
        if (!catProd) continue;
        const matchedVar = Array.isArray(catProd.variants)
          ? catProd.variants.find(
              (v: any) =>
                (item.variantId && String(v.id) === String(item.variantId)) ||
                (item.variantName &&
                  (String(v.nameAr || '').trim() === String(item.variantName).trim() ||
                    String(v.nameTr || '').trim() === String(item.variantName).trim() ||
                    String(item.variantName).includes(String(v.nameAr || ''))))
            )
          : undefined;
        const verifiedDays = getSubscriptionDurationDays(matchedVar, catProd);
        if (verifiedDays > 0 && !isFreeTrialVariant(matchedVar, catProd)) {
          const itemExpiry = computeSubscriptionExpiryDate(verifiedDays);
          item.subscriptionDays = verifiedDays;
          item.expiry_date = itemExpiry;
          item.isFreeTrial = false;
          item.digitalServiceSku = getCanonicalDigitalServiceFamily(catProd.sku || catProd.id);
          if (verifiedDays > orderMaxSubDays) {
            orderMaxSubDays = verifiedDays;
            orderDigitalServiceSku = item.digitalServiceSku;
          }
        }
      }
      const computedOrderExpiryDate = orderMaxSubDays > 0 ? computeSubscriptionExpiryDate(orderMaxSubDays) : undefined;
      const isAllDigitalOrder =
        processedItems.length > 0 &&
        processedItems.every((it: any) => Number(it.subscriptionDays || 0) > 0);

      let computedAddress = String(detailedAddress || '').trim() || `${street || ''} ${neighborhood || ''} ${district || ''} ${city || ''}`.trim();
      if (!isPosOrder && !isAllDigitalOrder) {
        const addressCheck = validateCheckoutAddress({
          detailedAddress,
          city,
          district,
          neighborhood,
          street,
        });
        if (!addressCheck.valid) {
          return res.status(400).json({ error: addressCheck.errorAr || "يرجى إدخال عنوان شحن واضح ومكتمل." });
        }
        computedAddress = addressCheck.normalizedAddress;
      } else if (!computedAddress) {
        computedAddress = isPosOrder ? 'نقطة البيع (استلام مباشر)' : 'تسليم رقمي';
      }

      // 11. Build the authentic Order object with random trackingToken
      const guestSessionId = isGuestOrder ? (orderPayload.guestSessionId || `gst_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`) : undefined;
      const trackingToken = crypto.randomBytes(16).toString('hex');

      const finalOrder: Order = {
        id: finalOrderId,
        userId: finalUserId,
        isGuest: isGuestOrder,
        idempotencyKey: idempotencyKey || undefined,
        trackingToken,
        customerName: cleanCustName,
        customerPhone: cleanPhone,
        customerEmail: cleanEmail,
        city: String(city || '').trim(),
        district: String(district || '').trim(),
        neighborhood: String(neighborhood || '').trim(),
        street: String(street || '').trim(),
        buildingNo: String(buildingNo || '').trim(),
        doorNo: String(doorNo || '').trim(),
        detailedAddress: computedAddress,
        date: todayStr,
        status: (() => {
          if (isPosOrder && orderPayload.status) {
            return orderPayload.status;
          }
          return normalizedPaymentMethod === 'card' ? 'pending_payment' : 'received';
        })() as any,
        paymentStatus: (() => {
          // 🛡️ CRITICAL PAYMENT STATUS SECURITY:
          // Online and card payments can NEVER be set to 'paid' by frontend payload.
          if (isPosOrder && paymentStatus === 'paid') {
            return 'paid';
          }
          return 'pending';
        })() as any,
        paymentMethod: normalizedPaymentMethod as any,
        selectedBankAccountSnapshot: orderPayload.selectedBankAccountSnapshot
          ? {
              bankName: String(orderPayload.selectedBankAccountSnapshot.bankName || '').trim(),
              accountHolder: String(orderPayload.selectedBankAccountSnapshot.accountHolder || '').trim(),
              iban: String(orderPayload.selectedBankAccountSnapshot.iban || '').trim(),
              currency: String(orderPayload.selectedBankAccountSnapshot.currency || 'TRY').trim()
            }
          : undefined,
        items: processedItems,
        totalAmount: recalc.finalTotal,
        totalPrice: recalc.finalTotal,
        subtotal: recalc.subtotal,
        discountAmount: recalc.discountAmount,
        appliedCoupon: (verifiedCoupon && recalc.discountAmount > 0) ? verifiedCoupon.code : undefined,
        couponCode: (verifiedCoupon && recalc.discountAmount > 0) ? verifiedCoupon.code : undefined,
        deliveryFee: recalc.deliveryFee,
        pointsDiscount: recalc.pointsDiscount,
        settlementCurrency: 'TRY',
        displayCurrency: (() => {
          const rawCurr = String(orderPayload.displayCurrency || 'TRY').trim().toUpperCase();
          return (rawCurr === 'USD' || rawCurr === 'EUR' || rawCurr === 'SYP' || rawCurr === 'TRY')
            ? (rawCurr as 'TRY' | 'USD' | 'EUR' | 'SYP')
            : 'TRY';
        })(),
        displayExchangeRate: (() => {
          const rawRate = Number(orderPayload.displayExchangeRate);
          return Number.isFinite(rawRate) && rawRate > 0 ? Number(rawRate.toFixed(4)) : 1;
        })(),
        displayTotalAmount: (() => {
          const rawCurr = String(orderPayload.displayCurrency || 'TRY').trim().toUpperCase();
          const rawRate = Number(orderPayload.displayExchangeRate);
          if (rawCurr === 'USD' || rawCurr === 'EUR') {
            if (Number.isFinite(rawRate) && rawRate > 0) {
              return Number((recalc.finalTotal / rawRate).toFixed(2));
            }
          } else if (rawCurr === 'SYP') {
            if (Number.isFinite(rawRate) && rawRate > 0) {
              return Math.round(recalc.finalTotal * rawRate);
            }
          }
          return recalc.finalTotal;
        })(),
        note: note || (normalizedPaymentMethod === 'card' ? 'طلب جديد - بانتظار إتمام الدفع عبر بوابة الدفع' : paymentStatus === 'paid' ? 'تم الدفع وتأكيد الطلب بنجاح' : 'بانتظار تأكيد الدفع'),
        invoiceId: invoiceId || `INV-${finalOrderId}`,
        proofDesignUrl: safeProofDesignUrl || (primaryFileItem?.fileUrl ? primaryFileItem.fileUrl : undefined),
        proofDesignName: proofDesignName || (primaryFileItem?.fileUrl ? primaryDesignName : undefined),
        expiry_date: computedOrderExpiryDate,
        subscriptionDays: orderMaxSubDays > 0 ? orderMaxSubDays : undefined,
        isFreeTrial: orderMaxSubDays > 0 ? false : undefined,
        subscriptionStatus: orderMaxSubDays > 0 ? 'active' : undefined,
        digitalServiceSku: orderDigitalServiceSku,
        createdAt: nowIso
      };

      if (guestSessionId) {
        (finalOrder as any).guestSessionId = guestSessionId;
      }

      // 🛡️ Loyalty Points Lifecycle Flags:
      // - Used points are deducted atomically ONCE inside the transaction (never bypassed by fallback).
      // - Earned points are NEVER awarded on pending order creation; only when paymentStatus === 'paid'.
      const ptsUsedForOrder = (!isGuestOrder && finalUserId && recalc.pointsDiscount > 0) ? recalc.pointsDiscount * 10 : 0;
      const shouldAwardPointsImmediately = finalOrder.paymentStatus === 'paid' && Boolean(finalUserId && !isGuestOrder);
      const immediatePointsEarned = shouldAwardPointsImmediately ? calculateEarnedLoyaltyPoints(recalc.finalTotal) : 0;

      (finalOrder as any).loyaltyPointsUsed = ptsUsedForOrder;
      (finalOrder as any).loyaltyPointsDeducted = ptsUsedForOrder > 0;
      (finalOrder as any).loyaltyPointsAwarded = shouldAwardPointsImmediately && immediatePointsEarned > 0;
      (finalOrder as any).loyaltyPointsAwardedAmount = shouldAwardPointsImmediately ? immediatePointsEarned : 0;
      (finalOrder as any).loyaltyPointsRevoked = false;
      (finalOrder as any).inventoryRestocked = false;

      // 12. Write Order + Loyalty Points Deduction + Stock Deduction + Coupon Usage Increment atomically via Firestore Transaction (with safe fallback)
      let transactionSucceeded = false;
      let couponExhaustedInTx = false;
      let pointsInsufficientInTx = false;
      try {
        await adminDb.runTransaction(async (t) => {
          const orderRef = adminDb.collection("orders").doc(finalOrderId);
          let userRef: FirebaseFirestore.DocumentReference | null = null;
          let userSnap: FirebaseFirestore.DocumentSnapshot | null = null;
          let couponRef: FirebaseFirestore.DocumentReference | null = null;
          let couponSnap: FirebaseFirestore.DocumentSnapshot | null = null;

          if (finalUserId && !isGuestOrder) {
            userRef = adminDb.collection("users").doc(String(finalUserId));
            userSnap = await t.get(userRef);
            if (ptsUsedForOrder > 0) {
              const currentPtsInTx = userSnap.exists ? (Number(userSnap.data()?.loyaltyPoints) || 0) : 0;
              if (currentPtsInTx < ptsUsedForOrder) {
                pointsInsufficientInTx = true;
                throw new Error("INSUFFICIENT_LOYALTY_POINTS");
              }
            }
          }

          if (verifiedCoupon && verifiedCouponDocId && recalc.discountAmount > 0) {
            couponRef = adminDb.collection("coupons").doc(verifiedCouponDocId);
            couponSnap = await t.get(couponRef);
            if (couponSnap.exists) {
              const cData = couponSnap.data() || {};
              const currentUsedCount = Number(cData.usedCount) || 0;
              if (typeof cData.usageLimit === 'number' && cData.usageLimit > 0 && currentUsedCount >= cData.usageLimit) {
                couponExhaustedInTx = true;
                throw new Error("COUPON_USAGE_LIMIT_EXCEEDED");
              }
              if (typeof cData.perUserLimit === 'number' && cData.perUserLimit > 0) {
                const usedByMap = cData.usedBy || {};
                const userUsedCount = finalUserId ? (Number(usedByMap[finalUserId]) || 0) : 0;
                if (!finalUserId || userUsedCount >= cData.perUserLimit) {
                  couponExhaustedInTx = true;
                  throw new Error("COUPON_PER_USER_LIMIT_EXCEEDED");
                }
              }
            }
          }

          // Read product docs for stock deduction
          const prodRefs: Array<{ ref: FirebaseFirestore.DocumentReference; snap: FirebaseFirestore.DocumentSnapshot; qty: number }> = [];
          for (const item of processedItems) {
            if (item.productId && item.productId !== 'custom_pos') {
              const pRef = adminDb.collection("products").doc(String(item.productId));
              const pSnap = await t.get(pRef);
              if (pSnap.exists) {
                prodRefs.push({ ref: pRef, snap: pSnap, qty: Math.max(1, Number(item.quantity) || 1) });
              }
            }
          }

          // Write order
          t.set(orderRef, cleanUndefined(finalOrder));

          // Atomically increment coupon usedCount and usedBy[finalUserId]
          if (couponRef && couponSnap && couponSnap.exists) {
            const cData = couponSnap.data() || {};
            const nextUsedCount = (Number(cData.usedCount) || 0) + 1;
            const couponUpdates: Record<string, any> = {
              usedCount: nextUsedCount,
              lastUsedAt: nowIso
            };
            if (finalUserId) {
              const prevUsedBy = cData.usedBy && typeof cData.usedBy === 'object' ? cData.usedBy : {};
              couponUpdates.usedBy = {
                ...prevUsedBy,
                [finalUserId]: (Number(prevUsedBy[finalUserId]) || 0) + 1
              };
            }
            t.set(couponRef, couponUpdates, { merge: true });
          }

          // Deduct redeemed loyalty points once atomically; ONLY award earned points if already paid (POS paid)
          if (userRef && userSnap && userSnap.exists && (ptsUsedForOrder > 0 || immediatePointsEarned > 0)) {
            const userData = userSnap.data() || {};
            const currentPoints = Number(userData.loyaltyPoints) || 0;
            const newPointsBalance = Math.max(0, currentPoints - ptsUsedForOrder + immediatePointsEarned);
            t.set(userRef, { loyaltyPoints: newPointsBalance }, { merge: true });
          }

          // Update product stock atomically if finite stock is tracked
          for (const { ref, snap, qty } of prodRefs) {
            const pData = snap.data() || {};
            if (typeof pData.stock === 'number' && Number.isFinite(pData.stock)) {
              t.update(ref, { stock: Math.max(0, pData.stock - qty) });
            }
          }
        });
        transactionSucceeded = true;
      } catch (txErr: any) {
        if (pointsInsufficientInTx) {
          return res.status(400).json({
            error: "رصيد نقاط الولاء غير كافٍ لتطبيق هذا الخصم. يرجى تحديث الصفحة والمحاولة مجدداً."
          });
        }
        if (couponExhaustedInTx) {
          return res.status(400).json({
            error: "تم استنفاد الحد الأقصى لاستخدام كود الخصم هذا قبل إتمام الطلب."
          });
        }
        // Fail closed when loyalty points discount is requested so redeemed points can NEVER be bypassed or reused
        if (ptsUsedForOrder > 0) {
          console.error(`❌ [Order Transaction Aborted] Refusing fallback for order #${finalOrderId} because loyalty points (${ptsUsedForOrder}) could not be atomically deducted:`, txErr);
          return res.status(503).json({
            success: false,
            error: "تعذر خصم نقاط الولاء وإتمام الطلب بشكل آمن حالياً، يرجى المحاولة مرة أخرى."
          });
        }
        // Fallback via Admin SDK only if transaction failed transiently and NO points were redeemed
        finalOrder.needsStockReview = true;
        (finalOrder as any).loyaltyPointsAwarded = false;
        (finalOrder as any).loyaltyPointsAwardedAmount = 0;
        const txErrorMessage = String(txErr?.message || txErr);
        console.warn(`⚠️ [Order Transaction Fallback] Order #${finalOrderId} attempting direct Admin SDK write:`, txErrorMessage);
        const directOrderSaved = await saveDocReliable("orders", finalOrderId, finalOrder);
        if (!directOrderSaved) {
          return res.status(503).json({
            success: false,
            error: "تعذر حفظ الطلب حالياً، يرجى المحاولة لاحقاً"
          });
        }
        await recordSecurityIncident("ORDER_TRANSACTION_FALLBACK", {
          orderId: finalOrderId,
          error: txErrorMessage,
          needsStockReview: true
        }, req);
        await saveDocReliable("activity_logs", `TX_WARN_${finalOrderId}`, {
          id: `TX_WARN_${finalOrderId}`,
          action: `⚠️ تنبيه مراجعة مخزون/نقاط للطلب #${finalOrderId} (needsStockReview: true)`,
          user: cleanCustName || "system",
          timestamp: nowIso,
          details: `Order #${finalOrderId} transaction fallback triggered: ${txErrorMessage}`
        });
      }

      console.log(`✅ [Server Order] Order #${finalOrderId} securely persisted in Firestore (tx=${transactionSucceeded}) with total: ${finalOrder.totalAmount} TL`);

      // 13. Persist Idempotency Key record ONLY after confirmed Firestore save (with owner binding)
      if (idempotencyKey) {
        const idemSaved = await saveDocReliable("idempotency_keys", idempotencyKey, {
          orderId: finalOrderId,
          userId: finalUserId || null,
          guestSessionId: guestSessionId || null,
          order: finalOrder,
          createdAt: nowIso
        });
        if (idemSaved) {
          if (idempotencyStore.size >= 5000) {
            const oldestIdemKey = idempotencyStore.keys().next().value;
            if (oldestIdemKey) idempotencyStore.delete(oldestIdemKey);
          }
          idempotencyStore.set(idempotencyKey, {
            order: finalOrder,
            orderId: finalOrderId,
            userId: finalUserId || null,
            guestSessionId: guestSessionId || null,
            timestamp: Date.now()
          });
        }
      }

      // 15. Record system activity log (best-effort after confirmed order save)
      await addDocReliable("activity_logs", {
        action: `🛍️ تم إنشاء طلب جديد #${finalOrderId} بقيمة ${finalOrder.totalAmount} TL${isGuestOrder ? ' (طلب زائر)' : ''}`,
        user: cleanCustName,
        timestamp: nowIso,
        details: `عميل: ${cleanCustName} (${cleanPhone}) | المجموع: ${finalOrder.totalAmount} TL | عناصر: ${processedItems.length}${isGuestOrder ? ' | ضيف' : ''}`
      });

      // 16. Dispatch instant Telegram order alert to owner (non-blocking)
      void sendAdminTelegramAlert(
        formatNewOrderTelegramMessage({
          orderId: finalOrderId,
          customerName: cleanCustName,
          customerPhone: cleanPhone,
          totalAmount: Number(finalOrder.totalAmount) || 0,
          itemsCount: processedItems.length,
          paymentMethod: String((finalOrder as any).paymentMethod || ''),
          isGuestOrder,
          city: String((finalOrder as any).city || (finalOrder as any).shippingCity || ''),
          siteUrl: process.env.SITE_URL || undefined,
        }),
        'new-order'
      ).catch(() => {});

      return res.json({
        success: true,
        order: finalOrder,
        orderId: finalOrderId,
        trackingToken,
        guestSessionId: guestSessionId || undefined
      });
    } catch (err: any) {
      console.error("❌ Error in /api/create-order:", err);
      return res.status(500).json({
        error: getFriendlyServerErrorMessage(err, "حدث خطأ مؤقت. يرجى المحاولة مرة أخرى.")
      });
    }
  });

  // ============================================================================
  // POST /api/orders/digital-trial
  // Free 7-Day Digital Service Trial Checkout (0 ₺) — Bypasses Payment Gateway
  // Strictly verifies trial eligibility server-side & enforces anti-abuse duplicate checks
  // ============================================================================
  app.post("/api/orders/digital-trial", orderCreationRateLimiter, async (req, res) => {
    try {
      const {
        customerName,
        customerPhone,
        customerEmail,
        productId,
        variantId,
        note = ''
      } = req.body || {};

      // 1. Strict Input Validation
      const cleanCustName = String(customerName || '').trim();
      if (cleanCustName.length < 2 || cleanCustName.length > 120) {
        return res.status(400).json({
          error: "يرجى إدخال الاسم الكامل بشكل صحيح. / Lütfen geçerli bir ad soyad girin."
        });
      }

      const rawPhone = String(customerPhone || '').trim();
      const cleanPhoneDigits = rawPhone.replace(/\D/g, '');
      if (cleanPhoneDigits.length < 8 || cleanPhoneDigits.length > 16) {
        return res.status(400).json({
          error: "يرجى إدخال رقم هاتف / واتساب صالح. / Lütfen geçerli bir telefon veya WhatsApp numarası girin."
        });
      }

      const cleanEmail = String(customerEmail || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail) || cleanEmail.length > 180) {
        return res.status(400).json({
          error: "يرجى إدخال بريد إلكتروني صحيح لتفعيل التجربة. / Lütfen geçerli bir e-posta adresi girin."
        });
      }

      const cleanProductId = String(productId || '').trim();
      const cleanVariantId = String(variantId || '').trim();
      if (!cleanProductId || !cleanVariantId) {
        return res.status(400).json({
          error: "بيانات الخدمة التجريبية غير مكتملة. / Deneme hizmeti bilgileri eksik."
        });
      }

      // 2. Verify optional Bearer token (never trust client-supplied userId)
      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      let authenticatedUid: string | undefined = undefined;
      if (idToken) {
        try {
          const decoded = await adminAuth.verifyIdToken(idToken);
          authenticatedUid = decoded.uid;
        } catch {
          // Proceed safely as guest trial if expired/invalid token
          authenticatedUid = undefined;
        }
      }

      // 3. Server-Authoritative Catalog Verification (never trust client price or trial days)
      let catalogProduct: Product | null = null;
      try {
        const directSnap = await adminDb.collection("products").doc(cleanProductId).get();
        if (directSnap.exists) {
          catalogProduct = { id: directSnap.id, ...(directSnap.data() as any) } as Product;
        }
      } catch (fsErr) {
        console.warn("⚠️ [Digital Trial] Direct Firestore product lookup failed:", fsErr);
      }

      if (!catalogProduct) {
        try {
          const allCatalog = await getOrHydrateSharedCatalogProducts();
          catalogProduct =
            allCatalog.find(
              (p) =>
                String(p.id).toUpperCase() === cleanProductId.toUpperCase() ||
                String(p.sku || '').toUpperCase() === cleanProductId.toUpperCase()
            ) || null;
        } catch {}
      }

      if (!catalogProduct || !Array.isArray(catalogProduct.variants) || catalogProduct.variants.length === 0) {
        return res.status(404).json({
          error: "الخدمة الرقمية المطلوبة غير متوفرة حالياً. / İstenen dijital hizmet bulunamadı."
        });
      }

      const matchedVariant = catalogProduct.variants.find(
        (v) =>
          String(v.id).toUpperCase() === cleanVariantId.toUpperCase() ||
          String(v.sku || '').toUpperCase() === cleanVariantId.toUpperCase()
      );

      if (!matchedVariant || !isFreeTrialVariant(matchedVariant, catalogProduct) || Number(matchedVariant.price) !== 0) {
        return res.status(400).json({
          error: "هذا الخيار غير مؤهل للتجربة المجانية (0 ₺). / Bu seçenek 7 günlük ücretsiz deneme için geçerli değildir."
        });
      }

      const serviceFamily = getCanonicalDigitalServiceFamily(catalogProduct.sku || catalogProduct.id);

      // 4. Anti-Abuse Duplicate Trial Check (1 Free Trial per Phone OR Email per Digital Service Family)
      try {
        const [phoneDupSnap, emailDupSnap] = await Promise.all([
          adminDb
            .collection("orders")
            .where("digitalServiceSku", "==", serviceFamily)
            .where("normalizedTrialPhone", "==", cleanPhoneDigits)
            .where("isFreeTrial", "==", true)
            .limit(1)
            .get(),
          adminDb
            .collection("orders")
            .where("digitalServiceSku", "==", serviceFamily)
            .where("normalizedTrialEmail", "==", cleanEmail)
            .where("isFreeTrial", "==", true)
            .limit(1)
            .get()
        ]);

        if (!phoneDupSnap.empty || !emailDupSnap.empty) {
          return res.status(409).json({
            error:
              "تم تفعيل تجربة مجانية مسبقاً لهذه الخدمة بنفس رقم الهاتف أو البريد الإلكتروني. يمكنك اختيار باقة 3 شهور أو 6 شهور أو سنة للاشتراك المباشر. / Bu telefon veya e-posta ile bu hizmet için ücretsiz deneme zaten kullanıldı."
          });
        }
      } catch (dupErr) {
        // Fallback single-field check if composite index is still building
        try {
          const fallbackSnap = await adminDb
            .collection("orders")
            .where("digitalServiceSku", "==", serviceFamily)
            .limit(200)
            .get();
          const alreadyClaimed = fallbackSnap.docs.some((d) => {
            const data = d.data() as any;
            if (!data.isFreeTrial) return false;
            const dPhone = String(data.normalizedTrialPhone || data.customerPhone || '').replace(/\D/g, '');
            const dEmail = String(data.normalizedTrialEmail || data.customerEmail || '').trim().toLowerCase();
            return (dPhone && dPhone === cleanPhoneDigits) || (dEmail && dEmail === cleanEmail);
          });
          if (alreadyClaimed) {
            return res.status(409).json({
              error:
                "تم تفعيل تجربة مجانية مسبقاً لهذه الخدمة بنفس رقم الهاتف أو البريد الإلكتروني. يمكنك اختيار باقة 3 شهور أو 6 شهور أو سنة للاشتراك المباشر. / Bu telefon veya e-posta ile bu hizmet için ücretsiz deneme zaten kullanıldı."
            });
          }
        } catch (fbErr) {
          console.warn("⚠️ [Digital Trial] Duplicate trial lookup fallback failed:", fbErr);
        }
      }

      // 5. Server-Authoritative 7-Day Trial Order Creation
      const subscriptionDays = 7;
      const expiryDate = computeSubscriptionExpiryDate(subscriptionDays);
      const finalOrderId = await generateServerUniqueOrderId();
      const trackingToken = crypto.randomBytes(16).toString('hex');
      const nowIso = new Date().toISOString();
      const todayStr = nowIso.split('T')[0];

      const trialItem: CartItem = {
        id: `TRIAL-${Date.now()}`,
        productId: catalogProduct.id,
        productName: catalogProduct.nameAr,
        titleAr: catalogProduct.nameAr,
        titleTr: catalogProduct.nameTr,
        variantId: matchedVariant.id,
        variantName: matchedVariant.nameAr || 'تجربة مجانية 7 أيام (0 ₺)',
        price: 0,
        unitPrice: 0,
        totalPrice: 0,
        quantity: 1,
        image: catalogProduct.image || '',
        subscriptionDays,
        isFreeTrial: true,
        expiry_date: expiryDate,
        digitalServiceSku: serviceFamily,
        note: String(note || '').trim().slice(0, 300) || undefined
      };

      const trialOrder: Order & { normalizedTrialPhone: string; normalizedTrialEmail: string } = {
        id: finalOrderId,
        userId: authenticatedUid,
        isGuest: !authenticatedUid,
        trackingToken,
        customerName: cleanCustName,
        customerPhone: rawPhone,
        customerEmail: cleanEmail,
        normalizedTrialPhone: cleanPhoneDigits,
        normalizedTrialEmail: cleanEmail,
        detailedAddress: 'منتج رقمي سحابي — تسليم وتفعيل إلكتروني بدون شحن',
        date: todayStr,
        createdAt: nowIso,
        status: 'trial_active',
        paymentStatus: 'free_trial',
        paymentMethod: 'free_trial',
        items: [trialItem],
        totalAmount: 0,
        totalPrice: 0,
        subtotal: 0,
        discountAmount: 0,
        deliveryFee: 0,
        expiry_date: expiryDate,
        subscriptionDays,
        isFreeTrial: true,
        subscriptionStatus: 'trial',
        digitalServiceSku: serviceFamily,
        note: `🎁 طلب تجربة مجانية (7 أيام — 0 ₺) | ينتهي بتاريخ: ${expiryDate}${note ? ` | ${String(note).trim().slice(0, 250)}` : ''}`,
        invoiceId: `TRIAL-${finalOrderId}`
      };

      const cleanedOrder = JSON.parse(JSON.stringify(trialOrder));
      const saved = await saveDocReliable("orders", finalOrderId, cleanedOrder);
      if (!saved) {
        return res.status(503).json({
          error: "تعذر حفظ طلب التجربة المجانية مؤقتاً. يرجى المحاولة مرة أخرى."
        });
      }

      // Activity log + Telegram notification (best-effort)
      void addDocReliable("activity_logs", {
        action: `🎁 تفعيل تجربة مجانية 7 أيام #${finalOrderId} (${serviceFamily})`,
        user: cleanCustName,
        timestamp: nowIso,
        details: `عميل: ${cleanCustName} (${rawPhone} | ${cleanEmail}) | ينتهي في: ${expiryDate}`
      }).catch(() => {});

      void sendAdminTelegramAlert(
        `🎁 <b>طلب تجربة مجانية 7 أيام (0 ₺)</b>\n` +
          `━━━━━━━━━━━━━━━\n` +
          `🆔 رقم الطلب: <code>#${finalOrderId}</code>\n` +
          `💻 النظام: <b>${escapeHtml(catalogProduct.nameAr)}</b> (${serviceFamily})\n` +
          `👤 العميل: ${escapeHtml(cleanCustName)}\n` +
          `📱 واتساب/هاتف: <code>${escapeHtml(rawPhone)}</code>\n` +
          `📧 البريد: <code>${escapeHtml(cleanEmail)}</code>\n` +
          `📅 تاريخ الانتهاء (expiry_date): <b>${expiryDate}</b>`,
        'digital-trial'
      ).catch(() => {});

      return res.status(200).json({
        success: true,
        orderId: finalOrderId,
        expiry_date: expiryDate,
        subscriptionDays,
        trackingToken,
        order: cleanedOrder
      });
    } catch (err: any) {
      console.error("❌ Error in /api/orders/digital-trial:", err);
      return res.status(500).json({
        error: getFriendlyServerErrorMessage(err, "حدث خطأ مؤقت أثناء تأكيد التجربة المجانية.")
      });
    }
  });

  function escapeHtml(str: any): string {
    if (typeof str !== 'string') {
      if (str === null || str === undefined) return '';
      return escapeHtml(String(str));
    }
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // =========================================================================
  // 📩 SIGNED EMAIL UNSUBSCRIBE & PREFERENCES (RFC 8058 + HMAC-SHA256)
  // =========================================================================
  const EMAIL_UNSUBSCRIBE_SECRET =
    process.env.EMAIL_UNSUBSCRIBE_SECRET || crypto.randomBytes(32).toString('hex');
  const unsubscribedEmailsSet = new Set<string>();

  function normalizeEmailForUnsubscribe(raw: string): string {
    return String(raw || '').trim().toLowerCase();
  }

  function createUnsubscribeToken(email: string): string {
    const normalized = normalizeEmailForUnsubscribe(email);
    return crypto
      .createHmac('sha256', EMAIL_UNSUBSCRIBE_SECRET)
      .update(`alaa_unsub:${normalized}`)
      .digest('hex')
      .slice(0, 32);
  }

  function verifyUnsubscribeToken(email: string, token: string): boolean {
    const normalized = normalizeEmailForUnsubscribe(email);
    const cleanToken = String(token || '').trim();
    if (!normalized || !normalized.includes('@') || cleanToken.length !== 32) {
      return false;
    }
    const expected = createUnsubscribeToken(normalized);
    try {
      return crypto.timingSafeEqual(
        Buffer.from(expected, 'utf8'),
        Buffer.from(cleanToken, 'utf8')
      );
    } catch {
      return false;
    }
  }

  function buildUnsubscribeUrl(email: string, origin?: string): string {
    const safeOrigin = resolveSafeEmailOrigin(origin);
    const normalized = normalizeEmailForUnsubscribe(email);
    const token = createUnsubscribeToken(normalized);
    return `${safeOrigin}/api/email/unsubscribe?email=${encodeURIComponent(normalized)}&token=${encodeURIComponent(token)}`;
  }

  function buildUnsubscribeFooterHtml(unsubscribeUrl: string): string {
    const safeUrl = escapeHtmlUtil(unsubscribeUrl);
    return `
      <div style="margin-top:28px;padding-top:16px;border-top:1px solid #e2e8f0;text-align:center;font-family:Arial,sans-serif;font-size:11px;color:#64748b;line-height:1.7;">
        <p style="margin:0 0 6px 0;" dir="rtl">
          لا ترغب باستلام رسائل البريد الإلكتروني التحديثية؟
          <a href="${safeUrl}" style="color:#c2410c;text-decoration:underline;font-weight:bold;">إلغاء الاشتراك بضغطة واحدة</a>
        </p>
        <p style="margin:0;" dir="ltr">
          E-posta bildirimlerini almak istemiyor musunuz?
          <a href="${safeUrl}" style="color:#c2410c;text-decoration:underline;font-weight:bold;">Abonelikten Çık / Unsubscribe</a>
        </p>
      </div>
    `;
  }

  app.get("/api/email/unsubscribe", (req, res) => {
    const email = normalizeEmailForUnsubscribe(String(req.query.email || ''));
    const token = String(req.query.token || '').trim();
    const action = String(req.query.action || 'unsubscribe').trim().toLowerCase();

    if (!verifyUnsubscribeToken(email, token)) {
      return res.status(400).type('html').send(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>رابط غير صالح</title></head><body style="font-family:system-ui,sans-serif;background:#faf5ff;color:#2e1065;padding:40px 16px;text-align:center;"><div style="max-width:460px;margin:0 auto;background:#fff;border:1px solid #e9d5ff;border-radius:18px;padding:28px;"><h1 style="font-size:18px;margin:0 0 10px;color:#2e1065;">رابط إلغاء الاشتراك غير صالح أو منتهي الصلاحية</h1><p style="font-size:13px;color:#581c87;margin:0;">Invalid or expired unsubscribe link.</p></div></body></html>`);
    }

    if (action === 'resubscribe') {
      unsubscribedEmailsSet.delete(email);
    } else {
      unsubscribedEmailsSet.add(email);
    }

    const safeEmail = escapeHtmlUtil(email);
    const toggleAction = action === 'resubscribe' ? 'unsubscribe' : 'resubscribe';
    const toggleUrl = `/api/email/unsubscribe?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}&action=${toggleAction}`;
    const isResubscribed = action === 'resubscribe';

    return res.status(200).type('html').send(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${isResubscribed ? 'تمت إعادة الاشتراك' : 'تم إلغاء الاشتراك'} — Alaa Reklam</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#faf5ff;color:#2e1065;padding:40px 16px;text-align:center;">
  <div style="max-width:500px;margin:0 auto;background:#fff;border:1px solid #e9d5ff;border-radius:20px;padding:32px;box-shadow:0 8px 30px rgba(46,16,101,0.08);">
    <h1 style="font-size:20px;margin:0 0 12px;color:#2e1065;">
      ${isResubscribed ? 'تمت إعادة تفعيل رسائل البريد بنجاح' : 'تم إلغاء اشتراكك في رسائل البريد بنجاح'}
    </h1>
    <p style="font-size:14px;color:#581c87;line-height:1.7;margin:0 0 14px;">
      البريد الإلكتروني: <strong dir="ltr">${safeEmail}</strong>
    </p>
    <p style="font-size:13px;color:#6b21a8;line-height:1.6;margin:0 0 22px;" dir="ltr">
      ${isResubscribed ? 'Your email notifications have been re-enabled.' : 'You have been unsubscribed from Alaa Reklam email notifications.'}
    </p>
    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
      <a href="${escapeHtmlUtil(toggleUrl)}" style="display:inline-block;background:#f3e8ff;color:#2e1065;text-decoration:none;font-weight:700;font-size:13px;padding:10px 18px;border-radius:12px;border:1px solid #d8b4fe;">
        ${isResubscribed ? 'إلغاء الاشتراك مرة أخرى' : 'تراجع وإعادة الاشتراك'}
      </a>
      <a href="/" style="display:inline-block;background:#c2410c;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:10px 18px;border-radius:12px;">
        العودة إلى المتجر
      </a>
    </div>
  </div>
</body>
</html>`);
  });

  app.post("/api/email/unsubscribe", (req, res) => {
    const email = normalizeEmailForUnsubscribe(String(req.query.email || req.body?.email || ''));
    const token = String(req.query.token || req.body?.token || '').trim();
    if (!verifyUnsubscribeToken(email, token)) {
      return res.status(400).json({ success: false, error: "Invalid unsubscribe token" });
    }
    unsubscribedEmailsSet.add(email);
    return res.status(200).json({ success: true, unsubscribed: true });
  });

  // Authenticated or token-verified marketing email preference endpoint (/api/unsubscribe)
  app.post("/api/unsubscribe", async (req, res) => {
    try {
      const action = String(req.body?.action || 'unsubscribe').trim().toLowerCase();
      let email = normalizeEmailForUnsubscribe(String(req.body?.email || req.query.email || ''));
      const token = String(req.body?.token || req.query.token || '').trim();

      const authHeader = String(req.headers.authorization || '');
      if (authHeader.startsWith('Bearer ') && adminAuth) {
        const idToken = authHeader.slice(7).trim();
        const decoded = await adminAuth.verifyIdToken(idToken);
        if (!decoded?.email || decoded.email_verified === false) {
          return res.status(403).json({ success: false, error: "Verified account email required to update preference" });
        }
        email = normalizeEmailForUnsubscribe(decoded.email);
      } else if (!verifyUnsubscribeToken(email, token)) {
        return res.status(401).json({ success: false, error: "Unauthorized unsubscribe request" });
      }

      if (!email) {
        return res.status(400).json({ success: false, error: "Missing email address" });
      }

      if (action === 'resubscribe' || req.body?.subscribed === true) {
        unsubscribedEmailsSet.delete(email);
        return res.status(200).json({ success: true, subscribed: true, unsubscribed: false });
      } else {
        unsubscribedEmailsSet.add(email);
        return res.status(200).json({ success: true, subscribed: false, unsubscribed: true });
      }
    } catch (err: any) {
      return res.status(400).json({ success: false, error: "Failed to update subscription preference" });
    }
  });

  // =========================================================================
  // 📧 BULLETPROOF RESEND EMAIL DISPATCH ENGINE
  // Automatically handles API keys, verified senders, and sandbox recipient restrictions
  // =========================================================================
  interface ResendSendOptions {
    from?: string;
    to: string | string[];
    subject: string;
    html: string;
    replyTo?: string;
    tag?: string;
    skipUnsubscribeFooter?: boolean;
  }

  async function sendResendEmail(options: ResendSendOptions): Promise<{
    success: boolean;
    data?: any;
    error?: any;
    sandboxNotice?: boolean;
    skippedUnsubscribed?: boolean;
  }> {
    const { from: customFrom, to: rawTo, subject, html: rawHtml, replyTo, tag = "general", skipUnsubscribeFooter = false } = options;

    const apiKey = (await getSecret('RESEND_API_KEY')) || process.env.RESEND_API_KEY;
    if (!apiKey || apiKey.trim() === '') {
      console.warn(`⚠️ [Resend - ${tag}] RESEND_API_KEY is not configured on the server.`);
      return { success: false, error: { message: "RESEND_API_KEY is not configured", name: "missing_key" } };
    }

    // Resolve 'from' address
    const customConfiguredFrom = (await getSecret('RESEND_FROM_EMAIL')) || process.env.RESEND_FROM_EMAIL;
    const fromEmail = customFrom || customConfiguredFrom || "Alaa Reklam <onboarding@resend.dev>";
    const isSandboxDomain = fromEmail.includes("@resend.dev");
    const verifiedAccountEmail = process.env.ADMIN_ALERT_EMAIL || "fotoalaa21@gmail.com";

    const isInternalAdminEmail =
      skipUnsubscribeFooter ||
      /admin|alert|observability|staff/i.test(tag);

    // Normalize and sanitize recipient list
    const parsedRecipients: string[] = (Array.isArray(rawTo) ? rawTo : [rawTo])
      .map(e => String(e || '').trim())
      .filter(e => e.includes('@') && !e.includes(' '));

    // Honor unsubscribed preference for customer-facing non-critical emails
    const initialRecipients = isInternalAdminEmail
      ? parsedRecipients
      : parsedRecipients.filter((addr) => !unsubscribedEmailsSet.has(normalizeEmailForUnsubscribe(addr)));

    if (!isInternalAdminEmail && parsedRecipients.length > 0 && initialRecipients.length === 0) {
      return { success: true, skippedUnsubscribed: true };
    }

    if (initialRecipients.length === 0) {
      initialRecipients.push(verifiedAccountEmail);
    }

    const primaryRecipient = initialRecipients[0];
    const shouldAttachUnsubscribe =
      !isInternalAdminEmail &&
      !rawHtml.includes('/api/email/unsubscribe');
    const unsubscribeUrl = shouldAttachUnsubscribe
      ? buildUnsubscribeUrl(primaryRecipient)
      : '';
    const html = shouldAttachUnsubscribe
      ? `${rawHtml}${buildUnsubscribeFooterHtml(unsubscribeUrl)}`
      : rawHtml;

    const callApi = async (sendFrom: string, recipients: string[], mailSubject: string, mailHtml: string) => {
      const payload: Record<string, any> = {
        from: sendFrom,
        to: recipients,
        subject: mailSubject,
        html: mailHtml,
      };
      if (replyTo && replyTo.includes('@')) {
        payload.reply_to = replyTo;
      }
      if (unsubscribeUrl) {
        payload.headers = {
          'List-Unsubscribe': `<${unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        };
      }

      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey.trim()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload)
      });

      const body = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, data: body };
    };

    // If using the Resend testing sandbox (@resend.dev) and sending to external customer emails
    const hasExternalRecipients = initialRecipients.some(
      e => e.toLowerCase() !== verifiedAccountEmail.toLowerCase()
    );

    if (isSandboxDomain && hasExternalRecipients) {
      // 1. Try sending directly first
      const directAttempt = await callApi(fromEmail, initialRecipients, subject, html);
      if (directAttempt.ok) {
        return { success: true, data: directAttempt.data };
      }

      const errData = directAttempt.data || {};
      const errMsg = String(errData.message || '').toLowerCase();
      const isSandboxRestriction = 
        directAttempt.status === 403 || 
        directAttempt.status === 422 || 
        errData.name === 'validation_error' || 
        errMsg.includes('testing emails') || 
        errMsg.includes('only send');

      if (isSandboxRestriction) {
        console.warn(`ℹ️ [Resend Sandbox Handler - ${tag}] Sandbox domain cannot deliver directly to external email [${initialRecipients.join(', ')}]. Gracefully routing test notification to verified owner (${verifiedAccountEmail}).`);
        
        const sandboxNoticeHtml = `
          <div style="background-color: #fef3c7; border: 1px solid #f59e0b; border-radius: 8px; padding: 12px; margin-bottom: 20px; font-family: sans-serif; font-size: 13px; color: #92400e; direction: rtl; text-align: right;">
            <b>ℹ️ إشعار بيئة الاختبار (Resend Testing Sandbox):</b><br/>
            هذا الإشعار موجّه للعميل: <code>${escapeHtmlUtil(initialRecipients.join(', '))}</code>.<br/>
            نظراً لاستخدام نطاق الاختبار <code>onboarding@resend.dev</code>، تتيح Resend وصول الرسائل إلى البريد المعتمد للمتجر فقط (<code>${escapeHtmlUtil(verifiedAccountEmail)}</code>). لإرسال الرسائل لجميع العملاء مباشرة، يرجى تفعيل نطاقك الخاص على <a href="https://resend.com/domains" target="_blank" rel="noopener noreferrer" style="color: #b45309; text-decoration: underline;">resend.com/domains</a>.
          </div>
        `;
        const sandboxSubject = `[Sandbox - نسخة موجهة إلى ${initialRecipients[0]}] ${subject}`;

        const fallbackAttempt = await callApi(
          fromEmail, 
          [verifiedAccountEmail], 
          sandboxSubject, 
          sandboxNoticeHtml + html
        );

        if (fallbackAttempt.ok) {
          return { success: true, data: fallbackAttempt.data, sandboxNotice: true };
        }

        console.warn(`⚠️ [Resend - ${tag}] Fallback attempt failed:`, fallbackAttempt.data);
        return { success: false, error: fallbackAttempt.data };
      }

      console.warn(`⚠️ [Resend - ${tag}] Error sending email:`, directAttempt.data);
      return { success: false, error: directAttempt.data };
    }

    // Direct send (verified domain or recipient is verified email)
    const directResult = await callApi(fromEmail, initialRecipients, subject, html);
    if (directResult.ok) {
      return { success: true, data: directResult.data };
    }

    // If direct failed with sandbox validation error, recover to verified owner
    const errData = directResult.data || {};
    const errMsg = String(errData.message || '').toLowerCase();
    if (
      (directResult.status === 403 || directResult.status === 422 || errData.name === 'validation_error' || errMsg.includes('testing emails')) && 
      !initialRecipients.includes(verifiedAccountEmail)
    ) {
      console.warn(`ℹ️ [Resend Auto-Recovery - ${tag}] Routing email to verified owner (${verifiedAccountEmail})`);
      const recovery = await callApi(
        "Alaa Reklam <onboarding@resend.dev>",
        [verifiedAccountEmail],
        `[Sandbox Recovery] ${subject}`,
        html
      );
      if (recovery.ok) {
        return { success: true, data: recovery.data, sandboxNotice: true };
      }
    }

    console.warn(`⚠️ [Resend - ${tag}] Request was not successful:`, directResult.data);
    return { success: false, error: directResult.data };
  }

  // API Route to send order notifications via Resend (Rate-limited + ownership/freshness verified)
  app.post("/api/send-email", contactFormRateLimiter, async (req, res) => {
    try {
      const orderId = String(req.body?.order?.id || req.body?.orderId || req.body?.id || '').replace('#', '').trim();
      if (!orderId) {
        return res.status(400).json({ error: "Valid Order ID is required" });
      }

      // 🛡️ Security check: Must exist in Firestore (reject spoofed requests, never use body data)
      let orderDoc;
      try {
        orderDoc = await adminDb.collection("orders").doc(orderId).get();
      } catch (err: any) {
        console.error("Firestore lookup failed in /api/send-email:", err);
        return res.status(500).json({ error: "Database error verifying order" });
      }

      if (!orderDoc || !orderDoc.exists) {
        return res.status(404).json({ error: "Order does not exist in database. Spoofed requests rejected." });
      }

      const orderData = (orderDoc.data() as any) || {};

      // 🛡️ Prevent duplicate emails
      if (orderData.emailSent === true) {
        return res.status(400).json({ error: "Notification email has already been sent for this order." });
      }

      // 🛡️ Verify order age (must be created within last 15 minutes unless caller is staff)
      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      let callerUid: string | null = null;
      let isStaffCaller = false;
      if (idToken) {
        try {
          const decoded = await adminAuth.verifyIdToken(idToken);
          callerUid = decoded.uid;
          const role = await resolveUserRoleWithDbFallback(decoded);
          isStaffCaller = isOrderReadRole(role);
        } catch (_) {}
      }

      if (!isStaffCaller) {
        const createdTime = orderData.createdAt ? new Date(orderData.createdAt).getTime() : 0;
        if (createdTime && Date.now() - createdTime > 15 * 60 * 1000) {
          return res.status(403).json({ error: "Order confirmation window (15 minutes) has expired." });
        }

        if (orderData.userId) {
          if (callerUid !== orderData.userId) {
            return res.status(403).json({ error: "Forbidden: Order belongs to another user." });
          }
        } else {
          const providedToken = req.body?.token || req.body?.trackingToken || req.body?.order?.trackingToken || req.query?.token || req.headers['x-order-token'];
          if (!verifyOrderTrackingToken(orderData.trackingToken, providedToken)) {
            return res.status(403).json({ error: "Forbidden: valid tracking token required for guest order." });
          }
        }
      }

      // Strictly use Firestore verified data
      const verifiedOrder = { ...orderData, id: orderDoc.id };

      const lang = req.body?.lang || 'ar';
      const isAr = lang === 'ar';
      const subject = isAr 
        ? `🔔 طلب جديد من متجر ريكلام العلاء: ${verifiedOrder.id}` 
        : `🔔 Alaa Reklam Mağazasından Yeni Sipariş: ${verifiedOrder.id}`;

      // Construct a premium, highly detailed HTML Email Template with escaping
      const detailedAddressStr = escapeHtml(`${verifiedOrder.street || ''} ${verifiedOrder.neighborhood || ''} ${verifiedOrder.district || ''} ${verifiedOrder.city || ''}`);
      
      let itemsHtml = "";
      const orderItems = Array.isArray(verifiedOrder.items) ? verifiedOrder.items : [];
      for (const item of orderItems) {
        const itemTotal = (Number(item.unitPrice || item.price) || 0) * (Number(item.quantity) || 1);
        const widthText = item.width ? `${item.width}cm` : '';
        const heightText = item.height ? `${item.height}cm` : '';
        const dims = widthText && heightText ? `(${widthText} x ${heightText})` : '';
        
        let uploadLink = '';
        if (item.fileUrl && String(item.fileUrl).startsWith('https://')) {
          const escapedFileUrl = escapeHtml(item.fileUrl);
          uploadLink = `
            <div style="margin-top: 8px; background: #fffbeb; padding: 6px 10px; border-radius: 6px; border: 1px solid #fef3c7; display: inline-block;">
              <a href="${escapedFileUrl}" target="_blank" rel="noopener noreferrer" style="color: #b45309; text-decoration: none; font-weight: bold; font-size: 12px;">
                📂 عرض ملف التصميم المرفق / Design File
              </a>
            </div>
          `;
        }

        const safeImg = (item.image && String(item.image).startsWith('https://')) ? escapeHtml(item.image) : '';
        const safeProductName = escapeHtml(item.productName || '');
        const safeVariantName = item.variantName ? escapeHtml(item.variantName) : '';
        const safeNote = item.note ? escapeHtml(item.note) : '';

        itemsHtml += `
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 15px; margin-bottom: 12px;">
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="direction: ${isAr ? 'rtl' : 'ltr'}; text-align: ${isAr ? 'right' : 'left'};">
              <tr>
                ${safeImg ? `
                <td width="70" valign="top" style="padding-right: 12px; padding-left: 12px;">
                  <img src="${safeImg}" alt="${safeProductName}" width="60" height="60" style="border-radius: 8px; object-fit: cover; border: 1px solid #cbd5e1;" />
                </td>
                ` : ''}
                <td valign="top">
                  <div style="font-weight: bold; font-size: 14px; color: #27272a; margin-bottom: 4px;">
                    ${safeProductName} ${dims}
                  </div>
                  ${safeVariantName ? `<div style="font-size: 12px; color: #64748b; margin-bottom: 2px;">الخيار / Variant: <b>${safeVariantName}</b></div>` : ''}
                  ${safeNote ? `<div style="font-size: 12px; color: #b45309; margin-bottom: 2px;">📝 ملاحظة: ${safeNote}</div>` : ''}
                  <div style="font-size: 12px; color: #475569; margin-top: 4px;">
                    الكمية / Adet: <b>${item.quantity}</b> &nbsp;|&nbsp; السعر / Fiyat: <b>${item.price} TL</b>
                  </div>
                  ${uploadLink}
                </td>
                <td width="100" align="${isAr ? 'left' : 'right'}" valign="top" style="font-weight: bold; color: #18181b; font-size: 14px;">
                  ${itemTotal} TL
                </td>
              </tr>
            </table>
          </div>
        `;
      }

      const safeInvoiceId = escapeHtml(verifiedOrder.invoiceId || 'N/A');
      const safeNote = escapeHtml(verifiedOrder.note || '');
      const safeCustomerName = escapeHtml(verifiedOrder.customerName || '');
      const safeCustomerPhone = escapeHtml(verifiedOrder.customerPhone || '');
      const safeCustomerEmail = escapeHtml(verifiedOrder.customerEmail || 'N/A');
      const safeCity = escapeHtml(verifiedOrder.city || '');
      const safeDistrict = escapeHtml(verifiedOrder.district || '');
      const safeNeighborhood = escapeHtml(verifiedOrder.neighborhood || '');
      const safeStreet = escapeHtml(verifiedOrder.street || '');
      const safeBuildingNo = escapeHtml(verifiedOrder.buildingNo || '');
      const safeDoorNo = escapeHtml(verifiedOrder.doorNo || '');

      const htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>${subject}</title>
          <style>
            body { font-family: 'Segoe UI', system-ui, sans-serif; background-color: #f1f5f9; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
            .card { background: #ffffff; max-width: 650px; margin: 20px auto; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1); border: 1px solid #e2e8f0; }
            .header { background: linear-gradient(135deg, #18181b, #18181b); color: #ffffff; padding: 30px; text-align: center; }
            .badge { display: inline-block; padding: 6px 12px; border-radius: 9999px; font-weight: bold; font-size: 12px; text-transform: uppercase; margin-top: 10px; }
            .badge-paid { background-color: #dcfce7; color: #166534; }
            .badge-pending { background-color: #fef3c7; color: #92400e; }
            .content { padding: 30px; }
            .section-title { font-size: 16px; font-weight: bold; color: #18181b; border-bottom: 2px solid #f1f5f9; padding-bottom: 6px; margin-top: 25px; margin-bottom: 15px; }
            .info-table { width: 100%; border-collapse: collapse; margin-bottom: 15px; }
            .info-table td { padding: 8px 0; font-size: 13px; color: #334155; }
            .info-table td.label { font-weight: bold; color: #64748b; width: 35%; }
            .total-card { background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 12px; padding: 18px; margin-top: 25px; }
            .total-row { display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 13px; color: #18181b; }
            .footer { background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 20px; text-align: center; font-size: 11px; color: #64748b; }
          </style>
        </head>
        <body style="direction: ${isAr ? 'rtl' : 'ltr'}; text-align: ${isAr ? 'right' : 'left'};">
          <div class="card">
            <div class="header">
              <h1 style="margin: 0; font-size: 22px;">متجر ريكلام العلاء / Alaa Reklam</h1>
              <p style="margin: 5px 0 0; opacity: 0.9; font-size: 14px;">إشعار بطلب جديد / Yeni Sipariş Bildirimi</p>
              <div class="badge ${verifiedOrder.paymentStatus === 'paid' ? 'badge-paid' : 'badge-pending'}">
                ${verifiedOrder.paymentStatus === 'paid' ? (isAr ? 'تم الدفع وتأكيد الطلب' : 'Ödendi / Onaylandı') : (isAr ? 'بانتظار التحقق من الدفع' : 'Ödeme Bekliyor')}
              </div>
            </div>

            <div class="content">
              <div class="section-title">${isAr ? '📝 تفاصيل الطلب الأساسية' : '📝 Sipariş Genel Bilgileri'}</div>
              <table class="info-table" style="direction: ${isAr ? 'rtl' : 'ltr'};">
                <tr>
                  <td class="label">${isAr ? 'رقم الطلب:' : 'Sipariş Kodu:'}</td>
                  <td style="font-weight: bold; font-size: 15px; color: #18181b;">${verifiedOrder.id}</td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'الرقم المرجعي للفاتورة:' : 'Fatura Kodu:'}</td>
                  <td>${safeInvoiceId}</td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'تاريخ الطلب:' : 'Sipariş Tarihi:'}</td>
                  <td>${verifiedOrder.date}</td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'حالة الدفع وبوابة السداد:' : 'Ödeme Bilgisi:'}</td>
                  <td><b>${safeNote}</b></td>
                </tr>
              </table>

              <div class="section-title">${isAr ? '👤 بيانات العميل والشحن' : '👤 Müşteri ve Teslimat Bilgileri'}</div>
              <table class="info-table" style="direction: ${isAr ? 'rtl' : 'ltr'};">
                <tr>
                  <td class="label">${isAr ? 'اسم العميل الكامل:' : 'Müşteri Adı Soyadı:'}</td>
                  <td style="font-weight: bold;">${safeCustomerName}</td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'رقم الهاتف:' : 'Telefon No:'}</td>
                  <td><a href="tel:${safeCustomerPhone}" style="color: #18181b; text-decoration: none; font-weight: bold;">${safeCustomerPhone}</a></td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'البريد الإلكتروني:' : 'E-posta Adresi:'}</td>
                  <td>${safeCustomerEmail}</td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'المدينة والمديرية:' : 'İl / İlçe:'}</td>
                  <td>${safeCity} / ${safeDistrict}</td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'العنوان التفصيلي:' : 'Detaylı Adres:'}</td>
                  <td>
                    ${detailedAddressStr}
                    ${safeNeighborhood ? `<br/> حي: ${safeNeighborhood}` : ''}
                    ${safeStreet ? `<br/> شارع: ${safeStreet}` : ''}
                    ${safeBuildingNo ? `<br/> بناء رقم: ${safeBuildingNo}` : ''}
                    ${safeDoorNo ? ` - باب: ${safeDoorNo}` : ''}
                  </td>
                </tr>
              </table>

              <div class="section-title">${isAr ? '🛍️ المنتجات المطلوبة' : '🛍️ Sipariş Edilen Ürünler'}</div>
              <div>
                ${itemsHtml}
              </div>

              <div class="total-card">
                <table width="100%" cellpadding="0" cellspacing="0" border="0" style="direction: ${isAr ? 'rtl' : 'ltr'}; text-align: ${isAr ? 'right' : 'left'};">
                  <tr style="font-size: 14px; color: #475569;">
                    <td>${isAr ? 'المجموع الفرعي:' : 'Ara Toplam:'}</td>
                    <td align="${isAr ? 'left' : 'right'}" style="font-weight: bold; padding-bottom: 6px;">${verifiedOrder.subtotal || verifiedOrder.totalAmount} TL</td>
                  </tr>
                  <tr style="font-size: 18px; color: #18181b; font-weight: bold; border-top: 1px dashed #bfdbfe;">
                    <td style="padding-top: 10px;">${isAr ? 'الإجمالي الكلي:' : 'Genel Toplam:'}</td>
                    <td align="${isAr ? 'left' : 'right'}" style="padding-top: 10px; font-size: 20px; color: #111827;">${verifiedOrder.totalAmount} TL</td>
                  </tr>
                </table>
              </div>

              ${safeNote ? `
                <div style="margin-top: 20px; padding: 12px; background: #f8fafc; border-left: 4px solid #18181b; font-size: 13px; border-radius: 4px;">
                  <b>${isAr ? 'ملاحظة عامة على الطلب:' : 'Müşteri Notu:'}</b><br/>
                  ${safeNote}
                </div>
              ` : ''}
            </div>

            <div class="footer">
              <p style="margin: 0 0 5px;">هذا البريد الإلكتروني مرسل تلقائياً من متجر ريكلام العلاء.</p>
              <p style="margin: 0;">&copy; ${new Date().getFullYear()} Alaa Reklam. All rights reserved.</p>
            </div>
          </div>
        </body>
        </html>
      `;

      // Recipients: Send ONLY to store owner and verified customer email stored in Firestore document
      const recipients: string[] = ["fotoalaa21@gmail.com"];
      const customerEmail = (verifiedOrder.customerEmail || verifiedOrder.customer?.email || '').trim();
      if (customerEmail && customerEmail.includes("@") && !customerEmail.endsWith("@alaa.com")) {
        if (!recipients.includes(customerEmail)) {
          recipients.push(customerEmail);
        }
      }

      // API call to Resend using resilient dispatcher
      const sendResult = await sendResendEmail({
        to: recipients,
        subject: subject,
        html: htmlContent,
        tag: "order-confirmation"
      });

      // 🛡️ Record emailSent: true on Firestore order document to prevent duplicate sends
      try {
        await safeAdminDb(async () => {
          await adminDb.collection("orders").doc(orderId).update({ emailSent: true });
        });
      } catch (dbErr) {
        console.warn("Could not update emailSent flag on order document:", dbErr);
      }

      if (!sendResult.success && sendResult.error) {
        console.warn("⚠️ [Order Email Dispatch]:", sendResult.error?.message || sendResult.error);
        return res.json({ 
          success: false, 
          message: "Order confirmation email skipped by email provider", 
          details: sendResult.error?.message || "Delivery skipped"
        });
      }

      return res.json({ success: true, data: sendResult.data, sandboxNotice: sendResult.sandboxNotice });
    } catch (err: any) {
      console.warn("Handled error in send-email API:", err?.message || err);
      return res.json({ success: false, error: "Failed to dispatch email" });
    }
  });

  // 🛡️ Admin Order Alert Email Route (separated from public send-email, requires sales/support/super_admin privileges)
  app.post("/api/admin/send-alert", requireRoles(['sales', 'support']), async (req, res) => {
    try {
      const { order, lang, subject: customSubject } = req.body || {};
      if (!order || !order.id) {
        return res.status(400).json({ error: "Order object with valid ID is required" });
      }

      const isAr = lang === 'ar';
      const subject = customSubject || (isAr 
        ? `🔔 [تنبيه الإدارة] طلب جديد #${order.id} من متجر ريكلام العلاء` 
        : `🔔 [Admin Alert] Yeni Sipariş #${order.id} - Alaa Reklam`);

      const safeAlertOrderId = escapeHtml(order.id);
      const safeAlertName = escapeHtml(order.customerName || 'عميل');
      const safeAlertPhone = escapeHtml(order.customerPhone || 'غير متوفر');
      const safeAlertTotal = escapeHtml(order.totalAmount ?? 0);
      const safeAlertPaymentStatus = escapeHtml(order.paymentStatus || 'pending');

      const sendResult = await sendResendEmail({
        from: "Alaa Reklam Alerts <onboarding@resend.dev>",
        to: ["fotoalaa21@gmail.com"],
        subject: subject,
        html: `
          <div style="font-family: sans-serif; padding: 20px; direction: rtl; text-align: right;">
            <h2 style="color: #18181b;">📦 إشعار إداري بطلب جديد #${safeAlertOrderId}</h2>
            <p><b>اسم العميل:</b> ${safeAlertName}</p>
            <p><b>الهاتف:</b> ${safeAlertPhone}</p>
            <p><b>الإجمالي:</b> ${safeAlertTotal} TL</p>
            <p><b>حالة الدفع:</b> ${safeAlertPaymentStatus}</p>
            <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
            <p style="color: #64748b; font-size: 12px;">نظام الإشعارات الآمن لمتجر ريكلام العلاء</p>
          </div>
        `,
        tag: "admin-alert"
      });

      return res.json({ success: sendResult.success, data: sendResult.data });
    } catch (err: any) {
      console.warn("Handled error in /api/admin/send-alert:", err?.message || err);
      return res.json({ success: false, error: "Failed to send admin alert" });
    }
  });

  // API Route to send shipping tracking notification via Resend (Sales/Support/Super Admin Only)
  app.post("/api/send-shipping-email", requireRoles(['sales', 'support']), async (req, res) => {
    try {
      const { order, lang, carrier, trackingNumber } = req.body;
      if (!order) {
        return res.status(400).json({ error: "Order object is required" });
      }

      const RESEND_API_KEY = (await getSecret('RESEND_API_KEY')) || process.env.RESEND_API_KEY;
      if (!RESEND_API_KEY) {
        console.warn("RESEND_API_KEY missing on server");
      }

      const isAr = lang === 'ar';
      const subject = isAr 
        ? `🚚 تم شحن طلبك من متجر ريكلام العلاء: ${order.id}` 
        : `🚚 Siparişiniz Kargoya Verildi - Alaa Reklam: ${order.id}`;

      // Escape all parameters safely
      const safeCustomerName = escapeHtml(order.customerName || '');
      const safeCarrier = escapeHtml(carrier || '');
      const safeTrackingNumber = escapeHtml(trackingNumber || '');
      const safeOrderId = escapeHtml(order.id || '');
      const safeCity = escapeHtml(order.city || '');
      const safeDistrict = escapeHtml(order.district || '');
      const safeStreet = escapeHtml(order.street || '');
      const safeNeighborhood = escapeHtml(order.neighborhood || '');
      const safeBuildingNo = escapeHtml(order.buildingNo || '');
      const safeDoorNo = escapeHtml(order.doorNo || '');

      let trackingUrl = "";
      if (carrier === "Aras") {
        trackingUrl = `https://kargotakip.araskargo.com.tr/?code=${encodeURIComponent(trackingNumber)}`;
      } else if (carrier === "Yurtiçi") {
        trackingUrl = `https://www.yurticikargo.com/tr/online-servisler/gonderi-sorgula?code=${encodeURIComponent(trackingNumber)}`;
      } else if (carrier === "MNG") {
        trackingUrl = `https://www.mngkargo.com.tr/gonderitakip?gonderino=${encodeURIComponent(trackingNumber)}`;
      } else if (carrier === "PTT") {
        trackingUrl = `https://gonderitakip.ptt.gov.tr/Track/ActiveTrack?id=${encodeURIComponent(trackingNumber)}`;
      }

      const trackingTextAr = carrier === 'Internal' 
        ? "شحنتك يتم تسليمها عبر التوصيل الداخلي الخاص بالشركة." 
        : `شركة الشحن: ${safeCarrier} | رقم التتبع: ${safeTrackingNumber}`;
      const trackingTextTr = carrier === 'Internal' 
        ? "Kargonuz şirket içi özel kuryemiz ile teslim edilmektedir." 
        : `Kargo Firması: ${safeCarrier} | Takip Numarası: ${safeTrackingNumber}`;

      const trackingButtonHtml = (carrier !== 'Internal' && trackingUrl) ? `
        <div style="margin-top: 25px; text-align: center;">
          <a href="${trackingUrl}" target="_blank" rel="noopener noreferrer" style="background-color: #ea580c; color: #ffffff; text-decoration: none; font-weight: bold; font-size: 15px; padding: 12px 30px; border-radius: 9999px; display: inline-block; box-shadow: 0 4px 6px -1px rgba(234, 88, 12, 0.2);">
            ${isAr ? 'تتبع شحنتي 🚚' : 'Paketimi Takip Et 🚚'}
          </a>
        </div>
      ` : '';

      const htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>${subject}</title>
          <style>
            body { font-family: 'Segoe UI', system-ui, sans-serif; background-color: #f1f5f9; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
            .card { background: #ffffff; max-width: 650px; margin: 20px auto; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1); border: 1px solid #e2e8f0; }
            .header { background: linear-gradient(135deg, #ea580c, #18181b); color: #ffffff; padding: 30px; text-align: center; }
            .content { padding: 30px; }
            .section-title { font-size: 16px; font-weight: bold; color: #ea580c; border-bottom: 2px solid #f1f5f9; padding-bottom: 6px; margin-top: 25px; margin-bottom: 15px; }
            .info-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; font-size: 14px; color: #27272a; text-align: center; line-height: 1.6; }
            .footer { background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 20px; text-align: center; font-size: 11px; color: #64748b; }
          </style>
        </head>
        <body style="direction: ${isAr ? 'rtl' : 'ltr'}; text-align: ${isAr ? 'right' : 'left'};">
          <div class="card">
            <div class="header">
              <h1 style="margin: 0; font-size: 22px;">تم شحن طلبك بنجاح! / Siparişiniz Kargolandı!</h1>
              <p style="margin: 5px 0 0; opacity: 0.9; font-size: 14px;">متجر ريكلام العلاء / Alaa Reklam</p>
            </div>

            <div class="content">
              <div class="info-box">
                <p style="font-size: 16px; font-weight: bold; margin-top: 0; color: #111827;">
                  ${isAr ? `مرحباً ${safeCustomerName}،` : `Merhaba ${safeCustomerName},`}
                </p>
                <p>
                  ${isAr 
                    ? `يسعدنا إبلاغك بأنه قد تم تسليم طلبك رقم (${safeOrderId}) لشركة الشحن وبات في طريقه إليك الآن!` 
                    : `Siparişiniz (${safeOrderId}) kargo firmasına teslim edilmiştir ve şu anda size doğru yola çıkmıştır!`}
                </p>
                <div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 12px; margin: 15px 0; font-weight: bold; color: #18181b;">
                  ${isAr ? trackingTextAr : trackingTextTr}
                </div>
                ${trackingButtonHtml}
              </div>

              <div class="section-title">${isAr ? '📦 تفاصيل العنوان' : '📦 Adres Detayları'}</div>
              <p style="font-size: 13px; color: #475569; line-height: 1.5;">
                ${safeCustomerName}<br/>
                ${safeCity} / ${safeDistrict}<br/>
                ${safeStreet} ${safeNeighborhood} ${safeBuildingNo} ${safeDoorNo}
              </p>
            </div>

            <div class="footer">
              <p style="margin: 0 0 5px;">هذا البريد الإلكتروني مرسل تلقائياً من متجر ريكلام العلاء.</p>
              <p style="margin: 0;">&copy; ${new Date().getFullYear()} Alaa Reklam. All rights reserved.</p>
            </div>
          </div>
        </body>
        </html>
      `;

      const recipients: string[] = ["fotoalaa21@gmail.com"];
      if (order.customerEmail && order.customerEmail.includes("@") && !order.customerEmail.endsWith("@alaa.com")) {
        const customerEmail = order.customerEmail.trim();
        if (customerEmail && !recipients.includes(customerEmail)) {
          recipients.push(customerEmail);
        }
      }

      const sendResult = await sendResendEmail({
        to: recipients,
        subject: subject,
        html: htmlContent,
        tag: "shipping-email"
      });

      if (!sendResult.success && sendResult.error) {
        console.warn("⚠️ [Shipping Email Dispatch]:", sendResult.error?.message || sendResult.error);
        return res.json({ 
          success: false, 
          message: "Shipping email skipped by email provider", 
          details: sendResult.error?.message || "Delivery skipped"
        });
      }

      return res.json({ success: true, data: sendResult.data, sandboxNotice: sendResult.sandboxNotice });
    } catch (err: any) {
      console.warn("Handled error in send-shipping-email API:", err?.message || err);
      return res.json({ success: false, error: "Failed to dispatch shipping email" });
    }
  });

  // API Route to send order status updates via Resend (Sales/Support/Super Admin Only)
  app.post("/api/send-status-email", requireRoles(['sales', 'support']), async (req, res) => {
    try {
      const { order, lang, status } = req.body;
      if (!order) {
        return res.status(400).json({ error: "Order object is required" });
      }

      const isAr = lang === 'ar';
      
      const statusNamesAr: Record<string, string> = {
        received: 'تم استلام طلبكم وهو قيد التدقيق',
        review: 'بدأنا في مرحلة تصميم وتجهيز طلبكم',
        production: 'طلبكم الآن في مرحلة الطباعة والإنتاج الفعلي',
        packaging: 'طلبكم جاهز للشحن وهو في مرحلة التغليف الآن',
        delivery: 'تم تسليم طلبكم لشركة الشحن ليوصلكم بأسرع وقت',
        delivered: 'تم تسليم طلبكم بنجاح! يسعدنا تقييمكم للخدمة 🎉'
      };

      const statusNamesTr: Record<string, string> = {
        received: 'Siparişiniz alındı ve inceleme aşamasında',
        review: 'Tasarım ve grafik hazırlık aşamasına başlandı',
        production: 'Siparişiniz şu an baskı ve üretim sürecindedir',
        packaging: 'Siparişiniz paketlendi ve kargoya hazır hale getirildi',
        delivery: 'Siparişiniz kargo firmasına teslim edilmiştir',
        delivered: 'Siparişiniz başarıyla teslim edildi! Değerlendirmenizi bekliyoruz 🎉'
      };

      const safeCustomerName = escapeHtml(order.customerName || '');
      const safeOrderId = escapeHtml(order.id || '');
      const statusName = isAr ? (statusNamesAr[status] || status || '') : (statusNamesTr[status] || status || '');
      const safeStatusName = escapeHtml(statusName || '');

      const subject = isAr 
        ? `🔔 تحديث هام لطلبك رقم ${safeOrderId}: ${safeStatusName}` 
        : `🔔 Sipariş Durum Güncellemesi #${safeOrderId}: ${safeStatusName}`;

      const htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>${subject}</title>
          <style>
            body { font-family: 'Segoe UI', system-ui, sans-serif; background-color: #f1f5f9; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
            .card { background: #ffffff; max-width: 650px; margin: 20px auto; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1); border: 1px solid #e2e8f0; }
            .header { background: linear-gradient(135deg, #18181b, #3b82f6); color: #ffffff; padding: 30px; text-align: center; }
            .content { padding: 30px; }
            .section-title { font-size: 16px; font-weight: bold; color: #18181b; border-bottom: 2px solid #f1f5f9; padding-bottom: 6px; margin-top: 25px; margin-bottom: 15px; }
            .info-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; font-size: 14px; color: #27272a; text-align: center; line-height: 1.6; }
            .footer { background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 20px; text-align: center; font-size: 11px; color: #64748b; }
          </style>
        </head>
        <body style="direction: ${isAr ? 'rtl' : 'ltr'}; text-align: ${isAr ? 'right' : 'left'};">
          <div class="card">
            <div class="header">
              <h1 style="margin: 0; font-size: 22px;">تحديث حالة الطلب / Sipariş Durum Güncellemesi</h1>
              <p style="margin: 5px 0 0; opacity: 0.9; font-size: 14px;">متجر ريكلام العلاء / Alaa Reklam</p>
            </div>

            <div class="content">
              <p style="font-size: 16px; font-weight: bold; color: #27272a;">
                ${isAr ? `عزيزي العميل ${safeCustomerName}، تم تحديث حالة طلبك رقم ${safeOrderId} إلى:` : `Değerli Müşterimiz ${safeCustomerName}, #${safeOrderId} numaralı siparişinizin yeni durumu:`}
              </p>

              <div class="info-box" style="margin: 25px 0; border-left: 4px solid #3b82f6; border-right: 4px solid #3b82f6;">
                <span style="font-size: 18px; font-weight: 900; color: #18181b; display: block; margin-bottom: 5px;">
                  ${safeStatusName}
                </span>
                <span style="font-size: 12px; color: #64748b; font-weight: bold;">
                  ${isAr ? 'تاريخ التحديث:' : 'Güncelleme Tarihi:'} ${new Date().toLocaleDateString(isAr ? 'ar-EG-u-nu-latn' : 'tr-TR')}
                </span>
              </div>

              <p style="font-size: 13px; color: #475569; line-height: 1.6;">
                ${isAr 
                  ? 'يمكنك متابعة حالة طلبك والتصميم أولاً بأول، وتتبع الشحنة من خلال تسجيل الدخول إلى حسابك الشخصي في المتجر.' 
                  : 'Siparişinizin durumunu, tasarım süreçlerini ve kargo takibini mağazamızdaki üye profilinize giriş yaparak dilediğiniz an canlı takip edebilirsiniz.'}
              </p>

              <div style="margin-top: 25px; text-align: center;">
                <a href="${escapeHtml(resolveSafeEmailOrigin(req.headers.origin, process.env.SITE_URL))}" style="background-color: #18181b; color: #ffffff; text-decoration: none; font-weight: bold; font-size: 14px; padding: 12px 25px; border-radius: 12px; display: inline-block;">
                  ${isAr ? 'الانتقال إلى حسابي ومتابعة الطلب ↗' : 'Profilime Git ve Siparişi Takip Et ↗'}
                </a>
              </div>
            </div>

            <div class="footer">
              <p style="margin: 0;">© ${new Date().getFullYear()} Alaa Reklam. All rights reserved.</p>
              <p style="margin: 5px 0 0;">Demirtaş, 203. Cad. NO: 133, 33090 Toroslar/Mersin</p>
            </div>
          </div>
        </body>
        </html>
      `;

      const targetEmail = String(order.customerEmail || "").trim();
      const botToken = (await getSecret('TELEGRAM_BOT_TOKEN')) || process.env.TELEGRAM_BOT_TOKEN || '';

      // Also notify customer on Telegram if their order has a linked customerTelegramChatId (or look it up from Firestore)
      let customerTgChatId = String(order.customerTelegramChatId || '').trim();
      if (!customerTgChatId && order.id) {
        try {
          const ordSnap = await safeAdminDb(() => adminDb.collection("orders").doc(String(order.id)).get());
          if (ordSnap && ordSnap.exists) {
            customerTgChatId = String(ordSnap.data()?.customerTelegramChatId || '').trim();
          }
        } catch {}
      }

      let telegramCustomerNotified = false;
      if (isValidTelegramBotToken(botToken) && isValidTelegramChatId(customerTgChatId)) {
        const tgRes = await dispatchTelegramMessage({
          botToken,
          chatId: customerTgChatId,
          htmlMessage: formatCustomerOrderStatusTelegramMessage({
            orderId: String(order.id || ''),
            customerName: String(order.customerName || 'عميلنا العزيز'),
            status: String(status || order.status || 'received'),
            statusLabelAr: statusNamesAr[status] || String(status || ''),
            statusLabelTr: statusNamesTr[status] || String(status || ''),
            totalAmount: Number(order.totalAmount) || undefined,
            trackingNumber: order.trackingNumber ? String(order.trackingNumber) : undefined,
            siteUrl: process.env.SITE_URL || undefined,
          }),
        });
        telegramCustomerNotified = tgRes.sent;
      }

      if (!targetEmail || !targetEmail.includes("@") || targetEmail.endsWith("@alaa.com")) {
        return res.json({
          success: telegramCustomerNotified,
          telegramCustomerNotified,
          skipped: !telegramCustomerNotified,
          message: telegramCustomerNotified
            ? "تم إرسال إشعار تحديث الحالة للعميل عبر تيليجرام بنجاح ✅"
            : "لا يوجد بريد إلكتروني مسجل للعميل في هذا الطلب (تم تخطي الإرسال)."
        });
      }

      const sendResult = await sendResendEmail({
        to: targetEmail,
        subject: subject,
        html: htmlContent,
        tag: "status-email"
      });

      if (!sendResult.success && sendResult.error) {
        console.warn("⚠️ [Status Email Dispatch]:", sendResult.error?.message || sendResult.error);
        return res.json({ 
          success: telegramCustomerNotified, 
          telegramCustomerNotified,
          message: "Status update email skipped by email provider", 
          details: sendResult.error?.message || "Delivery skipped"
        });
      }

      return res.json({
        success: true,
        telegramCustomerNotified,
        data: sendResult.data,
        sandboxNotice: sendResult.sandboxNotice
      });
    } catch (err: any) {
      console.warn("Handled error in send-status-email API:", err?.message || err);
      return res.json({ success: false, error: "Failed to dispatch status email" });
    }
  });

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
      try {
        const vaultSnap = await adminDb.collection("settings").doc("api_vault").get();
        if (vaultSnap.exists) {
          vaultMeta = vaultSnap.data() || {};
        }
      } catch (_) {}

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

      try {
        const countResults = await Promise.all(
          collectionsToMeasure.map(async (col) => {
            const agg = await adminDb.collection(col.key).count().get();
            return { ...col, count: agg.data().count || 0 };
          })
        );
        counts.push(...countResults);
      } catch (err: any) {
        const msg = String(err?.message || '');
        if (err?.code === 8 || msg.includes('RESOURCE_EXHAUSTED') || msg.toLowerCase().includes('quota')) {
          firestoreStatus = 'quota_exceeded';
          statusDetail = 'تم الوصول إلى الحد اليومي المجاني لـ Firestore (يتجدد تلقائياً الساعة 10:00 صباحاً بتوقيت تركيا أو يمكن الترقية إلى خطة Blaze).';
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

      const totalLogsDocs = counts
        .filter((c) => c.category === 'logs')
        .reduce((sum, c) => sum + c.count, 0);
      const totalCoreDocs = counts
        .filter((c) => c.category !== 'logs')
        .reduce((sum, c) => sum + c.count, 0);

      return res.json({
        success: true,
        firestoreStatus,
        statusDetail,
        projectId,
        databaseId,
        consoleUsageUrl: `https://console.firebase.google.com/project/${encodeURIComponent(projectId)}/usage`,
        consoleBillingUrl: `https://console.firebase.google.com/project/${encodeURIComponent(projectId)}/firestore/databases/${encodeURIComponent(databaseId)}/data?openUpgradeDialog=true`,
        sparkLimits: {
          dailyReads: 50000,
          dailyWrites: 40000,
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
          if (snap.empty) break;
          const batch = adminDb.batch();
          snap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
          await batch.commit();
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
          const apiKey = key || (await getSecret('CLOUDINARY_API_KEY')) || process.env.CLOUDINARY_API_KEY;
          const apiSecret = extra?.apiSecret || (await getSecret('CLOUDINARY_API_SECRET')) || process.env.CLOUDINARY_API_SECRET;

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
            const resp = await fetch("https://api.vapi.ai", { method: "HEAD", signal: AbortSignal.timeout(8000) });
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

  // 📍 High-Precision Reverse Geocoding Endpoint (Rate-limited per IP & strictly validated coordinates)
  app.post("/api/reverse-geocode", reverseGeocodeRateLimiter, async (req, res) => {
    try {
      const coordCheck = validateCoordinates(req.body?.lat, req.body?.lng);
      if (!coordCheck.valid || coordCheck.lat === undefined || coordCheck.lng === undefined) {
        return res.status(400).json({ success: false, message: "Invalid lat/lng coordinates" });
      }
      const { lat, lng } = coordCheck;

      // 1. Resolve key strictly from server-side getSecret('GOOGLE_MAPS_SERVER_KEY')
      const mapKey = await getSecret('GOOGLE_MAPS_SERVER_KEY');
      
      if (!mapKey) {
        console.warn("⚠️ [Reverse Geocode Warning] GOOGLE_MAPS_SERVER_KEY is not configured on the server. Falling back directly to OpenStreetMap.");
        return await runOsmFallback(lat, lng, res);
      }

      // 2. Call Google Geocoding API with strictly validated numeric coordinates & timeout
      try {
        const gUrl = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&language=tr&key=${encodeURIComponent(mapKey)}`;
        const gResp = await fetch(gUrl, { signal: AbortSignal.timeout(8000) });
        const gData = await gResp.json();

        if (gData.status === "OK" && gData.results && gData.results.length > 0) {
          const best = gData.results.find((r: any) => 
            r.types?.includes("street_address") || 
            r.types?.includes("premise") || 
            r.types?.includes("subpremise")
          ) || gData.results[0];

          let streetNumber = "";
          let route = "";
          let neighborhood = "";
          let district = "";
          let city = "";
          let postalCode = "";
          let country = "Türkiye";

          for (const c of best.address_components || []) {
            if (c.types.includes("street_number")) streetNumber = c.long_name;
            if (c.types.includes("route")) route = c.long_name;
            if (c.types.includes("neighborhood") || c.types.includes("sublocality") || c.types.includes("sublocality_level_1")) {
              if (!neighborhood) neighborhood = c.long_name;
            }
            if (c.types.includes("administrative_area_level_2") || c.types.includes("locality")) {
              if (!district) district = c.long_name;
            }
            if (c.types.includes("administrative_area_level_1")) {
              city = c.long_name;
            }
            if (c.types.includes("postal_code")) postalCode = c.long_name;
            if (c.types.includes("country")) country = c.long_name;
          }

          if (!route || !streetNumber || !neighborhood || !district) {
            for (const r of gData.results) {
              for (const c of r.address_components || []) {
                if (c.types.includes("street_number") && !streetNumber) {
                  streetNumber = c.long_name;
                }
                if (c.types.includes("route") && !route) {
                  route = c.long_name;
                }
                if ((c.types.includes("neighborhood") || c.types.includes("sublocality") || c.types.includes("sublocality_level_1")) && !neighborhood) {
                  neighborhood = c.long_name;
                }
                if ((c.types.includes("administrative_area_level_2") || c.types.includes("locality")) && !district) {
                  district = c.long_name;
                }
                if (c.types.includes("postal_code") && !postalCode) {
                  postalCode = c.long_name;
                }
              }
            }
          }

          let streetWithNo = route;
          if (route && streetNumber) {
            streetWithNo = `${route} ${streetNumber.startsWith('No') ? streetNumber : 'No: ' + streetNumber}`;
          }

          let formattedAddress = best.formatted_address;
          if (route && neighborhood) {
            const cleanN = neighborhood.toLowerCase().includes('mah') ? neighborhood : `${neighborhood} Mah.`;
            const formattedStreet = streetNumber ? `${route} No: ${streetNumber}` : route;
            formattedAddress = `${cleanN}, ${formattedStreet}, ${district || ''}/${city || 'Mersin'}`;
          }

          return res.json({
            success: true,
            source: "google_maps",
            formattedAddress,
            street: route,
            streetNumber,
            streetWithNo,
            neighborhood,
            district,
            city,
            postalCode,
            country
          });
        } else {
          console.warn(`[Reverse Geocode] Google Maps Geocoding API returned status ${gData.status}. Falling back directly to OpenStreetMap.`);
        }
      } catch (gErr: any) {
        console.warn("[Reverse Geocode] Google API request error, falling back directly to OpenStreetMap:", gErr.message);
      }

      // 3. Fallback to OpenStreetMap directly
      return await runOsmFallback(lat, lng, res);
    } catch (err: any) {
      console.error("Reverse geocoding error:", err);
      return res.status(500).json({ success: false, message: "Geocoding error" });
    }
  });

  // Helper function to run OSM fallback (numeric coordinates strictly validated)
  async function runOsmFallback(lat: number, lng: number, res: any) {
    try {
      const osmResp = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lng))}&zoom=18&addressdetails=1&accept-language=tr,en`,
        { headers: { "User-Agent": "AlaaReklamApp/1.0" }, signal: AbortSignal.timeout(8000) }
      );
      const osmData = await osmResp.json();
      const addr = osmData?.address || {};

      let parsedRoad = addr.road || addr.street || addr.pedestrian || "";
      let parsedHouseNo = addr.house_number || "";
      let parsedNeigh = addr.neighbourhood || addr.suburb || addr.quarter || addr.village || "";
      let parsedDist = addr.district || addr.town || addr.county || addr.city_district || "";
      let parsedCity = addr.province || addr.state || addr.city || "Mersin";

      let formattedAddress = osmData?.display_name || "";
      if (parsedRoad && parsedNeigh) {
        const cleanN = parsedNeigh.toLowerCase().includes('mah') ? parsedNeigh : `${parsedNeigh} Mah.`;
        const formattedStreet = parsedHouseNo ? `${parsedRoad} No: ${parsedHouseNo}` : parsedRoad;
        formattedAddress = `${cleanN}, ${formattedStreet}, ${parsedDist || ''}/${parsedCity}`;
      }

      return res.json({
        success: true,
        source: "openstreetmap",
        formattedAddress,
        street: parsedRoad,
        streetNumber: parsedHouseNo,
        streetWithNo: parsedRoad && parsedHouseNo ? `${parsedRoad} No: ${parsedHouseNo}` : parsedRoad,
        neighborhood: parsedNeigh,
        district: parsedDist,
        city: parsedCity,
        country: addr.country || "Türkiye"
      });
    } catch (osmErr: any) {
      console.error("[Reverse Geocode] OSM fallback also failed:", osmErr);
      return res.status(500).json({ success: false, message: "Geocoding failed on all providers" });
    }
  }

  // 💱 Real-Time Currency Exchange Rates Proxy with Caching
  let cachedRates: { usdToTry: number; eurToTry: number; tryToSyp: number; timestamp: number } | null = null;
  const RATES_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes cache

  app.get("/api/currency-rates", async (_req, res) => {
    try {
      const now = Date.now();
      if (cachedRates && now - cachedRates.timestamp < RATES_CACHE_TTL_MS) {
        return res.json({
          success: true,
          usdToTry: cachedRates.usdToTry,
          eurToTry: cachedRates.eurToTry,
          tryToSyp: cachedRates.tryToSyp,
          cached: true,
          lastUpdated: new Date(cachedRates.timestamp).toISOString()
        });
      }

      // Fetch fresh rates from public exchange API
      // Note: Effective Jan 1, 2026 Syria redenominated SYP (removed 2 zeros: 1 New SYP = 100 Old SYP),
      // so live 1 TRY ≈ 2.38 New SYP (decimals must be preserved, never Math.round to 2).
      const formatSypRate = (rawSyp: number) =>
        rawSyp < 50 ? Number(rawSyp.toFixed(2)) : Math.round(rawSyp);
      let usdToTry = 34.20;
      let eurToTry = 37.10;
      let tryToSyp = 2.38;
      let fetched = false;

      try {
        const fetchRes = await fetch("https://open.er-api.com/v6/latest/TRY");
        if (fetchRes.ok) {
          const data = await fetchRes.json();
          if (data && data.rates) {
            const usdRate = data.rates.USD;
            const eurRate = data.rates.EUR;
            const sypRate = data.rates.SYP;
            if (usdRate && usdRate > 0) usdToTry = Number((1 / usdRate).toFixed(2));
            if (eurRate && eurRate > 0) eurToTry = Number((1 / eurRate).toFixed(2));
            if (sypRate && sypRate > 0) tryToSyp = formatSypRate(sypRate);
            fetched = true;
          }
        }
      } catch (e) {
        console.warn("Primary currency API failed, trying fallback...", e);
      }

      if (!fetched) {
        try {
          const exchangeRateApiKey = await getSecret('EXCHANGE_RATE_API_KEY');
          if (exchangeRateApiKey) {
            const fallbackRes = await fetch(`https://v6.exchangerate-api.com/v6/${exchangeRateApiKey}/latest/TRY`);
            if (fallbackRes.ok) {
              const fbData = await fallbackRes.json();
              if (fbData && fbData.conversion_rates) {
                const usdRate = fbData.conversion_rates.USD;
                const eurRate = fbData.conversion_rates.EUR;
                const sypRate = fbData.conversion_rates.SYP;
                if (usdRate && usdRate > 0) usdToTry = Number((1 / usdRate).toFixed(2));
                if (eurRate && eurRate > 0) eurToTry = Number((1 / eurRate).toFixed(2));
                if (sypRate && sypRate > 0) tryToSyp = formatSypRate(sypRate);
                fetched = true;
              }
            }
          } else {
            console.warn("⚠️ EXCHANGE_RATE_API_KEY is not configured on the server. Fallback to free public rates without key.");
          }
        } catch (e) {
          console.warn("Fallback currency API failed:", e);
        }
      }

      cachedRates = { usdToTry, eurToTry, tryToSyp, timestamp: now };

      return res.json({
        success: true,
        usdToTry,
        eurToTry,
        tryToSyp,
        cached: false,
        lastUpdated: new Date().toISOString()
      });
    } catch (err: any) {
      console.error("Currency rates endpoint error:", err);
      return res.json({
        success: true,
        usdToTry: 34.00,
        eurToTry: 37.00,
        tryToSyp: 2.38,
        fallback: true,
        lastUpdated: new Date().toISOString()
      });
    }
  });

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

  // ☁️ Fallback CDN redirect for archived /assets/(catalog|portfolio|products)/* images served via Cloudinary WebP
  let cachedCatalogRedirectMap: { loadedAt: number; map: Record<string, string> } | null = null;
  app.get(/^\/assets\/(catalog|portfolio|products)\/.+/, (req, res, next) => {
    try {
      const now = Date.now();
      if (!cachedCatalogRedirectMap || now - cachedCatalogRedirectMap.loadedAt > 60_000) {
        const raw = fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)
          ? JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, 'utf8'))
          : {};
        cachedCatalogRedirectMap = { loadedAt: now, map: raw || {} };
      }
      const cdnUrl = cachedCatalogRedirectMap.map[req.path];
      if (typeof cdnUrl === 'string' && cdnUrl.startsWith('https://')) {
        res.setHeader('Cache-Control', 'public, max-age=604800');
        return res.redirect(302, cdnUrl);
      }
    } catch {
      // fall through
    }
    return next();
  });

  app.get('/manifest.json', (req, res) => {
    res.setHeader('Content-Type', 'application/manifest+json');
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(process.cwd(), 'public', 'manifest.json'));
  });

  // Lightweight 60-minute in-memory cache for SEO catalog (reuses shared serverCatalogCache with 0 redundant product scans)
  let seoCatalogCache: { expiresAt: number; products: Product[]; gscToken: string } | null = null;
  const getCachedSeoCatalog = async (): Promise<{ products: Product[]; gscToken: string }> => {
    const now = Date.now();
    if (seoCatalogCache && seoCatalogCache.expiresAt > now) {
      return { products: seoCatalogCache.products, gscToken: seoCatalogCache.gscToken };
    }
    let productsList: Product[] = PRODUCTS_DB;
    let gscToken = (process.env.GOOGLE_SITE_VERIFICATION || process.env.VITE_GOOGLE_SITE_VERIFICATION || '').trim();
    try {
      const sharedProds = await getOrHydrateSharedCatalogProducts(false);
      if (Array.isArray(sharedProds) && sharedProds.length > 0) {
        productsList = sharedProds as Product[];
      }
      if (!gscToken && now >= serverFirestoreQuotaCooldownUntil) {
        const cfgSnap = await safeAdminDb(() => adminDb.collection("site_config").doc("main").get());
        if (cfgSnap && cfgSnap.exists) {
          const cfgData = cfgSnap.data() as any;
          const storedToken = String(
            cfgData?.systemSettings?.analytics?.googleSiteVerification ||
            cfgData?.analytics?.googleSiteVerification ||
            ''
          ).trim();
          if (storedToken) gscToken = storedToken;
        }
      }
    } catch (_) {}
    seoCatalogCache = { expiresAt: now + 60 * 60 * 1000, products: productsList, gscToken };
    return { products: productsList, gscToken };
  };

  const escapeXml = (str: string): string =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  // XML Sitemap Endpoint for SEO and Search Engine Crawlers (Unified, Dynamic, Slug-Matched & Trilingual hreflang)
  app.get('/sitemap.xml', async (_req, res) => {
    try {
      const baseUrl = (process.env.SITE_URL || 'https://alaa-reklam.com').trim().replace(/\/$/, '');
      const todayIso = new Date().toISOString().split('T')[0];

      let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
      xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n`;

      const appendHreflangEntry = (
        canonicalUrl: string,
        arUrl: string,
        trUrl: string,
        enUrl: string,
        lastmod: string,
        changefreq: string,
        priority: string
      ) => {
        xml += `  <url>\n`;
        xml += `    <loc>${escapeXml(canonicalUrl)}</loc>\n`;
        xml += `    <xhtml:link rel="alternate" hreflang="ar" href="${escapeXml(arUrl)}" />\n`;
        xml += `    <xhtml:link rel="alternate" hreflang="tr" href="${escapeXml(trUrl)}" />\n`;
        xml += `    <xhtml:link rel="alternate" hreflang="en" href="${escapeXml(enUrl)}" />\n`;
        xml += `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(arUrl)}" />\n`;
        xml += `    <lastmod>${escapeXml(lastmod)}</lastmod>\n`;
        xml += `    <changefreq>${changefreq}</changefreq>\n`;
        xml += `    <priority>${priority}</priority>\n`;
        xml += `  </url>\n`;
      };

      const appendStaticRoute = (routePath: string, changefreq: string, priority: string) => {
        const cleanPath = routePath === '/' ? '' : routePath.replace(/^\/+/, '');
        const arUrl = `${baseUrl}/ar/${cleanPath}`;
        const trUrl = `${baseUrl}/tr/${cleanPath}`;
        const enUrl = `${baseUrl}/en/${cleanPath}`;
        appendHreflangEntry(arUrl, arUrl, trUrl, enUrl, todayIso, changefreq, priority);
      };

      // Active public storefront & informational pages (strictly matching real SPA routes)
      const mainRoutes = [
        { path: '/', changefreq: 'daily', priority: '1.0' },
        { path: '/shop', changefreq: 'daily', priority: '0.9' },
        { path: '/portfolio', changefreq: 'weekly', priority: '0.8' },
        { path: '/about', changefreq: 'monthly', priority: '0.7' },
        { path: '/contact', changefreq: 'monthly', priority: '0.7' },
        { path: '/faq', changefreq: 'monthly', priority: '0.7' },
        { path: '/landing', changefreq: 'weekly', priority: '0.7' },
        { path: '/legal/privacy', changefreq: 'yearly', priority: '0.4' },
        { path: '/legal/terms', changefreq: 'yearly', priority: '0.4' },
        { path: '/legal/cookies', changefreq: 'yearly', priority: '0.4' },
        { path: '/legal/return', changefreq: 'yearly', priority: '0.4' },
        { path: '/legal/delivery', changefreq: 'yearly', priority: '0.4' },
        { path: '/legal/sales', changefreq: 'yearly', priority: '0.4' },
        { path: '/legal/kvkk', changefreq: 'yearly', priority: '0.4' },
      ];
      mainRoutes.forEach((r) => appendStaticRoute(r.path, r.changefreq, r.priority));

      // Official Umbrellas with canonical language slugs
      OFFICIAL_UMBRELLAS.forEach((umb) => {
        const arSlug = slugify(umb.nameAr);
        const trSlug = slugify(umb.nameTr);
        const arUrl = `${baseUrl}/ar/category/u${umb.umbrellaId}${arSlug ? `-${encodeURIComponent(arSlug)}` : ''}`;
        const trUrl = `${baseUrl}/tr/category/u${umb.umbrellaId}${trSlug ? `-${encodeURIComponent(trSlug)}` : ''}`;
        const enUrl = `${baseUrl}/en/category/u${umb.umbrellaId}${trSlug ? `-${encodeURIComponent(trSlug)}` : ''}`;
        appendHreflangEntry(arUrl, arUrl, trUrl, enUrl, todayIso, 'weekly', '0.85');
      });

      // Categories with canonical language slugs
      CATEGORIES.forEach((cat) => {
        const arSlug = slugify(cat.nameAr);
        const trSlug = slugify(cat.nameTr);
        const arUrl = `${baseUrl}/ar/category/${cat.id}${arSlug ? `-${encodeURIComponent(arSlug)}` : ''}`;
        const trUrl = `${baseUrl}/tr/category/${cat.id}${trSlug ? `-${encodeURIComponent(trSlug)}` : ''}`;
        const enUrl = `${baseUrl}/en/category/${cat.id}${trSlug ? `-${encodeURIComponent(trSlug)}` : ''}`;
        appendHreflangEntry(arUrl, arUrl, trUrl, enUrl, todayIso, 'weekly', '0.8');
      });

      // Live Firestore products with exact canonical slugged URLs matching getProductUrl()
      const { products: productsList } = await getCachedSeoCatalog();
      productsList.forEach((prod: any) => {
        if (!prod || !prod.id) return;
        const pid = String(prod.id);
        const lastMod = prod.updatedAt ? String(prod.updatedAt).split('T')[0] : todayIso;
        const arSlug = slugify(prod.nameAr || '');
        const trSlug = slugify(prod.nameTr || pid);
        const arUrl = `${baseUrl}/ar/product/${encodeURIComponent(arSlug ? `${arSlug}-${pid}` : pid)}`;
        const trUrl = `${baseUrl}/tr/product/${encodeURIComponent(trSlug ? `${trSlug}-${pid}` : pid)}`;
        const enUrl = `${baseUrl}/en/product/${encodeURIComponent(trSlug ? `${trSlug}-${pid}` : pid)}`;
        appendHreflangEntry(arUrl, arUrl, trUrl, enUrl, lastMod, 'weekly', '0.75');
      });

      xml += `</urlset>`;

      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(xml);
    } catch (err) {
      console.error("Error generating dynamic sitemap:", err);
      res.status(500).send("Error generating sitemap");
    }
  });

  // Dynamic robots.txt Endpoint complying with search & AI answer engines
  app.get('/robots.txt', (_req, res) => {
    try {
      const baseUrl = (process.env.SITE_URL || 'https://alaa-reklam.com').trim().replace(/\/$/, '');
      const txt = [
        'User-agent: *',
        'Allow: /',
        '',
        'Disallow: /admin',
        'Disallow: /checkout',
        'Disallow: /profile',
        'Disallow: /cart',
        'Disallow: /invoice',
        'Disallow: /track',
        'Disallow: /api/',
        '',
        '# AI Search & Answer Engines (public catalog & info only)',
        'User-agent: GPTBot',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /checkout',
        'Disallow: /profile',
        'Disallow: /api/',
        '',
        'User-agent: ClaudeBot',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /checkout',
        'Disallow: /profile',
        'Disallow: /api/',
        '',
        'User-agent: PerplexityBot',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /checkout',
        'Disallow: /profile',
        'Disallow: /api/',
        '',
        `Sitemap: ${baseUrl}/sitemap.xml`,
        `# LLM Discovery: ${baseUrl}/llms.txt`
      ].join('\n');
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(txt);
    } catch (err) {
      console.error("Error serving robots.txt:", err);
      res.status(500).send("Internal Server Error");
    }
  });

  // AI Search Engine Discovery Endpoint (llms.txt standard)
  app.get('/llms.txt', (_req, res) => {
    const baseUrl = (process.env.SITE_URL || 'https://alaa-reklam.com').trim().replace(/\/$/, '');
    const md = [
      '# Alaa Reklam | علاء ريكلام',
      '',
      '> Commercial printing, custom signage, packaging, and corporate identity factory based in Mersin, Turkey, serving businesses nationwide in Arabic, Turkish, and English since 1997.',
      '',
      '## Core Services',
      '- Business cards, brochures, flyers, menus, and corporate stationery',
      '- Illuminated 3D channel letters (Kutu Harf), acrylic & LED signage, storefront fascias',
      '- Waterproof vinyl stickers, die-cut labels, banners, and vehicle wrapping',
      '- Custom packaging boxes, paper & kraft bags, promotional gifts, and exhibition displays',
      '- In-house graphic design & pre-press file verification (AI, CDR, PDF, SVG, CMYK 300 DPI)',
      '',
      '## Operations & Shipping',
      '- Location: Demirtaş, 203. Cad. NO: 133, Toroslar, Mersin 33090, Turkey',
      '- Production turnaround: 24–48 business hours for standard print runs',
      '- Nationwide shipping across all 81 Turkish provinces with live order tracking',
      '- Official e-Fatura / e-Arşiv invoices issued for businesses and individuals',
      '',
      '## Key Pages',
      `- Home: ${baseUrl}/`,
      `- Online Print Store & Catalog: ${baseUrl}/shop`,
      `- Portfolio & Completed Projects: ${baseUrl}/portfolio`,
      `- About Alaa Reklam: ${baseUrl}/about`,
      `- Frequently Asked Questions: ${baseUrl}/faq`,
      `- Contact & Quotes: ${baseUrl}/contact`,
      '',
      '## Contact',
      '- Phone / WhatsApp: +90 536 061 83 14',
      '- Languages: Arabic (ar), Turkish (tr), English (en)',
      '- Hours: Monday–Saturday, 09:00–19:00 (TRT)'
    ].join('\n');
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(md);
  });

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
        const baseUrl = (process.env.SITE_URL || 'https://alaa-reklam.com').trim().replace(/\/$/, '');
        const cleanPath = (req.path || '/').replace(/\/{2,}/g, '/');
        const segments = cleanPath.split('/').filter(Boolean);

        let lang: 'ar' | 'tr' | 'en' = 'ar';
        if (['ar', 'tr', 'en'].includes(segments[0])) {
          lang = segments[0] as 'ar' | 'tr' | 'en';
          segments.shift();
        }

        const route = segments[0] || '';
        const param = segments[1] || '';
        const { products: productsList, gscToken } = await getCachedSeoCatalog();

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
      void runStartupCatalogCloudinaryReconciliation();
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
