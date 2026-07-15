import React, { useState, useEffect } from 'react';
import { Lang, Product, CartItem, User } from '../types';
import { PRODUCTS_DB, CATEGORIES } from '../constants';
import { LogoVisualizer } from './LogoVisualizer';
import { getProductRatingData, addProductReview } from '../ratings';
import { saveUserToFirestore, saveDesignRequestToFirestore } from '../firebaseService';
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { storage } from "../firebase";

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
  setCurrentUser
}) => {
  const isAr = lang === 'ar';
  
  // Rating states
  const [ratingData, setRatingData] = useState(() => getProductRatingData(product.id, lang));
  const [userRating, setUserRating] = useState(5);
  const [userComment, setUserComment] = useState("");
  const [userName, setUserName] = useState("");
  const [ratingSuccess, setRatingSuccess] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [actionError, setActionError] = useState("");

  // Layout tabs: specifications vs instructions vs reviews
  const [activeTab, setActiveTab] = useState<'specs' | 'instructions' | 'reviews'>('specs');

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
  const [isCustomDesignOpen, setIsCustomDesignOpen] = useState(false);
  const [customFileName, setCustomFileName] = useState("");
  const [customFileData, setCustomFileData] = useState("");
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
    setIsUploading(true);
    try {
      const storageRef = ref(storage, `design_requests/${product.id}/${Date.now()}_${file.name}`);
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

  // Update selected variant when product changes
  useEffect(() => {
    if (product.variants && product.variants.length > 0) {
      setSelectedVariant(product.variants[0]);
    } else {
      setSelectedVariant(null);
    }
    setRatingData(getProductRatingData(product.id, lang));
    setQuantity(1);
    setRatingSuccess(false);
    setUserComment("");
    setUserName("");
    // Scroll to top of page on load
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [product, lang]);

  // Sync state with prefilled values
  useEffect(() => {
    if (prefilledWidth) setWidth(prefilledWidth);
    if (prefilledHeight) setHeight(prefilledHeight);
  }, [prefilledWidth, prefilledHeight]);

  // Calculate price
  const basePrice = selectedVariant ? (selectedVariant.price || 0) : (product.price || 0);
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

  // Handle Add to Cart
  const handleAddToCartClick = () => {
    if (!currentUser) {
      setActionError(isAr ? "⚠️ يرجى تسجيل الدخول أولاً للتمكن من إضافة المنتجات للسلة وإجراء الطلب." : "⚠️ Sepete eklemek ve sipariş vermek için lütfen önce giriş yapın.");
      return;
    }
    setActionError("");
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
      note: calcNote.trim() || undefined,
      image: customFileData || product.image,
      fileName: customFileName || undefined,
      fileUrl: customFileData || undefined
    };
    addToCart(item);
    
    // Reset file upload state
    setCustomFileName("");
    setCustomFileData("");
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
      setReviewImageName(file.name);
      setIsUploadingReviewImage(true);
      try {
        const storageRef = ref(storage, `reviews/${product.id}/${Date.now()}_${file.name}`);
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

  return (
    <div className="container mx-auto px-4 py-8 max-w-7xl font-sans">
      {/* 1. Breadcrumbs */}
      <nav className="flex items-center gap-2 text-xs md:text-sm text-slate-500 mb-6 bg-white p-3.5 rounded-2xl border border-slate-100 shadow-sm">
        <button onClick={() => setPage('home')} className="hover:text-blue-600 transition">
          <i className="fas fa-home mr-1"></i>
          {isAr ? 'الرئيسية' : 'Ana Sayfa'}
        </button>
        <i className={`fas fa-chevron-${isAr ? 'left' : 'right'} text-[10px] text-slate-300`}></i>
        <button onClick={() => { setPage('shop'); }} className="hover:text-blue-600 transition">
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
              className="hover:text-blue-600 transition text-slate-500 font-medium truncate"
            >
              {categoryName}
            </button>
          </>
        )}
        <i className={`fas fa-chevron-${isAr ? 'left' : 'right'} text-[10px] text-slate-300`}></i>
        <span className="text-blue-600 font-extrabold truncate">{isAr ? product.nameAr : product.nameTr}</span>
      </nav>

      {/* 2. Main Product Hero */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 bg-white rounded-3xl border border-slate-200/80 p-5 md:p-8 shadow-md">
        
        {/* Left Column: Product Image */}
        <div className="lg:col-span-5 space-y-4">
          <div className="aspect-square bg-slate-50 border border-slate-100 rounded-2xl overflow-hidden relative group shadow-sm">
            <img 
              src={product.image} 
              alt={isAr ? product.nameAr : product.nameTr} 
              className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
            />
            {/* Direct Share Overlay Button */}
            <button
              onClick={handleShareClick}
              className={`absolute bottom-4 right-4 bg-white/95 backdrop-blur-md border border-slate-200/80 w-11 h-11 rounded-full shadow-lg flex items-center justify-center transition-all ${
                shareCopied ? 'text-emerald-600 border-emerald-300 scale-110' : 'text-slate-700 hover:bg-slate-100 hover:text-blue-600'
              }`}
              title={isAr ? 'مشاركة الرابط المباشر' : 'Ürün Linkini Paylaş'}
            >
              <i className={`fas ${shareCopied ? 'fa-check' : 'fa-share-alt'}`}></i>
            </button>
          </div>

          {/* Badge Indicators */}
          <div className="flex flex-wrap gap-2.5">
            <span className="text-[10px] md:text-xs font-extrabold bg-blue-50 text-blue-800 border border-blue-100 px-3 py-1.5 rounded-xl flex items-center gap-1.5 shadow-sm">
              <i className="fas fa-shield-alt text-blue-500"></i>
              {isAr ? 'ضمان الجودة والوضوح 100%' : '100% Baskı Kalitesi Garantisi'}
            </span>
            <span className="text-[10px] md:text-xs font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-100 px-3 py-1.5 rounded-xl flex items-center gap-1.5 shadow-sm">
              <i className="fas fa-truck text-emerald-500"></i>
              {isAr ? 'شحن سريع لكافة الولايات التركية' : 'Tüm Türkiye\'ye Hızlı Kargo'}
            </span>
          </div>

          {/* Interactive Logo Visualizer Tool */}
          <LogoVisualizer 
            productImage={product.image} 
            productName={isAr ? product.nameAr : product.nameTr} 
            lang={lang} 
          />
        </div>

        {/* Right Column: Details & Customizer */}
        <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            
            {/* Category and Title */}
            <div className="space-y-1.5 text-start">
              <span className="text-xs font-extrabold text-orange-500 uppercase tracking-widest block bg-orange-50 px-2.5 py-1 rounded-full w-max">
                {categoryName}
              </span>
              <h1 className="text-xl md:text-2xl font-black text-slate-900 leading-snug">
                {isAr ? product.nameAr : product.nameTr}
              </h1>
            </div>

            {/* Ratings Summary */}
            <div className="flex items-center gap-2 border-b pb-4 border-slate-100 justify-start">
              <span className="text-sm font-black text-amber-500 font-mono">{ratingData.average.toFixed(1)}</span>
              <div className="flex text-yellow-400 text-xs gap-0.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <i 
                    key={star} 
                    className={`${ratingData.average >= star ? 'fas' : ratingData.average >= star - 0.5 ? 'fas fa-star-half-alt' : 'far'} fa-star`}
                  ></i>
                ))}
              </div>
              <span className="text-xs text-slate-400">({ratingData.count} {isAr ? 'تقييمات العملاء' : 'Müşteri Yorumu'})</span>
            </div>

            {/* Description Details */}
            <div className="text-slate-600 text-xs md:text-sm leading-relaxed text-start space-y-2">
              <p>{isAr ? product.descAr : product.descTr}</p>
              {product.note && (
                <p className="text-xs text-orange-600 font-bold bg-orange-50/50 p-2.5 rounded-xl border border-orange-100">
                  ⚠️ {product.note}
                </p>
              )}
            </div>

            {/* Interactive Options Panel */}
            <div className="bg-slate-50/80 border border-slate-200/60 p-4 md:p-5 rounded-3xl space-y-5 shadow-xs text-start">
              {/* 3. Variant Selector */}
              {product.variants && product.variants.length > 0 && (
                <div className="space-y-2.5 text-start">
                  <span className="text-xs font-extrabold text-slate-700 block">
                    {isAr ? '🎨 اختر المقاس أو نوع التصميم المطابق:' : '🎨 Ölçü veya Seçenek Seçiniz:'}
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
                            {v.price} TL
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

            {/* 4. Area Customizer Calculator (If pricingMode is area) */}
            {product.pricingMode === 'area' && (
              <div className="space-y-4 text-start">
                <div className="bg-blue-50/50 border border-blue-100 p-4 rounded-2xl space-y-3">
                  <div className="flex justify-between items-center border-b pb-1.5 border-blue-200/50">
                    <span className="text-xs font-extrabold text-blue-900 flex items-center gap-1.5">
                      <i className="fas fa-calculator text-blue-600"></i>
                      {isAr ? '📐 حاسبة المساحة والتكلفة المخصصة:' : '📐 Özel Alan ve Fiyat Hesaplama:'}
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

            {/* Custom Notes / Instructions for Print */}
            <div className="space-y-1.5 text-start">
              <label className="block text-slate-700 font-extrabold text-xs">
                {isAr ? '📝 ملاحظات خاصة بالتنفيذ أو روابط التصاميم:' : '📝 Sipariş Notu veya Tasarım Linki:'}
              </label>
              <textarea
                rows={2}
                value={calcNote}
                onChange={(e) => setCalcNote(e.target.value)}
                placeholder={isAr ? 'مثال: تفاصيل الألوان، رابط ملف Google Drive أو WeTransfer...' : 'Örn: Dosya indirme linki, özel renk tercihleri...'}
                className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3 outline-none focus:border-blue-600 transition resize-none"
              />
            </div>

            {/* 🎨 Upload Design File (In-Product Uploader) */}
            <div className="space-y-1.5 text-start">
              <label className="block text-slate-700 font-extrabold text-xs">
                {isAr ? '🎨 ارفع شعارك أو التصميم المطلوب (اختياري):' : '🎨 Tasarım Dosyası veya Logo Yükleyin (Opsiyonel):'}
              </label>
              
              <div 
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-3.5 text-center cursor-pointer transition duration-300 flex flex-col items-center justify-center gap-1.5 group ${
                  isDragging ? 'border-blue-500 bg-blue-50/50' : 'border-slate-200 bg-slate-50 hover:border-blue-500 hover:bg-slate-100/50'
                }`}
              >
                <input 
                  type="file"
                  ref={fileInputRef}
                  className="hidden"
                  onChange={handleCustomFileChange}
                  accept="image/*,.pdf,.ai,.psd,.eps"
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
                        {isAr ? 'اسحب ملف التصميم هنا أو اضغط للاختيار' : 'Dosyayı buraya sürükleyin veya seçin'}
                      </span>
                      <span className="block text-[9px] text-slate-400 mt-0.5">
                        {isAr ? 'يدعم الصور، ملفات PDF، وAI' : 'Görsel, PDF ve AI dosyaları desteklenir'}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>
            </div>
          </div>

          {actionError && (
            <div className="bg-rose-50 text-rose-600 border border-rose-200 text-xs font-bold p-3.5 rounded-2xl flex items-center gap-2.5 mb-4 animate-fade-in text-start">
              <i className="fas fa-exclamation-circle text-sm shrink-0"></i>
              <span>{actionError}</span>
            </div>
          )}

          {/* 5. Cost & Add to Cart Action Bottom Strip */}
          <div className="bg-slate-50 rounded-2xl p-4 md:p-5 border border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-start">
              <p className="text-[11px] text-slate-400 font-bold uppercase tracking-wider">{isAr ? 'التكلفة الإجمالية المقدرة' : 'Tahmini Toplam Tutar'}</p>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className="text-2xl md:text-3xl font-black text-blue-700 font-mono">{totalCost}</span>
                <span className="text-sm font-bold text-blue-600">TL</span>
                <span className="text-[10px] text-slate-400 font-medium ml-1">({isAr ? 'شامل الضرائب والـ KDV' : 'KDV Dahil'})</span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {/* Quantity Select Buttons */}
              <div className="flex items-center bg-white border border-slate-200 rounded-xl overflow-hidden h-11 shadow-sm">
                <button
                  type="button"
                  onClick={() => setQuantity(Math.max(1, quantity - 1))}
                  className="px-3 hover:bg-slate-50 text-slate-500 font-bold text-sm border-r h-full transition"
                >
                  -
                </button>
                <span className="px-4 font-bold font-mono text-xs text-slate-800">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity(quantity + 1)}
                  className="px-3 hover:bg-slate-50 text-slate-500 font-bold text-sm border-l h-full transition"
                >
                  +
                </button>
              </div>

              {/* Add to Cart button */}
              <button
                type="button"
                onClick={handleAddToCartClick}
                className="flex-grow sm:flex-grow-0 h-11 bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-extrabold text-xs md:text-sm px-6 rounded-xl flex items-center justify-center gap-2 shadow-md hover:shadow-lg transition active:scale-95"
              >
                <i className="fas fa-shopping-cart text-xs"></i>
                {isAr ? 'إضافة للسلة والطلب' : 'Sepete Ekle'}
              </button>
            </div>
          </div>

        </div>
      </div>

      {/* 3. Detailed Tabs Area: Technical Specs, Guidelines, and Reviews */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-5 md:p-6 shadow-md mt-8">
        
        {/* Tab Headers */}
        <div className="flex border-b border-slate-100 pb-3 gap-6 text-xs md:text-sm font-bold">
          <button
            onClick={() => setActiveTab('specs')}
            className={`pb-3 transition relative ${activeTab === 'specs' ? 'text-blue-600 after:absolute after:bottom-[-13px] after:left-0 after:w-full after:h-0.5 after:bg-blue-600' : 'text-slate-400 hover:text-slate-600'}`}
          >
            {isAr ? '📋 المواصفات الفنية' : '📋 Teknik Özellikler'}
          </button>
          <button
            onClick={() => setActiveTab('instructions')}
            className={`pb-3 transition relative ${activeTab === 'instructions' ? 'text-blue-600 after:absolute after:bottom-[-13px] after:left-0 after:w-full after:h-0.5 after:bg-blue-600' : 'text-slate-400 hover:text-slate-600'}`}
          >
            {isAr ? '💡 تعليمات تجهيز الملفات' : '💡 Dosya Hazırlama Rehberi'}
          </button>
          <button
            onClick={() => setActiveTab('reviews')}
            className={`pb-3 transition relative ${activeTab === 'reviews' ? 'text-blue-600 after:absolute after:bottom-[-13px] after:left-0 after:w-full after:h-0.5 after:bg-blue-600' : 'text-slate-400 hover:text-slate-600'}`}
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
                            referrerPolicy="no-referrer"
                          />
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
                              referrerPolicy="no-referrer"
                            />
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

      {/* 4. Related Products Section */}
      {relatedProducts.length > 0 && (
        <div className="mt-12 space-y-6">
          <div className="flex justify-between items-center text-start border-b pb-3 border-slate-200">
            <div>
              <h3 className="text-base md:text-lg font-black text-slate-800">
                {isAr ? '🔥 قد يعجبك أيضاً منتجات مشابهة:' : '🔥 İlginizi Çekebilecek Diğer Ürünler:'}
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {isAr ? 'اخترنا لك هذه الباقة من نفس تصنيف الطباعة والإعلان' : 'Sizin için özel seçtiğimiz benzer ürünler'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {relatedProducts.map((p) => {
              const ratingInfo = getProductRatingData(p.id, lang);
              return (
                <div
                  key={p.id}
                  onClick={() => onOpenProductModal(p)}
                  className="bg-white border border-slate-200/60 hover:border-orange-500 rounded-2xl p-3.5 text-center cursor-pointer transition shadow-sm hover:shadow-md group flex flex-col justify-between"
                >
                  <div className="aspect-square rounded-xl bg-slate-100 overflow-hidden mb-3">
                    <img 
                      src={p.image} 
                      alt={isAr ? p.nameAr : p.nameTr} 
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                    />
                  </div>
                  <div className="space-y-1.5 flex-grow flex flex-col justify-between">
                    <h4 className="font-bold text-slate-800 text-xs line-clamp-2 leading-tight min-h-8">
                      {isAr ? p.nameAr : p.nameTr}
                    </h4>
                    
                    <div className="flex justify-between items-center pt-2 border-t border-slate-100 mt-2">
                      <span className="font-bold text-blue-600 text-xs font-mono">
                        {p.price || (p.variants && p.variants[0]?.price) || '---'} TL
                      </span>
                      <div className="flex items-center gap-1">
                        <i className="fas fa-star text-yellow-400 text-[10px]"></i>
                        <span className="text-[10px] font-bold text-slate-500 font-mono">{ratingInfo.average.toFixed(1)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

    </div>
  );
});
