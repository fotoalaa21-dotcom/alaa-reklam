import { PRODUCTS_DB } from '../constants';
import { Product } from '../types';
import { toLatinDigits } from './localeFormat';

export interface BudgetRecommendationResult {
  budget: number | null;
  exactMatches: Product[];
  closestAbove: Product[];
}

/**
 * Extracts a numeric budget in TRY from Arabic / Turkish / English user text.
 * Supports: "ميزانيتي 500", "بحدود 350 ليرة", "500 TL", "bütçem 750".
 */
export function extractBudgetFromText(rawText: string): number | null {
  if (!rawText) return null;
  const normalized = toLatinDigits(rawText);

  const explicitMatch = normalized.match(
    /(?:ميزاني[ةت]ي?|بحدود|حدود|سعر|تحت|أقل من|اقل من|budget|bütçe[m]?|max|en fazla|altı)\s*[:=]?\s*(\d{2,6})/i
  );
  if (explicitMatch) {
    const val = Number(explicitMatch[1]);
    if (Number.isFinite(val) && val >= 20 && val <= 500000) return val;
  }

  const currencyMatch = normalized.match(/(\d{2,6})\s*(?:tl|try|ليرة|ليره|₺)/i);
  if (currencyMatch) {
    const val = Number(currencyMatch[1]);
    if (Number.isFinite(val) && val >= 20 && val <= 500000) return val;
  }

  return null;
}

const STOP_WORDS = new Set([
  'بدي', 'اريد', 'أريد', 'ابغى', 'ممكن', 'منتج', 'منتجات', 'سعر', 'السعر', 'ميزانية', 'ميزانيتي',
  'بحدود', 'ليرة', 'ليره', 'شي', 'حاجة', 'تناسب', 'يناسب', 'مناسب', 'اقل', 'أقل', 'من', 'في',
  'على', 'عن', 'شو', 'ليش', 'ما', 'عجبني', 'اعجبني', 'غالي', 'بديل', 'اقترح', 'اقتراح',
  'tl', 'try', 'fiyat', 'bütçe', 'ürün', 'öneri', 'istiyorum', 'için', 've', 'ile',
]);

function tokenizeQuery(text: string): string[] {
  return toLatinDigits(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

/**
 * Pure local zero-AI-quota product recommender filtered by category, keywords, and max budget.
 */
export function recommendProductsByBudget(params: {
  maxBudget?: number | null;
  sourceProductId?: string;
  queryText?: string;
  limit?: number;
  catalog?: Product[];
}): BudgetRecommendationResult {
  const {
    maxBudget = null,
    sourceProductId,
    queryText = '',
    limit = 3,
    catalog = PRODUCTS_DB,
  } = params;

  const sourceProduct = sourceProductId
    ? catalog.find((p) => p.id === sourceProductId)
    : undefined;
  const tokens = tokenizeQuery(queryText);

  const scored = catalog
    .filter((p) => p.id !== sourceProductId && typeof p.price === 'number' && p.price > 0)
    .map((p) => {
      let score = 0;
      const haystack = `${p.nameAr || ''} ${p.nameTr || ''} ${p.descAr || ''} ${p.descTr || ''} ${p.subCatName || ''}`.toLowerCase();

      if (sourceProduct && p.catId === sourceProduct.catId) {
        score += 40;
      }

      for (const tok of tokens) {
        if (haystack.includes(tok)) score += 18;
      }

      if (maxBudget && maxBudget > 0) {
        if (p.price <= maxBudget) {
          // Prefer best value close to the customer's budget without exceeding it
          const ratio = p.price / maxBudget;
          score += 30 + Math.round(ratio * 20);
        } else {
          score -= Math.min(40, Math.round(((p.price - maxBudget) / maxBudget) * 30));
        }
      }

      if (p.freeShipping) score += 4;

      return { product: p, score };
    });

  scored.sort((a, b) => b.score - a.score || a.product.price - b.product.price);

  if (maxBudget && maxBudget > 0) {
    const exactMatches = scored
      .filter((s) => s.product.price <= maxBudget)
      .slice(0, limit)
      .map((s) => s.product);

    const closestAbove = exactMatches.length < limit
      ? scored
          .filter((s) => s.product.price > maxBudget && s.product.price <= maxBudget * 1.35)
          .slice(0, limit - exactMatches.length)
          .map((s) => s.product)
      : [];

    return { budget: maxBudget, exactMatches, closestAbove };
  }

  return {
    budget: null,
    exactMatches: scored.slice(0, limit).map((s) => s.product),
    closestAbove: [],
  };
}
