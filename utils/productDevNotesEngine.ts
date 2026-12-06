import { Product } from '../types';
import { getProductSubFolderTitleAr } from './productFolderGrouping';
import { isMarketBestsellerProduct } from './productPricingHelper';

export interface ClothingSizeOption {
  code: string;
  labelAr: string;
  labelTr: string;
  labelEn: string;
  isMix?: boolean;
}

export const DEFAULT_APPAREL_SIZE_OPTIONS: ClothingSizeOption[] = [
  { code: 'S', labelAr: 'S', labelTr: 'S', labelEn: 'S' },
  { code: 'M', labelAr: 'M', labelTr: 'M', labelEn: 'M' },
  { code: 'L', labelAr: 'L', labelTr: 'L', labelEn: 'L' },
  { code: 'XL', labelAr: 'XL', labelTr: 'XL', labelEn: 'XL' },
  { code: '2XL', labelAr: '2XL', labelTr: '2XL', labelEn: '2XL' },
  { code: '3XL', labelAr: '3XL', labelTr: '3XL', labelEn: '3XL' },
  {
    code: 'MIX',
    labelAr: 'تشكيلة قياسات (تُحدد بالملاحظات)',
    labelTr: 'Karışık Beden (Notlarda Belirtin)',
    labelEn: 'Mixed Sizes (Specify in Notes)',
    isMix: true,
  },
];

export const DEFAULT_COMMERCIAL_COLORS: Array<{ code: string; labelAr: string; labelTr: string; hex: string }> = [
  { code: 'أبيض', labelAr: 'أبيض', labelTr: 'Beyaz', hex: '#ffffff' },
  { code: 'أسود', labelAr: 'أسود', labelTr: 'Siyah', hex: '#1e293b' },
  { code: 'كحلي', labelAr: 'كحلي', labelTr: 'Lacivert', hex: '#1e3a8a' },
  { code: 'رمادي', labelAr: 'رمادي', labelTr: 'Gri', hex: '#64748b' },
  { code: 'أحمر', labelAr: 'أحمر', labelTr: 'Kırmızı', hex: '#dc2626' },
  { code: 'أزرق ملكي', labelAr: 'أزرق ملكي', labelTr: 'Saks Mavisi', hex: '#2563eb' },
  { code: 'برتقالي', labelAr: 'برتقالي', labelTr: 'Turuncu', hex: '#ea580c' },
  { code: 'ذهبي', labelAr: 'ذهبي', labelTr: 'Altın', hex: '#d97706' },
  { code: 'فضي', labelAr: 'فضي', labelTr: 'Gümüş', hex: '#94a3b8' },
];

export interface ParsedDevNotesDirectives {
  /** Whether to show the clothing/size selector (S..3XL or custom sizes from devNotes) */
  enableSizes: boolean;
  /** Size options resolved from devNotes (or default S..3XL + MIX) */
  sizeOptions: ClothingSizeOption[];
  /** Whether devNotes explicitly activates the m² Width x Height Area Calculator */
  enableAreaCalculator: boolean;
  /** Whether devNotes activates an interactive color selector */
  enableColors: boolean;
  /** Color options resolved from devNotes */
  colorOptions: Array<{ code: string; labelAr: string; labelTr: string; hex?: string }>;
  /** Whether devNotes activates a custom text / name engraving input field */
  enableCustomTextInput: boolean;
  /** Placeholder/label for the custom text input */
  customTextPromptAr: string;
  customTextPromptTr: string;
}

/**
 * Detects whether a product is wearable sized apparel (T-shirts, polos, shirts, hoodies, sweaters, vests, jackets, overalls/workwear, sports jerseys)
 * strictly excluding free-size/non-sized textiles and accessories (aprons, barber capes, caps, towels, bags, flags, umbrellas, etc.).
 */
