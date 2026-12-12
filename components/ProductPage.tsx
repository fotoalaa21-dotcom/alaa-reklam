import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Lang, Product, CartItem, User } from '../types';
import { PRODUCTS_DB, CATEGORIES, INITIAL_STATIC_PRODUCTS } from '../constants';
import defaultPrintFallbackImg from '../src/assets/images/portfolio_corporate_offset_print_1796293618848.jpg';
import { getProductRatingData, addProductReview } from '../ratings';
import { saveUserToFirestore, saveDesignRequestToFirestore, saveProductToFirestore, saveProductsBatchToFirestore } from '../firebaseService';
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { collection, addDoc } from "firebase/firestore";
import { db, storage } from "../firebase";
import { useCurrency } from '../CurrencyContext';
import { useSiteConfig } from '../SiteConfigContext';
import DpiCheckerBadge from './DpiCheckerBadge';
import SEOHelmet from './SEOHelmet';
import { uploadToCloudinary, uploadProductStudioImage, buildProductStudioAssetIdentity } from '../utils/cloudinary';
import { authFetch } from '../utils/authFetch';
import { parseProductDevNotesDirectives } from '../utils/productDevNotesEngine';
import { 
  getProductMaterial, 
  getProductProductionDuration, 
  getProductQuantityRule, 
  isMeterBasedProduct, 
  getProductEbat, 
  getProductFileInstructions, 
  getProductShippingInfo,
  isDigitalProduct,
  getProductSpecificationsList,
  formatDurationWithShipping,
  getCleanVariantDisplayLabel,
  hasDistinctVariantSizes,
  getLocalizedProductDescriptions
} from '../utils/productSpecs';
import { getProductExtraDetails, getProductConceptBreakdown } from '../utils/productDetailsHelper';
import { CuratedBundlesSection } from './CuratedBundlesSection';
import { TrendyolProductCarousel } from './TrendyolProductCarousel';
import { TrendyolProductDetailsSection } from './TrendyolProductDetailsSection';
import ShippingDeliveryEstimateBox from './ShippingDeliveryEstimateBox';
import { getProductDefaultImage, getSafeImageSrc, isPlaceholderImage, NO_IMAGE_PLACEHOLDER_SVG, resolveAlaaHouseSamplePhoto, resolveCloudinaryCatalogUrl, resolveVariantBrandedPhoto } from '../utils/productImageHelper';
import { getProductDisplayOldPrice } from '../utils/productPricingHelper';
import {
  isQuantityOnlyVariant,
  getProductQuantityVariantsInfo,
  syncImageAcrossQuantityVariants,
  findQuantitySiblingProducts,
  findSameModelDifferentSizeProducts,
} from '../utils/productQuantityFamily';
import { ProductPromoBadgesStack } from './ProductPromoBadge';
import { getCategoryUrl, getPageUrl, isModifiedClick } from '../utils/urlRoutes';
import { 
  calculateBusinessDeliveryDate, 
  calculateCommercialShipping, 
  useCommercialSettings,
  getDesignServiceFeeInfo,
  FREE_SHIPPING_THRESHOLD, 
  STANDARD_SHIPPING_FEE, 
  PROFESSIONAL_DESIGN_FEE, 
  KDV_EXPLANATION 
} from '../utils/commercialLogic';
import {
  getProductDemoUrl,
  getSubscriptionDurationDays,
  isFreeTrialVariant,
  computeSubscriptionExpiryDate,
  getCanonicalDigitalServiceFamily,
  sanitizeDemoUrl,
} from '../utils/digitalSubscription';

const getProductSpecs = (productId: string, catId: number, isAr: boolean): string[] => {
  const specsMap: Record<string, { ar: string[]; tr: string[] }> = {
    'NFC-CARD': {
      ar: [
        "شريحة NFC مدمجة (NTAG213/NTAG215) عالية السرعة.",
        "مسافة القراءة اللاسلكية: من 1 إلى 5 سم.",
        "مقاومة كاملة للمياه والأتربة بمعيار IP68.",
        "عمر افتراضي غير محدود للشريحة (أكثر من 100 ألف عملية مسح).",
        "مادة الصنع: بلاستيك PVC المقوى وبملمس مطفي أنيق يحمي من الخدوش."
      ],
      tr: [
        "Yüksek hızlı entegre NFC çipi (NTAG213/NTAG215).",
        "Temassız okuma mesafesi: 1 - 5 cm.",
        "IP68 suya ve toza tam dayanıklılık standartı.",
        "Sınırsız çip ömrü (100.000+ temassız okuma/yazma).",
        "Malzeme: Çizilmeye karşı dayanıklı mat lüks PVC gövde."
      ]
    },
    'SEFFAF': {
      ar: [
        "بلاستيك PVC شفاف سميك وقوي (500 ميكرون).",
        "طباعة ألوان CMYK زاهية مع ميزة دعم طبقة الحبر الأبيض خلف الألوان.",
        "قص آلي بالليزر لضمان زوايا دائرية ناعمة ومنتظمة.",
        "مقاوم للماء والرطوبة والتمزق بنسبة 100%."
      ],
      tr: [
        "500 mikron kalınlığında ekstra dayanıklı şeffaf PVC.",
        "CMYK canlı renk baskısı ve altında beyaz mürekkep desteği.",
        "Lazer kesim sayesinde pürüzsüz ve estetik yuvarlak köşeler.",
        "Suya, neme ve yırtılmaya karşı %100 koruma."
      ]
    },
    'PVC': {
      ar: [
        "بلاستيك صلب بسماكة 760 ميكرون (مطابق لسمك بطاقات الصراف الآلي).",
        "طباعة حرارية عالية الدقة والتباين على كلا الوجهين.",
        "طبقة حماية خارجية مطفية (Matte) أو لامعة لزيادة مقاومة الخدوش والبهوت.",
        "ألوان طباعة ثابتة لا تتأثر بالمسح اليومي أو العوامل البيئية."
      ],
      tr: [
        "760 mikron kalınlığında sert banka kartı sınıfı PVC.",
        "Çift taraflı yüksek çözünürlüklü termal dijital baskı.",
        "Çizilmelere karşı ekstra koruyucu mat veya parlak laminasyon.",
        "Yıpranmaya, silinmeye ve solmaya karşı yüksek mukavemet."
      ]
    },
    'NEON-CUST': {
      ar: [
        "سيليكون نيون مرن (LED) عالي السطوع وموفر للغاية للطاقة (A++).",
        "قاعدة بليكسي (أكريليك) شفاف فاخر بسماكة 4 ملم مقصوصة بالليزر بدقة.",
        "يعمل بجهد آمن 12 فولت مع محول معتمد ومقبس مدمج.",
        "سهل التركيب والتعليق بفضل ثقوب التثبيت الجاهزة والملحقات المرفقة."
      ],
      tr: [
        "Yüksek parlaklıkta LED esnek silikon neon (A++ enerji dostu).",
        "Lazer kesim 4mm lüks pürüzsüz şeffaf akrilik (Pleksi) taban.",
        "Güvenli 12V çalışma gerilimi (Kaliteli adaptör pakete dahildir).",
        "Montaj delikleri ve askı aparatları ile kolay kurulum tasarımı."
      ]
    },
    'VINIL-SERIES': {
      ar: [
        "قماش فينيل أوروبي (براندة) متين بوزن 440 جرام كحد أدنى.",
        "طباعة ألوان ديجيتال خارجية مقاومة لأشعة الشمس المباشرة والبهوت.",
        "خياطة مزدوجة معززة حول كافة الحواف لمنع التمزق والاهتراء.",
        "حلقات معدنية (كبسون) مضادة للصدأ مثبتة كل 50 سم لإحكام الشد والتعليق."
      ],
      tr: [
        "Yüksek mukavemetli minimum 440g döküm Avrupa vinil branda.",
        "Güneş ışınlarına ve zorlu dış hava şartlarına dayanıklı UV dijital baskı.",
        "Yırtılma ve patlamaları önleyen çift kat dikişli kenarlar.",
        "Kolay germe ve montaj için her 50 cm'de bir paslanmaz kuşgözü kapsül halka."
      ]
    },
    'ROLLUP': {
      ar: [
        "هيكل خارجي من الألومنيوم المؤكسد الخفيف والمتين المقاوم للصدأ.",
        "طباعة على ورق بنر خاص مضاد للالتواء من الأطراف (Anti-curling poster).",
        "دقة طباعة داخلية فائقة 1440 DPI لعرض تفاصيل شعارك بدقة.",
        "حقيبة قماشية مبطنة سميكة مرفقة لسهولة النقل والتخزين الآمن."
      ],
      tr: [
        "Hafif, paslanmaz ve dayanıklı eloksallı alüminyum mekanizma.",
        "Kenarları kesinlikle kıvrılmayan özel roll-up kağıdı baskısı (Anti-curling).",
        "1440 DPI iç mekan fotoğraf kalitesinde hassas dijital baskı.",
        "Güvenli taşıma ve saklama için dolgulu kalın kumaş çanta dahil."
      ]
    },
    'DTF-UV': {
      ar: [
        "طباعة كريستال بارزة ثلاثية الأبعاد ذات ملمس فخم وبارز ولمعان شديد.",
        "سهولة الاستخدام باللصق ونقل التصميم بضغط اليد بدون حرارة أو ماء.",
        "قوة التصاق خارقة على الأكواب، الزجاج، البلاستيك، الخشب، والمقاهي.",
        "مقاومة كاملة للغسيل المتكرر، الرطوبة، ومواد التنظيف اليومية."
      ],
      tr: [
        "Kabartmalı, 3D dokulu ve lüks cilalı kristal baskı kalitesi.",
        "Isı veya su gerektirmeden, el baskısıyla doğrudan kolay transfer.",
        "Cam, seramik, ahşap, metal ve sert plastik yüzeylerde sökülmez yapışma.",
        "Bulaşık makinesine, yıkanmaya ve günlük çizilmelere karşı üstün direnç."
      ]
    },
    'WIPES': {
      ar: [
        "مغلف خارجي ثلاثي الطبقات مع بطانة ألومنيوم داخلية لحفظ البرودة والرطوبة.",
        "سائل معطر كحولي معتدل ومضاد للحساسية برائحة منعشة وفاخرة.",
        "قماش غير منسوج (Non-woven) ناعم ولطيف على البشرة ولا يتمزق عند الاستخدام.",
        "طباعة شعار مطعمك أو فندقك بجودة عالية وثبات ألوان تام."
      ],
      tr: [
        "Nem korumalı alüminyum iç katmanlı 3 katmanlı ambalaj yapısı.",
        "Hassas ciltler için uygun, alkolsüz ve tazeleyici lüks esans.",
        "Cildi tahriş etmeyen, yumuşak ve dayanıklı dokuma dışı (non-woven) kumaş.",
        "Gıda ambalajına uygun, dağılmayan yüksek kaliteli logo baskısı."
      ]
    },
    'WAX-PAPER': {
      ar: [
        "ورق مخصص للغذاء سماكة 40 جرام معتمد وصحي 100%.",
        "طبقة حماية عازلة تمنع تسرب وتغلغل الزيوت والدهون والصلصات تماماً.",
        "مقاوم للحرارة المعتدلة، مثالي لتغليف السندويشات والبرجر والمعجنات الساخنة.",
        "طباعة بأحبار نباتية آمنة كلياً وملامسة مباشرة للأطعمة دون أي قلق."
      ],
      tr: [
        "40g gıda temasına uygun, %100 hijyenik sertifikalı sargı kağıdı.",
        "Sıvı, yağ ve sos sızdırmazlığı sağlayan özel bariyer kaplama.",
        "Hamburger, sandviç ve sıcak unlu mamuller için ısıya dayanıklı yapı.",
        "Gıda ile teması güvenli, kokusuz organik bitkisel mürekkep baskısı."
      ]
    }
  };

  if (specsMap[productId]) {
    return isAr ? specsMap[productId].ar : specsMap[productId].tr;
  }

  // Fallbacks by Category ID
  const categorySpecs: Record<number, { ar: string[]; tr: string[] }> = {
    1: { // Design & Branding
      ar: [
        "تصميم ابتكاري مخصص بالكامل يعكس هوية شركتك الفاخرة.",
        "تصدير الملفات بصيغ جاهزة للطباعة والويب (PDF, AI, PNG).",
        "خيارات ألوان وتعديلات غير محدودة حتى نيل الرضا الكامل.",
        "تسليم سريع للملف المصدر مع دليل الألوان والخطوط المستخدمة."
      ],
      tr: [
        "Marka kimliğinizi yansıtan tamamen özgün kurumsal tasarım.",
        "Baskıya hazır yüksek çözünürlüklü format teslimi (PDF, AI, PNG).",
        "Sınırsız revizyon seçeneği ile %100 memnuniyet garantisi.",
        "Renk kodları ve kullanılan font detaylarını içeren teslimat."
      ]
    },
    2: { // Signboards
      ar: [
        "مقاومة تامة لعوامل الطقس والرطوبة والحرارة والشمس المباشرة.",
        "إضاءة LED مدمجة موفرة للطاقة مع عمر افتراضي يفوق 50 ألف ساعة.",
        "هياكل معدنية وأكريليك قوية ومتينة تتحمل الرياح والضغط الخارجي.",
        "قص وتفريغ ليزر دقيق للحواف ومطابقة تامة للمقاسات المطلوبة."
      ],
      tr: [
        "Dış hava koşullarına, neme ve direkt güneş ışığına tam dayanıklılık.",
        "50.000+ saat ömürlü yüksek parlaklıkta enerji tasarruflu LED aydınlatma.",
        "Rüzgara dayanıklı kalın metal konstrüksiyon ve akrilik gövde yapısı.",
        "Milimetrik ölçü uyumu için yüksek hassasiyetli lazer kesim teknolojisi."
      ]
    },
    3: { // Stickers
      ar: [
        "فينيل لاصق قوي يلتصق فوراً وبثبات على كافة الأسطح الناعمة.",
        "طبقة حماية خارجية تمنع الخدش وتحافظ على الألوان من الماء والبهوت.",
        "طباعة ألوان رقمية دقيقة متطابقة بالكامل مع شاشات العرض.",
        "تفريغ وقص دقيق للحواف والشكل (دائري، مربع، مخصص)."
      ],
      tr: [
        "Tüm pürüzsüz yüzeylere güçlü ve kalıcı yapışma özelliği.",
        "Suya, neme ve çizilmelere karşı koruyucu parlak veya mat selefon kaplama.",
        "Dijital baskıda ekran renkleriyle mükemmel uyumluluk oranı.",
        "Daire, kare veya özel şekilli milimetrik yarım kesim (Kiss-cut)."
      ]
    }
  };

  const catSpecs = categorySpecs[catId];
  if (catSpecs) {
    return isAr ? catSpecs.ar : catSpecs.tr;
  }

  // Generic Fallback Specs
  return isAr ? [
    "مقاومة تامة لعوامل الطقس والرطوبة والحرارة.",
    "ألوان طباعة زاهية وعالية الدقة والوضوح (UV & CMYK).",
    "تقنيات قص آلية لضمان تطابق المقاسات بالمليمتر.",
    "مثالي للاستخدام التجاري الطويل الأمد لشركتك."
  ] : [
    "Hava koşullarına, neme ve ısıya tam dayanıklılık.",
    "Canlı renkler, yüksek çözünürlüklü baskı kalitesi (UV & CMYK).",
    "Milimetrik ölçü uyumu için lazer kesim teknolojisi.",
    "Uzun süreli ticari kullanım için ideal."
  ];
};

interface ProductPageProps {
  product: Product;
  lang: Lang;
  addToCart: (item: CartItem) => void;
  setPage: (page: string) => void;
  onOpenProductModal: (p: Product | null) => void;
  prefilledWidth?: string;
  prefilledHeight?: string;
  currentUser: User | null;
  setCurrentUser: (user: User | null) => void;
  favorites?: string[];
  toggleFavorite?: (productId: string) => void;
  previousPage?: string;
  cartCount?: number;
  cart?: CartItem[];
  removeFromCart?: (id: string) => void;
  updateCartQuantity?: (id: string, qty: number) => void;
  isAdminLiveView?: boolean;
  onAdminProductUpdated?: (updatedProduct: Product) => void;
  onCloseAdminLiveView?: () => void;
  onOpenFullAdminEditor?: (product: Product) => void;
}

