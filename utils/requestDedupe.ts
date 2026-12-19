/**
 * Shared client-side in-flight request deduplicator with optional short-lived TTL memory cache.
 * Prevents duplicate concurrent GET requests for the same URL across mounted components/effects.
 */

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const inFlightMap = new Map<string, Promise<any>>();
const ttlCache = new Map<string, CacheEntry<any>>();

export async function dedupeFetchJson<T = any>(
  url: string,
  ttlMs = 15000,
  timeoutMs = 8000
): Promise<T | null> {
  const now = Date.now();
  if (ttlMs > 0) {
    const cached = ttlCache.get(url);
    if (cached && cached.expiresAt > now) {
      return cached.data as T;
    }
  }

  const existing = inFlightMap.get(url);
  if (existing) {
    return existing as Promise<T | null>;
  }

  const promise = (async () => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
      const data = await res.json().catch(() => null);
      if (res.ok && data !== null && ttlMs > 0) {
        ttlCache.set(url, { data, expiresAt: Date.now() + ttlMs });
      }
      return data as T | null;
    } catch {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
      inFlightMap.delete(url);
    }
  })();

  inFlightMap.set(url, promise);
  return promise;
}
