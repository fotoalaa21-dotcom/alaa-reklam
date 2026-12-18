import type { Product } from '../types';

/**
 * Recursively removes all undefined properties from an object so Firestore doesn't crash.
 */
export function cleanUndefined<T>(obj: T): T {
  if (obj === null || obj === undefined) {
    return null as any;
  }
  if (Array.isArray(obj)) {
    return obj.map(cleanUndefined) as any;
  }
  if (Object.prototype.toString.call(obj) === '[object Object]') {
    const cleanObj: any = {};
    for (const key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        const val = obj[key];
        if (val !== undefined) {
          cleanObj[key] = cleanUndefined(val);
        }
      }
    }
    return cleanObj;
  }
  return obj;
}

/**
 * Confidential supplier, cost, and internal wholesale fields strictly stripped from public
 * product documents, server catalog snapshots, and storefront payloads.
 */
export const SENSITIVE_PRODUCT_FINANCIAL_KEYS = [
  'costPriceTRY',
  'costPriceUSD',
  'supplier',
  'supplierCode',
  'supplierUrl',
  'customSuppliers',
  'supplier1Name',
  'supplier1CostTRY',
  'supplier2Name',
  'supplier2CostTRY',
  'supplier3Name',
  'supplier3CostTRY',
  'supplierToramanCostTRY',
  'supplierTurmatsanCostTRY',
  'supplierSentezCostTRY',
  'supplierVinilturkCostTRY',
  'supplierVinilturkCostUSD',
  'supplierPrestijCostTRY',
  'supplierPrestijCostUSD',
  'supplierTeknobaskiCostTRY',
  'supplierTeknobaskiCostUSD',
  'supplierRifCostTRY',
  'supplierRifCostUSD',
  'internalNotes',
] as const;

/**
 * Splits a product object into public storefront data and private financial/supplier data.
 * Strips confidential supplier fields from both top-level product and nested variants[].
 */
export function splitProductPublicAndPrivate(product: Product): {
  publicProduct: Product;
  privateFinancials: Record<string, any> | null;
} {
  const publicCopy: Record<string, any> = { ...product };
  const privateData: Record<string, any> = {};
  let hasPrivate = false;

  for (const key of SENSITIVE_PRODUCT_FINANCIAL_KEYS) {
    if (publicCopy[key] !== undefined) {
      privateData[key] = publicCopy[key];
      delete publicCopy[key];
      hasPrivate = true;
    }
  }

  if (Array.isArray(publicCopy.variants) && publicCopy.variants.length > 0) {
    const variantPrivateMap: Record<string, Record<string, any>> = {};
    let hasVariantPrivate = false;
    publicCopy.variants = publicCopy.variants.map((variant: any) => {
      if (!variant || typeof variant !== 'object') return variant;
      const vClean: Record<string, any> = { ...variant };
      const vPriv: Record<string, any> = {};
      let vHas = false;
      for (const key of SENSITIVE_PRODUCT_FINANCIAL_KEYS) {
        if (vClean[key] !== undefined) {
          vPriv[key] = vClean[key];
          delete vClean[key];
          vHas = true;
        }
      }
      if (vHas) {
        const vKey = String(variant.id || variant.sku || '');
        if (vKey) {
          variantPrivateMap[vKey] = vPriv;
          hasVariantPrivate = true;
        }
      }
      return vClean;
    });
    if (hasVariantPrivate) {
      privateData.variantFinancials = variantPrivateMap;
      hasPrivate = true;
    }
  }

  return {
    publicProduct: cleanUndefined(publicCopy as Product),
    privateFinancials: hasPrivate ? cleanUndefined({ ...privateData, updatedAt: new Date().toISOString() }) : null,
  };
}

export function extractPrivateFinancialFields(data: Record<string, any> | undefined): Record<string, any> | null {
  if (!data || typeof data !== 'object') return null;
  const extracted: Record<string, any> = {};
  let hasAny = false;
  for (const key of SENSITIVE_PRODUCT_FINANCIAL_KEYS) {
    if (data[key] !== undefined && data[key] !== null && data[key] !== '') {
      if (Array.isArray(data[key]) && data[key].length === 0) continue;
      extracted[key] = data[key];
      hasAny = true;
    }
  }
  if (data.variantFinancials && typeof data.variantFinancials === 'object' && Object.keys(data.variantFinancials).length > 0) {
    extracted.variantFinancials = data.variantFinancials;
    hasAny = true;
  }
  return hasAny ? extracted : null;
}
