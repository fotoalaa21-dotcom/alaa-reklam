import { Product, Variant } from '../types';
import { CATEGORIES } from '../constants';
import { shouldUseTurkishTechnicalVariantLabel, getCompactVariantCardLabel } from './productSpecs';

export interface ApprovedVariantTranslation {
  ar: string;
  en: string;
}

/**
 * Approved Arabic print-industry glossary + clean English equivalents
 * for technical Turkish variant labels.
 */
export const APPROVED_VARIANT_TRANSLATIONS: Record<string, ApprovedVariantTranslation> = {
  'Solvent': { ar: 'طباعة سولفنت', en: 'Solvent Print' },
  'UV': { ar: 'طباعة يوفي (UV)', en: 'UV Print' },
  'Double (UV)': { ar: 'طباعة مضاعفة (Double UV)', en: 'Double UV Print' },
  '4 Renk + Beyaz (UV)': { ar: 'طباعة 4 ألوان + أبيض (UV)', en: '4 Colors + White (UV)' },
  '4 Renk + Beyaz Bas-Kes (UV)': { ar: 'طباعة وقص 4 ألوان + أبيض (UV)', en: '4 Colors + White Print & Cut (UV)' },
  'Laminasyon': { ar: 'تغليف سلوفان حراري', en: 'Thermal Lamination' },
  'Tek Yön': { ar: 'وجه واحد', en: 'Single-Sided' },
  'Çift Yön': { ar: 'وجهان', en: 'Double-Sided' },
  'Double / Çift Yön': { ar: 'مضاعف / وجهان', en: 'Double / Double-Sided' },
  'Tek Yön (UV)': { ar: 'وجه واحد (UV)', en: 'Single-Sided (UV)' },
  'Çift Yön (UV)': { ar: 'وجهان (UV)', en: 'Double-Sided (UV)' },
  'CNC Özel Kesim': { ar: 'قص CNC حسب الطلب', en: 'Custom CNC Cut' },
  'Çift Yön + CNC Özel Kesim': { ar: 'وجهان + قص CNC حسب الطلب', en: 'Double-Sided + Custom CNC Cut' },
  'Dönkart + Özel CNC Kesim': { ar: 'دونكارت معلق + قص CNC حسب الطلب', en: 'Hanging Wobbler + Custom CNC Cut' },
  'Düz Kesim (UV)': { ar: 'قص مستقيم (UV)', en: 'Straight Cut (UV)' },
  'CNC Özel Kesim (UV)': { ar: 'قص CNC حسب الطلب (UV)', en: 'Custom CNC Cut (UV)' },
  'Bas-Kes (Solvent)': { ar: 'طباعة وقص (سولفنت)', en: 'Print & Cut (Solvent)' },
  'Bas-Kes (UV)': { ar: 'طباعة وقص (UV)', en: 'Print & Cut (UV)' },
  'Bas-Kes': { ar: 'طباعة وقص', en: 'Print & Cut' },
  'Laminasyon Bas-Kes': { ar: 'تغليف سلوفان حراري + طباعة وقص', en: 'Thermal Lamination + Print & Cut' },
  'Folyo Bas-Kes (Solvent)': { ar: 'فينيل طباعة وقص (سولفنت)', en: 'Vinyl Print & Cut (Solvent)' },
  'Folyo Bas-Kes (UV)': { ar: 'فينيل طباعة وقص (UV)', en: 'Vinyl Print & Cut (UV)' },
  'Mat Folyo Bas-Kes': { ar: 'فينيل مت بدون لامعه + طباعة وقص', en: 'Matte Vinyl Print & Cut' },
  'Folyo + Laminasyon Bas-Kes': { ar: 'فينيل + تغليف سلوفان حراري + طباعة وقص', en: 'Vinyl + Thermal Lamination Print & Cut' },
  'UV + Laminasyon': { ar: 'طباعة UV + تغليف سلوفان حراري', en: 'UV Print + Thermal Lamination' },
  'Petekli (UV)': { ar: 'فينيل عاكس خلية نحل (UV)', en: 'Honeycomb Reflective (UV)' },
  'Sadece Kesim (Baskısız)': { ar: 'قص فقط (بدون طباعة)', en: 'Cut Only (No Print)' },
  'Parlak': { ar: 'لامع', en: 'Glossy' },
  'Mat': { ar: 'مت بدون لامعه', en: 'Matte' },
  '300gr Bristol': { ar: 'كرتون بريستول 300 غرام', en: '300gr Bristol Cardstock' },
  '400gr Mat Laklı': { ar: 'غلاف 400 غرام مت بدون لامعه مع لك موضعي', en: '400gr Matte Spot UV Cover' },
  '350gr Parlak Selefonlu': { ar: 'غلاف 350 غرام سلوفان لامع', en: '350gr Glossy Laminated Cover' },
  '300gr Bristol Kapaklı': { ar: 'غلاف كرتون بريستول 300 غرام', en: '300gr Bristol Cover' },
  '400gr Mat Selefon Kabartma Laklı Kapak': { ar: 'غلاف 400 غرام مت بدون لامعه مع لك بارز', en: '400gr Matte Laminated Embossed UV Cover' },
  '350gr Mat Selefonlu (500 Adet)': { ar: 'سلوفان مت بدون لامعه 350 غرام (500 قطعة)', en: '350gr Matte Laminated (500 Pcs)' },
  '350gr Mat Selefonlu (1000 Adet)': { ar: 'سلوفان مت بدون لامعه 350 غرام (1000 قطعة)', en: '350gr Matte Laminated (1000 Pcs)' },
  '350gr Parlak Selefonlu (1000 Adet)': { ar: 'سلوفان لامع 350 غرام (1000 قطعة)', en: '350gr Glossy Laminated (1000 Pcs)' },
  'Pleksi 4 Renk': { ar: 'بليكسي طباعة 4 ألوان', en: 'Acrylic 4-Color Print' },
  'Pleksi 4 Renk + CNC Kesim': { ar: 'بليكسي 4 ألوان + قص CNC حسب الطلب', en: 'Acrylic 4-Color + Custom CNC Cut' },
  'Şeffaf Pleksi 4 Renk + Beyaz': { ar: 'بليكسي شفاف 4 ألوان + أبيض', en: 'Clear Acrylic 4-Color + White' },
  'Şeffaf Pleksi 4 Renk + Beyaz + CNC Kesim': { ar: 'بليكسي شفاف 4 ألوان + أبيض + قص CNC حسب الطلب', en: 'Clear Acrylic 4-Color + White + Custom CNC Cut' },
  '3 mm': { ar: 'سماكة 3 mm', en: '3 mm Thickness' },
  '4 mm': { ar: 'سماكة 4 mm', en: '4 mm Thickness' },
  '4 mm + CNC Özel Kesim': { ar: 'سماكة 4 mm + قص CNC حسب الطلب', en: '4 mm + Custom CNC Cut' },
  'Beyaz': { ar: 'أبيض', en: 'White' },
  'Raket 118.5x175 cm (Adet)': { ar: 'راكيت 118.5x175 cm (بالقطعة)', en: 'Citylight Poster 118.5x175 cm (Per Piece)' },
  'Raket Kaliteli (m²)': { ar: 'راكيت خامة عالية الجودة (بالمتر المربع)', en: 'Premium Citylight Poster (Per m²)' },
  'Raket (UV)': { ar: 'راكيت طباعة UV', en: 'Citylight Poster (UV)' },
  'Bina Cephe ve İskele Giydirme Mesh (Kolon Dikimli)': { ar: 'ميش واجهات وسقالات المباني (مخيط ومجهز)', en: 'Building Facade & Scaffolding Mesh (Hemmed)' },
};

/**
 * Terms explicitly confirmed by the store owner for 1-click bulk application across all matching products.
 */
export const USER_CONFIRMED_GLOSSARY_TERMS = new Set<string>([
  'Solvent',
  'UV',
  'UV + Laminasyon',
  'Tek Yön',
  'Çift Yön',
  'CNC Özel Kesim',
  'Bas-Kes',
  'Parlak',
  'Mat',
  'Laminasyon',
]);

export interface SampleTranslationPatch {
  sku: string;
  nameEn?: string;
  descTr?: string;
  expandedDescTr?: string;
}

