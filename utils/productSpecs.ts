import { Lang, Product, Variant } from '../types';
import { formatUnitsLtr, getProductName } from '../translations';

export interface ProductQuantityRule {
  minQuantity: number;
  step: number;
  isFixedPack: boolean;
  packLabel?: string;
}

const HAS_ARABIC_REGEX = /[\u0600-\u06FF]/;
const HAS_TURKISH_CHARS_REGEX = /[çğıöşüÇĞİÖŞÜ]|\b(?:Adet|Cilt|Takım|Paket|Koli|Rulo|Proje|Araç|Özel|Ölçü|Standart|Kuşe|Selefon|Bristol|Folyo|Vinil|Branda|Pleksi|Dekota|Hamur|Mukavva|Kabartma|Lak|Baskı|Kesim|Şeffaf|Parlak|Mat|Kutu|Çanta|Etiket|Zarf|Kapak|Yaprak|Yükseklik|Çap|Direk|Raflı|Dikey|Yatay|Dış|Mekan|Metre|Alüminyum|Gövde|Baskes|Sıvama|Kaşe|Mürekkep)\b/i;

function resolveLang(langOrIsAr?: Lang | string | boolean): Lang {
  if (typeof langOrIsAr === 'boolean') return langOrIsAr ? 'ar' : 'tr';
  if (langOrIsAr === 'en') return 'en';
  if (langOrIsAr === 'tr') return 'tr';
  return 'ar';
}

function tr3(lang: Lang, ar: string, tr: string, en: string): string {
  if (lang === 'ar') return ar;
  if (lang === 'en') return en;
  return tr;
}

/**
 * Universal Ordering Rule Parser:
 * Rule A (Fixed Quantity): If 'Unit Note' contains a number (e.g. '1000 Adet', '500 Adet', '100 Adet'),
 * locks the minimum quantity to that number and increments by that number.
 * Rule B (Single Items): If 'Unit Note' says 'Adet', 'Piece', 'قطعة' or no number > 1, allow 1, 2, 3...
 */
export function getProductQuantityRule(unitNote?: string, productNote?: string): ProductQuantityRule {
  const primarySources = [unitNote || '', productNote || ''].filter(Boolean);
  for (const src of primarySources) {
    const packMatch =
      src.match(/(?:باقة|عدد|كمية|paket)?\s*(\d+[\d,.]*)\s*(adet|piece|pieces|cilt|rulo|قطع|قطعة|كرت|كروت|ظرف|دفتر|علبة|كيس|ملصق|ستيكر|حبة|baskı|kopya)(?:\s*paketi)?/i) ||
      src.match(/^(\d+[\d,.]*)\s*(adet|piece|pieces|قطع|قطعة|كرت|حبة)?$/i);
    if (packMatch) {
      const rawNumStr = packMatch[1].replace(/[,.]/g, '');
      const num = parseInt(rawNumStr, 10);
      if (!isNaN(num) && num > 1) {
        return {
          minQuantity: num,
          step: num,
          isFixedPack: true,
          packLabel: `${num} ${packMatch[2] || 'قطعة'}`
        };
      }
    }
  }

  return { minQuantity: 1, step: 1, isFixedPack: false };
}

/**
 * Checks whether variants actually have different dimensions (ebat) from each other.
 */
