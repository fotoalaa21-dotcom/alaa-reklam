import { Lang, Product } from '../types';
import { CATEGORIES, OFFICIAL_UMBRELLAS, PRODUCTS_DB } from '../constants';
import {
  PRODUCT_EXACT_PHOTOS_BY_ID,
  PRODUCT_ALAA_HOUSE_PHOTOS_BY_ID,
} from './productImageHelper';
import { getProductUrl } from './urlRoutes';
import { buildProductStudioAssetIdentity } from './cloudinary';

export interface ProjectImageResolvedMeta {
  /** Clean public path if inside public/ (e.g. /assets/catalog/print/prod_kart_mat_lak.jpg) */
  publicPath: string | null;
  /** Direct openable URL for the image itself (Cloudinary CDN if synced, else publicUrl, else authenticated file route) */
  imageDirectUrl: string;
  /** Local site asset URL (e.g. /assets/catalog/...) */
  localAssetUrl: string;
  /** Exact product ID / SKU if this image belongs to a product */
  productId: string | null;
  /** Product Arabic name */
  productNameAr: string | null;
  /** Product Turkish name */
  productNameTr: string | null;
  /** Direct clickable URL to the product page on the website (e.g. /ar/product/...) */
  productUrl: string | null;
  /** Role of the image inside the product or site (e.g. Slide 1, Slide 2 ALAA, Variant, Hero, About, Archive) */
  roleBadgeAr: string;
  roleBadgeTr: string;
  /** Human-readable description of where this image lives on the website */
  whereUsedAr: string;
  whereUsedTr: string;
  /** Direct clickable URL to the website section/page where this image is displayed */
  whereUsedUrl: string | null;
  /** Detailed, photo-specific AI generation prompt tailored to the visual content of this exact image */
  visualPromptAr: string;
  /** Official Umbrella numeric ID (1..8) if product/category belongs to an official umbrella */
  umbrellaId: number | null;
  /** Normalized group key ('u1'..'u8', 'portfolio', 'brand', 'site', 'archive') */
  umbrellaGroupKey: string;
  /** Deterministic sort order matching Official Umbrellas 1..8 then Portfolio/Brand/Site/Archive */
  umbrellaOrder: number;
  /** Official Umbrella name (Arabic) */
  umbrellaNameAr: string;
  /** Official Umbrella name (Turkish) */
  umbrellaNameTr: string;
  /** Subcategory name if resolved */
  categoryNameAr: string | null;
  categoryNameTr: string | null;
  /** Sort order within umbrella by category */
  catOrder: number;
}

export interface BrandStudioAssetSeed {
  id: string;
  productId?: string;
  titleAr: string;
  titleTr: string;
  subtitleAr: string;
  subtitleTr: string;
  usageAr: string;
  usageTr: string;
  imageUrl: string;
}

/**
 * Normalizes an image path by stripping `?v=...` query strings and leading `public/` prefix
 * so `/assets/catalog/print/prod_kart_mat_lak.jpg?v=v5` matches `public/assets/catalog/print/prod_kart_mat_lak.jpg`.
 */
export function normalizeAssetKey(rawPath: string): string {
  const noQuery = String(rawPath || '').split('?')[0].trim().replace(/\\/g, '/');
  if (noQuery.startsWith('public/')) {
    return '/' + noQuery.slice('public/'.length);
  }
  if (noQuery.startsWith('/')) {
    return noQuery;
  }
  return '/' + noQuery;
}

/**
 * Strips trailing timestamp suffixes like `_1796459961730` or `_sq_1796459961730` from `src/assets/images/*`
 * filenames so archive/source drafts also map back to their product & visual prompt.
 */
function extractCleanStem(filename: string): string {
  return filename
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/_(v\d+|royal|sq)(?=_\d|$)/g, '')
    .replace(/_\d{10,15}$/, '');
}

// Explicit variant & special product image mappings (for variant-specific photos in productImageHelper.ts)
const VARIANT_IMAGE_TO_PRODUCT_MAP: Record<
  string,
  {
    productId: string;
    roleAr: string;
    roleTr: string;
    whereAr: string;
    whereTr: string;
    visualSpecAr: string;
    visualSpecEn: string;
  }