export const SAMPLE_5_TRANSLATION_PATCHES: Record<string, SampleTranslationPatch> = {
  AYVG: {
    sku: 'AYVG',
    nameEn: 'Royal Embossed & Gold Foil Business Card Single-Sided 350gr Matte (1000 Cards)',
    descTr: '350gr mat kuşe kağıt üzerine sıcak altın varak ve derin gofre kabartma baskılı prestijli tek yönlü kartvizit (1000 Adet).',
    expandedDescTr: 'Gofre kabartma tekniği logonuzu kağıt dokusunun derinliğinden kabartarak sıcak altın varakla buluşturur; elinize aldığınız anda hissedilen diplomatik bir lüks ve unutulmaz bir ilk izlenim sunar.',
  },
  'PRO-OPN': {
    sku: 'PRO-OPN',
    nameEn: 'Promotional Round Magnetic Bottle Opener 58 mm (100 Pieces)',
    descTr: '58 mm çapında, ön yüzü logonuzla tam renkli baskılı ve koruyucu selefon kaplamalı, arka yüzü buzdolabına yapışan sağlam metal magnetli şişe açacağı (100 Adet).',
    expandedDescTr: 'İki işlevi tek üründe buluşturan akıllı promosyon ürünü: Ön yüzünde parlak koruma katmanlı marka logonuz yer alırken, arka yüzündeki güçlü mıknatıs ve metal açacak sayesinde müşterilerinizin buzdolabında her gün görünür kalır.',
  },
  'DEKOTA-5MM-SERIES': {
    sku: 'DEKOTA-5MM-SERIES',
    nameEn: '5 mm Rigid Dekota (PVC Foam) Board UV Print',
    descTr: 'Ofis giriş tabelaları, iç mekan yönlendirmeler ve fuar stantları için eğilme yapmayan, düz ve dayanıklı 5 mm Dekota (Foreks) UV baskı paneli.',
    expandedDescTr: 'Piyasanın en çok tercih edilen standart 5 mm kalınlığı, vida montajında veya alüminyum çerçeve içinde zamanla esneme ve dalgalanma yapmayan üstün rijitlik ve pürüzsüz yüzey sunar.',
  },
  'SHAWARMA-SOS-BOX': {
    sku: 'SHAWARMA-SOS-BOX',
    nameEn: 'Shawarma & Burger Meal Box with 3 Sauce Holders (1000 Boxes)',
    expandedDescTr: 'Paket serviste şavurma veya burger menünüzün yanında 3 adet sos kabını (sarımsaklı sos, ketçap, mayonez) dökülmeden düzenli tutmak için tasarlanmıştır; dışı markanıza özel tam renkli baskılı, içi gıdaya uygun beyaz kartondan üretilir.',
  },
  'WIPE-LUX': {
    sku: 'WIPE-LUX',
    nameEn: 'Luxury Wedding & Event Wet Wipes 7x14 cm Full Color No Plate Fee (500 Pieces)',
    descTr: 'Düğün, nişan, davet ve kurumsal iftar organizasyonları için klişe ücreti olmadan 500 adetlik özel üretim 7x14 cm lüks ıslak mendil paketi.',
    expandedDescTr: 'Özel günleriniz için binlerce adet sipariş vermenize gerek yok: 500 adetlik büyük boy (7x14 cm) ambalaj üzerine gelin-damat isimleri, misafir karşılama mesajı veya şirket logonuz klişe ücreti alınmadan yüksek kalitede basılır.',
  },
};