export function hasDistinctVariantSizes(variants?: Variant[], parentEbat?: string): boolean {
  if (!variants || variants.length === 0) return false;
  const normalizedSizes = variants
    .map((v) => (v.ebat || '').trim().toLowerCase().replace(/\s+/g, ' '))
    .filter(Boolean);
  if (normalizedSizes.length === 0) return false;
  const uniqueSizes = new Set(normalizedSizes);
  if (uniqueSizes.size > 1) return true;
  const normParent = (parentEbat || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (normParent && uniqueSizes.has(normParent)) return false;
  return variants.length === 1 && !normParent;
}

function translateVariantUnits(text: string, lang: Lang): string {
  if (!text) return '';
  if (lang === 'en') {
    return text
      .replace(/\b(\d[\d.,]*)\s*Adet(?:\s*Paketi)?\b/gi, (_, n) => `${n} ${n === '1' ? 'Piece' : 'Pcs'}`)
      .replace(/\b(\d[\d.,]*)\s*Cilt\b/gi, (_, n) => `${n} ${n === '1' ? 'Book' : 'Books'}`)
      .replace(/\b(\d[\d.,]*)\s*Takım\b/gi, (_, n) => `${n} ${n === '1' ? 'Set' : 'Sets'}`)
      .replace(/\b(\d[\d.,]*)\s*Paket\b/gi, (_, n) => `${n} ${n === '1' ? 'Pack' : 'Packs'}`)
      .replace(/\b(\d[\d.,]*)\s*Rulo\b/gi, (_, n) => `${n} ${n === '1' ? 'Roll' : 'Rolls'}`)
      .replace(/\b(\d[\d.,]*)\s*Kutu\b/gi, (_, n) => `${n} ${n === '1' ? 'Box' : 'Boxes'}`)
      .replace(/\b(\d[\d.,]*)\s*Çanta\b/gi, (_, n) => `${n} ${n === '1' ? 'Bag' : 'Bags'}`)
      .replace(/\b(\d[\d.,]*)\s*Kart\b/gi, (_, n) => `${n} ${n === '1' ? 'Card' : 'Cards'}`)
      .replace(/\b(\d[\d.,]*)\s*Etiket\b/gi, (_, n) => `${n} ${n === '1' ? 'Label' : 'Labels'}`)
      .replace(/\b(\d[\d.,]*)\s*Yaprak\b/gi, (_, n) => `${n} ${n === '1' ? 'Sheet' : 'Sheets'}`)
      .replace(/\b(\d[\d.,]*)\s*Metre\b/gi, '$1 m')
      .replace(/\bTek Yön\b/gi, 'Single-Sided')
      .replace(/\bÇift Yön\b/gi, 'Double-Sided')
      .replace(/\bÖzel Ölçü\b/gi, 'Custom Size')
      .replace(/\bStandart\b/gi, 'Standard')
      .replace(/\bMat Selefon\b/gi, 'Matte Lamination')
      .replace(/\bParlak Selefon\b/gi, 'Glossy Lamination');
  }
  if (lang === 'ar') {
    return text
      .replace(/\b(\d[\d.,]*)\s*Adet(?:\s*Paketi)?\b/gi, '$1 قطعة')
      .replace(/\b(\d[\d.,]*)\s*Cilt\b/gi, '$1 دفتر')
      .replace(/\b(\d[\d.,]*)\s*Takım\b/gi, '$1 طقم')
      .replace(/\b(\d[\d.,]*)\s*Paket\b/gi, '$1 عبوة')
      .replace(/\b(\d[\d.,]*)\s*Rulo\b/gi, '$1 رول')
      .replace(/\bÖzel Ölçü\b/gi, 'مقاس خاص')
      .replace(/\bStandart\b/gi, 'قياسي');
  }
  return text;
}

/**
 * Strips redundant parent product names and verbose prefixes from variant titles so customers
 * see clean, effortless choices (e.g. "250 قطعة", "500 Adet", "1000 Pcs").
 */
export function getCleanVariantDisplayLabel(
  variant: Variant | null | undefined,
  product: Product | null | undefined,
  langOrIsAr: Lang | boolean
): string {
  if (!variant) return '';
  const lang = resolveLang(langOrIsAr);
  const isAr = lang === 'ar';

  const rawName =
    lang === 'en'
      ? (variant.nameEn || variant.nameTr || variant.nameAr || '')
      : isAr
      ? (variant.nameAr || variant.nameTr || '')
      : (variant.nameTr || variant.nameAr || '');

  const cleaned = rawName.replace(/^⬅️?\s*/g, '').replace(/^\d+\s*[.\-–]\s*/, '').trim();
  if (!cleaned) return '';

  // 1. Direct quantity-tier pattern before a dash/separator
  const arQtyTierMatch = cleaned.match(
    /^(?:باقة\s*)?(\d[\d.,]*\s*(?:قطعة|قطع|كرت|كروت|ظرف|أظرف|دفتر|علبة|كيس|أكياس|ملصق|ستيكر|بروشور|فولدر|ورقة|مجموعة|طقم|حبة|متر|رول))(?:\s*[-–—:|]\s*.+)?$/i
  );
  if (arQtyTierMatch && isAr) {
    return formatUnitsLtr(arQtyTierMatch[1].trim());
  }

  const trQtyTierMatch = cleaned.match(
    /^(\d[\d.,]*\s*(?:Adet|Paket|Kutu|Çanta|Kart|Etiket|Yaprak|Takım|Metre|Cilt|Rulo))(?:\s*Paketi)?(?:\s*[-–—:|]\s*.+)?$/i
  );
  if (trQtyTierMatch) {
    return formatUnitsLtr(translateVariantUnits(trQtyTierMatch[1].trim(), lang));
  }

  const enQtyTierMatch = cleaned.match(
    /^(\d[\d.,]*\s*(?:Pcs|Pieces?|Books?|Sets?|Packs?|Boxes?|Bags?|Cards?|Labels?|Sheets?|Rolls?|m))(?:\s*[-–—:|]\s*.+)?$/i
  );
  if (enQtyTierMatch && lang === 'en') {
    return formatUnitsLtr(enQtyTierMatch[1].trim());
  }

  // 2. If variant has " - " separator and one side repeats the parent product name or is shared across all variants
  const sepMatch = cleaned.split(/\s+[-–—|]\s+/);
  if (sepMatch.length >= 2 && product) {
    const parentTitle = (
      lang === 'en'
        ? (product.nameEn || product.nameTr || '')
        : isAr
        ? (product.nameAr || '')
        : (product.nameTr || '')
    ).toLowerCase();
    const allVars = product.variants || [];

    const firstPart = sepMatch[0].trim();
    const restPart = sepMatch.slice(1).join(' - ').trim();

    const getVarStr = (v: Variant) =>
      (lang === 'en' ? (v.nameEn || v.nameTr || '') : isAr ? (v.nameAr || '') : (v.nameTr || ''))
        .replace(/^⬅️?\s*/g, '')
        .trim();

    const restSharedByAll = allVars.length > 1 && allVars.every((v) => getVarStr(v).endsWith(restPart));
    const firstSharedByAll = allVars.length > 1 && allVars.every((v) => getVarStr(v).startsWith(firstPart));

    if (restSharedByAll || (restPart.length >= 8 && parentTitle.includes(restPart.toLowerCase().slice(0, 12)))) {
      const result = firstPart.replace(/^باقة\s+(?=\d)/, '').replace(/\s+Paketi$/i, '').trim() || cleaned;
      return formatUnitsLtr(translateVariantUnits(result, lang));
    }
    if (firstSharedByAll || (firstPart.length >= 8 && parentTitle.includes(firstPart.toLowerCase().slice(0, 12)))) {
      const result = restPart.replace(/^باقة\s+(?=\d)/, '').replace(/\s+Paketi$/i, '').trim() || cleaned;
      return formatUnitsLtr(translateVariantUnits(result, lang));
    }
  }

  return formatUnitsLtr(translateVariantUnits(cleaned, lang));
}

/**
 * Rule C (Meter-Based): If product belongs to Signage/Large Format or pricingMode is area,
 * activates width/height dimensions customizer and (Width x Height) x Meter Price logic.
 */
export function isMeterBasedProduct(product: Product, selectedVariant?: Variant | null): boolean {
  if (selectedVariant?.pricingMode === 'area') return true;
  if (selectedVariant?.pricingMode === 'unit') return false;
  if (product.pricingMode === 'area') return true;

  const unitNote = `${selectedVariant?.unitNote || ''} ${product.unitNote || ''}`.toLowerCase();
  if (unitNote.includes('m²') || unitNote.includes('m2') || unitNote.includes('متر') || unitNote.includes('area')) {
    return true;
  }

  const cat = Number(product.catId);
  if ([2, 3, 4, 7].includes(cat)) {
    if ((unitNote.includes('adet') || unitNote.includes('piece') || unitNote.includes('قطعة')) && !unitNote.includes('m²') && !unitNote.includes('متر')) {
      return false;
    }
    return true;
  }

  return false;
}

/**
 * Translates non-numeric terms inside dimensions (`ebat`) cleanly for Arabic, Turkish, and English.
 */
export function localizeEbatString(raw: string, lang: Lang = 'ar'): string {
  const clean = (raw || '').trim();
  if (!clean) return '';

  if (lang === 'ar') {
    const out = clean
      .replace(/Özel Ölçü \(300 cm Tek Parça En\)/gi, 'مقاس خاص (عرض قطعة واحدة 300 cm)')
      .replace(/Özel Ölçü/gi, 'مقاس خاص')
      .replace(/Standart \(Yükseklik:\s*([\d\-–]+)\s*cm\)/gi, 'قياسي (ارتفاع $1 cm)')
      .replace(/\bStandart\b/gi, 'قياسي')
      .replace(/\bProje\b/gi, 'حسب المشروع')
      .replace(/\bModel\b/gi, 'حسب الموديل')
      .replace(/4 veya 5 Raflı A4 \(Yükseklik:\s*150 cm\)/gi, '4 أو 5 رفوف A4 (ارتفاع 150 cm)')
      .replace(/\(Yükseklik:\s*([\d\-–]+)\s*cm\)/gi, '(ارتفاع $1 cm)')
      .replace(/(\d+)\s*cm\s*Çap/gi, 'قطر $1 cm')
      .replace(/Çap/gi, 'قطر')
      .replace(/\(1 M\.Tül\)/gi, '(1 متر طولي)')
      .replace(/\((\d+)m Direk\)/gi, '(سارية $1m)')
      .replace(/\(Dikey\s*\/\s*Yatay\)/gi, '(عمودي / أفقي)')
      .replace(/Dış Mekan/gi, 'خارجي')
      .replace(/\(1 Metre İp\)/gi, '(حبل 1 متر)')
      .replace(/Metre/gi, 'متر')
      .replace(/(\d+)\s*Adet/gi, '$1 قطع');
    return formatUnitsLtr(out);
  }

  if (lang === 'en') {
    const out = clean
      .replace(/مقاسات متعددة/g, 'Multiple Sizes')
      .replace(/مقاس المركبة/g, 'Vehicle Size')
      .replace(/متعدد/g, 'Multiple')
      .replace(/Özel Ölçü \(300 cm Tek Parça En\)/gi, 'Custom Size (300 cm Seamless Width)')
      .replace(/Özel Ölçü/gi, 'Custom Size')
      .replace(/Standart \(Yükseklik:\s*([\d\-–]+)\s*cm\)/gi, 'Standard (Height: $1 cm)')
      .replace(/\bStandart\b/gi, 'Standard')
      .replace(/\bProje\b/gi, 'Project-Based')
      .replace(/\bModel\b/gi, 'By Model')
      .replace(/4 veya 5 Raflı A4 \(Yükseklik:\s*150 cm\)/gi, '4 or 5-Tier A4 (Height: 150 cm)')
      .replace(/\(Yükseklik:\s*([\d\-–]+)\s*cm\)/gi, '(Height: $1 cm)')
      .replace(/Çap/gi, 'Diameter')
      .replace(/\(1 M\.Tül\)/gi, '(1 Linear Meter)')
      .replace(/\((\d+)m Direk\)/gi, '($1m Pole)')
      .replace(/\(Dikey\s*\/\s*Yatay\)/gi, '(Portrait / Landscape)')
      .replace(/Dış Mekan/gi, 'Outdoor')
      .replace(/\(1 Metre İp\)/gi, '(1m String)')
      .replace(/Metre/gi, 'Meters')
      .replace(/(\d+)\s*Adet/gi, '$1 Pcs');
    return formatUnitsLtr(out);
  }

  // Turkish
  const out = clean
    .replace(/مقاسات متعددة/g, 'Çoklu Ebatlar')
    .replace(/مقاس المركبة/g, 'Araç Ölçüsü')
    .replace(/متعدد/g, 'Çoklu');
  return formatUnitsLtr(out);
}

/**
 * Returns localized dimensions (Ebat) if available.
 */
export function getProductEbat(product: Product, selectedVariant?: Variant | null, lang: Lang = 'ar'): string {
  if (selectedVariant?.ebat && selectedVariant.ebat.trim()) {
    return localizeEbatString(selectedVariant.ebat.trim(), lang);
  }
  if (product.ebat && product.ebat.trim()) {
    return localizeEbatString(product.ebat.trim(), lang);
  }
  return '';
}

/**
 * Translates production duration strings cleanly between Arabic, Turkish, and English.
 */
export function localizeDurationString(raw: string, lang: string = 'ar'): string {
  const targetLang = resolveLang(lang);
  const clean = (raw || '').trim();
  if (!clean) {
    return tr3(targetLang, '2-3 أيام عمل', '2-3 İş Günü', '2-3 Business Days');
  }

  if (/حسب\s*الطلب|siparişe\s*göre|upon\s*request/i.test(clean)) {
    return tr3(targetLang, 'حسب الطلب', 'Siparişe Göre', 'Upon Request');
  }

  if (targetLang === 'ar') {
    if (!HAS_ARABIC_REGEX.test(clean)) {
      return formatUnitsLtr(
        clean
          .replace(/İş\s*Günü|Business\s*Days?/gi, 'أيام عمل')
          .replace(/İş\s*Saati|Business\s*Hours?/gi, 'ساعة عمل')
          .replace(/Saat|Hours?/gi, 'ساعة')
          .replace(/Gün|Days?/gi, 'أيام')
          .replace(/Aynı\s*Gün|Same\s*Day/gi, 'نفس اليوم')
      );
    }
    return formatUnitsLtr(clean);
  }

  const isEn = targetLang === 'en';
  let out = clean
    .replace(/أيام\s*عمل|ايام\s*عمل|يوم\s*عمل/g, isEn ? 'Business Days' : 'İş Günü')
    .replace(/أيام|ايام|يوم/g, isEn ? 'Days' : 'Gün')
    .replace(/ساعة\s*عمل|ساعات\s*عمل/g, isEn ? 'Business Hours' : 'İş Saati')
    .replace(/ساعة|ساعات/g, isEn ? 'Hours' : 'Saat')
    .replace(/فوري|نفس\s*اليوم/g, isEn ? 'Same Day' : 'Aynı Gün')
    .replace(/إلى|الى/g, '-');

  if (isEn) {
    out = out
      .replace(/İş\s*Günü/gi, 'Business Days')
      .replace(/İş\s*Saati/gi, 'Business Hours')
      .replace(/Aynı\s*Gün/gi, 'Same Day')
      .replace(/\bGün\b/gi, 'Days')
      .replace(/\bSaat\b/gi, 'Hours');
  }

  if (HAS_ARABIC_REGEX.test(out)) {
    const nums = clean.match(/\d+(?:\s*[-–]\s*\d+)?/);
    if (nums) {
      return isEn ? `${nums[0]} Business Days` : `${nums[0]} İş Günü`;
    }
    return isEn ? '2-3 Business Days' : '2-3 İş Günü';
  }
  return formatUnitsLtr(out);
}

/**
 * Translates unitNote values (Turkish like "1 Adet", "500 Cilt", "1 Takım (4 Adet)", "1 Araç", "1 M.Tül"
 * AND Arabic like "باقة 1000 قطعة", "بالمتر المربع") cleanly into Arabic, Turkish, and English.
 */
export function localizeUnitNoteString(raw: string, lang: string = 'ar'): string {
  const targetLang = resolveLang(lang);
  const clean = (raw || '').trim();
  if (!clean) return '';

  // Exact lookup table for the 33+ catalog unitNote variants
  const EXACT_UNITS: Record<string, { ar: string; tr: string; en: string }> = {
    '1 adet': { ar: '1 قطعة', tr: '1 Adet', en: '1 Piece' },
    '1 paket': { ar: '1 عبوة', tr: '1 Paket', en: '1 Pack' },
    '1 takım': { ar: '1 طقم', tr: '1 Takım', en: '1 Set' },
    '1 m²': { ar: '1 م²', tr: '1 m²', en: '1 m²' },
    '1 m2': { ar: '1 م²', tr: '1 m²', en: '1 m²' },
    '1 m.tül': { ar: '1 متر طولي', tr: '1 M.Tül', en: '1 Linear Meter' },
    '1 kg': { ar: '1 كغ', tr: '1 kg', en: '1 kg' },
    '1 proje': { ar: '1 مشروع', tr: '1 Proje', en: '1 Project' },
    '1 araç': { ar: '1 سيارة', tr: '1 Araç', en: '1 Vehicle' },
    '1 adet / 1 takım': { ar: '1 قطعة / 1 طقم', tr: '1 Adet / 1 Takım', en: '1 Piece / 1 Set' },
    '1 adet / 1 m²': { ar: '1 قطعة / 1 م²', tr: '1 Adet / 1 m²', en: '1 Piece / 1 m²' },
    '1 koli (10 kg)': { ar: '1 كرتونة (10 kg)', tr: '1 Koli (10 kg)', en: '1 Carton (10 kg)' },
  };

  const exactHit = EXACT_UNITS[clean.toLowerCase()];
  if (exactHit) return formatUnitsLtr(exactHit[targetLang]);

  // Pattern: "1 Takım (N Adet)"
  const setMatch = clean.match(/^(\d+)\s*Takım\s*\((\d+)\s*Adet\)$/i);
  if (setMatch) {
    const [, sets, pcs] = setMatch;
    return formatUnitsLtr(
      tr3(targetLang, `${sets} طقم (${pcs} قطع)`, `${sets} Takım (${pcs} Adet)`, `${sets} Set (${pcs} Pieces)`)
    );
  }

  // Pattern: "1 Paket (N Adet)"
  const packMatch = clean.match(/^(\d+)\s*Paket\s*\((\d+)\s*Adet\)$/i);
  if (packMatch) {
    const [, packs, pcs] = packMatch;
    return formatUnitsLtr(
      tr3(targetLang, `${packs} عبوة (${pcs} قطعة)`, `${packs} Paket (${pcs} Adet)`, `${packs} Pack (${pcs} Pieces)`)
    );
  }

  // Pattern: "N Adet"
  const adetMatch = clean.match(/^(\d[\d.,]*)\s*Adet$/i);
  if (adetMatch) {
    const n = adetMatch[1];
    return formatUnitsLtr(tr3(targetLang, `${n} قطعة`, `${n} Adet`, n === '1' ? '1 Piece' : `${n} Pieces`));
  }

  // Pattern: "N Cilt"
  const ciltMatch = clean.match(/^(\d[\d.,]*)\s*Cilt$/i);
  if (ciltMatch) {
    const n = ciltMatch[1];
    return formatUnitsLtr(tr3(targetLang, `${n} دفتر`, `${n} Cilt`, n === '1' ? '1 Book' : `${n} Books`));
  }

  // Pattern: "N Rulo"
  const ruloMatch = clean.match(/^(\d[\d.,]*)\s*Rulo$/i);
  if (ruloMatch) {
    const n = ruloMatch[1];
    return formatUnitsLtr(tr3(targetLang, `${n} رول`, `${n} Rulo`, n === '1' ? '1 Roll' : `${n} Rolls`));
  }

  // Arabic source unitNotes -> TR / EN
  if (HAS_ARABIC_REGEX.test(clean)) {
    if (targetLang === 'ar') return formatUnitsLtr(clean);
    const isEn = targetLang === 'en';
    const numMatch = clean.match(/(\d[\d.,]*)/);
    if (/متر\s*مربع|م²|m2|m²/i.test(clean)) {
      return isEn ? 'Per Square Meter (m²)' : 'Metrekare (m²) Bazında';
    }
    if (/دفتر|دفاتر/.test(clean) && numMatch) {
      return isEn ? `${numMatch[1]} Books` : `${numMatch[1]} Cilt`;
    }
    if (numMatch) {
      const num = numMatch[1];
      return isEn ? `${num} Pieces` : `${num} Adet`;
    }
    return isEn ? 'Per Piece / Unit' : 'Adet / Paket Bazında';
  }

  // Fallback token replacement for any compound Turkish unit notes
  if (targetLang === 'ar') {
    return formatUnitsLtr(
      clean
        .replace(/\bAdet\b/gi, 'قطعة')
        .replace(/\bCilt\b/gi, 'دفتر')
        .replace(/\bTakım\b/gi, 'طقم')
        .replace(/\bPaket\b/gi, 'عبوة')
        .replace(/\bKoli\b/gi, 'كرتونة')
        .replace(/\bRulo\b/gi, 'رول')
        .replace(/\bProje\b/gi, 'مشروع')
        .replace(/\bAraç\b/gi, 'سيارة')
        .replace(/\bM\.Tül\b/gi, 'متر طولي')
    );
  }

  if (targetLang === 'en') {
    return formatUnitsLtr(
      clean
        .replace(/\bAdet\b/gi, 'Pieces')
        .replace(/\bCilt\b/gi, 'Books')
        .replace(/\bTakım\b/gi, 'Set')
        .replace(/\bPaket\b/gi, 'Pack')
        .replace(/\bKoli\b/gi, 'Carton')
        .replace(/\bRulo\b/gi, 'Rolls')
        .replace(/\bProje\b/gi, 'Project')
        .replace(/\bAraç\b/gi, 'Vehicle')
        .replace(/\bM\.Tül\b/gi, 'Linear Meter')
    );
  }

  return formatUnitsLtr(clean);
}

/**
 * Translates common Turkish printing/signage material strings into Arabic or English.
 */
function localizeTurkishMaterial(raw: string, lang: Lang): string {
  if (lang === 'tr') return formatUnitsLtr(raw);

  if (lang === 'en') {
    const out = raw
      .replace(/Amerikan Bristol/gi, 'American Bristol Board')
      .replace(/Mat Selefon/gi, 'Matte Lamination')
      .replace(/Parlak Selefon/gi, 'Glossy Lamination')
      .replace(/Kadife Selefon/gi, 'Soft-Touch Velvet Lamination')
      .replace(/Kabartma Lak/gi, 'Raised Spot UV')
      .replace(/Kısmi Lak/gi, 'Spot UV')
      .replace(/Varak Yaldız/gi, 'Foil Stamping')
      .replace(/Mat Kuşe/gi, 'Matte Coated Paper')
      .replace(/Parlak Kuşe/gi, 'Glossy Coated Paper')
      .replace(/Kuşe Kapak/gi, 'Coated Cover')
      .replace(/Bristol Kapak/gi, 'Bristol Cover')
      .replace(/Kuşe/gi, 'Coated Paper')
      .replace(/1\.\s*Hamur/gi, '1st Grade Woodfree Paper')
      .replace(/Torba Zarf/gi, 'Gusset Envelope')
      .replace(/Diplomat Zarf/gi, 'DL Envelope')
      .replace(/Sıvama/gi, 'Duplex Laminated')
      .replace(/İç Kuşe/gi, 'Coated Inner Pages')
      .replace(/İç\b/gi, 'Inner Pages')
      .replace(/Kapak/gi, 'Cover')
      .replace(/Yaprak/gi, 'Sheets')
      .replace(/Kutu/gi, 'Box')
      .replace(/E-Dalga Gıda Uyumlu Mukavva/gi, 'Food-Grade E-Flute Corrugated Cardboard')
      .replace(/Gıda Uyumlu Mukavva/gi, 'Food-Grade Cardboard')
      .replace(/Mukavva/gi, 'Cardboard')
      .replace(/Triplex Folyo \+ Islak Mendil/gi, 'Triplex Barrier Foil + Wet Wipe')
      .replace(/Islak Mendil/gi, 'Wet Wipe')
      .replace(/Tekstil Kaşesi \+ Yıkanmaz Mürekkep/gi, 'Textile Stamp + Wash-Resistant Ink')
      .replace(/Lümen Fosforlu Folyo/gi, 'Photoluminescent Glow-in-the-Dark Vinyl')
      .replace(/Reflektif Vinil/gi, 'Reflective Vinyl')
      .replace(/Işıklı Avrupa Vinil/gi, 'Backlit European Flex Vinyl')
      .replace(/Avrupa Vinil/gi, 'European Flex Vinyl')
      .replace(/Vinil Branda/gi, 'Vinyl Banner')
      .replace(/Cast Araç Kaplama Folyosu/gi, 'Cast Vehicle Wrap Vinyl')
      .replace(/Şeffaf Folyo Bas-Kes/gi, 'Clear Print-and-Cut Vinyl')
      .replace(/Mat Folyo Bas-Kes/gi, 'Matte Print-and-Cut Vinyl')
      .replace(/Parlak Folyo Bas-Kes/gi, 'Glossy Print-and-Cut Vinyl')
      .replace(/Kumlama Folyo/gi, 'Frosted Glass Film')
      .replace(/Bas-Kes/gi, 'Print & Cut')
      .replace(/Folyo/gi, 'Adhesive Vinyl')
      .replace(/Örümcek \(Pop-Up\) Stand/gi, 'Pop-Up Exhibition Stand')
      .replace(/Alüminyum Karkas/gi, 'Aluminum Frame')
      .replace(/Alüminyum Gövde/gi, 'Aluminum Body')
      .replace(/Eloksallı Alüminyum Metal Etiket/gi, 'Anodized Aluminum Metal Tag')
      .replace(/Eloksallı Alüminyum/gi, 'Anodized Aluminum')
      .replace(/Alüminyum/gi, 'Aluminum')
      .replace(/Mıknatıslı PVC/gi, 'Magnetic PVC Panels')
      .replace(/Şeffaf Pleksi/gi, 'Clear Acrylic')
      .replace(/Pleksi/gi, 'Acrylic')
      .replace(/Dekota/gi, 'PVC Foam Board')
      .replace(/CNC Özel Kesim/gi, 'CNC Custom Cut')
      .replace(/Makam Bayrağı Takım/gi, 'Executive Flag Set')
      .replace(/Çift Kat Saten/gi, 'Double-Layer Satin')
      .replace(/Krom \/ Gold Direk/gi, 'Chrome / Gold Flagpole')
      .replace(/Gümüş \/ Gold/gi, 'Silver / Gold')
      .replace(/Çift Yönlü Fener Tabela/gi, 'Double-Sided Blade Sign')
      .replace(/Vakum Bombe/gi, 'Vacuum-Formed Convex Acrylic')
      .replace(/Ferforje/gi, 'Wrought Iron')
      .replace(/Metal Kapsül/gi, 'Metal Grommets')
      .replace(/Emlak Afişi/gi, 'Real Estate Banner')
      .replace(/Ayaklı Broşürlük/gi, 'Floor Brochure Stand')
      .replace(/Elde Taşınan Dev El Maketi/gi, 'Handheld Giant Prop Cutout')
      .replace(/(\d+)\s*Adet/gi, '$1 Pcs')
      .replace(/Gr\./gi, 'gr');
    return formatUnitsLtr(out);
  }

  // Arabic localization of common Turkish printing materials
  const out = raw
    .replace(/Amerikan Bristol/gi, 'كرتون بريستول أمريكي')
    .replace(/Mat Selefon/gi, 'سلفان مات')
    .replace(/Parlak Selefon/gi, 'سلفان لامع')
    .replace(/Kadife Selefon/gi, 'سلفان مخملي ناعم')
    .replace(/Kabartma Lak/gi, 'يوفي بارز نافر')
    .replace(/Kısmi Lak/gi, 'يوفي جزئي')
    .replace(/Varak Yaldız/gi, 'بصمة حرارية ذهبية/فضية')
    .replace(/Mat Kuşe/gi, 'ورق كوشيه مات')
    .replace(/Parlak Kuşe/gi, 'ورق كوشيه لامع')
    .replace(/Kuşe Kapak/gi, 'غلاف كوشيه')
    .replace(/Bristol Kapak/gi, 'غلاف بريستول')
    .replace(/Kuşe/gi, 'ورق كوشيه')
    .replace(/1\.\s*Hamur/gi, 'ورق أبيض نخب أول')
    .replace(/Torba Zarf/gi, 'ظرف كبير')
    .replace(/Diplomat Zarf/gi, 'ظرف رسمي دبلومات')
    .replace(/Sıvama/gi, 'دوبلكس مقوى')
    .replace(/İç Kuşe/gi, 'صفحات داخلية كوشيه')
    .replace(/İç\b/gi, 'داخلي')
    .replace(/Kapak/gi, 'غلاف')
    .replace(/Yaprak/gi, 'ورقة')
    .replace(/Kutu/gi, 'علبة كرتون')
    .replace(/E-Dalga Gıda Uyumlu Mukavva/gi, 'كرتون مضلع E-Flute صحي للغذاء')
    .replace(/Gıda Uyumlu Mukavva/gi, 'كرتون صحي للغذاء')
    .replace(/Mukavva/gi, 'كرتون مقوى')
    .replace(/Triplex Folyo \+ Islak Mendil/gi, 'غلاف تريبلكس عازل + منديل معطر')
    .replace(/Tekstil Kaşesi \+ Yıkanmaz Mürekkep/gi, 'ختم أقمشة + حبر مقاوم للغسيل')
    .replace(/Lümen Fosforlu Folyo/gi, 'فينيل فوسفوري مضيء بالظلام')
    .replace(/Reflektif Vinil/gi, 'فينيل عاكس للضوء')
    .replace(/Işıklı Avrupa Vinil/gi, 'فلكس أوروبي مضاء عالي الكثافة')
    .replace(/Avrupa Vinil/gi, 'فلكس أوروبي')
    .replace(/Vinil Branda/gi, 'مشمع فلكس بنر')
    .replace(/Cast Araç Kaplama Folyosu/gi, 'فينيل كاست خاص بتغليف السيارات')
    .replace(/Şeffaf Folyo Bas-Kes/gi, 'فينيل شفاف مع طباعة وقص خاص')
    .replace(/Mat Folyo Bas-Kes/gi, 'فينيل مات مع طباعة وقص خاص')
    .replace(/Parlak Folyo Bas-Kes/gi, 'فينيل لامع مع طباعة وقص خاص')
    .replace(/Kumlama Folyo/gi, 'فينيل رملي للزجاج')
    .replace(/Bas-Kes/gi, 'طباعة وقص')
    .replace(/Folyo/gi, 'فينيل لاصق')
    .replace(/Örümcek \(Pop-Up\) Stand/gi, 'ستاند معارض سبايدر (Pop-Up)')
    .replace(/Alüminyum Karkas/gi, 'هيكل ألمنيوم')
    .replace(/Alüminyum Gövde/gi, 'هيكل ألمنيوم')
    .replace(/Eloksallı Alüminyum Metal Etiket/gi, 'ليبل معدني ألمنيوم مؤكسد')
    .replace(/Eloksallı Alüminyum/gi, 'ألمنيوم مؤكسد')
    .replace(/Alüminyum/gi, 'ألمنيوم')
    .replace(/Mıknatıslı PVC/gi, 'ألواح PVC مغناطيسية')
    .replace(/Şeffaf Pleksi/gi, 'أكريليك شفاف')
    .replace(/Pleksi/gi, 'أكريليك بليكسي')
    .replace(/Dekota/gi, 'ديكوتا فوم بورد')
    .replace(/CNC Özel Kesim/gi, 'قص CNC خاص')
    .replace(/Makam Bayrağı Takım/gi, 'طقم علم مكتب رسمي')
    .replace(/Çift Kat Saten/gi, 'ساتان مزدوج الطبقة')
    .replace(/Krom \/ Gold Direk/gi, 'سارية كروم أو ذهبي')
    .replace(/Gümüş \/ Gold/gi, 'فضي / ذهبي')
    .replace(/Çift Yönlü Fener Tabela/gi, 'لوحة فانوس بارزة وجهين')
    .replace(/Vakum Bombe/gi, 'أكريليك محدب فاكيوم')
    .replace(/Ferforje/gi, 'حديد مشغول')
    .replace(/Metal Kapsül/gi, 'حلقات معدنية')
    .replace(/Emlak Afişi/gi, 'بنر عقاري')
    .replace(/Ayaklı Broşürlük/gi, 'حامل بروشورات أرضي')
    .replace(/Elde Taşınan Dev El Maketi/gi, 'مجسم يد ترويجي محمول')
    .replace(/(\d+)\s*Adet/gi, '$1 قطعة')
    .replace(/Gr\./gi, 'gr');
  return formatUnitsLtr(out);
}

/**
 * Generates clean, product-specific localized short & expanded descriptions in Arabic, Turkish, or English.
 */
export function getLocalizedProductDescriptions(
  product: Product,
  selectedVariant?: Variant | null,
  lang: string = 'ar'
): { shortDesc: string; expandedDesc: string } {
  const targetLang = resolveLang(lang);
  const targetObj = selectedVariant && (selectedVariant.descAr || selectedVariant.descTr || selectedVariant.descEn) ? selectedVariant : product;

  if (targetLang === 'ar') {
    const shortAr = targetObj.descAr || product.descAr || product.nameAr || '';
    const expandedAr = product.expandedDescAr || '';
    return {
      shortDesc: formatUnitsLtr(shortAr),
      expandedDesc: formatUnitsLtr(expandedAr && expandedAr !== shortAr ? expandedAr : ''),
    };
  }

  const mat = getProductMaterial(product, selectedVariant, targetLang);
  const ebat = getProductEbat(product, selectedVariant, targetLang);
  const dur = getProductProductionDuration(product, selectedVariant, targetLang);

  if (targetLang === 'en') {
    const rawShortEn =
      (targetObj.descEn && !HAS_ARABIC_REGEX.test(targetObj.descEn) ? targetObj.descEn : '') ||
      (product.descEn && !HAS_ARABIC_REGEX.test(product.descEn) ? product.descEn : '');

    const rawExpandedEn =
      (selectedVariant?.expandedDescEn && !HAS_ARABIC_REGEX.test(selectedVariant.expandedDescEn) ? selectedVariant.expandedDescEn : '') ||
      (product.expandedDescEn && !HAS_ARABIC_REGEX.test(product.expandedDescEn) ? product.expandedDescEn : '');

    const cleanTitleEn = getProductName(product, 'en');
    const shortEn =
      rawShortEn ||
      `${cleanTitleEn}${ebat ? ` (${ebat})` : ''} — Crafted with ${mat} for high-impact commercial branding and long-lasting durability.`;
    const expandedEn =
      rawExpandedEn ||
      `Engineered to professional printing and signage standards using ${mat}. Features crisp CMYK color accuracy, durable weather- and wear-resistant finishing, and fast production within ${dur}.`;

    return {
      shortDesc: formatUnitsLtr(shortEn),
      expandedDesc: formatUnitsLtr(expandedEn && expandedEn !== shortEn ? expandedEn : ''),
    };
  }

  // Turkish
  const rawShortTr =
    (targetObj.descTr && !HAS_ARABIC_REGEX.test(targetObj.descTr) ? targetObj.descTr : '') ||
    (product.descTr && !HAS_ARABIC_REGEX.test(product.descTr) ? product.descTr : '');

  const rawExpandedTr =
    (selectedVariant?.expandedDescTr && !HAS_ARABIC_REGEX.test(selectedVariant.expandedDescTr) ? selectedVariant.expandedDescTr : '') ||
    (product.expandedDescTr && !HAS_ARABIC_REGEX.test(product.expandedDescTr) ? product.expandedDescTr : '');

  const cleanTitleTr = getProductName(product, 'tr');
  const shortTr =
    rawShortTr ||
    `${cleanTitleTr}${ebat ? ` (${ebat})` : ''} — ${mat} kullanılarak yüksek çözünürlüklü kurumsal baskı ve üretim standartlarında hazırlanmaktadır.`;
  const expandedTr =
    rawExpandedTr ||
    `İşletmenizin kurumsal kimliğini en iyi şekilde yansıtmak üzere ${mat} malzeme ve profesyonel baskı teknolojisi ile üretilmektedir. Canlı CMYK renk doygunluğu, dış etkenlere ve yoğun kullanıma dayanıklı yapısı ile öne çıkar. Tasarım onayının ardından ${dur} içerisinde titizlikle hazırlanarak kargoya teslim edilir.`;

  return {
    shortDesc: formatUnitsLtr(shortTr),
    expandedDesc: formatUnitsLtr(expandedTr && expandedTr !== shortTr ? expandedTr : ''),
  };
}

/**
 * Returns a high-fidelity, authentic material description for a product in AR, TR, or EN.
 */
export function getProductMaterial(product: Product, selectedVariant?: Variant | null, lang: string = 'ar'): string {
  const targetLang = resolveLang(lang);
  const rawMat = (selectedVariant?.material || product.material || '').trim();

  if (rawMat) {
    const hasAr = HAS_ARABIC_REGEX.test(rawMat);
    if (targetLang === 'ar') {
      if (hasAr) return formatUnitsLtr(rawMat);
      return localizeTurkishMaterial(rawMat, 'ar');
    }
    if (targetLang === 'tr' && !hasAr) {
      return formatUnitsLtr(rawMat);
    }
    if (targetLang === 'en' && !hasAr) {
      const translated = localizeTurkishMaterial(rawMat, 'en');
      if (!HAS_TURKISH_CHARS_REGEX.test(translated)) {
        return translated;
      }
      // Fall through to clean English category fallback if untranslated Turkish tokens remain
    }
  }

  const c = Number(product.catId);
  const id = (product.id || '').toUpperCase();

  if (c === 1 || c === 23 || c === 27) {
    return tr3(
      targetLang,
      'تصميم رقمي فكتور عالي الجودة (Vector CMYK / AI / PDF)',
      'Vektörel Yüksek Kaliteli Dijital Tasarım (CMYK / AI)',
      'High-Resolution Vector Digital Design (CMYK / AI / PDF)'
    );
  }

  if (c === 2 || c === 28 || c === 29) {
    if (id.includes('NEON')) {
      return tr3(
        targetLang,
        'نيون سيليكون LED مرن مثبت على لوح أكريليك شفاف 5 ملم عالي النقاء',
        '5mm Şeffaf Pleksi Tabanlı Esnek Silikon Neon LED',
        'Flexible Silicone LED Neon mounted on 5mm Clear Cast Acrylic'
      );
    }
    if (id.includes('LB') || id.includes('LIGHTBOX')) {
      return tr3(
        targetLang,
        'شاسيه ألمنيوم مؤكسد فائق النحافة + قماش مضاء LED متجانس',
        'İnce Eloksallı Alüminyum Kasa + Işıklı Tekstil Kumaş',
        'Slim Anodized Aluminum Frame + Backlit Tension Fabric LED'
      );
    }
    if (id.includes('GOLD') || id.includes('ACR')) {
      return tr3(
        targetLang,
        'أكريليك مرآة ذهبي فاخر مقصوص ومحفور بالليزر',
        'Lazer Kesim ve Kazımalı Lüks Altın Aynalı Pleksi',
        'Laser-Cut & Engraved Luxury Mirror Gold Acrylic'
      );
    }
    if (id.includes('CANVAS')) {
      return tr3(
        targetLang,
        'قماش كانفاس إيطالي قطني 380غ مشدود على شاسيه خشب طبيعي',
        '380g Pamuklu İtalyan Kanvas, Doğal Fırınlanmış Ahşap Şase',
        '380gr Cotton Canvas stretched over kiln-dried natural wood frame'
      );
    }
    return tr3(
      targetLang,
      'أكريليك 3D وشاسيه معدني مقاوم للعوامل الجوية مع إضاءة Samsung LED',
      'Hava Şartlarına Dayanıklı 3D Pleksi ve Paslanmaz Kasa, Samsung LED',
      'Weather-Resistant 3D Acrylic & Stainless Frame with Samsung LED'
    );
  }

  if (c === 3) {
    if (id.includes('ONEWAY')) {
      return tr3(
        targetLang,
        'فينيل مثقب عالي الجودة يسمح بالرؤية من اتجاه واحد (One Way Vision)',
        'Yüksek Kaliteli Delikli Folyo (One Way Vision)',
        'Premium Perforated One-Way Vision Window Vinyl'
      );
    }
    if (id.includes('KUMLAMA')) {
      return tr3(
        targetLang,
        'فينيل رملي مغبش شبه شفاف مخصص للزجاج والفواصل المكتبية',
        'Buzlu Cam Görünümlü Yarı Saydam Kumlama Folyo',
        'Translucent Frosted Etched-Glass Architectural Film'
      );
    }
    if (id.includes('DTF')) {
      return tr3(
        targetLang,
        'ملصق كريستال UV بارز ثلاثي الأبعاد لاصق عالي الثبات (UV DTF)',
        '3D Kabartmalı Kristal UV DTF Transfer',
        '3D Raised Crystal UV DTF High-Adhesion Transfer Sticker'
      );
    }
    return tr3(
      targetLang,
      'فينيل ألماني لاصق عالي الجودة مقاوم للماء والشمس (Oracal 651)',
      'Oracal Alman Kalitesi Su ve UV Dayanıklı Yapışkanlı Folyo',
      'German-Grade Weather & UV Resistant Adhesive Vinyl (Oracal)'
    );
  }

  if (c === 4) {
    if (id.includes('DEKOTA') || id.includes('FOREKS')) {
      return tr3(
        targetLang,
        'ألواح ديكوتا (فوم بورد) صلبة مع طباعة UV ديجيتال مباشرة',
        'Dekota (Foreks) Sert Levha Üzeri Doğrudan UV Baskı',
        'Rigid PVC Foam Board (Forex/Dekota) with Direct UV Printing'
      );
    }
    if (id.includes('PLEXI') || id.includes('AKRILIK')) {
      return tr3(
        targetLang,
        'ألواح أكريليك (بليكسي كلاس) نقي مقاوم للكسر والخدش',
        'Kırılmaya Dayanıklı Şeffaf Pleksiglas Levha',
        'Shatter-Resistant Optical-Grade Clear Acrylic Sheet'
      );
    }
    return tr3(
      targetLang,
      'طباعة UV مباشرة على ألواح صلبة (ديكوتا فوم / بليكسي / كومبوزيت ألمنيوم)',
      'Doğrudan Sert Zemin UV Baskı (Dekota / Pleksi / Kompozit)',
      'Direct Flatbed UV Printing on Rigid Panels (PVC Foam / Acrylic / Alucobond)'
    );
  }

  if (c === 5) {
    return tr3(
      targetLang,
      'قماش بوليستر بريستيج راشيل مقاوم للعوامل الجوية والرياح 120 غرام',
      'Rüzgara ve Dış Koşullara Dayanıklı 120g Raşel Bayrak Kumaşı',
      '120gr Wind- & Weather-Resistant Raschel Flag Polyester Fabric'
    );
  }

  if (c === 6 || c === 35 || c === 36) {
    return tr3(
      targetLang,
      'شاسيه ألمنيوم مؤكسد متين + بنر عالي الكثافة مانع للالتواء (Anti-curling)',
      'Anti-curling Özel Sergi Medyası ve Eloksallı Alüminyum Mekanizma',
      'Heavy-Duty Anodized Aluminum Frame + Anti-Curl High-Resolution Display Media'
    );
  }

  if (c === 7 || c === 33 || c === 34) {
    return tr3(
      targetLang,
      'ورق جدران فينيل قابل للغسل أو قماش كانفاس قطني 380 غرام مع شاسيه خشب',
      'Silinebilir Vinil Duvar Kağıdı veya 380g Pamuklu Kanvas Kumaş',
      'Washable Vinyl Wallpaper or 380gr Cotton Canvas on Natural Wood Frame'
    );
  }

  if (c === 8 || c === 30) {
    return tr3(
      targetLang,
      'خامات طباعة إعلانية متينة عالية الدقة للاستخدام التجاري المكثف',
      'Yoğun Ticari Kullanıma Uygun Yüksek Çözünürlüklü Reklam Malzemesi',
      'Heavy-Duty High-Resolution Commercial Advertising Material'
    );
  }

  if (c === 9) {
    return tr3(
      targetLang,
      'ورق كوشيه بريستيج 350-400 غرام مع سيلوفان حراري مات / يوفي بارز',
      '350g-400g Kuşe Kağıt, Mat Termal Selefon / Kabartma Lak',
      '350-400gr Coated Cardstock with Thermal Matte Lamination / Spot UV'
    );
  }

  if (c === 10) {
    return tr3(
      targetLang,
      'مغناطيس صناعي مرن 0.5-0.7 ملم عالي الالتصاق ومقاوم للحرارة',
      '0.5-0.7mm Güçlü Tutunmalı Esnek Araç ve Dolap Magneti',
      '0.5-0.7mm Flexible High-Grip Industrial Magnet Sheet'
    );
  }

  if (c === 11) {
    return tr3(
      targetLang,
      'ستيكر لاصق مقاوم للماء والتمزق مع قص ليزر آلي دقيق',
      'Suya Dayanıklı Yapışkanlı Etiket, Hassas Kesim',
      'Waterproof & Tear-Resistant Adhesive Sticker with Precision Die-Cut'
    );
  }

  if (c === 12) {
    return tr3(
      targetLang,
      'ورق كوشيه تركي فاخر 135-170 غرام بألوان أوفست ساطعة متطابقة',
      '135g-170g Parlak Kuşe Kağıt, Canlı Ofset Baskı',
      '135-170gr Glossy Coated Paper with Vibrant Offset Printing'
    );
  }

  if (c === 13) {
    return tr3(
      targetLang,
      'ورق مكربن ذاتي النسخ (NCR) / مطاط ليزر نمساوي أصلي Trodat',
      'Oto-Kopili NCR Kağıt / Orijinal Trodat Lazer Kaşe',
      'Carbonless NCR Paper / Genuine Trodat Laser-Engraved Stamp'
    );
  }

  if (c === 14) {
    return tr3(
      targetLang,
      'كرتون كرافت طبيعي أو بريستول 300-350 غرام صديق للبيئة مع سلفان متين',
      'Doğa Dostu 300g-350g Doğal Kraft veya Bristol Karton',
      'Eco-Friendly 300-350gr Natural Kraft or American Bristol Cardboard'
    );
  }

  if (c === 15) {
    return tr3(
      targetLang,
      'خامات مخصصة للمطاعم والمقاهي آمنة للغذاء ومقاومة للماء والزيوت',
      'Gıda Uyumlu, Su ve Yağ Dayanıklı Restoran & Kafe Baskı Malzemesi',
      'Food-Safe, Water- & Oil-Resistant Hospitality Printing Material'
    );
  }

  if (c === 16) {
    return tr3(
      targetLang,
      'فينيل بوليمري لتغليف السيارات مانع لتجمع الهواء (Air-Release Cast Folyo)',
      'Hava Kanalı (Air-Release) Araç Kaplama Cast Folyosu',
      'Air-Release Polymeric Cast Vehicle Wrap Vinyl'
    );
  }

  if (c === 17) {
    return tr3(
      targetLang,
      'قطن طبيعي عالي الجودة مع طباعة حرارية DTF ثابتة ضد الغسيل',
      'Yüksek Kaliteli Pamuklu Kumaş, Yıkamaya Dayanıklı DTF Baskı',
      'Premium Cotton Apparel Fabric with Wash-Resistant DTF Print'
    );
  }

  if (c === 18 || c === 19 || c === 21 || c === 22) {
    return tr3(
      targetLang,
      'خامات هدايا ومناسبات فاخرة مقاومة للاستخدام اليومي المتكرر',
      'Günlük Kullanıma Uygun Dayanıklı Promosyon ve Kurumsal Hediye Malzemesi',
      'Premium Durable Promotional & Corporate Gift Material'
    );
  }

  if (c === 20 || c === 31 || c === 32) {
    return tr3(
      targetLang,
      'خشب طبيعي / MDF / أكريليك مقصوص ومحفور بالليزر بدقة متناهية',
      'Hassas Lazer Kesim ve İşlemeli Doğal Ahşap / MDF / Pleksi',
      'Precision Laser-Cut & Engraved Natural Wood / MDF / Acrylic'
    );
  }

  if (c >= 37 && c <= 44) {
    return tr3(
      targetLang,
      'خامات تصنيع احترافية فاخرة مقصوصة بدقة ليزر وطباعة UV عالية الثبات',
      'Lazer Kesim ve Yüksek Dayanımlı UV Baskılı Profesyonel Malzeme',
      'Precision Laser-Finished & UV-Printed Professional Commercial Material'
    );
  }

  return tr3(
    targetLang,
    'خامات ومواد احترافية معتمدة وفق أعلى معايير الجودة التركية',
    'Standartlara Uygun Yüksek Kaliteli Profesyonel Malzeme',
    'Certified Commercial-Grade Printing & Signage Material'
  );
}

/**
 * Returns an accurate production and preparation lead time in AR, TR, or EN.
 */
export function getProductProductionDuration(product: Product, selectedVariant?: Variant | null, lang: string = 'ar'): string {
  const targetLang = resolveLang(lang);
  const v = selectedVariant as any;
  const vDuration = v?.productionDuration || v?.prepTime || v?.duration || v?.leadTime || v?.shippingDuration || v?.deliveryTime;
  if (vDuration && typeof vDuration === 'string' && vDuration.trim()) {
    return localizeDurationString(vDuration.trim(), targetLang);
  }

  const p = product as any;
  const pDuration = p?.productionDuration || p?.prepTime || p?.duration || p?.leadTime || p?.shippingDuration || p?.deliveryTime;
  if (pDuration && typeof pDuration === 'string' && pDuration.trim()) {
    return localizeDurationString(pDuration.trim(), targetLang);
  }

  const c = Number(product.catId);
  if (c === 1) return tr3(targetLang, '24-48 ساعة عمل', '24-48 İş Saati', '24-48 Business Hours');
  if (c === 2 || c === 14) return tr3(targetLang, '3-5 أيام عمل', '3-5 İş Günü', '3-5 Business Days');
  if (c === 3 || c === 5 || c === 11) return tr3(targetLang, '1-2 يوم عمل', '1-2 İş Günü', '1-2 Business Days');
  if (c === 6 || c === 13) return tr3(targetLang, '24-48 ساعة', '24-48 Saat', '24-48 Hours');
  if (c === 9 || c === 18) return tr3(targetLang, '2-4 أيام عمل', '2-4 İş Günü', '2-4 Business Days');

  return tr3(targetLang, '2-3 أيام عمل', '2-3 İş Günü', '2-3 Business Days');
}

/**
 * Formats a production duration with '+ شحن' / '+ Kargo' / '+ Shipping'
 */
export function formatDurationWithShipping(duration: string, lang: string = 'ar'): string {
  const targetLang = resolveLang(lang);
  if (!duration || !duration.trim()) {
    return tr3(targetLang, '2-3 أيام عمل + شحن', '2-3 İş Günü + Kargo', '2-3 Business Days + Shipping');
  }
  const clean = localizeDurationString(duration.trim(), targetLang);
  const lower = clean.toLowerCase();

  if (lower.includes('شحن') || lower.includes('kargo') || lower.includes('shipping') || lower.includes('teslimat') || lower.includes('توصيل')) {
    return clean;
  }

  return tr3(targetLang, `${clean} + شحن`, `${clean} + Kargo`, `${clean} + Shipping`);
}

/**
 * Detects whether a product belongs to 100% Digital Agency Services (no physical shipping).
 */
export function isDigitalProduct(product?: { catId?: number; subCatName?: string; category?: string; nameAr?: string; nameTr?: string } | null): boolean {
  if (!product) return false;
  const cid = Number(product.catId);
  if (cid === 27 || cid === 23 || cid === 1) return true;
  if (cid === 24 || cid === 26) return false;
  const combined = `${product.subCatName || ''} ${product.category || ''} ${product.nameAr || ''} ${product.nameTr || ''}`.toLowerCase();
  return (
    combined.includes('برمج') ||
    combined.includes('رقمي') ||
    combined.includes('yazılım') ||
    combined.includes('dijital') ||
    combined.includes('سيرفر') ||
    combined.includes('تطبيق') ||
    combined.includes('موقع إلكتروني') ||
    combined.includes('متجر إلكتروني') ||
    combined.includes('qr منيو') ||
    combined.includes('web sitesi') ||
    combined.includes('seo') ||
    combined.includes('استضافة') ||
    combined.includes('خرائط جوجل')
  );
}

const PRINT_TYPE_TRANSLATIONS: Record<string, { tr: string; en: string }> = {
  'تجهيزات مناسبات': { tr: 'Etkinlik & Organizasyon Baskıları', en: 'Event & Occasion Printing' },
  'تغليف وعلب': { tr: 'Kutu & Ambalaj Üretimi', en: 'Packaging & Box Manufacturing' },
  'منتجات خشب وليزر': { tr: 'Ahşap & Lazer Kesim Ürünleri', en: 'Wood & Laser-Cut Products' },
  'دروع وجوائز': { tr: 'Plaket & Ödül Üretimi', en: 'Trophies & Awards' },
  'هدايا ترويجية': { tr: 'Kurumsal Promosyon Ürünleri', en: 'Promotional Corporate Gifts' },
  'طباعة UV': { tr: 'Doğrudan UV Baskı', en: 'Direct Flatbed UV Printing' },
  'مطبوعات تجارية': { tr: 'Ticari Ofset Matbaa', en: 'Commercial Offset Printing' },
  'ملابس ويونيفورم': { tr: 'Tekstil & Kurumsal İş Kıyafetleri', en: 'Apparel & Corporate Uniforms' },
  'مطبوعات سيارات': { tr: 'Araç Giydirme & Reklam Baskı', en: 'Vehicle Graphics & Printing' },
  'مطبوعات مطاعم': { tr: 'Restoran & Kafe Matbaa Ürünleri', en: 'Restaurant & Cafe Printing' },
  'أختام ومستلزمات': { tr: 'Kaşe & Ofis Malzemeleri', en: 'Stamps & Office Supplies' },
  'ستاندات معارض': { tr: 'Fuar & Sergi Standları', en: 'Exhibition & Trade Show Stands' },
  'طباعة أعلام': { tr: 'Dijital Bayrak Baskısı', en: 'Digital Flag Printing' },
  'مطبوعات ترويجية': { tr: 'Tanıtım & Promosyon Baskıları', en: 'Promotional Printing' },
  'خدمات طباعة': { tr: 'Özel Baskı Hizmetleri', en: 'Custom Printing Services' },
  'طباعة فلكس': { tr: 'Vinil Branda & Afiş Baskı', en: 'Flex Vinyl Banner Printing' },
  'طباعة وقص': { tr: 'Folyo Bas-Kes (Print & Cut)', en: 'Vinyl Print & Contour Cut' },
  'مطبوعات دعائية': { tr: 'Reklam & Tanıtım Baskıları', en: 'Advertising Print Media' },
  'تصنيع آرمات': { tr: 'Işıklı / Işıksız Tabela İmalatı', en: 'Custom Signboard Fabrication' },
  'طباعة وقص مسطحات': { tr: 'Sert Zemin UV Baskı & CNC Kesim', en: 'Rigid Board UV Print & CNC Cut' },
  'مطبوعات معارض': { tr: 'Fuar & Etkinlik Baskıları', en: 'Exhibition Print Graphics' },
  'طباعة فينيل سيارات': { tr: 'Cast Araç Kaplama Folyosu Baskı', en: 'Cast Vehicle Wrap Vinyl Print' },
  'مطبوعات شركات': { tr: 'Kurumsal Kimlik Matbaa Ürünleri', en: 'Corporate Identity Stationery' },
  'طباعة لوحات عقارية': { tr: 'Emlak Afiş & Tabela Baskısı', en: 'Real Estate Signage Printing' },
  'فنون ريزين وإيبوكسي': { tr: 'Epoksi & Reçine Tasarım Ürünleri', en: 'Custom Epoxy & Resin Crafts' },
  'طباعة معدن': { tr: 'Metal & Alüminyum UV / Lazer Baskı', en: 'Metal & Aluminum Printing' },
  'مفروشات شخصية': { tr: 'Kişiye Özel Tekstil Baskısı', en: 'Custom Home Textile Printing' },
  'طباعة فينيل': { tr: 'Yapışkanlı Folyo Dijital Baskı', en: 'Adhesive Vinyl Printing' },
  'مطبوعات بلاستيكية': { tr: 'PVC & Plastik Kart / Etiket Baskı', en: 'PVC & Plastic Printing' },
  'تصنيع لوحات': { tr: 'Özel Tabela & Pano İmalatı', en: 'Custom Sign Manufacturing' },
  'مطبوعات مالية': { tr: 'Resmi Evrak, Makbuz & Fatura Baskı', en: 'Business Forms & Receipt Books' },
  'تصنيع ديكور': { tr: 'İç Mekan Dekorasyon İmalatı', en: 'Interior Decor Fabrication' },
  'إلكترونيات وديكور': { tr: 'LED & Işıklı Dekorasyon Ürünleri', en: 'LED & Illuminated Decor' },
  'قص فينيل سيارات': { tr: 'Araç İçin Özel Folyo Kesim', en: 'Precision Vehicle Vinyl Cut' },
  'مطبوعات مؤسسية': { tr: 'Kurumsal Matbaa Çözümleri', en: 'Institutional Print Solutions' },
  'طباعة وقص + حماية أرضية': { tr: 'Zemin Laminasyonlu Bas-Kes Folyo', en: 'Floor-Laminated Print & Cut' },
  'طباعة أقمشة': { tr: 'Tekstil & Kumaş Dijital Baskı', en: 'Fabric & Textile Printing' },
  'طباعة UV DTF': { tr: '3D Kristal UV DTF Transfer Baskı', en: '3D Crystal UV DTF Transfer' },
  'مطبوعات كروت': { tr: 'Kartvizit & Özel Kart Baskısı', en: 'Business Card Printing' },
  'مطبوعات مغناطيسية': { tr: 'Mıknatıslı Magnet Baskı', en: 'Custom Magnet Printing' },
  'طباعة فينيل عاكس': { tr: 'Reflektif Folyo Baskı', en: 'Reflective Vinyl Printing' },
  'هدايا شخصية': { tr: 'Kişiye Özel Hediye Baskısı', en: 'Personalized Gift Printing' },
  'تصنيع لايت بوكس': { tr: 'Işıklı Lightbox Kasa İmalatı', en: 'LED Lightbox Fabrication' },
  'أفلام تظليل': { tr: 'Cam Filmi & Kumlama Uygulamaları', en: 'Window Tinting & Privacy Film' },
  'خدمات سيارات': { tr: 'Araç Reklam & Kaplama Hizmetleri', en: 'Vehicle Branding Services' },
  'طباعة بوسترات': { tr: 'Yüksek Çözünürlüklü Poster Baskı', en: 'High-Resolution Poster Printing' },
  'طباعة كانفاس': { tr: 'Ahşap Şaseli Kanvas Tablo Baskı', en: 'Stretched Canvas Art Printing' },
  'طباعة مسطحات': { tr: 'Flatbed Sert Zemin Baskı', en: 'Flatbed Rigid Substrate Print' },
  'إطارات بوستر': { tr: 'Alüminyum Poster Çerçeveleri', en: 'Aluminum Snap Poster Frames' },
  'خدمة طباعة UV': { tr: 'Profesyonel UV Baskı Hizmeti', en: 'Custom UV Printing Service' },
  'تغليف سيارات': { tr: 'Komple & Bölgesel Araç Giydirme', en: 'Full & Partial Vehicle Wrapping' },
  'طباعة ورق جدران UV': { tr: 'Özel Ölçü UV Duvar Kağıdı Baskı', en: 'Custom UV Wallpaper Printing' },
  'قص وطباعة سيارات': { tr: 'Araç Folyo Baskı & Kesim', en: 'Vehicle Vinyl Print & Cut' },
  'تصنيع هوائيات': { tr: 'Şişme & Dış Mekan Tanıtım Ürünleri', en: 'Outdoor Inflatable Displays' },
  'خدمات مخصصة': { tr: 'Projeye Özel Üretim Hizmetleri', en: 'Bespoke Fabrication Services' },
  'طباعة وقص UV': { tr: 'UV Baskı & Hassas Kesim', en: 'UV Printing & Precision Cut' },
  'مطبوعات إعلانية': { tr: 'Reklam & İlan Baskı Ürünleri', en: 'Commercial Advertising Prints' },
  'طباعة داخلية': { tr: 'İç Mekan Yüksek Çözünürlüklü Baskı', en: 'Indoor High-Resolution Print' },
  'طباعة أفلام ضوئية': { tr: 'Duratrans / Backlit Işıklı Film Baskı', en: 'Backlit Lightbox Film Printing' },
  'طباعة بيلبورد': { tr: 'Billboard & Açıkhava Afiş Baskı', en: 'Billboard & OOH Poster Print' },
  'مستلزمات سيارات': { tr: 'Araç İçi & Dışı Aksesuar Baskı', en: 'Automotive Print Accessories' },
  'طباعة UV عكسية': { tr: 'Pleksi / Cam Arkası Ters UV Baskı', en: 'Reverse Second-Surface UV Print' },
  'ستاندات بوستر': { tr: 'Ayaklı Poster & Menü Standları', en: 'Standing Poster Display Stands' },
  'ستاندات طرقية': { tr: 'Kaldırım Panosu & Dış Mekan Standı', en: 'Outdoor Sidewalk A-Frame Stands' },
  'تصنيع مجسمات 3D': { tr: '3D Maket & Özel Dekor İmalatı', en: '3D Prop & Model Fabrication' },
  'قص فينيل': { tr: 'Plotter Folyo Kesim', en: 'Plotter Vinyl Lettering Cut' },
  'طباعة شوادر محلات': { tr: 'Tente & Branda Dijital Baskı', en: 'Awning & Storefront Canopy Print' },
  'ستاندات ترويج': { tr: 'Tadım & Tanıtım Standları', en: 'Promotional Sampling Counters' },
  'خدمة تغليف وحماية': { tr: 'Laminasyon & Koruma Kaplama', en: 'Protective Lamination Service' },
  'صالونات وتجميل': { tr: 'Güzellik Salonu & Kozmetik Baskıları', en: 'Beauty Salon & Spa Branding' },
  'طباعة ماغنيت': { tr: 'Araç & Dolap Magnet Baskısı', en: 'Custom Magnet Printing' },
  'تصنيع ستاندات': { tr: 'Özel Teşhir Standı İmalatı', en: 'Custom Display Stand Fabrication' },
  'ستاندات عرض': { tr: 'Ürün Teşhir & Broşür Standları', en: 'Retail Display & Brochure Stands' },
  'حوامل أكريليك': { tr: 'Lazer Kesim Pleksi Stand & Tutucular', en: 'Laser-Cut Acrylic Holders' },
  'مطبوعات ذكية': { tr: 'QR & NFC Akıllı Dijital Baskılar', en: 'Smart QR & NFC Print Products' },
  'إلكترونيات وآرمات': { tr: 'LED Ekran & Elektronik Tabela', en: 'LED Displays & Electronic Signs' },
  'خامات فينيل': { tr: 'Profesyonel Folyo & Medya Ruloları', en: 'Professional Vinyl Media Rolls' },
  'طباعة وقص رملي': { tr: 'Buzlu Kumlama Cam Folyosu Kesim', en: 'Frosted Glass Film Print & Cut' },
  'ستاندات إرشاد': { tr: 'Yönlendirme & Bilgilendirme Panoları', en: 'Wayfinding & Directional Stands' },
  'طباعة واسعة': { tr: 'Geniş Format Dijital Baskı', en: 'Wide-Format Digital Printing' },
  'طباعة وقص + إيبوكسي': { tr: 'Damla Etiket (Epoksi Kabartmalı)', en: '3D Domed Epoxy Resin Stickers' },
};

function localizePrintType(raw: string | undefined, lang: Lang): string {
  const clean = (raw || '').trim();
  if (!clean) {
    return tr3(
      lang,
      'طباعة ديجيتال / أوفست احترافية عالية الدقة CMYK',
      'Yüksek Çözünürlüklü Profesyonel CMYK Dijital / Ofset Baskı',
      'High-Resolution Professional CMYK Digital / Offset Printing'
    );
  }
  if (lang === 'ar') return formatUnitsLtr(clean);
  const mapped = PRINT_TYPE_TRANSLATIONS[clean];
  if (mapped) return mapped[lang];
  if (!HAS_ARABIC_REGEX.test(clean)) return formatUnitsLtr(clean);
  return tr3(
    lang,
    clean,
    'Yüksek Çözünürlüklü Profesyonel CMYK Dijital / Ofset Baskı',
    'High-Resolution Professional CMYK Digital / Offset Printing'
  );
}

/**
 * Tab 1: Technical Specifications (المواصفات الفنية الخاصة بالمنتج) — AR / TR / EN.
 */
export function getProductSpecificationsList(
  product: Product,
  selectedVariant?: Variant | null,
  langOrIsAr: Lang | boolean = 'ar'
): string[] {
  const lang = resolveLang(langOrIsAr);
  const isAr = lang === 'ar';
  const direct = selectedVariant?.specifications || product.specifications;
  if (direct) {
    if (Array.isArray(direct)) {
      const list = direct
        .map((s) => formatUnitsLtr(String(s).trim()))
        .filter((s) => Boolean(s) && (isAr || (!HAS_ARABIC_REGEX.test(s) && (lang !== 'en' || !HAS_TURKISH_CHARS_REGEX.test(s)))));
      if (list.length > 0) return list;
    }
    if (typeof direct === 'string' && direct.trim()) {
      const list = direct
        .split(/\r?\n|•|;|\|/)
        .map((s) => formatUnitsLtr(s.trim().replace(/^[-*•\d.]+\s*/, '')))
        .filter((s) => s.length > 0 && (isAr || (!HAS_ARABIC_REGEX.test(s) && (lang !== 'en' || !HAS_TURKISH_CHARS_REGEX.test(s)))));
      if (list.length > 0) return list;
    }
  }

  if (isDigitalProduct(product)) {
    if (lang === 'en') {
      return [
        'Clean software architecture built to modern security and high-performance standards.',
        'Fully responsive UI/UX design optimized 100% for mobile phones, tablets, and desktops.',
        'Flexible multilingual admin dashboard for managing content, orders, and daily analytics.',
        'Post-delivery technical support, stability assurance, and ongoing security updates.',
      ];
    }
    return isAr
      ? [
          'هندسة برمجية نظيفة ومبنية وفق أحدث معايير الأمان والأداء العالي.',
          'تصميم واجهات مستخدم متجاوبة (Responsive UI/UX) متوافقة 100% مع الهواتف والحواسيب.',
          'لوحة تحكم إدارية مرنة لإدارة البيانات والتقارير والعمليات اليومية.',
          'دعم فني وضمان سلامة واستقرار النظام والتحديثات الأمنية بعد التسليم.',
        ]
      : [
          'Yüksek performans ve kurumsal güvenlik standartlarına uygun temiz kod mimarisi.',
          'Tüm mobil cihazlar ve tabletlerle tam uyumlu modern, duyarlı (Responsive) arayüz.',
          'Kullanıcı dostu, Türkçe, Arapça ve İngilizce destekli esnek yönetim ve raporlama paneli.',
          'Teslimat sonrası teknik destek, stabilite güvencesi ve güvenlik güncellemeleri.',
        ];
  }

  const specs: string[] = [];
  const mat = getProductMaterial(product, selectedVariant, lang);
  if (mat) {
    specs.push(tr3(lang, `المادة والخامة: ${mat}`, `Malzeme ve Yapı: ${mat}`, `Material & Finish: ${mat}`));
  }
  const ebat = getProductEbat(product, selectedVariant, lang);
  if (ebat) {
    specs.push(tr3(lang, `المقاس والأبعاد: ${ebat}`, `Ebat ve Boyutlar: ${ebat}`, `Size & Dimensions: ${ebat}`));
  }
  const pType = localizePrintType(product.printType, lang);
  if (pType) {
    specs.push(tr3(lang, `نوع المطبوعات: ${pType}`, `Baskı Türü: ${pType}`, `Print / Production Type: ${pType}`));
  }
  const dur = getProductProductionDuration(product, selectedVariant, lang);
  if (dur) {
    specs.push(tr3(lang, `مدة التحضير والتجهيز: ${dur}`, `Hazırlık ve Üretim Süresi: ${dur}`, `Production Lead Time: ${dur}`));
  }
  const rawUnit = selectedVariant?.unitNote || product.unitNote;
  if (rawUnit) {
    const localizedUnit = localizeUnitNoteString(rawUnit, lang);
    specs.push(tr3(lang, `الوحدة وملاحظة القياس: ${localizedUnit}`, `Birim / Paket Notu: ${localizedUnit}`, `Unit / Pack Quantity: ${localizedUnit}`));
  }
  const weight = product.weightKg;
  if (weight && weight !== '-') {
    specs.push(tr3(lang, `الوزن التقريبي: ${weight} كغ`, `Yaklaşık Ağırlık: ${weight} kg`, `Approx. Weight: ${weight} kg`));
  }
  if (!isAr && specs.length < 4) {
    specs.push(
      lang === 'en'
        ? 'Durability: Commercial-grade finish engineered to resist UV exposure and heavy daily use.'
        : 'Dayanıklılık: Dış mekan koşullarına, UV ışınlarına ve günlük kullanıma tam dayanıklı yapı.'
    );
  }

  return specs.map(formatUnitsLtr);
}

/**
 * Tab 2: File preparation instructions (تعليمات الملفات) — AR / TR / EN.
 */
export function getProductFileInstructions(
  product: Product,
  selectedVariant?: Variant | null,
  langOrIsAr: Lang | boolean = 'ar'
): string[] {
  const lang = resolveLang(langOrIsAr);
  const isAr = lang === 'ar';
  const direct = selectedVariant?.fileInstructions || product.fileInstructions;
  if (direct) {
    if (Array.isArray(direct)) {
      const list = direct
        .map((s) => formatUnitsLtr(String(s)))
        .filter((s) => Boolean(s) && (isAr || (!HAS_ARABIC_REGEX.test(s) && (lang !== 'en' || !HAS_TURKISH_CHARS_REGEX.test(s)))));
      if (list.length > 0) return list;
    }
    if (typeof direct === 'string' && direct.trim()) {
      const list = direct
        .split(/\r?\n|•|;/)
        .map((s) => formatUnitsLtr(s.trim().replace(/^[-*•\d.]+\s*/, '')))
        .filter((s) => Boolean(s) && (isAr || (!HAS_ARABIC_REGEX.test(s) && (lang !== 'en' || !HAS_TURKISH_CHARS_REGEX.test(s)))));
      if (list.length > 0) return list;
    }
  }

  if (isDigitalProduct(product)) {
    if (lang === 'en') {
      return [
        'Please share a brief summary of your project requirements and desired features.',
        'Attach your company logo and brand guidelines in vector format (AI, SVG, PDF) if available.',
        'Specify the domain name or hosting details where the project will be deployed.',
        'Our technical team will reach out directly via WhatsApp to confirm the timeline and start production.',
      ];
    }
    return isAr
      ? [
          'يرجى تزويدنا بملف متطلبات المشروع أو ملخص الفكرة والوظائف المطلوبة.',
          'إرفاق ملف الشعار والهوية البصرية إن وجدت بصيغة فيكتور (AI, SVG, PDF).',
          'تحديد بيانات النطاق (Domain) أو الاستضافة التي ترغب بربط المشروع عليها.',
          'سيقوم الفريق التقني بالتواصل المباشر عبر الواتساب لتنسيق الجدول الزمني وبدء التنفيذ.',
        ]
      : [
          'Lütfen proje gereksinim özetinizi veya istenen sistem fonksiyonlarını iletin.',
          'Varsa firma logonuzu ve kurumsal kimlik dosyalarınızı vektörel formatta (AI, SVG, PDF) yükleyin.',
          'Projeyi bağlamak istediğiniz Domain veya Hosting bilgilerini belirtin.',
          'Teknik ekibimiz detaylı iş takvimi ve geliştirme süreci için sizinle doğrudan iletişime geçecektir.',
        ];
  }

  const c = Number(product.catId);
  if (c === 9 || c === 11 || c === 12) {
    if (lang === 'en') {
      return [
        'Upload print-ready artwork in high-resolution PDF, AI, PSD, or TIFF format at 300 DPI.',
        'Use CMYK color mode exclusively to ensure accurate color matching on press.',
        'Leave at least 3 mm safety margin and bleed on every edge.',
        'Convert all fonts and text elements to outlines (Create Outlines / Curves).',
      ].map(formatUnitsLtr);
    }
    return (
      isAr
        ? [
            'يرجى رفع الملف بصيغة PDF عالية الجودة أو AI أو PSD أو TIFF بدقة 300 DPI.',
            'نظام الألوان المعتمد للطباعة هو CMYK حصراً لضمان مطابقة درجات الألوان.',
            'ترك هامش أمان داخلي للقص لا يقل عن 3 ملم من كل جهة.',
            'تحويل جميع الخطوط والنصوص في التصميم إلى مسارات (Create Outlines / Curves).',
          ]
        : [
            'Lütfen dosyanızı 300 DPI çözünürlükte PDF, AI, PSD veya TIFF olarak yükleyin.',
            'Baskı için renk modu CMYK olmalıdır (RGB renklerde ton farkı oluşabilir).',
            'Her kenardan en az 3 mm kesim güvenlik payı (taşma payı) bırakın.',
            'Tüm metin ve fontları eğriye (Convert to Curves / Outlines) çevirin.',
          ]
    ).map(formatUnitsLtr);
  }

  if (c === 2 || c === 3 || c === 4 || c === 7 || c === 5 || c === 6) {
    if (lang === 'en') {
      return [
        'Vector formats (AI, EPS, PDF) are preferred for razor-sharp large-format printing.',
        'For raster/bitmap images: supply 150 - 300 DPI at actual 1:1 print scale.',
        'Set your color profile to CMYK for rich, consistent outdoor ink saturation.',
        'Place custom contour cut paths on a separate spot-color layer named CutContour.',
      ].map(formatUnitsLtr);
    }
    return (
      isAr
        ? [
            'يفضل إرسال التصاميم بصيغ فيكتور (AI, EPS, PDF) لضمان أعلى وضوح في المقاسات الكبيرة.',
            'للصور النقطية (Bitmap): دقة 150 - 300 DPI على المقاس الحقيقي (1:1).',
            'نظام الألوان: CMYK لضمان تشبع لوني تام وثبات في الطباعة الرقمية الخارجية.',
            'تحديد خطوط القص أو التفريغ (CutContour) بلون خاص منفصل في حال طلب القص الخاص.',
          ]
        : [
            'Büyük ebatlı baskılarda en yüksek netlik için vektörel (AI, EPS, PDF) dosyalar tercih edilir.',
            'Piksel tabanlı görsellerde birebir (1:1) ölçüde 150 - 300 DPI çözünürlük önerilir.',
            'Dış mekan dijital baskıda tam renk doygunluğu için renk profili CMYK olmalıdır.',
            'Özel kesim (Baskes) için kesim çizgileri ayrı bir katmanda (CutContour) belirtilmelidir.',
          ]
    ).map(formatUnitsLtr);
  }

  if (lang === 'en') {
    return [
      'Accepted file formats: PDF, AI, PSD, SVG, or high-resolution JPG/PNG.',
      'Recommended resolution: 300 DPI with CMYK color profile.',
      'Keep important text and logos away from trim edges for clean cutting.',
    ].map(formatUnitsLtr);
  }

  return (
    isAr
      ? [
          'صيغ الملفات المقبولة: PDF, AI, PSD, SVG, أو صور عالية الدقة JPG/PNG.',
          'الدقة الموصى بها: 300 DPI ونظام الألوان CMYK.',
          'التأكد من عدم وجود نصوص ملتصقة بأطراف التصميم.',
        ]
      : [
          'Kabul edilen dosya formatları: PDF, AI, PSD, SVG veya yüksek çözünürlüklü JPG/PNG.',
          'Önerilen çözünürlük: 300 DPI ve CMYK renk modu.',
          'Kenarlarda metinlerin kesilmemesi için güvenlik mesafesi bırakın.',
        ]
  ).map(formatUnitsLtr);
}

/**
 * Tab 3: Production & Shipping info (الإنتاج والشحن) — AR / TR / EN.
 */
export function getProductShippingInfo(
  product: Product,
  selectedVariant?: Variant | null,
  langOrIsAr: Lang | boolean = 'ar'
): { duration: string; steps: { title: string; desc: string }[]; customNotice?: string } | null {
  if (isDigitalProduct(product)) {
    return null;
  }

  const lang = resolveLang(langOrIsAr);
  const isAr = lang === 'ar';
  const duration = getProductProductionDuration(product, selectedVariant, lang);
  const material = getProductMaterial(product, selectedVariant, lang);
  const direct = selectedVariant?.shippingInfo || product.shippingInfo;

  let customNotice: string | undefined = undefined;
  let customSteps: { title: string; desc: string }[] | undefined = undefined;

  if (direct) {
    if (Array.isArray(direct) && direct.length > 0) {
      const validItems = direct
        .map((item) => String(item).trim())
        .filter((item) => Boolean(item) && (isAr || (!HAS_ARABIC_REGEX.test(item) && (lang !== 'en' || !HAS_TURKISH_CHARS_REGEX.test(item)))));
      if (validItems.length > 0) {
        customSteps = validItems.map((item, idx) => ({
          title: tr3(lang, `مرحلة ${idx + 1}`, `Aşama ${idx + 1}`, `Step ${idx + 1}`),
          desc: formatUnitsLtr(item),
        }));
      }
    } else if (
      typeof direct === 'string' &&
      direct.trim() &&
      (isAr || (!HAS_ARABIC_REGEX.test(direct) && (lang !== 'en' || !HAS_TURKISH_CHARS_REGEX.test(direct))))
    ) {
      const lines = direct.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      if (lines.length > 1) {
        customSteps = lines.map((line, idx) => ({
          title: tr3(lang, `مرحلة ${idx + 1}`, `Aşama ${idx + 1}`, `Step ${idx + 1}`),
          desc: formatUnitsLtr(line.replace(/^[-*•\d.]+\s*/, '')),
        }));
      } else {
        customNotice = formatUnitsLtr(direct.trim());
      }
    }
  }

  return {
    duration,
    customNotice,
    steps: customSteps || [
      {
        title: tr3(lang, '1. فحص وتدقيق الملف الفني', '1. Teknik Dosya Kontrolü', '1. Pre-Press Artwork Inspection'),
        desc: tr3(
          lang,
          'فحص دقة الألوان بنظام CMYK وتأكيد أمان أبعاد وهوامش القص بواسطة فني متخصص.',
          'CMYK renk profili ve kesim payı uzman grafiker tarafından incelenir.',
          'Our pre-press specialists verify CMYK color accuracy, resolution, and trim margins before printing.'
        ),
      },
      {
        title: tr3(lang, `2. الطباعة والتصنيع الآلي (${duration})`, `2. Baskı ve İmalat (${duration})`, `2. Printing & Fabrication (${duration})`),
        desc: tr3(
          lang,
          `استخدام خامات معتمدة (${material}) مع آلات طباعة رقمية وقص دقيق عالي الجودة.`,
          `Onaylı malzemeler (${material}) ile yüksek hassasiyetli dijital baskı ve kesim.`,
          `Produced with certified materials (${material}) on industrial-grade digital, offset, and CNC presses.`
        ),
      },
      {
        title: tr3(lang, '3. مراقبة الجودة والتغليف المتين', '3. Kalite Kontrol & Güvenli Ambalaj', '3. Quality Control & Protective Packaging'),
        desc: tr3(
          lang,
          'فحص نهائي لكل قطعة وتغليف مقاوم للصدمات والرطوبة لضمان وصول المنتج سليماً 100%.',
          'Darbe ve nem korumalı özel ambalajlama ile kusursuz teslimat güvencesi.',
          'Every item is inspected and packed in shock- and moisture-resistant cartons for 100% safe arrival.'
        ),
      },
      {
        title: tr3(
          lang,
          '4. الشحن اللوجستي السريع (تركيا ودولي)',
          '4. Hızlı Kargo Teslimatı (Türkiye & Uluslararası)',
          '4. Tracked Courier Delivery (Turkey & International)'
        ),
        desc: tr3(
          lang,
          'تسليم سريع لباب منزلك أو مقر شركتك مع كود تتبع مباشر للشحنة.',
          'Kapınıza kadar takip kodlu güvenli ve hızlı teslimat.',
          'Fast door-to-door courier shipping with live tracking code straight to your business or address.'
        ),
      },
    ],
  };
}
