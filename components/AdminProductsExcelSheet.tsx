import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Product, Variant, Lang } from '../types';
import { CATEGORIES, OFFICIAL_UMBRELLAS, PRODUCTS_DB } from '../constants';
import { triggerActionPopup } from '../utils/actionPopup';
import {
  EXCEL_COLUMNS,
  inferCategoryIdFromSubCat,
  inferAutoRoutedUmbrellaCategory,
  getProductExtraCategoryIds,
  analyzeUploadedCategoriesTree,
  splitEffectiveCategoryPath,
  generateProductsXlsxBlob,
  generateProductsTsv,
  resolveEnrichedSubCatTreePath,
} from '../utils/excelProductSync';
import { sanitizeExternalSupplierUrl } from '../utils/excelProductValidation';
import {
  buildCategoryFoldersAndEntries,
  getProductSubFolderTitleAr,
  getCuratedSubFoldersForCategory,
} from '../utils/productFolderGrouping';
import { normalizeCategoryAliasKey } from '../utils/categoryTreeSync';
import { isQuantityOnlyVariant } from '../utils/productQuantityFamily';
import {
  getProductDefaultImage,
  isPlaceholderImage,
  resolveCloudinaryCatalogUrl,
  resolveVariantBrandedPhoto,
} from '../utils/productImageHelper';
import { uploadProductStudioImage, normalizeProductStudioImageUrl, buildProductStudioAssetIdentity } from '../utils/cloudinary';
import { runCategoryTreeAutoSyncAdvisor } from '../utils/aiCategoryTreeHelper';
import {
  saveProductsBatchToFirestore,
  hydrateAdminPrivateFinancials,
  pushCatalogSnapshotToServer
} from '../firebaseService';
import {
  deleteProductFromFirestore,
  getPrintHousesFromFirestore,
  savePrintHousesToFirestore
} from '../adminFirebaseService';
import { downloadFile } from '../utils/downloadHelper';
import {
  PrintHouseConfig,
  loadPrintHousesRegistry,
  savePrintHousesRegistry,
} from '../utils/printHousesRegistry';
import { getCanonicalProductDevNote } from '../utils/productDevNotesEngine';
import {
  getPreferredVariantNameArForExcel,
  parseFieldInstallModeValue,
  resolveEffectiveFieldInstallEnabled,
} from '../utils/productSpecs';
import type {
  OcrCatalogRowSummary,
  OcrPublishPayload,
  EngineeredRowPayload,
} from './AdminInvoiceOcrModal';
import { OperationProgressBar, OperationProgressState } from './OperationProgressBar';
import {
  cleanCatalogTextValue,
  explainCatalogTextFix,
  isIntentionalFreeTrialItem,
  buildFullCatalogAuditSummary,
} from '../utils/catalogFixSuggestions';
import {
  AdminCatalogFixReviewerModal,
  CatalogFixApplyPayload,
  ReviewerTabKey,
  renderHighlightedDiffBefore,
} from './AdminCatalogFixReviewerModal';
import { stripBidiMarks } from '../translations';

const AdminPrintHousesModal = React.lazy(() => import('./AdminPrintHousesModal'));
const AdminInvoiceOcrModal = React.lazy(() => import('./AdminInvoiceOcrModal'));
const AdminBadgesAdvisorModal = React.lazy(() =>
  import('./AdminBadgesAdvisorModal').then((m) => ({ default: m.AdminBadgesAdvisorModal }))
);
const AdminCatalogPromptStudioModal = React.lazy(() =>
  import('./AdminCatalogPromptStudioModal').then((m) => ({ default: m.AdminCatalogPromptStudioModal }))
);
import type { TreeChangeEvent } from './AdminTreeFolderManagerModal';

const AdminTreeFolderGuideModal = React.lazy(() =>
  import('./AdminTreeFolderManagerModal').then((m) => ({ default: m.AdminTreeFolderGuideModal }))
);
const AdminSubCatCellPickerModal = React.lazy(() =>
  import('./AdminTreeFolderManagerModal').then((m) => ({ default: m.AdminSubCatCellPickerModal }))
);

export interface AdminProductsExcelSheetProps {
  lang: Lang;
  products: Product[];
  setProducts: React.Dispatch<React.SetStateAction<Product[]>>;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  searchQuery?: string;
  selectedCategoryFilter?: string;
}

type ColumnGroupKey = 'core' | 'pricing' | 'content' | 'all';

interface SheetColumnDef {
  colIndex: number; // 0..39 matching EXCEL_COLUMNS
  letter: string;
  key: keyof SheetRowData;
  labelAr: string;
  labelTr: string;
  width: number;
  numeric?: boolean;
  group: 'core' | 'pricing' | 'content';
  type?: 'text' | 'number' | 'select_type' | 'select_install';
}

interface SheetRowData {
  _uid: string;
  _kind: 'category_header' | 'product' | 'variant';
  _isSubFolderHeader?: boolean;
  _subFolderTitle?: string;
  _subFolderCount?: number;
  _catId: number;
  _umbrellaId: number;
  _productId: string;
  _variantId?: string;
  _dirty?: boolean;
  _isNew?: boolean;
  _deleted?: boolean;
  // 39 Excel columns (indices 0..38)
  subCatName: string;
  nameAr: string;
  nameTr: string;
  sku: string;
  parentSku: string;
  productTypeLabel: string; // 'منتج' | 'أب' | 'متغير'
  ebat: string;
  unitNote: string;
  material: string;
  price: string;
  costPriceTRY: string;
  costPriceUSD: string;
  supplierTurmatsanCostTRY: string;
  supplierSentezCostTRY: string;
  supplierToramanCostTRY: string;
  supplierVinilturkCostTRY: string;
  supplierVinilturkCostUSD: string;
  supplierTeknobaskiCostTRY: string;
  supplierTeknobaskiCostUSD: string;
  supplierPrestijCostTRY: string;
  supplierPrestijCostUSD: string;
  supplierRifCostTRY: string;
  supplierRifCostUSD: string;
  prepTime: string;
  weightKg: string;
  descAr: string;
  seoTitle: string;
  keywords: string;
  seoMetaDesc: string;
  image: string;
  supplier: string;
  supplierCode: string;
  supplierUrl: string;
  internalNotes: string;
  printType: string;
  expandedDescAr: string;
  specifications: string;
  fileInstructions: string;
  shippingInfo: string;
  devNotes: string;
  marketingBadges: string;
  fieldInstallMode: string;
  // Optional translated fields managed via Before/After Reviewer & preserved on Save
  _pendingNameEn?: string;
  _pendingDescTr?: string;
  _pendingExpandedDescTr?: string;
  _pendingDescEn?: string;
  _pendingExpandedDescEn?: string;
}

interface SheetAuditIssue {
  id: string;
  uid: string;
  rowLabel: string;
  sku: string;
  colIndex: number;
  fieldKey: keyof SheetRowData;
  severity: 'error' | 'warning';
  code:
    | 'zero_price'
    | 'margin_loss'
    | 'missing_sku'
    | 'duplicate_sku'
    | 'missing_name'
    | 'orphan_variant'
    | 'category_mismatch'
    | 'category_missing_tree'
    | 'dirty_text';
  messageAr: string;
  messageTr: string;
  detailReasonAr?: string;
  detailReasonTr?: string;
  beforeValue?: string;
  afterValue?: string;
  isFreeTrial?: boolean;
  autoFixable: boolean;
}

const COL_WIDTHS_STORAGE_KEY = 'alaa_excel_col_widths_v1';
const AUTOSAVE_STORAGE_KEY = 'alaa_excel_autosave_v1';

const getExcelColLetter = (index: number): string => {
  let n = index;
  let s = '';
  while (n >= 0) {
    s = String.fromCharCode((n % 26) + 65) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
};

const SHEET_COLUMNS: SheetColumnDef[] = [
  { colIndex: 0, letter: getExcelColLetter(0), key: 'subCatName', labelAr: 'الشجرة والمجلد (القسم الفرعي)', labelTr: 'Ağaç / Alt Kategori', width: 295, group: 'core' },
  { colIndex: 1, letter: getExcelColLetter(1), key: 'nameAr', labelAr: 'اسم المنتج (العربي)', labelTr: 'Ürün Adı (AR)', width: 255, group: 'core' },
  { colIndex: 2, letter: getExcelColLetter(2), key: 'nameTr', labelAr: 'اسم المنتج (التركي)', labelTr: 'Ürün Adı (TR)', width: 220, group: 'core' },
  { colIndex: 3, letter: getExcelColLetter(3), key: 'sku', labelAr: 'كود المنتج (SKU)', labelTr: 'SKU Kodu', width: 135, group: 'core' },
  { colIndex: 4, letter: getExcelColLetter(4), key: 'parentSku', labelAr: 'كود الأب (Parent)', labelTr: 'Ana SKU', width: 135, group: 'core' },
  { colIndex: 5, letter: getExcelColLetter(5), key: 'productTypeLabel', labelAr: 'النوع (منتج/أب/متغير)', labelTr: 'Tip', width: 98, group: 'core', type: 'select_type' },
  { colIndex: 6, letter: getExcelColLetter(6), key: 'ebat', labelAr: 'المقاس (Ebat)', labelTr: 'Ebat', width: 130, group: 'core' },
  { colIndex: 7, letter: getExcelColLetter(7), key: 'unitNote', labelAr: 'الوحدة / القياس', labelTr: 'Birim', width: 118, group: 'core' },
  { colIndex: 8, letter: getExcelColLetter(8), key: 'material', labelAr: 'المادة', labelTr: 'Materyal', width: 185, group: 'core' },
  { colIndex: 9, letter: getExcelColLetter(9), key: 'price', labelAr: 'سعر المبيع (₺)', labelTr: 'Satış (₺)', width: 112, numeric: true, group: 'core', type: 'number' },

  { colIndex: 10, letter: getExcelColLetter(10), key: 'costPriceTRY', labelAr: 'سعر الجملة / التكلفة (₺)', labelTr: 'Toptan Maliyet (₺)', width: 132, numeric: true, group: 'pricing', type: 'number' },
  { colIndex: 11, letter: getExcelColLetter(11), key: 'costPriceUSD', labelAr: 'سعر الجملة ($)', labelTr: 'Toptan ($)', width: 108, numeric: true, group: 'pricing', type: 'number' },
  { colIndex: 12, letter: getExcelColLetter(12), key: 'supplierTurmatsanCostTRY', labelAr: 'Turmatsan (₺)', labelTr: 'Turmatsan (₺)', width: 110, numeric: true, group: 'pricing', type: 'number' },
  { colIndex: 13, letter: getExcelColLetter(13), key: 'supplierSentezCostTRY', labelAr: 'SENTEZ (₺)', labelTr: 'SENTEZ (₺)', width: 105, numeric: true, group: 'pricing', type: 'number' },
  { colIndex: 14, letter: getExcelColLetter(14), key: 'supplierToramanCostTRY', labelAr: 'Toraman (₺)', labelTr: 'Toraman (₺)', width: 105, numeric: true, group: 'pricing', type: 'number' },
  { colIndex: 15, letter: getExcelColLetter(15), key: 'supplierVinilturkCostTRY', labelAr: 'Vinilturk (₺)', labelTr: 'Vinilturk (₺)', width: 105, numeric: true, group: 'pricing', type: 'number' },
  { colIndex: 16, letter: getExcelColLetter(16), key: 'supplierVinilturkCostUSD', labelAr: 'Vinilturk ($)', labelTr: 'Vinilturk ($)', width: 105, numeric: true, group: 'pricing', type: 'number' },
  { colIndex: 17, letter: getExcelColLetter(17), key: 'supplierTeknobaskiCostTRY', labelAr: 'Teknobaski (₺)', labelTr: 'Teknobaski (₺)', width: 115, numeric: true, group: 'pricing', type: 'number' },
  { colIndex: 18, letter: getExcelColLetter(18), key: 'supplierTeknobaskiCostUSD', labelAr: 'Teknobaski ($)', labelTr: 'Teknobaski ($)', width: 115, numeric: true, group: 'pricing', type: 'number' },
  { colIndex: 19, letter: getExcelColLetter(19), key: 'supplierPrestijCostTRY', labelAr: 'Prestij (₺)', labelTr: 'Prestij (₺)', width: 100, numeric: true, group: 'pricing', type: 'number' },
  { colIndex: 20, letter: getExcelColLetter(20), key: 'supplierPrestijCostUSD', labelAr: 'Prestij ($)', labelTr: 'Prestij ($)', width: 100, numeric: true, group: 'pricing', type: 'number' },
  { colIndex: 21, letter: getExcelColLetter(21), key: 'supplierRifCostTRY', labelAr: 'Rif (₺)', labelTr: 'Rif (₺)', width: 95, numeric: true, group: 'pricing', type: 'number' },
  { colIndex: 22, letter: getExcelColLetter(22), key: 'supplierRifCostUSD', labelAr: 'Rif ($)', labelTr: 'Rif ($)', width: 95, numeric: true, group: 'pricing', type: 'number' },

  { colIndex: 23, letter: getExcelColLetter(23), key: 'prepTime', labelAr: 'وقت التحضير', labelTr: 'Hazırlık', width: 120, group: 'content' },
  { colIndex: 24, letter: getExcelColLetter(24), key: 'weightKg', labelAr: 'الوزن (كغ)', labelTr: 'Ağırlık (kg)', width: 95, group: 'content' },
  { colIndex: 25, letter: getExcelColLetter(25), key: 'descAr', labelAr: 'الوصف الأساسي (SEO)', labelTr: 'Kısa Açıklama', width: 240, group: 'content' },
  { colIndex: 26, letter: getExcelColLetter(26), key: 'seoTitle', labelAr: 'SEO Title', labelTr: 'SEO Başlık', width: 190, group: 'content' },
  { colIndex: 27, letter: getExcelColLetter(27), key: 'keywords', labelAr: 'الكلمات المفتاحية', labelTr: 'Anahtar Kelimeler', width: 200, group: 'content' },
  { colIndex: 28, letter: getExcelColLetter(28), key: 'seoMetaDesc', labelAr: 'وصف الميتا (Meta)', labelTr: 'Meta Açıklama', width: 220, group: 'content' },
  { colIndex: 29, letter: getExcelColLetter(29), key: 'image', labelAr: 'رابط الصورة', labelTr: 'Görsel URL', width: 190, group: 'content' },
  { colIndex: 30, letter: getExcelColLetter(30), key: 'supplier', labelAr: 'المورد / المصدر', labelTr: 'Tedarikçi / Kaynak', width: 155, group: 'content' },
  { colIndex: 31, letter: getExcelColLetter(31), key: 'internalNotes', labelAr: 'ملاحظات المورد الداخلية', labelTr: 'İç Notlar', width: 210, group: 'content' },
  { colIndex: 32, letter: getExcelColLetter(32), key: 'printType', labelAr: 'نوع المطبوعات', labelTr: 'Baskı Türü', width: 140, group: 'content' },
  { colIndex: 33, letter: getExcelColLetter(33), key: 'expandedDescAr', labelAr: 'الوصف الموسّع', labelTr: 'Detaylı Açıklama', width: 250, group: 'content' },
  { colIndex: 34, letter: getExcelColLetter(34), key: 'specifications', labelAr: 'المواصفات الفنية', labelTr: 'Teknik Özellikler', width: 210, group: 'content' },
  { colIndex: 35, letter: getExcelColLetter(35), key: 'fileInstructions', labelAr: 'تعليمات الملفات', labelTr: 'Dosya Hazırlık', width: 190, group: 'content' },
  { colIndex: 36, letter: getExcelColLetter(36), key: 'shippingInfo', labelAr: 'الإنتاج والشحن', labelTr: 'Üretim & Kargo', width: 185, group: 'content' },
  { colIndex: 37, letter: getExcelColLetter(37), key: 'devNotes', labelAr: 'ملاحظة البرمجة', labelTr: 'Sistem Notu', width: 170, group: 'content' },
  { colIndex: 38, letter: getExcelColLetter(38), key: 'marketingBadges', labelAr: 'شارات التسويق', labelTr: 'Pazarlama Rozetleri', width: 185, group: 'content' },
  { colIndex: 39, letter: getExcelColLetter(39), key: 'fieldInstallMode', labelAr: 'التركيب الميداني', labelTr: 'Yerinde Montaj', width: 160, group: 'core', type: 'select_install' },
  { colIndex: 40, letter: getExcelColLetter(40), key: 'supplierCode', labelAr: 'كود المورد', labelTr: 'Tedarikçi Kodu', width: 135, group: 'content' },
  { colIndex: 41, letter: getExcelColLetter(41), key: 'supplierUrl', labelAr: 'رابط المورد', labelTr: 'Tedarikçi URL', width: 220, group: 'content' },
];

const numToStr = (v: number | undefined | null): string =>
  v !== undefined && v !== null && !Number.isNaN(Number(v)) ? String(v) : '';

const valToStr = (v: string | number | string[] | undefined | null): string => {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) return v.join(' | ');
  return String(v);
};

const strToOptionalNum = (s: string): number | undefined => {
  const cleaned = (s || '').replace(/[^\d.,-]/g, '').replace(/,/g, '').trim();
  if (!cleaned) return undefined;
  const n = Number(cleaned);
  return Number.isNaN(n) ? undefined : n;
};

const getUmbrellaForCat = (catId: number): number => {
  const u = OFFICIAL_UMBRELLAS.find((umb) => umb.catIds.includes(catId));
  return u ? u.umbrellaId : 1;
};

const emptyBannerFields = (): Omit<SheetRowData, '_uid' | '_kind' | '_catId' | '_umbrellaId' | '_productId' | 'subCatName'> => ({
  nameAr: '', nameTr: '', sku: '', parentSku: '', productTypeLabel: '',
  ebat: '', unitNote: '', material: '', price: '',
  costPriceTRY: '', costPriceUSD: '',
  supplierTurmatsanCostTRY: '', supplierSentezCostTRY: '', supplierToramanCostTRY: '',
  supplierVinilturkCostTRY: '', supplierVinilturkCostUSD: '',
  supplierTeknobaskiCostTRY: '', supplierTeknobaskiCostUSD: '',
  supplierPrestijCostTRY: '', supplierPrestijCostUSD: '',
  supplierRifCostTRY: '', supplierRifCostUSD: '',
  prepTime: '', weightKg: '', descAr: '', seoTitle: '', keywords: '', seoMetaDesc: '',
  image: '', supplier: '', supplierCode: '', supplierUrl: '', internalNotes: '', printType: '', expandedDescAr: '',
  specifications: '', fileInstructions: '', shippingInfo: '', devNotes: '', marketingBadges: '', fieldInstallMode: '',
});

/**
 * RFC-4180 aware TSV clipboard parser for Excel & Google Sheets copy/paste.
 * Handles double-quoted multiline cells ("line1\nline2"), escaped quotes (""),
 * and CRLF/LF line endings without shattering a single product into broken rows.
 */