export function cleanCatalogTextValue(raw: string, sku?: string, field?: 'nameAr' | 'nameTr' | 'marketingBadges'): string {
  let s = String(raw || '').replace(/\u00A0/g, ' ');
  if (field === 'marketingBadges') {
    s = s.replace(/[📁📂📌📎]/g, '');
  }
  if (field === 'nameTr') {
    s = s.replace(/\(\s*serisi\s*\)/gi, '').replace(/\bserisi\b/gi, '');
  }
  if (field === 'nameAr') {
    s = s.replace(/سلسلة\s+/g, '').replace(/\s+سلسلة/g, '');
  }
  s = s
    .replace(/\(\s*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .trim();
  if (field === 'nameAr' && (sku === 'AYVG' || s.includes('مع (كبس غوفره)'))) {
    s = s.replace('مع (كبس غوفره)', 'مع كبس غوفره');
  }
  return s;
}

export function explainCatalogTextFix(
  before: string,
  after: string,
  field: 'nameAr' | 'nameTr' | 'marketingBadges'
): { reasonAr: string; reasonTr: string; whyAr: string } {
  const reasonsAr: string[] = [];
  const reasonsTr: string[] = [];

  if (field === 'marketingBadges' && /[📁📂📌📎]/.test(before)) {
    reasonsAr.push('إزالة رموز مجلدات عشوائية (📁/📂/📌)');
    reasonsTr.push('Gereksiz klasör simgeleri temizlendi');
  }
  if (field === 'nameTr' && /\bserisi\b/i.test(before) && !/\bserisi\b/i.test(after)) {
    reasonsAr.push('حذف كلمة الحشو «Serisi» من الاسم التركي');
    reasonsTr.push('Gereksiz «Serisi» kelimesi kaldırıldı');
  }
  if (field === 'nameAr' && /سلسلة/.test(before) && !/سلسلة/.test(after)) {
    reasonsAr.push('حذف كلمة الحشو «سلسلة» من الاسم العربي');
    reasonsTr.push('Gereksiz «سلسلة» kelimesi kaldırıldı');
  }
  if (/\s{2,}/.test(before)) {
    const doubleSpacesCount = (before.match(/\s{2,}/g) || []).length;
    reasonsAr.push(
      doubleSpacesCount > 1
        ? `وجود ${doubleSpacesCount} مسافات مزدوجة زائدة بين الكلمات`
        : 'وجود مسافتين متتاليتين (مسافة زائدة) بين الكلمات'
    );
    reasonsTr.push('Kelimeler arasında çift boşluk var');
  }
  if (before.includes('مع (كبس غوفره)') && after.includes('مع كبس غوفره')) {
    reasonsAr.push('إزالة القوسين الزائدين حول «كبس غوفره»');
    reasonsTr.push('Gereksiz parantez temizlendi');
  }
  if (/^\s|\s$/.test(before)) {
    reasonsAr.push('مسافة فارغة في بداية أو نهاية النص');
    reasonsTr.push('Başta/sonda gereksiz boşluk var');
  }
  if (/\(\s+|\s+\)/.test(before)) {
    reasonsAr.push('مسافة زائدة داخل الأقواس');
    reasonsTr.push('Parantez içi fazla boşluk');
  }

  return {
    reasonAr: reasonsAr.length > 0 ? reasonsAr.join(' + ') : 'تنظيف تنسيق النص والمسافات',
    reasonTr: reasonsTr.length > 0 ? reasonsTr.join(' + ') : 'Metin ve boşluk düzenlemesi',
    whyAr: 'تحسين شكل عنوان المنتج أمام الزبون وضمان دقة البحث والمطابقة داخل المتجر دون تغيير المعنى.',
  };
}

export type UnitFormatStyle = 'arabic' | 'english';

// Arabic-safe trailing boundary (never matches inside words like "سميك" or "مميز")
const AR_UNIT_END = '(?=$|[\\s\\)\\(\\-\\/،,؛;:.—–])';

/**
 * Normalizes measurements and units inside Arabic product fields (`nameAr` / `unitNote`)
 * according to the user's selected formatting style:
 * - `'arabic'`: `50×70 سم`, `5 مم`, `350 غرام` (uses `×` and Arabic unit immediately after the number)
 * - `'english'`: `50x70 cm`, `5 mm`, `350 gr` (uses `x` and Latin unit immediately after the number)
 * Also translates stray Turkish `Adet` into the proper Arabic counter word and normalizes `m2` -> `م²`.
 */
export function detectArabicUnitConsistencySuggestion(
  raw: string,
  field: 'nameAr' | 'unitNote',
  style: UnitFormatStyle = 'english'
): { after: string; issueAr: string; whyAr: string } | null {
  const original = String(raw || '').trim();
  if (!original) return null;

  let next = original;
  const changes: string[] = [];

  if (style === 'arabic') {
    // 1. Normalize unit accidentally placed BEFORE number (e.g. "سم 50" or "cm 50" -> "50 سم")
    const beforeDimCm = new RegExp(`(^|[\\s\\(\\-\\/])(?:cm|سم)\\s*(\\d+(?:[.,]\\d+)?(?:\\s*[x×]\\s*\\d+(?:[.,]\\d+)?){0,2})${AR_UNIT_END}`, 'gi');
    if (beforeDimCm.test(next)) {
      next = next.replace(beforeDimCm, '$1$2 سم');
      changes.push('نقل وحدة «سم» بعد الرقم');
    }
    const beforeDimMm = new RegExp(`(^|[\\s\\(\\-\\/])(?:mm|مم|ملم)\\s*(\\d+(?:[.,]\\d+)?(?:\\s*[x×]\\s*\\d+(?:[.,]\\d+)?){0,2})${AR_UNIT_END}`, 'gi');
    if (beforeDimMm.test(next)) {
      next = next.replace(beforeDimMm, '$1$2 مم');
      changes.push('نقل وحدة «مم» بعد الرقم');
    }
    const beforeGr = new RegExp(`(^|[\\s\\(\\-\\/])(?:gr|grm|gsm|غرام|جم)\\s*(\\d+(?:[.,]\\d+)?)${AR_UNIT_END}`, 'gi');
    if (beforeGr.test(next)) {
      next = next.replace(beforeGr, '$1$2 غرام');
      changes.push('نقل وحدة «غرام» بعد الرقم');
    }

    // 2. Dimensions: convert x / spaced × between numbers to clean `×` (e.g. 50x70 -> 50×70, 355 × 235 × 40 -> 355×235×40)
    const dimRe = /(\d+(?:[.,]\d+)?)\s*([xX×])\s*(\d+(?:[.,]\d+)?)(?:\s*([xX×])\s*(\d+(?:[.,]\d+)?))?/g;
    const prevDim = next;
    next = next.replace(dimRe, (_m, a, _op1, b, _op2, c) => (c ? `${a}×${b}×${c}` : `${a}×${b}`));
    if (next !== prevDim) {
      changes.push('توحيد علامة المقاس إلى «×»');
    }

    // 3. Length units -> Arabic after number with single space ("سم" / "مم")
    const cmRe = /(\d+(?:[.,]\d+)?)\s*cm\b/gi;
    if (cmRe.test(next)) {
      next = next.replace(cmRe, '$1 سم');
      changes.push('تحويل «cm» إلى «سم» بعد الرقم');
    }
    const cmNoSpaceArRe = new RegExp(`(\\d+(?:[.,]\\d+)?)سم${AR_UNIT_END}`, 'g');
    if (cmNoSpaceArRe.test(next)) {
      next = next.replace(cmNoSpaceArRe, '$1 سم');
      changes.push('ضبط المسافة قبل «سم»');
    }

    const mmRe = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(?:mm\\b|ملم${AR_UNIT_END})`, 'gi');
    if (mmRe.test(next)) {
      next = next.replace(mmRe, '$1 مم');
      changes.push('تحويل «mm / ملم» إلى «مم» بعد الرقم');
    }
    const mmNoSpaceArRe = new RegExp(`(\\d+(?:[.,]\\d+)?)مم${AR_UNIT_END}`, 'g');
    if (mmNoSpaceArRe.test(next)) {
      next = next.replace(mmNoSpaceArRe, '$1 مم');
      changes.push('ضبط المسافة قبل «مم»');
    }

    // 4. Weight units -> Arabic "غرام" after number with single space
    const grRe = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(?:gr\\b|grm\\b|gsm\\b|جم${AR_UNIT_END})`, 'gi');
    if (grRe.test(next)) {
      next = next.replace(grRe, '$1 غرام');
      changes.push('تحويل «gr / grm / gsm» إلى «غرام» بعد الرقم');
    }
    const grNoSpaceArRe = new RegExp(`(\\d+(?:[.,]\\d+)?)غرام${AR_UNIT_END}`, 'g');
    if (grNoSpaceArRe.test(next)) {
      next = next.replace(grNoSpaceArRe, '$1 غرام');
      changes.push('ضبط المسافة قبل «غرام»');
    }
  } else {
    // style === 'english' (Owner's preferred clean foreign unit format in Arabic: "4 mm", "8.5x5.4 cm", "75x200 cm", "350gr")
    // NEVER flips width × height dimensions; converts Arabic units & malformed reversed units directly to post-number foreign units.
    const beforeDimCm = new RegExp(`(^|[\\s\\(\\-\\/])(?:cm|سم)\\s+(\\d+(?:[.,]\\d+)?(?:\\s*[xX×\\-–]\\s*\\d+(?:[.,]\\d+)?){0,2})(?![\\da-zA-Z]|\\s*(?:cm|mm|gr|gsm|kg))${AR_UNIT_END}`, 'gi');
    if (beforeDimCm.test(next)) {
      next = next.replace(beforeDimCm, (_m, pre, num) => `${pre}${num} cm`);
      changes.push('نقل وحدة «cm» بعد الرقم');
    }
    const beforeDimMm = new RegExp(`(^|[\\s\\(\\-\\/])(?:mm|مم|ملم)\\s+(\\d+(?:[.,]\\d+)?(?:\\s*[xX×\\-–]\\s*\\d+(?:[.,]\\d+)?){0,2})(?![\\da-zA-Z]|\\s*(?:cm|mm|gr|gsm|kg))${AR_UNIT_END}`, 'gi');
    if (beforeDimMm.test(next)) {
      next = next.replace(beforeDimMm, (_m, pre, num) => `${pre}${num} mm`);
      changes.push('نقل وحدة «mm» بعد الرقم');
    }
    const beforeGr = new RegExp(`(^|[\\s\\(\\-\\/])(?:gr|grm|gsm|غرام|جم)\\s+(\\d+(?:[.,]\\d+)?)(?![\\da-zA-Z]|\\s*(?:cm|mm|gr|gsm|kg))${AR_UNIT_END}`, 'gi');
    if (beforeGr.test(next)) {
      next = next.replace(beforeGr, '$1$2gr');
      changes.push('نقل وحدة «gr» بعد الرقم');
    }

    // Normalize dimensions "75 × 200" or "75×200" -> "75x200" preserving exact left-to-right number order
    const dimForeignRe = /(\d+(?:[.,]\d+)?)\s*[×X]\s*(\d+(?:[.,]\d+)?)(?:\s*[×X]\s*(\d+(?:[.,]\d+)?))?/g;
    const prevDim = next;
    next = next.replace(dimForeignRe, (_m, a, b, c) => (c ? `${a}x${b}x${c}` : `${a}x${b}`));
    if (next !== prevDim) {
      changes.push('توحيد علامة المقاس إلى «x» بدون قلب الأبعاد');
    }

    // Convert Arabic units & tight Latin units -> clean foreign post-number format ("4 mm", "8.5x5.4 cm", "350gr")
    const cmRe = new RegExp(`(\\d+(?:[.,]\\d+)?)(?:cm\\b|\\s+CM\\b|\\s*سم${AR_UNIT_END})`, 'gi');
    if (cmRe.test(next)) {
      next = next.replace(cmRe, '$1 cm');
      changes.push('توحيد وحدة «cm» بعد الرقم');
    }

    const mmRe = new RegExp(`(\\d+(?:[.,]\\d+)?)(?:mm\\b|\\s+MM\\b|\\s*(?:مم|ملم)${AR_UNIT_END})`, 'gi');
    if (mmRe.test(next)) {
      next = next.replace(mmRe, '$1 mm');
      changes.push('توحيد وحدة «mm» بعد الرقم');
    }

    // Weight units -> Attached "gr" after number (user's exact style: "700gr", "350gr", "115gr")
    const grRe = new RegExp(`(\\d+(?:[.,]\\d+)?)(?:\\s+gr\\b|\\s*(?:grm|gsm)\\b|\\s*(?:غرام|جم)${AR_UNIT_END})`, 'gi');
    if (grRe.test(next)) {
      next = next.replace(grRe, '$1gr');
      changes.push('توحيد وحدة الوزن إلى نمط «350gr»');
    }
  }

  // 5. Normalize "m2" -> "م²" in Arabic fields
  if (/\bm2\b/i.test(next)) {
    next = next.replace(/\bm2\b/gi, 'م²');
    changes.push('توحيد «m2» إلى «م²»');
  }

  // 6. Context-aware replacement for Turkish "Adet" inside Arabic fields
  if (/\bAdet\b/i.test(next)) {
    const contextWord = /كرت|كروت|فيزيت|kartvizit/i.test(next)
      ? 'كرت'
      : /علب|علبة|kutu/i.test(next)
        ? 'علبة'
        : /فولدر|dosya/i.test(next)
          ? 'فولدر'
          : /بروشور|فلاير|broşür|el ilanı/i.test(next)
            ? 'نسخة'
            : 'قطعة';
    next = next.replace(/\bAdet\b/gi, contextWord);
    changes.push(`استبدال «Adet» بـ «${contextWord}»`);
  }

  next = next.replace(/\s{2,}/g, ' ').trim();
  if (next === original || changes.length === 0) return null;

  return {
    after: next,
    issueAr: `${field === 'nameAr' ? 'الاسم العربي' : 'حقل الوحدة'}: ${changes.join(' + ')}`,
    whyAr:
      style === 'arabic'
        ? 'النمط العربي الموحّد: علامة «×» والوحدة بالعربي بعد الرقم مباشرة (مثل 75×200 سم • 350 غرام • 5 مم).'
        : 'نمطك المعتمد: «23x32x6 cm» و «5 mm» بمسافة، والوزن «700gr» ملاصقاً للرقم كما في منتجاتك.',
  };
}

/**
 * Normalizes measurements and units inside English titles (`nameEn`) matching the user's format
 * (`50x70 cm`, `58 mm`, `350gr`).
 */
export function detectEnglishNameUnitSuggestion(
  raw: string
): { after: string; issueAr: string; whyAr: string } | null {
  const original = String(raw || '').trim();
  if (!original) return null;

  let next = original;
  const changes: string[] = [];

  // Dimensions: 50 × 70 or 50 x 70 -> 50x70
  const dimRe = /(\d+(?:[.,]\d+)?)\s*([xX×])\s*(\d+(?:[.,]\d+)?)(?:\s*([xX×])\s*(\d+(?:[.,]\d+)?))?/g;
  const prevDim = next;
  next = next.replace(dimRe, (_m, a, _op1, b, _op2, c) => (c ? `${a}x${b}x${c}` : `${a}x${b}`));
  if (next !== prevDim) {
    changes.push('توحيد علامة المقاس في الإنجليزي إلى «x»');
  }

  // Tight or Arabic units in English title -> clean post-number English units
  const cmRe = new RegExp(`(\\d+(?:[.,]\\d+)?)(?:cm\\b|\\s*سم${AR_UNIT_END})`, 'gi');
  if (cmRe.test(next)) {
    next = next.replace(cmRe, '$1 cm');
    changes.push('ضبط «cm» بعد الرقم في الإنجليزي');
  }
  const mmRe = new RegExp(`(\\d+(?:[.,]\\d+)?)(?:mm\\b|\\s*(?:مم|ملم)${AR_UNIT_END})`, 'gi');
  if (mmRe.test(next)) {
    next = next.replace(mmRe, '$1 mm');
    changes.push('ضبط «mm» بعد الرقم في الإنجليزي');
  }
  const grRe = new RegExp(`(\\d+(?:[.,]\\d+)?)(?:\\s+gr\\b|\\s*(?:grm|gsm)\\b|\\s*(?:غرام|جم)${AR_UNIT_END})`, 'gi');
  if (grRe.test(next)) {
    next = next.replace(grRe, '$1gr');
    changes.push('توحيد الوزن إلى «350gr» في الإنجليزي');
  }

  next = next.replace(/\s{2,}/g, ' ').trim();
  if (next === original || changes.length === 0) return null;

  return {
    after: next,
    issueAr: `الاسم الإنجليزي: ${changes.join(' + ')}`,
    whyAr: 'توحيد المقاسات والوحدات في الاسم الإنجليزي بنفس نمطك (مثل 7x14 cm • 58 mm • 350gr).',
  };
}

export function isIntentionalFreeTrialItem(
  sku?: string,
  nameAr?: string,
  nameTr?: string,
  isFreeTrialFlag?: boolean
): boolean {
  if (isFreeTrialFlag) return true;
  const s = `${sku || ''} ${nameAr || ''} ${nameTr || ''}`.toLowerCase();
  return (
    s.includes('trial') ||
    s.includes('تجربة مجانية') ||
    s.includes('ücretsiz deneme') ||
    s.includes('free trial')
  );
}

const CURATED_SHORT_TITLES_BY_SKU: Record<string, string> = {
  'VINIL-AVR440-SERIES': 'مشمع فلكس أوروبي 440gr للآرمات والواجهات',
  'SERV-CAM-FILM': 'تركيب أفلام تظليل حراري وفينيل تغبيش (كوملاما) م²',
  'NKA / ATRP': 'كرت فيزيت مواعيد للعيادات وجه لامع وظهر للكتابة (1000 كرت)',
  'FAN / FTY': 'كرت فيزيت فانتزي إيطالي (تواليه مقمش) 280gr وجه واحد (1000 كرت)',
  'CYML4D': 'فولدر شركات VIP سماكة 400gr وجهين ونافر (1000 فولدر)',
  'MAK-1014-SERIES': 'دفاتر إيصالات قبض جيب 10x14 cm مكربنة مرقمة (20 دفتر)',
  'MAK-1020-SERIES': 'دفاتر سندات قبض وشيكات 10x20 cm مكربنة مرقمة (30 دفتر)',
  'MAK-1420-SERIES': 'دفاتر فواتير وطلبات مقاس A5 (14x20 cm) مكربنة مرقمة (10 دفاتر)',
  'MAK-2029-SERIES': 'دفاتر عقود رسمية مقاس A4 (20x29 cm) مكربنة مرقمة (10 دفاتر)',
  'KT14': 'علبة أجهزة ومجموعات ميجا مقاس 14 (42.8x60 cm) — 1000 علبة',
  'BAKLAVA-250G': 'علبة بقلاوة وحلويات 250gr مطبوعة (163x115x40 mm) — 1000 علبة',
  'BAKLAVA-500G': 'علبة بقلاوة وحلويات 500gr مطبوعة (215x125x40 mm) — 1000 علبة',
  'BAKLAVA-1000G': 'علبة بقلاوة وحلويات 1 كيلو مطبوعة (260x185x40 mm) — 1000 علبة',
  'BAKLAVA-2000G': 'علبة بقلاوة وحلويات 2 كيلو عائلية (355x235x40 mm) — 1000 علبة',
  'BABY-PANO-SERIES': 'لوحة ترحيب وتصوير لحفلات الأطفال والمواليد وأعياد الميلاد',
  'DES-PROD-IMG': 'باقة تصميم وتفريغ 10 صور منتجات للمتاجر الإلكترونية',
  'FOTO-PROD-01': 'تصوير منتجات للمتاجر بخلفية بيضاء مفرغة (حد أدنى 10 قطع)',
  'FOTO-GST': 'تصوير ملابس بتقنية المانيكان المخفي للمتاجر (حد أدنى 5 قطع)',
  'FOTO-FOOD-01': 'تصوير أطباق الطعام والمنيو للمطاعم (حد أدنى 10 أطباق)',
  'STD-SETUP': 'استشارة وتصميم وتجهيز استديو التصوير (أتعاب هندسية)',
  'CAM-KIT': 'كاميرا تصوير وصناعة محتوى احترافية مع العدسة',
  'MIC-WIRELESS': 'مايكروفون لاسلكي مزدوج بعزل ضوضاء للريلز (Type-C / Lightning)',
};

export function proposeShorterNameAr(nameAr: string, sku?: string): string {
  const cleanSku = String(sku || '').trim();
  if (cleanSku && CURATED_SHORT_TITLES_BY_SKU[cleanSku]) {
    return CURATED_SHORT_TITLES_BY_SKU[cleanSku];
  }
  const s = cleanCatalogTextValue(nameAr, undefined, 'nameAr')
    .replace(/\s+ورق\s+مكربن\s+ذاتي\s+النسخ\s+\d+gr\s+Otokopili\s+مع\s+ترقيم/gi, ' مكربنة مرقمة')
    .replace(/\s+ورق\s+مكربن\s+\d+gr\s+Otokopili\s+مع\s+ترقيم/gi, ' مكربنة مرقمة')
    .replace(/\s*\(مثل\s+Canon[^)]+\)/gi, '')
    .replace(/\s*\(الأكثر طلباً\)/g, '')
    .replace(/\s+مفرود(?=\))/g, '')
    .replace(/\s+بلك\s+بارز\s+ونافر/g, ' بلك بارز')
    .trim();
  return s;
}

