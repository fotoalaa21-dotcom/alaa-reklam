import { CuratedBundle, Product, CartItem } from '../types';
import { db } from '../firebase';
import { collection, doc, setDoc, deleteDoc, getDocs, query, limit } from 'firebase/firestore';
import {
  isFirestoreQuotaError,
  isFirestoreQuotaExhaustedNow,
  warnFirestoreQuotaOnce,
  fetchStorefrontPublicCache,
  pushStorefrontMetaSnapshotToServer
} from '../firebaseService';

export const BUNDLES_COLLECTION = 'curated_bundles';
export const LOCAL_BUNDLES_KEY = 'alaa_curated_bundles_cache';

export const INITIAL_CURATED_BUNDLES: CuratedBundle[] = [
  {
    id: 'bundle-prof-restaurants',
    titleAr: 'باقة المطاعم والكافيهات والوجبات السريعة',
    titleTr: 'Restoran, Kafe ve Fast-Food İşletme Paketi',
    descAr: 'كل ما يحتاجه مطعمك أو مقهاك لتقديم احترافي ومتكامل: منيو مقاوم للدهون، أكواب قهوة بشعارك، مفارش طاولات، وأكياس كرافت للتوصيل.',
    descTr: 'Restoran ve kafeniz için eksiksiz sunum seti: yağa dayanıklı menü, logolu karton bardak, amerikan servis ve paket servis kraft çanta.',
    badgeAr: 'للمطاعم والكافيهات • وفر 18%',
    badgeTr: 'Restoran & Kafe • %18 İndirim',
    itemsSummaryAr: 'منيو مطاعم A4 + أكواب قهوة 1000 كوب + مفارش طاولة + أكياس كرافت 500 كيس',
    itemsSummaryTr: 'A4 Menü + 1000 Baskılı Bardak + Amerikan Servis + 500 Kraft Çanta',
    discountPercent: 18,
    productsCount: 4,
    productSkus: ['MENU', 'BARDAK', 'SERVIS-2840-80-SERIES', 'KRAFT-BAG'],
    previewImages: [
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796908574/alaa_reklam/catalog/print/prod_print_menu.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471149/alaa_reklam/catalog/packaging/prod_pkg_paper_cup.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678424/alaa_reklam/catalog/packaging/prod_pkg_placemat_2840_80gr.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471148/alaa_reklam/catalog/packaging/prod_pkg_kraft_bag.jpg'
    ],
    isActive: true,
    order: 1,
    featured: true
  },
  {
    id: 'bundle-prof-clinics',
    titleAr: 'باقة العيادات والمراكز الطبية والتجميلية',
    titleTr: 'Klinik, Sağlık ve Estetik Merkezi Paketi',
    descAr: 'انطباع طبي راقٍ يبدأ من الاستقبال: لوحة أكريليك فاخرة، كروت مواعيد للمرضى، أوراق روشتات طبية، ونظام حجز مواعيد إلكتروني.',
    descTr: 'Klinik ve güzellik merkezleri için prestijli kurumsal set: pleksi kapı tabelası, randevu kartı, reçete/antetli kağıt ve online randevu sistemi.',
    badgeAr: 'للعيادات والمراكز • وفر 15%',
    badgeTr: 'Klinik & Sağlık • %15 İndirim',
    itemsSummaryAr: 'لوحة عيادة أكريليك + كروت مواعيد 1000 كرت + روشتات A5 + نظام حجز إلكتروني',
    itemsSummaryTr: 'Pleksi Klinik Tabelası + Randevu Kartı + A5 Antetli + Online Randevu',
    discountPercent: 15,
    productsCount: 4,
    productSkus: ['PLEKSI-OFIS-SERIES', 'NKA-ATRP', 'ANT1', 'BOOK-SYS-SERIES'],
    previewImages: [
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796807119/alaa_reklam/catalog/signage/prod_pleksi_ofis_tabela.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796900324/alaa_reklam/catalog/categories/prod_card_nka_atrp.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678440/alaa_reklam/catalog/print/prod_print_antetli_a5_medical.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796911568/alaa_reklam/catalog/categories/prod_digital_book_sys.jpg'
    ],
    isActive: true,
    order: 2,
    featured: true
  },
  {
    id: 'bundle-prof-retail',
    titleAr: 'باقة المحلات التجارية والافتتاحات',
    titleTr: 'Mağaza Açılış ve Vitrin Reklam Paketi',
    descAr: 'حضور قوي يجذب المارة من الشارع لمتجرك الجديد: حروف بارزة كروم ذهبي، لافتة نيون ليد، علم ريشة 75×200 سم، وستاند رصيف خارجي.',
    descTr: 'Yeni mağazanız için dikkat çekici vitrin ve cephe seti: altın krom kutu harf, neon LED tabela, 75x200 yelken bayrak ve kaldırım dubası.',
    badgeAr: 'للمحلات والمتاجر • وفر 18%',
    badgeTr: 'Mağaza Açılışı • %18 İndirim',
    itemsSummaryAr: 'حروف بارزة ذهبية + لافتة نيون LED + علم ريشة 3 متر + دوبا رصيف إعلاني',
    itemsSummaryTr: 'Altın Kutu Harf + Neon LED + 3m Yelken Bayrak + Kaldırım Dubası',
    discountPercent: 18,
    productsCount: 4,
    productSkus: ['KHT-GOLD', 'NEON-CUST', 'PRJ-PLAJ-3M', 'DUBA-SERIES'],
    previewImages: [
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796756678/alaa_reklam/catalog/signage/prod_kht_gold_krom.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796806675/alaa_reklam/catalog/signage/prod_neon_led_silikon.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471141/alaa_reklam/catalog/display/prod_plaj_bayrak_3m.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471135/alaa_reklam/catalog/display/disp_duba_tiktak.jpg'
    ],
    isActive: true,
    order: 3,
    featured: true
  },
  {
    id: 'bundle-prof-corporate',
    titleAr: 'باقة الشركات والمكاتب العقارية والهندسية',
    titleTr: 'Kurumsal Ofis, Emlak ve Mühendislik Paketi',
    descAr: 'هوية مكتبية رسمية متكاملة لاجتماعات العملاء والعقود: فولدرات بجيب 350gr، ورق ترويسة A4، ختم أوتوماتيكي رسمي، ومكعب ملاحظات بشعارك.',
    descTr: 'Kurumsal firmalar, emlak ve mühendislik ofisleri için tam set: 350gr cepli dosya, A4 antetli kağıt, otomatik kaşe ve logolu küp bloknot.',
    badgeAr: 'للشركات والمكاتب • وفر 20%',
    badgeTr: 'Kurumsal VIP • %20 İndirim',
    itemsSummaryAr: 'فولدر شركات بجيب + ورق مراسلات A4 + ختم أوتوماتيكي + مكعب ملاحظات مكتبي',
    itemsSummaryTr: 'Cepli Dosya + A4 Antetli + Otomatik Kaşe + Küp Bloknot',
    discountPercent: 20,
    productsCount: 4,
    productSkus: ['DOSYA-STD-SERIES', 'ANT4-PRT-4-0-1596', 'DIK-KASE-M', 'KUP-BLOKNOT-SERIES'],
    previewImages: [
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678441/alaa_reklam/catalog/print/prod_print_dosya_std_350.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678440/alaa_reklam/catalog/print/prod_print_antetli_a4.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678448/alaa_reklam/catalog/print/prod_print_otomatik_kase.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678446/alaa_reklam/catalog/print/prod_print_kup_bloknot_cube.jpg'
    ],
    isActive: true,
    order: 4,
    featured: true
  },
  {
    id: 'bundle-prof-events',
    titleAr: 'باقة المعارض والمؤتمرات والفعاليات',
    titleTr: 'Fuar, Kongre ve Etkinlik Stant Paketi',
    descAr: 'جناح معرض جاهز للتركيب خلال دقائق: خلفية بوب أب عنكبوتية، طاولة ترويج، ستاند رول أب ألمنيوم، وعلم دمعة إعلاني.',
    descTr: 'Dakikalar içinde kurulan komple fuar standı: örümcek stant, tanıtım masası, alüminyum roll-up banner ve damla bayrak seti.',
    badgeAr: 'للمعارض والفعاليات • وفر 17%',
    badgeTr: 'Fuar & Etkinlik • %17 İndirim',
    itemsSummaryAr: 'بوب أب عنكبوتي + طاولة ترويج معارض + رول أب 85×200 + علم دمعة كامل',
    itemsSummaryTr: 'Örümcek Stant + Tanıtım Standı + Roll-Up Banner + Damla Bayrak',
    discountPercent: 17,
    productsCount: 4,
    productSkus: ['ORUMCEK-STAND', 'TANITIM-STAND-SERIES', 'ROLLUP-SERIES', 'PRJ-DAMLA'],
    previewImages: [
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471140/alaa_reklam/catalog/display/prod_orumcek_stand.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471136/alaa_reklam/catalog/display/disp_promo_counter.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471144/alaa_reklam/catalog/display/rollup_alaa_sample.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471139/alaa_reklam/catalog/display/prod_damla_bayrak.jpg'
    ],
    isActive: true,
    order: 5,
    featured: true
  },
  {
    id: 'bundle-prof-auto-workshop',
    titleAr: 'باقة مراكز السيارات والورش والمصانع',
    titleTr: 'Oto Servis, Yıkama ve Atölye Paketi',
    descAr: 'تجهيز احترافي لمغاسل السيارات ومراكز الصيانة والورش: كروت تغيير الزيت 700gr، دواسات أرضية كرافت، معطرات سيارات بشعارك، وتيشيرت بولو للطاقم.',
    descTr: 'Oto yıkama, servis ve atölyeler için kurumsal set: 700gr yağ bakım kartı, kraft oto paspası, logolu oto kokusu ve personel polo tişörtü.',
    badgeAr: 'لمراكز السيارات والورش • وفر 15%',
    badgeTr: 'Oto Servis & Atölye • %15 İndirim',
    itemsSummaryAr: 'كروت صيانة زيت 700gr + دواسات أرضية كرافت + معطرات سيارة 1000 قطعة + تيشيرت عمل بولو',
    itemsSummaryTr: '700gr Yağ Kartı + Kraft Oto Paspas + 1000 Oto Kokusu + Polo İş Tişörtü',
    discountPercent: 15,
    productsCount: 4,
    productSkus: ['YAG3', 'OTO-PASPAS-SERIES', 'OK-68-O', 'TEX-POLO'],
    previewImages: [
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1797177068/alaa_reklam/catalog/print/prod_oil_card_yag3_kemer.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678448/alaa_reklam/catalog/print/prod_print_oto_paspas_kraft.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678447/alaa_reklam/catalog/print/prod_print_oto_kokusu_auto.jpg',
      'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1797083118/alaa_reklam/catalog/categories/prod_tex_polo_uniform_v2.jpg'
    ],
    isActive: true,
    order: 6,
    featured: true
  }
];