> = {
  '/assets/catalog/display/disp_masa_flag.jpg': {
    productId: 'MASA-SERIES',
    roleAr: 'صورة المنتج والخيار (علم طاولة مفرد)',
    roleTr: 'Tekli Masa Bayrağı Görseli',
    whereAr: 'صفحة منتج أعلام الطاولات (خيار: طقم علم طاولة مفرد 15×22.5 سم)',
    whereTr: 'Masa Bayrağı Ürün Sayfası (Tekli Takım)',
    visualSpecAr:
      'علم طاولة مكتبي رسمي مفرد (15×22.5 سم) من الساتان المزدوج اللامع مطبوع بهوية بنفسجية ملكية (#2A0E4A) وبرتقالي طباعي (#F55628)، مثبت على سارية وقاعدة كروم فضية مصقولة فوق مكتب خشبي فاخر.',
    visualSpecEn:
      'Single executive desk flag (15x22.5cm) double-layer glossy satin in deep royal purple (#2A0E4A) and print orange (#F55628) on a polished chrome base and pole, studio macro product shot on an executive wooden desk.',
  },
  '/assets/catalog/display/disp_masa_flag_2.jpg': {
    productId: 'MASA-SERIES',
    roleAr: 'صورة خيار المنتج (علم طاولة ثنائي)',
    roleTr: 'İkili Masa Bayrağı Seçeneği',
    whereAr: 'صفحة منتج أعلام الطاولات (خيار: طقم علم طاولة ثنائي - ساريتان)',
    whereTr: 'Masa Bayrağı Ürün Sayfası (İkili Takım)',
    visualSpecAr:
      'طقم علم طاولة مكتبي ثنائي (ساريتان على قاعدة كروم واحدة) مع رايتين ساتان 15×22.5 سم بألوان البنفسجي الملكي والبرتقالي الطباعي، إضاءة استوديو احترافية على طاولة اجتماعات.',
    visualSpecEn:
      'Twin 2-pole executive desk flag set on a single polished chrome base, two 15x22.5cm glossy satin flags in royal purple and vibrant orange on a conference desk, crisp commercial studio lighting.',
  },
  '/assets/catalog/display/disp_masa_flag_3.jpg': {
    productId: 'MASA-SERIES',
    roleAr: 'صورة خيار المنتج (علم طاولة ثلاثي)',
    roleTr: 'Üçlü Masa Bayrağı Seçeneği',
    whereAr: 'صفحة منتج أعلام الطاولات (خيار: طقم علم طاولة ثلاثي - 3 سواري)',
    whereTr: 'Masa Bayrağı Ürün Sayfası (Üçlü Takım)',
    visualSpecAr:
      'طقم علم طاولة مكتبي ثلاثي (3 سواري كروم متفرعة من قاعدة معدنية ثقيلة) مع 3 رايات ساتان مزدوجة 15×22.5 سم بهوية بنفسجية ملكية وبرتقالية، تصوير منتجات تجاري واضح.',
    visualSpecEn:
      'Triple 3-pole desktop flag stand in mirror-polished chrome holding three 15x22.5cm double-sided satin flags in royal purple and print orange, studio commercial product photography.',
  },
  '/assets/catalog/display/disp_masa_flag_4.jpg': {
    productId: 'MASA-SERIES',
    roleAr: 'صورة خيار المنتج (علم طاولة رباعي)',
    roleTr: 'Dörtlü Masa Bayrağı Seçeneği',
    whereAr: 'صفحة منتج أعلام الطاولات (خيار: طقم علم طاولة رباعي - 4 سواري)',
    whereTr: 'Masa Bayrağı Ürün Sayfası (Dörtlü Takım)',
    visualSpecAr:
      'طقم علم طاولة مكتبي رباعي (4 سواري كروم على قاعدة دائرية مصقولة) مع 4 أعلام ساتان مزدوجة 15×22.5 سم، عرض واضح لجميع الرايات الأربع على طاولة اجتماعات رسمية.',
    visualSpecEn:
      'Quad 4-pole chrome desktop flag stand with four 15x22.5cm glossy satin flags in royal purple and orange arranged symmetrically on an executive table, studio lighting.',
  },
  '/assets/catalog/display/disp_masa_flag_cloth.jpg': {
    productId: 'MASA-SERIES',
    roleAr: 'صورة خيار المنتج (قماش علم طاولة فقط بدون قاعدة)',
    roleTr: 'Sadece Masa Bayrağı Kumaşı (Direksiz)',
    whereAr: 'صفحة منتج أعلام الطاولات (خيار: غيار قماش علم طاولة فقط)',
    whereTr: 'Masa Bayrağı Ürün Sayfası (Yedek Kumaş Seçeneği)',
    visualSpecAr:
      'قماش علم طاولة ساتان مزدوج (15×22.5 سم) مفروش ومصطف بعناية بدون سارية أو قاعدة معدنية، يظهر دقة الطباعة الرقمية والحواف الحرارية ومجرى الحبل العلوي.',
    visualSpecEn:
      'Replacement double-layer satin desk flag cloth only (15x22.5cm) with white cord sleeve, neatly laid flat on a studio surface with NO metal pole or base, macro fabric texture.',
  },
  '/assets/catalog/display/disp_makam_flag.jpg': {
    productId: 'MAKAM-SERIES',
    roleAr: 'صورة المنتج والخيار (علم مقام رسمي بطقم ذهبي)',
    roleTr: 'Makam Bayrağı (Altın/Pirinç Takım)',
    whereAr: 'صفحة منتج أعلام المقام الرسمية (خيار: طقم علم مقام بسارية وقاعدة ذهبية)',
    whereTr: 'Makam Bayrağı Ürün Sayfası (Altın Direkli Tam Takım)',
    visualSpecAr:
      'طقم علم مقام رسمي فاخر (100×150 سم) من الساتان الثقيل المبطن بشراشيب ذهبية، مثبت على سارية وقاعدة نحاسية مطلية بالذهب مع قمة هلال ونجمة داخل مكتب مدير تنفيذي.',
    visualSpecEn:
      'Official executive office flag set (100x150cm) heavy double satin with gold fringe mounted on a 245cm gold-plated brass pole and base in a luxury executive office.',
  },
  '/assets/catalog/display/disp_makam_krom_takim.jpg': {
    productId: 'MAKAM-SERIES',
    roleAr: 'صورة خيار المنتج (طقم علم مقام كروم فضي)',
    roleTr: 'Makam Bayrağı (Krom Takım)',
    whereAr: 'صفحة منتج أعلام المقام الرسمية (خيار: طقم علم مقام بسارية وقاعدة كروم فضية)',
    whereTr: 'Makam Bayrağı Ürün Sayfası (Krom Direkli Tam Takım)',
    visualSpecAr:
      'طقم علم مقام رسمي (100×150 سم) من الساتان الفاخر، مثبت على سارية وقاعدة كروم فضية لامعة بارتفاع 245 سم داخل قاعة اجتماعات رسمية.',
    visualSpecEn:
      'Executive office flag full set (100x150cm) satin flag mounted on a mirror-polished silver chrome floor pole and heavy chrome base in a corporate boardroom.',
  },
  '/assets/catalog/display/disp_makam_krom_direk.jpg': {
    productId: 'MAKAM-SERIES',
    roleAr: 'صورة خيار المنتج (سارية وقاعدة مقام كروم فقط بدون قماش)',
    roleTr: 'Sadece Krom Makam Direği (Bayraksız)',
    whereAr: 'صفحة منتج أعلام المقام الرسمية (خيار: سارية وقاعدة كروم فضي فقط)',
    whereTr: 'Makam Bayrağı Ürün Sayfası (Sadece Krom Direk)',
    visualSpecAr:
      'سارية وقاعدة علم مقام أرضية من الكروم الفضي المصقول بارتفاع 245 سم مع الرأس العلوي، معروضة بمفردها في الاستوديو بدون أي قماش علم.',
    visualSpecEn:
      'Standalone silver chrome executive flagpole and heavy round base (245cm height) with finial, photographed alone in a clean studio with NO flag fabric attached.',
  },
  '/assets/catalog/display/disp_makam_gold_direk.jpg': {
    productId: 'MAKAM-SERIES',
    roleAr: 'صورة خيار المنتج (سارية وقاعدة مقام ذهبية فقط بدون قماش)',
    roleTr: 'Sadece Altın/Pirinç Makam Direği (Bayraksız)',
    whereAr: 'صفحة منتج أعلام المقام الرسمية (خيار: سارية وقاعدة ذهبية فقط)',
    whereTr: 'Makam Bayrağı Ürün Sayfası (Sadece Altın Direk)',
    visualSpecAr:
      'سارية وقاعدة علم مقام أرضية مطلية بالذهب الأصفر اللامع (نحاس/بيرينج) بارتفاع 245 سم معروضة بمفردها بوضوح بدون قماش علم.',
    visualSpecEn:
      'Standalone gold-plated brass executive flagpole and heavy circular base (245cm) with ornamental finial, studio product shot with NO flag cloth.',
  },
  '/assets/catalog/display/disp_makam_kumas.jpg': {
    productId: 'MAKAM-SERIES',
    roleAr: 'صورة خيار المنتج (قماش علم مقام فقط بدون سارية)',
    roleTr: 'Sadece Makam Bayrağı Kumaşı (Direksiz)',
    whereAr: 'صفحة منتج أعلام المقام الرسمية (خيار: قماش علم مقام 100×150 سم فقط)',
    whereTr: 'Makam Bayrağı Ürün Sayfası (Yedek Kumaş Seçeneği)',
    visualSpecAr:
      'قماش علم مقام رسمي (100×150 سم) ساتان مزدوج سميك محاط بشراشيب ذهبية فاخرة، معروض مطوياً ومفروداً جزئياً على طاولة استوديو بدون سارية معدنية.',
    visualSpecEn:
      'Replacement executive office flag fabric only (100x150cm) thick double satin bordered with gold braided fringe, displayed neatly on a studio table with NO pole.',
  },
  '/assets/catalog/display/disp_yelken_flag.jpg': {
    productId: 'YELKEN-SERIES',
    roleAr: 'صورة المنتج والخيار (طقم علم ريشة كامل مع القاعدة)',
    roleTr: 'Yelken (Olta) Bayrak Tam Takım',
    whereAr: 'صفحة منتج أعلام الريشة والشاطئ (خيار: طقم علم ريشة كامل مع السارية وقاعدة المياه)',
    whereTr: 'Yelken Bayrak Ürün Sayfası (Tam Takım)',
    visualSpecAr:
      'طقم علم ريشة إعلاني خارجي (75×300 سم) من قماش الراشيل المقاوم للرياح بتصميم بنفسجي ملكي وبرتقالي، منصوب بالكامل مع سارية الألمنيوم المقوسة وقاعدة المياه البلاستيكية.',
    visualSpecEn:
      'Full feather beach flag set (75x300cm) wind-resistant raschel fabric in royal purple and orange mounted on a curved pole and heavy water-filled plastic base.',
  },
  '/assets/catalog/display/disp_yelken_kumas.jpg': {
    productId: 'YELKEN-SERIES',
    roleAr: 'صورة خيار المنتج (غيار قماش علم ريشة فقط بدون سارية)',
    roleTr: 'Sadece Yelken Bayrak Kumaşı (Direksiz)',
    whereAr: 'صفحة منتج أعلام الريشة والشاطئ (خيار: قماش علم ريشة فقط بدون عصا وقاعدة)',
    whereTr: 'Yelken Bayrak Ürün Sayfası (Yedek Kumaş)',
    visualSpecAr:
      'قماش علم ريشة غيار (75×300 سم) من قماش الراشيل المخترق للهواء مع جيب السارية الجانبي المقوى وحلقات التثبيت، مفروش في الاستوديو بدون سارية أو قاعدة.',
    visualSpecEn:
      'Replacement feather flag fabric only (75x300cm) knitted raschel polyester with reinforced pole sleeve and metal grommet, folded cleanly in studio with NO pole or base.',
  },
  '/assets/catalog/display/disp_rollup_mekanizma.jpg': {
    productId: 'ROLLUP-SERIES',
    roleAr: 'صورة خيار المنتج (ماكينة رول أب ألمنيوم فارغة بدون طباعة)',
    roleTr: 'Sadece Roll-Up Mekanizması (Baskısız)',
    whereAr: 'صفحة منتج ستاندات الرول أب (خيار: هيكل/ماكينة رول أب ألمنيوم فقط بدون بنر)',
    whereTr: 'Roll-Up Banner Ürün Sayfası (Baskısız Mekanizma)',
    visualSpecAr:
      'قاعدة وماكينة ستاند رول أب ألمنيوم فضية فارغة بدون بنر مطبوع، مع العصا الخلفية القابلة للطي وحقيبة القماش السوداء المبطنة.',
    visualSpecEn:
      'Empty aluminum Roll-Up banner mechanism hardware only (base cassette, 3-piece bungee pole, top clamp bar, and black padded carry bag) with NO printed banner.',
  },
  '/assets/catalog/display/disp_xbanner_mekanizma.jpg': {
    productId: 'XBANNER-SERIES',
    roleAr: 'صورة خيار المنتج (هيكل ستاند X-Banner فارغ بدون طباعة)',
    roleTr: 'Sadece X-Banner Mekanizması (Baskısız)',
    whereAr: 'صفحة منتج ستاندات X-Banner (خيار: هيكل عنكبوتي فارغ فقط بدون بنر)',
    whereTr: 'X-Banner Ürün Sayfası (Baskısız Mekanizma)',
    visualSpecAr:
      'هيكل ستاند X-Banner الفارغ المكون من أذرع الألياف المرنة السوداء المتقاطعة على شكل حرف X وخطافات الزوايا الأربع بدون أي بنر مطبوع.',
    visualSpecEn:
      'Standalone X-Banner frame mechanism only (black fiberglass/steel X-crossed arms with 4 corner hooks and tripod leg) in studio with NO printed banner.',
  },
  '/assets/catalog/display/disp_promo_counter.jpg': {
    productId: 'TANITIM-STAND-SERIES',
    roleAr: 'صورة المنتج والخيار (طاولة ترويج بيضاوية فاصوليا)',
    roleTr: 'Oval (Fasulye) Tanıtım Standı',
    whereAr: 'صفحة منتج طاولات الترويج والتذوق (خيار: ستاند ترويج بيضاوي مع لافتة علوية)',
    whereTr: 'Tanıtım Standı Ürün Sayfası (Oval Fasulye Stand)',
    visualSpecAr:
      'طاولة ترويج وتذوق بيضاوية الشكل (فاصوليا) من البلاستيك المقوى الأبيض مع طباعة فينيل أمامية ولوحة عنوان علوية (Header) مرفوعة على عمودين، بتصميم بنفسجي ملكي وبرتقالي.',
    visualSpecEn:
      'Oval bean-shaped promotional counter stand with printed front vinyl wrap and elevated top header board on two poles, royal purple and orange branding.',
  },
  '/assets/catalog/display/disp_promo_kare.jpg': {
    productId: 'TANITIM-STAND-SERIES',
    roleAr: 'صورة خيار المنتج (طاولة ترويج مستطيلة/مربعة)',
    roleTr: 'Kare / Dikdörtgen Tanıtım Standı',
    whereAr: 'صفحة منتج طاولات الترويج والتذوق (خيار: ستاند ترويج مربع/مستطيل)',
    whereTr: 'Tanıtım Standı Ürün Sayfası (Kare Stand)',
    visualSpecAr:
      'طاولة ترويج ومعارض مستطيلة/مربعة الزوايا بواجهة أمامية وجانبية مسطحة مطبوعة بالكامل مع لوحة رأسية علوية ورف داخلي.',
    visualSpecEn:
      'Square/rectangular promotional exhibition counter desk with flat printed front and side panels and top header sign on poles, studio commercial shot.',
  },
  '/assets/catalog/display/disp_duba_tiktak.jpg': {
    productId: 'DUBA-SERIES',
    roleAr: 'صورة المنتج والخيار (دبّة رصيف بلاستيكية بقاعدة مياه)',
    roleTr: 'Su Hazneli Plastik Kaldırım Dubası',
    whereAr: 'صفحة منتج دبات الرصيف الإعلانية (خيار: دبة رصيف بلاستيكية تعبأ بالماء)',
    whereTr: 'Kaldırım Dubası Ürün Sayfası (Plastik Su Hazneli)',
    visualSpecAr:
      'دبة رصيف إعلانية بلاستيكية متينة بقاعدة سوداء ثقيلة تعبأ بالماء أو الرمل ولوحة عرض مزدوجة الوجهين مطبوعة بفينيل مقاوم للشمس والمطر.',
    visualSpecEn:
      'Outdoor sidewalk advertising sign (plastic pavement duba) with a heavy black water-filled base and double-sided printed sign board on a clean sidewalk.',
  },
  '/assets/catalog/display/disp_duba_kompozit.jpg': {
    productId: 'DUBA-SERIES',
    roleAr: 'صورة خيار المنتج (دبّة رصيف ألكوبوند كومبوزيت قص CNC)',
    roleTr: 'Kompozit CNC Özel Kesim Kaldırım Dubası',
    whereAr: 'صفحة منتج دبات الرصيف الإعلانية (خيار: دبة ألكوبوند كومبوزيت فاخرة مقصوصة CNC)',
    whereTr: 'Kaldırım Dubası Ürün Sayfası (Kompozit CNC)',
    visualSpecAr:
      'دبة رصيف إعلانية فاخرة مصنوعة من ألواح الألكوبوند (الألمنيوم كومبوزيت) المقصوصة والمنحوتة على ماكينة روتر CNC مع قاعدة معدنية متينة وطباعة UV بارزة.',
    visualSpecEn:
      'Luxury CNC-routed aluminum composite (Alucobond) sidewalk totem sign stand with UV printed corporate branding and heavy steel base.',
  },
  '/assets/catalog/display/disp_sisme_kemer.jpg': {
    productId: 'SISME-BALON-SERIES',
    roleAr: 'صورة خيار المنتج (بوابة قوس هوائية عملاقة للمهرجانات)',
    roleTr: 'Şişme Kemer / Etkinlik Takı',
    whereAr: 'صفحة منتج البالونات الهوائية والراقصة (خيار: بوابة قوس هوائي عملاق للافتتاحات)',
    whereTr: 'Şişme Balon Ürün Sayfası (Şişme Kemer Tak)',
    visualSpecAr:
      'بوابة قوس هوائية إعلانية عملاقة منفوخة بالهواء المستمر للافتتاحات والمهرجانات والسباقات، مطبوعة بألوان البنفسجي الملكي والبرتقالي.',
    visualSpecEn:
      'Giant inflatable event arch gate in royal purple and vibrant orange standing at an outdoor grand opening entrance, commercial photography.',
  },
};

