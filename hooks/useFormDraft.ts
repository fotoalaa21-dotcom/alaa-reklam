import { useEffect, useCallback } from 'react';

const SENSITIVE_KEY_PATTERN = /(pass(word)?|pwd|secret|token|card|cvv|cvc|iban|pin|otp|api.?key|private.?key|phone|mobile|tel|email|tc.?kimlik|tax.?id|identity)/i;

/**
 * Recursively removes any potentially sensitive keys before persisting a temporary draft.
 */
export function sanitizeDraftPayload<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeDraftPayload(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) continue;
      clean[key] = sanitizeDraftPayload(val);
    }
    return clean as T;
  }
  return value;
}

export function loadFormDraft<T>(storageKey: string): Partial<T> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return sanitizeDraftPayload(parsed) as Partial<T>;
  } catch {
    return null;
  }
}

export function clearFormDraft(storageKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(storageKey);
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

/**
 * Temporarily saves non-sensitive form inputs in sessionStorage so accidental page reloads
 * do not erase user input. Automatically excludes sensitive keys (passwords, tokens, cards).
 */
export function useFormDraft<T extends Record<string, unknown>>(
  storageKey: string,
  data: T,
  enabled = true,
  debounceMs = 300
): { clearDraft: () => void } {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      try {
        const safePayload = sanitizeDraftPayload(data);
        window.sessionStorage.setItem(storageKey, JSON.stringify(safePayload));
      } catch {
        // Ignore storage errors (private mode / quota exceeded)
      }
    }, debounceMs);
    return () => window.clearTimeout(timer);
  }, [storageKey, data, enabled, debounceMs]);

  const clearDraft = useCallback(() => {
    clearFormDraft(storageKey);
  }, [storageKey]);

  return { clearDraft };
}
