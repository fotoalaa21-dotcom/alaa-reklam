import express from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import net from "net";
import dns from "dns/promises";
import { FieldValue as AdminFieldValue } from "firebase-admin/firestore";
import type { ServerContext } from "../context";
import { PRODUCTS_DB, CATEGORIES } from "../../constants";

export const CRITICAL_WRITE_FAILURE_MESSAGE = "لم يتم الحفظ، أعد المحاولة";
export const SUBSITE_KEY_CACHE_TTL_MS = 60_000;
export const EXPIRING_SOON_DAYS = 14;
export const SUBSCRIPTION_TIME_ZONE = "Europe/Istanbul";
export const MONITOR_FETCH_TIMEOUT_MS = 10_000;
export const ALERT_DEDUP_WINDOW_MS = 6 * 60 * 60 * 1000;
export const ALERT_RETRY_BACKOFF_MS = 5 * 60 * 1000;
export const CONSECUTIVE_FAILURES_ALERT_THRESHOLD = 2;
export const INVALID_KEY_ALERT_THRESHOLD = 5;
export const INVALID_KEY_WINDOW_MS = 5 * 60 * 1000;
export const CLEANUP_BATCH_LIMIT = 400;
export const ACTIVITY_RETENTION_DAYS = 30;
export const DAILY_STATS_RETENTION_DAYS = 90;
export const IDEMPOTENCY_RETENTION_DAYS = 7;
export const PAYMENT_EVENTS_RETENTION_DAYS = 90;

export const DEDUPED_ALERT_EVENT_TYPES = new Set<string>([
  "error",
  "quota_exceeded",
  "sync_failed",
  "security_alert",
  "operation_failed",
]);

export function buildAlertStateDocId(subsiteId: string, alertType: string): string {
  const cleanSite = String(subsiteId || "global").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80) || "global";
  const cleanType = String(alertType || "alert").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64) || "alert";
  return `${cleanSite}__${cleanType}`;
}

export const ALLOWED_SUBSITE_API_EVENT_TYPES = [
  "tenant_registered",
  "ping",
  "sso_verify",
  "subscription_renew",
  "order_sync",
  "error",
  "quota_exceeded",
  "sync_failed",
  "security_alert",
  "operation_failed",
  "booking_created",
] as const;

export type SubsiteApiEventType = (typeof ALLOWED_SUBSITE_API_EVENT_TYPES)[number];

export function buildDeterministicEventDocId(siteScopeKey: string, eventId: string): string {
  const normalized = `${siteScopeKey.trim().toLowerCase()}::${eventId.trim()}`;
  const hash = crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 32);
  return `evt_${hash}`;
}

export function buildDailyStatsDocId(subsiteId: string, dateKey: string): string {
  const cleanId = subsiteId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 96) || "unknown";
  return `${cleanId}_${dateKey}`;
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split(".").map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a === 198 && b === 51 && parts[2] === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && parts[2] === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast & reserved
  return false;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const raw = String(ip || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!raw) return true;
  const family = net.isIP(raw);
  if (family === 4) {
    return isPrivateOrReservedIpv4(raw);
  }
  if (family === 6) {
    if (raw === "::" || raw === "::1" || raw === "0:0:0:0:0:0:0:1" || raw === "0:0:0:0:0:0:0:0") {
      return true;
    }
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(raw);
    if (mapped) {
      return isPrivateOrReservedIpv4(mapped[1]);
    }
    if (/^(fc|fd)[0-9a-f]{2}:/.test(raw) || /^fe[89ab][0-9a-f]:/.test(raw) || raw.startsWith("ff")) {
      return true;
    }
    return false;
  }
  return true;
}

export async function validateSafeExternalHttpsUrl(
  rawUrl: unknown,
  dnsLookupFn: (hostname: string) => Promise<Array<{ address: string }>> = async (hostname) =>
    await dns.lookup(hostname, { all: true, verbatim: true })
): Promise<{ ok: boolean; url?: string; reason?: string }> {
  if (typeof rawUrl !== "string") {
    return { ok: false, reason: "invalid_url" };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, reason: "empty_url" };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: "invalid_url" };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, reason: "https_required" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: "credentials_not_allowed" };
  }
  const hostname = parsed.hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname) {
    return { ok: false, reason: "invalid_host" };
  }
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname === "metadata.google.internal" ||
    hostname === "metadata"
  ) {
    return { ok: false, reason: "internal_host_blocked" };
  }
  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      return { ok: false, reason: "private_ip_blocked" };
    }
    return { ok: true, url: parsed.toString() };
  }
  try {
    const records = await dnsLookupFn(hostname);
    if (!Array.isArray(records) || records.length === 0) {
      return { ok: false, reason: "dns_empty" };
    }
    for (const rec of records) {
      if (!rec?.address || isPrivateOrReservedIp(rec.address)) {
        return { ok: false, reason: "private_ip_blocked" };
      }
    }
  } catch {
    return { ok: false, reason: "dns_lookup_failed" };
  }
  return { ok: true, url: parsed.toString() };
}

export async function probeSubsiteServerHealth(
  rawUrl: unknown,
  deps?: {
    fetchImpl?: typeof fetch;
    dnsLookupFn?: (hostname: string) => Promise<Array<{ address: string }>>;
    timeoutMs?: number;
  }
): Promise<{
  serverOk: boolean;
  httpStatus: number | null;
  latencyMs: number;
  reason?: string;
}> {
  const validation = await validateSafeExternalHttpsUrl(rawUrl, deps?.dnsLookupFn);
  if (!validation.ok || !validation.url) {
    return {
      serverOk: false,
      httpStatus: null,
      latencyMs: 0,
      reason: validation.reason || "invalid_url",
    };
  }
  const fetchImpl = deps?.fetchImpl || globalThis.fetch;
  const timeoutMs = deps?.timeoutMs ?? MONITOR_FETCH_TIMEOUT_MS;
  const startedAt = Date.now();
  try {
    const response = await fetchImpl(validation.url, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "User-Agent": "AlaaReklamMonitor/1.0",
        Accept: "text/html,application/json,*/*;q=0.5",
      },
    });
    const latencyMs = Math.max(0, Date.now() - startedAt);
    const status = typeof response.status === "number" ? response.status : 0;
    if (status >= 300 && status < 400) {
      return {
        serverOk: true,
        httpStatus: status,
        latencyMs,
        reason: "redirect",
      };
    }
    return {
      serverOk: status >= 200 && status < 300,
      httpStatus: status,
      latencyMs,
      ...(status >= 200 && status < 300 ? {} : { reason: `http_${status}` }),
    };
  } catch (err: any) {
    const latencyMs = Math.max(0, Date.now() - startedAt);
    const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
    return {
      serverOk: false,
      httpStatus: null,
      latencyMs,
      reason: isTimeout ? "timeout" : "network_error",
    };
  }
}

export type ComputedSubscriptionStatus = "active" | "expiring_soon" | "expired" | "unknown";

export interface SubscriptionStatusResult {
  status: ComputedSubscriptionStatus;
  daysRemaining: number | null;
}

export interface SubscriptionStatusCounts {
  total: number;
  active: number;
  expiring_soon: number;
  expired: number;
  unknown: number;
}

export function getDateKeyInTimeZone(date: Date, timeZone: string = SUBSCRIPTION_TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const y = parts.find((p) => p.type === "year")?.value || "1970";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

function parseDayMsInIstanbul(value: unknown): number {
  if (typeof value !== "string") return NaN;
  const raw = value.trim();
  if (!raw) return NaN;
  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (ymdMatch) {
    const y = Number(ymdMatch[1]);
    const m = Number(ymdMatch[2]);
    const d = Number(ymdMatch[3]);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
      return NaN;
    }
    return dt.getTime();
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return NaN;
  const istKey = getDateKeyInTimeZone(parsed, SUBSCRIPTION_TIME_ZONE);
  const [y, m, d] = istKey.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function computeSubscriptionStatus(
  subscriptionEndDate: unknown,
  now: Date = new Date()
): SubscriptionStatusResult {
  const endMs = parseDayMsInIstanbul(subscriptionEndDate);
  if (!Number.isFinite(endMs)) {
    return { status: "unknown", daysRemaining: null };
  }
  const todayKey = getDateKeyInTimeZone(now, SUBSCRIPTION_TIME_ZONE);
  const [ty, tm, td] = todayKey.split("-").map(Number);
  const todayMs = Date.UTC(ty, tm - 1, td);
  const daysRemaining = Math.round((endMs - todayMs) / 86_400_000);
  if (daysRemaining < 0) {
    return { status: "expired", daysRemaining };
  }
  if (daysRemaining <= EXPIRING_SOON_DAYS) {
    return { status: "expiring_soon", daysRemaining };
  }
  return { status: "active", daysRemaining };
}

export function computeSubscriptionCounts<T extends { subscriptionStatus: ComputedSubscriptionStatus }>(
  list: T[]
): SubscriptionStatusCounts {
  const counts: SubscriptionStatusCounts = {
    total: list.length,
    active: 0,
    expiring_soon: 0,
    expired: 0,
    unknown: 0,
  };
  for (const item of list) {
    counts[item.subscriptionStatus] += 1;
  }
  return counts;
}

const SUBSCRIPTION_STATUS_RANK: Record<ComputedSubscriptionStatus, number> = {
  expired: 0,
  expiring_soon: 1,
  active: 2,
  unknown: 3,
};

export function sortSubsitesByUrgency<
  T extends { subscriptionStatus: ComputedSubscriptionStatus; daysRemaining: number | null; createdAt?: string }
>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const rankDiff = SUBSCRIPTION_STATUS_RANK[a.subscriptionStatus] - SUBSCRIPTION_STATUS_RANK[b.subscriptionStatus];
    if (rankDiff !== 0) return rankDiff;
    if (a.daysRemaining !== null && b.daysRemaining !== null && a.daysRemaining !== b.daysRemaining) {
      return a.daysRemaining - b.daysRemaining;
    }
    return (b.createdAt || "").localeCompare(a.createdAt || "");
  });
}