// Packaging Slide 2 house specimens (alaa_pkg_*) -> exact product IDs (excluding table placemats per owner preference)
const ALAA_PACKAGING_SLIDE2_TO_PRODUCT_ID: Record<string, string> = {
  '/assets/catalog/packaging/alaa_pkg_pizza_box.jpg': 'PIZZA',
  '/assets/catalog/packaging/alaa_pkg_burger_fries.jpg': 'PATATES',
  '/assets/catalog/packaging/alaa_pkg_paper_cup.jpg': 'BARDAK',
  '/assets/catalog/packaging/alaa_pkg_pet_cup.jpg': 'PET-BARDAK',
  '/assets/catalog/packaging/alaa_pkg_kraft_bag.jpg': 'KRAFT-BAG',
  '/assets/catalog/packaging/alaa_pkg_wet_wipes.jpg': 'IM-610-C-SERIES',
  '/assets/catalog/packaging/alaa_pkg_cup_carrier.jpg': 'BARDAK-TUTUCU',
  '/assets/catalog/packaging/alaa_pkg_cutlery_pouch.jpg': 'CATAL-KILIF',
  '/assets/catalog/packaging/alaa_pkg_sandwich_paper.jpg': 'SANDWICH-PP',
  '/assets/catalog/packaging/alaa_pkg_stick_sugar.jpg': 'STICK-SEKER',
  '/assets/catalog/packaging/alaa_pkg_coaster.jpg': 'COASTER',
  '/assets/catalog/packaging/alaa_pkg_mini_lokum_box.jpg': 'KUTU-LOKUM-50',
  '/assets/catalog/packaging/alaa_pkg_kt_small.jpg': 'KT2',
  '/assets/catalog/packaging/alaa_pkg_kt_medium.jpg': 'KT4',
  '/assets/catalog/packaging/alaa_pkg_kt_large.jpg': 'KT11',
  '/assets/catalog/packaging/alaa_pkg_karton_canta_vertical.jpg': 'CAN3',
  '/assets/catalog/packaging/alaa_pkg_karton_canta_horizontal.jpg': 'CAN16-SERIES',
  '/assets/catalog/packaging/alaa_pkg_kargo_poseti.jpg': 'KARGO-POSETI',
  '/assets/catalog/packaging/alaa_pkg_nylon_poset.jpg': 'POSET-NY',
  '/assets/catalog/packaging/alaa_pkg_doypack_coffee.jpg': 'KAHVE-PK',
};

// Non-product website images (Brand Logos, Hero Category Cards, About Us, Before/After Slider, Curated Bundles)
const SITE_SECTION_IMAGES_META: Record<
  string,
  {
    roleAr: string;
    roleTr: string;
    whereAr: string;
    whereTr: string;
    pageUrlAr: string;
    pageUrlTr: string;
    visualPromptAr: string;
  }
