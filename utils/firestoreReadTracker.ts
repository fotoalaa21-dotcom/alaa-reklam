// Central Firestore Read Telemetry, LocalStorage TTL Cache & Quota Circuit-Breaker Utility
// Tracks every getDoc / getDocs / onSnapshot document read in the current session,
// logs per-page read costs in the console, supports ?nocache=1, and enforces Latin digits (0-9).

export type FirestoreFetchStatus = 'fresh' | 'stale' | 'failed';

export const CACHE_KEYS = {
  SUPPLIER_COSTS: 'alaa_cache_supplier_costs_v2',
  ADMIN_USERS: 'alaa_cache_admin_users_v1',
  ADMIN_ORDERS: 'alaa_cache_admin_orders_v1',
  ADMIN_RECENT_USERS: 'alaa_cache_admin_recent_users_v1',
  ADMIN_NOTIFICATION_STATE: 'alaa_cache_admin_notif_state_v1',
  ADMIN_SUBSITE_SYNC: 'alaa_cache_admin_subsite_sync_v1',
  PUBLIC_API_VAULT: 'alaa_cache_public_api_vault_v1',
  CURRENCY_SETTINGS: 'alaa_cache_currency_settings_v1',
  ADMIN_COUPONS: 'alaa_cache_admin_coupons_v1',
  ADMIN_PORTFOLIO: 'alaa_cache_admin_portfolio_v1',
  ADMIN_ACTIVITY_LOGS: 'alaa_cache_admin_activity_logs_v1',
  ADMIN_ORDER_AUDIT_LOGS: 'alaa_cache_admin_order_audit_logs_v1',
  ADMIN_SEARCH_LOGS: 'alaa_cache_admin_search_logs_v1',
  ADMIN_SYSTEM_LOGS: 'alaa_cache_admin_system_logs_v1',
  ADMIN_CHAT_LOGS: 'alaa_cache_admin_chat_logs_v1',
  ADMIN_CONTACT_MESSAGES: 'alaa_cache_admin_contact_messages_v1',
  ADMIN_COMPLAINTS: 'alaa_cache_admin_complaints_v1',
  ADMIN_REVIEW_REPORTS: 'alaa_cache_admin_review_reports_v1',
  ADMIN_EMPLOYEES: 'alaa_cache_admin_employees_v1',
} as const;

export const CACHE_TTL_MS = {
  SUPPLIER_COSTS: 60 * 60 * 1000,       // 60 minutes (1 hour)
  ADMIN_USERS: 15 * 60 * 1000,          // 15 minutes
  ADMIN_ORDERS: 5 * 60 * 1000,          // 5 minutes
  CURRENCY_SETTINGS: 6 * 60 * 60 * 1000, // 6 hours
  ADMIN_COLLECTIONS: 10 * 60 * 1000,    // 10 minutes for admin secondary tables
  ADMIN_SINGLE_DOC: 15 * 60 * 1000,     // 15 minutes for admin single-doc configs
  USER_ORDERS: 10 * 60 * 1000,          // 10 minutes
  USER_SUPPORT: 10 * 60 * 1000,         // 10 minutes
  USER_FAVORITES: 30 * 60 * 1000,       // 30 minutes
  USER_COMPLAINTS: 10 * 60 * 1000,      // 10 minutes
} as const;

export interface FirestoreReadEvent {
  timestamp: number;
  page: string;
  source: string;
  count: number;
}

export interface FirestoreReadStats {
  totalReads: number;
  byPage: Record<string, number>;
  recentEvents: FirestoreReadEvent[];
  quotaExhausted: boolean;
  quotaMessage: string;
  noCacheActive: boolean;
  lastRefreshAt: number;
}

type StatsListener = (stats: FirestoreReadStats) => void;

let totalReads = 0;
const byPage: Record<string, number> = {};
const recentEvents: FirestoreReadEvent[] = [];
let quotaExhausted = false;
let quotaMessage = '';
let lastRefreshAt = 0;
let activePageContext = 'storefront';
const listeners = new Set<StatsListener>();

// Convert any Arabic-Indic / Persian digits to standard Latin digits (0-9)
export function toLatinDigits(input: string | number): string {
  const str = String(input ?? '');
  return str
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function formatLatinNumber(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return toLatinDigits(safe.toLocaleString('en-US'));
}

export function formatLatinCurrency(value: number, symbol = 'TL'): string {
  return `${formatLatinNumber(Math.round(value))} ${symbol}`;
}

export function isNoCacheModeEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const searchParams = new URLSearchParams(window.location.search || '');
    if (searchParams.get('nocache') === '1') return true;
    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?');
    if (qIdx !== -1) {
      const hashParams = new URLSearchParams(hash.slice(qIdx + 1));
      if (hashParams.get('nocache') === '1') return true;
    }
  } catch (_) {}
  return false;
}

export function setFirestoreReadPageContext(pageLabel: string): void {
  if (!pageLabel) return;
  activePageContext = pageLabel;
}

function getSnapshot(): FirestoreReadStats {
  return {
    totalReads,
    byPage: { ...byPage },
    recentEvents: [...recentEvents],
    quotaExhausted,
    quotaMessage,
    noCacheActive: isNoCacheModeEnabled(),
    lastRefreshAt,
  };
}

