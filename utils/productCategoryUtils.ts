import { Product } from '../types';
import { CATEGORIES } from '../constants';
import { lookupDynamicCategoryAlias } from './categoryTreeSync';

/**
 * Shared smart category classifier that maps hierarchical Arabic/Turkish subCatName paths
 * (e.g., "اللوحات الداخلية > ديكور الجدران واللوغو الداخلي" or "طباعة الألواح الصلبة > المغناطيس الإعلاني...")
 * to the exact official Category ID from CATEGORIES.
 *
 * Kept strictly free of heavy libraries (e.g. xlsx) so the storefront bundle stays lean.
 */
export const normalizeCategoryCompareText = (text: string): string => {
  return (text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[&+\-_/\\.,()[\]>•|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

export const extractCategoryTokens = (text: string): string[] => {
  return normalizeCategoryCompareText(text)
    .split(' ')
    .map((tok) => {
      if (tok.startsWith('وال') && tok.length > 4) return tok.slice(3);
      if (tok.startsWith('ال') && tok.length > 3) return tok.slice(2);
      if (tok.startsWith('و') && tok.length > 4) return tok.slice(1);
      return tok;
    })
    .filter((tok) => tok.length > 1 && tok !== 'من' && tok !== 'في' && tok !== 'على' && tok !== 'مع' && tok !== 've');
};

const getDirectCategoryMatchScore = (seg: string): { catId: number; score: number } | null => {
  const normSeg = normalizeCategoryCompareText(seg);
  if (!normSeg) return null;
  const segTokens = extractCategoryTokens(seg);
  let best: { catId: number; score: number } | null = null;

  for (const c of CATEGORIES) {
    const normAr = normalizeCategoryCompareText(c.nameAr);
    const normTr = normalizeCategoryCompareText(c.nameTr);
    if (normSeg === normAr || normSeg === normTr) {
      return { catId: c.id, score: 1 };
    }
    if (
      (normSeg.length >= 6 && (normAr.includes(normSeg) || normTr.includes(normSeg))) ||
      (normAr.length >= 6 && normSeg.includes(normAr))
    ) {
      if (!best || 0.92 > best.score) best = { catId: c.id, score: 0.92 };
      continue;
    }
    const catTokens = new Set([...extractCategoryTokens(c.nameAr), ...extractCategoryTokens(c.nameTr)]);
    if (segTokens.length > 0 && catTokens.size > 0) {
      const overlap = segTokens.filter((t) => catTokens.has(t)).length;
      const ratioSeg = overlap / segTokens.length;
      const ratioCat = overlap / Math.max(1, extractCategoryTokens(c.nameAr).length);
      const score = Math.max(ratioSeg, ratioCat * 0.9);
      if (overlap >= 2 && (!best || score > best.score)) {
        best = { catId: c.id, score };
      }
    }
  }
  return best;
};

const isContainerGroupSegment = (seg: string): boolean => {
  const s = normalizeCategoryCompareText(seg);
  if (!s) return false;

  const umbrellaOrGroupKeywords = [
    'اللوحات الاعلانيه والطباعه الكبري',
    'ستاندات العرض والرايات الاعلانيه',
    'الاعلام والرايات وستاندات العرض',
    'المطبوعات الورقيه والشركات',
    'التغليف والعلب وحلول المطاعم',
    'الهدايا الدعائيه والملابس والحراري',
    'منتجات الليزر والمناسبات والايبوكسي',
    'الوكاله الرقميه والانتاج والتطبيق',
    'الوكاله الرقميه وتطوير المواقع والتصميم والتسويق',
    'التصوير الفوتوغرافي والانتاج المرئي والالبومات',
    'tabela ve dis mekan',
    'tabela ve dış mekan',
    'tabelalar vinil folyo uv',
    'display ve bayrak',
    'bayrak ve stand sistemleri',
    'matbaa ve kurumsal',
    'ambalaj ve kutu',
    'ambalaj canta ve kutu',
    'promosyon ve tekstil',
    'ozel tasarim',
    'özel tasarım',
    'lazer epoksi ve ozel hediyeler',
    'dijital ajans',
    'fotografcilik video album',
    'fotoğrafçılık video albüm',
  ];
  if (umbrellaOrGroupKeywords.some((k) => s.includes(normalizeCategoryCompareText(k)))) {
    return true;
  }

  const midLevelGroups = [
    'الاعلام والرايات',
    'الاعلام والرايات الاعلانيه',
    'الرايات والاعلام',
    'bayraklar',
    'ستاندات العرض والمعارض',
    'ستاندات العرض',
    'ستاندات المعارض',
    'display standlar',
    'المطبوعات الورقيه',
    'مطبوعات الشركات',
    'المطبوعات التجاريه',
    'المطبوعات الورقيه والتجاريه',
    'المطبوعات الرسميه',
    'البروشورات والمنشورات الدعائيه',
    'الملصقات والستيكرات والمغناطيس',
    'قرطاسيه الشركات والفواتير والاختام',
    'قرطاسيه الشركات والمطبوعات الرسميه',
    'التغليف والعلب',
    'حلول المطاعم والمقاهي',
    'الهدايا الدعائيه',
    'الملابس والمنسوجات',
    'الطباعه الحراريه',
    'الليزر والمناسبات',
    'الوكاله الرقميه',
    'الخدمات الرقميه',
  ];
  return midLevelGroups.some((g) => s === normalizeCategoryCompareText(g));
};

/**
 * Splits a `subCatName` string on commas (`,` or `،`) ONLY outside parentheses `(...)`,
 * and strips any corrupted orphan fragments left over from earlier parenthetical comma splits
 * (such as `بليكسي`, `ألمنيوم)`, `مخرم`, `رملي`, `حماية)`).
 */
export const splitTopLevelCategorySegments = (raw: string): string[] => {
  const str = String(raw || '').trim();
  if (!str) return [];

  const rawParts: string[] = [];
  let current = '';
  let depth = 0;

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '(') {
      depth++;
      current += ch;
    } else if (ch === ')') {
      if (depth > 0) depth--;
      current += ch;
    } else if ((ch === ',' || ch === '،') && depth === 0) {
      if (current.trim()) rawParts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) rawParts.push(current.trim());

  const ORPHAN_PAREN_FRAGMENT_RX =
    /^(?:كروم|بليكسي|بلكسي|ألمنيوم|المنيوم|عادي|مخرم|رملي|حماية|الشاشات|وأبراج العرض المضيئة|حبال تعليق|دبابيس|وأوشحة تخرج)\s*\)?$/i;

  const cleaned: string[] = [];
  for (let i = 0; i < rawParts.length; i++) {
    const seg = rawParts[i].trim();
    if (!seg) continue;
    if (i > 0) {
      const openCount = (seg.match(/\(/g) || []).length;
      const closeCount = (seg.match(/\)/g) || []).length;
      if (closeCount > openCount) continue;
      if (ORPHAN_PAREN_FRAGMENT_RX.test(seg)) continue;
    }
    cleaned.push(seg);
  }
  return cleaned;
};

export const splitEffectiveCategoryPath = (
  rawSubCat: string
): { sectionName: string; childPath: string; parts: string[]; startIdx: number } => {
  const topSegments = splitTopLevelCategorySegments(rawSubCat);
  const trimmed = (topSegments[0] || rawSubCat || '').trim();
  if (!trimmed.includes('>')) {
    return { sectionName: trimmed, childPath: '', parts: trimmed ? [trimmed] : [], startIdx: 0 };
  }
  const parts = trimmed
    .split('>')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return { sectionName: trimmed, childPath: '', parts: [], startIdx: 0 };
  }

  let startIdx = 0;
  while (
    startIdx < parts.length - 1 &&
    (isContainerGroupSegment(parts[startIdx]) || parts[startIdx].includes(',') || parts[startIdx].includes('،'))
  ) {
    startIdx++;
  }

  if (startIdx < parts.length - 1) {
    const curDirect = getDirectCategoryMatchScore(parts[startIdx]);
    const nextDirect = getDirectCategoryMatchScore(parts[startIdx + 1]);
    if (nextDirect && nextDirect.score >= 0.65 && (!curDirect || curDirect.score < 0.6)) {
      startIdx++;
    }
  }

  const rawEffective = parts[startIdx] || parts[0];
  const cleanEffective = splitTopLevelCategorySegments(rawEffective)[0] || rawEffective;

  return {
    sectionName: cleanEffective || rawEffective,
    childPath: parts.slice(startIdx + 1).join(' > '),
    parts,
    startIdx,
  };
};

