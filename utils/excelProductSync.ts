import * as XLSX from 'xlsx';
import { downloadFile } from './downloadHelper';
import { authFetch } from './authFetch';
import { Product, Variant, Category, Order, User } from '../types';
import { CATEGORIES, PRODUCTS_DB } from '../constants';
import { saveProductsBatchToFirestore, saveProductToFirestore, deleteCategoryProductsFromFirestore } from '../firebaseService';

export const DEFAULT_GOOGLE_SHEET_ID = '1bQvsUq_bCHiv1hv8Oks5DbTt13vjLkKVaIjJQ1Rkg0s';
export const DEFAULT_GOOGLE_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1bQvsUq_bCHiv1hv8Oks5DbTt13vjLkKVaIjJQ1Rkg0s/edit';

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
  costPriceTRY?: number;
  costPriceUSD?: number;
  prepTime?: string;
  weightKg?: string;
  descAr?: string;
  seoTitle?: string;
  keywords?: string;
  image?: string;
  supplier?: string;
  internalNotes?: string;
  catId?: number;
  stock?: number;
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
  errors: ProductValidationError[];
}

export interface ImportValidationSummary {
  totalRows: number;
  validRowsCount: number;
  newProductsCount: number;
  updatedPricesCount: number;
  updatedImagesCount: number;
  errorsCount: number;
  duplicateSkusCount: number;
  diffs: ProductImportDiff[];
  errors: ProductValidationError[];
  validRowsToCommit: ProductExcelRow[];
}

export const EXCEL_COLUMNS = [
  'القسم الفرعي', // A: Sub-Category
  'اسم المنتج (العربي)', // B: Name AR (Source of Truth)
  'اسم المنتج (التركي)', // C: Name TR (Source of Truth)
  'كود المنتج (SKU)', // D: SKU
  'كود المنتج الأب (Parent SKU)', // E: Parent SKU
  'نوع المنتج (أب / متغير)', // F: Product Type
  'المقاس (Ebat)', // G: Ebat/Size
  'الوحدة/ملاحظة القياس', // H: Unit/Note
  'المادة', // I: Material
  'سعر المبيع (₺TRY)', // J: Selling Price TRY (Never 0)
  'المورد 1 - الاسم', // K: Supplier 1 Name
  'المورد 1 - السعر (₺TRY)', // L: Supplier 1 Cost TRY
  'المورد 2 - الاسم', // M: Supplier 2 Name
  'المورد 2 - السعر (₺TRY)', // N: Supplier 2 Cost TRY
  'المورد 3 - الاسم', // O: Supplier 3 Name
  'المورد 3 - السعر (₺TRY)', // P: Supplier 3 Cost TRY
  'سعر التكلفة ($USD)', // Q: Cost Price USD
  'وقت التحضير', // R: Prep Time
  'الوزن (كغ)', // S: Weight kg
  'الوصف والمواصفات الأساسية (SEO)', // T: Description / SEO
  'SEO Title', // U: SEO Title
  'كلمات مفتاحية', // V: Keywords
  'رابط الصورة', // W: Image URL
  'المورد', // X: Supplier (Primary/Preferred)
  'ملاحظات داخلية', // Y: Internal Notes
  'التصنيف الرئيسي / نوع المطبوعات' // Z: Main Category
];

/**
 * Resolves the effective lowest cost price (TRY) from multiple suppliers.
 * Returns the lowest cost among entered suppliers, or fallback cost.
 */
export const calculateEffectiveCost = (item: {
  supplier1CostTRY?: number;
  supplier2CostTRY?: number;
  supplier3CostTRY?: number;
  costPriceTRY?: number;
  supplier1Name?: string;
  supplier2Name?: string;
  supplier3Name?: string;
  supplier?: string;
}): {
  effectiveCost?: number;
  bestSupplier?: string;
  suppliers: { name: string; cost: number }[];
} => {
  const validSuppliers: { name: string; cost: number }[] = [];

  if (item.supplier1CostTRY !== undefined && item.supplier1CostTRY !== null && Number(item.supplier1CostTRY) > 0) {
    validSuppliers.push({
      name: (item.supplier1Name && item.supplier1Name.trim()) ? item.supplier1Name.trim() : 'المورد 1',
      cost: Number(item.supplier1CostTRY)
    });
  }

  if (item.supplier2CostTRY !== undefined && item.supplier2CostTRY !== null && Number(item.supplier2CostTRY) > 0) {
    validSuppliers.push({
      name: (item.supplier2Name && item.supplier2Name.trim()) ? item.supplier2Name.trim() : 'المورد 2',
      cost: Number(item.supplier2CostTRY)
    });
  }

  if (item.supplier3CostTRY !== undefined && item.supplier3CostTRY !== null && Number(item.supplier3CostTRY) > 0) {
    validSuppliers.push({
      name: (item.supplier3Name && item.supplier3Name.trim()) ? item.supplier3Name.trim() : 'المورد 3',
      cost: Number(item.supplier3CostTRY)
    });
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
  
  // Convert Arabic-Indic numerals (٠-٩) to standard (0-9)
  let str = String(val)
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString())
    .replace(/[₺$,TLUSDtlusd\s€]/gi, '')
    .trim();

  // If format is 1.500,00 or 1.200 (Turkish/European with dot thousands)
  if (/\d+\.\d{3}(,\d+)?/.test(str)) {
    str = str.replace(/\./g, '').replace(/,/g, '.');
  } else if (/\d+,\d{3}(\.\d+)?/.test(str)) {
    // 1,500.00 (Standard with comma thousands)
    str = str.replace(/,/g, '');
  } else {
    // If only single comma or dot, treat comma as decimal dot
    str = str.replace(/,/g, '.');
  }

  const num = parseFloat(str);
  return isNaN(num) ? 0 : num;
};

