import { useState, useEffect, useMemo, useCallback } from 'react';
import type { Product } from '../types';

const STORAGE_KEY = 'alaa_recently_viewed_v1';
const UPDATE_EVENT = 'alaa-recently-viewed-updated';
const MAX_RECENT_ITEMS = 8;

export function getRecentlyViewedIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((id) => String(id || '').trim())
      .filter(Boolean)
      .slice(0, MAX_RECENT_ITEMS);
  } catch {
    return [];
  }
}

export function recordRecentlyViewed(productId?: string | null): void {
  if (typeof window === 'undefined') return;
  const cleanId = String(productId || '').trim();
  if (!cleanId) return;

  try {
    const existing = getRecentlyViewedIds();
    const next = [cleanId, ...existing.filter((id) => id !== cleanId)].slice(0, MAX_RECENT_ITEMS);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(UPDATE_EVENT));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

export function clearRecentlyViewed(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new CustomEvent(UPDATE_EVENT));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Pure localStorage hook (zero Firestore reads) that resolves live products
 * from the already-loaded catalog in reverse-chronological viewing order.
 */
export function useRecentlyViewed(
  allProducts: Product[],
  excludeProductId?: string | null
): {
  items: Product[];
  clearHistory: () => void;
} {
  const [ids, setIds] = useState<string[]>(() => getRecentlyViewedIds());

  useEffect(() => {
    const sync = () => setIds(getRecentlyViewedIds());
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) sync();
    };
    window.addEventListener(UPDATE_EVENT, sync);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(UPDATE_EVENT, sync);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const items = useMemo(() => {
    if (ids.length === 0 || allProducts.length === 0) return [];
    const excludeClean = excludeProductId ? String(excludeProductId).trim() : '';

    const byId = new Map<string, Product>();
    for (const p of allProducts) {
      if ((p as any).hidden === true || (p as any).isVisible === false) continue;
      if (p.id) byId.set(String(p.id), p);
      if (p.sku) byId.set(String(p.sku), p);
    }

    const resolved: Product[] = [];
    const seen = new Set<string>();
    for (const id of ids) {
      if (excludeClean && id === excludeClean) continue;
      const prod = byId.get(id);
      if (!prod) continue;
      if (excludeClean && String(prod.id) === excludeClean) continue;
      if (seen.has(prod.id)) continue;
      seen.add(prod.id);
      resolved.push(prod);
    }
    return resolved;
  }, [ids, allProducts, excludeProductId]);

  const clearHistory = useCallback(() => {
    clearRecentlyViewed();
    setIds([]);
  }, []);

  return { items, clearHistory };
}
