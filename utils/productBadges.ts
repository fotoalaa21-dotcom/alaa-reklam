import { Lang, Product } from '../types';
import { EXACT_BADGE_TRANSLATIONS } from './badgeTranslations';

export type PromoBadgeTone =
  | 'trend'
  | 'vip'
  | 'shipping'
  | 'bestseller'
  | 'fast'
  | 'coupon'
  | 'value'
  | 'craft'
  | 'promo';

export interface ResolvedPromoBadge {
  id: string;
  text: string;
  tone: PromoBadgeTone;
  icon: string;
  source: 'marketing' | 'freeShipping' | 'bestSeller' | 'fastDelivery' | 'hasCoupon' | 'isAdvantageous' | 'localProduction';
}

/**
 * Strip stray emojis/symbols and normalize whitespace from imported Excel or AI marketing badge strings.
 */
export function parseMarketingBadgeSegments(raw?: string): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const cleanedRaw = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('📁') && !line.startsWith('⚠️'))
    .join(' | ');
  if (!cleanedRaw) return [];
  const parts = cleanedRaw
    .split(/[|,،•]+/)
    .map((seg) =>
      seg
        .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((seg) => seg.length >= 2 && seg !== 'عادي' && seg !== '-' && seg !== '—' && seg.toLowerCase() !== 'normal');

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const p of parts) {
    const key = p.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(p);
    }
  }
  return unique;
}

/**
 * Classify a custom marketing badge text into a distinctive semantic tone + icon.
 */
export function classifyMarketingBadge(text: string): { tone: PromoBadgeTone; icon: string } {
  const lower = text.toLowerCase();

  if (
    lower.includes('vip') ||
    lower.includes('ملكي') ||
    lower.includes('فاخر') ||
    lower.includes('فخامة') ||
    lower.includes('بريميوم') ||
    lower.includes('premium') ||
    lower.includes('lüks') ||
    lower.includes('احترافي') ||
    lower.includes('نخبة')
  ) {
    return { tone: 'vip', icon: 'fa-crown' };
  }

  if (
    lower.includes('تريند') ||
    lower.includes('إنستغرام') ||
    lower.includes('انستغرام') ||
    lower.includes('تيك توك') ||
    lower.includes('trend') ||
    lower.includes('#1') ||
    lower.includes('الأشهر') ||
    lower.includes('شائع')
  ) {
    return { tone: 'trend', icon: 'fa-bolt' };
  }

  if (
    lower.includes('الأكثر طلباً') ||
    lower.includes('الأكثر مبيعاً') ||
    lower.includes('الأكثر توزيعاً') ||
    lower.includes('الأكثر انتشاراً') ||
    lower.includes('الأكثر اختياراً') ||
    lower.includes('الأكثر رواجاً') ||
    lower.includes('شعبية مطلوبة') ||
    lower.includes('çok satan') ||
    lower.includes('bestseller')
  ) {
    return { tone: 'bestseller', icon: 'fa-fire' };
  }

  if (
    lower.includes('شحن مجاني') ||
    lower.includes('توصيل مجاني') ||
    lower.includes('kargo bedava') ||
    lower.includes('free shipping')
  ) {
    return { tone: 'shipping', icon: 'fa-truck-fast' };
  }

  if (
    lower.includes('تسليم سريع') ||
    lower.includes('توصيل سريع') ||
    lower.includes('طباعة فورية') ||
    lower.includes('فوري') ||
    lower.includes('نفس اليوم') ||
    lower.includes('سريع') ||
    lower.includes('hızlı')
  ) {
    return { tone: 'fast', icon: 'fa-bolt-lightning' };
  }

  if (
    lower.includes('كوبون') ||
    lower.includes('خصم') ||
    lower.includes('تخفيض') ||
    lower.includes('توفير') ||
    lower.includes('باقة توفير') ||
    lower.includes('kupon') ||
    lower.includes('indirim')
  ) {
    return { tone: 'coupon', icon: 'fa-tags' };
  }

  if (
    lower.includes('سعر مميز') ||
    lower.includes('اقتصادي') ||
    lower.includes('أفضل قيمة') ||
    lower.includes('avantaj')
  ) {
    return { tone: 'value', icon: 'fa-gem' };
  }

  if (
    lower.includes('إنتاج محلي') ||
    lower.includes('صناعة') ||
    lower.includes('ضمان') ||
    lower.includes('مقاوم') ||
    lower.includes('ورشتنا') ||
    lower.includes('yerli')
  ) {
    return { tone: 'craft', icon: 'fa-shield-halved' };
  }

  return { tone: 'promo', icon: 'fa-star' };
}

