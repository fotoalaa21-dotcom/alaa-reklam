import { CATEGORIES, OFFICIAL_UMBRELLAS } from '../constants';
import { Category } from '../types';

export interface CategoryOverrideEntry {
  nameAr?: string;
  nameTr?: string;
  nameEn?: string;
  icon?: string;
  umbrellaId?: number;
  aliases?: string[];
}

export const CATEGORY_OVERRIDES_LOCAL_KEY = 'alaa_custom_categories_v7_map';
export const CUSTOM_CATEGORIES_LOCAL_KEY = 'alaa_custom_categories_v7_list';

export function normalizeCategoryAliasKey(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const runtimeAliasToCatId = new Map<string, number>();

export function lookupDynamicCategoryAlias(text: string): number | null {
  const key = normalizeCategoryAliasKey(text);
  if (!key) return null;
  const direct = runtimeAliasToCatId.get(key);
  if (direct) return direct;
  return null;
}

export function loadLocalCategoryOverrides(): Record<number, CategoryOverrideEntry> {
  try {
    const raw = localStorage.getItem(CATEGORY_OVERRIDES_LOCAL_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function loadLocalCustomCategories(): Category[] {
  try {
    const raw = localStorage.getItem(CUSTOM_CATEGORIES_LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function allocateNextCustomCategoryId(existingCustom: Category[] = []): number {
  const allIds = [
    ...CATEGORIES.map((c) => Number(c.id) || 0),
    ...existingCustom.map((c) => Number(c.id) || 0),
  ];
  const maxId = allIds.length > 0 ? Math.max(...allIds) : 99;
  return Math.max(100, maxId + 1);
}

const LEGACY_VERBOSE_CATEGORY_NAMES: Record<string, number> = {
  'لواصق البلور والفينيل والـ bas-kes': 3,
  'طباعة الألواح الصلبة ديكوتا وبليكسي وكومبوزيت وماغنيت': 4,
  'البوسترات الطرقية وورق الجدران والكانفاس': 7,
  'أعلام السواري والسنونو والزينة وطباعة الأقمشة': 31,
  'ستاندات الرول أب والإكس بنر والمسرح': 6,
  'طاولات الترويج وستاندات المنيو والبروشور': 32,
  'ستاندات الرصيف والدوبا وإطارات البوستر': 33,
  'المجسمات الإعلانية والبالونات الهوائية': 34,
  'البروشورات والإعلانات الورقية والكتالوجات': 12,
  'دفاتر الفواتير المكرنبنة': 39,
  'أكياس وحقائب الكرتون': 41,
  'أكياس الكرتون والقماش': 41,
  'علب المنتجات وصناديق الشحن والوجبات والأحذية': 14,
  'العلب وصناديق التغليف والشحن': 14,
  'مستلزمات تغليف وأكياس المتجر والقهوة': 42,
  'أكياس المتاجر وتغليف القهوة': 42,
  'حلول ومستلزمات المطاعم من أكواب وسكر ومفارش ومناديل معطرة': 15,
  'حلول ومستلزمات المطاعم والكافيهات': 15,
  'خدمات التصوير والإنتاج المرئي ومعداته': 24,
  'التصوير والإنتاج المرئي': 24,
  'خدمات التركيب والصيانة': 26,
};

const LEGACY_VERBOSE_NORMALIZED_SET = new Set(
  Object.keys(LEGACY_VERBOSE_CATEGORY_NAMES).map((k) => normalizeCategoryAliasKey(k))
);

/**
 * Applies both overrides for static categories AND brand-new custom categories into the live
 * runtime CATEGORIES and OFFICIAL_UMBRELLAS arrays, then broadcasts 'alaa-categories-updated'.
 */
export function applyDynamicCategoriesToRuntime(
  overridesMap: Record<number, CategoryOverrideEntry> = {},
  customCategories: Category[] = []
): void {
  runtimeAliasToCatId.clear();

  for (const [legacyName, cId] of Object.entries(LEGACY_VERBOSE_CATEGORY_NAMES)) {
    const norm = normalizeCategoryAliasKey(legacyName);
    if (norm) runtimeAliasToCatId.set(norm, cId);
  }

  // 1. Apply name/icon/umbrella overrides and learned aliases to existing categories
  if (overridesMap && typeof overridesMap === 'object') {
    Object.keys(overridesMap).forEach((idStr) => {
      const catId = Number(idStr);
      const override = overridesMap[catId];
      if (!catId || !override) return;

      if (Array.isArray(override.aliases)) {
        for (const alias of override.aliases) {
          const norm = normalizeCategoryAliasKey(alias);
          if (norm) runtimeAliasToCatId.set(norm, catId);
        }
      }

      const target = CATEGORIES.find((c) => c.id === catId);
      if (target) {
        if (
          override.nameAr &&
          !LEGACY_VERBOSE_NORMALIZED_SET.has(normalizeCategoryAliasKey(override.nameAr))
        ) {
          target.nameAr = override.nameAr;
        }
        if (override.nameTr) target.nameTr = override.nameTr;
        if (override.nameEn) target.nameEn = override.nameEn;
        if (override.icon) target.icon = override.icon;
        // Prevent stale pre-8-umbrella overrides from pulling Cat 24 (Photography -> Umbrella 8)
        // or Cat 26 (Field Installation -> Umbrella 1) back into Umbrella 7
        const isStaleUmbrella7Override =
          override.umbrellaId === 7 && (catId === 24 || catId === 26);
        if (override.umbrellaId && !isStaleUmbrella7Override && override.umbrellaId !== target.umbrellaId) {
          const oldUmb = OFFICIAL_UMBRELLAS.find((u) => u.umbrellaId === target.umbrellaId);
          if (oldUmb) {
            oldUmb.catIds = oldUmb.catIds.filter((id) => id !== catId);
          }
          const newUmb = OFFICIAL_UMBRELLAS.find((u) => u.umbrellaId === override.umbrellaId);
          if (newUmb) {
            target.umbrellaId = newUmb.umbrellaId;
            target.umbrellaNameAr = newUmb.nameAr;
            target.umbrellaNameTr = newUmb.nameTr;
            if (!newUmb.catIds.includes(catId)) {
              newUmb.catIds.push(catId);
            }
          }
        }
      }
    });
  }

  // 2. Append / update custom categories added by Smart Advisor or Admin
  if (Array.isArray(customCategories) && customCategories.length > 0) {
    for (const rawCat of customCategories) {
      const catId = Number(rawCat?.id);
      if (!catId || !rawCat?.nameAr) continue;

      const umbId = Number(rawCat.umbrellaId) || 3;
      const umb =
        OFFICIAL_UMBRELLAS.find((u) => u.umbrellaId === umbId) ||
        OFFICIAL_UMBRELLAS[2] ||
        OFFICIAL_UMBRELLAS[0];

      const normalized: Category = {
        id: catId,
        umbrellaId: umb.umbrellaId,
        umbrellaNameAr: rawCat.umbrellaNameAr || umb.nameAr,
        umbrellaNameTr: rawCat.umbrellaNameTr || umb.nameTr,
        nameAr: String(rawCat.nameAr).trim(),
        nameTr: String(rawCat.nameTr || rawCat.nameAr).trim(),
        nameEn: String(rawCat.nameEn || rawCat.nameTr || rawCat.nameAr).trim(),
        icon: String(rawCat.icon || 'fa-folder-open').trim(),
      };

      const existingIdx = CATEGORIES.findIndex((c) => c.id === catId);
      if (existingIdx >= 0) {
        CATEGORIES[existingIdx] = { ...CATEGORIES[existingIdx], ...normalized };
      } else {
        CATEGORIES.push(normalized);
      }

      // Register custom category name as a direct lookup key too
      const normCustomAr = normalizeCategoryAliasKey(normalized.nameAr);
      if (normCustomAr) runtimeAliasToCatId.set(normCustomAr, catId);

      // Ensure category is registered in its Umbrella's catIds list
      for (const u of OFFICIAL_UMBRELLAS) {
        if (u.umbrellaId === umb.umbrellaId) {
          if (!u.catIds.includes(catId)) {
            u.catIds.push(catId);
          }
        } else if (u.catIds.includes(catId)) {
          u.catIds = u.catIds.filter((id) => id !== catId);
        }
      }
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('alaa-categories-updated'));
  }
}

// Hydrate any locally cached custom categories immediately on module load
if (typeof window !== 'undefined') {
  applyDynamicCategoriesToRuntime(loadLocalCategoryOverrides(), loadLocalCustomCategories());
}
