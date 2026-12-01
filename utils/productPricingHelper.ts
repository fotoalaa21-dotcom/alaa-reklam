import { Product } from '../types';
import { classifyMarketingBadge, parseMarketingBadgeSegments } from './productBadges';

/**
 * Core high-turnover flagship commercial print & signage SKUs in the Turkish market.
 * Intentionally targets only the flagship best-selling specifications (e.g. standard 350gr/700gr/NFC
 * business cards, A5/A4 flyers, 5mm Dekota, 85x200 roll-up, feather flags, wet wipes, placemats,
 * standard product stickers, standard fridge magnets, pizza/burger/baklava boxes, kraft bags,
 * T-shirts/polos, promo pens/lighters/mugs) rather than every secondary size or thickness.
 */
const TURKISH_COMMERCIAL_BESTSELLER_PATTERNS: RegExp[] = [
  // 1. Flagship Business Cards (Standard 8.2x5.2 / 8.4x5.1 350gr, VIP 700gr/Spot UV, NFC Smart Card) — excludes secondary folded/large cards (17x5.2, 10.5x14.5)
  /\bnfc\b|كرت\s*(?:العمل\s*)?(?:الذكي|التفاعلي)/i,
  /(?:كرت|كروت)\s*فيزيت(?:(?!17\s*[×x*]\s*5|10\.5\s*[×x*]\s*14|8\.2\s*[×x*]\s*5\.0).)*(?:8\.2\s*[×x*]\s*5\.2|8\.4\s*[×x*]\s*5\.1|شركات|اقتصادي|700\s*gr|700\s*غرام|لك\s*نافر|ملكي)/i,
  // 2. Flagship Flyers (A5 / A4) & Restaurant Menus — excludes secondary narrow/giant sizes (A7, A3, 9.2x20, 9.5x20, 14x20)
  /(?:بروشور|فلاير)(?:(?!9\.2|9\.5|13\.8|14\s*[×x*]\s*20|\ba7\b|\ba3\b).)*(?:\ba5\b|\ba4\b|14\.8\s*[×x*]\s*21|15\s*[×x*]\s*21|21\s*[×x*]\s*29\.7|21\s*[×x*]\s*30|عروض|توزيع)/i,
  /منيو\s*(?:مطاعم|كافيه|طاولات|باركود|pvc|جلد)/i,
  // 3. Restaurant High-Turnover Consumables (Wet Wipes, Tray Placemats, Paper Cups, Sandwich Wrap)
  /مناديل\s*معطرة|منديل\s*معطر|ıslak\s*mendil/i,
  /مفرش\s*طاولة|مفارش\s*طاول|amerikan\s*servis/i,
  /أكواب\s*ورقية|ورق\s*(?:سندويش|ساندويش|زبدة)|karton\s*bardak/i,
  // 4. Flagship Packaging Stickers & Restaurant Fridge Magnets (excludes large A4/A3/A5 carton posters & bottle-opener magnets)
  /(?:ستيكر|ملصقات)(?:(?!\ba4\b|\ba3\b|كراتين|براميل).)*(?:عبوات|منتجات|رول|dtf\s*uv|5\s*[×x*]\s*5|5\.3\s*[×x*]\s*8\.3|دائري)/i,
  /مغناطيس\s*البراد(?:(?!فتاحة|10\s*[×x*]\s*10|10\s*[×x*]\s*14).)*(?:5\s*[×x*]\s*6|4\.6\s*[×x*]\s*6\.8|6\s*[×x*]\s*8|مطاعم|توصيل)/i,
  // 5. Flagship Boxes & Bags (Pizza/Burger/Pastry boxes, Kraft/Fabric/Nylon bags, Medium 25x35 / 26x38 cardboard bag)
  /علب(?:ة|)\s*(?:بيتزا|برجر|بطاطس|وجبات|حلويات|بقلاوة)|pizza\s*kutusu/i,
  /أكياس?\s*(?:كرافت|قماش|نايلون)|حقيبة\s*كرتون.*(?:25\s*[×x*]\s*35|26\s*[×x*]\s*38)|kraft\s*çanta|bez\s*çanta/i,
  // 6. Flagship Signage, Flex Banners, Window Vinyl & 5mm Dekota Board (excludes 3mm, 7mm, 8.5mm, 10mm, 18mm Dekota)
  /حروف\s*بارزة|لايت\s*بوكس|نيون\s*ليد|آرمات?\s*(?:وقارمات?)?\s*فلكس|طباعة\s*(?:فلكس|بانر|شادر)|ون\s*واي\s*فيجن|تغبيش\s*الزجاج|kutu\s*harf|neon\s*led|lightbox/i,
  /ديكوتا.*5\s*(?:مم|mm)|5\s*(?:مم|mm).*ديكوتا/i,
  // 7. Flagship Stands & Flags (85x200 Roll-up, Feather Beach Flag, Table Flag)
  /رول\s*أب.*(?:85|قياسي)|roll\s*up.*85|علم\s*(?:ريشة|شاطئ|طاولة)|أعلام\s*(?:الريشة|الشاطئ|الطاولات)|yelken\s*bayrak/i,
  // 8. Flagship Workwear, Promo Pens/Lighters/Mugs, Automatic Stamps & NCR Invoice Books
  /تيشيرت|بولو|مريول\s*(?:مطاعم|كافيه|عمل)|tişört|polo\s*yaka/i,
  /أقلام\s*دعاية\s*بلاستيكية|ولاعات\s*ترويجية|كوب\s*سيراميك|مج\s*مطبوع|ختم\s*أوتوماتيكي|دفاتر\s*فواتير\s*مكربنة/i,
];

