/**
 * LocalStorage Quota Safety & Firestore Cache Recovery Utilities
 *
 * Prevents browser `QuotaExceededError` (and Firestore SDK 12.x `ID: b815` assertion failures)
 * caused by accumulated `firestore_clients_*` keys or oversized Base64 / full-catalog blobs in localStorage.
 */

const GUARD_INSTALLED_FLAG = '__alaaLocalStorageQuotaGuardInstalled';

// Non-essential heavy cache keys that can safely be purged whenever localStorage nears its 5MB limit
const EVICTABLE_CACHE_KEYS = [
  'alaa_cached_products',
  'alaa_products_resilient_cache_v1',
  'alaa_resilient_products_cache',
  'alaa_system_logs',
  'alaa_search_analytics_logs',
  'alaa_view_history',
  'alaa_search_history',
  'alaa_site_config',
  'alaa_custom_categories_v7_map',
  'alaa_custom_categories_v7_list',
];

const MAX_SAFE_SINGLE_VALUE_CHARS = 350_000; // ~350KB max per localStorage entry

/**
 * Purges stale Firestore multi-tab lease keys (`firestore_*`) and any bloated / Base64-heavy entries
 * from `window.localStorage` so the browser never stalls with `QuotaExceededError`.
 */
export function purgeFirestoreAndBloatedStorage(aggressive = false): number {
  if (typeof window === 'undefined' || !window.localStorage) return 0;

  let removedCount = 0;
  try {
    const storage = window.localStorage;
    const keysToRemove: string[] = [];

    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key) continue;

      const lowerKey = key.toLowerCase();
      // Always remove Firestore multi-tab lease/client keys that trigger ID: b815
      if (
        lowerKey.startsWith('firestore_') ||
        lowerKey.includes('firestore_clients') ||
        lowerKey.includes('firestore_mutations') ||
        lowerKey.includes('firestore_sequence_number')
      ) {
        keysToRemove.push(key);
        continue;
      }

      // Remove known heavy caches during aggressive eviction or if oversized
      if (aggressive && EVICTABLE_CACHE_KEYS.includes(key)) {
        keysToRemove.push(key);
        continue;
      }

      try {
        const val = storage.getItem(key) || '';
        const containsLargeBase64 = val.length > 40_000 && val.includes('data:image/');
        if (val.length > MAX_SAFE_SINGLE_VALUE_CHARS || containsLargeBase64) {
          // Never wipe user auth or active cart unless explicitly bloated with raw Base64
          if (key === 'alaa_logged_in_user' && !containsLargeBase64) continue;
          keysToRemove.push(key);
        }
      } catch (_) {}
    }

    for (const key of keysToRemove) {
      try {
        storage.removeItem(key);
        removedCount++;
      } catch (_) {}
    }
  } catch (_) {}

  return removedCount;
}

/**
 * Strips heavy inline Base64 data URIs from objects before saving to localStorage or cache.
 */
export function stripBase64FromValue<T>(value: T): T {
  if (typeof value === 'string') {
    if (value.startsWith('data:image/') && value.length > 4096) {
      return '' as unknown as T;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripBase64FromValue(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = stripBase64FromValue(v);
    }
    return out as T;
  }
  return value;
}

/**
 * Installs a transparent defensive guard around `Storage.prototype.setItem` on boot:
 * - Immediately cleans stale `firestore_*` keys and bloated >350KB / Base64 entries.
 * - If ANY `localStorage.setItem` call throws `QuotaExceededError`, automatically purges
 *   stale Firestore keys and heavy cache keys and retries once instead of crashing the app.
 */
export function installLocalStorageQuotaGuard(): void {
  if (typeof window === 'undefined') return;
  const win = window as unknown as Record<string, unknown>;
  if (win[GUARD_INSTALLED_FLAG]) return;
  win[GUARD_INSTALLED_FLAG] = true;

  // Proactive cleanup BEFORE Firebase/Firestore initializes
  purgeFirestoreAndBloatedStorage(false);

  try {
    const storageProto = Object.getPrototypeOf(window.localStorage) as Storage | null;
    if (!storageProto || typeof storageProto.setItem !== 'function') return;

    const nativeSetItem = storageProto.setItem;

    storageProto.setItem = function patchedSetItem(key: string, value: string) {
      // Only guard window.localStorage (leave sessionStorage untouched)
      const isLocalStorage = this === window.localStorage;
      const strVal = typeof value === 'string' ? value : String(value ?? '');

      if (isLocalStorage) {
        // Block huge Base64 blobs or massive >450KB cache dumps from poisoning localStorage
        const isBloatedBase64 = strVal.length > 50_000 && strVal.includes('data:image/');
        if (isBloatedBase64 || strVal.length > 450_000) {
          if (EVICTABLE_CACHE_KEYS.includes(key)) {
            return;
          }
        }
      }

      try {
        return nativeSetItem.call(this, key, strVal);
      } catch (err: any) {
        const errName = String(err?.name || '');
        const errMsg = String(err?.message || '').toLowerCase();
        const isQuota =
          errName === 'QuotaExceededError' ||
          errName === 'NS_ERROR_DOM_QUOTA_REACHED' ||
          err?.code === 22 ||
          err?.code === 1014 ||
          errMsg.includes('quota') ||
          errMsg.includes('exceeded');

        if (!isLocalStorage || !isQuota) {
          throw err;
        }

        // Emergency eviction: clear stale firestore_* keys + heavy caches and retry once
        purgeFirestoreAndBloatedStorage(true);
        try {
          return nativeSetItem.call(this, key, strVal);
        } catch (_) {
          // Swallow quota failure gracefully instead of crashing Firestore or React UI
          console.warn(`[StorageSafety] Skipped oversized localStorage write for key "${key}" to prevent QuotaExceededError.`);
          return;
        }
      }
    };
  } catch (_) {}
}

/**
 * Detects whether an error/rejection originated from localStorage QuotaExceededError
 * or Firestore's internal assertion b815 crash.
 */
export function isFirestoreStorageQuotaCrash(errorLike: unknown): boolean {
  const msg = (
    errorLike instanceof Error
      ? `${errorLike.name} ${errorLike.message} ${errorLike.stack || ''}`
      : String(errorLike || '')
  ).toLowerCase();

  return (
    msg.includes('quotaexceedederror') ||
    msg.includes('firestore_clients_') ||
    (msg.includes('firestore') && msg.includes('b815')) ||
    (msg.includes('internal assertion failed') && msg.includes('storage'))
  );
}