> = {
  'public/assets/brand/alaa_logo_light.jpg': {
    roleAr: 'الشعار الرسمي (خلفية فاتحة)',
    roleTr: 'Resmi Logo (Açık Zemin)',
    whereAr: 'الهيدر العلوي للموقع + الفواتير + مولد الصور (شعار ALAA REKLAM • MATBAA الرسمي)',
    whereTr: 'Site Üst Menü (Navbar), Faturalar ve AI Görsel Motoru',
    pageUrlAr: '/ar',
    pageUrlTr: '/tr',
    visualPromptAr:
      'الشعار الرسمي لشركة ALAA REKLAM • MATBAA على خلفية بيضاء ناصعة: أيقونة مكعب هندسي ثلاثي الأبعاد بحرف A متداخل باللون البنفسجي الملكي (#3B1464) والبرتقالي الطباعي (#F55628)، وبجانبه النص الهندسي العريض ALAA بالبنفسجي الداكن وتحته REKLAM • MATBAA بالبرتقالي.\n[English Prompt: Official corporate vector logo design for "ALAA REKLAM • MATBAA" on a pure white background, featuring a sharp 3D isometric hexagonal "A" monogram icon in royal purple (#3B1464) and vibrant print orange (#F55628), bold geometric sans-serif typography, clean flat vector studio presentation.]',
  },
  'public/assets/brand/alaa_logo_dark.jpg': {
    roleAr: 'الشعار الرسمي (خلفية داكنة)',
    roleTr: 'Resmi Logo (Koyu Zemin)',
    whereAr: 'الفوتر السفلي للموقع + البانرات الداكنة + استوديو الهوية البصرية',
    whereTr: 'Site Alt Bilgi (Footer) ve Koyu Tema Alanları',
    pageUrlAr: '/ar',
    pageUrlTr: '/tr',
    visualPromptAr:
      'الشعار الرسمي لشركة ALAA REKLAM • MATBAA مخصص للخلفيات الداكنة: خلفية بنفسجية ملكية عميقة (#1E0A38) مع أيقونة حرف A الهندسية ثلاثية الأبعاد بالبرتقالي المشرق (#F55628) والبنفسجي، وكلمة ALAA بالأبيض الناصع وتحتها REKLAM • MATBAA بالبرتقالي.\n[English Prompt: Official corporate logo for "ALAA REKLAM • MATBAA" on a deep royal purple background (#1E0A38), glowing 3D isometric "A" icon in print orange (#F55628) and amethyst, crisp white bold "ALAA" lettering and orange "REKLAM • MATBAA" subtitle.]',
  },
  'public/assets/brand/alaa_brand_icon.jpg': {
    roleAr: 'أيقونة الهوية المربعة (App Icon)',
    roleTr: 'Kare Marka İkonu (Favicon / App Icon)',
    whereAr: 'أيقونة الهيدر والفوتر وختم الجودة المربع (حرف A الهندسي ثلاثي الأبعاد)',
    whereTr: 'Navbar, Footer ve Uygulama İkonu',
    pageUrlAr: '/ar',
    pageUrlTr: '/tr',
    visualPromptAr:
      'أيقونة شعار شركة ALAA REKLAM المربعة المركزية: مجسم هندسي ثلاثي الأبعاد على شكل مكعب سداسي يتفرع منه حرف A باللون البنفسجي الملكي (#3B1464) والبرتقالي الطباعي (#F55628) على خلفية بيضاء نظيفة.\n[English Prompt: Centered square app icon emblem of a 3D isometric hexagonal cube forming the letter "A" in deep royal purple (#3B1464) and vibrant print orange (#F55628) on a clean white background, minimalist vector logo mark.]',
  },
  'public/assets/brand/alaa_brand_sheet.jpg': {
    roleAr: 'لوحة دليل الهوية البصرية',
    roleTr: 'Kurumsal Kimlik Sunum Paftası',
    whereAr: 'استوديو الهوية البصرية والشعارات في لوحة التحكم (عرض كامل للهوية على القرطاسية)',
    whereTr: 'Yönetim Paneli Marka ve Logo Stüdyosu',
    pageUrlAr: '/ar',
    pageUrlTr: '/tr',
    visualPromptAr:
      'لوحة عرض الهوية البصرية الكاملة (Brand Guidelines Sheet) لشركة ALAA REKLAM • MATBAA: تعرض الشعار الفاتح والداكن والأيقونة ولوحة الألوان المعتمدة (#2A0E4A البنفسجي الملكي و#F55628 البرتقالي الطباعي) مع تطبيقات القرطاسية والكروت.\n[English Prompt: Comprehensive corporate brand identity presentation board for "ALAA REKLAM • MATBAA", showcasing light and dark logo variations, isometric "A" icon, royal purple (#2A0E4A) and orange (#F55628) color swatches, and stationery mockups.]',
  },
  'public/assets/brand/alaa_promo_banner_main.jpg': {
    roleAr: 'بنر الهوية الرئيسي للمطبعة',
    roleTr: 'Ana Kurumsal Tanıtım Bannerı',
    whereAr: 'استوديو الهوية البصرية والواجهات الترويجية للمطبعة والورشة',
    whereTr: 'Kurumsal Tanıtım ve Kampanya Alanı',
    pageUrlAr: '/ar',
    pageUrlTr: '/tr',
    visualPromptAr:
      'بنر إعلاني عريض فاخر لشركة ALAA REKLAM • MATBAA يجمع بين صالة الطباعة الرقمية الحديثة وماكينات الليزر والـ CNC مع منتجات مطبوعة (كروت فويل ذهبي، علب تغليف، ستاندات رول أب، وحروف بارزة مضيئة) بألوان البنفسجي الملكي والبرتقالي.\n[English Prompt: Wide promotional hero banner for "ALAA REKLAM • MATBAA" featuring modern printing press machinery, CNC/laser signage, luxury packaging boxes, business cards, and roll-up stands in royal purple (#2A0E4A) and vibrant orange (#F55628) studio lighting.]',
  },
  'public/assets/catalog/prod_tabela_signage.jpg': {
    roleAr: 'بطاقة واجهة الموقع (قسم اللوحات والآرمات)',
    roleTr: 'Ana Sayfa Hero Kartı (Tabela & Kutu Harf)',
    whereAr: 'الصفحة الرئيسية (Hero Section) — بطاقة قسم اللوحات الإعلانية والحروف البارزة',
    whereTr: 'Ana Sayfa Üst Vitrin (Tabela ve Kutu Harf Bölümü)',
    pageUrlAr: '/ar/category/u1',
    pageUrlTr: '/tr/category/u1',
    visualPromptAr:
      'واجهة متجر حديثة ولوحة إعلانية خارجية فاخرة من الألكوبوند الأسود والبنفسجي الملكي عليها حروف بارزة ثلاثية الأبعاد (3D Channel Letters) من الأكريليك المضيء بإنارة LED دافئة وبرتقالية تحمل شعار ALAA REKLAM.\n[English Prompt: Architectural outdoor commercial storefront signage made of matte composite panels with glowing 3D acrylic LED channel letters reading "ALAA REKLAM" in warm white and vibrant orange (#F55628) against deep royal purple, dusk photography.]',
  },
  'public/assets/catalog/prod_kartvizit_cards.jpg': {
    roleAr: 'بطاقة واجهة الموقع (قسم الكروت الشخصية)',
    roleTr: 'Ana Sayfa Hero Kartı (Kartvizit & Kurumsal)',
    whereAr: 'الصفحة الرئيسية (Hero Section) — بطاقة قسم الكروت الشخصية والمطبوعات الفاخرة',
    whereTr: 'Ana Sayfa Üst Vitrin (Kartvizit Bölümü)',
    pageUrlAr: '/ar/category/9',
    pageUrlTr: '/tr/category/9',
    visualPromptAr:
      'مجموعة كروت شخصية فاخرة (Business Cards) بسماكة عالية وسلفان مخملي مطفي باللون البنفسجي الملكي (#2A0E4A) مع بصمة فويل ذهبي لامع ولمسات برتقالية (#F55628) تحمل شعار ALAA REKLAM • MATBAA مرتبة بزاوية احترافية في الاستوديو.\n[English Prompt: Luxury thick business cards stack with matte velvet lamination in deep royal purple (#2A0E4A), raised spot UV, and metallic gold foil stamping reading "ALAA REKLAM • MATBAA", macro studio photography.]',
  },
  'public/assets/catalog/prod_brosur_kurumsal.jpg': {
    roleAr: 'بطاقة واجهة الموقع (قسم البروشورات والكتالوجات)',
    roleTr: 'Ana Sayfa Hero Kartı (Broşür & Katalog)',
    whereAr: 'الصفحة الرئيسية (Hero Section) — بطاقة قسم البروشورات والمطبوعات التجارية',
    whereTr: 'Ana Sayfa Üst Vitrin (Broşür ve Katalog Bölümü)',
    pageUrlAr: '/ar/category/12',
    pageUrlTr: '/tr/category/12',
    visualPromptAr:
      'بروشورات دعائية مطوية ثلاثية (Tri-fold Brochures) وملفات شركات مطبوعة بدقة أوفست عالية على ورق كوشيه لامع 150 غرام بهوية ALAA REKLAM • MATBAA البنفسجية الملكية والبرتقالية على سطح استوديو نظيف.\n[English Prompt: Crisp offset-printed tri-fold corporate brochures and presentation folders on glossy coated paper in royal purple (#2A0E4A) and vibrant print orange (#F55628) branded "ALAA REKLAM • MATBAA", studio product shot.]',
  },
  'public/assets/catalog/prod_kutu_ambalaj.jpg': {
    roleAr: 'بطاقة واجهة الموقع (قسم العلب والتغليف)',
    roleTr: 'Ana Sayfa Hero Kartı (Kutu & Ambalaj)',
    whereAr: 'الصفحة الرئيسية (Hero Section) — بطاقة قسم التغليف والعلب وأكياس المتاجر',
    whereTr: 'Ana Sayfa Üst Vitrin (Ambalaj ve Kutu Bölümü)',
    pageUrlAr: '/ar/category/u4',
    pageUrlTr: '/tr/category/u4',
    visualPromptAr:
      'تشكيلة علب تغليف كرتونية فاخرة وأكياس كرتون بحبل قطني وأكواب ورقية مطبوعة بهوية ALAA REKLAM • MATBAA باللون البنفسجي الملكي (#2A0E4A) والبرتقالي الطباعي (#F55628) معروضة في استوديو تصوير منتجات.\n[English Prompt: Collection of custom printed packaging boxes, luxury rope-handle paper shopping bags, and branded paper cups in royal purple (#2A0E4A) and vibrant orange (#F55628) featuring "ALAA REKLAM • MATBAA", commercial studio shot.]',
  },
  'public/assets/catalog/prod_stand_bayrak.jpg': {
    roleAr: 'بطاقة قسم الستاندات والأعلام الإعلانية',
    roleTr: 'Kategori Görseli (Stand & Bayrak Sistemleri)',
    whereAr: 'مظلة ستاندات العرض والرايات الإعلانية (Roll-up + أعلام الريشة)',
    whereTr: 'Bayrak ve Stand Sistemleri Kategori Vitrini',
    pageUrlAr: '/ar/category/u2',
    pageUrlTr: '/tr/category/u2',
    visualPromptAr:
      'مجموعة ستاندات عرض معارض تضم ستاند رول أب ألمنيوم وعلم ريشة شاطئي وطاولة ترويج مطبوعة بهوية ALAA REKLAM • MATBAA باللون البنفسجي الملكي والبرتقالي الطباعي داخل صالة عرض حديثة.\n[English Prompt: Exhibition display stand ensemble featuring a Roll-Up banner, feather flag, and promo counter desk printed with "ALAA REKLAM • MATBAA" in royal purple (#2A0E4A) and print orange (#F55628), clean showroom studio lighting.]',
  },
  'src/assets/images/about_laser_workshop_1796294371722.jpg': {
    roleAr: 'صورة صفحة من نحن (ورشة الليزر والـ CNC)',
    roleTr: 'Hakkımızda Sayfası (Lazer & CNC Atölyesi)',
    whereAr: 'صفحة من نحن (About Us) — قسم ورشة قص الليزر وتصنيع الحروف البارزة',
    whereTr: 'Hakkımızda Sayfası — Lazer Kesim ve Tabela Üretim Atölyesi',
    pageUrlAr: '/ar/about',
    pageUrlTr: '/tr/about',
    visualPromptAr:
      'صورة فوتوغرافية واقعية من داخل ورشة تصنيع اللوحات الإعلانية في شركة علاء ريكلام: ماكينة قص وحفر ليزر حديثة تقص ألواح الأكريليك (Pleksi) لتشكيل حروف بارزة مضيئة بشرارات ضوئية دقيقة وإضاءة صناعية احترافية.\n[English Prompt: Industrial interior photograph of an advertising signage workshop, a modern CO2 laser cutting machine engraving and cutting glossy acrylic 3D channel letters with warm LED lighting, cinematic workshop atmosphere.]',
  },
  'src/assets/images/about_printing_press_1796294382271.jpg': {
    roleAr: 'صورة صفحة من نحن (صالة ماكينات الطباعة)',
    roleTr: 'Hakkımızda Sayfası (Matbaa & Dijital Baskı)',
    whereAr: 'صفحة من نحن (About Us) — قسم صالة المطبعة الرقمية وطابعات الرول العملاقة',
    whereTr: 'Hakkımızda Sayfası — Dijital Baskı ve Matbaa Salonu',
    pageUrlAr: '/ar/about',
    pageUrlTr: '/tr/about',
    visualPromptAr:
      'صورة فوتوغرافية لصالة طباعة حديثة تضم ماكينة طباعة أوفست وطابعة بانر وفينيل عريضة (Large Format UV/Eco-Solvent Printer) تطبع ألواناً زاهية بدقة عالية داخل مطبعة علاء ريكلام.\n[English Prompt: Modern commercial printing press hall with a wide-format roll-to-roll UV/solvent printer producing vibrant colorful banners alongside offset print stacks, clean professional industrial lighting.]',
  },
  'src/assets/images/before_facade_raw_1796294374351.jpg': {
    roleAr: 'شريط قبل/بعد — واجهة المحل قبل التركيب',
    roleTr: 'Önce/Sonra Slider — Tabela Öncesi Ham Cephe',
    whereAr: 'الصفحة الرئيسية (أداة مقارنة قبل وبعد تنفيذ اللوحة الإعلانية لواجهة المحل)',
    whereTr: 'Ana Sayfa (Önce / Sonra Karşılaştırma Slider - Mağaza Cephesi Önce)',
    pageUrlAr: '/ar',
    pageUrlTr: '/tr',
    visualPromptAr:
      'واجهة محل تجاري فارغة وغير مجهزة قبل تركيب اللوحة الإعلانية (جدار إسمنتي وواجهة زجاجية عادية بدون كسوة ألكوبوند أو حروف مضيئة)، زاوية تصوير أمامية مستقيمة للمقارنة.\n[English Prompt: Plain unbranded commercial shopfront facade before renovation, bare concrete beam above glass storefront windows with no signage or cladding, straight-on architectural daytime shot.]',
  },
  'src/assets/images/after_facade_led_1796294372302.jpg': {
    roleAr: 'شريط قبل/بعد — واجهة المحل بعد تركيب الألكوبوند والـ LED',
    roleTr: 'Önce/Sonra Slider — LED Kutu Harf Tabela Sonrası',
    whereAr: 'الصفحة الرئيسية (أداة مقارنة قبل وبعد تنفيذ اللوحة الإعلانية لواجهة المحل)',
    whereTr: 'Ana Sayfa (Önce / Sonra Karşılaştırma Slider - Mağaza Cephesi Sonra)',
    pageUrlAr: '/ar',
    pageUrlTr: '/tr',
    visualPromptAr:
      'نفس واجهة المحل التجاري بعد تجديدها بالكامل بواسطة علاء ريكلام: كسوة ألكوبوند أنيقة باللون الأسود المطفي مع حروف بارزة ثلاثية الأبعاد مضيئة بإنارة LED دافئة وإضاءة سبوت لايت سفلية فاخرة.\n[English Prompt: The exact same commercial storefront transformed with sleek dark Alucobond composite cladding and glowing 3D illuminated acrylic LED channel letters and warm architectural spotlights.]',
  },
  'src/assets/images/before_cards_plain_1796294371635.jpg': {
    roleAr: 'شريط قبل/بعد — كرت شخصي تقليدي قبل التطوير',
    roleTr: 'Önce/Sonra Slider — Standart Basit Kartvizit (Önce)',
    whereAr: 'الصفحة الرئيسية (أداة مقارنة قبل وبعد: الكروت الشخصية) + صفحة تتبع الطلبات',
    whereTr: 'Ana Sayfa (Önce / Sonra Slider - Kartvizit Önce)',
    pageUrlAr: '/ar',
    pageUrlTr: '/tr',
    visualPromptAr:
      'كرت شخصي ورقي أبيض عادي وبسيط مطبوع طباعة تقليدية خفيفة بدون سلفان أو بصمة ذهبية، موضوع على سطح مكتب خشبي لنفس زاوية المقارنة.\n[English Prompt: Plain thin white paper business card with basic flat black text and no special finishing on a wooden desk surface, top-angled studio shot for before-and-after comparison.]',
  },
  'src/assets/images/after_cards_gold_1796294376860.jpg': {
    roleAr: 'شريط قبل/بعد — كرت شخصي VIP ببصمة الذهب واللك البارز',
    roleTr: 'Önce/Sonra Slider — Altın Yaldızlı & Kabartma Laklı VIP Kartvizit (Sonra)',
    whereAr: 'الصفحة الرئيسية (أداة مقارنة قبل وبعد: الكروت الشخصية) + صفحة تتبع الطلبات',
    whereTr: 'Ana Sayfa (Önce / Sonra Slider - VIP Kartvizit Sonra)',
    pageUrlAr: '/ar',
    pageUrlTr: '/tr',
    visualPromptAr:
      'كرت شخصي VIP فاخر سميك بسلفان مخملي أسود/كحلي مطفي مع بصمة فويل ذهبي حراري لامع (24K Hot Gold Foil) ولك بارز ثلاثي الأبعاد (Spot UV) على نفس سطح المكتب الخشبي.\n[English Prompt: Luxury thick VIP business card with matte black velvet lamination, gleaming 24K hot gold foil stamping, and raised 3D spot UV embossing on the same wooden desk, macro studio lighting.]',
  },
  'src/assets/images/before_van_plain_1796294372728.jpg': {
    roleAr: 'شريط قبل/بعد — فان تجاري أبيض قبل التغليف الإعلاني',
    roleTr: 'Önce/Sonra Slider — Araç Kaplama Öncesi Beyaz Panelvan',
    whereAr: 'الصفحة الرئيسية (أداة مقارنة قبل وبعد: تغليف السيارات بالفينيل Cast Foil)',
    whereTr: 'Ana Sayfa (Önce / Sonra Slider - Araç Kaplama Önce)',
    pageUrlAr: '/ar',
    pageUrlTr: '/tr',
    visualPromptAr:
      'سيارة فان تجارية بيضاء سادة تماماً بدون أي ملصقات أو شعارات، متوقفة بزاوية ثلاثية الأرباع في ساحة نظيفة للمقارنة قبل التغليف الإعلاني.\n[English Prompt: Plain unbranded white commercial delivery van parked at a 3/4 angle on clean pavement, daylight automotive photography before vinyl wrapping.]',
  },
  'src/assets/images/after_van_wrapped_1796294375043.jpg': {
    roleAr: 'شريط قبل/بعد — فان تجاري بعد التغليف الكامل بالفينيل',
    roleTr: 'Önce/Sonra Slider — Tam Cast Folyo Kaplamalı Ticari Araç (Sonra)',
    whereAr: 'الصفحة الرئيسية (أداة مقارنة قبل وبعد: تغليف السيارات بالفينيل Cast Foil)',
    whereTr: 'Ana Sayfa (Önce / Sonra Slider - Araç Kaplama Sonra)',
    pageUrlAr: '/ar',
    pageUrlTr: '/tr',
    visualPromptAr:
      'نفس سيارة الفان التجارية بعد تغليفها بالكامل بفينيل السيارات (Cast Vinyl Vehicle Wrap) بتصميم إعلاني ديناميكي باللون الأسود والبرتقالي والذهبي مع شعار الشركة وأرقام التواصل.\n[English Prompt: The exact same commercial delivery van wrapped in a sleek full-body cast vinyl vehicle wrap featuring bold black, orange, and gold corporate graphics and branding, 3/4 angle.]',
  },
  'public/assets/portfolio/portfolio-led-signage.png': {
    roleAr: 'صورة قسم بعض من أعمالنا (اللوحات والحروف البارزة المضيئة)',
    roleTr: 'Portfolyo Görseli (Işıklı Kutu Harf & Tabela)',
    whereAr: 'الصفحة الرئيسية (قسم بعض من أعمالنا) + صفحة معرض الأعمال (/ar/portfolio)',
    whereTr: 'Ana Sayfa (Çalışmalarımız) ve Portfolyo Sayfası',
    pageUrlAr: '/ar/portfolio',
    pageUrlTr: '/tr/portfolio',
    visualPromptAr:
      'Close-up architectural photograph of illuminated 3D acrylic and brushed stainless steel LED channel letters mounted on a dark Alucobond composite facade.',
  },
  'public/assets/portfolio/portfolio-fleet-wrap.png': {
    roleAr: 'صورة قسم بعض من أعمالنا (تغليف المركبات وأساطيل الشركات)',
    roleTr: 'Portfolyo Görseli (Araç Giydirme & Filo Kaplama)',
    whereAr: 'الصفحة الرئيسية (قسم بعض من أعمالنا) + صفحة معرض الأعمال (/ar/portfolio)',
    whereTr: 'Ana Sayfa (Çalışmalarımız) ve Portfolyo Sayfası',
    pageUrlAr: '/ar/portfolio',
    pageUrlTr: '/tr/portfolio',
    visualPromptAr:
      'Commercial delivery vehicle fleet professionally wrapped in high-resolution branded cast vinyl graphics parked in front of a modern business center.',
  },
  'public/assets/portfolio/portfolio-facade-cladding.png': {
    roleAr: 'صورة قسم بعض من أعمالنا (تكسية واجهات الألكوبوند)',
    roleTr: 'Portfolyo Görseli (Kompozit Cephe Kaplama)',
    whereAr: 'الصفحة الرئيسية (قسم بعض من أعمالنا) + صفحة معرض الأعمال (/ar/portfolio)',
    whereTr: 'Ana Sayfa (Çalışmalarımız) ve Portfolyo Sayfası',
    pageUrlAr: '/ar/portfolio',
    pageUrlTr: '/tr/portfolio',
    visualPromptAr:
      'Full commercial building facade clad in CNC-routed aluminum composite (Alucobond) panels with a large illuminated 3D letter signboard.',
  },
  'public/assets/portfolio/portfolio-luxury-packaging.png': {
    roleAr: 'صورة قسم بعض من أعمالنا (التغليف الفاخر والعلب والأكياس)',
    roleTr: 'Portfolyo Görseli (Lüks Kutu ve Karton Çanta)',
    whereAr: 'الصفحة الرئيسية (قسم بعض من أعمالنا) + صفحة معرض الأعمال (/ar/portfolio)',
    whereTr: 'Ana Sayfa (Çalışmalarımız) ve Portfolyo Sayfası',
    pageUrlAr: '/ar/portfolio',
    pageUrlTr: '/tr/portfolio',
    visualPromptAr:
      'Luxury custom printed packaging collection featuring rigid product boxes, rope-handle paper bags, and restaurant takeaway packaging arranged in warm studio lighting.',
  },
  'public/assets/portfolio/portfolio-offset-print.png': {
    roleAr: 'صورة قسم بعض من أعمالنا (المطبوعات والهوية التجارية)',
    roleTr: 'Portfolyo Görseli (Kurumsal Kimlik ve Ofset Baskı)',
    whereAr: 'الصفحة الرئيسية (قسم بعض من أعمالنا) + صفحة معرض الأعمال (/ar/portfolio)',
    whereTr: 'Ana Sayfa (Çalışmalarımız) ve Portfolyo Sayfası',
    pageUrlAr: '/ar/portfolio',
    pageUrlTr: '/tr/portfolio',
    visualPromptAr:
      'Complete corporate offset printing stationery set including pocket folders, A4 letterheads, diplomat envelopes, luxury business cards, and branded notebooks arranged in a studio flat-lay.',
  },
  'public/assets/portfolio/portfolio-totem-sign.png': {
    roleAr: 'صورة قسم بعض من أعمالنا (لوحات التوتيم وقص الليزر)',
    roleTr: 'Portfolyo Görseli (Totem Tabela ve Yönlendirme)',
    whereAr: 'الصفحة الرئيسية (قسم بعض من أعمالنا) + صفحة معرض الأعمال (/ar/portfolio)',
    whereTr: 'Ana Sayfa (Çalışmalarımız) ve Portfolyo Sayfası',
    pageUrlAr: '/ar/portfolio',
    pageUrlTr: '/tr/portfolio',
    visualPromptAr:
      'Laser-cut clear and black acrylic office reception sign and illuminated outdoor totem mounted with stainless steel standoffs and edge-lit LED illumination.',
  },
};