export interface SpacingAuditItem {
  id: string;
  productId: string;
  variantId?: string;
  sku: string;
  productLabel: string;
  field: 'nameAr' | 'nameTr' | 'marketingBadges';
  fieldLabelAr: string;
  before: string;
  after: string;
  reasonAr: string;
  reasonTr: string;
  whyAr: string;
}

export interface UnitConsistencyAuditItem {
  id: string;
  productId: string;
  sku: string;
  productLabel: string;
  field: 'nameAr' | 'unitNote' | 'nameEn';
  fieldLabelAr: string;
  before: string;
  after: string;
  issueAr: string;
  whyAr: string;
}

export interface VariantTranslationAuditItem {
  id: string;
  productId: string;
  parentSku: string;
  parentNameAr: string;
  variantId: string;
  variantSku: string;
  beforeNameAr: string;
  afterNameAr: string;
  variantNameTr: string;
  beforeNameEn: string;
  afterNameEn: string;
  alreadyApplied: boolean;
  triggersTurkishHygieneRule: boolean;
  kind?: 'translation' | 'concise_option';
  whyAr: string;
}

export interface Sample5AuditItem {
  sku: string;
  productId: string;
  nameAr: string;
  nameTr: string;
  whyAr: string;
  fields: Array<{
    field: 'nameEn' | 'descTr' | 'expandedDescTr';
    labelAr: string;
    before: string;
    after: string;
    alreadyMatches: boolean;
  }>;
}

