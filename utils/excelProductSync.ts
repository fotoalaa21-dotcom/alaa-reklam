import * as XLSX from 'xlsx';
import { Product, Variant, Category, Order, User } from '../types';
import { CATEGORIES, PRODUCTS_DB } from '../constants';
import { saveProductsBatchToFirestore, saveProductToFirestore, deleteCategoryProductsFromFirestore } from '../firebaseService';

export const DEFAULT_GOOGLE_SHEET_ID = '1bQvsUq_bCHiv1hv8Oks5DbTt13vjLkKVaIjJQ1Rkg0s';
export const DEFAULT_GOOGLE_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1bQvsUq_bCHiv1hv8Oks5DbTt13vjLkKVaIjJQ1Rkg0s/edit';

export interface ProductExcelRow {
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
  'سعر التكلفة (₺TRY)', // K: Cost Price TRY
  'سعر التكلفة ($USD)', // L: Cost Price USD
  'وقت التحضير', // M: Prep Time
  'الوزن (كغ)', // N: Weight kg
  'الوصف والمواصفات الأساسية (SEO)', // O: Description / SEO
  'SEO Title', // P: SEO Title
  'كلمات مفتاحية', // Q: Keywords
  'رابط الصورة', // R: Image URL
  'المورد', // S: Supplier
  'ملاحظات داخلية', // T: Internal Notes
  'التصنيف الرئيسي / نوع المطبوعات' // U: Main Category
];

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
 * Generate binary XLSX Blob from products list matching the exact 20 columns.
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
        const bannerRow = Array(20).fill('');
        bannerRow[0] = `--- ${cat.id} ${cat.nameTr} (${cat.nameAr}) ---`;
        data.push(bannerRow);
      }
    }

    const sku = p.sku || p.id || '';
    const parentSku = p.parentSku || (p.variants && p.variants.length > 0 ? sku : '');
    const productType = p.productType || (p.parentSku ? 'متغير' : (p.variants && p.variants.length > 0 ? 'أب' : 'منتج'));
    const unitNote = p.unitNote || (p.pricingMode === 'area' ? 'm²' : 'Adet');
    const keywordsStr = Array.isArray(p.keywords) ? p.keywords.join(', ') : (p.keywords || '');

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
      p.costPriceTRY !== undefined ? p.costPriceTRY : '',
      p.costPriceUSD !== undefined ? p.costPriceUSD : '',
      p.prepTime || '',
      p.weightKg || '',
      p.descAr || '',
      p.seoTitle || (p.nameAr ? `${p.nameAr} | علاء ريكلام` : ''),
      keywordsStr,
      p.image || '',
      p.supplier || '',
      p.internalNotes || ''
    ]);

    // Sub-variants if any
    if (p.variants && p.variants.length > 0) {
      p.variants.forEach((v) => {
        const vSku = v.sku || `${sku}-${v.id}`;
        const vUnitNote = (v.pricingMode === 'area' ? 'm²' : 'Adet');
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
          v.costPriceTRY !== undefined ? v.costPriceTRY : '',
          v.costPriceUSD !== undefined ? v.costPriceUSD : '',
          p.prepTime || '',
          p.weightKg || '',
          v.descAr || p.descAr || '',
          p.seoTitle || '',
          keywordsStr,
          p.image || '',
          v.supplier || p.supplier || '',
          v.internalNotes || p.internalNotes || ''
        ]);
      });
    }
  });

  const ws = XLSX.utils.aoa_to_sheet(data);

  // Set column widths for comfortable viewing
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
    { wch: 14 }, // Cost TRY
    { wch: 14 }, // Cost USD
    { wch: 14 }, // Prep Time
    { wch: 12 }, // Weight
    { wch: 30 }, // Description
    { wch: 25 }, // SEO Title
    { wch: 20 }, // Keywords
    { wch: 25 }, // Image URL
    { wch: 18 }, // Supplier
    { wch: 25 }, // Notes
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'المنتجات والأسعار');

  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
};