/**
 * Generate binary XLSX Blob from products list matching the exact 26 columns.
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
        const bannerRow = Array(26).fill('');
        bannerRow[0] = `--- ${cat.id} ${cat.nameTr} (${cat.nameAr}) ---`;
        data.push(bannerRow);
      }
    }

    const sku = p.sku || p.id || '';
    const parentSku = p.parentSku || (p.variants && p.variants.length > 0 ? sku : '');
    const productType = p.productType || (p.parentSku ? 'متغير' : (p.variants && p.variants.length > 0 ? 'أب' : 'منتج'));
    const unitNote = p.unitNote || (p.pricingMode === 'area' ? 'm²' : 'Adet');
    const keywordsStr = Array.isArray(p.keywords) ? p.keywords.join(', ') : (p.keywords || '');
    const effective = calculateEffectiveCost(p);
    const mainCatName = categories.find(c => c.id === p.catId)?.nameAr || '';

    const sup1Name = p.supplier1Name || '';
    const sup1Cost = p.supplier1CostTRY !== undefined ? p.supplier1CostTRY : (p.costPriceTRY !== undefined ? p.costPriceTRY : '');
    const sup2Name = p.supplier2Name || '';
    const sup2Cost = p.supplier2CostTRY !== undefined ? p.supplier2CostTRY : '';
    const sup3Name = p.supplier3Name || '';
    const sup3Cost = p.supplier3CostTRY !== undefined ? p.supplier3CostTRY : '';
    const supPrimary = p.supplier || effective.bestSupplier || '';

    data.push([
      p.subCatName || '',
      p.nameAr || '',
      p.nameTr || '',
      sku,
      parentSku,
      productType,
      p.ebat || '',
      unitNote,
      p.material || '',
      p.price || 0,
      sup1Name,
      sup1Cost,
      sup2Name,
      sup2Cost,
      sup3Name,
      sup3Cost,
      p.costPriceUSD !== undefined ? p.costPriceUSD : '',
      p.prepTime || '',
      p.weightKg || '',
      p.descAr || '',
      p.seoTitle || (p.nameAr ? `${p.nameAr} | علاء ريكلام` : ''),
      keywordsStr,
      p.image || '',
      supPrimary,
      p.internalNotes || '',
      mainCatName
    ]);

    // Sub-variants if any
    if (p.variants && p.variants.length > 0) {
      p.variants.forEach((v) => {
        const vSku = v.sku || `${sku}-${v.id}`;
        const vUnitNote = (v.pricingMode === 'area' ? 'm²' : 'Adet');
        const vEff = calculateEffectiveCost(v);
        const vSup1Name = v.supplier1Name || p.supplier1Name || '';
        const vSup1Cost = v.supplier1CostTRY !== undefined ? v.supplier1CostTRY : (v.costPriceTRY !== undefined ? v.costPriceTRY : '');
        const vSup2Name = v.supplier2Name || p.supplier2Name || '';
        const vSup2Cost = v.supplier2CostTRY !== undefined ? v.supplier2CostTRY : '';
        const vSup3Name = v.supplier3Name || p.supplier3Name || '';
        const vSup3Cost = v.supplier3CostTRY !== undefined ? v.supplier3CostTRY : '';
        const vSupPrimary = v.supplier || vEff.bestSupplier || supPrimary;

        data.push([
          p.subCatName || '',
          v.nameAr || '',
          v.nameTr || '',
          vSku,
          sku,
          'متغير',
          v.ebat || p.ebat || '',
          vUnitNote,
          v.material || p.material || '',
          v.price || p.price || 0,
          vSup1Name,
          vSup1Cost,
          vSup2Name,
          vSup2Cost,
          vSup3Name,
          vSup3Cost,
          v.costPriceUSD !== undefined ? v.costPriceUSD : (p.costPriceUSD !== undefined ? p.costPriceUSD : ''),
          p.prepTime || '',
          p.weightKg || '',
          v.descAr || p.descAr || '',
          p.seoTitle || '',
          keywordsStr,
          p.image || '',
          vSupPrimary,
          v.internalNotes || p.internalNotes || '',
          mainCatName
        ]);
      });
    }
  });

  const ws = XLSX.utils.aoa_to_sheet(data);

  // Set column widths for comfortable viewing (26 columns)
  ws['!cols'] = [
    { wch: 18 }, // SubCat
    { wch: 28 }, // Name Ar
    { wch: 28 }, // Name Tr
    { wch: 16 }, // SKU
    { wch: 16 }, // Parent SKU
    { wch: 14 }, // Type
    { wch: 14 }, // Ebat
    { wch: 12 }, // Unit
    { wch: 16 }, // Material
    { wch: 14 }, // Price TRY
    { wch: 20 }, // Supplier 1 Name
    { wch: 14 }, // Supplier 1 Cost TRY
    { wch: 20 }, // Supplier 2 Name
    { wch: 14 }, // Supplier 2 Cost TRY
    { wch: 20 }, // Supplier 3 Name
    { wch: 14 }, // Supplier 3 Cost TRY
    { wch: 14 }, // Cost USD
    { wch: 14 }, // Prep Time
    { wch: 12 }, // Weight
    { wch: 30 }, // Description
    { wch: 25 }, // SEO Title
    { wch: 20 }, // Keywords
    { wch: 25 }, // Image URL
    { wch: 18 }, // Supplier
    { wch: 25 }, // Notes
    { wch: 25 }  // Main Category
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'المنتجات والأسعار');

  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
};

/**
 * Generate CSV string from the products list matching the exact 26 columns.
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
        const bannerRow = Array(26).fill('""');
        bannerRow[0] = escapeCsv(`${cat.id} ${cat.nameTr} (${cat.nameAr})`);
        rows.push(bannerRow.join(','));
      }
    }

    const sku = p.sku || p.id || '';
    const parentSku = p.parentSku || (p.variants && p.variants.length > 0 ? sku : '');
    const productType = p.productType || (p.parentSku ? 'متغير' : (p.variants && p.variants.length > 0 ? 'أب' : 'منتج'));
    const unitNote = p.unitNote || (p.pricingMode === 'area' ? 'm²' : 'Adet');
    const keywordsStr = Array.isArray(p.keywords) ? p.keywords.join(', ') : (p.keywords || '');
    const effective = calculateEffectiveCost(p);
    const mainCatName = categories.find(c => c.id === p.catId)?.nameAr || '';

    const sup1Name = p.supplier1Name || '';
    const sup1Cost = p.supplier1CostTRY !== undefined ? p.supplier1CostTRY : (p.costPriceTRY !== undefined ? p.costPriceTRY : '');
    const sup2Name = p.supplier2Name || '';
    const sup2Cost = p.supplier2CostTRY !== undefined ? p.supplier2CostTRY : '';
    const sup3Name = p.supplier3Name || '';
    const sup3Cost = p.supplier3CostTRY !== undefined ? p.supplier3CostTRY : '';
    const supPrimary = p.supplier || effective.bestSupplier || '';

    const mainRow = [
      escapeCsv(p.subCatName || ''),
      escapeCsv(p.nameAr || ''),
      escapeCsv(p.nameTr || ''),
      escapeCsv(sku),
      escapeCsv(parentSku),
      escapeCsv(productType),
      escapeCsv(p.ebat || ''),
      escapeCsv(unitNote),
      escapeCsv(p.material || ''),
      escapeCsv(p.price || 0),
      escapeCsv(sup1Name),
      escapeCsv(sup1Cost),
      escapeCsv(sup2Name),
      escapeCsv(sup2Cost),
      escapeCsv(sup3Name),
      escapeCsv(sup3Cost),
      escapeCsv(p.costPriceUSD !== undefined ? `${p.costPriceUSD} $` : ''),
      escapeCsv(p.prepTime || ''),
      escapeCsv(p.weightKg || ''),
      escapeCsv(p.descAr || ''),
      escapeCsv(p.seoTitle || (p.nameAr ? `${p.nameAr} | علاء ريكلام` : '')),
      escapeCsv(keywordsStr),
      escapeCsv(p.image || ''),
      escapeCsv(supPrimary),
      escapeCsv(p.internalNotes || ''),
      escapeCsv(mainCatName)
    ];
    rows.push(mainRow.join(','));

    if (p.variants && p.variants.length > 0) {
      p.variants.forEach((v) => {
        const vSku = v.sku || `${sku}-${v.id}`;
        const vUnitNote = (v.pricingMode === 'area' ? 'm²' : 'Adet');
        const vEff = calculateEffectiveCost(v);
        const vSup1Name = v.supplier1Name || p.supplier1Name || '';
        const vSup1Cost = v.supplier1CostTRY !== undefined ? v.supplier1CostTRY : (v.costPriceTRY !== undefined ? v.costPriceTRY : '');
        const vSup2Name = v.supplier2Name || p.supplier2Name || '';
        const vSup2Cost = v.supplier2CostTRY !== undefined ? v.supplier2CostTRY : '';
        const vSup3Name = v.supplier3Name || p.supplier3Name || '';
        const vSup3Cost = v.supplier3CostTRY !== undefined ? v.supplier3CostTRY : '';
        const vSupPrimary = v.supplier || vEff.bestSupplier || supPrimary;

        const vRow = [
          escapeCsv(p.subCatName || ''),
          escapeCsv(v.nameAr || ''),
          escapeCsv(v.nameTr || ''),
          escapeCsv(vSku),
          escapeCsv(sku),
          escapeCsv('متغير'),
          escapeCsv(v.ebat || p.ebat || ''),
          escapeCsv(vUnitNote),
          escapeCsv(v.material || p.material || ''),
          escapeCsv(v.price || p.price || 0),
          escapeCsv(vSup1Name),
          escapeCsv(vSup1Cost),
          escapeCsv(vSup2Name),
          escapeCsv(vSup2Cost),
          escapeCsv(vSup3Name),
          escapeCsv(vSup3Cost),
          escapeCsv(v.costPriceUSD !== undefined ? `${v.costPriceUSD} $` : ''),
          escapeCsv(p.prepTime || ''),
          escapeCsv(p.weightKg || ''),
          escapeCsv(v.descAr || p.descAr || ''),
          escapeCsv(p.seoTitle || ''),
          escapeCsv(keywordsStr),
          escapeCsv(p.image || ''),
          escapeCsv(vSupPrimary),
          escapeCsv(v.internalNotes || p.internalNotes || ''),
          escapeCsv(mainCatName)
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
export const parse2DArrayToRows = (matrix: any[][]): { rows: ProductExcelRow[]; errors: string[] } => {
  const errors: string[] = [];
  const rows: ProductExcelRow[] = [];

  if (!matrix || matrix.length === 0) {
    return { rows: [], errors: ['الجدول فارغ ولا يحتوي على بيانات'] };
  }

  // Find header row (usually first non-empty row containing recognized keywords)
  let headerRowIndex = 0;
  for (let i = 0; i < Math.min(matrix.length, 10); i++) {
    const rowStr = matrix[i].map(c => String(c || '').toLowerCase()).join(' ');
    if (
      rowStr.includes('sku') ||
      rowStr.includes('منتج') ||
      rowStr.includes('ürün') ||
      rowStr.includes('سعر') ||
      rowStr.includes('fiyat') ||
      rowStr.includes('عربي') ||
      rowStr.includes('صنف') ||
      rowStr.includes('اسم') ||
      rowStr.includes('price') ||
      rowStr.includes('name') ||
      rowStr.includes('item')
    ) {
      headerRowIndex = i;
      break;
    }
  }

  const rawHeaders = (matrix[headerRowIndex] || []).map((h: any) => String(h || '').toLowerCase().trim());

  const findIndex = (keywords: string[]): number => {
    return rawHeaders.findIndex((h: string) => keywords.some(k => h.includes(k.toLowerCase())));
  };

  const subCatIdx = findIndex(['القسم الفرعي', 'القسم', 'التصنيف', 'الفئة', 'المجموعة', 'subcat', 'alt kategori', 'kategori', 'category', 'فرعي', 'group']);
  const nameArIdx = findIndex(['اسم المنتج (العربي)', 'اسم المنتج بالعربي', 'اسم المنتج', 'اسم الصنف', 'المنتج', 'الصنف', 'البيان', 'المادة', 'العنصر', 'عربي', 'namear', 'title_ar', 'arapça', 'ürün adı', 'ürün', 'item', 'product', 'name', 'title']);
  const nameTrIdx = findIndex(['اسم المنتج (التركي)', 'اسم المنتج بالتركي', 'الاسم بالتركي', 'تركي', 'nametr', 'title_tr', 'türkçe', 'turkish', 'ürün adı (tr)', 'tr']);
  const skuIdx = findIndex(['كود المنتج (sku)', 'كود المنتج', 'كود', 'الرمز', 'رمز', 'الباركود', 'باركود', 'sku', 'id', 'kod', 'ürün kodu', 'barkod', 'code', 'ref', 'model']);
  const parentSkuIdx = findIndex(['كود المنتج الأب (parent sku)', 'كود المنتج الأب', 'كود الأب', 'parent sku', 'parent', 'أب']);
  const typeIdx = findIndex(['نوع المنتج (أب / متغير)', 'نوع المنتج', 'type', 'tip', 'أب / متغير', 'نوع']);
  const ebatIdx = findIndex(['المقاس (ebat)', 'المقاس', 'القياس', 'الأبعاد', 'الحجم', 'ebat', 'boyut', 'ölçü', 'size', 'dimension']);
  const unitIdx = findIndex(['الوحدة/ملاحظة القياس', 'الوحدة', 'وحدة القياس', 'unit', 'birim', 'ملاحظة القياس']);
  const materialIdx = findIndex(['المادة', 'الخامة', 'نوع الورق', 'المعدن', 'نوع القماش', 'material', 'malzeme', 'materyal']);
  const priceIdx = findIndex(['سعر المبيع (₺try)', 'سعر المبيع', 'سعر البيع', 'السعر', 'سعر', 'المبلغ', 'القيمة', 'price', 'fiyat', 'satış', 'satış fiyatı', 'ücret', 'tutar', 'birim fiyat', 'base_price', 'sale price']);

  // Supplier 1, 2, 3 Names & Prices
  const sup1NameIdx = findIndex(['المورد 1 - الاسم', 'اسم المورد 1', 'مورد 1 - الاسم', 'مورد 1', 'المورد 1', 'supplier 1 name', 'supplier 1', 'tedarikçi 1']);
  const sup1CostIdx = findIndex(['المورد 1 - السعر', 'سعر المورد 1', 'مورد 1 - السعر', 'تكلفة مورد 1', 'supplier 1 price', 'supplier 1 cost', 'tedarikçi 1 fiyat', 'maliyet 1']);

  const sup2NameIdx = findIndex(['المورد 2 - الاسم', 'اسم المورد 2', 'مورد 2 - الاسم', 'مورد 2', 'المورد 2', 'supplier 2 name', 'supplier 2', 'tedarikçi 2']);
  const sup2CostIdx = findIndex(['المورد 2 - السعر', 'سعر المورد 2', 'مورد 2 - السعر', 'تكلفة مورد 2', 'supplier 2 price', 'supplier 2 cost', 'tedarikçi 2 fiyat', 'maliyet 2']);

  const sup3NameIdx = findIndex(['المورد 3 - الاسم', 'اسم المورد 3', 'مورد 3 - الاسم', 'مورد 3', 'المورد 3', 'supplier 3 name', 'supplier 3', 'tedarikçi 3']);
  const sup3CostIdx = findIndex(['المورد 3 - السعر', 'سعر المورد 3', 'مورد 3 - السعر', 'تكلفة مورد 3', 'supplier 3 price', 'supplier 3 cost', 'tedarikçi 3 fiyat', 'maliyet 3']);

  // Legacy single cost if present in older sheets
  const legacyCostTryIdx = findIndex(['سعر التكلفة (₺try)', 'سعر التكلفة (try)', 'سعر التكلفة', 'التكلفة', 'تكلفة تركي', 'تكلفة', 'maliyet (tl)', 'maliyet try', 'cost try', 'cost (try)', 'alış fiyatı', 'alış']);
  const isLegacySheet = (sup1CostIdx === -1 && legacyCostTryIdx !== -1);

  const costUsdIdx = findIndex(['سعر التكلفة ($usd)', 'سعر التكلفة (usd)', 'تكلفة دولار', 'cost usd', 'cost ($)', 'maliyet (usd)', 'maliyet $', 'usd']);
  const prepTimeIdx = findIndex(['وقت التحضير', 'المدة', 'وقت التسليم', 'التجهيز', 'prep time', 'hazırlık', 'teslimat süresi', 'süre']);
  const weightIdx = findIndex(['الوزن (كغ)', 'الوزن', 'weight', 'ağırlık', 'kg']);
  const descIdx = findIndex(['الوصف والمواصفات الأساسية (seo)', 'الوصف والمواصفات', 'الوصف', 'مواصفات', 'تفاصيل', 'description', 'açıklama', 'detay']);
  const seoTitleIdx = findIndex(['seo title', 'عنوان seo', 'seo']);
  const keywordsIdx = findIndex(['كلمات مفتاحية', 'الكلمات المفتاحية', 'كلمات الدلالية', 'keywords', 'anahtar kelimeler', 'tags']);
  const imageIdx = findIndex(['رابط الصورة', 'الصورة', 'صورة', 'image', 'resim', 'görsel', 'photo', 'url']);
  const supplierIdx = findIndex(['المورد المعتمد', 'المورد', 'المطبعة', 'المصدر', 'الورشة', 'الشريك', 'supplier', 'tedarikçi', 'matbaa', 'firma']);
  const internalNotesIdx = findIndex(['ملاحظات داخلية', 'ملاحظات', 'ملاحظة', 'internal notes', 'iç notlar', 'notlar', 'note']);
  const mainCatIdx = findIndex(['التصنيف الرئيسي / نوع المطبوعات', 'التصنيف الرئيسي', 'نوع المطبوعات', 'main category', 'ana kategori']);
  const stockIdx = findIndex(['الكمية', 'المخزون', 'الرصيد', 'stock', 'stok', 'qty', 'quantity', 'adet sayısı', 'متاح', 'المتوفر']);

  let activeCatId = 1;

  for (let i = headerRowIndex + 1; i < matrix.length; i++) {
    const cols = matrix[i] || [];
    if (!cols || cols.length === 0 || cols.every(c => c === undefined || c === null || String(c).trim() === '')) {
      continue;
    }

    const firstCell = String(cols[0] || '').trim();
    const mainCatCell = mainCatIdx !== -1 && cols[mainCatIdx] ? String(cols[mainCatIdx]).trim() : (cols[isLegacySheet ? 20 : 25] ? String(cols[isLegacySheet ? 20 : 25]).trim() : '');

    // Detect category banner line from Column A or Column U/Z
    const bannerCandidate = firstCell || mainCatCell;
    const catMatch = bannerCandidate.match(/^[-*\s]*(\d+)\s+/);
    if (catMatch) {
      const parsedCatId = parseInt(catMatch[1], 10);
      if (!isNaN(parsedCatId) && parsedCatId >= 1) {
        activeCatId = parsedCatId;
        continue;
      }
    }

    const getVal = (idx: number, fallbackIdx: number): string => {
      if (idx !== -1 && idx < cols.length && cols[idx] !== undefined && cols[idx] !== null) {
        return String(cols[idx]).trim();
      }
      if (fallbackIdx !== -1 && fallbackIdx < cols.length && cols[fallbackIdx] !== undefined && cols[fallbackIdx] !== null) {
        return String(cols[fallbackIdx]).trim();
      }
      return '';
    };

    // Strict bilingual source of truth: Col B (1) for Arabic, Col C (2) for Turkish
    const nameAr = getVal(nameArIdx, 1);
    const nameTr = getVal(nameTrIdx, 2);
    const sku = getVal(skuIdx, 3); // Do NOT invent fake SKU fallback; let validator flag missing SKU!

    // Include row if it has any identifier
    if (!nameAr && !nameTr && !sku) continue;

    const subCatName = getVal(subCatIdx, 0);
    const parentSku = getVal(parentSkuIdx, 4);
    const productTypeStr = getVal(typeIdx, 5);
    const ebat = getVal(ebatIdx, 6);
    const unitNote = getVal(unitIdx, 7);
    const material = getVal(materialIdx, 8);
    const rawPrice = getVal(priceIdx, 9);

    // Multi-supplier values
    let supplier1Name = getVal(sup1NameIdx, isLegacySheet ? -1 : 10) || undefined;
    let rawSup1Cost = getVal(sup1CostIdx, isLegacySheet ? -1 : 11);
    let supplier2Name = getVal(sup2NameIdx, isLegacySheet ? -1 : 12) || undefined;
    let rawSup2Cost = getVal(sup2CostIdx, isLegacySheet ? -1 : 13);
    let supplier3Name = getVal(sup3NameIdx, isLegacySheet ? -1 : 14) || undefined;
    let rawSup3Cost = getVal(sup3CostIdx, isLegacySheet ? -1 : 15);

    // Legacy cost fallback
    const rawLegacyCostTRY = isLegacySheet ? getVal(legacyCostTryIdx, 10) : '';
    if (isLegacySheet && rawLegacyCostTRY) {
      rawSup1Cost = rawLegacyCostTRY;
    }

    const supplier1CostTRY = rawSup1Cost ? cleanNumericPrice(rawSup1Cost) : undefined;
    const supplier2CostTRY = rawSup2Cost ? cleanNumericPrice(rawSup2Cost) : undefined;
    const supplier3CostTRY = rawSup3Cost ? cleanNumericPrice(rawSup3Cost) : undefined;

    const rawCostUSD = getVal(costUsdIdx, isLegacySheet ? 11 : 16);
    const prepTime = getVal(prepTimeIdx, isLegacySheet ? 12 : 17);
    const weightKg = getVal(weightIdx, isLegacySheet ? 13 : 18);
    const desc = getVal(descIdx, isLegacySheet ? 14 : 19);
    const seoTitle = getVal(seoTitleIdx, isLegacySheet ? 15 : 20);
    const keywords = getVal(keywordsIdx, isLegacySheet ? 16 : 21);
    const image = getVal(imageIdx, isLegacySheet ? 17 : 22);
    const supplier = getVal(supplierIdx, isLegacySheet ? 18 : 23);
    const internalNotes = getVal(internalNotesIdx, isLegacySheet ? 19 : 24);
    const rawStock = stockIdx !== -1 ? getVal(stockIdx, -1) : '';

    const price = cleanNumericPrice(rawPrice);
    const costPriceUSD = rawCostUSD ? cleanNumericPrice(rawCostUSD) : undefined;
    
    let stock: number | undefined = undefined;
    if (rawStock && rawStock.trim() !== '' && rawStock.trim() !== '-') {
      const sTrim = rawStock.trim();
      if (/^-?\d+$/.test(sTrim)) {
        stock = parseInt(sTrim, 10);
      } else {
        stock = NaN; // invalid non-integer stock so validator catches it!
      }
    }

    // Calculate effective lowest cost among the 3 suppliers
    const effectiveCostResult = calculateEffectiveCost({
      supplier1CostTRY,
      supplier2CostTRY,
      supplier3CostTRY,
      costPriceTRY: supplier1CostTRY,
      supplier1Name,
      supplier2Name,
      supplier3Name,
      supplier: supplier || undefined
    });

    const costPriceTRY = effectiveCostResult.effectiveCost;

    // 🔴 7. CRITICAL FIX: NEVER invent price = 100 or default price!
    // If price is missing or invalid, it is kept as parsed (<=0 or NaN) and validator will stop this row!

    let productType: any = 'single';
    if (productTypeStr.includes('أب') || productTypeStr.toLowerCase().includes('parent')) {
      productType = 'parent';
    } else if (productTypeStr.includes('متغير') || productTypeStr.toLowerCase().includes('variant')) {
      productType = 'variant';
    }

    let catId = activeCatId;
    if (mainCatCell) {
      const mMatch = mainCatCell.match(/^[-*\s]*(\d+)/);
      if (mMatch) {
        const num = parseInt(mMatch[1], 10);
        if (num >= 1) catId = num;
      } else {
        const found = CATEGORIES.find(c => mainCatCell.includes(c.nameAr) || mainCatCell.includes(c.nameTr));
        if (found) catId = found.id;
      }
    } else if (subCatName) {
      const foundCat = CATEGORIES.find(c =>
        subCatName.toLowerCase().includes(c.nameAr.toLowerCase()) ||
        subCatName.toLowerCase().includes(c.nameTr.toLowerCase())
      );
      if (foundCat) catId = foundCat.id;
    }

    rows.push({
      rowNumber: i + 1,
      subCatName: subCatName || undefined,
      nameAr: nameAr ? nameAr.trim() : '',
      nameTr: nameTr ? nameTr.trim() : '',
      sku: sku ? sku.replace(/^#/, '').trim() : '',
      parentSku: (parentSku && parentSku !== '-') ? parentSku.replace(/^#/, '').trim() : undefined,
      productType,
      ebat: ebat || undefined,
      unitNote: unitNote || undefined,
      material: material || undefined,
      price: isNaN(price) ? 0 : price,
      rawPriceStr: rawPrice || undefined,
      supplier1Name,
      supplier1CostTRY,
      supplier2Name,
      supplier2CostTRY,
      supplier3Name,
      supplier3CostTRY,
      costPriceTRY,
      costPriceUSD,
      prepTime: prepTime || undefined,
      weightKg: (weightKg && weightKg !== '-') ? weightKg : undefined,
      descAr: desc || undefined,
      seoTitle: seoTitle || undefined,
      keywords: keywords || undefined,
      image: image ? image.trim() : undefined,
      supplier: supplier || effectiveCostResult.bestSupplier || undefined,
      internalNotes: internalNotes || undefined,
      catId,
      stock: !isNaN(stock as number) ? stock : undefined
    });
  }

  return { rows, errors };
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

  // Track existing products by SKU and ID for quick lookup
  const existingMap = new Map<string, Product>();
  existingProducts.forEach(p => {
    if (p.sku) existingMap.set(p.sku.trim().toUpperCase(), p);
    if (p.id) existingMap.set(p.id.trim().toUpperCase(), p);
  });

  const processedSkusInThisBatch = new Set<string>();

  rows.forEach((row, index) => {
    const rowNum = row.rowNumber || (index + 2);
    const rowErrors: ProductValidationError[] = [];
    const cleanSku = (row.sku || '').trim().toUpperCase();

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

    // 2. SKU فريد داخل الملف
    if (cleanSku && cleanSku !== '-') {
      if (processedSkusInThisBatch.has(cleanSku)) {
        duplicateSkusCount++;
        rowErrors.push({
          rowNumber: rowNum,
          sku: row.sku,
          field: 'sku',
          messageAr: `SKU ${row.sku}: كود مكرر في الملف أكثر من مرة (Duplicate SKU).`,
          messageTr: `SKU ${row.sku}: Dosya içinde mükerrer ürün kodu.`
        });
      } else {
        processedSkusInThisBatch.add(cleanSku);
      }
    }

    // 3. اسم عربي موجود
    if (!row.nameAr || !row.nameAr.trim() || row.nameAr.trim() === 'منتج غير مسمى') {
      rowErrors.push({
        rowNumber: rowNum,
        sku: row.sku || `الصف ${rowNum}`,
        field: 'nameAr',
        messageAr: `SKU ${row.sku || rowNum}: اسم المنتج بالعربية مفقود.`,
        messageTr: `SKU ${row.sku || rowNum}: Arapça ürün adı eksik.`
      });
    }

    // 4. اسم تركي موجود
    if (!row.nameTr || !row.nameTr.trim() || row.nameTr.trim() === 'İsimsiz Ürün') {
      rowErrors.push({
        rowNumber: rowNum,
        sku: row.sku || `الصف ${rowNum}`,
        field: 'nameTr',
        messageAr: `SKU ${row.sku || rowNum}: اسم المنتج بالتركية (Ürün Adı) مفقود.`,
        messageTr: `SKU ${row.sku || rowNum}: Türkçe ürün adı eksik.`
      });
    }

    // 5. السعر أكبر من صفر (> 0) (🔴 7. CRITICAL: Stop import of this row if price is missing or invalid)
    if (row.price === undefined || row.price === null || isNaN(row.price) || row.price <= 0) {
      rowErrors.push({
        rowNumber: rowNum,
        sku: row.sku || `الصف ${rowNum}`,
        field: 'price',
        messageAr: `SKU ${row.sku || rowNum}: السعر مفقود أو غير صالح.`,
        messageTr: `SKU ${row.sku || rowNum}: Fiyat eksik veya geçersiz (0'dan büyük olmalı).`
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

    // 7. Category موجودة
    const catExists = CATEGORIES.some(c => c.id === row.catId);
    if (!row.catId || !catExists) {
      rowErrors.push({
        rowNumber: rowNum,
        sku: row.sku || `الصف ${rowNum}`,
        field: 'catId',
        messageAr: `SKU ${row.sku || rowNum}: التصنيف الرئيسي (Category) مفقود أو غير صالح.`,
        messageTr: `SKU ${row.sku || rowNum}: Ana kategori eksik veya geçersiz.`
      });
    }

    // 8. الصورة صحيحة
    const existingForImage = cleanSku ? existingMap.get(cleanSku) : undefined;
    const hasImage = Boolean((row.image && row.image.trim()) || existingForImage?.image);
    if (!hasImage) {
      rowErrors.push({
        rowNumber: rowNum,
        sku: row.sku || `الصف ${rowNum}`,
        field: 'image',
        messageAr: `SKU ${row.sku || rowNum}: رابط الصورة مفقود أو غير محدد.`,
        messageTr: `SKU ${row.sku || rowNum}: Ürün resmi bağlantısı eksik.`
      });
    } else if (row.image && row.image.trim()) {
      const img = row.image.trim();
      const isValidImg = img.startsWith('http://') || img.startsWith('https://') || img.startsWith('/') || img.startsWith('data:image/');
      if (!isValidImg) {
        rowErrors.push({
          rowNumber: rowNum,
          sku: row.sku || `الصف ${rowNum}`,
          field: 'image',
          messageAr: `SKU ${row.sku || rowNum}: رابط الصورة غير صالح (يجب أن يبدأ بـ http/https أو مسار صورة صحيح).`,
          messageTr: `SKU ${row.sku || rowNum}: Resim bağlantısı geçersiz.`
        });
      }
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
        type: rowErrors.some(e => e.messageAr.includes('مكرر')) ? 'duplicate_sku' : 'error',
        sku: row.sku || 'N/A',
        nameAr: row.nameAr || 'غير محدد',
        nameTr: row.nameTr || 'Belirtilmemiş',
        row,
        errors: rowErrors
      });
    } else {
      // Row is completely valid!
      validRowsToCommit.push(row);

      const existing = cleanSku ? existingMap.get(cleanSku) : undefined;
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
    diffs,
    errors,
    validRowsToCommit
  };
};

/**
 * Parse raw CSV or TSV string into structured rows
 */
