
import React, { useState, useEffect, useRef } from 'react';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '../firebase';
import { Lang, Product, Variant, CartItem, SmartCalcResult, User } from '../types';
import SmartCalculator from './SmartCalculator';
import { LogoVisualizer } from './LogoVisualizer';
import { getProductRatingData, addProductReview } from '../ratings';
import { saveUserToFirestore } from '../firebaseService';
import { PRODUCTS_DB } from '../constants';
import { trackUserBehavior } from '../recommendationEngine';
import ComplementaryProductsWidget from './ComplementaryProductsWidget';
import DpiCheckerBadge from './DpiCheckerBadge';
import { motion } from 'motion/react';
import SEOHelmet from './SEOHelmet';
import { getOptimizedImageUrl } from '../utils/cloudinary';
import { t, getProductName, getProductDesc, getCategoryName } from '../src/utils/translations';

interface ProductDetailModalProps {
  product: Product;
  lang: Lang;
  onClose: () => void;
  addToCart: (item: CartItem) => void;
  prefilledWidth?: string;
  prefilledHeight?: string;
  currentUser: User | null;
  setCurrentUser: (user: User | null) => void;
  favorites?: string[];
  toggleFavorite?: (productId: string) => void;
  setPage?: (page: string) => void;
  quickOnly?: boolean;
}