export interface MissingFieldAuditItem {
  productId: string;
  sku: string;
  nameAr: string;
  catNameAr: string;
  missingFields: Array<{ key: string; labelAr: string }>;
  whyAr: string;
}

export interface LongNameAuditItem {
  productId: string;
  sku: string;
  catNameAr: string;
  beforeNameAr: string;
  proposedNameAr: string;
  charLength: number;
  hasShorterProposal: boolean;
  whyAr: string;
}

export interface ZeroPriceAuditItem {
  productId: string;
  variantId?: string;
  sku: string;
  nameAr: string;
  price: number;
  isFreeTrial: boolean;
  explanationAr: string;
}

export interface SemanticAccuracyAuditItem {
  id: string;
  productId: string;
  sku: string;
  catNameAr: string;
  severity: 'error' | 'warning';
  code:
    | 'mistranslation'
    | 'turkish_leftover'
    | 'sides_contradiction'
    | 'gram_contradiction'
    | 'qty_contradiction'
    | 'lit_contradiction'
    | 'untranslated_title';
  badgeLabelAr: string;
  beforeNameAr: string;
  referenceNameTr: string;
  proposedNameAr: string;
  hasAutoProposal: boolean;
  issueAr: string;
  whyAr: string;
}

export interface FullCatalogAuditSummary {
  totalProducts: number;
  totalVariants: number;
  spacingItems: SpacingAuditItem[];
  unitItems: UnitConsistencyAuditItem[];
  semanticItems: SemanticAccuracyAuditItem[];
  variantItems: VariantTranslationAuditItem[];
  pendingVariantCount: number;
  sample5Items: Sample5AuditItem[];
  missingOperationalItems: MissingFieldAuditItem[];
  longNameItems: LongNameAuditItem[];
  zeroPriceItems: ZeroPriceAuditItem[];
  translationGaps: {
    missingNameEn: number;
    missingDescTr: number;
    missingExpandedDescTr: number;
  };
}

const MISSING_FIELD_LABELS: Record<string, string> = {
  weightKg: 'الوزن (كغ)',
  prepTime: 'وقت التحضير',
  productionDuration: 'مدة الإنتاج',
  shippingInfo: 'معلومات الشحن والإنتاج',
  keywords: 'الكلمات المفتاحية',
  seoTitle: 'عنوان SEO',
  seoMetaDesc: 'وصف الميتا (Meta)',
};

const normalizeTurkishNumericText = (s: string): string =>
  String(s || '')
    .replace(/\.(?=\d{3}\b)/g, '')
    .replace(/,/g, '.');

function detectSemanticAccuracyIssues(
  p: Product,
  sku: string,
  catNameAr: string
): SemanticAccuracyAuditItem[] {
  const found: SemanticAccuracyAuditItem[] = [];
  const ar = (p.nameAr || '').trim();
  const tr = (p.nameTr || '').trim();
  if (!ar) return found;

  // 1. Real mistranslation: Turkish "Tuale" (canvas/textured paper) accidentally translated as "التوتال" (Total)
  if (/التوتال|توتال/.test(ar) && /tuale/i.test(tr)) {
    const fixed = ar.replace(/التوتال/g, 'التواليه').replace(/توتال/g, 'تواليه');
    found.push({
      id: `sem-${p.id}-tuale`,
      productId: p.id,
      sku,
      catNameAr,
      severity: 'error',
      code: 'mistranslation',
      badgeLabelAr: 'خطأ في المعنى والترجمة',
      beforeNameAr: ar,
      referenceNameTr: tr,
      proposedNameAr: fixed,
      hasAutoProposal: true,
      issueAr: 'كلمة «التوتال» خطأ إملائي/ترجمي لا يناسب المنتج — الأصل التركي هو «Tuale» (ورق تواليه مقمش نسيجي).',
      whyAr: 'تصحيح الكلمة إلى «التواليه» يعطي المعنى الطباعي الصحيح ويزيد ثقة الزبون بالمنتج.',
    });
  }

  // 2. Redundant Turkish technical word "Otokopili" inside Arabic title after "ورق مكربن ذاتي النسخ"
  if (/\bOtokopili\b/i.test(ar)) {
    const fixed = ar.replace(/\s*\bOtokopili\b\s*/gi, ' ').replace(/\s{2,}/g, ' ').trim();
    found.push({
      id: `sem-${p.id}-otokopili`,
      productId: p.id,
      sku,
      catNameAr,
      severity: 'warning',
      code: 'turkish_leftover',
      badgeLabelAr: 'كلمة تركية مكررة داخل العربي',
      beforeNameAr: ar,
      referenceNameTr: tr,
      proposedNameAr: fixed,
      hasAutoProposal: true,
      issueAr: 'الكلمة التركية «Otokopili» موجودة داخل الاسم العربي رغم وجود ترجمتها «ورق مكربن ذاتي النسخ» بجانبها.',
      whyAr: 'حذف الكلمة التركية المكررة يجعل العنوان العربي أنظف وأقصر وأوضح للزبون العربي.',
    });
  }

  // 3. Factual contradictions between Arabic title and Turkish reference title (preserves valid measurement formatting untouched)
  if (tr) {
    const arSingle = /وجه\s*واحد/.test(ar) && !/وجهين|وجهان/.test(ar);
    const arDouble = /وجهين|وجهان/.test(ar) && !/وجه\s*واحد/.test(ar);
    const trSingle = /tek\s*y[öo]n/i.test(tr) && !/[çc]ift\s*y[öo]n/i.test(tr);
    const trDouble = /[çc]ift\s*y[öo]n/i.test(tr) && !/tek\s*y[öo]n/i.test(tr);
    if ((arSingle && trDouble) || (arDouble && trSingle)) {
      found.push({
        id: `sem-${p.id}-sides`,
        productId: p.id,
        sku,
        catNameAr,
        severity: 'error',
        code: 'sides_contradiction',
        badgeLabelAr: 'تعارض وجه واحد / وجهين',
        beforeNameAr: ar,
        referenceNameTr: tr,
        proposedNameAr: ar,
        hasAutoProposal: false,
        issueAr: arSingle
          ? 'الاسم العربي يذكر «وجه واحد» بينما التركي يذكر «Çift Yön (وجهان)».'
          : 'الاسم العربي يذكر «وجهين» بينما التركي يذكر «Tek Yön (وجه واحد)».',
        whyAr: 'تعارض عدد الأوجه بين العربي والتركي قد يسبب خطأ في الطلب أو الطباعة — راجع المواصفة وعدّل الصيغة الصحيحة.',
      });
    }

    const arLit = /مضيء|مضيئة|مضاء/.test(ar) && !/بدون\s*إضاءة|غير\s*مضيء/.test(ar);
    const arUnlit = /بدون\s*إضاءة|غير\s*مضيء/.test(ar);
    const trLit = /\bı[şs][ıi]kl[ıi]\b/i.test(tr) && !/ı[şs][ıi]ks[ıi]z/i.test(tr);
    const trUnlit = /ı[şs][ıi]ks[ıi]z/i.test(tr);
    if ((arLit && trUnlit) || (arUnlit && trLit)) {
      found.push({
        id: `sem-${p.id}-lit`,
        productId: p.id,
        sku,
        catNameAr,
        severity: 'error',
        code: 'lit_contradiction',
        badgeLabelAr: 'تعارض مضيء / بدون إضاءة',
        beforeNameAr: ar,
        referenceNameTr: tr,
        proposedNameAr: ar,
        hasAutoProposal: false,
        issueAr: arLit
          ? 'الاسم العربي يذكر «مضيء» بينما التركي يذكر «Işıksız (بدون إضاءة)».'
          : 'الاسم العربي يذكر «بدون إضاءة» بينما التركي يذكر «Işıklı (مضيء)».',
        whyAr: 'تعارض الإضاءة بين اللغتين معلومة حساسة وتؤثر مباشرة على السعر وتوقعات العميل.',
      });
    }

    const arNorm = normalizeTurkishNumericText(ar);
    const trNorm = normalizeTurkishNumericText(tr);
    const arGr = (arNorm.match(/(\d+(?:\.\d+)?)\s*(?:gr|grm|غرام|جم)\b/i) || [])[1];
    const trGr = (trNorm.match(/(\d+(?:\.\d+)?)\s*(?:gr|grm|gsm)\b/i) || [])[1];
    if (arGr && trGr && Number(arGr) !== Number(trGr)) {
      found.push({
        id: `sem-${p.id}-gram`,
        productId: p.id,
        sku,
        catNameAr,
        severity: 'error',
        code: 'gram_contradiction',
        badgeLabelAr: 'تعارض وزن الورق (gr)',
        beforeNameAr: ar,
        referenceNameTr: tr,
        proposedNameAr: ar,
        hasAutoProposal: false,
        issueAr: `الوزن في العربي (${arGr}gr) يختلف عن الوزن في التركي (${trGr}gr).`,
        whyAr: 'اختلاف سماكة/وزن الورق بين النسختين يربك الزبون — تأكد من الرقم الصحيح وعدّله مباشرة هنا.',
      });
    }

    const arQty = (arNorm.match(/(\d{2,6})\s*(?:كرت|قطعة|علبة|نسخة|فولدر|دفتر|حبة|منديل|كيس|ظرف|ملصق)/i) || [])[1];
    const trQty = (trNorm.match(/(\d{2,6})\s*(?:adet|li|lu|lü|lı)\b/i) || [])[1];
    if (arQty && trQty && Number(arQty) !== Number(trQty)) {
      found.push({
        id: `sem-${p.id}-qty`,
        productId: p.id,
        sku,
        catNameAr,
        severity: 'error',
        code: 'qty_contradiction',
        badgeLabelAr: 'تعارض الكمية بين العربي والتركي',
        beforeNameAr: ar,
        referenceNameTr: tr,
        proposedNameAr: ar,
        hasAutoProposal: false,
        issueAr: `الكمية في العربي (${arQty}) تختلف عن الكمية في التركي (${trQty}).`,
        whyAr: 'توحيد الكمية في اللغتين يمنع الخلاف مع العميل عند التسليم.',
      });
    }

    if (ar.toLowerCase() === tr.toLowerCase() && !/^[A-Z0-9\s\-./+()]+$/i.test(ar)) {
      found.push({
        id: `sem-${p.id}-untranslated`,
        productId: p.id,
        sku,
        catNameAr,
        severity: 'warning',
        code: 'untranslated_title',
        badgeLabelAr: 'اسم عربي مطابق للتركي',
        beforeNameAr: ar,
        referenceNameTr: tr,
        proposedNameAr: ar,
        hasAutoProposal: false,
        issueAr: 'الاسم العربي مطابق تماماً للاسم التركي ولم يُترجم بعد.',
        whyAr: 'كتابة اسم عربي واضح يسهّل على الزبون العربي البحث وفهم المنتج.',
      });
    }
  }

  return found;
}

