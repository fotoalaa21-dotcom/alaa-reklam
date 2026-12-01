/**
 * Smart Quantity-Tier & Product-Family Identity Engine for Alaa Reklam.
 *
 * Automatically recognizes when:
 * 1. Variants inside a product only differ by quantity/pack count
 *    (e.g. 250 قطعة, 500 قطعة, 1000 قطعة, 2000 قطعة) → same physical product,
 *    so uploading/editing ONE photo applies automatically to all quantities.
 * 2. Separate catalog products only differ by quantity/pack count → exact siblings.
 * 3. Separate catalog products are the exact same model & finish in different sizes
 *    (e.g. 17x25x7 cm vs 25x35x10 cm glossy vertical gift bag) → optional 1-click
 *    photo distribution across sizes.
 */

import { Product, Variant } from '../types';
import { isPlaceholderImage } from './productImageHelper';
import { getCleanVariantDisplayLabel } from './productSpecs';

// Visual / finish / color / side keywords that distinguish DIFFERENT physical looks
// (must NEVER be merged silently unless both items share the same keyword).
const VISUAL_DISTINCTION_TOKENS = [
  // Arabic finishes / materials / colors / sides
  'لامع',
  'مطفي',
  'مات',
  'سلوفان لامع',
  'سلوفان مطفي',
  'كرافت',
  'أبيض',
  'ابيض',
  'أسود',
  'اسود',
  'ذهبي',
  'فضي',
  'شفاف',
  'أحمر',
  'احمر',
  'أزرق',
  'ازرق',
  'أخضر',
  'اخضر',
  'أصفر',
  'اصفر',
  'بني',
  'رمادي',
  'زهري',
  'وردي',
  'برتقالي',
  'بنفسجي',
  'عمودي',
  'عمودية',
  'أفقي',
  'افقي',
  'أفقية',
  'افقية',
  'مربع',
  'مربعة',
  'دائري',
  'دائرية',
  'وجه واحد',
  'وجهين',
  'مضئ',
  'مضيء',
  'مضيئة',
  'غير مضيء',
  'بدون إضاءة',
  'بارز',
  'محفور',
  'ليزر',
  'مغناطيس',
  'بلاستيك',
  'معدن',
  'خشب',
  'جلد',
  'قماش',
  // Turkish equivalents
  'parlak',
  'mat',
  'kraft',
  'beyaz',
  'siyah',
  'altın',
  'altin',
  'gümüş',
  'gumus',
  'şeffaf',
  'seffaf',
  'kırmızı',
  'kirmizi',
  'mavi',
  'yeşil',
  'yesil',
  'sarı',
  'sari',
  'kahverengi',
  'gri',
  'pembe',
  'turuncu',
  'mor',
  'dikey',
  'yatay',
  'kare',
  'yuvarlak',
  'tek yön',
  'çift yön',
  'tek yon',
  'cift yon',
  'ışıklı',
  'isikli',
  'ışıksız',
  'isiksiz',
];

const QTY_UNIT_PATTERN =
  '(?:قطعة|قطع|كرت|كروت|ظرف|أظرف|اظرف|دفتر|دفاتر|علبة|علب|كيس|أكياس|اكياس|حقيبة|حقائب|ملصق|ملصقات|ستيكر|ستيكرات|بروشور|فولدر|ورقة|أوراق|اوراق|مجموعة|طقم|حبة|حبات|نسخة|نسخ|كوب|أكواب|اكواب|مناديل|منديل|adet|ad\\.?|paket|paketi|kutu|çanta|canta|kart|etiket|yaprak|takım|takim|pcs|pc|piece|pieces|pack|packs)';

const QUANTITY_PHRASE_REGEX = new RegExp(
  `(?:\\b(?:باقة|بباقة|عدد|كمية|كميه|حزمة|باكيت)\\s*)?\\d[\\d.,]*\\s*${QTY_UNIT_PATTERN}(?:\\s*paketi)?`,
  'gi'
);

