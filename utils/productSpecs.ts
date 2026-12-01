import { Product, Variant } from '../types';
import { formatUnitsLtr } from '../translations';

export interface ProductQuantityRule {
  minQuantity: number;
  step: number;
  isFixedPack: boolean;
  packLabel?: string;
}

/**
 * Universal Ordering Rule Parser:
 * Rule A (Fixed Quantity): If 'Unit Note' contains a number (e.g. '1000 Adet', '500 Adet', '100 Adet'),
 * locks the minimum quantity to that number and increments by that number.
 * Rule B (Single Items): If 'Unit Note' says 'Adet', 'Piece', 'قطعة' or no number > 1, allow 1, 2, 3...
 */
export function getProductQuantityRule(unitNote?: string, productNote?: string): ProductQuantityRule {
  // Prioritize explicit package count from variant title/note first (e.g., "باقة 500 قطعة" or "1000 Adet Paketi")
  const primarySources = [unitNote || '', productNote || ''].filter(Boolean);
  for (const src of primarySources) {
    const packMatch =
      src.match(/(?:باقة|عدد|كمية|paket)?\s*(\d+[\d,.]*)\s*(adet|piece|قطع|قطعة|كرت|كروت|ظرف|دفتر|علبة|كيس|ملصق|ستيكر|حبة|baskı|kopya)(?:\s*paketi)?/i) ||
      src.match(/^(\d+[\d,.]*)\s*(adet|piece|قطع|قطعة|كرت|حبة)?$/i);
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
 * When all variants share the exact same ebat (e.g., quantity tiers 250 / 500 / 1000 / 2000 of a 39x31x14 cm bag),
 * repeating the identical ebat badge inside every variant button adds visual clutter.
 */
export function hasDistinctVariantSizes(variants?: Variant[], parentEbat?: string): boolean {
  if (!variants || variants.length === 0) return false;
  const normalizedSizes = variants
    .map((v) => (v.ebat || '').trim().toLowerCase().replace(/\s+/g, ' '))
    .filter(Boolean);
  if (normalizedSizes.length === 0) return false;
  const uniqueSizes = new Set(normalizedSizes);
  if (uniqueSizes.size > 1) return true;
  // All variants have the same size: only show if parent product has no ebat and there's only 1 variant
  const normParent = (parentEbat || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (normParent && uniqueSizes.has(normParent)) return false;
  return variants.length === 1 && !normParent;
}

/**
 * Strips redundant parent product names and verbose prefixes from variant titles so customers
 * see clean, effortless choices (e.g. "250 قطعة", "500 قطعة", "1000 قطعة", "2000 قطعة").
 */
export function getCleanVariantDisplayLabel(
  variant: Variant | null | undefined,
  product: Product | null | undefined,
  isAr: boolean
): string {
  if (!variant) return '';
  const rawName = (isAr ? variant.nameAr : variant.nameTr) || variant.nameAr || variant.nameTr || '';
  const cleaned = rawName.replace(/^⬅️?\s*/g, '').replace(/^\d+\s*[.\-–]\s*/, '').trim();
  if (!cleaned) return '';

  // 1. Direct quantity-tier pattern before a dash/separator:
  // e.g. "باقة 250 قطعة - حقيبة مفارش وأطقم مناشف عريضة 39x31x14 cm" -> "250 قطعة"
  // e.g. "250 Adet Paketi - 39x31x14 cm Geniş Boy..." -> "250 Adet"
  const arQtyTierMatch = cleaned.match(
    /^(?:باقة\s*)?(\d[\d.,]*\s*(?:قطعة|قطع|كرت|كروت|ظرف|أظرف|دفتر|علبة|كيس|أكياس|ملصق|ستيكر|بروشور|فولدر|ورقة|مجموعة|طقم|حبة|متر))(?:\s*[-–—:|]\s*.+)?$/i
  );
  if (arQtyTierMatch) {
    return arQtyTierMatch[1].trim();
  }

  const trQtyTierMatch = cleaned.match(
    /^(\d[\d.,]*\s*(?:Adet|Paket|Kutu|Çanta|Kart|Etiket|Yaprak|Takım|Metre))(?:\s*Paketi)?(?:\s*[-–—:|]\s*.+)?$/i
  );
  if (trQtyTierMatch) {
    return trQtyTierMatch[1].trim();
  }

  // 2. If variant has " - " separator and one side repeats the parent product name or is shared across all variants
  const sepMatch = cleaned.split(/\s+[-–—|]\s+/);
  if (sepMatch.length >= 2 && product) {
    const parentTitle = ((isAr ? product.nameAr : product.nameTr) || '').toLowerCase();
    const allVars = product.variants || [];

    const firstPart = sepMatch[0].trim();
    const restPart = sepMatch.slice(1).join(' - ').trim();

    // Check if restPart is shared across all variants or matches parent product title
    const restSharedByAll =
      allVars.length > 1 &&
      allVars.every((v) => {
        const vn = ((isAr ? v.nameAr : v.nameTr) || '').replace(/^⬅️?\s*/g, '').trim();
        return vn.endsWith(restPart);
      });

    const firstSharedByAll =
      allVars.length > 1 &&
      allVars.every((v) => {
        const vn = ((isAr ? v.nameAr : v.nameTr) || '').replace(/^⬅️?\s*/g, '').trim();
        return vn.startsWith(firstPart);
      });

    if (restSharedByAll || (restPart.length >= 8 && parentTitle.includes(restPart.toLowerCase().slice(0, 12)))) {
      return formatUnitsLtr(firstPart.replace(/^باقة\s+(?=\d)/, '').replace(/\s+Paketi$/i, '').trim() || cleaned);
    }
    if (firstSharedByAll || (firstPart.length >= 8 && parentTitle.includes(firstPart.toLowerCase().slice(0, 12)))) {
      return formatUnitsLtr(restPart.replace(/^باقة\s+(?=\d)/, '').replace(/\s+Paketi$/i, '').trim() || cleaned);
    }
  }

  return formatUnitsLtr(cleaned);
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

  // Category IDs for Signage and Large Format (2: Tabela, 3: Folyo, 4: Sert Zemin, 7: Billboard)
  const cat = Number(product.catId);
  if ([2, 3, 4, 7].includes(cat)) {
    // If unitNote explicitly says "Adet" without any meter reference, treat as unit
    if ((unitNote.includes('adet') || unitNote.includes('piece') || unitNote.includes('قطعة')) && !unitNote.includes('m²') && !unitNote.includes('متر')) {
      return false;
    }
    return true;
  }

  return false;
}

/**
 * Returns dimensions (Ebat) if available.
 */
export function getProductEbat(product: Product, selectedVariant?: Variant | null): string {
  if (selectedVariant?.ebat && selectedVariant.ebat.trim()) {
    return formatUnitsLtr(selectedVariant.ebat.trim());
  }
  if (product.ebat && product.ebat.trim()) {
    return formatUnitsLtr(product.ebat.trim());
  }
  return '';
}

const HAS_ARABIC_REGEX = /[\u0600-\u06FF]/;

/**
 * Translates an Arabic production duration string (e.g. "2 - 3 أيام عمل") into Turkish or English.
 */
export function localizeDurationString(raw: string, lang: string = 'ar'): string {
  const clean = (raw || '').trim();
  if (!clean) return lang === 'ar' ? '2-3 أيام عمل' : lang === 'en' ? '2-3 Business Days' : '2-3 İş Günü';
  if (lang === 'ar' || !HAS_ARABIC_REGEX.test(clean)) return clean;

  const isEn = lang === 'en';
  let out = clean
    .replace(/أيام\s*عمل|ايام\s*عمل|يوم\s*عمل/g, isEn ? 'Business Days' : 'İş Günü')
    .replace(/أيام|ايام|يوم/g, isEn ? 'Days' : 'Gün')
    .replace(/ساعة\s*عمل|ساعات\s*عمل/g, isEn ? 'Business Hours' : 'İş Saati')
    .replace(/ساعة|ساعات/g, isEn ? 'Hours' : 'Saat')
    .replace(/فوري|نفس\s*اليوم/g, isEn ? 'Same Day' : 'Aynı Gün')
    .replace(/إلى|الى/g, '-');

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
 * Translates an Arabic unitNote (e.g. "لكل 1 قطعة", "باقة 1000 قطعة", "بالمتر المربع") into Turkish/English.
 */
export function localizeUnitNoteString(raw: string, lang: string = 'ar'): string {
  const clean = (raw || '').trim();
  if (!clean || lang === 'ar' || !HAS_ARABIC_REGEX.test(clean)) return clean;
  const isEn = lang === 'en';
  const numMatch = clean.match(/(\d[\d.,]*)/);
  if (/متر\s*مربع|م²|m2|m²/i.test(clean)) {
    return isEn ? 'Per Square Meter (m²)' : 'Metrekare (m²) Bazında';
  }
  if (numMatch) {
    const num = numMatch[1];
    return isEn ? `${num} Pieces` : `${num} Adet`;
  }
  return isEn ? 'Per Piece / Unit' : 'Adet / Paket Bazında';
}

/**
 * Generates clean, product-specific localized short & expanded descriptions in Turkish/English
 * when the Excel sheet only has Arabic text in `descAr` / `expandedDescAr`.
 */
export function getLocalizedProductDescriptions(
  product: Product,
  selectedVariant?: Variant | null,
  lang: string = 'ar'
): { shortDesc: string; expandedDesc: string } {
  const isAr = lang === 'ar';
  const targetObj = selectedVariant && (selectedVariant.descAr || selectedVariant.descTr) ? selectedVariant : product;

  if (isAr) {
    const shortAr = targetObj.descAr || product.descAr || product.nameAr || '';
    const expandedAr = product.expandedDescAr || '';
    return {
      shortDesc: formatUnitsLtr(shortAr),
      expandedDesc: formatUnitsLtr(expandedAr && expandedAr !== shortAr ? expandedAr : ''),
    };
  }

  // Non-Arabic (Turkish or English)
  const rawShortTr =
    (targetObj.descTr && !HAS_ARABIC_REGEX.test(targetObj.descTr) ? targetObj.descTr : '') ||
    (product.descTr && !HAS_ARABIC_REGEX.test(product.descTr) ? product.descTr : '');

  const rawExpandedTr =
    product.expandedDescTr && !HAS_ARABIC_REGEX.test(product.expandedDescTr) ? product.expandedDescTr : '';

  const titleTr = (selectedVariant?.nameTr && !HAS_ARABIC_REGEX.test(selectedVariant.nameTr)
    ? `${product.nameTr || ''} - ${selectedVariant.nameTr}`
    : product.nameTr) || product.nameAr || '';
  const cleanTitleTr = titleTr.replace(/^⬅️?\s*/g, '').replace(/^\d+\s*[.\-–]\s*/, '').trim();
  const matTr = getProductMaterial(product, selectedVariant, lang);
  const ebatTr = getProductEbat(product, selectedVariant);
  const durTr = getProductProductionDuration(product, selectedVariant, lang);

  if (lang === 'en') {
    const shortEn =
      rawShortTr ||
      `${cleanTitleTr}${ebatTr ? ` (${ebatTr})` : ''} — Crafted with ${matTr} for high-impact commercial branding and long-lasting durability.`;
    const expandedEn =
      rawExpandedTr ||
      `Engineered to professional printing and signage standards using ${matTr}. Features high-resolution CMYK color fidelity, weather and daily-wear resistance, and fast production within ${durTr}.`;
    return {
      shortDesc: formatUnitsLtr(shortEn),
      expandedDesc: formatUnitsLtr(expandedEn !== shortEn ? expandedEn : ''),
    };
  }

  const shortTr =
    rawShortTr ||
    `${cleanTitleTr}${ebatTr ? ` (${ebatTr})` : ''} — ${matTr} kullanılarak yüksek çözünürlüklü kurumsal baskı ve üretim standartlarında hazırlanmaktadır.`;

  const expandedTr =
    rawExpandedTr ||
    `İşletmenizin kurumsal kimliğini en iyi şekilde yansıtmak üzere ${matTr} malzeme ve profesyonel baskı teknolojisi ile üretilmektedir. Canlı CMYK renk doygunluğu, dış etkenlere ve yoğun kullanıma dayanıklı yapısı ile öne çıkar. Tasarım onayının ardından ${durTr} içerisinde titizlikle hazırlanarak kargoya teslim edilir.`;

  return {
    shortDesc: formatUnitsLtr(shortTr),
    expandedDesc: formatUnitsLtr(expandedTr !== shortTr ? expandedTr : ''),
  };
}

/**
 * Returns a high-fidelity, authentic material description for a product.
 * Prioritizes explicitly set variant/product material, then falls back to industry-standard specs by category/product ID.
 */
export function getProductMaterial(product: Product, selectedVariant?: Variant | null, lang: string = 'ar'): string {
  const isAr = lang === 'ar';
  if (selectedVariant?.material && selectedVariant.material.trim()) {
    const vm = selectedVariant.material.trim();
    if (isAr || !HAS_ARABIC_REGEX.test(vm)) {
      return formatUnitsLtr(vm);
    }
  }
  if (product.material && product.material.trim()) {
    const pm = product.material.trim();
    if (isAr || !HAS_ARABIC_REGEX.test(pm)) {
      return formatUnitsLtr(pm);
    }
  }

  const c = Number(product.catId);
  const id = (product.id || '').toUpperCase();

  // Category 1: Design & Branding
  if (c === 1) {
    return isAr
      ? "تصميم رقمي فكتور عالي الجودة (Vector CMYK / AI / PDF)"
      : "Vektörel Yüksek Kaliteli Dijital Tasarım (CMYK / AI)";
  }

  // Category 2: Signage & 3D Letters
  if (c === 2) {
    if (id.includes('NEON')) {
      return isAr
        ? "نيون سيليكون LED مرن مثبت على لوح أكريليك شفاف 5 ملم عالي النقاء"
        : "5mm Şeffaf Pleksi Tabanlı Esnek Silikon Neon LED";
    }
    if (id.includes('LB') || id.includes('LIGHTBOX')) {
      return isAr
        ? "شاسيه ألمنيوم مؤكسد فائق النحافة + قماش مضاء LED متجانس"
        : "İnce Eloksallı Alüminyum Kasa + Işıklı Tekstil Kumaş";
    }
    if (id.includes('GOLD') || id.includes('ACR')) {
      return isAr
        ? "أكريليك مرآة ذهبي فاخر مقصوص ومحفور بالليزر"
        : "Lazer Kesim ve Kazımalı Lüks Altın Aynalı Pleksi";
    }
    if (id.includes('CANVAS')) {
      return isAr
        ? "قماش كانفاس إيطالي قطني 380غ مشدود على شاسيه خشب طبيعي"
        : "380g Pamuklu İtalyan Kanvas, Doğal Fırınlanmış Ahşap Şase";
    }
    return isAr
      ? "أكريليك 3D وشاسيه معدني مقاوم للعوامل الجوية مع إضاءة Samsung LED"
      : "Hava Şartlarına Dayanıklı 3D Pleksi ve Paslanmaz Kasa, Samsung LED";
  }

  // Category 3: Glass Sticker & Vinyl
  if (c === 3) {
    if (id.includes('ONEWAY')) {
      return isAr
        ? "فينيل مثقب عالي الجودة يسمح بالرؤية من اتجاه واحد (One Way Vision)"
        : "Yüksek Kaliteli Delikli Folyo (One Way Vision)";
    }
    if (id.includes('KUMLAMA')) {
      return isAr
        ? "فينيل رملي مغبش شبه شفاف مخصص للزجاج والفواصل المكتبية"
        : "Buzlu Cam Görünümlü Yarı Saydam Kumlama Folyo";
    }
    if (id.includes('DTF')) {
      return isAr
        ? "ملصق كريستال UV بارز ثلاثي الأبعاد لاصق عالي الثبات (UV DTF)"
        : "3D Kabartmalı Kristal UV DTF Transfer";
    }
    return isAr
      ? "فينيل ألماني لاصق عالي الجودة مقاوم للماء والشمس (Oracal 651)"
      : "Oracal Alman Kalitesi Su ve UV Dayanıklı Yapışkanlı Folyo";
  }

  // Category 4: Rigid Substrate UV Printing
  if (c === 4) {
    if (id.includes('DEKOTA') || id.includes('FOREKS')) {
      return isAr
        ? "ألواح ديكوتا (فوم بورد) صلبة مع طباعة UV ديجيتال مباشرة"
        : "Dekota (Foreks) Sert Levha Üzeri Doğrudan UV Baskı";
    }
    if (id.includes('PLEXI') || id.includes('AKRILIK')) {
      return isAr
        ? "ألواح أكريليك (بليكسي كلاس) نقي مقاوم للكسر والخدش"
        : "Kırılmaya Dayanıklı Şeffaf Pleksiglas Levha";
    }
    return isAr
      ? "طباعة UV مباشرة على ألواح صلبة (ديكوتا فوم / بليكسي / كومبوزيت ألمنيوم)"
      : "Doğrudan Sert Zemin UV Baskı (Dekota / Pleksi / Kompozit)";
  }

  // Category 5: Flags
  if (c === 5) {
    return isAr
      ? "قماش بوليستر بريستيج راشيل مقاوم للعوامل الجوية والرياح 120 غرام"
      : "Rüzgara ve Dış Koşullara Dayanıklı 120g Raşel Bayrak Kumaşı";
  }

  // Category 6: Display & Exhibition (Rollup, etc.)
  if (c === 6) {
    return isAr
      ? "شاسيه ألمنيوم مؤكسد متين + بنر كوري عالي الكثافة مانع للالتواء (Anti-curling)"
      : "Anti-curling Özel Roll-up Medyası ve Eloksallı Alüminyum Mekanizma";
  }

  // Category 7: Wallpapers & Canvas
  if (c === 7) {
    return isAr
      ? "ورق جدران فينيل قابل للغسل أو قماش كانفاس قطني 380 غرام مع شاسيه خشب"
      : "Silinebilir Vinil Duvar Kağıdı veya 380g Pamuklu Kanvas Kumaş";
  }

  // Category 9: Business Cards (Kartvizit)
  if (c === 9) {
    return isAr
      ? "ورق كوشيه بريستيج 350-400 غرام مع سيلوفان حراري مات / يوفي بارز"
      : "350g-400g Kuşe Kağıt, Mat Termal Selefon / Kabartma Lak";
  }

  // Category 10: Magnets
  if (c === 10) {
    return isAr
      ? "مغناطيس صناعي مرن 0.5-0.7 ملم عالي الالتصاق ومقاوم للحرارة"
      : "0.5-0.7mm Güçlü Tutunmalı Esnek Araç ve Dolap Magneti";
  }

  // Category 11: Stickers & Labels
  if (c === 11) {
    return isAr
      ? "ستيكر لاصق بلاستيكي مقاوم للماء والتمزق مع قص ليزر آلي دقيق"
      : "Suya Dayanıklı Plastik Etiket, Hassas Lazer Kesim";
  }

  // Category 12: Brochures & Flyers
  if (c === 12) {
    return isAr
      ? "ورق كوشيه تركي فاخر 150-170 غرام بألوان ساطعة متطابقة"
      : "150g-170g Parlak Kuşe Kağıt, Canlı Ofset Baskı";
  }

  // Category 13: Invoices & Stamps
  if (c === 13) {
    return isAr
      ? "ورق مكربن ذاتي النسخ (NCR) / مطاط ليزر نمساوي أصلي Trodat"
      : "Oto-Kopili NCR Kağıt / Orijinal Trodat Lazer Kaşe";
  }

  // Category 14: Packaging, Boxes & Bags
  if (c === 14) {
    return isAr
      ? "كرتون كرافت طبيعي أو دوبلكس 300-350 غرام صديق للبيئة مع مقابض متينة"
      : "Doğa Dostu 300g-350g Doğal Kraft veya Bristol Karton";
  }

  // Category 15: Restaurants & Cafes
  if (c === 15) {
    return isAr
      ? "ورق كوشيه سميك 350 غرام مع سلفان حراري عازل للماء والزيوت"
      : "Su ve Yağ Geçirmez Termal Selefonlu Kalın Kuşe";
  }

  // Category 16: Vehicle Products
  if (c === 16) {
    return isAr
      ? "فينيل بوليمري لتغليف السيارات مانع لتجمع الهواء (Air-Release Cast Folyo)"
      : "Hava Kanalı (Air-Release) Araç Kaplama Cast Folyosu";
  }

  // Category 17: Textile & Apparel
  if (c === 17) {
    return isAr
      ? "قطن طبيعي 100% مع طباعة حرارية DTF أصلية ثابتة ضد الغسيل"
      : "%100 Pamuklu Kumaş, Nefes Alan Yıkamaya Dayanıklı Baskı";
  }

  // Category 18: Promotional Gifts
  if (c === 18) {
    return isAr
      ? "خامات تصنيع معتمدة ومقاومة للاستخدام اليومي المتكرر"
      : "Günlük Kullanıma Uygun Dayanıklı Promosyon Malzemesi";
  }

  // Category 20: Wood & Laser
  if (c === 20) {
    return isAr
      ? "خشب زان / MDF طبيعي مقصوص ومحفور بالليزر بدقة متناهية"
      : "Hassas Lazer Kesim ve İşlemeli Doğal Ahşap / MDF";
  }

  return isAr
    ? "خامات ومواد احترافية معتمدة وفق أعلى معايير الجودة التركية"
    : "Standartlara Uygun Yüksek Kaliteli Profesyonel Malzeme";
}

/**
 * Returns an accurate production and preparation lead time.
 */
export function getProductProductionDuration(product: Product, selectedVariant?: Variant | null, lang: string = 'ar'): string {
  // 1. Direct duration from selected variant if specified in product file
  const v = selectedVariant as any;
  const vDuration = v?.productionDuration || v?.prepTime || v?.duration || v?.leadTime || v?.shippingDuration || v?.deliveryTime;
  if (vDuration && typeof vDuration === 'string' && vDuration.trim()) {
    return localizeDurationString(vDuration.trim(), lang);
  }

  // 2. Direct duration from product file (Excel / JSON / DB)
  const p = product as any;
  const pDuration = p?.productionDuration || p?.prepTime || p?.duration || p?.leadTime || p?.shippingDuration || p?.deliveryTime;
  if (pDuration && typeof pDuration === 'string' && pDuration.trim()) {
    return localizeDurationString(pDuration.trim(), lang);
  }

  // 3. Smart category-based fallback if not specified in the product file
  const isAr = lang === 'ar';
  const c = Number(product.catId);

  if (c === 1) return isAr ? "24-48 ساعة عمل" : "24-48 İş Saati";
  if (c === 2) return isAr ? "3-5 أيام عمل" : "3-5 İş Günü";
  if (c === 3) return isAr ? "1-2 يوم عمل" : "1-2 İş Günü";
  if (c === 4) return isAr ? "2-3 أيام عمل" : "2-3 İş Günü";
  if (c === 5) return isAr ? "1-2 يوم عمل" : "1-2 İş Günü";
  if (c === 6) return isAr ? "24-48 ساعة" : "24-48 Saat";
  if (c === 7) return isAr ? "2-3 أيام عمل" : "2-3 İş Günü";
  if (c === 9) return isAr ? "2-4 أيام عمل" : "2-4 İş Günü";
  if (c === 10) return isAr ? "2-3 أيام عمل" : "2-3 İş Günü";
  if (c === 11) return isAr ? "1-2 يوم عمل" : "1-2 İş Günü";
  if (c === 12) return isAr ? "2-3 أيام عمل" : "2-3 İş Günü";
  if (c === 13) return isAr ? "24-48 ساعة" : "24-48 Saat";
  if (c === 14) return isAr ? "3-5 أيام عمل" : "3-5 İş Günü";
  if (c === 15) return isAr ? "2-3 أيام عمل" : "2-3 İş Günü";
  if (c === 16) return isAr ? "2-3 أيام عمل" : "2-3 İş Günü";
  if (c === 17) return isAr ? "2-3 أيام عمل" : "2-3 İş Günü";
  if (c === 18) return isAr ? "2-4 أيام عمل" : "2-4 İş Günü";
  if (c === 20) return isAr ? "2-3 أيام عمل" : "2-3 İş Günü";

  return isAr ? "2-3 أيام عمل" : "2-3 İş Günü";
}

/**
 * Formats a production duration with '+ شحن' / '+ Kargo' / '+ Shipping'
 * ensuring no duplicate '+ شحن + شحن' if the source duration in the product file already has it.
 */
export function formatDurationWithShipping(duration: string, lang: string = 'ar'): string {
  if (!duration || !duration.trim()) {
    return lang === 'ar' ? '2-3 أيام عمل + شحن' : lang === 'en' ? '2-3 Business Days + Shipping' : '2-3 İş Günü + Kargo';
  }
  const clean = localizeDurationString(duration.trim(), lang);
  const lower = clean.toLowerCase();
  
  // If the product file already includes + شحن or kargo, return as is
  if (lower.includes('شحن') || lower.includes('kargo') || lower.includes('shipping') || lower.includes('teslimat') || lower.includes('توصيل')) {
    return clean;
  }

  if (lang === 'ar') {
    return `${clean} + شحن`;
  } else if (lang === 'en') {
    return `${clean} + Shipping`;
  } else {
    return `${clean} + Kargo`;
  }
}

/**
 * Detects whether a product belongs to Umbrella 7 (100% Digital Agency Services:
 * Category 27 Software/Web/QR Menu or Category 1 Graphic Design/Digital Marketing, weight = 0, no shipping).
 */
export function isDigitalProduct(product?: { catId?: number; subCatName?: string; category?: string; nameAr?: string; nameTr?: string } | null): boolean {
  if (!product) return false;
  const cid = Number(product.catId);
  if (cid === 27 || cid === 1) return true;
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

/**
 * Tab 1: Technical Specifications (المواصفات الفنية الخاصة بالمنتج).
 * Pulls from the dedicated Column V ('المواصفات الفنية الخاصة بالمنتج'),
 * with intelligent category/product fallback defaults.
 */
export function getProductSpecificationsList(product: Product, selectedVariant?: Variant | null, isAr: boolean = true): string[] {
  const direct = selectedVariant?.specifications || product.specifications;
  if (direct) {
    if (Array.isArray(direct)) {
      const list = direct
        .map(s => formatUnitsLtr(String(s).trim()))
        .filter(s => Boolean(s) && (isAr || !HAS_ARABIC_REGEX.test(s)));
      if (list.length > 0) return list;
    }
    if (typeof direct === 'string' && direct.trim()) {
      const list = direct
        .split(/\r?\n|•|;|\|/)
        .map(s => formatUnitsLtr(s.trim().replace(/^[-*•\d.]+\s*/, '')))
        .filter(s => s.length > 0 && (isAr || !HAS_ARABIC_REGEX.test(s)));
      if (list.length > 0) return list;
    }
  }

  // Digital services intelligent specifications
  if (isDigitalProduct(product)) {
    return isAr ? [
      "هندسة برمجية نظيفة ومبنية وفق أحدث معايير الأمان والأداء العالي.",
      "تصميم واجهات مستخدم متجاوبة (Responsive UI/UX) متوافقة 100% مع الهواتف والحواسيب.",
      "لوحة تحكم إدارية مرنة لإدارة البيانات والتقارير والعمليات اليومية.",
      "دعم فني وضمان سلامة واستقرار النظام والتحديثات الأمنية بعد التسليم."
    ] : [
      "Yüksek performans ve kurumsal güvenlik standartlarına uygun temiz kod mimarisi.",
      "Tüm mobil cihazlar ve tabletlerle tam uyumlu modern, duyarlı (Responsive) arayüz.",
      "Kullanıcı dostu, Türkçe ve Arapça destekli esnek yönetim ve raporlama paneli.",
      "Teslimat sonrası teknik destek, stabilite güvencesi ve güvenlik güncellemeleri."
    ];
  }

  // Pull directly from localized specs
  const specs: string[] = [];
  const mat = getProductMaterial(product, selectedVariant, isAr ? 'ar' : 'tr');
  if (mat) {
    specs.push(isAr ? `المادة والخامة: ${mat}` : `Malzeme ve Yapı: ${mat}`);
  }
  const ebat = getProductEbat(product, selectedVariant);
  if (ebat) {
    specs.push(isAr ? `المقاس والأبعاد: ${ebat}` : `Ebat ve Boyutlar: ${ebat}`);
  }
  const pType = product.printType;
  if (pType && (isAr || !HAS_ARABIC_REGEX.test(pType))) {
    specs.push(isAr ? `نوع المطبوعات: ${pType}` : `Baskı Türü: ${pType}`);
  } else if (!isAr) {
    specs.push('Baskı Teknolojisi: Yüksek Çözünürlüklü Profesyonel CMYK Dijital / Ofset Baskı');
  }
  const dur = getProductProductionDuration(product, selectedVariant, isAr ? 'ar' : 'tr');
  if (dur) {
    specs.push(isAr ? `مدة التحضير والتجهيز: ${dur}` : `Hazırlık ve Üretim Süresi: ${dur}`);
  }
  const rawUnit = selectedVariant?.unitNote || product.unitNote;
  if (rawUnit) {
    const localizedUnit = localizeUnitNoteString(rawUnit, isAr ? 'ar' : 'tr');
    specs.push(isAr ? `الوحدة وملاحظة القياس: ${localizedUnit}` : `Birim / Paket Notu: ${localizedUnit}`);
  }
  const weight = product.weightKg;
  if (weight && weight !== '-') {
    specs.push(isAr ? `الوزن التقريبي: ${weight} كغ` : `Yaklaşık Ağırlık: ${weight} kg`);
  }
  if (!isAr && specs.length < 4) {
    specs.push('Dayanıklılık: Dış mekan koşullarına, UV ışınlarına ve günlük kullanıma tam dayanıklı yapı.');
  }

  return specs.map(formatUnitsLtr);
}

/**
 * Tab 2: File preparation instructions (تعليمات الملفات).
 * Pulls from fileInstructions column/field ('تعليمات وتجهيز الملفات'),
 * or category-level guidance.
 */
export function getProductFileInstructions(product: Product, selectedVariant?: Variant | null, isAr: boolean = true): string[] {
  const direct = selectedVariant?.fileInstructions || product.fileInstructions;
  if (direct) {
    if (Array.isArray(direct)) {
      const list = direct
        .map(s => formatUnitsLtr(String(s)))
        .filter(s => Boolean(s) && (isAr || !HAS_ARABIC_REGEX.test(s)));
      if (list.length > 0) return list;
    }
    if (typeof direct === 'string' && direct.trim()) {
      const list = direct
        .split(/\r?\n|•|;/)
        .map(s => formatUnitsLtr(s.trim().replace(/^[-*•\d.]+\s*/, '')))
        .filter(s => Boolean(s) && (isAr || !HAS_ARABIC_REGEX.test(s)));
      if (list.length > 0) return list;
    }
  }

  // Digital services file / requirement instructions
  if (isDigitalProduct(product)) {
    return isAr ? [
      "يرجى تزويدنا بملف متطلبات المشروع أو ملخص الفكرة والوظائف المطلوبة.",
      "إرفاق ملف الشعار والهوية البصرية إن وجدت بصيغة فيكتور (AI, SVG, PDF).",
      "تحديد بيانات النطاق (Domain) أو الاستضافة التي ترغب بربط المشروع عليها.",
      "سيقوم الفريق التقني بالتواصل المباشر عبر الواتساب لتنسيق الجدول الزمني وبدء التنفيذ."
    ] : [
      "Lütfen proje gereksinim özetinizi veya istenen sistem fonksiyonlarını iletin.",
      "Varsa firma logonuzu ve kurumsal kimlik dosyalarınızı vektörel formatta (AI, SVG, PDF) yükleyin.",
      "Projeyi bağlamak istediğiniz Domain veya Hosting bilgilerini belirtin.",
      "Teknik ekibimiz detaylı iş takvimi ve geliştirme süreci için sizinle doğrudan iletişime geçecektir."
    ];
  }

  // Category-based intelligent defaults
  const c = Number(product.catId);
  if (c === 9 || c === 11 || c === 12) {
    // Business cards, labels, flyers
    return (isAr ? [
      "يرجى رفع الملف بصيغة PDF عالية الجودة أو AI أو PSD أو TIFF بدقة 300 DPI.",
      "نظام الألوان المعتمد للطباعة هو CMYK حصراً لضمان مطابقة درجات الألوان.",
      "ترك هامش أمان داخلي للقص لا يقل عن 3 ملم من كل جهة.",
      "تحويل جميع الخطوط والنصوص في التصميم إلى مسارات (Create Outlines / Curves)."
    ] : [
      "Lütfen dosyanızı 300 DPI çözünürlükte PDF, AI, PSD veya TIFF olarak yükleyin.",
      "Baskı için renk modu CMYK olmalıdır (RGB renklerde ton farkı oluşabilir).",
      "Her kenardan en az 3 mm kesim güvenlik payı (taşma payı) bırakın.",
      "Tüm metin ve fontları eğriye (Convert to Curves / Outlines) çevirin."
    ]).map(formatUnitsLtr);
  }

  if (c === 2 || c === 3 || c === 4 || c === 7 || c === 5 || c === 6) {
    // Signage, Vinyl, UV, Wallpapers, Flags, Roll-up Stands
    return (isAr ? [
      "يفضل إرسال التصاميم بصيغ فيكتور (AI, EPS, PDF) لضمان أعلى وضوح في المقاسات الكبيرة.",
      "للصور النقطية (Bitmap): دقة 150 - 300 DPI على المقاس الحقيقي (1:1).",
      "نظام الألوان: CMYK لضمان تشبع لوني تام وثبات في الطباعة الرقمية الخارجية.",
      "تحديد خطوط القص أو التفريغ (CutContour) بلون خاص منفصل في حال طلب القص الخاص."
    ] : [
      "Büyük ebatlı baskılarda en yüksek netlik için vektörel (AI, EPS, PDF) dosyalar tercih edilir.",
      "Piksel tabanlı görsellerde birebir (1:1) ölçüde 150 - 300 DPI çözünürlük önerilir.",
      "Dış mekan dijital baskıda tam renk doygunluğu için renk profili CMYK olmalıdır.",
      "Özel kesim (Baskes) için kesim çizgileri ayrı bir katmanda (CutContour) belirtilmelidir."
    ]).map(formatUnitsLtr);
  }

  return (isAr ? [
    "صيغ الملفات المقبولة: PDF, AI, PSD, SVG, أو صور عالية الدقة JPG/PNG.",
    "الدقة الموصى بها: 300 DPI ونظام الألوان CMYK.",
    "التأكد من عدم وجود نصوص ملتصقة بأطراف التصميم."
  ] : [
    "Kabul edilen dosya formatları: PDF, AI, PSD, SVG veya yüksek çözünürlüklü JPG/PNG.",
    "Önerilen çözünürlük: 300 DPI ve CMYK renk modu.",
    "Kenarlarda metinlerin kesilmemesi için güvenlik mesafesi bırakın."
  ]).map(formatUnitsLtr);
}

/**
 * Tab 3: Production & Shipping info (الإنتاج والشحن).
 * Pulls from shippingInfo column/field ('معلومات الإنتاج والشحن')
 * Note: Returns NULL for Digital Services ('الخدمات البرمجية والحلول الرقمية')
 * as they do not have physical freight or physical manufacturing.
 */
export function getProductShippingInfo(
  product: Product,
  selectedVariant?: Variant | null,
  isAr: boolean = true
): { duration: string; steps: { title: string; desc: string }[]; customNotice?: string } | null {
  // 🚫 Digital Services have NO physical shipping!
  if (isDigitalProduct(product)) {
    return null;
  }

  const duration = getProductProductionDuration(product, selectedVariant, isAr ? 'ar' : 'tr');
  const material = getProductMaterial(product, selectedVariant, isAr ? 'ar' : 'tr');
  const direct = selectedVariant?.shippingInfo || product.shippingInfo;

  let customNotice: string | undefined = undefined;
  let customSteps: { title: string; desc: string }[] | undefined = undefined;

  if (direct) {
    if (Array.isArray(direct) && direct.length > 0) {
      const validItems = direct
        .map(item => String(item).trim())
        .filter(item => Boolean(item) && (isAr || !HAS_ARABIC_REGEX.test(item)));
      if (validItems.length > 0) {
        customSteps = validItems.map((item, idx) => ({
          title: isAr ? `مرحلة ${idx + 1}` : `Aşama ${idx + 1}`,
          desc: formatUnitsLtr(item)
        }));
      }
    } else if (typeof direct === 'string' && direct.trim() && (isAr || !HAS_ARABIC_REGEX.test(direct))) {
      const lines = direct.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      if (lines.length > 1) {
        customSteps = lines.map((line, idx) => ({
          title: isAr ? `مرحلة ${idx + 1}` : `Aşama ${idx + 1}`,
          desc: formatUnitsLtr(line.replace(/^[-*•\d.]+\s*/, ''))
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
        title: isAr ? '1. فحص وتدقيق الملف الفني' : '1. Teknik Dosya Kontrolü',
        desc: isAr ? 'فحص دقة الألوان بنظام CMYK وتأكيد أمان أبعاد وهوامش القص بواسطة فني متخصص.' : 'CMYK renk profili ve kesim payı uzman grafiker tarafından incelenir.'
      },
      {
        title: isAr ? `2. الطباعة والتصنيع الآلي (${duration})` : `2. Baskı ve İmalat (${duration})`,
        desc: isAr ? `استخدام خامات معتمدة (${material}) مع آلات طباعة رقمية وقص دقيق عالي الجودة.` : `Onaylı malzemeler (${material}) ile yüksek hassasiyetli dijital baskı ve kesim.`
      },
      {
        title: isAr ? '3. مراقبة الجودة والتغليف المتين' : '3. Kalite Kontrol & Güvenli Ambalaj',
        desc: isAr ? 'فحص نهائي لكل قطعة وتغليف مقاوم للصدمات والرطوبة لضمان وصول المنتج سليماً 100%.' : 'Darbe ve nem korumalı özel ambalajlama ile kusursuz teslimat güvencesi.'
      },
      {
        title: isAr ? '4. الشحن اللوجستي لكافة المدن (Aras, MNG, Yurtiçi)' : '4. Tüm Türkiye Kargo Teslimatı (MNG, Aras, Yurtiçi)',
        desc: isAr ? 'تسليم سريع لباب منزلك أو مقر شركتك مع كود تتبع مباشر للشحنة.' : 'Kapınıza kadar takip kodlu güvenli ve hızlı teslimat.'
      }
    ]
  };
}
