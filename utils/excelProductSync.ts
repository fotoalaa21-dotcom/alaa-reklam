import * as XLSX from 'xlsx';
import { downloadFile } from './downloadHelper';
import { authFetch } from './authFetch';
import { Product, Variant, Category, Order, User } from '../types';
import { CATEGORIES, PRODUCTS_DB } from '../constants';
import {
  saveProductsBatchToFirestore,
  saveProductToFirestore,
  isFirestoreQuotaExhaustedNow,
  pushCatalogSnapshotToServer
} from '../firebaseService';
import { saveProductsToIdb } from './productsIdbCache';
import {
  deleteProductFromFirestore,
  deleteCategoryProductsFromFirestore
} from '../adminFirebaseService';
import { lookupDynamicCategoryAlias } from './categoryTreeSync';
import { getProductSubFolderTitleAr } from './productFolderGrouping';

export const DEFAULT_GOOGLE_SHEET_ID = '';
export const DEFAULT_GOOGLE_SHEET_URL = '';

import {
  normalizeCategoryCompareText,
  extractCategoryTokens,
  splitTopLevelCategorySegments,
  splitEffectiveCategoryPath,
  inferCategoryIdFromSubCat,
  inferAutoRoutedUmbrellaCategory,
  getProductExtraCategoryIds,
  getProductAllCategoryIds,
} from './productCategoryUtils';
import { getCanonicalProductDevNote } from './productDevNotesEngine';
import {
  sanitizeDemoUrl,
  getSubscriptionDurationDays,
  isFreeTrialVariant,
} from './digitalSubscription';

export {
  normalizeCategoryCompareText,
  extractCategoryTokens,
  splitTopLevelCategorySegments,
  splitEffectiveCategoryPath,
  inferCategoryIdFromSubCat,
  inferAutoRoutedUmbrellaCategory,
  getProductExtraCategoryIds,
  getProductAllCategoryIds,
};

const isLegacyDemoOrBrokenImage = (url?: string | null): boolean => {
  if (!url || typeof url !== 'string') return false;
  const lower = url.toLowerCase().trim();
  if (!lower) return false;
  return lower.includes('images.unsplash.com') || lower.startsWith('/images/products/');
};

export interface CatalogHygieneStats {
  doorHangersMoved: number;
  postersMoved: number;
  fakeImagesCleared: number;
  parentPricesAligned: number;
  multiCatLinked: number;
  dirtyBadgesCleaned: number;
}

/**
 * Enriches a product's `subCatName` (`القسم الفرعي` in the Excel Catalog) with its canonical
 * official category + nested sub-folder tree path ("مجلد بقلب مجلد", e.g.
 * `مكعبات ودفاتر الملاحظات > دفاتر الشركات الفاخرة بغلاف كبس أمريكي (بدون سلك)`)
 * while preserving any valid comma-separated secondary category paths and stripping any
 * corrupted orphan fragments.
 */
export const resolveEnrichedSubCatTreePath = (p: Product): string => {
  const raw = String(p.subCatName || '').trim();
  const folderTitleAr = getProductSubFolderTitleAr(p);
  const primaryCatId = Number(p.catId);
  const catNameAr = CATEGORIES.find((c) => c.id === primaryCatId)?.nameAr || '';
  const segments = splitTopLevelCategorySegments(raw);

  if (!folderTitleAr) {
    if (raw.includes('كروت العمل الذكية التفاعلية (NFC)')) {
      return catNameAr || 'بطاقات العمل والكروت';
    }
    const isUnifiedDirectCat = [1, 2, 5, 6, 8, 11, 12, 13, 23, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 38].includes(primaryCatId);
    const cleanPrimary = (isUnifiedDirectCat && catNameAr)
      ? catNameAr
      : (segments[0] || raw || catNameAr);
    const validSecondary = segments.slice(1).filter((seg) => {
      const cid = inferCategoryIdFromSubCat(seg);
      return Boolean(cid && cid > 0 && cid !== primaryCatId);
    });
    return validSecondary.length > 0 ? [cleanPrimary, ...validSecondary].join(' ، ') : cleanPrimary;
  }

  const primarySeg = segments[0] || catNameAr;
  const primaryParts = primarySeg.split('>').map((s) => s.trim()).filter(Boolean);
  const baseCatPart = catNameAr || primaryParts[0] || primarySeg;
  const enrichedPrimary = `${baseCatPart} > ${folderTitleAr}`;

  const validSecondary: string[] = [];
  const seenSecondary = new Set<string>();
  for (const seg of segments.slice(1)) {
    const cid = inferCategoryIdFromSubCat(seg);
    if (cid && cid > 0 && cid !== primaryCatId && !seenSecondary.has(seg)) {
      seenSecondary.add(seg);
      validSecondary.push(seg);
    }
  }

  if (validSecondary.length > 0) {
    return [enrichedPrimary, ...validSecondary].join(' ، ');
  }
  return enrichedPrimary;
};

export const buildCatalogHygienePatch = (
  products: Product[]
): { changedProducts: Product[]; nextAllProducts: Product[]; stats: CatalogHygieneStats } => {
  const stats: CatalogHygieneStats = {
    doorHangersMoved: 0,
    postersMoved: 0,
    fakeImagesCleared: 0,
    parentPricesAligned: 0,
    multiCatLinked: 0,
    dirtyBadgesCleaned: 0,
  };
  const changedProducts: Product[] = [];
  const nextAllProducts: Product[] = [];

  for (const p of products) {
    let changed = false;
    const next: Product = { ...p };
    const subLower = String(next.subCatName || '').toLowerCase();
    const skuUpper = String(next.sku || next.id || '').trim().toUpperCase();

    // 1. Move door hanger cards to Category #35 (كروت تعليق الأبواب)
    if (
      (subLower.includes('كروت تعليق الأبواب') || subLower.includes('تعليق الأبواب')) &&
      Number(next.catId) !== 35
    ) {
      next.catId = 35;
      stats.doorHangersMoved++;
      changed = true;
    }

    // 2. Ensure large paper stickers (EA3, EA4, EA5, ETL, ETM) stay in Category #11 (الملصقات والستيكرات الورقية)
    const isLargePaperStickerCat11 =
      skuUpper === 'EA3' ||
      skuUpper === 'EA4' ||
      skuUpper === 'EA5' ||
      skuUpper === 'ETL' ||
      skuUpper === 'ETM' ||
      subLower.includes('ستيكرات وبوسترات الكراتين');
    if (isLargePaperStickerCat11 && Number(next.catId) !== 11) {
      next.catId = 11;
      changed = true;
    }

    // 2b. Ensure Umbrella 3 wall posters (AF1 / AF6, AF4 / AF26, AF47) are in Category #12 (البروشورات والمنيو والكتالوجات)
    const isWallPosterForUmb3 =
      skuUpper === 'AF1 / AF6' ||
      skuUpper === 'AF4 / AF26' ||
      skuUpper === 'AF47' ||
      subLower.includes('بوسترات الواجهات والحائط الإعلانية') ||
      (subLower.includes('بوسترات الحائط') && subLower.includes('البروشورات والمنشورات الدعائية'));
    if (isWallPosterForUmb3 && Number(next.catId) !== 12) {
      next.catId = 12;
      stats.postersMoved++;
      changed = true;
    }

    // 3. Clear legacy Unsplash & non-existent local /images/products/ paths
    let imgClearedOnThisProd = false;
    if (isLegacyDemoOrBrokenImage(next.image)) {
      next.image = '';
      imgClearedOnThisProd = true;
      changed = true;
    }
    if (Array.isArray(next.images) && next.images.some((u) => isLegacyDemoOrBrokenImage(u))) {
      next.images = next.images.filter((u) => !isLegacyDemoOrBrokenImage(u));
      imgClearedOnThisProd = true;
      changed = true;
    }
    if (Array.isArray(next.variants) && next.variants.some((v) => isLegacyDemoOrBrokenImage(v.image))) {
      next.variants = next.variants.map((v) =>
        isLegacyDemoOrBrokenImage(v.image) ? { ...v, image: '' } : v
      );
      imgClearedOnThisProd = true;
      changed = true;
    }
    if (imgClearedOnThisProd) {
      stats.fakeImagesCleared++;
    }

    // 4. Align parent *-SERIES price with its minimum positive variant price if unset or mismatched
    if (Array.isArray(next.variants) && next.variants.length > 0) {
      const positivePrices = next.variants
        .map((v) => Number(v.price))
        .filter((n) => Number.isFinite(n) && n > 0);
      if (positivePrices.length > 0) {
        const minVariantPrice = Math.min(...positivePrices);
        if (!positivePrices.includes(Number(next.price))) {
          next.price = minVariantPrice;
          stats.parentPricesAligned++;
          changed = true;
        }
      }
    }

    // 5. Sync sub-folder tree hierarchy ("مجلد بقلب مجلد") into subCatName first so extraCatIds and category audit see the canonical path
    const enrichedSubCat = resolveEnrichedSubCatTreePath(next);
    if (enrichedSubCat && enrichedSubCat !== (next.subCatName || '')) {
      next.subCatName = enrichedSubCat;
      changed = true;
    }

    // 6. Persist extraCatIds for dual-category comma-separated products
    const computedExtras = getProductExtraCategoryIds({
      catId: next.catId,
      subCatName: next.subCatName,
      extraCatIds: undefined,
    });
    const prevExtras = Array.isArray(next.extraCatIds) ? next.extraCatIds : [];
    const extrasChanged =
      computedExtras.length !== prevExtras.length ||
      computedExtras.some((id, idx) => prevExtras[idx] !== id);
    if (extrasChanged) {
      if (computedExtras.length > 0) {
        next.extraCatIds = computedExtras;
        stats.multiCatLinked++;
      } else {
        delete next.extraCatIds;
      }
      changed = true;
    }

    // 7. Strip stray category-folder banner lines (e.g. "\n📁 ...") accidentally pasted into marketingBadges
    if (typeof next.marketingBadges === 'string' && (next.marketingBadges.includes('📁') || next.marketingBadges.includes('\n'))) {
      const cleanedBadge = next.marketingBadges
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.startsWith('📁') && !line.startsWith('⚠️'))
        .join(' | ')
        .trim();
      if (cleanedBadge !== next.marketingBadges) {
        next.marketingBadges = cleanedBadge;
        stats.dirtyBadgesCleaned++;
        changed = true;
      }
    }

    // 8. Sync canonical Excel programming instructions (`ملاحظة البرمجة في المتجر` / devNotes)
    const canonicalDevNote = getCanonicalProductDevNote(next);
    if (canonicalDevNote && canonicalDevNote !== (next.devNotes || '')) {
      next.devNotes = canonicalDevNote;
      changed = true;
    }

    if (changed) {
      changedProducts.push(next);
    }
    nextAllProducts.push(next);
  }

  return { changedProducts, nextAllProducts, stats };
};

export interface UploadedCategorySectionAudit {
  sectionName: string;
  subPaths: string[];
  rowsCount: number;
  mainProductsCount: number;
  assignedCatId: number;
  assignedCatNameAr: string;
  assignedCatNameTr: string;
  status: 'exact' | 'mapped_alias' | 'missing_from_tree';
  reasonAr: string;
  reasonTr: string;
}

export interface UploadedCategoriesTreeAudit {
  totalSections: number;
  missingSections: UploadedCategorySectionAudit[];
  aliasSections: UploadedCategorySectionAudit[];
  matchedSections: UploadedCategorySectionAudit[];
  allSections: UploadedCategorySectionAudit[];
}

/**
 * Inspects all sections declared in an uploaded Excel/CSV file against the store's CATEGORIES tree.
 * Automatically unwraps Umbrella and broad container-group prefixes (like "الأعلام والرايات > ..." and
 * "ستاندات العرض والمعارض > ...") so every real sub-category is audited accurately without false alarms.
 */
export const analyzeUploadedCategoriesTree = (
  rows: Array<{ subCatName?: string; catId?: number; productType?: string; parentSku?: string; nameAr?: string }>
): UploadedCategoriesTreeAudit => {
  const sectionBuckets = new Map<
    string,
    {
      sectionName: string;
      subPaths: Set<string>;
      rowsCount: number;
      mainProductsCount: number;
      catIdCounts: Map<number, number>;
    }
  >();

  for (const row of rows || []) {
    const rawSub = (row.subCatName || '').trim();
    if (!rawSub) continue;

    const { sectionName, childPath } = splitEffectiveCategoryPath(rawSub);
    const bucketKey = normalizeCategoryCompareText(sectionName) || sectionName;
    let bucket = sectionBuckets.get(bucketKey);
    if (!bucket) {
      bucket = {
        sectionName,
        subPaths: new Set<string>(),
        rowsCount: 0,
        mainProductsCount: 0,
        catIdCounts: new Map<number, number>(),
      };
      sectionBuckets.set(bucketKey, bucket);
    }

    bucket.rowsCount += 1;
    const isVariant =
      row.productType === 'variant' ||
      row.productType === 'متغير' ||
      Boolean(row.parentSku && row.parentSku.trim() !== '' && row.parentSku.trim() !== '-') ||
      Boolean(row.nameAr && (row.nameAr.trim().startsWith('⬅️') || row.nameAr.trim().startsWith('⬅')));
    if (!isVariant) bucket.mainProductsCount += 1;

    if (childPath) bucket.subPaths.add(childPath);

    const rowCatId = inferCategoryIdFromSubCat(rawSub) || Number(row.catId) || 1;
    bucket.catIdCounts.set(rowCatId, (bucket.catIdCounts.get(rowCatId) || 0) + 1);
  }

  const allSections: UploadedCategorySectionAudit[] = [];

  for (const bucket of sectionBuckets.values()) {
    let bestCatId = 1;
    let bestCount = -1;
    for (const [cid, cnt] of bucket.catIdCounts.entries()) {
      if (cnt > bestCount) {
        bestCount = cnt;
        bestCatId = cid;
      }
    }

    const inferredDirect = inferCategoryIdFromSubCat(bucket.sectionName);
    const effectiveCatId = inferredDirect || bestCatId;
    const storeCat = CATEGORIES.find((c) => c.id === effectiveCatId);
    const assignedCatNameAr = storeCat?.nameAr || `قسم #${effectiveCatId}`;
    const assignedCatNameTr = storeCat?.nameTr || `Kategori #${effectiveCatId}`;

    const normSec = normalizeCategoryCompareText(bucket.sectionName);
    const secTokens = extractCategoryTokens(bucket.sectionName);
    const secLower = bucket.sectionName.toLowerCase();

    let status: 'exact' | 'mapped_alias' | 'missing_from_tree' = 'missing_from_tree';
    let reasonAr = 'قسم غير موجود كقسم مستقل في شجرة المتجر الحالية (وُجّه مؤقتاً لأقرب قسم)';
    let reasonTr = 'Mağaza ağacında bağımsız kategori olarak bulunamadı (geçici olarak en yakın kategoriye atandı)';

    if (!inferredDirect) {
      status = 'missing_from_tree';
      reasonAr = 'قسم جديد بالكامل — غير موجود في شجرة المتجر حالياً ويحتاج لإضافة';
      reasonTr = 'Tamamen yeni bölüm — mağaza kategorilerinde bulunmuyor';
    } else if (storeCat) {
      const normCatAr = normalizeCategoryCompareText(storeCat.nameAr);
      const normCatTr = normalizeCategoryCompareText(storeCat.nameTr);
      const catTokensAr = extractCategoryTokens(storeCat.nameAr);
      const catTokensTr = extractCategoryTokens(storeCat.nameTr);
      const catTokenSet = new Set([...catTokensAr, ...catTokensTr]);

      const overlapCount = secTokens.filter((t) => catTokenSet.has(t)).length;
      const overlapRatio = secTokens.length > 0 ? overlapCount / secTokens.length : 0;
      const catOverlapRatio = catTokensAr.length > 0 ? overlapCount / catTokensAr.length : 0;

      const dynamicAliasMatchedId = lookupDynamicCategoryAlias(bucket.sectionName);
      const isDirectStringMatch =
        normSec === normCatAr ||
        normSec === normCatTr ||
        (normSec.length >= 6 && (normCatAr.includes(normSec) || normCatTr.includes(normSec))) ||
        (normCatAr.length >= 6 && normSec.includes(normCatAr));

      if (isDirectStringMatch || overlapRatio >= 0.6 || (overlapCount >= 2 && catOverlapRatio >= 0.65)) {
        status = 'exact';
        reasonAr = 'مطابق لقسم موجود في شجرة المتجر';
        reasonTr = 'Mağaza kategorisiyle doğrudan eşleşti';
      } else if (
        inferredDirect === effectiveCatId ||
        dynamicAliasMatchedId === effectiveCatId
      ) {
        status = 'mapped_alias';
        reasonAr = `مربوط تلقائياً بالقسم المعتمد «${assignedCatNameAr}»`;
        reasonTr = `«${assignedCatNameTr}» kategorisiyle eşleştirildi`;
      } else {
        status = 'missing_from_tree';
        reasonAr = `لا يوجد له قسم مستقل بنفس الاسم في الشجرة (موجّه مؤقتاً إلى «${assignedCatNameAr}»)`;
        reasonTr = `Ağaçta ayrı bir kategori yok (geçici olarak «${assignedCatNameTr}» altına yönlendirildi)`;
      }
    }

    allSections.push({
      sectionName: bucket.sectionName,
      subPaths: Array.from(bucket.subPaths),
      rowsCount: bucket.rowsCount,
      mainProductsCount: bucket.mainProductsCount,
      assignedCatId: effectiveCatId,
      assignedCatNameAr,
      assignedCatNameTr,
      status,
      reasonAr,
      reasonTr,
    });
  }

  return {
    totalSections: allSections.length,
    missingSections: allSections.filter((s) => s.status === 'missing_from_tree'),
    aliasSections: allSections.filter((s) => s.status === 'mapped_alias'),
    matchedSections: allSections.filter((s) => s.status === 'exact'),
    allSections,
  };
};

export interface ProductExcelRow {
  rowNumber?: number;
  subCatName?: string;
  nameAr: string;
  nameTr: string;
  sku: string;
  parentSku?: string;
  productType?: 'single' | 'parent' | 'variant' | 'منتج' | 'أب' | 'متغير';
  ebat?: string;
  unitNote?: string;
  material?: string;
  price: number;
  rawPriceStr?: string;
  supplier1Name?: string;
  supplier1CostTRY?: number;
  supplier2Name?: string;
  supplier2CostTRY?: number;
  supplier3Name?: string;
  supplier3CostTRY?: number;
  supplierToramanCostTRY?: number; // Cost Toraman
  supplierTurmatsanCostTRY?: number; // Cost Turmatsan
  supplierSentezCostTRY?: number; // Cost Sentez
  supplierVinilturkCostTRY?: number; // Cost Vinilturk TRY
  supplierVinilturkCostUSD?: number; // Cost Vinilturk USD
  supplierPrestijCostTRY?: number; // Cost Prestij TRY
  supplierPrestijCostUSD?: number; // Cost Prestij USD
  supplierTeknobaskiCostTRY?: number; // Cost Teknobaski TRY
  supplierTeknobaskiCostUSD?: number; // Cost Teknobaski USD
  supplierRifCostTRY?: number; // Cost rif (₺)
  supplierRifCostUSD?: number; // Cost rif ($)
  customSuppliers?: { id?: string; name: string; costTRY?: number; costUSD?: number }[];
  costPriceTRY?: number;
  costPriceUSD?: number;
  prepTime?: string;
  productionDuration?: string;
  specifications?: string; // المواصفات الفنية الخاصة بالمنتج
  fileInstructions?: string; // تعليمات وتجهيز الملفات
  shippingInfo?: string; // معلومات الإنتاج والشحن
  pricingMode?: 'unit' | 'area';
  weightKg?: string;
  descAr?: string;
  descTr?: string;
  seoTitle?: string;
  seoMetaDesc?: string;
  keywords?: string;
  image?: string;
  supplier?: string;
  internalNotes?: string;
  printType?: string;
  expandedDescAr?: string;
  expandedDescTr?: string;
  devNotes?: string;
  marketingBadges?: string;
  catId?: number;
  stock?: number;
  freeShipping?: boolean;
  hasCoupon?: boolean;
  isAdvantageous?: boolean;
  hasDesignTemplate?: boolean; // 📄 تفعيل تحميل قالب التصميم (PDF / AI / PSD)
  designTemplateUrl?: string; // رابط قالب التصميم
  demo_url?: string; // رابط المعاينة الحية (Canlı Demo)
  missingLeadingColumns?: number;
}

export interface ProductValidationError {
  rowNumber: number;
  sku: string;
  field: 'sku' | 'nameAr' | 'nameTr' | 'price' | 'currency' | 'catId' | 'image' | 'stock' | 'variant';
  messageAr: string;
  messageTr: string;
}

export interface ProductImportDiff {
  rowNumber: number;
  type: 'new' | 'update' | 'error' | 'duplicate_sku';
  sku: string;
  nameAr: string;
  nameTr: string;
  row: ProductExcelRow;
  existingProduct?: Product;
  priceChanged?: boolean;
  oldPrice?: number;
  newPrice?: number;
  imageChanged?: boolean;
  oldImage?: string;
  newImage?: string;
  isDuplicateSku?: boolean;
  duplicateNoteAr?: string;
  duplicateNoteTr?: string;
  errors: ProductValidationError[];
}

export interface SkippedExcelRow {
  rowNumber: number;
  reasonAr: string;
  reasonTr: string;
  preview: string;
}

export interface ImportValidationSummary {
  totalRows: number;
  validRowsCount: number;
  newProductsCount: number;
  updatedPricesCount: number;
  updatedImagesCount: number;
  errorsCount: number;
  duplicateSkusCount: number;
  duplicateSkuWarnings?: ProductValidationError[];
  diffs: ProductImportDiff[];
  errors: ProductValidationError[];
  validRowsToCommit: ProductExcelRow[];
}

export const EXCEL_COLUMNS = [
  'القسم الفرعي',                                      // 1: Sub-category (index 0)
  'اسم المنتج (العربي)',                              // 2: Name AR (index 1)
  'اسم المنتج (التركي)',                              // 3: Name TR (index 2)
  'كود المنتج (SKU)',                                 // 4: SKU (index 3)
  'كود المنتج الأب (Parent SKU)',                     // 5: Parent SKU (index 4)
  'نوع المنتج (أب / متغير)',                          // 6: Product Type (index 5)
  'المقاس (Ebat)',                                    // 7: Size/Ebat (index 6)
  'الوحدة/ملاحظة القياس',                            // 8: Unit / Measurement note (index 7)
  'المادة',                                            // 9: Material (index 8)
  'سعر المبيع (₺TRY)',                               // 10: Selling Price TRY (index 9)
  'سعر التكلفة (₺TRY)',                              // 11: Base Cost Price TRY (index 10)
  'سعر التكلفة ($USD)',                              // 12: Base Cost Price USD (index 11)
  'سعر Turmatsan (₺)',                               // 13: Turmatsan Price TRY (index 12)
  'سعر SENTEZ (₺)',                                  // 14: Sentez Price TRY (index 13)
  'سعر Toraman (₺)',                                 // 15: Toraman Price TRY (index 14)
  'سعر Vinilturk (₺)',                               // 16: Vinilturk Price TRY (index 15)
  'سعر Vinilturk ($)',                               // 17: Vinilturk Price USD (index 16)
  'سعر teknobaski (₺)',                              // 18: Teknobaski Price TRY (index 17)
  'سعر teknobaski ($)',                              // 19: Teknobaski Price USD (index 18)
  'سعر Prestij (₺)',                                 // 20: Prestij Price TRY (index 19)
  'سعر Prestij ($)',                                 // 21: Prestij Price USD (index 20)
  'سعر rif(₺)',                                      // 22: rif Price TRY (index 21)
  'سعر rif($)',                                      // 23: rif Price USD (index 22)
  'وقت التحضير',                                     // 24: Prep Time (index 23)
  'الوزن (كغ)',                                      // 25: Weight kg (index 24)
  'الوصف والمواصفات الأساسية (SEO)',                 // 26: Base Description / SEO (index 25)
  'SEO Title',                                       // 27: SEO Title (index 26)
  'الكلمات المفتاحية (SEO Keywords)',                 // 28: SEO Keywords (index 27)
  'وصف الميتا لمحركات البحث (SEO Meta Description)',   // 29: SEO Meta Description (index 28)
  'رابط الصورة',                                     // 30: Image URL (index 29)
  'المورد',                                          // 31: Supplier / Print House (index 30)
  'ملاحظات داخلية',                                  // 32: Internal Notes (index 31)
  'نوع المطبوعات',                                   // 33: Print Type / Category (index 32)
  'الوصف الموسّع والشامل للمنتج (Extended Description)', // 34: Extended Detailed Description (index 33)
  'المواصفات الفنية الخاصة بالمنتج',                 // 35: Technical Specifications (index 34)
  'تعليمات وتجهيز الملفات للطباعة والتسليم',        // 36: File Prep Instructions (index 35)
  'معلومات الإنتاج والشحن',                          // 37: Production & Shipping Info (index 36)
  'ملاحظة البرمجة في المتجر',                        // 38: Store Programming Note (devNotes) (index 37)
  'شارات العرض والتسويق'                             // 39: Marketing Badges (index 38)
];