export const inferCategoryIdFromSubCat = (subCatName?: string): number | null => {
  if (!subCatName || !subCatName.trim()) return null;

  const primaryFullPath = splitTopLevelCategorySegments(subCatName)[0] || subCatName.trim();
  const primaryFullLower = primaryFullPath.toLowerCase();

  if (
    primaryFullLower.includes('كروت تعليق الأبواب') ||
    primaryFullLower.includes('تعليق الأبواب') ||
    primaryFullLower.includes('تعليق الغرف') ||
    primaryFullLower.includes('kapı askı')
  ) {
    return 35;
  }
  if (
    primaryFullLower.includes('ستيكرات وبوسترات الكراتين') ||
    primaryFullLower.includes('ستيكرات العبوات') ||
    primaryFullLower.includes('ستيكرات الرول') ||
    (primaryFullLower.includes('الملصقات والستيكرات') && !primaryFullLower.includes('مغناطيس'))
  ) {
    return 11;
  }
  if (
    primaryFullLower.includes('بوسترات الواجهات والحائط الإعلانية') ||
    ((primaryFullLower.includes('بوسترات الحائط') || primaryFullLower.includes('بوسترات الواجهات والحائط')) &&
      (primaryFullLower.includes('بروشور') || primaryFullLower.includes('منشورات دعائية') || primaryFullLower.includes('كتالوج')))
  ) {
    return 12;
  }
  if (
    primaryFullLower.includes('مستلزمات وهدايا رمضان') ||
    primaryFullLower.includes('هدايا رمضان') ||
    primaryFullLower.includes('مستلزمات رمضان') ||
    primaryFullLower.includes('ramazan') ||
    primaryFullLower.includes('رمضان')
  ) {
    return 45;
  }
  if (
    primaryFullLower.includes('الأكياس والحقائب المطبوعة') ||
    primaryFullLower.includes('أكياس وحقائب الكرتون') ||
    primaryFullLower.includes('أكياس المتجر الورقية والقماشية والنايلون')
  ) {
    return 41;
  }
  if (
    primaryFullLower.includes('مستلزمات التغليف والقهوة') ||
    primaryFullLower.includes('أكياس القهوة') ||
    primaryFullLower.includes('أشرطة التغليف') ||
    primaryFullLower.includes('ورق اللف') ||
    primaryFullLower.includes('بيلور') ||
    primaryFullLower.includes('pelur')
  ) {
    return 42;
  }

  const resolveSegment = (text: string): number | null => {
    const primaryText = text.includes(',') || text.includes('،') ? text.split(/[,،]+/)[0].trim() : text;
    const lower = primaryText.toLowerCase().trim();
    if (!lower) return null;
    const normLower = normalizeCategoryCompareText(primaryText);
    const dynamicAliasId = lookupDynamicCategoryAlias(primaryText);
    if (dynamicAliasId) return dynamicAliasId;
    for (const c of CATEGORIES) {
      if (
        lower === c.nameAr.toLowerCase() ||
        lower === c.nameTr.toLowerCase() ||
        normLower === normalizeCategoryCompareText(c.nameAr) ||
        normLower === normalizeCategoryCompareText(c.nameTr)
      ) {
        return c.id;
      }
    }

    if (
      lower.includes('أعلام المقام') ||
      lower.includes('أعلام المكاتب') ||
      lower.includes('اعلام المكاتب') ||
      lower.includes('المقام الرسمية') ||
      lower.includes('مقام رسمية') ||
      lower.includes('علم مقام') ||
      lower.includes('makam bayra') ||
      lower.includes('makam dire')
    ) return 29;
    if (
      lower.includes('أعلام الطاولات') ||
      lower.includes('اعلام الطاولات') ||
      lower.includes('علم طاولة') ||
      lower.includes('أعلام طاولات') ||
      lower.includes('الطاولات والاجتماعات') ||
      lower.includes('masa bayra')
    ) return 30;
    if (
      lower.includes('أعلام السواري') ||
      lower.includes('اعلام السواري') ||
      lower.includes('السواري') ||
      lower.includes('سنونو') ||
      lower.includes('أعلام الزينة') ||
      lower.includes('الزينة والسيارات') ||
      lower.includes('أعلام السيارات') ||
      lower.includes('أعلام الدول') ||
      lower.includes('اعلام الدول') ||
      lower.includes('طباعة الأقمشة') ||
      lower.includes('طباعة الاقمشة') ||
      lower.includes('طباعة القماش') ||
      lower.includes('gönder') ||
      lower.includes('kırlangıç') ||
      lower.includes('süsleme bayra') ||
      lower.includes('kumaş baskı')
    ) return 31;
    if (
      lower.includes('أعلام الريشة') ||
      lower.includes('اعلام الريشة') ||
      lower.includes('الشاطئ') ||
      lower.includes('الريشة') ||
      lower.includes('الدمعة') ||
      lower.includes('قواعد الأعلام') ||
      lower.includes('ملحقات الأعلام') ||
      lower.includes('إكسسوارات الأعلام') ||
      lower.includes('أعلام') ||
      lower.includes('اعلام') ||
      lower.includes('رايات') ||
      lower.includes('yelken') ||
      lower.includes('plaj bayra') ||
      lower.includes('olta bayrak') ||
      lower.includes('damla bayrak') ||
      lower.includes('bayrak')
    ) return 5;
    if (
      lower.includes('طاولات الترويج') ||
      lower.includes('طاولة ترويج') ||
      lower.includes('ستاندات المنيو') ||
      lower.includes('ستاند منيو') ||
      lower.includes('ستاندات البروشور') ||
      lower.includes('حامل بروشور') ||
      lower.includes('tanıtım stand') ||
      lower.includes('menü panosu') ||
      lower.includes('broşürlük')
    ) return 32;
    if (
      lower.includes('ستاندات الرصيف') ||
      lower.includes('دوبا') ||
      lower.includes('الدوبا') ||
      lower.includes('إطارات البوستر') ||
      lower.includes('اطارات البوستر') ||
      lower.includes('إطار بوستر') ||
      lower.includes('kaldırım panosu') ||
      lower.includes('duba') ||
      lower.includes('çerçeve')
    ) return 33;
    if (
      lower.includes('المجسمات الإعلانية') ||
      lower.includes('المجسمات الاعلانية') ||
      lower.includes('البالونات الهوائية') ||
      lower.includes('مجسمات') ||
      lower.includes('بالونات') ||
      lower.includes('رجل هوائي') ||
      lower.includes('şişme') ||
      lower.includes('maskot')
    ) return 34;
    if (
      lower.includes('رول أب') ||
      lower.includes('رول اب') ||
      lower.includes('إكس بنر') ||
      lower.includes('اكس بنر') ||
      lower.includes('المسرح') ||
      lower.includes('سبايدر') ||
      lower.includes('أورومجيك') ||
      lower.includes('ستاند') ||
      lower.includes('display') ||
      lower.includes('roll up') ||
      lower.includes('roll-up') ||
      lower.includes('x-banner') ||
      lower.includes('örümcek')
    ) return 6;

    // Priority Check: Digital Software, Websites, QR Menu & Cloud Platforms (Cat 27 inside Umbrella 7)
    // Checked BEFORE Cat 26 (Field Installation) so cloud software phrases never misroute to Cat 26!
    if (
      lower.includes('الخدمات البرمجية') ||
      lower.includes('الحلول الرقمية') ||
      lower.includes('أنظمة المطاعم') ||
      lower.includes('انظمة المطاعم') ||
      lower.includes('المتاجر الإلكترونية') ||
      lower.includes('متجر إلكتروني') ||
      lower.includes('تصميم واجهات') ||
      lower.includes('منصة إدارة ونشر') ||
      lower.includes('حجز مواعيد') ||
      lower.includes('qr menu') ||
      lower.includes('qr menü') ||
      lower.includes('qr منيو') ||
      lower.includes('مينو إلكتروني') ||
      lower.includes('منيو إلكتروني') ||
      lower.includes('نظام برمجي') ||
      lower.includes('ui/ux') ||
      lower.includes('الدومينات')
    ) return 27;

    // Priority Check: Field Installation & Maintenance (Cat 26 inside Umbrella 1)
    // Checked BEFORE vinyl (3), wallpaper (7), signage (2), and automotive (16) so
    // items like "خدمات التركيب والتطبيق الميداني", "لصق فينيل", "تركيب ورق جدران", "تركيب آرمات", "ونش" route cleanly to Cat 26!
    if (
      lower.includes('خدمات التركيب والتطبيق الميداني') ||
      lower.includes('خدمات التركيب') ||
      lower.includes('التطبيق الميداني') ||
      lower.includes('الصيانة الميدانية') ||
      lower.includes('صيانة آرم') ||
      lower.includes('صيانة ارم') ||
      lower.includes('تركيب آرم') ||
      lower.includes('تركيب ارم') ||
      lower.includes('لصق فينيل') ||
      lower.includes('لصق الفينيل') ||
      lower.includes('تركيب فينيل') ||
      lower.includes('تركيب ورق جدران') ||
      lower.includes('تركيب الديكورات الداخلية') ||
      lower.includes('تغليف سيارات ميداني') ||
      lower.includes('ونش') ||
      lower.includes('رافعة') ||
      lower.includes('vinç') ||
      (lower.includes('montaj') && !lower.includes('video') && !lower.includes('فيديو'))
    ) return 26;

    // Priority Check: Photography, Video, VHS, Photo Prints & Albums (Cat 24 inside Umbrella 8)
    if (
      lower.includes('التصوير') ||
      lower.includes('تصوير') ||
      lower.includes('الإنتاج المرئي') ||
      lower.includes('الانتاج المرئي') ||
      lower.includes('فيديو') ||
      lower.includes('مونتاج') ||
      lower.includes('ريلز') ||
      lower.includes('reels') ||
      lower.includes('vhs') ||
      lower.includes('تحويل أشرطة') ||
      lower.includes('تحويل اشرطة') ||
      lower.includes('ألبوم') ||
      lower.includes('البوم') ||
      lower.includes('طباعة صور') ||
      lower.includes('طباعة الصور') ||
      lower.includes('فوتوغراف') ||
      lower.includes('كاميرا') ||
      lower.includes('معدات التصوير') ||
      lower.includes('fotoğraf') ||
      lower.includes('albüm') ||
      lower.includes('prodüksiyon')
    ) return 24;

    if (
      lower.includes('اللوحات الداخلية') ||
      lower.includes('لوحات داخلية') ||
      lower.includes('لوغو وديكور داخلي') ||
      lower.includes('ديكور داخلي') ||
      lower.includes('ديكور الجدران') ||
      lower.includes('اللوغو الداخلي') ||
      lower.includes('لوحات أبواب المكاتب') ||
      lower.includes('اللوحات الإرشادية') ||
      lower.includes('السلامة المهنية') ||
      lower.includes('إكساء') ||
      lower.includes('iç mekan')
    ) return 8;
    if (
      lower.includes('اللوحات العقارية') ||
      lower.includes('لوحات عقارية') ||
      lower.includes('عقارات') ||
      lower.includes('عقارية') ||
      lower.includes('عقاري') ||
      lower.includes('emlak')
    ) return 44;
    if (
      lower.includes('فلكس') ||
      lower.includes('شوادر') ||
      lower.includes('شادر') ||
      lower.includes('لافتات التعليق السريع') ||
      lower.includes('branda') ||
      lower.includes('vinil') ||
      lower.includes('mesh')
    ) return 28;
    if (lower.includes('لواصق البلور') || lower.includes('فينيل') || lower.includes('لواصق') || lower.includes('ستيكر بلور') || lower.includes('تغبيش') || lower.includes('كوملاما') || lower.includes('سي ثرو') || lower.includes('bas-kes') || lower.includes('folyo') || lower.includes('oneway') || lower.includes('kumlama')) return 3;
    if (
      lower.includes('ألواح صلبة') ||
      lower.includes('الألواح الصلبة') ||
      lower.includes('مواد صلبة') ||
      lower.includes('ديكوتا') ||
      lower.includes('بليكسي') ||
      lower.includes('كومبوزيت') ||
      lower.includes('ماغنيت') ||
      lower.includes('المغناطيس الإعلاني') ||
      lower.includes('مغناطيس إعلاني') ||
      lower.includes('الطباعة على خامة الزبون') ||
      lower.includes('خامة الزبون') ||
      lower.includes('forex') ||
      lower.includes('dekota') ||
      lower.includes('pleksi') ||
      lower.includes('kompozit')
    ) return 4;
    if (lower.includes('ملصقات') || lower.includes('ستيكرات ورقية') || lower.includes('ستيكرات') || lower.includes('رول البوبين') || lower.includes('ستيكر') || lower.includes('etiket')) return 11;
    if (lower.includes('بوسترات الواجهات والحائط الإعلانية')) return 12;
    if (lower.includes('بوستر') || lower.includes('ورق جدران') || lower.includes('ورق الجدران') || lower.includes('بيلبورد') || lower.includes('كانفاس') || lower.includes('kanvas') || lower.includes('poster') || lower.includes('billboard') || lower.includes('duvar')) return 7;
    if (lower.includes('آرمات') || lower.includes('أرمات') || lower.includes('ارمات') || lower.includes('قارمة') || lower.includes('لوحات') || lower.includes('tabela') || lower.includes('kutu harf') || lower.includes('dış mekan')) return 2;

    if (lower.includes('كروت تعليق الأبواب') || lower.includes('تعليق الأبواب') || lower.includes('kapı askı')) return 35;
    if (lower.includes('بطاقات العمل') || lower.includes('كروت فيزيت') || lower.includes('كرت فيزيت') || lower.includes('الكروت الشخصية') || lower.includes('كروت الفيزيت') || lower.includes('كروت') || lower.includes('kartvizit')) return 9;
    if (lower.includes('مغناطيس البراد') || lower.includes('مغناطيس') || lower.includes('magnet')) return 10;
    if (lower.includes('بروشور') || lower.includes('منشورات دعائية') || lower.includes('قوائم الطعام') || lower.includes('المنيو') || lower.includes('المجلات') || lower.includes('إعلانات ورقية') || lower.includes('كتالوج') || lower.includes('broşür') || lower.includes('el ilanı') || lower.includes('katalog') || lower.includes('نشرات') || lower.includes('مطويات') || lower.includes('فلاير')) return 12;
    if (lower.includes('فولدر') || lower.includes('حافظات العقود') || lower.includes('cepli dosya') || lower.includes('sunum dosyası') || lower.includes('klasör')) return 36;
    if (lower.includes('أوراق المراسلات') || lower.includes('ترويسة') || lower.includes('ورق رسمي') || lower.includes('antetli')) return 37;
    if (lower.includes('الأظرف الرسمية') || lower.includes('أظرف') || lower.includes('ظرف') || lower.includes('zarf')) return 38;
    if (lower.includes('دفاتر الفواتير') || lower.includes('المكرنبنة') || lower.includes('المكربنة') || lower.includes('فواتير') || lower.includes('سندات') || lower.includes('otokopili') || lower.includes('fatura') || lower.includes('makbuz')) return 39;
    if (lower.includes('مكعبات') || lower.includes('دفاتر الملاحظات') || lower.includes('دفاتر الشركات') || lower.includes('دفاتر') || lower.includes('دفتر') || lower.includes('مفكرات') || lower.includes('مفكرة') || lower.includes('بلوكنوت') || lower.includes('küp bloknot') || lower.includes('bloknot') || lower.includes('defter')) return 40;
    if (lower.includes('الأختام') || lower.includes('الشهادات') || lower.includes('شهادات') || lower.includes('شهادة') || lower.includes('التقاويم') || lower.includes('تقاويم') || lower.includes('تقويم') || lower.includes('أختام') || lower.includes('ختم') || lower.includes('kaşe') || lower.includes('sertifika') || lower.includes('takvim')) return 13;
    if (lower.includes('سيارات') || lower.includes('تجليد') || lower.includes('araç') || lower.includes('plakalık') || lower.includes('oto kokusu')) return 16;

    if (lower.includes('الأكياس والحقائب المطبوعة') || lower.includes('الأكياس والحقائب') || lower.includes('أكياس وحقائب الكرتون') || lower.includes('أكياس المتجر الورقية') || lower.includes('حقائب الكرتون') || lower.includes('أكياس كرتون') || lower.includes('أكياس كرافت') || lower.includes('أكياس ورقية') || lower.includes('karton çanta') || lower.includes('kraft çanta') || lower.includes('bez çanta') || lower.includes('mağaza poşeti')) return 41;
    if (lower.includes('مستلزمات تغليف') || lower.includes('مستلزمات التغليف والقهوة') || lower.includes('أشرطة التغليف') || lower.includes('ورق اللف') || lower.includes('بيلور') || lower.includes('أكياس القهوة') || lower.includes('kahve ambalaj') || lower.includes('kargo poşeti')) return 42;
    if (lower.includes('مطاعم') || lower.includes('مقاهي') || lower.includes('كافيهات') || lower.includes('أكواب') || lower.includes('سكر') || lower.includes('مفارش') || lower.includes('مناديل معطرة') || lower.includes('ıslak mendil') || lower.includes('karton bardak') || lower.includes('stick şeker') || lower.includes('amerikan servis')) return 15;
    if (lower.includes('علب المنتجات') || lower.includes('صناديق الشحن') || lower.includes('العلب وصناديق') || lower.includes('علب') || lower.includes('تغليف') || lower.includes('ambalaj') || lower.includes('kutu')) return 14;

    if (lower.includes('دروع') || lower.includes('جوائز') || lower.includes('plaket') || lower.includes('ödül')) return 43;
    if (lower.includes('زي العمل') || lower.includes('الملابس الموحدة') || lower.includes('ملابس') || lower.includes('تيشيرت') || lower.includes('tekstil') || lower.includes('tişört') || lower.includes('iş elbisesi')) return 17;
    if (lower.includes('الطباعة الحرارية') || lower.includes('الهدايا الشخصية') || lower.includes('طباعة شخصية') || lower.includes('süblimasyon') || lower.includes('kişiye özel')) return 19;
    if (lower.includes('هدايا ترويجية') || lower.includes('هدايا دعائية') || lower.includes('مكتبية') || lower.includes('promosyon')) return 18;

    if (lower.includes('خشب') || lower.includes('ليزر') || lower.includes('ahşap') || lower.includes('lazer')) return 20;
    if (lower.includes('أفراح') || lower.includes('مناسبات') || lower.includes('خطوبة') || lower.includes('دعوة') || lower.includes('düğün') || lower.includes('nişan') || lower.includes('davetiye')) return 21;
    if (lower.includes('ريزين') || lower.includes('إيبوكسي') || lower.includes('ايبوكسي') || lower.includes('epoksi') || lower.includes('reçine')) return 22;

    if (lower.includes('الخدمات البرمجية') || lower.includes('المواقع') || lower.includes('المتاجر الإلكترونية') || lower.includes('متجر إلكتروني') || lower.includes('qr منيو') || lower.includes('منيو إلكتروني') || lower.includes('برمجية') || lower.includes('yazılım') || lower.includes('web tasarım') || lower.includes('e-ticaret') || lower.includes('qr menu') || lower.includes('qr menü')) return 27;
    if (
      lower.includes('خدمات التصميم الغرافيكي') ||
      lower.includes('التصميم الغرافيكي') ||
      lower.includes('تصميم الشعارات') ||
      lower.includes('تصميم شعار') ||
      lower.includes('تصميم لوغو') ||
      lower.includes('الهوية البصرية') ||
      lower.includes('هوية بصرية') ||
      lower.includes('باقات تصميم') ||
      lower.includes('تصميم المطبوعات') ||
      lower.includes('تصميم صور') ||
      lower.includes('تصميم وتعديل صور') ||
      lower.includes('grafik tasarım') ||
      lower.includes('logo tasarım') ||
      lower.includes('kurumsal kimlik')
    ) return 23;
    if (
      lower.includes('التسويق الرقمي') ||
      lower.includes('تسويق رقمي') ||
      lower.includes('إدارة الحملات') ||
      lower.includes('حملات إعلانية') ||
      lower.includes('إعلانات ممولة') ||
      lower.includes('اعلانات ممولة') ||
      lower.includes('إدارة الحسابات') ||
      lower.includes('إدارة حسابات') ||
      lower.includes('تحسين محركات البحث') ||
      lower.includes('seo') ||
      lower.includes('خرائط جوجل') ||
      lower.includes('google maps') ||
      lower.includes('dijital pazarlama') ||
      lower.includes('sosyal medya yönetim') ||
      lower.includes('reklam yönetim') ||
      lower.includes('خدمات التصميم')
    ) return 1;
    if (lower.includes('التصوير') || lower.includes('الإنتاج المرئي') || lower.includes('معداته') || lower.includes('معدات التصوير') || lower.includes('تصوير') || lower.includes('فيديو') || lower.includes('مونتاج') || lower.includes('ألبوم') || lower.includes('vhs') || lower.includes('fotoğraf') || lower.includes('albüm') || lower.includes('prodüksiyon') || lower.includes('ekipman')) return 24;
    if (lower.includes('خدمات التركيب') || lower.includes('الصيانة') || lower.includes('تركيب') || lower.includes('صيانة') || lower.includes('montaj')) return 26;

    const direct = getDirectCategoryMatchScore(text);
    if (direct && direct.score >= 0.6) return direct.catId;

    return null;
  };

  if (primaryFullPath.includes('>')) {
    const { parts, startIdx } = splitEffectiveCategoryPath(primaryFullPath);
    for (let i = startIdx; i < parts.length; i++) {
      const m = resolveSegment(parts[i]);
      if (m) return m;
    }
    for (let i = startIdx - 1; i >= 0; i--) {
      const m = resolveSegment(parts[i]);
      if (m) return m;
    }
    return null;
  }

  return resolveSegment(primaryFullPath);
};