function emitStats(): void {
  const snap = getSnapshot();
  listeners.forEach((cb) => {
    try {
      cb(snap);
    } catch (_) {}
  });
}

/**
 * Records Firestore document reads (getDoc = 1, getDocs/onSnapshot = max(1, docs.length))
 * and logs per-page read cost cleanly in the browser console.
 */
export function trackFirestoreRead(source: string, docCount: number, explicitPage?: string): void {
  const safeCount = Math.max(1, Math.floor(Number(docCount) || 1));
  const page = explicitPage || activePageContext || (typeof window !== 'undefined' ? window.location.pathname : 'app');

  totalReads += safeCount;
  byPage[page] = (byPage[page] || 0) + safeCount;

  recentEvents.unshift({
    timestamp: Date.now(),
    page,
    source,
    count: safeCount,
  });
  if (recentEvents.length > 40) {
    recentEvents.length = 40;
  }

  if (typeof window !== 'undefined') {
    (window as any).__ALAA_FIRESTORE_READS__ = totalReads;
    (window as any).__ALAA_FIRESTORE_READS_BY_PAGE__ = { ...byPage };
  }

  console.info(
    `[Firestore Reads] +${safeCount} (${source}) | صفحة [${page}]: ${byPage[page]} قراءة | إجمالي الجلسة: ${totalReads} قراءة`
  );

  emitStats();
}

export function markFirestoreQuotaExhaustedUI(customMessage?: string): void {
  quotaExhausted = true;
  quotaMessage =
    customMessage ||
    'تم الوصول إلى الحد اليومي المجاني لقراءات قاعدة البيانات (50,000 قراءة). تم إيقاف إعادة المحاولة تلقائياً وعرض البيانات المحفوظة مؤقتاً حتى تتجدد الحصة.';
  emitStats();
}

export function clearFirestoreQuotaExhaustedUI(): void {
  if (!quotaExhausted) return;
  quotaExhausted = false;
  quotaMessage = '';
  emitStats();
}

export function getFirestoreReadStats(): FirestoreReadStats {
  return getSnapshot();
}

export function subscribeFirestoreReadStats(listener: StatsListener): () => void {
  listeners.add(listener);
  listener(getSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

// ============================================================
// Unified localStorage TTL Cache Helpers (respecting ?nocache=1)
// ============================================================

interface CacheEnvelope<T> {
  ts: number;
  data: T;
}

export function readLocalCache<T>(key: string, ttlMs: number, forceBypass = false): T | null {
  if (forceBypass || isNoCacheModeEnabled()) return null;
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (!parsed || typeof parsed.ts !== 'number') return null;
    if (Date.now() - parsed.ts > ttlMs) return null;
    return parsed.data;
  } catch (_) {
    return null;
  }
}

export function readStaleLocalCache<T>(key: string): T | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    return parsed && 'data' in parsed ? parsed.data : null;
  } catch (_) {
    return null;
  }
}

export function writeLocalCache<T>(key: string, data: T): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const payload: CacheEnvelope<T> = { ts: Date.now(), data };
    localStorage.setItem(key, JSON.stringify(payload));
  } catch (_) {
    // Ignore storage quota overflow gracefully
  }
}

export function invalidateLocalCache(...keys: string[]): void {
  if (typeof localStorage === 'undefined') return;
  for (const key of keys) {
    try {
      localStorage.removeItem(key);
    } catch (_) {}
  }
}

export function markAdminCacheRefreshed(): void {
  lastRefreshAt = Date.now();
  emitStats();
}

export function clearAllAdminLocalCaches(): void {
  invalidateLocalCache(
    CACHE_KEYS.SUPPLIER_COSTS,
    CACHE_KEYS.ADMIN_USERS,
    CACHE_KEYS.ADMIN_ORDERS,
    CACHE_KEYS.ADMIN_RECENT_USERS,
    CACHE_KEYS.ADMIN_NOTIFICATION_STATE,
    CACHE_KEYS.ADMIN_SUBSITE_SYNC,
    CACHE_KEYS.PUBLIC_API_VAULT,
    CACHE_KEYS.CURRENCY_SETTINGS,
    CACHE_KEYS.ADMIN_COUPONS,
    CACHE_KEYS.ADMIN_PORTFOLIO,
    CACHE_KEYS.ADMIN_ACTIVITY_LOGS,
    CACHE_KEYS.ADMIN_ORDER_AUDIT_LOGS,
    CACHE_KEYS.ADMIN_SEARCH_LOGS,
    CACHE_KEYS.ADMIN_SYSTEM_LOGS,
    CACHE_KEYS.ADMIN_CHAT_LOGS,
    CACHE_KEYS.ADMIN_CONTACT_MESSAGES,
    CACHE_KEYS.ADMIN_COMPLAINTS,
    CACHE_KEYS.ADMIN_REVIEW_REPORTS,
    CACHE_KEYS.ADMIN_EMPLOYEES
  );
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.removeItem('alaa_admin_priv_fin_v1');
      sessionStorage.removeItem('alaa_admin_users_cache_v1');
    } catch (_) {}
  }
  emitStats();
}