/**
 * Resolves the effective lowest cost price (TRY) from multiple suppliers.
 * Returns the lowest cost among entered suppliers, or fallback cost.
 */
export const calculateEffectiveCost = (item: {
  supplier1CostTRY?: number;
  supplier2CostTRY?: number;
  supplier3CostTRY?: number;
  supplierToramanCostTRY?: number;
  supplierTurmatsanCostTRY?: number;
  supplierSentezCostTRY?: number;
  supplierVinilturkCostTRY?: number;
  supplierVinilturkCostUSD?: number;
  supplierPrestijCostTRY?: number;
  supplierPrestijCostUSD?: number;
  supplierTeknobaskiCostTRY?: number;
  supplierTeknobaskiCostUSD?: number;
  supplierRifCostTRY?: number;
  supplierRifCostUSD?: number;
  customSuppliers?: { name: string; costTRY?: number; costUSD?: number }[];
  costPriceTRY?: number;
  supplier1Name?: string;
  supplier2Name?: string;
  supplier3Name?: string;
  supplier?: string;
  usdRate?: number;
}): {
  effectiveCost?: number;
  bestSupplier?: string;
  suppliers: { name: string; cost: number }[];
} => {
  const validSuppliers: { name: string; cost: number }[] = [];

  // Strict Rule: Never convert USD to TRY in cost columns; compare TRY costs directly
  const addSup = (name: string, costTRY?: number, _costUSD?: number) => {
    if (costTRY !== undefined && costTRY !== null && Number(costTRY) > 0) {
      validSuppliers.push({ name, cost: Number(costTRY) });
    }
  };

  // المطبوعات الورقية: Turmatsan -> SENTEZ -> Toraman
  addSup('Turmatsan', item.supplierTurmatsanCostTRY);
  addSup('SENTEZ', item.supplierSentezCostTRY);
  addSup('Toraman', item.supplierToramanCostTRY);
  // مطبوعات الديجيتال: Vinilturk -> teknobaski -> Prestij -> rif
  addSup('Vinilturk', item.supplierVinilturkCostTRY, item.supplierVinilturkCostUSD);
  addSup('teknobaski', item.supplierTeknobaskiCostTRY, item.supplierTeknobaskiCostUSD);
  addSup('Prestij', item.supplierPrestijCostTRY, item.supplierPrestijCostUSD);
  addSup('rif', item.supplierRifCostTRY, item.supplierRifCostUSD);

  if (item.customSuppliers && Array.isArray(item.customSuppliers)) {
    item.customSuppliers.forEach(cs => {
      if (cs.name) addSup(cs.name, cs.costTRY, cs.costUSD);
    });
  }

  if (item.supplier1CostTRY !== undefined && item.supplier1CostTRY !== null && Number(item.supplier1CostTRY) > 0) {
    const sName = (item.supplier1Name && item.supplier1Name.trim()) ? item.supplier1Name.trim() : 'المورد 1';
    if (!validSuppliers.some(s => s.name.toLowerCase() === sName.toLowerCase())) {
      validSuppliers.push({
        name: sName,
        cost: Number(item.supplier1CostTRY)
      });
    }
  }

  if (item.supplier2CostTRY !== undefined && item.supplier2CostTRY !== null && Number(item.supplier2CostTRY) > 0) {
    const sName = (item.supplier2Name && item.supplier2Name.trim()) ? item.supplier2Name.trim() : 'المورد 2';
    if (!validSuppliers.some(s => s.name.toLowerCase() === sName.toLowerCase())) {
      validSuppliers.push({
        name: sName,
        cost: Number(item.supplier2CostTRY)
      });
    }
  }

  if (item.supplier3CostTRY !== undefined && item.supplier3CostTRY !== null && Number(item.supplier3CostTRY) > 0) {
    const sName = (item.supplier3Name && item.supplier3Name.trim()) ? item.supplier3Name.trim() : 'المورد 3';
    if (!validSuppliers.some(s => s.name.toLowerCase() === sName.toLowerCase())) {
      validSuppliers.push({
        name: sName,
        cost: Number(item.supplier3CostTRY)
      });
    }
  }

  if (validSuppliers.length > 0) {
    validSuppliers.sort((a, b) => a.cost - b.cost);
    return {
      effectiveCost: validSuppliers[0].cost,
      bestSupplier: validSuppliers[0].name,
      suppliers: validSuppliers
    };
  }

  if (item.costPriceTRY !== undefined && item.costPriceTRY !== null && Number(item.costPriceTRY) > 0) {
    const cost = Number(item.costPriceTRY);
    const supName = item.supplier?.trim() || undefined;
    return {
      effectiveCost: cost,
      bestSupplier: supName,
      suppliers: supName ? [{ name: supName, cost }] : []
    };
  }

  return {
    effectiveCost: undefined,
    bestSupplier: item.supplier?.trim() || undefined,
    suppliers: []
  };
};

/**
 * Clean & format a string for CSV
 */
const escapeCsv = (val: any): string => {
  if (val === undefined || val === null) return '""';
  const str = String(val).replace(/"/g, '""');
  return `"${str}"`;
};

/**
 * Clean price numbers from strings like "6,500 ₺", "60 $", "1.200 TL", "350.50", "١٥٠"
 */
export const cleanNumericPrice = (val: any): number => {
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  if (!val) return 0;
  
  // Convert Arabic-Indic numerals (٠-٩ and ۰-۹) and Arabic decimal/comma (٫ / ،) to standard Latin
  let str = String(val)
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString())
    .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d).toString())
    .replace(/[٫،]/g, ',')
    .replace(/(?:TL|TRY|USD|EUR|[₺$€\s])/gi, '')
    .trim();

  // If format is 1.500,00 or 1.200 (Turkish/European with dot thousands)
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(str)) {
    str = str.replace(/\./g, '').replace(/,/g, '.');
  } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(str)) {
    // 1,500.00 (Standard with comma thousands)
    str = str.replace(/,/g, '');
  } else {
    // If single comma (e.g. 125,5 or 125,50), treat comma as decimal dot
    str = str.replace(/,/g, '.');
  }

  const num = parseFloat(str);
  return isNaN(num) ? 0 : num;
};

/**
 * Generate binary XLSX Blob from products list matching the exact 37 columns.
 */
export const generateProductsXlsxBlob = (products: Product[], categories: Category[] = CATEGORIES): Blob => {
  const data: any[][] = [];

  // Header row
  data.push(EXCEL_COLUMNS);

  const sortedProducts = [...products].sort((a, b) => (a.catId || 0) - (b.catId || 0));
  let currentCatId: number | null = null;

  sortedProducts.forEach((p) => {
    // If new category, add category banner row
    if (p.catId && p.catId !== currentCatId) {
      currentCatId = p.catId;
      const cat = categories.find(c => c.id === currentCatId);
      if (cat) {
        const bannerRow = Array(EXCEL_COLUMNS.length).fill('');
        bannerRow[0] = `--- ${cat.id} ${cat.nameTr} (${cat.nameAr}) ---`;
        data.push(bannerRow);
      }
    }

    const sku = p.sku || p.id || '';
    const isParentProd = p.productType === 'parent' || Boolean(p.variants && p.variants.length > 0) || sku.toUpperCase().endsWith('-SERIES');
    const parentSku = p.parentSku || '';
    const productType = p.productType === 'variant' || p.parentSku ? 'متغير' : (isParentProd ? 'أب' : 'منتج');
    const unitNote = p.unitNote || (p.pricingMode === 'area' ? 'm²' : 'Adet');
    const keywordsStr = Array.isArray(p.keywords) ? p.keywords.join(', ') : (p.keywords || '');
    const effective = calculateEffectiveCost(p);
    const mainCatName = categories.find(c => c.id === p.catId)?.nameAr || '';
    const supPrimary = p.supplier || effective.bestSupplier || '';

    const specsStr = Array.isArray(p.specifications) ? p.specifications.join(' | ') : (p.specifications || '');
    const fileInstStr = Array.isArray(p.fileInstructions) ? p.fileInstructions.join(' | ') : (p.fileInstructions || '');
    const shipInfoStr = Array.isArray(p.shippingInfo) ? p.shippingInfo.join(' | ') : (p.shippingInfo || '');
    
    const badgesList: string[] = [];
    if (p.marketingBadges) {
      badgesList.push(p.marketingBadges);
    } else {
      if (p.freeShipping) badgesList.push('شحن مجاني');
      if (p.hasCoupon) badgesList.push('كوبون خصم');
      if (p.isAdvantageous) badgesList.push('عرض مميز');
    }
    const badgesStr = badgesList.length > 0 ? badgesList.join(' | ') : 'عادي';

    data.push([
      resolveEnrichedSubCatTreePath(p),                                             // 1: القسم الفرعي
      p.nameAr || '',                                                               // 2: اسم المنتج (العربي)
      p.nameTr || '',                                                               // 3: اسم المنتج (التركي)
      sku,                                                                          // 4: كود المنتج (SKU)
      parentSku,                                                                    // 5: كود المنتج الأب (Parent SKU)
      productType,                                                                  // 6: نوع المنتج (أب / متغير)
      p.ebat || '',                                                                 // 7: المقاس (Ebat)
      unitNote,                                                                     // 8: الوحدة/ملاحظة القياس
      p.material || '',                                                             // 9: المادة
      p.price ?? 0,                                                                 // 10: سعر المبيع (₺TRY)
      p.costPriceTRY ?? 0,                                                          // 11: سعر التكلفة (₺TRY)
      p.costPriceUSD ?? 0,                                                          // 12: سعر التكلفة ($USD)
      p.supplierTurmatsanCostTRY ?? 0,                                              // 13: سعر Turmatsan (₺)
      p.supplierToramanCostTRY ?? 0,                                                // 14: سعر Toraman (₺)
      p.supplierSentezCostTRY ?? 0,                                                 // 15: سعر SENTEZ (₺)
      p.supplierVinilturkCostTRY ?? 0,                                              // 16: سعر Vinilturk (₺)
      p.supplierVinilturkCostUSD ?? 0,                                              // 17: سعر Vinilturk ($)
      p.supplierPrestijCostTRY ?? 0,                                                // 18: سعر Prestij (₺)
      p.supplierPrestijCostUSD ?? 0,                                                // 19: سعر Prestij ($)
      p.supplierTeknobaskiCostTRY ?? 0,                                             // 20: سعر teknobaski (₺)
      p.supplierTeknobaskiCostUSD ?? 0,                                             // 21: سعر teknobaski ($)
      p.supplierRifCostTRY ?? 0,                                                    // 22: سعر rif(₺)
      p.supplierRifCostUSD ?? 0,                                                    // 23: سعر rif($)
      p.prepTime || '',                                                             // 24: وقت التحضير
      p.weightKg ?? '',                                                             // 25: الوزن (كغ)
      p.descAr || '',                                                               // 26: الوصف والمواصفات الأساسية (SEO)
      p.seoTitle || (p.nameAr ? `${p.nameAr} | علاء ريكلام` : ''),                 // 27: SEO Title
      keywordsStr,                                                                  // 28: الكلمات المفتاحية (SEO Keywords)
      p.seoMetaDesc || '',                                                          // 29: وصف الميتا لمحركات البحث
      p.image || '',                                                                // 30: رابط الصورة
      supPrimary,                                                                   // 31: المورد
      p.internalNotes || '',                                                        // 32: ملاحظات داخلية
      p.printType || mainCatName || '',                                             // 33: نوع المطبوعات
      p.expandedDescAr || '',                                                       // 34: الوصف الموسّع والشامل للمنتج
      specsStr,                                                                     // 35: المواصفات الفنية الخاصة بالمنتج
      fileInstStr,                                                                  // 36: تعليمات وتجهيز الملفات
      shipInfoStr,                                                                  // 37: معلومات الإنتاج والشحن
      p.devNotes || '',                                                             // 38: ملاحظة البرمجة في المتجر
      badgesStr                                                                     // 39: شارات العرض والتسويق
    ]);

    // Sub-variants if any
    if (p.variants && p.variants.length > 0) {
      p.variants.forEach((v) => {
        const vSku = v.sku || `${sku}-${v.id}`;
        const vUnitNote = v.unitNote || (v.pricingMode === 'area' ? 'm²' : 'Adet');
        const vEff = calculateEffectiveCost(v);
        const vSupPrimary = v.supplier || p.supplier || vEff.bestSupplier || supPrimary;

        const vSpecsStr = v.specifications ? (Array.isArray(v.specifications) ? v.specifications.join(' | ') : v.specifications) : specsStr;
        const vFileInstStr = v.fileInstructions ? (Array.isArray(v.fileInstructions) ? v.fileInstructions.join(' | ') : v.fileInstructions) : fileInstStr;
        const vShipInfoStr = v.shippingInfo ? (Array.isArray(v.shippingInfo) ? v.shippingInfo.join(' | ') : v.shippingInfo) : shipInfoStr;
        const rawVarNameAr = v.nameAr || p.nameAr || '';
        const formattedVarNameAr = rawVarNameAr.startsWith('⬅') ? rawVarNameAr : `⬅️ ${rawVarNameAr}`;

        data.push([
          resolveEnrichedSubCatTreePath(p),                                             // 1: القسم الفرعي
          formattedVarNameAr,                                                           // 2: اسم المنتج (العربي)
          v.nameTr || p.nameTr || '',                                                   // 3: اسم المنتج (التركي)
          vSku,                                                                         // 4: كود المنتج (SKU)
          sku,                                                                          // 5: كود المنتج الأب (Parent SKU)
          'متغير',                                                                      // 6: نوع المنتج (أب / متغير)
          v.ebat || p.ebat || '',                                                       // 7: المقاس (Ebat)
          vUnitNote,                                                                    // 8: الوحدة/ملاحظة القياس
          v.material || p.material || '',                                               // 9: المادة
          v.price ?? p.price ?? 0,                                                      // 10: سعر المبيع (₺TRY)
          v.costPriceTRY ?? p.costPriceTRY ?? 0,                                        // 11: سعر التكلفة (₺TRY)
          v.costPriceUSD ?? p.costPriceUSD ?? 0,                                        // 12: سعر التكلفة ($USD)
          v.supplierTurmatsanCostTRY ?? p.supplierTurmatsanCostTRY ?? 0,                // 13: Turmatsan (₺)
          v.supplierToramanCostTRY ?? p.supplierToramanCostTRY ?? 0,                    // 14: Toraman (₺)
          v.supplierSentezCostTRY ?? p.supplierSentezCostTRY ?? 0,                      // 15: Sentez (₺)
          v.supplierVinilturkCostTRY ?? p.supplierVinilturkCostTRY ?? 0,                // 16: Vinilturk TRY
          v.supplierVinilturkCostUSD ?? p.supplierVinilturkCostUSD ?? 0,                // 17: Vinilturk USD
          v.supplierPrestijCostTRY ?? p.supplierPrestijCostTRY ?? 0,                    // 18: Prestij TRY
          v.supplierPrestijCostUSD ?? p.supplierPrestijCostUSD ?? 0,                    // 19: Prestij USD
          v.supplierTeknobaskiCostTRY ?? p.supplierTeknobaskiCostTRY ?? 0,              // 20: Teknobaski TRY
          v.supplierTeknobaskiCostUSD ?? p.supplierTeknobaskiCostUSD ?? 0,              // 21: Teknobaski USD
          v.supplierRifCostTRY ?? p.supplierRifCostTRY ?? 0,                            // 22: rif TRY
          v.supplierRifCostUSD ?? p.supplierRifCostUSD ?? 0,                            // 23: rif USD
          v.prepTime || p.prepTime || '',                                               // 24: وقت التحضير
          v.weightKg ?? p.weightKg ?? '',                                               // 25: الوزن (كغ)
          v.descAr || p.descAr || '',                                                   // 26: الوصف والمواصفات الأساسية (SEO)
          v.seoTitle || p.seoTitle || '',                                               // 27: SEO Title
          keywordsStr,                                                                  // 28: الكلمات المفتاحية
          v.seoMetaDesc || p.seoMetaDesc || '',                                         // 29: وصف الميتا
          v.image || p.image || '',                                                     // 30: رابط الصورة
          vSupPrimary,                                                                  // 31: المورد
          v.internalNotes || p.internalNotes || '',                                     // 32: ملاحظات داخلية
          v.printType || p.printType || mainCatName || '',                              // 33: نوع المطبوعات
          v.expandedDescAr || p.expandedDescAr || '',                                   // 34: الوصف الموسّع
          vSpecsStr,                                                                    // 35: المواصفات الفنية
          vFileInstStr,                                                                 // 36: تعليمات الملفات
          vShipInfoStr,                                                                 // 37: معلومات الشحن
          v.devNotes || p.devNotes || '',                                               // 38: ملاحظة البرمجة
          badgesStr                                                                     // 39: شارات التسويق
        ]);
      });
    }
  });

  const ws = XLSX.utils.aoa_to_sheet(data);
  applyProWorksheetFormatting(ws, data, 20);

  const wb = XLSX.utils.book_new();
  applyRtlWorkbookView(wb);
  XLSX.utils.book_append_sheet(wb, ws, 'المنتجات والأسعار');

  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
};

/**
 * Generate pure Tab-Separated Values (TSV) string from products list matching the exact 39 columns
 * ready for direct copy/paste into Excel without any column shift.
 */
export const generateProductsTsv = (products: Product[], categories: Category[] = CATEGORIES): string => {
  const cleanTabCell = (val: any): string => {
    if (val === undefined || val === null) return '';
    return String(val).replace(/[\t\r\n]+/g, ' ').trim();
  };

  const rows: string[] = [];
  rows.push(EXCEL_COLUMNS.map(cleanTabCell).join('\t'));

  const sortedProducts = [...products].sort((a, b) => (a.catId || 0) - (b.catId || 0));

  sortedProducts.forEach((p) => {
    const sku = p.sku || p.id || '';
    const isParentProd = p.productType === 'parent' || Boolean(p.variants && p.variants.length > 0) || sku.toUpperCase().endsWith('-SERIES');
    const parentSku = p.parentSku || '';
    const productType = p.productType === 'variant' || p.parentSku ? 'متغير' : (isParentProd ? 'أب' : 'منتج');
    const unitNote = p.unitNote || (p.pricingMode === 'area' ? 'm²' : 'Adet');
    const keywordsStr = Array.isArray(p.keywords) ? p.keywords.join(', ') : (p.keywords || '');
    const effective = calculateEffectiveCost(p);
    const mainCatName = categories.find(c => c.id === p.catId)?.nameAr || '';
    const supPrimary = p.supplier || effective.bestSupplier || '';

    const specsStr = Array.isArray(p.specifications) ? p.specifications.join(' | ') : (p.specifications || '');
    const fileInstStr = Array.isArray(p.fileInstructions) ? p.fileInstructions.join(' | ') : (p.fileInstructions || '');
    const shipInfoStr = Array.isArray(p.shippingInfo) ? p.shippingInfo.join(' | ') : (p.shippingInfo || '');

    const badgesList: string[] = [];
    if (p.marketingBadges) {
      badgesList.push(p.marketingBadges);
    } else {
      if (p.freeShipping) badgesList.push('شحن مجاني');
      if (p.hasCoupon) badgesList.push('كوبون خصم');
      if (p.isAdvantageous) badgesList.push('عرض مميز');
    }
    const badgesStr = badgesList.length > 0 ? badgesList.join(' | ') : 'عادي';

    const mainRow = [
      cleanTabCell(resolveEnrichedSubCatTreePath(p)),
      cleanTabCell(p.nameAr || ''),
      cleanTabCell(p.nameTr || ''),
      cleanTabCell(sku),
      cleanTabCell(parentSku),
      cleanTabCell(productType),
      cleanTabCell(p.ebat || ''),
      cleanTabCell(unitNote),
      cleanTabCell(p.material || ''),
      cleanTabCell(p.price ?? 0),
      cleanTabCell(p.costPriceTRY ?? 0),
      cleanTabCell(p.costPriceUSD ?? 0),
      cleanTabCell(p.supplierTurmatsanCostTRY ?? 0),
      cleanTabCell(p.supplierToramanCostTRY ?? 0),
      cleanTabCell(p.supplierSentezCostTRY ?? 0),
      cleanTabCell(p.supplierVinilturkCostTRY ?? 0),
      cleanTabCell(p.supplierVinilturkCostUSD ?? 0),
      cleanTabCell(p.supplierPrestijCostTRY ?? 0),
      cleanTabCell(p.supplierPrestijCostUSD ?? 0),
      cleanTabCell(p.supplierTeknobaskiCostTRY ?? 0),
      cleanTabCell(p.supplierTeknobaskiCostUSD ?? 0),
      cleanTabCell(p.supplierRifCostTRY ?? 0),
      cleanTabCell(p.supplierRifCostUSD ?? 0),
      cleanTabCell(p.prepTime || ''),
      cleanTabCell(p.weightKg ?? ''),
      cleanTabCell(p.descAr || ''),
      cleanTabCell(p.seoTitle || (p.nameAr ? `${p.nameAr} | علاء ريكلام` : '')),
      cleanTabCell(keywordsStr),
      cleanTabCell(p.seoMetaDesc || ''),
      cleanTabCell(p.image || ''),
      cleanTabCell(supPrimary),
      cleanTabCell(p.internalNotes || ''),
      cleanTabCell(p.printType || mainCatName || ''),
      cleanTabCell(p.expandedDescAr || ''),
      cleanTabCell(specsStr),
      cleanTabCell(fileInstStr),
      cleanTabCell(shipInfoStr),
      cleanTabCell(p.devNotes || ''),
      cleanTabCell(badgesStr)
    ];
    rows.push(mainRow.join('\t'));

    if (p.variants && p.variants.length > 0) {
      p.variants.forEach((v) => {
        const vSku = v.sku || `${sku}-${v.id}`;
        const vUnitNote = v.unitNote || (v.pricingMode === 'area' ? 'm²' : 'Adet');
        const vEff = calculateEffectiveCost(v);
        const vSupPrimary = v.supplier || p.supplier || vEff.bestSupplier || supPrimary;

        const vSpecsStr = v.specifications ? (Array.isArray(v.specifications) ? v.specifications.join(' | ') : v.specifications) : specsStr;
        const vFileInstStr = v.fileInstructions ? (Array.isArray(v.fileInstructions) ? v.fileInstructions.join(' | ') : v.fileInstructions) : fileInstStr;
        const vShipInfoStr = v.shippingInfo ? (Array.isArray(v.shippingInfo) ? v.shippingInfo.join(' | ') : v.shippingInfo) : shipInfoStr;
        const rawVarNameAr = v.nameAr || p.nameAr || '';
        const formattedVarNameAr = rawVarNameAr.startsWith('⬅') ? rawVarNameAr : `⬅️ ${rawVarNameAr}`;

        const vRow = [
          cleanTabCell(resolveEnrichedSubCatTreePath(p)),
          cleanTabCell(formattedVarNameAr),
          cleanTabCell(v.nameTr || p.nameTr || ''),
          cleanTabCell(vSku),
          cleanTabCell(sku),
          cleanTabCell('متغير'),
          cleanTabCell(v.ebat || p.ebat || ''),
          cleanTabCell(vUnitNote),
          cleanTabCell(v.material || p.material || ''),
          cleanTabCell(v.price ?? p.price ?? 0),
          cleanTabCell(v.costPriceTRY ?? p.costPriceTRY ?? 0),
          cleanTabCell(v.costPriceUSD ?? p.costPriceUSD ?? 0),
          cleanTabCell(v.supplierTurmatsanCostTRY ?? p.supplierTurmatsanCostTRY ?? 0),
          cleanTabCell(v.supplierToramanCostTRY ?? p.supplierToramanCostTRY ?? 0),
          cleanTabCell(v.supplierSentezCostTRY ?? p.supplierSentezCostTRY ?? 0),
          cleanTabCell(v.supplierVinilturkCostTRY ?? p.supplierVinilturkCostTRY ?? 0),
          cleanTabCell(v.supplierVinilturkCostUSD ?? p.supplierVinilturkCostUSD ?? 0),
          cleanTabCell(v.supplierPrestijCostTRY ?? p.supplierPrestijCostTRY ?? 0),
          cleanTabCell(v.supplierPrestijCostUSD ?? p.supplierPrestijCostUSD ?? 0),
          cleanTabCell(v.supplierTeknobaskiCostTRY ?? p.supplierTeknobaskiCostTRY ?? 0),
          cleanTabCell(v.supplierTeknobaskiCostUSD ?? p.supplierTeknobaskiCostUSD ?? 0),
          cleanTabCell(v.supplierRifCostTRY ?? p.supplierRifCostTRY ?? 0),
          cleanTabCell(v.supplierRifCostUSD ?? p.supplierRifCostUSD ?? 0),
          cleanTabCell(v.prepTime || p.prepTime || ''),
          cleanTabCell(v.weightKg ?? p.weightKg ?? ''),
          cleanTabCell(v.descAr || p.descAr || ''),
          cleanTabCell(v.seoTitle || p.seoTitle || ''),
          cleanTabCell(keywordsStr),
          cleanTabCell(v.seoMetaDesc || p.seoMetaDesc || ''),
          cleanTabCell(v.image || p.image || ''),
          cleanTabCell(vSupPrimary),
          cleanTabCell(v.internalNotes || p.internalNotes || ''),
          cleanTabCell(v.printType || p.printType || mainCatName || ''),
          cleanTabCell(v.expandedDescAr || p.expandedDescAr || ''),
          cleanTabCell(vSpecsStr),
          cleanTabCell(vFileInstStr),
          cleanTabCell(vShipInfoStr),
          cleanTabCell(v.devNotes || p.devNotes || ''),
          cleanTabCell(badgesStr)
        ];
        rows.push(vRow.join('\t'));
      });
    }
  });

  return rows.join('\n');
};