/**
 * Smart auto-routing helper for unseparated pasted Excel rows across Umbrella 1 (Cat 26 Installation),
 * Umbrella 7 (Cat 27 Web/Software & Cat 1 Design/Marketing), and Umbrella 8 (Cat 24 Photography/Video/Albums).
 * Checks explicit product title signals when subCatName is missing, generic, or still uses the old Umbrella 7 grouping.
 */
export const inferAutoRoutedUmbrellaCategory = (
  subCatName?: string,
  nameAr?: string,
  nameTr?: string,
  sku?: string
): number | null => {
  const cleanSku = String(sku || '').trim().toUpperCase();
  const cleanSub = String(subCatName || '').trim();
  const combinedName = `${nameAr || ''} ${nameTr || ''}`.toLowerCase();
  const combinedAll = `${cleanSub} ${combinedName}`.toLowerCase();

  // 1. Field Installation & Maintenance -> Umbrella 1 / Cat 26
  // Explicit priority: any SKU starting with "SERV-" or subCatName starting with "خدمات التركيب والتطبيق الميداني"
  if (
    cleanSku.startsWith('SERV-') ||
    cleanSub.startsWith('خدمات التركيب والتطبيق الميداني') ||
    cleanSub.startsWith('خدمات التركيب') ||
    /تركيب\s*(?:آرم|ارم|لوح|حروف|فينيل|ورق\s*جدران|شادر|أفلام|بديل\s*الرخام|خلفي)|لصق\s*(?:فينيل|الفينيل)|صيانة\s*(?:آرم|ارم|لوح|ميداني)|معاينة\s*ميداني|ونش|رافعة|تغليف\s*سيارات\s*ميداني|خدمات\s*التركيب|التطبيق\s*الميداني|tabela\s*montaj|folyo\s*uygulama|cam\s*filmi.*uygulama|duvar\s*kağıdı\s*uygulama|vinç/i.test(
      combinedAll
    )
  ) {
    return 26;
  }

  // 2. Photography, Video, Montage, Reels, VHS, Photo Prints & Albums -> Umbrella 8 / Cat 24
  if (
    /جلس(?:ة|ات)\s*تصوير|تصوير\s*(?:منتج|مطاعم|عقار|فوتوغراف|فيديو|إعلان|اعلان|ميداني|استوديو)|إنتاج\s*مرئي|انتاج\s*مرئي|مونتاج|ريلز|\breels\b|\bvhs\b|تحويل\s*(?:أشرطة|اشرطة)|ألبوم|البوم|طباعة\s*(?:صور|الصور)|معدات\s*تصوير|كاميرا|fotoğrafçılık|ürün\s*çekimi|video\s*çekim|albüm\s*baskı/i.test(
      combinedAll
    )
  ) {
    return 24;
  }

  // 3. Digital Web / E-Commerce / QR Menu / Cloud Platforms / Software -> Umbrella 7 / Cat 27
  if (
    /تطوير\s*موقع|تصميم\s*موقع|مواقع\s*إلكتروني|متجر\s*إلكتروني|متاجر\s*إلكتروني|qr\s*(?:منيو|مينو|menu|menü)|(?:منيو|مينو)\s*(?:إلكتروني|رقمي)|برمجة|تطبيق\s*جوال|نظام\s*(?:برمجي|سحابي|حجز\s*مواعيد)|منصة\s*إدارة\s*ونشر|سحابية|دومين|ui\/ux|web\s*tasarım|e-?ticaret|yazılım|randevu\s*sistemi|dijital\s*qr/i.test(
      combinedAll
    )
  ) {
    return 27;
  }

  // 4. Graphic Design, Logo, Brand Identity, Print & Social Graphic Packages -> Umbrella 7 / Cat 23
  if (
    cleanSub.startsWith('خدمات التصميم الغرافيكي') ||
    /^(?:LOGO|CORP-ID|DES-PRINT|DES-SOC|DES-PROD)/i.test(cleanSku) ||
    /خدمات\s*التصميم\s*الغرافيكي|تصميم\s*(?:شعار|الشعارات|لوغو|هوية\s*بصرية|المطبوعات|صور\s*وبوستات|صور\s*السوشيال|وتعديل.*صور)|باقات\s*تصميم|grafik\s*tasarım|logo\s*tasarım|kurumsal\s*kimlik/i.test(
      combinedAll
    )
  ) {
    return 23;
  }

  // 5. Digital Marketing, SEO, Social Media Account Management, Paid Ads & Google Maps -> Umbrella 7 / Cat 1
  if (
    cleanSub.startsWith('التسويق الرقمي') ||
    /إدارة\s*(?:سوشيال|حسابات|الحسابات|حملات|الحملات)|حملات\s*إعلانية|إعلانات\s*ممولة|اعلانات\s*ممولة|تسويق\s*رقمي|التسويق\s*الرقمي|تحسين\s*محركات\s*البحث|\bseo\b|خرائط\s*جوجل|google\s*maps|sosyal\s*medya\s*yönetim|dijital\s*pazarlama|reklam\s*yönetim/i.test(
      combinedAll
    )
  ) {
    return 1;
  }

  return inferCategoryIdFromSubCat(subCatName);
};

