import React, { useState, useEffect, useRef } from 'react';
import { Lang, Product, CartItem, User } from '../types';
import { PRODUCTS_DB, CATEGORIES, INITIAL_STATIC_PRODUCTS } from '../constants';
import { LogoVisualizer } from './LogoVisualizer';
import { getProductRatingData, addProductReview } from '../ratings';
import { saveUserToFirestore, saveDesignRequestToFirestore } from '../firebaseService';
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { collection, addDoc } from "firebase/firestore";
import { db, storage } from "../firebase";
import { useCurrency } from '../CurrencyContext';
import DpiCheckerBadge from './DpiCheckerBadge';
import SEOHelmet from './SEOHelmet';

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
        "Milimetrik ölçü uyumu için CNC/Lazer hassas kesim teknolojisi."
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
}

export const ProductPage: React.FC<ProductPageProps> = React.memo(({
  product,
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
}) => {
  const { formatPrice } = useCurrency();
  const isAr = lang === 'ar';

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
  const [ratingData, setRatingData] = useState(() => getProductRatingData(product.id, lang));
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

  // Layout tabs: specifications vs instructions vs reviews
  const [activeTab, setActiveTab] = useState<'specs' | 'instructions' | 'reviews'>('specs');

  // Sticky bottom bar always visible on product page
  const [showStickyHeader, setShowStickyHeader] = useState(true);
  const [isSideCartCollapsed, setIsSideCartCollapsed] = useState(false);

  useEffect(() => {
    setShowStickyHeader(true);
  }, []);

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

  // Quantity and Customization states
  const [quantity, setQuantity] = useState(1);
  const [selectedVariant, setSelectedVariant] = useState<any>(
    product.variants && product.variants.length > 0 ? product.variants[0] : null
  );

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

      const storageRef = ref(storage, `design_requests/${currentUser.id}/${uniqueFileName}`);
      const snapshot = await uploadBytes(storageRef, file);
      const downloadUrl = await getDownloadURL(snapshot.ref);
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
    setRatingData(getProductRatingData(product.id, lang));
    setQuantity(1);
    setRatingSuccess(false);
    setUserComment("");
    setUserName("");
    // Scroll to top of page on load
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [product?.id, lang]);

  // Sync state with prefilled values
  useEffect(() => {
    if (prefilledWidth) setWidth(prefilledWidth);
    if (prefilledHeight) setHeight(prefilledHeight);
  }, [prefilledWidth, prefilledHeight]);

  // Auto select first variant if available
  useEffect(() => {
    if (product?.variants && product.variants.length > 0 && !selectedVariant) {
      setSelectedVariant(product.variants[0]);
    }
  }, [product]);

  // Calculate price with reliable fallback
  const getBasePrice = () => {
    if (selectedVariant && selectedVariant.price && selectedVariant.price > 0) return selectedVariant.price;
    if (product?.variants && product.variants.length > 0) {
      const vWithPrice = product.variants.find(v => v.price && v.price > 0);
      if (vWithPrice) return vWithPrice.price;
    }
    if (product?.price && product.price > 0) return product.price;
    return 150; // Fallback to avoid 0 TL bug
  };

  const basePrice = getBasePrice();
  let finalItemPrice = basePrice;
  let computedArea = 0;

  if (product.pricingMode === 'area') {
    const wNum = parseFloat(width) || 0;
    const hNum = parseFloat(height) || 0;
    computedArea = (wNum * hNum) / 10000; // convert cm2 to m2
    // Minimum 1 square meter pricing rule commonly used in Turkey
    const areaForBilling = Math.max(1, computedArea);
    finalItemPrice = Math.round(basePrice * areaForBilling);
  }

  const totalCost = finalItemPrice * quantity;

  // Handle Add to Cart (Triggers measurement modal if area product)
  const handleAddToCartClick = () => {
    setActionError("");

    // If product is measurement/area based, trigger dimensions popup modal first
    if (product.pricingMode === 'area') {
      setIsDimensionsModalOpen(true);
      return;
    }

    executeAddToCart();
  };

  const executeAddToCart = () => {
    let combinedNote = calcNote.trim();
    if (designOption === 'request_service') {
      const designMsg = isAr
        ? `🎨 [طلب خدمة تصميم مخصص من المنصة]: ${designRequestNotes.trim() || 'يرجى التواصل عبر المنصة للتصميم'}`
        : `🎨 [Alâ Reklam Özel Tasarım Talebi]: ${designRequestNotes.trim() || 'Platform üzerinden tasarım detayı alınacak'}`;
      combinedNote = combinedNote ? `${designMsg} | ${combinedNote}` : designMsg;
    }

    const item: CartItem = {
      id: `CART-${Date.now()}`,
      productId: product.id,
      productName: isAr ? product.nameAr : product.nameTr,
      variantName: selectedVariant ? (isAr ? selectedVariant.nameAr : selectedVariant.nameTr) : undefined,
      price: finalItemPrice,
      quantity: quantity,
      width: product.pricingMode === 'area' ? parseFloat(width) : undefined,
      height: product.pricingMode === 'area' ? parseFloat(height) : undefined,
      area: product.pricingMode === 'area' ? computedArea : undefined,
      hasBleed: product.pricingMode === 'area' ? hasBleed : undefined,
      note: combinedNote || undefined,
      image: customFileData || product.image,
      fileName: customFileName || (designOption === 'request_service' ? (isAr ? '✨ طلب تصميم خاص من فريق علاء ريكلام' : '✨ Alâ Reklam Özel Tasarım') : undefined),
      fileUrl: customFileData || undefined
    };
    addToCart(item);
    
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

    setRatingData(getProductRatingData(product.id, lang));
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

  // Related / cross-selling smart recommendations (ذكاء بقلب ذكاء)
  const relatedProducts = (() => {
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

    const recommendedIds = complementaryMap[product.id] || [];
    let recommendations = PRODUCTS_DB.filter(p => recommendedIds.includes(p.id) && p.id !== product.id);
    
    if (recommendations.length < 4) {
      const sameCat = PRODUCTS_DB.filter(p => p.catId === product.catId && p.id !== product.id && !recommendations.some(r => r.id === p.id));
      recommendations = [...recommendations, ...sameCat];
    }
    
    if (recommendations.length < 4) {
      const fallback = PRODUCTS_DB.filter(p => p.id !== product.id && !recommendations.some(r => r.id === p.id));
      recommendations = [...recommendations, ...fallback];
    }
    
    return recommendations.slice(0, 4);
  })();

  // Robust bilingual description resolution: Never display Arabic text when Turkish is chosen
  const resolvedDesc = (() => {
    if (isAr) {
      return product.descAr || product.descTr || '';
    }
    const arabicRegex = /[\u0600-\u06FF]/;
    if (product.descTr && !arabicRegex.test(product.descTr)) {
      return product.descTr;
    }
    const staticItem = INITIAL_STATIC_PRODUCTS.find(p => p.id === product.id);
    if (staticItem?.descTr && !arabicRegex.test(staticItem.descTr)) {
      return staticItem.descTr;
    }
    // Clean Turkish default if description contains Arabic
    return 'Yüksek kaliteli malzeme ve profesyonel baskı standartları ile işletmenize özel üretilmektedir.';
  })();

  // Marketing Badges flags (with defaults if not explicitly set)
  const isFreeShipping = product.freeShipping !== false; // Default true or as configured in admin
  const hasCoupon = Boolean(product.hasCoupon);
  const isAdvantageous = Boolean(product.isAdvantageous);

  return (
    <div className="w-full max-w-[1400px] mx-auto px-2.5 sm:px-6 lg:px-8 pt-1.5 md:pt-6 pb-20 md:pb-12 font-sans relative">
      
      {/* 🚀 Dynamic SEO Metadata for Product Page */}
      <SEOHelmet
        lang={lang}
        title={isAr ? `${product.nameAr} - طباعة مخصصة عالية الجودة` : `${product.nameTr} - Özel Baskı ve Reklam`}
        description={isAr ? (product.descAr || product.nameAr) : (product.descTr || product.nameTr)}
        keywords={product.keywords || (isAr ? product.nameAr : product.nameTr)}
        image={product.image}
        type="product"
        price={finalItemPrice || undefined}
        currency="TRY"
      />
      
      {/* STICKY TOP HEADER ON SCROLL (Desktop only) */}
      {showStickyHeader && (
        <div className="hidden md:block fixed top-[60px] sm:top-[68px] md:top-[76px] left-0 right-0 z-[90] bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-md py-2 px-3 md:px-6 transition-all duration-300 animate-fade-in">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-2.5">
            
            {/* Right: Product Image + Title + Price */}
            <div className="flex items-center gap-2.5 min-w-0">
              <img 
                src={product.image} 
                alt={isAr ? product.nameAr : product.nameTr} 
                className="w-9 h-9 md:w-10 md:h-10 object-cover rounded-lg border border-slate-200 shrink-0" loading="lazy" decoding="async" />
              <div className="min-w-0">
                <h4 className="text-xs md:text-sm font-black text-slate-800 truncate max-w-[110px] sm:max-w-[200px] md:max-w-xs">
                  {isAr ? product.nameAr : product.nameTr}
                </h4>
                <span className="text-xs font-black font-mono text-orange-600">
                  {formatPrice(totalCost)}
                </span>
              </div>
            </div>

            {/* Center: Anchor Tabs on Desktop */}
            <div className="hidden lg:flex items-center gap-3 text-xs font-bold text-slate-600">
              <button 
                type="button"
                onClick={() => {
                  const el = document.getElementById('section-similar') || document.getElementById('product-tabs-section');
                  el?.scrollIntoView({ behavior: 'smooth' });
                }} 
                className="hover:text-orange-600 transition cursor-pointer whitespace-nowrap"
              >
                {isAr ? 'منتجات مشابهة' : 'Benzer Ürünler'}
              </button>
              <span className="text-slate-300">|</span>
              <button 
                type="button"
                onClick={() => {
                  const el = document.getElementById('section-shoppers-viewed') || document.getElementById('product-tabs-section');
                  el?.scrollIntoView({ behavior: 'smooth' });
                }} 
                className="hover:text-orange-600 transition cursor-pointer whitespace-nowrap"
              >
                {isAr ? 'ما شاهده المتسوقون' : 'İncelediğiniz Ürünler'}
              </button>
              <span className="text-slate-300">|</span>
              <button 
                type="button"
                onClick={() => {
                  setActiveTab('reviews');
                  document.getElementById('product-tabs-section')?.scrollIntoView({ behavior: 'smooth' });
                }} 
                className="hover:text-orange-600 transition cursor-pointer whitespace-nowrap"
              >
                {isAr ? 'التعليقات على المنتج' : 'Değerlendirmeler'}
              </button>
              <span className="text-slate-300">|</span>
              <button 
                type="button"
                onClick={() => {
                  setActiveTab('specs');
                  document.getElementById('product-tabs-section')?.scrollIntoView({ behavior: 'smooth' });
                }} 
                className="hover:text-orange-600 transition cursor-pointer whitespace-nowrap"
              >
                {isAr ? 'تفاصيل المنتج' : 'Ürün Detayları'}
              </button>
            </div>

            {/* Left: Design Checkbox Option & Add to Cart & Heart & Chat */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <label className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 md:px-3 md:py-2 rounded-xl border border-amber-300 cursor-pointer select-none text-xs font-black transition ${
                designOption === 'request_service' 
                  ? 'bg-amber-500 text-slate-950 shadow-xs' 
                  : 'bg-amber-50 hover:bg-amber-100 text-amber-900'
              }`}>
                <input
                  type="checkbox"
                  checked={designOption === 'request_service'}
                  onChange={(e) => setDesignOption(e.target.checked ? 'request_service' : 'upload')}
                  className="w-3.5 h-3.5 accent-amber-900 text-amber-900 rounded cursor-pointer"
                />
                <span className="flex items-center gap-1">
                  <span>🎨</span>
                  <span className="hidden md:inline">{isAr ? 'طلب خيار تصميم' : 'Tasarım Seçeneği'}</span>
                </span>
              </label>

              <button
                type="button"
                onClick={handleAddToCartClick}
                className="px-3 md:px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white text-xs font-black rounded-xl transition shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95"
              >
                <i className="fas fa-shopping-cart text-xs"></i>
                <span className="whitespace-nowrap">{isAr ? 'إضافة إلى السلة' : 'Sepete Ekle'}</span>
              </button>

              {toggleFavorite && (
                <button
                  type="button"
                  onClick={() => toggleFavorite(product.id)}
                  className="w-8 h-8 md:w-9 md:h-9 bg-slate-100 hover:bg-slate-200 text-rose-500 rounded-xl flex items-center justify-center transition cursor-pointer shrink-0"
                  title={isAr ? 'إضافة للمفضلة' : 'Favorilere Ekle'}
                >
                  <i className={`${favorites?.some(f => String(f) === String(product.id)) ? 'fas text-rose-500' : 'far text-slate-400'} fa-heart text-xs md:text-sm`}></i>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsAskManagerOpen(true)}
                className="w-8 h-8 md:w-9 md:h-9 bg-amber-100 hover:bg-amber-200 text-amber-800 rounded-xl flex items-center justify-center transition cursor-pointer shrink-0"
                title={isAr ? 'استفسار أو دردشة مع المسؤول' : 'Yöneticiye Soru Sor'}
              >
                <i className="fas fa-comments text-xs md:text-sm text-amber-700"></i>
              </button>
            </div>

          </div>
        </div>
      )}
      
      {/* 1. Breadcrumbs */}
      <nav className="hidden md:flex items-center gap-2 text-xs text-slate-500 mb-4 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs flex-wrap">
        <button onClick={() => setPage('home')} className="hover:text-orange-600 transition">
          <i className="fas fa-home mr-1"></i>
          {isAr ? 'الرئيسية' : 'Ana Sayfa'}
        </button>
        <i className={`fas fa-chevron-${isAr ? 'left' : 'right'} text-[10px] text-slate-300`}></i>
        <button onClick={() => { setPage('shop'); }} className="hover:text-orange-600 transition">
          {isAr ? 'المتجر' : 'Mağaza'}
        </button>
        {categoryName && (
          <>
            <i className={`fas fa-chevron-${isAr ? 'left' : 'right'} text-[10px] text-slate-300`}></i>
            <button 
              onClick={() => {
                window.dispatchEvent(new CustomEvent('alaa-select-category', { detail: product.catId }));
                setPage('shop');
              }} 
              className="hover:text-orange-600 transition text-slate-500 font-medium truncate"
            >
              {categoryName}
            </button>
          </>
        )}
        <i className={`fas fa-chevron-${isAr ? 'left' : 'right'} text-[10px] text-slate-300`}></i>
        <span className="text-orange-600 font-bold truncate">{isAr ? product.nameAr : product.nameTr}</span>
      </nav>

      {/* 2. Main Product Hero - Seamless iOS / Trendyol Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 bg-white rounded-2xl md:border md:border-slate-200 p-2 sm:p-4 md:p-6 md:shadow-2xs mt-0">
        
        {/* Left Column: Product Image */}
        <div className="lg:col-span-5 space-y-3">
          <div className="aspect-square bg-slate-50 border border-slate-100 rounded-2xl overflow-hidden relative group shadow-2xs">
            <img 
              src={product.image} 
              alt={isAr ? product.nameAr : product.nameTr} 
              className="w-full h-full object-cover group-hover:scale-105 transition duration-300" loading="lazy" decoding="async" />

            {/* Top-Start Badges (Authentic Trendyol Badges Layout) */}
            <div className="absolute top-2.5 start-2.5 flex flex-col gap-1.5 items-start z-10 pointer-events-none">
              {/* Optional Category Specialized Badge */}
              {(product.catId === 23 || product.id === 'WEB-DEV' || product.id === 'WEB-DESIGN') && (
                <div className="bg-emerald-700 text-white text-[10px] font-black px-2.5 py-1 rounded-full shadow-sm flex items-center gap-1 backdrop-blur-xs border border-emerald-300/30">
                  <i className="fas fa-laptop-code text-emerald-200 text-[10px]"></i>
                  <span>{isAr ? 'تصميم وتطوير مواقع 💻' : 'Web Tasarım & Yazılım 💻'}</span>
                </div>
              )}

              {/* 1. Kargo Bedava Badge (Dark Slate/Charcoal Box Badge like Trendyol) */}
              {isFreeShipping && (
                <div className="bg-slate-900/95 text-white text-[10px] font-black px-2.5 py-1 rounded-md flex items-center gap-1.5 shadow-md tracking-wider">
                  <i className="fas fa-box-open text-[10px] text-white"></i>
                  <span>{isAr ? 'شحن مجاني' : 'KARGO BEDAVA'}</span>
                </div>
              )}

              {/* 2. Kuponlu Ürün Badge (Trendyol Vibrant Rose Badge) */}
              {hasCoupon && (
                <div className="bg-rose-500 text-white text-[10px] font-black px-2.5 py-1 rounded-md flex items-center gap-1.5 shadow-md tracking-wider">
                  <i className="fas fa-ticket-alt text-[10px]"></i>
                  <span>{isAr ? 'منتج بكوبون' : 'KUPONLU ÜRÜN'}</span>
                </div>
              )}

              {/* 3. Avantajlı Ürün Badge (Trendyol Deep Purple Pill with 2 Golden Stars on Top) */}
              {isAdvantageous && (
                <div className="bg-purple-900 text-white text-[10px] font-black px-2.5 py-1 rounded-md flex items-center gap-1.5 shadow-md tracking-wider border border-purple-700/50">
                  <span className="text-amber-300 text-[11px] leading-none">★★</span>
                  <span>{isAr ? 'منتج مميز واقتصادي' : 'AVANTAJLI ÜRÜN'}</span>
                </div>
              )}
            </div>

            {/* Top-End Floating Circular Action Buttons (Matching Trendyol: Stacked Heart & Share) */}
            <div className="absolute top-2.5 end-2.5 flex flex-col gap-2 z-10">
              {/* Wishlist Heart Top Button */}
              {toggleFavorite && (
                <button
                  type="button"
                  onClick={() => toggleFavorite(product.id)}
                  className="w-9 h-9 bg-white/95 backdrop-blur-xs rounded-full shadow-md text-slate-700 hover:text-rose-500 border border-slate-100 flex items-center justify-center transition-all active:scale-90 cursor-pointer"
                  title={isAr ? 'إضافة للمفضلة' : 'Favorilere Ekle'}
                >
                  <i className={`${favorites?.some(f => String(f) === String(product.id)) ? 'fas text-rose-500 scale-110' : 'far text-slate-600'} fa-heart text-sm transition-transform`}></i>
                </button>
              )}

              {/* Direct Share Overlay Button (Right below heart) */}
              <button
                type="button"
                onClick={handleShareClick}
                className={`w-9 h-9 bg-white/95 backdrop-blur-xs rounded-full shadow-md border border-slate-100 flex items-center justify-center transition-all active:scale-90 cursor-pointer ${
                  shareCopied ? 'text-emerald-600 border-emerald-300 scale-105' : 'text-slate-700 hover:text-orange-600'
                }`}
                title={isAr ? 'مشاركة الرابط المباشر' : 'Ürün Linkini Paylaş'}
              >
                <i className={`fas ${shareCopied ? 'fa-check text-emerald-600' : 'fa-share-alt'} text-xs`}></i>
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Details & Customizer (Clean Hierarchy: Title -> Rating -> Description) */}
        <div className="lg:col-span-7 flex flex-col justify-between space-y-3.5 text-start">
          <div className="space-y-2.5">

            {/* Title */}
            <h1 className="text-base sm:text-lg md:text-xl font-bold text-slate-900 leading-snug tracking-tight">
              {isAr ? product.nameAr : product.nameTr}
            </h1>

            {/* Product Description (Bilingual clean typography, strictly respecting selected language) */}
            {resolvedDesc && (
              <div className="text-slate-600 text-xs sm:text-sm leading-relaxed text-start space-y-2 pt-0.5">
                <p>{resolvedDesc}</p>
                {product.note && (
                  <div className="text-xs text-amber-900 bg-amber-50/80 p-2.5 rounded-xl border border-amber-200/70 flex items-center gap-2">
                    <i className="fas fa-info-circle text-amber-600 shrink-0"></i>
                    <span>{product.note}</span>
                  </div>
                )}
              </div>
            )}

            {/* Ratings Line */}
            <button 
              type="button"
              onClick={() => {
                setActiveTab('reviews');
                setTimeout(() => {
                  const element = document.getElementById('product-tabs-section');
                  if (element) {
                    element.scrollIntoView({ behavior: 'smooth' });
                  }
                }, 100);
              }}
              className="flex items-center gap-1.5 justify-start hover:opacity-80 transition cursor-pointer"
            >
              <span className="text-xs font-bold text-amber-500 font-mono">{ratingData.average.toFixed(1)}</span>
              <div className="flex text-yellow-400 text-[10px] gap-0.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <i 
                    key={star} 
                    className={ratingData.average >= star ? 'fas fa-star' : ratingData.average >= star - 0.5 ? 'fas fa-star-half-alt' : 'far fa-star'}
                  ></i>
                ))}
              </div>
              <span className="text-xs text-slate-400 font-medium hover:text-orange-600">
                ({ratingData.count} {isAr ? 'تقييم' : 'Değerlendirme'})
              </span>
            </button>

            {/* Ask Manager Quick Link */}
            <div>
              <button
                type="button"
                onClick={() => setIsAskManagerOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-orange-600 underline decoration-dotted transition cursor-pointer"
              >
                <i className="fas fa-comments text-orange-500"></i>
                <span>{isAr ? 'طرح سؤال للمسؤول 💬' : 'Yöneticiye Soru Sor 💬'}</span>
              </button>
            </div>

            {/* Interactive Options Panel */}
            <div className="bg-slate-50/80 border border-slate-200/60 p-4 md:p-5 rounded-3xl space-y-5 shadow-xs text-start">
              
              {/* 4. Area Customizer Calculator (If pricingMode is area) - ORDERED FIRST AS REQUESTED FOR ALL MEASUREMENT PRODUCTS */}
              {product.pricingMode === 'area' && (
                <div className="space-y-4 text-start">
                  <div className="bg-blue-50/50 border border-blue-100 p-4 rounded-2xl space-y-3">
                    <div className="flex justify-between items-center border-b pb-1.5 border-blue-200/50">
                      <span className="text-xs font-extrabold text-blue-900 flex items-center gap-1.5">
                        <i className="fas fa-ruler-combined text-blue-600"></i>
                        {isAr ? 'الأبعاد والقياسات (سم):' : 'Ölçüler (cm):'}
                      </span>
                      <span className="text-[10px] bg-blue-100 text-blue-800 font-bold px-2 py-0.5 rounded-md uppercase">
                        m² Pricing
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
                          className="w-full bg-white text-xs rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-600 font-mono"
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
                          className="w-full bg-white text-xs rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-600 font-mono"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-4 pt-1.5">
                      <div className="text-right text-[11px] text-slate-500 font-bold">
                        {isAr ? 'المساحة المحسوبة:' : 'Hesaplanan Alan:'} <span className="font-mono text-blue-700">{computedArea.toFixed(2)} m²</span>
                      </div>
                    </div>

                    {/* Pricing alert rule description */}
                    <p className="text-[10px] text-slate-400">
                      💡 {isAr 
                        ? 'ملاحظة: أقل كمية للحساب هي 1 متر مربع وفقاً لمعايير المطابع التركية.' 
                        : 'Not: Matbaa standartları gereği faturalandırılan minimum alan 1 m²\'dir.'}
                    </p>
                  </div>
                </div>
              )}

              {/* 3. Variant Selector - ORDERED SECOND AS REQUESTED */}
              {product.variants && product.variants.length > 0 && (
                <div className="space-y-2.5 text-start">
                  <span className="text-xs font-extrabold text-slate-700 block">
                    {isAr ? 'الخيارات المتاحة:' : 'Seçenekler:'}
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {product.variants.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setSelectedVariant(v)}
                        className={`p-3.5 rounded-2xl border text-start transition flex flex-col justify-center gap-1 ${selectedVariant?.id === v.id ? 'border-orange-500 bg-orange-50/20 ring-2 ring-orange-500/10' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
                      >
                        <span className="text-xs font-extrabold text-slate-800">{isAr ? v.nameAr : v.nameTr}</span>
                        {v.descAr && (
                          <span className="text-[10px] text-slate-400 leading-normal">
                            {isAr ? v.descAr : v.descTr}
                          </span>
                        )}
                        {v.price && (
                          <span className="text-xs font-bold text-blue-600 font-mono mt-1">
                            {formatPrice(v.price)}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

            {/* 🎨 Design Option Selector (Ready File vs Request Custom Design) */}
            <div className="space-y-3 text-start bg-slate-50/80 p-4 rounded-2xl border border-slate-200">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDesignOption('upload')}
                  className={`p-3 rounded-xl border text-xs font-black transition flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer ${
                    designOption === 'upload'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-md ring-2 ring-blue-300'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <i className="fas fa-file-upload text-base"></i>
                  <span>{isAr ? 'لدي تصميم جاهز' : 'Hazır Tasarımım Var'}</span>
                  <span className="text-[9px] opacity-80 font-normal">{isAr ? 'رفع ملف PDF, AI, PSD, CDR' : 'Dosya Yükle (PDF, AI, PSD, CDR)'}</span>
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
                  <span>{isAr ? 'أريد تصميم خاص (نحن نصممه لك) ✨' : 'Özel Tasarım İstiyorum ✨'}</span>
                  <span className="text-[9px] opacity-90 font-bold">{isAr ? 'فريقنا يصممه لك + بروفا للواتساب' : 'Tasarım Ekibimiz Hazırlasın'}</span>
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
                      isDragging ? 'border-blue-500 bg-blue-50/50' : 'border-slate-300 hover:border-blue-500 hover:bg-slate-50'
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
                        <i className="fas fa-spinner fa-spin text-blue-600 text-lg"></i>
                        <span className="text-[10px] font-bold text-slate-600">
                          {isAr ? 'جاري الرفع إلى Firebase Storage...' : 'Firebase Storage\'a yükleniyor...'}
                        </span>
                      </div>
                    ) : customFileName ? (
                      <div className="flex items-center justify-between w-full px-2" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-2 truncate text-start">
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
                          className="text-[10px] text-red-500 hover:text-red-700 font-bold bg-red-50 hover:bg-red-100 px-2 py-1 rounded-md transition"
                        >
                          {isAr ? 'إزالة' : 'Kaldır'}
                        </button>
                      </div>
                    ) : (
                      <>
                        <i className="fas fa-cloud-upload-alt text-slate-400 group-hover:text-blue-500 text-xl transition duration-300"></i>
                        <div>
                          <span className="block text-xs font-bold text-slate-700">
                            {isAr ? 'اضغط لاختيار ملف التصميم أو اسحبه هنا' : 'Dosyayı buraya sürükleyin veya seçin'}
                          </span>
                          <span className="block text-[9px] text-slate-400 mt-0.5">
                            {isAr ? 'يدعم رفع ملفات PDF, AI, PSD, CDR والصور (JPG/PNG)' : 'PDF, AI, PSD, CDR ve Görsel dosyaları desteklenir'}
                          </span>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Direct DPI & Vector Print File Quality Check Badge */}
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
                        {isAr ? 'خدمة التصميم المخصص من فريق علاء ريكلام ✨' : 'Alâ Reklam Özel Tasarım Hizmeti ✨'}
                      </strong>
                      <p className="text-[11px] text-slate-700 mt-0.5 leading-relaxed font-bold">
                        {isAr
                          ? 'فريق المصممين المحترفين لدينا سيقوم بإعداد تصميمك الخاص بالكامل وإرسال المسودة المبدئية مباشرة داخل المنصة لمراجعتها وتعديلها حتى اعتمادك النهائي قبل الطباعة!'
                          : 'Tasarım ekibimiz istediğiniz tasarımı hazırlayıp platform üzerinden onayınıza sunacaktır.'}
                      </p>
                    </div>
                  </div>

                  {/* Input for design instruction details */}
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

                  {/* Optional Reference Upload for Logo or Sample image */}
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
                        {customFileName || (isAr ? '📷 اضغط لإرفاق شعار أو نموذج إرشادي' : '📷 Logo veya Örnek Dosya Ekle')}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Custom Notes / Instructions for Print */}
            <div className="space-y-1.5 text-start">
              <label className="block text-slate-700 font-extrabold text-xs">
                {isAr ? '📝 ملاحظات خاصة بالتنفيذ أو روابط إضافية:' : '📝 Sipariş Notu veya Tasarım Linki:'}
              </label>
              <textarea
                rows={2}
                value={calcNote}
                onChange={(e) => setCalcNote(e.target.value)}
                placeholder={isAr ? 'مثال: تفاصيل الألوان، رابط ملف Google Drive أو WeTransfer...' : 'Örn: Dosya indirme linki, özel renk tercihleri...'}
                className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3 outline-none focus:border-blue-600 transition resize-none"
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

          {/* 5. Cost & Add to Cart Action Bottom Strip (Desktop only - on mobile price & buy are housed in the sticky bottom bar) */}
          <div className="hidden md:block bg-slate-50/80 rounded-xl p-3.5 md:p-4 border border-slate-200/80 shadow-2xs space-y-3">
            {/* Top row: Price and Quantity */}
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="text-start">
                <p className="text-[10px] text-slate-400 font-medium uppercase">{isAr ? 'التكلفة الإجمالية' : 'Toplam Tutar'}</p>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="text-2xl md:text-3xl font-black text-orange-600 font-mono tracking-tight">{formatPrice(totalCost)}</span>
                  <span className="text-[10px] text-slate-400 font-bold ml-1">({isAr ? 'شامل الضريبة' : 'KDV Dahil'})</span>
                </div>
              </div>

              {/* Quantity Select Buttons */}
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 font-medium">{isAr ? 'الكمية:' : 'Adet:'}</span>
                <div dir="ltr" className="flex items-center bg-white border border-slate-200 rounded-lg overflow-hidden h-9 shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    className="px-2.5 hover:bg-slate-50 text-slate-500 font-bold text-sm border-r h-full transition"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="1"
                    max="99999"
                    value={quantity || ''}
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
                    onBlur={(e) => {
                      if (!quantity || quantity < 1) {
                        setQuantity(1);
                      }
                    }}
                    className="w-16 sm:w-20 text-center font-bold font-mono text-xs text-slate-800 bg-transparent focus:outline-none focus:ring-1 focus:ring-orange-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none cursor-text select-all"
                  />
                  <button
                    type="button"
                    onClick={() => setQuantity(quantity + 1)}
                    className="px-2.5 hover:bg-slate-50 text-slate-500 font-bold text-sm border-l h-full transition"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* Desktop Action Buttons */}
            <div className="flex items-center gap-2.5 w-full pt-2.5 border-t border-slate-200/60">
              {/* Favorite Heart Button */}
              {toggleFavorite && (
                <button
                  type="button"
                  onClick={() => toggleFavorite(product.id)}
                  className="h-10 w-10 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-400 hover:text-rose-500 flex items-center justify-center transition shrink-0 cursor-pointer"
                  title={isAr ? 'إضافة للمفضلة' : 'Favorilere Ekle'}
                >
                  <i className={`${favorites?.some(f => String(f) === String(product.id)) ? 'fas text-rose-500 scale-110' : 'far text-slate-400'} fa-heart text-base transition-transform`}></i>
                </button>
              )}

              {/* Add to Cart (Primary Orange) */}
              <button
                type="button"
                onClick={handleAddToCartClick}
                className="flex-1 h-10 bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <i className="fas fa-shopping-cart text-xs"></i>
                <span>{isAr ? 'إضافة إلى السلة' : 'Sepete Ekle'}</span>
              </button>

              {/* Elegant iOS-Style Design Service Option Button */}
              <button
                type="button"
                onClick={() => setDesignOption(designOption === 'request_service' ? 'upload' : 'request_service')}
                className={`flex-1 h-10 px-3 rounded-lg border flex items-center justify-center gap-2 cursor-pointer select-none text-xs font-bold transition-all active:scale-98 ${
                  designOption === 'request_service'
                    ? 'bg-amber-50 border-amber-500 text-amber-950 ring-1 ring-amber-400'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 hover:border-slate-300'
                }`}
              >
                <div className={`w-4 h-4 rounded-full border flex items-center justify-center text-[9px] transition-colors ${
                  designOption === 'request_service'
                    ? 'bg-amber-500 border-amber-500 text-white'
                    : 'border-slate-300 bg-white'
                }`}>
                  {designOption === 'request_service' && <i className="fas fa-check"></i>}
                </div>
                <span className="flex items-center gap-1.5">
                  <span className="text-sm">🎨</span>
                  <span>{isAr ? 'طلب تصميم احترافي' : 'Tasarım Desteği İste'}</span>
                </span>
              </button>
            </div>
          </div>

        </div>
      </div>

      {/* 3. Detailed Tabs Area: Technical Specs, Guidelines, and Reviews */}
      <div id="product-tabs-section" className="bg-white rounded-3xl border border-slate-200/80 p-4 md:p-6 shadow-xs mt-8">
        
        {/* Tab Headers */}
        <div className="flex border-b border-slate-100 pb-3 gap-4 md:gap-8 text-xs md:text-sm font-bold overflow-x-auto scrollbar-none whitespace-nowrap">
          <button
            type="button"
            onClick={() => setActiveTab('specs')}
            className={`pb-3 transition relative shrink-0 ${activeTab === 'specs' ? 'text-blue-600 font-extrabold after:absolute after:bottom-[-12px] after:left-0 after:w-full after:h-0.5 after:bg-blue-600' : 'text-slate-500 hover:text-slate-800'}`}
          >
            {isAr ? '📋 المواصفات الفنية' : '📋 Teknik Özellikler'}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('instructions')}
            className={`pb-3 transition relative shrink-0 ${activeTab === 'instructions' ? 'text-blue-600 font-extrabold after:absolute after:bottom-[-12px] after:left-0 after:w-full after:h-0.5 after:bg-blue-600' : 'text-slate-500 hover:text-slate-800'}`}
          >
            {isAr ? '💡 تعليمات تجهيز الملفات' : '💡 Dosya Hazırlama Rehberi'}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reviews')}
            className={`pb-3 transition relative shrink-0 ${activeTab === 'reviews' ? 'text-blue-600 font-extrabold after:absolute after:bottom-[-12px] after:left-0 after:w-full after:h-0.5 after:bg-blue-600' : 'text-slate-500 hover:text-slate-800'}`}
          >
            {isAr ? `⭐ تقييمات العملاء (${ratingData.count})` : `⭐ Değerlendirmeler (${ratingData.count})`}
          </button>
        </div>

        {/* Tab Contents */}
        <div className="pt-6 text-start text-xs md:text-sm text-slate-600 leading-relaxed">
          {activeTab === 'specs' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <h4 className="font-extrabold text-slate-800 text-sm">{isAr ? '📋 المواصفات الفنية الخاصة بالمنتج:' : '📋 Ürüne Özel Teknik Özellikler:'}</h4>
                <ul className="list-disc list-inside space-y-1.5 text-slate-500">
                  {getProductSpecs(product.id, product.catId, isAr).map((spec, i) => (
                    <li key={i}>{spec}</li>
                  ))}
                </ul>
              </div>
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100 space-y-2">
                <h4 className="font-extrabold text-slate-800 text-xs flex items-center gap-1.5">
                  <i className="fas fa-shipping-fast text-orange-500"></i>
                  {isAr ? 'معلومات التوصيل والإنتاج السريع:' : 'Üretim ve Teslimat Süreci:'}
                </h4>
                <p className="text-[11px] text-slate-400">
                  {isAr 
                    ? 'يستغرق العمل الإنتاجي وتدقيق التصاميم من 24 إلى 48 ساعة كحد أقصى، ويتم شحن البضائع عبر كبرى شركات الشحن المحلية (Aras, MNG, Yurtiçi) لتصلكم لباب المكتب في كافة المدن التركية.'
                    : 'Baskı onayının ardından 24-48 saat içinde üretim tamamlanır. MNG, Aras ve Yurtiçi kargo ile kapınıza teslim edilir.'}
                </p>
              </div>
            </div>
          )}

          {activeTab === 'instructions' && (
            <div className="bg-amber-50/30 border border-amber-200/50 rounded-2xl p-4 md:p-5 space-y-3">
              <h4 className="font-extrabold text-amber-900 text-sm flex items-center gap-1.5">
                <i className="fas fa-exclamation-triangle text-amber-500"></i>
                {isAr ? 'كيف تجهز تصميمك للطباعة؟' : 'Baskı Dosyanızı Nasıl Hazırlamalısınız?'}
              </h4>
              <p className="text-slate-700 text-xs">
                {isAr 
                  ? 'يرجى رفع الملفات بصيغة (PDF, AI, PSD, SVG) أو صور عالية الدقة (JPG, PNG). تأكد من تحويل نظام الألوان في برنامج التصميم إلى CMYK لضمان تطابق الألوان المطبوعة مع الشاشة بالكامل.'
                  : 'Lütfen dosyalarınızı PDF, AI, PSD veya SVG formatında yükleyin. Renk uyumsuzluğunu önlemek için tasarım programında renk profilini CMYK yapmayı unutmayın.'}
              </p>
              <div className="flex gap-4 text-[11px] font-bold text-amber-800 pt-1.5">
                <span>📏 {isAr ? 'تأكد من ترك 3 ملم أمان قص' : '3 mm taşma payı bırakın'}</span>
                <span>🎨 {isAr ? 'الدقة المفضلة: 300 DPI' : 'Önerilen Çözünürlük: 300 DPI'}</span>
              </div>
            </div>
          )}

          {activeTab === 'reviews' && (
            <div className="space-y-6">
              
              {/* Review input Form */}
              <form onSubmit={handleSubmitReview} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 md:p-5 space-y-4">
                <h4 className="font-extrabold text-slate-800 text-xs md:text-sm">
                  {isAr ? '✍️ شاركنا رأيك وتقييمك للمنتج:' : '✍️ Ürünü Değerlendirin:'}
                </h4>

                {ratingSuccess && (
                  <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xl text-emerald-800 text-xs font-bold">
                    🎉 {isAr ? 'نشكرك على تقييمك! تم حفظ التقييم بنجاح وعرضه على الصفحة.' : 'Değerlendirmeniz başarıyla kaydedildi! Teşekkür ederiz.'}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {currentUser ? (
                    <div className="flex flex-col justify-center text-start">
                      <span className="text-[11px] font-bold text-slate-500 block mb-1">
                        {isAr ? '👤 كاتب التقييم:' : '👤 Değerlendiren:'}
                      </span>
                      <span className="text-xs font-black text-slate-800 bg-slate-100/80 px-3 py-2.5 rounded-xl border border-slate-200/40 inline-flex items-center gap-1.5">
                        <i className="fas fa-user-check text-emerald-600"></i>
                        {currentUser.name}
                      </span>
                    </div>
                  ) : (
                    <div className="text-start">
                      <label className="block text-slate-600 font-bold mb-1 text-[11px]">
                        {isAr ? 'الاسم بالكامل:' : 'Adınız Soyadınız:'}
                      </label>
                      <input
                        type="text"
                        required
                        value={userName}
                        onChange={(e) => setUserName(e.target.value)}
                        placeholder={isAr ? 'علاء الديري' : 'Alaa'}
                        className="w-full bg-white text-xs rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-600"
                      />
                    </div>
                  )}
                  <div className="text-start">
                    <label className="block text-slate-600 font-bold mb-1 text-[11px]">
                      {isAr ? 'التقييم بالنجوم:' : 'Yıldız Puanı:'}
                    </label>
                    <div className="flex items-center gap-1.5 pt-1.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setUserRating(star)}
                          className="text-lg focus:outline-none transition transform hover:scale-110"
                        >
                          <i className={`${userRating >= star ? 'fas' : 'far'} fa-star text-yellow-400`}></i>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="text-start">
                  <label className="block text-slate-600 font-bold mb-1 text-[11px]">
                    {isAr ? 'ملاحظاتك أو تعليقك:' : 'Yorumunuz:'}
                  </label>
                  <textarea
                    rows={2}
                    value={userComment}
                    onChange={(e) => setUserComment(e.target.value)}
                    placeholder={isAr ? 'اكتب رأيك الصادق في جودة المنتج ووضوح الطباعة والتوصيل...' : 'Ürün kalitesi, teslimat hızı ve deneyiminiz hakkında yazın...'}
                    className="w-full bg-white text-xs rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-600 resize-none"
                  />
                </div>

                {/* 📸 Image Upload in Reviews */}
                <div className="space-y-1.5 text-start">
                  <label className="block text-slate-600 font-bold text-[11px]">
                    {isAr ? '📸 إرفاق صورة مع التقييم (اختياري):' : '📸 Değerlendirmeye Fotoğraf Ekle (Opsiyonel):'}
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="bg-white hover:bg-slate-100 border border-slate-200 hover:border-blue-600 rounded-xl px-4 py-2.5 text-xs font-bold transition flex items-center gap-2 cursor-pointer shadow-xs select-none">
                      <i className={`fas ${isUploadingReviewImage ? 'fa-spinner fa-spin text-orange-500' : 'fa-camera text-blue-600'}`}></i>
                      <span>{isUploadingReviewImage ? (isAr ? 'جاري الرفع...' : 'Yükleniyor...') : (isAr ? 'اختر صورة...' : 'Fotoğraf Seç...')}</span>
                      <input 
                        type="file" 
                        accept="image/*" 
                        className="hidden" 
                        onChange={handleReviewImageChange} 
                        disabled={isUploadingReviewImage}
                      />
                    </label>
                    {reviewImageName && (
                      <div className="flex items-center gap-1.5 bg-slate-100 px-3 py-1.5 rounded-lg border border-slate-200/50">
                        {reviewImage && (
                          <img 
                            src={reviewImage} 
                            alt="review thumbnail" 
                            className="w-6 h-6 rounded-md object-cover border border-slate-300"
                            referrerPolicy="no-referrer" loading="lazy" decoding="async" />
                        )}
                        <span className="text-[10px] font-bold text-slate-600 truncate max-w-[120px]">{reviewImageName}</span>
                        <button 
                          type="button" 
                          onClick={() => { setReviewImage(""); setReviewImageName(""); }} 
                          className="text-red-500 hover:text-red-700 font-bold text-xs"
                        >
                          <i className="fas fa-times-circle"></i>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="text-start">
                  <button
                    type="submit"
                    className="bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs px-4 py-2.5 rounded-xl transition cursor-pointer shadow-xs hover:shadow-md"
                  >
                    {isAr ? 'إرسال التقييم' : 'Değerlendirmeyi Gönder'}
                  </button>
                </div>
              </form>

              {/* Reviews List */}
              <div className="space-y-4 pt-2">
                <span className="text-xs font-extrabold text-slate-700 block">
                  {isAr ? '💬 آراء وتجارب المشترين السابقة:' : '💬 Diğer Müşteri Değerlendirmeleri:'}
                </span>

                {!ratingData?.reviews || ratingData.reviews.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">
                    {isAr ? 'لا توجد تعليقات مكتوبة لهذا المنتج حتى الآن. كن أول من يكتب رأيه!' : 'Henüz yazılı yorum bulunmuyor. İlk yorumu siz yazın!'}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {ratingData.reviews.map((rev, index) => (
                      <div key={index} className="bg-slate-50 border border-slate-100 rounded-2xl p-3.5 space-y-1.5 text-start">
                        <div className="flex justify-between items-center">
                          <span className="font-extrabold text-slate-800 text-xs flex items-center gap-1">
                            <i className="far fa-user text-[10px] text-slate-400"></i>
                            {rev.name}
                          </span>
                          <div className="flex text-yellow-400 text-[10px] gap-0.5">
                            {[1, 2, 3, 4, 5].map((s) => (
                              <i key={s} className={`${rev.rating >= s ? 'fas' : 'far'} fa-star`}></i>
                            ))}
                          </div>
                        </div>
                        {rev.comment && (
                          <p className="text-[11px] md:text-xs text-slate-600 italic">
                            "{rev.comment}"
                          </p>
                        )}
                        {rev.image && (
                          <div className="mt-2.5">
                            <img 
                              src={rev.image} 
                              alt="Customer uploaded review" 
                              className="max-w-[150px] max-h-[150px] rounded-xl object-cover border border-slate-200 shadow-xs hover:shadow-md transition duration-300"
                              referrerPolicy="no-referrer" loading="lazy" decoding="async" />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

            </div>
          )}
        </div>

      </div>

      {/* 4. Cross-Selling Carousel ("منتجات قد تعجبك" - Clean Horizontal Slider) */}
      {relatedProducts.length > 0 && (
        <div className="mt-8 space-y-4 text-start">
          <h3 className="text-sm md:text-base font-black text-slate-800 flex items-center gap-2">
            <i className="fas fa-shopping-bag text-orange-500"></i>
            <span>{isAr ? 'منتجات قد تعجبك' : 'Beğenebileceğiniz Ürünler'}</span>
          </h3>

          <div className="flex gap-3.5 overflow-x-auto pb-4 pt-1 snap-x scrollbar-none no-scrollbar -mx-2 px-2">
            {relatedProducts.map((p) => {
              const itemPrice = p.price || (p.variants && p.variants[0]?.price) || 275;
              return (
                <div
                  key={p.id}
                  className="w-[160px] sm:w-[200px] shrink-0 bg-white border border-slate-200/80 rounded-2xl p-3 shadow-2xs hover:shadow-md transition duration-300 flex flex-col justify-between snap-start relative group"
                >
                  {/* Heart button */}
                  {toggleFavorite && (
                    <button 
                      type="button"
                      onClick={(e) => { e.stopPropagation(); toggleFavorite(p.id); }}
                      className="absolute top-4 left-4 w-7 h-7 bg-white/90 backdrop-blur-xs rounded-full shadow-xs flex items-center justify-center text-rose-500 z-10"
                    >
                      <i className={`${favorites?.some(f => String(f) === String(p.id)) ? 'fas text-rose-500 scale-110' : 'far text-slate-400'} fa-heart text-xs transition-transform`}></i>
                    </button>
                  )}

                  {/* Thumbnail */}
                  <div 
                    onClick={() => onOpenProductModal(p)}
                    className="aspect-square rounded-xl bg-slate-50 overflow-hidden mb-2.5 cursor-pointer"
                  >
                    <img 
                      src={p.image} 
                      alt={isAr ? p.nameAr : p.nameTr} 
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-500" loading="lazy" decoding="async" />
                  </div>

                  <div className="space-y-1.5 flex-1 flex flex-col justify-between">
                    <h4 
                      onClick={() => onOpenProductModal(p)}
                      className="font-bold text-slate-800 text-xs line-clamp-2 leading-snug cursor-pointer hover:text-orange-600 transition"
                    >
                      {isAr ? p.nameAr : p.nameTr}
                    </h4>

                    {/* Low price badge indicator */}
                    <p className="text-[9px] font-black text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded w-max">
                      {isAr ? 'الأقل سعراً خلال 10 أيام' : 'Son 10 Günün En Düşük Fiyatı'}
                    </p>

                    <div className="pt-1">
                      <div className="flex items-baseline gap-1">
                        <span className="text-xs font-bold text-slate-400 line-through">
                          TL {Math.ceil(itemPrice * 1.15)}
                        </span>
                        <span className="text-sm font-black text-orange-600 font-mono">
                          TL {itemPrice}
                        </span>
                      </div>
                    </div>

                    {/* Quick Add to Cart Button */}
                    <button
                      type="button"
                      onClick={() => {
                        addToCart({
                          id: Date.now().toString(),
                          productId: p.id,
                          productName: isAr ? p.nameAr : p.nameTr,
                          price: itemPrice,
                          quantity: 1,
                          image: p.image
                        });
                        alert(isAr ? 'تمت إضافة المنتج إلى السلة! 🛒' : 'Ürün sepete eklendi! 🛒');
                      }}
                      className="w-full mt-2 bg-white hover:bg-orange-500 hover:text-white text-orange-600 border border-orange-500 font-black text-[11px] py-1.5 px-2 rounded-xl transition cursor-pointer active:scale-95 shadow-2xs"
                    >
                      {isAr ? 'إضافة إلى السلة' : 'İlave Et / Sepete Ekle'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 5. Contracts & Legal Agreements Accordion */}
      <div className="mt-4 mb-1 bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-2xs text-start">
        <details className="group border-b border-slate-100">
          <summary className="px-4 py-3 font-bold text-xs text-slate-800 flex justify-between items-center cursor-pointer select-none hover:bg-slate-50 transition">
            <span className="flex items-center gap-2">
              <i className="fas fa-file-contract text-slate-400"></i>
              <span>{isAr ? 'العقود والشروط الفنية' : 'Sözleşmeler ve Şartlar'}</span>
            </span>
            <i className="fas fa-chevron-down text-xs text-slate-400 group-open:rotate-180 transition-transform"></i>
          </summary>
          <div className="px-4 py-3 bg-slate-50/50 text-[11px] text-slate-500 space-y-1.5 border-t border-slate-100">
            <p>• {isAr ? 'تخضع كافة الطلبات لشروط مطابع علاء ريكلام المعتمدة في تركيا.' : 'Tüm siparişler Alâ Reklam onaylı matbaa şartlarına tabidir.'}</p>
            <p>• {isAr ? 'يتم التدقيق الفني للأبعاد والقص قبل المباشرة بالطباعة.' : 'Ölçü ve kesim payları baskı öncesi kontrol edilir.'}</p>
          </div>
        </details>

        <details className="group border-b border-slate-100">
          <summary className="px-4 py-3 font-bold text-xs text-slate-800 flex justify-between items-center cursor-pointer select-none hover:bg-slate-50 transition">
            <span>{isAr ? 'عقد البيع عن بعد' : 'Mesafeli Satış Sözleşmesi'}</span>
            <i className="fas fa-chevron-down text-xs text-slate-400 group-open:rotate-180 transition-transform"></i>
          </summary>
          <div className="px-4 py-3 bg-slate-50/50 text-[11px] text-slate-500 border-t border-slate-100">
            {isAr 
              ? 'وفقاً لقانون حماية المستهلك التركي رقم 6502، يخضع هذا المنتج لعقد البيع والتوريد الإلكتروني.' 
              : '6502 sayılı Tüketicinin Korunması Hakkında Kanun uyarınca mesafeli satış sözleşmesine tabidir.'}
          </div>
        </details>

        <details className="group">
          <summary className="px-4 py-3 font-bold text-xs text-slate-800 flex justify-between items-center cursor-pointer select-none hover:bg-slate-50 transition">
            <span>{isAr ? 'نموذج المعلومات الأولية' : 'Ön Bilgilendirme Formu'}</span>
            <i className="fas fa-chevron-down text-xs text-slate-400 group-open:rotate-180 transition-transform"></i>
          </summary>
          <div className="px-4 py-3 bg-slate-50/50 text-[11px] text-slate-500 border-t border-slate-100">
            {isAr 
              ? 'يتضمن تفاصيل البائع، مواصفات المنتج المختارة، شروط الشحن، وآلية المراجعة.' 
              : 'Satıcı bilgileri, ürün özellikleri, teslimat koşulları ve iade şartlarını içerir.'}
          </div>
        </details>
      </div>

      {/* 6. Sticky Bottom Mobile Purchase Bar (Fixed at bottom-0, iOS & Trendyol Style) */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 px-3.5 py-2.5 shadow-[0_-6px_25px_rgba(0,0,0,0.09)] z-[100] flex items-center justify-between gap-3">
        {/* Price & Trendyol Lowest Price Highlight */}
        <div className="text-start shrink-0 min-w-[125px] leading-tight">
          <div className="flex flex-col justify-center">
            {/* Trendyol Lowest 10-Days Price Highlight in Red */}
            <div className="flex items-center gap-1 text-[10px] font-black text-rose-600 leading-none mb-1">
              <span>{isAr ? 'أقل سعر لآخر 10 أيام!' : 'Son 10 Günün En Düşük Fiyatı!'}</span>
              <i className="fas fa-info-circle text-[9px] text-rose-400"></i>
            </div>

            {/* Price Line: Old Slashed Price + Current Bold Price + Currency */}
            <div className="flex items-baseline gap-1 leading-none">
              <span className="text-[11px] text-slate-400 line-through font-semibold font-mono">
                {Math.round(totalCost * 1.15)} TL
              </span>
              <span className="text-2xl sm:text-3xl font-black text-rose-600 font-mono tracking-tight">
                {totalCost}
              </span>
              <span className="text-base font-black text-rose-600 font-sans">
                TL
              </span>
            </div>

            {/* Free Shipping Badge */}
            {isFreeShipping && (
              <div className="flex items-center gap-1 text-[10px] font-black text-emerald-600 mt-0.5 leading-none">
                <i className="fas fa-truck text-[9px]"></i>
                <span>{isAr ? 'شحن مجاني' : 'Kargo Bedava'}</span>
              </div>
            )}
          </div>
        </div>

        {/* Action Buttons: Design Service Pill + Trendyol Style Add to Cart */}
        <div className="flex-1 flex items-center gap-2">
          {/* Elegant iOS-Style Design Option Toggle Button */}
          <button
            type="button"
            onClick={() => setDesignOption(designOption === 'request_service' ? 'upload' : 'request_service')}
            className={`py-2.5 px-2.5 rounded-xl border flex items-center justify-center gap-1.5 cursor-pointer select-none text-[11px] font-bold transition active:scale-95 shrink-0 ${
              designOption === 'request_service'
                ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-2xs font-black'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
            title={isAr ? 'طلب تصميم احترافي' : 'Tasarım Desteği İste'}
          >
            <span className="text-xs">🎨</span>
            <span className="whitespace-nowrap">{isAr ? 'تصميم' : 'Tasarım'}</span>
            <i className={`fas text-[9px] ${designOption === 'request_service' ? 'fa-check text-slate-950' : 'fa-plus text-slate-400'}`}></i>
          </button>

          {/* Primary Add to Cart Button (Trendyol Vibrant Orange & Large) */}
          <button
            type="button"
            onClick={handleAddToCartClick}
            className="flex-1 bg-orange-500 hover:bg-orange-600 active:bg-orange-700 text-white font-black text-sm py-3 px-3 rounded-xl flex items-center justify-center gap-2 shadow-md shadow-orange-500/25 transition active:scale-95 cursor-pointer"
          >
            <i className="fas fa-shopping-cart text-sm"></i>
            <span className="whitespace-nowrap font-extrabold tracking-wide">{isAr ? 'إضافة إلى السلة' : 'Sepete Ekle'}</span>
          </button>
        </div>
      </div>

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
                <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center text-2xl mx-auto shadow-inner animate-bounce">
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
              <img src={product.image} alt="" className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0" loading="lazy" decoding="async" />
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
                    className="w-full bg-white border border-slate-300 rounded-lg pr-3 pl-8 py-2 text-sm font-bold text-slate-800 focus:ring-2 focus:ring-orange-500 focus:border-orange-500 outline-none"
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
                    className="w-full bg-white border border-slate-300 rounded-lg pr-3 pl-8 py-2 text-sm font-bold text-slate-800 focus:ring-2 focus:ring-orange-500 focus:border-orange-500 outline-none"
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
                <span className="font-black text-orange-600 font-mono text-base">{totalCost} TL</span>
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

    </div>
  );
});