/**
 * Generate CSV string from the products list matching the exact 39 columns.
 */
export const generateProductsCsv = (products: Product[], categories: Category[] = CATEGORIES): string => {
  const rows: string[] = [];

  // Add header
  rows.push(EXCEL_COLUMNS.map(col => `"${col}"`).join(','));

  const sortedProducts = [...products].sort((a, b) => (a.catId || 0) - (b.catId || 0));
  let currentCatId: number | null = null;

  sortedProducts.forEach((p) => {
    if (p.catId && p.catId !== currentCatId) {
      currentCatId = p.catId;
      const cat = categories.find(c => c.id === currentCatId);
      if (cat) {
        const bannerRow = Array(EXCEL_COLUMNS.length).fill('""');
        bannerRow[0] = escapeCsv(`${cat.id} ${cat.nameTr} (${cat.nameAr})`);
        rows.push(bannerRow.join(','));
      }
    }

    const sku = p.sku || p.id || '';
    const isParentProd = p.productType === 'parent' || Boolean(p.variants && p.variants.length > 0) || sku.toUpperCase().endsWith('-SERIES');
    const parentSku = p.parentSku || '';
    const productType = p.productType === 'variant' || p.parentSku ? 'متغير' : (isParentProd ? 'أب' : 'منتج');
    const unitNote = p.unitNote || (p.pricingMode === 'area' ? 'm²' : 'Adet');
    const keywordsStr = Array.isArray(p.keywords) ? p.keywords.join(', ') : (p.keywords || '');
    const effective = calculateEffectiveCost(p);
    const mainCatName = categories.find(c => c.id === p.catId)?.nameAr || '';
    const supPrimary = p.supplier || effective.bestSupplier || '';

    const specsStr = Array.isArray(p.specifications) ? p.specifications.join(' | ') : (p.specifications || '');
    const fileInstStr = Array.isArray(p.fileInstructions) ? p.fileInstructions.join(' | ') : (p.fileInstructions || '');
    const shipInfoStr = Array.isArray(p.shippingInfo) ? p.shippingInfo.join(' | ') : (p.shippingInfo || '');

    const badgesList: string[] = [];
    if (p.marketingBadges) {
      badgesList.push(p.marketingBadges);
    } else {
      if (p.freeShipping) badgesList.push('شحن مجاني');
      if (p.hasCoupon) badgesList.push('كوبون خصم');
      if (p.isAdvantageous) badgesList.push('عرض مميز');
    }
    const badgesStr = badgesList.length > 0 ? badgesList.join(' | ') : 'عادي';

    const mainRow = [
      escapeCsv(resolveEnrichedSubCatTreePath(p)),
      escapeCsv(p.nameAr || ''),
      escapeCsv(p.nameTr || ''),
      escapeCsv(sku),
      escapeCsv(parentSku),
      escapeCsv(productType),
      escapeCsv(p.ebat || ''),
      escapeCsv(unitNote),
      escapeCsv(p.material || ''),
      escapeCsv(p.price ?? 0),
      escapeCsv(p.costPriceTRY ?? 0),
      escapeCsv(p.costPriceUSD ?? 0),
      escapeCsv(p.supplierTurmatsanCostTRY ?? 0),
      escapeCsv(p.supplierToramanCostTRY ?? 0),
      escapeCsv(p.supplierSentezCostTRY ?? 0),
      escapeCsv(p.supplierVinilturkCostTRY ?? 0),
      escapeCsv(p.supplierVinilturkCostUSD ?? 0),
      escapeCsv(p.supplierPrestijCostTRY ?? 0),
      escapeCsv(p.supplierPrestijCostUSD ?? 0),
      escapeCsv(p.supplierTeknobaskiCostTRY ?? 0),
      escapeCsv(p.supplierTeknobaskiCostUSD ?? 0),
      escapeCsv(p.supplierRifCostTRY ?? 0),
      escapeCsv(p.supplierRifCostUSD ?? 0),
      escapeCsv(p.prepTime || ''),
      escapeCsv(p.weightKg ?? ''),
      escapeCsv(p.descAr || ''),
      escapeCsv(p.seoTitle || (p.nameAr ? `${p.nameAr} | علاء ريكلام` : '')),
      escapeCsv(keywordsStr),
      escapeCsv(p.seoMetaDesc || ''),
      escapeCsv(p.image || ''),
      escapeCsv(supPrimary),
      escapeCsv(p.internalNotes || ''),
      escapeCsv(p.printType || mainCatName || ''),
      escapeCsv(p.expandedDescAr || ''),
      escapeCsv(specsStr),
      escapeCsv(fileInstStr),
      escapeCsv(shipInfoStr),
      escapeCsv(p.devNotes || ''),
      escapeCsv(badgesStr)
    ];
    rows.push(mainRow.join(','));

    if (p.variants && p.variants.length > 0) {
      p.variants.forEach((v) => {
        const vSku = v.sku || `${sku}-${v.id}`;
        const vUnitNote = v.unitNote || (v.pricingMode === 'area' ? 'm²' : 'Adet');
        const vEff = calculateEffectiveCost(v);
        const vSupPrimary = v.supplier || p.supplier || vEff.bestSupplier || supPrimary;

        const vSpecsStr = v.specifications ? (Array.isArray(v.specifications) ? v.specifications.join(' | ') : v.specifications) : specsStr;
        const vFileInstStr = v.fileInstructions ? (Array.isArray(v.fileInstructions) ? v.fileInstructions.join(' | ') : v.fileInstructions) : fileInstStr;
        const vShipInfoStr = v.shippingInfo ? (Array.isArray(v.shippingInfo) ? v.shippingInfo.join(' | ') : v.shippingInfo) : shipInfoStr;
        const rawVarNameAr = v.nameAr || p.nameAr || '';
        const formattedVarNameAr = rawVarNameAr.startsWith('⬅') ? rawVarNameAr : `⬅️ ${rawVarNameAr}`;

        const vRow = [
          escapeCsv(resolveEnrichedSubCatTreePath(p)),
          escapeCsv(formattedVarNameAr),
          escapeCsv(v.nameTr || p.nameTr || ''),
          escapeCsv(vSku),
          escapeCsv(sku),
          escapeCsv('متغير'),
          escapeCsv(v.ebat || p.ebat || ''),
          escapeCsv(vUnitNote),
          escapeCsv(v.material || p.material || ''),
          escapeCsv(v.price ?? p.price ?? 0),
          escapeCsv(v.costPriceTRY ?? p.costPriceTRY ?? 0),
          escapeCsv(v.costPriceUSD ?? p.costPriceUSD ?? 0),
          escapeCsv(v.supplierTurmatsanCostTRY ?? p.supplierTurmatsanCostTRY ?? 0),
          escapeCsv(v.supplierToramanCostTRY ?? p.supplierToramanCostTRY ?? 0),
          escapeCsv(v.supplierSentezCostTRY ?? p.supplierSentezCostTRY ?? 0),
          escapeCsv(v.supplierVinilturkCostTRY ?? p.supplierVinilturkCostTRY ?? 0),
          escapeCsv(v.supplierVinilturkCostUSD ?? p.supplierVinilturkCostUSD ?? 0),
          escapeCsv(v.supplierPrestijCostTRY ?? p.supplierPrestijCostTRY ?? 0),
          escapeCsv(v.supplierPrestijCostUSD ?? p.supplierPrestijCostUSD ?? 0),
          escapeCsv(v.supplierTeknobaskiCostTRY ?? p.supplierTeknobaskiCostTRY ?? 0),
          escapeCsv(v.supplierTeknobaskiCostUSD ?? p.supplierTeknobaskiCostUSD ?? 0),
          escapeCsv(v.supplierRifCostTRY ?? p.supplierRifCostTRY ?? 0),
          escapeCsv(v.supplierRifCostUSD ?? p.supplierRifCostUSD ?? 0),
          escapeCsv(v.prepTime || p.prepTime || ''),
          escapeCsv(v.weightKg ?? p.weightKg ?? ''),
          escapeCsv(v.descAr || p.descAr || ''),
          escapeCsv(v.seoTitle || p.seoTitle || ''),
          escapeCsv(keywordsStr),
          escapeCsv(v.seoMetaDesc || p.seoMetaDesc || ''),
          escapeCsv(v.image || p.image || ''),
          escapeCsv(vSupPrimary),
          escapeCsv(v.internalNotes || p.internalNotes || ''),
          escapeCsv(v.printType || p.printType || mainCatName || ''),
          escapeCsv(v.expandedDescAr || p.expandedDescAr || ''),
          escapeCsv(vSpecsStr),
          escapeCsv(vFileInstStr),
          escapeCsv(vShipInfoStr),
          escapeCsv(v.devNotes || p.devNotes || ''),
          escapeCsv(badgesStr)
        ];
        rows.push(vRow.join(','));
      });
    }
  });

  return '\uFEFF' + rows.join('\n');
};

/**
 * Process a 2D Array of raw table cells (from XLSX sheet or CSV parsing) into structured ProductExcelRow[]
 */