const ProductDetailModal: React.FC<ProductDetailModalProps> = ({ 
  product, 
  lang, 
  onClose, 
  addToCart,
  prefilledWidth = "",
  prefilledHeight = "",
  currentUser,
  setCurrentUser,
  favorites,
  toggleFavorite,
  setPage,
  quickOnly = false
}) => {
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const tr3 = (ar: string, tr: string, en: string) => isAr ? ar : isEn ? en : tr;

  const [selectedVariant, setSelectedVariant] = useState<Variant | null>(product.variants ? product.variants[0] : null);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isZoomed, setIsZoomed] = useState(false);
  const [showShareFallback, setShowShareFallback] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (product && product.id) {
      trackUserBehavior({ action: 'view', productId: product.id, catId: product.catId });
    }
  }, [product?.id]);

  const handleShareProduct = async () => {
    const shareUrl = `${window.location.origin}/#/product/${product.id}`;
    const shareTitle = getProductName(product, lang);
    const shareText = tr3(
      `شاهد هذا المنتج الرائع من علاء ريكلام: *${product.nameAr}* 🌟`,
      `Alaa Reklam'daki bu harika ürüne göz atın: *${product.nameTr}* 🌟`,
      `Check out this great product from Alaa Reklam: *${getProductName(product, lang)}* 🌟`
    );

    if (navigator.share) {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: shareUrl,
        });
        showModalAlert(
          tr3('تمت المشاركة بنجاح! ✨', 'Başarıyla paylaşıldı! ✨', 'Shared successfully! ✨'),
          'success'
        );
      } catch (err: any) {
        if (err && err.name !== 'AbortError') {
          setShowShareFallback(true);
        }
      }
    } else {
      setShowShareFallback(true);
    }
  };

  const handleCopyLink = () => {
    const shareUrl = `${window.location.origin}/#/product/${product.id}`;
    navigator.clipboard.writeText(shareUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  
  // Dynamic images list for carousel
  const imagesList = React.useMemo(() => {
    if (product.images && product.images.length > 0) {
      return product.images;
    }
    const fallbackList = [product.image];
    // Category-specific/product-specific additional mock images for a spectacular rich-looking carousel
    if (product.id === "LOGO" || product.catId === 1) {
      fallbackList.push(
        "https://images.unsplash.com/photo-1611162617213-7d7a39e9b1d7?auto=format&fit=crop&w=600&q=80",
        "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=600&q=80"
      );
    } else if (product.catId === 14 || product.id === 'PAPER-BAG' || product.id === 'BOX-CARTON' || product.id === 'BOX-CUSTOM') {
      fallbackList.push(
        "https://images.unsplash.com/photo-1512909006721-3d6018887383?auto=format&fit=crop&w=600&q=80",
        "https://images.unsplash.com/photo-1541256996761-85df2ea3154e?auto=format&fit=crop&w=600&q=80"
      );
    } else if (product.catId === 2 || product.id.toLowerCase().includes('tabela') || product.id.toLowerCase().includes('neon')) {
      fallbackList.push(
        "https://images.unsplash.com/photo-1563245372-f21724e3856d?auto=format&fit=crop&w=600&q=80",
        "https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=600&q=80"
      );
    } else if (product.id === "KARTVIZIT" || product.catId === 9) {
      fallbackList.push(
        "https://images.unsplash.com/photo-1588075592446-245ef79787f4?auto=format&fit=crop&w=600&q=80",
        "https://images.unsplash.com/photo-1533750516457-a7f992034fec?auto=format&fit=crop&w=600&q=80"
      );
    } else if (product.id.toLowerCase().includes('bayrak') || product.catId === 5) {
      fallbackList.push(
        "https://images.unsplash.com/photo-1513151233558-d860c5398176?auto=format&fit=crop&w=600&q=80",
        "https://images.unsplash.com/photo-1520121401995-928cd50d4e27?auto=format&fit=crop&w=600&q=80"
      );
    } else {
      fallbackList.push(
        "https://images.unsplash.com/photo-1586075010923-2dd4570fb338?auto=format&fit=crop&w=600&q=80",
        "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=600&q=80"
      );
    }
    return fallbackList;
  }, [product]);

  // Dimensions
  const [width, setWidth] = useState(prefilledWidth);
  const [height, setHeight] = useState(prefilledHeight);
  
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState(prefilledWidth ? tr3("تمت القياسات عبر الكاميرا (تقديرية) - ستتم المراجعة النهائية قبل التصنيع", "Ölçümler kamera ile yapılmıştır (tahmini) - üretim öncesi kontrol edilecektir", "Measurements taken via camera (approximate) - will be verified before production") : "");
  
  // Design options state
  const [designOption, setDesignOption] = useState<'upload' | 'request_service'>('upload');
  const [designRequestNotes, setDesignRequestNotes] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [uploadedFileObj, setUploadedFileObj] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [fileUrl, setFileUrl] = useState<string | null>(null);

  const [shopPhotoName, setShopPhotoName] = useState<string | null>(null);
  const [shopPhotoUrl, setShopPhotoUrl] = useState<string | null>(null);
  const [isUploadingShopPhoto, setIsUploadingShopPhoto] = useState(false);
  const shopPhotoInputRef = useRef<HTMLInputElement>(null);

  const [totalPrice, setTotalPrice] = useState<number | null>(null);
  const [addedSuccessfully, setAddedSuccessfully] = useState(false);
  const [modalAlert, setModalAlert] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showModalAlert = (message: string, type: 'success' | 'error' = 'error') => {
    setModalAlert({ message, type });
    setTimeout(() => {
      setModalAlert(null);
    }, 4500);
  };

  const [ratingData, setRatingData] = useState(() => getProductRatingData(product.id, lang));
  const [hoveredStar, setHoveredStar] = useState<number>(0);
  const [reviewName, setReviewName] = useState("");
  const [reviewComment, setReviewComment] = useState("");
  const [selectedRating, setSelectedRating] = useState<number>(5);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);

  // Sync state if product changes
  useEffect(() => {
    setRatingData(getProductRatingData(product.id, lang));
    setReviewSubmitted(false);
    setReviewName("");
    setReviewComment("");
    setSelectedRating(5);
  }, [product.id, lang]);

  const handleRate = (rating: number) => {
    setSelectedRating(rating);
  };

  const handleReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      showModalAlert(tr3("⚠️ يرجى تسجيل الدخول أولاً للتمكن من كتابة مراجعة أو تقييم.", "⚠️ Değerlendirme yapabilmek için lütfen önce giriş yapın.", "⚠️ Please sign in first to submit a review or rating."), "error");
      return;
    }
    if (!reviewName.trim() || !reviewComment.trim()) return;
    const updatedData = addProductReview(product.id, reviewName, selectedRating, reviewComment, lang);
    setRatingData(updatedData);
    setReviewSubmitted(true);
    setReviewComment("");
    setReviewName("");
  };

  // Sync state if prefilled dimensions change dynamically on open
  useEffect(() => {
    if (prefilledWidth) setWidth(prefilledWidth);
    if (prefilledHeight) setHeight(prefilledHeight);
    if (prefilledWidth) {
      setNote(tr3("تمت القياسات عبر الكاميرا (تقديرية) - ستتم المراجعة النهائية قبل التصنيع", "Ölçümler kamera ile yapılmıştır (tahmini) - üretim öncesi kontrol edilecektir", "Measurements taken via camera (approximate) - final review will occur before manufacturing"));
    }
  }, [prefilledWidth, prefilledHeight, lang]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const isAreaProduct = selectedVariant ? selectedVariant.pricingMode === 'area' : product.pricingMode === 'area';
  
  // Detect if this is a box/bag product that fits the Smart-Calculator pricing
  const isCalculatorProduct = product.catId === 14 || product.id === 'PAPER-BAG' || product.id === 'BOX-CARTON' || product.id === 'BOX-CUSTOM';
  const calculatorCategory: 'bags' | 'boxes' = (product.id === 'PAPER-BAG' || product.id.toLowerCase().includes('bag')) ? 'bags' : 'boxes';

  // Determine active price with robust local fallback mapping to prevent any "0 TL" product bugs
  const DEFAULT_PRICES: Record<string, number> = {
    // Tasarım Hizmetleri (1)
    'LOGO': 450,
    'DSG-ID': 1500,
    'DSG-ADS': 600,
    // Tabela (2)
    'KHT-SERIES': 3800,
    'VINIL-SERIES': 1200,
    'MESH': 1500,
    'NEON-CUST': 2800,
    'SIGN-GEN': 950,
    'GOLD-ACR': 1800,
    'LB-SERIES': 2400,
    // Sticker (3)
    'FOLYO-SERIES': 350,
    'ONEWAY': 450,
    'KUMLAMA-SERIES': 400,
    'LAM': 250,
    'REFLECT': 650,
    'BASKES-SERIES': 550,
    'DURATRANS': 500,
    'HONEY': 650,
    'LUMEN': 750,
    // Sert Zemin UV (4)
    'DEKOTA-SERIES': 450,
    'COMP-PRINT': 850,
    'PLEXI-SERIES': 950,
    'METAL-LBL': 350,
    // Bayrak (5)
    'OFFICE-FLAG-90': 350,
    'OFFICE-FLAG-48': 250,
    'OFFICE-FAB-79': 450,
    'YELKEN-SERIES': 850,
    'POLE-FLAG': 600,
    // Kartvizit (9)
    'NFC-CARD': 450,
    'CYP': 650,
    'CVM': 550,
    'CYML4': 850,
    'O-COK': 450,
    'S-COK': 450,
    // Ambalaj (14)
    'PAPER-BAG': 650,
    'BOX-CARTON': 950,
    'BOX-CUSTOM': 1200,
    'BAG-POUCH': 450,
  };
  const fallbackProductPrice = DEFAULT_PRICES[product.id] || 350;
  const activePrice = selectedVariant?.price || product.price || fallbackProductPrice;

  // Design service fee calculation (Category default or custom product design fee)
  const getDesignFee = (catId?: number, customFee?: number) => {
    if (customFee !== undefined && customFee > 0) return customFee;
    switch (catId) {
      case 9: return 150; // Kartvizit
      case 10: return 150; // Etiket & Magnet
      case 8: return 250; // Broşür & El İlanı
      case 11: return 200; // Kurumsal Baskı / Antetli / Zarf / Makbuz
      case 14: return 350; // Ambalaj / Kutu / Çanta / Dosya
      case 2:
      case 3: return 400; // Tabela & Dijital Baskı
      default: return 150;
    }
  };

  const calculatedDesignFee = getDesignFee(product.catId, product.designFee || selectedVariant?.designFee);
  const activeDesignFee = designOption === 'request_service' ? calculatedDesignFee : 0;

  // Calculate Total Price (Non-calculator standard products)
  useEffect(() => {
    if (activePrice) {
      if (isAreaProduct) {
        let w = parseFloat(width);
        let h = parseFloat(height);

        if (!isNaN(w) && !isNaN(h) && w > 0 && h > 0) {
          // Area in m2: (cm * cm) / 10000
          const area = (w * h) / 10000;
          const base = Math.ceil(area * activePrice * quantity);
          setTotalPrice(base + activeDesignFee); 
        } else {
          setTotalPrice(null);
        }
      } else {
        const base = activePrice * quantity;
        setTotalPrice(base + activeDesignFee);
      }
    } else {
      setTotalPrice(null);
    }
  }, [activePrice, quantity, width, height, isAreaProduct, activeDesignFee]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!currentUser) {
      showModalAlert(tr3("⚠️ يرجى تسجيل الدخول أولاً للتمكن من رفع الملفات.", "⚠️ Dosya yüklemek için lütfen önce giriş yapın.", "⚠️ Please sign in first to upload design files."), "error");
      return;
    }
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setFileName(file.name);
      setUploadedFileObj(file);
      setIsUploading(true);
      try {
        const fileExtension = file.name.split('.').pop() || '';
        const uuid = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
          const r = Math.random() * 16 | 0;
          const v = c === 'x' ? r : (r & 0x3 | 0x8);
          return v.toString(16);
        });
        const uniqueFileName = `${uuid}.${fileExtension}`;

        const fileRef = ref(storage, `design_requests/${currentUser.id}/${uniqueFileName}`);
        await uploadBytes(fileRef, file);
        const url = await getDownloadURL(fileRef);
        setFileUrl(url);
      } catch (err) {
        console.error("Storage upload failed:", err);
        showModalAlert(tr3("⚠️ فشل رفع الملف. يرجى إعادة المحاولة.", "⚠️ Dosya yüklenemedi. Lütfen tekrar deneyin.", "⚠️ File upload failed. Please try again."), "error");
      } finally {
        setIsUploading(false);
      }
    }
  };

  const handleShopPhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!currentUser) {
      showModalAlert(tr3("⚠️ يرجى تسجيل الدخول أولاً للتمكن من رفع الصور.", "⚠️ Fotoğraf yüklemek için lütfen önce giriş yapın.", "⚠️ Please sign in first to upload photos."), "error");
      return;
    }
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setShopPhotoName(file.name);
      setIsUploadingShopPhoto(true);
      try {
        const fileExtension = file.name.split('.').pop() || '';
        const uuid = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
          const r = Math.random() * 16 | 0;
          const v = c === 'x' ? r : (r & 0x3 | 0x8);
          return v.toString(16);
        });
        const uniqueFileName = `shop_photo_${uuid}.${fileExtension}`;

        const fileRef = ref(storage, `uploads/${currentUser.id}/${uniqueFileName}`);
        await uploadBytes(fileRef, file);
        const url = await getDownloadURL(fileRef);
        setShopPhotoUrl(url);
      } catch (err) {
        console.error("Shop photo upload failed:", err);
        showModalAlert(tr3("⚠️ فشل رفع صورة المحل. يرجى المحاولة ثانية.", "⚠️ Mağaza fotoğrafı yüklenemedi.", "⚠️ Shop photo upload failed. Please try again."), "error");
      } finally {
        setIsUploadingShopPhoto(false);
      }
    }
  };

  const handleAddToCart = () => {
    // Validation
    if (isAreaProduct && (!width || !height)) {
        showModalAlert(tr3("يرجى إدخال الطول والعرض", "Lütfen en ve boy giriniz", "Please enter width and height"), "error");
        return;
    }

    if (isUploading || isUploadingShopPhoto) {
        showModalAlert(tr3("يرجى الانتظار حتى اكتمال رفع الملفات ⏳", "Lütfen dosyaların yüklenmesini bekleyin ⏳", "Please wait for files to upload ⏳"), "error");
        return;
    }

    const baseCalculatedPrice = isAreaProduct 
      ? Math.ceil((parseFloat(width || "0") * parseFloat(height || "0") / 10000) * activePrice * quantity)
      : activePrice * quantity;

    const newItem: CartItem = {
        id: Date.now().toString(),
        productId: product?.id || "",
        productName: getProductName(product, lang) || "Product",
        variantName: selectedVariant ? (lang === 'ar' ? selectedVariant.nameAr : lang === 'en' ? (selectedVariant as any).nameEn || selectedVariant.nameTr : selectedVariant.nameTr) : undefined,
        variantId: selectedVariant?.id,
        price: totalPrice || 0,
        basePrice: baseCalculatedPrice,
        designFee: designOption === 'request_service' ? calculatedDesignFee : 0,
        quantity: quantity,
        note: note,
        image: imagesList[activeImageIndex] || product?.image || "",
        width: (width) ? parseFloat(width) : undefined,
        height: (height) ? parseFloat(height) : undefined,
        fileUrl: designOption === 'upload' ? (fileUrl || undefined) : undefined,
        fileName: designOption === 'upload' ? (fileName || undefined) : undefined,
        designOption: designOption,
        designRequestNotes: designOption === 'request_service' ? designRequestNotes : undefined,
        shopPhotoName: designOption === 'request_service' ? (shopPhotoName || undefined) : undefined,
        shopPhotoUrl: designOption === 'request_service' ? (shopPhotoUrl || undefined) : undefined
    };

    addToCart(newItem);
    setAddedSuccessfully(true);
    setTimeout(() => {
        setAddedSuccessfully(false);
    }, 4500);
  };

  const handleImageError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    e.currentTarget.src = "https://placehold.co/600x400/f1f5f9/1e3a8a?text=Foto+Alaa";
    e.currentTarget.onerror = null;
  };

  // Helper to get correct description
  const getDesc = (obj: Product | Variant) => {
    if (lang === 'ar') return obj.descAr;
    if (lang === 'en') return (obj as any).descEn || obj.descTr || obj.descAr;
    return obj.descTr || obj.descAr;
  };

  const currentDescription = (selectedVariant && (selectedVariant.descAr || selectedVariant.descTr))
    ? getDesc(selectedVariant)
    : getDesc(product);

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[999999] flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
    >
      {/* 🚀 Dynamic SEO metadata for quick product view modal */}
      <SEOHelmet
        lang={lang}
        title={lang === 'ar' ? `${product.nameAr} - تفاصيل المنتج` : lang === 'en' ? `${getProductName(product, lang)} - Product Details` : `${product.nameTr} - Ürün Detayı`}
        description={currentDescription}
        image={product.image}
        keywords={product.keywords || getProductName(product, lang)}
        type="product"
        price={totalPrice || undefined}
      />

      <motion.div 
        initial={{ scale: 0.95, opacity: 0, y: 15 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.95, opacity: 0, y: 15 }}
        transition={{ type: "spring", duration: 0.35, bounce: 0.15 }}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-lg md:max-w-xl overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[90vh] my-auto"
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-900 via-blue-800 to-indigo-900 text-white px-4 sm:px-6 py-3.5 sm:py-4 flex justify-between items-center shrink-0 border-b border-blue-800/60 shadow-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
              <i className={`fas ${quickOnly ? 'fa-sliders-h text-blue-300' : 'fa-info-circle text-blue-200'} text-sm`}></i>
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-base sm:text-lg leading-tight truncate">
                {quickOnly 
                  ? tr3('اختصارات التخصيص والطلب السريع', 'Hızlı Özelleştirme Kısayolu', 'Quick Customization') : getProductName(product, lang)}
              </h3>
              {!quickOnly && (
                <span className="text-[11px] text-blue-200/80 font-medium block truncate">
                  {tr3('حدد المواصفات والمقاسات وأضف للمشتريات', 'Ölçü ve seçenekleri belirleyin', 'Select options, sizes and add to cart')}
                </span>
              )}
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="text-white/80 hover:text-white hover:bg-white/10 w-8 h-8 flex items-center justify-center rounded-full transition cursor-pointer shrink-0 ml-2"
            aria-label="Close modal"
          >
            <i className="fas fa-times text-base"></i>
          </button>
        </div>

        {/* Scrollable Modal Body with Comfortable Spacing */}
        <div className="p-3.5 sm:p-6 overflow-y-auto custom-scrollbar flex-1 space-y-4 sm:space-y-6 text-start">
          {modalAlert && (
            <div className={`border rounded-xl p-3.5 mb-2 text-xs flex items-center gap-2.5 shadow-sm animate-fade-in ring-2 ${
              modalAlert.type === 'error' ? 'bg-rose-50 border-rose-200 text-rose-800 ring-rose-500/10' : 'bg-emerald-50 border-emerald-200 text-emerald-800 ring-emerald-500/10'
            }`}>
              <i className={`fas ${modalAlert.type === 'error' ? 'fa-exclamation-circle text-rose-600' : 'fa-check-circle text-emerald-600'} text-lg shrink-0`}></i>
              <p className="font-bold leading-relaxed">{modalAlert.message}</p>
            </div>
          )}

          {addedSuccessfully && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-3.5 mb-3 text-xs leading-relaxed font-sans flex items-center justify-between shadow-sm animate-fade-in ring-2 ring-emerald-500/10">
              <div className="flex items-center gap-2.5">
                <i className="fas fa-check-circle text-emerald-600 text-lg shrink-0"></i>
                <div>
                  <p className="font-bold text-emerald-900 mb-0.5">
                    {tr3('تمت إضافة هذا النموذج للسلة! 🎉', 'Özellik Sepete Eklendi! 🎉', 'Added to cart! 🎉')}
                  </p>
                  <p className="text-emerald-700 text-[11px]">
                    {lang === 'ar' 
                      ? 'يمكنك تحديد مواصفات أو كميات أخرى وإضافتها أيضاً، أو إغلاق الصفحة للانتقال إلى السلة.' 
                      : 'Farklı seçenekler veya miktarlar belirleyip tekrar ekleyebilir, veya siparişi tamamlamak için sepeti açabilirsiniz.'}
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setAddedSuccessfully(false)} 
                className="text-emerald-400 hover:text-emerald-800 font-extrabold text-lg w-6 h-6 flex items-center justify-center rounded-full hover:bg-emerald-100/50 transition shrink-0"
              >
                &times;
              </button>
            </div>
          )}
          
          {/* Product Image Carousel - Hidden in quick options mode for fast compact ordering */}
          {!quickOnly && (
            <div className="relative w-full aspect-[16/10] sm:aspect-[16/9] rounded-2xl overflow-hidden border border-slate-100 bg-slate-100 shadow-md group select-none">
              {/* Slide Image */}
              <img 
                src={getOptimizedImageUrl(imagesList[activeImageIndex], { width: 1000, quality: 'auto' })} 
                alt={`${getProductName(product, lang)} - ${activeImageIndex + 1}`} 
                onError={handleImageError}
                referrerPolicy="no-referrer"
                loading="eager"
                decoding="async"
                className="w-full h-full object-cover cursor-zoom-in transition-transform duration-300 hover:scale-105" 
                onClick={() => setIsZoomed(true)}
              />
              
              {/* Navigation Arrows */}
              {imagesList.length > 1 && (
                <>
                  <button 
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveImageIndex(prev => (prev === 0 ? imagesList.length - 1 : prev - 1));
                    }}
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/40 backdrop-blur-md text-white border border-white/10 hover:bg-black/60 flex items-center justify-center transition-all duration-200 z-10 shadow-sm"
                  >
                    <i className={`fas ${lang === 'ar' ? 'fa-chevron-right' : 'fa-chevron-left'} text-xs`}></i>
                  </button>
                  <button 
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveImageIndex(prev => (prev === imagesList.length - 1 ? 0 : prev + 1));
                    }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/40 backdrop-blur-md text-white border border-white/10 hover:bg-black/60 flex items-center justify-center transition-all duration-200 z-10 shadow-sm"
                  >
                    <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-xs`}></i>
                  </button>
                </>
              )}

              {/* Overlaid Badges Top Right */}
              <div className="absolute top-3 left-3 flex flex-col items-start gap-1.5 z-10">
                {product.catId === 23 || product.id === 'WEB-DEV' || product.id === 'WEB-DESIGN' ? (
                  <div className="bg-emerald-700/90 text-white font-black text-[10px] px-2.5 py-1 rounded-r-full shadow-md flex items-center gap-1.5 backdrop-blur-xs border border-emerald-300/30">
                    <i className="fas fa-laptop-code text-emerald-200 text-[10px]"></i>
                    <span>{tr3('تصميم وتطوير مواقع 💻', 'Web Tasarım & Yazılım 💻', 'Web Design & Software 💻')}</span>
                  </div>
                ) : null}
                <div className="bg-slate-900/90 text-white font-black text-[10px] px-2.5 py-1 rounded-r-full shadow-md flex items-center gap-1.5 backdrop-blur-xs">
                  <i className="fas fa-box text-orange-400 text-[10px]"></i>
                  <span>{tr3('شحن مجاني', 'Kargo Bedava', 'Free Shipping')}</span>
                </div>
                <div className="bg-amber-400 text-slate-900 font-black text-[10px] px-2.5 py-1 rounded-r-full shadow-md flex items-center gap-1.5">
                  <i className="fas fa-bolt text-slate-900 text-[10px]"></i>
                  <span>{tr3('قرض التسوق', 'Alışveriş Kredisi', 'Shopping Credit')}</span>
                </div>
              </div>

              {/* Quick Zoom Indicator Badge */}
              <button 
                type="button"
                onClick={() => setIsZoomed(true)}
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/50 backdrop-blur-md border border-white/10 text-white flex items-center justify-center hover:bg-black/70 transition-all duration-200 z-10 shadow-md"
                title={tr3('تكبير الصورة', 'Resmi Büyüt', 'Zoom Image')}
              >
                <i className="fas fa-expand text-xs"></i>
              </button>

              {/* Pagination Indicators / Dots */}
              {imagesList.length > 1 && (
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5 px-3 py-1 bg-black/40 backdrop-blur-md rounded-full border border-white/15 z-10">
                  {imagesList.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveImageIndex(idx);
                      }}
                      className={`w-1.5 h-1.5 rounded-full transition-all duration-300 ${
                        idx === activeImageIndex 
                          ? 'bg-white w-3.5' 
                          : 'bg-white/45 hover:bg-white/70'
                      }`}
                    />
                  ))}
                </div>
              )}
              
              {/* Badge showing current index/total */}
              <div className="absolute bottom-3 right-3 bg-black/50 backdrop-blur-md px-2 py-0.5 rounded text-[10px] text-white/90 border border-white/10 font-mono z-10">
                {activeImageIndex + 1}/{imagesList.length}
              </div>
            </div>
          )}

          {/* Product Header / Title Summary */}
          <div className="space-y-2.5">
            <div className="flex justify-between items-start gap-3">
              <div className="text-start flex-1 min-w-0">
                <h2 className="text-lg sm:text-xl font-bold text-gray-900 leading-snug">
                  {getProductName(product, lang)}
                </h2>
                
                {/* Print On Demand & Open Quantity Badge */}
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg shadow-2xs">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                    <span>{tr3('🖨️ طباعة حسب الطلب (الطلبيات والكميات مفتوحة)', '🖨️ Siparişe Özel Baskı (Siparişler Açık)', '🖨️ Print on Demand (Open Quantities)')}</span>
                  </span>
                  {product.prepTime && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg font-sans">
                      <i className="far fa-clock text-slate-500 text-[10px]"></i>
                      <span>{tr3(`مدة التجهيز: ${product.prepTime}`, `Hazırlık: ${product.prepTime}`, `Lead Time: ${product.prepTime}`)}</span>
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 pt-0.5">
                {/* Favorite Heart Button (Accessible for all products) */}
                {toggleFavorite && (
                  <button
                    type="button"
                    onClick={() => toggleFavorite(product.id)}
                    className="flex items-center justify-center bg-rose-50 hover:bg-rose-100 text-rose-600 w-8 h-8 rounded-full transition-all duration-300"
                    title={tr3('إضافة للمفضلة', 'Favorilere Ekle', 'Add to Favorites')}
                  >
                    <i className={`${favorites?.some(f => String(f) === String(product.id)) ? 'fas text-rose-600 scale-110' : 'far text-rose-400'} fa-heart text-sm transition-transform`}></i>
                  </button>
                )}

                {/* Unified Share Product Button with Dropdown Fallback */}
                {!quickOnly && (
                  <div className="relative">
                    <button
                      onClick={handleShareProduct}
                      className="flex items-center justify-center gap-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold py-1.5 px-3 rounded-lg shadow-xs hover:shadow transition-all duration-300 cursor-pointer"
                      title={tr3('مشاركة المنتج', 'Ürünü Paylaş', 'Share Product')}
                    >
                      <i className="fas fa-share-alt text-xs"></i>
                      <span>{tr3('مشاركة', 'Paylaş', 'Share')}</span>
                    </button>

                    {/* Fallback Dropdown menu when Web Share API is not supported or triggered */}
                    {showShareFallback && (
                      <>
                        <div 
                           className="fixed inset-0 z-40 bg-transparent" 
                          onClick={() => setShowShareFallback(false)}
                        />
                        <div className="absolute right-0 mt-2 w-48 bg-white border border-slate-150 rounded-xl shadow-xl py-2 z-50 animate-fade-in text-start">
                          <div className="px-3 py-1.5 border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                            {tr3('مشاركة عبر', 'Paylaş', 'Share Via')}
                          </div>
                          
                          {/* WhatsApp Option */}
                          <a
                            href={`https://api.whatsapp.com/send?text=${encodeURIComponent(
                              tr3(
                                `السلام عليكم، أود مشاركة هذا المنتج الرائع معك: *${product.nameAr}* 🌟\nالرابط: `,
                                `Merhaba, bu harika ürünü seninle paylaşmak istedim: *${product.nameTr}* 🌟\nLink: `,
                                `Hello, check out this great product: *${getProductName(product, lang)}* 🌟\nLink: `
                              ) + 
                              `${window.location.origin}/#/product/${product.id}`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setShowShareFallback(false)}
                            className="flex items-center gap-2.5 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 font-bold transition-colors"
                          >
                            <i className="fab fa-whatsapp text-[#25D366] text-sm"></i>
                            <span>واتساب / WhatsApp</span>
                          </a>

                          {/* Facebook Option */}
                          <a
                            href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
                              `${window.location.origin}/#/product/${product.id}`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setShowShareFallback(false)}
                            className="flex items-center gap-2.5 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 font-bold transition-colors"
                          >
                            <i className="fab fa-facebook-f text-[#1877F2] text-xs w-4 text-center"></i>
                            <span>فيسبوك / Facebook</span>
                          </a>

                          {/* Copy Link Option */}
                          <button
                            onClick={() => {
                              handleCopyLink();
                              setTimeout(() => setShowShareFallback(false), 1000);
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 font-bold transition-colors text-start"
                          >
                            <i className={`fas ${copied ? 'fa-check text-emerald-500' : 'fa-link text-slate-500'} text-xs w-4 text-center`}></i>
                            <span className={copied ? 'text-emerald-600' : ''}>
                              {copied 
                                ? tr3('تم النسخ! ✓', 'Kopyalandı! ✓', 'Copied! ✓') 
                                : tr3('نسخ رابط المنتج', 'Linki Kopyala', 'Copy Link')}
                            </span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
            
            {/* Meta Tags: SKU, Rating, monthly order count */}
            <div className="flex items-center gap-2 flex-wrap justify-start pt-0.5">
               <span className="text-[10px] bg-slate-100 text-slate-500 px-2 py-0.5 rounded border border-slate-200 font-mono">
                  #{product.id}
               </span>
               <button 
                 type="button"
                 onClick={() => {
                   const element = document.getElementById('modal-reviews-section');
                   if (element) {
                     element.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                   }
                 }}
                 className="flex items-center gap-1 bg-amber-50/50 hover:bg-amber-100/60 border border-amber-100 px-2.5 py-0.5 rounded text-amber-500 cursor-pointer transition active:scale-95"
               >
                 <div className="flex text-amber-400 text-[10px] gap-0.5">
                   {[1, 2, 3, 4, 5].map((star) => (
                     <i 
                       key={star} 
                       className={ratingData.average >= star ? 'fas fa-star' : ratingData.average >= star - 0.5 ? 'fas fa-star-half-alt' : 'far fa-star'}
                     ></i>
                   ))}
                 </div>
                 <span className="text-[10px] font-bold text-slate-600 font-mono">{ratingData.average.toFixed(1)}</span>
                 <span className="text-[9px] text-slate-400">({ratingData.count})</span>
               </button>
               
               <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200/80 px-2 py-0.5 rounded-md font-bold flex items-center gap-1">
                 <i className="fas fa-fire text-amber-500 text-[10px]"></i>
                 <span>{tr3('تم طلب 300+ قطعة هذا الشهر', 'Bu ay 300+ adet sipariş verildi', '300+ ordered this month')}</span>
               </span>
            </div>
          </div>

          {/* SECTION 1: Interactive Design Choice Module */}
          <div className="bg-slate-50/90 border border-slate-200 rounded-2xl p-3.5 sm:p-4.5 space-y-3.5 shadow-2xs">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 pb-2.5">
              <span className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                <i className="fas fa-palette text-blue-600"></i>
                {tr3('خيارات ملف التصميم والطباعة', 'Tasarım Dosyası ve Baskı Seçeneği', 'Design File & Print Options')}
              </span>
              <span className="text-[10px] font-bold text-slate-600 bg-white px-2 py-0.5 rounded-md border border-slate-200">
                {designOption === 'upload' 
                  ? tr3('طباعة مباشرة (+0 ₺)', 'Doğrudan Baskı (+0 ₺)', 'Direct Print (+0 ₺)') 
                  : tr3(`خدمة تصميم (+${calculatedDesignFee} ₺)`, `Tasarım Hizmeti (+${calculatedDesignFee} ₺)`, `Design Service (+${calculatedDesignFee} ₺)`)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5">
              <button
                type="button"
                onClick={() => setDesignOption('upload')}
                className={`p-3 sm:p-3.5 rounded-xl border text-xs sm:text-sm font-bold transition flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer ${
                  designOption === 'upload'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-md ring-2 ring-blue-300'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <i className="fas fa-file-upload text-sm sm:text-base"></i>
                  <span>{tr3('عندي تصميم جاهز', 'Hazır Tasarımım Var', 'I have ready design')}</span>
                </div>
                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  designOption === 'upload' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                }`}>
                  {tr3('طباعة فقط (+0 ₺)', 'Sadece Baskı (+0 ₺)', 'Print Only (+0 ₺)')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setDesignOption('request_service')}
                className={`p-3 sm:p-3.5 rounded-xl border text-xs sm:text-sm font-bold transition flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer ${
                  designOption === 'request_service'
                    ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-md ring-2 ring-amber-300'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <i className="fas fa-magic text-sm sm:text-base text-amber-900"></i>
                  <span>{tr3('أحتاج خدمة تصميم', 'Tasarım Hizmeti İstiyorum', 'I need design service')}</span>
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  designOption === 'request_service' ? 'bg-amber-950/20 text-slate-950' : 'bg-amber-100 text-amber-900'
                }`}>
                  {tr3(`تصميم احترافي (+${calculatedDesignFee} ₺)`, `Özel Tasarım (+${calculatedDesignFee} ₺)`, `Custom Design (+${calculatedDesignFee} ₺)`)}
                </span>
              </button>
            </div>

            {/* Active Tab Panel */}
            {designOption === 'upload' ? (
              <div className="space-y-2.5 pt-1">
                <div 
                  className="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl p-4 sm:p-5 text-center hover:bg-blue-50/40 transition cursor-pointer group bg-white" 
                  onClick={() => !isUploading && fileInputRef.current?.click()}
                >
                    <input 
                        type="file" 
                        className="hidden" 
                        ref={fileInputRef} 
                        disabled={isUploading}
                        onChange={handleFileChange}
                        accept="image/*,.pdf,.ai,.psd,.cdr,.eps"
                    />
                    {isUploading ? (
                      <div className="flex flex-col items-center justify-center py-2 space-y-2">
                        <i className="fas fa-spinner fa-spin text-2xl text-blue-600"></i>
                        <span className="text-xs font-bold text-slate-600">
                          {tr3('جاري رفع ملف التصميم للتخزين السحابي...', 'Dosya yükleniyor...', 'Uploading design file...')}
                        </span>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <i className={`fas ${fileName ? 'fa-check-circle text-emerald-500' : 'fa-cloud-upload-alt text-slate-400 group-hover:text-blue-500'} text-2xl sm:text-3xl mb-1`}></i>
                        <div className="text-xs sm:text-sm font-bold text-slate-700">
                            {fileName ? fileName : tr3('🎨 ارفع ملف التصميم الخاص بك', '🎨 Tasarım Dosyanızı Yükleyin', '🎨 Upload Your Design File')}
                        </div>
                        <div className="text-[11px] text-slate-400 leading-normal">
                          {fileName 
                            ? tr3('تم اختيار الملف بنجاح ✓ اضغط للتغيير', 'Dosya seçildi ✓ Değiştirmek için tıklayın', 'File selected ✓ Click to change') 
                            : tr3('اضغط لاختيار ملف من جهازك (PDF, AI, PSD, CDR, JPG, PNG)', 'Dosya seçmek için tıklayın (PDF, AI, PSD, CDR, JPG, PNG)', 'Click to select file from your device (PDF, AI, PSD, CDR, JPG, PNG)')}
                        </div>
                      </div>
                    )}
                </div>
                {fileName && (
                  <div className="mt-2">
                    <DpiCheckerBadge file={uploadedFileObj} fileName={fileName} lang={lang} />
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-amber-50/80 border border-amber-200/90 rounded-xl p-3.5 sm:p-4 space-y-3 text-start pt-2">
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-amber-400 text-slate-900 font-extrabold flex items-center justify-center shrink-0 shadow-xs mt-0.5">
                    <i className="fas fa-user-tie text-xs"></i>
                  </div>
                  <div>
                    <h5 className="font-extrabold text-xs sm:text-sm text-slate-900 leading-tight">
                      {tr3('خدمة التصميم الاحترافية ✨', 'Profesyonel Tasarım Hizmeti ✨', 'Professional Design Service ✨')}
                    </h5>
                    <p className="text-[11px] text-slate-700 mt-1 leading-relaxed">
                      {tr3('مرحباً بك! فريقنا الإبداعي جاهز لتحويل فكرتك إلى واقع وتجهيز المقاسات والقوالب الاحترافية.', 'Hoş geldiniz! Yaratıcı ekibimiz fikrinizi gerçeğe dönüştürmeye ve profesyonel baskı kalıplarını hazırlamaya hazır.', 'Welcome! Our creative team is ready to bring your vision to life and prepare professional printing templates.')}
                    </p>
                  </div>
                </div>

                {/* Description input for custom design */}
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-slate-800">
                    {tr3('وصف وتفاصيل التصميم المطلوب:', 'İstenen Tasarımın Açıklaması:', 'Required design description & details:')}
                  </label>
                  <textarea
                    rows={2}
                    value={designRequestNotes}
                    onChange={(e) => setDesignRequestNotes(e.target.value)}
                    placeholder={tr3('مثال: اكتب اسم المحل "مطعم العلاء"، ألوان فضية، شعار همبرغر...', 'Tasarımda yazılacak metinler ve renkler...', 'e.g. business name, brand colors, slogans...')}
                    className="w-full text-xs sm:text-sm p-2.5 bg-white border border-amber-300/80 rounded-xl outline-none focus:ring-2 focus:ring-amber-500 placeholder:text-slate-400"
                  ></textarea>
                </div>

                {/* Shop photo uploader */}
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-slate-800">
                    {tr3('ارفع صوراً للمحل أو نماذج سابقة تعجبك (اختياري):', 'Mağaza Fotoğrafı veya Örnek Görseller (Opsiyonel):', 'Upload storefront photos or reference images (Optional):')}
                  </label>
                  <div 
                    onClick={() => !isUploadingShopPhoto && shopPhotoInputRef.current?.click()}
                    className="bg-white border-2 border-dashed border-amber-300 hover:border-amber-400 rounded-xl p-3 text-center cursor-pointer transition flex items-center justify-center gap-2"
                  >
                    <input 
                      type="file"
                      className="hidden"
                      ref={shopPhotoInputRef}
                      disabled={isUploadingShopPhoto}
                      onChange={handleShopPhotoChange}
                      accept="image/*"
                    />
                    {isUploadingShopPhoto ? (
                      <span className="text-xs font-bold text-amber-700 flex items-center gap-2">
                        <i className="fas fa-spinner fa-spin text-amber-600"></i>
                        {tr3('جاري رفع صورة المحل...', 'Fotoğraf yükleniyor...', 'Uploading photo...')}
                      </span>
                    ) : (
                      <span className="text-xs font-bold text-slate-700 flex items-center gap-2">
                        <i className={`fas ${shopPhotoName ? 'fa-check text-emerald-600' : 'fa-camera text-amber-600'}`}></i>
                        <span>{shopPhotoName ? shopPhotoName : tr3('📷 اضغط لإرفاق صورة الواجهة/المحل', '📷 Mağaza Görseli Yükle', '📷 Upload Storefront / Sample Photo')}</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* SECTION 2: Dimensions / Variants / Calculator */}
          {isCalculatorProduct ? (
            <div className="bg-slate-50/90 border border-slate-200 rounded-2xl p-3.5 sm:p-4.5 space-y-3.5">
              <h4 className="font-bold text-slate-800 text-xs sm:text-sm flex items-center gap-2 border-b border-slate-200/70 pb-2">
                <i className="fas fa-calculator text-blue-600"></i>
                <span>{tr3('حاسبة المواصفات والمقاسات الذكية للتسعير المباشر', 'Doğrudan Fiyatlandırma İçin Akıllı Ölçü Hesaplayıcı', 'Smart Specifications & Pricing Calculator')}</span>
              </h4>
              <SmartCalculator
                lang={lang}
                initialCategory={calculatorCategory}
                hideHeader={true}
                onAddToCart={(result) => {
                  const newItem: CartItem = {
                    id: Date.now().toString(),
                    productId: product.id,
                    productName: `${getProductName(product, lang)} (${result.type === 'Custom' ? tr3('مقاس مخصص', 'Özel Ölçü', 'Custom Size') : tr3('مقاس قياسي', 'Standart Ölçü', 'Standard Size')})`,
                    variantName: `${result.size} cm | ${result.quantity} ${tr3('قطعة', 'Adet', 'Pcs')}`,
                    price: result.price,
                    quantity: 1, // Already scales
                    note: note ? `${result.description} | ${note}` : result.description,
                    image: product.image,
                    width: result.w,
                    height: result.h,
                    fileUrl: fileUrl || undefined,
                    fileName: fileName || undefined
                  };
                  addToCart(newItem);
                  setAddedSuccessfully(true);
                  setTimeout(() => {
                    setAddedSuccessfully(false);
                  }, 4500);
                }}
              />
            </div>
          ) : (
            <div className="space-y-4">
              {/* Custom / Area Inputs (Prioritize size/measurements) */}
              {isAreaProduct && (
                <div className="bg-blue-50/70 border border-blue-200/80 p-3.5 sm:p-4.5 rounded-2xl space-y-3">
                  <div className="flex justify-between items-center border-b border-blue-100 pb-2">
                    <h4 className="font-bold text-xs sm:text-sm flex items-center gap-2 text-blue-950">
                      <i className="fas fa-ruler-combined text-blue-600"></i>
                      <span>{tr3('الأبعاد والقياسات (بالسنتيمتر - cm)', 'Ölçüler ve Boyutlar (cm)', 'Dimensions & Measurements (cm)')}</span>
                    </h4>
                    {width && height && parseFloat(width) > 0 && parseFloat(height) > 0 && (
                      <span className="text-[11px] font-mono font-bold bg-blue-100 text-blue-900 px-2.5 py-0.5 rounded-lg border border-blue-200">
                        {((parseFloat(width) * parseFloat(height)) / 10000).toFixed(2)} م²
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:gap-4">
                    <div className="bg-white p-2.5 sm:p-3 rounded-xl border border-blue-200/80 shadow-2xs">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        {tr3('العرض (W) - سم', 'En (W) - cm', 'Width (W) - cm')}
                      </label>
                      <input 
                        type="number" 
                        value={width} 
                        onChange={(e) => setWidth(e.target.value)}
                        className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500 outline-none text-center font-bold text-sm sm:text-base font-mono"
                        placeholder="0"
                      />
                    </div>
                    <div className="bg-white p-2.5 sm:p-3 rounded-xl border border-blue-200/80 shadow-2xs">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        {tr3('الارتفاع (H) - سم', 'Boy (H) - cm', 'Height (H) - cm')}
                      </label>
                      <input 
                        type="number" 
                        value={height} 
                        onChange={(e) => setHeight(e.target.value)}
                        className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500 outline-none text-center font-bold text-sm sm:text-base font-mono"
                        placeholder="0"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Variant Selector Grid */}
              {product.variants && product.variants.length > 0 && (
                <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-3.5 sm:p-4.5 space-y-2.5">
                  <label className="block text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                    <i className="fas fa-layer-group text-slate-500"></i>
                    <span>{tr3('المواصفات والخيارات المتاحة:', 'Seçenekler:', 'Available Options & Specs:')}</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5">
                    {product.variants.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setSelectedVariant(v)}
                        className={`p-3 rounded-xl border transition-all duration-200 flex items-center justify-between gap-2 text-start cursor-pointer group relative ${
                          selectedVariant?.id === v.id
                            ? 'bg-blue-600 text-white border-blue-600 shadow-md ring-2 ring-blue-200'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50/60 hover:border-blue-300'
                        }`}
                      >
                        <span className="font-bold text-xs sm:text-sm leading-tight">
                          {isAr ? v.nameAr : isEn ? ((v as any).nameEn || v.nameTr) : v.nameTr}
                        </span>
                        {v.price && (
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 font-mono ${
                            selectedVariant?.id === v.id 
                              ? 'bg-white/20 text-white' 
                              : 'bg-slate-100 text-slate-600 group-hover:bg-white group-hover:text-blue-600'
                          }`}>
                            {v.price} TL
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Quantity Input Box */}
              <div className="bg-slate-50 border border-slate-200 p-3.5 sm:p-4 rounded-2xl flex justify-between items-center gap-3">
                <h4 className="font-bold text-slate-800 text-xs sm:text-sm flex items-center gap-2">
                  <i className="fas fa-cubes text-slate-500"></i>
                  <span>{tr3('الكمية المطلوبة', 'Adet', 'Quantity')}</span>
                </h4>
                <div dir="ltr" className="flex items-center gap-2">
                  <button 
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    className="w-9 h-9 sm:w-10 sm:h-10 bg-white border border-slate-200 rounded-xl shadow-2xs hover:bg-slate-100 active:scale-95 font-bold text-slate-700 flex items-center justify-center cursor-pointer transition"
                    type="button"
                  >-</button>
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
                    onBlur={() => {
                      if (!quantity || quantity < 1) {
                        setQuantity(1);
                      }
                    }}
                    className="w-16 sm:w-20 text-center font-bold font-mono text-sm sm:text-base bg-white border border-slate-300 rounded-xl py-1.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none cursor-text select-all"
                  />
                  <button 
                    onClick={() => setQuantity(quantity + 1)}
                    className="w-9 h-9 sm:w-10 sm:h-10 bg-white border border-slate-200 rounded-xl shadow-2xs hover:bg-slate-100 active:scale-95 font-bold text-slate-700 flex items-center justify-center cursor-pointer transition"
                    type="button"
                  >+</button>
                </div>
              </div>

              {/* Total Price Display Card */}
              {totalPrice !== null && (
                <div className="bg-gradient-to-br from-emerald-50 via-emerald-50/90 to-teal-50/70 border border-emerald-200/90 p-4 sm:p-4.5 rounded-2xl space-y-2 animate-fade-in shadow-2xs">
                  <div className="flex justify-between items-center text-xs text-slate-600">
                    <span>{tr3('سعر الطباعة الأساسي:', 'Baskı Tutarı:', 'Base Print Price:')}</span>
                    <span className="font-bold font-mono text-slate-800">
                      {((totalPrice || 0) - activeDesignFee).toLocaleString()} TL
                    </span>
                  </div>
                  {activeDesignFee > 0 && (
                    <div className="flex justify-between items-center text-xs text-amber-900 font-bold bg-amber-100/70 px-2.5 py-1 rounded-lg border border-amber-200">
                      <span className="flex items-center gap-1">
                        <span>🎨</span>
                        <span>{tr3('خدمة التصميم الاحترافي:', 'Tasarım Hizmet Bedeli:', 'Design Service Fee:')}</span>
                      </span>
                      <span className="font-mono">+{activeDesignFee.toLocaleString()} TL</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center pt-2 border-t border-emerald-200/80">
                    <span className="text-emerald-950 font-extrabold text-xs sm:text-sm">
                      {tr3('السعر الإجمالي النهائي:', 'Toplam Tutar:', 'Total Final Price:')}
                    </span>
                    <span className="text-lg sm:text-xl font-black text-emerald-700 font-mono">
                      {(totalPrice || 0).toLocaleString()} TL
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SECTION 3: Additional Notes */}
          <div className="space-y-1.5">
            <label className="block text-xs sm:text-sm font-bold text-slate-700 flex items-center gap-1.5">
              <i className="far fa-edit text-slate-400"></i>
              <span>{tr3('ملاحظات إضافية على الطلب (اختياري)', 'Ek Notlar (Opsiyonel)', 'Additional Order Notes (Optional)')}</span>
            </label>
            <textarea 
              rows={2} 
              value={note} 
              onChange={(e) => setNote(e.target.value)}
              className="w-full p-3 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-xs sm:text-sm bg-white placeholder:text-slate-400"
              placeholder={tr3('اكتب أي تفاصيل أخرى أو تعليمات خاصة هنا...', 'Detayları buraya yazın...', 'Write any additional instructions or special notes here...')}
            ></textarea>
          </div>

          {/* SECTION 4: Product Description & Details (When in full modal mode) */}
          {!quickOnly && (
            <div className="border-t border-slate-100 pt-4 space-y-2 text-start">
              <h4 className="font-bold text-slate-800 text-xs sm:text-sm flex items-center gap-1.5">
                <i className="fas fa-info-circle text-blue-600"></i>
                <span>{tr3('تفاصيل المنتج ووصفه:', 'Ürün Açıklaması & Detayları:', 'Product Description & Details:')}</span>
              </h4>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line bg-slate-50 p-3.5 sm:p-4 rounded-2xl border border-slate-100">
                 {currentDescription}
              </p>
            </div>
          )}

          {/* SECTION 5: Customer Reviews & Ratings */}
          {!quickOnly && (
            <div className="bg-gradient-to-br from-amber-50/70 to-amber-100/30 border border-amber-200/60 rounded-2xl p-4 sm:p-4.5 mt-4 space-y-4 text-start animate-fade-in shadow-2xs">
              {/* Top row: Overall Stats */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-amber-200/40 pb-3">
                <div className="flex flex-col">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    {tr3('متوسط تقييم المنتج', 'Ürün Ortalama Puanı', 'Average Product Rating')}
                  </span>
                  <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                    <span className="text-2xl font-black text-slate-800 font-mono">
                      {ratingData.average.toFixed(1)}
                    </span>
                    <span className="text-xs font-bold text-slate-500">
                      / 5.0
                    </span>
                    <span className="text-xs text-slate-400 font-medium ml-1">
                      ({ratingData.count} {tr3('تقييم تاريخي', 'Geçmiş Değerlendirme', 'reviews')})
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 leading-normal mt-1 max-w-sm">
                    {tr3("⭐ هذا التقييم يعتمد على الطلبات التاريخية المنفذة في السوق التركي والآراء المضافة حديثاً.", "⭐ Bu değerlendirme, Türkiye pazarında tamamlanan sipariş geçmişine ve yeni eklenen müşteri yorumlarına dayanmaktadır.", "⭐ This rating is based on completed customer orders and verified reviews in Turkey.")}
                  </p>
                </div>
                
                {/* Star visuals for the average */}
                <div className="flex text-amber-400 text-sm gap-0.5 bg-white/80 px-2.5 py-1 rounded-full shadow-sm border border-amber-100 self-start sm:self-center">
                  {[1, 2, 3, 4, 5].map((star) => {
                    const diff = ratingData.average - star + 1;
                    let starClass = 'far fa-star text-slate-200';
                    if (diff >= 0.8) {
                      starClass = 'fas fa-star text-amber-400';
                    } else if (diff >= 0.3) {
                      starClass = 'fas fa-star-half-alt text-amber-400';
                    }
                    return <i key={star} className={starClass}></i>;
                  })}
                </div>
              </div>

              {/* Review Submission Form / Success message */}
              <div className="bg-white/90 rounded-xl p-3.5 border border-amber-200/40 shadow-xs">
                {reviewSubmitted ? (
                  <div className="text-center py-2 animate-fade-in">
                    <i className="fas fa-check-circle text-emerald-500 text-2xl mb-1.5"></i>
                    <h4 className="text-xs font-bold text-slate-800">
                      {tr3('تمت إضافة تقييمك بنجاح!', 'Değerlendirmeniz başarıyla eklendi!', 'Review added successfully!')}
                    </h4>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      {tr3('شكراً لمشاركتك رأيك القيمة معنا.', 'Değerli görüşlerinizi paylaştığınız için teşekkür ederiz.', 'Thank you for sharing your feedback with us.')}
                    </p>
                    <button
                      type="button"
                      onClick={() => setReviewSubmitted(false)}
                      className="mt-2 text-[10px] text-blue-600 font-bold hover:underline"
                    >
                      {tr3('كتابة تقييم آخر', 'Yeni bir değerlendirme yaz', 'Write another review')}
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleReviewSubmit} className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <span className="text-xs font-bold text-slate-700">
                        {tr3('أضف تقييمك الشخصي ورأيك', 'Kişisel Değerlendirmenizi Yazın', 'Add your review & rating')}
                      </span>
                      
                      {/* Star selection */}
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            onClick={() => handleRate(star)}
                            onMouseEnter={() => setHoveredStar(star)}
                            onMouseLeave={() => setHoveredStar(0)}
                            className="transition transform hover:scale-125 active:scale-95 duration-100 focus:outline-none cursor-pointer"
                            title={`${star} Stars`}
                          >
                            <i 
                              className={`${
                                (hoveredStar ? star <= hoveredStar : star <= selectedRating) 
                                  ? 'fas fa-star text-amber-400' 
                                  : 'far fa-star text-slate-300'
                              } text-base`}
                            ></i>
                          </button>
                        ))}
                        <span className="text-xs font-bold text-amber-600 ml-1 font-mono">
                          {selectedRating}.0
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        required
                        value={reviewName}
                        onChange={(e) => setReviewName(e.target.value)}
                        placeholder={tr3('اسمك الكريم', 'Adınız', 'Your Name')}
                        className="w-full text-xs p-2.5 border border-slate-200 rounded-lg focus:ring-1 focus:ring-amber-400 outline-none bg-white"
                      />
                      <button
                        type="submit"
                        disabled={!reviewName.trim() || !reviewComment.trim()}
                        className="w-full bg-slate-900 text-white text-xs font-bold py-2.5 px-3 rounded-lg hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition duration-150 cursor-pointer"
                      >
                        {tr3('نشر التقييم', 'Değerlendirmeyi Yayınla', 'Submit Review')}
                      </button>
                    </div>

                    <textarea
                      required
                      rows={2}
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder={tr3('اكتب رأيك عن جودة المنتج والخدمة هنا...', 'Ürün kalitesi ve hizmet hakkındaki görüşlerinizi buraya yazın...', 'Write your review about product quality and service...')}
                      className="w-full text-xs p-2.5 border border-slate-200 rounded-lg focus:ring-1 focus:ring-amber-400 outline-none bg-white resize-none"
                    ></textarea>
                  </form>
                )}
              </div>

              {/* List of customer reviews */}
              <div className="mt-1" id="modal-reviews-section">
                <h4 className="text-xs font-bold text-slate-700 mb-2 flex items-center gap-1.5">
                  <i className="fas fa-comments text-amber-500"></i>
                  <span>{tr3('تعليقات وآراء الزبائن', 'Müşteri Yorumları', 'Customer Reviews')}</span>
                </h4>
                
                <div className="space-y-2 max-h-[160px] overflow-y-auto pr-1 custom-scrollbar">
                  {!ratingData?.reviews || ratingData.reviews.length === 0 ? (
                    <p className="text-[11px] text-slate-400 text-center py-2">
                      {tr3('لا توجد تعليقات بعد لهذا المنتج.', 'Bu ürün için henüz yorum yapılmamış.', 'No reviews yet for this product.')}
                    </p>
                  ) : (
                    ratingData.reviews.map((rev) => {
                      const initials = (rev.name || '').substring(0, 1).toUpperCase() || '?';
                      return (
                        <div key={rev.id} className="bg-white hover:bg-slate-50/90 transition duration-150 border border-slate-150 p-2.5 rounded-xl shadow-2xs flex gap-2.5 items-start">
                          {/* Avatar */}
                          <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center font-bold text-xs shrink-0 select-none border border-slate-200">
                            {initials}
                          </div>
                          
                          {/* Content */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1 mb-0.5">
                              <span className="text-[11px] font-bold text-slate-800 truncate">
                                {rev.name}
                              </span>
                              <span className="text-[9px] text-slate-400 font-mono shrink-0">
                                {rev.date}
                              </span>
                            </div>
                            
                            {/* Stars */}
                            <div className="flex text-amber-400 text-[9px] gap-0.5 mb-1">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <i 
                                  key={star} 
                                  className={`${star <= rev.rating ? 'fas fa-star' : 'far fa-star text-slate-200'}`}
                                ></i>
                              ))}
                            </div>
                            
                            <p className="text-[10.5px] text-slate-600 leading-normal whitespace-pre-line">
                              {rev.comment}
                            </p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions with Responsive & Spacious Mobile/Desktop Layout */}
        {!isCalculatorProduct && (
          <div className="p-3 sm:p-4 border-t border-slate-200 bg-white/95 backdrop-blur-md flex flex-col gap-2.5 shrink-0 z-20 w-full shadow-lg">
            {/* Action Row */}
            <div className="flex items-center gap-2 sm:gap-3 w-full">
              {/* Favorite Heart Button */}
              {toggleFavorite && (
                <button
                  type="button"
                  onClick={() => toggleFavorite(product.id)}
                  className="h-11 sm:h-12 w-11 sm:w-12 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-400 hover:text-rose-500 flex items-center justify-center transition active:scale-95 shrink-0 shadow-xs cursor-pointer"
                  title={tr3('إضافة للمفضلة', 'Favorilere Ekle', 'Add to Favorites')}
                >
                  <i className={`${favorites?.some(f => String(f) === String(product.id)) ? 'fas text-rose-500 scale-110' : 'far text-slate-400'} fa-heart text-base sm:text-lg transition-transform`}></i>
                </button>
              )}

              {/* Add to Cart (Primary Call-to-Action) */}
              <button 
                onClick={handleAddToCart}
                className="flex-1 h-11 sm:h-12 rounded-xl font-extrabold flex items-center justify-center gap-2 shadow-md hover:shadow-lg transition bg-orange-500 hover:bg-orange-600 text-white text-xs sm:text-sm active:scale-95 cursor-pointer"
              >
                <i className="fas fa-shopping-cart text-xs sm:text-sm"></i>
                <span>{tr3('إضافة للسلة وإتمام الطلب', 'Sepete Ekle', 'Add to Cart')}</span>
                {totalPrice !== null && (
                  <span className="font-mono bg-black/15 px-2 py-0.5 rounded-lg text-xs font-bold mr-1">
                    {totalPrice.toLocaleString()} ₺
                  </span>
                )}
              </button>
            </div>
          </div>
        )}
      </motion.div>

      {/* High-Resolution Zoom Lightbox Modal */}
      {isZoomed && (
        <div 
          className="fixed inset-0 bg-black/90 backdrop-blur-md z-[20000] flex items-center justify-center p-4 cursor-zoom-out select-none animate-fade-in"
          onClick={() => setIsZoomed(false)}
        >
          <button 
            type="button"
            onClick={() => setIsZoomed(false)}
            className="absolute top-4 right-4 text-white hover:text-red-400 text-3xl font-extrabold w-12 h-12 flex items-center justify-center rounded-full bg-black/50 backdrop-blur-md border border-white/10 hover:bg-black/80 transition z-[20200]"
            title={tr3('إغلاق', 'Kapat', 'Close')}
          >
            &times;
          </button>
          
          <div className="relative max-w-full max-h-full flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
            <img 
              src={imagesList[activeImageIndex]} 
              alt={`${getProductName(product, lang)} - ${tr3('عرض مكبر', 'büyütülmüş', 'zoomed')}`}
              onError={handleImageError}
              referrerPolicy="no-referrer"
              className="max-w-[95vw] max-h-[85vh] rounded-2xl object-contain shadow-2xl transition-all duration-300 ring-4 ring-white/10" loading="lazy" decoding="async" />
            
            {/* Gallery Info over zoomed image */}
            <div className="absolute -bottom-10 left-1/2 -translate-x-1/2 bg-black/60 backdrop-blur-md px-4 py-1.5 rounded-full text-xs text-white/90 border border-white/10 font-sans tracking-wide">
              {activeImageIndex + 1} / {imagesList.length}
            </div>
            
            {/* Zoomed Carousel Controls */}
            {imagesList.length > 1 && (
              <>
                <button 
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveImageIndex(prev => (prev === 0 ? imagesList.length - 1 : prev - 1));
                  }}
                  className="absolute -left-6 sm:left-4 top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-black/50 backdrop-blur-md text-white border border-white/15 hover:bg-black/80 flex items-center justify-center transition shadow-lg"
                >
                  <i className={`fas ${lang === 'ar' ? 'fa-chevron-right' : 'fa-chevron-left'} text-sm`}></i>
                </button>
                <button 
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveImageIndex(prev => (prev === imagesList.length - 1 ? 0 : prev + 1));
                  }}
                  className="absolute -right-6 sm:right-4 top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-black/50 backdrop-blur-md text-white border border-white/15 hover:bg-black/80 flex items-center justify-center transition shadow-lg"
                >
                  <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-sm`}></i>
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </motion.div>
  );
};

export default React.memo(ProductDetailModal);