const LEGACY_DEAD_BUNDLE_SKUS = new Set([
  'VINIL-SERIES', 'PAPER-BAG', 'S-SEK', 'RECEIPT',
  'KHT-SERIES', 'SIGN-GEN', 'FOLYO-SERIES',
  'PLAQUE', 'STAMP', 'FOLDER', 'CUBE-NOTE'
]);

function isLegacyDeadBundlesSet(list: CuratedBundle[]): boolean {
  if (!Array.isArray(list) || list.length === 0) return true;
  const legacyIds = new Set(['bundle-store-opening', 'bundle-store-signage', 'bundle-corporate-office']);
  const allAreLegacyIds = list.every((b) => legacyIds.has(b.id));
  const hasDeadSkuOnly = list.every(
    (b) => Array.isArray(b.productSkus) && b.productSkus.some((s) => LEGACY_DEAD_BUNDLE_SKUS.has(s))
  );
  return allAreLegacyIds || hasDeadSkuOnly;
}

/**
 * Get initial bundles from local cache or verified profession-based defaults
 */
export function getLocalBundles(): CuratedBundle[] {
  try {
    const raw = localStorage.getItem(LOCAL_BUNDLES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0 && !isLegacyDeadBundlesSet(parsed)) {
        return parsed;
      }
    }
  } catch (_) {}
  return INITIAL_CURATED_BUNDLES;
}