export const parse2DArrayToRows = (rawMatrix: any[][]): { rows: ProductExcelRow[]; errors: string[]; skippedRows: SkippedExcelRow[]; rawTotalRows: number } => {
  const errors: string[] = [];
  const rows: ProductExcelRow[] = [];
  const skippedRows: SkippedExcelRow[] = [];
  const rawTotalRows = rawMatrix ? rawMatrix.length : 0;

  if (!rawMatrix || rawMatrix.length === 0) {
    return { rows: [], errors: ['الجدول فارغ ولا يحتوي على بيانات'], skippedRows: [], rawTotalRows: 0 };
  }

  // Filter empty rows while preserving valid rows & exact original 1-based sheet row numbers
  const matrix: any[][] = [];
  const origRowNumbers: number[] = [];
  for (let r = 0; r < rawMatrix.length; r++) {
    const sheetRowNum = r + 1;
    const rawCols = rawMatrix[r] || [];
    if (rawCols.length === 0 || rawCols.every(c => c === undefined || c === null || String(c).trim() === '')) {
      skippedRows.push({ rowNumber: sheetRowNum, reasonAr: 'صف فارغ', reasonTr: 'Boş satır', preview: '(فارغ)' });
      continue;
    }
    const trimmedCols = rawCols.map(c => (c === undefined || c === null ? '' : c));
    while (trimmedCols.length > 0 && String(trimmedCols[trimmedCols.length - 1] ?? '').trim() === '') {
      trimmedCols.pop();
    }
    if (trimmedCols.length === 0) {
      skippedRows.push({ rowNumber: sheetRowNum, reasonAr: 'صف فارغ', reasonTr: 'Boş satır', preview: '(فارغ)' });
      continue;
    }

    const nonEmptyCount = trimmedCols.filter(c => String(c).trim() !== '').length;
    const firstCell = String(trimmedCols[0] ?? '').trim();
    const isBanner = /^[-*\s]*\d+\s+/.test(firstCell) && nonEmptyCount <= 2;

    if (matrix.length > 0 && !isBanner) {
      const prev = matrix[matrix.length - 1];
      const exactProductTypes = new Set(['منتج', 'أب', 'متغير', 'خدمة', 'single', 'parent', 'variant', 'service']);
      const looksLikeNewRow = trimmedCols.some(c => exactProductTypes.has(String(c).trim().toLowerCase()));
      const col9LooksPrice = trimmedCols.length > 9 && /^\d+([.,]\d+)?$/.test(String(trimmedCols[9] ?? '').trim());

      if (prev.length >= 6 && trimmedCols.length === 1 && nonEmptyCount === 1 && firstCell) {
        // Standalone wrapped line (0 tabs) belonging to the last populated cell of the previous row
        let targetIdx = prev.length - 1;
        while (targetIdx > 0 && String(prev[targetIdx] ?? '').trim() === '') {
          targetIdx--;
        }
        const existingVal = String(prev[targetIdx] ?? '').trim();
        prev[targetIdx] = existingVal ? `${existingVal}\n${firstCell}` : firstCell;
        skippedRows.push({
          rowNumber: sheetRowNum,
          reasonAr: 'سطر متابعة نصي (تم دمجه مع الصف السابق)',
          reasonTr: 'Metin devam satırı (önceki satıra birleştirildi)',
          preview: firstCell.slice(0, 80)
        });
        continue;
      }

      const startsWithBullet = /^[•*⚠️✅📌]/.test(firstCell) || (/^-/.test(firstCell) && firstCell !== '-');
      if (
        prev.length >= 15 &&
        prev.length < 38 &&
        trimmedCols.length >= 2 &&
        (prev.length + trimmedCols.length - 1) <= 41 &&
        !looksLikeNewRow &&
        !col9LooksPrice &&
        (startsWithBullet || (prev.length >= 20 && trimmedCols.length <= 18))
      ) {
        const lastIdx = prev.length - 1;
        const existingVal = String(prev[lastIdx] ?? '').trim();
        prev[lastIdx] = existingVal ? `${existingVal}\n${firstCell}` : firstCell;
        prev.push(...trimmedCols.slice(1));
        skippedRows.push({
          rowNumber: sheetRowNum,
          reasonAr: 'سطر مكسور (تم دمجه مع الصف السابق)',
          reasonTr: 'Bölünmüş satır (önceki satıra birleştirildi)',
          preview: firstCell.slice(0, 80)
        });
        continue;
      }
    }

    matrix.push(trimmedCols);
    origRowNumbers.push(sheetRowNum);
  }

  if (matrix.length === 0) {
    return { rows: [], errors: ['الجدول فارغ ولا يحتوي على بيانات صالحة'], skippedRows, rawTotalRows };
  }

  // Detect real header row vs headerless data paste
  const HEADER_CELL_PHRASES = [
    'القسم الفرعي', 'قسم فرعي', 'التصنيف الرئيسي', 'القسم الرئيسي',
    'اسم المنتج', 'الاسم بالعربي', 'الاسم بالتركي', 'اسم الصنف',
    'كود المنتج', 'كود الأب', 'parent sku', 'نوع المنتج', 'أب / متغير',
    'المقاس', 'الوحدة/ملاحظة', 'وحدة القياس', 'طريقة التسعير',
    'سعر المبيع', 'سعر البيع', 'سعر التكلفة', 'وقت التحضير', 'مدة الإنتاج',
    'الوزن (كغ)', 'الوصف والمواصفات', 'seo title', 'الكلمات المفتاحية',
    'seo keywords', 'وصف الميتا', 'meta description', 'رابط الصورة',
    'ملاحظات داخلية', 'نوع المطبوعات', 'الوصف الموس', 'المواصفات الفنية',
    'تعليمات وتجهيز', 'معلومات الإنتاج والشحن', 'ملاحظة البرمجة', 'شارات العرض',
    'product name', 'ürün adı', 'ürün kodu', 'alt kategori', 'ana kategori',
    'satış fiyatı', 'maliyet'
  ];
  const EXACT_HEADER_TOKENS = new Set([
    'sku', 'ebat', 'fiyat', 'price', 'supplier', 'المورد', 'المورد المعتمد',
    'المادة', 'السعر', 'الكمية', 'stock', 'stok', 'qty', 'quantity', 'unit', 'birim'
  ]);
  const DATA_TYPE_TOKENS = new Set(['منتج', 'أب', 'متغير', 'خدمة', 'single', 'parent', 'variant', 'service']);

  let headerRowIndex = -1;
  for (let i = 0; i < Math.min(matrix.length, 10); i++) {
    const rowCols = matrix[i] || [];
    let headerCellHits = 0;
    let nonEmptyCells = 0;
    let hasExactDataTypeToken = false;
    let numericCellsCount = 0;

    for (const c of rowCols) {
      const cell = String(c ?? '').toLowerCase().trim();
      if (!cell) continue;
      nonEmptyCells++;
      if (DATA_TYPE_TOKENS.has(cell)) {
        hasExactDataTypeToken = true;
      }
      if (/^-?\d+([.,]\d+)?(\s*(₺|tl|try|\$|usd))?$/i.test(cell)) {
        numericCellsCount++;
      }
      if (cell.length <= 75) {
        if (EXACT_HEADER_TOKENS.has(cell) || HEADER_CELL_PHRASES.some(p => cell.includes(p))) {
          headerCellHits++;
        }
      }
    }

    const isLikelyDataRow = hasExactDataTypeToken && numericCellsCount >= 1 && headerCellHits < 4;
    if (!isLikelyDataRow && (headerCellHits >= 2 || (headerCellHits === 1 && nonEmptyCells <= 4))) {
      headerRowIndex = i;
      break;
    }
  }

  const hasHeaderRow = headerRowIndex !== -1;
  const rawHeaders = hasHeaderRow
    ? (matrix[headerRowIndex] || []).map((h: any) => String(h || '').toLowerCase().trim())
    : [];

  const findIndex = (keywords: string[]): number => {
    if (!hasHeaderRow) return -1;
    return rawHeaders.findIndex((h: string) => keywords.some(k => h.includes(k.toLowerCase())));
  };

  const mainCatIdx = findIndex(['التصنيف الرئيسي / نوع المطبوعات', 'التصنيف الرئيسي', 'القسم الرئيسي', 'نوع المطبوعات', 'main category', 'ana kategori', 'main_cat', 'maincat']);

  const subCatIdx = hasHeaderRow
    ? rawHeaders.findIndex((h: string, idx: number) => {
        if (idx === mainCatIdx) return false;
        if (h.includes('رئيسي') || h.includes('main')) return false;
        const subKeywords = ['القسم الفرعي', 'قسم فرعي', 'تصنيف فرعي', 'فرعي', 'subcat', 'alt kategori', 'altkategori', 'sub-category', 'sub category', 'sub_cat', 'subcategory', 'القسم', 'التصنيف', 'الفئة', 'المجموعة'];
        return subKeywords.some(k => h.includes(k.toLowerCase()));
      })
    : -1;

  const nameArIdx = findIndex(['اسم المنتج (العربي)', 'اسم المنتج بالعربي', 'اسم المنتج', 'اسم الصنف', 'المنتج', 'الصنف', 'البيان', 'عربي', 'namear', 'title_ar', 'arapça', 'ürün adı', 'ürün', 'item', 'product', 'name', 'title']);
  const nameTrIdx = findIndex(['اسم المنتج (التركي)', 'اسم المنتج بالتركي', 'الاسم بالتركي', 'تركي', 'nametr', 'title_tr', 'türkçe', 'turkish', 'ürün adı (tr)', 'tr']);
  const skuIdx = findIndex(['كود المنتج (sku)', 'كود المنتج', 'كود', 'الرمز', 'رمز', 'الباركود', 'باركود', 'sku', 'id', 'kod', 'ürün kodu', 'barkod', 'code', 'ref', 'model']);
  const parentSkuIdx = findIndex(['كود المنتج الأب (parent sku)', 'كود المنتج الأب', 'كود الأب', 'parent sku', 'parent', 'أب']);
  const typeIdx = findIndex(['نوع المنتج (أب / متغير)', 'نوع المنتج', 'type', 'tip', 'أب / متغير', 'نوع']);
  const ebatIdx = findIndex(['المقاس (ebat)', 'المقاس', 'القياس', 'الأبعاد', 'الحجم', 'ebat', 'boyut', 'ölçü', 'size', 'dimension']);
  const unitIdx = findIndex(['الوحدة/ملاحظة القياس', 'الوحدة', 'وحدة القياس', 'unit', 'birim', 'ملاحظة القياس']);
  const pricingModeIdx = findIndex(['طريقة التسعير', 'نوع التسعير', 'التسعير', 'pricing mode', 'pricingmode', 'pricing', 'fiyat türü', 'fiyatlandırma türü', 'تسعير بالمتر', 'بالمتر', 'meter-based', 'meter based']);
  const materialIdx = findIndex(['المادة', 'نوع المادة', 'المادة والخامة', 'نوع الخامة', 'الخامة', 'نوع الورق', 'المعدن', 'نوع القماش', 'material type', 'material', 'malzeme türü', 'malzeme', 'materyal']);
  const priceIdx = findIndex(['سعر المبيع (₺try)', 'سعر المبيع', 'سعر البيع', 'السعر', 'سعر', 'المبلغ', 'القيمة', 'price', 'fiyat', 'satış', 'satış fiyatı', 'ücret', 'tutar', 'birim fiyat', 'base_price', 'sale price']);

  // Cost & Supplier Cost indices
  const baseCostTryIdx = findIndex(['سعر التكلفة (₺try)', 'سعر التكلفة (try)', 'سعر التكلفة', 'التكلفة', 'تكلفة تركي', 'تكلفة', 'maliyet (tl)', 'maliyet try', 'cost try', 'cost (try)', 'alış fiyatı', 'alış']);
  const costUsdIdx = findIndex(['سعر التكلفة ($usd)', 'سعر التكلفة (usd)', 'تكلفة دولار', 'cost usd', 'cost ($)', 'maliyet (usd)', 'maliyet $', 'usd']);

  // Specific print shop costs
  const turmatsanCostIdx = findIndex(['سعر turmatsan (₺)', 'سعر turmatsan', 'تكلفة تورماتسان', 'تورماتسان', 'cost turmatsan', 'turmatsan', 'turmatsan maliyet']);
  const toramanCostIdx = findIndex(['سعر toraman (₺)', 'سعر toraman', 'تكلفة تورامان', 'تورامان', 'cost toraman', 'toraman', 'toraman maliyet']);
  const sentezCostIdx = findIndex(['سعر sentez (₺)', 'سعر sentez', 'تكلفة سنتيز', 'سنتيز', 'cost sentez', 'sentez', 'sentez maliyet']);
  const vinilturkTryCostIdx = findIndex(['سعر vinilturk (₺)', 'فينيل تورك (₺)', 'vinilturk ₺', 'vinilturk try', 'vinilturk (₺)']);
  const vinilturkUsdCostIdx = findIndex(['سعر vinilturk ($)', 'فينيل تورك ($)', 'vinilturk $', 'vinilturk usd', 'vinilturk ($)']);
  const prestijTryCostIdx = findIndex(['سعر prestij (₺)', 'برستيج (₺)', 'prestij ₺', 'prestij try', 'prestij (₺)']);
  const prestijUsdCostIdx = findIndex(['سعر prestij ($)', 'برستيج ($)', 'prestij $', 'prestij usd', 'prestij ($)']);
  const teknobaskiTryCostIdx = findIndex(['سعر teknobaski (₺)', 'تكنوباسكي (₺)', 'teknobaski ₺', 'teknobaski try', 'teknobaski (₺)']);
  const teknobaskiUsdCostIdx = findIndex(['سعر teknobaski ($)', 'تكنوباسكي ($)', 'teknobaski $', 'teknobaski usd', 'teknobaski ($)']);
  const rifTryCostIdx = findIndex(['سعر rif(₺)', 'سعر rif (₺)', 'ريف (₺)', 'rif ₺', 'rif try', 'rif(₺)', 'rif (₺)']);
  const rifUsdCostIdx = findIndex(['سعر rif($)', 'سعر rif ($)', 'ريف ($)', 'rif $', 'rif usd', 'rif($)', 'rif ($)']);

  const prepTimeIdx = findIndex(['وقت التحضير', 'مدة الإنتاج', 'مدة الانتاج', 'وقت الإنتاج', 'المدة', 'مدة العمل', 'أيام العمل', 'production duration', 'prep time']);
  const weightIdx = findIndex(['الوزن (كغ)', 'الوزن', 'weight', 'ağırlık', 'kg']);
  const descIdx = findIndex(['الوصف والمواصفات الأساسية (seo)', 'الوصف والمواصفات الأساسية', 'الوصف', 'مواصفات', 'تفاصيل', 'description', 'açıklama']);
  const seoTitleIdx = findIndex(['seo title', 'عنوان seo', 'seo']);
  const keywordsIdx = findIndex(['الكلمات المفتاحية (seo keywords)', 'كلمات مفتاحية', 'الكلمات المفتاحية', 'keywords', 'tags']);
  const seoMetaDescIdx = findIndex(['وصف الميتا لمحركات البحث (seo meta description)', 'وصف الميتا لمحركات البحث', 'وصف الميتا', 'meta description', 'seo meta']);
  const imageIdx = findIndex(['رابط الصورة', 'الصورة', 'صورة', 'image', 'resim', 'görsel', 'photo', 'url']);
  const supplierIdx = findIndex(['المورد', 'المورد المعتمد', 'المطبعة', 'المصدر', 'supplier', 'tedarikçi', 'matbaa']);
  const internalNotesIdx = findIndex(['ملاحظات داخلية', 'ملاحظات', 'internal notes', 'iç not']);
  const printTypeIdx = findIndex(['نوع المطبوعات', 'نوع الطباعة', 'print type', 'baskı türü']);
  const expandedDescIdx = findIndex(['الوصف الموسّع والشامل للمنتج', 'الوصف الموسع والشامل للمنتج', 'الوصف الموسع', 'expanded description', 'detaylı açıklama']);
  const specificationsIdx = findIndex(['المواصفات الفنية الخاصة بالمنتج', 'المواصفات الفنية', 'specifications', 'specs', 'teknik özellikler']);
  const fileInstructionsIdx = findIndex(['تعليمات وتجهيز الملفات للطباعة والتسليم', 'تعليمات وتجهيز الملفات', 'تعليمات الملفات', 'file instructions', 'dosya hazırlama']);
  const shippingInfoIdx = findIndex(['معلومات الإنتاج والشحن', 'معلومات الشحن والإنتاج', 'معلومات الشحن', 'production and shipping', 'kargo bilgisi']);
  const devNotesIdx = findIndex(['ملاحظة البرمجة في المتجر', 'ملاحظة البرمجة', 'ملاحظات البرمجة', 'dev notes', 'devnotes']);
  const marketingBadgesIdx = findIndex(['شارات العرض والتسويق', 'شارات التسويق', 'marketing badges', 'badges', 'شارات']);
  const hasDesignTemplateIdx = findIndex(['تفعيل تحميل قالب التصميم', 'تحميل قالب التصميم', 'قالب التصميم', 'enable template download', 'template download', 'hasdesigntemplate', 'has_design_template', 'تصميم قالب', 'شابلو']);
  const designTemplateUrlIdx = findIndex(['رابط قالب التصميم', 'رابط القالب', 'template url', 'designtemplateurl', 'template_url']);
  const demoUrlIdx = findIndex(['رابط المعاينة الحية', 'رابط المعاينة', 'معاينة تجريبية حية', 'معاينة حية', 'demo_url', 'demourl', 'demo url', 'canlı demo', 'canli demo', 'demo link']);

  const stockIdx = findIndex(['الكمية', 'المخزون', 'الرصيد', 'stock', 'stok', 'qty', 'quantity']);

  let activeCatId = 1;
  const startRowIndex = hasHeaderRow ? headerRowIndex + 1 : 0;
  if (hasHeaderRow) {
    for (let h = 0; h <= headerRowIndex; h++) {
      const hRowNum = origRowNumbers[h] || (h + 1);
      const hPreview = (matrix[h] || []).map((c: any) => String(c || '').trim()).filter(Boolean).slice(0, 4).join(' | ').slice(0, 80);
      skippedRows.push({
        rowNumber: hRowNum,
        reasonAr: h === headerRowIndex ? 'صف العناوين (Header)' : 'صف تعريفي قبل العناوين',
        reasonTr: h === headerRowIndex ? 'Başlık satırı (Header)' : 'Başlık öncesi satır',
        preview: hPreview || '(عناوين)'
      });
    }
  }

  for (let i = startRowIndex; i < matrix.length; i++) {
    const origRowNum = origRowNumbers[i] || (i + 1);
    const cols = matrix[i] || [];
    if (!cols || cols.length === 0 || cols.every(c => c === undefined || c === null || String(c).trim() === '')) {
      skippedRows.push({ rowNumber: origRowNum, reasonAr: 'صف فارغ', reasonTr: 'Boş satır', preview: '(فارغ)' });
      continue;
    }

    // Ignore single-column stray lines (only if matrix had no previous row to merge into)
    const nonEmptyCellsInRow = cols.filter(c => String(c ?? '').trim() !== '').length;

    const firstCell = String(cols[0] || '').trim();
    const mainCatCell = mainCatIdx !== -1 && cols[mainCatIdx] ? String(cols[mainCatIdx]).trim() : '';

    // Detect category banner line
    const bannerCandidate = firstCell || mainCatCell;
    const catMatch = bannerCandidate.match(/^[-*\s]*(\d+)\s+/);
    if (catMatch && nonEmptyCellsInRow <= 2) {
      const parsedCatId = parseInt(catMatch[1], 10);
      if (!isNaN(parsedCatId) && parsedCatId >= 1) {
        activeCatId = parsedCatId;
        skippedRows.push({
          rowNumber: origRowNum,
          reasonAr: `عنوان/فاصل قسم (قسم #${parsedCatId})`,
          reasonTr: `Kategori başlık satırı (#${parsedCatId})`,
          preview: bannerCandidate.slice(0, 80)
        });
        continue;
      }
    }

    // If pasted without headers and user started copying from column B/C/D (missing leading columns), detect column shift safely
    let colOffset = 0;
    if (!hasHeaderRow && cols.length >= 6) {
      const col5 = String(cols[5] ?? '').trim().toLowerCase();
      if (!DATA_TYPE_TOKENS.has(col5)) {
        for (const shift of [3, 2, 1]) {
          const typeCandidate = String(cols[5 - shift] ?? '').trim().toLowerCase();
          const priceCandidate = String(cols[9 - shift] ?? '').trim();
          const looksNumericPrice = /^[\d.,\s₺$€TLTRYUSD-]+$/i.test(priceCandidate) && /\d/.test(priceCandidate);
          if (DATA_TYPE_TOKENS.has(typeCandidate) && looksNumericPrice && cols.length <= 39 - shift + 1) {
            colOffset = shift;
            break;
          }
        }
      }
    }

    const getVal = (idx: number, fallbackIdx: number): string => {
      if (idx !== -1 && idx < cols.length && cols[idx] !== undefined && cols[idx] !== null) {
        return String(cols[idx]).trim();
      }
      const shiftedFallback = fallbackIdx !== -1 ? fallbackIdx - colOffset : -1;
      if (shiftedFallback >= 0 && shiftedFallback < cols.length && cols[shiftedFallback] !== undefined && cols[shiftedFallback] !== null) {
        return String(cols[shiftedFallback]).trim();
      }
      return '';
    };

    // Strict bilingual source of truth
    const nameAr = getVal(nameArIdx, 1);
    const nameTr = getVal(nameTrIdx, 2);
    const sku = getVal(skuIdx, 3);

    if (!nameAr && !nameTr && !sku) {
      skippedRows.push({
        rowNumber: origRowNum,
        reasonAr: 'صف عنوان/فاصل (بدون اسم منتج أو كود SKU)',
        reasonTr: 'Başlık/ayırıcı satır (ürün adı ve SKU yok)',
        preview: cols.map((c: any) => String(c || '').trim()).filter(Boolean).slice(0, 3).join(' | ').slice(0, 80) || '(فارغ)'
      });
      continue;
    }

    const subCatName = getVal(subCatIdx, 0);
    const parentSku = getVal(parentSkuIdx, 4);
    const productTypeStr = getVal(typeIdx, 5);
    const ebat = getVal(ebatIdx, 6);
    const unitNote = getVal(unitIdx, 7);
    const rawPricingMode = getVal(pricingModeIdx, -1);
    const material = getVal(materialIdx, 8);
    const rawPrice = getVal(priceIdx, 9);

    const rawCostTRY = getVal(baseCostTryIdx, 10);
    const rawCostUSD = getVal(costUsdIdx, 11);

    const rawTurmatsanCost = getVal(turmatsanCostIdx, 12);
    const rawSentezCost = getVal(sentezCostIdx, 13);
    const rawToramanCost = getVal(toramanCostIdx, 14);
    const rawVinilturkTryCost = getVal(vinilturkTryCostIdx, 15);
    const rawVinilturkUsdCost = getVal(vinilturkUsdCostIdx, 16);
    const rawTeknobaskiTryCost = getVal(teknobaskiTryCostIdx, 17);
    const rawTeknobaskiUsdCost = getVal(teknobaskiUsdCostIdx, 18);
    const rawPrestijTryCost = getVal(prestijTryCostIdx, 19);
    const rawPrestijUsdCost = getVal(prestijUsdCostIdx, 20);
    const rawRifTryCost = getVal(rifTryCostIdx, 21);
    const rawRifUsdCost = getVal(rifUsdCostIdx, 22);

    const prepTime = getVal(prepTimeIdx, 23);
    const weightKg = getVal(weightIdx, 24);
    const desc = getVal(descIdx, 25);
    const seoTitle = getVal(seoTitleIdx, 26);
    const keywords = getVal(keywordsIdx, 27);
    const seoMetaDesc = getVal(seoMetaDescIdx, 28);
    const image = getVal(imageIdx, 29);
    const supplier = getVal(supplierIdx, 30);
    const internalNotes = getVal(internalNotesIdx, 31);
    const printType = getVal(printTypeIdx, 32);
    const expandedDescAr = getVal(expandedDescIdx, 33);
    const specifications = getVal(specificationsIdx, 34);
    const fileInstructions = getVal(fileInstructionsIdx, 35);
    const shippingInfo = getVal(shippingInfoIdx, 36);
    const devNotes = getVal(devNotesIdx, 37);
    const marketingBadges = getVal(marketingBadgesIdx, 38);
    const rawHasDesignTemplate = getVal(hasDesignTemplateIdx, -1);
    const designTemplateUrl = getVal(designTemplateUrlIdx, -1);
    const rawDemoUrl = getVal(demoUrlIdx, -1);
    const demo_url = sanitizeDemoUrl(rawDemoUrl) || undefined;
    const hasDesignTemplate = (
      rawHasDesignTemplate.includes('نعم') ||
      rawHasDesignTemplate.toLowerCase().includes('yes') ||
      rawHasDesignTemplate.toLowerCase().includes('true') ||
      rawHasDesignTemplate === '1' ||
      rawHasDesignTemplate.includes('فعال') ||
      rawHasDesignTemplate.includes('مفعل') ||
      Boolean(designTemplateUrl)
    );

    const rawStock = stockIdx !== -1 ? getVal(stockIdx, -1) : '';

    const price = cleanNumericPrice(rawPrice);
    const costPriceTRY = rawCostTRY ? cleanNumericPrice(rawCostTRY) : undefined;
    const costPriceUSD = rawCostUSD ? cleanNumericPrice(rawCostUSD) : undefined;

    const supplierTurmatsanCostTRY = rawTurmatsanCost ? cleanNumericPrice(rawTurmatsanCost) : undefined;
    const supplierToramanCostTRY = rawToramanCost ? cleanNumericPrice(rawToramanCost) : undefined;
    const supplierSentezCostTRY = rawSentezCost ? cleanNumericPrice(rawSentezCost) : undefined;
    const supplierVinilturkCostTRY = rawVinilturkTryCost ? cleanNumericPrice(rawVinilturkTryCost) : undefined;
    const supplierVinilturkCostUSD = rawVinilturkUsdCost ? cleanNumericPrice(rawVinilturkUsdCost) : undefined;
    const supplierPrestijCostTRY = rawPrestijTryCost ? cleanNumericPrice(rawPrestijTryCost) : undefined;
    const supplierPrestijCostUSD = rawPrestijUsdCost ? cleanNumericPrice(rawPrestijUsdCost) : undefined;
    const supplierTeknobaskiCostTRY = rawTeknobaskiTryCost ? cleanNumericPrice(rawTeknobaskiTryCost) : undefined;
    const supplierTeknobaskiCostUSD = rawTeknobaskiUsdCost ? cleanNumericPrice(rawTeknobaskiUsdCost) : undefined;
    const supplierRifCostTRY = rawRifTryCost ? cleanNumericPrice(rawRifTryCost) : undefined;
    const supplierRifCostUSD = rawRifUsdCost ? cleanNumericPrice(rawRifUsdCost) : undefined;

    let stock: number | undefined = undefined;
    if (rawStock && rawStock.trim() !== '' && rawStock.trim() !== '-') {
      const sTrim = rawStock.trim();
      if (/^-?\d+$/.test(sTrim)) {
        stock = parseInt(sTrim, 10);
      } else {
        stock = NaN;
      }
    }

    // Effective cost calculation
    const effectiveCostResult = calculateEffectiveCost({
      supplierToramanCostTRY,
      supplierTurmatsanCostTRY,
      supplierSentezCostTRY,
      supplierVinilturkCostTRY,
      supplierVinilturkCostUSD,
      supplierPrestijCostTRY,
      supplierPrestijCostUSD,
      supplierTeknobaskiCostTRY,
      supplierTeknobaskiCostUSD,
      supplierRifCostTRY,
      supplierRifCostUSD,
      costPriceTRY,
      supplier: supplier || undefined
    });

    const finalEffectiveCost = costPriceTRY !== undefined ? costPriceTRY : effectiveCostResult.effectiveCost;

    let productType: any = 'single';
    const cleanSkuUpper = (sku || '').trim().toUpperCase();
    const cleanNameArTrim = (nameAr || '').trim();
    if (
      productTypeStr.includes('أب') ||
      productTypeStr.toLowerCase().includes('parent') ||
      cleanSkuUpper.endsWith('-SERIES')
    ) {
      productType = 'parent';
    } else if (
      productTypeStr.includes('متغير') ||
      productTypeStr.toLowerCase().includes('variant') ||
      cleanNameArTrim.startsWith('⬅️') ||
      cleanNameArTrim.startsWith('⬅') ||
      (parentSku && parentSku.trim() !== '' && parentSku.trim() !== '-')
    ) {
      productType = 'variant';
    }

    let catId = activeCatId;
    let resolvedSubCatName = subCatName ? subCatName.trim() : undefined;

    // 🌳 Unified Hierarchical Category Resolution (delegates to shared inferCategoryIdFromSubCat
    // + inferAutoRoutedUmbrellaCategory so Umbrella 1 Installation [26], Umbrella 7 Digital [27/1],
    // and Umbrella 8 Photography/Video/Albums [24] auto-separate cleanly even when pasted mixed!)
    const autoRouted = inferAutoRoutedUmbrellaCategory(resolvedSubCatName, nameAr, nameTr, sku);
    if (resolvedSubCatName) {
      if (resolvedSubCatName.includes('>')) {
        const parts = resolvedSubCatName.split('>').map((s: string) => s.trim()).filter(Boolean);
        if (parts.length > 0) {
          resolvedSubCatName = parts.join(' > ');
        }
      }
      const matchedId = inferCategoryIdFromSubCat(resolvedSubCatName);
      // If product explicitly matches Field Installation (26) or Photography/Albums (24) by title/subCat,
      // prioritize that separation over legacy Umbrella 7 buckets.
      if (autoRouted === 26 || autoRouted === 24) {
        catId = autoRouted;
      } else if (matchedId) {
        catId = matchedId;
      } else if (autoRouted) {
        catId = autoRouted;
      } else if (mainCatCell) {
        const mMatch = mainCatCell.match(/^[-*\s]*(\d+)/);
        if (mMatch) {
          const num = parseInt(mMatch[1], 10);
          if (num >= 1) catId = num;
        } else {
          const fallbackId = inferCategoryIdFromSubCat(mainCatCell);
          if (fallbackId) catId = fallbackId;
        }
      }
    } else if (autoRouted) {
      catId = autoRouted;
    } else if (mainCatCell) {
      const mMatch = mainCatCell.match(/^[-*\s]*(\d+)/);
      if (mMatch) {
        const num = parseInt(mMatch[1], 10);
        if (num >= 1) catId = num;
      } else {
        const matchedId = inferCategoryIdFromSubCat(mainCatCell);
        if (matchedId) catId = matchedId;
      }
    }

    const combinedModeStr = `${rawPricingMode || ''} ${unitNote || ''}`.toLowerCase();
    const isMeterBased = 
      combinedModeStr.includes('متر') ||
      combinedModeStr.includes('m²') ||
      combinedModeStr.includes('m2') ||
      combinedModeStr.includes('area') ||
      combinedModeStr.includes('بالمتر') ||
      combinedModeStr.includes('meter') ||
      combinedModeStr.includes('مساحة');
    const pricingMode: 'unit' | 'area' = isMeterBased ? 'area' : 'unit';

    rows.push({
      rowNumber: origRowNum,
      subCatName: resolvedSubCatName || undefined,
      nameAr: nameAr ? nameAr.trim() : '',
      nameTr: nameTr ? nameTr.trim() : '',
      sku: sku ? sku.trim() : '',
      parentSku: (parentSku && parentSku !== '-') ? parentSku.trim() : undefined,
      productType,
      ebat: ebat || undefined,
      unitNote: unitNote || undefined,
      pricingMode,
      material: material || undefined,
      price: isNaN(price) ? 0 : price,
      rawPriceStr: rawPrice || undefined,
      costPriceTRY: finalEffectiveCost,
      costPriceUSD,
      supplierTurmatsanCostTRY,
      supplierToramanCostTRY,
      supplierSentezCostTRY,
      supplierVinilturkCostTRY,
      supplierVinilturkCostUSD,
      supplierPrestijCostTRY,
      supplierPrestijCostUSD,
      supplierTeknobaskiCostTRY,
      supplierTeknobaskiCostUSD,
      supplierRifCostTRY,
      supplierRifCostUSD,
      prepTime: prepTime || undefined,
      productionDuration: prepTime || undefined,
      weightKg:
        catId === 26 || cleanSkuUpper.startsWith('SERV-')
          ? '0'
          : (weightKg && weightKg !== '-')
          ? weightKg
          : undefined,
      descAr: desc || undefined,
      seoTitle: seoTitle || undefined,
      keywords: keywords || undefined,
      seoMetaDesc: seoMetaDesc || undefined,
      image: image ? image.trim() : undefined,
      supplier: supplier || effectiveCostResult.bestSupplier || undefined,
      internalNotes: internalNotes || undefined,
      printType: printType || undefined,
      expandedDescAr: expandedDescAr || undefined,
      specifications: specifications || undefined,
      fileInstructions: fileInstructions || undefined,
      shippingInfo: shippingInfo || undefined,
      devNotes: devNotes || undefined,
      marketingBadges: marketingBadges || undefined,
      hasDesignTemplate: hasDesignTemplate ? true : (rawHasDesignTemplate.includes('لا') || rawHasDesignTemplate.toLowerCase().includes('no') ? false : undefined),
      designTemplateUrl: designTemplateUrl || undefined,
      demo_url: demo_url || undefined,
      catId,
      stock: !isNaN(stock as number) ? stock : undefined,
      missingLeadingColumns: colOffset > 0 ? colOffset : undefined
    });
  }

  if (rows.length === 0 && errors.length === 0) {
    const maxCols = Math.max(0, ...matrix.map(r => (r || []).length));
    if (maxCols <= 2) {
      errors.push('لم يتم العثور على أعمدة جدول مفصولة بـ Tab أو فاصلة. يرجى نسخ الصفوف مباشرة من خلايا Excel أو Google Sheets.');
    } else {
      errors.push('لم يتم التعرف على أي صف منتج صالح. تأكد من وجود اسم المنتج أو كود المنتج (SKU) في الصفوف المنسوخة.');
    }
  }

  return { rows, errors, skippedRows, rawTotalRows };
};

/**
 * 🟠 9. Comprehensive Product Validation & Change Diff Generator
 * Validates each product against all 10 rules. Any invalid row is flagged with exact SKU & error
 * and is strictly excluded from validRowsToCommit.
 */
