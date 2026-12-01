import { Lang, SiteHeroConfig } from '../types';

export type SeasonalPromoId =
  | 'ramadan_prep'
  | 'ramadan'
  | 'eid_fitr'
  | 'eid_adha'
  | 'back_to_school'
  | 'november_deals'
  | 'new_year'
  | 'winter'
  | 'spring'
  | 'summer'
  | 'autumn';

export interface SeasonalPromoCampaign {
  id: SeasonalPromoId;
  category: 'occasion' | 'season';
  icon: string;
  labelAr: string;
  labelTr: string;
  badgeAr: string;
  badgeTr: string;
  badgeEn: string;
  announcementAr: string;
  announcementTr: string;
  announcementEn: string;
  statusPillAr: string;
  statusPillTr: string;
  statusPillEn: string;
  linkTextAr: string;
  linkTextTr: string;
  linkTextEn: string;
  /** Optional target category ID to open when clicking the banner CTA (null = full shop) */
  targetCatId?: number | null;
}

export const SEASONAL_PROMO_CATALOG: Record<SeasonalPromoId, SeasonalPromoCampaign> = {
  ramadan_prep: {
    id: 'ramadan_prep',
    category: 'occasion',
    icon: 'fa-moon',
    labelAr: 'استعدادات رمضان',
    labelTr: 'Ramazan Hazırlıkları',
    badgeAr: 'استعدادات رمضان 🌙',
    badgeTr: 'RAMAZAN HAZIRLIĞI 🌙',
    badgeEn: 'RAMADAN PREP 🌙',
    announcementAr:
      'جهّز مطعمك أو متجرك لرمضان مبكراً: أسعار مصنع على علب التمور والحلويات، مفارش الطاولات، الأكياس، وبروشورات الإفطار!',
    announcementTr:
      'Ramazan hazırlıklarına erken başlayın: Tatlı kutuları, amerikan servis, karton çanta ve iftar menülerinde fabrika fiyatları!',
    announcementEn:
      'Get ready for Ramadan early: Factory prices on sweet boxes, restaurant placemats, shopping bags & Iftar flyers!',
    statusPillAr: 'تسليم سريع قبل الشهر الفضيل ⏳',
    statusPillTr: 'Ramazan Öncesi Hızlı Teslimat ⏳',
    statusPillEn: 'Fast Pre-Ramadan Delivery ⏳',
    linkTextAr: 'جهّز مطبوعاتك ➔',
    linkTextTr: 'Ürünleri İncele ➔',
    linkTextEn: 'Shop Ramadan Prep ➔',
  },
  ramadan: {
    id: 'ramadan',
    category: 'occasion',
    icon: 'fa-moon',
    labelAr: 'شهر رمضان المبارك',
    labelTr: 'Ramazan Kampanyası',
    badgeAr: 'رمضان كريم 🌙',
    badgeTr: 'HAYIRLI RAMAZANLAR 🌙',
    badgeEn: 'RAMADAN KAREEM 🌙',
    announcementAr:
      'عروض شهر رمضان المبارك للمطاعم والشركات: أسعار خاصة على مستلزمات المطاعم، علب الضيافة والحلويات، واللوحات المضيئة!',
    announcementTr:
      'Ramazan ayına özel kurumsal fırsatlar: Restoran ürünleri, ikram kutuları, ıslak mendil ve ışıklı tabelalarda özel fiyatlar!',
    announcementEn:
      'Ramadan special offers for restaurants & businesses: Direct factory pricing on hospitality packaging & illuminated signs!',
    statusPillAr: 'عروض الشهر الفضيل ✨',
    statusPillTr: 'Ramazan Boyunca Geçerli ✨',
    statusPillEn: 'All Month Long ✨',
    linkTextAr: 'تصفح عروض رمضان ➔',
    linkTextTr: 'Ramazan Fırsatları ➔',
    linkTextEn: 'Explore Offers ➔',
  },
  eid_fitr: {
    id: 'eid_fitr',
    category: 'occasion',
    icon: 'fa-star-and-crescent',
    labelAr: 'عيد الفطر المبارك',
    labelTr: 'Ramazan Bayramı',
    badgeAr: 'عيد فطر مبارك ✨',
    badgeTr: 'İYİ BAYRAMLAR ✨',
    badgeEn: 'EID MUBARAK ✨',
    announcementAr:
      'كل عام وأنتم بخير! عروض عيد الفطر على علب الحلويات والهدايا، أكياس الكرتون الفاخرة، وكروت التهنئة مع شحن لجميع الولايات!',
    announcementTr:
      'Bayramınız kutlu olsun! Hediye & tatlı kutuları, lüks karton çantalar ve kurumsal baskılarda bayram fırsatları!',
    announcementEn:
      'Eid Mubarak! Celebrate with special offers on gift & sweet boxes, luxury cardboard bags & nationwide delivery!',
    statusPillAr: 'عروض العيد السعيد 🎁',
    statusPillTr: 'Bayrama Özel Fırsat 🎁',
    statusPillEn: 'Eid Special Offer 🎁',
    linkTextAr: 'تصفح منتجات العيد ➔',
    linkTextTr: 'Bayram Ürünleri ➔',
    linkTextEn: 'Explore Eid Deals ➔',
  },
  eid_adha: {
    id: 'eid_adha',
    category: 'occasion',
    icon: 'fa-sparkles',
    labelAr: 'عيد الأضحى المبارك',
    labelTr: 'Kurban Bayramı',
    badgeAr: 'عيد أضحى مبارك ✨',
    badgeTr: 'KURBAN BAYRAMI ✨',
    badgeEn: 'EID AL-ADHA ✨',
    announcementAr:
      'أضحى مبارك! عروض خاصة لتجهيز المتاجر والمطاعم: أكياس مطبوعة، ستيكرات المنتجات، اللوحات الإعلانية، ومطبوعات الشركات!',
    announcementTr:
      'Kurban Bayramınız kutlu olsun! Mağaza poşetleri, ürün etiketleri, tabelalar ve kurumsal matbaada özel fiyatlar!',
    announcementEn:
      'Eid Al-Adha Mubarak! Special offers on printed store bags, product labels, storefront signs & corporate printing!',
    statusPillAr: 'عروض عيد الأضحى المبارك ✨',
    statusPillTr: 'Bayram Kampanyası ✨',
    statusPillEn: 'Eid Campaign ✨',
    linkTextAr: 'تصفح العروض ➔',
    linkTextTr: 'Fırsatları İncele ➔',
    linkTextEn: 'Explore Deals ➔',
  },
  back_to_school: {
    id: 'back_to_school',
    category: 'occasion',
    icon: 'fa-graduation-cap',
    labelAr: 'العودة للمدارس والجامعات',
    labelTr: 'Okula Dönüş Sezonu',
    badgeAr: 'العودة للمدارس 🎒',
    badgeTr: 'OKULA DÖNÜŞ 🎒',
    badgeEn: 'BACK TO SCHOOL 🎒',
    announcementAr:
      'عروض موسم المدارس والمعاهد والجامعات: أسعار خاصة على الدفاتر السبيرال، الفولدرات، الشهادات، واللوحات الإرشادية!',
    announcementTr:
      'Okul, kurs ve eğitim kurumlarına özel: Spiralli defter, sunum dosyası, sertifika ve yönlendirme tabelalarında fabrika fiyatları!',
    announcementEn:
      'Back to School deals for schools & academies: Special pricing on spiral notebooks, folders, certificates & signage!',
    statusPillAr: 'موسم التعليم والمعاهد 📚',
    statusPillTr: 'Eğitim Sezonu Fırsatı 📚',
    statusPillEn: 'Education Season 📚',
    linkTextAr: 'تصفح المطبوعات ➔',
    linkTextTr: 'Ürünleri İncele ➔',
    linkTextEn: 'Explore Products ➔',
  },
  november_deals: {
    id: 'november_deals',
    category: 'occasion',
    icon: 'fa-fire',
    labelAr: 'عروض نوفمبر الكبرى',
    labelTr: 'Efsane Kasım Fırsatları',
    badgeAr: 'عروض نوفمبر 🔥',
    badgeTr: 'KASIM FIRSATLARI 🔥',
    badgeEn: 'NOVEMBER DEALS 🔥',
    announcementAr:
      'أقوى عروض نوفمبر للشركات والمتاجر: أسعار مصنع استثنائية على كروت الفيزيت، البروشورات، الآرمات المضيئة، وأكياس الكرتون!',
    announcementTr:
      'Yılın en güçlü Kasım kampanyası: Kartvizit, broşür, ışıklı tabela ve karton çantalarda doğrudan fabrika fiyatları!',
    announcementEn:
      'Biggest November business deals: Direct factory prices on business cards, brochures, LED signage & store bags!',
    statusPillAr: 'أقوى عروض الموسم 🔥',
    statusPillTr: 'Yılın En İyi Fiyatları 🔥',
    statusPillEn: 'Best Deals of the Year 🔥',
    linkTextAr: 'اغتنم العروض ➔',
    linkTextTr: 'Fırsatları Yakala ➔',
    linkTextEn: 'Shop Deals ➔',
  },
  new_year: {
    id: 'new_year',
    category: 'occasion',
    icon: 'fa-gift',
    labelAr: 'عروض رأس السنة والأعياد',
    labelTr: 'Yeni Yıl Kampanyası',
    badgeAr: 'عروض العام الجديد 🎁',
    badgeTr: 'YENİ YIL FIRSATI 🎁',
    badgeEn: 'NEW YEAR DEALS 🎁',
    announcementAr:
      'استقبل العام الجديد بهوية احترافية: أسعار خاصة على التقاويم المكتبية، الدفاتر والأقلام الدعائية، الهدايا الترويجية وتجديد الواجهات!',
    announcementTr:
      'Yeni yıla güçlü kurumsal kimlikle girin: Masa takvimleri, promosyon defter & kalemler, kurumsal hediyeler ve tabela yenilemede özel fiyatlar!',
    announcementEn:
      'Start the New Year with a fresh brand identity: Special offers on desk calendars, promotional gifts, notebooks & storefront signs!',
    statusPillAr: 'تجهيزات العام الجديد ✨',
    statusPillTr: 'Yeni Yıl Hazırlıkları ✨',
    statusPillEn: 'New Year Specials ✨',
    linkTextAr: 'تصفح هدايا العام الجديد ➔',
    linkTextTr: 'Yeni Yıl Ürünleri ➔',
    linkTextEn: 'Shop New Year ➔',
  },
  winter: {
    id: 'winter',
    category: 'season',
    icon: 'fa-snowflake',
    labelAr: 'موسم الشتاء',
    labelTr: 'Kış Sezonu',
    badgeAr: 'عروض الشتاء ❄️',
    badgeTr: 'KIŞ FIRSATLARI ❄️',
    badgeEn: 'WINTER OFFERS ❄️',
    announcementAr:
      'عروض موسم الشتاء للمشاريع والكافيهات: أسعار مصنع على الأكواب الورقية، علب التغليف، مطبوعات الشركات، والآرمات المقاومة للأمطار!',
    announcementTr:
      'Kış sezonuna özel fabrika fiyatları: Karton bardak, ambalaj kutuları, kurumsal matbaa ve dış mekan dayanıklı tabelalar!',
    announcementEn:
      'Winter season offers for cafes & companies: Factory prices on paper cups, packaging boxes, corporate print & weatherproof signs!',
    statusPillAr: 'شحن سريع لجميع الولايات 🚚',
    statusPillTr: 'Tüm Türkiye’ye Hızlı Kargo 🚚',
    statusPillEn: 'Fast Nationwide Shipping 🚚',
    linkTextAr: 'تصفح المنتجات ➔',
    linkTextTr: 'Ürünleri Keşfet ➔',
    linkTextEn: 'Explore Products ➔',
  },
  spring: {
    id: 'spring',
    category: 'season',
    icon: 'fa-seedling',
    labelAr: 'موسم الربيع والافتتاحات',
    labelTr: 'Bahar & Açılış Sezonu',
    badgeAr: 'عروض الربيع 🌸',
    badgeTr: 'BAHAR FIRSATLARI 🌸',
    badgeEn: 'SPRING OFFERS 🌸',
    announcementAr:
      'موسم الربيع وافتتاح المشاريع الجديدة: أسعار خاصة على الآرمات والحروف البارزة، أعلام الريشة، كروت الفيزيت، وبروشورات الافتتاح!',
    announcementTr:
      'Bahar ve yeni açılış sezonuna özel: Işıklı kutu harf tabela, yelken bayrak, kartvizit ve açılış broşürlerinde fabrika fiyatları!',
    announcementEn:
      'Spring & grand opening season: Special direct prices on 3D illuminated signs, feather flags, business cards & opening flyers!',
    statusPillAr: 'باقات افتتاح المشاريع ✨',
    statusPillTr: 'Açılış Paketleri Hazır ✨',
    statusPillEn: 'Grand Opening Packs ✨',
    linkTextAr: 'تصفح المنتجات ➔',
    linkTextTr: 'Ürünleri Keşfet ➔',
    linkTextEn: 'Explore Products ➔',
  },
  summer: {
    id: 'summer',
    category: 'season',
    icon: 'fa-sun',
    labelAr: 'موسم الصيف والفعاليات',
    labelTr: 'Yaz Sezonu',
    badgeAr: 'عروض الصيف ☀️',
    badgeTr: 'YAZ FIRSATLARI ☀️',
    badgeEn: 'SUMMER OFFERS ☀️',
    announcementAr:
      'عروض موسم الصيف للمطاعم والكافيهات والفعاليات: أسعار مصنع على أعلام الشاطئ والريشة، مستلزمات المطاعم، والمنشورات الدعائية!',
    announcementTr:
      'Yaz sezonuna özel: Plaj & yelken bayraklar, restoran & kafe ürünleri ve tanıtım broşürlerinde doğrudan fabrika fiyatları!',
    announcementEn:
      'Summer season offers for restaurants, cafes & events: Factory pricing on beach flags, hospitality supplies & promo flyers!',
    statusPillAr: 'شحن سريع لجميع الولايات 🚚',
    statusPillTr: 'Tüm Türkiye’ye Hızlı Kargo 🚚',
    statusPillEn: 'Fast Nationwide Shipping 🚚',
    linkTextAr: 'تصفح المنتجات ➔',
    linkTextTr: 'Ürünleri Keşfet ➔',
    linkTextEn: 'Explore Products ➔',
  },
  autumn: {
    id: 'autumn',
    category: 'season',
    icon: 'fa-leaf',
    labelAr: 'موسم الخريف والأعمال',
    labelTr: 'Sonbahar & İş Sezonu',
    badgeAr: 'عروض الخريف 🍂',
    badgeTr: 'SONBAHAR FIRSATLARI 🍂',
    badgeEn: 'AUTUMN OFFERS 🍂',
    announcementAr:
      'انطلاقة موسم الأعمال الجديد: أسعار مصنع على مطبوعات الشركات، الفولدرات، دفاتر الملاحظات، الأختام، ولوحات المكاتب الداخلية!',
    announcementTr:
      'Yeni iş sezonuna güçlü başlangıç: Kurumsal matbaa, sunum dosyası, bloknot, kaşe ve iç mekan ofis tabelalarında özel fiyatlar!',
    announcementEn:
      'New business season deals: Factory prices on corporate stationery, presentation folders, notebooks, stamps & office signage!',
    statusPillAr: 'أسعار المصنع للشركات 💼',
    statusPillTr: 'Kurumsal Fabrika Fiyatları 💼',
    statusPillEn: 'Direct Corporate Pricing 💼',
    linkTextAr: 'تصفح المنتجات ➔',
    linkTextTr: 'Ürünleri Keşfet ➔',
    linkTextEn: 'Explore Products ➔',
  },
};