let cachedCuratedBundles: CuratedBundle[] | null = null;
const curatedBundlesSubscribers = new Set<(bundles: CuratedBundle[]) => void>();
let hasCuratedBundlesSynced = false;
let curatedBundlesSyncInFlight = false;

function sanitizeBundleMedia(bundle: CuratedBundle, idx: number): CuratedBundle {
  const defaultBundle = INITIAL_CURATED_BUNDLES.find((b) => b.id === bundle.id) || INITIAL_CURATED_BUNDLES[idx % INITIAL_CURATED_BUNDLES.length];
  if (!Array.isArray(bundle.previewImages)) return bundle;
  const cleanedImages = bundle.previewImages.map((img, i) => {
    const url = typeof img === 'string' ? img.trim() : '';
    if (!url || url.includes('images.unsplash.com')) {
      return defaultBundle?.previewImages?.[i % (defaultBundle.previewImages.length || 1)] || url;
    }
    return url;
  });
  return { ...bundle, previewImages: cleanedImages };
}

function broadcastCuratedBundlesLocally(bundles: CuratedBundle[], syncServer = false) {
  const effectiveSource = isLegacyDeadBundlesSet(bundles) ? INITIAL_CURATED_BUNDLES : bundles;
  const sanitized = effectiveSource.map((b, i) => sanitizeBundleMedia(b, i));
  const sorted = [...sanitized].sort((a, b) => (a.order || 99) - (b.order || 99));
  cachedCuratedBundles = sorted;
  hasCuratedBundlesSynced = true;
  try {
    if (sorted.length > 0) {
      localStorage.setItem(LOCAL_BUNDLES_KEY, JSON.stringify(sorted));
    } else {
      localStorage.removeItem(LOCAL_BUNDLES_KEY);
    }
  } catch (_) {}
  curatedBundlesSubscribers.forEach((cb) => cb(sorted));
  if (syncServer) {
    void pushStorefrontMetaSnapshotToServer({ curatedBundles: sorted });
  }
}