export const validateProductExcelRows = (
  rows: ProductExcelRow[],
  existingProducts: Product[] = []
): ImportValidationSummary => {
  const errors: ProductValidationError[] = [];
  const diffs: ProductImportDiff[] = [];
  const validRowsToCommit: ProductExcelRow[] = [];

  let newProductsCount = 0;
  let updatedPricesCount = 0;
  let updatedImagesCount = 0;
  let duplicateSkusCount = 0;

  // Track existing products by SKU, primary SKU part (before "/"), and ID for quick lookup
  const existingMap = new Map<string, Product>();
  existingProducts.forEach(p => {
    if (p.sku) {
      const upperSku = p.sku.trim().toUpperCase();
      existingMap.set(upperSku, p);
      if (upperSku.includes('/')) {
        upperSku.split('/').map(s => s.trim()).filter(Boolean).forEach(part => existingMap.set(part, p));
      }
    }
    if (p.id) existingMap.set(p.id.trim().toUpperCase(), p);
  });

  const resolveExistingBySku = (skuStr: string): Product | undefined => {
    const clean = (skuStr || '').trim().toUpperCase();
    if (!clean) return undefined;
    if (existingMap.has(clean)) return existingMap.get(clean);
    if (clean.includes('/')) {
      for (const part of clean.split('/').map(s => s.trim()).filter(Boolean)) {
        if (existingMap.has(part)) return existingMap.get(part);
      }
    }
    return undefined;
  };

  const processedSkusInThisBatch = new Map<string, number>();
  const duplicateSkuWarnings: ProductValidationError[] = [];

  rows.forEach((row, index) => {
    const rowNum = row.rowNumber || (index + 2);
    const rowErrors: ProductValidationError[] = [];
    const cleanSku = (row.sku || '').trim().toUpperCase();
    let isDuplicateSkuInBatch = false;
    let duplicateNoteAr: string | undefined;
    let duplicateNoteTr: string | undefined;

    // 0. Skip Header Row if accidentally included as a data row
    const isHeaderRow = cleanSku.includes('SKU') || 
                        (row.nameAr && (row.nameAr.includes('اسم المنتج') || row.nameAr.includes('الاسم بالعربي'))) ||
                        (row.nameTr && row.nameTr.includes('Ürün Adı'));
    if (isHeaderRow) {
      return; // Skip header row silently
    }

    // 1. SKU موجود
    if (!cleanSku || cleanSku === '-') {
      rowErrors.push({
        rowNumber: rowNum,
        sku: 'مفقود',
        field: 'sku',
        messageAr: `الصف ${rowNum}: كود المنتج (SKU) مفقود.`,
        messageTr: `Satır ${rowNum}: Ürün kodu (SKU) eksik.`
      });
    }

    // 2. SKU مكرر داخل الملف -> تنبيه معلوماتي غير مانع (يُسمح بالاستيراد مع معرف فريد تلقائياً)
    if (cleanSku && cleanSku !== '-') {
      const prevCount = processedSkusInThisBatch.get(cleanSku) || 0;
      if (prevCount > 0) {
        duplicateSkusCount++;
        isDuplicateSkuInBatch = true;
        const occurrence = prevCount + 1;
        duplicateNoteAr = `كود مكرر (#${occurrence}) — مسموح وسيُحفظ بمعرف مستقل تلقائياً بدون حذف الأصلي`;
        duplicateNoteTr = `Mükerrer kod (#${occurrence}) — izin verildi, otomatik benzersiz ID ile kaydedilecek`;
        duplicateSkuWarnings.push({
          rowNumber: rowNum,
          sku: row.sku,
          field: 'sku',
          messageAr: `SKU ${row.sku}: ${duplicateNoteAr}`,
          messageTr: `SKU ${row.sku}: ${duplicateNoteTr}`
        });
      }
      processedSkusInThisBatch.set(cleanSku, prevCount + 1);
    }

    // 3. اسم المنتج (يُقبل بالعربي أو التركي؛ وإذا كان التركي فقط موجوداً يتكفل المترجم الذكي بترجمته للعربية قبل النشر)
    const hasNameAr = Boolean(row.nameAr && row.nameAr.trim() && row.nameAr.trim() !== 'منتج غير مسمى');
    const hasNameTr = Boolean(row.nameTr && row.nameTr.trim() && row.nameTr.trim() !== 'İsimsiz Ürün');
    if (!hasNameAr && !hasNameTr) {
      const shiftHintAr = row.missingLeadingColumns
        ? ` (تم لصق الصف بدون الأعمدة الـ ${row.missingLeadingColumns} الأولى: القسم الفرعي، الاسم العربي، الاسم التركي — يرجى تحديد الصف من العمود A)`
        : '';
      const shiftHintTr = row.missingLeadingColumns
        ? ` (İlk ${row.missingLeadingColumns} sütun eksik — lütfen A sütunundan itibaren kopyalayın)`
        : '';
      rowErrors.push({
        rowNumber: rowNum,
        sku: row.sku || `الصف ${rowNum}`,
        field: 'nameAr',
        messageAr: `SKU ${row.sku || rowNum}: اسم المنتج مفقود (بالعربية والتركية).${shiftHintAr}`,
        messageTr: `SKU ${row.sku || rowNum}: Ürün adı eksik (Arapça ve Türkçe).${shiftHintTr}`
      });
    }

    // 4. إذا وُجد أحد الاسمين فقط، نُبقي الآخر مهيأً لمرحلة الترجمة والتدقيق بالذكاء الاصطناعي
    if (!hasNameAr && hasNameTr) {
      row.nameAr = row.nameTr.trim();
    }
    if (!hasNameTr && hasNameAr) {
      row.nameTr = row.nameAr.trim();
    }

    // 5. السعر: للمنتج العادي والمتغير أكبر من صفر (> 0)، أما المنتج الأب (-SERIES / parent) ومتغيرات التجربة المجانية (-TRIAL) فيُسمح أن يكون 0
    const isParentRow = row.productType === 'parent' || cleanSku.endsWith('-SERIES');
    const isTrialRow =
      cleanSku.endsWith('-TRIAL') ||
      Boolean(row.nameAr && row.nameAr.includes('تجربة مجانية')) ||
      Boolean(row.nameTr && row.nameTr.toLowerCase().includes('ücretsiz deneme'));
    if (
      row.price === undefined ||
      row.price === null ||
      isNaN(row.price) ||
      (!isParentRow && !isTrialRow && row.price <= 0) ||
      ((isParentRow || isTrialRow) && row.price < 0) ||
      row.price > 1000000
    ) {
      rowErrors.push({
        rowNumber: rowNum,
        sku: row.sku || `الصف ${rowNum}`,
        field: 'price',
        messageAr: `SKU ${row.sku || rowNum}: السعر غير صالح (يرجى إدخال سعر بين 1 و 1,000,000).`,
        messageTr: `SKU ${row.sku || rowNum}: Fiyat geçersiz (1 ile 1.000.000 arasında olmalıdır).`
      });
    }

    // 6. العملة صحيحة
    if (row.rawPriceStr) {
      const hasInvalidCurrency = /[a-zA-Z]{3,}/.test(row.rawPriceStr) && 
        !/(TRY|TL|USD|EUR)/i.test(row.rawPriceStr);
      if (hasInvalidCurrency) {
        rowErrors.push({
          rowNumber: rowNum,
          sku: row.sku || `الصف ${rowNum}`,
          field: 'currency',
          messageAr: `SKU ${row.sku || rowNum}: رمز العملة غير صالح أو غير مدعوم.`,
          messageTr: `SKU ${row.sku || rowNum}: Geçersiz para birimi sembolü.`
        });
      }
    }

    // 7. Category موجودة (إذا كانت مفقودة، يتم تعيين القسم 1 افتراضياً)
    const catExists = CATEGORIES.some(c => c.id === row.catId);
    if (!row.catId || !catExists) {
      row.catId = 1; // Default to main category 1
    }

    // 8. الصورة (يجب أن تبدأ بـ https:// أو مسار محلي؛ إذا كانت مفقودة تبقى فارغة ليظهر إطار المتجر الأنيق بدون صور افتراضية عشوائية)
    const existingForImage = cleanSku ? resolveExistingBySku(cleanSku) : undefined;
    const defaultPlaceholderImg = '';
    if (!row.image || !row.image.trim()) {
      row.image = existingForImage?.image || defaultPlaceholderImg;
    } else {
      const img = row.image.trim().replace(/^http:\/\//i, 'https://');
      const isValidImg = img.startsWith('https://') || img.startsWith('/') || img.startsWith('data:image/');
      row.image = isValidImg ? img : defaultPlaceholderImg;
    }

    // 9. Variant SKU فريد
    if (row.productType === 'variant') {
      if (!row.parentSku || !row.parentSku.trim() || row.parentSku === '-') {
        rowErrors.push({
          rowNumber: rowNum,
          sku: row.sku || `الصف ${rowNum}`,
          field: 'variant',
          messageAr: `SKU ${row.sku || rowNum}: كود المتغير (Variant SKU) يجب أن يرتبط بكود منتج أب (Parent SKU).`,
          messageTr: `SKU ${row.sku || rowNum}: Varyant ürünü için ana ürün kodu (Parent SKU) gereklidir.`
        });
      } else if (cleanSku === row.parentSku.trim().toUpperCase()) {
        rowErrors.push({
          rowNumber: rowNum,
          sku: row.sku,
          field: 'variant',
          messageAr: `SKU ${row.sku}: كود المتغير (Variant SKU) لا يمكن أن يطابق كود المنتج الأب.`,
          messageTr: `SKU ${row.sku}: Varyant SKU'su ana ürün ile aynı olamaz.`
        });
      }
    }

    // 10. Stock رقم صحيح
    if (row.stock !== undefined && row.stock !== null) {
      if (isNaN(row.stock) || row.stock < 0 || !Number.isInteger(row.stock)) {
        rowErrors.push({
          rowNumber: rowNum,
          sku: row.sku || `الصف ${rowNum}`,
          field: 'stock',
          messageAr: `SKU ${row.sku || rowNum}: كمية المخزون (Stock) يجب أن تكون رقماً صحيحاً (0 أو أكثر).`,
          messageTr: `SKU ${row.sku || rowNum}: Stok miktarı 0 veya daha büyük bir tam sayı olmalıdır.`
        });
      }
    }

    if (rowErrors.length > 0) {
      errors.push(...rowErrors);
      diffs.push({
        rowNumber: rowNum,
        type: 'error',
        sku: row.sku || 'N/A',
        nameAr: row.nameAr || 'غير محدد',
        nameTr: row.nameTr || 'Belirtilmemiş',
        row,
        isDuplicateSku: isDuplicateSkuInBatch,
        duplicateNoteAr,
        duplicateNoteTr,
        errors: rowErrors
      });
    } else {
      // Row is valid (including duplicate SKUs which are preserved with unique IDs on commit)
      validRowsToCommit.push(row);

      const existing = (!isDuplicateSkuInBatch && cleanSku) ? resolveExistingBySku(cleanSku) : undefined;
      if (existing) {
        const priceChanged = Boolean(row.price && Number(row.price) !== Number(existing.price));
        if (priceChanged) updatedPricesCount++;

        const imageChanged = Boolean(row.image && row.image.trim() !== (existing.image || '').trim());
        if (imageChanged) updatedImagesCount++;

        diffs.push({
          rowNumber: rowNum,
          type: 'update',
          sku: row.sku,
          nameAr: row.nameAr,
          nameTr: row.nameTr,
          row,
          existingProduct: existing,
          priceChanged,
          oldPrice: existing.price,
          newPrice: row.price,
          imageChanged,
          oldImage: existing.image,
          newImage: row.image,
          isDuplicateSku: isDuplicateSkuInBatch,
          duplicateNoteAr,
          duplicateNoteTr,
          errors: []
        });
      } else {
        newProductsCount++;
        diffs.push({
          rowNumber: rowNum,
          type: 'new',
          sku: row.sku,
          nameAr: row.nameAr,
          nameTr: row.nameTr,
          row,
          isDuplicateSku: isDuplicateSkuInBatch,
          duplicateNoteAr,
          duplicateNoteTr,
          errors: []
        });
      }
    }
  });

  return {
    totalRows: rows.length,
    validRowsCount: validRowsToCommit.length,
    newProductsCount,
    updatedPricesCount,
    updatedImagesCount,
    errorsCount: errors.length,
    duplicateSkusCount,
    duplicateSkuWarnings,
    diffs,
    errors,
    validRowsToCommit
  };
};

/**
 * RFC-4180 quote-aware TSV parser for direct Google Sheets / Excel clipboard paste.
 * Correctly preserves multi-line quoted cells and embedded quotes/commas without swallowing rows.
 */
const parseTsvQuoteAware = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"') {
        if (next === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"' && field.length === 0) {
        inQuotes = true;
      } else if (ch === '\t') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r') {
        if (next === '\n') i++;
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = '';
      } else if (ch === '\n') {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  row.push(field.trim());
  if (row.some((c) => c !== '')) {
    rows.push(row);
  }
  return rows;
};

/**
 * Parse raw CSV or TSV string into structured rows
 */
export const parseRawCsvText = (text: string): { rows: ProductExcelRow[]; errors: string[]; skippedRows: SkippedExcelRow[]; rawTotalRows: number } => {
  if (!text || typeof text !== 'string' || !text.trim()) {
    return { rows: [], errors: ['النص المنسوخ فارغ أو غير صالح'], skippedRows: [], rawTotalRows: 0 };
  }

  // Strip BOM and outer newlines only — NEVER .trim() because leading \t represents an empty first column
  const cleanText = text.replace(/^\uFEFF/, '').replace(/^[\r\n]+|[\r\n]+$/g, '');

  // Prefer deterministic quote-aware TSV parser when pasted from Google Sheets / Excel (contains tabs)
  if (cleanText.includes('\t')) {
    const matrix = parseTsvQuoteAware(cleanText);
    if (matrix.length > 0) {
      return parse2DArrayToRows(matrix);
    }
  }

  try {
    const wb = XLSX.read(cleanText, { type: 'string', raw: true });
    const firstSheetName = wb.SheetNames[0];
    if (!firstSheetName) {
      return { rows: [], errors: ['لم يتم العثور على أي جدول في البيانات المدخلة'], skippedRows: [], rawTotalRows: 0 };
    }
    const ws = wb.Sheets[firstSheetName];
    const data: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    return parse2DArrayToRows(data);
  } catch (err: any) {
    console.error('Error parsing CSV with XLSX, fallback to lines:', err);
    const rawLines = cleanText.split(/\r\n|\n/);
    const delimiter = rawLines[0]?.includes('\t') ? '\t' : (rawLines[0]?.includes(';') ? ';' : ',');
    const splitLine = (line: string): string[] => {
      if (delimiter === '\t') return line.split('\t').map(s => s.trim().replace(/^"|"$/g, '').replace(/""/g, '"'));
      const pattern = delimiter === ';' ? /;(?=(?:(?:[^"]*"){2})*[^"]*$)/ : /,(?=(?:(?:[^"]*"){2})*[^"]*$)/;
      return line.split(pattern).map(col => col.replace(/^"|"$/g, '').replace(/""/g, '"').trim());
    };
    const matrix = rawLines.map(splitLine);
    return parse2DArrayToRows(matrix);
  }
};

/**
 * Parse uploaded File (.xlsx, .xls, .csv, .tsv, .txt)
 */
export const parseExcelFile = async (file: File): Promise<{ rows: ProductExcelRow[]; errors: string[]; sheetNames: string[]; skippedRows: SkippedExcelRow[]; rawTotalRows: number }> => {
  try {
    const isBinaryExcel = file.name.endsWith('.xlsx') || file.name.endsWith('.xls') || file.type.includes('spreadsheet') || file.type.includes('excel');

    if (isBinaryExcel) {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const sheetNames = wb.SheetNames;
      if (sheetNames.length === 0) {
        return { rows: [], errors: ['الملف لا يحتوي على أي ورقة عمل'], sheetNames: [], skippedRows: [], rawTotalRows: 0 };
      }

      // Iterate over ALL sheets in the workbook and merge every valid product sheet (Sheets 1..N)
      const allRows: ProductExcelRow[] = [];
      const allSkippedRows: SkippedExcelRow[] = [];
      const fallbackErrors: string[] = [];
      let totalRawRows = 0;

      for (const sheetName of sheetNames) {
        const ws = wb.Sheets[sheetName];
        if (!ws) continue;
        const data: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
        if (!data || data.length === 0) continue;

        const parsed = parse2DArrayToRows(data);
        if (parsed.rows.length > 0) {
          allRows.push(...parsed.rows);
          allSkippedRows.push(...parsed.skippedRows);
          totalRawRows += parsed.rawTotalRows;
        } else if (parsed.errors.length > 0) {
          fallbackErrors.push(...parsed.errors);
        }
      }

      const finalErrors = allRows.length > 0 ? [] : fallbackErrors;
      return {
        rows: allRows,
        errors: finalErrors,
        sheetNames,
        skippedRows: allSkippedRows,
        rawTotalRows: totalRawRows
      };
    } else {
      // Text CSV / TSV
      const text = await file.text();
      const { rows, errors, skippedRows, rawTotalRows } = parseRawCsvText(text);
      return { rows, errors, sheetNames: ['Default'], skippedRows, rawTotalRows };
    }
  } catch (err: any) {
    console.error('File parsing error:', err);
    return { rows: [], errors: [`فشل قراءة الملف: ${err.message || 'تنسيق غير مدعوم'}`], sheetNames: [], skippedRows: [], rawTotalRows: 0 };
  }
};

/**
 * Fetch and parse a Google Sheets document directly via URL with 30s timeout
 */
export const fetchGoogleSheetCsv = async (sheetUrl: string, timeoutMs: number = 30000): Promise<{ rows: ProductExcelRow[]; errors: string[]; rawText?: string; skippedRows?: SkippedExcelRow[]; rawTotalRows?: number }> => {
  const cleanUrl = (sheetUrl || '').trim();
  if (!cleanUrl) {
    return { rows: [], errors: ['لم يتم إدخال رابط أو معرف جدول Google Sheets. يرجى إدخال الرابط أولاً.'] };
  }
  const sheetIdMatch = cleanUrl.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9-_]+)/);
  const sheetId = sheetIdMatch ? sheetIdMatch[1] : (/^[a-zA-Z0-9-_]{30,60}$/.test(cleanUrl) ? cleanUrl : '');
  if (!sheetId) {
    return { rows: [], errors: ['رابط Google Sheets غير صالح. يرجى التأكد من نسخ رابط جدول صحيح.'] };
  }
  const gidMatch = cleanUrl.match(/[#&?]gid=([0-9]+)/);
  const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '';

  // 1. First attempt: Direct ultra-fast Google Visualization (GViz) CSV endpoint (< 300ms)
  try {
    const directUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${gidParam}`;
    const directCtrl = new AbortController();
    const directTimeout = setTimeout(() => directCtrl.abort(), 6000);
    const directResp = await fetch(directUrl, { signal: directCtrl.signal }).finally(() => clearTimeout(directTimeout));
    if (directResp.ok) {
      const directCsv = await directResp.text();
      if (directCsv && directCsv.trim().length > 20 && !directCsv.includes('<!DOCTYPE html') && !directCsv.includes('<html')) {
        const { rows, errors, skippedRows, rawTotalRows } = parseRawCsvText(directCsv);
        if (rows.length > 0) {
          return { rows, errors, rawText: directCsv, skippedRows, rawTotalRows };
        }
      }
    }
  } catch (directErr: any) {
    console.log('Direct client GViz fetch note:', directErr?.message || directErr);
  }

  // 2. Second attempt: Direct Export CSV endpoint
  try {
    const exportUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv${gidParam}`;
    const expCtrl = new AbortController();
    const expTimeout = setTimeout(() => expCtrl.abort(), 6000);
    const expResp = await fetch(exportUrl, { signal: expCtrl.signal }).finally(() => clearTimeout(expTimeout));
    if (expResp.ok) {
      const expCsv = await expResp.text();
      if (expCsv && expCsv.trim().length > 20 && !expCsv.includes('<!DOCTYPE html') && !expCsv.includes('<html')) {
        const { rows, errors, skippedRows, rawTotalRows } = parseRawCsvText(expCsv);
        if (rows.length > 0) {
          return { rows, errors, rawText: expCsv, skippedRows, rawTotalRows };
        }
      }
    }
  } catch (expErr: any) {
    console.log('Direct export CSV note:', expErr?.message || expErr);
  }

  // 3. Third attempt: Resilient server-side proxy
  try {
    const proxyCtrl = new AbortController();
    const proxyTimeout = setTimeout(() => proxyCtrl.abort(), 12000);
    const response = await authFetch('/api/proxy-sheet-csv', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: cleanUrl }),
      signal: proxyCtrl.signal
    }).finally(() => clearTimeout(proxyTimeout));

    if (response.ok) {
      const data = await response.json();
      if (data.success && data.csvText) {
        const { rows, errors, skippedRows, rawTotalRows } = parseRawCsvText(data.csvText);
        if (rows.length > 0) {
          return { rows, errors, rawText: data.csvText, skippedRows, rawTotalRows };
        }
      }
    }
  } catch (proxyErr: any) {
    console.warn('Proxy fetch note:', proxyErr?.message || proxyErr);
  }

  return {
    rows: [],
    errors: ['تعذر جلب بيانات جدول Google Sheets. يرجى التأكد من أن إذن مشاركة الجدول مضبوط على: "أي شخص لديه الرابط يمكنه العرض" (Anyone with the link can view).']
  };
};