/**
 * Builds a complete, O(1) lookup resolver for every project image so the UI can display:
 * 1. Direct link to the image itself (`imageDirectUrl`)
 * 2. Exact where-used location & direct link to the product page (`productUrl`, `productId`, `productNameAr`)
 * 3. A real, detailed, photo-accurate generation prompt (`visualPromptAr`) — never an empty prompt!
 */
export function buildProjectImageMetaResolver(
  products: Product[] = PRODUCTS_DB,
  brandStudioAssets: BrandStudioAssetSeed[] = [],
  cloudinaryLinks: Record<string, string> = {},
  driveLinks: Record<string, string> = {}
) {
  const effectiveProducts = Array.isArray(products) && products.length > 0 ? products : PRODUCTS_DB;

  // Map product by upper-case ID and SKU
  const productByKey = new Map<string, Product>();
  for (const p of effectiveProducts) {
    if (!p) continue;
    if (p.id) productByKey.set(String(p.id).trim().toUpperCase(), p);
    if (p.sku) {
      const fullSku = String(p.sku).trim().toUpperCase();
      productByKey.set(fullSku, p);
      const firstPart = fullSku.split('/')[0]?.trim();
      if (firstPart && !productByKey.has(firstPart)) {
        productByKey.set(firstPart, p);
      }
    }
  }
  // Also fallback to PRODUCTS_DB if any static product wasn't in live Firestore list
  for (const p of PRODUCTS_DB) {
    if (!p) continue;
    const idUpper = String(p.id || '').trim().toUpperCase();
    if (idUpper && !productByKey.has(idUpper)) {
      productByKey.set(idUpper, p);
    }
    if (p.sku) {
      const skuUpper = String(p.sku).trim().toUpperCase();
      if (skuUpper && !productByKey.has(skuUpper)) {
        productByKey.set(skuUpper, p);
      }
    }
  }

  // Index BrandStudioAssetSeed by normalized asset path AND by clean stem
  const studioByNormPath = new Map<string, BrandStudioAssetSeed>();
  const studioByStem = new Map<string, BrandStudioAssetSeed>();
  for (const item of brandStudioAssets) {
    if (!item?.imageUrl) continue;
    const norm = normalizeAssetKey(item.imageUrl);
    studioByNormPath.set(norm, item);
    const stem = extractCleanStem(norm.split('/').pop() || '');
    if (stem) {
      if (!studioByStem.has(stem)) studioByStem.set(stem, item);
      const noProdStem = stem.replace(/^prod_/, '');
      if (noProdStem && !studioByStem.has(noProdStem)) studioByStem.set(noProdStem, item);
    }
  }

  // Reverse index: normalized image path -> Slide 1 product ID
  const slide1ProductIdByNormPath = new Map<string, string>();
  const slide1ProductIdByStem = new Map<string, string>();
  for (const [prodId, rawImgPath] of Object.entries(PRODUCT_EXACT_PHOTOS_BY_ID)) {
    const norm = normalizeAssetKey(rawImgPath);
    // Prefer canonical product IDs present in productByKey
    if (!slide1ProductIdByNormPath.has(norm) || productByKey.has(prodId.toUpperCase())) {
      slide1ProductIdByNormPath.set(norm, prodId);
    }
    const stem = extractCleanStem(norm.split('/').pop() || '');
    if (stem && (!slide1ProductIdByStem.has(stem) || productByKey.has(prodId.toUpperCase()))) {
      slide1ProductIdByStem.set(stem, prodId);
      const noProdStem = stem.replace(/^prod_/, '');
      if (noProdStem && (!slide1ProductIdByStem.has(noProdStem) || productByKey.has(prodId.toUpperCase()))) {
        slide1ProductIdByStem.set(noProdStem, prodId);
      }
    }
  }

  // Reverse index: normalized image path -> Slide 2 (ALAA House Sample) product ID
  const slide2ProductIdByNormPath = new Map<string, string>();
  const slide2ProductIdByStem = new Map<string, string>();
  for (const [prodId, rawImgPath] of Object.entries(PRODUCT_ALAA_HOUSE_PHOTOS_BY_ID)) {
    const norm = normalizeAssetKey(rawImgPath);
    if (!slide2ProductIdByNormPath.has(norm) || productByKey.has(prodId.toUpperCase())) {
      slide2ProductIdByNormPath.set(norm, prodId);
    }
    const stem = extractCleanStem(norm.split('/').pop() || '');
    if (stem && (!slide2ProductIdByStem.has(stem) || productByKey.has(prodId.toUpperCase()))) {
      slide2ProductIdByStem.set(stem, prodId);
    }
  }
  for (const [rawImgPath, prodId] of Object.entries(ALAA_PACKAGING_SLIDE2_TO_PRODUCT_ID)) {
    const norm = normalizeAssetKey(rawImgPath);
    slide2ProductIdByNormPath.set(norm, prodId);
    const stem = extractCleanStem(norm.split('/').pop() || '');
    if (stem) slide2ProductIdByStem.set(stem, prodId);
  }

  // Also index any direct product.image / product.images AND standardized studio paths from live Firestore products
  for (const p of effectiveProducts) {
    if (!p?.id) continue;
    const s1Identity = buildProductStudioAssetIdentity({
      productId: p.id,
      sku: p.sku,
      categoryId: p.catId,
      subCategoryAr: p.subCatName,
      slideIndex: 0,
    });
    const s2Identity = buildProductStudioAssetIdentity({
      productId: p.id,
      sku: p.sku,
      categoryId: p.catId,
      subCategoryAr: p.subCatName,
      slideIndex: 1,
    });
    if (!slide1ProductIdByNormPath.has(s1Identity.catalogPublicPath)) {
      slide1ProductIdByNormPath.set(s1Identity.catalogPublicPath, p.id);
    }
    if (!slide1ProductIdByStem.has(s1Identity.studioFilenameStem)) {
      slide1ProductIdByStem.set(s1Identity.studioFilenameStem, p.id);
    }
    if (!slide2ProductIdByNormPath.has(s2Identity.catalogPublicPath)) {
      slide2ProductIdByNormPath.set(s2Identity.catalogPublicPath, p.id);
    }
    if (!slide2ProductIdByStem.has(s2Identity.studioFilenameStem)) {
      slide2ProductIdByStem.set(s2Identity.studioFilenameStem, p.id);
    }

    const allProductUrls = [
      p.image,
      ...(Array.isArray(p.images) ? p.images : []),
    ].filter((u): u is string => typeof u === 'string' && u.trim().length > 0);

    for (let idx = 0; idx < allProductUrls.length; idx++) {
      const u = allProductUrls[idx];
      if (u.startsWith('/assets/') || u.startsWith('public/assets/')) {
        const norm = normalizeAssetKey(u);
        if (idx === 1) {
          if (!slide2ProductIdByNormPath.has(norm)) slide2ProductIdByNormPath.set(norm, p.id);
        } else {
          if (!slide1ProductIdByNormPath.has(norm)) slide1ProductIdByNormPath.set(norm, p.id);
        }
      } else if (u.includes('res.cloudinary.com')) {
        const stem = extractCleanStem(u.split('?')[0].split('/').pop() || '');
        if (stem) {
          if (idx === 1 || stem.startsWith('alaa_')) {
            if (!slide2ProductIdByStem.has(stem)) slide2ProductIdByStem.set(stem, p.id);
          } else {
            if (!slide1ProductIdByStem.has(stem)) slide1ProductIdByStem.set(stem, p.id);
          }
        }
      }
    }
  }

  const resolveUmbrellaDescriptor = (
    relPath: string,
    matchedProduct: Product | null,
    used: boolean
  ): {
    umbrellaId: number | null;
    umbrellaGroupKey: string;
    umbrellaOrder: number;
    umbrellaNameAr: string;
    umbrellaNameTr: string;
    categoryNameAr: string | null;
    categoryNameTr: string | null;
    catOrder: number;
  } => {
    const byId = (uId: number, catOrder = 999, catAr: string | null = null, catTr: string | null = null) => {
      const umb = OFFICIAL_UMBRELLAS.find((u) => u.umbrellaId === uId);
      return {
        umbrellaId: uId,
        umbrellaGroupKey: `u${uId}`,
        umbrellaOrder: uId,
        umbrellaNameAr: umb?.nameAr || `المظلة ${uId}`,
        umbrellaNameTr: umb?.nameTr || `Şemsiye ${uId}`,
        categoryNameAr: catAr,
        categoryNameTr: catTr,
        catOrder,
      };
    };

    if (matchedProduct?.catId !== undefined && matchedProduct?.catId !== null) {
      const catIdNum = Number(matchedProduct.catId);
      const catObj = CATEGORIES.find((c) => c.id === catIdNum);
      const umb = OFFICIAL_UMBRELLAS.find((u) => u.catIds.includes(catIdNum))
        || (catObj ? OFFICIAL_UMBRELLAS.find((u) => u.umbrellaId === catObj.umbrellaId) : undefined);
      if (umb) {
        const idx = umb.catIds.indexOf(catIdNum);
        return byId(
          umb.umbrellaId,
          idx >= 0 ? idx : 999,
          catObj?.nameAr || null,
          catObj?.nameTr || null
        );
      }
    }

    const lower = relPath.toLowerCase();
    if (lower.startsWith('public/assets/portfolio/') || lower.includes('/portfolio')) {
      return {
        umbrellaId: null,
        umbrellaGroupKey: 'portfolio',
        umbrellaOrder: 9,
        umbrellaNameAr: 'معرض الأعمال (بعض أعمالنا)',
        umbrellaNameTr: 'Portfolyo (Çalışmalarımız)',
        categoryNameAr: null,
        categoryNameTr: null,
        catOrder: 0,
      };
    }
    if (lower.startsWith('public/assets/brand/')) {
      return {
        umbrellaId: null,
        umbrellaGroupKey: 'brand',
        umbrellaOrder: 10,
        umbrellaNameAr: 'الشعارات والهوية البصرية والبنرات',
        umbrellaNameTr: 'Logolar, Marka Kimliği & Bannerlar',
        categoryNameAr: null,
        categoryNameTr: null,
        catOrder: 0,
      };
    }
    if (!used && lower.startsWith('src/assets/images/')) {
      return {
        umbrellaId: null,
        umbrellaGroupKey: 'archive',
        umbrellaOrder: 99,
        umbrellaNameAr: 'أرشيف الصور غير المستخدمة',
        umbrellaNameTr: 'Kullanılmayan Arşiv Görselleri',
        categoryNameAr: null,
        categoryNameTr: null,
        catOrder: 0,
      };
    }
    if (lower.startsWith('src/assets/images/')) {
      return {
        umbrellaId: null,
        umbrellaGroupKey: 'site',
        umbrellaOrder: 11,
        umbrellaNameAr: 'صور واجهة الموقع (من نحن / قبل وبعد)',
        umbrellaNameTr: 'Site Bölümleri (Hakkımızda / Önce-Sonra)',
        categoryNameAr: null,
        categoryNameTr: null,
        catOrder: 0,
      };
    }

    if (lower.includes('/signage/') || lower.includes('/services/') || lower.includes('prod_tabela_signage')) {
      return byId(1);
    }
    if (lower.includes('/display/') || lower.startsWith('public/assets/products/') || lower.includes('prod_stand_bayrak')) {
      return byId(2);
    }
    if (
      lower.includes('/print/') ||
      lower.includes('/cards/') ||
      lower.includes('/labels/') ||
      lower.includes('prod_kartvizit_cards') ||
      lower.includes('prod_brosur_kurumsal')
    ) {
      return byId(3);
    }
    if (lower.includes('/packaging/') || lower.includes('prod_kutu_ambalaj')) {
      return byId(4);
    }
    if (lower.includes('/promo/') || lower.includes('/textile/') || lower.includes('/gifts/')) {
      return byId(5);
    }
    if (lower.includes('/wood/') || lower.includes('/wedding/') || lower.includes('/resin/')) {
      return byId(6);
    }
    if (lower.includes('/digital/')) {
      return byId(7);
    }
    if (lower.includes('/photo/')) {
      return byId(8);
    }

    return {
      umbrellaId: null,
      umbrellaGroupKey: used ? 'site' : 'archive',
      umbrellaOrder: used ? 12 : 99,
      umbrellaNameAr: used ? 'صور عامة في الموقع' : 'أرشيف غير مصنف',
      umbrellaNameTr: used ? 'Genel Site Görselleri' : 'Diğer Arşiv',
      categoryNameAr: null,
      categoryNameTr: null,
      catOrder: 999,
    };
  };

  return function resolveImageMeta(
    img: {
      filename: string;
      relativePath: string;
      publicUrl: string | null;
      cloudUrl?: string | null;
      used: boolean;
      group: string;
      groupLabelAr: string;
      groupLabelTr: string;
    },
    lang: Lang = 'ar'
  ): ProjectImageResolvedMeta {
    const relPath = img.relativePath.replace(/\\/g, '/');
    const normPath = relPath.startsWith('public/') ? normalizeAssetKey(relPath) : relPath;
    const cleanStem = extractCleanStem(img.filename);

    const localAssetUrl =
      img.publicUrl ||
      `/api/admin/project-images/file?path=${encodeURIComponent(relPath)}`;
    const cloudUrl = cloudinaryLinks[relPath] || img.cloudUrl || undefined;
    const driveUrl = driveLinks[relPath];
    const imageDirectUrl = cloudUrl || img.publicUrl || driveUrl || localAssetUrl;

    // 1. Check if this image is a known non-product website section asset (Logo, Hero, About, Before/After, Portfolio)
    const sectionMeta = SITE_SECTION_IMAGES_META[relPath];
    if (sectionMeta) {
      const umbDesc = resolveUmbrellaDescriptor(relPath, null, img.used);
      return {
        publicPath: img.publicUrl,
        imageDirectUrl,
        localAssetUrl,
        productId: null,
        productNameAr: null,
        productNameTr: null,
        productUrl: null,
        roleBadgeAr: sectionMeta.roleAr,
        roleBadgeTr: sectionMeta.roleTr,
        whereUsedAr: sectionMeta.whereAr,
        whereUsedTr: sectionMeta.whereTr,
        whereUsedUrl: lang === 'ar' ? sectionMeta.pageUrlAr : sectionMeta.pageUrlTr,
        visualPromptAr: sectionMeta.visualPromptAr,
        ...umbDesc,
      };
    }

    // 2. Check Brand Studio metadata + Slide 1 / Slide 2 / Variant product mappings
    const studioHit = studioByNormPath.get(normPath) || studioByStem.get(cleanStem);
    const variantHit = VARIANT_IMAGE_TO_PRODUCT_MAP[normPath];
    const slide1ProdId =
      slide1ProductIdByNormPath.get(normPath) ||
      (!img.used ? slide1ProductIdByStem.get(cleanStem) : undefined);
    const slide2ProdId =
      slide2ProductIdByNormPath.get(normPath) ||
      (!img.used ? slide2ProductIdByStem.get(cleanStem) : undefined);

    const candidateProductId =
      variantHit?.productId ||
      slide1ProdId ||
      slide2ProdId ||
      studioHit?.productId ||
      null;

    // Resolve the actual Product object from Firestore/PRODUCTS_DB
    let matchedProduct: Product | null = null;
    if (candidateProductId) {
      const upper = candidateProductId.trim().toUpperCase();
      matchedProduct =
        productByKey.get(upper) ||
        productByKey.get(`${upper}-SERIES`) ||
        productByKey.get(upper.replace(/-SERIES$/, '')) ||
        null;
    }

    const resolvedProductId = matchedProduct?.id || candidateProductId;
    const productNameAr = matchedProduct?.nameAr || studioHit?.titleAr || null;
    const productNameTr = matchedProduct?.nameTr || studioHit?.titleTr || null;
    const productUrl = matchedProduct
      ? getProductUrl(matchedProduct, lang)
      : resolvedProductId
      ? `/${lang}/product/${encodeURIComponent(resolvedProductId)}`
      : null;

    const lowerFname = img.filename.toLowerCase();
    const isPlacematHouse = lowerFname.startsWith('alaa_pkg_placemat_');
    const isAlaaHouseSlide2 =
      !isPlacematHouse &&
      (Boolean(slide2ProdId) ||
        lowerFname.startsWith('alaa_print_') ||
        lowerFname.startsWith('alaa_pkg_'));

    // Determine exact Role & Where-Used description
    let roleBadgeAr = img.used ? 'صورة منتج في المتجر' : 'نسخة أرشيف في المشروع';
    let roleBadgeTr = img.used ? 'Aktif Ürün Görseli' : 'Proje Arşiv Görseli';
    let whereUsedAr = img.groupLabelAr;
    let whereUsedTr = img.groupLabelTr;

    if (variantHit) {
      roleBadgeAr = variantHit.roleAr;
      roleBadgeTr = variantHit.roleTr;
      whereUsedAr = variantHit.whereAr;
      whereUsedTr = variantHit.whereTr;
    } else if (isAlaaHouseSlide2) {
      roleBadgeAr = img.used
        ? 'الصورة الثانية للمنتج (نموذج مطبعتنا ALAA ★)'
        : 'نسخة أرشيف للصورة الثانية (نموذج ALAA)';
      roleBadgeTr = img.used ? '2. Ürün Fotoğrafı (ALAA Numunesi ★)' : '2. Fotoğraf Arşiv Kopyası';
      whereUsedAr = productNameAr
        ? `الصورة الثانية (Slide 2) في معرض منتج: ${productNameAr} (${resolvedProductId})`
        : studioHit?.usageAr || 'الصورة الثانية (Slide 2) في معرض المنتج بهوية مطبعتنا ALAA REKLAM MATBAA';
      whereUsedTr = productNameTr
        ? `Ürün Galerisi 2. Fotoğraf: ${productNameTr} (${resolvedProductId})`
        : studioHit?.usageTr || 'Ürün Galerisi 2. Kurumsal Numune Fotoğrafı';
    } else if (slide1ProdId || matchedProduct) {
      roleBadgeAr = img.used
        ? 'الصورة الرئيسية للمنتج (Slide 1)'
        : 'نسخة أرشيف للصورة الرئيسية للمنتج';
      roleBadgeTr = img.used ? 'Ana Ürün Fotoğrafı (1. Görsel)' : 'Ana Ürün Arşiv Kopyası';
      whereUsedAr = productNameAr
        ? `الصورة الرئيسية الأولى (Slide 1) لمنتج: ${productNameAr} (${resolvedProductId})`
        : studioHit?.usageAr || `صفحة المنتج (${resolvedProductId})`;
      whereUsedTr = productNameTr
        ? `Ana Ürün Fotoğrafı (1. Görsel): ${productNameTr} (${resolvedProductId})`
        : studioHit?.usageTr || `Ürün Sayfası (${resolvedProductId})`;
    } else if (studioHit) {
      whereUsedAr = studioHit.usageAr || studioHit.titleAr;
      whereUsedTr = studioHit.usageTr || studioHit.titleTr;
    } else if (!img.used) {
      whereUsedAr = productNameAr
        ? `نسخة أرشيف أولية في src/assets/images تابعة لمنتج: ${productNameAr}`
        : 'مسودة/نسخة أرشيف محفوظة في src/assets/images (غير معروضة مباشرة في واجهة المتجر)';
      whereUsedTr = 'src/assets/images klasöründe arşiv/taslak görsel';
    }

    // 3. Build a clean, technical AI generation prompt (NO generic Arabic product-title filler text!)
    let visualPromptAr = '';
    if (variantHit) {
      visualPromptAr = `${variantHit.visualSpecEn}\n\n${variantHit.visualSpecAr}`;
    } else if (studioHit) {
      const brandClauseEn = isAlaaHouseSlide2
        ? 'explicitly branded with the official "ALAA REKLAM • MATBAA" logo (3D isometric hexagonal "A" icon in royal purple #2A0E4A and print orange #F55628), Mersin print house details and QR code, ultra-sharp commercial studio photography, 85mm macro lens.'
        : 'commercial studio product photography with crisp lighting, realistic print and material texture, 85mm macro lens, photorealistic.';

      visualPromptAr = `Commercial studio product photograph of ${studioHit.titleTr} (${resolvedProductId || img.filename}), ${studioHit.subtitleTr || ''}, ${brandClauseEn}\n\nالوصف البصري للصورة: ${studioHit.subtitleAr}`;
    } else if (matchedProduct) {
      const brandClauseEn = isAlaaHouseSlide2
        ? 'printed with the official "ALAA REKLAM • MATBAA" logo in royal purple (#2A0E4A) and vibrant print orange (#F55628) with Mersin contact details and QR code on a studio display table, 85mm lens, photorealistic.'
        : 'commercial product photography in a realistic usage setting, crisp studio lighting, authentic material and print texture, 85mm lens, photorealistic.';
      visualPromptAr = `Commercial product photography of ${matchedProduct.nameTr || matchedProduct.nameAr} (SKU: ${matchedProduct.id}), ${brandClauseEn}`;
    } else {
      const readableStem = cleanStem.replace(/_/g, ' ');
      visualPromptAr = `Commercial print and advertising studio photograph for "${readableStem}" (${img.filename}), crisp studio lighting, high-detail product texture, 85mm lens, photorealistic.`;
    }

    const umbDesc = resolveUmbrellaDescriptor(relPath, matchedProduct, img.used);

    return {
      publicPath: img.publicUrl,
      imageDirectUrl,
      localAssetUrl,
      productId: resolvedProductId,
      productNameAr,
      productNameTr,
      productUrl,
      roleBadgeAr,
      roleBadgeTr,
      whereUsedAr,
      whereUsedTr,
      whereUsedUrl: productUrl,
      visualPromptAr,
      ...umbDesc,
    };
  };
}