const ARABIC_CHAR_REGEX = /[\u0600-\u06FF]/;

const MARKETING_BADGE_TRANSLATIONS_TR: Array<[RegExp, string]> = [
  [/الأكثر\s*جذباً\s*بالشارع/i, 'Cadde Boyu Maksimum Dikkat'],
  [/مقاس\s*مدمج\s*(\d+)\s*م(?:تر)?/i, 'Kompakt $1m Boyut'],
  [/عملاق\s*(\d+)\s*م(?:تر)?/i, 'Dev $1 Metre Boyut'],
  [/تصميم\s*الدمعة\s*المشدود/i, 'Gergin Damla Tasarım'],
  [/مفرود\s*دائماً\s*l/i, 'Daima Açık L-Bayrak'],
  [/عمودية\s*([\d×x*]+)/i, 'Dikey $1 cm'],
  [/كروم\s*فضي\s*vip/i, 'VIP Gümüş Krom'],
  [/تريند\s*الكافيهات/i, 'Kafe & Restoran Trendi'],
  [/ذكي\s*عصري\s*nfc/i, 'Akıllı NFC Kart'],
  [/الأكثر\s*توزيعاً/i, 'En Çok Dağıtılan'],
  [/الأكثر\s*طلباً(?:\s*([\d.]+mm))?/i, 'Çok Satan $1'],
  [/الأكثر\s*مبيعاً/i, 'En Çok Satan'],
  [/فخامة\s*المؤتمرات/i, 'Prestijli Konferans Serisi'],
  [/ذهبي\s*ملكي/i, 'Royal Altın Seri'],
  [/مرايا\s*ذهبية\s*vip/i, 'VIP Altın Ayna'],
  [/كريستال\s*vip(?:\s*([\d.]+mm))?/i, 'VIP Kristal Pleksi $1'],
  [/أناقة\s*زجاجية(?:\s*([\d.]+mm))?/i, 'Şeffaf Cam Şıklığı $1'],
  [/أخف\s*لوح\s*للمعارض/i, 'Ultra Hafif Sergi Levhası'],
  [/خفيف\s*للمعارض(?:\s*([\d.]+mm))?/i, 'Hafif Sergi Levhası $1'],
  [/صلابة(?:\s*([\d.]+mm))?/i, 'Yüksek Dayanım $1'],
  [/سماكة\s*1\s*سم\s*صلبة/i, '10mm Ekstra Sert'],
  [/خارق(?:\s*([\d.]+mm))?/i, 'Ultra Kalın $1'],
  [/هدية\s*vip/i, 'VIP Kurumsal Hediye'],
  [/حفر\s*ليزر/i, 'Lazer Kazımalı'],
  [/فتاحة\s*ومغناطيس/i, 'Açacaklı Magnet'],
  [/شعبية\s*مطلوبة/i, 'Popüler Promosyon'],
  [/للتخرج\s*والافتتاحات/i, 'Mezuniyet & Açılış Özel'],
  [/فعاليات\s*ومدارس/i, 'Etkinlik & Okul Serisi'],
  [/vip\s*ذكي/i, 'Akıllı VIP Termos'],
  [/معارض\s*وموظفين/i, 'Fuar & Personel Yaka İpi'],
  [/ظهور\s*دائم/i, 'Kalıcı Duvar Reklamı'],
  [/مقاوم\s*للرياح/i, 'Rüzgara Dayanıklı'],
  [/إضاءة\s*ليد\s*قوية/i, 'Güçlü LED Aydınlatma'],
  [/طباعة\s*وجهين/i, 'Çift Yön Baskı'],
  [/سلوفان\s*مات/i, 'Mat Selefonlu'],
  [/لك\s*نافر/i, 'Kabartma Laklı VIP'],
];