export const ProductPage: React.FC<ProductPageProps> = React.memo(({
  product: initialProductProp,
  lang,
  addToCart,
  setPage,
  onOpenProductModal,
  prefilledWidth = "",
  prefilledHeight = "",
  currentUser,
  setCurrentUser,
  favorites,
  toggleFavorite,
  previousPage = 'home',
  cartCount = 0,
  cart,
  removeFromCart,
  updateCartQuantity,
  isAdminLiveView = false,
  onAdminProductUpdated,
  onCloseAdminLiveView,
  onOpenFullAdminEditor,
}) => {
  const { formatPrice, currency } = useCurrency();
  const isAr = lang === 'ar';

  // 👑 Strict Separation: Public website ProductPage is 100% customer-only (zero admin toolbars/buttons).
  // All direct in-page editing, drag/drop photo upload, studio naming badges, and save controls render ONLY inside Admin Live View!
  const isAdminUser = Boolean(isAdminLiveView);
  const [liveProduct, setLiveProduct] = useState<Product>(initialProductProp);
  const [isAdminEditMode, setIsAdminEditMode] = useState<boolean>(false);
  const [hasUnsavedAdminChanges, setHasUnsavedAdminChanges] = useState<boolean>(false);
  const [isSavingAdminChanges, setIsSavingAdminChanges] = useState<boolean>(false);
  const [adminSaveSuccessMsg, setAdminSaveSuccessMsg] = useState<string>('');
  const [isUploadingAdminMainImage, setIsUploadingAdminMainImage] = useState<boolean>(false);
  const [isAdminDraggingPhoto, setIsAdminDraggingPhoto] = useState<boolean>(false);
  const [isBottomSpecsAdminOpen, setIsBottomSpecsAdminOpen] = useState<boolean>(false);
  const lastSyncedProductIdRef = useRef<string | null>(initialProductProp?.id || null);

  useEffect(() => {
    if (!initialProductProp) return;
    const isDifferentProduct = lastSyncedProductIdRef.current !== initialProductProp.id;
    if (isDifferentProduct) {
      lastSyncedProductIdRef.current = initialProductProp.id;
      setLiveProduct(initialProductProp);
      setHasUnsavedAdminChanges(false);
    } else if (!hasUnsavedAdminChanges) {
      setLiveProduct(initialProductProp);
    }
  }, [initialProductProp, hasUnsavedAdminChanges]);

  const product = liveProduct || initialProductProp;

  const updateLiveField = <K extends keyof Product>(field: K, value: Product[K]) => {
    setLiveProduct(prev => ({
      ...(prev || initialProductProp),
      [field]: value
    }));
    setHasUnsavedAdminChanges(true);
  };

  const [isDistributingPhoto, setIsDistributingPhoto] = useState<boolean>(false);

  const quantityVariantsInfo = useMemo(
    () => getProductQuantityVariantsInfo(product, isAr),
    [product, isAr]
  );

  const quantitySiblingProducts = useMemo(
    () => (isAdminUser && product ? findQuantitySiblingProducts(product, PRODUCTS_DB) : []),
    [isAdminUser, product]
  );

  const sameModelDifferentSizeProducts = useMemo(
    () => (isAdminUser && product ? findSameModelDifferentSizeProducts(product, PRODUCTS_DB) : []),
    [isAdminUser, product]
  );

  const applyUnifiedMainImage = (nextMainUrl: string, nextGallery?: string[]) => {
    setLiveProduct((prev) => {
      const base = prev || initialProductProp;
      const synced = syncImageAcrossQuantityVariants(base, nextMainUrl, nextGallery);
      return synced;
    });
    setHasUnsavedAdminChanges(true);
  };

  const handleAdminUploadImageFiles = async (rawFiles: FileList | File[], makeFirstMain = true) => {
    const files = Array.from(rawFiles || []).filter(
      (f) => f && (f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i.test(f.name))
    );
    if (files.length === 0) return;
    setIsUploadingAdminMainImage(true);
    setAdminSaveSuccessMsg('');
    setActionError('');
    try {
      const base = liveProduct || initialProductProp;
      const existingImages = (
        base.images && base.images.length > 0 ? base.images : base.image ? [base.image] : []
      ).filter((u) => u && !isPlaceholderImage(u) && !u.startsWith('data:image/'));

      const uploadedUrls: string[] = [];
      const assignedStudioNames: string[] = [];
      const uploadedCleanSet = new Set<string>();
      const uploadedStems = new Set<string>();

      for (let idx = 0; idx < files.length; idx++) {
        const file = files[idx];
        const targetSlideIndex = makeFirstMain ? idx : existingImages.length + idx;
        const namingCtx = {
          productId: base.id,
          sku: base.sku,
          categoryId: base.catId,
          subCategoryAr: base.subCatName,
          nameAr: base.nameAr,
          nameTr: base.nameTr,
          slideIndex: targetSlideIndex,
        };
        const uploaded = await uploadProductStudioImage(file, namingCtx);
        assignedStudioNames.push(uploaded.studioFilename);
        uploadedUrls.push(uploaded.url);
        uploadedCleanSet.add(uploaded.cleanPublicPath);
        uploadedStems.add(uploaded.studioFilename.toLowerCase());
      }
      if (uploadedUrls.length === 0) return;

      const filteredExisting = existingImages.filter((u) => {
        const clean = u.split('?')[0].trim();
        if (uploadedCleanSet.has(clean)) return false;
        const baseName = clean.split('/').pop()?.toLowerCase() || '';
        return !uploadedStems.has(baseName);
      });
      const combined = makeFirstMain
        ? Array.from(new Set([...uploadedUrls, ...filteredExisting]))
        : Array.from(new Set([...filteredExisting, ...uploadedUrls]));
      const nextMain = makeFirstMain
        ? uploadedUrls[0] || combined[0] || base.image || ''
        : !base.image || isPlaceholderImage(base.image) || base.image.startsWith('data:image/')
          ? combined[0] || base.image || ''
          : base.image;

      const syncedProduct = syncImageAcrossQuantityVariants(base, nextMain, combined);
      setLiveProduct(syncedProduct);
      setActiveImageIndex(makeFirstMain ? 0 : Math.max(0, combined.length - 1));

      // Persist permanent Cloudinary URL to Firestore, Server Cache & PRODUCTS_DB
      await saveProductToFirestore(syncedProduct);
      const dbIdx = PRODUCTS_DB.findIndex((p) => p.id === syncedProduct.id);
      if (dbIdx !== -1) {
        PRODUCTS_DB[dbIdx] = syncedProduct;
      } else {
        PRODUCTS_DB.unshift(syncedProduct);
      }
      setHasUnsavedAdminChanges(false);
      onAdminProductUpdated?.(syncedProduct);
      window.dispatchEvent(new Event('alaa-products-updated'));
      const namesLabel = assignedStudioNames.join(' ، ');
      setAdminSaveSuccessMsg(
        isAr
          ? `✅ تم رفع الصورة (${namesLabel}) مباشرة إلى Cloudinary وحفظها في المنتج فوراً — بانتظار رفعك لها على Google Drive!`
          : `✅ Görsel (${namesLabel}) doğrudan Cloudinary'ye yüklendi ve ürüne kaydedildi — Google Drive arşivi için hazır!`
      );
      setTimeout(() => setAdminSaveSuccessMsg(''), 7000);
    } catch (err: any) {
      console.error('Admin drag/drop image upload failed:', err);
      setActionError(
        err?.message ||
          (isAr ? '⚠️ تعذر حفظ الصورة في مجلد الاستوديو. تأكد من تسجيل الدخول بحساب المدير.' : '⚠️ Görsel stüdyo klasörüne kaydedilemedi.')
      );
    } finally {
      setIsUploadingAdminMainImage(false);
    }
  };

  // Convert any previously saved raw data:image/ base64 image on this product directly into an official 1200x1200 Studio Catalog file
  const handleMigrateBase64ToStudioCatalog = async (rawDataUrl: string, slideIdx: number) => {
    if (!rawDataUrl || !rawDataUrl.startsWith('data:image/')) return;
    setIsUploadingAdminMainImage(true);
    setAdminSaveSuccessMsg('');
    setActionError('');
    try {
      const base = liveProduct || initialProductProp;
      const namingCtx = {
        productId: base.id,
        sku: base.sku,
        categoryId: base.catId,
        subCategoryAr: base.subCatName,
        nameAr: base.nameAr,
        nameTr: base.nameTr,
        slideIndex: slideIdx,
      };
      const uploaded = await uploadProductStudioImage(rawDataUrl, namingCtx);
      const existingImages = (
        base.images && base.images.length > 0 ? [...base.images] : base.image ? [base.image] : []
      ).map((u) => (u === rawDataUrl ? uploaded.url : u));
      if (!existingImages.includes(uploaded.url)) {
        existingImages.unshift(uploaded.url);
      }
      const nextMain = base.image === rawDataUrl || slideIdx === 0 ? uploaded.url : base.image || uploaded.url;
      const syncedProduct = syncImageAcrossQuantityVariants(base, nextMain, existingImages);
      setLiveProduct(syncedProduct);
      await saveProductToFirestore(syncedProduct);
      const dbIdx = PRODUCTS_DB.findIndex((p) => p.id === syncedProduct.id);
      if (dbIdx !== -1) {
        PRODUCTS_DB[dbIdx] = syncedProduct;
      }
      setHasUnsavedAdminChanges(false);
      onAdminProductUpdated?.(syncedProduct);
      window.dispatchEvent(new Event('alaa-products-updated'));
      setAdminSaveSuccessMsg(
        isAr
          ? `✅ تم تحويل الصورة ورفعها مباشرة إلى Cloudinary باسم (${uploaded.studioFilename}) وحفظها في المنتج — بانتظار رفعك لها على Google Drive!`
          : `✅ Görsel (${uploaded.studioFilename}) Cloudinary'ye yüklendi ve kaydedildi — Google Drive için hazır!`
      );
      setTimeout(() => setAdminSaveSuccessMsg(''), 7000);
    } catch (err: any) {
      setActionError(err?.message || (isAr ? '⚠️ تعذر تحويل الصورة إلى ملف الاستوديو.' : '⚠️ Görsel dönüştürülemedi.'));
    } finally {
      setIsUploadingAdminMainImage(false);
    }
  };

  const handleDistributeImageToSiblings = async (targets: Product[], label: string) => {
    const activeUrl = (product?.image || imagesList[0] || '').trim();
    if (!activeUrl || isPlaceholderImage(activeUrl) || targets.length === 0) return;
    setIsDistributingPhoto(true);
    setAdminSaveSuccessMsg('');
    try {
      const gallery = (product.images || []).filter((u) => u && !isPlaceholderImage(u));
      const updatedBatch: Product[] = targets.map((t) =>
        syncImageAcrossQuantityVariants(t, activeUrl, gallery.length > 0 ? gallery : [activeUrl])
      );
      await saveProductsBatchToFirestore(updatedBatch);
      for (const up of updatedBatch) {
        const idx = PRODUCTS_DB.findIndex((p) => p.id === up.id);
        if (idx !== -1) PRODUCTS_DB[idx] = up;
      }
      window.dispatchEvent(new Event('alaa-products-updated'));
      setAdminSaveSuccessMsg(
        isAr
          ? `✅ تم تعميم الصورة بنجاح على ${updatedBatch.length} منتج (${label}) وجميع أعدادها!`
          : `✅ Görsel ${updatedBatch.length} ürüne (${label}) başarıyla uygulandı!`
      );
      setTimeout(() => setAdminSaveSuccessMsg(''), 4500);
    } catch (err) {
      console.error('Failed to distribute image to siblings:', err);
      setActionError(isAr ? '⚠️ تعذّر تعميم الصورة على المنتجات المطابقة.' : '⚠️ Görsel dağıtılamadı.');
    } finally {
      setIsDistributingPhoto(false);
    }
  };

  const handleSaveAdminLiveProduct = async () => {
    if (!product) return;
    setIsSavingAdminChanges(true);
    setAdminSaveSuccessMsg('');
    try {
      const baseCleaned: Product = {
        ...product,
        nameAr: (product.nameAr || '').trim() || 'منتج بدون اسم',
        nameTr: (product.nameTr || '').trim() || (product.nameAr || '').trim() || 'Ürünsüz',
        price: Number(product.price) || 0,
        prepTime: product.prepTime || product.productionDuration || undefined,
        productionDuration: product.prepTime || product.productionDuration || undefined,
      };
      const cleanedProduct = syncImageAcrossQuantityVariants(
        baseCleaned,
        baseCleaned.image || '',
        baseCleaned.images
      );
      await saveProductToFirestore(cleanedProduct);
      const dbIdx = PRODUCTS_DB.findIndex(p => p.id === cleanedProduct.id);
      if (dbIdx !== -1) {
        PRODUCTS_DB[dbIdx] = cleanedProduct;
      } else {
        PRODUCTS_DB.unshift(cleanedProduct);
      }
      setLiveProduct(cleanedProduct);
      setHasUnsavedAdminChanges(false);
      onAdminProductUpdated?.(cleanedProduct);
      window.dispatchEvent(new Event('alaa-products-updated'));
      setAdminSaveSuccessMsg(isAr ? 'تم حفظ التعديلات وتحديث المتجر فوراً بنجاح!' : 'Değişiklikler mağazada anında kaydedildi!');
      setTimeout(() => setAdminSaveSuccessMsg(''), 4000);
    } catch (err) {
      console.error('Failed to save live product changes:', err);
      setActionError(isAr ? '⚠️ حدث خطأ أثناء حفظ تعديلات المنتج.' : '⚠️ Ürün kaydedilirken hata oluştu.');
    } finally {
      setIsSavingAdminChanges(false);
    }
  };

  const [aiLoadingField, setAiLoadingField] = useState<string | null>(null);

  const handleAiEnhanceField = async (fieldKey: string, currentVal?: string) => {
    if (!isAdminUser) return;
    setAiLoadingField(fieldKey);
    setAdminSaveSuccessMsg('');
    try {
      const res = await authFetch('/api/ai/enhance-product-field', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          field: fieldKey,
          currentText: currentVal || '',
          productName: product?.nameAr || product?.nameTr || '',
          category: (product as any)?.category || product?.subCatName || '',
          material: product?.material || '',
          ebat: product?.ebat || ''
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'فشلت معالجة الحقل بالذكاء الاصطناعي');

      if (fieldKey === 'fullProductPage') {
        if (data.data) {
          const d = data.data;
          if (d.descAr) updateLiveField('descAr', d.descAr);
          if (d.expandedDescAr) updateLiveField('expandedDescAr', d.expandedDescAr);
          if (d.expandedDescTr) updateLiveField('expandedDescTr', d.expandedDescTr);
          if (d.specifications) updateLiveField('specifications', d.specifications);
          if (d.fileInstructions) updateLiveField('fileInstructions', d.fileInstructions);
          if (d.careInstructions) updateLiveField('careInstructions', d.careInstructions);
          if (d.safetyInfo) updateLiveField('safetyInfo', d.safetyInfo);
          if (d.warrantyPolicy) updateLiveField('warrantyPolicy', d.warrantyPolicy);
          if (d.salesInfo) updateLiveField('salesInfo', d.salesInfo);
        }
      } else if (fieldKey === 'allTechnicalSpecs') {
        if (data.data) {
          if (data.data.specifications) updateLiveField('specifications', data.data.specifications);
          if (data.data.fileInstructions) updateLiveField('fileInstructions', data.data.fileInstructions);
          if (data.data.shippingInfo) updateLiveField('shippingInfo', data.data.shippingInfo);
        }
      } else if (data.text) {
        updateLiveField(fieldKey as keyof Product, data.text);
      }
      setAdminSaveSuccessMsg(isAr ? `✨ تم توليد وتدقيق محتوى (${fieldKey === 'fullProductPage' ? 'كافة معلومات الصفحة' : fieldKey}) بالذكاء الاصطناعي بنجاح!` : `✨ AI metni üretildi!`);
      setTimeout(() => setAdminSaveSuccessMsg(''), 4000);
    } catch (err: any) {
      console.error('[AI Enhance Error]', err);
      setActionError(err.message || (isAr ? 'فشل توليد النص بالذكاء الاصطناعي' : 'AI oluşturma başarısız'));
      setTimeout(() => setActionError(''), 4000);
    } finally {
      setAiLoadingField(null);
    }
  };

  // Safe product fallback to prevent any crash if product or Firestore document is empty/malformed
  const safeProduct: Product = product || {
    id: 'DEFAULT-PRODUCT',
    catId: 1,
    nameAr: 'منتج طباعة مخصص',
    nameTr: 'Özel Baskı Ürünü',
    descAr: 'منتج طباعة مخصص عالي الجودة',
    descTr: 'Özel yüksek kaliteli baskı ürünü',
    price: 150,
    image: defaultPrintFallbackImg,
    pricingMode: 'unit',
    variants: []
  };

  // Image Gallery & Video & Template Modal States
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isImageLightboxOpen, setIsImageLightboxOpen] = useState(false);
  const [isVideoModalOpen, setIsVideoModalOpen] = useState(false);

  useEffect(() => {
    if (!isImageLightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsImageLightboxOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isImageLightboxOpen]);
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [isDesignSectionOpen, setIsDesignSectionOpen] = useState(false);
  const [isUploadImageModalOpen, setIsUploadImageModalOpen] = useState(false);
  const [extraImageUrl, setExtraImageUrl] = useState('');
  const [customGalleryImages, setCustomGalleryImages] = useState<string[]>([]);
  const [selectedPackagingType, setSelectedPackagingType] = useState<string>('كرتين ملصوقين');
  const [selectedMaterialType, setSelectedMaterialType] = useState<string>('');
  const [selectedDimensionType, setSelectedDimensionType] = useState<string>('');
  const [selectedPackQty, setSelectedPackQty] = useState<string>('');
  const [selectedFinishType, setSelectedFinishType] = useState<string>('سلفان مطفي فاخر');
  const [selectedClothingSize, setSelectedClothingSize] = useState<string>('L');
  const [isOptionsDropdownOpen, setIsOptionsDropdownOpen] = useState(false);
  const [addedCrossSellId, setAddedCrossSellId] = useState<string | null>(null);
  const [downloadStatus, setDownloadStatus] = useState<string>('');

  // Mobile touch swipe handlers for product image gallery
  const touchStartX = useRef<number | null>(null);
  const touchEndX = useRef<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.targetTouches[0].clientX;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.targetTouches[0].clientX;
  };

  const handleTouchEnd = () => {
    if (touchStartX.current === null || touchEndX.current === null) return;
    const distance = touchStartX.current - touchEndX.current;
    if (Math.abs(distance) > 40 && imagesList.length > 1) {
      if (distance > 0) {
        // Swipe left -> Next image
        setActiveImageIndex((prev) => (prev + 1) % imagesList.length);
      } else {
        // Swipe right -> Previous image
        setActiveImageIndex((prev) => (prev - 1 + imagesList.length) % imagesList.length);
      }
    }
    touchStartX.current = null;
    touchEndX.current = null;
  };

  // Real uploaded images + dedicated per-variant branded photos (excludes placeholder SVGs)
  const realImagesList = React.useMemo(() => {
    const list: string[] = [];
    const pushNormalized = (rawUrl?: string | null) => {
      if (!rawUrl || isPlaceholderImage(rawUrl)) return;
      const resolved = resolveCloudinaryCatalogUrl(rawUrl) || rawUrl;
      if (resolved && !isPlaceholderImage(resolved)) {
        list.push(resolved);
      }
    };

    if (safeProduct.images && safeProduct.images.length > 0) {
      for (const u of safeProduct.images) {
        pushNormalized(u);
      }
    } else if (safeProduct.image && !isPlaceholderImage(safeProduct.image)) {
      pushNormalized(safeProduct.image);
    } else {
      const brandedDefault = getProductDefaultImage(safeProduct);
      pushNormalized(brandedDefault);
    }

    const alaaHouseSample = resolveAlaaHouseSamplePhoto(safeProduct);
    pushNormalized(alaaHouseSample);

    if (Array.isArray(safeProduct.variants)) {
      for (const v of safeProduct.variants) {
        const vp = resolveVariantBrandedPhoto(safeProduct, v);
        pushNormalized(vp);
      }
    }
    if (customGalleryImages.length > 0) {
      for (const u of customGalleryImages) {
        pushNormalized(u);
      }
    }
    return Array.from(new Set(list.filter(Boolean)));
  }, [safeProduct, customGalleryImages]);

  // Dynamic Image List for product gallery (authentic uploaded images only; clean studio placeholder if none yet)
  const imagesList = React.useMemo(() => {
    return realImagesList.length > 0 ? realImagesList : [NO_IMAGE_PLACEHOLDER_SVG];
  }, [realImagesList]);

  // Keyboard ArrowLeft / ArrowRight navigation for product gallery (and Escape to close lightbox)
  useEffect(() => {
    if (imagesList.length <= 1 && !isImageLightboxOpen) return;

    const handleGalleryKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }

      if (e.key === 'Escape' && isImageLightboxOpen) {
        setIsImageLightboxOpen(false);
        return;
      }

      if (imagesList.length <= 1) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setActiveImageIndex((prev) =>
          isAr
            ? (prev - 1 + imagesList.length) % imagesList.length
            : (prev + 1) % imagesList.length
        );
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setActiveImageIndex((prev) =>
          isAr
            ? (prev + 1) % imagesList.length
            : (prev - 1 + imagesList.length) % imagesList.length
        );
      }
    };

    window.addEventListener('keydown', handleGalleryKeyDown);
    return () => window.removeEventListener('keydown', handleGalleryKeyDown);
  }, [imagesList.length, isImageLightboxOpen, isAr]);

  // Area Dimensions Popup Modal State
  const [isDimensionsModalOpen, setIsDimensionsModalOpen] = useState(false);
  const widthInputRef = useRef<HTMLInputElement>(null);
  const heightInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isDimensionsModalOpen) {
      setTimeout(() => {
        widthInputRef.current?.focus();
      }, 120);
    }
  }, [isDimensionsModalOpen]);
  
  // Rating states
  const [ratingData, setRatingData] = useState(() => getProductRatingData(safeProduct.id, lang, safeProduct));
  const [userRating, setUserRating] = useState(5);
  const [userComment, setUserComment] = useState("");
  const [userName, setUserName] = useState("");
  const [ratingSuccess, setRatingSuccess] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [actionError, setActionError] = useState("");

  // Ask Question to Manager / Admin Modal state
  const [isAskManagerOpen, setIsAskManagerOpen] = useState(false);
  const [managerQuestionText, setManagerQuestionText] = useState("");
  const [managerQuestionSent, setManagerQuestionSent] = useState(false);

  // 🎁 Digital 7-Day Free Trial (0 ₺) Direct Activation Modal (Bypasses Payment Gateway)
  const [isTrialModalOpen, setIsTrialModalOpen] = useState(false);
  const [trialName, setTrialName] = useState(currentUser?.name || "");
  const [trialPhone, setTrialPhone] = useState(currentUser?.phone || "");
  const [trialEmail, setTrialEmail] = useState(currentUser?.email || "");
  const [trialSubmitting, setTrialSubmitting] = useState(false);
  const [trialError, setTrialError] = useState("");
  const [trialSuccess, setTrialSuccess] = useState<{ orderId: string; expiryDate: string } | null>(null);

  // Trendyol UI Interactive Modals
  const [isReviewFormOpen, setIsReviewFormOpen] = useState(false);
  const [isSafetyModalOpen, setIsSafetyModalOpen] = useState(false);
  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false);
  const [feedbackText, setFeedbackText] = useState("");
  const [feedbackSent, setFeedbackSent] = useState(false);

  // Layout tabs: specifications vs details vs description vs instructions vs reviews
  const [activeTab, setActiveTab] = useState<'specs' | 'details' | 'description' | 'instructions' | 'reviews'>('specs');
  const [activeStickyAnchor, setActiveStickyAnchor] = useState<'details' | 'reviews' | 'similar' | 'viewed'>('details');
  const [openReviewFormSignal, setOpenReviewFormSignal] = useState(0);

  // Smooth scroll helper that clears the fixed navbar + sticky product bar
  const scrollToProductSection = (
    primaryId: string,
    fallbackId?: string,
    anchorKey?: 'details' | 'reviews' | 'similar' | 'viewed'
  ) => {
    if (anchorKey) setActiveStickyAnchor(anchorKey);
    const el = document.getElementById(primaryId) || (fallbackId ? document.getElementById(fallbackId) : null);
    if (!el) return;
    const headerHeight = parseInt(
      getComputedStyle(document.documentElement).getPropertyValue('--header-height') || '76',
      10
    ) || 76;
    const stickyBarOffset = window.innerWidth >= 768 ? 64 : 16;
    const targetTop = Math.max(0, el.getBoundingClientRect().top + window.scrollY - headerHeight - stickyBarOffset);
    window.scrollTo({ top: targetTop, behavior: 'smooth' });
  };

  // Sticky bottom bar always visible on product page
  const [showStickyHeader, setShowStickyHeader] = useState(true);
  const [isSideCartCollapsed, setIsSideCartCollapsed] = useState(false);

  useEffect(() => {
    setShowStickyHeader(true);
    const handleScrollSpy = () => {
      const offset = 190;
      const sections: Array<{ key: 'details' | 'reviews' | 'similar' | 'viewed'; id: string }> = [
        { key: 'viewed', id: 'section-shoppers-viewed' },
        { key: 'similar', id: 'section-similar' },
        { key: 'reviews', id: 'product-reviews-section' },
        { key: 'details', id: 'product-description-section' },
      ];
      for (const sec of sections) {
        const node = document.getElementById(sec.id);
        if (node && node.getBoundingClientRect().top <= offset) {
          setActiveStickyAnchor(sec.key);
          return;
        }
      }
      setActiveStickyAnchor('details');
    };
    window.addEventListener('scroll', handleScrollSpy, { passive: true });
    return () => window.removeEventListener('scroll', handleScrollSpy);
  }, [product?.id]);

  // Retrieve current cart items safely
  const cartItems = cart || (() => {
    try {
      const saved = localStorage.getItem('alaa_cart');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  })();
  const totalCartAmount = cartItems.reduce((sum: number, item: any) => sum + (Number(item.price) || 0), 0);

  // Variant selection
  const [selectedVariant, setSelectedVariant] = useState<any>(
    safeProduct.variants && safeProduct.variants.length > 0 ? safeProduct.variants[0] : null
  );
  const [isAllVariantsExpanded, setIsAllVariantsExpanded] = useState(false);

  const activeVariantPhoto = React.useMemo(
    () => resolveVariantBrandedPhoto(safeProduct, selectedVariant),
    [safeProduct, selectedVariant]
  );

  useEffect(() => {
    if (!activeVariantPhoto || isQuantityOnlyVariant(selectedVariant, safeProduct)) return;
    const idx = imagesList.indexOf(activeVariantPhoto);
    if (idx >= 0) {
      setActiveImageIndex(idx);
    }
  }, [activeVariantPhoto, selectedVariant, safeProduct, imagesList]);

  // Extra Details (sales info, max order, warranty, origin TR, care, safety) & Rich Concept Breakdown
  const productExtraDetails = useMemo(() => getProductExtraDetails(safeProduct, selectedVariant, lang), [safeProduct, selectedVariant, lang]);
  const productConceptBreakdown = useMemo(() => getProductConceptBreakdown(safeProduct, selectedVariant, lang), [safeProduct, selectedVariant, lang]);

  // 🌟 Universal Smart Product Logic & Adaptable UI Values
  const isDigital = isDigitalProduct(safeProduct);
  const isFieldInstallationService =
    Number(safeProduct.catId) === 26 ||
    String(safeProduct.sku || safeProduct.id || '').toUpperCase().startsWith('SERV-');
  const displayMaterial = isDigital ? '' : getProductMaterial(safeProduct, selectedVariant, lang);
  const displayEbat = isDigital ? '' : getProductEbat(safeProduct, selectedVariant, lang);
  const displayProductionDuration = getProductProductionDuration(safeProduct, selectedVariant, lang);
  const activeUnitNote = selectedVariant?.unitNote || selectedVariant?.nameAr || selectedVariant?.nameTr || safeProduct.unitNote || safeProduct.note || '';
  const qtyRule = getProductQuantityRule(activeUnitNote, safeProduct.unitNote || safeProduct.note || '');
  const devDirectives = useMemo(() => parseProductDevNotesDirectives(safeProduct), [safeProduct]);
  const effectivePricingMode = isMeterBasedProduct(safeProduct, selectedVariant) || devDirectives.enableAreaCalculator ? 'area' : 'unit';

  const technicalSpecifications = useMemo(() => getProductSpecificationsList(safeProduct, selectedVariant, lang), [safeProduct, selectedVariant, lang]);
  const fileInstructions = useMemo(() => getProductFileInstructions(safeProduct, selectedVariant, lang), [safeProduct, selectedVariant, lang]);
  const shippingInfo = useMemo(
    () => (isDigital || isFieldInstallationService ? null : getProductShippingInfo(safeProduct, selectedVariant, lang)),
    [isDigital, isFieldInstallationService, safeProduct, selectedVariant, lang]
  );

  // 🔄 Live catalog sync tick so editing any SERV-* installation price/minArea in Admin Excel
  // immediately updates the Checkbox Add-on across all Umbrella 1 product pages!
  const [catalogSyncTick, setCatalogSyncTick] = useState(0);
  useEffect(() => {
    const onCatalogSync = () => setCatalogSyncTick((t) => t + 1);
    window.addEventListener('alaa-products-updated', onCatalogSync);
    return () => window.removeEventListener('alaa-products-updated', onCatalogSync);
  }, []);

  // 🛠️ Umbrella 1 Field Installation Checkbox Add-on state
  const [includeInstallAddon, setIncludeInstallAddon] = useState(false);
  const [selectedInstallSku, setSelectedInstallSku] = useState<string>('');
  const [manualInstallArea, setManualInstallArea] = useState<string>('');

  const isWearableApparelProduct = devDirectives.enableSizes;
  const [selectedDevColor, setSelectedDevColor] = useState<string>(() => devDirectives.colorOptions[0]?.code || 'أبيض');
  const [customEngravingText, setCustomEngravingText] = useState<string>('');

  // Quantity always starts at 1 (1 pack = 1000 pieces for fixed packs, or 1 unit)
  const [quantity, setQuantity] = useState(1);

  // Keep quantity >= 1 when variant/product changes
  useEffect(() => {
    if (quantity < 1) {
      setQuantity(1);
    }
  }, [safeProduct.id, selectedVariant?.id]);

  // Area Calculator states (if pricing mode is area)
  const [width, setWidth] = useState(prefilledWidth || "100");
  const [height, setHeight] = useState(prefilledHeight || "100");
  const [hasBleed, setHasBleed] = useState(false);
  const [calcNote, setCalcNote] = useState("");

  // 🎨 Custom Design states
  const [designOption, setDesignOption] = useState<'upload' | 'request_service'>('upload');
  const [designRequestNotes, setDesignRequestNotes] = useState("");
  const [isCustomDesignOpen, setIsCustomDesignOpen] = useState(false);
  const [customFileName, setCustomFileName] = useState("");

  // Delivery destination address state (reads from user profile or explicitly saved choice; empty if customer hasn't selected an address)
  const [destinationCity, setDestinationCity] = useState<string>(() => {
    if (currentUser?.city) return currentUser.city;
    try {
      const savedCity = localStorage.getItem('alaa_selected_city');
      if (savedCity) return savedCity;
      const storedUser = localStorage.getItem('alaa_logged_in_user');
      if (storedUser) {
        const parsed = JSON.parse(storedUser);
        if (parsed?.city) return parsed.city;
      }
    } catch (_) {}
    return '';
  });
  const [destinationDistrict, setDestinationDistrict] = useState<string>(() => {
    if (currentUser?.district) return currentUser.district;
    try {
      const savedDistrict = localStorage.getItem('alaa_selected_district');
      if (savedDistrict) return savedDistrict;
      const storedUser = localStorage.getItem('alaa_logged_in_user');
      if (storedUser) {
        const parsed = JSON.parse(storedUser);
        if (parsed?.district) return parsed.district;
      }
    } catch (_) {}
    return '';
  });

  useEffect(() => {
    if (currentUser?.city) {
      setDestinationCity(currentUser.city);
      setDestinationDistrict(currentUser.district || '');
    }
  }, [currentUser?.city, currentUser?.district]);

  const [isCitySelectorOpen, setIsCitySelectorOpen] = useState(false);
  const [isKdvModalOpen, setIsKdvModalOpen] = useState(false);

  // 💎 Master Commercial Settings Dynamic Sync (Admin Controlled in Firestore)
  const { settings: commercialSettings } = useCommercialSettings();
  const designFeeInfo = getDesignServiceFeeInfo(commercialSettings, isAr);

  // Dynamic destination country from user profile or saved preference
  const destinationCountry = useMemo(() => {
    try {
      const savedCountry = localStorage.getItem('alaa_selected_country');
      if (savedCountry) return savedCountry;
      if (currentUser?.phone) {
        if (currentUser.phone.startsWith('+966') || currentUser.phone.startsWith('00966')) return 'SA';
        if (currentUser.phone.startsWith('+971') || currentUser.phone.startsWith('00971')) return 'AE';
        if (currentUser.phone.startsWith('+974') || currentUser.phone.startsWith('00974')) return 'QA';
        if (currentUser.phone.startsWith('+965') || currentUser.phone.startsWith('00965')) return 'KW';
        if (currentUser.phone.startsWith('+20') || currentUser.phone.startsWith('0020')) return 'EG';
      }
    } catch (_) {}
    return 'TR';
  }, [currentUser]);

  // Clean price display: hide "/ م²" unit suffix and "(سعر المتر المربع: ...)" subtext per merchant preference
  const unitLabel = '';

  const pricePerPiece = useMemo(() => {
    const baseP = selectedVariant?.price || safeProduct.price || 150;
    if (effectivePricingMode === 'area') {
      return baseP;
    }
    if (qtyRule.isFixedPack && qtyRule.minQuantity > 0) {
      return baseP / qtyRule.minQuantity;
    }
    return baseP;
  }, [effectivePricingMode, qtyRule, selectedVariant, safeProduct.price]);

  const pricePerUnitSubtext: string | null = null;

  // Dynamic calculation: Total delivery time = Production Days + Transit Days (Weekend-Aware: Arab skips Fridays, TR/Western skips Saturdays & Sundays)
  const shippingCalculation = useMemo(() => {
    const rawDuration = displayProductionDuration || safeProduct.productionDuration || safeProduct.prepTime || '';
    const res = calculateBusinessDeliveryDate(rawDuration, destinationCity || 'Mersin', destinationCountry);
    const city = (destinationCity || 'Mersin').toLowerCase();
    const isMersin = city.includes('mersin') || city.includes('مرسين') || city.includes('ميرسين');

    const prodDaysText = isAr 
      ? `${res.productionDays} أيام عمل` 
      : `${res.productionDays} iş günü`;

    const transitDaysText = isMersin
      ? (isAr ? '1 يوم عمل (داخل مرسين)' : '1 iş günü (Mersin içi)')
      : (res.isArabCountry || destinationCountry !== 'TR')
        ? (isAr ? '3 أيام عمل (شحن دولي)' : '3 iş günü (Uluslararası)')
        : (isAr ? '2 أيام عمل (خارج مرسين)' : '2 iş günü (Mersin dışı)');

    const totalDeliveryText = isAr 
      ? `${res.totalBusinessDays} أيام عمل`
      : `${res.totalBusinessDays} iş günü`;

    return {
      prodDaysText,
      transitDaysText,
      totalDeliveryText,
      productionDays: res.productionDays,
      transitDays: res.transitDays,
      totalBusinessDays: res.totalBusinessDays,
      deliveryDateText: isAr ? res.formattedDateAr : res.formattedDateTr,
      isMersin,
      isArabCountry: res.isArabCountry,
      skippedDayName: isAr ? res.skippedDayNameAr : res.skippedDayNameTr
    };
  }, [destinationCity, destinationCountry, displayProductionDuration, safeProduct.productionDuration, safeProduct.prepTime, isAr]);
  const [customFileData, setCustomFileData] = useState("");
  const [uploadedFileObj, setUploadedFileObj] = useState<File | null>(null);
  const [customNote, setCustomNote] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleUploadFile = async (file: File) => {
    if (!currentUser) {
      setActionError(isAr ? "⚠️ يرجى تسجيل الدخول أولاً للتمكن من رفع ملفات التصميم." : "⚠️ Dosya yükleyebilmek için lütfen önce giriş yapın.");
      return;
    }
    setCustomFileName(file.name);
    setUploadedFileObj(file);
    setIsUploading(true);
    try {
      const fileExtension = file.name.split('.').pop() || '';
      // Generate unique UUID for filename
      const uuid = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
      });
      const uniqueFileName = `${uuid}.${fileExtension}`;

      const downloadUrl = await uploadToCloudinary(file, { folder: 'design_requests', filename: uniqueFileName });
      setCustomFileData(downloadUrl);
    } catch (err) {
      console.error("Storage upload failed, fallback to base64", err);
      const reader = new FileReader();
      reader.onload = (event) => {
        setCustomFileData(event.target?.result as string || "");
      };
      reader.readAsDataURL(file);
    } finally {
      setIsUploading(false);
    }
  };

  const handleCustomFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleUploadFile(file);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleUploadFile(file);
    }
  };

  // Update selected variant & reset product-specific states when product changes
  useEffect(() => {
    if (product.variants && product.variants.length > 0) {
      setSelectedVariant(product.variants[0]);
    } else {
      setSelectedVariant(null);
    }
    // Always reset measurements to initial defaults or prefilled values for this specific product
    setWidth(prefilledWidth || "100");
    setHeight(prefilledHeight || "100");
    setCalcNote("");
    setDesignOption('upload');
    setCustomFileName("");
    setCustomFileData("");
    setUploadedFileObj(null);
    setDesignRequestNotes("");
    setRatingData(getProductRatingData(product.id, lang, product));
    setQuantity(1);
    setRatingSuccess(false);
    setUserComment("");
    setUserName("");
    // Scroll to top of page immediately on product switch for snappy navigation (skip window scroll inside Admin Live View overlay to preserve catalog table scroll)
    if (!isAdminLiveView) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [product, lang, isAdminLiveView]);

  useEffect(() => {
    const refreshRatings = () => setRatingData(getProductRatingData(product.id, lang, product));
    window.addEventListener('rating-updated', refreshRatings);
    return () => window.removeEventListener('rating-updated', refreshRatings);
  }, [product, lang]);

  // Sync state with prefilled values
  useEffect(() => {
    if (prefilledWidth) setWidth(prefilledWidth);
    if (prefilledHeight) setHeight(prefilledHeight);
  }, [prefilledWidth, prefilledHeight]);

  // Auto select first variant if available
  useEffect(() => {
    if (safeProduct.variants && safeProduct.variants.length > 0 && !selectedVariant) {
      setSelectedVariant(safeProduct.variants[0]);
    }
  }, [safeProduct]);

  // Calculate price with reliable numeric parsing
  const parseNumericPrice = (val: any): number => {
    if (typeof val === 'number' && !isNaN(val)) return val;
    if (typeof val === 'string') {
      const cleaned = val.replace(/[^\d.]/g, '');
      const n = parseFloat(cleaned);
      if (!isNaN(n)) return n;
    }
    return 0;
  };

  // Digital Live Demo & Subscription Variant Helpers
  const liveDemoUrl = getProductDemoUrl(safeProduct);
  const selectedSubscriptionDays = getSubscriptionDurationDays(selectedVariant, safeProduct);
  const selectedIsFreeTrial = isFreeTrialVariant(selectedVariant, safeProduct);
  const previewExpiryDate = selectedSubscriptionDays > 0 ? computeSubscriptionExpiryDate(selectedSubscriptionDays) : '';

  const openFreeTrialModal = () => {
    setTrialError("");
    setTrialSuccess(null);
    if (!trialName && currentUser?.name) setTrialName(currentUser.name);
    if (!trialPhone && currentUser?.phone) setTrialPhone(currentUser.phone);
    if (!trialEmail && currentUser?.email) setTrialEmail(currentUser.email);
    setIsTrialModalOpen(true);
  };

  const handleSubmitFreeTrial = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrialError("");

    const cleanName = trialName.trim();
    const cleanPhone = trialPhone.trim();
    const cleanEmail = trialEmail.trim().toLowerCase();

    if (cleanName.length < 2) {
      setTrialError(isAr ? 'يرجى إدخال الاسم الكامل.' : 'Lütfen adınızı ve soyadınızı girin.');
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 8) {
      setTrialError(isAr ? 'يرجى إدخال رقم هاتف / واتساب صحيح.' : 'Lütfen geçerli bir telefon / WhatsApp numarası girin.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setTrialError(isAr ? 'يرجى إدخال بريد إلكتروني صحيح.' : 'Lütfen geçerli bir e-posta adresi girin.');
      return;
    }

    setTrialSubmitting(true);
    try {
      const res = await authFetch('/api/orders/digital-trial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: cleanName,
          customerPhone: cleanPhone,
          customerEmail: cleanEmail,
          productId: safeProduct.id,
          variantId: selectedVariant?.id || selectedVariant?.sku || '',
          note: calcNote.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setTrialError(
          data?.error ||
            (isAr ? 'تعذر تفعيل التجربة المجانية حالياً. يرجى المحاولة مرة أخرى.' : 'Ücretsiz deneme şu anda başlatılamadı.')
        );
        return;
      }
      setTrialSuccess({
        orderId: String(data.orderId || ''),
        expiryDate: String(data.expiry_date || previewExpiryDate),
      });
    } catch {
      setTrialError(
        isAr ? 'حدث خطأ في الاتصال بالخادم. يرجى المحاولة مرة أخرى.' : 'Sunucu bağlantı hatası. Lütfen tekrar deneyin.'
      );
    } finally {
      setTrialSubmitting(false);
    }
  };

  const getBasePrice = () => {
    if (selectedIsFreeTrial) return 0;
    const varP = parseNumericPrice(selectedVariant?.price);
    if (varP > 0) return varP;
    if (safeProduct.variants && safeProduct.variants.length > 0) {
      for (const v of safeProduct.variants) {
        const vp = parseNumericPrice(v.price);
        if (vp > 0) return vp;
      }
    }
    const prodP = parseNumericPrice(safeProduct.price);
    if (prodP > 0) return prodP;
    return 150; // Fallback to avoid 0 TL bug
  };

  const extractMinArea = (p?: Partial<Product> | null): number => {
    if (!p) return 0;
    const direct = Number((p as any).minArea);
    if (Number.isFinite(direct) && direct > 0) return direct;
    const text = `${p.ebat || ''} ${p.unitNote || ''} ${p.devNotes || ''} ${p.nameAr || ''} ${p.nameTr || ''}`;
    const m = text.match(/(?:min\.?\s*|حد\s*أدنى\s*)(\d+(?:\.\d+)?)\s*(?:m²|m2|م²|متر)/i);
    return m ? parseFloat(m[1]) : 0;
  };

  const basePrice = getBasePrice();
  let finalItemPrice = basePrice;
  let computedArea = 0;
  const standaloneMinArea = effectivePricingMode === 'area' ? extractMinArea(safeProduct) : 0;

  if (effectivePricingMode === 'area') {
    const rawW = parseFloat(width) || 0;
    const rawH = parseFloat(height) || 0;
    // Input in cm -> convert to m2: (w * h) / 10000 (respecting product minArea if set, otherwise minimum 1 m2)
    computedArea = (rawW * rawH) / 10000;
    const minFloor = standaloneMinArea > 1 ? standaloneMinArea : 1;
    const areaForBilling = computedArea > 0 ? Math.max(computedArea, minFloor) : minFloor;
    finalItemPrice = Math.round(basePrice * areaForBilling);
  }

  // Safe alias for finalPrice to prevent any ReferenceError in child components or extensions
  const finalPrice = finalItemPrice;

  // Universal Smart Pricing Rules:
  // 1. Meter-Based: (Width x Height) x Meter Price x Quantity
  // 2. Fixed Package (e.g. 1000 Adet): (Quantity / 1000) x Package Price
  // 3. Single Items: Base Price x Quantity
  // 4. Commercial Rule: Custom Design Service Fee (Admin defined in Firestore. If 0 or empty = FREE)
  const isRequestingCustomDesign = !selectedIsFreeTrial && designOption === 'request_service';
  const designServiceFee = isRequestingCustomDesign ? designFeeInfo.fee : 0;

  let baseTotalCost = 0;
  const effectiveQty = selectedIsFreeTrial ? 1 : Math.max(1, quantity || 1);
  if (effectivePricingMode === 'area') {
    baseTotalCost = finalItemPrice * effectiveQty;
  } else {
    baseTotalCost = Math.round(basePrice * effectiveQty);
  }

  const totalCost = selectedIsFreeTrial ? 0 : (baseTotalCost + designServiceFee);

  // 🛠️ Live-Synced Umbrella 1 Field Installation Add-on Resolver (Reads live prices directly from PRODUCTS_DB!)
  const installAddonOptions = useMemo(() => {
    const curCat = Number(safeProduct.catId);
    const umbrella1ProductCats = [2, 8, 28, 44, 3, 4, 7];
    const pTxt = `${safeProduct.nameAr || ''} ${safeProduct.nameTr || ''} ${safeProduct.subCatName || ''} ${safeProduct.sku || ''}`.toLowerCase();
    const isCarStickerInCat16 = curCat === 16 && /ستيكر|فينيل|ملصق|تغليف|sticker|folyo|kaplama/.test(pTxt);

    if (isFieldInstallationService || (!umbrella1ProductCats.includes(curCat) && !isCarStickerInCat16)) {
      return [] as Product[];
    }

    const findLiveServ = (sku: string): Product | undefined => {
      const target = sku.toUpperCase();
      return PRODUCTS_DB.find(
        (p) =>
          String(p.sku || p.id || '').trim().toUpperCase() === target ||
          String(p.id || '').trim().toUpperCase() === target
      );
    };

    const pickBySkus = (skus: string[]): Product[] => {
      const list: Product[] = [];
      for (const s of skus) {
        const found = findLiveServ(s);
        if (found && !list.some((x) => x.id === found.id)) list.push(found);
      }
      return list;
    };

    if (curCat === 28) {
      return pickBySkus(['SERV-VINIL-YUZ', 'SERV-TAB-STD', 'SERV-TAB-CRANE']);
    }
    if (curCat === 3) {
      if (/سيار|كبوت|araç|car/.test(pTxt)) return pickBySkus(['SERV-CAR-PART']);
      if (/كوملاما|رملي|تغبيش|فيميه|تظليل|kumlama|cam\s*film/.test(pTxt)) return pickBySkus(['SERV-CAM-FILM', 'SERV-FOL-M2']);
      return pickBySkus(['SERV-FOL-M2', 'SERV-CAM-FILM']);
    }
    if (curCat === 7) {
      if (/ورق\s*جدران|ورق\s*حائط|wallpaper|duvar\s*kağıdı/.test(pTxt)) return pickBySkus(['SERV-WALL']);
      if (/كانفاس|كنفاس|canvas|kanvas/.test(pTxt)) return [];
      return pickBySkus(['SERV-FOL-M2']);
    }
    if (isCarStickerInCat16) {
      return pickBySkus(['SERV-CAR-PART']);
    }
    // Cat 2, 8, 44, 4 (Signage, Box Letters, Composite, Rigid UV Boards, Interior Decor)
    if (/بديل\s*الرخام|بديل\s*خشب|خلفي.*تلفزيون|panel|mermerit/.test(pTxt)) {
      return pickBySkus(['SERV-DEC-M2', 'SERV-DEC-TV']);
    }
    if (/حروف\s*بارز|حرف\s*بارز|كومبوزيت|ألكوبوند|kutu\s*harf|kompozit|alucobond/.test(pTxt)) {
      return pickBySkus(['SERV-TAB-COMP', 'SERV-TAB-STD', 'SERV-TAB-CRANE']);
    }
    return pickBySkus(['SERV-TAB-STD', 'SERV-TAB-CRANE', 'SERV-TAB-COMP']);
  }, [safeProduct.id, safeProduct.catId, safeProduct.nameAr, safeProduct.nameTr, safeProduct.subCatName, safeProduct.sku, isFieldInstallationService, catalogSyncTick]);

  useEffect(() => {
    setIncludeInstallAddon(false);
    setSelectedInstallSku(installAddonOptions[0]?.id || '');
    setManualInstallArea('');
  }, [safeProduct.id]);

  useEffect(() => {
    if (installAddonOptions.length > 0 && !installAddonOptions.some((o) => o.id === selectedInstallSku)) {
      setSelectedInstallSku(installAddonOptions[0].id);
    }
  }, [installAddonOptions, selectedInstallSku]);

  const activeInstallService = useMemo(
    () => installAddonOptions.find((o) => o.id === selectedInstallSku) || installAddonOptions[0] || null,
    [installAddonOptions, selectedInstallSku]
  );

  const installAddonCalc = useMemo(() => {
    if (!activeInstallService) {
      return { unitPrice: 0, isArea: false, minArea: 0, enteredArea: 0, billableArea: 0, total: 0 };
    }
    const liveUnitPrice = parseNumericPrice(activeInstallService.price);
    const isArea =
      activeInstallService.pricingMode === 'area' ||
      /m²|m2|متر/i.test(`${activeInstallService.unitNote || ''} ${activeInstallService.ebat || ''}`);
    const minArea = isArea ? Math.max(1, extractMinArea(activeInstallService)) : 0;

    if (!isArea) {
      return {
        unitPrice: liveUnitPrice,
        isArea: false,
        minArea: 0,
        enteredArea: 0,
        billableArea: 0,
        total: Math.round(liveUnitPrice),
      };
    }

    const enteredArea =
      effectivePricingMode === 'area'
        ? Math.max(0, computedArea) * effectiveQty
        : parseFloat(manualInstallArea) || minArea;
    const billableArea = Math.max(enteredArea > 0 ? enteredArea : minArea, minArea);
    return {
      unitPrice: liveUnitPrice,
      isArea: true,
      minArea,
      enteredArea,
      billableArea,
      total: Math.round(liveUnitPrice * billableArea),
    };
  }, [activeInstallService, effectivePricingMode, computedArea, effectiveQty, manualInstallArea]);

  const installAddonTotal = includeInstallAddon && activeInstallService ? installAddonCalc.total : 0;
  const displayedGrandTotal = selectedIsFreeTrial ? 0 : totalCost + installAddonTotal;

  // Handle Add to Cart
  const handleAddToCartClick = () => {
    setActionError("");

    if (selectedIsFreeTrial) {
      openFreeTrialModal();
      return;
    }

    if (effectivePricingMode === 'area') {
      const wNum = parseFloat(width) || 0;
      const hNum = parseFloat(height) || 0;
      if (!wNum || !hNum || wNum <= 0 || hNum <= 0) {
        setIsDimensionsModalOpen(true);
        return;
      }
    }

    executeAddToCart();
  };

  const executeAddToCart = () => {
    let combinedNote = calcNote.trim();
    if (designOption === 'request_service') {
      const designFeeNote = designFeeInfo.isFree
        ? (isAr ? '🎨 [طلب خدمة تصميم احترافي - مجاناً 🎁]' : '🎨 [Alâ Reklam Profesyonel Tasarım - ÜCRETSİZ 🎁]')
        : (isAr ? `🎨 [طلب خدمة تصميم احترافي +${designFeeInfo.fee} TL]` : `🎨 [Alâ Reklam Profesyonel Tasarım +${designFeeInfo.fee} TL]`);
      const fullNote = `${designFeeNote}: ${designRequestNotes.trim() || (isAr ? 'يرجى التواصل عبر المنصة أو الواتساب للتصميم' : 'Platform üzerinden tasarım detayı alınacak')}`;
      combinedNote = combinedNote ? `${fullNote} | ${combinedNote}` : fullNote;
    }

    const safeQty = Math.max(1, quantity || 1);
    const effectiveUnitPrice = safeQty > 0
      ? totalCost / safeQty
      : finalItemPrice;

    const totalPackPieces = safeQty * qtyRule.step;
    const packNote = qtyRule.isFixedPack
      ? (isAr ? `📦 باقة (${totalPackPieces} قطعة)` : `📦 Paket (${totalPackPieces} Adet)`)
      : '';
    const clothingSizeLabel = isWearableApparelProduct
      ? (selectedClothingSize === 'MIX'
          ? (isAr ? '👕 المقاس: تشكيلة مقاسات (يكتب التوزيع في الملاحظات)' : '👕 Beden: Karışık Beden (Notlarda belirtilecek)')
          : (isAr ? `👕 المقاس: ${selectedClothingSize}` : `👕 Beden: ${selectedClothingSize}`))
      : '';
    const devColorLabel = devDirectives.enableColors && selectedDevColor
      ? (isAr ? `🎨 اللون: ${selectedDevColor}` : `🎨 Renk: ${selectedDevColor}`)
      : '';
    const customTextLabel = devDirectives.enableCustomTextInput && customEngravingText.trim()
      ? (isAr ? `✍️ النص المطلوب: ${customEngravingText.trim()}` : `✍️ Yazılacak Metin: ${customEngravingText.trim()}`)
      : '';
    const finalNote = [clothingSizeLabel, devColorLabel, customTextLabel, packNote, combinedNote].filter(Boolean).join(' | ');

    const baseVariantLabel = selectedVariant ? getCleanVariantDisplayLabel(selectedVariant, product, lang) : '';
    const apparelSizeSuffix = isWearableApparelProduct
      ? (selectedClothingSize === 'MIX'
          ? (isAr ? 'مقاسات مشكلة' : lang === 'en' ? 'Mixed Sizes' : 'Karışık Beden')
          : `${isAr ? 'مقاس' : lang === 'en' ? 'Size' : 'Beden'}: ${selectedClothingSize}`)
      : '';
    const colorSuffix = devDirectives.enableColors && selectedDevColor
      ? `${isAr ? 'لون' : lang === 'en' ? 'Color' : 'Renk'}: ${selectedDevColor}`
      : '';
    const finalVariantName = [baseVariantLabel, apparelSizeSuffix, colorSuffix].filter(Boolean).join(' — ') || undefined;

    const item: CartItem = {
      id: `CART-${Date.now()}`,
      productId: product.id,
      productName: isAr ? product.nameAr : product.nameTr,
      variantId: selectedVariant?.id,
      variantName: finalVariantName,
      price: effectiveUnitPrice,
      unitPrice: effectiveUnitPrice,
      totalPrice: totalCost,
      designFee: designServiceFee,
      designOption: designOption,
      quantity: quantity,
      width: effectivePricingMode === 'area' ? parseFloat(width) : undefined,
      height: effectivePricingMode === 'area' ? parseFloat(height) : undefined,
      area: effectivePricingMode === 'area' ? computedArea : undefined,
      hasBleed: effectivePricingMode === 'area' ? hasBleed : undefined,
      note: finalNote || undefined,
      image: customFileData || product.image,
      fileName: customFileName || (designOption === 'request_service' ? (isAr ? (designFeeInfo.isFree ? '✨ طلب تصميم احترافي (مجاناً 🎁)' : `✨ طلب تصميم احترافي (+${designFeeInfo.fee} TL)`) : (designFeeInfo.isFree ? '✨ Profesyonel Tasarım (ÜCRETSİZ 🎁)' : `✨ Profesyonel Tasarım (+${designFeeInfo.fee} TL)`)) : undefined),
      fileUrl: customFileData || undefined,
      subscriptionDays: selectedSubscriptionDays > 0 ? selectedSubscriptionDays : undefined,
      isFreeTrial: selectedIsFreeTrial || undefined,
      expiry_date: previewExpiryDate || undefined,
      digitalServiceSku: selectedSubscriptionDays > 0 ? getCanonicalDigitalServiceFamily(product.sku || product.id) : undefined
    };
    addToCart(item);

    // 🛠️ If customer checked "إضافة خدمة التركيب الميداني", add the live-synced SERV-* service cleanly to the cart
    if (includeInstallAddon && activeInstallService && installAddonCalc.total > 0) {
      const areaNote = installAddonCalc.isArea
        ? isAr
          ? `المساحة المحسوبة: ${installAddonCalc.billableArea.toFixed(2)} م²${installAddonCalc.minArea > 1 && installAddonCalc.enteredArea < installAddonCalc.minArea ? ` (الحد الأدنى ${installAddonCalc.minArea} م²)` : ''}`
          : `Hesaplanan Alan: ${installAddonCalc.billableArea.toFixed(2)} m²${installAddonCalc.minArea > 1 && installAddonCalc.enteredArea < installAddonCalc.minArea ? ` (Min. ${installAddonCalc.minArea} m²)` : ''}`
        : isAr
          ? 'خدمة ميدانية مقطوعة (بدون شحن)'
          : 'Sabit saha montaj hizmeti (kargosuz)';

      addToCart({
        id: `CART-INSTALL-${Date.now()}-${activeInstallService.id}`,
        productId: activeInstallService.id,
        productName: isAr ? activeInstallService.nameAr : activeInstallService.nameTr || activeInstallService.nameAr,
        price: installAddonCalc.total,
        unitPrice: installAddonCalc.total,
        totalPrice: installAddonCalc.total,
        quantity: 1,
        area: installAddonCalc.isArea ? installAddonCalc.billableArea : undefined,
        note: isAr
          ? `🛠️ تركيب ميداني للمنتج: ${safeProduct.nameAr} | ${areaNote}`
          : `🛠️ Yerinde Montaj (${safeProduct.nameTr || safeProduct.nameAr}) | ${areaNote}`,
        image: activeInstallService.image || product.image,
      });
      setIncludeInstallAddon(false);
    }

    // Reset file upload state & close dimensions modal
    setCustomFileName("");
    setCustomFileData("");
    setDesignRequestNotes("");
    setIsDimensionsModalOpen(false);
  };

  // Handle direct share link
  const handleShareClick = () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}#/product/${product.id}`;
    navigator.clipboard.writeText(shareUrl);
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 3000);
  };

  const [reviewImage, setReviewImage] = useState<string>("");
  const [reviewImageName, setReviewImageName] = useState<string>("");
  const [isUploadingReviewImage, setIsUploadingReviewImage] = useState(false);

  useEffect(() => {
    if (currentUser) {
      setUserName(currentUser.name || "");
    }
  }, [currentUser]);

  const handleReviewImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!currentUser) {
        setActionError(isAr ? "⚠️ يرجى تسجيل الدخول أولاً للتمكن من رفع صورة التقييم." : "⚠️ Değerlendirme fotoğrafı yüklemek için lütfen önce giriş yapın.");
        return;
      }
      setReviewImageName(file.name);
      setIsUploadingReviewImage(true);
      try {
        const fileExtension = file.name.split('.').pop() || '';
        const storageRef = ref(storage, `users/${currentUser.id}/reviews/${Date.now()}_review.${fileExtension}`);
        const snapshot = await uploadBytes(storageRef, file);
        const downloadUrl = await getDownloadURL(snapshot.ref);
        setReviewImage(downloadUrl);
      } catch (err) {
        console.error("Firebase Storage Upload Error:", err);
        // Fallback to local data URL if Firebase Storage fails
        const reader = new FileReader();
        reader.onload = (event) => {
          setReviewImage(event.target?.result as string || "");
        };
        reader.readAsDataURL(file);
      } finally {
        setIsUploadingReviewImage(false);
      }
    }
  };

  // Submit Review
  const handleSubmitReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      setActionError(isAr ? "⚠️ يرجى تسجيل الدخول أولاً للتمكن من إضافة تقييم أو مراجعة." : "⚠️ Değerlendirme yapabilmek için lütfen önce giriş yapın.");
      return;
    }
    setActionError("");
    const finalName = currentUser ? currentUser.name : userName.trim();
    if (!finalName) return;

    addProductReview(product.id, finalName, userRating, userComment.trim(), lang, reviewImage || undefined);

    setRatingData(getProductRatingData(product.id, lang, product));
    setRatingSuccess(true);
    setUserComment("");
    setReviewImage("");
    setReviewImageName("");
    if (!currentUser) {
      setUserName("");
    }
  };

  // Find category name
  const cat = CATEGORIES.find(c => c.id === product.catId);
  const categoryName = cat ? (isAr ? cat.nameAr : cat.nameTr) : '';

  // 🌟 Trendyol 3-Tiers Smart Recommendations (Similar, Inspired, Shoppers Also Viewed)
  const complementaryMap: Record<string, string[]> = {
    'NFC-CARD': ['STAMP', 'PVC', 'SEFFAF', 'CYP'],
    'PVC': ['STAMP', 'NFC-CARD', 'CYP'],
    'CYP': ['STAMP', 'CVM', 'NFC-CARD'],
    'CVM': ['STAMP', 'CYP', 'PVC'],
    'SEFFAF': ['STAMP', 'PVC', 'CYP'],
    'NEON-CUST': ['VINIL-SERIES', 'FOLYO-SERIES', 'YELKEN-SERIES'],
    'VINIL-SERIES': ['ROLLUP', 'YELKEN-SERIES', 'FOLYO-SERIES'],
    'ROLLUP': ['X-BANNER', 'YELKEN-SERIES', 'VINIL-SERIES'],
    'X-BANNER': ['ROLLUP', 'PROMO', 'YELKEN-SERIES'],
    'WIPES': ['WAX-PAPER', 'CUP', 'PAPER-BAG'],
    'WAX-PAPER': ['WIPES', 'CUP', 'PAPER-BAG'],
    'CUP': ['WIPES', 'WAX-PAPER', 'PAPER-BAG'],
    'DTF-UV': ['STAMP', 'LBL-PAPER', 'FOLYO-SERIES'],
    'PAPER-BAG': ['BOX-CARTON', 'WIPES', 'STAMP'],
    'STAMP': ['RECEIPT', 'NFC-CARD', 'LETTERHEAD']
  };

  const { siteConfig } = useSiteConfig();

  // Helper to resolve shortcut SKUs live from the primary catalog without duplicates
  const resolveShortcutProducts = (
    sectionKey: 'similarProducts' | 'inspiredByInterests' | 'shoppersAlsoViewed',
    fallbackCandidates: Product[]
  ): Product[] => {
    const widgetCfg = siteConfig?.recommendationsControl?.[sectionKey];
    if (widgetCfg && widgetCfg.enabled === false) return [];
    const maxCount = widgetCfg?.maxDisplayCount || 10;
    const customSkus = widgetCfg?.customSkus || [];

    const seen = new Set<string>([product.id]);
    const resolved: Product[] = [];

    for (const sku of customSkus) {
      const found = PRODUCTS_DB.find(
        p => p.id === sku || p.sku === sku || String(p.id).toUpperCase() === String(sku).toUpperCase()
      );
      if (found && !seen.has(found.id)) {
        seen.add(found.id);
        resolved.push(found);
      }
    }

    for (const candidate of fallbackCandidates) {
      if (resolved.length >= maxCount) break;
      if (candidate && !seen.has(candidate.id)) {
        seen.add(candidate.id);
        resolved.push(candidate);
      }
    }

    return resolved.slice(0, maxCount);
  };

  // 1. منتجات مشابهة (Similar Products: Shortcut references + Same Category fallback)
  const similarProducts = useMemo(() => {
    const sameCat = PRODUCTS_DB.filter(p => p.catId === product.catId && p.id !== product.id);
    const fallback = PRODUCTS_DB.filter(p => p.id !== product.id && !sameCat.some(s => s.id === p.id));
    return resolveShortcutProducts('similarProducts', [...sameCat, ...fallback]);
  }, [product.catId, product.id, siteConfig]);

  // 2. قطع من وحي اهتماماتك (Inspired by your interests: Shortcut references + Complementary fallback)
  const inspiredProducts = useMemo(() => {
    const recommendedIds = complementaryMap[product.id] || ['PAPER-BAG', 'STAMP', 'VINIL-SERIES', 'NEON-CUST'];
    const matched = PRODUCTS_DB.filter(p => recommendedIds.includes(p.id) && p.id !== product.id);
    const otherProducts = PRODUCTS_DB.filter(p => p.id !== product.id && !matched.some(m => m.id === p.id));
    return resolveShortcutProducts('inspiredByInterests', [...matched, ...otherProducts]);
  }, [product.id, siteConfig]);

  // 3. ما شاهده المتسوقون أيضاً (What Shoppers Also Viewed: Shortcut references + Catalog fallback)
  const shoppersAlsoViewedProducts = useMemo(() => {
    const others = PRODUCTS_DB.filter(p => p.id !== product.id);
    return resolveShortcutProducts('shoppersAlsoViewed', others);
  }, [product.id, siteConfig]);

  // Legacy reference compatibility
  const relatedProducts = similarProducts;

  // Robust bilingual description resolution: Prioritize selected variant's description if available!
  const localizedDescriptions = useMemo(
    () => getLocalizedProductDescriptions(safeProduct, selectedVariant, lang),
    [safeProduct, selectedVariant, lang]
  );
  const resolvedDesc = localizedDescriptions.shortDesc;

  // Marketing Badges flags (controlled manually by merchant in Admin panel)
  const isFreeShipping = Boolean(product.freeShipping);
  const hasCoupon = Boolean(product.hasCoupon);
  const isAdvantageous = Boolean(product.isAdvantageous);

  return (
    <div className="w-full max-w-[1680px] mx-auto px-2.5 sm:px-5 lg:px-8 pt-1.5 md:pt-6 pb-20 md:pb-12 font-sans relative">
      
      {/* 🚀 Dynamic SEO Metadata for Product Page */}
      <SEOHelmet
        lang={lang}
        title={
          isAr
            ? `${product.nameAr} - طباعة مخصصة`
            : lang === 'en'
              ? `${product.nameEn || product.nameTr} - Custom Printing`
              : `${product.nameTr} - Özel Baskı`
        }
        description={resolvedDesc || (isAr ? (product.descAr || product.nameAr) : lang === 'en' ? (product.descEn || product.descTr || product.nameTr) : (product.descTr || product.nameTr))}
        keywords={product.keywords || (isAr ? product.nameAr : product.nameTr)}
        image={getProductDefaultImage(product)}
        type="product"
        price={finalItemPrice || undefined}
        currency="TRY"
        productObj={product}
        ratingValue={ratingData.count > 0 ? ratingData.average : undefined}
        reviewCount={ratingData.count > 0 ? ratingData.count : undefined}
      />
      
      {/* STICKY TOP HEADER ON SCROLL (Desktop only - hidden when inside Admin Live Preview Modal to avoid overlapping top bar) */}
      {showStickyHeader && !isAdminLiveView && (
        <div className="hidden md:block fixed top-[var(--header-height,76px)] left-0 right-0 z-[90] bg-white/95 backdrop-blur-md border-b border-zinc-200 py-2.5 px-3 md:px-6 transition-all duration-300 animate-fade-in">
          <div className="w-full max-w-[1680px] mx-auto flex items-center justify-between gap-2.5">
            
            {/* Right: Product Image + Title + Price */}
            <div className="flex items-center gap-2.5 min-w-0">
              <img 
                src={getProductDefaultImage(product)} 
                alt={isAr ? product.nameAr : product.nameTr} 
                className="w-9 h-9 md:w-10 md:h-10 object-cover rounded-lg border border-zinc-200 shrink-0" loading="lazy" decoding="async"  width={36} height={36}/>
              <div className="min-w-0">
                <h4 className="text-xs md:text-sm font-bold text-zinc-950 truncate max-w-[110px] sm:max-w-[200px] md:max-w-xs">
                  {isAr ? product.nameAr : product.nameTr}
                </h4>
                <span dir="ltr" className="text-xs font-extrabold tabular-nums text-orange-600 inline-block">
                  {formatPrice(totalCost)}
                </span>
              </div>
            </div>

            {/* Center: Anchor Tabs on Desktop (Logical top-to-bottom order with active state & offset scroll) */}
            <div className="hidden lg:flex items-center gap-1.5 text-xs font-bold text-zinc-600">
              <button 
                type="button"
                onClick={() => {
                  setActiveTab('specs');
                  scrollToProductSection('product-description-section', 'product-details-section', 'details');
                }} 
                className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                  activeStickyAnchor === 'details'
                    ? 'text-orange-600 bg-orange-50 font-extrabold'
                    : 'hover:text-orange-600 hover:bg-zinc-50'
                }`}
              >
                {isAr ? 'تفاصيل المنتج' : 'Ürün Detayları'}
              </button>
              <span className="text-zinc-200">|</span>
              <button 
                type="button"
                onClick={() => {
                  setActiveTab('reviews');
                  scrollToProductSection('product-reviews-section', 'product-description-section', 'reviews');
                }} 
                className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                  activeStickyAnchor === 'reviews'
                    ? 'text-orange-600 bg-orange-50 font-extrabold'
                    : 'hover:text-orange-600 hover:bg-zinc-50'
                }`}
              >
                {isAr ? 'التعليقات على المنتج' : 'Değerlendirmeler'}
              </button>
              <span className="text-zinc-200">|</span>
              <button 
                type="button"
                onClick={() => scrollToProductSection('section-similar', 'product-description-section', 'similar')} 
                className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                  activeStickyAnchor === 'similar'
                    ? 'text-orange-600 bg-orange-50 font-extrabold'
                    : 'hover:text-orange-600 hover:bg-zinc-50'
                }`}
              >
                {isAr ? 'منتجات مشابهة' : 'Benzer Ürünler'}
              </button>
              <span className="text-zinc-200">|</span>
              <button 
                type="button"
                onClick={() => scrollToProductSection('section-shoppers-viewed', 'section-similar', 'viewed')} 
                className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                  activeStickyAnchor === 'viewed'
                    ? 'text-orange-600 bg-orange-50 font-extrabold'
                    : 'hover:text-orange-600 hover:bg-zinc-50'
                }`}
              >
                {isAr ? 'ما شاهده المتسوقون' : 'İncelediğiniz Ürünler'}
              </button>
            </div>

            {/* Left: Design Checkbox Option & Add to Cart & Heart & Chat */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <label className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 md:px-3 md:py-2 rounded-xl border cursor-pointer select-none text-xs font-bold transition ${
                designOption === 'request_service' 
                  ? 'bg-amber-500 text-zinc-950 border-amber-500' 
                  : 'bg-amber-50 hover:bg-amber-100 text-amber-950 border-amber-200'
              }`}>
                <input
                  type="checkbox"
                  checked={designOption === 'request_service'}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setDesignOption(checked ? 'request_service' : 'upload');
                    if (checked) {
                      setIsDesignSectionOpen(true);
                    }
                  }}
                  className="w-3.5 h-3.5 accent-amber-900 text-amber-900 rounded cursor-pointer"
                />
                <span className="flex items-center gap-1">
                  <i className="fas fa-pen-nib text-[10px]"></i>
                  <span className="hidden md:inline">{isAr ? 'طلب خيار تصميم' : 'Tasarım Seçeneği'}</span>
                </span>
              </label>

              <button
                type="button"
                onClick={handleAddToCartClick}
                className="px-3.5 md:px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 cursor-pointer active:scale-95"
              >
                <i className="fas fa-shopping-cart text-xs"></i>
                <span className="whitespace-nowrap">{isAr ? 'إضافة إلى السلة' : 'Sepete Ekle'}</span>
              </button>

              {toggleFavorite && (
                <button
                  type="button"
                  onClick={() => toggleFavorite(product.id)}
                  className="w-8 h-8 md:w-9 md:h-9 bg-zinc-100 hover:bg-zinc-200 text-rose-500 rounded-xl flex items-center justify-center transition cursor-pointer shrink-0"
                  title={isAr ? 'إضافة للمفضلة' : 'Favorilere Ekle'}
                >
                  <i className={`${favorites?.some(f => String(f) === String(product.id)) ? 'fas text-rose-500' : 'far text-zinc-500'} fa-heart text-xs md:text-sm`}></i>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsAskManagerOpen(true)}
                className="w-8 h-8 md:w-9 md:h-9 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-xl flex items-center justify-center transition cursor-pointer shrink-0"
                title={isAr ? 'استفسار أو دردشة مع المسؤول' : 'Yöneticiye Soru Sor'}
              >
                <i className="fas fa-comments text-xs md:text-sm"></i>
              </button>
            </div>

          </div>
        </div>
      )}
      
      {/* 👑 ADMIN LIVE STORE VIEW & DIRECT EDIT TOOLBAR (Shown to Admin right on the real Customer ProductPage) */}
      {isAdminUser && (
        <div className="mb-4 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white rounded-2xl p-3 sm:p-4 border border-emerald-500/40 shadow-lg sticky top-2 z-[95] animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              {onCloseAdminLiveView && (
                <button
                  type="button"
                  onClick={onCloseAdminLiveView}
                  className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer border border-white/15"
                >
                  <i className={`fas fa-arrow-${isAr ? 'right' : 'left'} text-xs text-amber-400`}></i>
                  <span>{isAr ? 'العودة لجدول الكتالوج' : 'Kataloğa Dön'}</span>
                </button>
              )}

              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-400 flex items-center justify-center text-sm shrink-0">
                  <i className="fas fa-store"></i>
                </div>
                <div className="text-start">
                  <div className="flex items-center gap-2">
                    <span className="text-xs sm:text-sm font-black text-white">
                      {isAr ? 'عرض المنتج كما يراه الزبون في المتجر' : 'Müşteri Mağaza Görünümü'}
                    </span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-black ${
                      isAdminEditMode ? 'bg-amber-400 text-slate-950' : 'bg-slate-700 text-slate-300'
                    }`}>
                      {isAdminEditMode
                        ? (isAr ? 'التعديل المباشر مفعّل' : 'Canlı Düzenleme Açık')
                        : (isAr ? 'وضع المشاهدة فقط' : 'Sadece Önizleme')}
                    </span>
                    {hasUnsavedAdminChanges && (
                      <span className="text-[10px] bg-rose-600 text-white px-2 py-0.5 rounded-full font-black">
                        {isAr ? 'تعديلات غير محفوظة' : 'Kaydedilmemiş değişiklik'}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-300 hidden sm:block">
                    {isAr
                      ? 'هذه هي نفس صفحة المنتج الحقيقية للزبون — يمكنك تعديل الأسعار، الأسماء، الصور، الشارات والخيارات مباشرة من مكانها.'
                      : 'Müşterinin gördüğü gerçek ürün sayfası üzerinden tüm bilgileri doğrudan düzenleyebilirsiniz.'}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Toggle Live Edit vs Customer Preview */}
              <button
                type="button"
                onClick={() => setIsAdminEditMode(!isAdminEditMode)}
                className={`px-3.5 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer border ${
                  isAdminEditMode
                    ? 'bg-amber-500/20 border-amber-400 text-amber-300 hover:bg-amber-500/30'
                    : 'bg-white/10 border-white/20 text-white hover:bg-white/20'
                }`}
              >
                <i className={`fas ${isAdminEditMode ? 'fa-eye' : 'fa-pen-to-square'} text-xs`}></i>
                <span>
                  {isAdminEditMode
                    ? (isAr ? 'إخفاء الحقول (معاينة كزبون)' : 'Müşteri Gibi Gör')
                    : (isAr ? 'تفعيل التعديل المباشر على الصفحة' : 'Sayfada Düzenle')}
                </span>
              </button>

              {/* Master AI Button: Generate Entire Product Page with AI */}
              {isAdminEditMode && (
                <button
                  type="button"
                  onClick={() => handleAiEnhanceField('fullProductPage')}
                  disabled={aiLoadingField === 'fullProductPage'}
                  className="px-3.5 py-2 bg-orange-600 hover:bg-orange-700 text-white font-black rounded-xl text-xs flex items-center gap-1.5 shadow-md hover:shadow-lg transition cursor-pointer disabled:opacity-60"
                  title={isAr ? 'توليد وتعبئة كافة نصوص ومواصفات المنتج بالذكاء الاصطناعي بنقرة واحدة' : 'Tüm Sayfayı Yapay Zeka ile Doldur'}
                >
                  {aiLoadingField === 'fullProductPage' ? (
                    <>
                      <i className="fas fa-spinner fa-spin text-xs"></i>
                      <span>{isAr ? 'جاري توليد كافة محتويات الصفحة...' : 'Tüm Sayfa Üretiliyor...'}</span>
                    </>
                  ) : (
                    <>
                      <i className="fas fa-wand-magic-sparkles text-amber-200 text-xs"></i>
                      <span>{isAr ? 'توليد كامل معلومات الصفحة بالذكاء الاصطناعي' : 'Tüm Sayfayı AI ile Doldur'}</span>
                    </>
                  )}
                </button>
              )}

              {/* Open Full Advanced Editor (Suppliers, Costs, SEO) */}
              {onOpenFullAdminEditor && (
                <button
                  type="button"
                  onClick={() => onOpenFullAdminEditor(product)}
                  className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                  title={isAr ? 'فتح نافذة بيانات الموردين والتكاليف والـ SEO المتقدمة' : 'Gelişmiş Ayarlar & Tedarikçi Maliyetleri'}
                >
                  <i className="fas fa-sliders text-xs text-indigo-400"></i>
                  <span className="hidden md:inline">{isAr ? 'بيانات الموردين والـ SEO' : 'Maliyet & SEO'}</span>
                </button>
              )}

              {/* Save Live Edits to Store */}
              <button
                type="button"
                onClick={handleSaveAdminLiveProduct}
                disabled={isSavingAdminChanges}
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-60 text-slate-950 rounded-xl text-xs font-black transition flex items-center gap-1.5 shadow-md shadow-emerald-500/20 cursor-pointer active:scale-95"
              >
                <i className={`fas ${isSavingAdminChanges ? 'fa-spinner fa-spin' : 'fa-floppy-disk'} text-xs`}></i>
                <span>
                  {isSavingAdminChanges
                    ? (isAr ? 'جاري الحفظ...' : 'Kaydediliyor...')
                    : (isAr ? 'حفظ التعديلات في المتجر 💾' : 'Değişiklikleri Kaydet 💾')}
                </span>
              </button>
            </div>
          </div>

          {adminSaveSuccessMsg && (
            <div className="mt-2.5 bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-2 animate-fade-in">
              <i className="fas fa-check-circle text-emerald-400"></i>
              <span>{adminSaveSuccessMsg}</span>
            </div>
          )}
          {actionError && (
            <div className="mt-2.5 bg-rose-500/20 border border-rose-400/60 text-rose-200 px-3 py-1.5 rounded-xl text-xs font-black flex items-center justify-between gap-2 animate-fade-in">
              <div className="flex items-center gap-2">
                <i className="fas fa-triangle-exclamation text-rose-300"></i>
                <span>{actionError}</span>
              </div>
              <button
                type="button"
                onClick={() => setActionError('')}
                className="text-rose-200 hover:text-white cursor-pointer px-1"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>
          )}
        </div>
      )}

      {/* 1. Breadcrumbs */}
      <nav className="hidden md:flex items-center gap-2 text-xs text-slate-500 mb-4 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs flex-wrap">
        <a
          href={getPageUrl('home', lang)}
          onClick={(e) => {
            if (isModifiedClick(e)) return;
            e.preventDefault();
            setPage('home');
          }}
          className="hover:text-orange-600 transition no-underline text-slate-500"
        >
          <i className="fas fa-home me-1"></i>
          {isAr ? 'الرئيسية' : 'Ana Sayfa'}
        </a>
        <i className={`fas fa-chevron-${isAr ? 'left' : 'right'} text-[10px] text-slate-300`}></i>
        <a
          href={getPageUrl('shop', lang)}
          onClick={(e) => {
            if (isModifiedClick(e)) return;
            e.preventDefault();
            setPage('shop');
          }}
          className="hover:text-orange-600 transition no-underline text-slate-500"
        >
          {isAr ? 'المتجر' : 'Mağaza'}
        </a>
        {categoryName && (
          <>
            <i className={`fas fa-chevron-${isAr ? 'left' : 'right'} text-[10px] text-slate-300`}></i>
            <a
              href={getCategoryUrl(product.catId, lang)}
              onClick={(e) => {
                if (isModifiedClick(e)) return;
                e.preventDefault();
                window.dispatchEvent(new CustomEvent('alaa-select-category', { detail: product.catId }));
                setPage('shop');
              }}
              className="hover:text-orange-600 transition text-slate-500 font-medium truncate no-underline"
            >
              {categoryName}
            </a>
          </>
        )}
        <i className={`fas fa-chevron-${isAr ? 'left' : 'right'} text-[10px] text-slate-300`}></i>
        <span className="text-orange-600 font-bold truncate">{isAr ? product.nameAr : product.nameTr}</span>
      </nav>

      {/* 2. Main Product Hero - Seamless iOS / Trendyol Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 bg-white rounded-2xl md:border md:border-slate-200 p-2 sm:p-4 md:p-6 md:shadow-2xs mt-0">
        
        {/* Left Column: Product Image & Rich Multi-image Gallery (100% Identical to Customer Layout) */}
        <div className="lg:col-span-5 min-w-0 space-y-3">
          <div 
            className={`aspect-square w-full p-0 bg-zinc-100 border rounded-2xl overflow-hidden relative group touch-pan-y select-none cursor-zoom-in transition-all ${
              isAdminDraggingPhoto
                ? 'border-4 border-dashed border-orange-500 ring-4 ring-orange-500/20 bg-orange-50/40'
                : 'border-zinc-200/80'
            }`}
            onClick={() => setIsImageLightboxOpen(true)}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onDragOver={(e) => {
              if (!isAdminUser) return;
              e.preventDefault();
              e.stopPropagation();
              if (!isAdminDraggingPhoto) setIsAdminDraggingPhoto(true);
            }}
            onDragEnter={(e) => {
              if (!isAdminUser) return;
              e.preventDefault();
              e.stopPropagation();
              setIsAdminDraggingPhoto(true);
            }}
            onDragLeave={(e) => {
              if (!isAdminUser) return;
              e.preventDefault();
              e.stopPropagation();
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setIsAdminDraggingPhoto(false);
              }
            }}
            onDrop={async (e) => {
              if (!isAdminUser) return;
              e.preventDefault();
              e.stopPropagation();
              setIsAdminDraggingPhoto(false);
              if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
                await handleAdminUploadImageFiles(e.dataTransfer.files, true);
              }
            }}
            title={
              isAdminUser
                ? (isAr ? 'اضغط لتكبير الصورة أو اسحب وأفلت صور المنتج هنا لرفعها فوراً (1200×1200 HD)' : 'Büyütmek için tıklayın veya görseli buraya sürükleyip bırakın')
                : (isAr ? 'اضغط لتكبير الصورة' : 'Fotoğrafı büyütmek için tıklayın')
            }
          >
            <img 
              src={getSafeImageSrc(
                imagesList[activeImageIndex] ||
                activeVariantPhoto ||
                undefined,
                NO_IMAGE_PLACEHOLDER_SVG
              )} 
              alt={isAr ? (selectedVariant?.nameAr ? `${product.nameAr} - ${selectedVariant.nameAr}` : product.nameAr) : product.nameTr} 
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center block group-hover:scale-105 transition duration-300 pointer-events-none" loading="lazy" decoding="async" width={800} height={800}/>

            {/* 👑 Admin Drag & Drop Active Visual Overlay */}
            {isAdminUser && (isAdminDraggingPhoto || isUploadingAdminMainImage) && (
              <div className="absolute inset-0 z-30 bg-slate-950/75 backdrop-blur-xs flex flex-col items-center justify-center p-4 text-center text-white pointer-events-none animate-fade-in">
                <div className="w-14 h-14 rounded-2xl bg-orange-500 text-white flex items-center justify-center text-2xl shadow-lg mb-2.5">
                  <i className={`fas ${isUploadingAdminMainImage ? 'fa-spinner fa-spin' : 'fa-cloud-arrow-up'}`}></i>
                </div>
                <p className="text-sm font-black">
                  {isUploadingAdminMainImage
                    ? (isAr ? 'جاري توحيد المقاس (1200×1200 HD 1:1) وحفظ الصورة في المتجر...' : '1200×1200 HD olarak yükleniyor ve kaydediliyor...')
                    : (isAr ? 'أفلت صورة المنتج هنا لرفعها وتوحيد مقاسها تلقائياً (1200×1200 HD)' : 'Görseli 1200×1200 HD yüklemek için buraya bırakın')}
                </p>
              </div>
            )}

            {/* 👑 Admin Non-Intrusive Direct Upload Pill on Image Corner (Always accessible to Admin without distorting customer view) */}
            {isAdminUser && (
              <label
                onClick={(e) => e.stopPropagation()}
                className="absolute bottom-3 start-3 z-25 px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-orange-600 text-white border border-white/20 shadow-md backdrop-blur-xs text-[11px] font-black flex items-center gap-1.5 cursor-pointer transition active:scale-95"
                title={isAr ? 'اضغط لاختيار صورة أو اسحب الصورة وأفلتها مباشرة على مربع الصورة' : 'Görsel seçin veya doğrudan fotoğrafın üzerine sürükleyin'}
              >
                <i className={`fas ${isUploadingAdminMainImage ? 'fa-spinner fa-spin text-amber-300' : 'fa-camera text-amber-300'}`}></i>
                <span>{isAr ? 'رفع / سحب صورة 1200×1200' : 'Görsel Yükle / Sürükle'}</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  disabled={isUploadingAdminMainImage}
                  onChange={async (e) => {
                    const files = e.target.files;
                    if (files && files.length > 0) {
                      await handleAdminUploadImageFiles(files, true);
                    }
                    e.target.value = '';
                  }}
                />
              </label>
            )}

            {/* Top-Start Synced Promotional Badges (Strictly Inside Image Bounds) */}
            <div className="absolute top-3 start-3 z-20 max-w-[calc(100%-4rem)] pointer-events-none">
              <ProductPromoBadgesStack product={product} lang={lang} size="lg" maxBadges={2} />
            </div>

            {/* Top-End Floating Circular Action Buttons (Strictly Inside Image Bounds) */}
            <div className="absolute top-3 end-3 flex flex-col gap-2 z-20">
              {toggleFavorite && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFavorite(product.id);
                  }}
                  className="w-9 h-9 bg-white/95 backdrop-blur-xs rounded-full shadow-xs text-zinc-700 hover:text-rose-500 border border-zinc-200/80 flex items-center justify-center transition-all active:scale-90 cursor-pointer"
                  title={isAr ? 'إضافة للمفضلة' : 'Favorilere Ekle'}
                >
                  <i className={`${favorites?.some(f => String(f) === String(product.id)) ? 'fas text-rose-500 scale-110' : 'far text-zinc-600'} fa-heart text-sm transition-transform`}></i>
                </button>
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleShareClick();
                }}
                className={`w-9 h-9 bg-white/95 backdrop-blur-xs rounded-full shadow-xs border border-zinc-200/80 flex items-center justify-center transition-all active:scale-90 cursor-pointer ${
                  shareCopied ? 'text-emerald-600 border-emerald-300 scale-105' : 'text-zinc-700 hover:text-orange-600'
                }`}
                title={isAr ? 'مشاركة الرابط المباشر' : 'Ürün Linkini Paylaş'}
              >
                <i className={`fas ${shareCopied ? 'fa-check text-emerald-600' : 'fa-share-alt'} text-xs`}></i>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsImageLightboxOpen(true);
                }}
                className="w-9 h-9 bg-white/95 backdrop-blur-xs rounded-full shadow-xs text-zinc-700 hover:text-orange-600 border border-zinc-200/80 flex items-center justify-center transition-all active:scale-90 cursor-pointer"
                title={isAr ? 'تكبير الصورة بملء الشاشة' : 'Tam Ekran Büyüt'}
              >
                <i className="fas fa-search-plus text-xs"></i>
              </button>
            </div>

            {/* Left / Right Gallery Navigation Arrows + Counter (when product has > 1 image) */}
            {imagesList.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveImageIndex((prev) => (prev - 1 + imagesList.length) % imagesList.length);
                  }}
                  aria-label={isAr ? 'الصورة السابقة' : 'Önceki fotoğraf'}
                  title={isAr ? 'الصورة السابقة (أو سهم الكيبورد)' : 'Önceki fotoğraf'}
                  className="absolute start-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-white/95 hover:bg-zinc-950 text-zinc-800 hover:text-white border border-zinc-200/90 shadow-md flex items-center justify-center transition-all active:scale-90 cursor-pointer"
                >
                  <i className={`fas ${isAr ? 'fa-chevron-right' : 'fa-chevron-left'} text-xs`}></i>
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveImageIndex((prev) => (prev + 1) % imagesList.length);
                  }}
                  aria-label={isAr ? 'الصورة التالية' : 'Sonraki fotoğraf'}
                  title={isAr ? 'الصورة التالية (أو سهم الكيبورد)' : 'Sonraki fotoğraf'}
                  className="absolute end-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-white/95 hover:bg-zinc-950 text-zinc-800 hover:text-white border border-zinc-200/90 shadow-md flex items-center justify-center transition-all active:scale-90 cursor-pointer"
                >
                  <i className={`fas ${isAr ? 'fa-chevron-left' : 'fa-chevron-right'} text-xs`}></i>
                </button>
              </>
            )}

            {/* 📱 Gallery Dots Pagination Indicator (Overlaid inside the bottom-center of the image) */}
            {imagesList.length > 1 && (
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center justify-center gap-1.5">
                {imagesList.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveImageIndex(idx);
                    }}
                    aria-label={`Go to slide ${idx + 1}`}
                    className={`transition-all duration-300 rounded-full cursor-pointer ${
                      activeImageIndex === idx
                        ? 'w-2.5 h-2.5 bg-orange-600 scale-110 shadow-xs'
                        : 'w-2 h-2 bg-white/80 hover:bg-white shadow-xs'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Download Design Template Button - only displayed if enabled in Admin Product Manager */}
          {Boolean(product.hasDesignTemplate || (product as any).enableTemplateDownload) && (
            <button
              type="button"
              onClick={() => setIsDownloadModalOpen(true)}
              className="w-full py-2.5 px-4 bg-[#fafafa] hover:bg-zinc-100 border border-zinc-200 rounded-xl text-xs font-bold text-zinc-900 flex items-center justify-center gap-2 transition active:scale-98 cursor-pointer animate-fade-in"
            >
              <i className="fas fa-file-download text-zinc-600 text-sm"></i>
              <span>{isAr ? 'تحميل قالب التصميم (PDF / AI / PSD)' : 'Tasarım Şablonunu İndir (PDF / AI / PSD)'}</span>
            </button>
          )}

          {/* Thumbnail row: visible on all screens when there are multiple real uploaded images (or admin add-image button) */}
          {(realImagesList.length > 1 || isAdminUser) && (
            <div
              className="flex items-center gap-2 overflow-x-auto py-1 scrollbar-none"
              onDragOver={(e) => {
                if (!isAdminUser) return;
                e.preventDefault();
                e.stopPropagation();
              }}
              onDrop={async (e) => {
                if (!isAdminUser) return;
                e.preventDefault();
                e.stopPropagation();
                if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
                  await handleAdminUploadImageFiles(e.dataTransfer.files, false);
                }
              }}
            >
              {realImagesList.length > 1 && realImagesList.slice(0, 8).map((imgUrl, idx) => {
                const isActive = activeImageIndex === idx;
                return (
                  <div key={idx} className="relative group/thumb shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveImageIndex(idx)}
                      className={`w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden border-2 transition-all shrink-0 cursor-pointer block ${
                        isActive ? 'border-orange-500 ring-2 ring-orange-200 scale-102' : 'border-zinc-200 hover:border-zinc-400 opacity-80 hover:opacity-100'
                      }`}
                    >
                      <img src={getSafeImageSrc(imgUrl)} alt={`Thumbnail ${idx + 1}`} className="w-full h-full object-cover" loading="lazy" decoding="async" width={400} height={400}/>
                    </button>
                    {isAdminUser && imagesList.length > 1 && (
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          const filtered = imagesList.filter((_, i) => i !== idx);
                          const nextMain = product.image === imgUrl ? (filtered[0] || '') : (product.image || '');
                          applyUnifiedMainImage(nextMain, filtered);
                          setActiveImageIndex(0);
                        }}
                        className="absolute -top-1 -end-1 w-4 h-4 bg-rose-600 hover:bg-rose-700 text-white rounded-full flex items-center justify-center text-[9px] font-black shadow-xs cursor-pointer opacity-0 group-hover/thumb:opacity-100 transition"
                        title={isAr ? 'حذف هذه الصورة' : 'Görseli Sil'}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                );
              })}

              {/* Add Image Button (Drag & Drop or Click) - Available to Admin */}
              {isAdminUser && (
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onDrop={async (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
                      await handleAdminUploadImageFiles(e.dataTransfer.files, false);
                    }
                  }}
                  className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl border-2 border-dashed border-zinc-300 hover:border-orange-500 hover:bg-orange-50/50 text-zinc-500 hover:text-orange-600 flex flex-col items-center justify-center gap-0.5 shrink-0 transition cursor-pointer text-[10px] font-bold"
                  title={isAr ? 'اضغط أو اسحب صورة لإضافتها للمعرض (1200×1200 HD)' : 'Görsel Ekle veya Sürükle'}
                >
                  <i className={`fas ${isUploadingAdminMainImage ? 'fa-spinner fa-spin text-orange-500' : 'fa-plus'} text-xs`}></i>
                  <span>{isAr ? 'إضافة صورة' : 'Foto Ekle'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    disabled={isUploadingAdminMainImage}
                    onChange={async (e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        await handleAdminUploadImageFiles(e.target.files, false);
                      }
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
            </div>
          )}

          {/* 👑 Admin Sibling Photo Distribution & Badge Controls (Placed BELOW image & thumbnails so customer layout is never shifted) */}
          {isAdminUser && (
            <div className="space-y-2">
              {(() => {
                const currentStudioIdentity = buildProductStudioAssetIdentity({
                  productId: product.id,
                  sku: product.sku,
                  categoryId: product.catId,
                  subCategoryAr: product.subCatName,
                  nameAr: product.nameAr,
                  nameTr: product.nameTr,
                  slideIndex: activeImageIndex,
                });
                const currentSlideRawUrl =
                  imagesList[activeImageIndex] || product.image || '';
                const isLegacyBase64 = currentSlideRawUrl.startsWith('data:image/');
                const isLocalPendingSync =
                  currentSlideRawUrl.startsWith('/assets/catalog/') &&
                  !currentSlideRawUrl.startsWith('https://res.cloudinary.com/');
                return (
                  <div className="bg-purple-50/90 border border-purple-200 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 text-[#2A0E4A] font-bold flex-wrap">
                      <i className="fas fa-crown text-[#F55628]"></i>
                      <span>{isAr ? 'اسم التصميم في الاستوديو:' : 'Stüdyo Dosya Adı:'}</span>
                      <code className="px-1.5 py-0.5 rounded bg-white border border-purple-200 font-mono text-[10px] font-black text-[#5E239D]">
                        {currentStudioIdentity.studioFilename}
                      </code>
                      <span className="text-[10px] font-mono text-slate-500">
                        ({currentStudioIdentity.catalogSubfolder}/)
                      </span>
                    </div>
                    {isLegacyBase64 ? (
                      <button
                        type="button"
                        disabled={isUploadingAdminMainImage}
                        onClick={() => handleMigrateBase64ToStudioCatalog(currentSlideRawUrl, activeImageIndex)}
                        className="px-2.5 py-1 rounded-lg bg-[#F55628] hover:bg-[#e0481d] text-white text-[10px] font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <i className={`fas ${isUploadingAdminMainImage ? 'fa-spinner fa-spin' : 'fa-cloud-arrow-up'}`}></i>
                        <span>
                          {isAr
                            ? 'تثبيت هذه الصورة باسم الاستوديو وإرسالها لأرشيف Cloudinary و Drive'
                            : 'Stüdyo Dosyasına Kaydet (Cloudinary & Drive için)'}
                        </span>
                      </button>
                    ) : isLocalPendingSync ? (
                      <span className="text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-md">
                        {isAr
                          ? 'محفوظة في الاستوديو ✓ • بانتظار رفعك في أرشيف Cloudinary و Drive'
                          : 'Stüdyoda Kayıtlı ✓ • Cloudinary & Drive Bekliyor'}
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                        {isAr ? 'متزامن مع استوديو الهوية والكتالوج ✓' : 'Marka & Katalog Stüdyosu Senkron ✓'}
                      </span>
                    )}
                  </div>
                );
              })()}
              {((product.image && !isPlaceholderImage(product.image)) || imagesList.some((u) => !isPlaceholderImage(u))) &&
                (quantitySiblingProducts.length > 0 || sameModelDifferentSizeProducts.length > 0) && (
                  <div className="bg-emerald-50/90 border border-emerald-200 rounded-xl p-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                    {quantitySiblingProducts.length > 0 && (
                      <button
                        type="button"
                        disabled={isDistributingPhoto}
                        onClick={() =>
                          handleDistributeImageToSiblings(
                            quantitySiblingProducts,
                            isAr ? 'نفس المنتج بأعداد أخرى' : 'Aynı Ürün Farklı Adetler'
                          )
                        }
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-black flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                      >
                        <i className={`fas ${isDistributingPhoto ? 'fa-spinner fa-spin' : 'fa-copy'}`}></i>
                        <span>
                          {isAr
                            ? `تعميم الصورة على ${quantitySiblingProducts.length} منتج مطابق (فرق العدد فقط)`
                            : `Aynı ürüne (${quantitySiblingProducts.length}) uygula`}
                        </span>
                      </button>
                    )}
                    {sameModelDifferentSizeProducts.length > 0 && (
                      <button
                        type="button"
                        disabled={isDistributingPhoto}
                        onClick={() =>
                          handleDistributeImageToSiblings(
                            sameModelDifferentSizeProducts,
                            isAr ? 'نفس الموديل بمقاسات أخرى' : 'Aynı Model Farklı Ebatlar'
                          )
                        }
                        className="px-2.5 py-1 bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-[10px] font-black flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                      >
                        <i className={`fas ${isDistributingPhoto ? 'fa-spinner fa-spin' : 'fa-layer-group'}`}></i>
                        <span>
                          {isAr
                            ? `تعميم على نفس الموديل بكل المقاسات (${sameModelDifferentSizeProducts.length})`
                            : `Aynı model tüm ebatlara (${sameModelDifferentSizeProducts.length})`}
                        </span>
                      </button>
                    )}
                  </div>
                )}

              {isAdminEditMode && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onDrop={async (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
                      await handleAdminUploadImageFiles(e.dataTransfer.files, true);
                    }
                  }}
                  className="bg-amber-50/90 border border-amber-200 rounded-2xl p-3 space-y-2.5 text-start shadow-2xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black text-amber-950 flex items-center gap-1.5">
                      <i className="fas fa-tags text-amber-600"></i>
                      <span>{isAr ? 'شارات المنتج على الصورة (اضغط للتفعيل/الإلغاء):' : 'Görsel Üzerindeki Rozetler:'}</span>
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { key: 'bestSeller' as const, labelAr: 'الأكثر طلباً', labelTr: 'Çok Satan', active: Boolean(product.bestSeller) },
                      { key: 'fastDelivery' as const, labelAr: 'توصيل سريع', labelTr: 'Hızlı Teslimat', active: Boolean(product.fastDelivery) },
                      { key: 'freeShipping' as const, labelAr: 'شحن مجاني', labelTr: 'Kargo Bedava', active: Boolean(product.freeShipping) },
                      { key: 'localProduction' as const, labelAr: 'إنتاج ورشتنا', labelTr: 'Yerli Üretim', active: Boolean(product.localProduction) },
                      { key: 'hasCoupon' as const, labelAr: 'فرصة كوبون', labelTr: 'Kuponlu', active: Boolean(product.hasCoupon) },
                      { key: 'isAdvantageous' as const, labelAr: 'سعر مميز', labelTr: 'Avantajlı', active: Boolean(product.isAdvantageous) },
                    ].map((badge) => (
                      <button
                        key={badge.key}
                        type="button"
                        onClick={() => updateLiveField(badge.key, !badge.active)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition cursor-pointer border flex items-center gap-1 ${
                          badge.active
                            ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                            : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <span>{isAr ? badge.labelAr : badge.labelTr}</span>
                        <i className={`fas ${badge.active ? 'fa-check text-emerald-400' : 'fa-plus text-slate-300'} text-[9px]`}></i>
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={product.marketingBadges || ''}
                      onChange={(e) => updateLiveField('marketingBadges', e.target.value)}
                      placeholder={isAr ? 'شارة ترويجية مخصصة (مثال: تريند إنستغرام #1 أو جودة ملكية VIP)...' : 'Özel promosyon rozeti...'}
                      className="flex-1 bg-white border border-amber-300 rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-orange-500"
                    />
                  </div>

                  <div className="pt-2 border-t border-amber-200/70 flex items-center gap-1.5">
                    <input
                      type="url"
                      value={product.image || ''}
                      onChange={(e) => {
                        applyUnifiedMainImage(e.target.value);
                        setActiveImageIndex(0);
                      }}
                      placeholder={isAr ? 'رابط الصورة أو اسحب الصور هنا..' : 'Görsel URL veya Sürükle...'}
                      className="flex-1 bg-white border border-amber-300 rounded-xl px-2.5 py-1.5 text-[11px] font-mono text-slate-800 focus:outline-none focus:border-orange-500"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Details & Customizer (100% Identical Customer Hierarchy: Title -> Description -> Rating -> Options) */}
        <div className="lg:col-span-7 flex flex-col justify-between space-y-3.5 text-start">
          <div className="space-y-2.5">

            {/* Real Customer Title & Description (ALWAYS visible so view is 100% identical to Customer ProductPage) */}
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <h1 className="text-lg sm:text-xl md:text-2xl font-extrabold text-zinc-950 leading-snug tracking-tight">
                  {(isAr ? product.nameAr : product.nameTr)?.replace(/^⬅️?\s*/g, '').replace(/^\d+\s*[.\-–]\s*/, '')}
                </h1>
                {isAdminUser && (
                  <button
                    type="button"
                    onClick={() => setIsAdminEditMode(!isAdminEditMode)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-black shrink-0 flex items-center gap-1.5 transition cursor-pointer border ${
                      isAdminEditMode
                        ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-2xs'
                        : 'bg-slate-100 hover:bg-orange-50 text-slate-700 hover:text-orange-600 border-slate-200'
                    }`}
                    title={isAr ? 'فتح/إغلاق حقول التعديل المباشر مع بقاء شكل صفحة الزبون كما هو' : 'Müşteri görünümünü bozmadan düzenle'}
                  >
                    <i className={`fas ${isAdminEditMode ? 'fa-check' : 'fa-pen-to-square'} text-[10px]`}></i>
                    <span>{isAdminEditMode ? (isAr ? 'إغلاق الحقول' : 'Kapat') : (isAr ? 'تعديل مباشر' : 'Düzenle')}</span>
                  </button>
                )}
              </div>

              {resolvedDesc && (
                <p className="text-zinc-600 text-xs sm:text-sm leading-relaxed text-start pt-0.5">
                  {resolvedDesc}
                </p>
              )}
            </div>

            {/* 👑 Admin Collapsible Inline Editor Drawer (Appears UNDER the real Customer Title & Description when toggled) */}
            {isAdminUser && isAdminEditMode && (
              <div className="bg-amber-50/70 border-2 border-amber-300/90 rounded-2xl p-3.5 space-y-3 shadow-2xs animate-fade-in">
                <div className="flex items-center justify-between border-b border-amber-200/80 pb-2">
                  <span className="text-[11px] font-black text-amber-950 flex items-center gap-1.5">
                    <i className="fas fa-pen-to-square text-amber-600"></i>
                    <span>{isAr ? 'تعديل مباشر: اسم المنتج، القسم، والوصف الظاهر أعلاه للزبون' : 'Canlı Düzenleme: Ürün Adı, Kategori ve Açıklama'}</span>
                  </span>
                  <span className="text-[10px] font-mono bg-white px-2 py-0.5 rounded border border-amber-200 text-slate-600">
                    ID: {product.id}
                  </span>
                </div>

                {/* Product Name Ar & Tr */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-black text-slate-700 mb-1">
                      {isAr ? 'اسم المنتج (عربي):' : 'Ürün Adı (Arapça):'}
                    </label>
                    <input
                      type="text"
                      value={product.nameAr || ''}
                      onChange={(e) => updateLiveField('nameAr', e.target.value)}
                      className="w-full bg-white border border-slate-300 focus:border-orange-500 rounded-xl px-3 py-2 text-xs sm:text-sm font-black text-slate-900 outline-none shadow-2xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-slate-700 mb-1">
                      {isAr ? 'اسم المنتج (تركي):' : 'Ürün Adı (Türkçe):'}
                    </label>
                    <input
                      type="text"
                      value={product.nameTr || ''}
                      onChange={(e) => updateLiveField('nameTr', e.target.value)}
                      className="w-full bg-white border border-slate-300 focus:border-orange-500 rounded-xl px-3 py-2 text-xs sm:text-sm font-black text-slate-900 outline-none shadow-2xs"
                    />
                  </div>
                </div>

                {/* Category, Subcategory & SKU */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-1">
                      {isAr ? 'القسم الرئيسي:' : 'Ana Kategori:'}
                    </label>
                    <select
                      value={product.catId || 1}
                      onChange={(e) => updateLiveField('catId', Number(e.target.value))}
                      className="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none"
                    >
                      {CATEGORIES.map(c => (
                        <option key={c.id} value={c.id}>
                          {isAr ? c.nameAr : c.nameTr}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-1">
                      {isAr ? 'القسم الفرعي (اختياري):' : 'Alt Kategori:'}
                    </label>
                    <input
                      type="text"
                      value={product.subCatName || ''}
                      onChange={(e) => updateLiveField('subCatName', e.target.value)}
                      placeholder={isAr ? 'مثال: مطبوعات ورقية > كروت فيزيت > كروت فاخرة' : 'Örn: Matbaa > Kartvizit'}
                      className="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-1">
                      {isAr ? 'كود SKU:' : 'SKU Kodu:'}
                    </label>
                    <input
                      type="text"
                      value={product.sku || product.id || ''}
                      onChange={(e) => updateLiveField('sku', e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-mono font-bold text-slate-800 outline-none"
                    />
                  </div>
                </div>

                {/* Short Description Ar with AI Button */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[10px] font-black text-slate-700">
                      {isAr ? 'الوصف المختصر تحت العنوان (عربي):' : 'Kısa Açıklama (Arapça):'}
                    </label>
                    <button
                      type="button"
                      onClick={() => handleAiEnhanceField('descAr', product.descAr)}
                      disabled={aiLoadingField === 'descAr'}
                      className="px-2.5 py-0.5 bg-slate-900 hover:bg-slate-800 text-white font-black text-[10px] rounded-lg flex items-center gap-1 shadow-2xs transition cursor-pointer disabled:opacity-50"
                    >
                      {aiLoadingField === 'descAr' ? (
                        <i className="fas fa-spinner fa-spin text-[9px]"></i>
                      ) : (
                        <i className="fas fa-wand-magic-sparkles text-amber-300 text-[9px]"></i>
                      )}
                      <span>{isAr ? 'AI توليد/تحسين' : 'AI Üret'}</span>
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={product.descAr || ''}
                    onChange={(e) => updateLiveField('descAr', e.target.value)}
                    className="w-full bg-white border border-slate-300 focus:border-orange-500 rounded-xl p-2.5 text-xs font-medium text-slate-800 leading-relaxed outline-none resize-y"
                  />
                </div>

                {/* Live Demo URL (demo_url) quick inline editor */}
                <div>
                  <label className="block text-[10px] font-black text-emerald-800 mb-1">
                    {isAr ? 'رابط المعاينة الحية (demo_url / Canlı Demo):' : 'Canlı Demo URL (demo_url):'}
                  </label>
                  <input
                    type="url"
                    dir="ltr"
                    value={product.demo_url || product.demoUrl || ''}
                    onChange={(e) => {
                      const raw = e.target.value;
                      updateLiveField('demo_url', raw.trim() ? (sanitizeDemoUrl(raw) || raw) : '');
                    }}
                    placeholder="https://demo.alaareklam.com/..."
                    className="w-full bg-white border border-emerald-300 focus:border-emerald-500 rounded-xl px-3 py-1.5 text-xs font-mono text-slate-800 outline-none"
                  />
                </div>
              </div>
            )}

            {/* Ratings Line with Stars, Review Count, and "طرح سؤال للمسؤول" at the end (No fake customer photos badge) */}
            <div className="flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-zinc-200/80">
              <button 
                type="button"
                onClick={() => {
                  setActiveTab('reviews');
                  setOpenReviewFormSignal((n) => n + 1);
                  setTimeout(() => {
                    scrollToProductSection('product-reviews-section', 'product-description-section', 'reviews');
                  }, 60);
                }}
                className="flex items-center gap-1.5 justify-start hover:opacity-80 transition cursor-pointer"
              >
                {ratingData.count > 0 ? (
                  <>
                    <span className="text-xs font-bold text-amber-600 tabular-nums">{ratingData.average.toFixed(1)}</span>
                    <div className="flex text-amber-400 text-[10px] gap-0.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <i 
                          key={star} 
                          className={ratingData.average >= star ? 'fas fa-star' : ratingData.average >= star - 0.5 ? 'fas fa-star-half-alt' : 'far fa-star'}
                        ></i>
                      ))}
                    </div>
                    <span className="text-xs text-zinc-500 font-medium hover:text-orange-600">
                      ({ratingData.count} {isAr ? 'تقييم' : 'Değerlendirme'})
                    </span>
                  </>
                ) : (
                  <span className="text-xs text-zinc-500 font-medium hover:text-orange-600 flex items-center gap-1">
                    <i className="far fa-star text-amber-500 text-[11px]"></i>
                    <span>{isAr ? 'أضف أول تقييم للمنتج' : 'İlk Değerlendirmeyi Yap'}</span>
                  </span>
                )}
              </button>

              {/* طرح سؤال للمسؤول next to the rating stars at the end of the line */}
              <button
                type="button"
                onClick={() => setIsAskManagerOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs text-zinc-700 hover:text-orange-600 transition cursor-pointer font-semibold bg-[#fafafa] hover:bg-orange-50 px-3 py-1.5 rounded-lg border border-zinc-200"
              >
                <i className="fas fa-comments text-orange-600"></i>
                <span>{isAr ? 'طرح سؤال للمسؤول' : 'Yöneticiye Soru Sor'}</span>
              </button>
            </div>

            {/* 1. Smart UI Badges & Specs Grid with selectable types */}
            {isDigital ? (
              <div className="grid grid-cols-2 gap-2 pt-1.5 pb-1">
                {/* Digital Service Badge */}
                <div className="bg-[#fafafa] border border-zinc-200/80 rounded-xl p-2.5 flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center text-xs shrink-0 border border-orange-200/70">
                    <i className="fas fa-laptop-code"></i>
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] text-zinc-500 block font-semibold leading-none">{isAr ? 'نوع الخدمة' : 'Hizmet Türü'}</span>
                    <span className="text-xs font-bold text-zinc-900 truncate block mt-0.5">
                      {isAr ? 'حلول برمجية ورقمية متكاملة' : 'Yazılım ve Dijital Çözüm'}
                    </span>
                  </div>
                </div>

                {/* Digital Prep / Execution Time Badge */}
                {displayProductionDuration && (
                  <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-2.5 flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center text-xs shrink-0 border border-emerald-200">
                      <i className="fas fa-bolt"></i>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] text-emerald-700/80 block font-semibold leading-none">{isAr ? 'مدة الإنجاز والتنفيذ' : lang === 'en' ? 'Production Time' : 'Üretim Süresi'}</span>
                      <span className="text-xs font-bold text-emerald-900 truncate block mt-0.5">
                        {isAr ? `إنجاز خلال ${formatDurationWithShipping(displayProductionDuration, 'ar')}` : formatDurationWithShipping(displayProductionDuration, lang)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            ) : null}

            {/* Prominent Live Demo CTA Button when demo_url is configured */}
            {liveDemoUrl && (() => {
              const isDesignDemo =
                Number(safeProduct.catId) === 23 ||
                String(safeProduct.subCatName || '').includes('التصميم الغرافيكي') ||
                /^(?:LOGO|CORP-ID|DES-PRINT|DES-SOC|DES-PROD)/i.test(String(safeProduct.sku || safeProduct.id || ''));
              return (
                <a
                  href={liveDemoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-between gap-3 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl px-4 py-3 shadow-sm transition group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                      <i className={`fas ${isDesignDemo ? 'fa-palette' : 'fa-desktop'} text-sm`}></i>
                    </div>
                    <div className="min-w-0 text-start">
                      <span className="block text-xs sm:text-sm font-black leading-tight">
                        {isDesignDemo
                          ? (isAr ? 'معاينة نماذج أعمالنا (Portfolyo Önizleme)' : 'Tasarım Örneklerimizi İncele')
                          : (isAr ? 'معاينة الموقع الحي (Canlı Demo)' : 'Canlı Demo Önizleme')}
                      </span>
                      <span className="block text-[11px] text-emerald-100 font-medium truncate">
                        {isDesignDemo
                          ? (isAr ? 'تصفح معرض تصاميمنا وأعمالنا المنفذة مباشرة قبل الطلب' : 'Sipariş öncesi tasarım portfolyomuzu hemen inceleyin')
                          : (isAr ? 'تصفح وجرّب النظام الفعلي مباشرة قبل الطلب' : 'Sipariş öncesi canlı sistemi hemen inceleyin')}
                      </span>
                    </div>
                  </div>
                  <i className="fas fa-external-link-alt text-xs shrink-0 opacity-90 group-hover:translate-x-0.5 transition-transform"></i>
                </a>
              );
            })()}

            {/* Interactive Options Panel */}
            <div className="bg-[#fafafa] border border-zinc-200/90 p-4 md:p-5 rounded-2xl space-y-5 text-start">
              
              {/* 4. Area Customizer Calculator (If pricingMode is area) - ORDERED FIRST AS REQUESTED FOR ALL MEASUREMENT PRODUCTS */}
              {effectivePricingMode === 'area' && (
                <div className="space-y-4 text-start">
                  <div className="bg-white border border-zinc-200 p-4 rounded-xl space-y-3">
                    <div className="flex justify-between items-center border-b pb-2 border-zinc-100">
                      <span className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
                        <i className="fas fa-ruler-combined text-orange-600"></i>
                        {isAr ? 'تحديد المقاس المطلوب:' : 'İstediğiniz Ölçüler:'}
                      </span>
                      <span className="text-[10px] bg-orange-100 text-orange-800 font-extrabold px-2 py-0.5 rounded-md">
                        {isAr ? 'حسب القياس (سم)' : 'Özel Ölçü (cm)'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                          {isAr ? 'العرض (سم):' : 'Genişlik (cm):'}
                        </label>
                        <input
                          type="number"
                          min="10"
                          max="1000"
                          value={width}
                          onChange={(e) => setWidth(e.target.value)}
                          placeholder="100"
                          className="w-full bg-white text-xs rounded-xl border border-slate-200 p-2.5 outline-none focus:border-orange-600 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                          {isAr ? 'الارتفاع (سم):' : 'Yükseklik (cm):'}
                        </label>
                        <input
                          type="number"
                          min="10"
                          max="1000"
                          value={height}
                          onChange={(e) => setHeight(e.target.value)}
                          placeholder="100"
                          className="w-full bg-white text-xs rounded-xl border border-slate-200 p-2.5 outline-none focus:border-orange-600 font-mono"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-4 pt-1.5">
                      <div className="text-right text-[11px] text-slate-500 font-bold">
                        {isAr ? 'المساحة المحسوبة:' : 'Hesaplanan Alan:'} <span className="font-mono text-orange-700">{computedArea.toFixed(2)} m²</span>
                      </div>
                    </div>

                    {/* Pricing alert rule description */}
                    <p className="text-[10px] text-slate-500 flex items-center gap-1.5">
                      <i className="fas fa-lightbulb text-amber-500 text-[11px] shrink-0"></i>
                      <span>
                        {isAr 
                          ? 'ملاحظة: أقل كمية للحساب هي 1 متر مربع وفقاً لمعايير المطابع التركية.' 
                          : 'Not: Matbaa standartları gereği faturalandırılan minimum alan 1 m²\'dir.'}
                      </span>
                    </p>
                  </div>
                </div>
              )}

              {/* 3. Variant Selector - Clean Options Grid */}
              {((product.variants && product.variants.length > 0) || (isAdminUser && isAdminEditMode)) && (
                <div className="space-y-3 text-start bg-white p-3.5 sm:p-4 rounded-xl border border-zinc-200/90">
                  {isAdminUser && isAdminEditMode && (
                    <div className="flex items-center justify-end gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          const nextIdx = (product.variants?.length || 0) + 1;
                          const newVarId = `${product.sku || product.id}-V${nextIdx}-${Date.now().toString().slice(-3)}`;
                          const newVar = {
                            id: newVarId,
                            sku: newVarId,
                            nameAr: `خيار جديد ${nextIdx}`,
                            nameTr: `Yeni Seçenek ${nextIdx}`,
                            price: product.price || 100,
                            pricingMode: (product.pricingMode || 'unit') as 'unit' | 'area',
                            ebat: '',
                            material: product.material || '',
                            descAr: '',
                            descTr: ''
                          };
                          const nextVariants = [...(product.variants || []), newVar];
                          updateLiveField('variants', nextVariants);
                          setSelectedVariant(newVar);
                        }}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                      >
                        <i className="fas fa-plus text-[10px]"></i>
                        <span>{isAr ? 'إضافة خيار جديد' : 'Yeni Seçenek Ekle'}</span>
                      </button>
                    </div>
                  )}

                  {/* Grid of variant buttons */}
                  {(() => {
                    const variantsList = product.variants || [];
                    const showVariantEbat = hasDistinctVariantSizes(variantsList, product.ebat);
                    const allShortLabels =
                      variantsList.length > 0 &&
                      variantsList.every((v) => getCleanVariantDisplayLabel(v, product, lang).length <= 18);
                    const gridColsClass =
                      allShortLabels && variantsList.length === 4
                        ? 'grid-cols-2 sm:grid-cols-4'
                        : 'grid-cols-2 sm:grid-cols-3';

                    return (
                      <div className={`grid ${gridColsClass} gap-2 sm:gap-2.5`}>
                        {variantsList.map((v) => {
                          const isSelected = selectedVariant?.id === v.id;
                          const cleanLabel = getCleanVariantDisplayLabel(v, product, lang);
                          const variantThumb = !isQuantityOnlyVariant(v, product)
                            ? resolveVariantBrandedPhoto(product, v)
                            : null;
                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => {
                                setSelectedVariant(v);
                                if (variantThumb) {
                                  const idx = imagesList.indexOf(variantThumb);
                                  if (idx >= 0) setActiveImageIndex(idx);
                                }
                              }}
                              className={`p-3 rounded-xl border text-start transition-colors duration-150 flex flex-col justify-between gap-2 cursor-pointer relative group ${
                                isSelected 
                                  ? 'border-zinc-950 bg-zinc-950 text-white' 
                                  : 'border-zinc-200 bg-[#fafafa] text-zinc-900 hover:bg-white hover:border-zinc-400'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2 w-full">
                                <div className="flex items-center gap-2 min-w-0">
                                  {variantThumb && (
                                    <img
                                      src={variantThumb}
                                      alt={cleanLabel}
                                      referrerPolicy="no-referrer"
                                      loading="lazy"
                                      decoding="async"
                                      width={44}
                                      height={44}
                                      className={`w-11 h-11 rounded-lg object-cover shrink-0 border ${
                                        isSelected ? 'border-orange-400' : 'border-zinc-200'
                                      }`}
                                    />
                                  )}
                                  <span className="text-xs sm:text-sm font-bold leading-snug">
                                    {cleanLabel}
                                  </span>
                                </div>
                                {isSelected ? (
                                  <i className="fas fa-check-circle text-xs shrink-0 text-orange-400 mt-0.5"></i>
                                ) : (
                                  <span className="w-2 h-2 rounded-full bg-zinc-300 group-hover:bg-orange-400 shrink-0 mt-1"></span>
                                )}
                              </div>

                              <div className="flex items-center justify-between gap-1 w-full pt-1 border-t border-current/10">
                                {isFreeTrialVariant(v, product) ? (
                                  <span className={`text-xs font-black inline-flex items-center gap-1 ${isSelected ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                    <span dir="ltr" className="tabular-nums">0 ₺</span>
                                    <span>•</span>
                                    <span>{isAr ? 'مجاني 7 أيام' : '7 Gün Ücretsiz'}</span>
                                  </span>
                                ) : v.price ? (
                                  <span dir="ltr" className={`text-xs font-extrabold tabular-nums inline-block ${isSelected ? 'text-orange-400' : 'text-orange-600'}`}>
                                    {formatPrice(v.price)}
                                  </span>
                                ) : (
                                  <span className="text-[10px] opacity-70">{isAr ? 'السعر حسب الطلب' : 'İsteğe Bağlı'}</span>
                                )}
                                {showVariantEbat && v.ebat && (
                                  <span className={`text-[11px] font-semibold px-1.5 py-0.2 rounded ${isSelected ? 'bg-white/15 text-white' : 'bg-zinc-100 text-zinc-600'}`}>
                                    {v.ebat}
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}

                  {/* 👑 Admin Inline Selected Variant Editor (only when Admin Edit mode is active) */}
                  {isAdminUser && isAdminEditMode && selectedVariant && (
                    <div className="mt-3 pt-3 border-t border-amber-200 bg-amber-50/70 p-3 rounded-xl space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-black text-amber-950 flex items-center gap-1.5">
                          <i className="fas fa-pen text-amber-600 text-[10px]"></i>
                          <span>{isAr ? `تعديل بيانات هذا الخيار (${selectedVariant.nameAr}):` : `Seçeneği Düzenle:`}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const filtered = (product.variants || []).filter(item => item.id !== selectedVariant.id);
                            updateLiveField('variants', filtered);
                            setSelectedVariant(filtered[0] || null);
                          }}
                          className="px-2 py-1 bg-rose-100 hover:bg-rose-200 text-rose-700 rounded-lg text-[10px] font-black flex items-center gap-1 transition cursor-pointer"
                        >
                          <i className="fas fa-trash-can text-[10px]"></i>
                          <span>{isAr ? 'حذف هذا الخيار' : 'Seçeneği Sil'}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-700 mb-0.5">{isAr ? 'اسم الخيار (عربي):' : 'Seçenek Adı (AR):'}</label>
                          <input
                            type="text"
                            value={selectedVariant.nameAr || ''}
                            onChange={(e) => {
                              const updatedVar = { ...selectedVariant, nameAr: e.target.value };
                              setSelectedVariant(updatedVar);
                              updateLiveField('variants', (product.variants || []).map(item => item.id === selectedVariant.id ? updatedVar : item));
                            }}
                            className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-700 mb-0.5">{isAr ? 'اسم الخيار (تركي):' : 'Seçenek Adı (TR):'}</label>
                          <input
                            type="text"
                            value={selectedVariant.nameTr || ''}
                            onChange={(e) => {
                              const updatedVar = { ...selectedVariant, nameTr: e.target.value };
                              setSelectedVariant(updatedVar);
                              updateLiveField('variants', (product.variants || []).map(item => item.id === selectedVariant.id ? updatedVar : item));
                            }}
                            className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-700 mb-0.5">{isAr ? 'سعر الخيار (₺):' : 'Seçenek Fiyatı (₺):'}</label>
                          <input
                            type="number"
                            value={selectedVariant.price ?? 0}
                            onChange={(e) => {
                              const updatedVar = { ...selectedVariant, price: Number(e.target.value) || 0 };
                              setSelectedVariant(updatedVar);
                              updateLiveField('variants', (product.variants || []).map(item => item.id === selectedVariant.id ? updatedVar : item));
                            }}
                            className="w-full bg-white border border-emerald-400 rounded-lg px-2 py-1 text-xs font-mono font-black text-emerald-700"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-700 mb-0.5">{isAr ? 'المقاس (Ebat):' : 'Ebat:'}</label>
                          <input
                            type="text"
                            value={selectedVariant.ebat || ''}
                            onChange={(e) => {
                              const updatedVar = { ...selectedVariant, ebat: e.target.value };
                              setSelectedVariant(updatedVar);
                              updateLiveField('variants', (product.variants || []).map(item => item.id === selectedVariant.id ? updatedVar : item));
                            }}
                            className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-slate-800"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-700 mb-0.5">{isAr ? 'الخامة (Material):' : 'Malzeme:'}</label>
                          <input
                            type="text"
                            value={selectedVariant.material || ''}
                            onChange={(e) => {
                              const updatedVar = { ...selectedVariant, material: e.target.value };
                              setSelectedVariant(updatedVar);
                              updateLiveField('variants', (product.variants || []).map(item => item.id === selectedVariant.id ? updatedVar : item));
                            }}
                            className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-slate-800"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 👕 Clothing / Uniform / Custom Size Selector (Driven by Excel devNotes or Apparel Category) */}
              {isWearableApparelProduct && (
                <div className="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 space-y-2.5 shadow-2xs text-start">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
                      <i className="fas fa-shirt text-orange-600"></i>
                      <span>{isAr ? 'اختر القياس المطلوب (Beden Seçimi):' : 'Beden Seçimi:'}</span>
                    </span>
                    <span className="text-[11px] font-extrabold text-orange-700 bg-orange-50 px-2.5 py-0.5 rounded-lg border border-orange-200">
                      {selectedClothingSize === 'MIX'
                        ? (isAr ? 'تشكيلة مقاسات للكميات' : 'Karışık Beden (Toplu Sipariş)')
                        : `${isAr ? 'المقاس المحدد:' : 'Seçili Beden:'} ${selectedClothingSize}`}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {devDirectives.sizeOptions.filter((o) => !o.isMix).map((opt) => {
                      const sz = opt.code;
                      const active = selectedClothingSize === sz;
                      return (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setSelectedClothingSize(sz)}
                          className={`py-2 px-3 rounded-xl border text-xs sm:text-sm font-black font-mono transition-all cursor-pointer flex items-center justify-center gap-1 ${
                            active
                              ? 'bg-orange-500 text-white border-orange-500 shadow-sm ring-2 ring-orange-200'
                              : 'bg-slate-50 hover:bg-orange-50/60 text-slate-800 border-slate-200 hover:border-orange-300'
                          }`}
                        >
                          <span>{isAr ? opt.labelAr : opt.labelTr}</span>
                          {active && <i className="fas fa-check text-[10px]"></i>}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedClothingSize('MIX')}
                    className={`w-full py-2 px-3 rounded-xl border text-xs font-extrabold transition-all cursor-pointer flex items-center justify-between gap-2 ${
                      selectedClothingSize === 'MIX'
                        ? 'bg-orange-500 text-white border-orange-500 shadow-sm ring-2 ring-orange-200'
                        : 'bg-slate-50 hover:bg-orange-50/60 text-slate-700 border-slate-200 hover:border-orange-300'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <i className="fas fa-layer-group text-xs"></i>
                      <span>
                        {isAr
                          ? 'تشكيلة مقاسات متعددة للكميات والشركات (اكتب توزيع الأعداد في الملاحظات)'
                          : 'Toplu Sipariş İçin Karışık Beden Dağılımı (Notlarda belirtiniz)'}
                      </span>
                    </span>
                    {selectedClothingSize === 'MIX' && <i className="fas fa-check-circle text-xs shrink-0"></i>}
                  </button>
                </div>
              )}

              {/* 🎨 Dynamic Color Selector (Activated via Excel devNotes e.g. "اختيار اللون" or "ألوان: أبيض، أسود...") */}
              {devDirectives.enableColors && (
                <div className="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 space-y-2.5 shadow-2xs text-start">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
                      <i className="fas fa-palette text-orange-600"></i>
                      <span>{isAr ? 'اختر اللون المطلوب:' : 'Renk Seçimi:'}</span>
                    </span>
                    <span className="text-[11px] font-extrabold text-orange-700 bg-orange-50 px-2.5 py-0.5 rounded-lg border border-orange-200">
                      {selectedDevColor}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {devDirectives.colorOptions.map((col) => {
                      const active = selectedDevColor === col.code;
                      return (
                        <button
                          key={col.code}
                          type="button"
                          onClick={() => setSelectedDevColor(col.code)}
                          className={`py-1.5 px-3 rounded-xl border text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5 ${
                            active
                              ? 'bg-orange-500 text-white border-orange-500 shadow-sm ring-2 ring-orange-200'
                              : 'bg-slate-50 hover:bg-orange-50/60 text-slate-800 border-slate-200 hover:border-orange-300'
                          }`}
                        >
                          {col.hex && (
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                              style={{ backgroundColor: col.hex }}
                            />
                          )}
                          <span>{isAr ? col.labelAr : col.labelTr}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ✍️ Dynamic Custom Engraving / Printing Text Input (Activated via Excel devNotes e.g. "حفر اسم" / "كتابة نص") */}
              {devDirectives.enableCustomTextInput && (
                <div className="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 space-y-2 shadow-2xs text-start">
                  <label className="block text-xs sm:text-sm font-black text-slate-900">
                    <i className="fas fa-pen-nib text-orange-600 me-1.5"></i>
                    {isAr ? devDirectives.customTextPromptAr : devDirectives.customTextPromptTr}
                  </label>
                  <input
                    type="text"
                    value={customEngravingText}
                    onChange={(e) => setCustomEngravingText(e.target.value)}
                    placeholder={isAr ? 'مثال: اسم الشركة أو الاسم الشخصي المطلوب...' : 'Örn: Firma adı veya yazılacak isim...'}
                    className="w-full bg-slate-50 border border-slate-200 focus:border-orange-400 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 outline-none"
                  />
                </div>
              )}

            {/* 🎨 Collapsible Design Option Selector (Ready File vs Request Custom Design) */}
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
              <button
                type="button"
                onClick={() => setIsDesignSectionOpen(!isDesignSectionOpen)}
                className="w-full p-3.5 sm:p-4 bg-slate-50/90 hover:bg-slate-100 flex items-center justify-between text-start transition cursor-pointer select-none"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center text-sm font-bold border border-orange-200 shrink-0">
                    <i className="fas fa-palette"></i>
                  </div>
                  <div>
                    <span className="text-xs sm:text-sm font-black text-slate-900 block">
                      {isAr ? 'ملف التصميم والطباعة' : 'Tasarım Dosyası ve Baskı'}
                    </span>
                    {customFileName && (
                      <span className="text-[10px] text-emerald-600 font-bold block">
                        {isAr ? `تم اختيار ملف: ${customFileName}` : `Dosya seçildi: ${customFileName}`}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <i className={`fas fa-chevron-${isDesignSectionOpen ? 'up' : 'down'} text-xs text-slate-400 transition-transform duration-200`}></i>
                </div>
              </button>

              {isDesignSectionOpen && (
                <div className="p-4 border-t border-slate-200 space-y-3 bg-slate-50/40 animate-fade-in text-start">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDesignOption('upload')}
                      className={`p-3 rounded-xl border text-xs font-black transition flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer ${
                        designOption === 'upload'
                          ? 'bg-orange-600 text-white border-orange-600 shadow-md ring-2 ring-orange-200'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <i className="fas fa-file-upload text-base"></i>
                      <span>{isAr ? 'لدي تصميم جاهز' : 'Hazır Tasarımım Var'}</span>
                      <span className="text-[11px] opacity-80 font-normal">{isAr ? 'رفع ملف PDF, AI, PSD, CDR' : 'Dosya Yükle (PDF, AI, PSD, CDR)'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDesignOption('request_service')}
                      className={`p-3 rounded-xl border text-xs font-black transition flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer ${
                        designOption === 'request_service'
                          ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-md ring-2 ring-amber-300'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <i className="fas fa-magic text-base text-amber-950"></i>
                      <span>{designFeeInfo.actionTitle}</span>
                      <span className="text-[11px] opacity-90 font-bold">
                        {designFeeInfo.isFree 
                          ? (isAr ? 'عرض خاص مجاني بالكامل لفترة محدودة' : 'Sınırlı süreye özel tamamen ücretsiz')
                          : (isAr ? 'فريقنا يصممه لك + بروفا للواتساب' : 'Tasarım Ekibimiz Hazırlasın')}
                      </span>
                    </button>
                  </div>

                  {/* Tab 1 Content: Upload Ready File */}
                  {designOption === 'upload' ? (
                    <div className="space-y-2 pt-1 animate-fade-in">
                      <div 
                        onDragOver={handleDragOver}
                        onDragLeave={handleDragLeave}
                        onDrop={handleDrop}
                        onClick={() => fileInputRef.current?.click()}
                        className={`border-2 border-dashed rounded-xl p-3.5 text-center cursor-pointer transition duration-300 flex flex-col items-center justify-center gap-1.5 group bg-white ${
                          isDragging ? 'border-orange-500 bg-orange-50/50' : 'border-slate-300 hover:border-orange-500 hover:bg-slate-50'
                        }`}
                      >
                        <input 
                          type="file" 
                          ref={fileInputRef} 
                          className="hidden" 
                          onChange={handleCustomFileChange} 
                          accept="image/*,.pdf,.ai,.psd,.cdr,.eps" 
                        />
                        
                        {isUploading ? (
                          <div className="flex flex-col items-center gap-1">
                            <i className="fas fa-spinner fa-spin text-orange-600 text-lg"></i>
                            <span className="text-[10px] font-bold text-slate-600">
                              {isAr ? 'جاري الرفع إلى Firebase Storage...' : 'Firebase Storage\'a yükleniyor...'}
                            </span>
                          </div>
                        ) : customFileName ? (
                          <div className="flex items-center justify-between w-full px-2" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center gap-2 truncate text-start min-w-0">
                              <i className="fas fa-check-circle text-emerald-500 text-base shrink-0"></i>
                              <span className="text-[11px] font-bold text-slate-700 truncate max-w-[200px] sm:max-w-[300px]">
                                {customFileName}
                              </span>
                            </div>
                            <button 
                              type="button" 
                              onClick={() => {
                                setCustomFileName("");
                                setCustomFileData("");
                                setUploadedFileObj(null);
                              }}
                              className="text-[10px] text-red-500 hover:text-red-700 font-bold bg-red-50 hover:bg-red-100 px-2 py-1 rounded-md transition cursor-pointer"
                            >
                              {isAr ? 'إزالة' : 'Kaldır'}
                            </button>
                          </div>
                        ) : (
                          <>
                            <i className="fas fa-cloud-upload-alt text-slate-400 group-hover:text-orange-500 text-xl transition duration-300"></i>
                            <div>
                              <span className="block text-xs font-bold text-slate-700">
                                {isAr ? 'اضغط لاختيار ملف التصميم أو اسحبه هنا' : 'Dosyayı buraya sürükleyin veya seçin'}
                              </span>
                            </div>
                          </>
                        )}
                      </div>

                      {customFileName && (
                        <DpiCheckerBadge file={uploadedFileObj} fileName={customFileName} lang={lang} />
                      )}
                    </div>
                  ) : (
                    /* Tab 2 Content: Request Custom Design from Alâ Reklam */
                    <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-4 space-y-3 animate-fade-in text-start">
                      <div className="flex items-start gap-2.5 border-b border-amber-200/60 pb-2.5">
                        <div className="w-8 h-8 rounded-full bg-amber-400 text-slate-950 font-black flex items-center justify-center shrink-0 shadow-xs">
                          <i className="fas fa-user-tie text-xs"></i>
                        </div>
                        <div>
                          <strong className="text-xs font-black text-slate-900 block">
                            {isAr ? 'خدمة التصميم المخصص من فريق علاء ريكلام' : 'Alâ Reklam Özel Tasarım Hizmeti'}
                          </strong>
                          <p className="text-[11px] text-slate-700 mt-0.5 leading-relaxed font-bold">
                            {isAr
                              ? 'فريق المصممين المحترفين لدينا سيقوم بإعداد تصميمك الخاص بالكامل وإرسال المسودة المبدئية مباشرة داخل المنصة لمراجعتها وتعديلها حتى اعتمادك النهائي قبل الطباعة!'
                              : 'Tasarım ekibimiz istediğiniz tasarımı hazırlayıp platform üzerinden onayınıza sunacaktır.'}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[11px] font-black text-slate-800">
                          {isAr ? 'اكتب تفاصيل الفكرة، الألوان والنصوص المطلوبة للتصميم:' : 'Tasarımda Yazılacak Metinler & Detaylar:'}
                        </label>
                        <textarea
                          rows={3}
                          value={designRequestNotes}
                          onChange={(e) => setDesignRequestNotes(e.target.value)}
                          placeholder={isAr ? 'مثال: اكتب اسم المحل "مطعم العلاء"، ألوان فضية وذهبية، أرقام الهاتف والشعار...' : 'Tasarım metinleri, renkler, telefon numarası vb...'}
                          className="w-full text-xs p-3 bg-white border border-amber-300 rounded-xl outline-none focus:ring-2 focus:ring-amber-500 font-bold text-slate-800 resize-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[10px] font-bold text-slate-600">
                          {isAr ? 'ارفق شعارك أو نموذج للتصميم إن وجد (اختياري):' : 'Logo veya Örnek Görsel Yükleyin (İsteğe Bağlı):'}
                        </label>
                        <div 
                          onClick={() => fileInputRef.current?.click()}
                          className="bg-white border border-amber-300/80 hover:border-amber-400 rounded-xl p-2.5 text-center cursor-pointer transition flex items-center justify-center gap-2"
                        >
                          <input 
                            type="file" 
                            ref={fileInputRef} 
                            className="hidden" 
                            onChange={handleCustomFileChange} 
                            accept="image/*,.pdf,.ai,.psd" 
                          />
                          <i className={`fas ${customFileName ? 'fa-check-circle text-emerald-500' : 'fa-image text-amber-600'} text-sm`}></i>
                          <span className="text-[11px] font-bold text-slate-700 truncate max-w-[250px]">
                            {customFileName || (isAr ? 'اضغط لإرفاق شعار أو نموذج إرشادي' : 'Logo veya Örnek Dosya Ekle')}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Custom Notes / Instructions directly underneath the collapsible design section (Can write without uploading) */}
            <div className="space-y-1.5 text-start">
              <label className="block text-slate-700 font-extrabold text-xs flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <i className="far fa-edit text-slate-400"></i>
                  <span>{isAr ? 'ملاحظات خاصة بالتنفيذ أو تفاصيل التصميم (بدون الحاجة لرفع ملف):' : 'Sipariş Notu & Detaylar (Dosya yüklemeden yazabilirsiniz):'}</span>
                </span>
              </label>
              <textarea
                rows={2}
                value={calcNote}
                onChange={(e) => setCalcNote(e.target.value)}
                placeholder={isAr ? 'مثال: اكتب النصوص المراد طباعتها، تفاصيل الألوان، روابط Google Drive أو WeTransfer...' : 'Örn: Dosya indirme linki, özel renk tercihleri, yazılacak metinler...'}
                className="w-full bg-white hover:bg-slate-50/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3 outline-none focus:border-orange-600 transition resize-none shadow-2xs font-medium"
              />
            </div>
            </div>
          </div>

          {actionError && (
            <div className="bg-rose-50 text-rose-600 border border-rose-200 text-xs font-bold p-3.5 rounded-2xl flex items-center gap-2.5 mb-4 animate-fade-in text-start">
              <i className="fas fa-exclamation-circle text-sm shrink-0"></i>
              <span>{actionError}</span>
            </div>
          )}

          {/* 👑 Admin Live Price, Unit, Material, Ebat & Availability Editor Strip (Visible on both Mobile & Desktop when Admin Edit Mode is on) */}
          {isAdminUser && isAdminEditMode && (
            <div className="bg-emerald-50/90 border-2 border-emerald-300 rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-xs text-start">
              <div className="flex items-center justify-between border-b border-emerald-200 pb-2">
                <span className="text-xs font-black text-emerald-950 flex items-center gap-1.5">
                  <i className="fas fa-coins text-emerald-600"></i>
                  <span>{isAr ? 'تعديل مباشر: السعر، نظام الحساب، الوحدة، المقاس ومدة التجهيز' : 'Canlı Düzenleme: Fiyat, Birim, Ölçü ve Üretim Süresi'}</span>
                </span>
                <span dir="ltr" className="text-xs font-mono font-black bg-white text-emerald-700 px-2.5 py-0.5 rounded-lg border border-emerald-200">
                  {formatPrice(totalCost)}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[10px] font-black text-emerald-950 mb-1">
                    {isAr ? 'سعر البيع الأساسي (₺):' : 'Temel Satış Fiyatı (₺):'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={product.price ?? 0}
                    onChange={(e) => updateLiveField('price', Number(e.target.value) || 0)}
                    className="w-full bg-white border-2 border-emerald-500 rounded-xl px-2.5 py-1.5 text-sm font-mono font-black text-emerald-700 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black text-emerald-950 mb-1">
                    {isAr ? 'نظام التسعير:' : 'Fiyatlandırma Modu:'}
                  </label>
                  <select
                    value={product.pricingMode || 'unit'}
                    onChange={(e) => updateLiveField('pricingMode', e.target.value as 'unit' | 'area')}
                    className="w-full bg-white border border-emerald-300 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none"
                  >
                    <option value="unit">{isAr ? 'بالقطعة / الباقة (Unit)' : 'Adet / Paket (Unit)'}</option>
                    <option value="area">{isAr ? 'بالمتر المربع (Area m²)' : 'Metrekare (Area m²)'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black text-emerald-950 mb-1">
                    {isAr ? 'ملاحظة الوحدة / الباقة:' : 'Birim / Paket Notu:'}
                  </label>
                  <input
                    type="text"
                    value={product.unitNote || ''}
                    onChange={(e) => updateLiveField('unitNote', e.target.value)}
                    placeholder={isAr ? 'مثال: 1000 Adet أو بالمشروع' : 'Örn: 1000 Adet'}
                    className="w-full bg-white border border-emerald-300 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black text-emerald-950 mb-1">
                    {isAr ? 'حالة التوفر بالمخزون:' : 'Stok Durumu:'}
                  </label>
                  <select
                    value={product.availabilityStatus || 'available'}
                    onChange={(e) => updateLiveField('availabilityStatus', e.target.value as any)}
                    className="w-full bg-white border border-emerald-300 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none"
                  >
                    <option value="available">{isAr ? '✅ متوفر وجاهز' : '✅ Stokta Var'}</option>
                    <option value="in_production">{isAr ? '🖨️ طباعة حسب الطلب' : '🖨️ Üretimde'}</option>
                    <option value="out_of_stock">{isAr ? '⛔ نفد مؤقتاً' : '⛔ Tükendi'}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-1">
                    {isAr ? 'المقاس العام (Ebat):' : 'Genel Ölçü (Ebat):'}
                  </label>
                  <input
                    type="text"
                    value={product.ebat || ''}
                    onChange={(e) => updateLiveField('ebat', e.target.value)}
                    placeholder={isAr ? 'مثال: 8.5x5.4 سم' : 'Örn: 8.5x5.4 cm'}
                    className="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-1">
                    {isAr ? 'الخامة المعتمدة (Material):' : 'Malzeme:'}
                  </label>
                  <input
                    type="text"
                    value={product.material || ''}
                    onChange={(e) => updateLiveField('material', e.target.value)}
                    placeholder={isAr ? 'مثال: كوشيه 350 غرام سلفان مطفي' : 'Örn: 350gr Mat Kuşe'}
                    className="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-1">
                    {isAr ? 'مدة الإنتاج والتجهيز:' : 'Üretim Süresi:'}
                  </label>
                  <input
                    type="text"
                    value={product.prepTime || product.productionDuration || ''}
                    onChange={(e) => {
                      updateLiveField('prepTime', e.target.value);
                      updateLiveField('productionDuration', e.target.value);
                    }}
                    placeholder={isAr ? 'مثال: 3-5 أيام عمل' : 'Örn: 3-5 iş günü'}
                    className="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 🛠️ Umbrella 1 Live-Synced Field Installation Checkbox Add-on */}
          {activeInstallService && installAddonOptions.length > 0 && !selectedIsFreeTrial && (
            <div
              className={`rounded-2xl border-2 p-3.5 sm:p-4 transition-all text-start ${
                includeInstallAddon
                  ? 'bg-orange-50/75 border-orange-500 shadow-xs'
                  : 'bg-amber-50/50 border-amber-200/90 hover:border-orange-300'
              }`}
            >
              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeInstallAddon}
                  onChange={(e) => setIncludeInstallAddon(e.target.checked)}
                  className="mt-0.5 w-5 h-5 rounded-md border-2 border-orange-400 text-orange-600 focus:ring-orange-500 accent-orange-600 cursor-pointer shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
                      <i className="fas fa-tools text-orange-600 text-xs"></i>
                      <span>{isAr ? 'إضافة خدمة التركيب الميداني' : 'Yerinde Montaj Hizmeti Ekle'}</span>
                    </span>
                    <span dir="ltr" className="text-xs sm:text-sm font-black text-orange-700 bg-white border border-orange-200 px-2.5 py-0.5 rounded-lg tabular-nums">
                      + {formatPrice(installAddonCalc.total)}
                    </span>
                  </div>

                  <p className="text-[11px] font-semibold text-slate-600 mt-1 leading-snug">
                    {isAr ? activeInstallService.nameAr : activeInstallService.nameTr || activeInstallService.nameAr}
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[10px] font-bold">
                    {installAddonCalc.isArea ? (
                      <>
                        <span className="bg-white border border-amber-200 text-slate-700 px-2 py-0.5 rounded-md tabular-nums">
                          {isAr
                            ? `${formatPrice(installAddonCalc.unitPrice)} / م² × ${installAddonCalc.billableArea.toFixed(2)} م²`
                            : `${formatPrice(installAddonCalc.unitPrice)} / m² × ${installAddonCalc.billableArea.toFixed(2)} m²`}
                        </span>
                        {installAddonCalc.minArea > 1 && (
                          <span className="bg-amber-100/90 text-amber-900 px-2 py-0.5 rounded-md">
                            {isAr ? `حد أدنى ${installAddonCalc.minArea} م²` : `Min. ${installAddonCalc.minArea} m²`}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="bg-white border border-amber-200 text-slate-700 px-2 py-0.5 rounded-md">
                        {isAr ? 'سعر ثابت للمشروع • بدون شحن (الوزن 0)' : 'Sabit montaj ücreti • Kargosuz'}
                      </span>
                    )}
                    <span className="text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                      {isAr ? 'تنفيذ فريق علاء الميداني' : 'Alaa Montaj Ekibi'}
                    </span>
                  </div>
                </div>
              </label>

              {/* Optional mode selector (e.g. Standard vs Crane vs m²) & manual area if product has no dimension inputs */}
              {includeInstallAddon && (
                <div className="mt-3 pt-2.5 border-t border-orange-200/70 space-y-2.5">
                  {installAddonOptions.length > 1 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {installAddonOptions.map((opt) => {
                        const optPrice = parseNumericPrice(opt.price);
                        const optIsArea = opt.pricingMode === 'area' || /m²|m2|متر/i.test(`${opt.unitNote || ''} ${opt.ebat || ''}`);
                        const isSelectedOpt = activeInstallService.id === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setSelectedInstallSku(opt.id)}
                            className={`text-start px-2.5 py-2 rounded-xl border text-[11px] font-bold transition cursor-pointer flex items-center justify-between gap-2 ${
                              isSelectedOpt
                                ? 'bg-orange-600 text-white border-orange-600 shadow-2xs'
                                : 'bg-white text-slate-700 border-orange-200/80 hover:border-orange-400'
                            }`}
                          >
                            <span className="truncate">{isAr ? opt.nameAr : opt.nameTr || opt.nameAr}</span>
                            <span dir="ltr" className={`font-mono text-[10.5px] font-black shrink-0 ${isSelectedOpt ? 'text-amber-100' : 'text-orange-600'}`}>
                              {formatPrice(optPrice)}{optIsArea ? '/m²' : ''}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {installAddonCalc.isArea && effectivePricingMode !== 'area' && (
                    <div className="flex items-center justify-between gap-2 bg-white border border-orange-200 rounded-xl px-3 py-2">
                      <span className="text-[11px] font-bold text-slate-700">
                        {isAr ? 'مساحة التركيب المطلوبة (م²):' : 'Montaj Alanı (m²):'}
                      </span>
                      <input
                        type="number"
                        min={installAddonCalc.minArea || 1}
                        step="0.5"
                        value={manualInstallArea || String(installAddonCalc.minArea || 1)}
                        onChange={(e) => setManualInstallArea(e.target.value)}
                        className="w-20 text-center font-mono font-black text-xs text-slate-900 bg-orange-50/50 border border-orange-200 rounded-lg py-1 outline-none focus:border-orange-500"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[10.5px] text-slate-600">
                    <span>
                      {isAr
                        ? 'تُضاف خدمة التركيب تلقائياً إلى السلة مع المنتج.'
                        : 'Montaj hizmeti ürünle birlikte sepete otomatik eklenir.'}
                    </span>
                    {onOpenProductModal && (
                      <button
                        type="button"
                        onClick={() => onOpenProductModal(activeInstallService)}
                        className="font-black text-orange-700 hover:underline cursor-pointer shrink-0"
                      >
                        {isAr ? 'تفاصيل الخدمة' : 'Hizmet Detayı'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 5. Cost & Add to Cart Action Bottom Strip (Sleek, proportional design) */}
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-zinc-200 space-y-3">
            {/* Top row: Price, Options Dropdown, and Quantity */}
            <div className="flex items-center justify-between gap-2.5 flex-wrap">
              {/* Price Block: strictly LTR to display [Price] TL cleanly without per-piece subtext */}
              <div className="text-start">
                <div dir="ltr" className="inline-flex items-baseline gap-1.5 flex-wrap">
                  {selectedIsFreeTrial ? (
                    <>
                      <span className="text-2xl sm:text-3xl font-extrabold text-emerald-600 tabular-nums tracking-tight">0 ₺</span>
                      <span className="text-xs font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-lg font-sans">
                        {isAr ? 'تجربة مجانية 7 أيام (بدون بطاقة)' : '7 Gün Ücretsiz Deneme'}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-2xl sm:text-3xl font-extrabold text-zinc-950 tabular-nums tracking-tight">{formatPrice(displayedGrandTotal)}</span>
                      {unitLabel && <span className="text-[11px] font-semibold text-zinc-500 font-sans">{unitLabel}</span>}
                    </>
                  )}

                  {includeInstallAddon && installAddonTotal > 0 && (
                    <span className="text-[10px] font-bold text-orange-900 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-lg flex items-center gap-1 font-sans">
                      <i className="fas fa-tools text-[9px] text-orange-600"></i>
                      <span>{isAr ? `شامل التركيب (+${formatPrice(installAddonTotal)})` : `Montaj Dahil (+${formatPrice(installAddonTotal)})`}</span>
                    </span>
                  )}

                  {standaloneMinArea > 1 && effectivePricingMode === 'area' && (
                    <span className="text-[10px] font-bold text-amber-900 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-lg flex items-center gap-1 font-sans">
                      <i className="fas fa-ruler-combined text-[9px] text-amber-600"></i>
                      <span>{isAr ? `حد أدنى ${standaloneMinArea} م²` : `Min. ${standaloneMinArea} m²`}</span>
                    </span>
                  )}

                  {isRequestingCustomDesign && (
                    <span className="text-[10px] font-bold text-amber-900 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-lg flex items-center gap-1 font-sans">
                      <i className="fas fa-pen-nib text-[9px] text-amber-600"></i>
                      <span>{designFeeInfo.badgeText}</span>
                    </span>
                  )}
                </div>
                {previewExpiryDate && (
                  <div className="text-[11px] font-bold text-emerald-700 mt-1 flex items-center gap-1.5">
                    <i className="far fa-calendar-check text-xs"></i>
                    <span>
                      {isAr
                        ? `صلاحية الاشتراك حتى: ${previewExpiryDate} (${selectedSubscriptionDays} يوم)`
                        : `Abonelik bitiş tarihi: ${previewExpiryDate} (${selectedSubscriptionDays} gün)`}
                    </span>
                  </div>
                )}
                {!selectedIsFreeTrial && pricePerUnitSubtext && (
                  <div className="text-[11px] font-medium text-zinc-500 mt-0.5 tabular-nums">
                    {pricePerUnitSubtext}
                  </div>
                )}
              </div>

              {/* Right side: Quantity Selector (hidden on 7-day free trial) */}
              {!selectedIsFreeTrial && (
              <div className="flex items-center gap-2 flex-wrap">

                {/* Quantity Select Buttons (Shows total pack pieces under الكمية المطلوبة without '=' prefix) */}
                <div className="flex items-center gap-2.5 relative z-20">
                  <div className="flex flex-col items-end">
                    <span className="text-xs text-zinc-800 font-bold leading-snug">{isAr ? 'الكمية المطلوبة:' : 'Sipariş Adedi:'}</span>
                    {qtyRule.isFixedPack && (() => {
                      const isCardItem = /(كرت|كروت|بطاق|kartvizit)/i.test(`${safeProduct.nameAr || ''} ${safeProduct.nameTr || ''} ${safeProduct.printType || ''}`);
                      const unitWord = isAr ? (isCardItem ? 'كرت' : 'قطعة') : 'Adet';
                      const currentQty = Math.max(1, Number(quantity) || 1);
                      const totalPackCount = currentQty * qtyRule.step;
                      return (
                        <span className="text-[10px] font-bold text-amber-900 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 whitespace-nowrap mt-0.5 tabular-nums">
                          {`${totalPackCount.toLocaleString('en-US')} ${unitWord}`}
                        </span>
                      );
                    })()}
                  </div>
                  <div dir="ltr" className="flex items-center bg-white border border-zinc-300 hover:border-zinc-500 rounded-xl overflow-hidden h-9">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setQuantity((prev) => Math.max(1, (Number(prev) || 1) - 1));
                      }}
                      disabled={(Number(quantity) || 1) <= 1}
                      aria-label="Decrease quantity"
                      className="w-9 hover:bg-zinc-100 active:bg-zinc-200 text-zinc-800 hover:text-orange-600 font-bold text-sm border-r border-zinc-200 h-full transition disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center select-none"
                    >
                      −
                    </button>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      max="999999"
                      value={quantity === 0 ? '' : quantity}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          setQuantity(0);
                          return;
                        }
                        const val = parseInt(raw, 10);
                        if (!isNaN(val)) {
                          setQuantity(Math.max(0, val));
                        }
                      }}
                      onBlur={() => {
                        setQuantity((prev) => (!prev || Number(prev) < 1 ? 1 : Number(prev)));
                      }}
                      className="w-12 sm:w-14 text-center font-bold tabular-nums text-sm text-zinc-950 bg-transparent focus:outline-none focus:bg-orange-50/30 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none cursor-text select-all"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setQuantity((prev) => Math.max(1, (Number(prev) || 1) + 1));
                      }}
                      aria-label="Increase quantity"
                      className="w-9 hover:bg-zinc-100 active:bg-zinc-200 text-zinc-800 hover:text-orange-600 font-bold text-sm border-l border-zinc-200 h-full transition cursor-pointer flex items-center justify-center select-none"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
              )}
            </div>

            {/* Urgency Badge: Production Time / Duration */}
            {displayProductionDuration && (
              <div className="flex items-center gap-2 bg-emerald-50/70 border border-emerald-200/80 rounded-xl px-3 py-2 text-[11px] font-semibold text-emerald-900">
                <i className="fas fa-box text-emerald-700 text-xs shrink-0"></i>
                <div className="flex flex-wrap items-center gap-1.5 leading-snug">
                  <span className="font-bold text-emerald-900">
                    {isAr 
                      ? `جاهز خلال ${formatDurationWithShipping(displayProductionDuration, 'ar')}`
                      : lang === 'en'
                      ? `Ready in ${formatDurationWithShipping(displayProductionDuration, 'en')}`
                      : formatDurationWithShipping(displayProductionDuration, 'tr')}
                  </span>
                  <span className="text-[10px] text-emerald-700/90 font-normal">
                    {isAr ? '• إنتاج وتسليم سريع' : lang === 'en' ? '• Fast production & shipping' : '• Hızlı üretim ve kargo'}
                  </span>
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="hidden md:flex items-center gap-2.5 w-full pt-2.5 border-t border-zinc-200/80">
              {/* Favorite Heart Button */}
              {toggleFavorite && (
                <button
                  type="button"
                  onClick={() => toggleFavorite(product.id)}
                  className="h-11 w-11 rounded-xl border border-zinc-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-zinc-500 hover:text-rose-500 flex items-center justify-center transition shrink-0 cursor-pointer active:scale-95"
                  title={isAr ? 'إضافة للمفضلة' : 'Favorilere Ekle'}
                >
                  <i className={`${favorites?.some(f => String(f) === String(product.id)) ? 'fas text-rose-500 scale-110' : 'far text-zinc-500'} fa-heart text-sm transition-transform`}></i>
                </button>
              )}

              {selectedIsFreeTrial ? (
                <button
                  type="button"
                  onClick={openFreeTrialModal}
                  className="flex-1 h-11 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-black text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 shadow-sm transition cursor-pointer active:scale-98"
                >
                  <i className="fas fa-rocket text-xs"></i>
                  <span>
                    {isAr
                      ? 'ابدأ التجربة المجانية الآن (7 أيام — 0 ₺)'
                      : '7 Gün Ücretsiz Denemeyi Başlat (0 ₺)'}
                  </span>
                </button>
              ) : (
                <>
                  {/* Add to Cart (Primary Solid Burnt Orange) */}
                  <button
                    type="button"
                    onClick={handleAddToCartClick}
                    className="flex-1 h-11 bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 transition cursor-pointer active:scale-98"
                  >
                    <i className="fas fa-shopping-cart text-xs"></i>
                    <span>{isAr ? 'إضافة إلى السلة' : 'Sepete Ekle'}</span>
                  </button>

                  {/* Buy Now (High-contrast Editorial Ink Outline) */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      handleAddToCartClick();
                      if (setPage) setPage('checkout');
                    }}
                    className="flex-1 h-11 bg-white hover:bg-zinc-950 text-zinc-950 hover:text-white border border-zinc-900 font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 transition cursor-pointer active:scale-98"
                  >
                    <i className="fas fa-bolt text-xs"></i>
                    <span>{isAr ? 'اشترِ الآن' : 'Hemen Satın Al'}</span>
                  </button>
                </>
              )}
            </div>

            {/* Delivery & Shipping Estimation Box (Hidden on Digital & Field Installation Services - Weight 0) */}
            {!isDigital && !isFieldInstallationService && (
              <div className="bg-[#fafafa] border border-zinc-200/90 rounded-xl p-3.5 sm:p-4 space-y-2.5 mt-3 text-start">
                {/* 1. Destination address selector row */}
                <div className="relative">
                  <div 
                    onClick={() => setIsCitySelectorOpen(!isCitySelectorOpen)}
                    className="flex items-center justify-between cursor-pointer hover:bg-slate-50 p-2 rounded-xl border border-slate-100 transition select-none"
                    title={isAr ? 'اضغط لتغيير عنوان ومدينة التسليم' : 'Teslimat şehrini değiştirmek için tıklayın'}
                  >
                    <span className="text-slate-600 text-xs font-black flex items-center gap-1.5">
                      <i className="fas fa-truck text-orange-500 text-xs"></i>
                      <span>{isAr ? 'عنوان التسليم:' : 'Teslimat Adresi:'}</span>
                    </span>
                    
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-orange-600 bg-orange-50 px-2.5 py-1 rounded-lg border border-orange-200 shadow-2xs">
                      <i className="fas fa-map-marker-alt text-orange-500 text-xs"></i>
                      <span>
                        {destinationCity
                          ? (destinationDistrict ? `${destinationDistrict}, ${destinationCity}` : destinationCity)
                          : (isAr ? 'اختر المدينة / العنوان' : 'Şehir / Adres Seçin')}
                      </span>
                      <i className={`fas fa-chevron-${isAr ? 'left' : 'right'} text-[10px] text-orange-400`}></i>
                    </div>
                  </div>

                  {/* Interactive Dropdown to switch Turkish provinces & districts */}
                  {isCitySelectorOpen && (
                    <div className="absolute end-0 top-full mt-2 w-80 bg-white border border-slate-200 rounded-2xl p-3 shadow-2xl z-50 animate-scale-in space-y-2">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                        <span className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                          <i className="fas fa-map-marker-alt text-orange-600 text-xs"></i>
                          <span>{isAr ? 'اختر مدينة وعنوان التسليم:' : 'Teslimat Şehrini Seçin:'}</span>
                        </span>
                        <button 
                          type="button"
                          onClick={() => setIsCitySelectorOpen(false)}
                          className="text-slate-400 hover:text-slate-600 text-xs font-bold w-6 h-6 rounded-full hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 max-h-56 overflow-y-auto scrollbar-thin">
                        {[
                          { city: 'Mersin', district: 'Toroslar', ar: 'مرسين (طوروسلار)' },
                          { city: 'Mersin', district: 'Akdeniz', ar: 'مرسين (أكدنيز)' },
                          { city: 'Mersin', district: 'Mezitli', ar: 'مرسين (مزتلي)' },
                          { city: 'Mersin', district: 'Yenişehir', ar: 'مرسين (ينيشهير)' },
                          { city: 'Mersin', district: 'Tarsus', ar: 'مرسين (طرسوس)' },
                          { city: 'Adana', district: 'Seyhan', ar: 'أضنة (سيهان)' },
                          { city: 'İstanbul', district: 'Fatih', ar: 'إسطنبول (الفاتح)' },
                          { city: 'İstanbul', district: 'Esenyurt', ar: 'إسطنبول (إيسنيورت)' },
                          { city: 'İstanbul', district: 'Başakşehir', ar: 'إسطنبول (باشاك شهير)' },
                          { city: 'İstanbul', district: 'Şişli', ar: 'إسطنبول (شيشلي)' },
                          { city: 'Ankara', district: 'Çankaya', ar: 'أنقرة (شانكايا)' },
                          { city: 'İzmir', district: 'Konak', ar: 'إزمير (كوناك)' },
                          { city: 'Gaziantep', district: 'Şahinbey', ar: 'غازي عنتاب' },
                          { city: 'Antalya', district: 'Muratpaşa', ar: 'أنطاليا' },
                          { city: 'Bursa', district: 'Osmangazi', ar: 'بورصة' },
                          { city: 'Hatay', district: 'Antakya', ar: 'هاتاي (أنطاكيا)' },
                          { city: 'Konya', district: 'Selçuklu', ar: 'قونية' },
                          { city: 'Kayseri', district: 'Melikgazi', ar: 'قيصري' },
                          { city: 'KSA', district: 'Riyadh', ar: 'المملكة العربية السعودية' },
                          { city: 'UAE', district: 'Dubai', ar: 'الإمارات العربية المتحدة' },
                          { city: 'Qatar', district: 'Doha', ar: 'دولة قطر' },
                        ].map((loc, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              setDestinationCity(loc.city);
                              setDestinationDistrict(loc.district);
                              try {
                                localStorage.setItem('alaa_selected_city', loc.city);
                                localStorage.setItem('alaa_selected_district', loc.district);
                                localStorage.setItem('alaa_selected_country', (loc.city === 'KSA' || loc.city === 'UAE' || loc.city === 'Qatar') ? loc.city : 'TR');
                              } catch (_) {}
                              setIsCitySelectorOpen(false);
                            }}
                            className={`px-2.5 py-2 rounded-xl text-start text-[11px] font-extrabold transition flex items-center justify-between cursor-pointer ${
                              destinationCity === loc.city && destinationDistrict === loc.district
                                ? 'bg-orange-50 text-orange-600 border border-orange-200 shadow-2xs'
                                : 'hover:bg-slate-50 text-slate-700 border border-transparent'
                            }`}
                          >
                            <span className="truncate">{isAr ? loc.ar : `${loc.city} (${loc.district})`}</span>
                            {destinationCity === loc.city && destinationDistrict === loc.district && (
                              <i className="fas fa-check text-[10px] text-orange-600 shrink-0"></i>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* 2. Textual Mathematical Duration Summary & Exact Layout (or Prompt to select address if none chosen) */}
                <div className="pt-2 border-t border-slate-100">
                  {destinationCity.trim() ? (
                    <ShippingDeliveryEstimateBox
                      isShipping={!shippingCalculation.isMersin}
                      daysCount={shippingCalculation.isMersin ? shippingCalculation.productionDays : shippingCalculation.transitDays}
                      deliveryDateStr={shippingCalculation.deliveryDateText}
                      lang={lang}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsCitySelectorOpen(true)}
                      className="w-full py-2.5 px-3.5 rounded-xl bg-orange-50/80 hover:bg-orange-100/80 border border-dashed border-orange-300 text-orange-800 flex items-center justify-between gap-2 transition cursor-pointer group"
                    >
                      <div className="flex items-center gap-2.5 text-start">
                        <i className="fas fa-map-location-dot text-orange-600 text-sm shrink-0"></i>
                        <div>
                          <span className="text-xs font-black text-slate-900 group-hover:text-orange-700 block">
                            {isAr ? 'اختر عنوانك لمعرفة تاريخ التسليم!' : 'Teslimat tarihini öğrenmek için adresinizi seçin!'}
                          </span>
                          <span className="text-[10px] font-bold text-slate-500 block mt-0.5">
                            {isAr
                              ? `مدة التجهيز والإنتاج: ${displayProductionDuration || 'حسب المنتج'} • يُحسب تاريخ التسليم تلقائياً حسب عنوانك`
                              : `Üretim süresi: ${displayProductionDuration || 'Ürüne göre'} • Adresinize göre otomatik hesaplanır`}
                          </span>
                        </div>
                      </div>
                      <i className={`fas fa-chevron-${isAr ? 'left' : 'right'} text-xs text-orange-500 shrink-0`}></i>
                    </button>
                  )}
                </div>
              </div>
            )}

          </div>

        </div>
      </div>

      {/* 👑 Admin Live Bottom Details & Technical Specs Inline Editor */}
      {isAdminUser && isAdminEditMode && (
        <div className="mt-4 bg-slate-100/90 border-2 border-slate-300 rounded-2xl p-4 text-start shadow-2xs">
          <button
            type="button"
            onClick={() => setIsBottomSpecsAdminOpen(!isBottomSpecsAdminOpen)}
            className="w-full flex items-center justify-between text-xs sm:text-sm font-black text-slate-950 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <i className="fas fa-sliders text-orange-600"></i>
              <span>{isAr ? 'تعديل المواصفات الفنية، تعليمات الملفات، والوصف الموسّع (القسم السفلي للصفحة)' : 'Alt Bölüm Teknik Özellikler ve Genişletilmiş Açıklamayı Düzenle'}</span>
            </span>
            <i className={`fas fa-chevron-${isBottomSpecsAdminOpen ? 'up' : 'down'} text-xs text-slate-700`}></i>
          </button>

          {isBottomSpecsAdminOpen && (
            <div className="mt-3 pt-3 border-t border-slate-200 space-y-3 animate-fade-in">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-black text-slate-800">
                      {isAr ? 'الوصف الموسّع الشامل (عربي):' : 'Genişletilmiş Açıklama (Arapça):'}
                    </label>
                    <button
                      type="button"
                      onClick={() => handleAiEnhanceField('expandedDescAr', product.expandedDescAr || product.descAr)}
                      disabled={aiLoadingField === 'expandedDescAr'}
                      className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white font-black text-[11px] rounded-lg flex items-center gap-1 shadow-2xs transition cursor-pointer disabled:opacity-50"
                    >
                      {aiLoadingField === 'expandedDescAr' ? (
                        <i className="fas fa-spinner fa-spin text-[10px]"></i>
                      ) : (
                        <i className="fas fa-wand-magic-sparkles text-amber-300 text-[10px]"></i>
                      )}
                      <span>{isAr ? 'AI توليد/تحسين الوصف' : 'AI Açıklama Üret'}</span>
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={product.expandedDescAr || ''}
                    onChange={(e) => updateLiveField('expandedDescAr', e.target.value)}
                    placeholder={isAr ? 'شرح تفصيلي موسّع يظهر في قسم تفاصيل المنتج...' : 'Detaylı açıklama...'}
                    className="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-xs text-slate-800 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-black text-slate-800">
                      {isAr ? 'المواصفات الفنية (كل ميزة في سطر):' : 'Teknik Özellikler (Her satıra bir özellik):'}
                    </label>
                    <button
                      type="button"
                      onClick={() => handleAiEnhanceField('specifications', Array.isArray(product.specifications) ? product.specifications.join('\n') : product.specifications)}
                      disabled={aiLoadingField === 'specifications'}
                      className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white font-black text-[11px] rounded-lg flex items-center gap-1 shadow-2xs transition cursor-pointer disabled:opacity-50"
                    >
                      {aiLoadingField === 'specifications' ? (
                        <i className="fas fa-spinner fa-spin text-[10px]"></i>
                      ) : (
                        <i className="fas fa-wand-magic-sparkles text-amber-300 text-[10px]"></i>
                      )}
                      <span>{isAr ? 'AI توليد المواصفات' : 'AI Özellikler'}</span>
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={product.specifications || ''}
                    onChange={(e) => updateLiveField('specifications', e.target.value)}
                    placeholder={isAr ? 'دقة طباعة عالية...\nمقاومة للماء والعوامل الجوية...' : 'Teknik özellikler...'}
                    className="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-xs text-slate-800 outline-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-black text-slate-800">
                      {isAr ? 'تعليمات تجهيز ملف الطباعة:' : 'Baskı Dosyası Talimatları:'}
                    </label>
                    <button
                      type="button"
                      onClick={() => handleAiEnhanceField('fileInstructions', Array.isArray(product.fileInstructions) ? product.fileInstructions.join('\n') : (product.fileInstructions || ''))}
                      disabled={aiLoadingField === 'fileInstructions'}
                      className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white font-black text-[11px] rounded-lg flex items-center gap-1 shadow-2xs transition cursor-pointer disabled:opacity-50"
                    >
                      {aiLoadingField === 'fileInstructions' ? (
                        <i className="fas fa-spinner fa-spin text-[10px]"></i>
                      ) : (
                        <i className="fas fa-wand-magic-sparkles text-amber-300 text-[10px]"></i>
                      )}
                      <span>{isAr ? 'AI توليد التعليمات' : 'AI Talimatlar'}</span>
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={product.fileInstructions || ''}
                    onChange={(e) => updateLiveField('fileInstructions', e.target.value)}
                    placeholder={isAr ? 'يرجى إرسال الملف بصيغة PDF أو AI بدقة 300 DPI...' : 'Dosya hazırlama talimatları...'}
                    className="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-xs text-slate-800 outline-none"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 🌟 Complete Trendyol Product Page Flow (Matching Screenshot) */}
      <TrendyolProductDetailsSection
        product={safeProduct}
        selectedVariant={selectedVariant}
        lang={lang}
        productExtraDetails={productExtraDetails}
        productConceptBreakdown={productConceptBreakdown}
        technicalSpecifications={technicalSpecifications}
        fileInstructions={fileInstructions}
        displayMaterial={displayMaterial}
        displayEbat={displayEbat}
        displayProductionDuration={displayProductionDuration}
        resolvedDesc={resolvedDesc}
        ratingData={ratingData}
        userRating={userRating}
        setUserRating={setUserRating}
        userComment={userComment}
        setUserComment={setUserComment}
        userName={userName}
        setUserName={setUserName}
        currentUser={currentUser}
        ratingSuccess={ratingSuccess}
        handleSubmitReview={handleSubmitReview}
        onOpenAskManager={() => setIsAskManagerOpen(true)}
        onOpenSafetyModal={() => setIsSafetyModalOpen(true)}
        onOpenFeedbackModal={() => setIsFeedbackModalOpen(true)}
        similarProducts={similarProducts}
        inspiredProducts={inspiredProducts}
        shoppersAlsoViewedProducts={shoppersAlsoViewedProducts}
        onOpenProductModal={onOpenProductModal}
        addToCart={addToCart}
        toggleFavorite={toggleFavorite}
        favorites={favorites}
        onCouponClaimed={(msg) => {
          setActionError(msg);
          setTimeout(() => setActionError(""), 3000);
        }}
        isAdminUser={isAdminUser}
        isAdminEditMode={isAdminEditMode}
        updateLiveField={updateLiveField}
        onAiEnhanceField={handleAiEnhanceField}
        aiLoadingField={aiLoadingField}
        openReviewFormSignal={openReviewFormSignal}
      />

      {isSafetyModalOpen && (
        <div
          className="fixed inset-0 z-[130] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsSafetyModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-3 text-start"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h4 className="text-sm font-black text-slate-900">
                {isAr ? 'معلومات السلامة وضمان الجودة' : 'Ürün Güvenliği ve Kalite Garantisi'}
              </h4>
              <button
                type="button"
                onClick={() => setIsSafetyModalOpen(false)}
                className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {product.safetyInfo ||
                (isAr
                  ? 'جميع المطبوعات واللوحات الإعلانية تُنتج بخامات أصلية وأحبار معتمدة آمنة للاستخدام التجاري والداخلي والخارجي مع فحص جودة قبل الشحن.'
                  : 'Tüm baskı ve tabela ürünleri sertifikalı mürekkep ve birinci sınıf malzemelerle kalite kontrolünden geçirilerek üretilir.')}
            </p>
            <button
              type="button"
              onClick={() => setIsSafetyModalOpen(false)}
              className="w-full py-2 bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold rounded-xl transition cursor-pointer"
            >
              {isAr ? 'حسناً' : 'Tamam'}
            </button>
          </div>
        </div>
      )}

      {/* 6. Sticky Bottom Mobile Purchase Bar (Fixed at bottom-0, iOS & Trendyol Style) */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 px-3.5 py-2.5 shadow-[0_-6px_25px_rgba(0,0,0,0.09)] z-[100] flex items-center justify-between gap-3">
        {/* Price & Trendyol Lowest Price Highlight */}
        <div className="text-start shrink-0 min-w-[125px] leading-snug">
          <div className="flex flex-col justify-center">
            {(() => {
              const stickyOldPrice = getProductDisplayOldPrice(product, totalCost);
              return (
                <>
                  {stickyOldPrice && stickyOldPrice > totalCost && (
                    <div className="flex items-center gap-1 text-[10px] font-black text-rose-600 leading-none mb-1">
                      <span>{isAr ? 'أقل سعر لآخر 10 أيام!' : 'Son 10 Günün En Düşük Fiyatı!'}</span>
                      <i className="fas fa-info-circle text-[11px] text-rose-400"></i>
                    </div>
                  )}

                  {/* Price Line: Selective Old Slashed Price + Current Bold Price + Currency */}
                  <div dir="ltr" className="inline-flex items-baseline gap-1.5 leading-none flex-wrap">
                    {stickyOldPrice && stickyOldPrice > totalCost && (
                      <span className="text-[11px] text-slate-400 line-through font-semibold font-mono">
                        {stickyOldPrice.toLocaleString('tr-TR')} TL
                      </span>
                    )}
                    <span className="text-xl sm:text-2xl font-extrabold text-orange-600 font-mono tracking-tight">
                      {displayedGrandTotal.toLocaleString('tr-TR')}
                    </span>
                    <span className="text-sm font-black text-orange-600 font-sans">
                      TL <span dir="auto" className="text-[10px] font-bold text-slate-500">{unitLabel}</span>
                    </span>
                  </div>
                </>
              );
            })()}
            {pricePerUnitSubtext && (
              <div className="text-[9.5px] font-extrabold text-slate-500 leading-none mt-0.5">
                {pricePerUnitSubtext}
              </div>
            )}

            {/* Free Shipping & Production Urgency Badges */}
            <div className="flex flex-col gap-0.5 mt-0.5">
              {isFreeShipping && (
                <div className="flex items-center gap-1 text-[10px] font-black text-emerald-600 leading-none">
                  <i className="fas fa-truck text-[11px]"></i>
                  <span>{isAr ? 'شحن مجاني' : 'Kargo Bedava'}</span>
                </div>
              )}
              {displayProductionDuration && (
                <div className="flex items-center gap-1 text-[9.5px] font-black text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded leading-none w-max">
                  <i className="fas fa-box text-emerald-700 text-[10px]"></i>
                  <span>
                    {isAr 
                      ? `خلال ${formatDurationWithShipping(displayProductionDuration, 'ar')}`
                      : formatDurationWithShipping(displayProductionDuration, lang)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Action Buttons: Free Trial Direct Activation OR Design + Buy Now + Add to Cart */}
        <div className="flex-1 flex items-center gap-1.5 sm:gap-2">
          {selectedIsFreeTrial ? (
            <button
              type="button"
              onClick={openFreeTrialModal}
              className="flex-1 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-black text-xs sm:text-sm py-3 px-3 rounded-xl flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/20 transition active:scale-95 cursor-pointer"
            >
              <i className="fas fa-rocket text-xs"></i>
              <span className="whitespace-nowrap">
                {isAr ? 'ابدأ التجربة المجانية (7 أيام — 0 ₺)' : '7 Gün Ücretsiz Başlat (0 ₺)'}
              </span>
            </button>
          ) : (
            <>
              {/* Design Option Toggle Button (Clean without hardcoded fee text) */}
              <button
                type="button"
                onClick={() => setDesignOption(designOption === 'request_service' ? 'upload' : 'request_service')}
                className={`py-2 px-2.5 rounded-xl border flex items-center justify-center gap-1 cursor-pointer select-none text-[10.5px] font-bold transition active:scale-95 shrink-0 ${
                  designOption === 'request_service'
                    ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-2xs font-black ring-2 ring-amber-300'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
                title={isAr ? 'طلب خدمة تصميم احترافي' : 'Özel Tasarım İste'}
              >
                <i className={`fas fa-palette text-xs ${designOption === 'request_service' ? 'text-slate-950' : 'text-orange-600'}`}></i>
                <span className="whitespace-nowrap hidden sm:inline">{isAr ? 'خدمة تصميم' : 'Özel Tasarım'}</span>
                <span className="whitespace-nowrap sm:hidden">{isAr ? 'تصميم' : 'Tasarım'}</span>
                <i className={`fas text-[11px] ${designOption === 'request_service' ? 'fa-check text-slate-950' : 'fa-plus text-slate-400'}`}></i>
              </button>

              {/* Buy Now (Direct Checkout) */}
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  handleAddToCartClick();
                  if (setPage) setPage('checkout');
                }}
                className="bg-white hover:bg-orange-50 active:bg-orange-100 text-orange-600 border-2 border-orange-600 font-extrabold text-xs py-2.5 px-3 rounded-xl flex items-center justify-center gap-1 shadow-2xs transition active:scale-95 cursor-pointer shrink-0"
              >
                <i className="fas fa-bolt text-xs text-orange-600"></i>
                <span className="whitespace-nowrap">{isAr ? 'اشترِ الآن' : 'Hemen Al'}</span>
              </button>

              {/* Primary Add to Cart Button */}
              <button
                type="button"
                onClick={handleAddToCartClick}
                className="flex-1 bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white font-extrabold text-xs sm:text-sm py-2.5 sm:py-3 px-2 sm:px-3 rounded-xl flex items-center justify-center gap-1.5 shadow-md shadow-orange-600/20 transition active:scale-95 cursor-pointer"
              >
                <i className="fas fa-shopping-cart text-xs sm:text-sm"></i>
                <span className="whitespace-nowrap font-extrabold tracking-wide">{isAr ? 'إضافة للسلة' : 'Sepete Ekle'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* 🎁 Modal: 7-Day Free Digital Trial (0 ₺) — Bypasses Payment Gateway */}
      {isTrialModalOpen && (
        <div className="fixed inset-0 z-[999999] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-emerald-100 text-start relative overflow-hidden space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center text-base font-black shadow-sm">
                  <i className="fas fa-rocket"></i>
                </div>
                <div>
                  <h3 className="font-black text-sm text-slate-900">
                    {isAr ? 'تفعيل التجربة المجانية (7 أيام — 0 ₺)' : '7 Günlük Ücretsiz Deneme (0 ₺)'}
                  </h3>
                  <p className="text-[11px] text-emerald-700 font-bold truncate max-w-[240px]">
                    {isAr ? product.nameAr : product.nameTr}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsTrialModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center transition cursor-pointer"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            {trialSuccess ? (
              <div className="space-y-4 py-2 text-center">
                <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center text-2xl mx-auto">
                  <i className="fas fa-check-circle"></i>
                </div>
                <div className="space-y-1">
                  <h4 className="font-black text-base text-slate-900">
                    {isAr ? 'تم تأكيد طلب التجربة المجانية بنجاح!' : 'Ücretsiz Deneme Talebiniz Onaylandı!'}
                  </h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {isAr
                      ? 'سيتواصل معك فريق البرمجة خلال وقت قصير لتسليم رابط الدخول ولوحة التحكم.'
                      : 'Yazılım ekibimiz giriş bilgilerinizi iletmek için en kısa sürede sizinle iletişime geçecektir.'}
                  </p>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 text-xs space-y-1.5 text-start">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-bold">{isAr ? 'رقم الطلب التجريبي:' : 'Deneme Sipariş No:'}</span>
                    <span dir="ltr" className="font-mono font-black text-slate-900">#{trialSuccess.orderId}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-bold">{isAr ? 'القيمة المستحقة:' : 'Tutar:'}</span>
                    <span dir="ltr" className="font-black text-emerald-600">0 ₺</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-bold">{isAr ? 'تاريخ انتهاء التجربة:' : 'Bitiş Tarihi:'}</span>
                    <span dir="ltr" className="font-mono font-black text-emerald-700">{trialSuccess.expiryDate}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsTrialModalOpen(false)}
                  className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-black text-xs transition cursor-pointer"
                >
                  {isAr ? 'حسناً، إغلاق' : 'Tamam, Kapat'}
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitFreeTrial} className="space-y-3.5">
                <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-3 text-[11px] font-bold text-emerald-900 flex items-center justify-between gap-2">
                  <span>
                    {isAr
                      ? 'بدون بطاقة بنكية أو بوابة دفع • فقط أدخل بياناتك للتفعيل'
                      : 'Kredi kartı veya ödeme gerekmez • Sadece bilgilerinizi girin'}
                  </span>
                  {previewExpiryDate && (
                    <span dir="ltr" className="font-mono text-[10px] bg-white px-2 py-0.5 rounded border border-emerald-200 shrink-0">
                      {previewExpiryDate}
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-700 mb-1">
                    {isAr ? 'الاسم الكامل *' : 'Ad Soyad *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={trialName}
                    onChange={(e) => setTrialName(e.target.value)}
                    placeholder={isAr ? 'مثال: أحمد محمد' : 'Örn: Ahmet Yılmaz'}
                    className="w-full bg-slate-50 border border-slate-300 focus:border-emerald-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-900 outline-none transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-700 mb-1">
                    {isAr ? 'رقم الهاتف / واتساب *' : 'Telefon / WhatsApp Numarası *'}
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    required
                    value={trialPhone}
                    onChange={(e) => setTrialPhone(e.target.value)}
                    placeholder="+90 5XX XXX XX XX"
                    className="w-full bg-slate-50 border border-slate-300 focus:border-emerald-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold text-slate-900 outline-none transition text-start"
                  />
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-700 mb-1">
                    {isAr ? 'البريد الإلكتروني *' : 'E-posta Adresi *'}
                  </label>
                  <input
                    type="email"
                    dir="ltr"
                    required
                    value={trialEmail}
                    onChange={(e) => setTrialEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full bg-slate-50 border border-slate-300 focus:border-emerald-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold text-slate-900 outline-none transition text-start"
                  />
                </div>

                {trialError && (
                  <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-2.5 text-xs font-bold flex items-start gap-2">
                    <i className="fas fa-exclamation-circle mt-0.5 shrink-0"></i>
                    <span>{trialError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={trialSubmitting}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-xl font-black text-xs sm:text-sm shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  {trialSubmitting ? (
                    <>
                      <i className="fas fa-spinner fa-spin"></i>
                      <span>{isAr ? 'جاري تفعيل التجربة...' : 'Etkinleştiriliyor...'}</span>
                    </>
                  ) : (
                    <>
                      <i className="fas fa-check-circle"></i>
                      <span>{isAr ? 'تأكيد الطلب التجريبي مجاناً (0 ₺)' : 'Ücretsiz Denemeyi Onayla (0 ₺)'}</span>
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* 💬 Modal: Ask Question to Manager / Admin (طرح سؤال للمسؤول) */}
      {isAskManagerOpen && (
        <div className="fixed inset-0 z-[999999] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 text-start relative overflow-hidden space-y-4">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-orange-500 to-amber-500 text-white flex items-center justify-center text-lg font-black shadow-md">
                  <i className="fas fa-user-shield"></i>
                </div>
                <div>
                  <h3 className="font-black text-sm text-slate-900">
                    {isAr ? 'طرح سؤال لمدير الشركة / المسؤول' : 'Yöneticiye / Yetkiliye Soru Sor'}
                  </h3>
                  <p className="text-[10px] text-slate-400 font-bold truncate max-w-[220px]">
                    {isAr ? `استفسار مباشر عن: ${product.nameAr}` : `Ürün hakkında doğrudan destek: ${product.nameTr}`}
                  </p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => {
                  setIsAskManagerOpen(false);
                  setManagerQuestionSent(false);
                  setManagerQuestionText("");
                }}
                className="w-8 h-8 rounded-full bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center transition cursor-pointer"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            {/* Content Body */}
            {managerQuestionSent ? (
              <div className="py-6 text-center space-y-3">
                <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center text-2xl mx-auto shadow-inner">
                  <i className="fas fa-check-circle"></i>
                </div>
                <h4 className="font-black text-base text-slate-800">
                  {isAr ? 'تم إرسال سؤالك بنجاح إلى المدير!' : 'Sorunuz Yöneticiye İletildi!'}
                </h4>
                <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                  {isAr 
                    ? 'شكرًا لتواصلك المباشر مع إدارة مطبعة علاء ريكلام. سيقوم المدير الفني بالرد على استفسارك في أقرب وقت عبر النظام والواتساب.' 
                    : 'Alâ Reklam yönetimine ulaştığınız için teşekkür ederiz. En kısa sürede yanıtlanacaktır.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setIsAskManagerOpen(false);
                    setManagerQuestionSent(false);
                    setManagerQuestionText("");
                  }}
                  className="bg-orange-500 hover:bg-orange-600 text-white font-black text-xs px-6 py-2.5 rounded-xl transition cursor-pointer mt-2 shadow-sm"
                >
                  {isAr ? 'موافق' : 'Tamam'}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="bg-amber-50 border border-amber-200/80 p-3 rounded-2xl flex items-start gap-2.5">
                  <i className="fas fa-info-circle text-amber-600 text-sm shrink-0 mt-0.5"></i>
                  <p className="text-xs text-amber-900 font-medium leading-relaxed">
                    {isAr 
                      ? 'يمكنك كتابة سؤالك أو مواصفاتك الخاصة مباشرة لمدير الشركة والمطبعة:' 
                      : 'Sorunuzu veya özel talebinizi doğrudan fabrika yöneticisine iletebilirsiniz:'}
                  </p>
                </div>

                <textarea
                  value={managerQuestionText}
                  onChange={(e) => setManagerQuestionText(e.target.value)}
                  placeholder={isAr ? 'اكتب سؤالك هنا (مثال: هل يمكن تجهيز طلبية كروت بقص مخصص خلال يومين؟)' : 'Sorunuzu buraya yazın...'}
                  rows={4}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 focus:outline-none focus:border-orange-500 transition resize-none"
                />

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsAskManagerOpen(false)}
                    className="px-4 py-2 bg-slate-100 text-slate-600 font-black text-xs rounded-xl hover:bg-slate-200 transition cursor-pointer"
                  >
                    {isAr ? 'إلغاء' : 'İptal'}
                  </button>
                  <button
                    type="button"
                    disabled={!managerQuestionText.trim()}
                    onClick={async () => {
                      if (!managerQuestionText.trim()) return;
                      try {
                        await addDoc(collection(db, 'manager_questions'), {
                          productId: product.id,
                          productName: product.nameAr,
                          question: managerQuestionText.trim(),
                          userEmail: currentUser?.email || 'مستخدم زائر',
                          userName: currentUser?.name || 'زائر',
                          createdAt: new Date().toISOString()
                        });
                      } catch (err) {
                        console.warn("Offline question store fallback", err);
                      }
                      setManagerQuestionSent(true);
                    }}
                    className="px-5 py-2 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white font-black text-xs rounded-xl transition cursor-pointer shadow-sm flex items-center gap-1.5"
                  >
                    <i className="fas fa-paper-plane text-xs"></i>
                    <span>{isAr ? 'إرسال للمدير' : 'Yöneticiye Gönder'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 📏 Measurement / Dimensions Popup Modal (شاشة منبثة لكتابة القياس عند الإضافة للسلة) */}
      {isDimensionsModalOpen && (
        <div className="fixed inset-0 z-[999999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4 text-start">
            
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b pb-3 border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-orange-50 text-orange-600 flex items-center justify-center font-bold">
                  <i className="fas fa-ruler-combined text-sm"></i>
                </div>
                <h3 className="text-sm font-bold text-slate-900">
                  {isAr ? 'إدخال أبعاد وقياسات المنتج (سم)' : 'Ürün Ölçülerini Giriniz (cm)'}
                </h3>
              </div>
              <button 
                type="button"
                onClick={() => setIsDimensionsModalOpen(false)}
                className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center text-xs transition cursor-pointer"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            {/* Product summary card */}
            <div className="flex items-center gap-3 bg-slate-50 p-2.5 rounded-xl border border-slate-200/80">
              <img src={getProductDefaultImage(product)} alt="" className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0" loading="lazy" decoding="async"  width={48} height={48}/>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-slate-800 truncate">{isAr ? product.nameAr : product.nameTr}</p>
                <p className="text-[10px] text-slate-500 mt-0.5">{isAr ? 'يرجى كتابة العرض والارتفاع بالسنتمتر (سم)' : 'Lütfen genişlik ve yüksekliği santimetre (cm) giriniz'}</p>
              </div>
            </div>

            {/* Inputs grid with mobile Enter key handler */}
            <div className="grid grid-cols-2 gap-3">
              {/* Width Input */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 block">
                  {isAr ? 'العرض (سم):' : 'Genişlik (cm):'}
                </label>
                <div className="relative">
                  <input 
                    ref={widthInputRef}
                    type="number"
                    min="1"
                    value={width}
                    onChange={(e) => setWidth(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        heightInputRef.current?.focus();
                      }
                    }}
                    placeholder="100"
                    className="w-full bg-white border border-slate-300 rounded-lg pe-3 ps-8 py-2 text-sm font-bold text-slate-800 focus:ring-2 focus:ring-orange-500 focus:border-orange-500 outline-none"
                  />
                  <span className="absolute left-2.5 top-2.5 text-xs font-bold text-slate-400">cm</span>
                </div>
              </div>

              {/* Height Input */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 block">
                  {isAr ? 'الارتفاع (سم):' : 'Yükseklik (cm):'}
                </label>
                <div className="relative">
                  <input 
                    ref={heightInputRef}
                    type="number"
                    min="1"
                    value={height}
                    onChange={(e) => setHeight(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        executeAddToCart();
                      }
                    }}
                    placeholder="200"
                    className="w-full bg-white border border-slate-300 rounded-lg pe-3 ps-8 py-2 text-sm font-bold text-slate-800 focus:ring-2 focus:ring-orange-500 focus:border-orange-500 outline-none"
                  />
                  <span className="absolute left-2.5 top-2.5 text-xs font-bold text-slate-400">cm</span>
                </div>
              </div>
            </div>

            {/* Live calculation banner */}
            <div className="bg-orange-50/80 border border-orange-200/80 rounded-xl p-3 flex items-center justify-between text-xs">
              <div>
                <span className="text-slate-500 font-medium block">{isAr ? 'المساحة المحسوبة:' : 'Hesaplanan Alan:'}</span>
                <span className="font-bold text-slate-800 font-mono text-sm">{computedArea.toFixed(2)} m²</span>
              </div>
              <div className="text-end">
                <span className="text-slate-500 font-medium block">{isAr ? 'المبلغ الإجمالي:' : 'Toplam Tutar:'}</span>
                <span dir="ltr" className="font-black text-orange-600 font-mono text-base">{totalCost} TL</span>
              </div>
            </div>

            {/* Buttons */}
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsDimensionsModalOpen(false)}
                className="w-1/3 py-2.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50 transition cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'İptal'}
              </button>
              <button
                type="button"
                onClick={() => executeAddToCart()}
                className="w-2/3 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold shadow-xs transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <i className="fas fa-shopping-cart text-xs"></i>
                <span>{isAr ? 'تأكيد وإضافة للسلة' : 'Onayla ve Sepete Ekle'}</span>
              </button>
            </div>

          </div>
        </div>
      )}

      {/* 📥 Modal: Download Design Templates (تحميل قوالب التصميم جاهزة بالمليمتر) */}
      {isDownloadModalOpen && (
        <div className="fixed inset-0 z-[999999] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in text-start">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 space-y-4 relative">
            <div className="flex items-center justify-between border-b border-slate-150 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center text-lg border border-orange-200">
                  <i className="fas fa-file-download"></i>
                </div>
                <div>
                  <h3 className="font-black text-sm text-slate-900">
                    {isAr ? 'تحميل قوالب التصميم الجاهزة للطباعة' : 'Baskı Tasarım Şablonları İndir'}
                  </h3>
                  <p className="text-[11px] text-slate-400 font-bold truncate max-w-[260px]">
                    {isAr ? `قوالب مقاسات وهوامش قص معتمدة: ${product.nameAr}` : `Ölçü ve kesim payı onaylı şablonlar: ${product.nameTr}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsDownloadModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition cursor-pointer"
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              {isAr
                ? 'تحتوي هذه القوالب على خطوط القص الآمنة (Safety Margin) وهوامش التسييل (Bleed) ودقة 300 DPI ونظام ألوان CMYK الجاهز للماكينات مباشرة.'
                : 'Şablonlar CMYK renk formatı, 300 DPI çözünürlük ve kesim taşma paylarını içerir.'}
            </p>

            {downloadStatus && (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold p-2.5 rounded-xl flex items-center gap-2 animate-fade-in">
                <i className="fas fa-check-circle text-emerald-600"></i>
                <span>{downloadStatus}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              {/* Illustrator Template */}
              <a
                href={product.templateUrl || product.image}
                download={`${product.id}-template.ai`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  setDownloadStatus(isAr ? 'جارٍ تنزيل قالب Adobe Illustrator (.AI)' : 'Adobe Illustrator (.AI) şablonu indiriliyor');
                  setTimeout(() => setDownloadStatus(''), 4000);
                }}
                className="p-3.5 rounded-2xl border border-orange-200 bg-orange-50/60 hover:bg-orange-100/70 transition flex flex-col items-center justify-center gap-1.5 text-center group cursor-pointer shadow-2xs"
              >
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 font-black flex items-center justify-center text-sm shadow-xs">
                  AI
                </div>
                <span className="text-xs font-black text-slate-800">Adobe Illustrator</span>
                <span className="text-[10px] text-orange-700 font-bold">.AI Vector</span>
              </a>

              {/* Photoshop Template */}
              <a
                href={product.templateUrl || product.image}
                download={`${product.id}-template.psd`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  setDownloadStatus(isAr ? 'جارٍ تنزيل قالب Photoshop (.PSD)' : 'Photoshop (.PSD) şablonu indiriliyor');
                  setTimeout(() => setDownloadStatus(''), 4000);
                }}
                className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-slate-100 transition flex flex-col items-center justify-center gap-1.5 text-center group cursor-pointer shadow-2xs"
              >
                <div className="w-10 h-10 rounded-xl bg-slate-900 text-white font-black flex items-center justify-center text-sm shadow-xs">
                  Ps
                </div>
                <span className="text-xs font-black text-slate-800">Adobe Photoshop</span>
                <span className="text-[10px] text-slate-700 font-bold">.PSD 300 DPI</span>
              </a>

              {/* PDF Vector Template */}
              <a
                href={product.templateUrl || product.image}
                download={`${product.id}-template.pdf`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  setDownloadStatus(isAr ? 'جارٍ تنزيل قالب PDF فيكتور للطباعة' : 'Baskıya hazır PDF şablonu indiriliyor');
                  setTimeout(() => setDownloadStatus(''), 4000);
                }}
                className="p-3.5 rounded-2xl border border-rose-200 bg-rose-50/60 hover:bg-rose-100/70 transition flex flex-col items-center justify-center gap-1.5 text-center group cursor-pointer shadow-2xs"
              >
                <div className="w-10 h-10 rounded-xl bg-rose-600 text-white font-black flex items-center justify-center text-sm shadow-xs">
                  PDF
                </div>
                <span className="text-xs font-black text-slate-800">Print Ready PDF</span>
                <span className="text-[10px] text-rose-700 font-bold">.PDF Vector</span>
              </a>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-[11px] text-slate-600 space-y-1">
              <span className="font-bold text-slate-800 flex items-center gap-1.5">
                <i className="fas fa-ruler-combined text-orange-600 text-xs"></i>
                <span>
                  {lang === 'ar'
                    ? 'مواصفات تجهيز الملف:'
                    : lang === 'en'
                      ? 'Print File Specifications:'
                      : 'Baskı Dosyası Hazırlık Özellikleri:'}
                </span>
              </span>
              <p>
                {lang === 'ar'
                  ? '• دقة الصورة لا تقل عن 300 DPI.'
                  : lang === 'en'
                    ? '• Image resolution should be at least 300 DPI.'
                    : '• Görsel çözünürlüğü en az 300 DPI olmalıdır.'}
              </p>
              <p>
                {lang === 'ar'
                  ? '• ترك هامش أمان داخلي 3 مم من كافة الجهات لتفادي القص.'
                  : lang === 'en'
                    ? '• Leave a 3 mm inner safe margin on all sides to avoid trimming.'
                    : '• Kesim payı için tüm kenarlardan 3 mm iç güvenlik boşluğu bırakın.'}
              </p>
              <p>
                {lang === 'ar'
                  ? '• تحويل كافة الخطوط إلى منحنيات Outlines / Curves.'
                  : lang === 'en'
                    ? '• Convert all fonts to Outlines / Curves.'
                    : '• Tüm yazı tiplerini vektöre (Outlines / Curves) çevirin.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Video Showcase of Product */}
      {isVideoModalOpen && (
        <div className="fixed inset-0 z-[999999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in text-start">
          <div className="bg-slate-900 rounded-3xl max-w-2xl w-full p-5 shadow-2xl border border-slate-800 text-white space-y-3 relative">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <i className="fas fa-play-circle text-orange-500 text-base"></i>
                <h3 className="font-black text-sm">{isAr ? `فيديو توضيحي: ${product.nameAr}` : `Ürün Videosu: ${product.nameTr}`}</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsVideoModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition cursor-pointer"
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            </div>

            <div className="relative aspect-video rounded-2xl overflow-hidden bg-black flex items-center justify-center border border-slate-800">
              <img
                src={getSafeImageSrc(imagesList[0], getProductDefaultImage(product))}
                alt={product.nameAr}
                className="w-full h-full object-cover opacity-80"
               loading="lazy" decoding="async" width={400} height={400}/>
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30 flex flex-col justify-between p-4">
                <div className="bg-black/60 backdrop-blur-md px-3 py-1 rounded-full text-xs font-bold text-amber-300 w-fit">
                  استعراض زوايا الإضاءة وسماكة الورنيش البارز 700 gr
                </div>
                <div className="flex items-center justify-center">
                  <div className="w-16 h-16 rounded-full bg-orange-500/90 hover:bg-orange-600 text-white flex items-center justify-center text-xl shadow-2xl cursor-pointer hover:scale-110 transition active:scale-95">
                    <i className="fas fa-play ms-1"></i>
                  </div>
                </div>
                <div className="text-center text-xs text-slate-300 font-medium">
                  {isAr ? 'جودة وتفاصيل فاخرة مطابقة للمعايير الأوروبية والتركية' : 'Alâ Reklam Üretim Kalitesi'}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 🖼️ Modal: Upload / Add extra image to gallery */}
      {isUploadImageModalOpen && (
        <div className="fixed inset-0 z-[999999] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in text-start">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4 relative">
            <div className="flex items-center justify-between border-b border-slate-150 pb-3">
              <div className="flex items-center gap-2">
                <i className="fas fa-camera text-orange-500 text-base"></i>
                <h3 className="font-black text-sm text-slate-900">
                  {isAr ? 'إضافة صورة جديدة لمعرض المنتج' : 'Ürün Galerisine Görsel Ekle'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsUploadImageModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition cursor-pointer"
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {isAr ? 'رابط الصورة المباشر (URL):' : 'Görsel Bağlantısı (URL):'}
                </label>
                <input
                  type="url"
                  value={extraImageUrl}
                  onChange={(e) => setExtraImageUrl(e.target.value)}
                  placeholder="https://images.unsplash.com/..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono outline-none focus:border-orange-500"
                />
              </div>

              <div className="text-center text-xs text-slate-400 font-bold">— {isAr ? 'أو ارفع من جهازك' : 'veya Dosya Seç'} —</div>

              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={async (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
                    await handleAdminUploadImageFiles(e.dataTransfer.files, false);
                    setIsUploadImageModalOpen(false);
                  }
                }}
                className="border-2 border-dashed border-slate-300 hover:border-orange-500 rounded-xl p-4 text-center cursor-pointer flex flex-col items-center justify-center gap-1 transition bg-slate-50/50 hover:bg-orange-50/30"
              >
                <i className={`fas ${isUploadingAdminMainImage ? 'fa-spinner fa-spin text-orange-500' : 'fa-cloud-upload-alt text-slate-400'} text-2xl`}></i>
                <span className="text-xs font-bold text-slate-700">
                  {isAr ? 'اختر صورة من جهازك أو اسحبها وأفلتها هنا' : 'Cihazdan Fotoğraf Seç veya Sürükle Bırak'}
                </span>
                <span className="text-[10px] text-slate-400">PNG, JPG, WebP (1200×1200 HD 1:1)</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={async (e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      await handleAdminUploadImageFiles(e.target.files, false);
                      setIsUploadImageModalOpen(false);
                    }
                    e.target.value = '';
                  }}
                />
              </label>

              {extraImageUrl.trim() && (
                <button
                  type="button"
                  onClick={async () => {
                    if (extraImageUrl.trim()) {
                      const cleanUrl = extraImageUrl.trim();
                      setCustomGalleryImages(prev => [cleanUrl, ...prev]);
                      const base = liveProduct || initialProductProp;
                      const prevImgs = (base.images && base.images.length > 0 ? base.images : base.image ? [base.image] : []).filter(
                        (u) => u && !isPlaceholderImage(u) && u !== cleanUrl
                      );
                      const nextImages = [cleanUrl, ...prevImgs];
                      const syncedProduct = syncImageAcrossQuantityVariants(base, cleanUrl, nextImages);
                      setLiveProduct(syncedProduct);
                      setExtraImageUrl('');
                      setActiveImageIndex(0);
                      setIsUploadImageModalOpen(false);
                      try {
                        await saveProductToFirestore(syncedProduct);
                        const dbIdx = PRODUCTS_DB.findIndex((p) => p.id === syncedProduct.id);
                        if (dbIdx !== -1) PRODUCTS_DB[dbIdx] = syncedProduct;
                        setHasUnsavedAdminChanges(false);
                        onAdminProductUpdated?.(syncedProduct);
                        window.dispatchEvent(new Event('alaa-products-updated'));
                      } catch (err) {
                        console.error('Failed to auto-save pasted image URL:', err);
                      }
                    }
                  }}
                  className="w-full py-2.5 bg-orange-500 hover:bg-orange-600 text-white rounded-xl text-xs font-black transition cursor-pointer shadow-sm"
                >
                  {isAr ? 'إضافة إلى المعرض' : 'Galeriye Ekle'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ⭐ Feedback / Share Feedback Modal (شارك ملاحظاتك) */}
      {isFeedbackModalOpen && (
        <div className="fixed inset-0 z-[999999] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 text-start relative overflow-hidden space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center text-base font-black shadow-xs">
                  ⭐
                </div>
                <div>
                  <h3 className="font-black text-sm text-slate-900">
                    {isAr ? 'شارك ملاحظاتك واقتراحاتك' : 'Geri Bildiriminizi Paylaşın'}
                  </h3>
                  <p className="text-[10px] text-slate-400 font-bold">
                    {isAr ? 'رأيك يساعدنا في تحسين تجربة التسوق وجودة المنتجات' : 'Fikirleriniz ürünlerimizi geliştirmemize yardımcı olur'}
                  </p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => {
                  setIsFeedbackModalOpen(false);
                  setFeedbackSent(false);
                  setFeedbackText("");
                }}
                className="w-8 h-8 rounded-full bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center transition cursor-pointer"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            {feedbackSent ? (
              <div className="py-6 text-center space-y-2">
                <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center text-xl mx-auto">
                  <i className="fas fa-check"></i>
                </div>
                <h4 className="font-black text-sm text-slate-800">
                  {isAr ? 'شكراً لك! تم استلام ملاحظاتك بنجاح.' : 'Teşekkürler! Geri bildiriminiz alındı.'}
                </h4>
                <p className="text-xs text-slate-500">
                  {isAr ? 'نقدّر وقتك ومشاركتك القيّمة لتطوير خدمات علاء ريكلام.' : 'Değerli katkınız için teşekkür ederiz.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setIsFeedbackModalOpen(false);
                    setFeedbackSent(false);
                    setFeedbackText("");
                  }}
                  className="mt-3 px-5 py-2 bg-orange-500 text-white font-bold text-xs rounded-xl cursor-pointer"
                >
                  {isAr ? 'تم' : 'Tamam'}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <textarea
                  rows={4}
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                  placeholder={isAr ? 'اكتب ملاحظاتك، اقتراحاتك، أو أي تفاصيل ترغب بتحسينها في هذا المنتج...' : 'Bu ürün hakkında öneri ve düşüncelerinizi yazın...'}
                  className="w-full text-xs p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-orange-500 resize-none font-medium"
                />

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsFeedbackModalOpen(false)}
                    className="px-4 py-2 bg-slate-100 text-slate-600 text-xs font-bold rounded-xl hover:bg-slate-200 cursor-pointer"
                  >
                    {isAr ? 'إلغاء' : 'İptal'}
                  </button>
                  <button
                    type="button"
                    disabled={!feedbackText.trim()}
                    onClick={() => {
                      if (!feedbackText.trim()) return;
                      setFeedbackSent(true);
                    }}
                    className="px-5 py-2 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white text-xs font-black rounded-xl transition cursor-pointer shadow-xs"
                  >
                    {isAr ? 'إرسال الملاحظات' : 'Gönder'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 🧾 Interactive KDV / VAT Explanation Modal */}
      {isKdvModalOpen && (
        <div className="fixed inset-0 z-[999999] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 text-start relative overflow-hidden space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center text-lg font-black border border-orange-200">
                  <i className="fas fa-receipt"></i>
                </div>
                <div>
                  <h3 className="font-black text-sm text-slate-900">
                    {isAr ? KDV_EXPLANATION.ar.title : KDV_EXPLANATION.tr.title}
                  </h3>
                  <span className="text-[10px] text-slate-400 font-bold block">
                    {isAr ? 'الشفافية الضريبية والمالية' : 'Vergi & Mali Şeffaflık'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsKdvModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center text-xs transition cursor-pointer"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <div className="bg-orange-50/60 border border-orange-100 rounded-2xl p-4 text-xs font-bold text-slate-700 leading-relaxed space-y-2">
              <p>{isAr ? KDV_EXPLANATION.ar.desc : KDV_EXPLANATION.tr.desc}</p>
              <div className="pt-2 border-t border-orange-200/60 flex items-center justify-between text-[11px] text-slate-900 font-mono">
                <span>{isAr ? 'نسبة الضريبة الرسمية في تركيا:' : 'Türkiye Resmi KDV Oranı:'}</span>
                <span className="font-black bg-orange-100 px-2 py-0.5 rounded">%20 KDV</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsKdvModalOpen(false)}
              className="w-full bg-slate-900 hover:bg-slate-800 text-white font-black text-xs py-3 rounded-xl transition cursor-pointer"
            >
              {isAr ? 'فهمت ذلك' : 'Anladım'}
            </button>
          </div>
        </div>
      )}

      {/* Fullscreen Product Image Zoom Lightbox */}
      {isImageLightboxOpen && (
        <div
          onClick={() => setIsImageLightboxOpen(false)}
          className="fixed inset-0 z-[20000] bg-black/92 backdrop-blur-md flex items-center justify-center p-4 md:p-8 cursor-zoom-out select-none animate-fade-in"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsImageLightboxOpen(false);
            }}
            aria-label={isAr ? 'إغلاق التكبير' : 'Kapat'}
            className="fixed top-4 end-4 z-20 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white border border-white/20 flex items-center justify-center transition cursor-pointer"
          >
            <i className="fas fa-times text-lg"></i>
          </button>

          {imagesList.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveImageIndex((prev) => (prev - 1 + imagesList.length) % imagesList.length);
                }}
                aria-label="Previous image"
                className="fixed start-4 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white border border-white/20 flex items-center justify-center transition cursor-pointer"
              >
                <i className={`fas ${isAr ? 'fa-chevron-right' : 'fa-chevron-left'} text-base`}></i>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveImageIndex((prev) => (prev + 1) % imagesList.length);
                }}
                aria-label="Next image"
                className="fixed end-4 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white border border-white/20 flex items-center justify-center transition cursor-pointer"
              >
                <i className={`fas ${isAr ? 'fa-chevron-left' : 'fa-chevron-right'} text-base`}></i>
              </button>
            </>
          )}

          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-[94vw] max-h-[88vh] flex flex-col items-center gap-3 cursor-default"
          >
            <img
              src={getSafeImageSrc(
                imagesList[activeImageIndex] ||
                activeVariantPhoto ||
                undefined,
                NO_IMAGE_PLACEHOLDER_SVG
              )}
              alt={isAr ? product.nameAr : product.nameTr}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[82vh] object-contain rounded-xl shadow-2xl bg-white/5"
            />
            <div className="px-4 py-1.5 rounded-full bg-white/15 text-white text-xs font-bold backdrop-blur-xs flex items-center gap-3">
              <span className="truncate max-w-[70vw]">{isAr ? product.nameAr : product.nameTr}</span>
              {imagesList.length > 1 && (
                <span className="text-orange-300 font-mono">
                  {activeImageIndex + 1} / {imagesList.length}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
});

export default ProductPage;