function computeCleanComparePrice(effectivePrice: number, markupRatio = 1.18): number {
  const raw = effectivePrice * markupRatio;
  let rounded: number;
  if (effectivePrice >= 2000) {
    rounded = Math.ceil(raw / 50) * 50;
  } else if (effectivePrice >= 500) {
    rounded = Math.ceil(raw / 10) * 10;
  } else if (effectivePrice >= 100) {
    rounded = Math.ceil(raw / 5) * 5;
  } else {
    rounded = Math.ceil(raw);
  }
  return rounded > effectivePrice ? rounded : Math.ceil(effectivePrice + 10);
}

/**
 * Single Source of Truth for whether a product is a Best-Selling Commercial Product
 * in the Turkish market (`المنتجات الأكثر مبيعاً في السوق التركي والتجاري`).
 *
 * Used identically by:
 * 1) `getProductDisplayOldPrice` (which products show an old strikethrough price + new price)
 * 2) `getProductRatingData` in `ratings.ts` (which products display curated product-specific reviews)
 */
export function isMarketBestsellerProduct(product: Product | null | undefined): boolean {
  if (!product) return false;

  const rawDevNotes = String(product.devNotes || '').trim();

  // Respect explicit opt-out written in Excel `ملاحظة البرمجة` (devNotes) or admin flag
  if (
    product.showDiscountPrice === false ||
    /بدون\s*سعر\s*قديم|سعر\s*موحد\s*فقط|إلغاء\s*السعر\s*القديم|الغاء\s*السعر\s*القديم/.test(rawDevNotes)
  ) {
    // Allow explicit override if admin specifically wrote "تفعيل السعر القديم" without "بدون"
    if (!/تفعيل\s*السعر\s*القديم/.test(rawDevNotes) || /بدون\s*سعر\s*قديم|سعر\s*موحد\s*فقط/.test(rawDevNotes)) {
      if (product.showDiscountPrice === false) return false;
      // Only opt out via devNotes if it doesn't match inherent bestseller or if admin manually typed "بدون سعر قديم"
      if (/بدون\s*سعر\s*قديم|إلغاء\s*السعر\s*القديم|الغاء\s*السعر\s*القديم/.test(rawDevNotes)) {
        return false;
      }
    }
  }

  // Respect explicit opt-in written in Excel `ملاحظة البرمجة` (devNotes)
  if (/تفعيل\s*السعر\s*القديم|سعر\s*قديم\s*\+\s*تعليقات/.test(rawDevNotes)) {
    return true;
  }

  // Explicit stored oldPrice above base price
  const basePrice = Number(product.price || 0);
  if (
    typeof product.oldPrice === 'number' &&
    Number.isFinite(product.oldPrice) &&
    product.oldPrice > 0 &&
    (basePrice <= 0 || product.oldPrice > basePrice)
  ) {
    return true;
  }

  // Explicit opt-in from Smart Advisor or admin flags
  if (
    product.showDiscountPrice === true ||
    product.bestSeller ||
    product.isAdvantageous ||
    product.hasCoupon
  ) {
    return true;
  }

  // Check if product's existing marketingBadges indicate a bestseller / trending / commercial deal
  const badgeSegments = parseMarketingBadgeSegments(product.marketingBadges);
  for (const seg of badgeSegments) {
    const { tone } = classifyMarketingBadge(seg);
    if (tone === 'bestseller' || tone === 'trend' || tone === 'coupon' || tone === 'value') {
      return true;
    }
  }

  // Check if product name itself explicitly contains '(الأكثر طلباً)' or '(الأكثر مبيعاً)'
  const nameAndNote = `${product.nameAr || ''} ${product.nameTr || ''} ${product.note || ''}`;
  if (/الأكثر\s*(?:طلباً|مبيعاً|توزيعاً|انتشاراً)|شعبية\s*مطلوبة|çok\s*satan/i.test(nameAndNote)) {
    return true;
  }

  // Check if product matches flagship high-turnover Turkish commercial bestsellers
  if (TURKISH_COMMERCIAL_BESTSELLER_PATTERNS.some((rx) => rx.test(nameAndNote))) {
    return true;
  }

  return false;
}

/**
 * Single Source of Truth for whether a product displays a strikethrough "old price" (السعر القديم)
 * alongside its current selling price across storefront cards & product pages.
 */
export function getProductDisplayOldPrice(
  product: Product | null | undefined,
  effectivePrice: number
): number | null {
  if (!product || !Number.isFinite(effectivePrice) || effectivePrice <= 0) {
    return null;
  }

  if (!isMarketBestsellerProduct(product)) {
    return null;
  }

  if (
    typeof product.oldPrice === 'number' &&
    Number.isFinite(product.oldPrice) &&
    product.oldPrice > effectivePrice
  ) {
    return Math.round(product.oldPrice);
  }

  return computeCleanComparePrice(effectivePrice, 1.18);
}