const MARKETING_BADGE_TRANSLATIONS_EN: Array<[RegExp, string]> = [
  [/الأكثر\s*جذباً\s*بالشارع/i, 'Max Street Visibility'],
  [/مقاس\s*مدمج\s*(\d+)\s*م(?:تر)?/i, 'Compact $1m Size'],
  [/عملاق\s*(\d+)\s*م(?:تر)?/i, 'Giant $1m Height'],
  [/تصميم\s*الدمعة\s*المشدود/i, 'Teardrop Tension Flag'],
  [/مفرود\s*دائماً\s*l/i, 'Always-Open L-Flag'],
  [/عمودية\s*([\d×x*]+)/i, 'Vertical $1 cm'],
  [/كروم\s*فضي\s*vip/i, 'VIP Silver Chrome'],
  [/تريند\s*الكافيهات/i, 'Cafe & Bistro Trend'],
  [/ذكي\s*عصري\s*nfc/i, 'Smart NFC Card'],
  [/الأكثر\s*توزيعاً/i, 'Top Distributed'],
  [/الأكثر\s*طلباً(?:\s*([\d.]+mm))?/i, 'Bestseller $1'],
  [/الأكثر\s*مبيعاً/i, 'Best Seller'],
  [/فخامة\s*المؤتمرات/i, 'Executive Conference'],
  [/ذهبي\s*ملكي/i, 'Royal Gold Edition'],
];

export function localizeMarketingBadgeText(seg: string, lang: Lang, tone: PromoBadgeTone): string {
  if (lang === 'ar' || !ARABIC_CHAR_REGEX.test(seg)) {
    return seg;
  }

  const trimmed = seg.trim();
  const exact = EXACT_BADGE_TRANSLATIONS[trimmed];
  if (exact) {
    return lang === 'en' ? exact.en : exact.tr;
  }

  const dict = lang === 'en' ? MARKETING_BADGE_TRANSLATIONS_EN : MARKETING_BADGE_TRANSLATIONS_TR;
  for (const [rx, replacement] of dict) {
    if (rx.test(trimmed)) {
      return trimmed.replace(rx, replacement).replace(/\s+/g, ' ').trim();
    }
  }

  // Extract any measurement or Latin token (e.g. "3m", "5mm", "VIP", "NFC", "17×25")
  const latinOrSizeMatch = seg.match(/(\d+(?:\.\d+)?\s*(?:mm|cm|m|gr)\b|\d+\s*[×x*]\s*\d+|\b(?:VIP|NFC|UV|LED|3D|A3|A4|A5|A6|A7)\b)/i);
  const tokenSuffix = latinOrSizeMatch ? ` ${latinOrSizeMatch[1].toUpperCase()}` : '';

  if (lang === 'en') {
    if (tone === 'vip') return `VIP Premium${tokenSuffix}`.trim();
    if (tone === 'trend') return `Trending Pick${tokenSuffix}`.trim();
    if (tone === 'bestseller') return `Bestseller${tokenSuffix}`.trim();
    if (tone === 'fast') return `Fast Production${tokenSuffix}`.trim();
    if (tone === 'value') return `Best Value${tokenSuffix}`.trim();
    if (tone === 'craft') return `Pro Quality${tokenSuffix}`.trim();
    return `Featured${tokenSuffix}`.trim();
  }

  if (tone === 'vip') return `VIP Lüks Seri${tokenSuffix}`.trim();
  if (tone === 'trend') return `Trend Seçim${tokenSuffix}`.trim();
  if (tone === 'bestseller') return `Çok Satan${tokenSuffix}`.trim();
  if (tone === 'fast') return `Hızlı Üretim${tokenSuffix}`.trim();
  if (tone === 'value') return `Avantajlı Seçim${tokenSuffix}`.trim();
  if (tone === 'craft') return `Üstün Kalite${tokenSuffix}`.trim();
  return `Özel Seri${tokenSuffix}`.trim();
}

/**
 * Single Source of Truth for ALL promotional badges across ProductCard, ProductPage,
 * TrendyolProductCarousel, ProductDetailModal, and FavoritesPage.
 *
 * Strictly reflects ONLY the product's own stored settings — never invents fake free shipping
 * or random flags.
 */