export const SEASONAL_PROMO_LIST: SeasonalPromoCampaign[] = Object.values(SEASONAL_PROMO_CATALOG);

/**
 * Safely computes current Hijri (Islamic) month (1..12) and day (1..30) using browser Intl calendar API.
 * Returns null if the runtime doesn't support the Islamic calendar.
 */
function getHijriMonthDay(date: Date): { month: number; day: number } | null {
  const calendars = ['islamic-umalqura', 'islamic-civil', 'islamic'];
  for (const cal of calendars) {
    try {
      const fmt = new Intl.DateTimeFormat(`en-u-ca-${cal}`, {
        month: 'numeric',
        day: 'numeric',
      });
      const parts = fmt.formatToParts(date);
      const mStr = parts.find((p) => p.type === 'month')?.value;
      const dStr = parts.find((p) => p.type === 'day')?.value;
      const month = Number(mStr);
      const day = Number(dStr);
      if (Number.isFinite(month) && month >= 1 && month <= 12 && Number.isFinite(day) && day >= 1 && day <= 31) {
        return { month, day };
      }
    } catch {
      // try next calendar variant
    }
  }
  return null;
}

/**
 * Automatically detects the active seasonal / occasion campaign for any given date.
 * Priority: Islamic occasions (Ramadan, Eid al-Fitr, Eid al-Adha) -> Fixed calendar events
 * (New Year, November Deals, Back to School) -> 4 Meteorological Seasons (Winter, Spring, Summer, Autumn).
 */