/**
 * Generate CSV string from the products list matching the exact 20 columns.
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
        const bannerRow = Array(20).fill('""');
        bannerRow[0] = escapeCsv(`${cat.id} ${cat.nameTr} (${cat.nameAr})`);
        rows.push(bannerRow.join(','));
      }
    }

    const sku = p.sku || p.id || '';
    const parentSku = p.parentSku || (p.variants && p.variants.length > 0 ? sku : '');
    const productType = p.productType || (p.parentSku ? 'متغير' : (p.variants && p.variants.length > 0 ? 'أب' : 'منتج'));
    const unitNote = p.unitNote || (p.pricingMode === 'area' ? 'm²' : 'Adet');
    const keywordsStr = Array.isArray(p.keywords) ? p.keywords.join(', ') : (p.keywords || '');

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
      escapeCsv(p.costPriceTRY !== undefined ? p.costPriceTRY : ''),
      escapeCsv(p.costPriceUSD !== undefined ? `${p.costPriceUSD} $` : ''),
      escapeCsv(p.prepTime || ''),
      escapeCsv(p.weightKg || ''),
      escapeCsv(p.descAr || ''),
      escapeCsv(p.seoTitle || (p.nameAr ? `${p.nameAr} | علاء ريكلام` : '')),
      escapeCsv(keywordsStr),
      escapeCsv(p.image || ''),
      escapeCsv(p.supplier || ''),
      escapeCsv(p.internalNotes || '')
    ];
    rows.push(mainRow.join(','));

    if (p.variants && p.variants.length > 0) {
      p.variants.forEach((v) => {
        const vSku = v.sku || `${sku}-${v.id}`;
        const vUnitNote = (v.pricingMode === 'area' ? 'm²' : 'Adet');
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
          escapeCsv(v.costPriceTRY !== undefined ? v.costPriceTRY : ''),
          escapeCsv(v.costPriceUSD !== undefined ? `${v.costPriceUSD} $` : ''),
          escapeCsv(p.prepTime || ''),
          escapeCsv(p.weightKg || ''),
          escapeCsv(v.descAr || p.descAr || ''),
          escapeCsv(p.seoTitle || ''),
          escapeCsv(keywordsStr),
          escapeCsv(p.image || ''),
          escapeCsv(v.supplier || p.supplier || ''),
          escapeCsv(v.internalNotes || p.internalNotes || '')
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
  const costTryIdx = findIndex(['سعر التكلفة (₺try)', 'سعر التكلفة (try)', 'سعر التكلفة', 'التكلفة', 'تكلفة تركي', 'تكلفة', 'maliyet (tl)', 'maliyet try', 'maliyet', 'cost try', 'cost (try)', 'alış fiyatı', 'alış']);
  const costUsdIdx = findIndex(['سعر التكلفة ($usd)', 'سعر التكلفة (usd)', 'تكلفة دولار', 'cost usd', 'cost ($)', 'maliyet (usd)', 'maliyet $', 'usd']);
  const prepTimeIdx = findIndex(['وقت التحضير', 'المدة', 'وقت التسليم', 'التجهيز', 'prep time', 'hazırlık', 'teslimat süresi', 'süre']);
  const weightIdx = findIndex(['الوزن (كغ)', 'الوزن', 'weight', 'ağırlık', 'kg']);
  const descIdx = findIndex(['الوصف والمواصفات الأساسية (seo)', 'الوصف والمواصفات', 'الوصف', 'مواصفات', 'تفاصيل', 'description', 'açıklama', 'detay']);
  const seoTitleIdx = findIndex(['seo title', 'عنوان seo', 'seo']);
  const keywordsIdx = findIndex(['كلمات مفتاحية', 'الكلمات المفتاحية', 'كلمات الدلالية', 'keywords', 'anahtar kelimeler', 'tags']);
  const imageIdx = findIndex(['رابط الصورة', 'الصورة', 'صورة', 'image', 'resim', 'görsel', 'photo', 'url']);
  const supplierIdx = findIndex(['المورد', 'المطبعة', 'المصدر', 'الورشة', 'الشريك', 'supplier', 'tedarikçi', 'matbaa', 'firma']);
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
    const mainCatCell = mainCatIdx !== -1 && cols[mainCatIdx] ? String(cols[mainCatIdx]).trim() : (cols[20] ? String(cols[20]).trim() : '');

    // Detect category banner line from Column A or Column U
    const bannerCandidate = firstCell || mainCatCell;
    const catMatch = bannerCandidate.match(/^[-*\s]*(\d+)\s+/);
    if (catMatch) {
      const parsedCatId = parseInt(catMatch[1], 10);
      if (!isNaN(parsedCatId) && parsedCatId >= 1 && parsedCatId <= 30) {
        activeCatId = parsedCatId;
        continue;
      }
    }

    const getVal = (idx: number, fallbackIdx: number): string => {
      if (idx !== -1 && idx < cols.length && cols[idx] !== undefined && cols[idx] !== null) {
        return String(cols[idx]).trim();
      }
      if (fallbackIdx < cols.length && cols[fallbackIdx] !== undefined && cols[fallbackIdx] !== null) {
        return String(cols[fallbackIdx]).trim();
      }
      return '';
    };

    // Strict bilingual source of truth: Col B (1) for Arabic, Col C (2) for Turkish
    const nameAr = getVal(nameArIdx, 1);
    const nameTr = getVal(nameTrIdx, 2);
    const sku = getVal(skuIdx, 3) || `SKU-${activeCatId}-${i}`;

    // Include row if it has a name or SKU
    if (!nameAr && !nameTr && !sku) continue;

    const subCatName = getVal(subCatIdx, 0);
    const parentSku = getVal(parentSkuIdx, 4);
    const productTypeStr = getVal(typeIdx, 5);
    const ebat = getVal(ebatIdx, 6);
    const unitNote = getVal(unitIdx, 7);
    const material = getVal(materialIdx, 8);
    const rawPrice = getVal(priceIdx, 9);
    const rawCostTRY = getVal(costTryIdx, 10);
    const rawCostUSD = getVal(costUsdIdx, 11);
    const prepTime = getVal(prepTimeIdx, 12);
    const weightKg = getVal(weightIdx, 13);
    const desc = getVal(descIdx, 14); // Column O used for both languages
    const seoTitle = getVal(seoTitleIdx, 15);
    const keywords = getVal(keywordsIdx, 16);
    const image = getVal(imageIdx, 17);
    const supplier = getVal(supplierIdx, 18);
    const internalNotes = getVal(internalNotesIdx, 19);
    const rawStock = stockIdx !== -1 ? getVal(stockIdx, -1) : '';

    let price = cleanNumericPrice(rawPrice);
    const costPriceTRY = rawCostTRY ? cleanNumericPrice(rawCostTRY) : undefined;
    const costPriceUSD = rawCostUSD ? cleanNumericPrice(rawCostUSD) : undefined;
    const stock = rawStock ? parseInt(rawStock.replace(/\D/g, ''), 10) : undefined;

    // Guarantee selling price is NEVER 0
    if (price <= 0) {
      if (costPriceTRY && costPriceTRY > 0) {
        price = Math.round(costPriceTRY * 1.5);
      } else if (costPriceUSD && costPriceUSD > 0) {
        price = Math.round(costPriceUSD * 35 * 1.5);
      } else {
        price = 100;
      }
    }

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
        if (num >= 1 && num <= 30) catId = num;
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
      subCatName: subCatName || undefined,
      nameAr: nameAr || nameTr || 'منتج غير مسمى',
      nameTr: nameTr || nameAr || 'İsimsiz Ürün',
      sku: sku.replace(/^#/, '').trim(),
      parentSku: (parentSku && parentSku !== '-') ? parentSku.replace(/^#/, '').trim() : undefined,
      productType,
      ebat: ebat || undefined,
      unitNote: unitNote || undefined,
      material: material || undefined,
      price,
      costPriceTRY,
      costPriceUSD,
      prepTime: prepTime || undefined,
      weightKg: (weightKg && weightKg !== '-') ? weightKg : undefined,
      descAr: desc || undefined,
      seoTitle: seoTitle || undefined,
      keywords: keywords || undefined,
      image: image && image.startsWith('http') ? image : undefined,
      supplier: supplier || undefined,
      internalNotes: internalNotes || undefined,
      catId,
      stock: !isNaN(stock as number) ? stock : undefined
    });
  }

  return { rows, errors };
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
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    // 1. First attempt: Use robust server proxy
    try {
      const response = await fetch('/api/proxy-sheet-csv', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: sheetUrl }),
        signal: controller.signal
      });

      const data = await response.json();
      if (response.ok && data.success && data.csvText) {
        clearTimeout(timeoutId);
        const { rows, errors } = parseRawCsvText(data.csvText);
        return { rows, errors, rawText: data.csvText };
      }
    } catch (proxyErr: any) {
      if (proxyErr.name === 'AbortError') {
        clearTimeout(timeoutId);
        return { rows: [], errors: ['⚠️ استغرقت المزامنة أكثر من 30 ثانية وتم إلغاؤها لتجنب تعليق النظام'] };
      }
      console.warn('Proxy fetch note:', proxyErr);
    }

    // 2. Client-side Fallback: Try direct GViz CSV URL in browser
    const cleanUrl = sheetUrl.trim();
    const sheetIdMatch = cleanUrl.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9-_]+)/);
    if (sheetIdMatch) {
      const sheetId = sheetIdMatch[1];
      const gidMatch = cleanUrl.match(/[#&?]gid=([0-9]+)/);
      const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '';
      try {
        const directResp = await fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${gidParam}`, {
          signal: controller.signal
        });
        if (directResp.ok) {
          const directCsv = await directResp.text();
          if (directCsv && directCsv.trim().length > 0 && !directCsv.includes('<!DOCTYPE html')) {
            clearTimeout(timeoutId);
            const { rows, errors } = parseRawCsvText(directCsv);
            return { rows, errors, rawText: directCsv };
          }
        }
      } catch (clientErr: any) {
        if (clientErr.name === 'AbortError') {
          clearTimeout(timeoutId);
          return { rows: [], errors: ['⚠️ استغرقت المزامنة أكثر من 30 ثانية وتم إلغاؤها لتجنب تعليق النظام'] };
        }
      }
    }

    clearTimeout(timeoutId);
    return { rows: [], errors: ['فشل الاتصال بجدول بيانات Google'] };
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      return { rows: [], errors: ['⚠️ استغرقت المزامنة أكثر من 30 ثانية وتم إلغاؤها لتجنب تعليق النظام'] };
    }
    console.error('Fetch Google Sheet error:', err);
    return { rows: [], errors: [`حدث خطأ أثناء جلب جدول جوجل: ${err.message || 'خطأ في الشبكة'}`] };
  }
};

/**
 * 2. Generate Orders XLSX Blob (سجل الطلبات والمبيعات)
 */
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
 * 5. Generate Master Business Backup XLSX (ملف إكسل الأعمال الشامل 4 في 1)
 */