export const generateOrdersXlsxBlob = (orders: Order[], products: Product[] = PRODUCTS_DB): Blob => {
  const headers = [
    'رقم الطلب (Order ID)',
    'اسم العميل',
    'رقم الهاتف',
    'البريد الإلكتروني',
    'المدينة',
    'المنطقة / الحي',
    'العنوان التفصيلي',
    'تاريخ ووقت الطلب',
    'حالة الطلب',
    'حالة الدفع',
    'عدد الأصناف',
    'تفاصيل المنتجات والكميات',
    'إجمالي الطلب (₺TRY)',
    'إجمالي التكلفة التقديرية (₺TRY)',
    'صافي الأرباح التقديرية (₺TRY)',
    'شركة الشحن / المندوب',
    'رقم التتبع',
    'ملاحظات العميل'
  ];

  const data: any[][] = [headers];

  const statusMap: Record<string, string> = {
    received: 'تم الاستلام',
    review: 'قيد المراجعة والتصميم',
    production: 'قيد الطباعة والإنتاج',
    packaging: 'قيد التجهيز والتغليف',
    delivery: 'جاري التوصيل مع المندوب',
    delivered: 'تم التسليم بنجاح'
  };

  const paymentMap: Record<string, string> = {
    paid: 'تم الدفع',
    pending: 'بانتظار الدفع / دفع عند الاستلام'
  };

  orders.forEach((ord) => {
    let estCost = 0;
    const itemsSummary = (ord.items || []).map((item) => {
      const p = products.find(prod => prod.id === item.productId);
      const unitCost = p?.costPriceTRY || 0;
      estCost += unitCost * (item.quantity || 1);
      return `${item.productName || item.productId} (x${item.quantity || 1}) - ${item.price}₺`;
    }).join(' | ');

    const totalRevenue = ord.totalAmount || 0;
    const netProfit = totalRevenue > 0 && estCost > 0 ? totalRevenue - estCost : 0;

    data.push([
      ord.id || '',
      ord.customerName || '',
      ord.customerPhone || '',
      ord.customerEmail || '',
      ord.city || '',
      ord.district || ord.neighborhood || '',
      ord.detailedAddress || ord.street || '',
      ord.date || '',
      statusMap[ord.status] || ord.status || '',
      paymentMap[ord.paymentStatus] || ord.paymentStatus || '',
      (ord.items || []).length,
      itemsSummary,
      totalRevenue,
      estCost > 0 ? Math.round(estCost) : '-',
      netProfit > 0 ? Math.round(netProfit) : '-',
      ord.driverName || ord.shippingCarrier || 'مندوب المطبعة',
      ord.trackingNumber || '-',
      ord.note || ''
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = [
    { wch: 16 }, // ID
    { wch: 22 }, // Name
    { wch: 16 }, // Phone
    { wch: 22 }, // Email
    { wch: 14 }, // City
    { wch: 16 }, // District
    { wch: 30 }, // Address
    { wch: 20 }, // Date
    { wch: 20 }, // Status
    { wch: 16 }, // Payment
    { wch: 12 }, // Items count
    { wch: 45 }, // Items summary
    { wch: 16 }, // Total
    { wch: 18 }, // Cost
    { wch: 18 }, // Profit
    { wch: 20 }, // Carrier
    { wch: 16 }, // Tracking
    { wch: 30 }  // Note
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'سجل الطلبات والمبيعات');
  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
};

/**
 * 3. Generate Users XLSX Blob (دليل العملاء والمستخدمين)
 */
export const generateUsersXlsxBlob = (users: User[], orders: Order[] = []): Blob => {
  const headers = [
    'معرف العميل (User ID)',
    'اسم العميل',
    'رقم الهاتف',
    'البريد الإلكتروني',
    'المدينة',
    'الحي / المنطقة',
    'العنوان التفصيلي',
    'نوع الحساب',
    'تاريخ التسجيل',
    'عدد الطلبات',
    'إجمالي المشتريات (₺TRY)',
    'نقاط الولاء',
    'الرقم الضريبي'
  ];

  const data: any[][] = [headers];

  users.forEach((u) => {
    const userOrders = orders.filter(o => 
      (o.customerEmail && u.email && o.customerEmail.toLowerCase() === u.email.toLowerCase()) ||
      (o.customerPhone && u.phone && o.customerPhone.replace(/\s+/g, '') === u.phone.replace(/\s+/g, ''))
    );
    const totalSpent = userOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);

    data.push([
      u.id || '',
      u.name || '',
      u.phone || '',
      u.email || '',
      u.city || '',
      u.district || u.neighborhood || '',
      u.address || '',
      u.isAdmin ? 'مدير نظام' : (u.isWhiteSeller ? 'تاجر جملة' : 'عميل متجر'),
      u.createdAt || '',
      userOrders.length,
      Math.round(totalSpent),
      u.loyaltyPoints || 0,
      u.taxId || ''
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = [
    { wch: 18 }, // ID
    { wch: 22 }, // Name
    { wch: 16 }, // Phone
    { wch: 24 }, // Email
    { wch: 14 }, // City
    { wch: 16 }, // District
    { wch: 30 }, // Address
    { wch: 16 }, // Role
    { wch: 18 }, // Registered
    { wch: 12 }, // Orders count
    { wch: 18 }, // Total spent
    { wch: 12 }, // Points
    { wch: 16 }  // Tax
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'قاعدة بيانات العملاء');
  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
};

/**
 * 4. Generate Expenses & Purchases XLSX Blob (المشتريات والمصروفات)
 */
export const generateExpensesPurchasesXlsxBlob = (
  expenses: any[] = [],
  orders: Order[] = [],
  products: Product[] = PRODUCTS_DB
): Blob => {
  const headers = [
    'رقم السجل (ID)',
    'التاريخ',
    'نوع الحركة',
    'البند / التصنيف',
    'البيان والوصف',
    'المورد / الجهة المستلمة',
    'المبلغ الإجمالي (₺TRY)',
    'المبلغ بالدولار ($USD)',
    'ضريبة KDV',
    'رقم الفاتورة / الإيصال',
    'ملاحظات'
  ];

  const data: any[][] = [headers];

  // Custom expenses if recorded
  expenses.forEach((exp, idx) => {
    data.push([
      exp.id || `EXP-${idx + 1}`,
      exp.date || '',
      exp.type || 'مصروفات تشغيلية',
      exp.category || 'مواد خام / أحبار / ورق',
      exp.description || '',
      exp.supplier || exp.vendor || '',
      exp.amountTRY || exp.amount || 0,
      exp.amountUSD || 0,
      exp.tax || '%18',
      exp.invoiceRef || '',
      exp.notes || ''
    ]);
  });

  // Also extract known suppliers from products as procurement base
  const suppliersMap = new Map<string, { count: number; totalCost: number }>();
  products.forEach(p => {
    if (p.supplier) {
      const existing = suppliersMap.get(p.supplier) || { count: 0, totalCost: 0 };
      existing.count++;
      existing.totalCost += (p.costPriceTRY || 0);
      suppliersMap.set(p.supplier, existing);
    }
  });

  if (expenses.length === 0) {
    suppliersMap.forEach((val, sup) => {
      data.push([
        `SUP-${sup}`,
        new Date().toISOString().split('T')[0],
        'عقد توريد مطبعة / مواد',
        'مشتريات خامات ومطبوعات',
        `توريد لـ ${val.count} صنف ومنتج`,
        sup,
        val.totalCost,
        '-',
        'شامل KDV',
        '-',
        'سجل توريد معتمد'
      ]);
    });
  }

  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 14 },
    { wch: 20 },
    { wch: 22 },
    { wch: 30 },
    { wch: 22 },
    { wch: 18 },
    { wch: 16 },
    { wch: 14 },
    { wch: 20 },
    { wch: 25 }
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'المشتريات والمصروفات');
  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
};

/**
 * 5. Generate Master Business Backup XLSX (ملف إكسل الأعمال الشامل 5 في 1 متضمنا الموردين والتكاليف)
 */
export const buildMasterBusinessBackupWorkbook = (
  products: Product[] = [],
  orders: Order[] = [],
  users: User[] = [],
  expenses: any[] = [],
  categories: Category[] = CATEGORIES
): XLSX.WorkBook => {
  const wb = XLSX.utils.book_new();
  const safeProducts = Array.isArray(products) && products.length > 0 ? products : (PRODUCTS_DB || []);
  const safeOrders = Array.isArray(orders) ? orders : [];
  const safeUsers = Array.isArray(users) ? users : [];
  const safeExpenses = Array.isArray(expenses) ? expenses : [];
  const safeCategories = Array.isArray(categories) && categories.length > 0 ? categories : (CATEGORIES || []);

  // Tab 1: Products & Variants with accurate supplier cost & selling prices
  const prodData: any[][] = [EXCEL_COLUMNS];
  const sortedProducts = [...safeProducts].sort((a, b) => (a.catId || 0) - (b.catId || 0));
  let currentCatId: number | null = null;

  sortedProducts.forEach((p) => {
    if (!p) return;
    if (p.catId && p.catId !== currentCatId) {
      currentCatId = p.catId;
      const cat = safeCategories.find(c => c.id === currentCatId);
      if (cat) {
        const bannerRow = Array(EXCEL_COLUMNS.length).fill('');
        bannerRow[0] = `--- ${cat.id} ${cat.nameTr || ''} (${cat.nameAr || ''}) ---`;
        prodData.push(bannerRow);
      }
    }

    const sku = p.sku || p.id || '';
    const isParentProd = p.productType === 'parent' || Boolean(p.variants && p.variants.length > 0) || sku.toUpperCase().endsWith('-SERIES');
    const parentSku = p.parentSku || '';
    const productType = p.productType === 'variant' || p.parentSku ? 'متغير' : (isParentProd ? 'أب' : 'منتج');
    const unitNote = p.unitNote || (p.pricingMode === 'area' ? 'm²' : 'Adet');
    const keywordsStr = Array.isArray(p.keywords) ? p.keywords.join(', ') : (p.keywords || '');
    const effective = calculateEffectiveCost(p);
    const mainCatName = safeCategories.find(c => c.id === p.catId)?.nameAr || '';
    const supPrimary = p.supplier || effective.bestSupplier || '';

    const specsStr = Array.isArray(p.specifications) ? p.specifications.join(' | ') : (p.specifications || '');
    const fileInstStr = Array.isArray(p.fileInstructions) ? p.fileInstructions.join(' | ') : (p.fileInstructions || '');
    const shipInfoStr = Array.isArray(p.shippingInfo) ? p.shippingInfo.join(' | ') : (p.shippingInfo || '');

    const badgesList: string[] = [];
    if (p.marketingBadges) {
      badgesList.push(p.marketingBadges);
    } else {
      if (p.freeShipping) badgesList.push('شحن مجاني');
      if (p.hasCoupon) badgesList.push('كوبون خصم');
      if (p.isAdvantageous) badgesList.push('عرض مميز');
    }
    const badgesStr = badgesList.length > 0 ? badgesList.join(' | ') : 'عادي';

    prodData.push([
      resolveEnrichedSubCatTreePath(p),                                             // 1: القسم الفرعي
      p.nameAr || '',                                                               // 2: اسم المنتج (العربي)
      p.nameTr || '',                                                               // 3: اسم المنتج (التركي)
      sku,                                                                          // 4: كود المنتج (SKU)
      parentSku,                                                                    // 5: كود المنتج الأب (Parent SKU)
      productType,                                                                  // 6: نوع المنتج (أب / متغير)
      p.ebat || '',                                                                 // 7: المقاس (Ebat)
      unitNote,                                                                     // 8: الوحدة/ملاحظة القياس
      p.material || '',                                                             // 9: المادة
      p.price ?? 0,                                                                 // 10: سعر المبيع (₺TRY)
      p.costPriceTRY ?? 0,                                                          // 11: سعر التكلفة (₺TRY)
      p.costPriceUSD ?? 0,                                                          // 12: سعر التكلفة ($USD)
      p.supplierTurmatsanCostTRY ?? 0,                                              // 13: سعر Turmatsan (₺)
      p.supplierSentezCostTRY ?? 0,                                                 // 14: سعر SENTEZ (₺)
      p.supplierToramanCostTRY ?? 0,                                                // 15: سعر Toraman (₺)
      p.supplierVinilturkCostTRY ?? 0,                                              // 16: سعر Vinilturk (₺)
      p.supplierVinilturkCostUSD ?? 0,                                              // 17: سعر Vinilturk ($)
      p.supplierTeknobaskiCostTRY ?? 0,                                             // 18: سعر teknobaski (₺)
      p.supplierTeknobaskiCostUSD ?? 0,                                             // 19: سعر teknobaski ($)
      p.supplierPrestijCostTRY ?? 0,                                                // 20: سعر Prestij (₺)
      p.supplierPrestijCostUSD ?? 0,                                                // 21: سعر Prestij ($)
      p.supplierRifCostTRY ?? 0,                                                    // 22: سعر rif(₺)
      p.supplierRifCostUSD ?? 0,                                                    // 23: سعر rif($)
      p.prepTime || '',                                                             // 24: وقت التحضير
      p.weightKg ?? '',                                                             // 25: الوزن (كغ)
      p.descAr || '',                                                               // 26: الوصف والمواصفات الأساسية (SEO)
      p.seoTitle || (p.nameAr ? `${p.nameAr} | علاء ريكلام` : ''),                 // 27: SEO Title
      keywordsStr,                                                                  // 28: الكلمات المفتاحية (SEO Keywords)
      p.seoMetaDesc || '',                                                          // 29: وصف الميتا لمحركات البحث
      p.image || '',                                                                // 30: رابط الصورة
      supPrimary,                                                                   // 31: المورد
      p.internalNotes || '',                                                        // 32: ملاحظات داخلية
      p.printType || mainCatName || '',                                             // 33: نوع المطبوعات
      p.expandedDescAr || '',                                                       // 34: الوصف الموسّع والشامل للمنتج
      specsStr,                                                                     // 35: المواصفات الفنية الخاصة بالمنتج
      fileInstStr,                                                                  // 36: تعليمات وتجهيز الملفات
      shipInfoStr,                                                                  // 37: معلومات الإنتاج والشحن
      p.devNotes || '',                                                             // 38: ملاحظة البرمجة في المتجر
      badgesStr                                                                     // 39: شارات العرض والتسويق
    ]);

    // Also include variants for full completeness (with exact 39-column alignment)
    if (p.variants && Array.isArray(p.variants) && p.variants.length > 0) {
      p.variants.forEach((v) => {
        if (!v) return;
        const vSku = v.sku || `${sku}-${v.id}`;
        const vUnitNote = v.unitNote || (v.pricingMode === 'area' ? 'm²' : 'Adet');
        const vEff = calculateEffectiveCost(v);
        const vSupPrimary = v.supplier || p.supplier || vEff.bestSupplier || supPrimary;

        const vSpecsStr = v.specifications ? (Array.isArray(v.specifications) ? v.specifications.join(' | ') : v.specifications) : specsStr;
        const vFileInstStr = v.fileInstructions ? (Array.isArray(v.fileInstructions) ? v.fileInstructions.join(' | ') : v.fileInstructions) : fileInstStr;
        const vShipInfoStr = v.shippingInfo ? (Array.isArray(v.shippingInfo) ? v.shippingInfo.join(' | ') : v.shippingInfo) : shipInfoStr;
        const rawVarNameAr = v.nameAr || p.nameAr || '';
        const formattedVarNameAr = rawVarNameAr.startsWith('⬅') ? rawVarNameAr : `⬅️ ${rawVarNameAr}`;

        prodData.push([
          resolveEnrichedSubCatTreePath(p),                                             // 1: القسم الفرعي
          formattedVarNameAr,                                                           // 2: اسم المنتج (العربي)
          v.nameTr || p.nameTr || '',                                                   // 3: اسم المنتج (التركي)
          vSku,                                                                         // 4: كود المنتج (SKU)
          sku,                                                                          // 5: كود المنتج الأب (Parent SKU)
          'متغير',                                                                      // 6: نوع المنتج (أب / متغير)
          v.ebat || p.ebat || '',                                                       // 7: المقاس (Ebat)
          vUnitNote,                                                                    // 8: الوحدة/ملاحظة القياس
          v.material || p.material || '',                                               // 9: المادة
          v.price ?? p.price ?? 0,                                                      // 10: سعر المبيع (₺TRY)
          v.costPriceTRY ?? p.costPriceTRY ?? 0,                                        // 11: سعر التكلفة (₺TRY)
          v.costPriceUSD ?? p.costPriceUSD ?? 0,                                        // 12: سعر التكلفة ($USD)
          v.supplierTurmatsanCostTRY ?? p.supplierTurmatsanCostTRY ?? 0,                // 13: Turmatsan (₺)
          v.supplierSentezCostTRY ?? p.supplierSentezCostTRY ?? 0,                      // 14: SENTEZ (₺)
          v.supplierToramanCostTRY ?? p.supplierToramanCostTRY ?? 0,                    // 15: Toraman (₺)
          v.supplierVinilturkCostTRY ?? p.supplierVinilturkCostTRY ?? 0,                // 16: Vinilturk (₺)
          v.supplierVinilturkCostUSD ?? p.supplierVinilturkCostUSD ?? 0,                // 17: Vinilturk ($)
          v.supplierTeknobaskiCostTRY ?? p.supplierTeknobaskiCostTRY ?? 0,              // 18: teknobaski (₺)
          v.supplierTeknobaskiCostUSD ?? p.supplierTeknobaskiCostUSD ?? 0,              // 19: teknobaski ($)
          v.supplierPrestijCostTRY ?? p.supplierPrestijCostTRY ?? 0,                    // 20: Prestij (₺)
          v.supplierPrestijCostUSD ?? p.supplierPrestijCostUSD ?? 0,                    // 21: Prestij ($)
          v.supplierRifCostTRY ?? p.supplierRifCostTRY ?? 0,                            // 22: rif(₺)
          v.supplierRifCostUSD ?? p.supplierRifCostUSD ?? 0,                            // 23: rif($)
          v.prepTime || p.prepTime || '',                                               // 24: وقت التحضير
          v.weightKg ?? p.weightKg ?? '',                                               // 25: الوزن (كغ)
          v.descAr || p.descAr || '',                                                   // 26: الوصف والمواصفات الأساسية (SEO)
          v.seoTitle || p.seoTitle || '',                                               // 27: SEO Title
          keywordsStr,                                                                  // 28: الكلمات المفتاحية
          v.seoMetaDesc || p.seoMetaDesc || '',                                         // 29: وصف الميتا
          v.image || p.image || '',                                                     // 30: رابط الصورة
          vSupPrimary,                                                                  // 31: المورد
          v.internalNotes || p.internalNotes || '',                                     // 32: ملاحظات داخلية
          v.printType || p.printType || mainCatName || '',                              // 33: نوع المطبوعات
          v.expandedDescAr || p.expandedDescAr || '',                                   // 34: الوصف الموسّع
          vSpecsStr,                                                                    // 35: المواصفات الفنية
          vFileInstStr,                                                                 // 36: تعليمات الملفات
          vShipInfoStr,                                                                 // 37: معلومات الشحن
          v.devNotes || p.devNotes || '',                                               // 38: ملاحظة البرمجة
          badgesStr                                                                     // 39: شارات التسويق
        ]);
      });
    }
  });
  const wsProd = XLSX.utils.aoa_to_sheet(prodData);
  XLSX.utils.book_append_sheet(wb, wsProd, '1- المنتجات والأسعار والتكاليف');

  // Tab 2: Dedicated Suppliers & Cost Comparison Matrix
  const supMatrixHeaders = [
    'اسم المورد',
    'اسم المنتج / الخامة',
    'كود الصنف SKU',
    'التصنيف الرئيسي',
    'سعر التكلفة (₺TRY)',
    'سعر التكلفة ($USD)',
    'سعر البيع للجمهور (₺TRY)',
    'هامش الربح المتوقع للوحدة (₺TRY)',
    'نسبة هامش الربح %',
    'حالة المورد',
    'ملاحظات التوريد والجودة'
  ];
  const supMatrixData: any[][] = [supMatrixHeaders];

  // Populate supplier rows from all products and variants
  safeProducts.forEach(p => {
    if (!p) return;
    const mainCat = safeCategories.find(c => c.id === p.catId)?.nameAr || '';
    const sellingPrice = p.price || 0;

    // Supplier 1
    if (p.supplier1Name || p.supplier1CostTRY) {
      const costTRY = p.supplier1CostTRY || 0;
      const profitTRY = sellingPrice > 0 && costTRY > 0 ? (sellingPrice - costTRY) : 0;
      const marginPct = sellingPrice > 0 && costTRY > 0 ? ((profitTRY / sellingPrice) * 100).toFixed(1) + '%' : '';
      supMatrixData.push([
        p.supplier1Name || 'مورد 1',
        p.nameAr || '',
        p.sku || p.id || '',
        mainCat,
        costTRY || '',
        p.costPriceUSD || '',
        sellingPrice,
        profitTRY > 0 ? profitTRY.toFixed(2) : '',
        marginPct,
        p.supplier === p.supplier1Name ? 'مورد رئيسي مفضل ⭐' : 'مورد بديل 1',
        p.internalNotes || ''
      ]);
    }

    // Supplier 2
    if (p.supplier2Name || p.supplier2CostTRY) {
      const costTRY = p.supplier2CostTRY || 0;
      const profitTRY = sellingPrice > 0 && costTRY > 0 ? (sellingPrice - costTRY) : 0;
      const marginPct = sellingPrice > 0 && costTRY > 0 ? ((profitTRY / sellingPrice) * 100).toFixed(1) + '%' : '';
      supMatrixData.push([
        p.supplier2Name || 'مورد 2',
        p.nameAr || '',
        p.sku || p.id || '',
        mainCat,
        costTRY || '',
        '',
        sellingPrice,
        profitTRY > 0 ? profitTRY.toFixed(2) : '',
        marginPct,
        p.supplier === p.supplier2Name ? 'مورد رئيسي مفضل ⭐' : 'مورد بديل 2',
        p.internalNotes || ''
      ]);
    }

    // Supplier 3
    if (p.supplier3Name || p.supplier3CostTRY) {
      const costTRY = p.supplier3CostTRY || 0;
      const profitTRY = sellingPrice > 0 && costTRY > 0 ? (sellingPrice - costTRY) : 0;
      const marginPct = sellingPrice > 0 && costTRY > 0 ? ((profitTRY / sellingPrice) * 100).toFixed(1) + '%' : '';
      supMatrixData.push([
        p.supplier3Name || 'مورد 3',
        p.nameAr || '',
        p.sku || p.id || '',
        mainCat,
        costTRY || '',
        '',
        sellingPrice,
        profitTRY > 0 ? profitTRY.toFixed(2) : '',
        marginPct,
        p.supplier === p.supplier3Name ? 'مورد رئيسي مفضل ⭐' : 'مورد بديل 3',
        p.internalNotes || ''
      ]);
    }

    // Generic Supplier if none of 1,2,3 specified but supplier/costPriceTRY exists
    if (!p.supplier1Name && !p.supplier2Name && !p.supplier3Name && (p.supplier || p.costPriceTRY)) {
      const costTRY = p.costPriceTRY || 0;
      const profitTRY = sellingPrice > 0 && costTRY > 0 ? (sellingPrice - costTRY) : 0;
      const marginPct = sellingPrice > 0 && costTRY > 0 ? ((profitTRY / sellingPrice) * 100).toFixed(1) + '%' : '';
      supMatrixData.push([
        p.supplier || 'مورد عام',
        p.nameAr || '',
        p.sku || p.id || '',
        mainCat,
        costTRY || '',
        p.costPriceUSD || '',
        sellingPrice,
        profitTRY > 0 ? profitTRY.toFixed(2) : '',
        marginPct,
        'مورد رئيسي ⭐',
        p.internalNotes || ''
      ]);
    }
  });

  const wsSup = XLSX.utils.aoa_to_sheet(supMatrixData);
  XLSX.utils.book_append_sheet(wb, wsSup, '2- دليل الموردين ومقارنة التكاليف');

  // Tab 3: Orders & Sales History
  const orderHeaders = [
    'رقم الطلب',
    'تاريخ الطلب',
    'الاسم الكامل',
    'رقم الهاتف',
    'البريد الإلكتروني',
    'الولاية (İl)',
    'المقاطعة (İlçe)',
    'المحلة (Mahalle)',
    'العنوان التفصيلي',
    'الأصناف والكميات',
    'إجمالي الطلب (₺TRY)',
    'حالة الطلب',
    'حالة الدفع',
    'طريقة الدفع',
    'المندوب',
    'ملاحظات الطلب'
  ];
  const orderData: any[][] = [orderHeaders];
  safeOrders.forEach(o => {
    if (!o) return;
    const summary = Array.isArray(o.items) ? o.items.map(i => `${i?.productName || ''} (x${i?.quantity || 1})`).join(', ') : '';
    const detailedAddr = o.detailedAddress || o.shippingAddress || o.address || '';
    orderData.push([
      o.id || '',
      o.date || '',
      o.customerName || (o as any).name || '',
      o.customerPhone || (o as any).phone || '',
      o.customerEmail || (o as any).email || '',
      o.city || '',
      o.district || '',
      o.neighborhood || '',
      detailedAddr,
      summary,
      o.totalAmount || 0,
      o.status || '',
      o.paymentStatus || '',
      o.paymentMethod || 'نقداً عند الاستلام',
      o.driverName || '',
      o.note || ''
    ]);
  });
  const wsOrder = XLSX.utils.aoa_to_sheet(orderData);
  XLSX.utils.book_append_sheet(wb, wsOrder, '3- سجل الطلبات والمبيعات');

  // Tab 4: Customers Database
  const userHeaders = [
    'معرف العميل',
    'الاسم الكامل',
    'رقم الهاتف',
    'البريد الإلكتروني',
    'الولاية (İl)',
    'المقاطعة (İlçe)',
    'المحلة (Mahalle)',
    'العنوان التفصيلي',
    'تاريخ التسجيل',
    'نوع الحساب',
    'إجمالي الطلبات',
    'إجمالي المشتريات (₺TRY)'
  ];
  const userData: any[][] = [userHeaders];
  safeUsers.forEach(u => {
    if (!u) return;
    const userOrders = safeOrders.filter(o => o && ((u.phone && o.customerPhone === u.phone) || (u.email && o.customerEmail === u.email)));
    const userTotalSpend = userOrders.reduce((sum, o) => sum + (o?.totalAmount || 0), 0);
    userData.push([
      u.id || '',
      u.name || (u as any).displayName || '',
      u.phone || '',
      u.email || '',
      u.city || '',
      u.district || '',
      u.neighborhood || '',
      u.address || '',
      u.createdAt || '',
      u.isAdmin ? 'مدير نظام' : 'عميل مسجل',
      userOrders.length,
      userTotalSpend
    ]);
  });
  const wsUser = XLSX.utils.aoa_to_sheet(userData);
  XLSX.utils.book_append_sheet(wb, wsUser, '4- دليل العملاء والمشترين');

  // Tab 5: Expenses & Operating Purchases
  const expHeaders = ['الكود', 'التاريخ', 'التصنيف', 'البيان والتفاصيل', 'المورد / الجهة', 'المبلغ (₺TRY)'];
  const expData: any[][] = [expHeaders];
  if (safeExpenses.length > 0) {
    safeExpenses.forEach((e, idx) => {
      if (!e) return;
      expData.push([e.id || `EXP-${idx+1}`, e.date || '', e.category || '', e.description || '', e.supplier || '', e.amountTRY || e.amount || 0]);
    });
  } else {
    safeProducts.filter(p => p && (p.supplier || p.supplier1Name || p.costPriceTRY)).forEach((p, idx) => {
      const sup = p.supplier || p.supplier1Name || 'مورد خامات';
      const cost = p.supplier1CostTRY || p.costPriceTRY || 0;
      expData.push([`SUP-${idx+1}`, new Date().toISOString().split('T')[0], 'تكلفة خامات ومنتجات توريد', p.nameAr || '', sup, cost]);
    });
  }
  const wsExp = XLSX.utils.aoa_to_sheet(expData);
  XLSX.utils.book_append_sheet(wb, wsExp, '5- المصروفات والمشتريات');
  applyProWorksheetFormatting(wsProd, prodData, 20);
  applyProWorksheetFormatting(wsSup, supMatrixData, 22);
  applyProWorksheetFormatting(wsOrder, orderData, 20);
  applyProWorksheetFormatting(wsUser, userData, 20);
  applyProWorksheetFormatting(wsExp, expData, 20);
  applyRtlWorkbookView(wb);

  return wb;
};

/**
 * Helper: Applies RTL workbook view so sheets open right-to-left in Excel/Google Sheets
 */
export const applyRtlWorkbookView = (wb: XLSX.WorkBook): void => {
  (wb as any).Workbook = {
    Views: [{ RTL: true }]
  };
};

/**
 * Helper: Applies frozen top row, auto-filter, RTL sheet view, and auto-calculated column widths
 */
export const applyProWorksheetFormatting = (ws: XLSX.WorkSheet, data: any[][], minColWidth: number = 14): void => {
  if (!data || data.length === 0) return;
  const colCount = data[0]?.length || 1;
  const rowCount = data.length;

  const cols: { wch: number }[] = [];
  for (let c = 0; c < colCount; c++) {
    let maxLen = minColWidth;
    for (let r = 0; r < Math.min(rowCount, 120); r++) {
      const cellVal = data[r]?.[c];
      if (cellVal !== undefined && cellVal !== null) {
        const len = String(cellVal).length;
        if (len + 4 > maxLen) maxLen = Math.min(len + 4, 48);
      }
    }
    cols.push({ wch: maxLen });
  }
  ws['!cols'] = cols;

  if (colCount > 0 && rowCount > 0) {
    const endColLetter = XLSX.utils.encode_col(colCount - 1);
    ws['!autofilter'] = { ref: `A1:${endColLetter}${rowCount}` };
  }

  (ws as any)['!freeze'] = { xSplit: 0, ySplit: 1, topLeftCell: 'A2', activePane: 'bottomLeft', state: 'frozen' };
  (ws as any)['!views'] = [{ state: 'frozen', xSplit: 0, ySplit: 1, rightToLeft: true }];
};

/**
 * 📅 6. Generate Monthly Comprehensive Report XLSX (5 Sheets: ملخص، طلبات، عملاء، منتجات، مصروفات)
 * Uses strictly Latin numerals (0-9) and raw numeric financial values.
 */
export const generateMonthlyComprehensiveReportXlsx = (
  products: Product[] = [],
  orders: Order[] = [],
  users: User[] = [],
  expenses: any[] = [],
  categories: Category[] = CATEGORIES
): Blob => {
  const wb = XLSX.utils.book_new();
  applyRtlWorkbookView(wb);

  const toLatin = (val: any): string =>
    String(val ?? '')
      .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString())
      .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d).toString());

  const formatDateLatin = (raw: any): string => {
    if (!raw) return '';
    try {
      const d = new Date(raw);
      if (isNaN(d.getTime())) return toLatin(raw);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const min = String(d.getMinutes()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
    } catch {
      return toLatin(raw);
    }
  };

  const safeProducts = Array.isArray(products) && products.length > 0 ? products : (PRODUCTS_DB || []);
  const safeOrders = Array.isArray(orders) ? orders : [];
  const safeUsers = Array.isArray(users) ? users : [];
  const safeExpenses = Array.isArray(expenses) ? expenses : [];
  const safeCategories = Array.isArray(categories) && categories.length > 0 ? categories : (CATEGORIES || []);

  const validOrders = safeOrders.filter(o => o && o.status !== 'cancelled' && (o.status as string) !== 'ملغي');
  const totalRevenueTRY = validOrders.reduce((sum, o) => sum + Number(o.totalAmount || o.totalPrice || 0), 0);
  const paidOrdersCount = validOrders.filter(o => o.paymentStatus === 'paid').length;
  const totalExpensesTRY = safeExpenses.reduce((sum, e) => sum + Number(e?.amountTRY || e?.amount || 0), 0);
  const netProfitTRY = totalRevenueTRY - totalExpensesTRY;
  const nowStr = formatDateLatin(new Date());

  // 1. Sheet: ملخص
  const summaryData: any[][] = [
    ['المؤشر المالي والتشغيلي', 'القيمة الرقمية', 'الوحدة / العملة', 'تاريخ التقرير'],
    ['إجمالي الطلبات الفعالة', Number(validOrders.length), 'طلب', nowStr],
    ['الطلبات المسددة بالكامل', Number(paidOrdersCount), 'طلب', nowStr],
    ['إجمالي الإيرادات (المبيعات)', Number(totalRevenueTRY.toFixed(2)), 'TL', nowStr],
    ['إجمالي المصروفات والمشتريات', Number(totalExpensesTRY.toFixed(2)), 'TL', nowStr],
    ['صافي الربح التقديري', Number(netProfitTRY.toFixed(2)), 'TL', nowStr],
    ['إجمالي العملاء المسجلين', Number(safeUsers.length), 'عميل', nowStr],
    ['إجمالي المنتجات في الكتالوج', Number(safeProducts.length), 'منتج', nowStr]
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryData);
  applyProWorksheetFormatting(wsSummary, summaryData, 20);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'ملخص');

  // 2. Sheet: طلبات
  const ordersData: any[][] = [[
    'رقم الطلب',
    'التاريخ',
    'اسم العميل',
    'رقم الهاتف',
    'المدينة',
    'الأصناف والكميات',
    'المبلغ الإجمالي (TL)',
    'طريقة الدفع',
    'حالة الدفع',
    'حالة الطلب',
    'المندوب'
  ]];
  safeOrders.forEach(o => {
    if (!o) return;
    const itemsStr = Array.isArray(o.items)
      ? o.items.map(i => `${i?.productName || ''} (x${Number(i?.quantity || 1)})`).join(' | ')
      : '';
    ordersData.push([
      toLatin(o.id || ''),
      formatDateLatin(o.createdAt || o.date || ''),
      o.customerName || '',
      toLatin(o.customerPhone || ''),
      o.city || '',
      toLatin(itemsStr),
      Number(o.totalAmount || o.totalPrice || 0),
      o.paymentMethod || 'نقداً عند الاستلام',
      o.paymentStatus || 'pending',
      o.status || 'received',
      o.driverName || ''
    ]);
  });
  const wsOrders = XLSX.utils.aoa_to_sheet(ordersData);
  applyProWorksheetFormatting(wsOrders, ordersData, 18);
  XLSX.utils.book_append_sheet(wb, wsOrders, 'طلبات');

  // 3. Sheet: عملاء
  const customersData: any[][] = [[
    'معرف العميل',
    'الاسم الكامل',
    'رقم الهاتف',
    'البريد الإلكتروني',
    'المدينة',
    'عدد الطلبات',
    'إجمالي المشتريات (TL)',
    'تاريخ التسجيل'
  ]];
  safeUsers.forEach(u => {
    if (!u) return;
    const custOrders = safeOrders.filter(o =>
      o && ((u.id && o.userId === u.id) || (u.phone && o.customerPhone === u.phone) || (u.email && o.customerEmail === u.email))
    );
    const totalSpent = custOrders.reduce((s, o) => s + Number(o?.totalAmount || 0), 0);
    customersData.push([
      toLatin(u.id || ''),
      u.name || '',
      toLatin(u.phone || ''),
      u.email || '',
      u.city || '',
      Number(custOrders.length),
      Number(totalSpent.toFixed(2)),
      formatDateLatin(u.createdAt || '')
    ]);
  });
  const wsCustomers = XLSX.utils.aoa_to_sheet(customersData);
  applyProWorksheetFormatting(wsCustomers, customersData, 18);
  XLSX.utils.book_append_sheet(wb, wsCustomers, 'عملاء');

  // 4. Sheet: منتجات
  const productsData: any[][] = [[
    'SKU',
    'الاسم (عربي)',
    'الاسم (تركي)',
    'التصنيف',
    'سعر البيع (TL)',
    'المقاس',
    'المادة',
    'وقت التحضير',
    'المخزون'
  ]];
  safeProducts.forEach(p => {
    if (!p) return;
    const catName = safeCategories.find(c => c.id === p.catId)?.nameAr || p.subCatName || '';
    productsData.push([
      toLatin(p.sku || p.id || ''),
      p.nameAr || '',
      p.nameTr || '',
      catName,
      Number(p.price || 0),
      toLatin(p.ebat || ''),
      p.material || '',
      toLatin(p.prepTime || p.productionDuration || ''),
      Number(p.stock ?? 100)
    ]);
  });
  const wsProducts = XLSX.utils.aoa_to_sheet(productsData);
  applyProWorksheetFormatting(wsProducts, productsData, 18);
  XLSX.utils.book_append_sheet(wb, wsProducts, 'منتجات');

  // 5. Sheet: مصروفات
  const expensesData: any[][] = [[
    'الكود',
    'التاريخ',
    'التصنيف',
    'البيان والتفاصيل',
    'المورد / الجهة',
    'المبلغ (TL)'
  ]];
  safeExpenses.forEach((e, idx) => {
    if (!e) return;
    expensesData.push([
      toLatin(e.id || `EXP-${idx + 1}`),
      formatDateLatin(e.date || e.createdAt || ''),
      e.category || 'مصروف تشغيلي',
      e.description || '',
      e.supplier || '',
      Number(e.amountTRY || e.amount || 0)
    ]);
  });
  const wsExpenses = XLSX.utils.aoa_to_sheet(expensesData);
  applyProWorksheetFormatting(wsExpenses, expensesData, 18);
  XLSX.utils.book_append_sheet(wb, wsExpenses, 'مصروفات');

  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
};

export const generateMasterBusinessBackupXlsx = (
  products: Product[] = [],
  orders: Order[] = [],
  users: User[] = [],
  expenses: any[] = [],
  categories: Category[] = CATEGORIES
): Blob => {
  const wb = buildMasterBusinessBackupWorkbook(products, orders, users, expenses, categories);
  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
};

export const exportMasterBusinessBackupToXlsxFile = (
  products: Product[] = [],
  orders: Order[] = [],
  users: User[] = [],
  expenses: any[] = [],
  categories: Category[] = CATEGORIES,
  filename?: string
): boolean => {
  const actualFilename = filename || `alaa_reklam_master_business_backup_${new Date().toISOString().split('T')[0]}.xlsx`;
  const wb = buildMasterBusinessBackupWorkbook(products, orders, users, expenses, categories);
  try {
    XLSX.writeFile(wb, actualFilename);
    return true;
  } catch (err) {
    console.warn('XLSX.writeFile failed, trying blob download...', err);
    try {
      const blob = generateMasterBusinessBackupXlsx(products, orders, users, expenses, categories);
      return downloadFile(blob, actualFilename, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    } catch (e2) {
      console.error('Blob download also failed:', e2);
      return false;
    }
  }
};
export const hasProductChanged = (newP: Product, oldP?: Product): boolean => {
  if (!oldP) return true;
  if (newP.nameAr !== oldP.nameAr) return true;
  if (newP.nameTr !== oldP.nameTr) return true;
  if (Number(newP.price || 0) !== Number(oldP.price || 0)) return true;
  if (newP.supplier1Name !== oldP.supplier1Name) return true;
  if (newP.supplier1CostTRY !== oldP.supplier1CostTRY) return true;
  if (newP.supplier2Name !== oldP.supplier2Name) return true;
  if (newP.supplier2CostTRY !== oldP.supplier2CostTRY) return true;
  if (newP.supplier3Name !== oldP.supplier3Name) return true;
  if (newP.supplier3CostTRY !== oldP.supplier3CostTRY) return true;
  if (newP.costPriceTRY !== oldP.costPriceTRY) return true;
  if (newP.costPriceUSD !== oldP.costPriceUSD) return true;
  if (newP.catId !== oldP.catId) return true;
  if (newP.subCatName !== oldP.subCatName) return true;
  if (newP.ebat !== oldP.ebat) return true;
  if (newP.unitNote !== oldP.unitNote) return true;
  if (newP.material !== oldP.material) return true;
  if (newP.prepTime !== oldP.prepTime) return true;
  if (newP.productionDuration !== oldP.productionDuration) return true;
  if (JSON.stringify(newP.specifications) !== JSON.stringify(oldP.specifications)) return true;
  if (newP.weightKg !== oldP.weightKg) return true;
  if (newP.descAr !== oldP.descAr) return true;
  if (newP.descTr !== oldP.descTr) return true;
  if (newP.seoTitle !== oldP.seoTitle) return true;
  if (newP.image !== oldP.image) return true;
  if (newP.supplier !== oldP.supplier) return true;
  if (newP.internalNotes !== oldP.internalNotes) return true;
  if (newP.pricingMode !== oldP.pricingMode) return true;
  if (newP.productType !== oldP.productType) return true;
  if (newP.parentSku !== oldP.parentSku) return true;
  if (newP.stock !== oldP.stock) return true;
  if (Boolean(newP.hasDesignTemplate) !== Boolean(oldP.hasDesignTemplate)) return true;
  if (newP.designTemplateUrl !== oldP.designTemplateUrl) return true;
  if (Boolean(newP.freeShipping) !== Boolean(oldP.freeShipping)) return true;

  const newKw = Array.isArray(newP.keywords) ? newP.keywords.join(',') : (newP.keywords || '');
  const oldKw = Array.isArray(oldP.keywords) ? oldP.keywords.join(',') : (oldP.keywords || '');
  if (newKw !== oldKw) return true;

  const newVars = newP.variants || [];
  const oldVars = oldP.variants || [];
  if (newVars.length !== oldVars.length) return true;
  for (let i = 0; i < newVars.length; i++) {
    const nv = newVars[i];
    const ov = oldVars[i];
    if (!ov) return true;
    if (
      nv.sku !== ov.sku ||
      nv.nameAr !== ov.nameAr ||
      nv.nameTr !== ov.nameTr ||
      Number(nv.price || 0) !== Number(ov.price || 0) ||
      nv.supplier1Name !== ov.supplier1Name ||
      nv.supplier1CostTRY !== ov.supplier1CostTRY ||
      nv.supplier2Name !== ov.supplier2Name ||
      nv.supplier2CostTRY !== ov.supplier2CostTRY ||
      nv.supplier3Name !== ov.supplier3Name ||
      nv.supplier3CostTRY !== ov.supplier3CostTRY ||
      nv.costPriceTRY !== ov.costPriceTRY ||
      nv.costPriceUSD !== ov.costPriceUSD ||
      nv.ebat !== ov.ebat ||
      nv.material !== ov.material ||
      nv.prepTime !== ov.prepTime ||
      nv.productionDuration !== ov.productionDuration ||
      JSON.stringify(nv.specifications) !== JSON.stringify(ov.specifications) ||
      nv.image !== ov.image ||
      nv.pricingMode !== ov.pricingMode ||
      nv.unitNote !== ov.unitNote
    ) {
      return true;
    }
  }
  return false;
};

/**
 * 📦 processProductImport:
 * Processes ProductExcelRow array, merges/updates with existing products,
 * updates PRODUCTS_DB in-memory and writes incrementally to Firestore.
 */
export const processProductImport = async (
  rows: ProductExcelRow[],
  existingProducts: Product[] = PRODUCTS_DB
): Promise<{ success: boolean; count: number; newCount: number; updateCount: number; changedCount: number; errors: string[] }> => {
  const errors: string[] = [];
  const defaultImg = '';
  
  const existingMap = new Map<string, Product>();
  existingProducts.forEach(p => {
    if (p.id) existingMap.set(p.id, p);
    if (p.sku) existingMap.set(p.sku, p);
    if (p.nameAr) existingMap.set(`ar:${p.nameAr.toLowerCase().trim()}`, p);
    if (p.nameTr) existingMap.set(`tr:${p.nameTr.toLowerCase().trim()}`, p);
  });

  const productsMap = new Map<string, Product>();
  const rawVariants: any[] = [];
  let newCount = 0;
  let updateCount = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const itemSku = row.sku || `SKU-${row.catId || 1}-${i}`;
    const cleanParentSku = (row.parentSku && row.parentSku !== '-') ? row.parentSku : undefined;
    const isVariant = row.productType === 'variant' || (cleanParentSku !== undefined && cleanParentSku !== '');

    const primarySkuPart = itemSku.includes('/') ? itemSku.split('/')[0].trim() : itemSku;
    const existing = existingMap.get(itemSku) ||
      existingMap.get(primarySkuPart) ||
      (row.nameAr ? existingMap.get(`ar:${row.nameAr.toLowerCase().trim()}`) : undefined) ||
      (row.nameTr ? existingMap.get(`tr:${row.nameTr.toLowerCase().trim()}`) : undefined);

    if (existing) {
      updateCount++;
    } else {
      newCount++;
    }

    const prodId = existing?.id || (itemSku.includes('/') ? primarySkuPart || itemSku.replace(/\s*\/\s*/g, '-') : itemSku);
    const keywordsList = row.keywords
      ? row.keywords.split(',').map((k) => k.trim()).filter(Boolean)
      : existing?.keywords || [];

    const isParentRow = row.productType === 'parent' || itemSku.toUpperCase().endsWith('-SERIES');
    if (
      row.price === undefined ||
      row.price === null ||
      isNaN(row.price) ||
      (!isParentRow && row.price <= 0) ||
      (isParentRow && row.price < 0)
    ) {
      errors.push(`SKU ${itemSku}: السعر مفقود أو غير صالح.`);
      continue;
    }

    const finalPrice = row.price;

    if (isVariant && cleanParentSku) {
      rawVariants.push({
        id: itemSku,
        sku: itemSku,
        parentSku: cleanParentSku,
        nameAr: row.nameAr,
        nameTr: row.nameTr,
        price: finalPrice,
        supplier1Name: row.supplier1Name || existing?.supplier1Name,
        supplier1CostTRY: row.supplier1CostTRY !== undefined ? row.supplier1CostTRY : existing?.supplier1CostTRY,
        supplier2Name: row.supplier2Name || existing?.supplier2Name,
        supplier2CostTRY: row.supplier2CostTRY !== undefined ? row.supplier2CostTRY : existing?.supplier2CostTRY,
        supplier3Name: row.supplier3Name || existing?.supplier3Name,
        supplier3CostTRY: row.supplier3CostTRY !== undefined ? row.supplier3CostTRY : existing?.supplier3CostTRY,
        supplierTurmatsanCostTRY: row.supplierTurmatsanCostTRY !== undefined ? row.supplierTurmatsanCostTRY : existing?.supplierTurmatsanCostTRY,
        supplierToramanCostTRY: row.supplierToramanCostTRY !== undefined ? row.supplierToramanCostTRY : existing?.supplierToramanCostTRY,
        supplierSentezCostTRY: row.supplierSentezCostTRY !== undefined ? row.supplierSentezCostTRY : existing?.supplierSentezCostTRY,
        supplierVinilturkCostTRY: row.supplierVinilturkCostTRY !== undefined ? row.supplierVinilturkCostTRY : existing?.supplierVinilturkCostTRY,
        supplierVinilturkCostUSD: row.supplierVinilturkCostUSD !== undefined ? row.supplierVinilturkCostUSD : existing?.supplierVinilturkCostUSD,
        supplierPrestijCostTRY: row.supplierPrestijCostTRY !== undefined ? row.supplierPrestijCostTRY : existing?.supplierPrestijCostTRY,
        supplierPrestijCostUSD: row.supplierPrestijCostUSD !== undefined ? row.supplierPrestijCostUSD : existing?.supplierPrestijCostUSD,
        supplierTeknobaskiCostTRY: row.supplierTeknobaskiCostTRY !== undefined ? row.supplierTeknobaskiCostTRY : (existing as any)?.supplierTeknobaskiCostTRY,
        supplierTeknobaskiCostUSD: row.supplierTeknobaskiCostUSD !== undefined ? row.supplierTeknobaskiCostUSD : (existing as any)?.supplierTeknobaskiCostUSD,
        supplierRifCostTRY: row.supplierRifCostTRY !== undefined ? row.supplierRifCostTRY : (existing as any)?.supplierRifCostTRY,
        supplierRifCostUSD: row.supplierRifCostUSD !== undefined ? row.supplierRifCostUSD : (existing as any)?.supplierRifCostUSD,
        costPriceTRY: row.costPriceTRY !== undefined ? row.costPriceTRY : existing?.costPriceTRY,
        costPriceUSD: row.costPriceUSD !== undefined ? row.costPriceUSD : existing?.costPriceUSD,
        ebat: row.ebat,
        material: row.material || existing?.material,
        prepTime: row.prepTime || row.productionDuration || existing?.prepTime,
        productionDuration: row.productionDuration || row.prepTime || existing?.productionDuration || existing?.prepTime,
        specifications: row.specifications || existing?.specifications,
        fileInstructions: row.fileInstructions || existing?.fileInstructions,
        shippingInfo: row.shippingInfo || existing?.shippingInfo,
        expandedDescAr: row.expandedDescAr || existing?.expandedDescAr,
        seoTitle: row.seoTitle || existing?.seoTitle,
        seoMetaDesc: row.seoMetaDesc || existing?.seoMetaDesc,
        printType: row.printType || existing?.printType,
        devNotes: row.devNotes || existing?.devNotes,
        pricingMode: row.pricingMode || (row.unitNote?.includes('m²') ? 'area' : (existing?.pricingMode || 'unit')),
        unitNote: row.unitNote,
        descAr: row.descAr || '',
        descTr: row.descAr || '',
        image: row.image,
        supplier: row.supplier || existing?.supplier,
        internalNotes: row.internalNotes || existing?.internalNotes,
        hasDesignTemplate: row.hasDesignTemplate !== undefined ? row.hasDesignTemplate : existing?.hasDesignTemplate,
        designTemplateUrl: row.designTemplateUrl || existing?.designTemplateUrl,
        catId: row.catId || 1
      });
    } else {
      const determinedPricingMode: 'unit' | 'area' = row.pricingMode || (
        (row.unitNote && (row.unitNote.includes('m²') || row.unitNote.includes('m2') || row.unitNote.includes('متر') || row.unitNote.toLowerCase().includes('area')))
          ? 'area'
          : (existing?.pricingMode || 'unit')
      );

      const prod: Product = {
        id: prodId,
        sku: itemSku,
        parentSku: cleanParentSku,
        productType: isParentRow ? 'parent' : 'single',
        subCatName: row.subCatName || existing?.subCatName,
        catId: row.catId || existing?.catId || 1,
        nameAr: row.nameAr,
        nameTr: row.nameTr,
        descAr: row.descAr || existing?.descAr || '',
        descTr: row.descAr || existing?.descTr || '',
        price: finalPrice,
        supplier1Name: row.supplier1Name || existing?.supplier1Name,
        supplier1CostTRY: row.supplier1CostTRY !== undefined ? row.supplier1CostTRY : existing?.supplier1CostTRY,
        supplier2Name: row.supplier2Name || existing?.supplier2Name,
        supplier2CostTRY: row.supplier2CostTRY !== undefined ? row.supplier2CostTRY : existing?.supplier2CostTRY,
        supplier3Name: row.supplier3Name || existing?.supplier3Name,
        supplier3CostTRY: row.supplier3CostTRY !== undefined ? row.supplier3CostTRY : existing?.supplier3CostTRY,
        supplierTurmatsanCostTRY: row.supplierTurmatsanCostTRY !== undefined ? row.supplierTurmatsanCostTRY : existing?.supplierTurmatsanCostTRY,
        supplierToramanCostTRY: row.supplierToramanCostTRY !== undefined ? row.supplierToramanCostTRY : existing?.supplierToramanCostTRY,
        supplierSentezCostTRY: row.supplierSentezCostTRY !== undefined ? row.supplierSentezCostTRY : existing?.supplierSentezCostTRY,
        supplierVinilturkCostTRY: row.supplierVinilturkCostTRY !== undefined ? row.supplierVinilturkCostTRY : existing?.supplierVinilturkCostTRY,
        supplierVinilturkCostUSD: row.supplierVinilturkCostUSD !== undefined ? row.supplierVinilturkCostUSD : existing?.supplierVinilturkCostUSD,
        supplierPrestijCostTRY: row.supplierPrestijCostTRY !== undefined ? row.supplierPrestijCostTRY : existing?.supplierPrestijCostTRY,
        supplierPrestijCostUSD: row.supplierPrestijCostUSD !== undefined ? row.supplierPrestijCostUSD : existing?.supplierPrestijCostUSD,
        supplierTeknobaskiCostTRY: row.supplierTeknobaskiCostTRY !== undefined ? row.supplierTeknobaskiCostTRY : (existing as any)?.supplierTeknobaskiCostTRY,
        supplierTeknobaskiCostUSD: row.supplierTeknobaskiCostUSD !== undefined ? row.supplierTeknobaskiCostUSD : (existing as any)?.supplierTeknobaskiCostUSD,
        supplierRifCostTRY: row.supplierRifCostTRY !== undefined ? row.supplierRifCostTRY : (existing as any)?.supplierRifCostTRY,
        supplierRifCostUSD: row.supplierRifCostUSD !== undefined ? row.supplierRifCostUSD : (existing as any)?.supplierRifCostUSD,
        costPriceTRY: row.costPriceTRY !== undefined ? row.costPriceTRY : existing?.costPriceTRY,
        costPriceUSD: row.costPriceUSD !== undefined ? row.costPriceUSD : existing?.costPriceUSD,
        ebat: row.ebat || existing?.ebat,
        unitNote: row.unitNote || existing?.unitNote || (determinedPricingMode === 'area' ? 'm²' : 'Adet'),
        material: row.material || existing?.material,
        prepTime: row.prepTime || row.productionDuration || existing?.prepTime,
        productionDuration: row.productionDuration || row.prepTime || existing?.productionDuration || existing?.prepTime,
        specifications: row.specifications || existing?.specifications,
        weightKg: row.weightKg || existing?.weightKg,
        seoTitle: row.seoTitle || existing?.seoTitle,
        seoMetaDesc: row.seoMetaDesc || existing?.seoMetaDesc,
        supplier: row.supplier || existing?.supplier,
        internalNotes: row.internalNotes || existing?.internalNotes,
        image: row.image || existing?.image || defaultImg,
        pricingMode: determinedPricingMode,
        keywords: keywordsList as any,
        stock: row.stock !== undefined ? row.stock : (existing?.stock !== undefined ? existing.stock : 100),
        hasDesignTemplate: row.hasDesignTemplate !== undefined ? row.hasDesignTemplate : (existing?.hasDesignTemplate || false),
        designTemplateUrl: row.designTemplateUrl || existing?.designTemplateUrl,
        demo_url: sanitizeDemoUrl(row.demo_url) || existing?.demo_url || existing?.demoUrl,
        freeShipping: row.freeShipping !== undefined ? row.freeShipping : (existing?.freeShipping || false),
        hasCoupon: row.hasCoupon !== undefined ? row.hasCoupon : existing?.hasCoupon,
        isAdvantageous: row.isAdvantageous !== undefined ? row.isAdvantageous : existing?.isAdvantageous,
        marketingBadges: row.marketingBadges || existing?.marketingBadges,
        fileInstructions: row.fileInstructions || existing?.fileInstructions,
        shippingInfo: row.shippingInfo || existing?.shippingInfo,
        devNotes: row.devNotes || existing?.devNotes,
        printType: row.printType || existing?.printType,
        expandedDescAr: row.expandedDescAr || existing?.expandedDescAr,
        variants: existing?.variants ? [...existing.variants] : []
      };

      productsMap.set(itemSku, prod);
    }
  }

  rawVariants.forEach((v) => {
    const parent = productsMap.get(v.parentSku);
    if (parent) {
      if (!v.image && parent.image) v.image = parent.image;
      if (!parent.variants) parent.variants = [];
      const varIdx = parent.variants.findIndex(x => x.id === v.id || x.sku === v.sku);
      const varObj: Variant = {
        id: v.id,
        nameAr: v.nameAr,
        nameTr: v.nameTr,
        sku: v.sku,
        price: v.price,
        supplier1Name: v.supplier1Name,
        supplier1CostTRY: v.supplier1CostTRY,
        supplier2Name: v.supplier2Name,
        supplier2CostTRY: v.supplier2CostTRY,
        supplier3Name: v.supplier3Name,
        supplier3CostTRY: v.supplier3CostTRY,
        supplierTurmatsanCostTRY: v.supplierTurmatsanCostTRY,
        supplierToramanCostTRY: v.supplierToramanCostTRY,
        supplierSentezCostTRY: v.supplierSentezCostTRY,
        supplierVinilturkCostTRY: v.supplierVinilturkCostTRY,
        supplierVinilturkCostUSD: v.supplierVinilturkCostUSD,
        supplierPrestijCostTRY: v.supplierPrestijCostTRY,
        supplierPrestijCostUSD: v.supplierPrestijCostUSD,
        supplierTeknobaskiCostTRY: v.supplierTeknobaskiCostTRY,
        supplierTeknobaskiCostUSD: v.supplierTeknobaskiCostUSD,
        supplierRifCostTRY: v.supplierRifCostTRY,
        supplierRifCostUSD: v.supplierRifCostUSD,
        costPriceTRY: v.costPriceTRY,
        costPriceUSD: v.costPriceUSD,
        ebat: v.ebat,
        unitNote: v.unitNote,
        material: v.material || parent.material,
        prepTime: v.prepTime || parent.prepTime,
        productionDuration: v.productionDuration || parent.productionDuration || parent.prepTime,
        specifications: v.specifications || parent.specifications,
        fileInstructions: v.fileInstructions || parent.fileInstructions,
        shippingInfo: v.shippingInfo || parent.shippingInfo,
        expandedDescAr: v.expandedDescAr || parent.expandedDescAr,
        seoTitle: v.seoTitle || parent.seoTitle,
        seoMetaDesc: v.seoMetaDesc || parent.seoMetaDesc,
        printType: v.printType || parent.printType,
        devNotes: v.devNotes || parent.devNotes,
        image: v.image,
        descAr: v.descAr || parent.descAr || '',
        descTr: v.descTr || parent.descTr || '',
        pricingMode: v.pricingMode || (v.unitNote?.includes('m²') ? 'area' : parent.pricingMode || 'unit'),
        stock: 100,
        subscriptionDays: getSubscriptionDurationDays(v, parent) || undefined,
        isFreeTrial: isFreeTrialVariant(v, parent) || undefined
      };
      if (varIdx !== -1) {
        parent.variants[varIdx] = varObj;
      } else {
        parent.variants.push(varObj);
      }
      // If parent row had price 0, inherit the lowest positive variant price for storefront display
      if (v.price && v.price > 0) {
        if (!parent.price || parent.price <= 0 || v.price < parent.price) {
          parent.price = v.price;
        }
        if (!parent.minPrice || v.price < parent.minPrice) {
          parent.minPrice = v.price;
        }
      }
    } else {
      productsMap.set(v.id, {
        id: v.id,
        sku: v.sku,
        parentSku: v.parentSku,
        productType: 'single',
        catId: v.catId,
        nameAr: v.nameAr,
        nameTr: v.nameTr,
        descAr: v.descAr,
        descTr: v.descTr,
        price: v.price,
        supplier1Name: v.supplier1Name,
        supplier1CostTRY: v.supplier1CostTRY,
        supplier2Name: v.supplier2Name,
        supplier2CostTRY: v.supplier2CostTRY,
        supplier3Name: v.supplier3Name,
        supplier3CostTRY: v.supplier3CostTRY,
        supplierTeknobaskiCostTRY: v.supplierTeknobaskiCostTRY,
        supplierTeknobaskiCostUSD: v.supplierTeknobaskiCostUSD,
        supplierRifCostTRY: v.supplierRifCostTRY,
        supplierRifCostUSD: v.supplierRifCostUSD,
        costPriceTRY: v.costPriceTRY,
        costPriceUSD: v.costPriceUSD,
        ebat: v.ebat,
        unitNote: v.unitNote || 'Adet',
        material: v.material,
        prepTime: v.prepTime,
        productionDuration: v.productionDuration || v.prepTime,
        specifications: v.specifications,
        image: v.image || defaultImg,
        pricingMode: v.pricingMode || (v.unitNote?.includes('m²') ? 'area' : 'unit'),
        stock: 100,
        variants: []
      });
    }
  });

  const finalProdsToSave = Array.from(productsMap.values()).sort((a, b) => (a.catId || 0) - (b.catId || 0));

  const changedProducts: Product[] = [];
  finalProdsToSave.forEach((newP) => {
    const oldP = existingMap.get(newP.id) || existingMap.get(newP.sku);
    if (hasProductChanged(newP, oldP)) {
      changedProducts.push(newP);
    }
  });

  if (finalProdsToSave.length > 0) {
    PRODUCTS_DB.length = 0;
    PRODUCTS_DB.push(...finalProdsToSave);

    try {
      localStorage.setItem('alaa_last_sync_timestamp', String(Date.now()));
    } catch (e) {}

    void saveProductsToIdb(finalProdsToSave);
    void pushCatalogSnapshotToServer(finalProdsToSave);

    if (changedProducts.length > 0 && !isFirestoreQuotaExhaustedNow()) {
      try {
        await saveProductsBatchToFirestore(changedProducts);
      } catch (fsErr) {
        console.warn('Firestore incremental batch save note:', fsErr);
      }
    }

    window.dispatchEvent(
      new CustomEvent('alaa-products-synced', {
        detail: {
          count: finalProdsToSave.length,
          newCount,
          updateCount,
          changedCount: changedProducts.length,
          timestamp: Date.now()
        }
      })
    );
  }

  return {
    success: true,
    count: finalProdsToSave.length,
    newCount,
    updateCount,
    changedCount: changedProducts.length,
    errors
  };
};

/**
 * 6. Global Optimized Helper: 
 * - Automatic Fetch on open
 * - Incremental Update (Only writes changed products to Firestore)
 * - 30-Second strict timeout fix
 * - 5-minute browser cache
 */
export const syncAndApplyGoogleSheet = async (
  sheetUrl: string = '',
  existingProducts: Product[] = PRODUCTS_DB,
  force: boolean = false
): Promise<{ success: boolean; count: number; newCount: number; updateCount: number; changedCount: number; errors: string[]; cached?: boolean }> => {
  const targetUrl = (sheetUrl && sheetUrl.trim()) ? sheetUrl.trim() : '';
  if (!targetUrl) {
    return {
      success: false,
      count: 0,
      newCount: 0,
      updateCount: 0,
      changedCount: 0,
      errors: ['يرجى تحديد وإدخال رابط جدول Google Sheets أولاً لبدء المزامنة.']
    };
  }

  // 1. Caching Check: 5-minute browser cache (300,000 ms)
  const CACHE_TTL = 5 * 60 * 1000;
  if (!force) {
    try {
      const lastSync = Number(localStorage.getItem('alaa_last_sync_timestamp') || '0');
      if (lastSync && (Date.now() - lastSync) < CACHE_TTL && PRODUCTS_DB.length > 0) {
        console.log(`⚡ [ExcelSync] Using fresh 5-minute browser cache (${Math.round((Date.now() - lastSync) / 1000)}s old). Skipping network download.`);
        return {
          success: true,
          count: PRODUCTS_DB.length,
          newCount: 0,
          updateCount: 0,
          changedCount: 0,
          errors: [],
          cached: true
        };
      }
    } catch (_) {}
  }

  // 2. Wrap sync in a strict 30-second timeout
  const syncExecution = async () => {
    // B. Fetch live CSV with 28s timeout
    const { rows, errors } = await fetchGoogleSheetCsv(targetUrl, 28000);
    if (errors.length > 0 && rows.length === 0) {
      return { success: false, count: 0, newCount: 0, updateCount: 0, changedCount: 0, errors };
    }

    const defaultImg = '';
    
    // Existing products reference map for quick lookup and comparison
    const existingMap = new Map<string, Product>();
    existingProducts.forEach(p => {
      if (p.id) existingMap.set(p.id, p);
      if (p.sku) existingMap.set(p.sku, p);
      if (p.nameAr) existingMap.set(`ar:${p.nameAr.toLowerCase().trim()}`, p);
      if (p.nameTr) existingMap.set(`tr:${p.nameTr.toLowerCase().trim()}`, p);
    });

    const productsMap = new Map<string, Product>();
    const rawVariants: any[] = [];
    let newCount = 0;
    let updateCount = 0;

    // C. Process all rows
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const itemSku = row.sku || `SKU-${row.catId || 1}-${i}`;
      const cleanParentSku = (row.parentSku && row.parentSku !== '-') ? row.parentSku : undefined;
      const isVariant = row.productType === 'variant' || (cleanParentSku !== undefined && cleanParentSku !== '');

      const existing = existingMap.get(itemSku) ||
        (row.nameAr ? existingMap.get(`ar:${row.nameAr.toLowerCase().trim()}`) : undefined) ||
        (row.nameTr ? existingMap.get(`tr:${row.nameTr.toLowerCase().trim()}`) : undefined);

      if (existing) {
        updateCount++;
      } else {
        newCount++;
      }

      const prodId = existing?.id || itemSku;
      const keywordsList = row.keywords
        ? row.keywords.split(',').map((k) => k.trim()).filter(Boolean)
        : existing?.keywords || [];

      // 🔴 7. CRITICAL: If product price is missing or invalid, do NOT invent a price like 100, do NOT use a hidden default price!
      if (row.price === undefined || row.price === null || isNaN(row.price) || row.price <= 0 || row.price > 1000000) {
        errors.push(`SKU ${itemSku}: السعر مفقود أو خارج النطاق المسموح (1 - 1,000,000).`);
        continue; // Stop importing this row!
      }

      const finalPrice = row.price;

      if (isVariant && cleanParentSku) {
        rawVariants.push({
          id: itemSku,
          sku: itemSku,
          parentSku: cleanParentSku,
          nameAr: row.nameAr,
          nameTr: row.nameTr,
          price: finalPrice,
          supplier1Name: row.supplier1Name || existing?.supplier1Name,
          supplier1CostTRY: row.supplier1CostTRY !== undefined ? row.supplier1CostTRY : existing?.supplier1CostTRY,
          supplier2Name: row.supplier2Name || existing?.supplier2Name,
          supplier2CostTRY: row.supplier2CostTRY !== undefined ? row.supplier2CostTRY : existing?.supplier2CostTRY,
          supplier3Name: row.supplier3Name || existing?.supplier3Name,
          supplier3CostTRY: row.supplier3CostTRY !== undefined ? row.supplier3CostTRY : existing?.supplier3CostTRY,
          costPriceTRY: row.costPriceTRY !== undefined ? row.costPriceTRY : existing?.costPriceTRY,
          costPriceUSD: row.costPriceUSD !== undefined ? row.costPriceUSD : existing?.costPriceUSD,
          ebat: row.ebat,
          material: row.material || existing?.material,
          prepTime: row.prepTime || row.productionDuration || existing?.prepTime,
          productionDuration: row.productionDuration || row.prepTime || existing?.productionDuration || existing?.prepTime,
          specifications: row.specifications || existing?.specifications,
          pricingMode: row.pricingMode || (row.unitNote?.includes('m²') ? 'area' : (existing?.pricingMode || 'unit')),
          unitNote: row.unitNote,
          descAr: row.descAr || '',
          descTr: row.descAr || '',
          image: row.image,
          supplier: row.supplier || existing?.supplier,
          internalNotes: row.internalNotes || existing?.internalNotes,
          catId: row.catId || 1
        });
      } else {
        const determinedPricingMode: 'unit' | 'area' = row.pricingMode || (
          (row.unitNote && (row.unitNote.includes('m²') || row.unitNote.includes('m2') || row.unitNote.includes('متر') || row.unitNote.toLowerCase().includes('area')))
            ? 'area'
            : (existing?.pricingMode || 'unit')
        );

        const prod: Product = {
          id: prodId,
          sku: itemSku,
          parentSku: cleanParentSku,
          productType: row.productType === 'parent' ? 'parent' : 'single',
          subCatName: row.subCatName || existing?.subCatName,
          catId: row.catId || existing?.catId || 1,
          nameAr: row.nameAr,
          nameTr: row.nameTr,
          descAr: row.descAr || existing?.descAr || '',
          descTr: row.descAr || existing?.descTr || '',
          price: finalPrice,
          supplier1Name: row.supplier1Name || existing?.supplier1Name,
          supplier1CostTRY: row.supplier1CostTRY !== undefined ? row.supplier1CostTRY : existing?.supplier1CostTRY,
          supplier2Name: row.supplier2Name || existing?.supplier2Name,
          supplier2CostTRY: row.supplier2CostTRY !== undefined ? row.supplier2CostTRY : existing?.supplier2CostTRY,
          supplier3Name: row.supplier3Name || existing?.supplier3Name,
          supplier3CostTRY: row.supplier3CostTRY !== undefined ? row.supplier3CostTRY : existing?.supplier3CostTRY,
          costPriceTRY: row.costPriceTRY !== undefined ? row.costPriceTRY : existing?.costPriceTRY,
          costPriceUSD: row.costPriceUSD !== undefined ? row.costPriceUSD : existing?.costPriceUSD,
          ebat: row.ebat || existing?.ebat,
          unitNote: row.unitNote || existing?.unitNote || (determinedPricingMode === 'area' ? 'm²' : 'Adet'),
          material: row.material || existing?.material,
          prepTime: row.prepTime || row.productionDuration || existing?.prepTime,
          productionDuration: row.productionDuration || row.prepTime || existing?.productionDuration || existing?.prepTime,
          specifications: row.specifications || existing?.specifications,
          weightKg: row.weightKg || existing?.weightKg,
          seoTitle: row.seoTitle || existing?.seoTitle,
          supplier: row.supplier || existing?.supplier,
          internalNotes: row.internalNotes || existing?.internalNotes,
          image: row.image || existing?.image || defaultImg,
          pricingMode: determinedPricingMode,
          keywords: keywordsList as any,
          stock: row.stock !== undefined ? row.stock : (existing?.stock !== undefined ? existing.stock : 100),
          variants: existing?.variants ? [...existing.variants] : []
        };

        productsMap.set(itemSku, prod);
      }
    }

    // D. Attach variants to parent products
    rawVariants.forEach((v) => {
      const parent = productsMap.get(v.parentSku);
      if (parent) {
        if (!v.image && parent.image) v.image = parent.image;
        if (!parent.variants) parent.variants = [];
        const varIdx = parent.variants.findIndex(x => x.id === v.id || x.sku === v.sku);
        const varObj: Variant = {
          id: v.id,
          nameAr: v.nameAr,
          nameTr: v.nameTr,
          sku: v.sku,
          price: v.price,
          supplier1Name: v.supplier1Name,
          supplier1CostTRY: v.supplier1CostTRY,
          supplier2Name: v.supplier2Name,
          supplier2CostTRY: v.supplier2CostTRY,
          supplier3Name: v.supplier3Name,
          supplier3CostTRY: v.supplier3CostTRY,
          costPriceTRY: v.costPriceTRY,
          costPriceUSD: v.costPriceUSD,
          ebat: v.ebat,
          material: v.material || parent.material,
          prepTime: v.prepTime || parent.prepTime,
          productionDuration: v.productionDuration || parent.productionDuration || parent.prepTime,
          specifications: v.specifications || parent.specifications,
          image: v.image,
          descAr: v.descAr || parent.descAr || '',
          descTr: v.descTr || parent.descTr || '',
          pricingMode: v.pricingMode || (v.unitNote?.includes('m²') ? 'area' : parent.pricingMode || 'unit'),
          stock: 100
        };
        if (varIdx !== -1) {
          parent.variants[varIdx] = varObj;
        } else {
          parent.variants.push(varObj);
        }
      } else {
        productsMap.set(v.id, {
          id: v.id,
          sku: v.sku,
          parentSku: v.parentSku,
          productType: 'single',
          catId: v.catId,
          nameAr: v.nameAr,
          nameTr: v.nameTr,
          descAr: v.descAr,
          descTr: v.descTr,
          price: v.price,
          supplier1Name: v.supplier1Name,
          supplier1CostTRY: v.supplier1CostTRY,
          supplier2Name: v.supplier2Name,
          supplier2CostTRY: v.supplier2CostTRY,
          supplier3Name: v.supplier3Name,
          supplier3CostTRY: v.supplier3CostTRY,
          costPriceTRY: v.costPriceTRY,
          costPriceUSD: v.costPriceUSD,
          ebat: v.ebat,
          unitNote: v.unitNote || 'Adet',
          material: v.material,
          prepTime: v.prepTime,
          productionDuration: v.productionDuration || v.prepTime,
          specifications: v.specifications,
          image: v.image || defaultImg,
          pricingMode: v.pricingMode || (v.unitNote?.includes('m²') ? 'area' : 'unit'),
          stock: 100,
          variants: []
        });
      }
    });

    const finalProdsToSave = Array.from(productsMap.values()).sort((a, b) => (a.catId || 0) - (b.catId || 0));

    // E. Incremental Update: Calculate ONLY products that have actually changed!
    const changedProducts: Product[] = [];
    finalProdsToSave.forEach((newP) => {
      const oldP = existingMap.get(newP.id) || existingMap.get(newP.sku);
      if (hasProductChanged(newP, oldP)) {
        changedProducts.push(newP);
      }
    });

    console.log(`📊 [IncrementalSync] Total products: ${finalProdsToSave.length} | Modified/New: ${changedProducts.length} | Unchanged: ${finalProdsToSave.length - changedProducts.length}`);

    // F. Update in-memory array & local caches
    if (finalProdsToSave.length > 0) {
      PRODUCTS_DB.length = 0;
      PRODUCTS_DB.push(...finalProdsToSave);

      try {
        localStorage.setItem('alaa_last_sync_timestamp', String(Date.now()));
      } catch (e) {}

      // Persist immediately to IndexedDB & server RAM/disk snapshot so ALL visitors see products with 0 Firestore reads!
      void saveProductsToIdb(finalProdsToSave);
      void pushCatalogSnapshotToServer(finalProdsToSave);

      // G. Incremental Firestore write: Save ONLY the changed/new products when Firestore quota is available
      if (changedProducts.length > 0 && !isFirestoreQuotaExhaustedNow()) {
        try {
          await saveProductsBatchToFirestore(changedProducts);
          console.log(`✅ [IncrementalSync] Successfully saved ${changedProducts.length} changed products to Firestore.`);
        } catch (fsErr) {
          console.warn('Firestore incremental batch save note:', fsErr);
        }
      } else if (changedProducts.length > 0) {
        console.warn(`⚠️ [IncrementalSync] Firestore quota cooldown active — serving ${finalProdsToSave.length} synced products from IndexedDB & server cache.`);
      } else {
        console.log(`⚡ [IncrementalSync] 0 products changed compared to Firestore. Skipped unnecessary database writes.`);
      }

      // G2. Detect & remove items that were deleted from Google Sheet
      if (existingProducts && existingProducts.length > 0) {
        const currentSheetSkus = new Set(finalProdsToSave.map(p => p.sku || p.id));
        const deletedProducts = existingProducts.filter(oldP => oldP.id && oldP.sku && !currentSheetSkus.has(oldP.sku) && !currentSheetSkus.has(oldP.id));
        if (deletedProducts.length > 0) {
          console.log(`🗑️ [IncrementalSync] Detected ${deletedProducts.length} removed products from Google Sheet. Removing from Firestore...`);
          for (const delP of deletedProducts) {
            try {
              await deleteProductFromFirestore(delP.id);
            } catch (e) {
              console.warn(`Could not delete product ${delP.id} from Firestore:`, e);
            }
          }
        }
      }

      // H. Broadcast globally to all React components
      window.dispatchEvent(
        new CustomEvent('alaa-products-synced', {
          detail: {
            count: finalProdsToSave.length,
            newCount,
            updateCount,
            changedCount: changedProducts.length,
            timestamp: Date.now()
          }
        })
      );
    }

    return {
      success: true,
      count: finalProdsToSave.length,
      newCount,
      updateCount,
      changedCount: changedProducts.length,
      errors
    };
  };

  // Enforce 30s timeout on the whole execution
  const timeoutPromise = new Promise<{ success: boolean; count: number; newCount: number; updateCount: number; changedCount: number; errors: string[] }>((_, reject) => {
    setTimeout(() => {
      reject(new Error('⚠️ استغرقت المزامنة وقتاً أطول من المعتاد. يرجى التحقق من اتصال الإنترنت.'));
    }, 60000);
  });

  try {
    return await Promise.race([syncExecution(), timeoutPromise]);
  } catch (timeoutOrErr: any) {
    console.error('❌ Sync failed or timed out:', timeoutOrErr);
    return {
      success: false,
      count: 0,
      newCount: 0,
      updateCount: 0,
      changedCount: 0,
      errors: [timeoutOrErr.message || '⚠️ حدث خطأ أو تجاوزت المزامنة الوقت المحدد (30 ثانية)']
    };
  }
};

/**
 * Generate an empty Excel template (.xlsx Blob) containing all 39 columns with 1 sample row for easy import.
 */
export const generateEmptyProductTemplateXlsxBlob = (): Blob => {
  const data: any[][] = [];
  data.push(EXCEL_COLUMNS);
  data.push([
    "المطبوعات الورقية والشركات > بطاقات العمل والكروت > كروت فيزيت سميكة 700gr و VIP", // 1: القسم الفرعي
    "كرت فيزيت القوة والصلابة السميك 700gr Bristol كتابة بارزة نافر وقص بيضاوي ومات وجهين (1000 كرت)", // 2: اسم المنتج (العربي)
    "700gr Bristol Sıvama Çift Yön Mat Selefonlu Kabartma Laklı Oval Kesim Kartvizit (1000 Adet)", // 3: اسم المنتج (التركي)
    "O-SEK / SVKBLK",                                                         // 4: كود المنتج (SKU)
    "",                                                                       // 5: كود المنتج الأب (Parent SKU)
    "منتج",                                                                   // 6: نوع المنتج (أب / متغير)
    "8.2x5.2 cm",                                                             // 7: المقاس (Ebat)
    "1000 Adet",                                                              // 8: الوحدة/ملاحظة القياس
    "700gr Amerikan Bristol Sıvama",                                          // 9: المادة
    1290,                                                                     // 10: سعر المبيع (₺TRY)
    610,                                                                      // 11: سعر التكلفة (₺TRY)
    0,                                                                        // 12: سعر التكلفة ($USD)
    650,                                                                      // 13: سعر Turmatsan (₺)
    775,                                                                      // 14: سعر SENTEZ (₺)
    610,                                                                      // 15: سعر Toraman (₺)
    0,                                                                        // 16: سعر Vinilturk (₺)
    0,                                                                        // 17: سعر Vinilturk ($)
    0,                                                                        // 18: سعر teknobaski (₺)
    0,                                                                        // 19: سعر teknobaski ($)
    0,                                                                        // 20: سعر Prestij (₺)
    0,                                                                        // 21: سعر Prestij ($)
    0,                                                                        // 22: سعر rif(₺)
    0,                                                                        // 23: سعر rif($)
    "7-10 İş Günü",                                                           // 24: وقت التحضير
    "1.2",                                                                    // 25: الوزن (كغ)
    "بطاقة عمل فائقة الصلابة والمتانة بسماكة 700gr Bristol غير قابلة للطي مع قص بيضاوي وكتابة بارزة نافر ومات وجهين.", // 26: الوصف والمواصفات الأساسية (SEO)
    "Kalın Sıvama Oval Kartvizit 700gr | كرت صلب سميك 700gr",                  // 27: SEO Title
    "Sıvama Kartvizit, O-SEK Kartvizit, كرت سميك 700gr, كرت مقوى, Oval Sıvama", // 28: الكلمات المفتاحية (SEO Keywords)
    "كروت فيزيت فائقة الصلابة 700gr Bristol مضادة للثني بزوايا بيضاوية ولمسات كتابة بارزة نافر فاخرة.", // 29: وصف الميتا لمحركات البحث
    "https://images.unsplash.com/photo-1554224155-1696413565d3?auto=format&fit=crop&w=600&q=80", // 30: رابط الصورة
    "Toraman / Turmatsan / Sentez",                                           // 31: المورد
    "كود O-SEK في تورامان (610₺) وتورماتسان (650₺) / كود SVKBLK في سنتيز (775₺)", // 32: ملاحظات داخلية
    "مطبوعات تجارية",                                                         // 33: نوع المطبوعات
    "البطاقة الأقوى حضوراً في يد العميل؛ كرتون سميك بوزن 700gr يمنح صلابة تامة تشبه البطاقات البنكية، مع زوايا بيضاوية وتغليف مات وكتابة بارزة نافر.", // 34: الوصف الموسّع والشامل للمنتج
    "كرتون سميك 700gr Amerikan Bristol Sıvama، مقاس 8.2x5.2 cm، طباعة ملونة وجهين (Çift Yön CMYK)، تغليف مات (Mat Selefon)، كتابة بارزة نافر (Kabartma Lak)، قص زوايا بيضاوي (Oval Kesim).", // 35: المواصفات الفنية الخاصة بالمنتج
    "الملف بصيغة PDF بدقة 300 DPI، مع طبقة النافر المستقلة بأسود K100، وأبعاد 8.2x5.2 cm.", // 36: تعليمات وتجهيز الملفات للطباعة والتسليم
    "يستغرق التجهيز والإنتاج من 7 إلى 10 İş Günü، وتسليم محمي وزن 3 kg.",       // 37: معلومات الإنتاج والشحن
    "باقة 1000 قطعة ثابتة",                                                   // 38: ملاحظة البرمجة في المتجر
    "سميك 700gr + نافر"                                                       // 39: شارات العرض والتسويق
  ]);

  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = Array(EXCEL_COLUMNS.length).fill({ wch: 24 });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'قالب_المنتجات_النموذجي');
  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
};