export function detectCurrentSeasonalPromoId(date: Date = new Date()): SeasonalPromoId {
  // 1. Hijri / Islamic Occasions (auto-calculated every year)
  const hijri = getHijriMonthDay(date);
  if (hijri) {
    // Ramadan Prep: Shaban (month 8), days 18..30
    if (hijri.month === 8 && hijri.day >= 18) {
      return 'ramadan_prep';
    }
    // Ramadan: month 9, days 1..25
    if (hijri.month === 9 && hijri.day <= 25) {
      return 'ramadan';
    }
    // Eid al-Fitr: Ramadan 26..30 or Shawwal (month 10) days 1..5
    if ((hijri.month === 9 && hijri.day >= 26) || (hijri.month === 10 && hijri.day <= 5)) {
      return 'eid_fitr';
    }
    // Eid al-Adha: Dhu al-Hijjah (month 12), days 1..14
    if (hijri.month === 12 && hijri.day <= 14) {
      return 'eid_adha';
    }
  }

  // 2. Fixed Gregorian Commercial Occasions
  const month = date.getMonth() + 1; // 1..12
  const day = date.getDate(); // 1..31

  // New Year & Holidays: Dec 10 .. Jan 7
  if ((month === 12 && day >= 10) || (month === 1 && day <= 7)) {
    return 'new_year';
  }
  // November Mega Deals (White/Black Friday): Nov 15 .. Nov 30
  if (month === 11 && day >= 15) {
    return 'november_deals';
  }
  // Back to School: Aug 25 .. Sep 20
  if ((month === 8 && day >= 25) || (month === 9 && day <= 20)) {
    return 'back_to_school';
  }

  // 3. Four Meteorological Seasons
  if (month === 12 || month === 1 || month === 2) return 'winter';
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  return 'autumn';
}