export function buildUnitConsistencyItems(
  products: Product[],
  style: UnitFormatStyle = 'english'
): UnitConsistencyAuditItem[] {
  const unitItems: UnitConsistencyAuditItem[] = [];
  for (const p of products) {
    const sku = String(p.sku || p.id || '').trim();
    const unitArSuggestion = detectArabicUnitConsistencySuggestion(p.nameAr || '', 'nameAr', style);
    if (unitArSuggestion) {
      unitItems.push({
        id: `unit-${style}-${p.id}-nameAr`,
        productId: p.id,
        sku,
        productLabel: p.nameAr || sku,
        field: 'nameAr',
        fieldLabelAr: 'الاسم العربي',
        before: p.nameAr || '',
        after: unitArSuggestion.after,
        issueAr: unitArSuggestion.issueAr,
        whyAr: unitArSuggestion.whyAr,
      });
    }
    // Note: p.unitNote (e.g. "1 Adet", "1 Paket (20 Adet)") and English titles (nameEn) are normalized automatically
    // by the display layer so the owner only reviews Arabic & Turkish items here.
  }
  return unitItems;
}

const TRAILING_VARIANT_PARENS_REGEX = /\s*\(([^)]*(?:توفير|الجملة|جملة|الأوفر|أوفر|الأكثر|مجاناً|شامل|القطعة|المتر|قطعة|قطع|علم|أعلام|صور|صورة|بدون طباعة|ظهر أزرق|بدون خياطة)[^)]*)\)\s*$/;
const DANGLING_AR_WORDS = new Set(['مع', 'من', 'في', 'على', 'إلى', 'عن', 'و', 'أو', 'بـ', 'لـ', 'ذات', 'ذو', 'بدون', 'مقاس', 'سماكة']);

function cleanVariantStrayTurkishAndUnits(raw: string, unitStyle: UnitFormatStyle): { text: string; fixedTurkish: boolean; fixedUnits: boolean } {
  let text = raw.replace(/^⬅️?\s*/g, '').replace(/\s+/g, ' ').trim();
  let fixedTurkish = false;
  let fixedUnits = false;

  // Clean stray Turkish "Otokopili" inside Arabic variant labels
  if (/\bOtokopili\b/i.test(text)) {
    fixedTurkish = true;
    if (/مكربن/.test(text)) {
      text = text.replace(/\s*\bOtokopili\b\s*/gi, ' ').replace(/\s+/g, ' ').trim();
    } else {
      text = text.replace(/\bOtokopili\b/gi, 'مكربن').replace(/\s+/g, ' ').trim();
    }
  }

  // Unify units inside variant label to the active preferred unitStyle (e.g. 50×70 سم -> 50x70 cm)
  const unitSug = detectArabicUnitConsistencySuggestion(text, 'nameAr', unitStyle);
  if (unitSug && unitSug.after && unitSug.after !== text) {
    text = unitSug.after;
    fixedUnits = true;
  }

  return { text, fixedTurkish, fixedUnits };
}

function findCommonLeadingWords(strings: string[]): string[] {
  if (strings.length < 2) return [];
  const tokenized = strings.map((s) => s.trim().split(/\s+/).filter(Boolean));
  const minLen = Math.min(...tokenized.map((t) => t.length));
  const common: string[] = [];
  for (let i = 0; i < minLen; i++) {
    const w = tokenized[0][i];
    if (tokenized.every((t) => t[i] === w)) {
      common.push(w);
    } else {
      break;
    }
  }
  // Never strip a trailing preposition/connector that belongs to the next phrase
  while (common.length > 0 && DANGLING_AR_WORDS.has(common[common.length - 1])) {
    common.pop();
  }
  return common;
}

