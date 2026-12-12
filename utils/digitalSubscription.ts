import type { CartItem, Product, Variant } from '../types';

export const CLOUD_SUBSCRIPTION_SERIES_SKUS = [
  'QR-MENU-SERIES',
  'SOC-PLAT-SERIES',
  'BOOK-SYS-SERIES',
  'QR-MENU',
  'SOC-PLAT',
  'BOOK-SYS',
] as const;

/**
 * Strictly validates an external live-demo URL.
 * Only permits http:// and https:// URLs with a valid hostname, blocking
 * javascript:, data:, vbscript:, or malformed schemes.
 */
export const sanitizeDemoUrl = (raw?: string | null): string | null => {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
};

export const getProductDemoUrl = (
  product?: Pick<Product, 'demo_url' | 'demoUrl'> | null
): string | null => {
  if (!product) return null;
  return sanitizeDemoUrl(product.demo_url || product.demoUrl);
};

export const getCanonicalDigitalServiceFamily = (skuOrId?: string | null): string => {
  const upper = String(skuOrId || '').trim().toUpperCase();
  if (!upper) return '';
  if (upper.startsWith('QR-MENU')) return 'QR-MENU-SERIES';
  if (upper.startsWith('SOC-PLAT')) return 'SOC-PLAT-SERIES';
  if (upper.startsWith('BOOK-SYS')) return 'BOOK-SYS-SERIES';
  return upper;
};

/**
 * Resolves subscription duration in days for a variant (or single subscription product).
 * Returns 0 if the item is not a time-based subscription.
 */
export const getSubscriptionDurationDays = (
  variant?: Partial<Variant> | null,
  product?: Partial<Product> | null
): number => {
  const explicitDays = Number(variant?.subscriptionDays);
  if (Number.isFinite(explicitDays) && explicitDays > 0) {
    return Math.round(explicitDays);
  }

  const variantSignal = [
    variant?.sku,
    variant?.id,
    variant?.nameAr,
    variant?.nameTr,
    variant?.ebat,
    variant?.unitNote,
  ]
    .filter(Boolean)
    .join(' ');

  if (variantSignal) {
    if (/(?:-TRIAL|-7D\b|تجرب|تجريب|7\s*(?:أيام|ايام|يوم|gün|days?)|deneme|free\s*trial)/i.test(variantSignal)) {
      return 7;
    }
    if (/(?:-3M\b|3\s*(?:أشهر|اشهر|شهور|ay|months?))/i.test(variantSignal)) {
      return 90;
    }
    if (/(?:-6M\b|6\s*(?:أشهر|اشهر|شهور|ay|months?))/i.test(variantSignal)) {
      return 180;
    }
    if (/(?:-1Y\b|-12M\b|سنوي|سنة|سنه|1\s*(?:yıl|year)|12\s*(?:ay|شهر|أشهر))/i.test(variantSignal)) {
      return 365;
    }
    if (/(?:-1M\b|شهري|شهر\s*واحد|1\s*(?:ay|month))/i.test(variantSignal)) {
      return 30;
    }
  }

  if (product) {
    const productSignal = [product.ebat, product.unitNote, product.nameAr, product.nameTr]
      .filter(Boolean)
      .join(' ');
    if (Number(product.catId) === 27 || isCloudSubscriptionSeries(product)) {
      if (/(?:سنوي|سنة|سنه|1\s*yıl|12\s*ay)/i.test(productSignal)) return 365;
      if (/(?:6\s*(?:أشهر|اشهر|شهور|ay))/i.test(productSignal)) return 180;
      if (/(?:3\s*(?:أشهر|اشهر|شهور|ay))/i.test(productSignal)) return 90;
    }
  }

  return 0;
};

export const isCloudSubscriptionSeries = (product?: Partial<Product> | null): boolean => {
  if (!product) return false;
  const skuUpper = String(product.sku || product.id || '').trim().toUpperCase();
  if (
    skuUpper.startsWith('QR-MENU') ||
    skuUpper.startsWith('SOC-PLAT') ||
    skuUpper.startsWith('BOOK-SYS')
  ) {
    return true;
  }
  if (Array.isArray(product.variants) && product.variants.some((v) => v.isFreeTrial || (v.subscriptionDays && v.subscriptionDays > 0))) {
    return true;
  }
  return false;
};

export const isFreeTrialVariant = (
  variant?: Partial<Variant> | null,
  product?: Partial<Product> | null
): boolean => {
  if (!variant) return false;
  if (variant.isFreeTrial === true) return true;
  const numericPrice = Number(variant.price);
  if (Number.isFinite(numericPrice) && numericPrice === 0) {
    const days = getSubscriptionDurationDays(variant, product);
    if (days === 7) return true;
    const signal = `${variant.sku || ''} ${variant.id || ''} ${variant.nameAr || ''} ${variant.nameTr || ''} ${variant.ebat || ''}`;
    if (/(?:-TRIAL|-7D\b|تجرب|تجريب|7\s*(?:أيام|ايام|gün)|deneme|trial)/i.test(signal)) {
      return true;
    }
  }
  return false;
};

export const isDigitalServiceProduct = (product?: Partial<Product> | null): boolean => {
  if (!product) return false;
  if (Number(product.catId) === 27) return true;
  if (isCloudSubscriptionSeries(product)) return true;
  const pt = String(product.printType || '').toLowerCase();
  if (pt.includes('خدمة برمجية') || pt.includes('رقمي') || pt.includes('yazılım')) return true;
  return false;
};

/**
 * Computes YYYY-MM-DD expiry date by adding `days` calendar days to `fromDate` (UTC).
 */
export const computeSubscriptionExpiryDate = (
  days: number,
  fromDate: Date = new Date()
): string => {
  const safeDays = Math.max(1, Math.round(Number(days) || 7));
  const target = new Date(fromDate.getTime() + safeDays * 24 * 60 * 60 * 1000);
  return target.toISOString().split('T')[0];
};

export const extractSubscriptionMetaFromItems = (
  items: Array<Partial<CartItem>>
): {
  expiry_date?: string;
  subscriptionDays?: number;
  digitalServiceSku?: string;
  isFreeTrial?: boolean;
  subscriptionStatus?: 'trial' | 'active';
} => {
  if (!Array.isArray(items) || items.length === 0) return {};
  let maxDays = 0;
  let primarySku: string | undefined;
  let trialFlag = false;

  for (const item of items) {
    const d = Number(item.subscriptionDays) || 0;
    if (d > maxDays) {
      maxDays = d;
      primarySku = item.digitalServiceSku || getCanonicalDigitalServiceFamily(item.productId);
      trialFlag = Boolean(item.isFreeTrial);
    }
  }

  if (maxDays <= 0) return {};

  return {
    expiry_date: computeSubscriptionExpiryDate(maxDays),
    subscriptionDays: maxDays,
    digitalServiceSku: primarySku,
    isFreeTrial: trialFlag,
    subscriptionStatus: trialFlag ? 'trial' : 'active',
  };
};
