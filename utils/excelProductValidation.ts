import { Product } from '../types';
import { CATEGORIES } from '../constants';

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
  customSuppliers?: { id?: string; name: string; code?: string; url?: string; costTRY?: number; costUSD?: number }[];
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
  supplierCode?: string;
  supplierUrl?: string;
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
  fieldInstallMode?: 'auto' | 'enabled' | 'disabled'; // 🛠️ خدمة التركيب الميداني
  missingLeadingColumns?: number;
}

export function sanitizeExternalSupplierUrl(raw?: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (!/^https?:\/\/\S+$/i.test(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

const hasSupplierEntryFields = (item: any): boolean => {
  if (!item || typeof item !== 'object') return false;
  if (
    String(item.supplier || '').trim() ||
    String(item.supplierCode || '').trim() ||
    String(item.supplierUrl || '').trim() ||
    String(item.supplier1Name || '').trim() ||
    String(item.supplier2Name || '').trim() ||
    String(item.supplier3Name || '').trim()
  ) {
    return true;
  }
  const numericCostKeys = [
    'costPriceTRY',
    'costPriceUSD',
    'supplier1CostTRY',
    'supplier2CostTRY',
    'supplier3CostTRY',
    'supplierTurmatsanCostTRY',
    'supplierSentezCostTRY',
    'supplierToramanCostTRY',
    'supplierVinilturkCostTRY',
    'supplierVinilturkCostUSD',
    'supplierTeknobaskiCostTRY',
    'supplierTeknobaskiCostUSD',
    'supplierPrestijCostTRY',
    'supplierPrestijCostUSD',
    'supplierRifCostTRY',
    'supplierRifCostUSD',
  ];
  for (const k of numericCostKeys) {
    const val = Number(item[k]);
    if (!Number.isNaN(val) && val > 0) return true;
  }
  if (Array.isArray(item.customSuppliers)) {
    const hasCustom = item.customSuppliers.some(
      (cs: any) =>
        Boolean(String(cs?.name || '').trim()) ||
        Boolean(String(cs?.code || '').trim()) ||
        Boolean(String(cs?.url || '').trim()) ||
        Number(cs?.costTRY) > 0 ||
        Number(cs?.costUSD) > 0
    );
    if (hasCustom) return true;
  }
  return false;
};

export function hasProductAssignedSupplier(product: Partial<Product>): boolean {
  if (!product) return false;
  if (hasSupplierEntryFields(product)) return true;
  if (Array.isArray(product.variants) && product.variants.some((v) => hasSupplierEntryFields(v))) {
    return true;
  }
  return false;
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
 * Comprehensive Product Validation & Change Diff Generator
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
    const isHeaderRow =
      cleanSku === 'SKU' ||
      cleanSku === 'PRODUCT SKU' ||
      cleanSku === 'ITEM SKU' ||
      cleanSku === 'ÜRÜN KODU' ||
      cleanSku === 'كود المنتج' ||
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