function ensureSharedCuratedBundlesHydrated() {
  if (hasCuratedBundlesSynced || curatedBundlesSyncInFlight) return;
  curatedBundlesSyncInFlight = true;
  (async () => {
    try {
      // Layer 1: Shared server public cache (0 Firestore reads across all visitors)
      const serverMeta = await fetchStorefrontPublicCache(false);
      if (Array.isArray(serverMeta.curatedBundles) && serverMeta.curatedBundles.length > 0) {
        const list = serverMeta.curatedBundles as CuratedBundle[];
        const upgraded = isLegacyDeadBundlesSet(list);
        broadcastCuratedBundlesLocally(list, upgraded);
        return;
      }

      if (isFirestoreQuotaExhaustedNow()) {
        const fallback = cachedCuratedBundles ?? getLocalBundles();
        curatedBundlesSubscribers.forEach((cb) => cb(fallback));
        return;
      }

      // Layer 2: Single bounded one-time getDocs only if server cache is cold
      const colRef = query(collection(db, BUNDLES_COLLECTION), limit(50));
      const snapshot = await getDocs(colRef);
      const bundles: CuratedBundle[] = [];
      snapshot.forEach((docSnap) => {
        bundles.push({ ...docSnap.data(), id: docSnap.id } as CuratedBundle);
      });
      broadcastCuratedBundlesLocally(bundles.length > 0 ? bundles : INITIAL_CURATED_BUNDLES, true);
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        warnFirestoreQuotaOnce('curated_bundles');
      } else {
        console.warn('Firestore curated bundles fetch warning:', err);
      }
      const fallback = cachedCuratedBundles ?? getLocalBundles();
      curatedBundlesSubscribers.forEach((cb) => cb(fallback));
    } finally {
      curatedBundlesSyncInFlight = false;
    }
  })();
}

