import { CATEGORIES, OFFICIAL_UMBRELLAS } from '../constants';
import { Category } from '../types';

export interface FolderOverrideEntry {
  titleAr?: string;
  titleTr?: string;
  subtitleAr?: string;
  subtitleTr?: string;
  /** '__DIRECT_CATEGORY__' dissolves folder into parent category, or another folderId/titleAr to merge into */
  mergedIntoFolderId?: string;
  mergedIntoTitleAr?: string;
  mergedIntoCatId?: number;
  hidden?: boolean;
}

export interface CategoryOverrideEntry {
  nameAr?: string;
  nameTr?: string;
  nameEn?: string;
  icon?: string;
  umbrellaId?: number;
  aliases?: string[];
  /** If set, this category was merged into another category and is hidden from active tree */
  mergedIntoCatId?: number;
  /** Per-folder renames and merges synced across Admin & Storefront */
  folderOverrides?: Record<string, FolderOverrideEntry>;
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

// Immutable baseline snapshots taken once at module load so merges/renames apply idempotently
const BASE_STATIC_CATEGORIES: Category[] = CATEGORIES.map((c) => ({ ...c }));
const BASE_UMBRELLA_CAT_IDS: Map<number, number[]> = new Map(
  OFFICIAL_UMBRELLAS.map((u) => [u.umbrellaId, [...u.catIds]])
);

const runtimeAliasToCatId = new Map<string, number>();
const runtimeMergedCategoryRedirect = new Map<number, number>();
const runtimeFolderOverridesByCat = new Map<number, Record<string, FolderOverrideEntry>>();

export function lookupDynamicCategoryAlias(text: string): number | null {
  const key = normalizeCategoryAliasKey(text);
  if (!key) return null;
  const direct = runtimeAliasToCatId.get(key);
  if (direct) return resolveMergedCategoryId(direct);
  return null;
}

export function resolveMergedCategoryId(catId: number): number {
  let curr = Number(catId) || 0;
  const visited = new Set<number>();
  while (curr > 0 && runtimeMergedCategoryRedirect.has(curr) && !visited.has(curr)) {
    visited.add(curr);
    curr = runtimeMergedCategoryRedirect.get(curr)!;
  }
  return curr;
}

export function getRuntimeFolderOverrides(catId: number): Record<string, FolderOverrideEntry> {
  return runtimeFolderOverridesByCat.get(Number(catId)) || {};
}

export function getAllRuntimeFolderOverrides(): Record<number, Record<string, FolderOverrideEntry>> {
  const out: Record<number, Record<string, FolderOverrideEntry>> = {};
  runtimeFolderOverridesByCat.forEach((val, key) => {
    out[key] = val;
  });
  return out;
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
    ...BASE_STATIC_CATEGORIES.map((c) => Number(c.id) || 0),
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
  'خدمات التركيب والصيانة الميدانية': 26,
};

const LEGACY_VERBOSE_NORMALIZED_SET = new Set(
  Object.keys(LEGACY_VERBOSE_CATEGORY_NAMES).map((k) => normalizeCategoryAliasKey(k))
);

/**
 * Applies category overrides, folder overrides, category merges, and custom categories
 * into the live runtime CATEGORIES and OFFICIAL_UMBRELLAS arrays, then broadcasts 'alaa-categories-updated'.
 */
export function applyDynamicCategoriesToRuntime(
  overridesMap: Record<number, CategoryOverrideEntry> = {},
  customCategories: Category[] = []
): void {
  runtimeAliasToCatId.clear();
  runtimeMergedCategoryRedirect.clear();
  runtimeFolderOverridesByCat.clear();

  // Reset live arrays cleanly from immutable baseline snapshots
  CATEGORIES.length = 0;
  for (const baseCat of BASE_STATIC_CATEGORIES) {
    CATEGORIES.push({ ...baseCat });
  }
  for (const u of OFFICIAL_UMBRELLAS) {
    const baseIds = BASE_UMBRELLA_CAT_IDS.get(u.umbrellaId) || [];
    u.catIds = [...baseIds];
  }

  // First pass: register merged category redirects & folder overrides
  if (overridesMap && typeof overridesMap === 'object') {
    Object.keys(overridesMap).forEach((idStr) => {
      const catId = Number(idStr);
      const override = overridesMap[catId];
      if (!catId || !override) return;

      if (override.mergedIntoCatId && Number(override.mergedIntoCatId) !== catId) {
        runtimeMergedCategoryRedirect.set(catId, Number(override.mergedIntoCatId));
      }
      if (override.folderOverrides && typeof override.folderOverrides === 'object') {
        runtimeFolderOverridesByCat.set(catId, { ...override.folderOverrides });
      }
    });
  }

  for (const [legacyName, cId] of Object.entries(LEGACY_VERBOSE_CATEGORY_NAMES)) {
    const norm = normalizeCategoryAliasKey(legacyName);
    if (norm) runtimeAliasToCatId.set(norm, resolveMergedCategoryId(cId));
  }

  // 1. Apply name/icon/umbrella overrides and learned aliases to existing categories
  if (overridesMap && typeof overridesMap === 'object') {
    Object.keys(overridesMap).forEach((idStr) => {
      const catId = Number(idStr);
      const override = overridesMap[catId];
      if (!catId || !override) return;

      const resolvedTargetId = resolveMergedCategoryId(catId);

      if (Array.isArray(override.aliases)) {
        for (const alias of override.aliases) {
          const norm = normalizeCategoryAliasKey(alias);
          if (norm) runtimeAliasToCatId.set(norm, resolvedTargetId);
        }
      }

      const target = CATEGORIES.find((c) => c.id === catId);
      if (target) {
        // If this category was merged into another category, register its names as aliases of the target
        if (resolvedTargetId !== catId) {
          const normOrigAr = normalizeCategoryAliasKey(target.nameAr);
          const normOrigTr = normalizeCategoryAliasKey(target.nameTr);
          if (normOrigAr) runtimeAliasToCatId.set(normOrigAr, resolvedTargetId);
          if (normOrigTr) runtimeAliasToCatId.set(normOrigTr, resolvedTargetId);
          if (override.nameAr) {
            const normOvr = normalizeCategoryAliasKey(override.nameAr);
            if (normOvr) runtimeAliasToCatId.set(normOvr, resolvedTargetId);
          }
          return;
        }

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
        // or Cat 26 (Field Installation -> Umbrella 1) back into Umbrella 7,
        // and prevent stale Umbrella 5 overrides from pulling Cat 45 (Ramadan -> Umbrella 6)
        const isStaleUmbrellaOverride =
          (override.umbrellaId === 7 && (catId === 24 || catId === 26)) ||
          (override.umbrellaId === 5 && catId === 45);
        if (override.umbrellaId && !isStaleUmbrellaOverride && override.umbrellaId !== target.umbrellaId) {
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

  // 2. Append / update custom categories added by Smart Advisor or Admin (skipping merged ones)
  if (Array.isArray(customCategories) && customCategories.length > 0) {
    for (const rawCat of customCategories) {
      const catId = Number(rawCat?.id);
      if (!catId || !rawCat?.nameAr) continue;

      const resolvedTargetId = resolveMergedCategoryId(catId);
      if (resolvedTargetId !== catId) {
        const normCustomAr = normalizeCategoryAliasKey(rawCat.nameAr);
        if (normCustomAr) runtimeAliasToCatId.set(normCustomAr, resolvedTargetId);
        continue;
      }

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

  // 3. Remove any merged categories from active CATEGORIES & OFFICIAL_UMBRELLAS so storefront & admin stay clean
  if (runtimeMergedCategoryRedirect.size > 0) {
    for (let i = CATEGORIES.length - 1; i >= 0; i--) {
      if (runtimeMergedCategoryRedirect.has(CATEGORIES[i].id)) {
        CATEGORIES.splice(i, 1);
      }
    }
    for (const u of OFFICIAL_UMBRELLAS) {
      u.catIds = u.catIds.filter((id) => !runtimeMergedCategoryRedirect.has(id));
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
