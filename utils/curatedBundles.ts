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
    id: 'bundle-store-opening',
    titleAr: 'باقة افتتاح متجر جديد',
    titleTr: 'Yeni Mağaza Açılış Paketi',
    descAr: 'الحزمة الشاملة المتكاملة لتجهيز متجرك ومحلك الجديد بأفضل مظهر انطلاقة وبأعلى توفير للميزانية.',
    descTr: 'Yeni mağazanızı ve işletmenizi en prestijli şekilde açmanız için gereken tüm kurumsal ürünler tek pakette.',
    badgeAr: 'الأكثر طلباً • وفر 15%',
    badgeTr: 'Çok Satan • %15 İndirim',
    itemsSummaryAr: 'لوحة إعلانية + أكياس مطبوعة + كروت شخصية + فواتير وسندات',
    itemsSummaryTr: 'Tabela + Baskılı Çanta + Kartvizit + Fatura Makbuzu',
    discountPercent: 15,
    productsCount: 4,
    productSkus: ['VINIL-SERIES', 'PAPER-BAG', 'S-SEK', 'RECEIPT'],
    previewImages: [
      'https://images.unsplash.com/photo-1612831455359-970e23a1e4e8?auto=format&fit=crop&w=500&q=80', // Sign
      'https://images.unsplash.com/photo-1622557404176-13a8634842d2?auto=format&fit=crop&w=500&q=80', // Bag
      'https://images.unsplash.com/photo-1606166325683-e6deb697d301?auto=format&fit=crop&w=500&q=80', // Card
      'https://images.unsplash.com/photo-1628146927515-d72562479f97?auto=format&fit=crop&w=500&q=80'  // Receipt
    ],
    isActive: true,
    order: 1,
    featured: true
  },
  {
    id: 'bundle-store-signage',
    titleAr: 'حلول توجيهية وإعلانية للمحلات',
    titleTr: 'Mağaza Reklam ve Yönlendirme Çözümleri',
    descAr: 'اجذب الزبائن من مسافات بعيدة! توليفة مميزة تجمع بين إضاءة النيون العصرية والحروف البارزة واللوحات التوجيهية.',
    descTr: 'Müşterilerinizin dikkatini uzaktan çekin! 3D kutu harf, modern neon ve cam folyo kaplama kombinasyonu.',
    badgeAr: 'تصميم عصري • وفر 18%',
    badgeTr: 'Modern Tasarım • %18 İndirim',
    itemsSummaryAr: 'حروف بارزة 3D + لافتات نيون + لوحات توجيهية + ستيكر واجهات',
    itemsSummaryTr: 'Kutu Harf 3D + Neon Tabela + Yönlendirme Panosu + Cam Folyo',
    discountPercent: 18,
    productsCount: 4,
    productSkus: ['KHT-SERIES', 'NEON-CUST', 'SIGN-GEN', 'FOLYO-SERIES'],
    previewImages: [
      'https://images.unsplash.com/photo-1513542789411-b6a5d4f31634?auto=format&fit=crop&w=500&q=80', // 3D letter
      'https://images.unsplash.com/photo-1540959733332-eab4deceeaf7?auto=format&fit=crop&w=500&q=80', // Neon
      'https://images.unsplash.com/photo-1521790563852-62bdc4fc90cd?auto=format&fit=crop&w=500&q=80', // Direction sign
      'https://images.unsplash.com/photo-1616400619175-5beda3a17896?auto=format&fit=crop&w=500&q=80'  // Window sticker
    ],
    isActive: true,
    order: 2,
    featured: true
  },
  {
    id: 'bundle-corporate-office',
    titleAr: 'تجهيز المكاتب والشركات',
    titleTr: 'Kurumsal Ofis ve Şirket Donatım Paketi',
    descAr: 'كل ما تحتاجه شركتك لإطلالة تنفيذية موحدة: أختام رسمية، دروع تكريم فاخرة، وفولدرات ومفكرات تحمل هويتك.',
    descTr: 'Prestijli bir ofis görünümü için kaşe, cepli dosya, plaket ve bloknotlardan oluşan tam kurumsal set.',
    badgeAr: 'باقة VIP • وفر 20%',
    badgeTr: 'VIP Paket • %20 İndirim',
    itemsSummaryAr: 'دروع تكريمية + أختام أوتوماتيكية + ورق رسمي ومفكرات + فولدرات عقود',
    itemsSummaryTr: 'Kadife Kutulu Plaket + Şirket Kaşesi + Küp Bloknot + Cepli Dosya',
    discountPercent: 20,
    productsCount: 4,
    productSkus: ['PLAQUE', 'STAMP', 'FOLDER', 'CUBE-NOTE'],
    previewImages: [
      'https://images.unsplash.com/photo-1533228876829-65c94e7b5025?auto=format&fit=crop&w=500&q=80', // Plaque
      'https://images.unsplash.com/photo-1620606772719-74d6c4217117?auto=format&fit=crop&w=500&q=80', // Stamp
      'https://images.unsplash.com/photo-1586075010923-2dd4570fb338?auto=format&fit=crop&w=500&q=80', // Folder
      'https://images.unsplash.com/photo-1531346878377-a513bc95f30f?auto=format&fit=crop&w=500&q=80'  // Notes
    ],
    isActive: true,
    order: 3,
    featured: true
  }
];

/**
 * Get initial bundles from local cache or fallback
 */
export function getLocalBundles(): CuratedBundle[] {
  try {
    const raw = localStorage.getItem(LOCAL_BUNDLES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (_) {}
  return [];
}

let cachedCuratedBundles: CuratedBundle[] | null = null;
const curatedBundlesSubscribers = new Set<(bundles: CuratedBundle[]) => void>();
let hasCuratedBundlesSynced = false;
let curatedBundlesSyncInFlight = false;

function broadcastCuratedBundlesLocally(bundles: CuratedBundle[], syncServer = false) {
  const sorted = [...bundles].sort((a, b) => (a.order || 99) - (b.order || 99));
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
      if (Array.isArray(serverMeta.curatedBundles)) {
        broadcastCuratedBundlesLocally(serverMeta.curatedBundles as CuratedBundle[], false);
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
      broadcastCuratedBundlesLocally(bundles, true);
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