export function isWearableApparelByMetadata(product?: Product | null): boolean {
  if (!product) return false;
  const idUpper = String(product.id || '').trim().toUpperCase();
  const txt = `${product.nameAr || ''} ${product.nameTr || ''} ${product.subCatName || ''}`.toLowerCase();

  // Explicit free-size or non-garment exclusions
  if (
    idUpper === 'APRON-K' ||
    idUpper === 'BARBER' ||
    idUpper === 'CAP' ||
    idUpper === 'TOWEL' ||
    idUpper === 'CLOTHES-PRINT' ||
    /قبعة|كاب|كاسكيت|طاقية|منشفة|مناشف|بشكير|حقيبة|كيس|شمسية|مظلة|مريول\s*مطبخ|مريول\s*حلاق|مرايل|وسادة|مخدة|غطاء|شرشف|مفرش|كمامة|حبل|وشاح|طباعة\s*على\s*ملابسك|şapka|kep|havlu|çanta|şemsiye|mutfak\s*önlüğü|berber\s*(?:önlüğü|pelerini)|yastık|masa\s*örtüsü|çarşaf|kıyafet\s*baskı/.test(
      txt
    )
  ) {
    return false;
  }

  // Only actual sized garments / uniforms / sportswear
  if (['POLO', 'TSHIRT', 'SHIRT', 'POLAR', 'VEST', 'SAFE', 'APRON-W', 'JERSEY'].includes(idUpper)) {
    return true;
  }

  return /تيشيرت|تيشرت|بولو|قميص|قمصان|كنز[ةه]|كنزات|هودي|سويت\s*شيرت|جاكيت|فيست|جيليه|سترة|بلوز[ةه]|أفرهول|افرهول|طقم\s*رياضي|بدل[ةه]\s*عمل|زي\s*عمل|زي\s*موحد|ملابس\s*عمل|tişört|t-shirt|polo\s*yaka|gömlek|sweatshirt|hoodie|polar\s*ceket|ceket|yelek|spor\s*forma|iş\s*elbisesi|tulum/.test(
    txt
  );
}

/**
 * Generates or enriches the canonical Excel `devNotes` (`ملاحظة البرمجة في المتجر`) string for a product
 * so the Admin Excel Catalog always records EVERY active system rule currently executed on that product:
 * 1) Ordering & Customizer Rule (Sizes S-3XL / Width×Height m² Area Calculator / Variants Table / Fixed Pack)
 * 2) Smart Advisor Status (Market Bestseller with Old Strikethrough Price + Reviews vs Single Price Only)
 * 3) Smart Sidebar & Excel Product Group (`المجموعة: ...`)
 * 4) Any additional custom admin directives (`اختيار اللون`, `حفر اسم`, etc.)
 */
export function getCanonicalProductDevNote(product?: Product | null): string {
  if (!product) return '';
  const raw = String(product.devNotes || '').trim();

  // Strip previously auto-generated canonical segments so we can rebuild cleanly without duplication
  const customExtraSegments = raw
    .split(/\s*\|\s*/)
    .map((s) => s.trim())
    .filter(
      (s) =>
        s.length > 0 &&
        !/^تفعيل اختيار القياسات/.test(s) &&
        !/^تفعيل حاسبة المساحة/.test(s) &&
        !/^تفعيل اختيار الشرائح/.test(s) &&
        !/^تفعيل جدول الشرائح/.test(s) &&
        !/^طلب مباشر بالقطعة/.test(s) &&
        !/^المستشار:/.test(s) &&
        !/^المجموعة:/.test(s)
    );

  const directives: string[] = [];

  // 1. Primary Ordering & Customizer Directive
  if (isWearableApparelByMetadata(product)) {
    directives.push('تفعيل اختيار القياسات (S, M, L, XL, 2XL, 3XL + تشكيلة قياسات للشركات)');
  } else if (product.pricingMode === 'area') {
    directives.push('تفعيل حاسبة المساحة بالمتر المربع (العرض × الارتفاع m²)');
  } else if (Array.isArray(product.variants) && product.variants.length > 0) {
    directives.push(`تفعيل جدول الشرائح والمقاسات (${product.variants.length} خيارات)`);
  } else {
    directives.push('طلب مباشر بالقطعة مع إرفاق ملف التصميم أو الملاحظات');
  }

  // 2. Smart Commercial Advisor Rule (Market Bestseller Old Price + Reviews vs Single Price Only)
  const isBestseller = isMarketBestsellerProduct(product);
  if (isBestseller) {
    directives.push('المستشار: الأكثر مبيعاً (تفعيل السعر القديم + التعليقات)');
  } else {
    directives.push('المستشار: سعر موحد فقط (بدون سعر قديم أو تعليقات)');
  }

  // 3. Smart Sidebar & Excel Family Group (`المجموعة`)
  const folderTitleAr = getProductSubFolderTitleAr(product);
  if (folderTitleAr) {
    directives.push(`المجموعة: ${folderTitleAr}`);
  }

  // 4. Preserve any custom admin directives (e.g. "قياسات: ...", "ألوان: ...", "حفر اسم", "بدون سعر قديم")
  for (const extra of customExtraSegments) {
    if (!directives.includes(extra)) {
      directives.push(extra);
    }
  }

  return directives.join(' | ');
}

/**
 * Parses a product's `devNotes` (`ملاحظة البرمجة في المتجر`) column from the Excel sheet
 * and turns human-written Arabic/Turkish instructions into live storefront UI controls.
 *
 * Supported Excel `devNotes` triggers for ANY product in the catalog:
 * - `قياسات` / `مقاسات ملابس` / `كنزات` / `S, M, L` / `قياسات: 38, 40, 42` -> Interactive Size Selector
 * - `حاسبة مساحة` / `بالمتر المربع` / `متر مربع` / `العرض × الارتفاع` / `m2` / `م²` -> Width × Height m² Calculator
 * - `اختيار اللون` / `تفعيل الألوان` / `ألوان: أبيض، أسود، كحلي` -> Interactive Color Picker
 * - `حفر اسم` / `كتابة نص` / `إدخال نص` / `تخصيص اسم` -> Custom Engraving / Printing Text Input
 */