export function getActiveSeasonalPromo(
  forcedSeasonId?: SeasonalPromoId | 'auto' | string | null,
  date: Date = new Date()
): SeasonalPromoCampaign {
  if (
    forcedSeasonId &&
    forcedSeasonId !== 'auto' &&
    forcedSeasonId !== 'manual' &&
    forcedSeasonId in SEASONAL_PROMO_CATALOG
  ) {
    return SEASONAL_PROMO_CATALOG[forcedSeasonId as SeasonalPromoId];
  }
  const autoId = detectCurrentSeasonalPromoId(date);
  return SEASONAL_PROMO_CATALOG[autoId];
}

/**
 * Checks if a saved CMS top announcement string is one of the old static summer defaults
 * so existing Firestore configs seamlessly upgrade to the live seasonal auto-engine.
 */
export function isLegacyDefaultTopAnnouncement(text?: string | null): boolean {
  const t = (text || '').trim();
  if (!t) return true;
  return (
    t.includes('عروض الصيف الأكثر طلباً') ||
    t.includes('Kurumsal Baskılarda Özel Fiyatlar ve Alaa Logistics') ||
    t === 'عرض خاص 🔥' ||
    t === 'ÖZEL FIRSAT 🔥'
  );
}

export interface ResolvedTopBarContent {
  mode: 'auto' | 'forced' | 'manual';
  seasonId: SeasonalPromoId;
  icon: string;
  badge: string;
  announcement: string;
  statusPill: string;
  linkText: string;
}

