/**
 * Single Source of Truth for Commercial Defaults & Shipping Calculation.
 * Pure, dependency-free module shared identically by:
 * - utils/commercialLogic.ts (React/browser storefront & Admin Commercial Hub)
 * - utils/priceSecurity.ts (Unified pricing & shipping engine)
 * - server.ts (/api/recalculate-order, /api/create-order, public cache, backups)
 * - Automated unit tests
 */

export interface CommercialSettings {
  kdvTaxPercent: number;          // Tax % (e.g. 20, or 0)
  freeShippingThreshold: number;  // Order subtotal threshold for free shipping (TRY)
  fixedShippingFee: number;       // Shipping fee below threshold (0 = always free shipping)
  customDesignFee: number;        // Design service fee (0 = free design service)
  updatedAt?: string;
}

export interface ShippingCalculationResult {
  shippingFee: number;
  isFreeShipping: boolean;
  remainingForFreeShipping: number;
  progressPercent: number;
  threshold: number;
  standardFee: number;
}

/**
 * Canonical fallback commercial settings used ONLY when Firestore
 * `settings/commercial_settings` has not yet been configured or a field is missing.
 */
export const DEFAULT_COMMERCIAL_SETTINGS: CommercialSettings = {
  kdvTaxPercent: 20,
  freeShippingThreshold: 500,
  fixedShippingFee: 150,
  customDesignFee: 150,
};

function parseNonNegativeNumber(value: unknown, fallback: number): number {
  if (value === null || value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return parsed;
}

/**
 * Normalizes partial commercial settings while preserving explicit 0 values
 * (using nullish semantics, never `||` fallback that would overwrite 0).
 */
export function normalizeCommercialSettings(
  raw?: Partial<CommercialSettings> | null,
  base: CommercialSettings = DEFAULT_COMMERCIAL_SETTINGS
): CommercialSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...base };
  }
  return {
    kdvTaxPercent: parseNonNegativeNumber(raw.kdvTaxPercent, base.kdvTaxPercent),
    freeShippingThreshold: parseNonNegativeNumber(raw.freeShippingThreshold, base.freeShippingThreshold),
    fixedShippingFee: parseNonNegativeNumber(raw.fixedShippingFee, base.fixedShippingFee),
    customDesignFee: parseNonNegativeNumber(raw.customDesignFee, base.customDesignFee),
    ...(typeof raw.updatedAt === 'string' ? { updatedAt: raw.updatedAt } : {}),
  };
}

/**
 * Unified Commercial Shipping Calculator.
 * Free shipping applies when:
 * 1. All items are explicitly marked freeShipping by Admin, OR
 * 2. Configured fixedShippingFee === 0, OR
 * 3. orderSubtotal >= freeShippingThreshold.
 */
export function computeCommercialShipping(
  orderSubtotal: number,
  settings?: Partial<CommercialSettings> | null,
  explicitAllItemsFreeShipping: boolean = false,
  fallbackSettings: CommercialSettings = DEFAULT_COMMERCIAL_SETTINGS
): ShippingCalculationResult {
  const subtotal = Math.max(0, Number.isFinite(Number(orderSubtotal)) ? Number(orderSubtotal) : 0);
  const resolved = normalizeCommercialSettings(settings, fallbackSettings);
  const threshold = resolved.freeShippingThreshold;
  const standardFee = resolved.fixedShippingFee;

  const isFree =
    explicitAllItemsFreeShipping === true ||
    standardFee === 0 ||
    subtotal >= threshold;

  const remaining = isFree
    ? 0
    : Math.max(0, Math.round((threshold - subtotal) * 100) / 100);
  const fee = isFree ? 0 : standardFee;
  const progress = isFree
    ? 100
    : threshold > 0
      ? Math.min(100, Math.max(0, Math.round((subtotal / threshold) * 100)))
      : 0;

  return {
    shippingFee: fee,
    isFreeShipping: isFree,
    remainingForFreeShipping: remaining,
    progressPercent: progress,
    threshold,
    standardFee,
  };
}