/**
 * Shared zero-quota listener for curated bundles (server cache first, 0 Firestore reads for visitors)
 */
export function listenToCuratedBundles(callback: (bundles: CuratedBundle[]) => void): () => void {
  const initial = cachedCuratedBundles ?? getLocalBundles();
  if (initial.length > 0 || cachedCuratedBundles !== null) {
    callback(initial);
  }
  curatedBundlesSubscribers.add(callback);
  ensureSharedCuratedBundlesHydrated();
  return () => {
    curatedBundlesSubscribers.delete(callback);
  };
}

/**
 * Save / Update a curated bundle in Firestore, local cache, and shared server cache
 */
export async function saveCuratedBundleToFirestore(bundle: CuratedBundle): Promise<void> {
  const bundleDoc = doc(db, BUNDLES_COLLECTION, bundle.id);
  const data = {
    ...bundle,
    updatedAt: new Date().toISOString()
  };
  await setDoc(bundleDoc, data, { merge: true });

  const existing = [...(cachedCuratedBundles ?? getLocalBundles())];
  const idx = existing.findIndex(b => b.id === bundle.id);
  if (idx >= 0) {
    existing[idx] = bundle;
  } else {
    existing.push(bundle);
  }
  broadcastCuratedBundlesLocally(existing, true);
}

/**
 * Delete a curated bundle from Firestore, local cache, and shared server cache
 */
export async function deleteCuratedBundleFromFirestore(bundleId: string): Promise<void> {
  const bundleDoc = doc(db, BUNDLES_COLLECTION, bundleId);
  await deleteDoc(bundleDoc);

  const existing = (cachedCuratedBundles ?? getLocalBundles()).filter(b => b.id !== bundleId);
  broadcastCuratedBundlesLocally(existing, true);
}

/**
 * Reset default bundles to Firestore
 */
export async function seedDefaultCuratedBundles(): Promise<void> {
  for (const b of INITIAL_CURATED_BUNDLES) {
    await saveCuratedBundleToFirestore(b);
  }
}

export interface BundlePricingDetails {
  includedProducts: Product[];
  totalOriginalPrice: number;
  discountedPrice: number;
  savingsAmount: number;
  discountPercent: number;
}

/**
 * Resolves full product objects and computes combined pricing for a bundle
 */
export function calculateBundlePricing(bundle: CuratedBundle, allProducts: Product[]): BundlePricingDetails {
  const includedProducts: Product[] = [];
  
  for (const sku of bundle.productSkus) {
    const found = allProducts.find(p => p.id === sku || (p as any).sku === sku);
    if (found) {
      includedProducts.push(found);
    } else {
      // Create minimal placeholder product
      includedProducts.push({
        id: sku,
        catId: 1,
        nameAr: sku,
        nameTr: sku,
        descAr: '',
        price: 250,
        image: bundle.previewImages[includedProducts.length % bundle.previewImages.length] || '',
        pricingMode: 'unit'
      });
    }
  }

  const totalOriginalPrice = includedProducts.reduce((sum, p) => {
    const pPrice = Number(p.price) || (p.variants && p.variants[0]?.price) || 250;
    return sum + pPrice;
  }, 0);

  const discountPercent = bundle.discountPercent || 15;
  const discountedPrice = (bundle.bundlePrice && bundle.bundlePrice > 0)
    ? bundle.bundlePrice
    : Math.round(totalOriginalPrice * (1 - discountPercent / 100));
  const effectiveDiscountPercent = totalOriginalPrice > 0 
    ? Math.round(((totalOriginalPrice - discountedPrice) / totalOriginalPrice) * 100) 
    : discountPercent;
  const savingsAmount = Math.max(0, totalOriginalPrice - discountedPrice);

  return {
    includedProducts,
    totalOriginalPrice,
    discountedPrice,
    savingsAmount,
    discountPercent: effectiveDiscountPercent
  };
}