export function resolveProductPromoBadges(
  product: Product | null | undefined,
  lang: Lang,
  options?: { maxBadges?: number }
): ResolvedPromoBadge[] {
  if (!product) return [];
  const maxBadges = options?.maxBadges ?? 3;
  const badges: ResolvedPromoBadge[] = [];
  const coveredSources = new Set<string>();

  const isAr = lang === 'ar';
  const isEn = lang === 'en';

  // 1. Custom Marketing Badges (e.g. "تريند إنستغرام #1", "جودة ملكية VIP", "خيار الشركات الأول")
  const customSegments = parseMarketingBadgeSegments(product.marketingBadges);
  for (let i = 0; i < customSegments.length; i++) {
    const seg = customSegments[i];
    // Never let an imported text string accidentally display free shipping unless freeShipping flag is true
    const lower = seg.toLowerCase();
    const mentionsFreeShip =
      lower.includes('شحن مجاني') || lower.includes('kargo bedava') || lower.includes('free shipping');
    if (mentionsFreeShip && !product.freeShipping) {
      continue;
    }

    const { tone, icon } = classifyMarketingBadge(seg);
    const localizedText = localizeMarketingBadgeText(seg, lang, tone);
    badges.push({
      id: `marketing_${i}`,
      text: localizedText,
      tone,
      icon,
      source: 'marketing',
    });

    if (tone === 'bestseller') coveredSources.add('bestSeller');
    if (tone === 'shipping') coveredSources.add('freeShipping');
    if (tone === 'fast') coveredSources.add('fastDelivery');
    if (tone === 'coupon') coveredSources.add('hasCoupon');
    if (tone === 'value') coveredSources.add('isAdvantageous');
    if (tone === 'craft') coveredSources.add('localProduction');

    if (badges.length >= 2) break;
  }

  // 2. Explicit Free Shipping (ONLY when manually enabled by admin on the product)
  if (product.freeShipping === true && !coveredSources.has('freeShipping')) {
    badges.push({
      id: 'flag_freeShipping',
      text: isAr ? 'شحن مجاني' : isEn ? 'Free Shipping' : 'Kargo Bedava',
      tone: 'shipping',
      icon: 'fa-truck-fast',
      source: 'freeShipping',
    });
  }

  // 3. Explicit Bestseller
  if (product.bestSeller === true && !coveredSources.has('bestSeller')) {
    badges.push({
      id: 'flag_bestSeller',
      text: isAr ? 'الأكثر طلباً' : isEn ? 'Bestseller' : 'Çok Satan',
      tone: 'bestseller',
      icon: 'fa-fire',
      source: 'bestSeller',
    });
  }

  // 4. Explicit Fast Delivery
  if (product.fastDelivery === true && !coveredSources.has('fastDelivery')) {
    badges.push({
      id: 'flag_fastDelivery',
      text: isAr ? 'تسليم سريع' : isEn ? 'Fast Delivery' : 'Hızlı Teslimat',
      tone: 'fast',
      icon: 'fa-bolt-lightning',
      source: 'fastDelivery',
    });
  }

  // 5. Explicit Coupon Deal
  if (product.hasCoupon === true && !coveredSources.has('hasCoupon')) {
    badges.push({
      id: 'flag_hasCoupon',
      text: isAr ? 'فرصة كوبون' : isEn ? 'Coupon Deal' : 'Kupon Fırsatı',
      tone: 'coupon',
      icon: 'fa-ticket',
      source: 'hasCoupon',
    });
  }

  // 6. Explicit Advantageous / Special Value
  if (product.isAdvantageous === true && !coveredSources.has('isAdvantageous')) {
    badges.push({
      id: 'flag_isAdvantageous',
      text: isAr ? 'سعر مميز' : isEn ? 'Best Value' : 'Avantajlı Ürün',
      tone: 'value',
      icon: 'fa-gem',
      source: 'isAdvantageous',
    });
  }

  // 7. Explicit Local Production
  if (product.localProduction === true && !coveredSources.has('localProduction')) {
    badges.push({
      id: 'flag_localProduction',
      text: isAr ? 'إنتاج ورشتنا' : isEn ? 'Local Craft' : 'Yerli Üretim',
      tone: 'craft',
      icon: 'fa-shield-halved',
      source: 'localProduction',
    });
  }

  return badges.slice(0, maxBadges);
}
