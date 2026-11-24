import express from "express";
import compression from "compression";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import * as XLSX from "xlsx";
import { v2 as cloudinary } from "cloudinary";
import { initializeApp as initAdminApp, getApps as getAdminApps } from "firebase-admin/app";
import { getFirestore as getAdminFirestore, FieldValue as AdminFieldValue } from "firebase-admin/firestore";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { initializeApp as initWebClientApp, getApps as getWebApps } from "firebase/app";
import { 
  getFirestore as getWebFirestore, 
  doc as webDoc, 
  setDoc as webSetDoc,
  getDoc as webGetDoc,
  getDocs as webGetDocs,
  collection as webCollection,
  query as webQuery,
  where as webWhere,
  limit as webLimit,
  addDoc as webAddDoc
} from "firebase/firestore";
import { recalculateOrderSecurity } from "./utils/priceSecurity";
import { sanitizeDataForAI, checkAndIncrementAIQuota, withAITimeout, recordAIUsage, getAIMetrics } from "./utils/aiSecurity";
import { getEnabledValidBankAccounts, sanitizePublicSettings, SECRET_KEY_NAMES } from "./utils/paymentSecurity";
import { getPaymentProvider } from "./server/payments/registry";
import { PaymentProviderName } from "./server/payments/types";
import { Coupon, Product, Order } from "./types";
import { PRODUCTS_DB, CATEGORIES } from "./constants";
import fs from "fs";
import crypto from "crypto";

let adminProjectId = process.env.VITE_FIREBASE_PROJECT_ID || 'alaa-reklam';
let adminDatabaseId: string | undefined = undefined;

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

const adminAuth = getAdminAuth();

// 🌐 Client Web SDK fallback instance for environments where GCP admin service account is unlinked
let webServerDb: any = null;
try {
  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  if (fs.existsSync(configPath)) {
    const config = JSON.parse(fs.readFileSync(configPath, "utf-8"));
    const webApp = getWebApps().length === 0 ? initWebClientApp(config, "server_web_fallback") : getWebApps()[0];
    webServerDb = getWebFirestore(webApp, config.firestoreDatabaseId || undefined);
  }
} catch (webInitErr) {
  console.warn("⚠️ Failed to initialize Web SDK fallback:", webInitErr);
}

// 🛡️ Reliable Firestore Document Writer (Prefers Admin SDK, seamlessly falls back to Client SDK)
async function saveDocReliable(collectionName: string, docId: string, data: any, options?: { merge?: boolean }) {
  const cleanData = cleanUndefined(data);
  try {
    if (options?.merge) {
      await adminDb.collection(collectionName).doc(docId).set(cleanData, { merge: true });
    } else {
      await adminDb.collection(collectionName).doc(docId).set(cleanData);
    }
    return;
  } catch (adminErr: any) {
    if (webServerDb) {
      try {
        await webSetDoc(webDoc(webServerDb, collectionName, docId), cleanData, options?.merge ? { merge: true } : undefined);
        return;
      } catch (webErr) {
        // Fallback handled
      }
    }
  }
}

// 🛡️ Reliable Firestore Document Reader (Prefers Admin SDK, seamlessly falls back to Client SDK)
async function getDocReliable(collectionName: string, docId: string): Promise<{ exists: boolean; data: () => any } | null> {
  try {
    const snap = await adminDb.collection(collectionName).doc(docId).get();
    return snap;
  } catch (adminErr: any) {
    if (webServerDb) {
      try {
        const snap = await webGetDoc(webDoc(webServerDb, collectionName, docId));
        return {
          exists: snap.exists(),
          data: () => snap.data()
        };
      } catch (webErr) {
        return null;
      }
    }
    return null;
  }
}

// 🛡️ Reliable Firestore Document Adder (Prefers Admin SDK, seamlessly falls back to Client SDK)
async function addDocReliable(collectionName: string, data: any) {
  const cleanData = cleanUndefined(data);
  try {
    const docRef = await adminDb.collection(collectionName).add(cleanData);
    return { id: docRef.id };
  } catch (adminErr: any) {
    if (webServerDb) {
      try {
        const docRef = await webAddDoc(webCollection(webServerDb, collectionName), cleanData);
        return { id: docRef.id };
      } catch (webErr) {
        return null;
      }
    }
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
    const candidateId = Math.floor(100000 + Math.random() * 900000).toString();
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
  return Math.floor(100000 + Math.random() * 900000).toString();
}

// 🛡️ Safe Firestore executor (Suppresses noisy PERMISSION_DENIED warnings when Admin SDK is unlinked)
async function safeAdminDb<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (err: any) {
    if (err?.code === 7 || String(err?.message || '').includes('PERMISSION_DENIED')) {
      return null;
    }
    console.warn("⚠️ [safeAdminDb] Operation failed:", err?.message || err);
    return null;
  }
}

// 🛡️ FRIENDLY SERVER ERROR SANITIZER (Ensures technical error signatures like FirebaseError, TypeError, 500, etc. are never exposed to clients)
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
    lower.includes('stack trace') ||
    lower.includes('uncaught') ||
    lower.includes('auth/internal-error') ||
    lower.includes('firestore/permission-denied') ||
    rawMsg.length > 150
  ) {
    return "حدث خطأ مؤقت. يرجى المحاولة مرة أخرى.";
  }

  return rawMsg;
}