export const generateMasterBusinessBackupXlsx = (
  products: Product[] = PRODUCTS_DB,
  orders: Order[] = [],
  users: User[] = [],
  expenses: any[] = [],
  categories: Category[] = CATEGORIES
): Blob => {
  const wb = XLSX.utils.book_new();

  // Tab 1: Products
  const prodData: any[][] = [EXCEL_COLUMNS];
  products.forEach(p => {
    prodData.push([
      p.subCatName || '',
      p.nameAr || '',
      p.nameTr || '',
      p.sku || p.id || '',
      p.parentSku || '',
      p.productType || 'منتج',
      p.ebat || '',
      p.unitNote || 'Adet',
      p.material || '',
      p.price || 0,
      p.costPriceTRY !== undefined ? p.costPriceTRY : '',
      p.costPriceUSD !== undefined ? p.costPriceUSD : '',
      p.prepTime || '',
      p.weightKg || '',
      p.descAr || '',
      p.seoTitle || '',
      Array.isArray(p.keywords) ? p.keywords.join(', ') : (p.keywords || ''),
      p.image || '',
      p.supplier || '',
      p.internalNotes || ''
    ]);
  });
  const wsProd = XLSX.utils.aoa_to_sheet(prodData);
  XLSX.utils.book_append_sheet(wb, wsProd, '1- المنتجات والأسعار');

  // Tab 2: Orders
  const orderHeaders = [
    'رقم الطلب', 'اسم العميل', 'رقم الهاتف', 'البريد', 'المدينة', 'العنوان',
    'التاريخ', 'حالة الطلب', 'حالة الدفع', 'الأصناف', 'الإجمالي (₺)', 'المندوب', 'ملاحظات'
  ];
  const orderData: any[][] = [orderHeaders];
  orders.forEach(o => {
    const summary = (o.items || []).map(i => `${i.productName} (x${i.quantity})`).join(', ');
    orderData.push([
      o.id, o.customerName, o.customerPhone, o.customerEmail || '', o.city || '', o.detailedAddress || '',
      o.date, o.status, o.paymentStatus, summary, o.totalAmount, o.driverName || '', o.note || ''
    ]);
  });
  const wsOrder = XLSX.utils.aoa_to_sheet(orderData);
  XLSX.utils.book_append_sheet(wb, wsOrder, '2- الطلبات والمبيعات');

  // Tab 3: Customers
  const userHeaders = ['المعرف', 'اسم العميل', 'الهاتف', 'البريد', 'المدينة', 'العنوان', 'تاريخ الانضمام', 'النوع'];
  const userData: any[][] = [userHeaders];
  users.forEach(u => {
    userData.push([u.id, u.name, u.phone, u.email, u.city || '', u.address || '', u.createdAt || '', u.isAdmin ? 'مدير' : 'عميل']);
  });
  const wsUser = XLSX.utils.aoa_to_sheet(userData);
  XLSX.utils.book_append_sheet(wb, wsUser, '3- العملاء والمستخدمين');

  // Tab 4: Expenses & Suppliers
  const expHeaders = ['الكود', 'التاريخ', 'التصنيف', 'البيان', 'المورد', 'المبلغ (₺TRY)'];
  const expData: any[][] = [expHeaders];
  if (expenses.length > 0) {
    expenses.forEach((e, idx) => expData.push([e.id || `EXP-${idx+1}`, e.date, e.category, e.description, e.supplier, e.amountTRY || e.amount]));
  } else {
    products.filter(p => p.supplier).forEach((p, idx) => {
      expData.push([`SUP-${idx+1}`, new Date().toISOString().split('T')[0], 'تكلفة خامات ومنتجات', p.nameAr, p.supplier, p.costPriceTRY || 0]);
    });
  }
  const wsExp = XLSX.utils.aoa_to_sheet(expData);
  XLSX.utils.book_append_sheet(wb, wsExp, '4- المشتريات والمصروفات');

  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
};