export function parseComparableDateMs(value: unknown): number {
  if (typeof value !== "string") return NaN;
  const raw = value.trim();
  if (!raw) return NaN;
  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (ymdMatch) {
    return Date.UTC(Number(ymdMatch[1]), Number(ymdMatch[2]) - 1, Number(ymdMatch[3]));
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return NaN;
  return Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
}

export function computeNextSubscriptionEndDate(
  currentEndDate: unknown,
  daysToAdd: number,
  now: Date = new Date()
): string {
  const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const currentMs = parseComparableDateMs(currentEndDate);
  const baseMs = Number.isFinite(currentMs) && currentMs > todayUtcMs ? currentMs : todayUtcMs;
  const nextMs = baseMs + daysToAdd * 24 * 60 * 60 * 1000;
  return new Date(nextMs).toISOString().split("T")[0];
}

export function buildDeterministicRenewalLogId(transactionId: string): string {
  const hash = crypto.createHash("sha256").update(transactionId.trim()).digest("hex").slice(0, 32);
  return `txn_${hash}`;
}

export function buildDeterministicSubsiteOrderId(siteScopeKey: string, subsiteOrderId: string): string {
  const normalizedKey = `${siteScopeKey.trim().toLowerCase()}::${subsiteOrderId.trim()}`;
  const hash = crypto.createHash("sha256").update(normalizedKey).digest("hex").slice(0, 12).toUpperCase();
  return `#SUB-${hash}`;
}

export function isAlreadyExistsError(err: any): boolean {
  if (!err) return false;
  const code = err?.code;
  const msg = String(err?.message || err || "").toLowerCase();
  return code === 6 || code === "already-exists" || msg.includes("already exists") || msg.includes("already_exists");
}

function isQuotaError(err: any, ctxChecker?: (e: any) => boolean): boolean {
  if (typeof ctxChecker === "function" && ctxChecker(err)) return true;
  if (!err) return false;
  const code = err?.code;
  const msg = String(err?.message || err || "").toLowerCase();
  return (
    code === 8 ||
    code === "resource-exhausted" ||
    msg.includes("resource_exhausted") ||
    msg.includes("quota limit exceeded") ||
    msg.includes("quota exceeded") ||
    msg.includes("free daily read units") ||
    msg.includes("free daily write units")
  );
}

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
    trackServerFirestoreOp,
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
    slug?: string;
    allowedSlugs?: string[];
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
    allowCatalogSync?: boolean;
  }

  const SUBSITES_FILE = path.join(process.cwd(), "subsites_registry.json");
  const subsitesMemoryMap = new Map<string, SubsiteRecord>();
  const subsiteKeyCache = new Map<string, { record: SubsiteRecord; cachedAt: number }>();
  let lastSyncedFromFirestoreAt: string | null = null;

  function invalidateSubsiteKeyCache(subsiteId: string, oldHash?: string): void {
    if (oldHash) {
      subsiteKeyCache.delete(oldHash);
    }
    for (const [hashKey, entry] of subsiteKeyCache.entries()) {
      if (entry.record?.id === subsiteId) {
        subsiteKeyCache.delete(hashKey);
      }
    }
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
        }
      }
    } catch (_) {}
  }

  function saveSubsitesToDisk(): void {
    try {
      const list = Array.from(subsitesMemoryMap.values());
      fs.writeFileSync(SUBSITES_FILE, JSON.stringify(list, null, 2), 'utf-8');
    } catch (err) {
      console.warn("⚠️ Failed to write subsites_registry.json to disk:", err);
    }
  }

  // Load any previously cached local registry without seeding defaults
  loadSubsitesFromDisk();

  async function getSubsitesList(): Promise<{
    subsites: SubsiteRecord[];
    stale: boolean;
    lastUpdated: string | null;
  }> {
    const cooldownUntil = typeof ctx.getFirestoreQuotaCooldownUntil === "function"
      ? ctx.getFirestoreQuotaCooldownUntil()
      : 0;

    if (!adminDb || Date.now() < cooldownUntil) {
      const cached = Array.from(subsitesMemoryMap.values());
      return {
        subsites: cached,
        stale: true,
        lastUpdated: lastSyncedFromFirestoreAt,
      };
    }

    try {
      const snapshot = await adminDb.collection("subsites_registry").get();
      const freshMap = new Map<string, SubsiteRecord>();
      snapshot.docs.forEach((doc) => {
        const data = { id: doc.id, ...doc.data() } as SubsiteRecord;
        freshMap.set(doc.id, data);
      });
      subsitesMemoryMap.clear();
      for (const [docId, data] of freshMap.entries()) {
        subsitesMemoryMap.set(docId, data);
      }
      lastSyncedFromFirestoreAt = new Date().toISOString();
      saveSubsitesToDisk();
      return {
        subsites: Array.from(subsitesMemoryMap.values()),
        stale: false,
        lastUpdated: lastSyncedFromFirestoreAt,
      };
    } catch (err: any) {
      if (isQuotaError(err, ctx.isServerFirestoreQuotaError)) {
        ctx.activateServerFirestoreQuotaCooldown?.(err);
      } else {
        console.warn("⚠️ Failed to read subsites_registry from Firestore:", err?.code || err?.message || err);
      }
      return {
        subsites: Array.from(subsitesMemoryMap.values()),
        stale: true,
        lastUpdated: lastSyncedFromFirestoreAt,
      };
    }
  }

  function formatSafeSubsite(record: SubsiteRecord, now: Date = new Date()) {
    const { keyHash: _omitKeyHash, ...rest } = record;
    const { status: subscriptionStatus, daysRemaining } = computeSubscriptionStatus(
      record.subscriptionEndDate,
      now
    );
    return {
      ...rest,
      subscriptionStatus,
      daysRemaining,
    };
  }

  // 🛡️ Helper: Explicit critical Firestore write wrapper (does NOT alter safeAdminDb)
  async function writeCriticalDb<T>(
    operation: string,
    fn: () => Promise<T>
  ): Promise<{ ok: boolean; value?: T; reason?: "quota" | "db_unavailable" | "already_exists" | "error"; code?: string }> {
    const cooldownUntil = typeof ctx.getFirestoreQuotaCooldownUntil === "function"
      ? ctx.getFirestoreQuotaCooldownUntil()
      : 0;
    if (Date.now() < cooldownUntil) {
      return { ok: false, reason: "quota", code: "quota_cooldown" };
    }
    if (!adminDb) {
      return { ok: false, reason: "db_unavailable", code: "db_unavailable" };
    }
    try {
      const value = await fn();
      return { ok: true, value };
    } catch (err: any) {
      if (isAlreadyExistsError(err)) {
        return { ok: false, reason: "already_exists", code: "already_exists" };
      }
      if (isQuotaError(err, ctx.isServerFirestoreQuotaError)) {
        ctx.activateServerFirestoreQuotaCooldown?.(err);
        return { ok: false, reason: "quota", code: "resource_exhausted" };
      }
      const errCode = err?.code !== undefined ? String(err.code).slice(0, 48) : "write_error";
      console.warn(`[writeCriticalDb] ${operation} failed:`, errCode);
      return { ok: false, reason: "error", code: errCode };
    }
  }

  async function alertCriticalWriteFailure(operationKey: string, reason: string): Promise<void> {
    if (typeof sendAdminTelegramAlert !== "function") return;
    const nowMs = Date.now();
    const tgHtml =
      `🚨 <b>تعذّر الحفظ في قاعدة البيانات</b>\n` +
      `⚙️ العملية: <code>${safeEsc(operationKey)}</code>\n` +
      `📌 السبب: <code>${safeEsc(reason)}</code>\n` +
      `🕒 ${safeEsc(new Date(nowMs).toLocaleString("ar-EG-u-nu-latn", { timeZone: SUBSCRIPTION_TIME_ZONE }))}`;
    await sendDedupedSubsiteAlert({
      subsiteId: "main_site",
      alertType: `write_fail_${operationKey}`,
      htmlMessage: tgHtml,
      tag: `subsite-write-fail-${operationKey}`,
      dedupWindowMs: ALERT_DEDUP_WINDOW_MS,
    });
  }

  function alertDisabledKeyAttempt(record: SubsiteRecord, routePath: string): void {
    const safePath = safeEsc(String(routePath || "/api/subsites").slice(0, 120));
    const safeName = safeEsc(String(record.name || record.id).slice(0, 120));
    const tgHtml =
      `🛡️ <b>تنبيه أمني: محاولة استخدام مفتاح موقع معطّل</b>\n` +
      `الموقع: <code>${safeName}</code> (<code>${safeEsc(record.id)}</code>)\n` +
      `المسار: <code>${safePath}</code>\n` +
      `🕒 ${safeEsc(new Date().toLocaleString("ar-EG-u-nu-latn", { timeZone: SUBSCRIPTION_TIME_ZONE }))}`;
    void sendDedupedSubsiteAlert({
      subsiteId: record.id,
      alertType: "security_disabled_key",
      htmlMessage: tgHtml,
      tag: "subsite-security-disabled-key",
    });
  }

  function trackInvalidKeyAttempt(req: express.Request): void {
    const rawIp = String(req.ip || req.socket?.remoteAddress || "unknown").trim();
    const ipHash = crypto.createHash("sha256").update(rawIp).digest("hex").slice(0, 16);
    const nowMs = Date.now();
    if (invalidKeyAttemptMap.size > 500) {
      for (const [k, ts] of invalidKeyAttemptMap.entries()) {
        const recent = ts.filter((t) => nowMs - t < INVALID_KEY_WINDOW_MS);
        if (recent.length === 0) invalidKeyAttemptMap.delete(k);
        else invalidKeyAttemptMap.set(k, recent);
      }
    }
    const attempts = (invalidKeyAttemptMap.get(ipHash) || []).filter((t) => nowMs - t < INVALID_KEY_WINDOW_MS);
    attempts.push(nowMs);
    invalidKeyAttemptMap.set(ipHash, attempts);

    if (attempts.length >= INVALID_KEY_ALERT_THRESHOLD) {
      const safePath = safeEsc(String(req.path || "/api/subsites").slice(0, 120));
      const tgHtml =
        `🛡️ <b>تنبيه أمني: محاولات متكررة بمفتاح API غير صحيح</b>\n` +
        `معرف المصدر (مشفّر): <code>${ipHash}</code>\n` +
        `عدد المحاولات خلال 5 دقائق: <code>${attempts.length}</code>\n` +
        `المسار: <code>${safePath}</code>\n` +
        `🕒 ${safeEsc(new Date(nowMs).toLocaleString("ar-EG-u-nu-latn", { timeZone: SUBSCRIPTION_TIME_ZONE }))}`;
      void sendDedupedSubsiteAlert({
        subsiteId: `src_${ipHash}`,
        alertType: "security_invalid_key",
        htmlMessage: tgHtml,
        tag: "subsite-security-invalid-key",
      });
    }
  }

  function findSubsiteByHashConstantTime(computedBuf: Buffer): SubsiteRecord | undefined {
    for (const record of subsitesMemoryMap.values()) {
      if (record.keyHash && record.keyHash.length === 64) {
        const recordBuf = Buffer.from(record.keyHash, "hex");
        if (recordBuf.length === computedBuf.length && crypto.timingSafeEqual(recordBuf, computedBuf)) {
          return record;
        }
      }
    }
    return undefined;
  }

  // 🛡️ Helper: Verify Subsite Sync Key strictly via `x-sync-api-key` header and SHA-256 timingSafeEqual
  // Cache TTL: 60 seconds. Falls back to last known cached record only if Firestore read fails due to quota.
  async function verifySubsiteKey(req: express.Request): Promise<{ subsite?: any; error?: string }> {
    const apiKey = typeof req.headers["x-sync-api-key"] === "string"
      ? req.headers["x-sync-api-key"].trim()
      : "";

    try {
      if (apiKey.length >= 16) {
        const computedHash = crypto.createHash("sha256").update(apiKey).digest("hex");
        const computedBuf = Buffer.from(computedHash, "hex");
        const nowMs = Date.now();

        // 1. Check short-lived in-memory key cache (60s TTL)
        const cached = subsiteKeyCache.get(computedHash);
        if (cached && cached.record?.keyHash && cached.record.keyHash.length === 64 && nowMs - cached.cachedAt < SUBSITE_KEY_CACHE_TTL_MS) {
          const cachedBuf = Buffer.from(cached.record.keyHash, "hex");
          if (cachedBuf.length === computedBuf.length && crypto.timingSafeEqual(cachedBuf, computedBuf)) {
            if (cached.record.status !== "active") {
              alertDisabledKeyAttempt(cached.record, req.path || "/api/subsites");
              return { error: "disabled" };
            }
            return { subsite: cached.record };
          }
        }

        // 2. Refresh from Firestore (authoritative source across server instances)
        const cooldownUntil = typeof ctx.getFirestoreQuotaCooldownUntil === "function"
          ? ctx.getFirestoreQuotaCooldownUntil()
          : 0;
        let firestoreQuotaBlocked = nowMs < cooldownUntil;
        let snapshot: any = null;
        let firestoreReadFailed = false;

        if (!firestoreQuotaBlocked && adminDb) {
          try {
            snapshot = await adminDb.collection("subsites_registry").where("keyHash", "==", computedHash).get();
          } catch (readErr: any) {
            firestoreReadFailed = true;
            if (isQuotaError(readErr, ctx.isServerFirestoreQuotaError)) {
              firestoreQuotaBlocked = true;
              ctx.activateServerFirestoreQuotaCooldown?.(readErr);
            } else {
              console.warn("[verifySubsiteKey] Firestore read failed:", readErr?.code || "read_error");
            }
          }
        } else if (!adminDb) {
          firestoreReadFailed = true;
        }

        if (snapshot) {
          if (!snapshot.empty) {
            const doc = snapshot.docs[0];
            const record = { id: doc.id, ...doc.data() } as SubsiteRecord;
            subsitesMemoryMap.set(doc.id, record);
            subsiteKeyCache.set(computedHash, { record, cachedAt: Date.now() });
            saveSubsitesToDisk();

            if (record.status !== "active") {
              alertDisabledKeyAttempt(record, req.path || "/api/subsites");
              return { error: "disabled" };
            }
            return { subsite: record };
          }

          // Confirmed absent in Firestore: key was disabled, replaced, or deleted on another instance
          subsiteKeyCache.delete(computedHash);
          const staleMem = findSubsiteByHashConstantTime(computedBuf);
          if (staleMem) {
            staleMem.keyHash = "";
            subsitesMemoryMap.set(staleMem.id, staleMem);
            saveSubsitesToDisk();
          }
        } else if (firestoreQuotaBlocked || firestoreReadFailed) {
          if (firestoreQuotaBlocked) {
            const fallbackRecord = cached?.record || findSubsiteByHashConstantTime(computedBuf);
            if (fallbackRecord) {
              console.warn("[verifySubsiteKey] Firestore quota unavailable; using last known cached subsite record", {
                subsiteId: fallbackRecord.id,
              });
              if (fallbackRecord.status !== "active") {
                alertDisabledKeyAttempt(fallbackRecord, req.path || "/api/subsites");
                return { error: "disabled" };
              }
              return { subsite: fallbackRecord };
            }
          }
        }
      }

      // 3. Verified Admin Bearer token check
      const isAdmin = await checkIsAdminQuiet(req);
      if (isAdmin) {
        return { subsite: { id: "admin_session", name: "Admin Dashboard", status: "active" } };
      }

      // Record repeated invalid key attempts without ever storing or logging the raw key
      if (apiKey.length > 0) {
        trackInvalidKeyAttempt(req);
      }

      return { error: "missing" };
    } catch (err) {
      console.warn("[verifySubsiteKey] Exception handled:", (err as any)?.code || "error");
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
  // 🔐 ONE-TIME SSO CODE STORE (60s TTL, Hashed SHA-256 Only, Atomic Firestore)
  // No in-memory code fallback: multi-instance Cloud Run safety requires fail-closed Firestore.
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
    subsiteId?: string;
    used: boolean;
    createdAt: number;
    expiresAt: number;
    usedAt?: string;
    verifiedBySubsiteId?: string;
  }

  const SSO_CODE_TTL_MS = 60_000;
  const ssoIssueThrottleMap = new Map<string, number[]>();

  const noopRateLimiter: express.RequestHandler = (_req, _res, next) => next();
  const ssoIssueIpRateLimiter = typeof ctx.createRateLimiter === "function"
    ? ctx.createRateLimiter({
        bucketName: "sso_issue_ip",
        windowMs: 60 * 1000,
        max: 30,
        message: "Too many SSO issue requests from this network. Please wait a minute.",
      })
    : noopRateLimiter;
  const ssoVerifyRateLimiter = typeof ctx.createRateLimiter === "function"
    ? ctx.createRateLimiter({
        bucketName: "sso_verify_ip",
        windowMs: 60 * 1000,
        max: 120,
        message: "Too many SSO verification requests. Please wait a moment.",
      })
    : noopRateLimiter;

  const FIRST_PARTY_MAIN_ORIGINS = new Set([
    "https://alaa-reklam.com",
    "https://www.alaa-reklam.com",
    "https://alaareklam.com",
    "https://www.alaareklam.com",
    "https://alaa-reklam.web.app",
    "https://alaa-reklam.firebaseapp.com",
    "https://reklam-alaa.web.app",
    "https://reklam-alaa.firebaseapp.com",
  ]);

  function normalizeSsoOrigin(rawOrigin: unknown): string | null {
    if (typeof rawOrigin !== "string") return null;
    const trimmed = rawOrigin.trim();
    if (!trimmed || trimmed.length > 200) return null;
    try {
      const parsed = new URL(trimmed);
      if (parsed.username || parsed.password) return null;
      const isProd = process.env.NODE_ENV === "production";
      const isLocalhost = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
      if (parsed.protocol === "https:") {
        return parsed.origin.toLowerCase();
      }
      if (!isProd && parsed.protocol === "http:" && isLocalhost) {
        return parsed.origin.toLowerCase();
      }
      return null;
    } catch {
      return null;
    }
  }

  function isFirstPartyMainOrigin(normalizedOrigin: string, req?: express.Request): boolean {
    if (!normalizedOrigin) return false;
    if (FIRST_PARTY_MAIN_ORIGINS.has(normalizedOrigin)) return true;
    const siteEnvOrigin = normalizeSsoOrigin(process.env.SITE_URL || process.env.APP_URL || "");
    if (siteEnvOrigin && normalizedOrigin === siteEnvOrigin) return true;
    if (process.env.NODE_ENV !== "production") {
      if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalizedOrigin)) return true;
    }
    if (req) {
      try {
        const parsed = new URL(normalizedOrigin);
        const forwardedHost = typeof req.headers["x-forwarded-host"] === "string"
          ? req.headers["x-forwarded-host"].split(",")[0].trim().toLowerCase()
          : "";
        const reqHost = (forwardedHost || req.get("host") || "").trim().toLowerCase();
        if (
          reqHost &&
          parsed.host.toLowerCase() === reqHost &&
          /(\.|^)(alaa-reklam\.com|alaareklam\.com|web\.app|firebaseapp\.com|run\.app)$/i.test(parsed.hostname)
        ) {
          return true;
        }
      } catch {
        return false;
      }
    }
    return false;
  }

  function getSubsiteBoundSlugs(record: SubsiteRecord): string[] {
    const out = new Set<string>();
    if (typeof record.slug === "string") {
      const s = sanitizeSlug(record.slug);
      if (s) out.add(s);
    }
    if (Array.isArray(record.allowedSlugs)) {
      for (const raw of record.allowedSlugs) {
        const s = sanitizeSlug(raw);
        if (s) out.add(s);
      }
    }
    return Array.from(out);
  }

  async function loadAuthoritativeSubsitesForSso(): Promise<
    | { ok: true; subsites: SubsiteRecord[] }
    | { ok: false; reason: "db_unavailable" | "quota" | "error" }
  > {
    const cooldownUntil = typeof ctx.getFirestoreQuotaCooldownUntil === "function"
      ? ctx.getFirestoreQuotaCooldownUntil()
      : 0;
    if (!adminDb) {
      return { ok: false, reason: "db_unavailable" };
    }
    if (Date.now() < cooldownUntil) {
      return { ok: false, reason: "quota" };
    }
    try {
      const snapshot = await adminDb.collection("subsites_registry").get();
      trackServerFirestoreOp?.("sso:subsites-registry-read", "read", snapshot.size || 1);
      const subsites: SubsiteRecord[] = [];
      snapshot.docs.forEach((doc) => {
        subsites.push({ id: doc.id, ...doc.data() } as SubsiteRecord);
      });
      return { ok: true, subsites };
    } catch (err: any) {
      if (isQuotaError(err, ctx.isServerFirestoreQuotaError)) {
        ctx.activateServerFirestoreQuotaCooldown?.(err);
        return { ok: false, reason: "quota" };
      }
      return { ok: false, reason: "error" };
    }
  }

  function pruneSsoThrottleMap(nowMs: number): void {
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
    | "subsite_deleted"
    | "error"
    | "quota_exceeded"
    | "sync_failed"
    | "security_alert"
    | "operation_failed"
    | "booking_created";

  interface SubsiteActivityLog {
    id: string;
    eventId?: string;
    subsiteId?: string;
    type: SubsiteEventType;
    title: string;
    message: string;
    source: string;
    actorEmail?: string;
    read: boolean;
    telegramSent: boolean;
    createdAt: string;
  }

  interface SubsiteHealthSnapshot {
    serverOk: boolean | null;
    serverCheckedAt: string | null;
    serverHttpStatus: number | null;
    serverLatencyMs: number | null;
    serverCheckSource: string | null;
    dbOk: boolean | null;
    dbCheckedAt: string | null;
    operationsOk: boolean | null;
    operationsCheckedAt: string | null;
    lastActivityAt: string | null;
    lastEventType: string | null;
    lastContactAt: string | null;
    lastHeartbeatAt: string | null;
    syncStatus: "ok" | "failed" | "unknown";
    notificationStatus: "ok" | "failed" | "unmeasured";
  }

  interface SubsiteDailyStatsSnapshot {
    date: string;
    orders: number;
    bookings: number;
    errors: number;
    syncFailures: number;
  }

  interface AlertStateEntry {
    subsiteId: string;
    alertType: string;
    lastSentMs: number;
    lastSentAt: string;
    endDate?: string;
    updatedAt: string;
  }

  const MAX_ACTIVITY_LOGS = 100;
  const subsiteActivityLogs: SubsiteActivityLog[] = [];
  const telegramEventThrottleMap = new Map<string, number>();
  const subsiteEventRateMap = new Map<string, number[]>();
  const alertStateMemoryMap = new Map<string, AlertStateEntry>();
  const alertRetryBackoffMap = new Map<string, number>();
  const inFlightAlertKeys = new Set<string>();
  const invalidKeyAttemptMap = new Map<string, number[]>();

  async function sendDedupedSubsiteAlert(params: {
    subsiteId: string;
    alertType: string;
    htmlMessage: string;
    tag?: string;
    dedupWindowMs?: number;
    endDate?: string;
  }): Promise<{ sent: boolean; suppressed: boolean; reason?: string }> {
    if (typeof sendAdminTelegramAlert !== "function") {
      return { sent: false, suppressed: false, reason: "telegram_unavailable" };
    }
    const docId = buildAlertStateDocId(params.subsiteId, params.alertType);
    const dedupWindowMs = typeof params.dedupWindowMs === "number" ? params.dedupWindowMs : ALERT_DEDUP_WINDOW_MS;
    const nowMs = Date.now();

    if (inFlightAlertKeys.has(docId)) {
      return { sent: false, suppressed: true, reason: "in_flight" };
    }

    const isSuppressed = (entry?: AlertStateEntry | null): boolean => {
      if (!entry) return false;
      if (params.endDate) {
        return entry.endDate === params.endDate;
      }
      return typeof entry.lastSentMs === "number" && nowMs - entry.lastSentMs < dedupWindowMs;
    };

    // 1. Check in-memory mirror first (works even during Firestore quota exhaustion)
    const memEntry = alertStateMemoryMap.get(docId);
    if (isSuppressed(memEntry)) {
      return { sent: false, suppressed: true, reason: "dedup_memory" };
    }

    // Brief backoff after failed delivery so broken Telegram config doesn't hammer the API
    const lastFailureMs = alertRetryBackoffMap.get(docId) || 0;
    if (lastFailureMs && nowMs - lastFailureMs < ALERT_RETRY_BACKOFF_MS) {
      return { sent: false, suppressed: true, reason: "retry_backoff" };
    }

    // 2. Check persisted Firestore state (skipped silently during quota cooldown)
    const cooldownUntil = typeof ctx.getFirestoreQuotaCooldownUntil === "function"
      ? ctx.getFirestoreQuotaCooldownUntil()
      : 0;
    if (adminDb && nowMs >= cooldownUntil) {
      try {
        const snap = await adminDb.collection("subsite_alert_state").doc(docId).get();
        if (snap.exists) {
          const data = snap.data() as Partial<AlertStateEntry>;
          const remoteEntry: AlertStateEntry = {
            subsiteId: String(data.subsiteId || params.subsiteId),
            alertType: String(data.alertType || params.alertType),
            lastSentMs: typeof data.lastSentMs === "number" ? data.lastSentMs : 0,
            lastSentAt: typeof data.lastSentAt === "string" ? data.lastSentAt : "",
            ...(typeof data.endDate === "string" ? { endDate: data.endDate } : {}),
            updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : "",
          };
          alertStateMemoryMap.set(docId, remoteEntry);
          if (isSuppressed(remoteEntry)) {
            return { sent: false, suppressed: true, reason: "dedup_firestore" };
          }
        }
      } catch (err: any) {
        if (isQuotaError(err, ctx.isServerFirestoreQuotaError)) {
          ctx.activateServerFirestoreQuotaCooldown?.(err);
        }
        // Continue with in-memory copy only
      }
    }

    inFlightAlertKeys.add(docId);
    try {
      const tgRes = await sendAdminTelegramAlert(params.htmlMessage, params.tag || `subsite-${params.alertType}`);
      if (tgRes?.sent) {
        const sentIso = new Date(nowMs).toISOString();
        const savedEntry: AlertStateEntry = {
          subsiteId: params.subsiteId,
          alertType: params.alertType,
          lastSentMs: nowMs,
          lastSentAt: sentIso,
          ...(params.endDate ? { endDate: params.endDate } : {}),
          updatedAt: sentIso,
        };
        alertStateMemoryMap.set(docId, savedEntry);
        alertRetryBackoffMap.delete(docId);

        // Best-effort Firestore write (never throw if quota exhausted)
        void safeAdminDb(async () => {
          if (!adminDb) return;
          await adminDb.collection("subsite_alert_state").doc(docId).set(savedEntry, { merge: true });
        }).catch(() => {});
        return { sent: true, suppressed: false };
      }
      alertRetryBackoffMap.set(docId, nowMs);
      return { sent: false, suppressed: false, reason: tgRes?.reason || "send_failed" };
    } catch {
      alertRetryBackoffMap.set(docId, nowMs);
      return { sent: false, suppressed: false, reason: "unexpected_error" };
    } finally {
      inFlightAlertKeys.delete(docId);
    }
  }

  async function clearAlertState(subsiteId: string, alertType: string): Promise<void> {
    const docId = buildAlertStateDocId(subsiteId, alertType);
    alertStateMemoryMap.delete(docId);
    alertRetryBackoffMap.delete(docId);
    try {
      await safeAdminDb(async () => {
        if (!adminDb) return;
        await adminDb.collection("subsite_alert_state").doc(docId).delete();
      });
    } catch {
      // Best-effort delete only
    }
  }

  let lastDailyCleanupDateKey = "";

  async function runDailySubsiteRetentionCleanup(now: Date): Promise<{
    ran: boolean;
    dateKey: string;
    skippedReason?: string;
    deleted: {
      subsite_activity_logs: number;
      admin_notifications: number;
      subsite_daily_stats: number;
      sso_codes: number;
      idempotency_keys: number;
      payment_events: number;
    };
  }> {
    const dateKey = getDateKeyInTimeZone(now, SUBSCRIPTION_TIME_ZONE);
    const emptyDeleted = {
      subsite_activity_logs: 0,
      admin_notifications: 0,
      subsite_daily_stats: 0,
      sso_codes: 0,
      idempotency_keys: 0,
      payment_events: 0,
    };

    if (lastDailyCleanupDateKey === dateKey) {
      return { ran: false, dateKey, skippedReason: "already_ran_memory", deleted: emptyDeleted };
    }

    const cooldownUntil = typeof ctx.getFirestoreQuotaCooldownUntil === "function"
      ? ctx.getFirestoreQuotaCooldownUntil()
      : 0;
    if (!adminDb || Date.now() < cooldownUntil) {
      return { ran: false, dateKey, skippedReason: "firestore_unavailable", deleted: emptyDeleted };
    }

    const markerRef = adminDb.collection("subsite_alert_state").doc("system__daily_cleanup");
    try {
      const markerSnap = await markerRef.get();
      trackServerFirestoreOp?.("monitor-tick:cleanup-marker", "read", 1);
      if (markerSnap.exists && markerSnap.data()?.lastRunDateKey === dateKey) {
        lastDailyCleanupDateKey = dateKey;
        return { ran: false, dateKey, skippedReason: "already_ran_firestore", deleted: emptyDeleted };
      }
    } catch {
      // Continue only if memory hasn't run today? Fail safe to avoid quota burn during errors.
      return { ran: false, dateKey, skippedReason: "marker_read_failed", deleted: emptyDeleted };
    }

    const nowMs = now.getTime();
    const cutoff30Iso = new Date(nowMs - ACTIVITY_RETENTION_DAYS * 86_400_000).toISOString();
    const cutoff90DateKey = getDateKeyInTimeZone(
      new Date(nowMs - DAILY_STATS_RETENTION_DAYS * 86_400_000),
      SUBSCRIPTION_TIME_ZONE
    );

    const deleteDocsBatch = async (routeKey: string, docsToDelete: any[]): Promise<number> => {
      if (docsToDelete.length === 0) return 0;
      const capped = docsToDelete.slice(0, CLEANUP_BATCH_LIMIT);
      const batch = adminDb.batch();
      for (const docSnap of capped) {
        batch.delete(docSnap.ref);
      }
      await batch.commit();
      trackServerFirestoreOp?.(routeKey, "delete", capped.length);
      return capped.length;
    };

    const deleted = { ...emptyDeleted };

    // 1. subsite_activity_logs older than 30 days
    let deletedActivityIds: string[] = [];
    try {
      const snap = await adminDb
        .collection("subsite_activity_logs")
        .where("createdAt", "<", cutoff30Iso)
        .limit(CLEANUP_BATCH_LIMIT)
        .get();
      trackServerFirestoreOp?.("monitor-tick:cleanup-activity-logs", "read", snap.size);
      const cappedDocs = snap.docs.slice(0, CLEANUP_BATCH_LIMIT);
      deleted.subsite_activity_logs = await deleteDocsBatch("monitor-tick:cleanup-activity-logs", cappedDocs);
      if (deleted.subsite_activity_logs > 0) {
        deletedActivityIds = cappedDocs.map((d: any) => d.id);
      }
    } catch (err: any) {
      if (isQuotaError(err, ctx.isServerFirestoreQuotaError)) {
        ctx.activateServerFirestoreQuotaCooldown?.(err);
      }
    }

    // 2. admin_notifications sharing the exact IDs of deleted subsite_activity_logs (no date query or JS filter)
    if (deletedActivityIds.length > 0) {
      try {
        const cappedIds = deletedActivityIds.slice(0, CLEANUP_BATCH_LIMIT);
        const batch = adminDb.batch();
        for (const id of cappedIds) {
          batch.delete(adminDb.collection("admin_notifications").doc(id));
        }
        await batch.commit();
        trackServerFirestoreOp?.("monitor-tick:cleanup-admin-notifications", "delete", cappedIds.length);
        deleted.admin_notifications = cappedIds.length;
      } catch (err: any) {
        if (isQuotaError(err, ctx.isServerFirestoreQuotaError)) {
          ctx.activateServerFirestoreQuotaCooldown?.(err);
        }
      }
    }

    // 3. subsite_daily_stats older than 90 days
    try {
      const snap = await adminDb
        .collection("subsite_daily_stats")
        .where("date", "<", cutoff90DateKey)
        .limit(CLEANUP_BATCH_LIMIT)
        .get();
      trackServerFirestoreOp?.("monitor-tick:cleanup-daily-stats", "read", snap.size);
      deleted.subsite_daily_stats = await deleteDocsBatch("monitor-tick:cleanup-daily-stats", snap.docs);
    } catch (err: any) {
      if (isQuotaError(err, ctx.isServerFirestoreQuotaError)) {
        ctx.activateServerFirestoreQuotaCooldown?.(err);
      }
    }

    // 4. Expired sso_codes ONLY (zero changes to SSO issue/verify logic)
    try {
      const snap = await adminDb
        .collection("sso_codes")
        .where("expiresAt", "<", nowMs)
        .limit(CLEANUP_BATCH_LIMIT)
        .get();
      trackServerFirestoreOp?.("monitor-tick:cleanup-sso-codes", "read", snap.size);
      deleted.sso_codes = await deleteDocsBatch("monitor-tick:cleanup-sso-codes", snap.docs);
    } catch (err: any) {
      if (isQuotaError(err, ctx.isServerFirestoreQuotaError)) {
        ctx.activateServerFirestoreQuotaCooldown?.(err);
      }
    }

    // 5. Expired idempotency_keys older than 7 days (prevents unbounded collection growth)
    const cutoffIdemIso = new Date(nowMs - IDEMPOTENCY_RETENTION_DAYS * 86_400_000).toISOString();
    try {
      const snap = await adminDb
        .collection("idempotency_keys")
        .where("createdAt", "<", cutoffIdemIso)
        .limit(CLEANUP_BATCH_LIMIT)
        .get();
      trackServerFirestoreOp?.("monitor-tick:cleanup-idempotency-keys", "read", snap.size);
      deleted.idempotency_keys = await deleteDocsBatch("monitor-tick:cleanup-idempotency-keys", snap.docs);
    } catch (err: any) {
      if (isQuotaError(err, ctx.isServerFirestoreQuotaError)) {
        ctx.activateServerFirestoreQuotaCooldown?.(err);
      }
    }

    // 6. Old payment_events older than 90 days (keeps recent audit/idempotency trail)
    const cutoffPayEventsIso = new Date(nowMs - PAYMENT_EVENTS_RETENTION_DAYS * 86_400_000).toISOString();
    try {
      const snap = await adminDb
        .collection("payment_events")
        .where("createdAt", "<", cutoffPayEventsIso)
        .limit(CLEANUP_BATCH_LIMIT)
        .get();
      trackServerFirestoreOp?.("monitor-tick:cleanup-payment-events", "read", snap.size);
      deleted.payment_events = await deleteDocsBatch("monitor-tick:cleanup-payment-events", snap.docs);
    } catch (err: any) {
      if (isQuotaError(err, ctx.isServerFirestoreQuotaError)) {
        ctx.activateServerFirestoreQuotaCooldown?.(err);
      }
    }

    lastDailyCleanupDateKey = dateKey;
    try {
      await markerRef.set(
        {
          subsiteId: "system",
          alertType: "daily_cleanup",
          lastRunDateKey: dateKey,
          lastRunAt: now.toISOString(),
          lastDeleted: deleted,
        },
        { merge: true }
      );
      trackServerFirestoreOp?.("monitor-tick:cleanup-marker", "write", 1);
    } catch {
      // Best-effort marker write
    }

    return { ran: true, dateKey, deleted };
  }

  function safeEsc(val: unknown): string {
    const str = String(val ?? "");
    return typeof escapeHtml === "function"
      ? escapeHtml(str)
      : str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function buildEventTelegramHtml(logEntry: SubsiteActivityLog): string {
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
      error: "🚨",
      quota_exceeded: "⚠️",
      sync_failed: "🔴",
      security_alert: "🛡️",
      operation_failed: "❌",
      booking_created: "📅",
    };
    return (
      `${iconMap[logEntry.type] || "🔔"} <b>${safeEsc(logEntry.title)}</b>\n` +
      `${safeEsc(logEntry.message)}\n` +
      `📍 المصدر: <code>${safeEsc(logEntry.source)}</code>\n` +
      `🕒 ${safeEsc(new Date(logEntry.createdAt).toLocaleString("ar-EG-u-nu-latn", { timeZone: SUBSCRIPTION_TIME_ZONE }))}`
    );
  }

  function normalizeHealthDoc(raw: Record<string, any> | undefined | null): SubsiteHealthSnapshot {
    const data = raw || {};
    const toTriState = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);
    const syncRaw = data.syncStatus;
    const notifRaw = data.notificationStatus;
    return {
      serverOk: toTriState(data.serverOk),
      serverCheckedAt: typeof data.serverCheckedAt === "string" ? data.serverCheckedAt : null,
      serverHttpStatus: typeof data.serverHttpStatus === "number" ? data.serverHttpStatus : null,
      serverLatencyMs: typeof data.serverLatencyMs === "number" ? data.serverLatencyMs : null,
      serverCheckSource: typeof data.serverCheckSource === "string" ? data.serverCheckSource : null,
      dbOk: toTriState(data.dbOk),
      dbCheckedAt: typeof data.dbCheckedAt === "string" ? data.dbCheckedAt : null,
      operationsOk: toTriState(data.operationsOk),
      operationsCheckedAt: typeof data.operationsCheckedAt === "string" ? data.operationsCheckedAt : null,
      lastActivityAt: typeof data.lastActivityAt === "string" ? data.lastActivityAt : null,
      lastEventType: typeof data.lastEventType === "string" ? data.lastEventType : null,
      lastContactAt: typeof data.lastContactAt === "string" ? data.lastContactAt : null,
      lastHeartbeatAt: typeof data.lastHeartbeatAt === "string" ? data.lastHeartbeatAt : null,
      syncStatus: syncRaw === "ok" || syncRaw === "failed" ? syncRaw : "unknown",
      notificationStatus: notifRaw === "ok" || notifRaw === "failed" ? notifRaw : "unmeasured",
    };
  }

  function normalizeDailyStatsDoc(
    dateKey: string,
    raw: Record<string, any> | undefined | null
  ): SubsiteDailyStatsSnapshot {
    const data = raw || {};
    const toNum = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);
    return {
      date: dateKey,
      orders: toNum(data.orders),
      bookings: toNum(data.bookings),
      errors: toNum(data.errors),
      syncFailures: toNum(data.syncFailures),
    };
  }

  async function incrementSubsiteDailyStats(
    subsiteId: string,
    deltas: Partial<{ orders: number; bookings: number; errors: number; syncFailures: number }>,
    now: Date = new Date()
  ): Promise<void> {
    if (!adminDb || !subsiteId) return;
    const dateKey = getDateKeyInTimeZone(now, SUBSCRIPTION_TIME_ZONE);
    const docId = buildDailyStatsDocId(subsiteId, dateKey);
    const payload: Record<string, any> = {
      subsiteId,
      date: dateKey,
      updatedAt: now.toISOString(),
    };
    if (deltas.orders) payload.orders = AdminFieldValue.increment(deltas.orders);
    if (deltas.bookings) payload.bookings = AdminFieldValue.increment(deltas.bookings);
    if (deltas.errors) payload.errors = AdminFieldValue.increment(deltas.errors);
    if (deltas.syncFailures) payload.syncFailures = AdminFieldValue.increment(deltas.syncFailures);
    await writeCriticalDb("increment-subsite-daily-stats", async () => {
      await adminDb.collection("subsite_daily_stats").doc(docId).set(payload, { merge: true });
      return true;
    });
  }

  async function mergeSubsiteStatus(
    subsiteId: string,
    patch: Record<string, any>
  ): Promise<{ ok: boolean; reason?: string }> {
    if (!subsiteId) return { ok: false, reason: "missing_subsite_id" };
    const cleanPatch = cleanUndefined({
      subsiteId,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
    const res = await writeCriticalDb("merge-subsite-status", async () => {
      await adminDb.collection("subsite_status").doc(subsiteId).set(cleanPatch, { merge: true });
      return true;
    });
    return { ok: res.ok, ...(res.reason ? { reason: res.reason } : {}) };
  }

  function verifyMonitorTickSecret(req: express.Request): "ok" | "unconfigured" | "unauthorized" {
    const expected = (process.env.MONITOR_TICK_SECRET || "").trim();
    if (expected.length < 16) {
      return "unconfigured";
    }
    const authHeader = typeof req.headers.authorization === "string" ? req.headers.authorization.trim() : "";
    const bearerCandidate = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const headerCandidate = typeof req.headers["x-monitor-secret"] === "string" ? req.headers["x-monitor-secret"].trim() : "";
    const provided = headerCandidate || bearerCandidate;
    if (provided.length < 16) {
      return "unauthorized";
    }
    const expectedBuf = crypto.createHash("sha256").update(expected).digest();
    const providedBuf = crypto.createHash("sha256").update(provided).digest();
    if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
      return "unauthorized";
    }
    return "ok";
  }

  async function recordSubsiteEvent(params: {
    docId?: string;
    eventId?: string;
    subsiteId?: string;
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
    const id = params.docId || "sub_evt_" + crypto.randomBytes(6).toString("hex");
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
      ...(params.eventId ? { eventId: String(params.eventId).slice(0, 128) } : {}),
      ...(params.subsiteId ? { subsiteId: String(params.subsiteId).slice(0, 128) } : {}),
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
      const tgHtml = buildEventTelegramHtml(logEntry);
      void sendAdminTelegramAlert(tgHtml, `subsite-${params.type}`)
        .then((tgRes) => {
          if (tgRes?.sent) {
            logEntry.telegramSent = true;
            void safeAdminDb(async () => {
              if (!adminDb) return;
              await adminDb.collection("subsite_activity_logs").doc(id).set({ telegramSent: true }, { merge: true });
            });
            if (params.subsiteId) {
              void mergeSubsiteStatus(params.subsiteId, { notificationStatus: "ok" });
            }
          } else if (params.subsiteId) {
            void mergeSubsiteStatus(params.subsiteId, { notificationStatus: "failed" });
          }
        })
        .catch(() => {
          if (params.subsiteId) {
            void mergeSubsiteStatus(params.subsiteId, { notificationStatus: "failed" });
          }
        });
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
      matchedSubsiteId?: string;
      subscriptionRequestId?: string;
      approvedBy?: string;
    }
  ): Promise<{
    success: boolean;
    duplicate?: boolean;
    paymentConfirmed: boolean;
    status: string;
    httpStatus?: number;
    error?: string;
    data?: any;
    subsiteUpdated?: boolean;
  }> {
    const now = new Date();
    const nowIso = now.toISOString();
    const invoiceNum = "INV-SAAS-" + Math.floor(100000 + Math.random() * 900000);
    const safePlan = String(plan || "yearly").trim().toLowerCase().slice(0, 40) || "yearly";
    const paidAmount = Number(amount) > 0 ? Number(amount) : (safePlan === "yearly" ? 5000 : 500);
    const cleanOwnerUid = sanitizeSafeId(options?.ownerUid);
    const providedTxnId = sanitizeSafeId(transactionId, 120);
    const cleanTxnId = providedTxnId || ("TXN-" + Date.now() + "-" + crypto.randomBytes(3).toString("hex"));
    const logDocId = buildDeterministicRenewalLogId(cleanTxnId);
    const matchedSubsiteId = sanitizeSafeId(options?.matchedSubsiteId, 128);
    const subscriptionRequestId = sanitizeSafeId(options?.subscriptionRequestId, 128);
    const source = options?.source || "admin_dashboard";

    const executeWithTx = async (tx: FirebaseFirestore.Transaction) => {
      const restDocRef = adminDb.collection("restaurants").doc(String(restaurantId));
      const tenantDocRef = adminDb.collection("tenants").doc(String(restaurantId));
      const merchantDocRef = adminDb.collection("merchant_configs").doc(String(restaurantId));
      const logRef = adminDb.collection("saas_subscription_logs").doc(logDocId);
      let resolvedSubsiteId = matchedSubsiteId;
      let subsiteRef = resolvedSubsiteId
        ? adminDb.collection("subsites_registry").doc(resolvedSubsiteId)
        : null;
      const reqRef = subscriptionRequestId
        ? adminDb.collection("subscription_requests").doc(subscriptionRequestId)
        : null;

      // Read phase (all reads before writes)
      const logSnap = await tx.get(logRef);
      if (logSnap.exists) {
        const existingLog = (logSnap.data() || {}) as Record<string, any>;
        if (existingLog.restaurantId && String(existingLog.restaurantId) !== String(restaurantId)) {
          return {
            kind: "conflict" as const,
            error: "transactionId already used for another restaurantId",
          };
        }
        return {
          kind: "duplicate" as const,
          data: {
            restaurantId,
            ...(existingLog.ownerUid ? { ownerUid: existingLog.ownerUid } : {}),
            isSubscriptionActive: true,
            isApprovedByAlaa: true,
            paymentConfirmed: true,
            status: "active",
            subscriptionPlan: existingLog.plan || safePlan,
            subscriptionEndDate: existingLog.newEndDate,
            daysAdded: existingLog.daysAdded || daysToAdd,
            invoiceNumber: existingLog.invoiceNumber,
            amount: existingLog.amount ?? paidAmount,
            transactionId: existingLog.transactionId || cleanTxnId,
            currency: "TRY",
          },
        };
      }

      if (reqRef) {
        const reqSnap = await tx.get(reqRef);
        if (!reqSnap.exists) {
          return { kind: "request_not_found" as const };
        }
        const reqData = (reqSnap.data() || {}) as Record<string, any>;
        if (reqData.status !== "pending") {
          return { kind: "request_not_pending" as const };
        }
      }

      const restSnap = await tx.get(restDocRef);
      const tenantSnap = await tx.get(tenantDocRef);
      let subsiteSnap: FirebaseFirestore.DocumentSnapshot | null = null;
      if (subsiteRef) {
        subsiteSnap = await tx.get(subsiteRef);
      } else {
        const subsiteQuery = adminDb
          .collection("subsites_registry")
          .where("restaurantId", "==", String(restaurantId))
          .limit(1);
        const matchSnap = await tx.get(subsiteQuery);
        if (matchSnap && !matchSnap.empty) {
          const matchedDoc = matchSnap.docs[0];
          resolvedSubsiteId = matchedDoc.id;
          subsiteRef = matchedDoc.ref || adminDb.collection("subsites_registry").doc(matchedDoc.id);
          subsiteSnap = matchedDoc;
        }
      }

      const candidateDates: unknown[] = [
        restSnap?.exists ? restSnap.data()?.subscriptionEndDate : undefined,
        tenantSnap?.exists ? tenantSnap.data()?.subscriptionEndDate : undefined,
        subsiteSnap?.exists ? subsiteSnap.data()?.subscriptionEndDate : undefined,
      ];
      let latestEndDate: unknown = undefined;
      let latestMs = -Infinity;
      for (const candidate of candidateDates) {
        const ms = parseComparableDateMs(candidate);
        if (Number.isFinite(ms) && ms > latestMs) {
          latestMs = ms;
          latestEndDate = candidate;
        }
      }

      const newEndDateStr = computeNextSubscriptionEndDate(latestEndDate, daysToAdd, now);

      const updateData: Record<string, any> = {
        isSubscriptionActive: true,
        isApprovedByAlaa: true,
        paymentConfirmed: true,
        status: "active",
        subscriptionPlan: safePlan,
        subscriptionEndDate: newEndDateStr,
        lastRenewedAt: nowIso,
        latestInvoiceNumber: invoiceNum,
        latestPaidAmount: paidAmount,
        currency: "TRY",
      };
      if (cleanOwnerUid) {
        updateData.ownerUid = cleanOwnerUid;
      }

      const subsiteUpdateData: Record<string, any> = {
        isSubscriptionActive: true,
        subscriptionPlan: safePlan,
        subscriptionEndDate: newEndDateStr,
        lastRenewedAt: nowIso,
        latestInvoiceNumber: invoiceNum,
        latestPaidAmount: paidAmount,
        currency: "TRY",
      };

      const logData: Record<string, any> = {
        restaurantId,
        plan: safePlan,
        daysAdded: daysToAdd,
        newEndDate: newEndDateStr,
        invoiceNumber: invoiceNum,
        amount: paidAmount,
        transactionId: cleanTxnId,
        paymentConfirmed: true,
        status: "active",
        source,
        createdAt: nowIso,
      };
      if (cleanOwnerUid) {
        logData.ownerUid = cleanOwnerUid;
      }

      // Write phase (atomic commit)
      if (typeof tx.create === "function") {
        tx.create(logRef, logData);
      } else {
        tx.set(logRef, logData);
      }
      tx.set(restDocRef, updateData, { merge: true });
      tx.set(tenantDocRef, updateData, { merge: true });
      tx.set(merchantDocRef, updateData, { merge: true });

      const subsiteUpdated = Boolean(subsiteRef && subsiteSnap?.exists);
      if (subsiteUpdated && subsiteRef) {
        tx.set(subsiteRef, subsiteUpdateData, { merge: true });
      }

      if (reqRef) {
        tx.set(
          reqRef,
          {
            status: "approved",
            approvedAt: nowIso,
            approvedBy: options?.approvedBy || "admin",
            ...(subsiteUpdated && resolvedSubsiteId ? { subsiteId: resolvedSubsiteId } : {}),
          },
          { merge: true }
        );
      }

      return {
        kind: "renewed" as const,
        subsiteUpdated,
        matchedSubsiteId: resolvedSubsiteId,
        subsiteUpdateData,
        data: {
          restaurantId,
          ...(cleanOwnerUid ? { ownerUid: cleanOwnerUid } : {}),
          isSubscriptionActive: true,
          isApprovedByAlaa: true,
          paymentConfirmed: true,
          status: "active",
          subscriptionPlan: safePlan,
          subscriptionEndDate: newEndDateStr,
          daysAdded: daysToAdd,
          lastRenewedAt: nowIso,
          invoiceNumber: invoiceNum,
          amount: paidAmount,
          transactionId: cleanTxnId,
          currency: "TRY",
        },
      };
    };

    const writeRes = await writeCriticalDb("renew-subscription", async () => {
      if (dbTransaction) {
        return await executeWithTx(dbTransaction);
      }
      return await adminDb.runTransaction(executeWithTx);
    });

    if (!writeRes.ok || !writeRes.value) {
      await alertCriticalWriteFailure("renew-subscription", writeRes.reason || "error");
      return {
        success: false,
        paymentConfirmed: false,
        status: "unavailable",
        httpStatus: 503,
        error: CRITICAL_WRITE_FAILURE_MESSAGE,
      };
    }

    const txOutcome = writeRes.value;
    if (txOutcome.kind === "conflict") {
      return {
        success: false,
        paymentConfirmed: false,
        status: "conflict",
        httpStatus: 409,
        error: txOutcome.error,
      };
    }
    if (txOutcome.kind === "request_not_found") {
      return {
        success: false,
        paymentConfirmed: false,
        status: "not_found",
        httpStatus: 404,
        error: "Subscription request not found.",
      };
    }
    if (txOutcome.kind === "request_not_pending") {
      return {
        success: false,
        paymentConfirmed: false,
        status: "already_processed",
        httpStatus: 400,
        error: "Only pending requests can be approved.",
      };
    }
    if (txOutcome.kind === "duplicate") {
      return {
        success: true,
        duplicate: true,
        paymentConfirmed: true,
        status: "active",
        data: txOutcome.data,
      };
    }

    // Only update local memory/disk AFTER Firestore commit succeeded
    const committedSubsiteId = txOutcome.matchedSubsiteId || matchedSubsiteId;
    if (txOutcome.subsiteUpdated && committedSubsiteId) {
      const existingMem = subsitesMemoryMap.get(committedSubsiteId);
      if (existingMem) {
        Object.assign(existingMem, txOutcome.subsiteUpdateData);
        subsitesMemoryMap.set(committedSubsiteId, existingMem);
        saveSubsitesToDisk();
      }
    }

    return {
      success: true,
      duplicate: false,
      paymentConfirmed: true,
      status: "active",
      subsiteUpdated: txOutcome.subsiteUpdated,
      data: txOutcome.data,
    };
  }

  // 🍽️ DIGITAL QR MENU SAAS SUBSCRIPTION RENEWAL INTEGRATION ENDPOINT
  // - Admin Bearer token: performs direct subscription renewal via renewSubscription().
  // - Subsite x-sync-api-key / ALAA_SAAS_API_SECRET: creates a single PENDING request in
  //   `subscription_requests` (HTTP 202) for owner review/approval in AdminSubscriptionRequests;
  //   never mutates restaurants/tenants/merchant_configs/subsites_registry directly.
  // =========================================================================
  const handleSaaSSubscriptionRenew = async (req: express.Request, res: express.Response) => {
    try {
      const {
        restaurantId,
        plan,
        durationDays,
        transactionId,
        paymentReference,
        amount,
        email,
        ownerUid,
        owner_uid,
        uid,
        tenantId,
      } = req.body || {};

      // 1. Strictly validate restaurantId presence & format
      const targetRestaurantId = sanitizeSafeId(restaurantId, 128);
      if (!targetRestaurantId) {
        return res.status(400).json({
          success: false,
          paymentConfirmed: false,
          error: "Missing or invalid field: restaurantId",
        });
      }

      // 2. Authorization Verification: Admin Bearer token OR verified SaaS server secret OR active subsite key
      const isAdmin = await checkIsAdminQuiet(req);
      let isSaasServer = false;
      let isRegisteredSubsite = false;
      let matchedSubsite: SubsiteRecord | null = null;

      if (!isAdmin) {
        isSaasServer = await verifySaasApiSecret(req);
        if (!isSaasServer) {
          const { subsite, error } = await verifySubsiteKey(req);
          if (!error && subsite && subsite.id !== "admin_session") {
            isRegisteredSubsite = true;
            matchedSubsite = subsite as SubsiteRecord;
          }
        }
      }

      if (!isAdmin && !isSaasServer && !isRegisteredSubsite) {
        return res.status(401).json({
          success: false,
          paymentConfirmed: false,
          error: "Unauthorized: Admin token or valid server-to-server SaaS secret required.",
        });
      }

      // 2b. Scope check: a subsite x-sync-api-key may ONLY request for its own registered restaurantId
      if (isRegisteredSubsite && matchedSubsite) {
        const registeredRestaurantId = String(matchedSubsite.restaurantId || "").trim();
        if (!registeredRestaurantId || registeredRestaurantId !== targetRestaurantId) {
          return res.status(403).json({
            success: false,
            paymentConfirmed: false,
            error: "Forbidden: Subsite key is not authorized for this restaurantId.",
          });
        }
      }

      const source = isAdmin ? "admin_dashboard" : (isSaasServer ? "subsite_saas_secret" : "subsite_sync_key");
      const resolvedTxnId = String(paymentReference || transactionId || "").trim().slice(0, 120);

      // 3. Server-to-server subsite / SaaS secret calls: create a PENDING approval request (never activate directly)
      if (!isAdmin) {
        const normalizedPlan = typeof plan === "string" ? plan.trim().toLowerCase() : "";
        if (normalizedPlan !== "monthly" && normalizedPlan !== "yearly") {
          return res.status(400).json({
            success: false,
            paymentConfirmed: false,
            status: "pending",
            error: "Invalid plan. Must be 'monthly' or 'yearly'.",
          });
        }

        const hasRawTenantId = tenantId !== undefined && tenantId !== null && String(tenantId).trim() !== "";
        const cleanTenantId = hasRawTenantId ? sanitizeSafeId(tenantId, 128) : "";
        if (hasRawTenantId && !cleanTenantId) {
          return res.status(400).json({
            success: false,
            paymentConfirmed: false,
            status: "pending",
            error: "Invalid tenantId format.",
          });
        }
        const resolvedOwnerUid = sanitizeSafeId(ownerUid ?? owner_uid ?? uid, 128);
        // Never trust subsiteId from request body; derive from verified subsite key or registry lookup.
        let authoritativeSubsiteId = isRegisteredSubsite && matchedSubsite
          ? sanitizeSafeId(String(matchedSubsite.id || ""), 128)
          : "";

        const cleanEmail = typeof email === "string" ? email.trim().slice(0, 254) : "";
        const hasRawAmount = amount !== undefined && amount !== null && String(amount).trim() !== "";
        const parsedAmount = hasRawAmount ? Number(amount) : NaN;
        const claimedAmount =
          Number.isFinite(parsedAmount) && parsedAmount >= 0
            ? Math.round(parsedAmount * 100) / 100
            : null;
        const nowIso = new Date().toISOString();

        const writeRes = await writeCriticalDb("create-subsite-subscription-request", async () => {
          return await adminDb.runTransaction(async (tx) => {
            if (!authoritativeSubsiteId && isSaasServer) {
              const subQuery = adminDb
                .collection("subsites_registry")
                .where("restaurantId", "==", targetRestaurantId)
                .limit(1);
              const subSnap = await tx.get(subQuery);
              if (subSnap && !subSnap.empty) {
                authoritativeSubsiteId = sanitizeSafeId(String(subSnap.docs[0].id || ""), 128);
              }
            }

            // Query by the existing 2-field index (restaurantId + status) and filter tenantId in memory
            // so no new Firestore composite index is required and legacy requests without tenantId match "".
            const pendingQuery = adminDb
              .collection("subscription_requests")
              .where("restaurantId", "==", targetRestaurantId)
              .where("status", "==", "pending")
              .limit(50);
            const existingSnap = await tx.get(pendingQuery);
            if (existingSnap && !existingSnap.empty) {
              const matchingDoc = existingSnap.docs.find((doc) => {
                const docData = (doc.data() || {}) as Record<string, any>;
                const docTenantId = typeof docData.tenantId === "string" ? docData.tenantId.trim() : "";
                return docTenantId === cleanTenantId;
              });
              if (matchingDoc) {
                const existingData = (matchingDoc.data() || {}) as Record<string, any>;
                return {
                  kind: "existing" as const,
                  requestId: String(matchingDoc.id || existingData.id || "").trim(),
                };
              }
            }

            const requestId = "REQ-" + crypto.randomBytes(5).toString("hex").toUpperCase();
            const reqRef = adminDb.collection("subscription_requests").doc(requestId);
            const newReqRecord: Record<string, any> = {
              id: requestId,
              restaurantId: targetRestaurantId,
              ...(cleanTenantId ? { tenantId: cleanTenantId } : {}),
              ...(resolvedOwnerUid ? { ownerUid: resolvedOwnerUid } : {}),
              ...(authoritativeSubsiteId ? { subsiteId: authoritativeSubsiteId } : {}),
              plan: normalizedPlan as "monthly" | "yearly",
              status: "pending" as const,
              createdAt: nowIso,
              email: cleanEmail,
              source,
              paymentReference: resolvedTxnId,
              claimedAmount,
            };

            if (typeof tx.create === "function") {
              tx.create(reqRef, newReqRecord);
            } else {
              tx.set(reqRef, newReqRecord);
            }

            return {
              kind: "created" as const,
              requestId,
              record: newReqRecord,
            };
          });
        });

        if (!writeRes.ok || !writeRes.value) {
          await alertCriticalWriteFailure("subscription-request", writeRes.reason || "error");
          return res.status(503).json({
            success: false,
            paymentConfirmed: false,
            status: "unavailable",
            error: CRITICAL_WRITE_FAILURE_MESSAGE,
          });
        }

        if (writeRes.value.kind === "created" && typeof sendAdminTelegramAlert === "function") {
          const claimedLabel =
            claimedAmount !== null ? `${claimedAmount.toLocaleString("en-US")} TRY` : "غير محدد";
          const tenantLine = cleanTenantId
            ? `👤 المشترك (tenantId): <code>${safeEsc(cleanTenantId)}</code>\n`
            : "";
          const tgHtml =
            `📝 <b>طلب تجديد اشتراك جديد (بانتظار الموافقة)</b>\n` +
            `🆔 رقم الطلب: <code>${safeEsc(writeRes.value.requestId)}</code>\n` +
            `🏪 المطعم: <code>${safeEsc(targetRestaurantId)}</code>\n` +
            tenantLine +
            `📦 الباقة: <code>${safeEsc(normalizedPlan)}</code>\n` +
            `💰 المبلغ المصرّح به: <code>${safeEsc(claimedLabel)}</code>\n` +
            `🧾 مرجع الدفع: <code>${safeEsc(resolvedTxnId || "-")}</code>\n` +
            `📍 المصدر: <code>${safeEsc(source)}</code>`;
          void sendAdminTelegramAlert(tgHtml, `subsite-subscription-request-${writeRes.value.requestId}`);
        }

        return res.status(202).json({
          success: false,
          paymentConfirmed: false,
          status: "pending",
          requestId: writeRes.value.requestId,
          ...(cleanTenantId ? { tenantId: cleanTenantId } : {}),
          message: "تم استلام طلب التجديد وهو بانتظار موافقة الإدارة.",
        });
      }

      // 4. Admin direct renewal: Strict duration days validation (Must be integer between 1 and 400 days)
      const daysToAdd = Number(durationDays);
      if (!Number.isInteger(daysToAdd) || daysToAdd < 1 || daysToAdd > 400) {
        return res.status(400).json({
          success: false,
          paymentConfirmed: false,
          error: "Invalid durationDays. Must be an integer between 1 and 400.",
        });
      }

      const resolvedOwnerUid = sanitizeSafeId(ownerUid ?? owner_uid ?? uid, 128);

      let matchedSubsiteId = "";
      for (const [sId, sub] of subsitesMemoryMap.entries()) {
        if (String(sub.restaurantId || "").trim() === targetRestaurantId) {
          matchedSubsiteId = sId;
          break;
        }
      }

      const result = await renewSubscription(
        targetRestaurantId,
        String(plan || "yearly"),
        daysToAdd,
        amount,
        resolvedTxnId || undefined,
        undefined,
        {
          ownerUid: resolvedOwnerUid || undefined,
          source,
          matchedSubsiteId: matchedSubsiteId || undefined,
        }
      );

      if (!result.success) {
        return res.status(result.httpStatus || 503).json({
          success: false,
          paymentConfirmed: false,
          error: result.error || CRITICAL_WRITE_FAILURE_MESSAGE,
        });
      }

      if (!result.duplicate) {
        void recordSubsiteEvent({
          type: "subscription_renew",
          title: "تجديد اشتراك منصة فرعية بواسطة الإدارة",
          message: `المطعم: ${targetRestaurantId} | الخطة: ${String(plan || "yearly")} (${daysToAdd} يوم) | المبلغ: ${result.data.amount} TRY | الفاتورة: ${result.data.invoiceNumber}`,
          source,
          sendTelegram: true,
        });
      }

      return res.status(200).json(result);
    } catch (err: any) {
      console.error("❌ [SaaS Renew Error]:", err);
      return res.status(500).json({
        success: false,
        paymentConfirmed: false,
        error: "Internal Server Error during subscription renewal",
      });
    }
  };

  // Register modern endpoints & PHP aliases
  app.post("/api/v1/saas/renew-subscription", handleSaaSSubscriptionRenew);
  app.post("/api/v1/saas/renew-subscription.php", handleSaaSSubscriptionRenew);

  // Per-tenant subscription status check for connected subsites (x-sync-api-key ONLY, never admin_session)
  const subscriptionStatusRateLimiter = typeof ctx.createRateLimiter === "function"
    ? ctx.createRateLimiter({
        bucketName: "subsite_subscription_status_ip",
        windowMs: 60 * 1000,
        max: 60,
        message: "Too many subscription status requests. Please wait a minute.",
      })
    : noopRateLimiter;

  app.get("/api/subsites/subscription-status", subscriptionStatusRateLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const { subsite, error } = await verifySubsiteKey(req);
      if (error || !subsite || subsite.id === "admin_session") {
        return res.status(401).json({
          success: false,
          error: "Unauthorized: Valid subsite x-sync-api-key required.",
        });
      }

      const cleanTenantId = sanitizeSafeId(req.query?.tenantId, 128);
      if (!cleanTenantId) {
        return res.status(400).json({
          success: false,
          error: "Missing or invalid query parameter: tenantId",
        });
      }

      const cooldownUntil = typeof ctx.getFirestoreQuotaCooldownUntil === "function"
        ? ctx.getFirestoreQuotaCooldownUntil()
        : 0;
      if (!adminDb || Date.now() < cooldownUntil) {
        return res.status(503).json({
          success: false,
          error: "Subscription status service temporarily unavailable",
        });
      }

      const verifiedSubsiteId = sanitizeSafeId(String(subsite.id || ""), 128);
      const verifiedRestaurantId = String(subsite.restaurantId || "").trim();
      if (!verifiedSubsiteId) {
        return res.status(401).json({
          success: false,
          error: "Unauthorized: Subsite identity invalid.",
        });
      }

      const tenantDocId = `${verifiedSubsiteId}_${cleanTenantId}`;
      const subSnap = await adminDb.collection("subsite_tenant_subscriptions").doc(tenantDocId).get();
      trackServerFirestoreOp?.("subsite:tenant-subscription-status", "read", 1);

      if (subSnap.exists) {
        const data = (subSnap.data() || {}) as Record<string, any>;
        const rawStatus = String(data.status || "").trim().toLowerCase();
        const normalizedStatus =
          rawStatus === "approved" || rawStatus === "pending" || rawStatus === "rejected"
            ? rawStatus
            : "none";
        let expiresAtIso: string | null = null;
        if (typeof data.expiresAt === "string" && data.expiresAt.trim()) {
          const parsedMs = Date.parse(data.expiresAt);
          expiresAtIso = Number.isFinite(parsedMs) ? new Date(parsedMs).toISOString() : null;
        }
        return res.status(200).json({
          success: true,
          status: normalizedStatus,
          plan: typeof data.plan === "string" ? data.plan : null,
          expiresAt: expiresAtIso,
          requestId: typeof data.requestId === "string" ? data.requestId : null,
        });
      }

      // If no finalized tenant subscription doc exists yet, check for a pending renewal request for this same subsite + tenant.
      if (verifiedRestaurantId) {
        const pendingSnap = await adminDb
          .collection("subscription_requests")
          .where("restaurantId", "==", verifiedRestaurantId)
          .where("status", "==", "pending")
          .limit(50)
          .get();
        trackServerFirestoreOp?.("subsite:tenant-subscription-pending-check", "read", pendingSnap.size || 1);
        const matchingPending = pendingSnap.docs.find((doc) => {
          const docData = (doc.data() || {}) as Record<string, any>;
          const docTenantId = typeof docData.tenantId === "string" ? docData.tenantId.trim() : "";
          const docSubsiteId = typeof docData.subsiteId === "string" ? docData.subsiteId.trim() : "";
          if (docTenantId !== cleanTenantId) return false;
          if (docSubsiteId && docSubsiteId !== verifiedSubsiteId) return false;
          return true;
        });
        if (matchingPending) {
          const pData = (matchingPending.data() || {}) as Record<string, any>;
          return res.status(200).json({
            success: true,
            status: "pending",
            plan: typeof pData.plan === "string" ? pData.plan : null,
            expiresAt: null,
            requestId: matchingPending.id,
          });
        }
      }

      return res.status(200).json({
        success: true,
        status: "none",
        plan: null,
        expiresAt: null,
        requestId: null,
      });
    } catch (err: any) {
      if (isQuotaError(err, ctx.isServerFirestoreQuotaError)) {
        ctx.activateServerFirestoreQuotaCooldown?.(err);
      }
      console.error("Error in GET /api/subsites/subscription-status:", err);
      return res.status(503).json({
        success: false,
        error: "Subscription status service temporarily unavailable",
      });
    }
  });

  // Minimal authenticated list of active subsites for the "فتح لوحتي" SSO launch button (reuses loadAuthoritativeSubsitesForSso)
  app.get("/api/subsites/launchable", ssoIssueIpRateLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const authHeader = typeof req.headers.authorization === "string" ? req.headers.authorization.trim() : "";
      const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      if (!idToken) {
        return res.status(401).json({ success: false, error: "Unauthorized: Bearer Firebase ID token required" });
      }
      try {
        await adminAuth.verifyIdToken(idToken);
      } catch {
        return res.status(401).json({ success: false, error: "Unauthorized: Invalid or expired Firebase ID token" });
      }

      const authSubsites = await loadAuthoritativeSubsitesForSso();
      if (!("subsites" in authSubsites)) {
        return res.status(503).json({
          success: false,
          error: "Subsites list temporarily unavailable",
        });
      }

      const launchable = authSubsites.subsites
        .filter((s) => s.status === "active")
        .map((s) => {
          const normalizedOrigin = normalizeSsoOrigin(s.origin);
          if (!normalizedOrigin) return null;
          const boundSlugs = getSubsiteBoundSlugs(s);
          return {
            id: s.id,
            name: String(s.name || "لوحة التحكم").trim().slice(0, 80),
            origin: normalizedOrigin,
            slug: boundSlugs[0] || "",
          };
        })
        .filter((item): item is { id: string; name: string; origin: string; slug: string } => Boolean(item));

      return res.status(200).json({
        success: true,
        subsites: launchable,
      });
    } catch (err: any) {
      console.error("Error in GET /api/subsites/launchable:", err);
      return res.status(500).json({ success: false, error: "Failed to load launchable subsites" });
    }
  });

  // =========================================================================
  // 🌐 SUBSITES CENTRAL SYNCHRONIZATION & SSO API ENDPOINTS
  // =========================================================================
  // 1. Ping & Connectivity Health Check (Secured by verifySubsiteKey)
  app.post("/api/subsites/test-ping", async (req, res) => {
    try {
      const isSaasServer = await verifySaasApiSecret(req);
      let subsiteName = "";
      let callerSiteId = "saas_secret_server";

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
        callerSiteId = String(subsite.id || "admin_session");
      }

      const protocol = req.headers["x-forwarded-proto"] || req.protocol || "https";
      const reqHost = req.get("host");
      const detectedParentUrl = reqHost
        ? `${protocol}://${reqHost}`
        : String(process.env.SITE_URL || "https://alaareklam.com").trim().replace(/\/+$/, "");
      const callerLabel = isSaasServer ? "خادم موقع فرعي (ALAA_SAAS_API_SECRET)" : (subsiteName || "لوحة الإدارة");

      void recordSubsiteEvent({
        subsiteId: !isSaasServer && callerSiteId !== "admin_session" ? callerSiteId : undefined,
        type: "ping",
        title: "اختبار اتصال ناجح (Live Ping)",
        message: `تم التحقق من الاتصال بين الموقع الرئيسي و: ${callerLabel}`,
        source: String(req.body?.testOrigin || callerLabel).slice(0, 120),
        sendTelegram: true,
        telegramThrottleKey: `ping:${callerSiteId}`,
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

  // 1b. Receive Activity & Monitoring Events From Subsite (strict allowlist + key-derived source + eventId dedup)
  app.post("/api/subsites/event", async (req, res) => {
    try {
      const isSaasServer = await verifySaasApiSecret(req);
      let sourceName = "saas_secret_server";
      let subsiteId = "saas_global";
      let authorized = isSaasServer;
      if (!authorized) {
        const { subsite, error } = await verifySubsiteKey(req);
        if (!error && subsite && subsite.id !== "admin_session") {
          authorized = true;
          subsiteId = String(subsite.id || "subsite").trim();
          sourceName = String(subsite.name || subsite.origin || subsite.id).trim().slice(0, 120);
        }
      }

      if (!authorized) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const nowMs = Date.now();
      const rateKey = `${subsiteId}:${String(req.ip || "subsite")}`;
      const recent = (subsiteEventRateMap.get(rateKey) || []).filter((t) => nowMs - t < 60_000);
      if (recent.length >= 20) {
        return res.status(429).json({ success: false, error: "Rate limit exceeded" });
      }
      recent.push(nowMs);
      subsiteEventRateMap.set(rateKey, recent);

      const allowedTypes = new Set<string>(ALLOWED_SUBSITE_API_EVENT_TYPES);
      const rawType = typeof req.body?.type === "string" ? req.body.type.trim() : "";
      if (!rawType || !allowedTypes.has(rawType)) {
        return res.status(400).json({
          success: false,
          error: "Invalid or unknown event type",
        });
      }
      const eventType = rawType as SubsiteApiEventType;

      const eventId = sanitizeSafeId(req.body?.eventId, 128);
      if (!eventId) {
        return res.status(400).json({
          success: false,
          error: "Missing or invalid eventId",
        });
      }

      const title = String(req.body?.title || "حدث جديد من الموقع الفرعي").trim().slice(0, 160);
      const message = String(req.body?.message || "").trim().slice(0, 500);

      if (!message) {
        return res.status(400).json({ success: false, error: "Missing message" });
      }

      // Atomic deduplication by (key identity + eventId) — never trust req.body.source or store PII
      const docId = buildDeterministicEventDocId(subsiteId, eventId);
      const now = new Date();
      const nowIso = now.toISOString();
      const logEntry: SubsiteActivityLog = {
        id: docId,
        eventId,
        subsiteId,
        type: eventType,
        title,
        message,
        source: sourceName,
        read: false,
        telegramSent: false,
        createdAt: nowIso,
      };

      const createRes = await writeCriticalDb("create-subsite-event", async () => {
        await adminDb.collection("subsite_activity_logs").doc(docId).create(logEntry);
        return true;
      });

      if (!createRes.ok) {
        if (createRes.reason === "already_exists") {
          return res.status(200).json({
            success: true,
            duplicate: true,
            id: docId,
          });
        }
        await alertCriticalWriteFailure("subsite-event", createRes.reason || "error");
        return res.status(503).json({
          success: false,
          error: CRITICAL_WRITE_FAILURE_MESSAGE,
        });
      }

      subsiteActivityLogs.unshift(logEntry);
      if (subsiteActivityLogs.length > MAX_ACTIVITY_LOGS) {
        subsiteActivityLogs.length = MAX_ACTIVITY_LOGS;
      }

      // Increment daily counters strictly for persisted, non-duplicate events
      const statDeltas: Partial<{ orders: number; bookings: number; errors: number; syncFailures: number }> = {};
      if (eventType === "order_sync") {
        statDeltas.orders = 1;
      } else if (eventType === "booking_created") {
        statDeltas.bookings = 1;
      } else if (eventType === "sync_failed") {
        statDeltas.syncFailures = 1;
      } else if (
        eventType === "error" ||
        eventType === "quota_exceeded" ||
        eventType === "security_alert" ||
        eventType === "operation_failed"
      ) {
        statDeltas.errors = 1;
      }
      if (subsiteId !== "saas_global") {
        if (Object.keys(statDeltas).length > 0) {
          await incrementSubsiteDailyStats(subsiteId, statDeltas, now);
        }
        const statusPatch: Record<string, any> = {
          name: sourceName,
          lastActivityAt: nowIso,
          lastEventType: eventType,
        };
        if (eventType === "sync_failed") {
          statusPatch.syncStatus = "failed";
        } else if (eventType === "order_sync") {
          statusPatch.syncStatus = "ok";
        }
        await mergeSubsiteStatus(subsiteId, statusPatch);
      }

      // Admin notification mirror (best effort, no PII)
      void safeAdminDb(async () => {
        if (!adminDb) return;
        await adminDb.collection("admin_notifications").doc(docId).set({
          id: docId,
          category: "subsite_sync",
          type: eventType,
          title: logEntry.title,
          message: logEntry.message,
          source: logEntry.source,
          read: false,
          createdAt: nowIso,
        });
      });

      // Telegram alert: 6h persistent+in-memory dedup for ongoing error/quota/sync/security/operation alerts, 60s throttle for ping
      if (typeof sendAdminTelegramAlert === "function") {
        if (DEDUPED_ALERT_EVENT_TYPES.has(eventType)) {
          const alertRes = await sendDedupedSubsiteAlert({
            subsiteId,
            alertType: eventType,
            htmlMessage: buildEventTelegramHtml(logEntry),
            tag: `subsite-${eventType}`,
            dedupWindowMs: ALERT_DEDUP_WINDOW_MS,
          });
          if (alertRes.sent) {
            logEntry.telegramSent = true;
            void safeAdminDb(async () => {
              if (!adminDb) return;
              await adminDb.collection("subsite_activity_logs").doc(docId).set({ telegramSent: true }, { merge: true });
            });
            if (subsiteId !== "saas_global") {
              await mergeSubsiteStatus(subsiteId, { notificationStatus: "ok" });
            }
          } else if (!alertRes.suppressed && subsiteId !== "saas_global") {
            await mergeSubsiteStatus(subsiteId, { notificationStatus: "failed" });
          }
        } else {
          let shouldSendTelegram = true;
          if (eventType === "ping") {
            const throttleKey = `evt:${subsiteId}:ping`;
            const lastSent = telegramEventThrottleMap.get(throttleKey) || 0;
            if (Date.now() - lastSent < 60_000) {
              shouldSendTelegram = false;
            } else {
              telegramEventThrottleMap.set(throttleKey, Date.now());
            }
          }
          if (shouldSendTelegram) {
            try {
              const tgRes = await sendAdminTelegramAlert(buildEventTelegramHtml(logEntry), `subsite-${eventType}`);
              if (tgRes?.sent) {
                logEntry.telegramSent = true;
                void safeAdminDb(async () => {
                  if (!adminDb) return;
                  await adminDb.collection("subsite_activity_logs").doc(docId).set({ telegramSent: true }, { merge: true });
                });
                if (subsiteId !== "saas_global") {
                  await mergeSubsiteStatus(subsiteId, { notificationStatus: "ok" });
                }
              } else if (subsiteId !== "saas_global") {
                await mergeSubsiteStatus(subsiteId, { notificationStatus: "failed" });
              }
            } catch {
              if (subsiteId !== "saas_global") {
                await mergeSubsiteStatus(subsiteId, { notificationStatus: "failed" });
              }
            }
          }
        }
      }

      return res.status(200).json({ success: true, duplicate: false, id: docId });
    } catch (err: any) {
      console.error("Error in /api/subsites/event:", err);
      return res.status(500).json({ success: false, error: "Failed to record event" });
    }
  });

  // 1c. Subsite Health Heartbeat Endpoint (STRICTLY subsite x-sync-api-key only — no saas secret, no admin token)
  app.post("/api/subsites/heartbeat", async (req, res) => {
    try {
      const { subsite, error } = await verifySubsiteKey(req);
      if (error || !subsite || subsite.id === "admin_session") {
        return res.status(401).json({
          success: false,
          error: error === "disabled" ? "Unauthorized: Subsite is disabled" : "Unauthorized: Valid subsite API key required",
        });
      }

      const body = req.body && typeof req.body === "object" ? req.body : {};
      const validateOptionalBool = (val: unknown, field: string): { ok: boolean; value?: boolean } => {
        if (val === undefined || val === null) return { ok: true };
        if (typeof val === "boolean") return { ok: true, value: val };
        return { ok: false };
      };

      const vServer = validateOptionalBool(body.serverOk, "serverOk");
      const vDb = validateOptionalBool(body.dbOk, "dbOk");
      const vOps = validateOptionalBool(body.operationsOk, "operationsOk");
      if (!vServer.ok || !vDb.ok || !vOps.ok) {
        return res.status(400).json({
          success: false,
          error: "serverOk, dbOk, and operationsOk must be boolean or omitted",
        });
      }

      const subsiteId = String(subsite.id).trim();
      const nowIso = new Date().toISOString();
      const patch: Record<string, any> = {
        name: String(subsite.name || subsite.origin || subsiteId).slice(0, 120),
        lastContactAt: nowIso,
        lastHeartbeatAt: nowIso,
      };
      if (typeof vServer.value === "boolean") {
        patch.serverOk = vServer.value;
        patch.serverCheckedAt = nowIso;
        patch.serverCheckSource = "heartbeat";
      }
      if (typeof vDb.value === "boolean") {
        patch.dbOk = vDb.value;
        patch.dbCheckedAt = nowIso;
      }
      if (typeof vOps.value === "boolean") {
        patch.operationsOk = vOps.value;
        patch.operationsCheckedAt = nowIso;
      }

      const writeRes = await mergeSubsiteStatus(subsiteId, patch);
      if (!writeRes.ok) {
        await alertCriticalWriteFailure("subsite-heartbeat", writeRes.reason || "error");
        return res.status(503).json({
          success: false,
          error: CRITICAL_WRITE_FAILURE_MESSAGE,
        });
      }

      return res.status(200).json({
        success: true,
        subsiteId,
        recorded: {
          serverOk: typeof vServer.value === "boolean" ? vServer.value : "unmeasured",
          dbOk: typeof vDb.value === "boolean" ? vDb.value : "unmeasured",
          operationsOk: typeof vOps.value === "boolean" ? vOps.value : "unmeasured",
        },
        receivedAt: nowIso,
      });
    } catch (err: any) {
      console.error("Error in /api/subsites/heartbeat:", err);
      return res.status(500).json({ success: false, error: "Failed to record heartbeat" });
    }
  });

  // 1d. Periodic Monitoring Tick (Cloud Scheduler calls every 15m; protected by MONITOR_TICK_SECRET; NO setInterval)
  app.post("/api/internal/monitor-tick", async (req, res) => {
    try {
      const authStatus = verifyMonitorTickSecret(req);
      if (authStatus === "unconfigured") {
        return res.status(503).json({
          success: false,
          error: "MONITOR_TICK_SECRET is not configured",
        });
      }
      if (authStatus !== "ok") {
        return res.status(401).json({
          success: false,
          error: "Unauthorized",
        });
      }

      const { subsites, stale } = await getSubsitesList();
      if (stale) {
        return res.status(503).json({
          success: false,
          error: "Firestore unavailable for monitor tick",
        });
      }

      const checkedAt = new Date().toISOString();
      const activeSubsites = subsites.filter((s) => s.status === "active");
      const results: Array<{
        subsiteId: string;
        origin: string;
        serverOk: boolean;
        httpStatus: number | null;
        latencyMs: number;
        reason?: string;
      }> = [];

      const probeFn = typeof (ctx as any).probeSubsiteServerHealth === "function"
        ? (ctx as any).probeSubsiteServerHealth
        : probeSubsiteServerHealth;

      for (const site of activeSubsites) {
        const probe = await probeFn(site.origin);
        let prevServerOk: boolean | null = null;
        let prevConsecutiveFailures = 0;
        try {
          const prevSnap = await adminDb.collection("subsite_status").doc(site.id).get();
          if (prevSnap.exists) {
            const prevData = prevSnap.data() || {};
            prevServerOk = typeof prevData.serverOk === "boolean" ? prevData.serverOk : null;
            prevConsecutiveFailures =
              typeof prevData.consecutiveServerFailures === "number" && Number.isFinite(prevData.consecutiveServerFailures) && prevData.consecutiveServerFailures >= 0
                ? prevData.consecutiveServerFailures
                : 0;
          }
        } catch {}

        const nextConsecutiveFailures = probe.serverOk ? 0 : prevConsecutiveFailures + 1;

        // Strictly update SERVER state only — never touch dbOk or operationsOk
        const patch: Record<string, any> = {
          name: String(site.name || site.origin || site.id).slice(0, 120),
          serverOk: probe.serverOk,
          serverCheckedAt: checkedAt,
          serverHttpStatus: probe.httpStatus,
          serverLatencyMs: probe.latencyMs,
          serverCheckSource: "monitor_tick",
          consecutiveServerFailures: nextConsecutiveFailures,
        };
        if (probe.serverOk) {
          patch.lastContactAt = checkedAt;
        }

        // Send Telegram alert strictly after 2 consecutive failed checks (6h deduped), or on recovery after outage (no PII)
        if (!probe.serverOk && nextConsecutiveFailures >= CONSECUTIVE_FAILURES_ALERT_THRESHOLD) {
          await clearAlertState(site.id, "site_recovered");
          const statusText = probe.httpStatus !== null ? `HTTP ${probe.httpStatus}` : (probe.reason || "unreachable");
          const tgHtml =
            `🚨 <b>توقف موقع فرعي (فشل فحصين متتاليين أو أكثر)</b>\n` +
            `الموقع: <code>${safeEsc(site.name || site.id)}</code>\n` +
            `عدد الفحوصات الفاشلة المتتالية: <code>${nextConsecutiveFailures}</code>\n` +
            `الحالة: <code>${safeEsc(statusText)}</code>\n` +
            `🕒 ${safeEsc(new Date(checkedAt).toLocaleString("ar-EG-u-nu-latn", { timeZone: SUBSCRIPTION_TIME_ZONE }))}`;
          const alertRes = await sendDedupedSubsiteAlert({
            subsiteId: site.id,
            alertType: "site_down",
            htmlMessage: tgHtml,
            tag: "subsite-monitor-down",
            dedupWindowMs: ALERT_DEDUP_WINDOW_MS,
          });
          if (!alertRes.suppressed) {
            patch.notificationStatus = alertRes.sent ? "ok" : "failed";
          }
        } else if (probe.serverOk && prevServerOk === false) {
          await clearAlertState(site.id, "site_down");
          const tgHtml =
            `✅ <b>عودة موقع فرعي للعمل</b>\n` +
            `الموقع: <code>${safeEsc(site.name || site.id)}</code>\n` +
            `الاستجابة: <code>${probe.latencyMs}ms</code>\n` +
            `🕒 ${safeEsc(new Date(checkedAt).toLocaleString("ar-EG-u-nu-latn", { timeZone: SUBSCRIPTION_TIME_ZONE }))}`;
          const alertRes = await sendDedupedSubsiteAlert({
            subsiteId: site.id,
            alertType: "site_recovered",
            htmlMessage: tgHtml,
            tag: "subsite-monitor-up",
            dedupWindowMs: ALERT_DEDUP_WINDOW_MS,
          });
          if (!alertRes.suppressed) {
            patch.notificationStatus = alertRes.sent ? "ok" : "failed";
          }
        }

        await mergeSubsiteStatus(site.id, patch);

        results.push({
          subsiteId: site.id,
          origin: site.origin,
          serverOk: probe.serverOk,
          httpStatus: probe.httpStatus,
          latencyMs: probe.latencyMs,
          ...(probe.reason ? { reason: probe.reason } : {}),
        });
      }

      // Subscription expiration milestone alerts: 14 days, 3 days, and expired (<= 0 days)
      const tickNow = new Date(checkedAt);
      const subscriptionAlertsSent: Array<{ subsiteId: string; alertType: string; daysRemaining: number }> = [];
      for (const site of subsites) {
        if (!site.subscriptionEndDate) continue;
        const subCalc = computeSubscriptionStatus(site.subscriptionEndDate, tickNow);
        if (subCalc.daysRemaining === null) continue;
        const endDateKey = String(site.subscriptionEndDate).trim().slice(0, 10);
        let milestoneType: string | null = null;
        let milestoneTitle = "";
        if (subCalc.daysRemaining <= 0) {
          milestoneType = "sub_expired";
          milestoneTitle = "⛔ <b>انتهى اشتراك موقع فرعي</b>";
        } else if (subCalc.daysRemaining <= 3) {
          milestoneType = "sub_expiring_3d";
          milestoneTitle = "🚨 <b>تنبيه عاجل: اشتراك موقع فرعي ينتهي خلال 3 أيام أو أقل</b>";
        } else if (subCalc.daysRemaining <= 14) {
          milestoneType = "sub_expiring_14d";
          milestoneTitle = "⏳ <b>تذكير: اشتراك موقع فرعي ينتهي خلال 14 يوماً أو أقل</b>";
        }
        if (milestoneType) {
          const tgHtml =
            `${milestoneTitle}\n` +
            `الموقع: <code>${safeEsc(site.name || site.id)}</code>\n` +
            `الأيام المتبقية: <code>${subCalc.daysRemaining}</code>\n` +
            `تاريخ الانتهاء: <code>${safeEsc(endDateKey)}</code>\n` +
            `🕒 ${safeEsc(tickNow.toLocaleString("ar-EG-u-nu-latn", { timeZone: SUBSCRIPTION_TIME_ZONE }))}`;
          const alertRes = await sendDedupedSubsiteAlert({
            subsiteId: site.id,
            alertType: milestoneType,
            endDate: endDateKey,
            htmlMessage: tgHtml,
            tag: `subsite-${milestoneType}`,
          });
          if (alertRes.sent) {
            subscriptionAlertsSent.push({
              subsiteId: site.id,
              alertType: milestoneType,
              daysRemaining: subCalc.daysRemaining,
            });
          }
        }
      }

      const cleanup = await runDailySubsiteRetentionCleanup(tickNow);

      return res.status(200).json({
        success: true,
        checkedCount: results.length,
        subscriptionAlertsSent,
        cleanup,
        checkedAt,
        results,
      });
    } catch (err: any) {
      console.error("Error in /api/internal/monitor-tick:", err);
      return res.status(500).json({ success: false, error: "Monitor tick failed" });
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

      const cleanSubsiteOrderId = String(subsiteOrderId || "").trim().slice(0, 100);
      const siteScopeKey = String(subsite.id || subsite.origin || subsiteOrigin || "subsite").trim().toLowerCase();
      const orderId = cleanSubsiteOrderId
        ? buildDeterministicSubsiteOrderId(siteScopeKey, cleanSubsiteOrderId)
        : "#SUB-" + crypto.randomBytes(5).toString("hex").toUpperCase();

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
        note: String(notes || `طلب مزامنة وارد من موقع: ${subsiteName || subsiteOrigin || "فرعي"}`).trim().slice(0, 1000),
        source: "subsite_sync",
        subsiteOrigin: String(subsiteOrigin || "subsite").trim().slice(0, 200),
        subsiteName: String(subsiteName || "").trim().slice(0, 150),
        subsiteExternalId: cleanSubsiteOrderId,
        subsiteId: String(subsite.id || "").trim().slice(0, 120),
      };

      const writeRes = await writeCriticalDb("sync-order", async () => {
        return await adminDb.collection("orders").doc(orderId).create(orderDoc);
      });

      if (!writeRes.ok) {
        if (writeRes.reason === "already_exists") {
          return res.status(200).json({
            success: true,
            duplicate: true,
            orderId,
            status: "pending_review",
            message: "تم استلام هذا الطلب مسبقاً.",
            trackingUrl: `#/tracking?orderId=${encodeURIComponent(orderId)}`,
          });
        }
        await alertCriticalWriteFailure("sync-order", writeRes.reason || "error");
        return res.status(503).json({
          success: false,
          error: CRITICAL_WRITE_FAILURE_MESSAGE,
        });
      }

      // Privacy: never include customer name, phone, email, or address in activity logs or Telegram alerts
      void recordSubsiteEvent({
        subsiteId: subsite.id && subsite.id !== "admin_session" ? subsite.id : undefined,
        type: "order_sync",
        title: `طلب طباعة وارد من موقع فرعي (${orderId})`,
        message: `عدد الأصناف: ${sanitizedSyncItems.length} | الحالة: قيد المراجعة الإدارية`,
        source: String(subsite.name || subsite.origin || "subsite_sync").slice(0, 120),
        sendTelegram: true,
      });

      if (subsite.id && subsite.id !== "admin_session") {
        const orderNow = new Date();
        void incrementSubsiteDailyStats(subsite.id, { orders: 1 }, orderNow);
        void mergeSubsiteStatus(subsite.id, {
          name: String(subsite.name || subsite.origin || subsite.id).slice(0, 120),
          lastActivityAt: orderNow.toISOString(),
          lastEventType: "order_sync",
          syncStatus: "ok",
        });
      }

      return res.json({
        success: true,
        duplicate: false,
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
      let authorized = false;
      let forbiddenCatalogSync = false;
      if (!error && subsite) {
        if (subsite.id === "admin_session" || subsite.allowCatalogSync === true) {
          authorized = true;
        } else {
          forbiddenCatalogSync = true;
        }
      }

      if (!authorized) {
        const authHeader = req.headers.authorization || '';
        const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
        if (idToken) {
          try {
            const decoded = await adminAuth.verifyIdToken(idToken);
            const role = await resolveUserRoleWithDbFallback(decoded);
            if (decoded.admin === true || role === 'super_admin' || role === 'sales' || role === 'content_manager') {
              authorized = true;
              forbiddenCatalogSync = false;
            }
          } catch (_) {}
        }
      }

      if (!authorized && forbiddenCatalogSync) {
        return res.status(403).json({
          success: false,
          error: "Forbidden: Catalog backup is not enabled for this subsite key"
        });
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
            trackServerFirestoreOp?.("subsite:catalog-backup-limit-500", "read", Math.max(1, snap.size));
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
      let authorized = false;
      let forbiddenCatalogSync = false;
      if (!error && subsite) {
        if (subsite.id === "admin_session" || subsite.allowCatalogSync === true) {
          authorized = true;
        } else {
          forbiddenCatalogSync = true;
        }
      }

      if (!authorized) {
        const authHeader = req.headers.authorization || '';
        const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
        if (idToken) {
          try {
            const decoded = await adminAuth.verifyIdToken(idToken);
            const role = await resolveUserRoleWithDbFallback(decoded);
            if (decoded.admin === true || role === 'super_admin' || role === 'sales' || role === 'content_manager') {
              authorized = true;
              forbiddenCatalogSync = false;
            }
          } catch (_) {}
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

      if (updatedProductsCount > 0) {
        ctx.invalidateCatalogRelatedCaches?.({ resetTtlOnly: true });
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

  // 3a. Issue One-Time SSO Exchange Code (Authenticated Firebase ID Token, 60s TTL, Hashed Only, Fail-Closed)
  app.post("/api/subsites/sso/issue", ssoIssueIpRateLimiter, async (req, res) => {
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
      pruneSsoThrottleMap(nowMs);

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

      // Validate targetOrigin against genuinely registered, active subsites (preserving Menu Pro compatibility when omitted)
      const rawTargetOrigin = req.body?.targetOrigin;
      let candidateOrigin = "";
      if (rawTargetOrigin !== undefined && rawTargetOrigin !== null && String(rawTargetOrigin).trim() !== "") {
        const normalizedExplicit = normalizeSsoOrigin(rawTargetOrigin);
        if (!normalizedExplicit) {
          return res.status(400).json({ success: false, error: "Invalid targetOrigin format" });
        }
        candidateOrigin = normalizedExplicit;
      } else if (typeof req.headers.origin === "string" && req.headers.origin.trim() !== "") {
        const normalizedHeaderOrigin = normalizeSsoOrigin(req.headers.origin);
        if (!normalizedHeaderOrigin) {
          return res.status(403).json({ success: false, error: "Origin not permitted for SSO" });
        }
        if (!isFirstPartyMainOrigin(normalizedHeaderOrigin, req)) {
          candidateOrigin = normalizedHeaderOrigin;
        }
      }

      // Phase 2: targetOrigin is ALWAYS mandatory so no unbound SSO code can ever be issued.
      if (!candidateOrigin) {
        return res.status(400).json({
          success: false,
          error: "targetOrigin is required",
        });
      }

      const authSubsites = await loadAuthoritativeSubsitesForSso();
      if (!("subsites" in authSubsites)) {
        await alertCriticalWriteFailure("sso-issue-registry", authSubsites.reason);
        return res.status(503).json({
          success: false,
          error: "SSO service temporarily unavailable",
        });
      }

      const allSubsites = authSubsites.subsites;
      const matchingByOrigin = allSubsites.filter((s) => normalizeSsoOrigin(s.origin) === candidateOrigin);
      const activeMatch = matchingByOrigin.find((s) => s.status === "active");
      if (!activeMatch) {
        return res.status(403).json({
          success: false,
          error: "Target origin is not registered or active",
        });
      }

      const boundSlugs = getSubsiteBoundSlugs(activeMatch);
      if (boundSlugs.length > 0) {
        if (!cleanSlug || !boundSlugs.includes(cleanSlug)) {
          return res.status(403).json({
            success: false,
            error: "Slug does not match registered subsite",
          });
        }
      } else if (cleanSlug) {
        // Multi-tenant subsites (e.g. Menu Pro without explicit slug/allowedSlugs) may pass tenant slugs,
        // but must NOT issue codes for a slug explicitly owned by a different registered subsite.
        const claimedByOtherSubsite = allSubsites.some((other) => {
          if (other.id === activeMatch.id) return false;
          if (normalizeSsoOrigin(other.origin) === candidateOrigin) return false;
          const otherBound = getSubsiteBoundSlugs(other);
          if (otherBound.includes(cleanSlug)) return true;
          const otherRestSlug = sanitizeSlug(other.restaurantId);
          return Boolean(otherRestSlug && otherRestSlug === cleanSlug);
        });
        if (claimedByOtherSubsite) {
          return res.status(403).json({
            success: false,
            error: "Slug belongs to a different subsite",
          });
        }
      }

      const resolvedSubsiteId = activeMatch.id;
      const resolvedTargetOrigin = candidateOrigin;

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
        targetOrigin: resolvedTargetOrigin,
        ...(resolvedSubsiteId ? { subsiteId: resolvedSubsiteId } : {}),
        used: false,
        createdAt: nowMs,
        expiresAt: nowMs + SSO_CODE_TTL_MS,
      };

      const writeRes = await writeCriticalDb("sso-issue", async () => {
        await adminDb.collection("sso_codes").doc(codeHash).set(record);
        return true;
      });
      if (!writeRes.ok) {
        await alertCriticalWriteFailure("sso-issue", writeRes.reason || "error");
        return res.status(503).json({
          success: false,
          error: "SSO service temporarily unavailable",
        });
      }
      trackServerFirestoreOp?.("sso:issue-write", "write", 1);

      void recordSubsiteEvent({
        type: "sso_issue",
        title: "إصدار رمز دخول موحّد مؤقت (SSO)",
        message: `تم إصدار رمز لمرة واحدة للحساب: ${email || decoded.uid}${cleanSlug ? ` | المتجر: ${cleanSlug}` : ""}`,
        source: resolvedTargetOrigin || cleanSlug || "main_site",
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

  // 3b. Verify & Consume One-Time SSO Code (Server-to-Server ONLY: active subsite x-sync-api-key required)
  // Phase 2: ALAA_SAAS_API_SECRET / SAAS_SECRET_KEY are rejected here so subsite origin/ID binding cannot be bypassed.
  app.post("/api/subsites/sso/verify", ssoVerifyRateLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const { subsite, error } = await verifySubsiteKey(req);
      if (error || !subsite || subsite.id === "admin_session") {
        return res.status(401).json({
          success: false,
          valid: false,
          error: "Unauthorized: Valid active subsite x-sync-api-key required"
        });
      }
      const verifiedSubsite = subsite as SubsiteRecord;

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

      let incomingTargetOrigin = "";
      if (req.body?.targetOrigin !== undefined && req.body?.targetOrigin !== null && String(req.body.targetOrigin).trim() !== "") {
        const normalizedIncoming = normalizeSsoOrigin(req.body.targetOrigin);
        if (!normalizedIncoming) {
          return res.status(400).json({
            success: false,
            valid: false,
            error: "Invalid targetOrigin format"
          });
        }
        incomingTargetOrigin = normalizedIncoming;
      }

      const nowMs = Date.now();
      pruneSsoThrottleMap(nowMs);
      const cooldownUntil = typeof ctx.getFirestoreQuotaCooldownUntil === "function"
        ? ctx.getFirestoreQuotaCooldownUntil()
        : 0;

      if (!adminDb || typeof adminDb.runTransaction !== "function" || nowMs < cooldownUntil) {
        await alertCriticalWriteFailure("sso-verify", !adminDb ? "db_unavailable" : "quota");
        return res.status(503).json({
          success: false,
          valid: false,
          error: "SSO service temporarily unavailable"
        });
      }

      const codeHash = crypto.createHash("sha256").update(rawCode).digest("hex");
      const subsiteNormOrigin = verifiedSubsite ? normalizeSsoOrigin(verifiedSubsite.origin) || "" : "";
      const subsiteBoundSlugs = verifiedSubsite ? getSubsiteBoundSlugs(verifiedSubsite) : [];

      type SsoTxOutcome =
        | { status: "ok"; data: SsoCodeRecord }
        | { status: "missing" | "used" | "expired" | "slug_mismatch" | "origin_mismatch" };

      let txResult: SsoTxOutcome;
      try {
        const ref = adminDb.collection("sso_codes").doc(codeHash);
        txResult = await adminDb.runTransaction(async (tx): Promise<SsoTxOutcome> => {
          const snap = await tx.get(ref);
          if (!snap.exists) {
            return { status: "missing" };
          }
          const data = snap.data() as SsoCodeRecord;
          if (data.used === true) {
            return { status: "used" };
          }
          if (nowMs > Number(data.expiresAt || 0)) {
            tx.delete(ref);
            return { status: "expired" };
          }
          if (data.slug && data.slug !== incomingSlug) {
            return { status: "slug_mismatch" };
          }
          if (incomingSlug && data.slug !== incomingSlug) {
            return { status: "slug_mismatch" };
          }
          if (incomingTargetOrigin && data.targetOrigin && data.targetOrigin !== incomingTargetOrigin) {
            return { status: "origin_mismatch" };
          }
          if (data.subsiteId && data.subsiteId !== verifiedSubsite.id) {
            return { status: "origin_mismatch" };
          }
          if (data.targetOrigin && subsiteNormOrigin && data.targetOrigin !== subsiteNormOrigin) {
            return { status: "origin_mismatch" };
          }
          if (subsiteBoundSlugs.length > 0) {
            const effectiveSlug = data.slug || incomingSlug;
            if (!effectiveSlug || !subsiteBoundSlugs.includes(effectiveSlug)) {
              return { status: "slug_mismatch" };
            }
          }
          tx.update(ref, {
            used: true,
            usedAt: new Date(nowMs).toISOString(),
            ...(verifiedSubsite ? { verifiedBySubsiteId: verifiedSubsite.id } : {}),
          });
          return { status: "ok", data };
        });
        trackServerFirestoreOp?.("sso:verify-tx", "write", 1);
      } catch (txErr: any) {
        if (isQuotaError(txErr, ctx.isServerFirestoreQuotaError)) {
          ctx.activateServerFirestoreQuotaCooldown?.(txErr);
        }
        await alertCriticalWriteFailure("sso-verify-tx", txErr?.code ? String(txErr.code) : "tx_error");
        return res.status(503).json({
          success: false,
          valid: false,
          error: "SSO verification unavailable due to database error"
        });
      }

      if (txResult.status !== "ok") {
        let rejectReason = "Invalid or expired SSO code";
        if (txResult.status === "used") {
          rejectReason = "SSO code has already been used";
        } else if (txResult.status === "expired") {
          rejectReason = "SSO code has expired";
        } else if (txResult.status === "slug_mismatch") {
          rejectReason = "SSO code slug mismatch";
        } else if (txResult.status === "origin_mismatch") {
          rejectReason = "SSO code origin mismatch";
        }
        return res.status(401).json({
          success: false,
          valid: false,
          error: rejectReason
        });
      }

      const verifiedRecord = txResult.data;

      void recordSubsiteEvent({
        type: "sso_verify",
        title: "دخول موحّد ناجح عبر موقع فرعي (SSO)",
        message: `تم التحقق من الحساب: ${verifiedRecord.email || verifiedRecord.uid} | الدور: ${verifiedRecord.role}${verifiedRecord.slug ? ` | المتجر: ${verifiedRecord.slug}` : ""}`,
        source: verifiedRecord.targetOrigin || verifiedRecord.slug || incomingSlug || "subsite_sso",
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
  app.post("/api/subsites/verify-token", ssoVerifyRateLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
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
  app.get("/api/admin/subsites", requireSuperAdmin, async (_req, res) => {
    const now = new Date();
    const todayKey = getDateKeyInTimeZone(now, SUBSCRIPTION_TIME_ZONE);
    try {
      const { subsites, stale, lastUpdated } = await getSubsitesList();
      const statusMap = new Map<string, SubsiteHealthSnapshot>();
      const dailyStatsMap = new Map<string, SubsiteDailyStatsSnapshot>();

      if (!stale && adminDb && subsites.length > 0) {
        try {
          const statusSnap = await adminDb.collection("subsite_status").get();
          statusSnap.docs.forEach((doc) => {
            statusMap.set(doc.id, normalizeHealthDoc(doc.data()));
          });
        } catch (statusErr: any) {
          if (isQuotaError(statusErr, ctx.isServerFirestoreQuotaError)) {
            ctx.activateServerFirestoreQuotaCooldown?.(statusErr);
          }
        }
        try {
          const statsSnap = await adminDb
            .collection("subsite_daily_stats")
            .where("date", "==", todayKey)
            .get();
          statsSnap.docs.forEach((doc) => {
            const data = doc.data() || {};
            const key = typeof data.subsiteId === "string" ? data.subsiteId : doc.id;
            dailyStatsMap.set(key, normalizeDailyStatsDoc(todayKey, data));
          });
        } catch (statsErr: any) {
          if (isQuotaError(statsErr, ctx.isServerFirestoreQuotaError)) {
            ctx.activateServerFirestoreQuotaCooldown?.(statsErr);
          }
        }
      }

      const safeSubsites = sortSubsitesByUrgency(
        subsites.map((s) => ({
          ...formatSafeSubsite(s, now),
          health: statusMap.get(s.id) || normalizeHealthDoc(null),
          dailyStats: dailyStatsMap.get(s.id) || normalizeDailyStatsDoc(todayKey, null),
        }))
      );
      const counts = computeSubscriptionCounts(safeSubsites);
      return res.json({
        success: true,
        subsites: safeSubsites,
        counts,
        stale,
        lastUpdated,
        statsDate: todayKey,
      });
    } catch (err: any) {
      console.warn("⚠️ [Subsites fallback] Returning cached subsites list:", err?.message || err);
      const fallbackList = sortSubsitesByUrgency(
        Array.from(subsitesMemoryMap.values()).map((s) => ({
          ...formatSafeSubsite(s, now),
          health: normalizeHealthDoc(null),
          dailyStats: normalizeDailyStatsDoc(todayKey, null),
        }))
      );
      const counts = computeSubscriptionCounts(fallbackList);
      return res.json({
        success: true,
        subsites: fallbackList,
        counts,
        stale: true,
        lastUpdated: lastSyncedFromFirestoreAt,
        statsDate: todayKey,
      });
    }
  });

  // 2. POST /api/admin/subsites - Create a new subsite registry with generated API key
  app.post("/api/admin/subsites", requireSuperAdmin, async (req, res) => {
    try {
      const { name, origin, restaurantId, slug, allowedSlugs } = req.body || {};
      const cleanName = typeof name === "string" ? name.trim() : "";
      const normalizedOrigin = normalizeSsoOrigin(origin);
      const cleanOrigin = normalizedOrigin || (typeof origin === "string" ? origin.trim().toLowerCase() : "");
      const cleanRestaurantId = typeof restaurantId === "string" ? restaurantId.trim() : "";
      if (!cleanName || !cleanOrigin || !cleanRestaurantId) {
        return res.status(400).json({ error: "Missing required fields (name, origin, restaurantId)" });
      }
      const cleanSlugField = typeof slug === "string" ? sanitizeSlug(slug) : "";
      const cleanAllowedSlugs = Array.isArray(allowedSlugs)
        ? allowedSlugs.map((s) => sanitizeSlug(s)).filter(Boolean)
        : [];

      // Generate a highly secure random 32-byte hexadecimal key
      const rawKey = crypto.randomBytes(32).toString('hex');
      const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
      const keyLast4 = rawKey.slice(-4);
      const subsiteId = 'sub_' + crypto.randomBytes(4).toString('hex');

      const subsiteData: SubsiteRecord = {
        id: subsiteId,
        name: cleanName,
        origin: cleanOrigin,
        restaurantId: cleanRestaurantId,
        ...(cleanSlugField ? { slug: cleanSlugField } : {}),
        ...(cleanAllowedSlugs.length > 0 ? { allowedSlugs: cleanAllowedSlugs } : {}),
        keyHash,
        keyLast4,
        status: 'active',
        allowCatalogSync: false,
        createdAt: new Date().toISOString()
      };

      const writeRes = await writeCriticalDb("create-subsite", async () => {
        await adminDb.collection("subsites_registry").doc(subsiteId).set(subsiteData);
        return true;
      });
      if (!writeRes.ok) {
        await alertCriticalWriteFailure("admin-subsite-create", writeRes.reason || "error");
        return res.status(503).json({
          success: false,
          error: CRITICAL_WRITE_FAILURE_MESSAGE,
        });
      }

      subsitesMemoryMap.set(subsiteId, subsiteData);
      saveSubsitesToDisk();

      // Return the rawKey ONCE so the admin can copy it. Never return keyHash in responses.
      const safeSubsiteData = formatSafeSubsite(subsiteData);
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

  // Helper to resolve an existing subsite from memory or Firestore (returns 503 if read fails)
  async function loadSubsiteForAdminMutation(
    subsiteId: string,
    opName: string
  ): Promise<{ ok: boolean; record?: SubsiteRecord | null; reason?: string }> {
    const inMem = subsitesMemoryMap.get(subsiteId);
    if (inMem) {
      return { ok: true, record: inMem };
    }
    const readRes = await writeCriticalDb(opName, async () => {
      return await adminDb.collection("subsites_registry").doc(subsiteId).get();
    });
    if (!readRes.ok) {
      return { ok: false, reason: readRes.reason || "error" };
    }
    if (readRes.value && readRes.value.exists) {
      const record = { id: readRes.value.id, ...readRes.value.data() } as SubsiteRecord;
      return { ok: true, record };
    }
    return { ok: true, record: null };
  }

  // 3. POST /api/admin/subsites/:id/regenerate-key - Regenerate a subsite API key
  app.post("/api/admin/subsites/:id/regenerate-key", requireSuperAdmin, async (req, res) => {
    try {
      const subsiteId = sanitizeSafeId(String(req.params.id || ""), 128);
      if (!subsiteId) {
        return res.status(400).json({ error: "Invalid subsite id" });
      }
      const loaded = await loadSubsiteForAdminMutation(subsiteId, "read-subsite-for-regen");
      if (!loaded.ok) {
        await alertCriticalWriteFailure("admin-subsite-regen", loaded.reason || "error");
        return res.status(503).json({ success: false, error: CRITICAL_WRITE_FAILURE_MESSAGE });
      }
      if (!loaded.record) {
        return res.status(404).json({ error: "Subsite not found" });
      }

      // Generate a new key
      const rawKey = crypto.randomBytes(32).toString('hex');
      const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
      const keyLast4 = rawKey.slice(-4);
      const rotatedAt = new Date().toISOString();

      const writeRes = await writeCriticalDb("regenerate-subsite-key", async () => {
        await adminDb.collection("subsites_registry").doc(subsiteId).update({
          keyHash,
          keyLast4,
          keyRotatedAt: rotatedAt,
        });
        return true;
      });
      if (!writeRes.ok) {
        await alertCriticalWriteFailure("admin-subsite-regen", writeRes.reason || "error");
        return res.status(503).json({ success: false, error: CRITICAL_WRITE_FAILURE_MESSAGE });
      }

      const oldHash = loaded.record.keyHash;
      const updatedRecord: SubsiteRecord = {
        ...loaded.record,
        keyHash,
        keyLast4,
      };
      invalidateSubsiteKeyCache(subsiteId, oldHash);
      subsitesMemoryMap.set(subsiteId, updatedRecord);
      saveSubsitesToDisk();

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
      const { status } = req.body || {};
      if (status !== 'active' && status !== 'disabled') {
        return res.status(400).json({ error: "Invalid status value" });
      }

      const subsiteId = sanitizeSafeId(String(req.params.id || ""), 128);
      if (!subsiteId) {
        return res.status(400).json({ error: "Invalid subsite id" });
      }
      const loaded = await loadSubsiteForAdminMutation(subsiteId, "read-subsite-for-toggle");
      if (!loaded.ok) {
        await alertCriticalWriteFailure("admin-subsite-toggle", loaded.reason || "error");
        return res.status(503).json({ success: false, error: CRITICAL_WRITE_FAILURE_MESSAGE });
      }
      if (!loaded.record) {
        return res.status(404).json({ error: "Subsite not found" });
      }

      const writeRes = await writeCriticalDb("toggle-subsite-status", async () => {
        await adminDb.collection("subsites_registry").doc(subsiteId).update({ status });
        return true;
      });
      if (!writeRes.ok) {
        await alertCriticalWriteFailure("admin-subsite-toggle", writeRes.reason || "error");
        return res.status(503).json({ success: false, error: CRITICAL_WRITE_FAILURE_MESSAGE });
      }

      const updatedRecord: SubsiteRecord = {
        ...loaded.record,
        status,
      };
      invalidateSubsiteKeyCache(subsiteId, loaded.record.keyHash);
      subsitesMemoryMap.set(subsiteId, updatedRecord);
      saveSubsitesToDisk();

      return res.json({ success: true, status });
    } catch (err: any) {
      console.error("Error toggling subsite status:", err);
      return res.status(500).json({ error: "Failed to toggle status" });
    }
  });

  // 5. DELETE /api/admin/subsites/:id - Delete subsite registry
  app.delete("/api/admin/subsites/:id", requireSuperAdmin, async (req, res) => {
    try {
      const subsiteId = sanitizeSafeId(String(req.params.id || ""), 128);
      if (!subsiteId) {
        return res.status(400).json({ error: "Invalid subsite id" });
      }

      const writeRes = await writeCriticalDb("delete-subsite", async () => {
        await adminDb.collection("subsites_registry").doc(subsiteId).delete();
        return true;
      });
      if (!writeRes.ok) {
        await alertCriticalWriteFailure("admin-subsite-delete", writeRes.reason || "error");
        return res.status(503).json({ success: false, error: CRITICAL_WRITE_FAILURE_MESSAGE });
      }

      const oldSubsite = subsitesMemoryMap.get(subsiteId);
      invalidateSubsiteKeyCache(subsiteId, oldSubsite?.keyHash);
      subsitesMemoryMap.delete(subsiteId);
      saveSubsitesToDisk();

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
      const { durationDays, plan = "yearly", ownerUid, owner_uid, uid, transactionId, amount } = req.body || {};

      const daysToAdd = Number(durationDays);
      if (!Number.isInteger(daysToAdd) || daysToAdd < 1 || daysToAdd > 400) {
        return res.status(400).json({ error: "Invalid durationDays. Must be an integer between 1 and 400." });
      }

      const subsiteId = sanitizeSafeId(String(id), 128);
      if (!subsiteId) {
        return res.status(400).json({ success: false, paymentConfirmed: false, error: "Invalid subsite id." });
      }

      let subsite = subsitesMemoryMap.get(subsiteId);
      if (!subsite) {
        const readRes = await writeCriticalDb("read-subsite-for-renew", async () => {
          return await adminDb.collection("subsites_registry").doc(subsiteId).get();
        });
        if (!readRes.ok) {
          await alertCriticalWriteFailure("admin-subsite-renew", readRes.reason || "error");
          return res.status(503).json({
            success: false,
            paymentConfirmed: false,
            error: CRITICAL_WRITE_FAILURE_MESSAGE,
          });
        }
        if (readRes.value && readRes.value.exists) {
          subsite = { id: readRes.value.id, ...readRes.value.data() } as SubsiteRecord;
          subsitesMemoryMap.set(subsiteId, subsite);
        }
      }

      if (!subsite) {
        return res.status(404).json({
          success: false,
          paymentConfirmed: false,
          error: "Subsite not found",
        });
      }

      const restaurantId = String(subsite.restaurantId || subsiteId).trim();
      const cleanOwnerUid = sanitizeSafeId(ownerUid ?? owner_uid ?? uid, 128);
      const cleanTxnId = sanitizeSafeId(transactionId, 120);

      const renewResult = await renewSubscription(
        restaurantId,
        String(plan || "yearly"),
        daysToAdd,
        amount,
        cleanTxnId || undefined,
        undefined,
        {
          ownerUid: cleanOwnerUid || undefined,
          source: "admin_dashboard",
          matchedSubsiteId: subsiteId,
        }
      );

      if (!renewResult.success) {
        return res.status(renewResult.httpStatus || 503).json({
          success: false,
          paymentConfirmed: false,
          error: renewResult.error || CRITICAL_WRITE_FAILURE_MESSAGE,
        });
      }

      return res.json({
        success: true,
        duplicate: Boolean(renewResult.duplicate),
        paymentConfirmed: true,
        status: "active",
        newEndDate: renewResult.data?.subscriptionEndDate,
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

  // 9. POST /api/admin/subsites/test-alert - Send Test Telegram Alert (Super Admin Only, zero PII)
  app.post("/api/admin/subsites/test-alert", requireSuperAdmin, async (_req, res) => {
    try {
      if (typeof sendAdminTelegramAlert !== "function") {
        return res.status(503).json({
          success: false,
          sent: false,
          reason: "telegram_unavailable",
          error: "خدمة تنبيهات تيليجرام غير مهيأة على الخادم",
        });
      }
      const nowText = new Date().toLocaleString("ar-EG-u-nu-latn", { timeZone: SUBSCRIPTION_TIME_ZONE });
      const html = [
        `🔔 <b>تنبيه تجريبي — مراقبة المواقع الفرعية</b>`,
        `تم إرسال هذا التنبيه التجريبي بنجاح من لوحة السوبر أدمن.`,
        `🕒 ${safeEsc(nowText)}`,
      ].join("\n");
      const tgRes = await sendAdminTelegramAlert(html, "subsite-admin-test-alert");
      if (!tgRes?.sent) {
        return res.status(400).json({
          success: false,
          sent: false,
          reason: tgRes?.reason || "send_failed",
          error:
            tgRes?.reason === "not_configured"
              ? "يرجى ضبط TELEGRAM_BOT_TOKEN و TELEGRAM_CHAT_ID في الخزنة أو متغيرات بيئة Cloud Run"
              : `تعذر إرسال التنبيه التجريبي (${tgRes?.reason || "unknown"})`,
        });
      }
      return res.status(200).json({
        success: true,
        sent: true,
        message: "تم إرسال التنبيه التجريبي إلى تيليجرام بنجاح",
      });
    } catch {
      return res.status(500).json({
        success: false,
        sent: false,
        reason: "unexpected_error",
        error: "حدث خطأ غير متوقع أثناء إرسال التنبيه التجريبي",
      });
    }
  });

  ctx.verifySubsiteKey = verifySubsiteKey;
  ctx.subsitesMemoryMap = subsitesMemoryMap;
  ctx.renewSubscription = renewSubscription;
}