function buildConciseParentVariantProposals(
  parent: Product,
  unitStyle: UnitFormatStyle
): Array<{ variant: Variant; beforeNameAr: string; afterNameAr: string; whyAr: string }> {
  const variants = Array.isArray(parent.variants) ? parent.variants : [];
  if (variants.length === 0) return [];

  const originals = variants.map((v) => String(v.nameAr || '').replace(/^⬅️?\s*/g, '').trim());
  const cleaned = originals.map((raw) => cleanVariantStrayTurkishAndUnits(raw, unitStyle));
  const proposed = cleaned.map((c) => c.text);
  const reasons: string[] = cleaned.map((c) => {
    const parts: string[] = [];
    if (c.fixedTurkish) parts.push('إزالة الكلمة التركية داخل خيار الأب');
    if (c.fixedUnits) parts.push('توحيد المقاسات والوحدات حسب نمطك');
    return parts.join(' + ');
  });

  // Strategy A: Package / Quantity dash pattern: "باقة 1000 قطعة - [repeated parent text] (توفير 10%)"
  const dashedParsed = proposed.map((txt) => {
    const m = txt.match(/^((?:باقة|كمية|طقم|عرض)\s+[^-—–]{3,42}?)\s*[-—–]\s*(.{10,})$/);
    if (!m) return null;
    const left = m[1].trim();
    let right = m[2].trim();
    let parenTag = '';
    const pm = right.match(TRAILING_VARIANT_PARENS_REGEX);
    if (pm) {
      parenTag = `(${pm[1].trim()})`;
      right = right.slice(0, right.length - pm[0].length).trim();
    }
    return { left, right, parenTag };
  });

  const dashedIndices = dashedParsed
    .map((d, idx) => (d ? idx : -1))
    .filter((idx) => idx >= 0);

  if (dashedIndices.length >= 2) {
    const rightCores = dashedIndices.map((idx) => dashedParsed[idx]!.right);
    const allSameRight = rightCores.every((r) => r === rightCores[0]);
    const commonRightWords = findCommonLeadingWords(rightCores);
    const commonRightPrefix = commonRightWords.join(' ');

    const candidateDashed = new Map<number, string>();
    for (const idx of dashedIndices) {
      const d = dashedParsed[idx]!;
      let shortVal = d.left;
      if (!allSameRight) {
        let diffRight = d.right;
        if (commonRightWords.length >= 2 && commonRightPrefix.length >= 10 && diffRight.startsWith(commonRightPrefix)) {
          diffRight = diffRight.slice(commonRightPrefix.length).replace(/^[\s\-—–،,:]+/, '').trim();
        }
        if (diffRight.length >= 3) {
          shortVal = `${d.left} — ${diffRight}`;
        }
      }
      if (d.parenTag && !shortVal.includes(d.parenTag)) {
        shortVal = `${shortVal} ${d.parenTag}`;
      }
      candidateDashed.set(idx, shortVal.replace(/\s+/g, ' ').trim());
    }

    // Check uniqueness across ALL variants of this parent before adopting Strategy A
    const simulated = proposed.map((val, idx) => candidateDashed.get(idx) ?? val);
    const uniqueCount = new Set(simulated.map((s) => s.toLowerCase())).size;
    if (uniqueCount === simulated.length) {
      for (const [idx, shortVal] of candidateDashed.entries()) {
        if (shortVal.length < proposed[idx].length - 6) {
          proposed[idx] = shortVal;
          reasons[idx] = reasons[idx]
            ? `اختصار زر خيار الأب وإزالة تكرار اسم المنتج + ${reasons[idx]}`
            : 'اختصار زر خيار الأب وإزالة تكرار اسم المنتج (العميل موجود بالفعل داخل صفحة منتج الأب، فيرى الكمية والميزة فقط بوضوح)';
        }
      }
    }
  }

  // Strategy B: Long repeated leading prefix shared identically by ALL siblings of the same parent
  const hasAnyLongVariant = proposed.some((txt) => txt.length > 44);
  if (variants.length >= 2 && hasAnyLongVariant) {
    const commonWords = findCommonLeadingWords(proposed);
    const commonPrefix = commonWords.join(' ');
    if (commonWords.length >= 2 && commonPrefix.length >= 12) {
      const stripped = proposed.map((txt) =>
        txt.slice(commonPrefix.length).replace(/^[\s\-—–،,:]+/, '').trim()
      );
      const allValidLen = stripped.every((s) => s.length >= 8);
      const allUnique = new Set(stripped.map((s) => s.toLowerCase())).size === stripped.length;
      // Ensure we don't accidentally strip "باقة 1000" style prefixes
      const isPackPrefix = /^(?:باقة|كمية|مقاس)\s+\d/.test(commonPrefix);
      if (allValidLen && allUnique && !isPackPrefix) {
        for (let i = 0; i < proposed.length; i++) {
          if (stripped[i].length < proposed[i].length - 8) {
            proposed[i] = stripped[i];
            reasons[i] = reasons[i]
              ? `حذف البداية المكررة من اسم الأب داخل الخيار + ${reasons[i]}`
              : 'حذف التكرار من بداية زر الخيار (اسم منتج الأب ظاهر بالفعل في الأعلى، ليصبح زر الاختيار مختصراً وسهل القراءة على الجوال)';
          }
        }
      }
    }
  }

  const results: Array<{ variant: Variant; beforeNameAr: string; afterNameAr: string; whyAr: string }> = [];
  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    const before = originals[i];
    const after = proposed[i].replace(/\s+/g, ' ').trim();
    if (!before || !after || after === before) continue;
    // If the storefront card label ALREADY strips the parent prefix cleanly (<= 42 chars)
    // or renders identically to the proposed short string, skip cosmetic rewrites unless
    // there is a real stray Turkish word ("Otokopili") or unstandardized unit.
    const stripMarks = (s: string) => s.replace(/[\u2066-\u2069\u200E\u200F]/g, '').replace(/\s+/g, ' ').trim();
    const cleanStorefrontLabel = stripMarks(getCompactVariantCardLabel(v, parent, 'ar'));
    const cleanAfter = stripMarks(after);
    const hadRealIssue = cleaned[i].fixedTurkish || cleaned[i].fixedUnits;
    if (!hadRealIssue && cleanStorefrontLabel.length > 0 && (cleanStorefrontLabel.length <= 42 || cleanStorefrontLabel === cleanAfter)) {
      continue;
    }
    results.push({
      variant: v,
      beforeNameAr: before,
      afterNameAr: after,
      whyAr:
        reasons[i] ||
        'تنظيف واختصار نص خيار منتج الأب ليظهر بشكل مرتب وسريع الفهم للزبون.',
    });
  }
  return results;
}