/**
 * Resolves the exact localized content for the top orange announcement strip,
 * honoring CMS manual overrides only when the admin explicitly switches to manual mode
 * or enters a custom non-legacy message with seasonalAutoMode disabled.
 */
export function resolveTopAnnouncementBar(
  hero: SiteHeroConfig | undefined,
  lang: Lang,
  now: Date = new Date()
): ResolvedTopBarContent {
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const pick = (ar: string, tr: string, en: string) => (isAr ? ar : isEn ? en : tr);

  const modeSetting = hero?.seasonalMode; // 'auto' | 'manual' | SeasonalPromoId
  const autoEnabled = hero?.seasonalAutoMode !== false;

  // Explicit manual mode with a custom announcement text
  const hasCustomManualText = Boolean(
    hero?.topAnnouncementAr && !isLegacyDefaultTopAnnouncement(hero.topAnnouncementAr)
  );
  const isExplicitManual = modeSetting === 'manual' || (!autoEnabled && hasCustomManualText);

  if (isExplicitManual && hasCustomManualText) {
    const fallbackSeason = getActiveSeasonalPromo('auto', now);
    const badge = isAr
      ? hero?.topBadgeAr && !isLegacyDefaultTopAnnouncement(hero.topBadgeAr)
        ? hero.topBadgeAr
        : fallbackSeason.badgeAr
      : isEn
      ? fallbackSeason.badgeEn
      : hero?.topBadgeTr && !isLegacyDefaultTopAnnouncement(hero.topBadgeTr)
      ? hero.topBadgeTr
      : fallbackSeason.badgeTr;

    const announcement = isAr
      ? hero?.topAnnouncementAr || fallbackSeason.announcementAr
      : isEn
      ? fallbackSeason.announcementEn
      : hero?.topAnnouncementTr || hero?.topAnnouncementAr || fallbackSeason.announcementTr;

    const linkText = isAr
      ? hero?.topLinkTextAr || fallbackSeason.linkTextAr
      : isEn
      ? fallbackSeason.linkTextEn
      : hero?.topLinkTextTr || fallbackSeason.linkTextTr;

    return {
      mode: 'manual',
      seasonId: fallbackSeason.id,
      icon: 'fa-bullhorn',
      badge,
      announcement,
      statusPill: pick(fallbackSeason.statusPillAr, fallbackSeason.statusPillTr, fallbackSeason.statusPillEn),
      linkText,
    };
  }

  // Automatic or Forced specific season/occasion
  const forcedId =
    modeSetting && modeSetting !== 'auto' && modeSetting !== 'manual' ? modeSetting : 'auto';
  const campaign = getActiveSeasonalPromo(forcedId, now);

  return {
    mode: forcedId === 'auto' ? 'auto' : 'forced',
    seasonId: campaign.id,
    icon: campaign.icon,
    badge: pick(campaign.badgeAr, campaign.badgeTr, campaign.badgeEn),
    announcement: pick(campaign.announcementAr, campaign.announcementTr, campaign.announcementEn),
    statusPill: pick(campaign.statusPillAr, campaign.statusPillTr, campaign.statusPillEn),
    linkText: pick(campaign.linkTextAr, campaign.linkTextTr, campaign.linkTextEn),
  };
}