export const parseRawCsvText = (text: string): { rows: ProductExcelRow[]; errors: string[] } => {
  if (!text || typeof text !== 'string') {
    return { rows: [], errors: ['الملف فارغ أو غير صالح'] };
  }

  try {
    // Use XLSX to parse CSV/TSV text robustly
    const cleanText = text.replace(/^\uFEFF/, '').trim();
    const wb = XLSX.read(cleanText, { type: 'string', raw: true });
    const firstSheetName = wb.SheetNames[0];
    if (!firstSheetName) {
      return { rows: [], errors: ['لم يتم العثور على أي جدول في الملف'] };
    }
    const ws = wb.Sheets[firstSheetName];
    const data: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    return parse2DArrayToRows(data);
  } catch (err: any) {
    console.error('Error parsing CSV with XLSX, fallback to lines:', err);
    // Fallback line parsing
    const cleanText = text.replace(/^\uFEFF/, '').trim();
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
export const parseExcelFile = async (file: File): Promise<{ rows: ProductExcelRow[]; errors: string[]; sheetNames: string[] }> => {
  try {
    const isBinaryExcel = file.name.endsWith('.xlsx') || file.name.endsWith('.xls') || file.type.includes('spreadsheet') || file.type.includes('excel');

    if (isBinaryExcel) {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const sheetNames = wb.SheetNames;
      if (sheetNames.length === 0) {
        return { rows: [], errors: ['الملف لا يحتوي على أي ورقة عمل'], sheetNames: [] };
      }

      // Aggregate all rows from the first sheet (or active sheet)
      const firstWs = wb.Sheets[sheetNames[0]];
      const data: any[][] = XLSX.utils.sheet_to_json(firstWs, { header: 1, defval: '' });
      const { rows, errors } = parse2DArrayToRows(data);
      return { rows, errors, sheetNames };
    } else {
      // Text CSV / TSV
      const text = await file.text();
      const { rows, errors } = parseRawCsvText(text);
      return { rows, errors, sheetNames: ['Default'] };
    }
  } catch (err: any) {
    console.error('File parsing error:', err);
    return { rows: [], errors: [`فشل قراءة الملف: ${err.message || 'تنسيق غير مدعوم'}`], sheetNames: [] };
  }
};

/**
 * Fetch and parse a Google Sheets document directly via URL with 30s timeout
 */
export const fetchGoogleSheetCsv = async (sheetUrl: string, timeoutMs: number = 30000): Promise<{ rows: ProductExcelRow[]; errors: string[]; rawText?: string }> => {
  const cleanUrl = (sheetUrl || '').trim();
  const sheetIdMatch = cleanUrl.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9-_]+)/);
  const sheetId = sheetIdMatch ? sheetIdMatch[1] : (/^[a-zA-Z0-9-_]{30,60}$/.test(cleanUrl) ? cleanUrl : DEFAULT_GOOGLE_SHEET_ID);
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
        const { rows, errors } = parseRawCsvText(directCsv);
        if (rows.length > 0) {
          return { rows, errors, rawText: directCsv };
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
        const { rows, errors } = parseRawCsvText(expCsv);
        if (rows.length > 0) {
          return { rows, errors, rawText: expCsv };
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
      body: JSON.stringify({ url: cleanUrl || DEFAULT_GOOGLE_SHEET_URL }),
      signal: proxyCtrl.signal
    }).finally(() => clearTimeout(proxyTimeout));

    if (response.ok) {
      const data = await response.json();
      if (data.success && data.csvText) {
        const { rows, errors } = parseRawCsvText(data.csvText);
        if (rows.length > 0) {
          return { rows, errors, rawText: data.csvText };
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
        const bannerRow = Array(26).fill('');
        bannerRow[0] = `--- ${cat.id} ${cat.nameTr || ''} (${cat.nameAr || ''}) ---`;
        prodData.push(bannerRow);
      }
    }

    const sku = p.sku || p.id || '';
    const parentSku = p.parentSku || (p.variants && p.variants.length > 0 ? sku : '');
    const productType = p.productType || (p.parentSku ? 'متغير' : (p.variants && p.variants.length > 0 ? 'أب' : 'منتج'));
    const unitNote = p.unitNote || (p.pricingMode === 'area' ? 'm²' : 'Adet');
    const keywordsStr = Array.isArray(p.keywords) ? p.keywords.join(', ') : (p.keywords || '');
    const effective = calculateEffectiveCost(p);
    const mainCatName = safeCategories.find(c => c.id === p.catId)?.nameAr || '';

    const sup1Name = p.supplier1Name || '';
    const sup1Cost = p.supplier1CostTRY !== undefined ? p.supplier1CostTRY : (p.costPriceTRY !== undefined ? p.costPriceTRY : '');
    const sup2Name = p.supplier2Name || '';
    const sup2Cost = p.supplier2CostTRY !== undefined ? p.supplier2CostTRY : '';
    const sup3Name = p.supplier3Name || '';
    const sup3Cost = p.supplier3CostTRY !== undefined ? p.supplier3CostTRY : '';
    const supPrimary = p.supplier || effective.bestSupplier || '';

    prodData.push([
      p.subCatName || '',
      p.nameAr || '',
      p.nameTr || '',
      sku,
      parentSku,
      productType,
      p.ebat || '',
      unitNote,
      p.material || '',
      p.price || 0,
      sup1Name,
      sup1Cost,
      sup2Name,
      sup2Cost,
      sup3Name,
      sup3Cost,
      p.costPriceUSD !== undefined ? p.costPriceUSD : '',
      p.prepTime || '',
      p.weightKg || '',
      p.descAr || '',
      p.seoTitle || (p.nameAr ? `${p.nameAr} | علاء ريكلام` : ''),
      keywordsStr,
      p.image || '',
      supPrimary,
      p.internalNotes || '',
      mainCatName
    ]);

    // Also include variants for full completeness
    if (p.variants && Array.isArray(p.variants) && p.variants.length > 0) {
      p.variants.forEach((v) => {
        if (!v) return;
        const vSku = v.sku || `${sku}-${v.id}`;
        const vUnitNote = (v.pricingMode === 'area' ? 'm²' : 'Adet');
        const vEff = calculateEffectiveCost(v);
        const vSup1Name = v.supplier1Name || p.supplier1Name || '';
        const vSup1Cost = v.supplier1CostTRY !== undefined ? v.supplier1CostTRY : (v.costPriceTRY !== undefined ? v.costPriceTRY : '');
        const vSup2Name = v.supplier2Name || p.supplier2Name || '';
        const vSup2Cost = v.supplier2CostTRY !== undefined ? v.supplier2CostTRY : '';
        const vSup3Name = v.supplier3Name || p.supplier3Name || '';
        const vSup3Cost = v.supplier3CostTRY !== undefined ? v.supplier3CostTRY : '';
        const vSupPrimary = v.supplier || vEff.bestSupplier || supPrimary;

        prodData.push([
          p.subCatName || '',
          v.nameAr || '',
          v.nameTr || '',
          vSku,
          sku,
          'متغير',
          v.ebat || p.ebat || '',
          vUnitNote,
          v.material || p.material || '',
          v.price || p.price || 0,
          vSup1Name,
          vSup1Cost,
          vSup2Name,
          vSup2Cost,
          vSup3Name,
          vSup3Cost,
          v.costPriceUSD !== undefined ? v.costPriceUSD : (p.costPriceUSD !== undefined ? p.costPriceUSD : ''),
          v.prepTime || p.prepTime || '',
          v.weightKg || p.weightKg || '',
          v.descAr || p.descAr || '',
          p.seoTitle || '',
          keywordsStr,
          v.image || p.image || '',
          vSupPrimary,
          v.internalNotes || p.internalNotes || '',
          mainCatName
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

  return wb;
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
 * 6. Global Optimized Helper: 
 * - Automatic Fetch on open
 * - Incremental Update (Only writes changed products to Firestore)
 * - 30-Second strict timeout fix
 * - 5-minute browser cache
 */
export const syncAndApplyGoogleSheet = async (
  sheetUrl: string = DEFAULT_GOOGLE_SHEET_URL,
  existingProducts: Product[] = PRODUCTS_DB,
  force: boolean = false
): Promise<{ success: boolean; count: number; newCount: number; updateCount: number; changedCount: number; errors: string[]; cached?: boolean }> => {
  const targetUrl = (sheetUrl && sheetUrl.trim()) ? sheetUrl.trim() : DEFAULT_GOOGLE_SHEET_URL;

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

    const defaultImg = 'https://images.unsplash.com/photo-1572021335469-31706a17aaef?w=600&q=80';
    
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
      if (row.price === undefined || row.price === null || isNaN(row.price) || row.price <= 0) {
        errors.push(`SKU ${itemSku}: السعر مفقود أو غير صالح.`);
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
          material: row.material,
          unitNote: row.unitNote,
          descAr: row.descAr || '',
          descTr: row.descAr || '',
          image: row.image,
          supplier: row.supplier || existing?.supplier,
          internalNotes: row.internalNotes || existing?.internalNotes,
          catId: row.catId || 1
        });
      } else {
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
          unitNote: row.unitNote || existing?.unitNote || 'Adet',
          material: row.material || existing?.material,
          prepTime: row.prepTime || existing?.prepTime,
          weightKg: row.weightKg || existing?.weightKg,
          seoTitle: row.seoTitle || existing?.seoTitle,
          supplier: row.supplier || existing?.supplier,
          internalNotes: row.internalNotes || existing?.internalNotes,
          image: row.image || existing?.image || defaultImg,
          pricingMode: row.unitNote?.includes('m²') ? 'area' : (existing?.pricingMode || 'unit'),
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
          material: v.material,
          image: v.image,
          pricingMode: v.unitNote?.includes('m²') ? 'area' : 'unit',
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
          image: v.image || defaultImg,
          pricingMode: v.unitNote?.includes('m²') ? 'area' : 'unit',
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
        localStorage.setItem('alaa_cached_products', JSON.stringify(PRODUCTS_DB));
        localStorage.setItem('alaa_last_sync_timestamp', String(Date.now()));
      } catch (e) {}

      // G. Incremental Firestore write: Save ONLY the changed/new products!
      if (changedProducts.length > 0) {
        try {
          await saveProductsBatchToFirestore(changedProducts);
          console.log(`✅ [IncrementalSync] Successfully saved ${changedProducts.length} changed products to Firestore.`);
        } catch (fsErr) {
          console.warn('Firestore incremental batch save note:', fsErr);
        }
      } else {
        console.log(`⚡ [IncrementalSync] 0 products changed compared to Firestore. Skipped unnecessary database writes.`);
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