export function buildFullCatalogAuditSummary(
  products: Product[],
  unitStyle: UnitFormatStyle = 'english'
): FullCatalogAuditSummary {
  const spacingItems: SpacingAuditItem[] = [];
  const unitItems: UnitConsistencyAuditItem[] = buildUnitConsistencyItems(products, unitStyle);
  const semanticItems: SemanticAccuracyAuditItem[] = [];
  const variantItems: VariantTranslationAuditItem[] = [];
  const sample5Items: Sample5AuditItem[] = [];
  const missingOperationalItems: MissingFieldAuditItem[] = [];
  const longNameItems: LongNameAuditItem[] = [];
  const zeroPriceItems: ZeroPriceAuditItem[] = [];

  let totalVariants = 0;
  let missingNameEn = 0;
  let missingDescTr = 0;
  let missingExpandedDescTr = 0;

  for (const p of products) {
    const sku = String(p.sku || p.id || '').trim();
    const catNameAr = CATEGORIES.find((c) => c.id === Number(p.catId))?.nameAr || `قسم #${p.catId}`;

    // 0. Semantic & information accuracy checks (mistranslations, Turkish leftovers, RTL-flipped dims, contradictions)
    const semIssues = detectSemanticAccuracyIssues(p, sku, catNameAr);
    if (semIssues.length > 0) {
      semanticItems.push(...semIssues);
    }

    // 1. Spacing / punctuation issues on product
    const cleanAr = cleanCatalogTextValue(p.nameAr || '', sku, 'nameAr');
    if (cleanAr !== (p.nameAr || '')) {
      const exp = explainCatalogTextFix(p.nameAr || '', cleanAr, 'nameAr');
      spacingItems.push({
        id: `sp-${p.id}-nameAr`,
        productId: p.id,
        sku,
        productLabel: p.nameAr || sku,
        field: 'nameAr',
        fieldLabelAr: 'الاسم العربي',
        before: p.nameAr || '',
        after: cleanAr,
        reasonAr: exp.reasonAr,
        reasonTr: exp.reasonTr,
        whyAr: exp.whyAr,
      });
    }

    const cleanTr = cleanCatalogTextValue(p.nameTr || '', sku, 'nameTr');
    if (cleanTr !== (p.nameTr || '')) {
      const exp = explainCatalogTextFix(p.nameTr || '', cleanTr, 'nameTr');
      spacingItems.push({
        id: `sp-${p.id}-nameTr`,
        productId: p.id,
        sku,
        productLabel: p.nameAr || sku,
        field: 'nameTr',
        fieldLabelAr: 'الاسم التركي',
        before: p.nameTr || '',
        after: cleanTr,
        reasonAr: exp.reasonAr,
        reasonTr: exp.reasonTr,
        whyAr: exp.whyAr,
      });
    }

    if (p.marketingBadges) {
      const cleanBadges = cleanCatalogTextValue(p.marketingBadges, sku, 'marketingBadges');
      if (cleanBadges !== p.marketingBadges) {
        const exp = explainCatalogTextFix(p.marketingBadges, cleanBadges, 'marketingBadges');
        spacingItems.push({
          id: `sp-${p.id}-badges`,
          productId: p.id,
          sku,
          productLabel: p.nameAr || sku,
          field: 'marketingBadges',
          fieldLabelAr: 'شارات التسويق',
          before: p.marketingBadges,
          after: cleanBadges,
          reasonAr: exp.reasonAr,
          reasonTr: exp.reasonTr,
          whyAr: exp.whyAr,
        });
      }
    }

    // 1b. Unit consistency items are built via buildUnitConsistencyItems(products, unitStyle) above.

    // 2. Variants technical glossary + Parent Product option conciseness & repetition audit
    if (Array.isArray(p.variants) && p.variants.length > 0) {
      totalVariants += p.variants.length;
      const handledVariantIds = new Set<string>();

      for (const v of p.variants) {
        const rawVarAr = String(v.nameAr || '').replace(/^⬅️?\s*/g, '').trim();
        const mapped = APPROVED_VARIANT_TRANSLATIONS[rawVarAr];
        if (mapped) {
          handledVariantIds.add(v.id);
          const alreadyApplied = rawVarAr === mapped.ar && (v.nameEn || '').trim() === mapped.en;
          variantItems.push({
            id: `var-${p.id}::${v.id}`,
            productId: p.id,
            parentSku: sku,
            parentNameAr: p.nameAr || sku,
            variantId: v.id,
            variantSku: String(v.sku || v.id),
            beforeNameAr: rawVarAr,
            afterNameAr: mapped.ar,
            variantNameTr: v.nameTr || '',
            beforeNameEn: (v.nameEn || '').trim(),
            afterNameEn: mapped.en,
            alreadyApplied,
            triggersTurkishHygieneRule: shouldUseTurkishTechnicalVariantLabel(v, p),
            kind: 'translation',
            whyAr:
              'اسم هذا الخيار ظاهر باللغة التركية للزبون العربي. التعريب حسب قاموسك المعتمد يسهّل على الزبون فهم الخيار واختياره بسرعة مع إضافة الترجمة الإنجليزية.',
          });
        }
      }

      // 2b. Audit customer-selectable Parent Product variants for bloated/repeated parent titles,
      // stray Turkish tokens (e.g. "Otokopili"), or inconsistent measurements
      const conciseProposals = buildConciseParentVariantProposals(p, unitStyle);
      for (const prop of conciseProposals) {
        if (handledVariantIds.has(prop.variant.id)) continue;
        variantItems.push({
          id: `var-concise-${p.id}::${prop.variant.id}`,
          productId: p.id,
          parentSku: sku,
          parentNameAr: p.nameAr || sku,
          variantId: prop.variant.id,
          variantSku: String(prop.variant.sku || prop.variant.id),
          beforeNameAr: prop.beforeNameAr,
          afterNameAr: prop.afterNameAr,
          variantNameTr: prop.variant.nameTr || '',
          beforeNameEn: (prop.variant.nameEn || '').trim(),
          afterNameEn: (prop.variant.nameEn || '').trim(),
          alreadyApplied: false,
          triggersTurkishHygieneRule: false,
          kind: 'concise_option',
          whyAr: prop.whyAr,
        });
      }
    }

    // 3. Curated Turkish description completions (English is handled automatically behind the scenes)
    const samplePatch = SAMPLE_5_TRANSLATION_PATCHES[sku];
    if (samplePatch) {
      const fields: Sample5AuditItem['fields'] = [];
      if (samplePatch.descTr) {
        const cur = (p.descTr || '').trim();
        fields.push({
          field: 'descTr',
          labelAr: 'الوصف التركي القصير',
          before: cur,
          after: samplePatch.descTr,
          alreadyMatches: cur === samplePatch.descTr,
        });
      }
      if (samplePatch.expandedDescTr) {
        const cur = (p.expandedDescTr || '').trim();
        fields.push({
          field: 'expandedDescTr',
          labelAr: 'الوصف التركي الموسّع',
          before: cur,
          after: samplePatch.expandedDescTr,
          alreadyMatches: cur === samplePatch.expandedDescTr,
        });
      }
      if (fields.length > 0) {
        const hasAnyEmpty = fields.some((f) => !f.alreadyMatches && !f.before);
        sample5Items.push({
          sku,
          productId: p.id,
          nameAr: p.nameAr || sku,
          nameTr: p.nameTr || '',
          whyAr: hasAnyEmpty
            ? 'بعض حقول الوصف التركي فارغة حالياً؛ إكمالها يحسّن تجربة الزبائن الأتراك وظهور المنتج في جوجل.'
            : 'صياغة احترافية مقترحة للوصف التركي لتحسين وضوح المنتج وظهوره للزبائن الأتراك.',
          fields,
        });
      }
    }

    // 4. Translation gaps stats across entire catalog
    if (!(p.nameEn || '').trim()) missingNameEn++;
    if (!(p.descTr || '').trim()) missingDescTr++;
    if (!(p.expandedDescTr || '').trim()) missingExpandedDescTr++;

    // 5. Missing operational / SEO fields (no guessing)
    const missingList: Array<{ key: string; labelAr: string }> = [];
    const hasKw = Array.isArray(p.keywords)
      ? p.keywords.length > 0
      : Boolean(String(p.keywords || '').trim());
    if (!hasKw) missingList.push({ key: 'keywords', labelAr: MISSING_FIELD_LABELS.keywords });
    if (!(p.seoTitle || '').trim()) missingList.push({ key: 'seoTitle', labelAr: MISSING_FIELD_LABELS.seoTitle });
    if (!(p.seoMetaDesc || '').trim()) missingList.push({ key: 'seoMetaDesc', labelAr: MISSING_FIELD_LABELS.seoMetaDesc });
    if (!String(p.shippingInfo || '').trim()) missingList.push({ key: 'shippingInfo', labelAr: MISSING_FIELD_LABELS.shippingInfo });
    if (p.weightKg === undefined || p.weightKg === null || String(p.weightKg).trim() === '') {
      missingList.push({ key: 'weightKg', labelAr: MISSING_FIELD_LABELS.weightKg });
    }
    if (!(p.prepTime || '').trim() && !(p.productionDuration || '').trim()) {
      missingList.push({ key: 'prepTime', labelAr: MISSING_FIELD_LABELS.prepTime });
    }
    if (missingList.length > 0) {
      missingOperationalItems.push({
        productId: p.id,
        sku,
        nameAr: p.nameAr || sku,
        catNameAr,
        missingFields: missingList,
        whyAr: 'هذه المعلومات تشغيلية وحقيقية (مثل الوزن ومدة التحضير والشحن) ولا يجوز تخمينها آلياً؛ إكمالها يوضح للزبون تفاصيل التوصيل.',
      });
    }

    // 6. Long names (> 75 chars) — flagged for review only
    const trimmedAr = (p.nameAr || '').trim();
    if (trimmedAr.length > 75) {
      const proposed = proposeShorterNameAr(trimmedAr, sku);
      longNameItems.push({
        productId: p.id,
        sku,
        catNameAr,
        beforeNameAr: trimmedAr,
        proposedNameAr: proposed,
        charLength: trimmedAr.length,
        hasShorterProposal: proposed !== trimmedAr && proposed.length < trimmedAr.length,
        whyAr: 'الاسم أطول من 75 حرفاً، وقد ينقطع جزء منه على شاشات الجوال ونتائج البحث في جوجل. الاختصار اختياري بالكامل وبموافقتك فقط.',
      });
    }

    // 7. Zero price check (separate intentional free trials from real errors)
    const isParent = p.productType === 'parent' || (Array.isArray(p.variants) && p.variants.length > 0);
    if (!isParent && Number(p.price || 0) <= 0) {
      const isTrial = isIntentionalFreeTrialItem(sku, p.nameAr, p.nameTr);
      zeroPriceItems.push({
        productId: p.id,
        sku,
        nameAr: p.nameAr || sku,
        price: Number(p.price || 0),
        isFreeTrial: isTrial,
        explanationAr: isTrial
          ? 'منتج «تجربة مجانية» مقصود بسعر 0 ₺ ليجرب العميل النظام 7 أيام مجاناً — ليس خطأً.'
          : 'سعر البيع يساوي 0 أو فارغ — يحتاج تحديد سعر البيع يدوياً.',
      });
    }
  }

  return {
    totalProducts: products.length,
    totalVariants,
    spacingItems,
    unitItems,
    semanticItems,
    variantItems,
    pendingVariantCount: variantItems.filter((v) => !v.alreadyApplied).length,
    sample5Items,
    missingOperationalItems,
    longNameItems,
    zeroPriceItems,
    translationGaps: {
      missingNameEn,
      missingDescTr,
      missingExpandedDescTr,
    },
  };
}