const parseClipboardTsvMatrix = (rawText: string): string[][] => {
  if (!rawText) return [];
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < rawText.length; i++) {
    const ch = rawText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < rawText.length && rawText[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"' && currentField.length === 0) {
        inQuotes = true;
      } else if (ch === '\t') {
        currentRow.push(currentField);
        currentField = '';
      } else if (ch === '\r') {
        if (i + 1 < rawText.length && rawText[i + 1] === '\n') i++;
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else if (ch === '\n') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  // Drop trailing completely empty rows (standard trailing newline from Excel)
  while (rows.length > 0 && rows[rows.length - 1].every((c) => !c.trim())) {
    rows.pop();
  }
  return rows;
};

const isExcelHeaderOrBannerRow = (cols: string[]): boolean => {
  if (cols.every((c) => !c.trim())) return true;
  const c0 = (cols[0] || '').trim();
  const c1 = (cols[1] || '').trim();
  const c2 = (cols[2] || '').trim();
  const c3 = (cols[3] || '').trim();

  // Detect standard Excel column header rows
  const c0Lower = c0.toLowerCase();
  const c1Lower = c1.toLowerCase();
  const c3Lower = c3.toLowerCase();
  if (
    c0.includes('القسم الفرعي') ||
    c0Lower === 'alt kategori' ||
    c0Lower === 'category' ||
    c1.includes('اسم المنتج') ||
    c1Lower.includes('ürün adı') ||
    c1Lower === 'product name' ||
    c3.includes('كود المنتج') ||
    c3Lower === 'sku' ||
    c3Lower === 'sku kodu'
  ) {
    return true;
  }

  // Detect category divider / umbrella banner rows (only first cell populated with banner marker)
  const otherFilled = cols.slice(1, 10).some((c) => c.trim().length > 0);
  if (!otherFilled && c0.length > 0) {
    if (
      c0.startsWith('📁') ||
      c0.startsWith('📂') ||
      c0.startsWith('⚠️') ||
      c0.startsWith('===') ||
      c0.startsWith('---') ||
      c0.startsWith('المظلة ') ||
      c0.startsWith('المظلة:')
    ) {
      return true;
    }
  }

  // Also detect pure separator rows where c0..c3 are empty and no meaningful product fields exist
  if (!c0 && !c1 && !c2 && !c3 && cols.every((c) => !c.trim() || /^[-=_*]+$/.test(c.trim()))) {
    return true;
  }

  return false;
};

const resolveSheetImageCell = (raw?: string | null): string => {
  if (!raw || isPlaceholderImage(raw)) return '';
  return resolveCloudinaryCatalogUrl(raw) || raw;
};

const buildFlatSheetRows = (products: Product[]): SheetRowData[] => {
  const result: SheetRowData[] = [];
  const sortedProds = [...products].sort((a, b) => {
    const ao = a.sortOrder ?? 999999;
    const bo = b.sortOrder ?? 999999;
    if (ao !== bo) return ao - bo;
    return (a.catId || 1) - (b.catId || 1);
  });

  const usedIds = new Set<string>();

  const pushProductAndVariants = (
    p: Product,
    cid: number,
    umbrellaId: number,
    catNameAr: string,
    explicitFolderTitle?: string
  ) => {
    usedIds.add(p.id);
    const variants = Array.isArray(p.variants) ? p.variants : [];
    const isParent =
      p.productType === 'parent' ||
      variants.length > 0 ||
      (p.sku || '').toUpperCase().endsWith('-SERIES');
    const kwStr = Array.isArray(p.keywords) ? p.keywords.join(', ') : (p.keywords || '');
    const subFolderTitle = explicitFolderTitle || getProductSubFolderTitleAr(p) || undefined;
    const enrichedSubCat = resolveEnrichedSubCatTreePath(p) || p.subCatName || catNameAr || '';

    result.push({
      _uid: `prod-${p.id}`,
      _kind: 'product',
      _subFolderTitle: subFolderTitle,
      _catId: cid,
      _umbrellaId: umbrellaId,
      _productId: p.id,
      subCatName: enrichedSubCat,
      nameAr: p.nameAr || '',
      nameTr: p.nameTr || '',
      sku: p.sku || p.id,
      parentSku: p.parentSku || '',
      productTypeLabel: isParent ? 'أب' : 'منتج',
      ebat: p.ebat || '',
      unitNote: p.unitNote || '',
      material: p.material || '',
      price: numToStr(p.price ?? 0),
      costPriceTRY: numToStr(p.costPriceTRY),
      costPriceUSD: numToStr(p.costPriceUSD),
      supplierTurmatsanCostTRY: numToStr(p.supplierTurmatsanCostTRY),
      supplierSentezCostTRY: numToStr(p.supplierSentezCostTRY),
      supplierToramanCostTRY: numToStr(p.supplierToramanCostTRY),
      supplierVinilturkCostTRY: numToStr(p.supplierVinilturkCostTRY),
      supplierVinilturkCostUSD: numToStr(p.supplierVinilturkCostUSD),
      supplierTeknobaskiCostTRY: numToStr(p.supplierTeknobaskiCostTRY),
      supplierTeknobaskiCostUSD: numToStr(p.supplierTeknobaskiCostUSD),
      supplierPrestijCostTRY: numToStr(p.supplierPrestijCostTRY),
      supplierPrestijCostUSD: numToStr(p.supplierPrestijCostUSD),
      supplierRifCostTRY: numToStr(p.supplierRifCostTRY),
      supplierRifCostUSD: numToStr(p.supplierRifCostUSD),
      prepTime: p.prepTime || p.productionDuration || '',
      weightKg: valToStr(p.weightKg),
      descAr: p.descAr || '',
      seoTitle: p.seoTitle || '',
      keywords: kwStr,
      seoMetaDesc: p.seoMetaDesc || '',
      image: resolveSheetImageCell(getProductDefaultImage(p)),
      supplier: p.supplier || '',
      supplierCode: p.supplierCode || '',
      supplierUrl: p.supplierUrl || '',
      internalNotes: p.internalNotes || '',
      printType: p.printType || '',
      expandedDescAr: p.expandedDescAr || '',
      specifications: valToStr(p.specifications),
      fileInstructions: valToStr(p.fileInstructions),
      shippingInfo: valToStr(p.shippingInfo),
      devNotes: getCanonicalProductDevNote(p),
      marketingBadges: p.marketingBadges || '',
      fieldInstallMode: p.fieldInstallMode || 'auto',
      _pendingNameEn: p.nameEn || undefined,
      _pendingDescTr: p.descTr || undefined,
      _pendingExpandedDescTr: p.expandedDescTr || undefined,
      _pendingDescEn: p.descEn || undefined,
      _pendingExpandedDescEn: p.expandedDescEn || undefined,
    });

    for (const v of variants) {
      const preferredVarNameAr = getPreferredVariantNameArForExcel(v, p) || v.nameAr || '';
      result.push({
        _uid: `var-${p.id}::${v.id}`,
        _kind: 'variant',
        _subFolderTitle: subFolderTitle,
        _catId: cid,
        _umbrellaId: umbrellaId,
        _productId: p.id,
        _variantId: v.id,
        subCatName: enrichedSubCat,
        nameAr: preferredVarNameAr.startsWith('⬅') ? preferredVarNameAr : `⬅️ ${preferredVarNameAr}`,
        nameTr: v.nameTr || '',
        sku: v.sku || v.id,
        parentSku: p.sku || p.id,
        productTypeLabel: 'متغير',
        ebat: v.ebat || p.ebat || '',
        unitNote: v.unitNote || p.unitNote || '',
        material: v.material || p.material || '',
        price: numToStr(v.price ?? 0),
        costPriceTRY: numToStr(v.costPriceTRY),
        costPriceUSD: numToStr(v.costPriceUSD),
        supplierTurmatsanCostTRY: numToStr(v.supplierTurmatsanCostTRY),
        supplierSentezCostTRY: numToStr(v.supplierSentezCostTRY),
        supplierToramanCostTRY: numToStr(v.supplierToramanCostTRY),
        supplierVinilturkCostTRY: numToStr(v.supplierVinilturkCostTRY),
        supplierVinilturkCostUSD: numToStr(v.supplierVinilturkCostUSD),
        supplierTeknobaskiCostTRY: numToStr(v.supplierTeknobaskiCostTRY),
        supplierTeknobaskiCostUSD: numToStr(v.supplierTeknobaskiCostUSD),
        supplierPrestijCostTRY: numToStr(v.supplierPrestijCostTRY),
        supplierPrestijCostUSD: numToStr(v.supplierPrestijCostUSD),
        supplierRifCostTRY: numToStr(v.supplierRifCostTRY),
        supplierRifCostUSD: numToStr(v.supplierRifCostUSD),
        prepTime: v.prepTime || v.productionDuration || '',
        weightKg: valToStr(v.weightKg),
        descAr: v.descAr || '',
        seoTitle: v.seoTitle || '',
        keywords: '',
        seoMetaDesc: v.seoMetaDesc || '',
        image:
          resolveSheetImageCell(resolveVariantBrandedPhoto(p, v)) ||
          resolveSheetImageCell(v.image) ||
          (isQuantityOnlyVariant(v, p) ? resolveSheetImageCell(getProductDefaultImage(p)) : ''),
        supplier: v.supplier || '',
        supplierCode: v.supplierCode || '',
        supplierUrl: v.supplierUrl || '',
        internalNotes: v.internalNotes || '',
        printType: v.printType || '',
        expandedDescAr: v.expandedDescAr || '',
        specifications: valToStr(v.specifications),
        fileInstructions: valToStr(v.fileInstructions),
        shippingInfo: valToStr(v.shippingInfo),
        devNotes: v.devNotes || '',
        marketingBadges: '',
        fieldInstallMode: '',
        _pendingNameEn: v.nameEn || undefined,
      });
    }
  };

  for (const umb of OFFICIAL_UMBRELLAS) {
    for (const cid of umb.catIds) {
      const cat = CATEGORIES.find((c) => c.id === cid);
      const catProds = sortedProds.filter((p) => Number(p.catId) === cid);
      if (catProds.length === 0) continue;

      result.push({
        _uid: `hdr-cat-${cid}`,
        _kind: 'category_header',
        _catId: cid,
        _umbrellaId: umb.umbrellaId,
        _productId: '',
        subCatName: `📁 ${cat?.nameAr || `قسم #${cid}`} (${cat?.nameTr || ''})`,
        ...emptyBannerFields(),
      });

      const grouped = buildCategoryFoldersAndEntries(catProds, cid, 'ar');
      for (const item of grouped.entries) {
        if (item.kind === 'folder') {
          const folder = item.folder;
          result.push({
            _uid: `hdr-folder-${cid}-${folder.id}`,
            _kind: 'category_header',
            _isSubFolderHeader: true,
            _subFolderTitle: folder.titleAr,
            _subFolderCount: folder.products.length,
            _catId: cid,
            _umbrellaId: umb.umbrellaId,
            _productId: '',
            subCatName: `📂 مجلد: ${folder.titleAr} (${folder.products.length} منتجات) — ضمن فئة: ${cat?.nameAr || ''}`,
            ...emptyBannerFields(),
          });
          for (const p of folder.products) {
            pushProductAndVariants(p, cid, umb.umbrellaId, cat?.nameAr || '', folder.titleAr);
          }
        } else {
          pushProductAndVariants(item.product, cid, umb.umbrellaId, cat?.nameAr || '');
        }
      }
    }
  }

  const leftovers = sortedProds.filter((p) => !usedIds.has(p.id));
  if (leftovers.length > 0) {
    result.push({
      _uid: 'hdr-cat-other',
      _kind: 'category_header',
      _catId: 0,
      _umbrellaId: 0,
      _productId: '',
      subCatName: '⚠️ منتجات غير مصنفة (بدون فئة رئيسية في الشجرة)',
      ...emptyBannerFields(),
    });
    for (const p of leftovers) {
      pushProductAndVariants(p, Number(p.catId) || 0, 0, '');
    }
  }

  return result;
};

/**
 * Builds the flat sheet rows incrementally across animation frames (by category chunks)
 * so the progress bar reports REAL processed product/row counts and true completion percentage.
 */
const buildFlatSheetRowsChunked = (
  products: Product[],
  onProgress: (info: { processedProducts: number; totalProducts: number; builtRows: number; percent: number }) => void,
  isCancelled: () => boolean
): Promise<SheetRowData[]> => {
  return new Promise((resolve) => {
    const result: SheetRowData[] = [];
    const sortedProds = [...products].sort((a, b) => {
      const ao = a.sortOrder ?? 999999;
      const bo = b.sortOrder ?? 999999;
      if (ao !== bo) return ao - bo;
      return (a.catId || 1) - (b.catId || 1);
    });

    const totalProducts = sortedProds.length;
    if (totalProducts === 0) {
      resolve([]);
      return;
    }

    const usedIds = new Set<string>();
    let processedProducts = 0;

    // Group products by category upfront in O(N)
    const prodsByCat = new Map<number, Product[]>();
    for (const p of sortedProds) {
      const cid = Number(p.catId) || 0;
      const list = prodsByCat.get(cid) || [];
      list.push(p);
      prodsByCat.set(cid, list);
    }

    // Build flat task list of (umbrellaId, catId) chunks
    const catTasks: Array<{ umbrellaId: number; catId: number }> = [];
    for (const umb of OFFICIAL_UMBRELLAS) {
      for (const cid of umb.catIds) {
        if ((prodsByCat.get(cid) || []).length > 0) {
          catTasks.push({ umbrellaId: umb.umbrellaId, catId: cid });
        }
      }
    }

    let taskIdx = 0;
    const CATS_PER_FRAME = 10;

    const runChunk = () => {
      if (isCancelled()) {
        resolve([]);
        return;
      }

      const endIdx = Math.min(catTasks.length, taskIdx + CATS_PER_FRAME);
      for (; taskIdx < endIdx; taskIdx++) {
        const { catId } = catTasks[taskIdx];
        const catProds = prodsByCat.get(catId) || [];
        if (catProds.length === 0) continue;
        // Reuse exact canonical row builder per category so output matches 100%
        const subRows = buildFlatSheetRows(catProds);
        for (const sr of subRows) {
          result.push(sr);
        }
        for (const p of catProds) {
          usedIds.add(p.id);
        }
        processedProducts += catProds.length;
      }

      if (taskIdx < catTasks.length) {
        const editableNow = result.filter((r) => r._kind !== 'category_header').length;
        const realPct = Math.min(99, Math.round((processedProducts / Math.max(1, totalProducts)) * 100));
        onProgress({
          processedProducts,
          totalProducts,
          builtRows: editableNow,
          percent: realPct,
        });
        window.requestAnimationFrame(runChunk);
        return;
      }

      // Leftovers (uncategorized)
      const leftovers = sortedProds.filter((p) => !usedIds.has(p.id));
      if (leftovers.length > 0) {
        const leftRows = buildFlatSheetRows(leftovers);
        for (const sr of leftRows) {
          result.push(sr);
        }
        processedProducts += leftovers.length;
      }

      const finalEditable = result.filter((r) => r._kind !== 'category_header').length;
      onProgress({
        processedProducts: totalProducts,
        totalProducts,
        builtRows: finalEditable,
        percent: 100,
      });
      resolve(result);
    };

    window.requestAnimationFrame(runChunk);
  });
};

const reorganizeSheetRowsPreserveState = (allRows: SheetRowData[]): SheetRowData[] => {
  const deletedRows = allRows.filter((r) => r._deleted);
  const activeProducts = allRows.filter((r) => !r._deleted && r._kind === 'product');
  const activeVariants = allRows.filter((r) => !r._deleted && r._kind === 'variant');

  const variantsByParentId = new Map<string, SheetRowData[]>();
  const variantsByParentSku = new Map<string, SheetRowData[]>();
  const orphanVariants: SheetRowData[] = [];

  for (const v of activeVariants) {
    let linked = false;
    if (v._productId) {
      const list = variantsByParentId.get(v._productId) || [];
      list.push(v);
      variantsByParentId.set(v._productId, list);
      linked = true;
    }
    if (v.parentSku.trim()) {
      const key = v.parentSku.trim().toUpperCase();
      const list = variantsByParentSku.get(key) || [];
      list.push(v);
      variantsByParentSku.set(key, list);
      linked = true;
    }
    if (!linked) {
      orphanVariants.push(v);
    }
  }

  const usedProductUids = new Set<string>();
  const usedVariantUids = new Set<string>();
  const result: SheetRowData[] = [];

  const pushParentAndChildren = (pRow: SheetRowData, cid: number, umbId: number, folderTitle?: string) => {
    if (usedProductUids.has(pRow._uid)) return;
    usedProductUids.add(pRow._uid);
    const updatedParent: SheetRowData = {
      ...pRow,
      _catId: cid,
      _umbrellaId: umbId,
      _subFolderTitle: folderTitle !== undefined ? folderTitle : pRow._subFolderTitle,
    };
    result.push(updatedParent);

    const byId = pRow._productId ? (variantsByParentId.get(pRow._productId) || []) : [];
    const skuKey = pRow.sku.trim().toUpperCase();
    const bySku = skuKey ? (variantsByParentSku.get(skuKey) || []) : [];
    const seen = new Set<string>();
    for (const v of [...byId, ...bySku]) {
      if (usedVariantUids.has(v._uid) || seen.has(v._uid)) continue;
      seen.add(v._uid);
      usedVariantUids.add(v._uid);
      result.push({
        ...v,
        _catId: cid,
        _umbrellaId: umbId,
        _subFolderTitle: updatedParent._subFolderTitle,
        subCatName: updatedParent.subCatName,
      });
    }
  };

  for (const umb of OFFICIAL_UMBRELLAS) {
    for (const cid of umb.catIds) {
      const cat = CATEGORIES.find((c) => c.id === cid);
      const catProds = activeProducts.filter((p) => Number(p._catId) === cid);
      if (catProds.length === 0) continue;

      result.push({
        _uid: `hdr-cat-${cid}`,
        _kind: 'category_header',
        _catId: cid,
        _umbrellaId: umb.umbrellaId,
        _productId: '',
        subCatName: `📁 ${cat?.nameAr || `قسم #${cid}`} (${cat?.nameTr || ''})`,
        ...emptyBannerFields(),
      });

      const rowByUid = new Map(catProds.map((r) => [r._uid, r]));
      const proxyProds = catProds.map((r, idx) => ({
        id: r._uid,
        sku: r.sku,
        catId: cid,
        nameAr: r.nameAr,
        nameTr: r.nameTr,
        subCatName: r.subCatName,
        sortOrder: idx + 1,
      } as Product));

      const grouped = buildCategoryFoldersAndEntries(proxyProds, cid, 'ar');
      for (const item of grouped.entries) {
        if (item.kind === 'folder') {
          const folder = item.folder;
          result.push({
            _uid: `hdr-folder-${cid}-${folder.id}`,
            _kind: 'category_header',
            _isSubFolderHeader: true,
            _subFolderTitle: folder.titleAr,
            _subFolderCount: folder.products.length,
            _catId: cid,
            _umbrellaId: umb.umbrellaId,
            _productId: '',
            subCatName: `📂 مجلد: ${folder.titleAr} (${folder.products.length} منتجات) — ضمن فئة: ${cat?.nameAr || ''}`,
            ...emptyBannerFields(),
          });
          for (const proxy of folder.products) {
            const match = rowByUid.get(proxy.id);
            if (match) pushParentAndChildren(match, cid, umb.umbrellaId, folder.titleAr);
          }
        } else {
          const match = rowByUid.get(item.product.id);
          if (match) pushParentAndChildren(match, cid, umb.umbrellaId, match._subFolderTitle);
        }
      }
    }
  }

  const leftovers = activeProducts.filter((p) => !usedProductUids.has(p._uid));
  const leftoverVars = [
    ...activeVariants.filter((v) => !usedVariantUids.has(v._uid)),
    ...orphanVariants.filter((v) => !usedVariantUids.has(v._uid)),
  ];
  if (leftovers.length > 0 || leftoverVars.length > 0) {
    result.push({
      _uid: 'hdr-cat-other',
      _kind: 'category_header',
      _catId: 0,
      _umbrellaId: 0,
      _productId: '',
      subCatName: '⚠️ منتجات غير مصنفة (بدون فئة رئيسية في الشجرة)',
      ...emptyBannerFields(),
    });
    for (const p of leftovers) {
      pushParentAndChildren(p, Number(p._catId) || 0, p._umbrellaId || 0);
    }
    for (const v of leftoverVars) {
      if (!usedVariantUids.has(v._uid)) {
        usedVariantUids.add(v._uid);
        result.push(v);
      }
    }
  }

  return [...result, ...deletedRows];
};

interface CellCoord {
  r: number;
  c: number;
}

// Skips re-rendering the heavy hidden Excel <table> while the full-screen Fix Reviewer modal is open
const FrozenWhileModalOpen = React.memo(
  ({ render }: { paused: boolean; render: () => React.ReactNode }) => <>{render()}</>,
  (prev, next) => prev.paused && next.paused
);

export const AdminProductsExcelSheet: React.FC<AdminProductsExcelSheetProps> = React.memo(({
  lang,
  products,
  setProducts,
  showToast,
  searchQuery: externalSearch = '',
  selectedCategoryFilter = 'all',
}) => {
  const [rows, setRows] = useState<SheetRowData[]>([]);
  const [isInitialSheetBuilding, setIsInitialSheetBuilding] = useState<boolean>(() => products.length > 0);
  const [initialLoadProgress, setInitialLoadProgress] = useState<OperationProgressState | null>(() =>
    products.length > 0
      ? {
          status: 'running',
          title: lang === 'ar' ? 'المرحلة 1 من 2: بناء صفوف جدول الإكسل...' : 'Aşama 1 / 2: Excel satırları hazırlanıyor...',
          detail:
            lang === 'ar'
              ? `بدء معالجة ${products.length} منتج`
              : `${products.length} ürün işleniyor`,
          current: 0,
          total: products.length,
          percent: 0,
        }
      : null
  );
  const [undoStack, setUndoStack] = useState<SheetRowData[][]>([]);
  const [redoStack, setRedoStack] = useState<SheetRowData[][]>([]);
  const [activeUmbrella, setActiveUmbrella] = useState<number | 'all' | 'unassigned'>(1);
  const [activeFolderCatId, setActiveFolderCatId] = useState<number | 'all' | 'unassigned'>('all');
  const [colGroup, setColGroup] = useState<ColumnGroupKey>('core');
  const [supplierFilter, setSupplierFilter] = useState<'all' | 'no_supplier' | 'has_supplier'>('all');
  const [localSearch, setLocalSearch] = useState('');
  const [activeCell, setActiveCell] = useState<CellCoord | null>(null);
  const [selectionEnd, setSelectionEnd] = useState<CellCoord | null>(null);
  const [isSelectingDrag, setIsSelectingDrag] = useState(false);
  const [isFillDragging, setIsFillDragging] = useState(false);
  const [fillTargetRow, setFillTargetRow] = useState<number | null>(null);
  const [editingCell, setEditingCell] = useState<CellCoord | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [deletedProductIds, setDeletedProductIds] = useState<string[]>([]);
  const [uploadingRowImageUid, setUploadingRowImageUid] = useState<string | null>(null);

  // Pro Excel UX Controls
  const [autoSaveEnabled, setAutoSaveEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTOSAVE_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [colWidths, setColWidths] = useState<Record<number, number>>(() => {
    try {
      const raw = localStorage.getItem(COL_WIDTHS_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [rowHeights, setRowHeights] = useState<Record<string, number>>({});
  const [resizingColIdx, setResizingColIdx] = useState<number | null>(null);
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [wrapText, setWrapText] = useState<boolean>(false);
  const [freezeFirstCols, setFreezeFirstCols] = useState<boolean>(false);
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);
  const [showFoldersSidebar, setShowFoldersSidebar] = useState<boolean>(false);
  const [showErrorPanel, setShowErrorPanel] = useState<boolean>(false);
  const [showFindReplace, setShowFindReplace] = useState<boolean>(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');

  // Print Houses Registry + Smart Invoice OCR / Product Engineer Modals
  const [printHouses, setPrintHouses] = useState<PrintHouseConfig[]>(() => loadPrintHousesRegistry());
  const [showPrintHousesModal, setShowPrintHousesModal] = useState<boolean>(false);
  const [showOcrModal, setShowOcrModal] = useState<boolean>(false);
  const [showBadgesAdvisorModal, setShowBadgesAdvisorModal] = useState<boolean>(false);
  const [showCatalogPromptStudio, setShowCatalogPromptStudio] = useState<boolean>(false);
  const [showFixReviewerModal, setShowFixReviewerModal] = useState<boolean>(false);
  const [fixReviewerInitialTab, setFixReviewerInitialTab] = useState<ReviewerTabKey>('guided');
  const [showPreSaveConfirmModal, setShowPreSaveConfirmModal] = useState<boolean>(false);
  const [highlightedJumpRowUid, setHighlightedJumpRowUid] = useState<string | null>(null);
  const jumpHighlightTimerRef = useRef<number | null>(null);
  const [showTreeFolderGuideModal, setShowTreeFolderGuideModal] = useState<boolean>(false);
  const [subCatPickerTarget, setSubCatPickerTarget] = useState<{
    r: number;
    c: number;
    uid: string;
    catId: number;
    subCatName: string;
    rowLabel: string;
  } | null>(null);
  const [ocrInitialHouseId, setOcrInitialHouseId] = useState<string | undefined>(undefined);
  const [categoriesTick, setCategoriesTick] = useState<number>(0);
  const [isSyncingSheetTreeWithAI, setIsSyncingSheetTreeWithAI] = useState<boolean>(false);
  const [sheetOpProgress, setSheetOpProgress] = useState<OperationProgressState | null>(null);

  // Confirm to the user in the center of the screen once Excel sheet finishes mounting (no click required)
  const didAnnounceReadyRef = useRef<boolean>(false);
  useEffect(() => {
    if (didAnnounceReadyRef.current) return;
    didAnnounceReadyRef.current = true;
    const t = window.setTimeout(() => {
      triggerActionPopup({
        id: Date.now(),
        category: 'success',
        title: lang === 'ar' ? 'تم فتح جدول الإكسل' : 'Excel tablosu açıldı',
        message: lang === 'ar'
          ? `${products.length} منتج جاهز للتعديل الآن.`
          : `${products.length} ürün düzenlemeye hazır.`,
        autoDismissMs: 1700,
      });
    }, 80);
    return () => window.clearTimeout(t);
  }, []);

  // Re-evaluate category folders & audit whenever dynamic categories update
  useEffect(() => {
    const onCatUpdate = () => setCategoriesTick((t) => t + 1);
    window.addEventListener('alaa-categories-updated', onCatUpdate);
    return () => window.removeEventListener('alaa-categories-updated', onCatUpdate);
  }, []);

  // Hydrate Print Houses from Firestore so custom URLs & settings sync across devices
  useEffect(() => {
    let active = true;
    getPrintHousesFromFirestore().then((cloudHouses) => {
      if (active && cloudHouses && cloudHouses.length > 0) {
        setPrintHouses(cloudHouses);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSavePrintHouses = useCallback(
    async (updated: PrintHouseConfig[]): Promise<{ savedToCloud: boolean }> => {
      setPrintHouses(updated);
      savePrintHousesRegistry(updated);
      const result = await savePrintHousesToFirestore(updated);
      if (result.savedToCloud) {
        showToast(
          lang === 'ar'
            ? 'تم حفظ إعدادات وروابط المطابع في قاعدة البيانات بنجاح'
            : 'Matbaa ayarları ve bağlantıları veritabanına kaydedildi',
          'success'
        );
      } else {
        showToast(
          lang === 'ar'
            ? 'تم الحفظ في المتصفح مؤقتاً (تأكد من الاتصال لحفظه في السحابة)'
            : 'Ayarlar tarayıcıya kaydedildi',
          'info'
        );
      }
      return { savedToCloud: result.savedToCloud };
    },
    [lang, showToast]
  );

  const sheetRootRef = useRef<HTMLDivElement>(null);
  const gridContainerRef = useRef<HTMLDivElement>(null);
  const cellInputRef = useRef<HTMLInputElement>(null);
  const autoSaveTimerRef = useRef<number | null>(null);
  const internalClipboardRef = useRef<string>('');
  const dragRafRef = useRef<number | null>(null);
  const lastPasteTsRef = useRef<number>(0);
  const lastCopyTsRef = useRef<number>(0);

  const dirtyRowsCount = useMemo(
    () => rows.filter((r) => r._dirty || r._isNew).length + deletedProductIds.length,
    [rows, deletedProductIds]
  );

  // 🚀 Real Staged Initial Build (StrictMode-safe) + Honest Server Hydration Stage (no fake %)
  const hasCompletedInitialBuildRef = useRef<boolean>(false);
  const lastSyncedProductsRef = useRef<Product[] | null>(null);
  const hydratedExcelCountRef = useRef<number>(0);

  useEffect(() => {
    if (!products || products.length === 0) {
      setIsInitialSheetBuilding(false);
      setInitialLoadProgress(null);
      return;
    }
    if (hasCompletedInitialBuildRef.current) return;

    let cancelled = false;
    const totalProds = products.length;

    // Stage 1: Real chunked row building reporting actual processed products & built rows
    buildFlatSheetRowsChunked(
      products,
      ({ processedProducts, totalProducts, builtRows, percent }) => {
        if (cancelled) return;
        setInitialLoadProgress({
          status: 'running',
          title:
            lang === 'ar'
              ? 'المرحلة 1 من 2: تجهيز صفوف المنتجات والمتغيرات...'
              : 'Aşama 1 / 2: Ürün ve varyant satırları hazırlanıyor...',
          detail:
            lang === 'ar'
              ? `تمت معالجة ${processedProducts} من ${totalProducts} منتج (تم بناء ${builtRows} صف فعلي)`
              : `${processedProducts} / ${totalProducts} ürün işlendi (${builtRows} satır)`,
          current: processedProducts,
          total: totalProducts,
          percent,
        });
      },
      () => cancelled
    ).then((builtRows) => {
      if (cancelled) return;
      hasCompletedInitialBuildRef.current = true;
      lastSyncedProductsRef.current = products;
      const editableCount = builtRows.filter((r) => r._kind !== 'category_header').length;
      setRows(builtRows);
      setIsInitialSheetBuilding(false);

      // Stage 2: Hydrate private supplier prices — honest indeterminate waiting stage (no fake percentage)
      if (hydratedExcelCountRef.current === totalProds) {
        setInitialLoadProgress({
          status: 'success',
          title:
            lang === 'ar'
              ? `اكتمل تحميل جدول الإكسل بنجاح (${totalProds} منتج • ${editableCount} صف) ✓`
              : `Excel tablosu yüklendi (${totalProds} ürün • ${editableCount} satır) ✓`,
          detail: lang === 'ar' ? 'جميع الصفوف وأسعار الموردين جاهزة للعمل' : 'Tüm veriler hazır',
          current: editableCount,
          total: editableCount,
          percent: 100,
        });
        window.setTimeout(() => {
          if (!cancelled) setInitialLoadProgress(null);
        }, 1600);
        return;
      }

      setInitialLoadProgress({
        status: 'running',
        title:
          lang === 'ar'
            ? 'المرحلة 2 من 2: جلب أسعار الجملة والموردين الخاصة من قاعدة البيانات...'
            : 'Aşama 2 / 2: Tedarikçi maliyetleri veritabanından getiriliyor...',
        detail:
          lang === 'ar'
            ? `تم بناء ${editableCount} صف لـ ${totalProds} منتج — جاري تحميل أسعار الجملة والمصادر`
            : `${editableCount} satır hazırlandı — sunucu yanıtı bekleniyor`,
        // Intentionally omit percent/current/total here so no fake percentage is shown during network wait
      });

      hydrateAdminPrivateFinancials(products)
        .then(({ products: hydrated, hydratedCount, status }) => {
          if (cancelled) return;
          if (hydratedCount > 0) {
            hydratedExcelCountRef.current = totalProds;
            lastSyncedProductsRef.current = hydrated;
            setProducts(hydrated);
            setRows((prevRows) => {
              const hasDirty = prevRows.some((r) => r._dirty || r._isNew);
              return hasDirty ? prevRows : buildFlatSheetRows(hydrated);
            });
          }
          if (status === 'failed') {
            setInitialLoadProgress({
              status: 'error',
              title:
                lang === 'ar'
                  ? 'تعذر جلب أسعار الموردين الخاصة حالياً (الجدول مفتوح بالبيانات الأساسية)'
                  : 'Gizli tedarikçi maliyetleri getirilemedi',
              detail:
                lang === 'ar'
                  ? `تم تحميل ${editableCount} صف بنجاح — تحقق من الاتصال أو صلاحيات المدير ثم أعد المحاولة`
                  : `${editableCount} satır yüklendi`,
            });
            return;
          }
          setInitialLoadProgress({
            status: 'success',
            title:
              lang === 'ar'
                ? `اكتمل تحميل جدول الإكسل بنجاح (${totalProds} منتج • ${editableCount} صف) ✓`
                : `Excel verileri hazır (${totalProds} ürün • ${editableCount} satır) ✓`,
            detail:
              lang === 'ar'
                ? hydratedCount > 0
                  ? `تمت مزامنة أسعار الموردين لـ ${hydratedCount} منتج بنجاح — الجدول ومصحح الأخطاء جاهزان`
                  : 'الكتالوج ومصحح الأخطاء جاهزان بالكامل'
                : 'Tüm veriler ve denetçi hazır',
            current: editableCount,
            total: editableCount,
            percent: 100,
          });
          window.setTimeout(() => {
            if (!cancelled) setInitialLoadProgress(null);
          }, 2200);
        })
        .catch((err: any) => {
          if (cancelled) return;
          setInitialLoadProgress({
            status: 'error',
            title:
              lang === 'ar'
                ? 'حدث خطأ أثناء جلب أسعار الموردين الخاصة'
                : 'Tedarikçi maliyetleri yüklenirken hata oluştu',
            detail:
              err?.message ||
              (lang === 'ar'
                ? `تم بناء ${editableCount} صف بنجاح ويمكنك استخدام الجدول، لكن أسعار المطابع لم تتحدث.`
                : 'Tablo açıldı ancak maliyetler güncellenemedi.'),
          });
        });
    });

    return () => {
      cancelled = true;
    };
  }, [products.length]);

  // Sync from upstream products ONLY when products genuinely change after initial build completes
  useEffect(() => {
    if (!hasCompletedInitialBuildRef.current) return;
    if (lastSyncedProductsRef.current === products) return;
    lastSyncedProductsRef.current = products;
    if (dirtyRowsCount === 0 && !isSaving) {
      setRows(buildFlatSheetRows(products));
    }
  }, [products]);

  // Persist custom column widths
  useEffect(() => {
    try {
      localStorage.setItem(COL_WIDTHS_STORAGE_KEY, JSON.stringify(colWidths));
    } catch {}
  }, [colWidths]);

  // Persist Auto-Save toggle
  useEffect(() => {
    try {
      localStorage.setItem(AUTOSAVE_STORAGE_KEY, String(autoSaveEnabled));
    } catch {}
  }, [autoSaveEnabled]);

  // Fullscreen sync + F11 keyboard shortcut
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        // Only exit if user pressed browser Escape out of real fullscreen
        setIsFullScreen((prev) => (prev ? false : prev));
      }
    };
    const onKeyGlobal = (e: KeyboardEvent) => {
      if (e.key === 'F11') {
        e.preventDefault();
        toggleFullScreen();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        setShowFindReplace((v) => !v);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyGlobal);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyGlobal);
    };
  }, []);

  const toggleFullScreen = useCallback(() => {
    setIsFullScreen((prev) => {
      const next = !prev;
      if (next) {
        try {
          if (sheetRootRef.current && sheetRootRef.current.requestFullscreen) {
            sheetRootRef.current.requestFullscreen().catch(() => {});
          }
        } catch {}
      } else {
        try {
          if (document.fullscreenElement && document.exitFullscreen) {
            document.exitFullscreen().catch(() => {});
          }
        } catch {}
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (editingCell && cellInputRef.current) {
      cellInputRef.current.focus();
    }
  }, [editingCell]);

  const visibleColumns = useMemo(() => {
    if (colGroup === 'all') return SHEET_COLUMNS;
    if (colGroup === 'core') {
      // Show wholesale cost (TRY & USD) and supplier/source directly next to selling price by default
      const coreOrder = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 30, 39];
      return coreOrder
        .map((idx) => SHEET_COLUMNS[idx])
        .filter((c): c is SheetColumnDef => Boolean(c));
    }
    if (colGroup === 'pricing') {
      return SHEET_COLUMNS.filter((c) => [1, 3, 5, 9, 30, 31, 40, 41].includes(c.colIndex) || c.group === 'pricing');
    }
    return SHEET_COLUMNS.filter((c) => [0, 1, 3].includes(c.colIndex) || c.group === 'content');
  }, [colGroup]);

  const getColWidth = useCallback(
    (col: SheetColumnDef) => colWidths[col.colIndex] ?? col.width,
    [colWidths]
  );

  // Start column width drag resize (exact || Google Sheets / Excel feel!)
  const startColumnResize = (e: React.MouseEvent, col: SheetColumnDef) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = getColWidth(col);
    setResizingColIdx(col.colIndex);

    const onMove = (ev: MouseEvent) => {
      const delta = ev.clientX - startX;
      const nextW = Math.max(64, Math.min(640, Math.round(startW + delta)));
      setColWidths((prev) => ({ ...prev, [col.colIndex]: nextW }));
    };
    const onUp = () => {
      setResizingColIdx(null);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Double-click column border to Auto-Fit column width
  const autoFitColumn = (col: SheetColumnDef) => {
    let maxChars = (lang === 'ar' ? col.labelAr : col.labelTr).length;
    for (const r of rows) {
      if (r._kind === 'category_header' || r._deleted) continue;
      const len = String(r[col.key] ?? '').length;
      if (len > maxChars) maxChars = len;
    }
    const fitted = Math.max(85, Math.min(480, Math.round(maxChars * 7.6 + 32)));
    setColWidths((prev) => ({ ...prev, [col.colIndex]: fitted }));
  };

  // Start row height drag resize
  const startRowResize = (e: React.MouseEvent, uid: string) => {
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY;
    const startH = rowHeights[uid] ?? 32;

    const onMove = (ev: MouseEvent) => {
      const nextH = Math.max(26, Math.min(180, Math.round(startH + (ev.clientY - startY))));
      setRowHeights((prev) => ({ ...prev, [uid]: nextH }));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Freeze background Excel grid/sidebar row source while the full-screen Reviewer modal is open
  // so clicking "Approve / Apply All" inside the modal updates ONLY the modal in <10ms with zero table hang!
  const frozenModalRowsRef = useRef<SheetRowData[]>(rows);
  if (!showFixReviewerModal) {
    frozenModalRowsRef.current = rows;
  }
  const gridRowsForBackground = showFixReviewerModal ? frozenModalRowsRef.current : rows;

  // O(1) category lookup map so the table never runs linear CATEGORIES.find() per row
  const categoryByIdMap = useMemo(() => new Map(CATEGORIES.map((c) => [c.id, c])), [categoriesTick]);

  // Fast O(N) category counts for sidebar/tabs (instant, zero regex work)
  const categoryRowCounts = useMemo(() => {
    const catCounts = new Map<number, number>();
    for (const r of gridRowsForBackground) {
      if (r._kind !== 'category_header' && !r._deleted) {
        catCounts.set(r._catId, (catCounts.get(r._catId) || 0) + 1);
      }
    }
    return catCounts;
  }, [gridRowsForBackground]);

  // Defer & debounce the heavy 1000-row Category Tree & Advisor Audit so clicks/typing stay instant
  // Paused while Reviewer modal is open so no phantom 1.2s freeze triggers after clicking Approve!
  const [auditSnapshotRows, setAuditSnapshotRows] = useState<SheetRowData[] | null>(null);
  useEffect(() => {
    if (showFixReviewerModal) return;
    const delay = auditSnapshotRows === null ? 160 : 1200;
    const timer = window.setTimeout(() => {
      setAuditSnapshotRows(rows);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [rows, categoriesTick, showFixReviewerModal]);

  // Live Category Tree & Advisor Error Audit across ALL rows (runs after initial paint)
  const { auditIssues, issueByCellKey, unassignedUids, missingTreeSections } = useMemo(() => {
    if (!auditSnapshotRows) {
      return {
        auditIssues: [] as SheetAuditIssue[],
        issueByCellKey: new Map<string, SheetAuditIssue>(),
        unassignedUids: new Set<string>(),
        missingTreeSections: [] as ReturnType<typeof analyzeUploadedCategoriesTree>['missingSections'],
      };
    }
    const activeData = auditSnapshotRows.filter((r) => r._kind !== 'category_header' && !r._deleted);
    const issues: SheetAuditIssue[] = [];
    const cellMap = new Map<string, SheetAuditIssue>();
    const unassSet = new Set<string>();

    const treeAudit = analyzeUploadedCategoriesTree(
      activeData.map((r) => ({
        subCatName: r.subCatName,
        catId: r._catId,
        productType: r.productTypeLabel,
        parentSku: r.parentSku,
        nameAr: r.nameAr,
      }))
    );
    const missingSectionNames = new Set(
      treeAudit.missingSections.map((s) => normalizeCategoryAliasKey(s.sectionName))
    );

    const parentSkus = new Set<string>();
    for (const r of activeData) {
      const s = r.sku.trim().toUpperCase();
      if (r._kind === 'product') {
        if (s) parentSkus.add(s);
        if (r._productId) parentSkus.add(r._productId.toUpperCase());
      }
    }

    const validCatIds = new Set(CATEGORIES.map((c) => c.id));

    const pushIssue = (issue: SheetAuditIssue) => {
      issues.push(issue);
      const ck = `${issue.uid}::${issue.colIndex}`;
      if (!cellMap.has(ck) || issue.severity === 'error') {
        cellMap.set(ck, issue);
      }
    };

    for (const r of activeData) {
      const label = r.nameAr.replace(/^⬅️?\s*/g, '').trim() || r.sku || 'صف';
      const isParent = r.productTypeLabel === 'أب';
      const isVariant = r._kind === 'variant' || r.productTypeLabel === 'متغير';

      // 1. Category checks (uncategorized / missing in tree / mismatched)
      const hasValidCat = validCatIds.has(r._catId);
      const inferred = inferCategoryIdFromSubCat(r.subCatName);
      const { sectionName: effSectionName } = splitEffectiveCategoryPath(r.subCatName || '');
      const effSecKey = normalizeCategoryAliasKey(effSectionName);
      const isMissingInTree = Boolean(effSecKey && missingSectionNames.has(effSecKey));

      if (!r.subCatName.trim() || !hasValidCat) {
        unassSet.add(r._uid);
        pushIssue({
          id: `${r._uid}-cat-empty`,
          uid: r._uid,
          rowLabel: label,
          sku: r.sku,
          colIndex: 0,
          fieldKey: 'subCatName',
          severity: 'error',
          code: 'category_missing_tree',
          messageAr: 'منتج بدون فئة رئيسية صالحة في شجرة المتجر',
          messageTr: 'Geçerli ana kategori atanmamış',
          autoFixable: Boolean(inferred),
        });
      } else if (isMissingInTree) {
        unassSet.add(r._uid);
        pushIssue({
          id: `${r._uid}-cat-tree`,
          uid: r._uid,
          rowLabel: label,
          sku: r.sku,
          colIndex: 0,
          fieldKey: 'subCatName',
          severity: 'warning',
          code: 'category_missing_tree',
          messageAr: `القسم «${effSectionName}» غير موجود كقسم مستقل في الشجرة — اضغط المستشار لإضافته فوراً`,
          messageTr: 'Bölüm mağaza ağacında bağımsız kategori değil',
          autoFixable: false,
        });
      } else if (inferred && inferred !== r._catId) {
        unassSet.add(r._uid);
        const targetCat = CATEGORIES.find((c) => c.id === inferred);
        pushIssue({
          id: `${r._uid}-cat-mis`,
          uid: r._uid,
          rowLabel: label,
          sku: r.sku,
          colIndex: 0,
          fieldKey: 'subCatName',
          severity: 'warning',
          code: 'category_mismatch',
          messageAr: `يجب نقله تلقائياً إلى قسم «${targetCat?.nameAr || `#${inferred}`}»`,
          messageTr: `«${targetCat?.nameTr || `#${inferred}`}» kategorisine taşınmalı`,
          autoFixable: true,
        });
      }

      // 2. Price check (non-parent items must have selling price > 0; separate intentional free trials)
      const sellNum = strToOptionalNum(r.price) ?? 0;
      if (!isParent && sellNum <= 0) {
        const isFreeTrial = isIntentionalFreeTrialItem(r.sku, r.nameAr, r.nameTr);
        pushIssue({
          id: `${r._uid}-price0`,
          uid: r._uid,
          rowLabel: label,
          sku: r.sku,
          colIndex: 9,
          fieldKey: 'price',
          severity: isFreeTrial ? 'warning' : 'error',
          code: 'zero_price',
          messageAr: isFreeTrial
            ? 'تجربة مجانية مقصودة (سعر 0 ₺ — ليس خطأ)'
            : 'سعر البيع يساوي 0 أو فارغ',
          messageTr: isFreeTrial
            ? 'Ücretsiz deneme paketi (0 ₺ kasıtlı)'
            : 'Satış fiyatı 0 veya boş',
          detailReasonAr: isFreeTrial
            ? 'هذه باقة تجربة مجانية 7 أيام بسعر 0 مقصود ليجرب العميل الخدمة — لا تحتاج تعديلاً.'
            : 'يجب تحديد سعر بيع أكبر من 0 لهذا المنتج.',
          isFreeTrial,
          autoFixable: false,
        });
      }

      // 3. Margin / Loss check (selling price <= cost price)
      const costNum = strToOptionalNum(r.costPriceTRY);
      if (!isParent && sellNum > 0 && costNum && costNum >= sellNum) {
        pushIssue({
          id: `${r._uid}-loss`,
          uid: r._uid,
          rowLabel: label,
          sku: r.sku,
          colIndex: 9,
          fieldKey: 'price',
          severity: 'warning',
          code: 'margin_loss',
          messageAr: `سعر البيع (${sellNum}) أقل أو يساوي التكلفة (${costNum})`,
          messageTr: `Satış (${sellNum}) maliyetten (${costNum}) düşük`,
          autoFixable: false,
        });
      }

      // 4. SKU missing only (duplicate SKUs across different products/sections are intentionally allowed and preserved)
      const cleanSku = r.sku.trim();
      if (!cleanSku) {
        pushIssue({
          id: `${r._uid}-nosku`,
          uid: r._uid,
          rowLabel: label,
          sku: '—',
          colIndex: 3,
          fieldKey: 'sku',
          severity: 'error',
          code: 'missing_sku',
          messageAr: 'كود المنتج (SKU) فارغ',
          messageTr: 'SKU kodu boş',
          autoFixable: true,
        });
      }

      // 5. Missing Arabic or Turkish name
      if (!r.nameAr.replace(/^⬅️?\s*/g, '').trim()) {
        pushIssue({
          id: `${r._uid}-namear`,
          uid: r._uid,
          rowLabel: label,
          sku: r.sku,
          colIndex: 1,
          fieldKey: 'nameAr',
          severity: 'error',
          code: 'missing_name',
          messageAr: 'الاسم العربي فارغ',
          messageTr: 'Arapça ad boş',
          autoFixable: false,
        });
      }

      // 6. Orphan variant
      if (isVariant && r.parentSku.trim() && !parentSkus.has(r.parentSku.trim().toUpperCase())) {
        pushIssue({
          id: `${r._uid}-orphan`,
          uid: r._uid,
          rowLabel: label,
          sku: r.sku,
          colIndex: 4,
          fieldKey: 'parentSku',
          severity: 'warning',
          code: 'orphan_variant',
          messageAr: `كود الأب «${r.parentSku}» غير موجود في الجدول`,
          messageTr: `Ana SKU «${r.parentSku}» bulunamadı`,
          autoFixable: false,
        });
      }

      // 7. Dirty text / stray emojis in marketing badges, double spaces, or broken parentheses with exact Before/After
      const rawNameArNoArrow = r.nameAr.replace(/^⬅️?\s*/g, '');
      const cleanedNameArCore = cleanCatalogTextValue(rawNameArNoArrow, r.sku, 'nameAr');
      if (cleanedNameArCore !== rawNameArNoArrow) {
        const exp = explainCatalogTextFix(rawNameArNoArrow, cleanedNameArCore, 'nameAr');
        pushIssue({
          id: `${r._uid}-dirtytext-ar`,
          uid: r._uid,
          rowLabel: label,
          sku: r.sku,
          colIndex: 1,
          fieldKey: 'nameAr',
          severity: 'warning',
          code: 'dirty_text',
          messageAr: exp.reasonAr,
          messageTr: exp.reasonTr,
          detailReasonAr: exp.reasonAr,
          detailReasonTr: exp.reasonTr,
          beforeValue: rawNameArNoArrow,
          afterValue: cleanedNameArCore,
          autoFixable: true,
        });
      }

      const cleanedNameTr = cleanCatalogTextValue(r.nameTr, r.sku, 'nameTr');
      if (r.nameTr && cleanedNameTr !== r.nameTr) {
        const exp = explainCatalogTextFix(r.nameTr, cleanedNameTr, 'nameTr');
        pushIssue({
          id: `${r._uid}-dirtytext-tr`,
          uid: r._uid,
          rowLabel: label,
          sku: r.sku,
          colIndex: 2,
          fieldKey: 'nameTr',
          severity: 'warning',
          code: 'dirty_text',
          messageAr: `الاسم التركي: ${exp.reasonAr}`,
          messageTr: `Türkçe Ad: ${exp.reasonTr}`,
          detailReasonAr: `الاسم التركي: ${exp.reasonAr}`,
          detailReasonTr: exp.reasonTr,
          beforeValue: r.nameTr,
          afterValue: cleanedNameTr,
          autoFixable: true,
        });
      }

      if (/[📁📂📌📎]/.test(r.marketingBadges)) {
        const cleanedBadges = cleanCatalogTextValue(r.marketingBadges, r.sku, 'marketingBadges');
        const exp = explainCatalogTextFix(r.marketingBadges, cleanedBadges, 'marketingBadges');
        pushIssue({
          id: `${r._uid}-dirtytext-badges`,
          uid: r._uid,
          rowLabel: label,
          sku: r.sku,
          colIndex: 38,
          fieldKey: 'marketingBadges',
          severity: 'warning',
          code: 'dirty_text',
          messageAr: exp.reasonAr,
          messageTr: exp.reasonTr,
          detailReasonAr: exp.reasonAr,
          detailReasonTr: exp.reasonTr,
          beforeValue: r.marketingBadges,
          afterValue: cleanedBadges,
          autoFixable: true,
        });
      }
    }

    return {
      auditIssues: issues,
      issueByCellKey: cellMap,
      unassignedUids: unassSet,
      missingTreeSections: treeAudit.missingSections,
    };
  }, [auditSnapshotRows, categoriesTick]);

  const effectiveSearch = (localSearch || externalSearch).trim().toLowerCase();

  const productsWithCustomSupSet = useMemo(() => {
    const s = new Set<string>();
    for (const p of products) {
      if (
        Array.isArray(p.customSuppliers) &&
        p.customSuppliers.some(
          (cs) =>
            Boolean(cs.name?.trim() || cs.code?.trim() || cs.url?.trim()) ||
            Number(cs.costTRY) > 0 ||
            Number(cs.costUSD) > 0
        )
      ) {
        s.add(p.id);
      }
      if (
        p.supplier1Name?.trim() ||
        p.supplier2Name?.trim() ||
        p.supplier3Name?.trim() ||
        Number(p.supplier1CostTRY) > 0 ||
        Number(p.supplier2CostTRY) > 0 ||
        Number(p.supplier3CostTRY) > 0
      ) {
        s.add(p.id);
      }
    }
    return s;
  }, [products]);

  const rowHasSupplier = useCallback(
    (r: SheetRowData): boolean => {
      if (r._kind === 'category_header') return false;
      if (r.supplier.trim() || r.supplierCode.trim() || r.supplierUrl.trim()) return true;
      const costCols: (keyof SheetRowData)[] = [
        'costPriceTRY',
        'costPriceUSD',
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
      for (const k of costCols) {
        const raw = String(r[k] ?? '').trim();
        if (!raw || raw === '0') continue;
        const n = Number(raw);
        if (Number.isFinite(n) ? n > 0 : (strToOptionalNum(raw) ?? 0) > 0) return true;
      }
      if (r._productId && productsWithCustomSupSet.has(r._productId)) return true;
      return false;
    },
    [productsWithCustomSupSet]
  );

  // Use debounced snapshot for heavy supplier scans so typing/approving never parses 13k cost cells per click
  const supplierScanRows = auditSnapshotRows ?? gridRowsForBackground;

  const productIdsWithSupplier = useMemo(() => {
    const s = new Set<string>(productsWithCustomSupSet);
    for (const r of supplierScanRows) {
      if (r._deleted || r._kind === 'category_header') continue;
      if (rowHasSupplier(r) && r._productId) {
        s.add(r._productId);
      }
    }
    return s;
  }, [supplierScanRows, rowHasSupplier, productsWithCustomSupSet]);

  const noSupplierRowsCount = useMemo(() => {
    let count = 0;
    for (const r of supplierScanRows) {
      if (r._deleted || r._kind !== 'product') continue;
      if (!productIdsWithSupplier.has(r._productId) && !rowHasSupplier(r)) {
        count++;
      }
    }
    return count;
  }, [supplierScanRows, productIdsWithSupplier, rowHasSupplier]);

  const visibleRows = useMemo(() => {
    return gridRowsForBackground.filter((row) => {
      if (row._deleted) return false;

      if (activeUmbrella === 'unassigned' || activeFolderCatId === 'unassigned') {
        if (row._kind === 'category_header') return false;
        return unassignedUids.has(row._uid);
      }

      if (
        !effectiveSearch &&
        selectedCategoryFilter === 'all' &&
        activeUmbrella !== 'all' &&
        row._umbrellaId !== activeUmbrella
      ) {
        return false;
      }
      if (activeFolderCatId !== 'all' && row._catId !== activeFolderCatId) return false;
      if (selectedCategoryFilter !== 'all' && String(row._catId) !== selectedCategoryFilter) return false;

      if (supplierFilter !== 'all') {
        if (row._kind === 'category_header') return false;
        const hasSup =
          row._kind === 'product'
            ? productIdsWithSupplier.has(row._productId) || rowHasSupplier(row)
            : rowHasSupplier(row);
        if (supplierFilter === 'no_supplier' && hasSup) return false;
        if (supplierFilter === 'has_supplier' && !hasSup) return false;
      }

      if (effectiveSearch) {
        if (row._kind === 'category_header') return false;
        const hay = `${row.subCatName} ${row._subFolderTitle || ''} ${row.nameAr} ${row.nameTr} ${row.sku} ${row.parentSku} ${row.material} ${row.ebat} ${row.price} ${row.marketingBadges} ${row.supplier} ${row.supplierCode} ${row.supplierUrl}`.toLowerCase();
        return hay.includes(effectiveSearch);
      }
      return true;
    });
  }, [gridRowsForBackground, activeUmbrella, activeFolderCatId, selectedCategoryFilter, supplierFilter, productIdsWithSupplier, rowHasSupplier, effectiveSearch, unassignedUids]);

  const umbrellaCounts = useMemo(() => {
    const map: Record<number, number> = {};
    for (const r of gridRowsForBackground) {
      if (r._kind !== 'category_header' && !r._deleted) {
        map[r._umbrellaId] = (map[r._umbrellaId] || 0) + 1;
      }
    }
    return map;
  }, [gridRowsForBackground]);

  const totalEditableRows = useMemo(
    () => gridRowsForBackground.filter((r) => r._kind !== 'category_header' && !r._deleted).length,
    [gridRowsForBackground]
  );

  // Progressive DOM windowing: render first 35 rows instantaneously (fills ~2 screens) and load +60 smoothly on scroll
  const [renderedRowLimit, setRenderedRowLimit] = useState<number>(35);
  useEffect(() => {
    setRenderedRowLimit(35);
  }, [activeUmbrella, activeFolderCatId, selectedCategoryFilter, supplierFilter, effectiveSearch]);

  useEffect(() => {
    if (activeCell && activeCell.r >= renderedRowLimit - 10 && renderedRowLimit < visibleRows.length) {
      setRenderedRowLimit((prev) => Math.min(visibleRows.length, Math.max(prev + 80, activeCell.r + 30)));
    }
  }, [activeCell, renderedRowLimit, visibleRows.length]);

  const renderedVisibleRows = useMemo(
    () => (visibleRows.length > renderedRowLimit ? visibleRows.slice(0, renderedRowLimit) : visibleRows),
    [visibleRows, renderedRowLimit]
  );

  const handleGridScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      if (renderedRowLimit >= visibleRows.length) return;
      const el = e.currentTarget;
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 420) {
        setRenderedRowLimit((prev) => Math.min(visibleRows.length, prev + 100));
      }
    },
    [renderedRowLimit, visibleRows.length]
  );

  const pushUndoSnapshot = useCallback((snapshot: SheetRowData[]) => {
    setUndoStack((prev) => [...prev.slice(-29), snapshot]);
    setRedoStack([]);
  }, []);

  const getSelectionRange = useCallback(() => {
    if (!activeCell) return null;
    const end = selectionEnd || activeCell;
    return {
      r1: Math.min(activeCell.r, end.r),
      r2: Math.max(activeCell.r, end.r),
      c1: Math.min(activeCell.c, end.c),
      c2: Math.max(activeCell.c, end.c),
    };
  }, [activeCell, selectionEnd]);

  const isCellSelected = (rIdx: number, cIdx: number) => {
    const range = getSelectionRange();
    if (!range) return false;
    return rIdx >= range.r1 && rIdx <= range.r2 && cIdx >= range.c1 && cIdx <= range.c2;
  };

  const applyCellUpdate = useCallback(
    (uid: string, fieldKey: keyof SheetRowData, rawNewVal: string) => {
      const newVal =
        fieldKey === 'image' && rawNewVal.trim()
          ? normalizeProductStudioImageUrl(rawNewVal)
          : fieldKey === 'fieldInstallMode'
          ? (parseFieldInstallModeValue(rawNewVal) || 'auto')
          : rawNewVal;
      setRows((prev) => {
        const idx = prev.findIndex((x) => x._uid === uid);
        if (idx === -1) return prev;
        if (String(prev[idx][fieldKey] ?? '') === newVal) return prev;
        pushUndoSnapshot(prev);
        let next = [...prev];
        const updated = { ...next[idx], [fieldKey]: newVal, _dirty: true };
        if (fieldKey === 'subCatName') {
          const inferred = inferCategoryIdFromSubCat(newVal);
          if (inferred) {
            updated._catId = inferred;
            updated._umbrellaId = getUmbrellaForCat(inferred);
          }
          const subParts = newVal.split(/\s*[,،]\s*/)[0]?.split('>').map((s) => s.trim()).filter(Boolean) || [];
          const childPart = subParts.length > 1 ? subParts.slice(1).join(' > ') : '';
          const matchedCurated = inferred
            ? getCuratedSubFoldersForCategory(inferred).find((f) => f.titleAr === childPart)?.titleAr
            : undefined;
          updated._subFolderTitle =
            matchedCurated ||
            getProductSubFolderTitleAr({
              id: updated._productId,
              sku: updated.sku,
              catId: updated._catId,
              nameAr: updated.nameAr,
              nameTr: updated.nameTr,
              subCatName: newVal,
            } as Product) ||
            undefined;
        }
        next[idx] = updated;

        // Propagate parent/family category move to all sibling/child variants & parent row, then re-group under new section!
        if (fieldKey === 'subCatName') {
          const familyProdId = updated._productId;
          const familyParentSku = (updated._kind === 'variant' ? updated.parentSku : updated.sku).trim().toUpperCase();
          next = next.map((cand, cIdx) => {
            if (cIdx === idx || cand._deleted || cand._kind === 'category_header') return cand;
            const matchesFamily =
              (familyProdId && cand._productId === familyProdId) ||
              (familyParentSku &&
                ((cand._kind === 'variant' && cand.parentSku.trim().toUpperCase() === familyParentSku) ||
                  (cand._kind === 'product' && cand.sku.trim().toUpperCase() === familyParentSku)));
            if (!matchesFamily) return cand;
            return {
              ...cand,
              subCatName: updated.subCatName,
              _catId: updated._catId,
              _umbrellaId: updated._umbrellaId,
              _subFolderTitle: updated._subFolderTitle,
              _dirty: true,
            };
          });
          return reorganizeSheetRowsPreserveState(next);
        }

        // Auto-propagate image URL across quantity-only variants (e.g. 250 / 500 / 1000 / 2000 قطعة)
        if (fieldKey === 'image') {
          const cleanImg = newVal.trim();
          const targetParentSku = (
            updated._kind === 'variant'
              ? updated.parentSku || updated._productId
              : updated.sku || updated._productId
          )
            .trim()
            .toUpperCase();

          // Locate the parent row to accurately evaluate quantity-only variants
          const parentRow =
            updated._kind === 'product'
              ? updated
              : next.find(
                  (r) =>
                    !r._deleted &&
                    r._kind === 'product' &&
                    (r._productId === updated._productId ||
                      (targetParentSku && (r.sku || r._productId).trim().toUpperCase() === targetParentSku))
                );

          if (parentRow) {
            const parentMeta = {
              nameAr: parentRow.nameAr,
              nameTr: parentRow.nameTr,
              ebat: parentRow.ebat,
              material: parentRow.material,
            };
            const editingIsQuantityVariant =
              updated._kind === 'variant' &&
              isQuantityOnlyVariant(
                {
                  nameAr: updated.nameAr,
                  nameTr: updated.nameTr,
                  ebat: updated.ebat,
                  material: updated.material,
                  unitNote: updated.unitNote,
                },
                parentMeta
              );

            if (updated._kind === 'product' || editingIsQuantityVariant) {
              for (let j = 0; j < next.length; j++) {
                if (j === idx) continue;
                const cand = next[j];
                if (cand._deleted || cand._kind === 'category_header') continue;

                // If editing a quantity-only variant row, also sync back to the Parent row
                if (editingIsQuantityVariant && cand._uid === parentRow._uid) {
                  next[j] = { ...cand, image: cleanImg, _dirty: true };
                  continue;
                }

                // Sync to all sibling quantity-only variant rows under the same parent
                if (
                  cand._kind === 'variant' &&
                  (cand._productId === parentRow._productId ||
                    (targetParentSku && (cand.parentSku || '').trim().toUpperCase() === targetParentSku)) &&
                  isQuantityOnlyVariant(
                    {
                      nameAr: cand.nameAr,
                      nameTr: cand.nameTr,
                      ebat: cand.ebat,
                      material: cand.material,
                      unitNote: cand.unitNote,
                    },
                    parentMeta
                  )
                ) {
                  next[j] = { ...cand, image: cleanImg, _dirty: true };
                }
              }
            }
          }
        }

        return next;
      });
    },
    [pushUndoSnapshot]
  );

  const commitActiveEdit = useCallback(() => {
    if (!editingCell) return;
    const row = visibleRows[editingCell.r];
    const col = visibleColumns[editingCell.c];
    if (row && col && row._kind !== 'category_header') {
      applyCellUpdate(row._uid, col.key, editDraft);
    }
    setEditingCell(null);
  }, [editingCell, visibleRows, visibleColumns, editDraft, applyCellUpdate]);

  const startEditingCell = useCallback(
    (coord: CellCoord, initialOverride?: string) => {
      const row = visibleRows[coord.r];
      const col = visibleColumns[coord.c];
      if (!row || !col || row._kind === 'category_header') return;
      setActiveCell(coord);
      setSelectionEnd(coord);
      if (col.key === 'subCatName' && initialOverride === undefined) {
        setSubCatPickerTarget({
          r: coord.r,
          c: coord.c,
          uid: row._uid,
          catId: row._catId,
          subCatName: row.subCatName || '',
          rowLabel: row.nameAr.replace(/^⬅️?\s*/g, '').trim() || row.sku || 'منتج',
        });
        return;
      }
      setEditingCell(coord);
      setEditDraft(initialOverride !== undefined ? initialOverride : String(row[col.key] ?? ''));
    },
    [visibleRows, visibleColumns]
  );

  // Collect all unique sub-paths used per category ONLY when Column A Picker modal is open
  const existingSubPathsByCat = useMemo(() => {
    const result = new Map<number, string[]>();
    if (!subCatPickerTarget) return result;
    const map = new Map<number, Set<string>>();
    for (const r of rows) {
      if (r._deleted || r._kind === 'category_header' || !r.subCatName) continue;
      const primary = r.subCatName.split(/\s*[,،]\s*/)[0] || '';
      const parts = primary.split('>').map((s) => s.trim()).filter(Boolean);
      if (parts.length > 1) {
        const child = parts.slice(1).join(' > ');
        if (!map.has(r._catId)) map.set(r._catId, new Set());
        map.get(r._catId)!.add(child);
      }
    }
    map.forEach((set, cid) => result.set(cid, Array.from(set)));
    return result;
  }, [rows, subCatPickerTarget]);

  // Apply chosen Tree Category & Sub-Folder from Column A Picker (moves product + its variants immediately!)
  const handleApplySubCatPicker = useCallback(
    (payload: { catId: number; subCatName: string; applyToSelection: boolean }) => {
      if (!subCatPickerTarget) return;
      const targetUids = new Set<string>([subCatPickerTarget.uid]);
      if (payload.applyToSelection) {
        const range = getSelectionRange();
        if (range) {
          for (let r = range.r1; r <= range.r2; r++) {
            const vr = visibleRows[r];
            if (vr && vr._kind !== 'category_header') targetUids.add(vr._uid);
          }
        }
      }

      const targetParentIds = new Set<string>();
      const targetParentSkus = new Set<string>();
      for (const r of rows) {
        if (!targetUids.has(r._uid)) continue;
        if (r._productId) targetParentIds.add(r._productId);
        if (r._kind === 'product' && r.sku.trim()) targetParentSkus.add(r.sku.trim().toUpperCase());
        if (r._kind === 'variant' && r.parentSku.trim()) targetParentSkus.add(r.parentSku.trim().toUpperCase());
      }

      pushUndoSnapshot(rows);
      const targetUmbrella = getUmbrellaForCat(payload.catId);
      const targetCat = CATEGORIES.find((c) => c.id === payload.catId);
      // Extract curated folder title if user chose one after ">"
      const primarySeg = payload.subCatName.split(/\s*[,،]\s*/)[0] || '';
      const parts = primarySeg.split('>').map((s) => s.trim()).filter(Boolean);
      const chosenChild = parts.length > 1 ? parts.slice(1).join(' > ') : '';

      const curatedForTarget = getCuratedSubFoldersForCategory(payload.catId);
      const chosenCuratedTitle = curatedForTarget.find((f) => f.titleAr === chosenChild)?.titleAr;

      let movedProductsCount = 0;
      setRows((prev) => {
        const mapped = prev.map((row) => {
          if (row._kind === 'category_header' || row._deleted) return row;
          const matchesFamily =
            targetUids.has(row._uid) ||
            (row._productId && targetParentIds.has(row._productId)) ||
            (row._kind === 'variant' && row.parentSku.trim() && targetParentSkus.has(row.parentSku.trim().toUpperCase())) ||
            (row._kind === 'product' && row.sku.trim() && targetParentSkus.has(row.sku.trim().toUpperCase()));
          if (!matchesFamily) return row;
          if (row._kind === 'product') movedProductsCount++;
          const nextRow: SheetRowData = {
            ...row,
            _catId: payload.catId,
            _umbrellaId: targetUmbrella,
            subCatName: payload.subCatName,
            _dirty: true,
          };
          const matchedCurated =
            chosenCuratedTitle ||
            getProductSubFolderTitleAr({
              id: row._productId,
              sku: row.sku,
              catId: payload.catId,
              nameAr: row.nameAr,
              nameTr: row.nameTr,
              subCatName: payload.subCatName,
            } as Product);
          nextRow._subFolderTitle = matchedCurated || undefined;
          return nextRow;
        });
        return reorganizeSheetRowsPreserveState(mapped);
      });

      // Keep the moved product in view if user had filtered to another category or umbrella
      if (activeFolderCatId !== 'all' && activeFolderCatId !== 'unassigned' && Number(activeFolderCatId) !== payload.catId) {
        setActiveFolderCatId(payload.catId);
      }
      if (activeUmbrella !== 'all' && activeUmbrella !== 'unassigned' && Number(activeUmbrella) !== targetUmbrella) {
        setActiveUmbrella(targetUmbrella);
      }

      const displayCount = Math.max(1, movedProductsCount || targetUids.size);
      showToast(
        lang === 'ar'
          ? `🌳 تم نقل ${displayCount} منتج إلى «${targetCat?.nameAr || payload.subCatName}» ووضعه تحت قسمه الجديد بالجدول`
          : `🌳 ${displayCount} ürün «${targetCat?.nameTr || payload.subCatName}» bölümüne taşındı`,
        'success'
      );
    },
    [subCatPickerTarget, getSelectionRange, visibleRows, pushUndoSnapshot, rows, activeFolderCatId, activeUmbrella, lang, showToast]
  );

  // Full Synchronized Tree & Sub-Folder Rename / Merge / Create Handler
  // Persists affected products immediately to Firestore + PRODUCTS_DB + Storefront + Server Catalog Snapshot
  const handleTreeCategoryChanged = useCallback(
    async (info: TreeChangeEvent) => {
      setCategoriesTick((t) => t + 1);
      if (info.action === 'create') return;

      const extractChildSuffix = (rawSub: string): string => {
        const primary = (rawSub || '').split(/\s*[,،]\s*/)[0] || '';
        const parts = primary.split('>').map((s) => s.trim()).filter(Boolean);
        return parts.length > 1 ? parts.slice(1).join(' > ') : '';
      };

      const replacePrimaryAndSecondary = (
        rawSub: string,
        nextPrimary: string,
        replaceCat?: { oldName: string; newName: string }
      ): string => {
        const segments = (rawSub || '').split(/\s*[,،]\s*/).filter(Boolean);
        if (segments.length <= 1) return nextPrimary;
        const primaryCatBase = nextPrimary.split('>')[0].trim().toLowerCase();
        const rest = segments
          .slice(1)
          .map((seg) => {
            if (!replaceCat) return seg;
            const sParts = seg.split('>').map((s) => s.trim()).filter(Boolean);
            if (sParts[0] && sParts[0].toLowerCase() === replaceCat.oldName.trim().toLowerCase()) {
              return sParts.length > 1
                ? `${replaceCat.newName} > ${sParts.slice(1).join(' > ')}`
                : replaceCat.newName;
            }
            return seg;
          })
          .filter((seg) => seg.split('>')[0].trim().toLowerCase() !== primaryCatBase);
        return rest.length > 0 ? [nextPrimary, ...rest].join(' ، ') : nextPrimary;
      };

      // Capture exact affected product IDs from current rows BEFORE mutating state
      // (so curated & custom folders match 100% accurately even after runtime folder override changed)
      const affectedProductIds = new Set<string>();
      const productMutationMap = new Map<
        string,
        { catId: number; subCatName: string; nextFolderTitle?: string; extraCatIds?: number[] }
      >();

      if (info.action === 'rename') {
        for (const p of products) {
          const isPrimary = Number(p.catId) === info.catId;
          const hasExtra = Array.isArray(p.extraCatIds) && p.extraCatIds.includes(info.catId);
          if (!isPrimary && !hasExtra) continue;

          const child = extractChildSuffix(p.subCatName || '');
          const nextPrimary = isPrimary
            ? (child ? `${info.newNameAr} > ${child}` : info.newNameAr)
            : ((p.subCatName || '').split(/\s*[,،]\s*/)[0] || '');
          const nextSubCat = replacePrimaryAndSecondary(p.subCatName || '', nextPrimary, {
            oldName: info.oldNameAr,
            newName: info.newNameAr,
          });
          if (nextSubCat !== (p.subCatName || '')) {
            affectedProductIds.add(p.id);
            productMutationMap.set(p.id, {
              catId: Number(p.catId),
              subCatName: nextSubCat,
              nextFolderTitle: getProductSubFolderTitleAr({ ...p, subCatName: nextSubCat }) || undefined,
            });
          }
        }
      } else if (info.action === 'merge_category') {
        for (const p of products) {
          const isPrimary = Number(p.catId) === info.sourceCatId;
          const hasExtra = Array.isArray(p.extraCatIds) && p.extraCatIds.includes(info.sourceCatId);
          if (!isPrimary && !hasExtra) continue;

          const nextCatId = isPrimary ? info.targetCatId : Number(p.catId);
          const existingChild = extractChildSuffix(p.subCatName || '');
          let nextPrimary: string;
          if (isPrimary) {
            const folderTitle = info.keepAsSubFolder
              ? (info.subFolderTitleAr || info.sourceCatNameAr)
              : existingChild;
            nextPrimary = folderTitle ? `${info.targetCatNameAr} > ${folderTitle}` : info.targetCatNameAr;
          } else {
            nextPrimary = (p.subCatName || '').split(/\s*[,،]\s*/)[0] || '';
          }

          const nextSubCat = replacePrimaryAndSecondary(p.subCatName || '', nextPrimary, {
            oldName: info.sourceCatNameAr,
            newName: info.targetCatNameAr,
          });

          let nextExtraCatIds = Array.isArray(p.extraCatIds)
            ? p.extraCatIds
                .map((id) => (Number(id) === info.sourceCatId ? info.targetCatId : Number(id)))
                .filter((id, idx, arr) => id > 0 && id !== nextCatId && arr.indexOf(id) === idx)
            : undefined;
          if (nextExtraCatIds && nextExtraCatIds.length === 0) nextExtraCatIds = undefined;

          affectedProductIds.add(p.id);
          const mutatedSample = { ...p, catId: nextCatId, subCatName: nextSubCat, extraCatIds: nextExtraCatIds };
          productMutationMap.set(p.id, {
            catId: nextCatId,
            subCatName: nextSubCat,
            nextFolderTitle: getProductSubFolderTitleAr(mutatedSample) || (info.keepAsSubFolder ? info.subFolderTitleAr : undefined),
            extraCatIds: nextExtraCatIds,
          });
        }
      } else if (info.action === 'rename_folder') {
        // Match from live rows (preserves exact folder membership before override) + fallback to subCatName child match
        const rowMatchedSkus = new Set<string>();
        for (const r of rows) {
          if (r._deleted || r._kind !== 'product') continue;
          if (r._catId !== info.catId) continue;
          const rChild = extractChildSuffix(r.subCatName || '');
          if (r._subFolderTitle === info.oldTitleAr || rChild === info.oldTitleAr) {
            rowMatchedSkus.add(r.sku);
          }
        }
        for (const p of products) {
          if (Number(p.catId) !== info.catId) continue;
          const pChild = extractChildSuffix(p.subCatName || '');
          const resolvedNow = getProductSubFolderTitleAr(p);
          const belongs =
            rowMatchedSkus.has(p.id) ||
            (p.sku && rowMatchedSkus.has(p.sku)) ||
            pChild === info.oldTitleAr ||
            (info.isCurated && resolvedNow === info.newTitleAr);
          if (!belongs) continue;

          const nextPrimary = `${info.catNameAr} > ${info.newTitleAr}`;
          const nextSubCat = replacePrimaryAndSecondary(p.subCatName || '', nextPrimary);
          affectedProductIds.add(p.id);
          productMutationMap.set(p.id, {
            catId: info.catId,
            subCatName: nextSubCat,
            nextFolderTitle: info.newTitleAr,
          });
        }
      } else if (info.action === 'merge_folder') {
        const rowMatchedSkus = new Set<string>();
        for (const r of rows) {
          if (r._deleted || r._kind !== 'product') continue;
          if (r._catId !== info.sourceCatId) continue;
          const rChild = extractChildSuffix(r.subCatName || '');
          if (r._subFolderTitle === info.sourceTitleAr || rChild === info.sourceTitleAr) {
            rowMatchedSkus.add(r.sku);
          }
        }
        for (const p of products) {
          if (Number(p.catId) !== info.sourceCatId) continue;
          const pChild = extractChildSuffix(p.subCatName || '');
          const belongs =
            rowMatchedSkus.has(p.id) ||
            (p.sku && rowMatchedSkus.has(p.sku)) ||
            pChild === info.sourceTitleAr;
          if (!belongs) continue;

          const nextCatId = info.targetCatId;
          const nextPrimary = info.targetFolderTitleAr
            ? `${info.targetCatNameAr} > ${info.targetFolderTitleAr}`
            : info.targetCatNameAr;
          const nextSubCat = replacePrimaryAndSecondary(p.subCatName || '', nextPrimary);

          affectedProductIds.add(p.id);
          productMutationMap.set(p.id, {
            catId: nextCatId,
            subCatName: nextSubCat,
            nextFolderTitle: info.targetFolderTitleAr || undefined,
          });
        }
      }

      if (affectedProductIds.size === 0) {
        if (info.action === 'merge_category' && activeFolderCatId === info.sourceCatId) {
          setActiveFolderCatId(info.targetCatId);
          setActiveUmbrella(getUmbrellaForCat(info.targetCatId));
        }
        return;
      }

      pushUndoSnapshot(rows);

      // 1. Update products array + collect batch to save to Firestore
      const changedProducts: Product[] = [];
      const nextProducts: Product[] = products.map((p) => {
        const mut = productMutationMap.get(p.id);
        if (!mut) return p;
        const updated: Product = {
          ...p,
          catId: mut.catId,
          subCatName: mut.subCatName,
        };
        if (info.action === 'merge_category') {
          if (mut.extraCatIds && mut.extraCatIds.length > 0) {
            updated.extraCatIds = mut.extraCatIds;
          } else {
            delete updated.extraCatIds;
          }
        }
        changedProducts.push(updated);
        return updated;
      });

      // 2. Update Excel Sheet rows (including child variant rows that mirror parent subCatName/_catId)
      setRows((prev) =>
        prev.map((row) => {
          if (row._deleted || row._kind === 'category_header') return row;
          const targetProductId = row._kind === 'variant' ? row.parentSku : row.sku;
          const mut = productMutationMap.get(targetProductId) || productMutationMap.get(row.sku);
          if (!mut) return row;
          return {
            ...row,
            _catId: mut.catId,
            _umbrellaId: getUmbrellaForCat(mut.catId),
            subCatName: mut.subCatName,
            _subFolderTitle: mut.nextFolderTitle,
            _dirty: false,
          };
        })
      );

      // 3. Immediately update runtime PRODUCTS_DB, React state, localStorage, Firestore, and Live Server Catalog Snapshot
      PRODUCTS_DB.length = 0;
      PRODUCTS_DB.push(...nextProducts);
      setProducts(nextProducts);
      try {
        localStorage.setItem('alaa_cached_products', JSON.stringify(nextProducts));
        localStorage.setItem('alaa_last_sync_timestamp', String(Date.now()));
      } catch {}

      if (changedProducts.length > 0) {
        await saveProductsBatchToFirestore(changedProducts);
      }
      void pushCatalogSnapshotToServer(nextProducts);

      // If current sheet filter was viewing the merged-away category, switch smoothly to the target category
      if (info.action === 'merge_category' && activeFolderCatId === info.sourceCatId) {
        setActiveFolderCatId(info.targetCatId);
        setActiveUmbrella(getUmbrellaForCat(info.targetCatId));
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('alaa-categories-updated'));
      }
    },
    [pushUndoSnapshot, rows, products, setProducts, activeFolderCatId]
  );

  // Commit Excel Auto-Fill Handle Drag
  useEffect(() => {
    const handleGlobalMouseUp = () => {
      setIsSelectingDrag(false);
      if (isFillDragging && activeCell && fillTargetRow !== null && fillTargetRow !== activeCell.r) {
        const srcRow = visibleRows[activeCell.r];
        const col = visibleColumns[activeCell.c];
        if (srcRow && col && srcRow._kind !== 'category_header') {
          const fillVal = String(srcRow[col.key] ?? '');
          const startR = Math.min(activeCell.r, fillTargetRow);
          const endR = Math.max(activeCell.r, fillTargetRow);
          const targetUids = new Set<string>();
          for (let r = startR; r <= endR; r++) {
            const tr = visibleRows[r];
            if (tr && tr._kind !== 'category_header' && tr._uid !== srcRow._uid) {
              targetUids.add(tr._uid);
            }
          }
          if (targetUids.size > 0) {
            pushUndoSnapshot(rows);
            setRows((prev) =>
              prev.map((row) => {
                if (!targetUids.has(row._uid)) return row;
                const updated = { ...row, [col.key]: fillVal, _dirty: true };
                if (col.key === 'subCatName') {
                  const inf = inferCategoryIdFromSubCat(fillVal);
                  if (inf) {
                    updated._catId = inf;
                    updated._umbrellaId = getUmbrellaForCat(inf);
                  }
                }
                return updated;
              })
            );
            setSelectionEnd({ r: fillTargetRow, c: activeCell.c });
            showToast(
              lang === 'ar'
                ? `✨ تم تعبئة ${targetUids.size} خلية تلقائياً بنفس القيمة`
                : `✨ ${targetUids.size} hücre otomatik dolduruldu`,
              'info'
            );
          }
        }
      }
      setIsFillDragging(false);
      setFillTargetRow(null);
    };
    window.addEventListener('mouseup', handleGlobalMouseUp);
    return () => window.removeEventListener('mouseup', handleGlobalMouseUp);
  }, [isFillDragging, activeCell, fillTargetRow, visibleRows, visibleColumns, rows, pushUndoSnapshot, showToast, lang]);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((rPrev) => [...rPrev.slice(-29), rows]);
      setRows(last);
      return prev.slice(0, -1);
    });
  }, [rows]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((uPrev) => [...uPrev.slice(-29), rows]);
      setRows(next);
      return prev.slice(0, -1);
    });
  }, [rows]);

  const buildSelectedRangeTsv = useCallback(
    (isCut = false): { tsv: string; clearTargets: Array<{ uid: string; key: keyof SheetRowData }>; cellCount: number } | null => {
      const range = getSelectionRange();
      if (!range) return null;
      const lines: string[] = [];
      const clearTargets: Array<{ uid: string; key: keyof SheetRowData }> = [];

      for (let r = range.r1; r <= range.r2; r++) {
        const row = visibleRows[r];
        if (!row || row._kind === 'category_header') continue;
        const cells: string[] = [];
        for (let c = range.c1; c <= range.c2; c++) {
          const col = visibleColumns[c];
          if (!col) continue;
          let val = String(row[col.key] ?? '').replace(/\t/g, ' ').replace(/\r?\n/g, ' ');
          if (col.key === 'fieldInstallMode') {
            if (row._kind === 'variant') val = '';
            else if (val === 'enabled') val = 'مفعّل';
            else if (val === 'disabled') val = 'ملغى';
            else val = 'تلقائي';
          }
          cells.push(val);
          if (isCut) clearTargets.push({ uid: row._uid, key: col.key });
        }
        lines.push(cells.join('\t'));
      }

      if (lines.length === 0) return null;
      const cellCount = (range.r2 - range.r1 + 1) * (range.c2 - range.c1 + 1);
      return { tsv: lines.join('\n'), clearTargets, cellCount };
    },
    [getSelectionRange, visibleRows, visibleColumns]
  );

  const applyCutClearTargets = useCallback(
    (clearTargets: Array<{ uid: string; key: keyof SheetRowData }>) => {
      if (clearTargets.length === 0) return;
      pushUndoSnapshot(rows);
      const mapByUid = new Map<string, Set<keyof SheetRowData>>();
      clearTargets.forEach((t) => {
        if (!mapByUid.has(t.uid)) mapByUid.set(t.uid, new Set());
        mapByUid.get(t.uid)!.add(t.key);
      });
      setRows((prev) =>
        prev.map((row) => {
          const keys = mapByUid.get(row._uid);
          if (!keys) return row;
          const nextRow = { ...row, _dirty: true };
          keys.forEach((k) => {
            (nextRow as any)[k] = '';
          });
          return nextRow;
        })
      );
      showToast(lang === 'ar' ? `✂️ تم قص ${clearTargets.length} خلية` : `✂️ ${clearTargets.length} hücre kesildi`, 'info');
    },
    [pushUndoSnapshot, rows, showToast, lang]
  );

  const copySelectedRange = useCallback(
    async (isCut = false) => {
      const built = buildSelectedRangeTsv(isCut);
      if (!built) return;
      internalClipboardRef.current = built.tsv;

      let wroteSystemClipboard = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(built.tsv);
          wroteSystemClipboard = true;
        }
      } catch {
        wroteSystemClipboard = false;
      }

      if (!wroteSystemClipboard) {
        try {
          const ta = document.createElement('textarea');
          ta.value = built.tsv;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          ta.style.pointerEvents = 'none';
          document.body.appendChild(ta);
          ta.focus();
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          gridContainerRef.current?.focus({ preventScroll: true });
        } catch {}
      }

      if (isCut) {
        applyCutClearTargets(built.clearTargets);
      } else {
        showToast(lang === 'ar' ? `📋 تم نسخ ${built.cellCount} خلية` : `📋 ${built.cellCount} hücre kopyalandı`, 'info');
      }
    },
    [buildSelectedRangeTsv, applyCutClearTargets, showToast, lang]
  );

  const pasteTsvAtActiveCell = useCallback(
    (rawText: string) => {
      if (!rawText) return;
      const rawMatrix = parseClipboardTsvMatrix(rawText);
      if (rawMatrix.length === 0) return;

      const isSingleCellPaste = rawMatrix.length === 1 && rawMatrix[0].length === 1;
      const range = getSelectionRange();

      // Case 1: Single cell pasted across a multi-cell selection -> fill selection
      if (isSingleCellPaste && activeCell && range && (range.r2 > range.r1 || range.c2 > range.c1)) {
        const singleVal = rawMatrix[0][0];
        const updates = new Map<string, Partial<SheetRowData>>();
        let updatedCells = 0;
        for (let r = range.r1; r <= range.r2; r++) {
          const targetRow = visibleRows[r];
          if (!targetRow || targetRow._kind === 'category_header') continue;
          const patch = updates.get(targetRow._uid) || {};
          for (let c = range.c1; c <= range.c2; c++) {
            const col = visibleColumns[c];
            if (!col) continue;
            (patch as any)[col.key] = singleVal;
            if (col.key === 'subCatName') {
              const inferred = inferCategoryIdFromSubCat(singleVal);
              if (inferred) {
                patch._catId = inferred;
                patch._umbrellaId = getUmbrellaForCat(inferred);
              }
            }
            updatedCells++;
          }
          updates.set(targetRow._uid, patch);
        }
        if (updatedCells > 0) {
          pushUndoSnapshot(rows);
          setRows((prev) =>
            prev.map((row) => {
              const patch = updates.get(row._uid);
              return patch ? { ...row, ...patch, _dirty: true } : row;
            })
          );
          showToast(
            lang === 'ar' ? `📥 تم لصق ${updatedCells} خلية بنجاح` : `📥 ${updatedCells} hücre yapıştırıldı`,
            'success'
          );
        }
        return;
      }

      // Filter out header rows & empty/category banner divider rows when pasting multi-row/multi-col blocks
      const isBulkTablePaste = rawMatrix.length > 1 || rawMatrix.some((r) => r.length >= 3);
      let skippedHeaderOrBlank = 0;
      const matrix = isBulkTablePaste
        ? rawMatrix.filter((cols) => {
            if (isExcelHeaderOrBannerRow(cols)) {
              skippedHeaderOrBlank++;
              return false;
            }
            return true;
          })
        : rawMatrix;

      if (matrix.length === 0) {
        showToast(
          lang === 'ar'
            ? '⚠️ لم يتم العثور على صفوف منتجات صالحة في النص المنسوخ'
            : '⚠️ Yapıştırılan metinde geçerli ürün satırı bulunamadı',
          'info'
        );
        return;
      }

      const maxColsInMatrix = matrix.reduce((m, r) => Math.max(m, r.length), 0);
      const startVisibleColIdx = activeCell ? activeCell.c : 0;
      const startColDef = visibleColumns[startVisibleColIdx];

      // Auto-detect full master catalog rows copied from Google Sheets / Excel (Col D = SKU, Col F = منتج/أب/متغير)
      // so even if the admin clicked column F or B before pressing Ctrl+V, columns never shift and nothing duplicates!
      const looksLikeFullMasterRowFromColA =
        maxColsInMatrix >= 6 &&
        matrix.some((r) => {
          const col3Sku = (r[3] || '').trim();
          const col5Type = (r[5] || '').trim();
          return (
            col3Sku.length > 0 &&
            (col5Type === 'منتج' || col5Type === 'أب' || col5Type === 'متغير' || col5Type.toLowerCase() === 'variant')
          );
        });

      const startRealColIndex = looksLikeFullMasterRowFromColA ? 0 : startColDef ? startColDef.colIndex : 0;

      // If pasted columns exceed visible columns (e.g. colGroup === 'core' shows only A-J,
      // while user pasted all 39 columns from Excel), map against ALL 39 SHEET_COLUMNS so NOTHING is dropped!
      const remainingVisibleCols = Math.max(0, visibleColumns.length - startVisibleColIdx);
      const useFullSheetColumns = looksLikeFullMasterRowFromColA || !activeCell || maxColsInMatrix > remainingVisibleCols;

      const resolveColumnForOffset = (mc: number): SheetColumnDef | undefined => {
        if (useFullSheetColumns) {
          return SHEET_COLUMNS[startRealColIndex + mc];
        }
        return visibleColumns[startVisibleColIdx + mc];
      };

      // Detect full product table paste (starts at Col A and includes SKU col D) -> Smart Upsert by SKU!
      // This guarantees ZERO duplicates and NEVER overwrites unrelated rows when re-pasting from Google Sheets / Excel.
      const hasAnySkuInColD = matrix.some((r) => (r[3] || '').trim().length > 0);
      const isSmartSkuUpsertPaste =
        looksLikeFullMasterRowFromColA || (startRealColIndex === 0 && maxColsInMatrix >= 4 && hasAnySkuInColD);

      const updates = new Map<string, Partial<SheetRowData>>();
      const newRowsToAppend: SheetRowData[] = [];
      let updatedCells = 0;
      let updatedRowCount = 0;
      const touchedUmbrellas = new Set<number>();
      const touchedCatIds = new Set<number>();

      // Fallback category for newly created rows if subCatName is not recognized
      const fallbackCatId =
        activeFolderCatId !== 'all' && activeFolderCatId !== 'unassigned'
          ? Number(activeFolderCatId)
          : activeUmbrella !== 'all' && activeUmbrella !== 'unassigned'
          ? OFFICIAL_UMBRELLAS.find((u) => u.umbrellaId === activeUmbrella)?.catIds[0] || 2
          : 2;

      // Track parent IDs by SKU (pre-seeded with all existing catalog products) so variants link cleanly
      const pastedParentIdBySku = new Map<string, string>();
      const existingProductBySku = new Map<string, SheetRowData>();
      const existingVariantByComposite = new Map<string, SheetRowData>();
      const existingVariantBySku = new Map<string, SheetRowData>();
      const existingAnyBySku = new Map<string, SheetRowData>();

      for (const existingRow of rows) {
        if (existingRow._kind === 'category_header' || existingRow._deleted) continue;
        const exSku = (existingRow.sku || '').trim().toUpperCase();
        const exParentSku = (existingRow.parentSku || '').trim().toUpperCase();
        if (existingRow._kind === 'product') {
          if (exSku) {
            if (!existingProductBySku.has(exSku)) existingProductBySku.set(exSku, existingRow);
            if (!pastedParentIdBySku.has(exSku)) pastedParentIdBySku.set(exSku, existingRow._productId);
          }
        } else if (existingRow._kind === 'variant') {
          if (exSku && exParentSku) {
            const compKey = `${exParentSku}::${exSku}`;
            if (!existingVariantByComposite.has(compKey)) existingVariantByComposite.set(compKey, existingRow);
          }
          if (exSku && !existingVariantBySku.has(exSku)) {
            existingVariantBySku.set(exSku, existingRow);
          }
        }
        if (exSku && !existingAnyBySku.has(exSku)) {
          existingAnyBySku.set(exSku, existingRow);
        }
      }

      const pasteBatchTs = Date.now();
      let newRowSeq = 0;

      const buildNewSheetRowFromCols = (sourceCols: string[]): SheetRowData => {
        newRowSeq++;
        const baseFields: Record<string, any> = {
          subCatName: '',
          ...emptyBannerFields(),
        };
        for (let mc = 0; mc < sourceCols.length; mc++) {
          const col = resolveColumnForOffset(mc);
          if (!col) break;
          baseFields[col.key] = sourceCols[mc];
          updatedCells++;
        }

        const rawSubCat = String(baseFields.subCatName || '').trim();
        const pastedNameAr = String(baseFields.nameAr || '').trim();
        const pastedNameTr = String(baseFields.nameTr || '').trim();
        const pastedSku = String(baseFields.sku || '').trim();
        const autoRoutedCat = inferAutoRoutedUmbrellaCategory(rawSubCat, pastedNameAr, pastedNameTr, pastedSku);
        const inferredCat =
          autoRoutedCat === 26 || autoRoutedCat === 24
            ? autoRoutedCat
            : inferCategoryIdFromSubCat(rawSubCat) || autoRoutedCat;
        const resolvedCatId = inferredCat || fallbackCatId;
        const resolvedUmbrellaId = getUmbrellaForCat(resolvedCatId);

        const rawType = String(baseFields.productTypeLabel || '').trim();
        const rawParentSku = String(baseFields.parentSku || '').trim();
        const rawNameAr = String(baseFields.nameAr || '').trim();
        const rawSku = String(baseFields.sku || '').trim();

        const isVariantRow =
          rawType === 'متغير' ||
          rawType.toLowerCase() === 'variant' ||
          (!!rawParentSku && rawParentSku !== '-' && rawType !== 'أب' && rawType !== 'منتج') ||
          rawNameAr.startsWith('⬅');

        const normalizedType = isVariantRow
          ? 'متغير'
          : rawType === 'أب' || rawSku.toUpperCase().endsWith('-SERIES')
          ? 'أب'
          : rawType || 'منتج';

        const cleanIdBase = rawSku
          ? rawSku.replace(/#/g, 'HASH-').replace(/[\/\s]+/g, '-')
          : `PASTE-${pasteBatchTs}-${newRowSeq}`;

        let productIdForRow = cleanIdBase;
        let variantIdForRow: string | undefined = undefined;

        if (isVariantRow) {
          const matchedParentId = rawParentSku
            ? pastedParentIdBySku.get(rawParentSku.toUpperCase())
            : undefined;
          productIdForRow =
            matchedParentId ||
            (rawParentSku ? rawParentSku.replace(/#/g, 'HASH-').replace(/[\/\s]+/g, '-') : cleanIdBase);
          variantIdForRow = rawSku || `var-${pasteBatchTs}-${newRowSeq}`;
        } else {
          if (rawSku) {
            pastedParentIdBySku.set(rawSku.toUpperCase(), productIdForRow);
          }
        }

        return {
          ...(baseFields as Omit<SheetRowData, '_uid' | '_kind' | '_catId' | '_umbrellaId' | '_productId'>),
          productTypeLabel: normalizedType,
          _uid: `paste-${pasteBatchTs}-${newRowSeq}-${Math.random().toString(36).slice(2, 6)}`,
          _kind: isVariantRow ? 'variant' : 'product',
          _catId: resolvedCatId,
          _umbrellaId: resolvedUmbrellaId,
          _productId: productIdForRow,
          _variantId: variantIdForRow,
          _isNew: true,
          _dirty: true,
        };
      };

      const applyColsToExistingRow = (targetRow: SheetRowData, sourceCols: string[]) => {
        const patch: Partial<SheetRowData> = updates.get(targetRow._uid) || {};
        for (let mc = 0; mc < sourceCols.length; mc++) {
          const col = resolveColumnForOffset(mc);
          if (!col) break;
          const rawVal = sourceCols[mc];
          const val = col.key === 'fieldInstallMode' ? (parseFieldInstallModeValue(rawVal) || 'auto') : rawVal;
          (patch as any)[col.key] = val;
          if (col.key === 'subCatName') {
            const inferred = inferCategoryIdFromSubCat(val);
            if (inferred) {
              patch._catId = inferred;
              patch._umbrellaId = getUmbrellaForCat(inferred);
            }
          }
          updatedCells++;
        }

        const mergedType = ((patch.productTypeLabel ?? targetRow.productTypeLabel) || '').trim();
        const mergedParentSku = ((patch.parentSku ?? targetRow.parentSku) || '').trim();
        const mergedNameAr = ((patch.nameAr ?? targetRow.nameAr) || '').trim();
        const mergedSku = ((patch.sku ?? targetRow.sku) || '').trim();
        if (mergedType === 'متغير' || mergedType.toLowerCase() === 'variant') {
          patch._kind = 'variant';
          if (mergedParentSku && pastedParentIdBySku.has(mergedParentSku.toUpperCase())) {
            patch._productId = pastedParentIdBySku.get(mergedParentSku.toUpperCase())!;
          }
        } else if (mergedType === 'أب' || mergedType === 'منتج') {
          patch._kind = 'product';
          if (mergedSku) pastedParentIdBySku.set(mergedSku.toUpperCase(), targetRow._productId);
        } else if (mergedParentSku && mergedParentSku !== '-' && mergedNameAr.startsWith('⬅')) {
          patch._kind = 'variant';
        }

        touchedUmbrellas.add(patch._umbrellaId ?? targetRow._umbrellaId);
        touchedCatIds.add(patch._catId ?? targetRow._catId);
        updates.set(targetRow._uid, patch);
      };

      if (isSmartSkuUpsertPaste) {
        // Track updated UIDs so we count each matched existing row once even if duplicated in paste
        const updatedExistingUids = new Set<string>();

        for (let mr = 0; mr < matrix.length; mr++) {
          const sourceCols = matrix[mr];
          const rawNameAr = (sourceCols[1] || '').trim();
          const rawSku = (sourceCols[3] || '').trim();
          const upSku = rawSku.toUpperCase();
          const rawParentSku = (sourceCols[4] || '').trim();
          const upParentSku = rawParentSku.toUpperCase();
          const rawType = (sourceCols[5] || '').trim();

          const isVariantRow =
            rawType === 'متغير' ||
            rawType.toLowerCase() === 'variant' ||
            (!!rawParentSku && rawParentSku !== '-' && rawType !== 'أب' && rawType !== 'منتج') ||
            rawNameAr.startsWith('⬅');

          let matchedExisting: SheetRowData | undefined;
          if (upSku) {
            if (isVariantRow) {
              matchedExisting =
                (upParentSku ? existingVariantByComposite.get(`${upParentSku}::${upSku}`) : undefined) ||
                existingVariantBySku.get(upSku) ||
                existingAnyBySku.get(upSku);
            } else {
              matchedExisting = existingProductBySku.get(upSku) || existingAnyBySku.get(upSku);
            }
          }

          if (matchedExisting) {
            applyColsToExistingRow(matchedExisting, sourceCols);
            if (!updatedExistingUids.has(matchedExisting._uid)) {
              updatedExistingUids.add(matchedExisting._uid);
              updatedRowCount++;
            }
          } else {
            const newRow = buildNewSheetRowFromCols(sourceCols);
            touchedUmbrellas.add(newRow._umbrellaId);
            touchedCatIds.add(newRow._catId);
            newRowsToAppend.push(newRow);
          }
        }
      } else {
        // Positional Excel paste (editing a column/range of cells at cursor, auto-appending past end)
        let visRowCursor = activeCell ? activeCell.r : visibleRows.length;

        for (let mr = 0; mr < matrix.length; mr++) {
          const sourceCols = matrix[mr];
          while (visRowCursor < visibleRows.length && visibleRows[visRowCursor]._kind === 'category_header') {
            visRowCursor++;
          }

          if (visRowCursor < visibleRows.length) {
            applyColsToExistingRow(visibleRows[visRowCursor], sourceCols);
            updatedRowCount++;
            visRowCursor++;
          } else {
            const newRow = buildNewSheetRowFromCols(sourceCols);
            touchedUmbrellas.add(newRow._umbrellaId);
            touchedCatIds.add(newRow._catId);
            newRowsToAppend.push(newRow);
          }
        }
      }

      if (updatedCells > 0 || newRowsToAppend.length > 0) {
        pushUndoSnapshot(rows);
        setRows((prev) => {
          const updatedPrev = prev.map((row) => {
            const patch = updates.get(row._uid);
            return patch ? { ...row, ...patch, _dirty: true } : row;
          });
          return newRowsToAppend.length > 0 ? [...updatedPrev, ...newRowsToAppend] : updatedPrev;
        });

        // If pasted products span umbrellas/categories outside the currently filtered tab,
        // automatically switch to "الكل" so ALL pasted rows are immediately visible to the user!
        let switchedToAll = false;
        if (
          activeUmbrella !== 'all' &&
          Array.from(touchedUmbrellas).some((u) => u !== activeUmbrella)
        ) {
          setActiveUmbrella('all');
          setActiveFolderCatId('all');
          switchedToAll = true;
        } else if (
          activeFolderCatId !== 'all' &&
          Array.from(touchedCatIds).some((c) => c !== activeFolderCatId)
        ) {
          setActiveFolderCatId('all');
          switchedToAll = true;
        }

        const totalProcessedRows = updatedRowCount + newRowsToAppend.length;
        if (isSmartSkuUpsertPaste) {
          const extraNote =
            switchedToAll && lang === 'ar'
              ? ' • تم التحويل تلقائياً إلى «الكل»'
              : skippedHeaderOrBlank > 0 && lang === 'ar'
              ? ` • تخطي ${skippedHeaderOrBlank} عناوين`
              : '';
          if (newRowsToAppend.length > 0 && updatedRowCount > 0) {
            showToast(
              lang === 'ar'
                ? `📥 مزامنة ذكية بدون تكرار: تحديث ${updatedRowCount} منتج موجود + إضافة ${newRowsToAppend.length} منتج ناقص جديد${extraNote}`
                : `📥 Akıllı eşitleme: ${updatedRowCount} mevcut güncellendi + ${newRowsToAppend.length} yeni eklendi`,
              'success'
            );
          } else if (newRowsToAppend.length > 0) {
            showToast(
              lang === 'ar'
                ? `📥 تم إضافة ${newRowsToAppend.length} منتج جديد بنجاح${extraNote}`
                : `📥 ${newRowsToAppend.length} yeni ürün eklendi`,
              'success'
            );
          } else {
            showToast(
              lang === 'ar'
                ? `✅ المنتجات موجودة مسبقاً — تم تحديث ${updatedRowCount} منتج بدون أي تكرار${extraNote}`
                : `✅ Mevcut ${updatedRowCount} ürün tekrarsız güncellendi`,
              'success'
            );
          }
        } else if (totalProcessedRows >= 2 || newRowsToAppend.length > 0) {
          const summaryParts: string[] = [];
          if (newRowsToAppend.length > 0) {
            summaryParts.push(
              lang === 'ar'
                ? `إضافة ${newRowsToAppend.length} صف جديد`
                : `${newRowsToAppend.length} yeni satır eklendi`
            );
          }
          if (updatedRowCount > 0) {
            summaryParts.push(
              lang === 'ar'
                ? `تحديث ${updatedRowCount} صف`
                : `${updatedRowCount} satır güncellendi`
            );
          }
          const extraNote =
            switchedToAll && lang === 'ar'
              ? ' • تم التحويل تلقائياً إلى تبويب «الكل» لإظهار جميع المنتجات'
              : skippedHeaderOrBlank > 0 && lang === 'ar'
              ? ` • تم تخطي ${skippedHeaderOrBlank} صف عناوين/فواصل`
              : '';
          showToast(
            lang === 'ar'
              ? `📥 تم لصق ${totalProcessedRows} منتج بالكامل (${summaryParts.join(' و ')})${extraNote}`
              : `📥 Toplam ${totalProcessedRows} satır yapıştırıldı (${summaryParts.join(', ')})`,
            'success'
          );
        } else {
          showToast(
            lang === 'ar' ? `📥 تم لصق ${updatedCells} خلية بنجاح` : `📥 ${updatedCells} hücre yapıştırıldı`,
            'success'
          );
        }
      }
    },
    [
      activeCell,
      activeUmbrella,
      activeFolderCatId,
      getSelectionRange,
      visibleRows,
      visibleColumns,
      pushUndoSnapshot,
      rows,
      showToast,
      lang,
    ]
  );

  const handleGridCopy = useCallback(
    (e: React.ClipboardEvent) => {
      if (editingCell) return;
      const sel = window.getSelection();
      if (sel && sel.toString().trim().length > 0) return;
      const built = buildSelectedRangeTsv(false);
      if (!built) return;
      e.preventDefault();
      internalClipboardRef.current = built.tsv;
      e.clipboardData.setData('text/plain', built.tsv);
      const now = Date.now();
      if (now - lastCopyTsRef.current > 150) {
        lastCopyTsRef.current = now;
        showToast(lang === 'ar' ? `📋 تم نسخ ${built.cellCount} خلية` : `📋 ${built.cellCount} hücre kopyalandı`, 'info');
      }
    },
    [editingCell, buildSelectedRangeTsv, showToast, lang]
  );

  const handleGridCut = useCallback(
    (e: React.ClipboardEvent) => {
      if (editingCell) return;
      const now = Date.now();
      if (now - lastCopyTsRef.current <= 150) {
        e.preventDefault();
        if (internalClipboardRef.current) {
          e.clipboardData.setData('text/plain', internalClipboardRef.current);
        }
        return;
      }
      const built = buildSelectedRangeTsv(true);
      if (!built) return;
      e.preventDefault();
      lastCopyTsRef.current = now;
      internalClipboardRef.current = built.tsv;
      e.clipboardData.setData('text/plain', built.tsv);
      applyCutClearTargets(built.clearTargets);
    },
    [editingCell, buildSelectedRangeTsv, applyCutClearTargets]
  );

  const handleGridPaste = useCallback(
    (e: React.ClipboardEvent) => {
      if (editingCell) return;
      const now = Date.now();
      if (now - lastPasteTsRef.current <= 180) {
        e.preventDefault();
        return;
      }
      const text = e.clipboardData.getData('text/plain') || internalClipboardRef.current;
      if (!text) return;
      e.preventDefault();
      lastPasteTsRef.current = now;
      pasteTsvAtActiveCell(text);
    },
    [editingCell, pasteTsvAtActiveCell]
  );

  const handleGridKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const isCtrl = e.ctrlKey || e.metaKey;
      const code = e.code;
      const keyLower = e.key.toLowerCase();

      if (editingCell) {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitActiveEdit();
          let nextR = editingCell.r + 1;
          while (nextR < visibleRows.length && visibleRows[nextR]._kind === 'category_header') nextR++;
          if (nextR < visibleRows.length) {
            setActiveCell({ r: nextR, c: editingCell.c });
            setSelectionEnd({ r: nextR, c: editingCell.c });
          }
          gridContainerRef.current?.focus({ preventScroll: true });
        } else if (e.key === 'Tab') {
          e.preventDefault();
          commitActiveEdit();
          const nextC = Math.max(0, Math.min(visibleColumns.length - 1, editingCell.c + (e.shiftKey ? -1 : 1)));
          setActiveCell({ r: editingCell.r, c: nextC });
          setSelectionEnd({ r: editingCell.r, c: nextC });
          gridContainerRef.current?.focus({ preventScroll: true });
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setEditingCell(null);
          gridContainerRef.current?.focus({ preventScroll: true });
        }
        return;
      }

      if (e.key === 'Escape' && isFullScreen) {
        e.preventDefault();
        toggleFullScreen();
        return;
      }

      // Support shortcuts regardless of Arabic/Turkish/English keyboard layout using e.code alongside e.key
      if (isCtrl && (keyLower === 'z' || code === 'KeyZ')) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (isCtrl && (keyLower === 'y' || code === 'KeyY')) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (isCtrl && (keyLower === 'a' || code === 'KeyA')) {
        e.preventDefault();
        if (visibleRows.length > 0 && visibleColumns.length > 0) {
          let firstDataR = 0;
          while (firstDataR < visibleRows.length && visibleRows[firstDataR]._kind === 'category_header') firstDataR++;
          if (firstDataR < visibleRows.length) {
            setActiveCell({ r: firstDataR, c: 0 });
            setSelectionEnd({ r: visibleRows.length - 1, c: visibleColumns.length - 1 });
          }
        }
        return;
      }
      if (isCtrl && (keyLower === 'c' || code === 'KeyC')) {
        // Trigger copy immediately (works even when keyboard is in Arabic layout where native onCopy may not fire)
        lastCopyTsRef.current = Date.now();
        copySelectedRange(false);
        return;
      }
      if (isCtrl && (keyLower === 'x' || code === 'KeyX')) {
        lastCopyTsRef.current = Date.now();
        copySelectedRange(true);
        return;
      }
      if (isCtrl && (keyLower === 'v' || code === 'KeyV')) {
        // Allow native onPaste to fire first if the browser triggers it; if not (e.g. Arabic layout or iframe restriction), fallback after 40ms
        setTimeout(() => {
          if (Date.now() - lastPasteTsRef.current <= 180) return;
          if (navigator.clipboard && navigator.clipboard.readText) {
            navigator.clipboard
              .readText()
              .then((clipText) => {
                if (Date.now() - lastPasteTsRef.current <= 180) return;
                const txt = clipText || internalClipboardRef.current;
                if (txt) {
                  lastPasteTsRef.current = Date.now();
                  pasteTsvAtActiveCell(txt);
                }
              })
              .catch(() => {
                if (Date.now() - lastPasteTsRef.current <= 180) return;
                if (internalClipboardRef.current) {
                  lastPasteTsRef.current = Date.now();
                  pasteTsvAtActiveCell(internalClipboardRef.current);
                }
              });
          } else if (internalClipboardRef.current) {
            lastPasteTsRef.current = Date.now();
            pasteTsvAtActiveCell(internalClipboardRef.current);
          }
        }, 40);
        return;
      }

      if (!activeCell) return;

      const moveTo = (dr: number, dc: number, extend: boolean) => {
        let nr = Math.max(0, Math.min(visibleRows.length - 1, activeCell.r + dr));
        const nc = Math.max(0, Math.min(visibleColumns.length - 1, activeCell.c + dc));
        if (dr !== 0) {
          while (nr >= 0 && nr < visibleRows.length && visibleRows[nr]._kind === 'category_header') {
            nr += dr > 0 ? 1 : -1;
          }
          if (nr < 0 || nr >= visibleRows.length) return;
        }
        if (extend) {
          setSelectionEnd({ r: nr, c: nc });
        } else {
          setActiveCell({ r: nr, c: nc });
          setSelectionEnd({ r: nr, c: nc });
        }
      };

      if (e.key === 'ArrowDown') { e.preventDefault(); moveTo(1, 0, e.shiftKey); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); moveTo(-1, 0, e.shiftKey); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); moveTo(0, -1, e.shiftKey); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); moveTo(0, 1, e.shiftKey); return; }
      if (e.key === 'Tab') { e.preventDefault(); moveTo(0, e.shiftKey ? -1 : 1, false); return; }
      if (e.key === 'PageDown') { e.preventDefault(); moveTo(10, 0, e.shiftKey); return; }
      if (e.key === 'PageUp') { e.preventDefault(); moveTo(-10, 0, e.shiftKey); return; }

      if (e.key === 'Enter' || e.key === 'F2') {
        e.preventDefault();
        startEditingCell(activeCell);
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        const range = getSelectionRange();
        if (!range) return;
        pushUndoSnapshot(rows);
        const clearByUid = new Map<string, Set<keyof SheetRowData>>();
        for (let r = range.r1; r <= range.r2; r++) {
          const row = visibleRows[r];
          if (!row || row._kind === 'category_header') continue;
          if (!clearByUid.has(row._uid)) clearByUid.set(row._uid, new Set());
          for (let c = range.c1; c <= range.c2; c++) {
            const col = visibleColumns[c];
            if (col) clearByUid.get(row._uid)!.add(col.key);
          }
        }
        setRows((prev) =>
          prev.map((row) => {
            const keys = clearByUid.get(row._uid);
            if (!keys) return row;
            const updated = { ...row, _dirty: true };
            keys.forEach((k) => {
              (updated as any)[k] = '';
            });
            return updated;
          })
        );
        return;
      }

      if (!isCtrl && !e.altKey && e.key.length === 1) {
        e.preventDefault();
        startEditingCell(activeCell, e.key);
      }
    },
    [
      editingCell,
      commitActiveEdit,
      visibleRows,
      visibleColumns,
      isFullScreen,
      toggleFullScreen,
      handleUndo,
      handleRedo,
      copySelectedRange,
      pasteTsvAtActiveCell,
      activeCell,
      lang,
      startEditingCell,
      getSelectionRange,
      pushUndoSnapshot,
      rows,
    ]
  );

  // Move active row Up / Down
  const handleMoveActiveRow = (direction: -1 | 1) => {
    if (!activeCell) return;
    const target = visibleRows[activeCell.r];
    if (!target || target._kind === 'category_header') return;
    const idx = rows.findIndex((r) => r._uid === target._uid);
    if (idx === -1) return;
    let swapIdx = idx + direction;
    while (swapIdx >= 0 && swapIdx < rows.length && (rows[swapIdx]._deleted || rows[swapIdx]._kind === 'category_header')) {
      swapIdx += direction;
    }
    if (swapIdx < 0 || swapIdx >= rows.length) return;
    pushUndoSnapshot(rows);
    const next = [...rows];
    const tmp = next[idx];
    next[idx] = { ...next[swapIdx], _dirty: true };
    next[swapIdx] = { ...tmp, _dirty: true };
    setRows(next);
    const newVisR = Math.max(0, Math.min(visibleRows.length - 1, activeCell.r + direction));
    setActiveCell({ r: newVisR, c: activeCell.c });
    setSelectionEnd({ r: newVisR, c: activeCell.c });
  };

  // Add row
  const handleAddRow = (kind: 'product' | 'variant') => {
    const activeRow = activeCell ? visibleRows[activeCell.r] : null;
    const baseCatId =
      activeFolderCatId !== 'all' && activeFolderCatId !== 'unassigned'
        ? activeFolderCatId
        : activeRow && activeRow._catId
        ? activeRow._catId
        : activeUmbrella !== 'all' && activeUmbrella !== 'unassigned'
        ? OFFICIAL_UMBRELLAS.find((u) => u.umbrellaId === activeUmbrella)?.catIds[0] || 2
        : 2;
    const baseCat = CATEGORIES.find((c) => c.id === baseCatId);
    const parentProdId =
      kind === 'variant' && activeRow && activeRow._productId
        ? activeRow._productId
        : `NEW-${Date.now().toString().slice(-5)}`;
    const parentSkuStr =
      kind === 'variant' && activeRow
        ? (activeRow._kind === 'variant' ? activeRow.parentSku : activeRow.sku)
        : '';

    const newSku = `SKU-${Date.now().toString().slice(-5)}`;
    const newRow: SheetRowData = {
      _uid: kind === 'variant' ? `var-new-${Date.now()}` : `prod-new-${Date.now()}`,
      _kind: kind,
      _catId: baseCatId,
      _umbrellaId: getUmbrellaForCat(baseCatId),
      _productId: kind === 'variant' ? parentProdId : newSku,
      _variantId: kind === 'variant' ? newSku : undefined,
      _dirty: true,
      _isNew: true,
      subCatName: activeRow?.subCatName || baseCat?.nameAr || '',
      nameAr: kind === 'variant' ? '⬅️ خيار جديد' : 'منتج جديد',
      nameTr: kind === 'variant' ? 'Yeni Varyant' : 'Yeni Ürün',
      sku: newSku,
      parentSku: parentSkuStr,
      productTypeLabel: kind === 'variant' ? 'متغير' : 'منتج',
      ebat: activeRow?.ebat || '',
      unitNote: activeRow?.unitNote || '1 Adet',
      material: activeRow?.material || '',
      price: '0',
      costPriceTRY: '', costPriceUSD: '',
      supplierTurmatsanCostTRY: '', supplierSentezCostTRY: '', supplierToramanCostTRY: '',
      supplierVinilturkCostTRY: '', supplierVinilturkCostUSD: '',
      supplierTeknobaskiCostTRY: '', supplierTeknobaskiCostUSD: '',
      supplierPrestijCostTRY: '', supplierPrestijCostUSD: '',
      supplierRifCostTRY: '', supplierRifCostUSD: '',
      prepTime: '2-3 أيام', weightKg: '', descAr: '', seoTitle: '', keywords: '', seoMetaDesc: '',
      image: '', supplier: '', supplierCode: '', supplierUrl: '', internalNotes: '', printType: '', expandedDescAr: '',
      specifications: '', fileInstructions: '', shippingInfo: '', devNotes: '', marketingBadges: '',
      fieldInstallMode: kind === 'variant' ? '' : 'auto',
    };

    pushUndoSnapshot(rows);
    setRows((prev) => {
      if (activeRow) {
        const idx = prev.findIndex((r) => r._uid === activeRow._uid);
        if (idx !== -1) {
          const next = [...prev];
          next.splice(idx + 1, 0, newRow);
          return next;
        }
      }
      return [...prev, newRow];
    });
    showToast(
      lang === 'ar'
        ? kind === 'variant' ? '➕ تمت إضافة صف متغير جديد' : '➕ تمت إضافة صف منتج جديد'
        : '➕ Yeni satır eklendi',
      'success'
    );
  };

  const handleDuplicateActiveRow = () => {
    if (!activeCell) return;
    const target = visibleRows[activeCell.r];
    if (!target || target._kind === 'category_header') return;
    const suffix = Math.floor(100 + Math.random() * 900);
    const clonedSku = `${target.sku}-COPY${suffix}`;
    const cloned: SheetRowData = {
      ...target,
      _uid: `clone-${Date.now()}-${suffix}`,
      _productId: target._kind === 'variant' ? target._productId : clonedSku,
      _variantId: target._kind === 'variant' ? clonedSku : undefined,
      sku: clonedSku,
      _dirty: true,
      _isNew: true,
    };
    pushUndoSnapshot(rows);
    setRows((prev) => {
      const idx = prev.findIndex((r) => r._uid === target._uid);
      const next = [...prev];
      next.splice(idx + 1, 0, cloned);
      return next;
    });
    showToast(lang === 'ar' ? '📄 تم تكرار الصف المحدد' : '📄 Satır çoğaltıldı', 'info');
  };

  const handleDeleteActiveRow = () => {
    if (!activeCell) return;
    const target = visibleRows[activeCell.r];
    if (!target || target._kind === 'category_header') return;
    pushUndoSnapshot(rows);
    if (target._kind === 'product' && !target._isNew && target._productId) {
      setDeletedProductIds((prev) => [...prev, target._productId]);
    }
    setRows((prev) =>
      prev.map((r) => {
        if (r._uid === target._uid) return { ...r, _deleted: true, _dirty: true };
        if (target._kind === 'product' && r._kind === 'variant' && r._productId === target._productId) {
          return { ...r, _deleted: true, _dirty: true };
        }
        return r;
      })
    );
    showToast(lang === 'ar' ? '🗑️ تم حذف الصف' : '🗑️ Satır silindi', 'info');
  };

  // Pause Auto-Save whenever the user approves batch/single fixes from the Reviewer/Auditor
  // so nothing is ever pushed to Firebase until they inspect the sheet and click "حفظ".
  const ensureSafePreviewModeBeforeApply = () => {
    if (autoSaveEnabled) {
      setAutoSaveEnabled(false);
      return true;
    }
    return false;
  };

  // Apply ONE specific audit issue after the user reviews Before/After
  const handleApplySingleAuditIssue = (issue: SheetAuditIssue) => {
    if (!issue.autoFixable) return;
    const pausedAutoSave = ensureSafePreviewModeBeforeApply();
    pushUndoSnapshot(rows);
    setRows((prev) =>
      prev.map((row) => {
        if (row._uid !== issue.uid) return row;
        const next = { ...row };
        if (issue.code === 'dirty_text' && issue.afterValue !== undefined) {
          if (issue.fieldKey === 'nameAr') {
            next.nameAr = row._kind === 'variant' ? `⬅️ ${issue.afterValue}` : issue.afterValue;
          } else {
            (next as any)[issue.fieldKey] = issue.afterValue;
          }
          next._dirty = true;
          return next;
        }
        if (issue.code === 'missing_sku' && !next.sku.trim()) {
          next.sku = `AUTO-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
          next._dirty = true;
          return next;
        }
        if (issue.code === 'category_mismatch') {
          const inferred = inferCategoryIdFromSubCat(next.subCatName);
          if (inferred && inferred !== next._catId) {
            next._catId = inferred;
            next._umbrellaId = getUmbrellaForCat(inferred);
            next._dirty = true;
            return next;
          }
        }
        return row;
      })
    );
    showToast(
      lang === 'ar'
        ? pausedAutoSave
          ? `✅ تم تطبيق التصحيح في الجدول للمعاينة (أُوقف الحفظ اللحظي مؤقتاً — اضغط «حفظ» للنشر)`
          : `✅ تم تطبيق التصحيح في الجدول للمعاينة — اضغط «حفظ» لنشره في قاعدة البيانات`
        : '✅ Düzeltme tabloya önizleme olarak uygulandı',
      'success'
    );
  };

  // Live products overlay reflecting uncommitted sheet edits:
  // Only overlays DIRTY rows so untouched products & variants keep original object references (0 cloning overhead!)
  const reviewerSourceRows = showFixReviewerModal ? rows : auditSnapshotRows;
  const effectiveProductsForReviewer = useMemo<Product[]>(() => {
    if (!reviewerSourceRows || reviewerSourceRows.length === 0) return products;
    const prodRowById = new Map<string, SheetRowData>();
    const varRowByKey = new Map<string, SheetRowData>();
    const dirtyVarProdIds = new Set<string>();
    for (const r of reviewerSourceRows) {
      if (r._deleted || r._kind === 'category_header') continue;
      if (!r._dirty && !r._isNew) continue;
      if (r._kind === 'product' && r._productId) {
        prodRowById.set(r._productId, r);
      } else if (r._kind === 'variant' && r._productId && r._variantId) {
        varRowByKey.set(`${r._productId}::${r._variantId}`, r);
        dirtyVarProdIds.add(r._productId);
      }
    }
    if (prodRowById.size === 0 && varRowByKey.size === 0) return products;
    return products.map((p) => {
      const pRow = prodRowById.get(p.id);
      const hasDirtyVar = dirtyVarProdIds.has(p.id);
      if (!pRow && !hasDirtyVar) return p;
      const nextVariants =
        hasDirtyVar && Array.isArray(p.variants)
          ? p.variants.map((v) => {
              const vRow = varRowByKey.get(`${p.id}::${v.id}`);
              if (!vRow) return v;
              const cleanVarAr = vRow.nameAr.replace(/^⬅️?\s*/g, '').trim();
              return {
                ...v,
                nameAr: cleanVarAr || v.nameAr,
                nameTr: vRow.nameTr || v.nameTr,
                nameEn: vRow._pendingNameEn ?? v.nameEn,
              };
            })
          : p.variants;
      if (!pRow) return { ...p, variants: nextVariants };
      return {
        ...p,
        nameAr: pRow.nameAr,
        nameTr: pRow.nameTr,
        marketingBadges: pRow.marketingBadges,
        nameEn: pRow._pendingNameEn ?? p.nameEn,
        descTr: pRow._pendingDescTr ?? p.descTr,
        expandedDescTr: pRow._pendingExpandedDescTr ?? p.expandedDescTr,
        descEn: pRow._pendingDescEn ?? p.descEn,
        expandedDescEn: pRow._pendingExpandedDescEn ?? p.expandedDescEn,
        variants: nextVariants,
      };
    });
  }, [products, reviewerSourceRows]);

  const catalogAuditSummary = useMemo(
    () =>
      isInitialSheetBuilding || (!showFixReviewerModal && !auditSnapshotRows)
        ? buildFullCatalogAuditSummary([])
        : buildFullCatalogAuditSummary(effectiveProductsForReviewer),
    [isInitialSheetBuilding, showFixReviewerModal, auditSnapshotRows, effectiveProductsForReviewer]
  );

  // Apply approved items from the Before/After Reviewer Modal to the local Excel grid ONLY
  const handleApplyReviewerFixes = (payload: CatalogFixApplyPayload, summaryLabelAr: string) => {
    const pausedAutoSave = ensureSafePreviewModeBeforeApply();
    pushUndoSnapshot(rows);

    const spacingByProdId = new Map<string, Array<{ field: 'nameAr' | 'nameTr' | 'marketingBadges'; after: string }>>();
    for (const sf of payload.spacingFixes || []) {
      const list = spacingByProdId.get(sf.productId) || [];
      list.push({ field: sf.field, after: sf.after });
      spacingByProdId.set(sf.productId, list);
    }

    const unitByProdId = new Map<string, Array<{ field: 'nameAr' | 'unitNote' | 'nameEn'; after: string }>>();
    for (const uf of payload.unitFixes || []) {
      const list = unitByProdId.get(uf.productId) || [];
      list.push({ field: uf.field, after: uf.after });
      unitByProdId.set(uf.productId, list);
    }

    const variantByKey = new Map<string, { afterNameAr: string; afterNameEn: string }>();
    for (const vt of payload.variantTranslations || []) {
      variantByKey.set(`${vt.productId}::${vt.variantId}`, {
        afterNameAr: vt.afterNameAr,
        afterNameEn: vt.afterNameEn,
      });
    }

    const sampleByProdId = new Map<
      string,
      {
        nameEn?: string;
        descTr?: string;
        expandedDescTr?: string;
        descEn?: string;
        expandedDescEn?: string;
      }
    >();
    for (const s5 of payload.sample5Enrichments || []) {
      sampleByProdId.set(s5.productId, {
        nameEn: s5.nameEn,
        descTr: s5.descTr,
        expandedDescTr: s5.expandedDescTr,
        descEn: s5.descEn,
        expandedDescEn: s5.expandedDescEn,
      });
    }

    const longNameByProdId = new Map<string, string>();
    for (const ln of payload.longNameUpdates || []) {
      longNameByProdId.set(ln.productId, ln.afterNameAr);
    }

    let touchedRows = 0;
    const nextRows = rows.map((row) => {
      if (row._kind === 'category_header' || row._deleted) return row;
      let changed = false;
      const next = { ...row };

      if (row._kind === 'product') {
        const spList = spacingByProdId.get(row._productId);
        if (spList) {
          for (const sf of spList) {
            const cleanAfter = stripBidiMarks(sf.after);
            if (next[sf.field] !== cleanAfter) {
              next[sf.field] = cleanAfter;
              changed = true;
            }
          }
        }
        const uList = unitByProdId.get(row._productId);
        if (uList) {
          for (const uf of uList) {
            const cleanAfter = stripBidiMarks(uf.after);
            if (uf.field === 'nameEn') {
              if (next._pendingNameEn !== cleanAfter) {
                next._pendingNameEn = cleanAfter;
                changed = true;
              }
            } else if (next[uf.field] !== cleanAfter) {
              next[uf.field] = cleanAfter;
              changed = true;
            }
          }
        }
        const s5 = sampleByProdId.get(row._productId);
        if (s5) {
          if (s5.nameEn && next._pendingNameEn !== stripBidiMarks(s5.nameEn)) {
            next._pendingNameEn = stripBidiMarks(s5.nameEn);
            changed = true;
          }
          if (s5.descTr && next._pendingDescTr !== stripBidiMarks(s5.descTr)) {
            next._pendingDescTr = stripBidiMarks(s5.descTr);
            changed = true;
          }
          if (s5.expandedDescTr && next._pendingExpandedDescTr !== stripBidiMarks(s5.expandedDescTr)) {
            next._pendingExpandedDescTr = stripBidiMarks(s5.expandedDescTr);
            changed = true;
          }
          if (s5.descEn && next._pendingDescEn !== stripBidiMarks(s5.descEn)) {
            next._pendingDescEn = stripBidiMarks(s5.descEn);
            changed = true;
          }
          if (s5.expandedDescEn && next._pendingExpandedDescEn !== stripBidiMarks(s5.expandedDescEn)) {
            next._pendingExpandedDescEn = stripBidiMarks(s5.expandedDescEn);
            changed = true;
          }
        }
        const shorter = longNameByProdId.get(row._productId);
        if (shorter && next.nameAr !== stripBidiMarks(shorter)) {
          next.nameAr = stripBidiMarks(shorter);
          changed = true;
        }
      } else if (row._kind === 'variant' && row._variantId) {
        const vt = variantByKey.get(`${row._productId}::${row._variantId}`);
        if (vt) {
          const formattedAr = `⬅️ ${stripBidiMarks(vt.afterNameAr)}`;
          if (next.nameAr !== formattedAr) {
            next.nameAr = formattedAr;
            changed = true;
          }
          if (vt.afterNameEn && next._pendingNameEn !== stripBidiMarks(vt.afterNameEn)) {
            next._pendingNameEn = stripBidiMarks(vt.afterNameEn);
            changed = true;
          }
        }
      }

      if (changed) {
        touchedRows++;
        next._dirty = true;
        return next;
      }
      return row;
    });

    setRows(nextRows);

    if (touchedRows > 0) {
      showToast(
        lang === 'ar'
          ? pausedAutoSave
            ? `✅ ${summaryLabelAr} (${touchedRows} صف في الجدول — أُوقف الحفظ اللحظي مؤقتاً للمراجعة قبل الضغط على «حفظ»)`
            : `✅ ${summaryLabelAr} (${touchedRows} صف في الجدول — اضغط «حفظ» لنشر التعديلات على Firebase)`
          : `✅ ${touchedRows} satır tabloya önizleme olarak uygulandı`,
        'success'
      );
    } else {
      showToast(
        lang === 'ar'
          ? `✅ ${summaryLabelAr} — التعديل مطبّق مسبقاً في الجدول`
          : `✅ Değişiklik zaten tabloda uygulanmış`,
        'info'
      );
    }
  };

  const handleJumpToProductRowById = (productId: string, colKey?: string) => {
    const targetRow = rows.find((r) => !r._deleted && r._kind === 'product' && r._productId === productId);
    if (!targetRow) return;
    const colDef = colKey ? SHEET_COLUMNS.find((c) => c.key === colKey) : SHEET_COLUMNS[1];
    jumpToIssue({
      id: `jump-${productId}`,
      uid: targetRow._uid,
      rowLabel: targetRow.nameAr,
      sku: targetRow.sku,
      colIndex: colDef ? colDef.colIndex : 1,
      fieldKey: (colDef?.key || 'nameAr') as keyof SheetRowData,
      severity: 'warning',
      code: 'dirty_text',
      messageAr: '',
      messageTr: '',
      autoFixable: false,
    });
  };

  // Smart Advisor 1-Click Auto-Fixer for safe errors (staged in sheet with auto-save paused)
  const handleAutoFixSafeIssues = () => {
    let fixedCount = 0;
    const pausedAutoSave = ensureSafePreviewModeBeforeApply();
    pushUndoSnapshot(rows);
    const nextRows = rows.map((row) => {
      if (row._kind === 'category_header' || row._deleted) return row;
      let changed = false;
      const next = { ...row };

      // 1. Clean stray emojis from marketing badges & collapse double spaces / broken parens in names
      const cleanedBadges = cleanCatalogTextValue(next.marketingBadges, next.sku, 'marketingBadges');
      if (cleanedBadges !== next.marketingBadges) {
        next.marketingBadges = cleanedBadges;
        changed = true;
      }
      const rawAr = next.nameAr.replace(/^⬅️?\s*/g, '');
      const cleanedArCore = cleanCatalogTextValue(rawAr, next.sku, 'nameAr');
      if (cleanedArCore !== rawAr) {
        next.nameAr = next._kind === 'variant' ? `⬅️ ${cleanedArCore}` : cleanedArCore;
        changed = true;
      }
      const cleanedTr = cleanCatalogTextValue(next.nameTr, next.sku, 'nameTr');
      if (next.nameTr && cleanedTr !== next.nameTr) {
        next.nameTr = cleanedTr;
        changed = true;
      }

      // 2. Generate missing SKU
      if (!next.sku.trim()) {
        next.sku = `AUTO-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
        changed = true;
      }

      // 3. Auto-align category from subCatName
      const inferred = inferCategoryIdFromSubCat(next.subCatName);
      if (inferred && inferred !== next._catId) {
        next._catId = inferred;
        next._umbrellaId = getUmbrellaForCat(inferred);
        changed = true;
      }

      if (changed) {
        fixedCount++;
        next._dirty = true;
        return next;
      }
      return row;
    });

    setRows(nextRows);

    if (fixedCount > 0) {
      showToast(
        lang === 'ar'
          ? pausedAutoSave
            ? `🪄 تم تصحيح ${fixedCount} صف في الجدول للمعاينة (أُوقف الحفظ اللحظي مؤقتاً — اضغط «حفظ» للنشر)`
            : `🪄 تم تصحيح ${fixedCount} صف في الجدول للمعاينة — اضغط «حفظ» لنشر التعديلات`
          : `🪄 ${fixedCount} satır önizleme olarak düzeltildi!`,
        'success'
      );
    } else {
      showToast(
        lang === 'ar'
          ? 'ℹ️ المشاكل المتبقية (مثل الأسعار أو الأقسام الجديدة) تحتاج قرارك اليدوي'
          : 'ℹ️ Kalan öğeler manuel kontrol gerektirir',
        'info'
      );
    }
  };

  // Smart Advisor 1-Click Auto-Add & Sync Missing Categories Directly into Store Tree
  const handleAutoSyncSheetMissingCategories = async () => {
    if (missingTreeSections.length === 0 || isSyncingSheetTreeWithAI) return;
    setIsSyncingSheetTreeWithAI(true);
    setSheetOpProgress({
      status: 'running',
      title: lang === 'ar'
        ? `جاري إضافة وتحديث ${missingTreeSections.length} قسم عبر المستشار الذكي...`
        : `${missingTreeSections.length} eksik kategori Akıllı Danışman ile güncelleniyor...`,
      detail: lang === 'ar' ? 'يتم تحديث شجرة المتجر وحفظها في قاعدة البيانات' : 'Mağaza kategori ağacı güncelleniyor',
    });
    try {
      const sampleProductsBySection = new Map<string, string[]>();
      for (const r of rows) {
        if (r._kind === 'category_header' || r._deleted || !r.subCatName) continue;
        const { sectionName } = splitEffectiveCategoryPath(r.subCatName);
        const key = normalizeCategoryAliasKey(sectionName);
        if (!key) continue;
        const list = sampleProductsBySection.get(key) || [];
        const cleanTitle = (r.nameAr || r.nameTr || '').replace(/^⬅️?\s*/g, '').trim();
        if (cleanTitle && list.length < 5 && !list.includes(cleanTitle)) {
          list.push(cleanTitle);
          sampleProductsBySection.set(key, list);
        }
      }

      const result = await runCategoryTreeAutoSyncAdvisor({
        missingSections: missingTreeSections,
        sampleProductsBySection,
      });

      pushUndoSnapshot(rows);
      let reassignedCount = 0;
      setRows((prev) =>
        prev.map((row) => {
          if (row._kind === 'category_header' || row._deleted || !row.subCatName) return row;
          const { sectionName } = splitEffectiveCategoryPath(row.subCatName);
          const key = normalizeCategoryAliasKey(sectionName);
          const targetCatId =
            result.sectionToCatIdMap.get(key) ||
            result.sectionToCatIdMap.get(sectionName) ||
            inferCategoryIdFromSubCat(row.subCatName);
          if (targetCatId && targetCatId !== row._catId) {
            reassignedCount++;
            return {
              ...row,
              _catId: targetCatId,
              _umbrellaId: getUmbrellaForCat(targetCatId),
              _dirty: true,
            };
          }
          return row;
        })
      );

      setCategoriesTick((t) => t + 1);
      setSheetOpProgress({
        status: 'success',
        title: lang === 'ar'
          ? `تم تحديث شجرة المتجر بنجاح ✓ (جديد: ${result.createdCount} • محدّث: ${result.renamedCount} • مربوط: ${result.mappedCount})`
          : `Kategori ağacı güncellendi ✓ (${result.createdCount} yeni, ${result.renamedCount} güncellenen)`,
        detail: result.summaryAr,
        current: result.decisions.length,
        total: result.decisions.length || 1,
        percent: 100,
      });
      showToast(
        lang === 'ar'
          ? `✨ تم تحديث شجرة المتجر تلقائياً: إضافة ${result.createdCount} قسم جديد، تحديث ${result.renamedCount}، وربط ${result.mappedCount} (توجيه ${reassignedCount} صنف)!`
          : `✨ Kategori ağacı güncellendi: ${result.createdCount} yeni, ${result.renamedCount} güncellenen, ${result.mappedCount} eşleştirilen!`,
        'success'
      );
    } catch (err: any) {
      const errMsg =
        err?.message ||
        (lang === 'ar'
          ? 'تعذر تحديث شجرة الأقسام عبر المستشار الذكي حالياً.'
          : 'Akıllı danışman kategori ağacını güncelleyemedi.');
      setSheetOpProgress({
        status: 'error',
        title: lang === 'ar' ? 'تعذر تحديث شجرة الأقسام' : 'Kategori ağacı güncellenemedi',
        detail: errMsg,
      });
      showToast(`⚠️ ${errMsg}`, 'error');
    } finally {
      setIsSyncingSheetTreeWithAI(false);
    }
  };

  // Jump directly to a cell from the Error Checker / Reviewer with DOM expansion + bright spotlight + center arrival toast
  const jumpToIssue = (issue: SheetAuditIssue) => {
    // Ensure column is visible
    let targetColIdx = visibleColumns.findIndex((c) => c.colIndex === issue.colIndex);
    if (targetColIdx === -1) {
      setColGroup('all');
      targetColIdx = SHEET_COLUMNS.findIndex((c) => c.colIndex === issue.colIndex);
    }
    // Reset filters so row is visible
    setActiveUmbrella('all');
    setActiveFolderCatId('all');
    setLocalSearch('');

    const allNonDel = rows.filter((r) => !r._deleted);
    const rIdx = allNonDel.findIndex((r) => r._uid === issue.uid);

    // Guarantee the row is rendered in DOM even if far down the sheet
    if (rIdx !== -1) {
      setRenderedRowLimit((prev) => Math.max(prev, rIdx + 40));
    }

    // Highlight the arrived row brightly for 4.5s so user immediately spots it
    setHighlightedJumpRowUid(issue.uid);
    if (jumpHighlightTimerRef.current) window.clearTimeout(jumpHighlightTimerRef.current);
    jumpHighlightTimerRef.current = window.setTimeout(() => {
      setHighlightedJumpRowUid((cur) => (cur === issue.uid ? null : cur));
    }, 4500);

    setTimeout(() => {
      if (rIdx !== -1 && targetColIdx !== -1) {
        setActiveCell({ r: rIdx, c: targetColIdx });
        setSelectionEnd({ r: rIdx, c: targetColIdx });
      }
      const el = document.getElementById(`excel-row-${issue.uid}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 110);

    showToast(
      lang === 'ar'
        ? `📍 تم الوصول إلى الصف المطلوب: ${issue.sku ? `[${issue.sku}] ` : ''}${issue.rowLabel} (الصف المضيء باللون الأصفر أمامك)`
        : `📍 Satıra gidildi: ${issue.sku || ''} ${issue.rowLabel}`,
      'info'
    );
  };

  // Find & Replace across visible rows
  const handleReplaceAll = () => {
    if (!findQuery) return;
    let replacements = 0;
    const visUidSet = new Set(visibleRows.filter((r) => r._kind !== 'category_header').map((r) => r._uid));
    pushUndoSnapshot(rows);
    const nextRows = rows.map((row) => {
      if (!visUidSet.has(row._uid)) return row;
      let rowChanged = false;
      const next = { ...row };
      for (const col of visibleColumns) {
        const val = String(next[col.key] ?? '');
        if (val.includes(findQuery)) {
          (next as any)[col.key] = val.split(findQuery).join(replaceQuery);
          replacements++;
          rowChanged = true;
        }
      }
      return rowChanged ? { ...next, _dirty: true } : row;
    });
    setRows(nextRows);
    showToast(
      lang === 'ar'
        ? replacements > 0
          ? `🔄 تم استبدال ${replacements} موضع في الجدول`
          : 'لم يتم العثور على النص المطلوب'
        : `${replacements} değişiklik yapıldı`,
      replacements > 0 ? 'success' : 'info'
    );
  };

  // Save changes to Firestore
  const handleSaveSheetToDatabase = useCallback(
    async (silent = false) => {
      if (isSaving || dirtyRowsCount === 0) return;
      setIsSaving(true);
      try {
        const existingById = new Map<string, Product>(products.map((p) => [p.id, p]));
        const activeDataRows = rows.filter((r) => r._kind !== 'category_header' && !r._deleted);

        const nextProductsMap = new Map<string, Product>();
        const productBySku = new Map<string, Product>();
        const productByNormalizedSku = new Map<string, Product>();
        const origProdIdToSavedId = new Map<string, string>();
        const dirtyProductIds = new Set<string>();
        const dirtyCatIds = new Set<number>();
        for (const r of activeDataRows) {
          if (r._dirty || r._isNew) {
            dirtyCatIds.add(Number(r._catId) || 2);
          }
        }

        const normalizeSkuKey = (s: string) => s.trim().toUpperCase().replace(/[\s_-]+/g, '');
        const allocateUniqueProdId = (preferredId: string, fallbackPrefix: string): string => {
          const base = (preferredId || fallbackPrefix).replace(/#/g, 'HASH-').replace(/[\/\s]+/g, '-').trim() || fallbackPrefix;
          let candidate = base;
          let suffix = 2;
          while (nextProductsMap.has(candidate)) {
            candidate = `${base}-${suffix++}`;
          }
          return candidate;
        };

        let sortCursor = 1;
        for (const r of activeDataRows) {
          if (r._kind === 'variant' || r.productTypeLabel === 'متغير') continue;
          const prevProd = existingById.get(r._productId);
          const inferredCat = inferCategoryIdFromSubCat(r.subCatName);
          const resolvedCatId = inferredCat || r._catId || prevProd?.catId || 2;
          const cleanSku = (r.sku || r._productId || `SKU-${sortCursor}`).trim();
          const preferredId =
            prevProd?.id && !nextProductsMap.has(prevProd.id) ? prevProd.id : cleanSku;
          const prodId = allocateUniqueProdId(preferredId, `PROD-${sortCursor}`);

          const nextProd: Product = {
            ...(prevProd || ({} as Product)),
            id: prodId,
            sku: cleanSku,
            parentSku: r.parentSku.trim() || undefined,
            productType: r.productTypeLabel === 'أب' ? 'parent' : 'single',
            catId: resolvedCatId,
            extraCatIds: (() => {
              const extras = getProductExtraCategoryIds({
                catId: resolvedCatId,
                subCatName: r.subCatName.trim() || prevProd?.subCatName,
              });
              return extras.length > 0 ? extras : undefined;
            })(),
            subCatName: r.subCatName.trim() || prevProd?.subCatName,
            sortOrder: sortCursor++,
            nameAr: stripBidiMarks(r.nameAr.trim()),
            nameTr: stripBidiMarks(r.nameTr.trim() || r.nameAr.trim()),
            nameEn: stripBidiMarks((r._pendingNameEn ?? prevProd?.nameEn) || '') || undefined,
            ebat: stripBidiMarks(r.ebat.trim()) || undefined,
            unitNote: stripBidiMarks(r.unitNote.trim()) || undefined,
            material: r.material.trim() || undefined,
            pricingMode: prevProd?.pricingMode || 'unit',
            price: strToOptionalNum(r.price) ?? 0,
            costPriceTRY: strToOptionalNum(r.costPriceTRY),
            costPriceUSD: strToOptionalNum(r.costPriceUSD),
            supplierTurmatsanCostTRY: strToOptionalNum(r.supplierTurmatsanCostTRY),
            supplierSentezCostTRY: strToOptionalNum(r.supplierSentezCostTRY),
            supplierToramanCostTRY: strToOptionalNum(r.supplierToramanCostTRY),
            supplierVinilturkCostTRY: strToOptionalNum(r.supplierVinilturkCostTRY),
            supplierVinilturkCostUSD: strToOptionalNum(r.supplierVinilturkCostUSD),
            supplierTeknobaskiCostTRY: strToOptionalNum(r.supplierTeknobaskiCostTRY),
            supplierTeknobaskiCostUSD: strToOptionalNum(r.supplierTeknobaskiCostUSD),
            supplierPrestijCostTRY: strToOptionalNum(r.supplierPrestijCostTRY),
            supplierPrestijCostUSD: strToOptionalNum(r.supplierPrestijCostUSD),
            supplierRifCostTRY: strToOptionalNum(r.supplierRifCostTRY),
            supplierRifCostUSD: strToOptionalNum(r.supplierRifCostUSD),
            prepTime: r.prepTime.trim() || undefined,
            productionDuration: r.prepTime.trim() || prevProd?.productionDuration,
            weightKg: r.weightKg.trim() || undefined,
            descAr: stripBidiMarks(r.descAr.trim()),
            descTr: stripBidiMarks((r._pendingDescTr ?? prevProd?.descTr) || ''),
            descEn: stripBidiMarks((r._pendingDescEn ?? prevProd?.descEn) || '') || undefined,
            seoTitle: r.seoTitle.trim() || undefined,
            keywords: r.keywords
              ? r.keywords.split(',').map((k) => k.trim()).filter(Boolean)
              : prevProd?.keywords || [],
            seoMetaDesc: r.seoMetaDesc.trim() || undefined,
            image: r.image.trim(),
            supplier: r.supplier.trim() || undefined,
            supplierCode: r.supplierCode.trim() || undefined,
            supplierUrl: sanitizeExternalSupplierUrl(r.supplierUrl) || undefined,
            internalNotes: r.internalNotes.trim() || undefined,
            printType: r.printType.trim() || undefined,
            expandedDescAr: stripBidiMarks(r.expandedDescAr.trim()) || undefined,
            expandedDescTr: stripBidiMarks((r._pendingExpandedDescTr ?? prevProd?.expandedDescTr) || '') || undefined,
            expandedDescEn: stripBidiMarks((r._pendingExpandedDescEn ?? prevProd?.expandedDescEn) || '') || undefined,
            specifications: r.specifications.trim() || undefined,
            fileInstructions: r.fileInstructions.trim() || undefined,
            shippingInfo: r.shippingInfo.trim() || undefined,
            devNotes: r.devNotes.trim() || undefined,
            marketingBadges: stripBidiMarks(r.marketingBadges.trim()) || undefined,
            fieldInstallMode: (() => {
              const parsed = parseFieldInstallModeValue(r.fieldInstallMode);
              return parsed === 'enabled' || parsed === 'disabled' ? parsed : undefined;
            })(),
            stock: prevProd?.stock ?? 100,
            variants: [],
          };
          nextProductsMap.set(prodId, nextProd);
          if (r._productId && !origProdIdToSavedId.has(r._productId)) {
            origProdIdToSavedId.set(r._productId, prodId);
          }
          if (cleanSku) {
            const up = cleanSku.toUpperCase();
            if (!productBySku.has(up)) productBySku.set(up, nextProd);
            const norm = normalizeSkuKey(cleanSku);
            if (norm && !productByNormalizedSku.has(norm)) productByNormalizedSku.set(norm, nextProd);
          }
          if (r._dirty || r._isNew) {
            dirtyProductIds.add(prodId);
            dirtyCatIds.add(Number(resolvedCatId));
          }
        }

        for (const r of activeDataRows) {
          if (r._kind !== 'variant' && r.productTypeLabel !== 'متغير') continue;
          const parentKey = (r.parentSku || '').trim().toUpperCase();
          const normParentKey = parentKey ? normalizeSkuKey(parentKey) : '';
          const mappedParentId = origProdIdToSavedId.get(r._productId);
          const parent =
            (mappedParentId ? nextProductsMap.get(mappedParentId) : undefined) ||
            nextProductsMap.get(r._productId) ||
            (parentKey ? productBySku.get(parentKey) : undefined) ||
            (normParentKey ? productByNormalizedSku.get(normParentKey) : undefined);

          const prevParent = existingById.get(parent?.id || r._productId);
          const prevVar = prevParent?.variants?.find((v) => v.id === r._variantId || v.sku === r.sku);
          const cleanVarNameAr = r.nameAr.replace(/^⬅️?\s*/g, '').trim();

          const varObj: Variant = {
            ...(prevVar || ({} as Variant)),
            id: r._variantId || r.sku || `var-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            sku: r.sku.trim() || r._variantId,
            nameAr: cleanVarNameAr,
            nameTr: r.nameTr.trim() || cleanVarNameAr,
            nameEn: r._pendingNameEn ?? prevVar?.nameEn,
            ebat: r.ebat.trim() || undefined,
            unitNote: r.unitNote.trim() || undefined,
            material: r.material.trim() || undefined,
            price: strToOptionalNum(r.price) ?? 0,
            costPriceTRY: strToOptionalNum(r.costPriceTRY),
            costPriceUSD: strToOptionalNum(r.costPriceUSD),
            supplierTurmatsanCostTRY: strToOptionalNum(r.supplierTurmatsanCostTRY),
            supplierSentezCostTRY: strToOptionalNum(r.supplierSentezCostTRY),
            supplierToramanCostTRY: strToOptionalNum(r.supplierToramanCostTRY),
            supplierVinilturkCostTRY: strToOptionalNum(r.supplierVinilturkCostTRY),
            supplierVinilturkCostUSD: strToOptionalNum(r.supplierVinilturkCostUSD),
            supplierTeknobaskiCostTRY: strToOptionalNum(r.supplierTeknobaskiCostTRY),
            supplierTeknobaskiCostUSD: strToOptionalNum(r.supplierTeknobaskiCostUSD),
            supplierPrestijCostTRY: strToOptionalNum(r.supplierPrestijCostTRY),
            supplierPrestijCostUSD: strToOptionalNum(r.supplierPrestijCostUSD),
            supplierRifCostTRY: strToOptionalNum(r.supplierRifCostTRY),
            supplierRifCostUSD: strToOptionalNum(r.supplierRifCostUSD),
            prepTime: r.prepTime.trim() || undefined,
            productionDuration: r.prepTime.trim() || prevVar?.productionDuration,
            weightKg: r.weightKg.trim() || undefined,
            descAr: r.descAr.trim() || undefined,
            seoTitle: r.seoTitle.trim() || undefined,
            seoMetaDesc: r.seoMetaDesc.trim() || undefined,
            image: r.image.trim() || undefined,
            supplier: r.supplier.trim() || undefined,
            supplierCode: r.supplierCode.trim() || undefined,
            supplierUrl: sanitizeExternalSupplierUrl(r.supplierUrl) || undefined,
            internalNotes: r.internalNotes.trim() || undefined,
            printType: r.printType.trim() || undefined,
            expandedDescAr: r.expandedDescAr.trim() || undefined,
            specifications: r.specifications.trim() || undefined,
            fileInstructions: r.fileInstructions.trim() || undefined,
            shippingInfo: r.shippingInfo.trim() || undefined,
            devNotes: r.devNotes.trim() || undefined,
            stock: prevVar?.stock ?? 100,
          };

          if (parent) {
            if (!varObj.image && parent.image && !isPlaceholderImage(parent.image) && isQuantityOnlyVariant(varObj, parent)) {
              varObj.image = parent.image;
            }
            if (!parent.variants) parent.variants = [];
            parent.variants.push(varObj);
            parent.productType = 'parent';
            if ((parent.price || 0) <= 0 && (varObj.price || 0) > 0) {
              parent.price = varObj.price;
            }
            if (r._dirty || r._isNew) {
              dirtyProductIds.add(parent.id);
              dirtyCatIds.add(Number(parent.catId));
            }
          } else {
            // Never silently drop an orphan variant — preserve it as a standalone product
            const inferredCat = inferCategoryIdFromSubCat(r.subCatName);
            const resolvedCatId = inferredCat || r._catId || 2;
            const cleanSku = (r.sku || r._variantId || `VAR-${sortCursor}`).trim();
            const orphanId = allocateUniqueProdId(cleanSku, `VAR-${sortCursor}`);
            const orphanProd: Product = {
              id: orphanId,
              sku: cleanSku,
              parentSku: r.parentSku.trim() || undefined,
              productType: 'single',
              catId: resolvedCatId,
              subCatName: r.subCatName.trim() || undefined,
              sortOrder: sortCursor++,
              nameAr: cleanVarNameAr || cleanSku,
              nameTr: r.nameTr.trim() || cleanVarNameAr || cleanSku,
              ebat: r.ebat.trim() || undefined,
              unitNote: r.unitNote.trim() || undefined,
              material: r.material.trim() || undefined,
              pricingMode: 'unit',
              price: strToOptionalNum(r.price) ?? 0,
              costPriceTRY: strToOptionalNum(r.costPriceTRY),
              costPriceUSD: strToOptionalNum(r.costPriceUSD),
              supplierTurmatsanCostTRY: strToOptionalNum(r.supplierTurmatsanCostTRY),
              supplierSentezCostTRY: strToOptionalNum(r.supplierSentezCostTRY),
              supplierToramanCostTRY: strToOptionalNum(r.supplierToramanCostTRY),
              supplierVinilturkCostTRY: strToOptionalNum(r.supplierVinilturkCostTRY),
              supplierVinilturkCostUSD: strToOptionalNum(r.supplierVinilturkCostUSD),
              supplierTeknobaskiCostTRY: strToOptionalNum(r.supplierTeknobaskiCostTRY),
              supplierTeknobaskiCostUSD: strToOptionalNum(r.supplierTeknobaskiCostUSD),
              supplierPrestijCostTRY: strToOptionalNum(r.supplierPrestijCostTRY),
              supplierPrestijCostUSD: strToOptionalNum(r.supplierPrestijCostUSD),
              supplierRifCostTRY: strToOptionalNum(r.supplierRifCostTRY),
              supplierRifCostUSD: strToOptionalNum(r.supplierRifCostUSD),
              prepTime: r.prepTime.trim() || undefined,
              productionDuration: r.prepTime.trim() || undefined,
              weightKg: r.weightKg.trim() || undefined,
              descAr: r.descAr.trim(),
              descTr: '',
              seoTitle: r.seoTitle.trim() || undefined,
              keywords: r.keywords
                ? r.keywords.split(',').map((k) => k.trim()).filter(Boolean)
                : [],
              seoMetaDesc: r.seoMetaDesc.trim() || undefined,
              image: r.image.trim(),
              supplier: r.supplier.trim() || undefined,
              supplierCode: r.supplierCode.trim() || undefined,
              supplierUrl: sanitizeExternalSupplierUrl(r.supplierUrl) || undefined,
              internalNotes: r.internalNotes.trim() || undefined,
              printType: r.printType.trim() || undefined,
              expandedDescAr: r.expandedDescAr.trim() || undefined,
              specifications: r.specifications.trim() || undefined,
              fileInstructions: r.fileInstructions.trim() || undefined,
              shippingInfo: r.shippingInfo.trim() || undefined,
              devNotes: r.devNotes.trim() || undefined,
              marketingBadges: r.marketingBadges.trim() || undefined,
              fieldInstallMode: (() => {
                const parsed = parseFieldInstallModeValue(r.fieldInstallMode);
                return parsed === 'enabled' || parsed === 'disabled' ? parsed : undefined;
              })(),
              stock: 100,
              variants: [],
            };
            nextProductsMap.set(orphanId, orphanProd);
            dirtyProductIds.add(orphanId);
            dirtyCatIds.add(Number(resolvedCatId));
          }
        }

        for (const r of rows) {
          if (r._dirty || r._isNew) {
            if (r._productId) {
              dirtyProductIds.add(origProdIdToSavedId.get(r._productId) || r._productId);
            }
            if (r.parentSku) {
              const p = productBySku.get(r.parentSku.trim().toUpperCase());
              if (p) dirtyProductIds.add(p.id);
            }
            const cleanSku = (r.sku || '').trim();
            const bySku = cleanSku ? productBySku.get(cleanSku.toUpperCase()) : undefined;
            if (bySku) dirtyProductIds.add(bySku.id);
          }
        }

        const toSaveBatch: Product[] = [];
        for (const prod of nextProductsMap.values()) {
          const prevProd = existingById.get(prod.id);
          const sortOrderShiftedInDirtyCat = Boolean(
            prevProd &&
            dirtyCatIds.has(Number(prod.catId)) &&
            prevProd.sortOrder !== prod.sortOrder
          );
          if (dirtyProductIds.has(prod.id) || !prevProd || sortOrderShiftedInDirtyCat) {
            toSaveBatch.push(prod);
          }
        }

        if (toSaveBatch.length > 0) {
          if (!silent || toSaveBatch.length >= 5) {
            setSheetOpProgress({
              status: 'running',
              title: lang === 'ar'
                ? `جاري حفظ ${toSaveBatch.length} منتج في قاعدة البيانات...`
                : `${toSaveBatch.length} ürün veritabanına kaydediliyor...`,
              detail: lang === 'ar' ? 'جاري إرسال التعديلات والأسعار بشكل متتابع' : 'Değişiklikler ve fiyatlar gönderiliyor',
              current: 0,
              total: toSaveBatch.length,
              percent: 10,
            });
          }
          await saveProductsBatchToFirestore(toSaveBatch, (info) => {
            if (!silent || toSaveBatch.length >= 5) {
              setSheetOpProgress({
                status: 'running',
                title: lang === 'ar'
                  ? `جاري الحفظ (${info.current} من ${info.total} منتج)...`
                  : `Kaydediliyor (${info.current}/${info.total} ürün)...`,
                detail: lang === 'ar'
                  ? `الدفعة ${info.batchIndex} من ${info.totalBatches} • ${info.stage === 'financials' ? 'حفظ التكاليف والمطابع' : 'حفظ بيانات المنتجات'}`
                  : `Grup ${info.batchIndex}/${info.totalBatches}`,
                current: info.current,
                total: info.total,
                percent: info.percent,
              });
            }
          });
        }
        for (const delId of deletedProductIds) {
          if (!nextProductsMap.has(delId)) {
            await deleteProductFromFirestore(delId);
          }
        }

        const finalProducts = Array.from(nextProductsMap.values());
        PRODUCTS_DB.length = 0;
        PRODUCTS_DB.push(...finalProducts);
        setProducts(finalProducts);
        try {
          localStorage.setItem('alaa_cached_products', JSON.stringify(finalProducts));
          localStorage.setItem('alaa_last_sync_timestamp', String(Date.now()));
        } catch {}
        void pushCatalogSnapshotToServer(finalProducts);

        setDeletedProductIds([]);
        setRows(buildFlatSheetRows(finalProducts));
        setLastSavedAt(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));

        if (!silent || toSaveBatch.length >= 5) {
          setSheetOpProgress({
            status: 'success',
            title: lang === 'ar'
              ? `تم حفظ ${toSaveBatch.length} منتج${deletedProductIds.length > 0 ? ` وحذف ${deletedProductIds.length}` : ''} في قاعدة البيانات بنجاح ✓`
              : `${toSaveBatch.length} ürün veritabanına kaydedildi ✓`,
            detail: lang === 'ar' ? 'تمت المزامنة الفورية مع واجهة المتجر' : 'Mağaza ile anında senkronize edildi',
            current: toSaveBatch.length,
            total: Math.max(1, toSaveBatch.length),
            percent: 100,
          });
          triggerActionPopup({
            id: Date.now(),
            category: 'save',
            title: lang === 'ar' ? 'تم الحفظ بنجاح' : 'Kaydedildi',
            message: lang === 'ar'
              ? `تم حفظ ${toSaveBatch.length} منتج${deletedProductIds.length > 0 ? ` وحذف ${deletedProductIds.length}` : ''} ومزامنتها مع المتجر.`
              : `${toSaveBatch.length} ürün kaydedildi ve senkronize edildi.`,
            autoDismissMs: 2400,
          });
        }

        if (!silent) {
          showToast(
            lang === 'ar'
              ? `✅ تم حفظ التعديلات (${toSaveBatch.length} منتج) في قاعدة البيانات بنجاح!`
              : `✅ Değişiklikler (${toSaveBatch.length} ürün) kaydedildi!`,
            'success'
          );
        }
      } catch (err: any) {
        setSheetOpProgress({
          status: 'error',
          title: lang === 'ar' ? 'تعذر حفظ التعديلات في قاعدة البيانات' : 'Değişiklikler kaydedilemedi',
          detail: err?.message || '',
        });
        triggerActionPopup({
          id: Date.now(),
          category: 'error',
          title: lang === 'ar' ? 'تعذر الحفظ' : 'Kaydedilemedi',
          message: err?.message || (lang === 'ar' ? 'حدث خطأ أثناء الحفظ.' : 'Kayıt hatası.'),
          autoDismissMs: 3200,
        });
        showToast(
          lang === 'ar'
            ? `⚠️ تعذر حفظ التعديلات: ${err?.message || 'خطأ غير معروف'}`
            : `⚠️ Kaydedilemedi: ${err?.message || 'Hata'}`,
          'error'
        );
      } finally {
        setIsSaving(false);
      }
    },
    [isSaving, dirtyRowsCount, products, rows, deletedProductIds, setProducts, showToast, lang]
  );

  // Live Auto-Save debounce (1.3s after finishing any edit)
  useEffect(() => {
    if (!autoSaveEnabled || dirtyRowsCount === 0 || editingCell || isSaving) return;
    if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = window.setTimeout(() => {
      handleSaveSheetToDatabase(true);
    }, 1300);
    return () => {
      if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    };
  }, [autoSaveEnabled, dirtyRowsCount, editingCell, isSaving, handleSaveSheetToDatabase]);

  const handleDiscardEdits = () => {
    setRows(buildFlatSheetRows(products));
    setDeletedProductIds([]);
    setUndoStack([]);
    setRedoStack([]);
    setEditingCell(null);
    showToast(lang === 'ar' ? '↩️ تم التراجع عن التعديلات' : '↩️ Geri alındı', 'info');
  };

  const handleResetSizes = () => {
    setColWidths({});
    setRowHeights({});
    setZoomPercent(100);
    try {
      localStorage.removeItem(COL_WIDTHS_STORAGE_KEY);
    } catch {}
    showToast(lang === 'ar' ? '↔️ تم إعادة ضبط مقاسات الأعمدة والصفوف' : '↔️ Boyutlar sıfırlandı', 'info');
  };

  const handleExportFullXlsx = () => {
    const blob = generateProductsXlsxBlob(products);
    const filename = `Alaa_Reklam_Products_${new Date().toISOString().slice(0, 10)}.xlsx`;
    downloadFile(blob, filename);
    showToast(lang === 'ar' ? '📥 تم تصدير ملف إكسل الكامل (.xlsx)' : '📥 Excel (.xlsx) indirildi', 'success');
  };

  const handleCopyAllTsv = async () => {
    try {
      const tsv = generateProductsTsv(products);
      await navigator.clipboard.writeText(tsv);
      showToast(lang === 'ar' ? `📋 تم نسخ الجدول كاملاً (${SHEET_COLUMNS.length} عمود)` : '📋 Tüm tablo kopyalandı', 'success');
    } catch {
      showToast(lang === 'ar' ? '⚠️ تعذر النسخ' : '⚠️ Kopyalanamadı', 'error');
    }
  };

  // Compact catalog summary passed to Smart Invoice OCR Modal (computed ONLY when OCR modal is open)
  const ocrCatalogSummary = useMemo<OcrCatalogRowSummary[]>(() => {
    if (!showOcrModal) return [];
    return rows
      .filter((r) => !r._deleted && r._kind !== 'category_header')
      .map((r) => ({
        uid: r._uid,
        sku: r.sku,
        parentSku: r.parentSku,
        productTypeLabel: r.productTypeLabel,
        subCatName: r.subCatName,
        nameAr: r.nameAr,
        nameTr: r.nameTr,
        ebat: r.ebat,
        unitNote: r.unitNote,
        material: r.material,
        price: r.price,
        costPriceTRY: r.costPriceTRY,
        costPriceUSD: r.costPriceUSD,
        costsByColumn: {
          costPriceTRY: r.costPriceTRY,
          costPriceUSD: r.costPriceUSD,
          supplierTurmatsanCostTRY: r.supplierTurmatsanCostTRY,
          supplierSentezCostTRY: r.supplierSentezCostTRY,
          supplierToramanCostTRY: r.supplierToramanCostTRY,
          supplierVinilturkCostTRY: r.supplierVinilturkCostTRY,
          supplierVinilturkCostUSD: r.supplierVinilturkCostUSD,
          supplierTeknobaskiCostTRY: r.supplierTeknobaskiCostTRY,
          supplierTeknobaskiCostUSD: r.supplierTeknobaskiCostUSD,
          supplierPrestijCostTRY: r.supplierPrestijCostTRY,
          supplierPrestijCostUSD: r.supplierPrestijCostUSD,
          supplierRifCostTRY: r.supplierRifCostTRY,
          supplierRifCostUSD: r.supplierRifCostUSD,
        },
      }));
  }, [rows, showOcrModal]);

  // Apply OCR price updates and new items directly into the Excel rows (with Undo & Auto-Save)
  const handlePublishOcr = useCallback(
    (payload: OcrPublishPayload) => {
      pushUndoSnapshot(rows);

      const updatesByUid = new Map(payload.updates.map((u) => [u.uid, u]));
      let updatedCount = 0;

      const nextRows: SheetRowData[] = rows.map((row) => {
        const upd = updatesByUid.get(row._uid);
        if (!upd) return row;
        updatedCount++;
        const patched: SheetRowData = { ...row, _dirty: true };
        const priceStr = String(upd.newPrice);
        (patched as any)[upd.targetColumnKey] = priceStr;

        // Update effective lowest cost if enabled and empty or lower (never modifies customer sale price!)
        if (payload.updateEffectiveCostIfLower && upd.newPrice > 0) {
          if (upd.currency === 'USD') {
            const cur = strToOptionalNum(patched.costPriceUSD);
            if (!cur || cur <= 0 || upd.newPrice < cur) {
              patched.costPriceUSD = priceStr;
            }
          } else {
            const cur = strToOptionalNum(patched.costPriceTRY);
            if (!cur || cur <= 0 || upd.newPrice < cur) {
              patched.costPriceTRY = priceStr;
            }
          }
        }

        if (!patched.supplier.trim()) {
          patched.supplier = payload.printHouseName;
        }

        // Fill missing specs/material/ebat/nameTr when in fill_gaps mode
        if (upd.fillGapsOnly) {
          if (upd.material && !patched.material.trim()) patched.material = upd.material;
          if (upd.ebat && !patched.ebat.trim()) patched.ebat = upd.ebat;
          if (upd.nameTr && !patched.nameTr.trim()) patched.nameTr = upd.nameTr;
        }
        return patched;
      });

      const createdRows: SheetRowData[] = payload.newItems.map((item, idx) => {
        const catText = item.suggestedSubCat || payload.defaultCategory || 'مطبوعات تجارية';
        const resolvedCatId = inferCategoryIdFromSubCat(catText) || 1;
        const resolvedUmb = getUmbrellaForCat(resolvedCatId);
        const skuClean =
          item.sku.trim() ||
          `OCR-${Date.now().toString().slice(-5)}-${idx + 1}`;

        const finalNameAr =
          payload.specsPlacement === 'name_only' && item.material
            ? `${item.nameAr} (${item.material})`
            : item.nameAr;

        const baseRow: SheetRowData = {
          _uid: `prod-ocr-${Date.now()}-${idx}`,
          _kind: 'product',
          _catId: resolvedCatId,
          _umbrellaId: resolvedUmb,
          _productId: skuClean,
          _dirty: true,
          _isNew: true,
          subCatName: catText,
          nameAr: finalNameAr,
          nameTr: item.nameTr || item.nameAr,
          sku: skuClean,
          parentSku: '',
          productTypeLabel: 'منتج',
          ebat: item.ebat || '',
          unitNote: item.quantity || '1 Adet',
          material: payload.specsPlacement === 'name_only' ? '' : item.material || '',
          price: '0',
          costPriceTRY: item.currency === 'TRY' ? String(item.price) : '',
          costPriceUSD: item.currency === 'USD' ? String(item.price) : '',
          supplierTurmatsanCostTRY: '',
          supplierSentezCostTRY: '',
          supplierToramanCostTRY: '',
          supplierVinilturkCostTRY: '',
          supplierVinilturkCostUSD: '',
          supplierTeknobaskiCostTRY: '',
          supplierTeknobaskiCostUSD: '',
          supplierPrestijCostTRY: '',
          supplierPrestijCostUSD: '',
          supplierRifCostTRY: '',
          supplierRifCostUSD: '',
          prepTime: '2-3 أيام عمل',
          weightKg: '',
          descAr: '',
          seoTitle: '',
          keywords: '',
          seoMetaDesc: '',
          image: '',
          supplier: payload.printHouseName,
          supplierCode: '',
          supplierUrl: '',
          internalNotes: item.notes || `مضاف عبر قارئ فواتير ${payload.printHouseName}`,
          printType: '',
          expandedDescAr: '',
          specifications: '',
          fileInstructions: '',
          shippingInfo: '',
          devNotes: '',
          marketingBadges: '',
          fieldInstallMode: 'auto',
        };
        (baseRow as any)[item.targetColumnKey] = String(item.price);
        return baseRow;
      });

      if (createdRows.length > 0) {
        if (payload.placement === 'smart_section') {
          for (const cr of createdRows) {
            let insertAt = -1;
            for (let i = nextRows.length - 1; i >= 0; i--) {
              if (!nextRows[i]._deleted && nextRows[i]._catId === cr._catId) {
                insertAt = i + 1;
                break;
              }
            }
            if (insertAt >= 0) {
              nextRows.splice(insertAt, 0, cr);
            } else {
              nextRows.push(cr);
            }
          }
        } else {
          nextRows.push(...createdRows);
        }
      }

      setRows(nextRows);
      if (updatedCount > 0) {
        setColGroup('pricing');
      }

      showToast(
        lang === 'ar'
          ? `✅ تم تطبيق نتائج ${payload.printHouseName}: تحديث ${updatedCount} سعر وإضافة ${createdRows.length} منتج جديد في الجدول!`
          : `✅ ${updatedCount} fiyat güncellendi, ${createdRows.length} yeni ürün eklendi!`,
        'success'
      );
    },
    [rows, pushUndoSnapshot, showToast, lang]
  );

  // Insert rows produced by Smart Product Engineer into Excel sheet
  const handleInsertEngineeredRows = useCallback(
    (engRows: EngineeredRowPayload[], placement: 'smart_section' | 'end_of_sheet') => {
      if (!engRows || engRows.length === 0) return;
      pushUndoSnapshot(rows);

      const nextRows = [...rows];
      const created: SheetRowData[] = engRows.map((er, idx) => {
        const resolvedCatId = inferCategoryIdFromSubCat(er.subCatName || '') || 1;
        const resolvedUmb = getUmbrellaForCat(resolvedCatId);
        const skuClean = (er.sku || `ENG-${Date.now().toString().slice(-5)}-${idx + 1}`).trim();
        const isVariant = er.productTypeLabel === 'متغير';
        return {
          _uid: `${isVariant ? 'var' : 'prod'}-eng-${Date.now()}-${idx}`,
          _kind: isVariant ? 'variant' : 'product',
          _catId: resolvedCatId,
          _umbrellaId: resolvedUmb,
          _productId: isVariant ? (er.parentSku || skuClean) : skuClean,
          _variantId: isVariant ? skuClean : undefined,
          _dirty: true,
          _isNew: true,
          subCatName: er.subCatName || '',
          nameAr: isVariant && !er.nameAr.startsWith('⬅️') ? `⬅️ ${er.nameAr}` : er.nameAr,
          nameTr: er.nameTr || er.nameAr,
          sku: skuClean,
          parentSku: er.parentSku || '',
          productTypeLabel: er.productTypeLabel || 'منتج',
          ebat: er.ebat || '',
          unitNote: er.unitNote || '1 Adet',
          material: er.material || '',
          price: String(er.price ?? 0),
          costPriceTRY: er.costPriceTRY ? String(er.costPriceTRY) : '',
          costPriceUSD: er.costPriceUSD ? String(er.costPriceUSD) : '',
          supplierTurmatsanCostTRY: '',
          supplierSentezCostTRY: '',
          supplierToramanCostTRY: '',
          supplierVinilturkCostTRY: '',
          supplierVinilturkCostUSD: '',
          supplierTeknobaskiCostTRY: '',
          supplierTeknobaskiCostUSD: '',
          supplierPrestijCostTRY: '',
          supplierPrestijCostUSD: '',
          supplierRifCostTRY: '',
          supplierRifCostUSD: '',
          prepTime: er.prepTime || '2-3 أيام عمل',
          weightKg: er.weightKg || '',
          descAr: er.descAr || '',
          seoTitle: er.seoTitle || '',
          keywords: er.keywords || '',
          seoMetaDesc: er.seoMetaDesc || '',
          image: '',
          supplier: er.supplier || '',
          supplierCode: '',
          supplierUrl: '',
          internalNotes: '',
          printType: er.printType || '',
          expandedDescAr: '',
          specifications: er.specifications || '',
          fileInstructions: er.fileInstructions || '',
          shippingInfo: er.shippingInfo || '',
          devNotes: '',
          marketingBadges: er.marketingBadges || '',
          fieldInstallMode: isVariant ? '' : 'auto',
        };
      });

      if (placement === 'smart_section') {
        for (const cr of created) {
          let insertAt = -1;
          if (cr.parentSku) {
            const pKey = cr.parentSku.trim().toUpperCase();
            for (let i = nextRows.length - 1; i >= 0; i--) {
              if (
                !nextRows[i]._deleted &&
                (nextRows[i].sku.trim().toUpperCase() === pKey ||
                  nextRows[i].parentSku.trim().toUpperCase() === pKey)
              ) {
                insertAt = i + 1;
                break;
              }
            }
          }
          if (insertAt < 0) {
            for (let i = nextRows.length - 1; i >= 0; i--) {
              if (!nextRows[i]._deleted && nextRows[i]._catId === cr._catId) {
                insertAt = i + 1;
                break;
              }
            }
          }
          if (insertAt >= 0) nextRows.splice(insertAt, 0, cr);
          else nextRows.push(cr);
        }
      } else {
        nextRows.push(...created);
      }

      setRows(nextRows);
      showToast(
        lang === 'ar'
          ? `🏗️ تم إدراج ${created.length} صف مهندس بنجاح في الإكسل!`
          : `🏗️ ${created.length} satır eklendi!`,
        'success'
      );
    },
    [rows, pushUndoSnapshot, showToast, lang]
  );

  // Compute sticky offsets when Freeze First Columns is active
  const stickyOffsets = useMemo(() => {
    if (!freezeFirstCols) return {};
    const offsets: Record<number, number> = {};
    let acc = 44; // Row # column width
    visibleColumns.slice(0, 2).forEach((col, idx) => {
      offsets[idx] = acc;
      acc += getColWidth(col);
    });
    return offsets;
  }, [freezeFirstCols, visibleColumns, getColWidth]);

  const activeRowObj = activeCell ? visibleRows[activeCell.r] : null;
  const activeColObj = activeCell ? visibleColumns[activeCell.c] : null;
  const activeCellRefLabel = activeCell && activeColObj ? `${activeColObj.letter}${activeCell.r + 2}` : '—';
  const activeCellValue =
    activeRowObj && activeColObj && activeRowObj._kind !== 'category_header'
      ? String(activeRowObj[activeColObj.key] ?? '')
      : '';

  const errorIssuesCount = auditIssues.filter((i) => i.severity === 'error').length;
  const autoFixableCount = auditIssues.filter((i) => i.autoFixable).length;

  return (
    <div
      ref={sheetRootRef}
      className={`bg-white border border-slate-200 flex flex-col overflow-hidden ${
        isFullScreen ? 'fixed inset-0 z-[9999] rounded-none border-0' : 'rounded-2xl shadow-xs'
      }`}
    >
      {/* ROW 1: Primary Excel Toolbar */}
      <div className="bg-slate-50 border-b border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        {/* Left: Folders Toggle + Column Groups + Edit Tools */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Category Folders Tree Toggle */}
          <button
            type="button"
            onClick={() => setShowFoldersSidebar((v) => !v)}
            className={`h-8 px-2.5 rounded-lg border text-[11px] font-black flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
              showFoldersSidebar
                ? 'bg-slate-900 text-white border-slate-900'
                : unassignedUids.size > 0
                ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
            title={lang === 'ar' ? 'فتح شجرة مجلدات الأقسام وكشف غير المصنف' : 'Kategori Klasörleri'}
          >
            <i className="fas fa-folder-tree text-[11px]"></i>
            <span>{lang === 'ar' ? 'المجلدات' : 'Klasörler'}</span>
            {unassignedUids.size > 0 && (
              <span className="font-mono text-[10px] px-1.5 py-0.2 rounded-md bg-amber-500 text-white font-black">
                {unassignedUids.size}
              </span>
            )}
          </button>

          {/* Tree & Curated Folders Guide / Rename / Add Button */}
          <button
            type="button"
            onClick={() => setShowTreeFolderGuideModal(true)}
            className="h-8 px-2.5 rounded-lg border bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-300 text-[11px] font-black flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap shadow-2xs"
            title={lang === 'ar' ? 'دليل أسماء الشجرة والمجلدات الفرعية — تعديل الأسماء وإضافة أقسام جديدة ونسخ المسارات' : 'Kategori Ağacı & Klasör Rehberi'}
          >
            <i className="fas fa-sitemap text-emerald-700 text-[11px]"></i>
            <span>{lang === 'ar' ? 'دليل وتعديل الشجرة' : 'Ağaç Rehberi'}</span>
          </button>

          {/* Print Houses Registry Button */}
          <button
            type="button"
            onClick={() => setShowPrintHousesModal(true)}
            className="h-8 px-2.5 rounded-lg border bg-white hover:bg-blue-50 text-slate-800 hover:text-blue-700 border-slate-200 hover:border-blue-300 text-[11px] font-black flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
            title={lang === 'ar' ? 'إدارة المطابع ومواقعها وربط أعمدة التكلفة' : 'Matbaalar ve Maliyet Kaynakları'}
          >
            <i className="fas fa-industry text-blue-600 text-[11px]"></i>
            <span>{lang === 'ar' ? 'المطابع' : 'Matbaalar'}</span>
            <span className="font-mono text-[10px] px-1.5 rounded bg-slate-100 text-slate-600 font-black">
              {printHouses.length}
            </span>
          </button>

          {/* Smart Invoice OCR & Price Comparison Button */}
          <button
            type="button"
            onClick={() => {
              setOcrInitialHouseId(undefined);
              setShowOcrModal(true);
            }}
            className="h-8 px-2.5 rounded-lg border bg-blue-600 hover:bg-blue-700 text-white border-blue-600 text-[11px] font-black flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap shadow-2xs"
            title={lang === 'ar' ? 'قراءة أسعار الفواتير من الصور ومقارنتها بالتكلفة' : 'Görsellerden Fiyat Oku (OCR)'}
          >
            <i className="fas fa-camera text-[11px]"></i>
            <span>{lang === 'ar' ? 'مطابقة الصور (OCR)' : 'Fiyat OCR'}</span>
          </button>

          {/* Smart AI Promotional Badges Advisor Button */}
          <button
            type="button"
            onClick={() => setShowBadgesAdvisorModal(true)}
            className="h-8 px-2.5 rounded-lg border bg-gradient-to-l from-orange-600 to-amber-500 hover:from-orange-500 hover:to-amber-400 text-white border-orange-500 text-[11px] font-black flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap shadow-2xs"
            title={lang === 'ar' ? 'تشغيل المستشار الذكي لاقتراح وتوزيع الشارات الترويجية على منتجاتك' : 'AI Promosyon Rozeti Danışmanı'}
          >
            <i className="fas fa-wand-magic-sparkles text-[11px] text-amber-100"></i>
            <span>{lang === 'ar' ? 'مستشار الشارات' : 'AI Rozetler'}</span>
          </button>

          {/* Interactive AI Catalog Prompt Consultant & Fixer Button */}
          <button
            type="button"
            onClick={() => setShowCatalogPromptStudio(true)}
            className="h-8 px-2.5 rounded-lg border bg-slate-900 hover:bg-slate-800 text-white border-slate-900 text-[11px] font-black flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap shadow-2xs"
            title={lang === 'ar' ? 'محادثة مباشرة للتشاور حول أي منتج وتعديله أو إضافة منتجات بالبرومبت' : 'AI Katalog Danışmanı'}
          >
            <i className="fas fa-comments text-[11px] text-amber-400"></i>
            <span>{lang === 'ar' ? 'مصلّح بالبرومبت' : 'AI Katalog'}</span>
          </button>

          {/* Column Group Presets */}
          <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5">
            {(
              [
                { id: 'core', ar: 'الأساسية + الجملة والمورد', tr: 'Temel + Toptan' },
                { id: 'pricing', ar: 'أسعار الجملة والمطابع (7)', tr: 'Toptan & Matbaa' },
                { id: 'content', ar: 'الوصف والـ SEO', tr: 'SEO' },
                { id: 'all', ar: `الكل (${SHEET_COLUMNS.length})`, tr: `Tümü (${SHEET_COLUMNS.length})` },
              ] as const
            ).map((grp) => (
              <button
                key={grp.id}
                type="button"
                onClick={() => {
                  setColGroup(grp.id);
                  setActiveCell(null);
                  setSelectionEnd(null);
                  setEditingCell(null);
                }}
                className={`px-2 py-1 rounded-md text-[11px] font-bold transition whitespace-nowrap cursor-pointer ${
                  colGroup === grp.id
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {lang === 'ar' ? grp.ar : grp.tr}
              </button>
            ))}
          </div>

          <div className="h-5 w-px bg-slate-200 hidden sm:block" />

          {/* Undo / Redo / Copy / Cut / Find&Replace */}
          <div className="flex items-center gap-1">
            <button type="button" onClick={handleUndo} disabled={undoStack.length === 0} title="Ctrl+Z" className="w-7 h-8 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-35 border border-slate-200 text-slate-700 flex items-center justify-center text-[11px] cursor-pointer">
              <i className="fas fa-undo"></i>
            </button>
            <button type="button" onClick={handleRedo} disabled={redoStack.length === 0} title="Ctrl+Y" className="w-7 h-8 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-35 border border-slate-200 text-slate-700 flex items-center justify-center text-[11px] cursor-pointer">
              <i className="fas fa-redo"></i>
            </button>
            <button type="button" onClick={() => copySelectedRange(false)} disabled={!activeCell} title="Ctrl+C" className="w-7 h-8 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-35 border border-slate-200 text-slate-700 flex items-center justify-center text-[11px] cursor-pointer">
              <i className="fas fa-copy"></i>
            </button>
            <button type="button" onClick={() => copySelectedRange(true)} disabled={!activeCell} title="Ctrl+X" className="w-7 h-8 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-35 border border-slate-200 text-slate-700 flex items-center justify-center text-[11px] cursor-pointer">
              <i className="fas fa-scissors"></i>
            </button>
            <button
              type="button"
              onClick={() => setShowFindReplace((v) => !v)}
              title={lang === 'ar' ? 'بحث واستبدال (Ctrl+H)' : 'Bul ve Değiştir (Ctrl+H)'}
              className={`w-7 h-8 rounded-lg border flex items-center justify-center text-[11px] cursor-pointer transition ${
                showFindReplace ? 'bg-blue-600 text-white border-blue-600' : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700'
              }`}
            >
              <i className="fas fa-magnifying-glass-plus"></i>
            </button>
          </div>

          <div className="h-5 w-px bg-slate-200 hidden sm:block" />

          {/* Row Actions: Add / Variant / Up / Down / Duplicate / Delete */}
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => handleAddRow('product')} className="h-8 px-2 rounded-lg bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-emerald-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap">
              <i className="fas fa-plus text-[10px]"></i>
              <span>{lang === 'ar' ? 'منتج' : 'Ürün'}</span>
            </button>
            <button type="button" onClick={() => handleAddRow('variant')} className="h-8 px-2 rounded-lg bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 text-indigo-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap">
              <i className="fas fa-code-branch text-[10px]"></i>
              <span>{lang === 'ar' ? 'متغير' : 'Varyant'}</span>
            </button>
            <button type="button" onClick={() => handleMoveActiveRow(-1)} disabled={!activeCell || activeRowObj?._kind === 'category_header'} title={lang === 'ar' ? 'تحريك الصف للأعلى' : 'Yukarı Taşı'} className="w-7 h-8 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-35 border border-slate-200 text-slate-700 flex items-center justify-center text-[11px] cursor-pointer">
              <i className="fas fa-arrow-up"></i>
            </button>
            <button type="button" onClick={() => handleMoveActiveRow(1)} disabled={!activeCell || activeRowObj?._kind === 'category_header'} title={lang === 'ar' ? 'تحريك الصف للأسفل' : 'Aşağı Taşı'} className="w-7 h-8 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-35 border border-slate-200 text-slate-700 flex items-center justify-center text-[11px] cursor-pointer">
              <i className="fas fa-arrow-down"></i>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!activeCell) return;
                const vr = visibleRows[activeCell.r];
                if (!vr || vr._kind === 'category_header') return;
                setSubCatPickerTarget({
                  r: activeCell.r,
                  c: 0,
                  uid: vr._uid,
                  catId: vr._catId,
                  subCatName: vr.subCatName || '',
                  rowLabel: vr.nameAr.replace(/^⬅️?\s*/g, '').trim() || vr.sku || 'منتج',
                });
              }}
              disabled={!activeCell || activeRowObj?._kind === 'category_header'}
              title={lang === 'ar' ? 'نقل المنتج المحدد إلى قسم أو مجلد آخر في المتجر' : 'Seçili ürünü başka kategoriye taşı'}
              className="h-8 px-2 rounded-lg bg-amber-50 hover:bg-amber-100 disabled:opacity-35 border border-amber-300 text-amber-800 text-[11px] font-black flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <i className="fas fa-folder-tree text-[10px]"></i>
              <span>{lang === 'ar' ? 'نقل لقسم' : 'Taşı'}</span>
            </button>
            <button type="button" onClick={handleDuplicateActiveRow} disabled={!activeCell || activeRowObj?._kind === 'category_header'} title={lang === 'ar' ? 'تكرار الصف' : 'Çoğalt'} className="w-7 h-8 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-35 border border-slate-200 text-slate-700 flex items-center justify-center text-[11px] cursor-pointer">
              <i className="fas fa-clone"></i>
            </button>
            <button type="button" onClick={handleDeleteActiveRow} disabled={!activeCell || activeRowObj?._kind === 'category_header'} title={lang === 'ar' ? 'حذف الصف' : 'Sil'} className="w-7 h-8 rounded-lg bg-white hover:bg-rose-50 disabled:opacity-35 border border-slate-200 hover:border-rose-300 text-rose-600 flex items-center justify-center text-[11px] cursor-pointer">
              <i className="fas fa-trash-alt"></i>
            </button>
          </div>
        </div>

        {/* Right: Error Checker + Zoom/Wrap/Freeze + Auto-Save + Save + F11 */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Before/After Catalog Fix Reviewer Button */}
          <button
            type="button"
            onClick={() => {
              setFixReviewerInitialTab('guided');
              setShowFixReviewerModal(true);
            }}
            title={
              lang === 'ar'
                ? 'شاهد كل ما رصدناه في الكتالوج خطوة بخطوة مع قبل / بعد والسبب وخيارات الموافقة والرفض وسجل القرارات'
                : 'Önce / Sonra Katalog İnceleyici'
            }
            className="h-8 px-2.5 rounded-lg border bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600 text-[11px] font-black flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap shadow-2xs"
          >
            <i className="fas fa-columns text-[11px]"></i>
            <span>{lang === 'ar' ? 'مراجعة قبل / بعد' : 'Önce / Sonra'}</span>
            {catalogAuditSummary.spacingItems.length + catalogAuditSummary.pendingVariantCount > 0 && (
              <span className="font-mono text-[10px] px-1.5 py-0.2 rounded-md bg-white/20 text-white font-black">
                {catalogAuditSummary.spacingItems.length + catalogAuditSummary.pendingVariantCount}
              </span>
            )}
          </button>

          {/* Advisor Error Checker Toggle */}
          <button
            type="button"
            onClick={() => setShowErrorPanel((v) => !v)}
            className={`h-8 px-2.5 rounded-lg border text-[11px] font-black flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
              showErrorPanel
                ? 'bg-amber-600 text-white border-amber-600'
                : auditIssues.length === 0
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                : errorIssuesCount > 0
                ? 'bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100'
                : 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
            }`}
          >
            <i className={`fas ${auditIssues.length === 0 ? 'fa-check-circle' : 'fa-stethoscope'} text-[11px]`}></i>
            <span>
              {auditIssues.length === 0
                ? lang === 'ar' ? 'سليم ✓' : 'Temiz ✓'
                : lang === 'ar' ? `مصحح الأخطاء (${auditIssues.length})` : `Denetim (${auditIssues.length})`}
            </span>
          </button>

          {/* Supplier Filter (Find items without supplier/link) */}
          <select
            value={supplierFilter}
            onChange={(e) => {
              setSupplierFilter(e.target.value as any);
              setActiveCell(null);
              setSelectionEnd(null);
            }}
            title={lang === 'ar' ? 'تصفية المنتجات بدون مورد أو رابط مورد لإضافتها ومقارنة أسعارها' : 'Tedarikçisiz ürünleri filtrele'}
            className={`h-8 px-2 rounded-lg border text-[11px] font-black cursor-pointer focus:outline-hidden ${
              supplierFilter === 'no_supplier'
                ? 'bg-rose-50 border-rose-300 text-rose-800'
                : supplierFilter === 'has_supplier'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-white border-slate-200 text-slate-700'
            }`}
          >
            <option value="all">{lang === 'ar' ? '🏢 كل الموردين' : '🏢 Tüm Tedarikçiler'}</option>
            <option value="no_supplier">
              {lang === 'ar' ? `🚨 بدون مورد (${noSupplierRowsCount})` : `🚨 Tedarikçisiz (${noSupplierRowsCount})`}
            </option>
            <option value="has_supplier">{lang === 'ar' ? '✅ لها مورد' : '✅ Tedarikçisi Var'}</option>
          </select>

          {/* Zoom + Wrap + Freeze + Reset Size */}
          <select
            value={zoomPercent}
            onChange={(e) => setZoomPercent(Number(e.target.value))}
            title={lang === 'ar' ? 'تكبير وتصغير الجدول' : 'Yakınlaştır'}
            className="h-8 px-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-mono font-bold text-slate-700 cursor-pointer focus:outline-hidden"
          >
            <option value={80}>80%</option>
            <option value={90}>90%</option>
            <option value={100}>100%</option>
            <option value={115}>115%</option>
            <option value={130}>130%</option>
          </select>

          <button
            type="button"
            onClick={() => setWrapText((v) => !v)}
            title={lang === 'ar' ? 'لف النص داخل الخلايا' : 'Metni Kaydır'}
            className={`w-7 h-8 rounded-lg border flex items-center justify-center text-[11px] cursor-pointer transition ${
              wrapText ? 'bg-blue-600 text-white border-blue-600' : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-600'
            }`}
          >
            <i className="fas fa-align-justify"></i>
          </button>

          <button
            type="button"
            onClick={() => setFreezeFirstCols((v) => !v)}
            title={lang === 'ar' ? 'تثبيت أول عمودين أثناء التمرير الأفقي' : 'İlk 2 Sütunu Dondur'}
            className={`w-7 h-8 rounded-lg border flex items-center justify-center text-[11px] cursor-pointer transition ${
              freezeFirstCols ? 'bg-blue-600 text-white border-blue-600' : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-600'
            }`}
          >
            <i className="fas fa-thumbtack"></i>
          </button>

          <button
            type="button"
            onClick={handleResetSizes}
            title={lang === 'ar' ? 'إعادة ضبط عرض الأعمدة وارتفاع الصفوف' : 'Boyutları Sıfırla'}
            className="w-7 h-8 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 flex items-center justify-center text-[11px] cursor-pointer"
          >
            <i className="fas fa-arrows-left-right-to-line"></i>
          </button>

          <button type="button" onClick={handleCopyAllTsv} title={lang === 'ar' ? 'نسخ الجدول كاملاً' : 'TSV Kopyala'} className="w-7 h-8 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center text-[11px] cursor-pointer">
            <i className="fas fa-table text-emerald-600"></i>
          </button>
          <button type="button" onClick={handleExportFullXlsx} title={lang === 'ar' ? 'تصدير .xlsx' : 'Excel İndir'} className="w-7 h-8 rounded-lg bg-white hover:bg-emerald-50 border border-slate-200 text-emerald-700 flex items-center justify-center text-[12px] cursor-pointer">
            <i className="fas fa-file-excel"></i>
          </button>

          {/* Auto-Save Live Toggle */}
          <label
            title={
              lang === 'ar'
                ? 'الحفظ اللحظي يرسل المنتجات المعدّلة فقط بعد 1.3 ثانية من التوقف عن الكتابة لتقليل استهلاك حصة Firestore. عند إعادة الترتيب أو تعديل عشرات الصفوف دفعة واحدة يُنصح بإيقافه مؤقتاً ثم الضغط على حفظ يدوياً.'
                : 'Otomatik kayıt: düzenlemeyi durdurduktan 1.3 sn sonra yalnızca değişen ürünleri kaydeder.'
            }
            className="h-8 px-2 rounded-lg bg-white border border-slate-200 flex items-center gap-1.5 text-[11px] font-bold text-slate-700 cursor-pointer select-none whitespace-nowrap"
          >
            <input
              type="checkbox"
              checked={autoSaveEnabled}
              onChange={(e) => setAutoSaveEnabled(e.target.checked)}
              className="accent-emerald-600 w-3.5 h-3.5 cursor-pointer"
            />
            <span>{lang === 'ar' ? 'حفظ لحظي' : 'Oto Kayıt'}</span>
            <i className="fas fa-circle-info text-[10px] text-slate-400"></i>
          </label>

          {/* Manual Save / Sync Status */}
          {dirtyRowsCount > 0 && !autoSaveEnabled && (
            <button type="button" onClick={handleDiscardEdits} disabled={isSaving} className="h-8 px-2 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-[11px] font-bold cursor-pointer">
              {lang === 'ar' ? 'إلغاء' : 'İptal'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowPreSaveConfirmModal(true)}
            disabled={isSaving || dirtyRowsCount === 0}
            className={`h-8 px-3 rounded-lg text-[11px] font-black flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer ${
              dirtyRowsCount > 0
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs'
                : 'bg-slate-200 text-slate-500 cursor-not-allowed'
            }`}
          >
            <i className={`fas ${isSaving ? 'fa-spinner fa-spin' : 'fa-save'} text-[11px]`}></i>
            <span>
              {isSaving
                ? lang === 'ar' ? 'مزامنة...' : 'Kaydediliyor...'
                : dirtyRowsCount > 0
                ? lang === 'ar' ? `حفظ (${dirtyRowsCount})` : `Kaydet (${dirtyRowsCount})`
                : lastSavedAt
                ? `${lang === 'ar' ? 'محدّث' : 'Güncel'} ${lastSavedAt}`
                : lang === 'ar' ? 'محفوظ ✓' : 'Güncel ✓'}
            </span>
          </button>

          {/* F11 Full Screen Button */}
          <button
            type="button"
            onClick={toggleFullScreen}
            title={lang === 'ar' ? 'ملء الشاشة الكامل (F11)' : 'Tam Ekran (F11)'}
            className={`h-8 px-2.5 rounded-lg text-[11px] font-black flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
              isFullScreen
                ? 'bg-slate-900 hover:bg-slate-800 text-white'
                : 'bg-blue-600 hover:bg-blue-700 text-white shadow-2xs'
            }`}
          >
            <i className={`fas ${isFullScreen ? 'fa-compress' : 'fa-expand'} text-[11px]`}></i>
            <span>{isFullScreen ? (lang === 'ar' ? 'إغلاق ملء الشاشة' : 'Çıkış') : 'F11'}</span>
          </button>
        </div>
      </div>

      {/* Initial Excel Loading & Supplier Hydration Progress Bar with Counter */}
      {initialLoadProgress && (
        <div className="bg-emerald-50/70 border-b border-emerald-200 px-3 py-2">
          <OperationProgressBar
            state={initialLoadProgress}
            lang={lang}
            compact
            onDismiss={() => setInitialLoadProgress(null)}
          />
        </div>
      )}

      {/* Live Batch Save / AI Progress Strip + Centered Non-Blocking Overlay While Running */}
      {sheetOpProgress && (
        <div className="bg-slate-50 border-b border-slate-200 px-3 py-2">
          <OperationProgressBar
            state={sheetOpProgress}
            lang={lang}
            compact
            onDismiss={() => setSheetOpProgress(null)}
          />
        </div>
      )}
      {sheetOpProgress?.status === 'running' && (
        <div
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
          className="fixed inset-0 z-[1000045] pointer-events-none flex items-center justify-center p-4"
          role="status"
          aria-live="polite"
        >
          <div className="bg-white/98 backdrop-blur-sm border border-slate-200 rounded-2xl shadow-[0_20px_50px_-12px_rgba(15,23,42,0.28)] p-5 w-full max-w-md space-y-2 animate-toast-center">
            <OperationProgressBar
              state={sheetOpProgress}
              lang={lang}
            />
          </div>
        </div>
      )}

      {/* ROW 2: Formula Bar (fx) + Live Search (LTR like standard Excel) */}
      <div dir="ltr" className="bg-white border-b border-slate-200 px-3 py-1.5 flex items-center gap-2 text-xs">
        <div className="min-w-[54px] h-7 px-2 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center font-mono font-black text-slate-700 text-[11px] shrink-0">
          {activeCellRefLabel}
        </div>
        <div className="text-slate-400 font-serif italic font-bold px-1 select-none shrink-0">fx</div>
        <input
          dir="auto"
          type="text"
          disabled={!activeRowObj || !activeColObj || activeRowObj._kind === 'category_header'}
          value={editingCell ? editDraft : activeCellValue}
          onChange={(e) => {
            const val = e.target.value;
            if (editingCell) setEditDraft(val);
            else if (activeRowObj && activeColObj && activeRowObj._kind !== 'category_header') {
              applyCellUpdate(activeRowObj._uid, activeColObj.key, val);
            }
          }}
          placeholder={
            lang === 'ar'
              ? 'اسحب حدود الأعمدة (||) لتكبير وتصغير الخلايا • انقر مرتين للتعديل • Ctrl+C / Ctrl+V للنسخ واللصق • F11 لملء الشاشة'
              : 'Sütun kenarlarını (||) sürükleyerek boyutlandırın • Ctrl+C / Ctrl+V • F11 Tam Ekran'
          }
          className="flex-1 h-7 px-2.5 bg-slate-50/70 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-md text-xs font-medium text-slate-800 focus:outline-hidden disabled:opacity-50"
        />
        <div className="relative shrink-0">
          <i className="fas fa-search absolute start-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-[10px] pointer-events-none"></i>
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder={lang === 'ar' ? 'بحث سريع...' : 'Hızlı ara...'}
            className="h-7 w-36 sm:w-44 ps-7 pe-2 bg-slate-50 border border-slate-200 rounded-md text-[11px] font-semibold text-slate-800 focus:outline-hidden focus:bg-white focus:border-emerald-500"
          />
        </div>
      </div>

      {/* Optional Find & Replace Strip (Ctrl+H) */}
      {showFindReplace && (
        <div className="bg-blue-50/80 border-b border-blue-200 px-3 py-2 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-black text-blue-900 text-[11px]">
            <i className="fas fa-exchange-alt ms-1"></i>
            {lang === 'ar' ? 'بحث واستبدال:' : 'Bul & Değiştir:'}
          </span>
          <input
            type="text"
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            placeholder={lang === 'ar' ? 'ابحث عن...' : 'Aranan...'}
            className="h-7 px-2.5 w-44 bg-white border border-blue-200 rounded-md text-xs font-medium"
          />
          <input
            type="text"
            value={replaceQuery}
            onChange={(e) => setReplaceQuery(e.target.value)}
            placeholder={lang === 'ar' ? 'استبدال بـ...' : 'Yeni değer...'}
            className="h-7 px-2.5 w-44 bg-white border border-blue-200 rounded-md text-xs font-medium"
          />
          <button
            type="button"
            onClick={handleReplaceAll}
            disabled={!findQuery}
            className="h-7 px-3 rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-[11px] font-black cursor-pointer"
          >
            {lang === 'ar' ? 'استبدال الكل في الجدول المعروض' : 'Tümünü Değiştir'}
          </button>
          <button type="button" onClick={() => setShowFindReplace(false)} className="mr-auto text-slate-500 hover:text-slate-800 text-xs px-1.5 cursor-pointer">
            <i className="fas fa-times"></i>
          </button>
        </div>
      )}

      {/* Optional Advisor Error Checker & Before/After Preview Panel */}
      {showErrorPanel && (
        <div className="bg-amber-50/85 border-b border-amber-200 px-3.5 py-3 space-y-2.5 text-start">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-black text-amber-950">
              <i className="fas fa-stethoscope text-amber-600"></i>
              <span>
                {lang === 'ar'
                  ? `فاحص ومصحح الأخطاء الذكي: ${auditIssues.length} ملاحظة تم رصدها في جدولك (مع عرض قبل / بعد للموافقة)`
                  : `Akıllı Denetçi: ${auditIssues.length} bulgu`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setFixReviewerInitialTab('spacing');
                  setShowFixReviewerModal(true);
                }}
                className="h-7 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <i className="fas fa-columns text-[10px]"></i>
                <span>
                  {lang === 'ar'
                    ? `عرض التقرير الكامل قبل / بعد (المتغيرات ${catalogAuditSummary.pendingVariantCount} + الترجمة + النواقص)`
                    : `Tam Önce / Sonra Raporu (${catalogAuditSummary.pendingVariantCount})`}
                </span>
              </button>
              {missingTreeSections.length > 0 && (
                <button
                  type="button"
                  onClick={handleAutoSyncSheetMissingCategories}
                  disabled={isSyncingSheetTreeWithAI}
                  className="h-7 px-3 rounded-lg bg-gradient-to-l from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 disabled:opacity-60 text-white text-[11px] font-black flex items-center gap-1.5 cursor-pointer shadow-2xs"
                >
                  <i className={`fas ${isSyncingSheetTreeWithAI ? 'fa-spinner fa-spin' : 'fa-sitemap'} text-[10px]`}></i>
                  <span>
                    {isSyncingSheetTreeWithAI
                      ? (lang === 'ar' ? 'جاري تحديث الشجرة تلقائياً...' : 'Ağaç Güncelleniyor...')
                      : (lang === 'ar'
                          ? `المستشار الذكي: إضافة وتحديث الأقسام الناقصة (${missingTreeSections.length})`
                          : `Akıllı Danışman: Eksik Kategorileri Ekle (${missingTreeSections.length})`)}
                  </span>
                </button>
              )}
              {autoFixableCount > 0 && (
                <button
                  type="button"
                  onClick={handleAutoFixSafeIssues}
                  className="h-7 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center gap-1.5 cursor-pointer shadow-2xs"
                >
                  <i className="fas fa-check-double text-[10px]"></i>
                  <span>
                    {lang === 'ar'
                      ? `موافقة وتطبيق الكل في الجدول (${autoFixableCount})`
                      : `Tümünü Tabloya Uygula (${autoFixableCount})`}
                  </span>
                </button>
              )}
              <button type="button" onClick={() => setShowErrorPanel(false)} className="text-slate-500 hover:text-slate-800 text-xs px-1.5 cursor-pointer">
                <i className="fas fa-times"></i>
              </button>
            </div>
          </div>

          {auditIssues.length === 0 ? (
            <div className="text-xs font-bold text-emerald-700 py-1">
              {lang === 'ar'
                ? '✅ جدول المنتجات سليم 100% — لا توجد مسافات زائدة أو أسعار صفرية غير مقصودة أو أكواد ناقصة.'
                : '✅ Tüm veriler eksiksiz ve hatasız!'}
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto custom-scrollbar grid grid-cols-1 lg:grid-cols-2 gap-2">
              {auditIssues.slice(0, 60).map((issue) => (
                <div
                  key={issue.id}
                  className={`rounded-xl border p-2.5 text-[11px] space-y-2 transition ${
                    issue.isFreeTrial
                      ? 'bg-cyan-50/70 border-cyan-200 text-cyan-950'
                      : issue.severity === 'error'
                      ? 'bg-white border-rose-200 text-rose-950'
                      : 'bg-white border-amber-200 text-amber-950'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-[10px] font-black px-1.5 py-0.5 rounded bg-slate-900 text-white shrink-0">
                          {issue.sku}
                        </span>
                        <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 shrink-0">
                          {lang === 'ar' ? `عمود ${getExcelColLetter(issue.colIndex)}` : getExcelColLetter(issue.colIndex)}
                        </span>
                        {issue.isFreeTrial && (
                          <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-cyan-600 text-white">
                            {lang === 'ar' ? 'تجربة مجانية مقصودة ✓' : 'Ücretsiz Deneme ✓'}
                          </span>
                        )}
                      </div>
                      <div className="font-black text-slate-900 mt-1 truncate" title={issue.rowLabel}>
                        {issue.rowLabel}
                      </div>
                      <div className={`text-[11px] font-bold mt-0.5 ${issue.isFreeTrial ? 'text-cyan-800' : 'text-rose-700'}`}>
                        <i className={`fas ${issue.isFreeTrial ? 'fa-circle-info' : 'fa-circle-exclamation'} ms-1`}></i>
                        {lang === 'ar' ? (issue.detailReasonAr || issue.messageAr) : (issue.detailReasonTr || issue.messageTr)}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => jumpToIssue(issue)}
                        className="h-7 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black cursor-pointer"
                      >
                        {lang === 'ar' ? 'فتح الصف' : 'Git'}
                      </button>
                      {issue.autoFixable && (
                        <button
                          type="button"
                          onClick={() => handleApplySingleAuditIssue(issue)}
                          className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black cursor-pointer"
                        >
                          <i className="fas fa-check ms-1"></i>
                          {lang === 'ar' ? 'موافقة وتطبيق' : 'Onayla'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Exact Before / After Comparison Box when available */}
                  {issue.beforeValue !== undefined && issue.afterValue !== undefined && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 border-t border-slate-100">
                      <div className="rounded-lg bg-rose-50/80 border border-rose-200 px-2 py-1.5">
                        <div className="text-[9px] font-black text-rose-700 mb-0.5">
                          {lang === 'ar' ? 'قبل (الخطأ الحالي):' : 'Önce:'}
                        </div>
                        <div className="text-[11px] font-bold text-slate-900 break-words leading-snug">
                          {renderHighlightedDiffBefore(issue.beforeValue, String(issue.fieldKey))}
                        </div>
                      </div>
                      <div className="rounded-lg bg-emerald-50/80 border border-emerald-200 px-2 py-1.5">
                        <div className="text-[9px] font-black text-emerald-700 mb-0.5">
                          {lang === 'ar' ? 'بعد (التصحيح المقترح):' : 'Sonra:'}
                        </div>
                        <div className="text-[11px] font-bold text-emerald-950 break-words leading-snug">
                          {issue.afterValue}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Content Area: Optional Folders Sidebar + Spreadsheet Grid */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Category Tree Folders Sidebar (Shows Uncategorized / Misclassified + All 7 Umbrellas) */}
        {showFoldersSidebar && (
          <aside className="w-64 shrink-0 border-e border-slate-200 bg-slate-50/90 overflow-y-auto custom-scrollbar p-2.5 space-y-2 text-start">
            <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-200">
              <span className="text-[11px] font-black text-slate-800">
                {lang === 'ar' ? 'مجلدات شجرة الأقسام' : 'Kategori Klasörleri'}
              </span>
              <button type="button" onClick={() => setShowFoldersSidebar(false)} className="text-slate-400 hover:text-slate-700 text-xs cursor-pointer">
                <i className="fas fa-times"></i>
              </button>
            </div>

            <button
              type="button"
              onClick={() => { setActiveUmbrella('all'); setActiveFolderCatId('all'); }}
              className={`w-full px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-between cursor-pointer transition ${
                activeUmbrella === 'all' && activeFolderCatId === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200/80'
              }`}
            >
              <span>📋 {lang === 'ar' ? 'كل الأصناف' : 'Tüm Ürünler'}</span>
              <span className="font-mono text-[10px]">{totalEditableRows}</span>
            </button>

            <button
              type="button"
              onClick={() => { setActiveUmbrella('unassigned'); setActiveFolderCatId('unassigned'); }}
              className={`w-full px-2.5 py-1.5 rounded-lg text-[11px] font-black flex items-center justify-between cursor-pointer transition ${
                activeUmbrella === 'unassigned'
                  ? 'bg-amber-600 text-white'
                  : unassignedUids.size > 0
                  ? 'bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              }`}
            >
              <span className="truncate">
                {unassignedUids.size > 0
                  ? (lang === 'ar' ? '⚠️ غير مصنف / يحتاج تنظيم' : '⚠️ Düzenleme Gerekli')
                  : (lang === 'ar' ? '✓ لا توجد أصناف بدون فئة' : '✓ Tümü Sınıflandırıldı')}
              </span>
              <span className="font-mono text-[10px]">{unassignedUids.size}</span>
            </button>

            <div className="space-y-2 pt-1">
              {OFFICIAL_UMBRELLAS.map((umb) => (
                <div key={umb.id} className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => { setActiveUmbrella(umb.umbrellaId); setActiveFolderCatId('all'); }}
                    className={`w-full px-2 py-1 rounded-md text-[11px] font-black flex items-center justify-between cursor-pointer text-start ${
                      activeUmbrella === umb.umbrellaId && activeFolderCatId === 'all'
                        ? 'bg-blue-100 text-blue-900'
                        : 'text-slate-700 hover:bg-slate-200/60'
                    }`}
                  >
                    <span className="truncate">📁 {lang === 'ar' ? umb.shortNameAr : umb.shortNameTr}</span>
                    <span className="font-mono text-[10px] text-slate-500">{umbrellaCounts[umb.umbrellaId] || 0}</span>
                  </button>
                  <div className="ps-3 space-y-0.5">
                    {CATEGORIES.filter((c) => umb.catIds.includes(c.id)).map((cat) => {
                      const cnt = categoryRowCounts.get(cat.id) || 0;
                      if (cnt === 0 && cat.id !== 45) return null;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => { setActiveUmbrella(umb.umbrellaId); setActiveFolderCatId(cat.id); }}
                          className={`w-full px-2 py-1 rounded-md text-[10.5px] font-semibold flex items-center justify-between cursor-pointer text-start ${
                            activeFolderCatId === cat.id
                              ? 'bg-emerald-600 text-white font-bold'
                              : 'text-slate-600 hover:bg-white'
                          }`}
                        >
                          <span className="truncate">{lang === 'ar' ? cat.nameAr : cat.nameTr}</span>
                          <span className="font-mono text-[10px] opacity-80">{cnt}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        )}

        {/* Main Spreadsheet Viewport (Always LTR so #, A, B, C, D... match real Excel / Google Sheets) */}
        <div
          ref={gridContainerRef}
          dir="ltr"
          tabIndex={0}
          onKeyDown={handleGridKeyDown}
          onCopy={handleGridCopy}
          onCut={handleGridCut}
          onPaste={handleGridPaste}
          onScroll={handleGridScroll}
          style={{ contain: 'layout style' }}
          className={`flex-1 overflow-auto focus:outline-hidden select-none bg-white ${
            isFullScreen ? 'h-full' : 'max-h-[70vh] min-h-[440px]'
          }`}
        >
          <FrozenWhileModalOpen
            paused={showFixReviewerModal}
            render={() => (
          <table
            className="border-collapse table-fixed w-max min-w-full"
            style={{ fontSize: `${Math.round(12 * (zoomPercent / 100))}px` }}
          >
            <thead className="sticky top-0 z-20">
              {/* Row 0: Excel Column Letters (A, B, C...) with || Resize Handle */}
              <tr className="bg-slate-100 text-slate-500">
                <th
                  onClick={() => {
                    if (visibleRows.length > 0 && visibleColumns.length > 0) {
                      let firstDataR = 0;
                      while (firstDataR < visibleRows.length && visibleRows[firstDataR]._kind === 'category_header') firstDataR++;
                      if (firstDataR < visibleRows.length) {
                        if (editingCell) commitActiveEdit();
                        setActiveCell({ r: firstDataR, c: 0 });
                        setSelectionEnd({ r: visibleRows.length - 1, c: visibleColumns.length - 1 });
                        gridContainerRef.current?.focus({ preventScroll: true });
                      }
                    }
                  }}
                  title={lang === 'ar' ? 'انقر لتحديد كل الجدول (Ctrl+A)' : 'Tüm tabloyu seç (Ctrl+A)'}
                  className="w-11 min-w-[44px] sticky z-30 bg-slate-200/95 hover:bg-blue-100 hover:text-blue-800 cursor-pointer border border-slate-300 text-center text-[10px] font-mono font-bold py-1"
                  style={{ left: 0 }}
                >
                  #
                </th>
                {visibleColumns.map((col, cIdx) => {
                  const w = getColWidth(col);
                  const isColActive = activeCell?.c === cIdx;
                  const isFrozen = freezeFirstCols && cIdx < 2;
                  const isResizingThis = resizingColIdx === col.colIndex;
                  return (
                    <th
                      key={`let-${col.colIndex}`}
                      onClick={() => {
                        if (visibleRows.length > 0) {
                          let firstDataR = 0;
                          while (firstDataR < visibleRows.length && visibleRows[firstDataR]._kind === 'category_header') firstDataR++;
                          if (firstDataR < visibleRows.length) {
                            if (editingCell) commitActiveEdit();
                            setActiveCell({ r: firstDataR, c: cIdx });
                            setSelectionEnd({ r: visibleRows.length - 1, c: cIdx });
                            gridContainerRef.current?.focus({ preventScroll: true });
                          }
                        }
                      }}
                      title={lang === 'ar' ? `انقر لتحديد العمود ${col.letter} بالكامل` : `${col.letter} sütununu tamamen seç`}
                      style={{
                        width: w,
                        minWidth: w,
                        maxWidth: w,
                        ...(isFrozen ? { left: stickyOffsets[cIdx] } : {}),
                      }}
                      className={`border border-slate-300 text-center font-mono text-[11px] font-bold py-1 relative group/colhdr cursor-pointer hover:bg-blue-50 ${
                        isFrozen ? 'sticky z-30' : ''
                      } ${isColActive ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-500'}`}
                    >
                      <span>{col.letter}</span>

                      {/* Iconic || Excel / Google Sheets Column Resize Handle */}
                      <div
                        onMouseDown={(e) => startColumnResize(e, col)}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          autoFitColumn(col);
                        }}
                        title={lang === 'ar' ? 'اسحب لتغيير عرض العمود • نقرتين للملاءمة التلقائية' : 'Sütun genişliğini sürükleyin • Çift tıkla oto-sığdır'}
                        className="absolute top-0 bottom-0 -right-[7px] w-3.5 cursor-col-resize z-40 flex items-center justify-center"
                      >
                        <div
                          className={`flex items-center gap-[2px] h-4 transition-opacity ${
                            isResizingThis ? 'opacity-100' : 'opacity-0 group-hover/colhdr:opacity-100'
                          }`}
                        >
                          <span className={`w-[2px] h-3.5 rounded-full ${isResizingThis ? 'bg-blue-600' : 'bg-slate-700'}`} />
                          <span className={`w-[2px] h-3.5 rounded-full ${isResizingThis ? 'bg-blue-600' : 'bg-slate-700'}`} />
                        </div>
                      </div>
                    </th>
                  );
                })}
              </tr>

              {/* Row 1: Column Labels */}
              <tr className="bg-slate-50 text-slate-800 shadow-2xs">
                <th
                  className="w-11 min-w-[44px] sticky z-30 bg-slate-100 border border-slate-300 text-center text-[10px] font-mono font-bold py-1.5 text-slate-500"
                  style={{ left: 0 }}
                >
                  1
                </th>
                {visibleColumns.map((col, cIdx) => {
                  const w = getColWidth(col);
                  const isFrozen = freezeFirstCols && cIdx < 2;
                  return (
                    <th
                      key={`hdr-${col.colIndex}`}
                      style={{
                        width: w,
                        minWidth: w,
                        maxWidth: w,
                        ...(isFrozen ? { left: stickyOffsets[cIdx] } : {}),
                      }}
                      className={`border border-slate-300 px-2 py-1.5 text-start font-extrabold text-[11px] text-slate-800 whitespace-nowrap overflow-hidden text-ellipsis bg-slate-50 relative group/coltitle ${
                        isFrozen ? 'sticky z-30 shadow-2xs' : ''
                      }`}
                      title={EXCEL_COLUMNS[col.colIndex]}
                    >
                      <span dir="auto" className="truncate block">{lang === 'ar' ? col.labelAr : col.labelTr}</span>
                      <div
                        onMouseDown={(e) => startColumnResize(e, col)}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          autoFitColumn(col);
                        }}
                        className="absolute top-0 bottom-0 -right-[5px] w-2.5 cursor-col-resize z-40 hover:bg-blue-400/30"
                      />
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody>
              {isInitialSheetBuilding && rows.length === 0 ? (
                <tr>
                  <td colSpan={visibleColumns.length + 1} className="py-16 px-4 text-center border border-slate-200 bg-slate-50/50">
                    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="flex flex-col items-center gap-3 max-w-md mx-auto">
                      <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center text-xl">
                        <i className="fas fa-spinner fa-spin"></i>
                      </div>
                      <div className="text-sm font-black text-slate-900">
                        {lang === 'ar'
                          ? `جاري بناء جدول الإكسل وتجهيز ${products.length} منتج...`
                          : `${products.length} ürün için Excel tablosu hazırlanıyor...`}
                      </div>
                      <div className="text-xs font-semibold text-slate-500">
                        {lang === 'ar'
                          ? 'يرجى الانتظار لحظات حتى تكتمل الصفوف وأسعار الموردين (تابع العداد بالأعلى).'
                          : 'Satırlar ve tedarikçi maliyetleri hazırlanıyor.'}
                      </div>
                    </div>
                  </td>
                </tr>
              ) : visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={visibleColumns.length + 1} className="py-12 px-4 text-center border border-slate-200 bg-slate-50/40">
                    {activeFolderCatId !== 'all' ? (
                      (() => {
                        const emptyCat = CATEGORIES.find((c) => c.id === activeFolderCatId);
                        return (
                          <div className="flex flex-col items-center gap-2.5">
                            <div className="w-11 h-11 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center text-lg">
                              <i className={`fas ${emptyCat?.icon || 'fa-folder-open'}`}></i>
                            </div>
                            <div className="text-xs font-black text-slate-700">
                              {lang === 'ar'
                                ? `المجلد «${emptyCat?.nameAr || `#${activeFolderCatId}`}» فارغ حالياً أو لا يطابق الفلتر الحالي`
                                : `«${emptyCat?.nameTr || `#${activeFolderCatId}`}» klasörü şu anda boş`}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleAddRow('product')}
                              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                            >
                              <i className="fas fa-plus"></i>
                              <span>{lang === 'ar' ? '+ إضافة أول منتج في هذا المجلد' : '+ Bu Klasöre İlk Ürünü Ekle'}</span>
                            </button>
                          </div>
                        );
                      })()
                    ) : (
                      <span className="text-slate-400 text-xs font-bold">
                        {lang === 'ar' ? 'لا توجد صفوف مطابقة للفلتر الحالي.' : 'Uygun satır bulunamadı.'}
                      </span>
                    )}
                  </td>
                </tr>
              ) : (
                renderedVisibleRows.map((row, rIdx) => {
                  const excelRowNum = rIdx + 2;
                  const customRowH = rowHeights[row._uid];

                  if (row._kind === 'category_header') {
                    if (row._isSubFolderHeader) {
                      return (
                        <tr key={row._uid} className="bg-orange-100/95 hover:bg-orange-200/80">
                          <td
                            className="sticky z-10 bg-orange-200/95 border border-orange-300 text-center font-mono text-[10px] font-bold text-orange-950 py-1"
                            style={{ left: 0 }}
                          >
                            {excelRowNum}
                          </td>
                          <td colSpan={visibleColumns.length} className="border border-orange-300 px-3 py-1.5 text-start font-black text-[11.5px] text-orange-950 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded-md bg-orange-600 text-white text-[10px] font-black shadow-2xs">
                                {lang === 'ar' ? '📂 مجلد فرعي' : '📂 Alt Klasör'}
                              </span>
                              <span dir="auto">{row.subCatName.replace(/^📂\s*مجلد:\s*/, '')}</span>
                            </div>
                          </td>
                        </tr>
                      );
                    }
                    return (
                      <tr key={row._uid} className="bg-amber-200/85 hover:bg-amber-200">
                        <td
                          className="sticky z-10 bg-amber-300/80 border border-amber-300 text-center font-mono text-[10px] font-bold text-amber-900 py-1"
                          style={{ left: 0 }}
                        >
                          {excelRowNum}
                        </td>
                        <td colSpan={visibleColumns.length} className="border border-amber-300 px-2.5 py-1.5 text-start font-black text-[12px] text-amber-950 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md bg-amber-800 text-white text-[10px] font-black">
                              {lang === 'ar' ? '📁 فئة رئيسية' : '📁 Ana Kategori'}
                            </span>
                            <span dir="auto">{row.subCatName}</span>
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  const isParentRow = row.productTypeLabel === 'أب';
                  const isVariantRow = row._kind === 'variant' || row.productTypeLabel === 'متغير';
                  const isRowActive = activeCell?.r === rIdx;
                  const isUnassigned = unassignedUids.has(row._uid);

                  const rowBgClass = row._dirty
                    ? 'bg-emerald-50/55'
                    : isParentRow
                    ? 'bg-amber-100/75'
                    : isVariantRow
                    ? 'bg-slate-50/40'
                    : 'bg-white';

                  const isJumpSpotlit = highlightedJumpRowUid === row._uid;
                  return (
                    <tr
                      id={`excel-row-${row._uid}`}
                      key={row._uid}
                      className={`${
                        isJumpSpotlit
                          ? 'bg-amber-200 ring-2 ring-inset ring-amber-500 shadow-sm'
                          : `${rowBgClass} hover:bg-blue-50/25`
                      } transition-colors duration-300`}
                    >
                      {/* Sticky Row Number with Bottom Row-Height Resize Handle */}
                      <td
                        onClick={() => {
                          if (editingCell) commitActiveEdit();
                          setActiveCell({ r: rIdx, c: 0 });
                          setSelectionEnd({ r: rIdx, c: visibleColumns.length - 1 });
                          gridContainerRef.current?.focus({ preventScroll: true });
                        }}
                        title={lang === 'ar' ? `انقر لتحديد الصف ${excelRowNum} بالكامل` : `${excelRowNum}. satırı tamamen seç`}
                        style={{ left: 0 }}
                        className={`sticky z-10 border border-slate-300 text-center font-mono text-[10px] font-bold cursor-pointer relative ${
                          isJumpSpotlit
                            ? 'bg-amber-500 text-white animate-pulse'
                            : isRowActive
                            ? 'bg-blue-100 text-blue-800'
                            : isUnassigned
                            ? 'bg-amber-200 text-amber-900'
                            : row._dirty
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        <span>{isJumpSpotlit ? `📍 ${excelRowNum}` : excelRowNum}</span>
                        <div
                          onMouseDown={(e) => startRowResize(e, row._uid)}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            setRowHeights((prev) => {
                              const next = { ...prev };
                              delete next[row._uid];
                              return next;
                            });
                          }}
                          title={lang === 'ar' ? 'اسحب لتغيير ارتفاع الصف' : 'Satır yüksekliğini değiştir'}
                          className="absolute left-0 right-0 -bottom-[3px] h-2 cursor-row-resize hover:bg-blue-400/50 z-20"
                        />
                      </td>

                      {visibleColumns.map((col, cIdx) => {
                        const w = getColWidth(col);
                        const isActive = activeCell?.r === rIdx && activeCell?.c === cIdx;
                        const isSelected = isCellSelected(rIdx, cIdx);
                        const isEditing = editingCell?.r === rIdx && editingCell?.c === cIdx;
                        const isFrozen = freezeFirstCols && cIdx < 2;
                        const cellVal = String(row[col.key] ?? '');
                        const cellIssue = issueByCellKey.get(`${row._uid}::${col.colIndex}`);

                        const isFillPreview =
                          isFillDragging &&
                          activeCell &&
                          activeCell.c === cIdx &&
                          fillTargetRow !== null &&
                          rIdx >= Math.min(activeCell.r, fillTargetRow) &&
                          rIdx <= Math.max(activeCell.r, fillTargetRow);

                        return (
                          <td
                            key={`${row._uid}-${col.colIndex}`}
                            style={{
                              width: w,
                              minWidth: w,
                              maxWidth: w,
                              ...(isFrozen ? { left: stickyOffsets[cIdx] } : {}),
                            }}
                            onMouseDown={(e) => {
                              if (isEditing) return;
                              if (editingCell) commitActiveEdit();
                              gridContainerRef.current?.focus({ preventScroll: true });
                              if (e.shiftKey && activeCell) {
                                setSelectionEnd({ r: rIdx, c: cIdx });
                              } else {
                                setActiveCell({ r: rIdx, c: cIdx });
                                setSelectionEnd({ r: rIdx, c: cIdx });
                                setIsSelectingDrag(true);
                              }
                            }}
                            onMouseEnter={() => {
                              if (isFillDragging && activeCell?.c === cIdx) {
                                if (fillTargetRow !== rIdx) setFillTargetRow(rIdx);
                              } else if (isSelectingDrag) {
                                if (selectionEnd?.r === rIdx && selectionEnd?.c === cIdx) return;
                                if (dragRafRef.current) cancelAnimationFrame(dragRafRef.current);
                                dragRafRef.current = requestAnimationFrame(() => {
                                  setSelectionEnd({ r: rIdx, c: cIdx });
                                });
                              }
                            }}
                            onDoubleClick={() => startEditingCell({ r: rIdx, c: cIdx })}
                            className={`border border-slate-200/90 p-0 relative align-middle cursor-cell ${
                              isFrozen ? `sticky z-10 ${rowBgClass}` : ''
                            } ${
                              isActive
                                ? 'outline-2 outline-blue-600 -outline-offset-2 z-20 bg-blue-50/45'
                                : isFillPreview
                                ? 'outline-1 outline-dashed outline-blue-500 bg-blue-50/60'
                                : isSelected
                                ? 'bg-blue-100/55'
                                : cellIssue?.severity === 'error'
                                ? 'bg-rose-50/75'
                                : cellIssue?.severity === 'warning'
                                ? 'bg-amber-50/70'
                                : ''
                            }`}
                          >
                            {/* Error / Uncategorized Corner Triangle Indicator */}
                            {cellIssue && !isEditing && (
                              <span
                                title={lang === 'ar' ? cellIssue.messageAr : cellIssue.messageTr}
                                className={`absolute top-0 right-0 w-0 h-0 border-t-[7px] border-l-[7px] border-l-transparent ${
                                  cellIssue.severity === 'error' ? 'border-t-rose-500' : 'border-t-amber-500'
                                } pointer-events-none`}
                              />
                            )}

                            {isEditing ? (
                              col.type === 'select_type' ? (
                                <select
                                  autoFocus
                                  value={editDraft}
                                  onChange={(e) => {
                                    setEditDraft(e.target.value);
                                    applyCellUpdate(row._uid, col.key, e.target.value);
                                    setEditingCell(null);
                                  }}
                                  onBlur={commitActiveEdit}
                                  className="w-full h-full px-1.5 py-1 bg-white text-xs font-bold text-slate-900 focus:outline-hidden"
                                >
                                  <option value="منتج">منتج</option>
                                  <option value="أب">أب</option>
                                  <option value="متغير">متغير</option>
                                </select>
                              ) : col.type === 'select_install' && row._kind !== 'variant' ? (
                                <select
                                  autoFocus
                                  value={parseFieldInstallModeValue(editDraft) || 'auto'}
                                  onChange={(e) => {
                                    setEditDraft(e.target.value);
                                    applyCellUpdate(row._uid, col.key, e.target.value);
                                    setEditingCell(null);
                                  }}
                                  onBlur={commitActiveEdit}
                                  className="w-full h-full px-1.5 py-1 bg-white text-xs font-bold text-slate-900 focus:outline-hidden"
                                >
                                  <option value="auto">{lang === 'ar' ? 'تلقائي (حسب القسم)' : 'Otomatik'}</option>
                                  <option value="enabled">{lang === 'ar' ? '✅ مفعّل (إظهار)' : '✅ Aktif'}</option>
                                  <option value="disabled">{lang === 'ar' ? '⛔ ملغى (إخفاء)' : '⛔ Kapalı'}</option>
                                </select>
                              ) : (
                                <input
                                  ref={cellInputRef}
                                  dir="auto"
                                  type="text"
                                  value={editDraft}
                                  onChange={(e) => setEditDraft(e.target.value)}
                                  onBlur={commitActiveEdit}
                                  style={{ minHeight: customRowH || 30 }}
                                  className={`w-full h-full px-2 py-1 bg-white font-semibold text-slate-950 focus:outline-hidden ${
                                    col.numeric ? 'font-mono tabular-nums text-left' : 'text-start'
                                  }`}
                                />
                              )
                            ) : (
                              <div
                                style={{
                                  height: wrapText ? 'auto' : customRowH || 30,
                                  minHeight: customRowH || 30,
                                }}
                                className={`px-2 py-1 flex items-center gap-1.5 overflow-hidden ${
                                  wrapText ? 'whitespace-normal break-words leading-snug' : 'whitespace-nowrap text-ellipsis'
                                } ${
                                  col.numeric
                                    ? 'font-mono tabular-nums justify-end font-bold text-slate-900'
                                    : col.key === 'sku' || col.key === 'parentSku'
                                    ? 'font-mono text-[11px] font-bold text-slate-700'
                                    : isParentRow
                                    ? 'font-extrabold text-amber-950'
                                    : isVariantRow && col.key === 'nameAr'
                                    ? 'text-slate-700 font-semibold'
                                    : 'text-slate-800 font-medium'
                                }`}
                                title={cellIssue ? `${cellVal} — ⚠️ ${lang === 'ar' ? cellIssue.messageAr : cellIssue.messageTr}` : cellVal}
                              >
                                {col.key === 'subCatName' ? (
                                  (() => {
                                    const liveTreeCat = categoryByIdMap.get(row._catId);
                                    const segments = (cellVal || '').split(/\s*[,،]\s*/).filter(Boolean);
                                    const primarySeg = segments[0] || '';
                                    const primaryParts = primarySeg.split('>').map((s) => s.trim()).filter(Boolean);
                                    const treeLabel = liveTreeCat?.nameAr || primaryParts[0] || cellVal;
                                    const rawChild = primaryParts.length > 1 ? primaryParts.slice(1).join(' > ') : '';
                                    const hasSecondary = segments.length > 1;
                                    return (
                                      <div className="flex items-center gap-1.5 w-full min-w-0 justify-between">
                                        <div className="flex items-center gap-1 min-w-0 flex-1 overflow-hidden">
                                          <span
                                            className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-300 text-[10px] font-black shrink-0 max-w-[140px] truncate"
                                            title={`اسم الشجرة: ${treeLabel}`}
                                          >
                                            🌳 {treeLabel}
                                          </span>
                                          {row._subFolderTitle ? (
                                            <span
                                              title={`مجلد معتمد: ${row._subFolderTitle}`}
                                              className="px-1.5 py-0.5 rounded bg-orange-100 text-orange-900 border border-orange-300 text-[10px] font-black truncate"
                                            >
                                              📂 {row._subFolderTitle}
                                            </span>
                                          ) : rawChild ? (
                                            <span className="text-[11px] text-slate-600 font-semibold truncate" title={rawChild}>
                                              › {rawChild}
                                            </span>
                                          ) : null}
                                          {hasSecondary && (
                                            <span
                                              title={segments.slice(1).join(' ، ')}
                                              className="px-1 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[9px] font-black shrink-0"
                                            >
                                              +{segments.length - 1}
                                            </span>
                                          )}
                                        </div>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setActiveCell({ r: rIdx, c: cIdx });
                                            setSelectionEnd({ r: rIdx, c: cIdx });
                                            setSubCatPickerTarget({
                                              r: rIdx,
                                              c: cIdx,
                                              uid: row._uid,
                                              catId: row._catId,
                                              subCatName: row.subCatName || '',
                                              rowLabel: row.nameAr.replace(/^⬅️?\s*/g, '').trim() || row.sku || 'منتج',
                                            });
                                          }}
                                          title={lang === 'ar' ? 'اختيار الشجرة والمجلد' : 'Kategori / Klasör Seç'}
                                          className="w-5 h-5 rounded bg-slate-100 hover:bg-orange-500 hover:text-white text-slate-500 flex items-center justify-center text-[9px] shrink-0 cursor-pointer transition"
                                        >
                                          <i className="fas fa-chevron-down"></i>
                                        </button>
                                      </div>
                                    );
                                  })()
                                ) : col.key === 'image' ? (
                                  <div
                                    onDragOver={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                    }}
                                    onDrop={async (e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      const file = e.dataTransfer?.files?.[0];
                                      if (!file) return;
                                      setUploadingRowImageUid(row._uid);
                                      try {
                                        const namingCtx = {
                                          productId: row._productId || row.sku || undefined,
                                          sku: row.sku || row._productId || undefined,
                                          categoryId: row._catId,
                                          subCategoryAr: row.subCatName || '',
                                          nameAr: row.nameAr || '',
                                          nameTr: row.nameTr || '',
                                          slideIndex: 0,
                                        };
                                        const identity = buildProductStudioAssetIdentity(namingCtx);
                                        showToast(
                                          lang === 'ar'
                                            ? `⏳ جاري توحيد الصورة (1200×1200 HD) ورفعها مباشرة إلى Cloudinary (${identity.studioFilename})...`
                                            : `⏳ Görsel (${identity.studioFilename}) doğrudan Cloudinary'ye yükleniyor...`,
                                          'info'
                                        );
                                        const uploaded = await uploadProductStudioImage(file, namingCtx);
                                        applyCellUpdate(row._uid, 'image', uploaded.url);
                                        const targetProd = products.find(
                                          (p) => p.id === row._productId || (row.sku && p.sku === row.sku)
                                        );
                                        if (targetProd) {
                                          const stemLower = uploaded.studioFilename.toLowerCase();
                                          const prevImgs = (
                                            targetProd.images && targetProd.images.length > 0
                                              ? targetProd.images
                                              : targetProd.image
                                                ? [targetProd.image]
                                                : []
                                          ).filter((u) => {
                                            if (!u || isPlaceholderImage(u)) return false;
                                            const clean = u.split('?')[0].trim();
                                            return clean !== uploaded.cleanPublicPath && !clean.toLowerCase().endsWith(`/${stemLower}`);
                                          });
                                          let updatedProd: Product;
                                          if (row._kind === 'variant' && Array.isArray(targetProd.variants)) {
                                            const nextVars = targetProd.variants.map((v) =>
                                              v.id === row._variantId || (row.sku && v.sku === row.sku)
                                                ? { ...v, image: uploaded.url }
                                                : v
                                            );
                                            updatedProd = { ...targetProd, variants: nextVars };
                                          } else {
                                            updatedProd = {
                                              ...targetProd,
                                              image: uploaded.url,
                                              images: [uploaded.url, ...prevImgs],
                                            };
                                          }
                                          await saveProductsBatchToFirestore([updatedProd]);
                                          const dbIdx = PRODUCTS_DB.findIndex((p) => p.id === updatedProd.id);
                                          if (dbIdx !== -1) PRODUCTS_DB[dbIdx] = updatedProd;
                                          setProducts((prev) => prev.map((p) => (p.id === updatedProd.id ? updatedProd : p)));
                                          setRows((prev) => prev.map((r) => (r._uid === row._uid ? { ...r, _dirty: false } : r)));
                                          window.dispatchEvent(new Event('alaa-products-updated'));
                                        }
                                        showToast(
                                          lang === 'ar'
                                            ? `✅ تم رفع الصورة (${uploaded.studioFilename}) مباشرة إلى Cloudinary وحفظها في المنتج — جاهزة الآن للأرشفة على Google Drive!`
                                            : `✅ Görsel (${uploaded.studioFilename}) Cloudinary'ye yüklendi ve kaydedildi — Google Drive için hazır!`,
                                          'success'
                                        );
                                      } catch (err: any) {
                                        showToast(
                                          err?.message || (lang === 'ar' ? '❌ تعذر رفع وحفظ الصورة' : '❌ Görsel yüklenemedi'),
                                          'error'
                                        );
                                      } finally {
                                        setUploadingRowImageUid(null);
                                      }
                                    }}
                                    className="flex items-center justify-between gap-1.5 w-full min-w-0"
                                  >
                                    <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
                                      {cellVal.trim() && (
                                        <img
                                          src={cellVal.trim()}
                                          alt=""
                                          className="w-5 h-5 rounded object-cover border border-slate-300 shrink-0 bg-slate-100"
                                          loading="lazy"
                                        />
                                      )}
                                      <span dir="ltr" className="truncate block text-[11px] font-mono text-slate-700">
                                        {cellVal || (lang === 'ar' ? '— اسحب صورة أو ارفع —' : '— Görsel Sürükle/Yükle —')}
                                      </span>
                                    </div>
                                    <label
                                      onClick={(e) => e.stopPropagation()}
                                      title={
                                        lang === 'ar'
                                          ? 'اسحب وأفلت صورة هنا أو اضغط لرفعها مباشرة إلى Cloudinary وتوحيد مقاسها (1200×1200 HD 1:1)'
                                          : 'Görsel Yükle veya Sürükle (Doğrudan Cloudinary 1200×1200 HD 1:1)'
                                      }
                                      className="px-1.5 py-0.5 rounded bg-orange-50 hover:bg-orange-600 text-orange-700 hover:text-white border border-orange-200 text-[9.5px] font-black shrink-0 cursor-pointer transition flex items-center gap-1"
                                    >
                                      <i className={`fas ${uploadingRowImageUid === row._uid ? 'fa-spinner fa-spin' : 'fa-camera'}`}></i>
                                      <span>{lang === 'ar' ? 'رفع' : 'Yükle'}</span>
                                      <input
                                        type="file"
                                        accept="image/*"
                                        className="hidden"
                                        disabled={uploadingRowImageUid === row._uid}
                                        onChange={async (e) => {
                                          const file = e.target.files?.[0];
                                          e.target.value = '';
                                          if (!file) return;
                                          setUploadingRowImageUid(row._uid);
                                          try {
                                            const namingCtx = {
                                              productId: row._productId || row.sku || undefined,
                                              sku: row.sku || row._productId || undefined,
                                              categoryId: row._catId,
                                              subCategoryAr: row.subCatName || '',
                                              nameAr: row.nameAr || '',
                                              nameTr: row.nameTr || '',
                                              slideIndex: 0,
                                            };
                                            const identity = buildProductStudioAssetIdentity(namingCtx);
                                            showToast(
                                              lang === 'ar'
                                                ? `⏳ جاري توحيد الصورة (1200×1200 HD) ورفعها مباشرة إلى Cloudinary (${identity.studioFilename})...`
                                                : `⏳ Görsel (${identity.studioFilename}) doğrudan Cloudinary'ye yükleniyor...`,
                                              'info'
                                            );
                                            const uploaded = await uploadProductStudioImage(file, namingCtx);
                                            applyCellUpdate(row._uid, 'image', uploaded.url);
                                            const targetProd = products.find(
                                              (p) => p.id === row._productId || (row.sku && p.sku === row.sku)
                                            );
                                            if (targetProd) {
                                              const stemLower = uploaded.studioFilename.toLowerCase();
                                              const prevImgs = (
                                                targetProd.images && targetProd.images.length > 0
                                                  ? targetProd.images
                                                  : targetProd.image
                                                    ? [targetProd.image]
                                                    : []
                                              ).filter((u) => {
                                                if (!u || isPlaceholderImage(u)) return false;
                                                const clean = u.split('?')[0].trim();
                                                return clean !== uploaded.cleanPublicPath && !clean.toLowerCase().endsWith(`/${stemLower}`);
                                              });
                                              let updatedProd: Product;
                                              if (row._kind === 'variant' && Array.isArray(targetProd.variants)) {
                                                const nextVars = targetProd.variants.map((v) =>
                                                  v.id === row._variantId || (row.sku && v.sku === row.sku)
                                                    ? { ...v, image: uploaded.url }
                                                    : v
                                                );
                                                updatedProd = { ...targetProd, variants: nextVars };
                                              } else {
                                                updatedProd = {
                                                  ...targetProd,
                                                  image: uploaded.url,
                                                  images: [uploaded.url, ...prevImgs],
                                                };
                                              }
                                              await saveProductsBatchToFirestore([updatedProd]);
                                              const dbIdx = PRODUCTS_DB.findIndex((p) => p.id === updatedProd.id);
                                              if (dbIdx !== -1) PRODUCTS_DB[dbIdx] = updatedProd;
                                              setProducts((prev) => prev.map((p) => (p.id === updatedProd.id ? updatedProd : p)));
                                              setRows((prev) => prev.map((r) => (r._uid === row._uid ? { ...r, _dirty: false } : r)));
                                              window.dispatchEvent(new Event('alaa-products-updated'));
                                            }
                                            showToast(
                                              lang === 'ar'
                                                ? `✅ تم رفع الصورة (${uploaded.studioFilename}) مباشرة إلى Cloudinary وحفظها في المنتج — جاهزة الآن للأرشفة على Google Drive!`
                                                : `✅ Görsel (${uploaded.studioFilename}) Cloudinary'ye yüklendi ve kaydedildi — Google Drive için hazır!`,
                                              'success'
                                            );
                                          } catch (err: any) {
                                            showToast(
                                              err?.message || (lang === 'ar' ? '❌ تعذر رفع وحفظ الصورة' : '❌ Görsel yüklenemedi'),
                                              'error'
                                            );
                                          } finally {
                                            setUploadingRowImageUid(null);
                                          }
                                        }}
                                      />
                                    </label>
                                  </div>
                                ) : col.key === 'fieldInstallMode' ? (
                                  row._kind === 'variant' ? (
                                    <span className="text-[10px] text-slate-400 font-semibold truncate">
                                      — {lang === 'ar' ? 'يتبع الأب' : 'Ana ürün'}
                                    </span>
                                  ) : (
                                    (() => {
                                      const rawMode = parseFieldInstallModeValue(cellVal) || 'auto';
                                      const effOn = resolveEffectiveFieldInstallEnabled({
                                        id: row._productId,
                                        sku: row.sku,
                                        catId: row._catId,
                                        nameAr: row.nameAr,
                                        nameTr: row.nameTr,
                                        subCatName: row.subCatName,
                                        descAr: row.descAr,
                                        ebat: row.ebat,
                                        unitNote: row.unitNote,
                                        fieldInstallMode: rawMode,
                                      });
                                      return (
                                        <div className="flex items-center justify-between gap-1 w-full min-w-0">
                                          <button
                                            type="button"
                                            onMouseDown={(e) => e.stopPropagation()}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              applyCellUpdate(row._uid, 'fieldInstallMode', effOn ? 'disabled' : 'enabled');
                                            }}
                                            title={
                                              lang === 'ar'
                                                ? 'انقر للتبديل المباشر بين تفعيل وإلغاء خدمة التركيب الميداني لهذا المنتج'
                                                : 'Yerinde montaj hizmetini aç/kapat'
                                            }
                                            className={`px-2 py-0.5 rounded-md border text-[10px] font-black flex items-center gap-1 cursor-pointer transition truncate ${
                                              effOn
                                                ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300'
                                                : 'bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700 border-slate-300'
                                            }`}
                                          >
                                            <i className={`fas ${effOn ? 'fa-tools text-emerald-600' : 'fa-ban text-slate-400'} text-[9px]`}></i>
                                            <span className="truncate">
                                              {effOn
                                                ? rawMode === 'auto'
                                                  ? (lang === 'ar' ? 'مفعّل (تلقائي)' : 'Açık (Oto)')
                                                  : (lang === 'ar' ? 'مفعّل ✓' : 'Aktif ✓')
                                                : rawMode === 'auto'
                                                ? (lang === 'ar' ? 'ملغى (تلقائي)' : 'Kapalı (Oto)')
                                                : (lang === 'ar' ? 'ملغى ✕' : 'Kapalı ✕')}
                                            </span>
                                          </button>
                                          {rawMode !== 'auto' && (
                                            <button
                                              type="button"
                                              onMouseDown={(e) => e.stopPropagation()}
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                applyCellUpdate(row._uid, 'fieldInstallMode', 'auto');
                                              }}
                                              title={lang === 'ar' ? 'إرجاع للوضع التلقائي' : 'Otomatiğe döndür'}
                                              className="w-5 h-5 rounded bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center text-[9px] shrink-0 cursor-pointer transition"
                                            >
                                              <i className="fas fa-rotate-left"></i>
                                            </button>
                                          )}
                                        </div>
                                      );
                                    })()
                                  )
                                ) : col.key === 'supplierUrl' ? (
                                  (() => {
                                    const safeUrl = sanitizeExternalSupplierUrl(cellVal);
                                    return safeUrl ? (
                                      <div className="flex items-center gap-1.5 w-full min-w-0 justify-between">
                                        <span dir="ltr" className="truncate text-[11px] font-mono text-emerald-700">
                                          {cellVal}
                                        </span>
                                        <a
                                          href={safeUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          onMouseDown={(e) => e.stopPropagation()}
                                          onClick={(e) => e.stopPropagation()}
                                          title={lang === 'ar' ? 'فتح رابط المورد' : 'Tedarikçi Linkini Aç'}
                                          className="w-5 h-5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center justify-center text-[9px] shrink-0"
                                        >
                                          <i className="fas fa-external-link-alt"></i>
                                        </a>
                                      </div>
                                    ) : (
                                      <span dir="auto" className={wrapText ? 'block w-full' : 'truncate block w-full'}>{cellVal}</span>
                                    );
                                  })()
                                ) : (
                                  <span dir="auto" className={wrapText ? 'block w-full' : 'truncate block w-full'}>{cellVal}</span>
                                )}
                              </div>
                            )}

                            {/* Excel Blue Auto-Fill Handle on Active Cell */}
                            {isActive && !isEditing && (
                              <div
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setIsFillDragging(true);
                                  setFillTargetRow(rIdx);
                                }}
                                title={lang === 'ar' ? 'اسحب للأسفل لتعبئة الخلايا تلقائياً' : 'Otomatik doldurmak için sürükleyin'}
                                className="absolute -bottom-[4px] -right-[4px] w-[8px] h-[8px] bg-blue-600 border border-white cursor-crosshair z-30"
                              />
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
              {visibleRows.length > renderedVisibleRows.length && (
                <tr className="bg-slate-50">
                  <td colSpan={visibleColumns.length + 1} className="py-3 px-4 text-center border border-slate-200">
                    <div className="inline-flex items-center gap-3 text-xs font-bold text-slate-600">
                      <span>
                        {lang === 'ar'
                          ? `تم عرض ${renderedVisibleRows.length} من أصل ${visibleRows.length} صف (مرّر للأسفل للتحميل التلقائي)`
                          : `${renderedVisibleRows.length} / ${visibleRows.length} satır gösteriliyor`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setRenderedRowLimit((prev) => Math.min(visibleRows.length, prev + 150))}
                        className="px-3 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 font-black transition cursor-pointer"
                      >
                        {lang === 'ar' ? '+ تحميل 150 صف' : '+150 Satır Yükle'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenderedRowLimit(visibleRows.length)}
                        className="px-3 py-1 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-black transition cursor-pointer"
                      >
                        {lang === 'ar' ? `عرض كل الصفوف (${visibleRows.length})` : `Tümünü Göster (${visibleRows.length})`}
                      </button>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
            )}
          />
        </div>
      </div>

      {/* Bottom Google-Sheets-Style Umbrella Sheet Tabs Bar */}
      <div className="bg-slate-100 border-t border-slate-300 px-2 py-1.5 flex items-center gap-1 overflow-x-auto custom-scrollbar">
        <button
          type="button"
          onClick={() => {
            setActiveUmbrella('all');
            setActiveFolderCatId('all');
            setActiveCell(null);
            setSelectionEnd(null);
          }}
          className={`px-3 py-1.5 rounded-t-lg text-[11px] font-black transition whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
            activeUmbrella === 'all' && activeFolderCatId === 'all'
              ? 'bg-white text-emerald-700 border-emerald-600 shadow-2xs'
              : 'text-slate-600 hover:bg-slate-200/70 border-transparent'
          }`}
        >
          {lang === 'ar' ? `📋 الكل (${totalEditableRows})` : `📋 Tümü (${totalEditableRows})`}
        </button>

        {unassignedUids.size > 0 && (
          <button
            type="button"
            onClick={() => {
              setActiveUmbrella('unassigned');
              setActiveFolderCatId('unassigned');
              setActiveCell(null);
              setSelectionEnd(null);
            }}
            className={`px-3 py-1.5 rounded-t-lg text-[11px] font-black transition whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              activeUmbrella === 'unassigned'
                ? 'bg-amber-600 text-white border-amber-800 shadow-2xs'
                : 'bg-amber-100/90 text-amber-900 hover:bg-amber-200 border-amber-400'
            }`}
          >
            {lang === 'ar' ? `⚠️ بدون فئة / تحتاج تنظيم (${unassignedUids.size})` : `⚠️ Düzenle (${unassignedUids.size})`}
          </button>
        )}

        {OFFICIAL_UMBRELLAS.map((umb) => {
          const cnt = umbrellaCounts[umb.umbrellaId] || 0;
          const isCurrent = activeUmbrella === umb.umbrellaId;
          return (
            <button
              key={umb.id}
              type="button"
              onClick={() => {
                setActiveUmbrella(umb.umbrellaId);
                setActiveFolderCatId('all');
                setActiveCell(null);
                setSelectionEnd(null);
              }}
              className={`px-3 py-1.5 rounded-t-lg text-[11px] font-bold transition whitespace-nowrap shrink-0 cursor-pointer border-b-2 flex items-center gap-1.5 ${
                isCurrent
                  ? 'bg-white text-blue-700 border-blue-600 shadow-2xs font-black'
                  : 'text-slate-600 hover:bg-slate-200/70 border-transparent'
              }`}
            >
              <span>
                {lang === 'ar' ? `المظلة ${umb.umbrellaId}: ${umb.shortNameAr}` : `${umb.umbrellaId}. ${umb.shortNameTr}`}
              </span>
              <span className={`font-mono text-[10px] ${isCurrent ? 'text-blue-600' : 'text-slate-400'}`}>
                ({cnt})
              </span>
            </button>
          );
        })}
      </div>

      {/* Print Houses & Cost Sources Modal (mounted lazily only when open) */}
      <React.Suspense fallback={null}>
        {showPrintHousesModal && (
          <AdminPrintHousesModal
            isOpen={showPrintHousesModal}
            onClose={() => setShowPrintHousesModal(false)}
            lang={lang}
            printHouses={printHouses}
            onSavePrintHouses={handleSavePrintHouses}
            onOpenOcrForHouse={(house) => {
              setShowPrintHousesModal(false);
              setOcrInitialHouseId(house.id);
              setShowOcrModal(true);
            }}
          />
        )}

        {/* Smart Invoice OCR Price Matcher & Product Engineer Modal */}
        {showOcrModal && (
          <AdminInvoiceOcrModal
            isOpen={showOcrModal}
            onClose={() => setShowOcrModal(false)}
            lang={lang}
            printHouses={printHouses}
            initialPrintHouseId={ocrInitialHouseId}
            catalogRows={ocrCatalogSummary}
            onPublishOcr={handlePublishOcr}
            onInsertEngineeredRows={handleInsertEngineeredRows}
            showToast={showToast}
          />
        )}

        {/* Smart AI Promotional Badges Advisor Modal */}
        {showBadgesAdvisorModal && (
          <AdminBadgesAdvisorModal
            isOpen={showBadgesAdvisorModal}
            onClose={() => setShowBadgesAdvisorModal(false)}
            lang={lang}
            products={products}
            onProductsUpdated={(updated) => {
              setProducts(updated);
              showToast(
                lang === 'ar'
                  ? 'تمت مزامنة الشارات الترويجية على بطاقات المتجر وصفحات المنتجات بنجاح.'
                  : 'Promosyon rozetleri başarıyla senkronize edildi.',
                'success'
              );
            }}
          />
        )}

        {/* Interactive AI Catalog Prompt Consultant & Editor Modal */}
        {showCatalogPromptStudio && (
          <AdminCatalogPromptStudioModal
            isOpen={showCatalogPromptStudio}
            onClose={() => setShowCatalogPromptStudio(false)}
            lang={lang}
            products={products}
            initialProductId={
              activeRowObj && activeRowObj._kind !== 'category_header'
                ? (activeRowObj.parentSku || activeRowObj.sku || null)
                : null
            }
            onProductsUpdated={(updated) => {
              setProducts(updated);
            }}
            showToast={showToast}
          />
        )}

        {/* Tree & Curated Sub-Folders Guide / Rename / Add Modal */}
        {showTreeFolderGuideModal && (
          <AdminTreeFolderGuideModal
            isOpen={showTreeFolderGuideModal}
            onClose={() => setShowTreeFolderGuideModal(false)}
            lang={lang}
            rows={rows}
            categoriesTick={categoriesTick}
            onTreeChanged={handleTreeCategoryChanged}
            onFilterToCategory={(catId) => {
              setActiveUmbrella(getUmbrellaForCat(catId));
              setActiveFolderCatId(catId);
              setActiveCell(null);
              setSelectionEnd(null);
            }}
            showToast={showToast}
          />
        )}

        {/* Interactive Column A Tree & Sub-Folder Picker Modal */}
        {subCatPickerTarget && (
          <AdminSubCatCellPickerModal
            isOpen={Boolean(subCatPickerTarget)}
            onClose={() => setSubCatPickerTarget(null)}
            lang={lang}
            rowLabel={subCatPickerTarget?.rowLabel || ''}
            initialCatId={subCatPickerTarget?.catId || 2}
            initialSubCatName={subCatPickerTarget?.subCatName || ''}
            selectedRowsCount={(() => {
              const range = getSelectionRange();
              if (!range) return 1;
              let count = 0;
              for (let r = range.r1; r <= range.r2; r++) {
                if (visibleRows[r] && visibleRows[r]._kind !== 'category_header') count++;
              }
              return Math.max(1, count);
            })()}
            existingSubPathsByCat={existingSubPathsByCat}
            onApply={handleApplySubCatPicker}
            onSwitchToManualEdit={() => {
              if (!subCatPickerTarget) return;
              setEditingCell({ r: subCatPickerTarget.r, c: subCatPickerTarget.c });
              setEditDraft(subCatPickerTarget.subCatName);
            }}
            onOpenTreeGuide={() => setShowTreeFolderGuideModal(true)}
          />
        )}
        {/* Interactive Before / After Catalog Fix Reviewer Modal (mounted ONLY when open) */}
        {showFixReviewerModal && (
          <AdminCatalogFixReviewerModal
            isOpen={showFixReviewerModal}
            onClose={() => setShowFixReviewerModal(false)}
            lang={lang}
            products={effectiveProductsForReviewer}
            precomputedAudit={catalogAuditSummary}
            initialTab={fixReviewerInitialTab}
            onApplyFixesToSheet={handleApplyReviewerFixes}
            onJumpToProductRow={handleJumpToProductRowById}
          />
        )}

        {/* Pre-Save Summary Confirmation Modal before writing approved edits to Firebase */}
        {showPreSaveConfirmModal && (() => {
          const origById = new Map<string, Product>(products.map((p) => [p.id, p]));
          const dirtyRows = rows.filter((r) => (r._dirty || r._isNew) && r._kind !== 'category_header' && !r._deleted);
          const affectedProductIds = new Set<string>(dirtyRows.map((r) => r._productId || r._uid));
          let priceChangedCount = 0;
          let imageChangedCount = 0;
          for (const r of dirtyRows) {
            const origP = origById.get(r._productId);
            if (!origP) continue;
            if (r._kind === 'product') {
              if ((strToOptionalNum(r.price) ?? 0) !== (origP.price ?? 0)) priceChangedCount++;
              if (r.image.trim() !== resolveSheetImageCell(getProductDefaultImage(origP))) imageChangedCount++;
            } else if (r._kind === 'variant') {
              const origV = origP.variants?.find((v) => v.id === r._variantId || v.sku === r.sku);
              if (origV && (strToOptionalNum(r.price) ?? 0) !== (origV.price ?? 0)) priceChangedCount++;
            }
          }
          return (
            <div
              dir={lang === 'ar' ? 'rtl' : 'ltr'}
              className="fixed inset-0 z-[130] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
              onClick={(e) => {
                if (e.target === e.currentTarget) setShowPreSaveConfirmModal(false);
              }}
            >
              <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg p-5 space-y-4 text-start">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center text-lg shrink-0">
                    <i className="fas fa-cloud-arrow-up"></i>
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-slate-900">
                      {lang === 'ar' ? 'ملخص قبل الحفظ النهائي في قاعدة البيانات' : 'Kaydetmeden Önce Özet'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {lang === 'ar'
                        ? 'راجع هذا الملخص السريع قبل حفظ التعديلات المعتمدة في Firebase'
                        : 'Onayladığınız değişiklikleri Firebase veritabanına kaydetmeden önce inceleyin'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <div className="text-slate-500 font-bold">{lang === 'ar' ? 'عدد المنتجات المتأثرة' : 'Etkilenen Ürün'}</div>
                    <div className="text-lg font-black text-slate-900 font-mono mt-0.5">{affectedProductIds.size}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <div className="text-slate-500 font-bold">{lang === 'ar' ? 'عدد الصفوف المعدّلة' : 'Değişen Satır'}</div>
                    <div className="text-lg font-black text-emerald-700 font-mono mt-0.5">{dirtyRows.length}</div>
                  </div>
                </div>

                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 space-y-1 text-xs font-bold text-emerald-950">
                  <div>
                    {priceChangedCount === 0
                      ? (lang === 'ar' ? '✓ الأسعار لم تتغير أبداً (0 تعديل على الأسعار)' : '✓ Fiyatlar değişmedi')
                      : (lang === 'ar' ? `⚠️ تم تعديل السعر في ${priceChangedCount} صف` : `⚠️ ${priceChangedCount} satırda fiyat değişti`)}
                  </div>
                  <div>
                    {imageChangedCount === 0
                      ? (lang === 'ar' ? '✓ الصور والمعرفات وبيانات الموردين لم تتغير' : '✓ Görseller ve SKU korunuyor')
                      : (lang === 'ar' ? `ℹ️ تم تحديث رابط الصورة في ${imageChangedCount} صف` : `ℹ️ ${imageChangedCount} görsel güncellendi`)}
                  </div>
                  {deletedProductIds.length > 0 && (
                    <div className="text-rose-700">
                      {lang === 'ar' ? `⚠️ تنبيه: يوجد ${deletedProductIds.length} صف محذوف` : `⚠️ ${deletedProductIds.length} satır silinecek`}
                    </div>
                  )}
                </div>

                {dirtyRows.length > 0 && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 max-h-36 overflow-y-auto space-y-1 text-[11px]">
                    <div className="font-black text-slate-700 mb-1">
                      {lang === 'ar' ? 'عينة من الصفوف التي سيتم حفظها:' : 'Kaydedilecek satırlar:'}
                    </div>
                    {dirtyRows.slice(0, 8).map((r) => (
                      <div key={r._uid} className="flex items-center gap-2 text-slate-800 truncate">
                        <span className="font-mono text-[10px] font-black px-1.5 py-0.2 rounded bg-slate-200 text-slate-800 shrink-0">
                          {r.sku || r._productId}
                        </span>
                        <span className="truncate font-semibold">{r.nameAr}</span>
                      </div>
                    ))}
                    {dirtyRows.length > 8 && (
                      <div className="text-slate-500 font-bold pt-1">
                        {lang === 'ar' ? `+ ${dirtyRows.length - 8} صف آخر...` : `+ ${dirtyRows.length - 8} satır daha...`}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowPreSaveConfirmModal(false)}
                    className="h-9 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-black cursor-pointer"
                  >
                    {lang === 'ar' ? 'إلغاء والعودة للجدول' : 'İptal'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPreSaveConfirmModal(false);
                      handleSaveSheetToDatabase(false);
                    }}
                    className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer shadow-xs flex items-center gap-1.5"
                  >
                    <i className="fas fa-check"></i>
                    <span>{lang === 'ar' ? 'تأكيد الحفظ النهائي الآن' : 'Şimdi Kaydet'}</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </React.Suspense>
    </div>
  );
});