export function parseProductDevNotesDirectives(product?: Product | null): ParsedDevNotesDirectives {
  const rawNote = String(product?.devNotes || '').trim();
  const noteLower = rawNote.toLowerCase();

  // Strip auto-generated boilerplate before checking manual explicit size requests
  const manualNoteOnly = rawNote
    .split(/\s*\|\s*/)
    .map((s) => s.trim())
    .filter((s) => !/^تفعيل اختيار القياسات\s*\(S,\s*M,\s*L/i.test(s))
    .join(' | ');

  const isExplicitlyDisabled = /بدون\s*(?:ال)?(?:قياسات|مقاسات)|beden\s*yok/i.test(rawNote);

  // 1. Clothing / Custom Sizes Directive
  const hasManualSizesNote =
    /(?:قياسات|مقاسات|bedenler)\s*:\s*[^|\n]+|قياسات\s*الملابس|مقاسات\s*الملابس|beden\s*seçimi/i.test(
      manualNoteOnly
    );
  const enableSizes = !isExplicitlyDisabled && (hasManualSizesNote || isWearableApparelByMetadata(product));

  let sizeOptions: ClothingSizeOption[] = DEFAULT_APPAREL_SIZE_OPTIONS;
  const customSizeMatch = rawNote.match(/(?:قياسات|مقاسات|bedenler)\s*:\s*([^|\n]+)/i);
  if (customSizeMatch && customSizeMatch[1]) {
    const customTokens = customSizeMatch[1]
      .split(/[,،/]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s.length <= 24);
    if (customTokens.length >= 2) {
      sizeOptions = [
        ...customTokens.map((tok) => ({
          code: tok,
          labelAr: tok,
          labelTr: tok,
          labelEn: tok,
        })),
        {
          code: 'MIX',
          labelAr: 'تشكيلة قياسات (تُحدد بالملاحظات)',
          labelTr: 'Karışık Beden (Notlarda Belirtin)',
          labelEn: 'Mixed Sizes (Specify in Notes)',
          isMix: true,
        },
      ];
    }
  }

  // 2. Area Calculator Directive (m²)
  const enableAreaCalculator =
    product?.pricingMode === 'area' ||
    /حاسبة\s*(?:ال)?مساحة|بالمتر\s*المربع|حساب\s*المتر|العرض\s*[×x*]\s*الارتفاع|\bm2\b|م²|metrekare\s*hesap/i.test(
      noteLower
    );

  // 3. Color Picker Directive
  const enableColors =
    /اختيار\s*(?:ال)?لون|تفعيل\s*(?:ال)?ألوان|تحديد\s*(?:ال)?لون|ألوان\s*[:(]|الوان\s*[:(]|renk\s*seçimi/i.test(
      rawNote
    );
  let colorOptions: Array<{ code: string; labelAr: string; labelTr: string; hex?: string }> = DEFAULT_COMMERCIAL_COLORS;
  const customColorsMatch = rawNote.match(/(?:ألوان|الوان|renkler)\s*:\s*([^|\n]+)/i);
  if (customColorsMatch && customColorsMatch[1]) {
    const parsedColors = customColorsMatch[1]
      .split(/[,،/]+/)
      .map((c) => c.trim())
      .filter((c) => c.length > 0 && c.length <= 25);
    if (parsedColors.length >= 2) {
      colorOptions = parsedColors.map((c) => {
        const matchedDefault = DEFAULT_COMMERCIAL_COLORS.find((d) => d.labelAr === c || d.code === c);
        return {
          code: c,
          labelAr: c,
          labelTr: matchedDefault?.labelTr || c,
          hex: matchedDefault?.hex,
        };
      });
    }
  }

  // 4. Custom Text / Engraving Input Directive
  const enableCustomTextInput =
    /حفر\s*(?:اسم|نص|عبارة)|كتابة\s*(?:اسم|نص|عبارة)|إدخال\s*(?:اسم|نص|عبارة)|تخصيص\s*(?:اسم|نص)|isim\s*yazma|özel\s*yazı/i.test(
      rawNote
    );

  return {
    enableSizes,
    sizeOptions,
    enableAreaCalculator,
    enableColors,
    colorOptions,
    enableCustomTextInput,
    customTextPromptAr: 'اكتب الاسم أو العبارة المطلوب طباعتها / حفرها على المنتج',
    customTextPromptTr: 'Ürüne basılacak veya kazınacak isim / metni yazın',
  };
}