const DIMENSION_REGEX =
  /\b\d+(?:[.,]\d+)?\s*[x×*]\s*\d+(?:[.,]\d+)?(?:\s*[x×*]\s*\d+(?:[.,]\d+)?)?\s*(?:cm|mm|m|سم|مم|م)?\b/gi;

function normalizeArabicText(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/^⬅️?\s*/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F\u0670]/g, '') // Arabic diacritics
    .replace(/['"`«»()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeEbat(ebat?: string): string {
  if (!ebat) return '';
  return ebat
    .toLowerCase()
    .replace(/×|\*/g, 'x')
    .replace(/\s*(cm|mm|سم|مم)\b/gi, '')
    .replace(/\s+/g, '')
    .trim();
}

function extractVisualTokens(text: string): Set<string> {
  const norm = normalizeArabicText(text);
  const found = new Set<string>();
  for (const token of VISUAL_DISTINCTION_TOKENS) {
    const normToken = normalizeArabicText(token);
    if (normToken && norm.includes(normToken)) {
      found.add(normToken);
    }
  }
  return found;
}

/**
 * Strips all quantity/pack phrases and standalone pack counts from a title.
 */
export function stripQuantityFromTitle(raw: string): string {
  if (!raw) return '';
  let s = normalizeArabicText(raw);
  // Remove explicit quantity expressions like "بباقة 250 قطعة", "1000 قطعة", "500 Adet Paketi"
  s = s.replace(QUANTITY_PHRASE_REGEX, ' ');
  // Remove standalone multiplier prefixes like "x1000", "1000x"
  s = s.replace(/\bx\s*\d{2,6}\b|\b\d{2,6}\s*x\b/gi, ' ');
  // Remove leading/trailing separator artifacts and pure numbers that look like pack counts (>= 10, not part of dimensions)
  s = s.replace(/(?:^|[\s\-–—:|/])(?:باقه|بباقه|عدد|كميه|paket|paketi)(?=$|[\s\-–—:|/])/gi, ' ');
  s = s.replace(/[\-–—:|/]+/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

/**
 * Strips both quantities AND dimensions (e.g. 17x25x7 cm) to identify the base visual model.
 */
export function stripQuantityAndDimensions(raw: string): string {
  const withoutQty = stripQuantityFromTitle(raw);
  return withoutQty
    .replace(DIMENSION_REGEX, ' ')
    .replace(/\b(?:cm|mm|سم|مم)\b/gi, ' ')
    .replace(/\b(?:مقاس|قياس|حجم|ebat|boy|size)\s*\d*\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Determines whether a single variant inside a parent product only differs by quantity/count
 * (e.g., 250 قطعة, 500 قطعة, 1000 قطعة, 2000 قطعة) and therefore represents the EXACT SAME
 * visual product as its parent.
 */
export function isQuantityOnlyVariant(
  variant: Pick<Variant, 'nameAr' | 'nameTr' | 'ebat' | 'material' | 'unitNote'> | null | undefined,
  parent: Pick<Product, 'nameAr' | 'nameTr' | 'ebat' | 'material'> | null | undefined
): boolean {
  if (!variant || !parent) return false;

  // 1. If variant explicitly declares a DIFFERENT size (ebat) from the parent, it is NOT quantity-only.
  const parentEbat = normalizeEbat(parent.ebat);
  const varEbat = normalizeEbat(variant.ebat);
  if (parentEbat && varEbat && parentEbat !== varEbat) {
    return false;
  }

  // 2. If variant explicitly declares a DIFFERENT material from the parent, check if meaningfully different.
  const parentMat = normalizeArabicText(parent.material || '');
  const varMat = normalizeArabicText(variant.material || '');
  if (parentMat && varMat && parentMat !== varMat && !parentMat.includes(varMat) && !varMat.includes(parentMat)) {
    return false;
  }

  const rawName = (variant.nameAr || variant.nameTr || '').replace(/^⬅️?\s*/g, '').trim();
  if (!rawName) return false;

  // 3. Check if variant introduces visual/color/finish words NOT present in parent
  const parentTokens = extractVisualTokens(`${parent.nameAr || ''} ${parent.nameTr || ''} ${parent.material || ''}`);
  const varTokens = extractVisualTokens(`${variant.nameAr || ''} ${variant.nameTr || ''}`);
  for (const tok of varTokens) {
    if (!parentTokens.has(tok)) {
      return false;
    }
  }

  // 4. Verify the variant actually contains a quantity/pack indicator
  const hasQtySignal =
    new RegExp(`\\d[\\d.,]*\\s*${QTY_UNIT_PATTERN}`, 'i').test(rawName) ||
    /^\d[\d.,]*$/.test(rawName) ||
    new RegExp(`\\d[\\d.,]*\\s*${QTY_UNIT_PATTERN}`, 'i').test(variant.unitNote || '');

  if (!hasQtySignal) return false;

  // 5. Strip quantity from variant name and compare remainder against parent name
  const strippedVar = stripQuantityFromTitle(rawName);
  if (!strippedVar || /^\d+$/.test(strippedVar)) {
    // e.g. "250 قطعة", "500 قطعة", "1000 Adet", "باقة 2000 قطعة"
    return true;
  }

  // e.g. "باقة 250 قطعة - حقيبة إكسسوارات وهدايا عمودية 17x25x7 cm لامع"
  const strippedParentAr = stripQuantityFromTitle(parent.nameAr || '');
  const strippedParentTr = stripQuantityFromTitle(parent.nameTr || '');

  if (
    (strippedParentAr && (strippedParentAr.includes(strippedVar) || strippedVar.includes(strippedParentAr))) ||
    (strippedParentTr && (strippedParentTr.includes(strippedVar) || strippedVar.includes(strippedParentTr)))
  ) {
    return true;
  }

  // Fallback token overlap check (>= 75% of remaining words exist in parent title)
  const parentWords = new Set(
    `${strippedParentAr} ${strippedParentTr}`.split(/\s+/).filter((w) => w.length >= 2)
  );
  const varWords = strippedVar.split(/\s+/).filter((w) => w.length >= 2);
  if (varWords.length === 0) return true;
  const overlapCount = varWords.filter((w) => parentWords.has(w)).length;
  return overlapCount / varWords.length >= 0.75;
}

/**
 * Inspects a product and returns metadata about its quantity-only variants.
 */
export function getProductQuantityVariantsInfo(product: Product | null | undefined, isAr = true): {
  hasQuantityVariants: boolean;
  quantityVariants: Variant[];
  allVariantsAreQuantityOnly: boolean;
  labels: string[];
} {
  const variants = product?.variants || [];
  if (!product || variants.length === 0) {
    return {
      hasQuantityVariants: false,
      quantityVariants: [],
      allVariantsAreQuantityOnly: false,
      labels: [],
    };
  }

  const quantityVariants = variants.filter((v) => isQuantityOnlyVariant(v, product));
  const labels = quantityVariants
    .map((v) => getCleanVariantDisplayLabel(v, product, isAr) || (isAr ? v.nameAr : v.nameTr) || '')
    .filter(Boolean);

  return {
    hasQuantityVariants: quantityVariants.length > 0,
    quantityVariants,
    allVariantsAreQuantityOnly: quantityVariants.length === variants.length,
    labels,
  };
}

/**
 * Synchronizes a product's main image (and optional gallery) across ALL its quantity-only variants
 * so every quantity tier (250 / 500 / 1000 / 2000 قطعة) uses the exact same image everywhere
 * (ProductPage, Cart, Excel Sheet, Firestore).
 */
export function syncImageAcrossQuantityVariants(
  product: Product,
  imageUrl: string,
  galleryImages?: string[]
): Product {
  const cleanUrl = (imageUrl || '').trim();
  const nextImages = galleryImages
    ? Array.from(new Set(galleryImages.map((u) => (u || '').trim()).filter((u) => u && !isPlaceholderImage(u))))
    : product.images;

  const variants = product.variants || [];
  if (variants.length === 0) {
    return {
      ...product,
      image: cleanUrl,
      ...(nextImages ? { images: nextImages } : {}),
    };
  }

  const updatedVariants = variants.map((v) => {
    if (isQuantityOnlyVariant(v, product)) {
      return {
        ...v,
        image: cleanUrl,
      };
    }
    return v;
  });

  return {
    ...product,
    image: cleanUrl,
    ...(nextImages ? { images: nextImages } : {}),
    variants: updatedVariants,
  };
}

/**
 * Canonical identity key for detecting SEPARATE products in the catalog
 * that are the exact same physical product differing ONLY by quantity.
 */
export function getQuantityStrippedIdentityKey(product: Pick<Product, 'catId' | 'nameAr' | 'nameTr' | 'ebat' | 'material'>): string {
  const baseTitle = stripQuantityFromTitle(product.nameAr || product.nameTr || '');
  const ebat = normalizeEbat(product.ebat || (product.nameAr || '').match(DIMENSION_REGEX)?.[0] || '');
  const visualTokens = Array.from(
    extractVisualTokens(`${product.nameAr || ''} ${product.nameTr || ''} ${product.material || ''}`)
  )
    .sort()
    .join(',');
  return `${product.catId || 0}::${baseTitle}::${ebat}::${visualTokens}`;
}

/**
 * Finds separate catalog products that represent the EXACT same product differing only by quantity
 * (or sharing the same parentSku).
 */
export function findQuantitySiblingProducts(target: Product, allProducts: Product[]): Product[] {
  if (!target || !Array.isArray(allProducts) || allProducts.length === 0) return [];
  const targetKey = getQuantityStrippedIdentityKey(target);
  const targetParentSku = (target.parentSku || '').trim().toUpperCase();
  const targetSku = (target.sku || target.id || '').trim().toUpperCase();
  const baseTitle = stripQuantityFromTitle(target.nameAr || target.nameTr || '');
  if (!baseTitle || baseTitle.length < 4) return [];

  return allProducts.filter((other) => {
    if (!other || other.id === target.id) return false;

    // 1. Direct parentSku relationship
    const otherParentSku = (other.parentSku || '').trim().toUpperCase();
    const otherSku = (other.sku || other.id || '').trim().toUpperCase();
    if (
      (targetParentSku && (otherParentSku === targetParentSku || otherSku === targetParentSku)) ||
      (targetSku && otherParentSku === targetSku)
    ) {
      return true;
    }

    // 2. Identical category + quantity-stripped title + size + visual finish tokens
    if (Number(other.catId) !== Number(target.catId)) return false;
    return getQuantityStrippedIdentityKey(other) === targetKey;
  });
}

/**
 * Finds separate catalog products that share the exact same model & visual finish
 * in DIFFERENT sizes (e.g., all sizes of "حقيبة إكسسوارات وهدايا عمودية لامع").
 * Excludes exact quantity siblings (which are handled by findQuantitySiblingProducts).
 */
export function findSameModelDifferentSizeProducts(target: Product, allProducts: Product[]): Product[] {
  if (!target || !Array.isArray(allProducts) || allProducts.length === 0) return [];
  const targetModel = stripQuantityAndDimensions(target.nameAr || target.nameTr || '');
  if (!targetModel || targetModel.length < 6) return [];

  const targetVisual = Array.from(
    extractVisualTokens(`${target.nameAr || ''} ${target.nameTr || ''} ${target.material || ''}`)
  )
    .sort()
    .join(',');

  const exactSiblingIds = new Set(findQuantitySiblingProducts(target, allProducts).map((p) => p.id));

  return allProducts.filter((other) => {
    if (!other || other.id === target.id || exactSiblingIds.has(other.id)) return false;
    if (Number(other.catId) !== Number(target.catId)) return false;

    const otherModel = stripQuantityAndDimensions(other.nameAr || other.nameTr || '');
    if (otherModel !== targetModel) return false;

    const otherVisual = Array.from(
      extractVisualTokens(`${other.nameAr || ''} ${other.nameTr || ''} ${other.material || ''}`)
    )
      .sort()
      .join(',');

    return otherVisual === targetVisual;
  });
}