// Lightweight memoization cache so filtering 350+ products in ShopSection is O(1) after first pass
const productAllCatCache = new Map<string, number[]>();

export const getProductExtraCategoryIds = (
  product: Pick<Product, 'catId' | 'subCatName' | 'extraCatIds'>
): number[] => {
  const primaryId = Number(product.catId);
  const extras = new Set<number>();

  if (Array.isArray(product.extraCatIds)) {
    for (const cid of product.extraCatIds) {
      const n = Number(cid);
      if (Number.isFinite(n) && n > 0 && n !== primaryId) {
        extras.add(n);
      }
    }
  }

  const rawSub = String(product.subCatName || '').trim();
  if (rawSub && (rawSub.includes(',') || rawSub.includes('،'))) {
    const segments = splitTopLevelCategorySegments(rawSub);
    for (let i = 1; i < segments.length; i++) {
      const inferred = inferCategoryIdFromSubCat(segments[i]);
      if (inferred && inferred > 0 && inferred !== primaryId) {
        extras.add(inferred);
      }
    }
  }

  return Array.from(extras);
};

export const getProductAllCategoryIds = (
  product: Pick<Product, 'catId' | 'subCatName' | 'extraCatIds'>
): number[] => {
  const extraKey = Array.isArray(product.extraCatIds) ? product.extraCatIds.join(',') : '';
  const cacheKey = `${product.catId || ''}|${product.subCatName || ''}|${extraKey}`;
  const cached = productAllCatCache.get(cacheKey);
  if (cached) return cached;

  const primaryId = Number(product.catId);
  const extras = getProductExtraCategoryIds(product);
  const result = Number.isFinite(primaryId) && primaryId > 0 ? [primaryId, ...extras] : extras;

  if (productAllCatCache.size > 1500) {
    productAllCatCache.clear();
  }
  productAllCatCache.set(cacheKey, result);
  return result;
};
