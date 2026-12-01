import React from 'react';
import { Lang, Product } from '../types';
import { CATEGORIES, OFFICIAL_UMBRELLAS, PRODUCTS_DB } from '../constants';

export const slugify = (text: string): string => {
  if (!text) return '';
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w\u0621-\u064A\u00C0-\u017F-]+/g, '')
    .replace(/--+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
};

export const safeDecodeParam = (raw: string): string => {
  if (!raw) return '';
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
};

export const getPageUrl = (page: string, lang: Lang = 'ar'): string => {
  const langPrefix = `/${lang}`;
  if (!page || page === 'home') return langPrefix;
  if (page === 'cart-page') return `${langPrefix}/cart`;
  if (page === 'favorites-page') return `${langPrefix}/favorites`;
  return `${langPrefix}/${page}`;
};

export const getProductUrl = (product: Product | null | undefined, lang: Lang = 'ar'): string => {
  if (!product || !product.id) return `/${lang}/shop`;
  const nameSlug = slugify(lang === 'ar' ? product.nameAr : (product.nameTr || product.id));
  return `/${lang}/product/${nameSlug ? `${nameSlug}-${product.id}` : product.id}`;
};

export const getCategoryUrl = (
  categoryId: number | null | undefined,
  lang: Lang = 'ar',
  subFolderId?: string | null
): string => {
  const langPrefix = `/${lang}`;
  let basePath = `${langPrefix}/shop`;

  if (typeof categoryId === 'number' && categoryId < 0) {
    const umbId = Math.abs(categoryId);
    const umb = OFFICIAL_UMBRELLAS.find((u) => u.umbrellaId === umbId);
    if (umb) {
      const slug = slugify(lang === 'ar' ? umb.nameAr : umb.nameTr);
      basePath = `${langPrefix}/category/u${umb.umbrellaId}${slug ? `-${slug}` : ''}`;
    }
  } else if (typeof categoryId === 'number' && categoryId > 0) {
    const cat = CATEGORIES.find((c) => c.id === categoryId);
    if (cat) {
      const slug = slugify(lang === 'ar' ? cat.nameAr : cat.nameTr);
      basePath = `${langPrefix}/category/${cat.id}${slug ? `-${slug}` : ''}`;
    }
  }

  if (subFolderId) {
    return `${basePath}?folder=${encodeURIComponent(subFolderId)}`;
  }
  return basePath;
};

export const resolveCategoryFromUrlParam = (rawParam: string): number | null => {
  const decoded = safeDecodeParam(rawParam);
  if (!decoded) return null;

  // 1. Umbrella format: u1-..., u2-...
  const umbMatch = decoded.match(/^u(\d+)(?:-|$)/i);
  if (umbMatch) {
    const umbNum = Number(umbMatch[1]);
    const foundUmb = OFFICIAL_UMBRELLAS.find((u) => u.umbrellaId === umbNum);
    if (foundUmb) return -foundUmb.umbrellaId;
  }

  // 2. Category ID prefix format: 12-...
  const catIdMatch = decoded.match(/^(\d+)(?:-|$)/);
  if (catIdMatch) {
    const catNum = Number(catIdMatch[1]);
    const foundCat = CATEGORIES.find((c) => c.id === catNum);
    if (foundCat) return foundCat.id;
  }

  // 3. Exact slug match for Category
  const slugLower = decoded.toLowerCase();
  const catBySlug = CATEGORIES.find(
    (c) =>
      String(c.id) === decoded ||
      slugify(c.nameAr) === slugLower ||
      slugify(c.nameTr) === slugLower
  );
  if (catBySlug) return catBySlug.id;

  // 4. Exact slug match for Umbrella
  const umbBySlug = OFFICIAL_UMBRELLAS.find(
    (u) =>
      u.id.toLowerCase() === slugLower ||
      slugify(u.nameAr) === slugLower ||
      slugify(u.nameTr) === slugLower ||
      slugify(u.shortNameAr) === slugLower ||
      slugify(u.shortNameTr) === slugLower
  );
  if (umbBySlug) return -umbBySlug.umbrellaId;

  return null;
};

export const resolveProductFromUrlParam = (
  rawParam: string,
  productsList: Product[] = PRODUCTS_DB
): Product | null => {
  const decoded = safeDecodeParam(rawParam);
  if (!decoded || !Array.isArray(productsList) || productsList.length === 0) return null;

  const decodedLower = decoded.toLowerCase();

  // 1. Direct ID or SKU match or exact full slug-id match
  for (const prod of productsList) {
    if (!prod || !prod.id) continue;
    const idLower = String(prod.id).toLowerCase();
    const skuLower = prod.sku ? String(prod.sku).toLowerCase() : '';
    if (decodedLower === idLower || (skuLower && decodedLower === skuLower)) {
      return prod;
    }
    const arSlug = `${slugify(prod.nameAr)}-${idLower}`;
    const trSlug = `${slugify(prod.nameTr || prod.id)}-${idLower}`;
    if (decodedLower === arSlug || decodedLower === trSlug) {
      return prod;
    }
  }

  // 2. Suffix match for hyphenated product IDs (e.g. -CAN1-SERIES, -KHT-SILVER, -MAK-1014-SERIES)
  // Pick the product with the longest matching ID suffix so specific IDs always win
  let bestMatch: Product | null = null;
  let bestMatchLen = 0;

  for (const prod of productsList) {
    if (!prod || !prod.id) continue;
    const idLower = String(prod.id).toLowerCase();
    if (decodedLower.endsWith(`-${idLower}`) && idLower.length > bestMatchLen) {
      bestMatch = prod;
      bestMatchLen = idLower.length;
    }
    if (prod.sku) {
      const skuLower = String(prod.sku).toLowerCase();
      if (decodedLower.endsWith(`-${skuLower}`) && skuLower.length > bestMatchLen) {
        bestMatch = prod;
        bestMatchLen = skuLower.length;
      }
    }
  }
  if (bestMatch) return bestMatch;

  // 3. Name slug match
  const byNameSlug = productsList.find(
    (prod) =>
      slugify(prod.nameAr) === decodedLower ||
      slugify(prod.nameTr) === decodedLower
  );
  if (byNameSlug) return byNameSlug;

  return null;
};

export const isModifiedClick = (e: React.MouseEvent): boolean => {
  return Boolean(
    e.metaKey ||
    e.ctrlKey ||
    e.shiftKey ||
    e.altKey ||
    (typeof e.button === 'number' && e.button !== 0)
  );
};