/**
 * Helper to check if a product has changed compared to its existing version (Incremental Update Engine)
 */
export const hasProductChanged = (newP: Product, oldP?: Product): boolean => {
  if (!oldP) return true;
  if (newP.nameAr !== oldP.nameAr) return true;
  if (newP.nameTr !== oldP.nameTr) return true;
  if (Number(newP.price || 0) !== Number(oldP.price || 0)) return true;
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
    // A. Clean Category 1 if forced
    try {
      if (force) {
        await deleteCategoryProductsFromFirestore(1);
      }
    } catch (cleanErr) {
      console.warn('Note on pre-sync Category 1 cleanup:', cleanErr);
    }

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

      const finalPrice = row.price > 0 ? row.price : (existing?.price && existing.price > 0 ? existing.price : 100);

      if (isVariant && cleanParentSku) {
        rawVariants.push({
          id: itemSku,
          sku: itemSku,
          parentSku: cleanParentSku,
          nameAr: row.nameAr,
          nameTr: row.nameTr,
          price: finalPrice,
          costPriceTRY: row.costPriceTRY,
          costPriceUSD: row.costPriceUSD,
          ebat: row.ebat,
          material: row.material,
          unitNote: row.unitNote,
          descAr: row.descAr || '',
          descTr: row.descAr || '',
          image: row.image,
          supplier: row.supplier,
          internalNotes: row.internalNotes,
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
      reject(new Error('⚠️ استغرقت المزامنة أكثر من 30 ثانية وتم إلغاؤها لتجنب تعليق النظام'));
    }, 30000);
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