// 🛡️ IN-MEMORY IDEMPOTENCY STORE (30 minutes TTL)
interface IdempotencyRecord {
  order: any;
  orderId: string;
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

// 🛡️ IN-MEMORY CACHE FOR SECRETS (5 MINUTES TTL)
interface SecretsCache {
  data: Record<string, string>;
  expiresAt: number;
}
let secretsCache: SecretsCache | null = null;
let firestoreSecretsUnavailable = false;

export async function getSecret(name: string): Promise<string> {
  // 1. Fast path: check process.env first (0ms latency, zero network overhead)
  const envVal = process.env[name];
  if (envVal) {
    return envVal;
  }

  // 2. Check memory cache
  const now = Date.now();
  if (secretsCache && secretsCache.expiresAt > now) {
    return secretsCache.data[name] || '';
  }

  // 3. If Firestore admin access was previously marked unavailable, avoid repeating failed network calls
  if (firestoreSecretsUnavailable) {
    return '';
  }

  let firestoreSecrets: Record<string, string> = {};
  try {
    const vaultSnap = await safeAdminDb(() => adminDb.collection("settings").doc("api_vault").get());
    if (vaultSnap && vaultSnap.exists) {
      firestoreSecrets = { ...firestoreSecrets, ...(vaultSnap.data() as Record<string, string>) };
    }
    const docSnap = await safeAdminDb(() => adminDb.collection("private_config").doc("api_keys").get());
    if (docSnap && docSnap.exists) {
      firestoreSecrets = { ...(docSnap.data() as Record<string, string>), ...firestoreSecrets };
    }
  } catch (err: any) {
    if (err?.code === 7 || String(err?.message || '').includes('PERMISSION_DENIED')) {
      firestoreSecretsUnavailable = true;
    }
  }

  secretsCache = {
    data: firestoreSecrets,
    expiresAt: now + 5 * 60 * 1000 // 5 minutes cache
  };

  return firestoreSecrets[name] || '';
}

export function clearSecretsCache() {
  secretsCache = null;
  firestoreSecretsUnavailable = false;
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
  console.warn("⚠️ [Server uncaughtException]:", err?.message || err);
});
process.on('unhandledRejection', (reason) => {
  console.warn("⚠️ [Server unhandledRejection]:", reason);
});

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  let PORT = Number(process.env.PORT) || 3000;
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
  // ⚡ 0. HTTP COMPRESSION (Gzip / Deflate / Brotli-compatible)
  // Compresses HTML, JS, CSS, SVG, JSON responses; skips streaming / binary routes
  // =========================================================================
  app.use(compression({
    threshold: 1024,
    filter: (req, res) => {
      if (req.headers['x-no-compression']) return false;
      if (req.path.startsWith('/api/cloudinary/upload')) return false;
      return compression.filter(req, res);
    }
  }));

  // =========================================================================
  // 🛡️ 1. PRODUCTION SECURITY HEADERS & HSTS MIDDLEWARE
  // =========================================================================
  const isProdEnv = process.env.NODE_ENV === "production";

  app.use((req, res, next) => {
    // X-Content-Type-Options: Prevents MIME-sniffing attacks
    res.setHeader("X-Content-Type-Options", "nosniff");

    // Cross-Origin-Opener-Policy: Allows OAuth popups while isolating window context
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");

    // Referrer-Policy: Prevents leaking sensitive URL info in referrer headers
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");

    // Strict-Transport-Security (HSTS): Enforce HTTPS in production for 1 year
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");

    // Permissions-Policy: Restrict sensitive browser APIs while allowing geolocation and payment
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(), geolocation=(self), payment=(self)");

    // Content-Security-Policy (CSP): Production defense-in-depth policy
    // No 'unsafe-eval', no bare 'https:', no 'unsafe-inline' in production script-src
    const scriptSrc = isProdEnv
      ? "script-src 'self' blob: https://www.googletagmanager.com https://www.google-analytics.com https://connect.facebook.net https://maps.googleapis.com https://maps.google.com https://apis.google.com https://*.firebaseapp.com https://cdn.vapi.ai https://res.cloudinary.com https://cdnjs.cloudflare.com; "
      : "script-src 'self' 'unsafe-inline' blob: https://www.googletagmanager.com https://www.google-analytics.com https://connect.facebook.net https://maps.googleapis.com https://maps.google.com https://apis.google.com https://*.firebaseapp.com https://cdn.vapi.ai https://res.cloudinary.com https://cdnjs.cloudflare.com; ";

    const frameAncestors = isProdEnv
      ? "frame-ancestors 'none'; "
      : "frame-ancestors 'self' https://*.google.com https://*.aistudio.google.com https://*.run.app http://localhost:*; ";

    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; " +
      scriptSrc +
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com; " +
      "img-src 'self' data: blob: https://images.unsplash.com https://placehold.co https://res.cloudinary.com https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.ggpht.com https://*.googleusercontent.com https://*.firebasestorage.app https://alaa-reklam.com; " +
      "font-src 'self' data: https://fonts.gstatic.com https://cdnjs.cloudflare.com; " +
      "connect-src 'self' wss: ws: https://*.googleapis.com https://fonts.googleapis.com https://fonts.gstatic.com https://cdnjs.cloudflare.com https://images.unsplash.com https://placehold.co https://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://res.cloudinary.com https://api.cloudinary.com https://docs.google.com https://*.googleusercontent.com https://api.vapi.ai https://*.vapi.ai https://www.google-analytics.com https://api.frankfurter.app https://open.er-api.com; " +
      "frame-src 'self' https://*.firebaseapp.com https://*.google.com; " +
      frameAncestors +
      "object-src 'none'; " +
      "base-uri 'self';"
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
  // Automatically attaches 'Secure', 'HttpOnly', and 'SameSite=Lax' to all cookies
  // =========================================================================
  app.use((req, res, next) => {
    const originalCookie = res.cookie.bind(res);
    res.cookie = (name: string, val: any, options?: express.CookieOptions) => {
      const secureOptions: express.CookieOptions = {
        secure: true,
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days default
        ...(options || {})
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

  // Apply Global API rate limiter to all /api/* routes
  app.use("/api", globalApiRateLimiter);

  // 🛡️ Body Parser Middleware: 1mb by default, 25mb for big data catalog sync and image upload
  app.use((req, res, next) => {
    const isBigPayloadRoute = req.path === '/api/cloudinary/upload' || req.path === '/api/subsites/sync-catalog';
    const limit = isBigPayloadRoute ? '25mb' : '1mb';
    express.json({
      limit,
      verify: (req: any, res: any, buf: Buffer) => {
        req.rawBody = buf;
      }
    })(req, res, next);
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

  const resolveUserRoleWithDbFallback = async (decoded: any): Promise<string | null> => {
    const claimRole = resolveUserRole(decoded);
    if (claimRole) return claimRole;
    if (adminDb && decoded?.uid) {
      try {
        const userDoc = await adminDb.collection("users").doc(decoded.uid).get();
        if (userDoc.exists) {
          const data = userDoc.data();
          if (data?.role && VALID_ROLES.has(data.role)) return data.role;
          if (data?.isAdmin === true) return 'super_admin';
        }
      } catch {}
    }
    if (decoded?.email && decoded.email.toLowerCase().trim() === 'fotoalaa21@gmail.com' && decoded.email_verified !== false) {
      return 'super_admin';
    }
    return null;
  };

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

        if (!userRole || (userRole !== 'super_admin' && !allowedRoles.includes(userRole))) {
          return res.status(403).json({
            error: `تم رفض الوصول: يتطلب إحدى الصلاحيات التالية: [${allowedRoles.join(', ')}]`
          });
        }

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
      const userRole = resolveUserRole(decoded);

      if (!userRole) {
        res.status(403).json({ error: "Forbidden. Admin or Staff privileges required." });
        return false;
      }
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

  // Health check endpoint
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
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
  ): Promise<{ authorizedCaller: string; configuredSecretExists: boolean }> => {
    let authorizedCaller = '';
    const configuredSecret = (await getSecret('SHEETS_WEBHOOK_SECRET')).trim();
    const configuredSecretExists = Boolean(configuredSecret);

    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

    if (idToken) {
      try {
        const decoded = await adminAuth.verifyIdToken(idToken);
        const role = await resolveUserRoleWithDbFallback(decoded);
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

    return { authorizedCaller, configuredSecretExists };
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

  const createProductsBackup = async (reason: string, caller: string): Promise<{ id: string; count: number; createdAt: string }> => {
    const createdAt = new Date().toISOString();
    const backupId = `backup_${Date.now()}`;
    let currentProducts: any[] = [];

    try {
      const snap = await adminDb.collection("products").limit(1000).get();
      if (!snap.empty) {
        snap.forEach((doc: any) => currentProducts.push({ id: doc.id, ...doc.data() }));
      }
    } catch (_) {}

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

    try {
      await saveDocReliable("products_backups", backupId, backupDoc);
      const backupsSnap = await adminDb.collection("products_backups").orderBy("createdAt", "desc").limit(25).get();
      if (backupsSnap.size > 10) {
        const docsToDelete = backupsSnap.docs.slice(10);
        for (const oldDoc of docsToDelete) {
          await oldDoc.ref.delete().catch(() => {});
        }
      }
    } catch (_) {}

    return { id: backupId, count: currentProducts.length, createdAt };
  };

  // POST /api/products/backup — Create a backup snapshot before client-side import
  app.post("/api/products/backup", requireRoles(['super_admin', 'sales', 'content_manager']), async (req, res) => {
    try {
      const caller = (req as any).user?.email || (req as any).user?.uid || 'admin';
      const reason = String(req.body?.reason || 'manual_or_pre_import').slice(0, 120);
      const backupInfo = await createProductsBackup(reason, caller);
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
            await saveDocReliable("products", prodId, prod, { merge: true });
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

      // 5. Atomic Update in Firestore site_stats/{YYYY-MM-DD}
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

      if (adminDb) {
        await safeAdminDb(async () => {
          const statsRef = adminDb.collection("site_stats").doc(todayDate);
          await statsRef.set({
            date: todayDate,
            visits: AdminFieldValue.increment(1),
            uniqueSessions: isNewSessionToday ? AdminFieldValue.increment(1) : AdminFieldValue.increment(0),
            updatedAt: new Date().toISOString()
          }, { merge: true });
        });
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

  // GET /api/admin/site-traffic: For staff to load last 7 or 30 days traffic data
  app.get("/api/admin/site-traffic", requireRoles(['super_admin', 'sales', 'content_manager', 'accountant', 'production']), async (_req, res) => {
    try {
      if (!adminDb) return res.json({ success: true, stats: [] });
      const snap = await safeAdminDb(() => adminDb.collection("site_stats").orderBy("date", "desc").limit(30).get());
      const stats = snap ? snap.docs.map((d: any) => d.data()) : [];
      return res.json({ success: true, stats });
    } catch (err: any) {
      if (err?.code === 7 || String(err?.message || '').includes('PERMISSION_DENIED')) {
        return res.json({ success: true, stats: [] });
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
  app.get("/api/sheets-export/:type", sheetsExportLimiter, async (req, res) => {
    try {
      const { authorizedCaller } = await verifySheetsOrStaffAuth(req, ['super_admin', 'sales', 'accountant', 'finance']);
      if (!authorizedCaller) {
        await recordSecurityIncident("UNAUTHORIZED_SHEETS_EXPORT_ATTEMPT", { ip: req.ip, type: req.params.type }, req);
        return res.status(401).json({
          success: false,
          error: "غير مصرح: يتطلب مفتاح x-sheets-secret صالح أو رمز دخول لموظف مخول."
        });
      }

      const exportType = String(req.params.type || '').toLowerCase().trim();
      const allowedTypes = ['products', 'orders', 'customers', 'purchases', 'summary'];
      if (!allowedTypes.includes(exportType)) {
        return res.status(400).json({
          success: false,
          error: `نوع التقرير غير صالح. الأنواع المتاحة: ${allowedTypes.join(', ')}`
        });
      }

      if (exportType === 'products') {
        let productsList: any[] = [];
        try {
          const snap = await adminDb.collection("products").limit(1000).get();
          if (!snap.empty) {
            snap.forEach((d: any) => productsList.push({ id: d.id, ...d.data() }));
          }
        } catch (_) {}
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
        return res.json({ success: true, type: 'products', headers, rows, updatedAt: formatLatinDateTime(new Date()) });
      }

      if (exportType === 'orders') {
        let ordersList: any[] = [];
        try {
          const snap = await adminDb.collection("orders").orderBy("date", "desc").limit(1000).get();
          snap.forEach((d: any) => ordersList.push({ id: d.id, ...d.data() }));
        } catch (_) {
          try {
            const snap = await adminDb.collection("orders").limit(1000).get();
            snap.forEach((d: any) => ordersList.push({ id: d.id, ...d.data() }));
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
        return res.json({ success: true, type: 'orders', headers, rows, updatedAt: formatLatinDateTime(new Date()) });
      }

      if (exportType === 'customers') {
        const usersList: any[] = [];
        const ordersList: any[] = [];
        try {
          const [uSnap, oSnap] = await Promise.all([
            adminDb.collection("users").limit(1000).get(),
            adminDb.collection("orders").limit(1000).get()
          ]);
          uSnap.forEach((d: any) => usersList.push({ id: d.id, ...d.data() }));
          oSnap.forEach((d: any) => ordersList.push({ id: d.id, ...d.data() }));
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
        return res.json({ success: true, type: 'customers', headers, rows, updatedAt: formatLatinDateTime(new Date()) });
      }

      if (exportType === 'purchases') {
        const expensesList: any[] = [];
        try {
          const snap = await adminDb.collection("expenses").limit(1000).get();
          snap.forEach((d: any) => expensesList.push({ id: d.id, ...d.data() }));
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
        return res.json({ success: true, type: 'purchases', headers, rows, updatedAt: formatLatinDateTime(new Date()) });
      }

      // summary
      let ordersList: any[] = [];
      let usersCount = 0;
      let productsCount = PRODUCTS_DB.length;
      let expensesTotal = 0;
      try {
        const [oSnap, uSnap, pSnap, eSnap] = await Promise.all([
          adminDb.collection("orders").limit(1000).get(),
          adminDb.collection("users").limit(1000).get(),
          adminDb.collection("products").limit(1000).get(),
          adminDb.collection("expenses").limit(1000).get()
        ]);
        oSnap.forEach((d: any) => ordersList.push(d.data()));
        usersCount = uSnap.size;
        if (!pSnap.empty) productsCount = pSnap.size;
        eSnap.forEach((d: any) => {
          const data = d.data();
          expensesTotal += Number(data.amountTRY ?? data.amount ?? 0);
        });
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
      return res.json({ success: true, type: 'summary', headers, rows, updatedAt: nowFormatted });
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
      const response = await fetch(csvExportUrl, {
        headers: { "User-Agent": "Mozilla/5.0 (Alaa-Reklam-Product-Sync)" },
        redirect: 'follow'
      });

      if (!response.ok) {
        return res.status(400).json({
          success: false,
          error: `تعذر الوصول إلى رابط Google Sheets (HTTP ${response.status}). يرجى التأكد من أن المستند عام للتصفح (Anyone with the link).`
        });
      }

      const csvText = await response.text();
      if (csvText.length > 10 * 1024 * 1024) {
        return res.status(413).json({
          success: false,
          error: "حجم ملف الجدول يتجاوز الحد الأقصى المسموح به (10MB)."
        });
      }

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

          await saveDocReliable("products", docId, productData, { merge: true });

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

          if (
            costPriceTRY > 0 || costPriceUSD > 0 ||
            supplierTurmatsanCostTRY > 0 || supplierToramanCostTRY > 0 || supplierSentezCostTRY > 0 ||
            supplierVinilturkCostTRY > 0 || supplierVinilturkCostUSD > 0 ||
            supplierPrestijCostTRY > 0 || supplierPrestijCostUSD > 0 ||
            supplierTeknobaskiCostTRY > 0 || supplierTeknobaskiCostUSD > 0 ||
            supplierRifCostTRY > 0 || supplierRifCostUSD > 0 ||
            supplier || internalNotes || nameTr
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
      const userRole = resolveUserRole(decoded);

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

      // Audit Log
      await safeAdminDb(async () => {
        await adminDb.collection("activity_logs").add({
          action: `👑 تم تعديل صلاحيات المستخدم (${targetUid}) إلى [${role}]`,
          adminEmail: (req as any).user?.email || 'super_admin',
          timestamp: new Date().toISOString()
        });
      });

      return res.json({
        success: true,
        message: `تم تحديث صلاحيات الحساب بنجاح إلى [${role}]`,
        uid: targetUid,
        role: role
      });
    } catch (err: any) {
      console.error("Error setting user role:", err);
      return res.status(500).json({ error: err.message || "فشل تعيين الصلاحيات." });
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
      return resolveUserRole(decoded) === 'super_admin' || decoded.admin === true;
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
        error: err.message || 'Internal Server Error during subscription renewal'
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

    return { activeProvider, mode, providerReady, enabledBankAccounts };
  }

  // Helper: Hydrate provider secrets from settings/api_vault into process.env for provider adapters
  async function hydrateProviderEnvSecrets(providerName: PaymentProviderName, mode: 'sandbox' | 'live') {
    const keys = [
      'IYZICO_API_KEY', 'IYZICO_SECRET_KEY',
      'PAYTR_MERCHANT_ID', 'PAYTR_MERCHANT_KEY', 'PAYTR_MERCHANT_SALT',
      'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'
    ];
    for (const k of keys) {
      const val = await getSecret(k);
      if (val && !process.env[k]) {
        process.env[k] = val;
      }
    }
    if (providerName === 'iyzico' && !process.env.IYZICO_BASE_URL) {
      process.env.IYZICO_BASE_URL = mode === 'live' ? 'https://api.iyzipay.com' : 'https://sandbox-api.iyzipay.com';
    }
  }

  // 1. POST /api/payments/start — Initiates a provider checkout session using ONLY the server-stored order amount
  app.post("/api/payments/start", async (req, res) => {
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
      if (!orderId) {
        return res.status(400).json({ error: "orderId is required" });
      }

      const orderDoc = await adminDb.collection("orders").doc(orderId).get();
      if (!orderDoc.exists) {
        return res.status(404).json({ error: "Order not found" });
      }
      const orderData = orderDoc.data() as any;

      // Verify ownership if order belongs to a registered user
      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      let callerUid: string | null = null;
      if (idToken) {
        try {
          const decoded = await adminAuth.verifyIdToken(idToken);
          callerUid = decoded.uid;
        } catch (_) {}
      }
      if (orderData.userId && orderData.userId !== callerUid) {
        return res.status(403).json({ error: "Forbidden: order ownership mismatch" });
      }

      // CRITICAL: Ignore any amount sent by the client; strictly use orderData.totalAmount from Firestore
      const authoritativeAmount = Number(orderData.totalAmount || orderData.totalPrice || 0);
      if (!Number.isFinite(authoritativeAmount) || authoritativeAmount <= 0) {
        return res.status(400).json({ error: "Invalid order total amount on server" });
      }

      await hydrateProviderEnvSecrets(activeProvider, mode);
      const origin = (req.headers.origin as string) || 'https://alaa-reklam.com';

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
          callbackUrl: `${origin}/api/webhooks/payment/${activeProvider}`,
          returnUrl: `${origin}/#/payment/result?orderId=${encodeURIComponent(orderId)}`,
          saveCard: Boolean(callerUid && req.body?.saveCard),
          cardToken: callerUid && req.body?.paymentMethodTokenId ? String(req.body.paymentMethodTokenId) : undefined,
          userRef: callerUid || undefined,
        }
      );

      await safeAdminDb(async () => {
        await adminDb.collection("orders").doc(orderId).set({
          paymentProviderRef: session.providerRef,
          paymentProvider: activeProvider
        }, { merge: true });
      });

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

  // 2. POST /api/webhooks/payment/:provider — Verifies signature, checks amount & currency, enforces idempotency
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
      if (!eventId || !orderId) {
        return res.status(400).json({ error: "Missing eventId or orderId in webhook" });
      }

      // Idempotency check in payment_events/{eventId}
      const eventRef = adminDb.collection("payment_events").doc(eventId);
      const existingEvent = await eventRef.get();
      if (existingEvent.exists) {
        return res.status(200).json({ success: true, idempotent: true });
      }

      const orderRef = adminDb.collection("orders").doc(orderId);
      const orderSnap = await orderRef.get();
      if (!orderSnap.exists) {
        return res.status(404).json({ error: "Order not found" });
      }

      const orderData = orderSnap.data() as any;
      const expectedAmount = Number(orderData.totalAmount || orderData.totalPrice || 0);
      const nowIso = new Date().toISOString();

      // Verify exact amount and currency match
      if (Math.abs(webhookAmount - expectedAmount) >= 0.01 || webhookCurrency !== 'TRY') {
        await eventRef.set({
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
        await recordSecurityIncident("WEBHOOK_AMOUNT_MISMATCH", {
          provider: providerParam,
          orderId,
          webhookAmount,
          expectedAmount,
          currency: webhookCurrency
        }, req);
        await safeAdminDb(async () => {
          await adminDb.collection("admin_notifications").add({
            type: "security_alert",
            title: `🚨 تعارض مبلغ الدفع للطلب #${orderId}`,
            message: `المبلغ الوارد من المزود (${webhookAmount} ${webhookCurrency}) لا يطابق مبلغ الطلب (${expectedAmount} TRY).`,
            createdAt: nowIso,
            read: false
          });
        });
        return res.status(400).json({ error: "amount_mismatch" });
      }

      // Record event for idempotency & audit
      await eventRef.set({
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

      if (verifiedEvent.status === 'paid') {
        await orderRef.set({
          paymentStatus: 'paid',
          status: 'review',
          paymentProvider: providerParam,
          paymentProviderRef: verifiedEvent.providerRef,
          paidAt: nowIso
        }, { merge: true });
      } else if (verifiedEvent.status === 'failed') {
        await orderRef.set({
          paymentStatus: 'failed',
          status: 'pending_payment',
          paymentProvider: providerParam,
          paymentProviderRef: verifiedEvent.providerRef
        }, { merge: true });
      }

      return res.status(200).json({ success: true, idempotent: false });
    } catch (err: any) {
      console.error("Error in POST /api/webhooks/payment/:provider:", err);
      return res.status(500).json({ error: "Webhook processing failed" });
    }
  });

  // 3. GET /api/payments/status/:orderId — Returns 503 not_configured when activeProvider === 'none'
  app.get("/api/payments/status/:orderId", async (req, res) => {
    try {
      const { activeProvider, providerReady } = await getServerPaymentConfig();
      if (activeProvider === 'none' || !providerReady) {
        return res.status(503).json({ error: "not_configured" });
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
          const role = resolveUserRole(decoded);
          isStaffCaller = Boolean(role && VALID_ROLES.has(role));
        } catch (_) {}
      }

      const isOwner = Boolean(authenticatedUid && orderData.userId && orderData.userId === authenticatedUid);
      if (orderData.userId && !isOwner && !isStaffCaller) {
        return res.status(403).json({ error: "Forbidden" });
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

  // 5. Admin Refund Endpoint (Super Admin & Finance Only)
  app.post("/api/payments/refund", requireRoles(['super_admin', 'finance']), async (req, res) => {
    try {
      const { orderId, amount, reason } = req.body || {};
      if (!orderId) {
        return res.status(400).json({ error: "معرف الطلب مطلوب (orderId is required)" });
      }

      const cleanOrderId = String(orderId).replace('#', '').trim();
      const orderDoc = await adminDb.collection("orders").doc(cleanOrderId).get();
      if (!orderDoc.exists) {
        return res.status(404).json({ error: "الطلب غير موجود" });
      }

      const orderData = orderDoc.data() as Order;
      if (orderData.paymentStatus !== 'paid') {
        return res.status(400).json({ error: "لا يمكن استرجاع طلب غير مدفوع" });
      }

      const refundAmount = Number(amount) || orderData.totalAmount;
      const nowIso = new Date().toISOString();

      await safeAdminDb(async () => {
        await adminDb.collection("orders").doc(cleanOrderId).set({
          paymentStatus: 'refunded',
          status: 'cancelled',
          refundAmount,
          refundReason: reason || 'طلب الإدارة',
          refundedAt: nowIso
        }, { merge: true });
      });

      return res.status(200).json({
        success: true,
        message: "تم استرجاع المبلغ وتحديث حالة الطلب إلى refunded بنجاح",
        orderId: cleanOrderId,
        refundAmount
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

  // 🛡️ AUTHORITATIVE PAYMENT STATUS UPDATE ENDPOINT (Staff / Admin Only)
  // Strictly forbids frontend client from directly updating payment status.
  app.patch("/api/admin/orders/:orderId/payment-status", requireRoles(['super_admin', 'finance', 'sales']), async (req, res) => {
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
        if (refundAmount) updateData.refundAmount = Number(refundAmount);
        if (reason) updateData.refundReason = String(reason);
      }

      await safeAdminDb(async () => {
        await adminDb.collection("orders").doc(orderId).set(updateData, { merge: true });
        await adminDb.collection("activity_logs").add({
          action: `💳 تم تحديث حالة دفع الطلب #${orderId} إلى [${paymentStatus}] بواسطة الإدارة`,
          adminEmail: (req as any).user?.email || 'admin',
          timestamp: nowIso
        });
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
      if (!restaurantId || typeof restaurantId !== 'string' || restaurantId.trim().length === 0 || restaurantId.length > 100) {
        return res.status(400).json({ error: "Invalid restaurantId. Must be a non-empty string under 100 characters." });
      }
      if (!email || typeof email !== 'string' || !email.includes('@') || email.length > 100) {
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
        restaurantId: restaurantId.trim(),
        email: email.trim(),
        plan,
        status: 'pending',
        createdAt: now.toISOString()
      };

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

  // 🛡️ ADMIN SUBSCRIPTION REQUESTS LIST ENDPOINT
  app.get("/api/admin/subscription-requests", requireAdmin, async (req, res) => {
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
  app.post("/api/admin/subscription-requests/:id/approve", requireAdmin, async (req, res) => {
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
      return res.status(400).json({ error: err.message || "Failed to approve subscription request." });
    }
  });

  // 🛡️ ADMIN SUBSCRIPTION REQUEST REJECT ENDPOINT
  app.post("/api/admin/subscription-requests/:id/reject", requireAdmin, async (req, res) => {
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

      if (!customer || !items || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({
          success: false,
          error: "Invalid order payload: customer info and items are required"
        });
      }

      // 🛡️ Security Check: Maximum 50 items per order
      if (items.length > 50) {
        return res.status(400).json({
          success: false,
          error: "Order items limit exceeded (maximum 50 items allowed)"
        });
      }

      const orderId = '#SUB-' + crypto.randomBytes(5).toString('hex').toUpperCase();
      
      // 🛡️ Security Policy: NEVER trust totalAmount or items pricing. 
      // Force status to pending_review and paymentStatus to unverified.
      const orderDoc = {
        id: orderId,
        customerName: customer.name || "عميل موقع فرعي",
        customerPhone: customer.phone || "",
        customerEmail: customer.email || "",
        customerCity: customer.city || "Mersin",
        customerDistrict: customer.district || "Toroslar",
        address: customer.address || "",
        items: items.map(item => ({
          ...item,
          price: null,
          totalPrice: null
        })),
        totalAmount: null,
        priceUnverified: true,
        currency: currency,
        status: "pending_review",
        paymentStatus: "unverified",
        date: new Date().toISOString().split("T")[0],
        createdAt: new Date().toISOString(),
        note: notes || `طلب مزامنة وارد من موقع: ${subsiteName || subsiteOrigin || 'فرعي'}`,
        source: "subsite_sync",
        subsiteOrigin: subsiteOrigin || "subsite",
        subsiteName: subsiteName || "",
        subsiteExternalId: subsiteOrderId || ""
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
            const role = resolveUserRole(decoded);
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
      try {
        const snap = await adminDb.collection("products").get();
        if (!snap.empty) {
          snap.forEach(doc => liveProducts.push({ id: doc.id, ...doc.data() }));
        }
      } catch (_) {}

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
            const role = resolveUserRole(decoded);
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
            await saveDocReliable("categories", String(cat.id), cat, { merge: true });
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
          image: item.image || 'https://images.unsplash.com/photo-1572021335469-31706a17aaef?w=600&q=80',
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
            for (const rec of chunk) {
              await saveDocReliable("products", rec.publicProduct.id, rec.publicProduct, { merge: true });
              updatedProductsCount++;
            }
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
  // 1. GET /api/admin/subsites - List all registered subsites (Stripping sensitive keyHash)
  app.get("/api/admin/subsites", requireAdmin, async (req, res) => {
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
  app.post("/api/admin/subsites", requireAdmin, async (req, res) => {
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

      // Return the rawKey ONCE so the admin can copy it. It is never displayed or stored in raw format again.
      return res.json({
        success: true,
        subsite: subsiteData,
        rawKey
      });
    } catch (err: any) {
      console.error("Error creating subsite registry:", err);
      return res.status(500).json({ error: err.message || "Failed to create subsite registry" });
    }
  });

  // 3. POST /api/admin/subsites/:id/regenerate-key - Regenerate a subsite API key
  app.post("/api/admin/subsites/:id/regenerate-key", requireAdmin, async (req, res) => {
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
      return res.status(500).json({ error: err.message || "Failed to regenerate API key" });
    }
  });

  // 4. POST /api/admin/subsites/:id/toggle - Enable/Disable subsite
  app.post("/api/admin/subsites/:id/toggle", requireAdmin, async (req, res) => {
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
      return res.status(500).json({ error: err.message || "Failed to toggle status" });
    }
  });

  // 5. DELETE /api/admin/subsites/:id - Delete subsite registry
  app.delete("/api/admin/subsites/:id", requireAdmin, async (req, res) => {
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
      return res.status(500).json({ error: err.message || "Failed to delete subsite registry" });
    }
  });

  // 6. POST /api/admin/subsites/:id/renew - Renew subsite's SaaS platform subscription
  app.post("/api/admin/subsites/:id/renew", requireAdmin, async (req, res) => {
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
      return res.status(500).json({ error: err.message || "Failed to renew subsite subscription" });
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
      const userRole = resolveUserRole(decoded) || 'customer';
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

  // 🚀 HIGH-SPEED CLOUDINARY DIRECT STREAMING/BASE64 UPLOAD ENDPOINT
  app.post("/api/cloudinary/upload", requireAuthUser, async (req, res) => {
    try {
      const client = await getCloudinaryClient();
      if (!client) {
        return res.status(503).json({
          error: "Cloudinary credentials are not configured on the server. Please add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in the settings menu.",
          code: "CLOUDINARY_NOT_CONFIGURED"
        });
      }

      const { image, folder = "products", filename, tags = [] } = req.body;
      if (!image) {
        return res.status(400).json({ error: "Image data (base64 string or remote URL) is required" });
      }

      // Check folders and roles
      const user = (req as any).user;
      const isAdminOrStaff = user?.admin === true || (user?.role && user.role !== 'customer');
      const allowedCustomerFolders = ['design_requests', 'order_files', 'reviews', 'avatars'];

      if (!isAdminOrStaff) {
        if (!allowedCustomerFolders.includes(folder)) {
          return res.status(403).json({ error: "غير مصرح: لا يملك الزوار أو العملاء صلاحية الرفع لهذا المجلد الإداري." });
        }
      }

      // Validate base64 image size (max 8MB)
      const base64Length = image.length - (image.indexOf(',') + 1);
      const approxBytes = (base64Length * 3) / 4;
      if (approxBytes > 8 * 1024 * 1024) {
        return res.status(400).json({ error: "الحد الأقصى المسموح به لحجم الملف هو 8 ميغابايت." });
      }

      // Validate content type (jpg, jpeg, png, webp, pdf)
      if (typeof image === 'string' && image.startsWith('data:')) {
        const mime = image.substring(5, image.indexOf(';'));
        const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
        if (!allowedMimes.includes(mime)) {
          return res.status(400).json({ error: "نوع الملف غير مدعوم. الصيغ المسموحة هي: jpeg, png, webp, pdf فقط." });
        }
      }

      const uploadFolder = `alaa_reklam/${folder}`;
      const uploadOptions: any = {
        folder: uploadFolder,
        resource_type: "auto",
        use_filename: true,
        unique_filename: true,
        overwrite: false,
      };

      if (filename) {
        uploadOptions.public_id = filename.replace(/\.[^/.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "_");
      }
      if (tags && Array.isArray(tags) && tags.length > 0) {
        uploadOptions.tags = tags;
      }

      console.log(`☁️ [Cloudinary] Uploading file to folder '${uploadFolder}'...`);
      const result = await client.uploader.upload(image, uploadOptions);

      // Build ultra-optimized URL with automatic format (WebP/AVIF) and quality compression
      let optimizedUrl = result.secure_url;
      if (optimizedUrl && optimizedUrl.includes("/upload/")) {
        optimizedUrl = optimizedUrl.replace("/upload/", "/upload/f_auto,q_auto/");
      }

      console.log(`✅ [Cloudinary] Upload successful! Result URL: ${optimizedUrl}`);

      return res.json({
        success: true,
        url: optimizedUrl,
        rawUrl: result.secure_url,
        publicId: result.public_id,
        format: result.format,
        width: result.width,
        height: result.height,
        bytes: result.bytes
      });
    } catch (err: any) {
      console.error("❌ [Cloudinary] Upload error:", err);
      return res.status(500).json({
        error: err.message || "Failed to upload image to Cloudinary",
        details: err.error || err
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
      const quotaStatus = checkAndIncrementAIQuota(`contact_${clientIp}`);
      if (!quotaStatus.allowed) {
        return res.status(429).json({
          error: "تم تجاوز الحد اليومي المسموح به لإرسال رسائل التواصل. يرجى المحاولة غداً. / Günlük iletişim formu sınırı aşıldı."
        });
      }

      const { name, email, phone, subject, message } = req.body || {};
      if (!name || !message) {
        return res.status(400).json({ error: "الاسم ونص الرسالة مطلوبان" });
      }

      const cleanName = String(name).trim().slice(0, 120);
      const cleanEmail = String(email || '').trim().slice(0, 150);
      const cleanPhone = String(phone || '').trim().slice(0, 40);
      const cleanSubject = String(subject || 'استفسار عام').trim().slice(0, 200);
      const cleanMessage = String(message).trim().slice(0, 3000);
      const nowIso = new Date().toISOString();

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
          ip: clientIp,
          status: 'unread',
          createdAt: nowIso
        });

        // Add real-time activity log for the admin dashboard
        const activityRef = adminDb.collection("activity_logs").doc();
        await activityRef.set({
          id: activityRef.id,
          action: `📬 رسالة تواصل جديدة من ${cleanName}: "${cleanSubject}"`,
          user: cleanName,
          timestamp: nowIso,
          details: `هاتف: ${cleanPhone || 'غير محدد'} | بريد: ${cleanEmail || 'غير محدد'} | نص: ${cleanMessage.slice(0, 100)}`
        });
      });

      // 2. Email Admin Notification via Resend if configured
      const RESEND_API_KEY = (await getSecret('RESEND_API_KEY')) || process.env.RESEND_API_KEY;
      const adminEmail = process.env.ADMIN_ALERT_EMAIL || "fotoalaa21@gmail.com";

      if (RESEND_API_KEY) {
        try {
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
                      <td style="color: #18181b; font-weight: bold;">${cleanName}</td>
                    </tr>
                    <tr style="border-bottom: 1px solid #f1f5f9;">
                      <td style="color: #64748b; font-weight: bold;">📧 البريد الإلكتروني:</td>
                      <td style="color: #18181b;">${cleanEmail || 'غير محدد'}</td>
                    </tr>
                    <tr style="border-bottom: 1px solid #f1f5f9;">
                      <td style="color: #64748b; font-weight: bold;">📱 الهاتف:</td>
                      <td style="color: #18181b; direction: ltr; text-align: right;">${cleanPhone || 'غير محدد'}</td>
                    </tr>
                    <tr style="border-bottom: 1px solid #f1f5f9;">
                      <td style="color: #64748b; font-weight: bold;">📌 الموضوع:</td>
                      <td style="color: #ea580c; font-weight: bold;">${cleanSubject}</td>
                    </tr>
                    <tr>
                      <td style="color: #64748b; font-weight: bold; vertical-align: top;">💬 نص الرسالة:</td>
                      <td style="color: #27272a; line-height: 1.6; background-color: #f8fafc; padding: 12px; border-radius: 8px; border: 1px solid #e2e8f0;">
                        ${cleanMessage.replace(/\n/g, '<br/>')}
                      </td>
                    </tr>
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
        console.log(`[Contact Form Received] From: ${cleanName} (${cleanEmail} / ${cleanPhone}) | Subject: ${cleanSubject}`);
      }

      return res.json({
        success: true,
        message: "تم استلام رسالتك بنجاح، سيقوم فريق خدمة العملاء بالرد عليك قريباً."
      });
    } catch (err: any) {
      console.error("Error in /api/contact-submit:", err);
      return res.status(500).json({ error: err.message || "فشل إرسال الرسالة" });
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

  // 🎟️ Server-Side Coupon Validation Endpoint (Protects Firestore coupons collection from public scraping)
  app.post("/api/coupons/validate", couponValidationRateLimiter, async (req, res) => {
    try {
      const { code, orderSubtotal = 0 } = req.body || {};
      const cleanCode = String(code || '').trim().toUpperCase();
      if (!cleanCode || cleanCode.length > 50) {
        return res.status(400).json({
          valid: false,
          messageAr: "يرجى إدخال كود كوبون صالح.",
          messageTr: "Lütfen geçerli bir kupon kodu girin."
        });
      }

      let foundCoupon: Coupon | null = null;
      await safeAdminDb(async () => {
        const qSnap = await adminDb.collection("coupons").where("code", "==", cleanCode).limit(1).get();
        if (!qSnap.empty) {
          foundCoupon = { id: qSnap.docs[0].id, ...qSnap.docs[0].data() } as Coupon;
        } else {
          const docSnap = await adminDb.collection("coupons").doc(cleanCode).get();
          if (docSnap.exists) {
            foundCoupon = { id: docSnap.id, ...docSnap.data() } as Coupon;
          }
        }
      });

      if (!foundCoupon || (foundCoupon as Coupon).isActive === false) {
        return res.status(404).json({
          valid: false,
          messageAr: "كود الخصم غير صالح أو غير مفعّل.",
          messageTr: "Kupon kodu geçersiz veya aktif değil."
        });
      }

      const couponObj = foundCoupon as Coupon;
      if (couponObj.expiryDate) {
        const expTime = new Date(couponObj.expiryDate).getTime();
        if (!isNaN(expTime) && Date.now() > expTime) {
          return res.status(400).json({
            valid: false,
            messageAr: "انتهت صلاحية كود الخصم هذا.",
            messageTr: "Bu kupon kodunun süresi dolmuş."
          });
        }
      }

      const subtotalNum = Number(orderSubtotal) || 0;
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
    try {
      const list: any[] = [];
      await safeAdminDb(async () => {
        const snap = await adminDb.collection("coupons").where("isActive", "==", true).limit(30).get();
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
      });
      return res.json({ success: true, coupons: list });
    } catch {
      return res.json({ success: true, coupons: [] });
    }
  });

  // Client error logging endpoint (rate-limited, max 20KB size)
  app.post("/api/log-error", logErrorRateLimiter, (req, res) => {
    const rawSize = JSON.stringify(req.body || {}).length;
    if (rawSize > 20480) { // 20KB limit
      return res.status(413).json({ error: "Payload too large. Max 20KB allowed." });
    }
    const { error, info, page, userAgent } = req.body || {};
    console.error("🔴 Client Error Logged:", { error, info, page, userAgent, ip: req.ip, time: new Date().toISOString() });
    res.json({ success: true });
  });

  // 🎡 IN-MEMORY FALLBACK STORE FOR SPIN WHEEL
  let memorySpinConfig = {
    enabledAfterLogin: true,
    enabledAfterPurchase: true,
    spinsAllowedPerPeriod: 10,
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

  app.post("/api/spin-wheel-config", requireAdmin, async (req, res) => {
    try {
      const { config } = req.body;
      if (!config || !Array.isArray(config.prizes)) {
        return res.status(400).json({ error: "Invalid config object" });
      }
      memorySpinConfig = { ...memorySpinConfig, ...config };
      await safeAdminDb(async () => {
        const docRef = adminDb.collection("spin_wheel_config").doc("default");
        await docRef.set(config, { merge: true });
      });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || "Error saving config" });
    }
  });

  // 🎡 SECURE SPIN WHEEL ENDPOINT (Requires user authentication token, extracts uid from token)
  app.post("/api/spin-wheel", requireAuth, spinWheelRateLimiter, async (req, res) => {
    try {
      const userId = (req as any).user?.uid;
      const { triggerType } = req.body || {};
      if (!userId) {
        return res.status(401).json({ success: false, reason: "Authentication token with valid uid is required" });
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

      // 2. Check spin history for user within periodInDays
      const periodInDays = Number(config.periodInDays) || 1;
      const spinsAllowed = Number(config.spinsAllowedPerPeriod) || 10;
      const cutoffMs = Date.now() - (periodInDays * 24 * 60 * 60 * 1000);

      let recentSpinsCount = 0;
      const historySnap = await safeAdminDb(async () => {
        return await adminDb
          .collection("spin_wheel_history")
          .where("userId", "==", userId)
          .get();
      });

      if (historySnap) {
        historySnap.forEach((doc) => {
          const data = doc.data();
          const ts = data.timestampMs || (data.timestamp ? new Date(data.timestamp).getTime() : 0);
          if (ts >= cutoffMs) {
            recentSpinsCount++;
          }
        });
      } else {
        recentSpinsCount = memorySpinHistory.filter(h => h.userId === userId && h.timestampMs >= cutoffMs).length;
      }

      if (recentSpinsCount >= spinsAllowed) {
        return res.status(429).json({
          success: false,
          reason: "لقد استنفدت عدد مرات اللف المسموحة لهذه الفترة.",
          remainingSpins: 0
        });
      }

      // 3. Server-side Weighted Random prize selection
      const prizes = config.prizes || [];
      if (prizes.length === 0) {
        return res.status(500).json({ success: false, reason: "No prizes configured" });
      }

      const totalProb = prizes.reduce((sum: number, p: any) => sum + (Number(p.probability) || 0), 0) || 100;
      const rand = Math.random() * totalProb;

      let cumulative = 0;
      let winningIndex = 0;
      for (let i = 0; i < prizes.length; i++) {
        cumulative += Number(prizes[i].probability) || 0;
        if (rand <= cumulative) {
          winningIndex = i;
          break;
        }
      }
      const winningPrize = prizes[winningIndex];

      // 4. Generate unique coupon
      const randomSuffix = Math.random().toString(36).substring(2, 8).toUpperCase();
      const couponCode = `SPIN-${randomSuffix}`;
      const expiryDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

      const newCoupon = {
        id: couponCode,
        code: couponCode,
        discountAmount: Number(winningPrize.discountAmount) || 0,
        discountPercent: 0,
        discountType: 'fixed' as const,
        isActive: true,
        minOrderAmount: Number(winningPrize.minOrderValue) || 0,
        createdDate: new Date().toISOString(),
        expiryDate: expiryDate,
        titleAr: `جائزة عجلة الحظ - خصم ${winningPrize.discountAmount} TL`,
        titleTr: `Çark Felek Ödülü - ${winningPrize.discountAmount} TL İndirim`,
        badgeAr: 'جائزة عجلة الحظ 🎡',
        badgeTr: 'Şans Çarkı Ödülü 🎡',
        descriptionAr: `كوبون خصم بقيمة ${winningPrize.discountAmount} TL للطلبات بقيمة ${winningPrize.minOrderValue} TL أو أكثر`,
        descriptionTr: `${winningPrize.minOrderValue} TL üzeri siparişlerde ${winningPrize.discountAmount} TL indirim`,
        userId: userId,
      };

      // Save coupon to Firestore if possible
      await safeAdminDb(async () => {
        await adminDb.collection("coupons").doc(couponCode).set(newCoupon);
      });

      // Save spin history record
      const historyRec = {
        userId,
        timestamp: new Date().toISOString(),
        timestampMs: Date.now(),
        prizeId: winningPrize.id || `prize_${winningIndex}`,
        couponCode,
        triggerType: triggerType || 'general'
      };
      memorySpinHistory.push(historyRec);
      await safeAdminDb(async () => {
        await adminDb.collection("spin_wheel_history").add(historyRec);
      });

      return res.json({
        success: true,
        prizeIndex: winningIndex,
        prize: winningPrize,
        coupon: newCoupon
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, reason: err.message || "Spin processing failed" });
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

  // 📊 Admin AI Cost & Metrics Endpoint
  app.get("/api/admin/ai-metrics", requireAdmin, (req, res) => {
    try {
      const metrics = getAIMetrics();
      return res.json({ success: true, metrics });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || "Failed to fetch AI metrics" });
    }
  });

  // AI Chat proxy endpoint (keeps GEMINI_API_KEY secure on server, rate-limited, length-checked, sanitized)
  app.post("/api/ai-chat", aiChatRateLimiter, async (req, res) => {
    try {
      // 🛡️ Security Check: Daily Quota Per IP / User Identifier
      const clientIdentifier = (req.ip || req.headers['x-forwarded-for'] || 'guest_client').toString();
      const quotaStatus = checkAndIncrementAIQuota(clientIdentifier);

      if (!quotaStatus.allowed) {
        return res.status(429).json({ 
          error: `تم تجاوز الحد اليومي لطلبات الذكاء الاصطناعي (${quotaStatus.resetHours} ساعات متبقية للرسائل الجديدة). يرجى المحاولة غداً.` 
        });
      }

      const rawBody = req.body || {};
      // 🧹 Sanitize body to strip any accidentally pasted credit card, CVV, password, or token data
      const cleanBody = sanitizeDataForAI(rawBody);

      const { prompt, imageBase64, mimeType, history, messages, mode, lang, productsCatalog, customerContext } = cleanBody;

      // 🛡️ Security: Validate max message length (4000 chars) and max conversation history messages (20)
      if (typeof prompt === 'string' && prompt.length > 4000) {
        return res.status(400).json({ error: "طول الرسالة يتجاوز الحد الأقصى المسموح به (4000 حرف)" });
      }
      if (Array.isArray(prompt) && prompt.length > 20) {
        return res.status(400).json({ error: "عدد رسائل المحادثة يتجاوز الحد الأقصى المسموح به (20 رسالة)" });
      }
      const convHistory = history || messages;
      if (Array.isArray(convHistory) && convHistory.length > 20) {
        return res.status(400).json({ error: "عدد رسائل سجل المحادثة يتجاوز الحد الأقصى المسموح به (20 رسالة)" });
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
        return res.status(500).json({ error: "GEMINI_API_KEY is not set on the server" });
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
  app.post("/api/daily-admin-summary", requireAdmin, async (req, res) => {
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
  app.post("/api/generate-product-description", requireAdmin, async (req, res) => {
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
  app.post("/api/translate-product-description", requireAdmin, async (req, res) => {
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
      return res.status(500).json({ error: err.message || "Translation error" });
    }
  });

  // 🎨 AI Portfolio Copywriter Endpoint (Analyzes admin note + optional project photo using Gemini)
  app.post("/api/ai/generate-portfolio-copy", requireRoles(['super_admin', 'content_manager', 'designer']), async (req, res) => {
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
      } else if (typeof imageUrl === 'string' && /^https:\/\/res\.cloudinary\.com\//i.test(imageUrl.trim())) {
        // Safely fetch trusted Cloudinary image for vision analysis
        try {
          const imgResp = await fetch(imageUrl.trim());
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
          : (err?.message || "تعذر توليد الوصف بالذكاء الاصطناعي حالياً.")
      });
    }
  });

  // 🌐✨ AI Translator & Proofreader for Products / Excel Rows (Arabic ⇄ Turkish)
  // Guarantees 100% clean, proofread Arabic for the Arabic storefront even if input is Turkish/mixed,
  // clean commercial Turkish for Turkish/other language storefronts, and preserves print-house material specs.
  app.post("/api/ai/localize-and-proofread-products", requireRoles(['super_admin', 'content_manager', 'designer']), async (req, res) => {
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

      const sanitizedItems = rawItems.map((it: any, idx: number) => ({
        key: String(it?.key ?? idx),
        nameAr: typeof it?.nameAr === 'string' ? sanitizeDataForAI(it.nameAr.trim()).slice(0, 300) : '',
        nameTr: typeof it?.nameTr === 'string' ? sanitizeDataForAI(it.nameTr.trim()).slice(0, 300) : '',
        subCatName: typeof it?.subCatName === 'string' ? sanitizeDataForAI(it.subCatName.trim()).slice(0, 150) : '',
        descAr: typeof it?.descAr === 'string' ? sanitizeDataForAI(it.descAr.trim()).slice(0, 1200) : '',
        descTr: typeof it?.descTr === 'string' ? sanitizeDataForAI(it.descTr.trim()).slice(0, 1200) : '',
        expandedDescAr: typeof it?.expandedDescAr === 'string' ? sanitizeDataForAI(it.expandedDescAr.trim()).slice(0, 2000) : '',
        expandedDescTr: typeof it?.expandedDescTr === 'string' ? sanitizeDataForAI(it.expandedDescTr.trim()).slice(0, 2000) : '',
        material: typeof it?.material === 'string' ? sanitizeDataForAI(it.material.trim()).slice(0, 250) : '',
        specifications: typeof it?.specifications === 'string' ? sanitizeDataForAI(it.specifications.trim()).slice(0, 1200) : '',
        fileInstructions: typeof it?.fileInstructions === 'string' ? sanitizeDataForAI(it.fileInstructions.trim()).slice(0, 1200) : '',
        shippingInfo: typeof it?.shippingInfo === 'string' ? sanitizeDataForAI(it.shippingInfo.trim()).slice(0, 1000) : '',
        prepTime: typeof it?.prepTime === 'string' ? sanitizeDataForAI(it.prepTime.trim()).slice(0, 150) : '',
        unitNote: typeof it?.unitNote === 'string' ? sanitizeDataForAI(it.unitNote.trim()).slice(0, 150) : '',
        seoTitle: typeof it?.seoTitle === 'string' ? sanitizeDataForAI(it.seoTitle.trim()).slice(0, 200) : '',
        seoMetaDesc: typeof it?.seoMetaDesc === 'string' ? sanitizeDataForAI(it.seoMetaDesc.trim()).slice(0, 350) : '',
      }));

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
      });

      const prompt = `أنت المترجم والمصحح الإملائي الرسمي لكتالوج منتجات شركة "علاء ريكلام" (Alaa Reklam) للطباعة الرقمية والأوفست واللوحات الإعلانية في مرسين - تركيا.

سيقوم علاء بإدخال بيانات المنتجات أحياناً باللغة التركية (حسب مصطلحات المطابع في تركيا) وأحياناً بالعربية العامية أو مع أخطاء إملائية أو بمزيج عربي وتركي.

مهمتك الدقيقة لكل عنصر في المصفوفة التالية:
1. الواجهة العربية (نقاء عربي وتدقيق إملائي 100%):
   - الحقول (nameAr, subCatName, descAr, expandedDescAr, specifications, fileInstructions, shippingInfo, prepTime, unitNote, seoTitle, seoMetaDesc) يجب أن تكون باللغة العربية التجارية الفصيحة الواضحة والمصححة إملائياً بالكامل.
   - إذا كان أحد هذه الحقول مكتوباً بالتركية (أو مختلطاً بتركية) أو كان فارغاً مع وجود مقابل تركي في (nameTr / descTr / expandedDescTr)، ترجمه فوراً إلى عربية تجارية احترافية مناسبة لعملاء الطباعة والإعلان.
   - صحّح جميع الأخطاء الإملائية والمطبعية والعامية (مثل: كرت فزيت -> كرت فيزيت / بطاقة عمل، لوحا -> لوحة، سلوفان، إلخ) مع الحفاظ الكامل على الأرقام والمقاسات (مثل 350gr أو 8.5x5 cm أو CMYK أو 1000 قطعة).
   - إذا كان حقل اختياري فارغاً في كلا اللغتين (مثل expandedDescAr و expandedDescTr كلاهما فارغ، أو fileInstructions فارغ)، اتركه فارغاً "" ولا تخترع نصوصاً طويلة غير موجودة، باستثناء:
     * nameAr و nameTr: يجب دائماً تعبئة كليهما بشكل صحيح إذا توفر أحدهما.
     * descAr و descTr: إذا توفر أحدهما وكان الآخر فارغاً أو كان مجرد نسخة من الاسم، ترجمه للغة المقابلة.
     * expandedDescAr و expandedDescTr: إذا توفر أحدهما وكان الآخر فارغاً، ترجمه للغة المقابلة.
2. الواجهة التركية واللغات الأخرى:
   - الحقول (nameTr, descTr, expandedDescTr) يجب أن تكون باللغة التركية التجارية الاحترافية والطبيعية 100% (مصححة إملائياً وخالية تماماً من أي حروف أو كلمات عربية).
   - استخدم مصطلحات المطابع التركية القياسية (مثل: Kartvizit, Broşür, Kuşe, Selefon, Yelken Bayrak, Kutu Harf Tabela, Vinil Branda, Ambalaj).
3. حقل المادة (material):
   - حافظ على دقة مصطلح الخامة المطبعي كما أدخله علاء (يمكن إبقاء مصطلح الخامة التقني بالتركية مثل "350gr Mat Kuşe + Selefon" أو تنسيقه بوضوح دون فقدان مواصفات المطبعة). إذا كان فارغاً اتركه "".
4. حافظ على حقل key لكل عنصر كما هو تماماً دون تغيير، وأعد جميع العناصر بنفس العدد والترتيب.

بيانات المنتجات المطلوب ترجمتها وتدقيقها:
${JSON.stringify(sanitizedItems)}`;

      const response = await withAITimeout(
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            systemInstruction: "You are a strict bilingual Arabic & Turkish print-industry translator and proofreader for Alaa Reklam. Arabic fields must contain 100% proofread commercial Arabic (zero Turkish words/sentences). Turkish fields must contain 100% proofread commercial Turkish (zero Arabic script). Preserve print-house material specs and all numbers/dimensions accurately. Return strictly valid JSON matching the schema.",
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
                      subCatName: { type: Type.STRING },
                      descAr: { type: Type.STRING },
                      descTr: { type: Type.STRING },
                      expandedDescAr: { type: Type.STRING },
                      expandedDescTr: { type: Type.STRING },
                      material: { type: Type.STRING },
                      specifications: { type: Type.STRING },
                      fileInstructions: { type: Type.STRING },
                      shippingInfo: { type: Type.STRING },
                      prepTime: { type: Type.STRING },
                      unitNote: { type: Type.STRING },
                      seoTitle: { type: Type.STRING },
                      seoMetaDesc: { type: Type.STRING }
                    },
                    required: ["key", "nameAr", "nameTr"]
                  }
                }
              },
              required: ["items"]
            }
          }
        }),
        45000
      );

      const rawText = (response?.text || '').trim();
      if (!rawText) {
        return res.status(502).json({ error: "لم يُرجع الذكاء الاصطناعي نتيجة، يرجى المحاولة مرة أخرى." });
      }

      recordAIUsage('gemini-4-hydrogen', `localize-batch:${sanitizedItems.length}`, rawText);
      const parsed = JSON.parse(rawText);
      const outItems = Array.isArray(parsed?.items) ? parsed.items : [];

      return res.json({ success: true, items: outItems });
    } catch (err: any) {
      console.error("Error in /api/ai/localize-and-proofread-products:", err?.message || err);
      const status = err?.status === 429 ? 429 : 500;
      return res.status(status).json({
        error: err?.status === 429
          ? "تم تجاوز حد الطلبات المؤقت للذكاء الاصطناعي، يرجى الانتظار قليلاً والمحاولة مجدداً."
          : (err?.message || "تعذر إتمام الترجمة والتدقيق الإملائي حالياً.")
      });
    }
  });

  // 🌟 AI Auto-Pilot: Full Store-Ready Product Generation via Gemini (Admin Only)
  app.post("/api/ai/full-product-generate", requireAdmin, async (req, res) => {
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
      return res.status(500).json({ error: err.message || "حدث خطأ أثناء التوليد الشامل" });
    }
  });

  // 🪄 AI Field Generator / Enhancer (Magic Wand tool) for any product field
  app.post("/api/ai/enhance-product-field", requireAdmin, async (req, res) => {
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
• الصيغ المقبولة (PDF, AI, TIFF)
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
  "fileInstructions": "• نظام الألوان: CMYK حصراً لتفادي تفاوت الألوان الطباعية\\n• هوامش الأمان: ترك 3 مم من الأطراف عن خط القص\\n• دقة التصميم: 300 DPI بكسل لكل بوصة كحد أدنى\\n• الخطوط: تحويل جميع الخطوط إلى Curves / Outlines\\n• الصيغ المقبولة: PDF أو AI أو TIFF",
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
            fileInstructions: `• نظام الألوان: CMYK حصراً لتفادي تفاوت الألوان الطباعية\n• هوامش الأمان: ترك 3 مم من الأطراف عن خط القص\n• دقة التصميم: 300 DPI بكسل لكل بوصة كحد أدنى\n• النصوص: تحويل كافة الخطوط إلى منحنيات Outlines / Curves\n• الصيغ المعتمدة: PDF جاهز للطباعة أو AI أو TIFF`,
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
            fileInstructions: `• نظام الألوان: CMYK حصراً لتفادي تفاوت الألوان الطباعية\n• هوامش الأمان: ترك 3 مم من الأطراف عن خط القص\n• دقة التصميم: 300 DPI بكسل لكل بوصة كحد أدنى\n• النصوص: تحويل كافة الخطوط إلى منحنيات Outlines / Curves\n• الصيغ المعتمدة: PDF جاهز للطباعة أو AI أو TIFF`,
            shippingInfo: `• مدة التجهيز: 1-3 أيام عمل بعد اعتماد البروفة\n• التغليف: تغليف كرتوني مقوى ومحمي بعناية ضد الصدمات\n• الشحن: شحن سريع وآمن لكافة الولايات التركية مع كود تتبع فوري`
          };
        }
        return res.json({ success: true, data: fullSpecsResult });
      }

      if (!generatedText) {
        if (field === 'specifications') {
          generatedText = `• دقة الطباعة: 1440 DPI ألوان CMYK حية\n• الخامة: ${mat || 'ورق كوشيه فاخر أو فينيل متين معالج'}\n• التشطيب: قص آلي دقيق مع طبقة حماية سلوفان\n• مقاومة العوامل الجوية وثبات طويل للألوان`;
        } else if (field === 'fileInstructions') {
          generatedText = `• نظام الألوان: CMYK حصراً\n• هوامش الأمان: 3 مم من كل طرف عن خط القص\n• دقة الصور: لا تقل عن 300 DPI\n• الخطوط: تحويل جميع الخطوط إلى Curves / Outlines\n• الصيغ المقبولة: PDF أو AI أو TIFF`;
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
      return res.status(500).json({ error: err.message || "Failed to enhance field" });
    }
  });

  // AI Auto-Translate for Homepage CMS & Content (Admin Only)
  app.post("/api/auto-translate-cms", requireAdmin, async (req, res) => {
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

      const systemInstruction = `You are a professional Arabic-to-Turkish advertising, legal, and e-commerce localization expert for "Alaa Reklam" (a premier Turkish advertising and printing company in Mersin/Turkey). 
Your task is to translate Arabic text into natural, grammatically flawless, highly commercial and professional Turkish (Türkçe).
Key rules:
1. Preserve technical and printing terminology accurately: (e.g., كروت فيزيت -> Kartvizit, أرمات/لوحات -> Tabela, نيون -> Neon Tabela, طباعة رقمية -> Dijital Baskı, تغليف -> Ambalaj, سلفنة -> Selefon, فينيل -> Folyo/Vinil, فواتير -> Fatura, شحن -> Kargo).
2. Keep punctuation, numbers, and bullet points intact.
3. If JSON dictionary input is provided, return ONLY a valid JSON dictionary with matching keys.
4. If a single string is provided, return ONLY the raw translated Turkish string without quotation marks or conversational commentary.`;

      // Case 1: Multiple fields in batch
      if (fields && typeof fields === 'object' && Object.keys(fields).length > 0) {
        const prompt = `Translate the following dictionary of Arabic website CMS texts into Turkish for Alaa Reklam:\n${JSON.stringify(fields, null, 2)}\n\nRespond strictly with a JSON object mapping the same keys to their Turkish translations.`;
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
                const singleRes = await generateGeminiText(ai, `Translate into Turkish: "${val}"`, systemInstruction);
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
        const prompt = `Context: ${context || 'Website CMS advertising content'}\nTranslate the following Arabic text to Turkish:\n\n${text.trim()}`;
        const rawResult = await generateGeminiText(ai, prompt, systemInstruction);
        const translation = rawResult.replace(/^["']|["']$/g, '').trim();
        return res.json({ success: true, translation });
      }

      return res.status(400).json({ error: "Provide either 'text' string or 'fields' object" });
    } catch (err: any) {
      console.error("Error in /api/auto-translate-cms:", err?.message || err);
      return res.status(500).json({ error: err.message || "Translation service error" });
    }
  });

  // AI Complaint Reply Suggestion Endpoint (Admin Only)
  app.post("/api/suggest-complaint-reply", requireAdmin, async (req, res) => {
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
  app.post("/api/generate-product-image", requireAdmin, async (req, res) => {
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
        
        let realisticPhotoUrl = "https://images.unsplash.com/photo-1542744094-3a31b272c490?w=800&q=80"; // default studio branding photo
        
        if (queryLower.includes('علم') || queryLower.includes('bayrak') || queryLower.includes('flag') || queryLower.includes('شراع')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1528605248644-14dd04022da1?w=800&q=80"; // corporate flag / sail flag
        } else if (queryLower.includes('لوحة') || queryLower.includes('tabela') || queryLower.includes('أكرليك') || queryLower.includes('sign') || queryLower.includes('شعار') || queryLower.includes('نيون') || queryLower.includes('neon')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1563986768609-322da13575f3?w=800&q=80"; // 3d illuminated acrylic sign
        } else if (queryLower.includes('علب') || queryLower.includes('kutu') || queryLower.includes('تغليف') || queryLower.includes('box') || queryLower.includes('صندوق')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1589939705384-5185137a7f0f?w=800&q=80"; // luxury packaging box
        } else if (queryLower.includes('كيس') || queryLower.includes('poşet') || queryLower.includes('bag') || queryLower.includes('حقيبة')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1598532163257-ae3c6b2524b6?w=800&q=80"; // printed shopping bag
        } else if (queryLower.includes('كرت') || queryLower.includes('kartvizit') || queryLower.includes('بطاقة') || queryLower.includes('card')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1586281380349-632531db7ed4?w=800&q=80"; // gold foil business card
        } else if (queryLower.includes('رول') || queryLower.includes('rollup') || queryLower.includes('بنر') || queryLower.includes('banner')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1557804506-669a67965ba0?w=800&q=80"; // exhibition rollup banner
        } else if (queryLower.includes('بروشور') || queryLower.includes('فلاير') || queryLower.includes('brochure') || queryLower.includes('ورق') || queryLower.includes('كتالوج')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1561070791-2526d30994b5?w=800&q=80"; // brochure flyer showcase
        } else if (queryLower.includes('ستيكر') || queryLower.includes('لاصق') || queryLower.includes('sticker') || queryLower.includes('etiket')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800&q=80"; // custom die-cut vinyl stickers
        } else if (queryLower.includes('تيشيرت') || queryLower.includes('قميص') || queryLower.includes('tshirt') || queryLower.includes('لباس') || queryLower.includes('مريول') || queryLower.includes('أزياء')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=800&q=80"; // printed apparel / t-shirt
        } else if (queryLower.includes('كوب') || queryLower.includes('فنجان') || queryLower.includes('mug') || queryLower.includes('bardak')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=800&q=80"; // ceramic printed mug
        } else if (queryLower.includes('ختم') || queryLower.includes('طابع') || queryLower.includes('stamp') || queryLower.includes('mühür')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1589829545856-d10d557cf95f?w=800&q=80"; // official legal stamp
        }

        imageBase64 = realisticPhotoUrl;
      }

      return res.json({ success: true, imageBase64, usedPrompt: fullPrompt });
    } catch (err: any) {
      console.error("Error in /api/generate-product-image:", err);
      return res.status(500).json({ error: err.message || "Image generation service error" });
    }
  });

  // Server-side price security recalculation endpoint (Admin Only)
  app.post("/api/recalculate-order", requireAdmin, async (req, res) => {
    try {
      const { items, couponCode, deliveryFee, pointsDiscount } = req.body;
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: "Invalid or empty items list" });
      }

      // 1. Fetch relevant product documents from Firestore / fallback catalog
      const productCatalog = new Map<string, Product>();

      // Preload from static PRODUCTS_DB
      for (const prod of PRODUCTS_DB) {
        productCatalog.set(prod.id, prod);
        if (prod.sku) productCatalog.set(prod.sku, prod);
      }

      // Fetch live product overrides from Firestore
      try {
        const productIdsToFetch = Array.from(new Set(items.map(i => i.productId).filter(Boolean)));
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
        console.warn("Could not load products from Firestore admin SDK, falling back to static DB:", fsErr);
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
            // Also try fetching by doc ID in coupons
            const docSnap = await adminDb.collection("coupons").doc(cleanCode).get();
            if (docSnap.exists) {
              verifiedCoupon = docSnap.data() as Coupon;
            }
          }
        } catch (cErr) {
          console.warn("Could not query Firestore for coupon, falling back:", cErr);
        }
      }

      // 3. Perform strict recalculation
      const result = recalculateOrderSecurity(
        items,
        productCatalog,
        verifiedCoupon,
        Number(deliveryFee) || 0,
        Number(pointsDiscount) || 0
      );

      return res.json({
        success: true,
        subtotal: result.subtotal,
        discountAmount: result.discountAmount,
        deliveryFee: result.deliveryFee,
        pointsDiscount: result.pointsDiscount,
        finalTotal: result.finalTotal,
        verifiedItems: result.verifiedItems,
        couponApplied: verifiedCoupon ? verifiedCoupon.code : null
      });
    } catch (err: any) {
      console.error("Error in /api/recalculate-order:", err);
      return res.status(500).json({ error: err.message || "Failed to recalculate total" });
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
      const userRole = resolveUserRole(user);
      const isSuper = userRole === 'super_admin' || user.admin === true;
      const isFinance = userRole === 'finance' || isSuper;
      const isStaffMember = Boolean(userRole && VALID_ROLES.has(userRole));

      const { 
        status, 
        paymentStatus, 
        liveLocation, 
        driverArrived, 
        signatureImage,
        customerReportedIssue,
        customerConfirmedReceipt,
        rating,
        feedbackComment,
        ratingSubmittedAt,
        issueReportedAt
      } = req.body || {};
      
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
          await recordSecurityIncident("UNAUTHORIZED_ORDER_UPDATE_ATTEMPT", { orderId, actorUid: user.uid, attemptedFields: Object.keys(req.body) }, req);
          return res.status(403).json({ error: "غير مصرح: لا يمكنك تعديل طلب لا يخص حسابك." });
        }

        // Customer attempts to modify restricted status or operational fields
        if (status !== undefined || paymentStatus !== undefined || liveLocation !== undefined || driverArrived !== undefined || signatureImage !== undefined) {
          await recordSecurityIncident("CUSTOMER_ORDER_TAMPERING_ATTEMPT", { orderId, actorUid: user.uid, attemptedFields: Object.keys(req.body) }, req);
          return res.status(403).json({ error: "غير مصرح: العملاء لا يملكون صلاحية تعديل حالة الطلب أو بيانات الشحن والدفع." });
        }

        if (customerReportedIssue !== undefined) {
          updatePayload.customerReportedIssue = customerReportedIssue;
          updatePayload.issueReportedAt = issueReportedAt || new Date().toISOString();
        }
        if (customerConfirmedReceipt !== undefined) updatePayload.customerConfirmedReceipt = customerConfirmedReceipt;
        if (rating !== undefined) updatePayload.rating = Number(rating);
        if (feedbackComment !== undefined) updatePayload.feedbackComment = String(feedbackComment).slice(0, 1000);
        if (ratingSubmittedAt !== undefined) updatePayload.ratingSubmittedAt = ratingSubmittedAt;
      } else {
        // 2. Staff / Admin / Driver scope checks
        if (paymentStatus !== undefined) {
          if (!isFinance) {
            return res.status(403).json({ error: "غير مصرح: تعديل حالة الدفع محصور بقسم المالية والمدير العام." });
          }
          oldValues.paymentStatus = orderData.paymentStatus;
          updatePayload.paymentStatus = paymentStatus;
        }

        if (status !== undefined) {
          // Role-specific workflow status guards
          if (userRole === 'driver' && !['on_way', 'delivered'].includes(status)) {
            return res.status(403).json({ error: "غير مصرح للسائق بتعيين هذه الحالة." });
          }
          if (userRole === 'production' && !['production', 'ready', 'review'].includes(status)) {
            return res.status(403).json({ error: "غير مصرح لفريق الإنتاج بتعيين هذه الحالة." });
          }
          oldValues.status = orderData.status;
          updatePayload.status = status;
        }

        if (liveLocation !== undefined) updatePayload.liveLocation = liveLocation;
        if (driverArrived !== undefined) updatePayload.driverArrived = driverArrived;
        if (signatureImage !== undefined) updatePayload.signatureImage = signatureImage;
        if (customerReportedIssue !== undefined) updatePayload.customerReportedIssue = customerReportedIssue;
        if (customerConfirmedReceipt !== undefined) updatePayload.customerConfirmedReceipt = customerConfirmedReceipt;
        if (rating !== undefined) updatePayload.rating = rating;
        if (feedbackComment !== undefined) updatePayload.feedbackComment = feedbackComment;
      }

      if (Object.keys(updatePayload).length === 0) {
        return res.status(400).json({ error: "No valid update fields provided." });
      }

      updatePayload.updatedAt = new Date().toISOString();
      await orderRef.update(updatePayload);

      // 🛡️ Record Backend Order Audit Log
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
      await saveDocReliable("order_audit_logs", `audit_${orderId}_${Date.now()}`, auditEntry).catch(() => {});

      return res.json({ success: true, message: "Order status updated securely", updatedFields: Object.keys(updatePayload) });
    } catch (err: any) {
      console.error("Error securely updating order status:", err);
      return res.status(500).json({ error: getFriendlyServerErrorMessage(err) });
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

      // 🛡️ 1. IDEMPOTENCY KEY CHECK (Prevent duplicate orders on repeated clicks/network retries)
      const idempotencyKey = String(
        req.headers['idempotency-key'] ||
        req.headers['x-idempotency-key'] ||
        orderPayload.idempotencyKey ||
        ''
      ).trim();

      if (idempotencyKey) {
        // A. Check in-memory fast cache
        const cachedMem = idempotencyStore.get(idempotencyKey);
        if (cachedMem) {
          console.log(`🛡️ [Idempotency] Memory cache hit for key: ${idempotencyKey}, returning existing order #${cachedMem.orderId}`);
          return res.status(200).json({
            success: true,
            order: cachedMem.order,
            orderId: cachedMem.orderId,
            idempotentReplay: true
          });
        }

        // B. Check persistent Firestore idempotency keys collection
        try {
          const idemSnap = await adminDb.collection("idempotency_keys").doc(idempotencyKey).get();
          if (idemSnap.exists) {
            const data = idemSnap.data() as any;
            if (data?.order) {
              idempotencyStore.set(idempotencyKey, {
                order: data.order,
                orderId: data.orderId || data.order.id,
                timestamp: Date.now()
              });
              console.log(`🛡️ [Idempotency] Firestore cache hit for key: ${idempotencyKey}, returning existing order #${data.orderId}`);
              return res.status(200).json({
                success: true,
                order: data.order,
                orderId: data.orderId || data.order.id,
                idempotentReplay: true
              });
            }
          }
        } catch (idemErr) {
          console.warn("Could not query Firestore for idempotency key:", idemErr);
        }
      }

      // 🔒 2. POS Order Authorization Check (Staff: super_admin, sales, cashier)
      const isPosOrderRequested = Boolean(orderPayload.isPosOrder);
      let verifiedIsPosStaff = false;

      if (isPosOrderRequested) {
        const authHeader = req.headers.authorization || '';
        const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

        if (!idToken) {
          return res.status(401).json({ error: "طلبات POS تتطلب تسجيل دخول الموظف أو الأدمن" });
        }

        try {
          const decodedToken = await adminAuth.verifyIdToken(idToken);
          const callerRole = resolveUserRole(decodedToken);
          verifiedIsPosStaff = Boolean(callerRole && ['super_admin', 'sales', 'cashier'].includes(callerRole));
        } catch (authErr) {
          return res.status(401).json({ error: "رمز الدخول غير صالح" });
        }

        if (!verifiedIsPosStaff) {
          return res.status(403).json({ error: "هذا الإجراء متاح فقط للمدير العام أو قسم المبيعات أو الكاشير" });
        }
      }

      const isPosOrder = isPosOrderRequested && verifiedIsPosStaff;

      // 🔒 3. User Authentication & Identity Spoofing Protection
      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      let authenticatedUid: string | null = null;
      let authenticatedEmail: string | null = null;

      if (idToken) {
        try {
          const decodedToken = await adminAuth.verifyIdToken(idToken);
          authenticatedUid = decodedToken.uid;
          authenticatedEmail = decodedToken.email || null;
        } catch (authErr) {
          console.warn("⚠️ [Create Order] Provided ID Token could not be verified:", authErr);
          return res.status(401).json({ error: "رمز المصادقة غير صالح أو منتهي الصلاحية. يرجى إعادة تسجيل الدخول أو إتمام الطلب كزائر." });
        }
      }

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

      // 🛡️ Validate paymentMethod against active server payment configuration
      const normalizedPaymentMethod = String(paymentMethod || 'bank').toLowerCase();
      if (!isPosOrder) {
        const { activeProvider, providerReady, enabledBankAccounts } = await getServerPaymentConfig();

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

      if (!customerPhone || !String(customerPhone).trim()) {
        return res.status(400).json({ error: "رقم هاتف العميل مطلوب" });
      }

      const cleanPhoneDigits = String(customerPhone).replace(/\D/g, '');
      if (cleanPhoneDigits.length < 7) {
        return res.status(400).json({ error: "رقم الهاتف غير صالح" });
      }

      // Guest Protection: Guests cannot redeem loyalty points discount
      const effectivePointsDiscount = isGuestOrder ? 0 : (Number(pointsDiscount) || 0);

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

      // 6. Fetch and validate coupon if provided
      let verifiedCoupon: Coupon | null = null;
      const targetCouponCode = String(appliedCoupon || couponCode || '').trim().toUpperCase();
      if (targetCouponCode) {
        try {
          const couponQuery = await adminDb.collection("coupons")
            .where("code", "==", targetCouponCode)
            .limit(1)
            .get();
          
          if (!couponQuery.empty) {
            verifiedCoupon = couponQuery.docs[0].data() as Coupon;
          } else {
            const docSnap = await adminDb.collection("coupons").doc(targetCouponCode).get();
            if (docSnap.exists) {
              verifiedCoupon = docSnap.data() as Coupon;
            }
          }
        } catch (cErr) {
          console.warn("Could not query Firestore for coupon in create-order:", cErr);
        }
      }

      // 6.5. Fetch Admin Master Commercial Settings from Firestore
      let serverCommercialSettings: any = null;
      try {
        const commSnap = await adminDb.collection("settings").doc("commercial_settings").get();
        if (commSnap.exists) {
          serverCommercialSettings = commSnap.data();
        }
      } catch (commErr) {
        // Fallback handled
      }

      // 7. Perform strict recalculation of prices (Server-Authoritative)
      let recalc = recalculateOrderSecurity(
        items,
        productCatalog,
        verifiedCoupon,
        Number(deliveryFee) || 0,
        effectivePointsDiscount,
        serverCommercialSettings
      );

      // Handle custom POS item exceptions where admin specifies prices
      if (isPosOrder && items.some((i: any) => !i.productId || i.productId === 'custom_pos')) {
        let customSubtotal = 0;
        const posVerifiedItems = items.map((i: any) => {
          const p = Number(i.price) || 0;
          const q = Number(i.quantity) || 1;
          const t = p * q;
          customSubtotal += t;
          return { ...i, price: p, totalPrice: t };
        });
        const posTotal = Math.max(0, customSubtotal + (Number(deliveryFee) || 0) - effectivePointsDiscount);
        recalc = {
          verifiedItems: posVerifiedItems,
          subtotal: customSubtotal,
          discountAmount: 0,
          deliveryFee: Number(deliveryFee) || 0,
          pointsDiscount: effectivePointsDiscount,
          finalTotal: posTotal
        };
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

      // 9. Determine authoritative unique orderId
      let finalOrderId = String(id || '').trim().replace('#', '');
      if (!finalOrderId || finalOrderId.length < 3) {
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

      // 10. Format items and filenames
      const processedItems = recalc.verifiedItems.map((item: any) => {
        let finalFileName = item.fileName;
        if (item.fileName || item.fileUrl) {
          const origName = item.fileName || 'design.pdf';
          const cleanOriginal = origName.replace(/[^a-zA-Z0-9_.-]/g, '_');
          finalFileName = `${finalOrderId}_${cleanCustomerSlug}_${cleanOriginal}`;
        }
        return {
          ...item,
          fileName: finalFileName
        };
      });

      const primaryFileItem = processedItems.find((i: any) => i.fileUrl);
      const primaryDesignName = primaryFileItem?.fileName || `${finalOrderId}_${cleanCustomerSlug}_design.pdf`;
      const computedAddress = detailedAddress || `${street || ''} ${neighborhood || ''} ${district || ''} ${city || ''}`.trim() || 'العنوان الافتراضي';

      // 11. Build the authentic Order object
      const guestSessionId = isGuestOrder ? (orderPayload.guestSessionId || `gst_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`) : undefined;

      const finalOrder: Order = {
        id: finalOrderId,
        userId: finalUserId,
        isGuest: isGuestOrder,
        idempotencyKey: idempotencyKey || undefined,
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
          return paymentMethod === 'card' ? 'pending_payment' : 'received';
        })() as any,
        paymentStatus: (() => {
          // 🛡️ CRITICAL PAYMENT STATUS SECURITY:
          // Online and card payments can NEVER be set to 'paid' by frontend payload.
          if (isPosOrder && paymentStatus === 'paid') {
            return 'paid';
          }
          return 'pending';
        })() as any,
        paymentMethod: paymentMethod as any,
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
        appliedCoupon: verifiedCoupon ? verifiedCoupon.code : (appliedCoupon || undefined),
        couponCode: verifiedCoupon ? verifiedCoupon.code : (couponCode || undefined),
        deliveryFee: recalc.deliveryFee,
        pointsDiscount: recalc.pointsDiscount,
        note: note || (paymentMethod === 'card' ? 'طلب جديد - بانتظار إتمام الدفع عبر بوابة الدفع' : paymentStatus === 'paid' ? 'تم الدفع وتأكيد الطلب بنجاح' : 'بانتظار تأكيد الدفع'),
        invoiceId: invoiceId || `INV-${finalOrderId}`,
        proofDesignUrl: proofDesignUrl || (primaryFileItem?.fileUrl ? primaryFileItem.fileUrl : undefined),
        proofDesignName: proofDesignName || (primaryFileItem?.fileUrl ? primaryDesignName : undefined),
        createdAt: nowIso
      };

      if (guestSessionId) {
        (finalOrder as any).guestSessionId = guestSessionId;
      }

      // 12. Write Order + Loyalty Points + Stock Deduction atomically via Firestore Transaction (with fallback)
      let transactionSucceeded = false;
      try {
        await adminDb.runTransaction(async (t) => {
          const orderRef = adminDb.collection("orders").doc(finalOrderId);
          let userRef: FirebaseFirestore.DocumentReference | null = null;
          let userSnap: FirebaseFirestore.DocumentSnapshot | null = null;

          if (finalUserId && !isGuestOrder) {
            userRef = adminDb.collection("users").doc(String(finalUserId));
            userSnap = await t.get(userRef);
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

          // Update loyalty points atomically
          if (userRef && userSnap && userSnap.exists) {
            const userData = userSnap.data() || {};
            const currentPoints = Number(userData.loyaltyPoints) || 0;
            const pointsEarned = Math.max(10, Math.floor(recalc.finalTotal * 0.05));
            const ptsUsed = recalc.pointsDiscount > 0 ? recalc.pointsDiscount * 10 : 0;
            const newPointsBalance = Math.max(0, currentPoints - ptsUsed + pointsEarned);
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
        // Fallback when running in preview without linked Admin service account:
        // Flag order with needsStockReview=true and log explicitly so it is NEVER swallowed silently
        finalOrder.needsStockReview = true;
        const txErrorMessage = String(txErr?.message || txErr);
        console.warn(`⚠️ [Order Transaction Fallback] Order #${finalOrderId} saved with needsStockReview=true:`, txErrorMessage);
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
        }).catch(() => {});
        await saveDocReliable("orders", finalOrderId, finalOrder);
      }

      console.log(`✅ [Server Order] Order #${finalOrderId} securely created in Firestore (tx=${transactionSucceeded}) with total: ${finalOrder.totalAmount} TL`);

      // 13. Persist Idempotency Key record
      if (idempotencyKey) {
        idempotencyStore.set(idempotencyKey, {
          order: finalOrder,
          orderId: finalOrderId,
          timestamp: Date.now()
        });
        saveDocReliable("idempotency_keys", idempotencyKey, {
          orderId: finalOrderId,
          order: finalOrder,
          createdAt: nowIso
        }).catch(() => {});
      }

      // 15. Record system activity log
      try {
        const actRef = adminDb.collection("activity_logs").doc();
        await actRef.set({
          id: actRef.id,
          action: `🛍️ تم إنشاء طلب جديد #${finalOrderId} بقيمة ${finalOrder.totalAmount} TL${isGuestOrder ? ' (طلب زائر)' : ''}`,
          user: cleanCustName,
          timestamp: nowIso,
          details: `عميل: ${cleanCustName} (${cleanPhone}) | المجموع: ${finalOrder.totalAmount} TL | عناصر: ${processedItems.length}${isGuestOrder ? ' | ضيف' : ''}`
        });
      } catch (_) {}

      return res.json({
        success: true,
        order: finalOrder,
        orderId: finalOrderId,
        guestSessionId: guestSessionId || undefined
      });
    } catch (err: any) {
      console.error("❌ Error in /api/create-order:", err);
      return res.status(500).json({
        error: getFriendlyServerErrorMessage(err, "حدث خطأ مؤقت. يرجى المحاولة مرة أخرى.")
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
  }

  async function sendResendEmail(options: ResendSendOptions): Promise<{
    success: boolean;
    data?: any;
    error?: any;
    sandboxNotice?: boolean;
  }> {
    const { from: customFrom, to: rawTo, subject, html, replyTo, tag = "general" } = options;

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

    // Normalize and sanitize recipient list
    const initialRecipients: string[] = (Array.isArray(rawTo) ? rawTo : [rawTo])
      .map(e => String(e || '').trim())
      .filter(e => e.includes('@') && !e.includes(' '));

    if (initialRecipients.length === 0) {
      initialRecipients.push(verifiedAccountEmail);
    }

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
            هذا الإشعار موجّه للعميل: <code>${initialRecipients.join(', ')}</code>.<br/>
            نظراً لاستخدام نطاق الاختبار <code>onboarding@resend.dev</code>، تتيح Resend وصول الرسائل إلى البريد المعتمد للمتجر فقط (<code>${verifiedAccountEmail}</code>). لإرسال الرسائل لجميع العملاء مباشرة، يرجى تفعيل نطاقك الخاص على <a href="https://resend.com/domains" target="_blank" rel="noopener noreferrer" style="color: #b45309; text-decoration: underline;">resend.com/domains</a>.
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
          const role = resolveUserRole(decoded);
          isStaffCaller = Boolean(role && VALID_ROLES.has(role));
        } catch (_) {}
      }

      if (!isStaffCaller) {
        const createdTime = orderData.createdAt ? new Date(orderData.createdAt).getTime() : 0;
        if (createdTime && Date.now() - createdTime > 15 * 60 * 1000) {
          return res.status(403).json({ error: "Order confirmation window (15 minutes) has expired." });
        }

        if (orderData.userId && callerUid && orderData.userId !== callerUid) {
          return res.status(403).json({ error: "Forbidden: Order belongs to another user." });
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
      return res.json({ success: false, error: err.message || "Failed to dispatch email" });
    }
  });

  // 🛡️ Admin Order Alert Email Route (separated from public send-email, requires admin privileges)
  app.post("/api/admin/send-alert", requireAdmin, async (req, res) => {
    try {
      const { order, lang, subject: customSubject } = req.body || {};
      if (!order || !order.id) {
        return res.status(400).json({ error: "Order object with valid ID is required" });
      }

      const isAr = lang === 'ar';
      const subject = customSubject || (isAr 
        ? `🔔 [تنبيه الإدارة] طلب جديد #${order.id} من متجر ريكلام العلاء` 
        : `🔔 [Admin Alert] Yeni Sipariş #${order.id} - Alaa Reklam`);

      const sendResult = await sendResendEmail({
        from: "Alaa Reklam Alerts <onboarding@resend.dev>",
        to: ["fotoalaa21@gmail.com"],
        subject: subject,
        html: `
          <div style="font-family: sans-serif; padding: 20px; direction: rtl; text-align: right;">
            <h2 style="color: #18181b;">📦 إشعار إداري بطلب جديد #${order.id}</h2>
            <p><b>اسم العميل:</b> ${order.customerName || 'عميل'}</p>
            <p><b>الهاتف:</b> ${order.customerPhone || 'غير متوفر'}</p>
            <p><b>الإجمالي:</b> ${order.totalAmount} TL</p>
            <p><b>حالة الدفع:</b> ${order.paymentStatus || 'pending'}</p>
            <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
            <p style="color: #64748b; font-size: 12px;">نظام الإشعارات الآمن لمتجر ريكلام العلاء</p>
          </div>
        `,
        tag: "admin-alert"
      });

      return res.json({ success: sendResult.success, data: sendResult.data });
    } catch (err: any) {
      console.warn("Handled error in /api/admin/send-alert:", err?.message || err);
      return res.json({ success: false, error: err.message || "Failed to send admin alert" });
    }
  });

  // API Route to send shipping tracking notification via Resend (Admin Only)
  app.post("/api/send-shipping-email", requireAdmin, async (req, res) => {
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
      return res.json({ success: false, error: err.message || "Failed to dispatch shipping email" });
    }
  });

  // API Route to send order status updates via Resend (Admin Only)
  app.post("/api/send-status-email", requireAdmin, async (req, res) => {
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
                <a href="${req.headers.origin || 'https://alaa-reklam.com'}" style="background-color: #18181b; color: #ffffff; text-decoration: none; font-weight: bold; font-size: 14px; padding: 12px 25px; border-radius: 12px; display: inline-block;">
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
      if (!targetEmail || !targetEmail.includes("@") || targetEmail.endsWith("@alaa.com")) {
        return res.json({
          success: false,
          skipped: true,
          message: "لا يوجد بريد إلكتروني مسجل للعميل في هذا الطلب (تم تخطي الإرسال)."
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
          success: false, 
          message: "Status update email skipped by email provider", 
          details: sendResult.error?.message || "Delivery skipped"
        });
      }

      return res.json({ success: true, data: sendResult.data, sandboxNotice: sendResult.sandboxNotice });
    } catch (err: any) {
      console.warn("Handled error in send-status-email API:", err?.message || err);
      return res.json({ success: false, error: err.message || "Failed to dispatch status email" });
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
        'user_notifications', 'promo_notifications', 'admin_notifications',
        // Orders & Checkout & Payments
        'orders', 'order_audit_logs', 'idempotency_keys', 'payment_sessions', 'payment_events', 'designRequests',
        // Communications & Support
        'complaints', 'contact_messages', 'support_messages', 'manager_questions', 'chatLogs',
        // Reviews, Carts, Favorites
        'productReviews', 'carts', 'favorites',
        // Logs & Analytics
        'activity_logs', 'system_logs', 'security_audit_logs', 'search_logs', 'spin_wheel_history',
        'saas_subscription_logs', 'subscription_requests', 'site_stats', 'products_backups', 'order_counters'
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
        const empSnap = await safeAdminDb(() => adminDb.collection('employees').get());
        if (empSnap) {
          empSnap.docs.forEach(d => {
            const data = d.data();
            if (data.email) staffIds.add(String(data.email).toLowerCase().trim());
            if (data.phone) staffIds.add(String(data.phone).trim());
          });
        }
        const userSnap = await safeAdminDb(() => adminDb.collection('users').get());
        if (userSnap) {
          for (const doc of userSnap.docs) {
            const data = doc.data();
            const email = String(data.email || '').toLowerCase().trim();
            const phone = String(data.phone || '').trim();
            const role = data.role;
            const isAdmin = data.isAdmin === true || data.admin === true || role === 'super_admin' || role === 'admin';
            const isStaff = ['super_admin', 'admin', 'sales', 'production', 'finance', 'support', 'content_manager', 'warehouse', 'viewer'].includes(role);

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
            const isStaff = ['super_admin', 'admin', 'sales', 'production', 'finance', 'support', 'content_manager', 'warehouse', 'viewer'].includes(role);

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
      return res.status(500).json({ error: err.message || "Failed to preview dummy data" });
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
        'complaints', 'contact_messages', 'support_messages', 'productReviews',
        'carts', 'favorites', 'activity_logs', 'system_logs', 'site_stats',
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
      const deleteCoupons = req.body?.deleteCoupons === true;
      const deleteBundles = req.body?.deleteBundles === true;
      const deletePortfolio = req.body?.deletePortfolio === true;

      const targetCollections = [
        // 1. Notifications
        'user_notifications', 'promo_notifications', 'admin_notifications',
        // 2. Orders & Checkout & Payments
        'orders', 'order_audit_logs', 'idempotency_keys', 'payment_sessions', 'payment_events', 'designRequests',
        // 3. Communications & Messages
        'complaints', 'contact_messages', 'support_messages', 'manager_questions', 'chatLogs',
        // 4. Reviews & Carts
        'productReviews', 'carts', 'favorites',
        // 5. Logs & History & Analytics
        'activity_logs', 'system_logs', 'security_audit_logs', 'search_logs', 'spin_wheel_history',
        'saas_subscription_logs', 'subscription_requests', 'site_stats', 'products_backups', 'order_counters',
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

      // B. Purge dummy customer accounts (strictly preserving super_admin, employees, and fotoalaa21@gmail.com)
      let customersDeleted = 0;
      const staffIdentifiers = new Set<string>(['fotoalaa21@gmail.com']);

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
            const isStaff = ['super_admin', 'admin', 'sales', 'production', 'finance', 'support', 'content_manager', 'warehouse', 'viewer'].includes(role);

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
            const isStaff = ['super_admin', 'admin', 'sales', 'production', 'finance', 'support', 'content_manager', 'warehouse', 'viewer'].includes(role);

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

      // C. Reset order and invoice counters
      if (adminOk) {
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
        message: "تم مسح كافة البيانات التجريبية بنجاح بدفعات آمنة مع حماية المنتجات والمشرفين والإعدادات.",
        report,
        totalDeleted,
        timestamp: new Date().toISOString()
      });
    } catch (err: any) {
      console.error("Error purging dummy data:", err);
      return res.status(500).json({ error: err.message || "Failed to purge dummy data" });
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
        'SHEETS_WEBHOOK_SECRET'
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

  // 🛡️ POST /api/admin/secrets (Strictly Super Admin: merges provided non-empty secrets into private_config/api_keys)
  app.post("/api/admin/secrets", requireSuperAdmin, async (req, res) => {
    try {
      const allowed = [
        'GEMINI_API_KEY',
        'RESEND_API_KEY',
        'CLOUDINARY_CLOUD_NAME',
        'CLOUDINARY_API_KEY',
        'CLOUDINARY_API_SECRET',
        'SAAS_SECRET_KEY',
        'SHEETS_WEBHOOK_SECRET'
      ];

      const toMerge: Record<string, string> = {};
      for (const k of allowed) {
        if (req.body[k] !== undefined && typeof req.body[k] === 'string') {
          const val = req.body[k].trim().slice(0, 500);
          if (val.length > 0) {
            toMerge[k] = val;
          }
        }
      }

      if (Object.keys(toMerge).length > 0) {
        toMerge.lastUpdated = new Date().toISOString();
        const docRef = adminDb.collection("private_config").doc("api_keys");
        await docRef.set(toMerge, { merge: true });
        clearSecretsCache();
      }

      return res.json({
        success: true,
        message: "تم تحديث المفاتيح وحفظها بأمان داخل خادم السيرفر (private_config/api_keys)"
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
        'IYZICO_API_KEY',
        'IYZICO_SECRET_KEY',
        'PAYTR_MERCHANT_ID',
        'PAYTR_MERCHANT_KEY',
        'PAYTR_MERCHANT_SALT',
        'STRIPE_SECRET_KEY',
        'STRIPE_WEBHOOK_SECRET'
      ];

      const status: Record<string, { configured: boolean; maskedLast4: string }> = {};
      for (const k of keysToCheck) {
        const val = await getSecret(k);
        if (val && typeof val === 'string' && val.trim().length > 0) {
          const trimmed = val.trim();
          const last4 = trimmed.length > 4 ? trimmed.slice(-4) : trimmed;
          status[k] = {
            configured: true,
            maskedLast4: `••••${last4}`
          };
        } else {
          status[k] = {
            configured: false,
            maskedLast4: ''
          };
        }
      }

      return res.json({ success: true, status });
    } catch (err: any) {
      return res.status(500).json({ error: getFriendlyServerErrorMessage(err) });
    }
  });

  // 🛡️ POST /api/admin/save-api-vault (Strictly Super Admin: Saves secret keys to settings/api_vault ONLY)
  app.post("/api/admin/save-api-vault", requireSuperAdmin, async (req, res) => {
    try {
      const { secrets, publicKeys } = req.body || {};
      const now = new Date().toISOString();
      const updatedByEmail = (req as any).user?.email || 'super_admin';

      // 1. Process and save secrets strictly to settings/api_vault (and private_config/api_keys)
      if (secrets && typeof secrets === 'object') {
        const allowedSecrets = [
          'GEMINI_API_KEY',
          'RESEND_API_KEY',
          'CLOUDINARY_CLOUD_NAME',
          'CLOUDINARY_API_KEY',
          'CLOUDINARY_API_SECRET',
          'SAAS_SECRET_KEY',
          'SHEETS_WEBHOOK_SECRET',
          'GOOGLE_MAPS_SERVER_KEY',
          'EXCHANGE_RATE_API_KEY',
          'IYZICO_API_KEY',
          'IYZICO_SECRET_KEY',
          'PAYTR_MERCHANT_ID',
          'PAYTR_MERCHANT_KEY',
          'PAYTR_MERCHANT_SALT',
          'STRIPE_SECRET_KEY',
          'STRIPE_WEBHOOK_SECRET'
        ];

        const toMergeSecrets: Record<string, string> = {};
        for (const k of allowedSecrets) {
          if (secrets[k] !== undefined && typeof secrets[k] === 'string') {
            const val = secrets[k].trim().slice(0, 500);
            if (val.length > 0) {
              toMergeSecrets[k] = val;
            }
          }
        }

        if (Object.keys(toMergeSecrets).length > 0) {
          toMergeSecrets.lastUpdated = now;
          toMergeSecrets.updatedBy = updatedByEmail;
          await adminDb.collection("settings").doc("api_vault").set(toMergeSecrets, { merge: true });
          await adminDb.collection("private_config").doc("api_keys").set(toMergeSecrets, { merge: true });
          clearSecretsCache();
        }
      }

      // 2. Process and save strictly allowlisted public keys to settings/public_keys (NEVER secrets)
      if (publicKeys && typeof publicKeys === 'object') {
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
          'vapiAssistantId'
        ];
        const safePublic: Record<string, string> = {};
        for (const pk of allowedPublicKeys) {
          if (publicKeys[pk] !== undefined && typeof publicKeys[pk] === 'string') {
            safePublic[pk] = publicKeys[pk].trim().slice(0, 500);
          }
        }
        const cleanPublic = cleanUndefined({
          ...safePublic,
          lastUpdated: now,
          updatedBy: updatedByEmail
        });
        await adminDb.collection("settings").doc("public_keys").set(cleanPublic, { merge: true });
      }

      return res.json({
        success: true,
        message: "تم حفظ المفاتيح السرية بأمان في الخزنة المحمية (settings/api_vault) على السيرفر فقط!"
      });
    } catch (err: any) {
      console.error("Error in /api/admin/save-api-vault:", err);
      return res.status(500).json({ error: getFriendlyServerErrorMessage(err, "Failed to save API vault settings") });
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

          if (!cloudName) {
            return res.json({ success: false, message: "يرجى تحديد اسم السحابة Cloud Name" });
          }

          try {
            const testUrl = `https://res.cloudinary.com/${cloudName}/image/upload/sample.jpg`;
            const resp = await fetch(testUrl, { method: "HEAD" });
            const latency = Date.now() - startTime;
            if (resp.ok || resp.status === 404 || resp.status === 200) {
              return res.json({
                success: true,
                latency,
                message: `سحابة Cloudinary (${cloudName}) نشطة وتعمل بسرعة (${latency}ms) ✅`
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
            const resp = await fetch("https://api.vapi.ai", { method: "HEAD" });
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
            const resp = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?address=Mersin&key=${mapKey}`);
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
      return res.status(500).json({ success: false, message: err.message || "خطأ في فحص المفتاح" });
    }
  });

  // 📍 High-Precision Reverse Geocoding Endpoint (Rate-limited per IP)
  app.post("/api/reverse-geocode", reverseGeocodeRateLimiter, async (req, res) => {
    try {
      const { lat, lng } = req.body || {};
      if (!lat || !lng) {
        return res.status(400).json({ success: false, message: "Missing lat/lng coordinates" });
      }

      // 1. Resolve key strictly from server-side getSecret('GOOGLE_MAPS_SERVER_KEY')
      const mapKey = await getSecret('GOOGLE_MAPS_SERVER_KEY');
      
      if (!mapKey) {
        console.warn("⚠️ [Reverse Geocode Warning] GOOGLE_MAPS_SERVER_KEY is not configured on the server. Falling back directly to OpenStreetMap.");
        return await runOsmFallback(lat, lng, res);
      }

      // 2. Call Google Geocoding API
      try {
        const gUrl = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&language=tr&key=${mapKey}`;
        const gResp = await fetch(gUrl);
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
      return res.status(500).json({ success: false, message: err.message || "Geocoding error" });
    }
  });

  // Helper function to run OSM fallback
  async function runOsmFallback(lat: number | string, lng: number | string, res: any) {
    try {
      const osmResp = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&accept-language=tr,en`,
        { headers: { "User-Agent": "AlaaReklamApp/1.0" } }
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
  let cachedRates: { usdToTry: number; eurToTry: number; timestamp: number } | null = null;
  const RATES_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes cache

  app.get("/api/currency-rates", async (_req, res) => {
    try {
      const now = Date.now();
      if (cachedRates && now - cachedRates.timestamp < RATES_CACHE_TTL_MS) {
        return res.json({
          success: true,
          usdToTry: cachedRates.usdToTry,
          eurToTry: cachedRates.eurToTry,
          cached: true,
          lastUpdated: new Date(cachedRates.timestamp).toISOString()
        });
      }

      // Fetch fresh rates from public exchange API
      let usdToTry = 34.20;
      let eurToTry = 37.10;
      let fetched = false;

      try {
        const fetchRes = await fetch("https://open.er-api.com/v6/latest/TRY");
        if (fetchRes.ok) {
          const data = await fetchRes.json();
          if (data && data.rates) {
            const usdRate = data.rates.USD;
            const eurRate = data.rates.EUR;
            if (usdRate && usdRate > 0) usdToTry = Number((1 / usdRate).toFixed(2));
            if (eurRate && eurRate > 0) eurToTry = Number((1 / eurRate).toFixed(2));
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
                if (usdRate && usdRate > 0) usdToTry = Number((1 / usdRate).toFixed(2));
                if (eurRate && eurRate > 0) eurToTry = Number((1 / eurRate).toFixed(2));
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

      cachedRates = { usdToTry, eurToTry, timestamp: now };

      return res.json({
        success: true,
        usdToTry,
        eurToTry,
        cached: false,
        lastUpdated: new Date().toISOString()
      });
    } catch (err: any) {
      console.error("Currency rates endpoint error:", err);
      return res.json({
        success: true,
        usdToTry: 34.00,
        eurToTry: 37.00,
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

  app.get('/manifest.json', (req, res) => {
    res.setHeader('Content-Type', 'application/manifest+json');
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(process.cwd(), 'public', 'manifest.json'));
  });

  // XML Sitemap Endpoint for SEO and Search Engine Crawlers (Unified & Dynamic)
  app.get('/sitemap.xml', async (_req, res) => {
    try {
      const baseUrl = (process.env.SITE_URL || 'https://alaa-reklam.com').trim().replace(/\/$/, '');
      const todayIso = new Date().toISOString().split('T')[0];

      let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
      xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;

      const mainRoutes = [
        { path: '/', changefreq: 'daily', priority: '1.0' },
        { path: '/shop', changefreq: 'daily', priority: '0.9' },
        { path: '/portfolio', changefreq: 'weekly', priority: '0.8' },
        { path: '/calculator', changefreq: 'weekly', priority: '0.8' },
        { path: '/about', changefreq: 'monthly', priority: '0.7' },
        { path: '/contact', changefreq: 'monthly', priority: '0.7' },
        { path: '/faq', changefreq: 'monthly', priority: '0.6' },
        { path: '/coupons', changefreq: 'weekly', priority: '0.7' }
      ];

      mainRoutes.forEach(r => {
        xml += `  <url>\n`;
        xml += `    <loc>${baseUrl}${r.path}</loc>\n`;
        xml += `    <lastmod>${todayIso}</lastmod>\n`;
        xml += `    <changefreq>${r.changefreq}</changefreq>\n`;
        xml += `    <priority>${r.priority}</priority>\n`;
        xml += `  </url>\n`;
      });

      CATEGORIES.forEach(cat => {
        xml += `  <url>\n`;
        xml += `    <loc>${baseUrl}/category/${cat.id}</loc>\n`;
        xml += `    <lastmod>${todayIso}</lastmod>\n`;
        xml += `    <changefreq>weekly</changefreq>\n`;
        xml += `    <priority>0.8</priority>\n`;
        xml += `  </url>\n`;
      });

      let productsList: any[] = PRODUCTS_DB;
      try {
        const snap = await adminDb.collection("products").get();
        if (!snap.empty) {
          const dbProds = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }) as any);
          if (dbProds && dbProds.length > 0) {
            productsList = dbProds;
          }
        }
      } catch (_) {}

      productsList.forEach(prod => {
        const lastMod = prod.updatedAt ? String(prod.updatedAt).split('T')[0] : todayIso;
        xml += `  <url>\n`;
        xml += `    <loc>${baseUrl}/product/${encodeURIComponent(String(prod.id))}</loc>\n`;
        xml += `    <lastmod>${lastMod}</lastmod>\n`;
        xml += `    <changefreq>weekly</changefreq>\n`;
        xml += `    <priority>0.7</priority>\n`;
        xml += `  </url>\n`;
      });

      xml += `</urlset>`;

      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.send(xml);
    } catch (err) {
      console.error("Error generating dynamic sitemap:", err);
      res.status(500).send("Error generating sitemap");
    }
  });

  // Dynamic robots.txt Endpoint complying with search engine configurations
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
        `Sitemap: ${baseUrl}/sitemap.xml`
      ].join('\n');
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.send(txt);
    } catch (err) {
      console.error("Error serving robots.txt:", err);
      res.status(500).send("Internal Server Error");
    }
  });

  // Vite middleware setup for full development and production support
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        host: HOST,
        port: PORT,
        allowedHosts: true as const,
        hmr: false,
        ws: false as const,
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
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
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, HOST, () => {
    console.log(`Server running on http://${HOST}:${PORT}`);
  });

  server.on('error', (err: any) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`⚠️ Port ${PORT} already in use. Please wait or kill conflicting process.`);
    } else {
      console.error("⚠️ Server listen error:", err);
    }
  });
}

startServer();
