
import React, { useState, useEffect, useRef } from 'react';
import { Lang, Product, Variant, CartItem, SmartCalcResult, User } from '../types';
import SmartCalculator from './SmartCalculator';
import { LogoVisualizer } from './LogoVisualizer';
import { getProductRatingData, addProductReview } from '../ratings';
import { saveUserToFirestore, submitManagerQuestion } from '../firebaseService';
import { PRODUCTS_DB } from '../constants';
import { trackUserBehavior } from '../recommendationEngine';
import ComplementaryProductsWidget from './ComplementaryProductsWidget';
import DpiCheckerBadge from './DpiCheckerBadge';
import { motion } from 'motion/react';
import SEOHelmet from './SEOHelmet';
import { getOptimizedImageUrl, uploadToCloudinary } from '../utils/cloudinary';
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  ALLOWED_ATTACHMENT_IMAGE_ACCEPT,
  validateClientAttachmentFile,
} from '../utils/uploadAndCheckoutValidation';
import { t, getProductName, getProductDesc, getCategoryName } from '../src/utils/translations';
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
  getCompactVariantCardLabel,
  hasDistinctVariantSizes,
  localizeUnitNoteString,
  getLocalizedProductDescriptions,
  resolveQuantityStepperDisplay
} from '../utils/productSpecs';
import { calculateBusinessDeliveryDate, PROFESSIONAL_DESIGN_FEE } from '../utils/commercialLogic';
import { getProductDefaultImage, isPlaceholderImage, resolveVariantBrandedPhoto } from '../utils/productImageHelper';
import ShippingDeliveryEstimateBox from './ShippingDeliveryEstimateBox';
import { ProductPromoBadgesStack } from './ProductPromoBadge';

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
  const [selectedClothingSize, setSelectedClothingSize] = useState<string>('L');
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
      `شاهد هذا المنتج الرائع من علاء ريكلام: *${getProductName(product, 'ar')}* 🌟`,
      `Alaa Reklam'daki bu harika ürüne göz atın: *${getProductName(product, 'tr')}* 🌟`,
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
  
  // Dynamic images list for carousel — authentic product photos + per-variant branded photos
  const imagesList = React.useMemo(() => {
    const defaultImg = getProductDefaultImage(product);
    const authenticImages: string[] = [];
    if (product.image && !isPlaceholderImage(product.image)) {
      authenticImages.push(product.image);
    } else if (defaultImg && !isPlaceholderImage(defaultImg)) {
      authenticImages.push(defaultImg);
    }
    if (Array.isArray(product.images)) {
      for (const img of product.images) {
        if (img && !isPlaceholderImage(img) && !authenticImages.includes(img)) {
          authenticImages.push(img);
        }
      }
    }
    if (Array.isArray(product.variants)) {
      for (const v of product.variants) {
        const vp = resolveVariantBrandedPhoto(product, v);
        if (vp && !isPlaceholderImage(vp) && !authenticImages.includes(vp)) {
          authenticImages.push(vp);
        }
      }
    }
    return authenticImages.length > 0 ? authenticImages : [defaultImg];
  }, [product]);

  useEffect(() => {
    const vp = resolveVariantBrandedPhoto(product, selectedVariant);
    if (!vp) return;
    const idx = imagesList.indexOf(vp);
    if (idx >= 0) {
      setActiveImageIndex(idx);
    }
  }, [product, selectedVariant, imagesList]);

  const draftKey = `alaa_quote_draft_${product?.id || 'general'}`;

  // Dimensions
  const [width, setWidth] = useState(prefilledWidth || (product.pricingMode === 'area' ? "100" : ""));
  const [height, setHeight] = useState(prefilledHeight || (product.pricingMode === 'area' ? "100" : ""));
  
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState(() => {
    if (prefilledWidth) return tr3("تمت القياسات عبر الكاميرا (تقديرية) - ستتم المراجعة النهائية قبل التصنيع", "Ölçümler kamera ile yapılmıştır", "Measurements taken via camera");
    if (typeof window === 'undefined') return '';
    try {
      const saved = localStorage.getItem(draftKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.note) return parsed.note;
      }
    } catch (_) {}
    return '';
  });
  
  // Design options state
  const [designOption, setDesignOption] = useState<'upload' | 'request_service'>('upload');
  const [designRequestNotes, setDesignRequestNotes] = useState(() => {
    if (typeof window === 'undefined') return '';
    try {
      const saved = localStorage.getItem(draftKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.designRequestNotes) return parsed.designRequestNotes;
      }
    } catch (_) {}
    return '';
  });

  const [managerQuestionText, setManagerQuestionText] = useState(() => {
    if (typeof window === 'undefined') return '';
    try {
      const saved = localStorage.getItem(draftKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.managerQuestionText) return parsed.managerQuestionText;
      }
    } catch (_) {}
    return '';
  });

  const [isDraftSaved, setIsDraftSaved] = useState(false);

  // Auto-save draft to localStorage
  useEffect(() => {
    if (typeof window === 'undefined' || !product?.id) return;
    try {
      const payload = { note, designRequestNotes, managerQuestionText, updatedAt: Date.now() };
      localStorage.setItem(draftKey, JSON.stringify(payload));
      if (note || designRequestNotes || managerQuestionText) {
        setIsDraftSaved(true);
        const t = setTimeout(() => setIsDraftSaved(false), 2500);
        return () => clearTimeout(t);
      }
    } catch (_) {}
  }, [note, designRequestNotes, managerQuestionText, draftKey, product?.id]);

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

  const [ratingData, setRatingData] = useState(() => getProductRatingData(product.id, lang, product));
  const [hoveredStar, setHoveredStar] = useState<number>(0);
  const [reviewName, setReviewName] = useState("");
  const [reviewComment, setReviewComment] = useState("");
  const [selectedRating, setSelectedRating] = useState<number>(5);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);

  // Sync state if product changes
  useEffect(() => {
    setRatingData(getProductRatingData(product.id, lang, product));
    setReviewSubmitted(false);
    setReviewName("");
    setReviewComment("");
    setSelectedRating(5);
  }, [product, lang]);

  useEffect(() => {
    const refreshRatings = () => setRatingData(getProductRatingData(product.id, lang, product));
    window.addEventListener('rating-updated', refreshRatings);
    return () => window.removeEventListener('rating-updated', refreshRatings);
  }, [product, lang]);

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
    addProductReview(product.id, reviewName, selectedRating, reviewComment, lang);
    setRatingData(getProductRatingData(product.id, lang, product));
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

  // Tabs state for Technical Specs, File Instructions, Production & Shipping
  const [modalActiveTab, setModalActiveTab] = useState<'specs' | 'instructions' | 'shipping'>('specs');
  const [isDesignSectionOpen, setIsDesignSectionOpen] = useState(false);
  const [isAskManagerOpen, setIsAskManagerOpen] = useState(false);
  const [managerQuestionSent, setManagerQuestionSent] = useState(false);
  const [isSendingManagerQuestion, setIsSendingManagerQuestion] = useState(false);

  const activeUnitNote = selectedVariant?.unitNote || selectedVariant?.nameAr || selectedVariant?.nameTr || product.unitNote || product.note || '';
  const qtyRule = getProductQuantityRule(activeUnitNote, product.unitNote || product.note || '');
  const devDirectives = React.useMemo(() => parseProductDevNotesDirectives(product), [product]);
  const isAreaProduct = isMeterBasedProduct(product, selectedVariant) || devDirectives.enableAreaCalculator;
  const isDigital = isDigitalProduct(product);
  const displayMaterial = isDigital ? '' : getProductMaterial(product, selectedVariant, lang);
  const displayEbat = isDigital ? '' : getProductEbat(product, selectedVariant, lang);
  const displayProductionDuration = getProductProductionDuration(product, selectedVariant, lang);
  const technicalSpecifications = getProductSpecificationsList(product, selectedVariant, lang);
  const fileInstructions = getProductFileInstructions(product, selectedVariant, lang);
  const shippingInfo = isDigital ? null : getProductShippingInfo(product, selectedVariant, lang);

  const isWearableApparelProduct = devDirectives.enableSizes;
  const [selectedDevColor, setSelectedDevColor] = useState<string>(() => devDirectives.colorOptions[0]?.code || 'أبيض');
  const [customEngravingText, setCustomEngravingText] = useState<string>('');

  useEffect(() => {
    if (quantity < 1) {
      setQuantity(1);
    }
  }, [product.id, selectedVariant?.id]);
  
  // All catalog products use standard variant & quantity selection so customers can always increment quantity
  const isCalculatorProduct = false;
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

  const calculatedDesignFee = product.designFee || selectedVariant?.designFee || PROFESSIONAL_DESIGN_FEE;
  const activeDesignFee = designOption === 'request_service' ? calculatedDesignFee : 0;
  const estDelivery = calculateBusinessDeliveryDate(displayProductionDuration);

  // Calculate Total Price (Non-calculator standard products)
  useEffect(() => {
    if (activePrice) {
      const effectiveQty = Math.max(1, quantity || 1);
      if (isAreaProduct) {
        let w = parseFloat(width);
        let h = parseFloat(height);

        if (!isNaN(w) && !isNaN(h) && w > 0 && h > 0) {
          // Area in m2: (cm * cm) / 10000 with minimum 1 m2 standard billing rule
          const rawArea = (w * h) / 10000;
          const area = Math.max(1, rawArea);
          const base = Math.ceil(area * activePrice * effectiveQty);
          setTotalPrice(base + activeDesignFee); 
        } else {
          // Fallback to 1 m2 default
          const base = Math.ceil(1 * activePrice * effectiveQty);
          setTotalPrice(base + activeDesignFee);
        }
      } else {
        const base = Math.round(activePrice * effectiveQty);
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
      const validation = validateClientAttachmentFile(file);
      if (!validation.valid) {
        setFileName('');
        setFileUrl('');
        setUploadedFileObj(null);
        showModalAlert(`⚠️ ${tr3(validation.errorAr || '', validation.errorTr || '', validation.errorEn || '')}`, "error");
        return;
      }
      setIsUploading(true);
      try {
        const fileExtension = file.name.split('.').pop() || '';
        const uuid = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
          const r = Math.random() * 16 | 0;
          const v = c === 'x' ? r : (r & 0x3 | 0x8);
          return v.toString(16);
        });
        const uniqueFileName = `${uuid}.${fileExtension}`;

        const url = await uploadToCloudinary(file, { folder: 'design_requests', filename: uniqueFileName });
        if (!url) {
          throw new Error('empty_upload_url');
        }
        setFileName(file.name);
        setUploadedFileObj(file);
        setFileUrl(url);
      } catch (err) {
        console.error("Storage upload failed:", err);
        setFileName('');
        setFileUrl('');
        setUploadedFileObj(null);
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
      const validation = validateClientAttachmentFile(file, { imagesOnly: true });
      if (!validation.valid) {
        setShopPhotoName('');
        setShopPhotoUrl('');
        showModalAlert(`⚠️ ${tr3(validation.errorAr || '', validation.errorTr || '', validation.errorEn || '')}`, "error");
        return;
      }
      setIsUploadingShopPhoto(true);
      try {
        const fileExtension = file.name.split('.').pop() || 'jpg';
        const uuid = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
          const r = Math.random() * 16 | 0;
          const v = c === 'x' ? r : (r & 0x3 | 0x8);
          return v.toString(16);
        });
        const uniqueFileName = `shop_photo_${uuid}.${fileExtension}`;

        const url = await uploadToCloudinary(file, { folder: 'order_files', filename: uniqueFileName });
        if (!url) {
          throw new Error('empty_shop_photo_url');
        }
        setShopPhotoName(file.name);
        setShopPhotoUrl(url);
      } catch (err) {
        console.error("Shop photo upload failed:", err);
        setShopPhotoName('');
        setShopPhotoUrl('');
        showModalAlert(tr3("⚠️ فشل رفع صورة المحل. يرجى المحاولة ثانية.", "⚠️ Mağaza fotoğrafı yüklenemedi.", "⚠️ Shop photo upload failed. Please try again."), "error");
      } finally {
        setIsUploadingShopPhoto(false);
      }
    }
  };

  const handleAddToCart = (): boolean => {
    // Validation
    if (isAreaProduct && (!width || !height)) {
        showModalAlert(tr3("يرجى إدخال الطول والعرض", "Lütfen en ve boy giriniz", "Please enter width and height"), "error");
        return false;
    }

    if (isUploading || isUploadingShopPhoto) {
        showModalAlert(tr3("يرجى الانتظار حتى اكتمال رفع الملفات ⏳", "Lütfen dosyaların yüklenmesini bekleyin ⏳", "Please wait for files to upload ⏳"), "error");
        return false;
    }

    const safeQty = Math.max(1, quantity || 1);
    const baseCalculatedPrice = isAreaProduct 
      ? Math.ceil((parseFloat(width || "0") * parseFloat(height || "0") / 10000) * activePrice * safeQty)
      : activePrice * safeQty;

    const effectiveUnitPrice = safeQty > 0
      ? (totalPrice || 0) / safeQty
      : (totalPrice || 0);

    const totalPackPieces = safeQty * qtyRule.step;
    const packNote = qtyRule.isFixedPack
      ? (lang === 'ar' ? `📦 باقة (${totalPackPieces} قطعة)` : `📦 Paket (${totalPackPieces} Adet)`)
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
    const finalNote = [clothingSizeLabel, devColorLabel, customTextLabel, packNote, note].filter(Boolean).join(' | ');

    const baseVariantLabel = selectedVariant ? getCleanVariantDisplayLabel(selectedVariant, product, lang) : '';
    const apparelSizeSuffix = isWearableApparelProduct
      ? (selectedClothingSize === 'MIX'
          ? (isAr ? 'مقاسات مشكلة' : 'Karışık Beden')
          : `${isAr ? 'مقاس' : 'Beden'}: ${selectedClothingSize}`)
      : '';
    const colorSuffix = devDirectives.enableColors && selectedDevColor
      ? `${isAr ? 'لون' : 'Renk'}: ${selectedDevColor}`
      : '';
    const finalVariantName = [baseVariantLabel, apparelSizeSuffix, colorSuffix].filter(Boolean).join(' — ') || undefined;

    const newItem: CartItem = {
        id: Date.now().toString(),
        productId: product?.id || "",
        productName: getProductName(product, lang) || "Product",
        variantName: finalVariantName,
        variantId: selectedVariant?.id,
        price: effectiveUnitPrice,
        unitPrice: effectiveUnitPrice,
        basePrice: baseCalculatedPrice,
        designFee: designOption === 'request_service' ? calculatedDesignFee : 0,
        quantity: quantity,
        note: finalNote,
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
    try {
      localStorage.removeItem(draftKey);
    } catch (_) {}
    setTimeout(() => {
        setAddedSuccessfully(false);
    }, 4500);
    return true;
  };

  const handleBuyNow = () => {
    const success = handleAddToCart();
    if (success) {
      onClose();
      if (setPage) setPage('checkout');
    }
  };

  const handleImageError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    e.currentTarget.src = getProductDefaultImage(product);
    e.currentTarget.onerror = null;
  };

  const currentDescription = getLocalizedProductDescriptions(product, selectedVariant, lang).shortDesc;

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
        title={lang === 'ar' ? `${getProductName(product, lang)} - تفاصيل المنتج` : lang === 'en' ? `${getProductName(product, lang)} - Product Details` : `${getProductName(product, lang)} - Ürün Detayı`}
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
        <div className="bg-white text-slate-900 px-4 sm:px-6 py-3.5 sm:py-4 flex justify-between items-center shrink-0 border-b border-slate-200/90 shadow-2xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 border border-orange-200 flex items-center justify-center shrink-0">
              <i className={`fas ${quickOnly ? 'fa-sliders-h text-orange-600' : 'fa-info-circle text-orange-600'} text-sm`}></i>
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-base sm:text-lg leading-snug truncate text-slate-900">
                {quickOnly 
                  ? tr3('اختصارات التخصيص والطلب السريع', 'Hızlı Özelleştirme Kısayolu', 'Quick Customization') : getProductName(product, lang)}
              </h3>
              {!quickOnly && (
                <span className="text-[11px] text-slate-500 font-medium block truncate">
                  {tr3('حدد المواصفات والمقاسات وأضف للمشتريات', 'Ölçü ve seçenekleri belirleyin', 'Select options, sizes and add to cart')}
                </span>
              )}
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="text-slate-400 hover:text-slate-800 hover:bg-slate-100 w-8 h-8 flex items-center justify-center rounded-full transition cursor-pointer shrink-0 ms-2"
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
            <div className="relative w-full aspect-square p-0 rounded-2xl overflow-hidden border border-slate-100 bg-slate-100 shadow-md group select-none">
              {/* Slide Image */}
              <img 
                src={getOptimizedImageUrl(imagesList[activeImageIndex], { width: 1000, quality: 'auto' })} 
                alt={`${getProductName(product, lang)} - ${activeImageIndex + 1}`} 
                onError={handleImageError}
                referrerPolicy="no-referrer"
                loading="eager"
                decoding="async"
                width={1000}
                height={1000}
                className="w-full h-full object-cover object-center block cursor-zoom-in transition-transform duration-300 hover:scale-105" 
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

              {/* Synced Promotional Badges (Top Start — Same Source as Cards & ProductPage) */}
              <div className="absolute top-3 start-3 z-10 max-w-[calc(100%-4rem)] pointer-events-none">
                <ProductPromoBadgesStack product={product} lang={lang} size="lg" maxBadges={4} />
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
          <div className="space-y-2">
            <div className="flex justify-between items-start gap-3">
              <div className="text-start flex-1 min-w-0">
                <h2 className="text-lg sm:text-xl font-bold text-gray-900 leading-snug">
                  {getProductName(product, lang)}
                </h2>
                {selectedVariant && (
                  <div className="flex items-center gap-1.5 mt-1.5">
                    <span className="text-[11px] font-bold text-orange-700 bg-orange-50 px-2.5 py-0.5 rounded-md border border-orange-200 inline-flex items-center gap-1.5">
                      <i className="fas fa-layer-group text-[10px]"></i>
                      <span>{tr3('الخيار المحدد:', 'Seçili Seçenek:', 'Selected Option:')} {getCleanVariantDisplayLabel(selectedVariant, product, lang)}</span>
                    </span>
                  </div>
                )}
                {currentDescription && (
                  <p className="text-xs text-slate-600 leading-relaxed mt-2 whitespace-pre-line bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                    {currentDescription}
                  </p>
                )}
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
                      className="flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-orange-50 text-slate-700 hover:text-orange-600 text-xs font-bold py-1.5 px-3 rounded-lg shadow-xs hover:shadow transition-all duration-300 cursor-pointer"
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
                          
                          {/* Telegram Option */}
                          <a
                            href={`https://t.me/share/url?url=${encodeURIComponent(
                              `${window.location.origin}/#/product/${product.id}`
                            )}&text=${encodeURIComponent(
                              tr3(
                                `السلام عليكم، أود مشاركة هذا المنتج الرائع معك: ${getProductName(product, 'ar')}`,
                                `Merhaba, bu harika ürünü seninle paylaşmak istedim: ${getProductName(product, 'tr')}`,
                                `Hello, check out this product: ${getProductName(product, lang)}`
                              )
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setShowShareFallback(false)}
                            className="flex items-center gap-2.5 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 font-bold transition-colors"
                          >
                            <i className="fab fa-telegram text-[#0088cc] text-sm"></i>
                            <span>{tr3('تيليجرام', 'Telegram', 'Telegram')}</span>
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
                            <span>{tr3('فيسبوك', 'Facebook', 'Facebook')}</span>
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
                                ? tr3('تم النسخ', 'Kopyalandı', 'Copied') 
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
            
            {/* Meta Tags: Rating and Ask Question at the end */}
            <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
               <div className="flex items-center gap-2 flex-wrap">
                 <button 
                   type="button"
                   onClick={() => {
                     setModalActiveTab('specs');
                     const element = document.getElementById('modal-reviews-section');
                     if (element) {
                       element.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                     }
                   }}
                   className="flex items-center gap-1 bg-amber-50/50 hover:bg-amber-100/60 border border-amber-100 px-2.5 py-0.5 rounded text-amber-500 cursor-pointer transition active:scale-95"
                 >
                   {ratingData.count > 0 ? (
                     <>
                       <div className="flex text-amber-400 text-[10px] gap-0.5">
                         {[1, 2, 3, 4, 5].map((star) => (
                           <i 
                             key={star} 
                             className={ratingData.average >= star ? 'fas fa-star' : ratingData.average >= star - 0.5 ? 'fas fa-star-half-alt' : 'far fa-star'}
                           ></i>
                         ))}
                       </div>
                       <span className="text-[10px] font-bold text-slate-600 font-mono">{ratingData.average.toFixed(1)}</span>
                       <span className="text-[11px] text-slate-400">({ratingData.count})</span>
                     </>
                   ) : (
                     <span className="text-[10px] font-bold text-slate-600 flex items-center gap-1">
                       <i className="far fa-star text-amber-400 text-[10px]"></i>
                       <span>{tr3('أضف تقييم', 'Yorum Yap', 'Add review')}</span>
                     </span>
                   )}
                 </button>
               </div>

               {/* Ask Manager Question at the end of the line */}
               <button
                 type="button"
                 onClick={() => {
                   setManagerQuestionSent(false);
                   setIsAskManagerOpen(true);
                 }}
                 className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 hover:text-orange-600 font-bold bg-slate-50 hover:bg-orange-50 px-2.5 py-1 rounded-lg border border-slate-200 transition cursor-pointer"
               >
                 <i className="fas fa-comments text-orange-500 text-xs"></i>
                 <span>{tr3('طرح سؤال للمسؤول', 'Yöneticiye Soru Sor', 'Ask Manager')}</span>
               </button>
            </div>

            {/* 🌟 Smart UI Badges (Adaptable Specs Grid - Conditional for Digital Services) */}
            {isDigital ? (
              <div className="grid grid-cols-2 gap-2 pt-2">
                <div className="bg-slate-50/90 border border-slate-200/80 rounded-xl p-2 flex items-center gap-2 shadow-2xs">
                  <div className="w-7 h-7 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center text-xs shrink-0 border border-orange-100">
                    <i className="fas fa-laptop-code"></i>
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] text-slate-400 block font-bold leading-none">{tr3('نوع الخدمة', 'Hizmet Türü', 'Service Type')}</span>
                    <span className="text-xs font-black text-slate-800 truncate block mt-0.5">{tr3('حلول برمجية ورقمية', 'Yazılım ve Dijital Çözüm', 'Digital Solution')}</span>
                  </div>
                </div>

                {displayProductionDuration && (
                  <div className="bg-emerald-50/90 border border-emerald-200/80 rounded-xl p-2 flex items-center gap-2 shadow-2xs">
                    <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center text-xs shrink-0 border border-emerald-200">
                      <i className="fas fa-bolt"></i>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[11px] text-emerald-700/80 block font-bold leading-none">{tr3('مدة الإنجاز', 'Teslimat Süresi', 'Lead Time')}</span>
                      <span className="text-xs font-black text-emerald-800 truncate block mt-0.5">
                        {isAr ? `إنجاز خلال ${formatDurationWithShipping(displayProductionDuration, 'ar')}` : formatDurationWithShipping(displayProductionDuration, lang === 'en' ? 'en' : 'tr')}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            ) : (
                <div className="grid grid-cols-3 gap-2 sm:gap-2.5 pt-2">
                  {/* Card 1: المادة */}
                  <div className="bg-white border border-slate-200/90 rounded-2xl p-3 text-start shadow-2xs">
                    <span className="text-[10px] text-slate-400 font-bold block mb-1">
                      {tr3('المادة', 'Malzeme', 'Material')}
                    </span>
                    <span className="text-xs sm:text-sm font-extrabold text-slate-900 truncate block" title={displayMaterial || ''}>
                      {displayMaterial || (isAr ? 'خامة فاخرة معتمدة' : 'Kaliteli Malzeme')}
                    </span>
                  </div>

                  {/* Card 2: المقاس / الأبعاد */}
                  <div className="bg-white border border-slate-200/90 rounded-2xl p-3 text-start shadow-2xs">
                    <span className="text-[10px] text-slate-400 font-bold block mb-1">
                      {tr3('المقاس / الأبعاد', 'Ebat / Ölçü', 'Size')}
                    </span>
                    <span className="text-xs sm:text-sm font-extrabold text-slate-900 truncate block" title={displayEbat || ''}>
                      {displayEbat || (isAreaProduct ? (isAr ? 'حسب القياس' : 'Özel Ölçü') : (isAr ? 'قياسي' : 'Standart'))}
                    </span>
                  </div>

                  {/* Card 3: الكمية في العبوة */}
                  <div className="bg-white border border-slate-200/90 rounded-2xl p-3 text-start shadow-2xs">
                    <span className="text-[10px] text-slate-400 font-bold block mb-1">
                      {tr3('الكمية في العبوة', 'Paket İçi Adet', 'Pack Quantity')}
                    </span>
                    <span className="text-xs sm:text-sm font-extrabold text-slate-900 truncate block">
                      {localizeUnitNoteString(
                        selectedVariant?.unitNote || product.unitNote || (qtyRule.isFixedPack ? `${qtyRule.minQuantity} Adet` : '1 Adet'),
                        lang
                      )}
                    </span>
                  </div>
                </div>
            )}
          </div>

          {/* SECTION 1: Interactive Design Choice Module (Collapsible Accordion) */}
          <div className="bg-slate-50/90 border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
            <button
              type="button"
              onClick={() => setIsDesignSectionOpen(!isDesignSectionOpen)}
              className="w-full p-3.5 sm:p-4 flex items-center justify-between bg-white hover:bg-slate-50 transition cursor-pointer text-start select-none"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-sm shrink-0 ${
                  designOption === 'upload' ? 'bg-orange-100 text-orange-700' : 'bg-amber-100 text-amber-800'
                }`}>
                  <i className={`fas ${designOption === 'upload' ? 'fa-file-upload' : 'fa-magic'}`}></i>
                </div>
                <div className="min-w-0">
                  <span className="text-xs sm:text-sm font-extrabold text-slate-800 block truncate">
                    {tr3('ملف التصميم والتنفيذ (اختياري - اضغط للفتح أو الإغلاق)', 'Tasarım Dosyası (Açmak / Kapatmak İçin Tıkla)', 'Design File & Options (Click to toggle)')}
                  </span>
                  <span className="text-[10.5px] text-slate-500 font-medium block truncate">
                    {designOption === 'upload'
                      ? (fileName ? fileName : tr3('اضغط لرفع ملف التصميم (AI, CDR, PDF, SVG)', 'Tasarım dosyası yüklemek için tıkla (AI, CDR, PDF, SVG)', 'Click to upload design file (AI, CDR, PDF, SVG)'))
                      : tr3('تم اختيار: طلب تصميم مخصص من فريقنا', 'Özel tasarım hizmeti seçildi', 'Custom design requested')}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                  {isDesignSectionOpen ? (isAr ? 'إغلاق' : 'Kapat') : (isAr ? 'فتح' : 'Aç')}
                </span>
                <i className={`fas fa-chevron-${isDesignSectionOpen ? 'up' : 'down'} text-xs text-slate-400 transition-transform`}></i>
              </div>
            </button>

            {isDesignSectionOpen && (
              <div className="p-3.5 sm:p-4 border-t border-slate-200/80 space-y-3.5 bg-slate-50/50 animate-fade-in">

            <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
              <button
                type="button"
                onClick={() => setDesignOption('upload')}
                className={`p-3 sm:p-3.5 rounded-xl border text-xs sm:text-sm font-bold transition flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer ${
                  designOption === 'upload'
                    ? 'bg-orange-600 text-white border-orange-600 shadow-md ring-2 ring-orange-200'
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
                  className="border-2 border-dashed border-slate-300 hover:border-orange-500 rounded-xl p-4 sm:p-5 text-center hover:bg-orange-50/40 transition cursor-pointer group bg-white" 
                  onClick={() => !isUploading && fileInputRef.current?.click()}
                >
                    <input 
                        type="file" 
                        className="hidden" 
                        ref={fileInputRef} 
                        disabled={isUploading}
                        onChange={handleFileChange}
                        accept={ALLOWED_ATTACHMENT_ACCEPT}
                    />
                    {isUploading ? (
                      <div className="flex flex-col items-center justify-center py-2 space-y-2">
                        <i className="fas fa-spinner fa-spin text-2xl text-orange-600"></i>
                        <span className="text-xs font-bold text-slate-600">
                          {tr3('جاري رفع ملف التصميم للتخزين السحابي...', 'Dosya yükleniyor...', 'Uploading design file...')}
                        </span>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <i className={`fas ${fileName && fileUrl ? 'fa-check-circle text-emerald-500' : 'fa-cloud-upload-alt text-slate-400 group-hover:text-orange-500'} text-2xl sm:text-3xl mb-1`}></i>
                        <div className="text-xs sm:text-sm font-bold text-slate-700">
                            {fileName && fileUrl ? fileName : tr3('ارفع ملف التصميم الخاص بك', 'Tasarım Dosyanızı Yükleyin', 'Upload Your Design File')}
                        </div>
                        <div className="text-[11px] text-slate-400 leading-normal">
                          {fileName && fileUrl
                            ? tr3('تم رفع الملف بنجاح — اضغط للتغيير', 'Dosya yüklendi — Değiştirmek için tıklayın', 'File uploaded — Click to change') 
                            : tr3('اضغط لاختيار ملف (AI, CDR, PDF, SVG, JPG, PNG, WebP — حتى 8MB)', 'Dosya seçmek için tıklayın (AI, CDR, PDF, SVG, JPG, PNG, WebP — maks. 8MB)', 'Click to select file (AI, CDR, PDF, SVG, JPG, PNG, WebP — max 8MB)')}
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
                    <h5 className="font-extrabold text-xs sm:text-sm text-slate-900 leading-snug">
                      {tr3('خدمة التصميم الاحترافية', 'Profesyonel Tasarım Hizmeti', 'Professional Design Service')}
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
                      accept={ALLOWED_ATTACHMENT_IMAGE_ACCEPT}
                    />
                    {isUploadingShopPhoto ? (
                      <span className="text-xs font-bold text-amber-700 flex items-center gap-2">
                        <i className="fas fa-spinner fa-spin text-amber-600"></i>
                        {tr3('جاري رفع صورة المحل...', 'Fotoğraf yükleniyor...', 'Uploading photo...')}
                      </span>
                    ) : (
                      <span className="text-xs font-bold text-slate-700 flex items-center gap-2">
                        <i className={`fas ${shopPhotoName ? 'fa-check text-emerald-600' : 'fa-camera text-amber-600'}`}></i>
                        <span>{shopPhotoName ? shopPhotoName : tr3('اضغط لإرفاق صورة الواجهة/المحل', 'Mağaza Görseli Yükle', 'Upload Storefront / Sample Photo')}</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
              </div>
            )}
          </div>

          {/* Notes & Instructions placed DIRECTLY UNDERNEATH the design section (Can write without uploading) */}
          <div className="space-y-1.5 text-start">
            <label className="block text-xs sm:text-sm font-bold text-slate-700 flex items-center justify-between flex-wrap gap-1">
              <span className="flex items-center gap-1.5">
                <i className="far fa-edit text-slate-400"></i>
                <span>{tr3('ملاحظات خاصة بالتنفيذ أو تفاصيل التصميم (بدون الحاجة لرفع ملف):', 'Sipariş Notu & Detaylar (Dosya yüklemeden yazabilirsiniz):', 'Order Notes & Details (Can write without uploading):')}</span>
              </span>
              <div className="flex items-center gap-2">
                {isDraftSaved && (
                  <span className="text-[10px] bg-emerald-50 text-emerald-700 font-bold px-2 py-0.5 rounded-md border border-emerald-200 inline-flex items-center gap-1 animate-fade-in">
                    <i className="fas fa-cloud text-emerald-600"></i>
                    <span>{tr3('💾 تم حفظ المسودة مؤقتاً', '💾 Taslak', '💾 Draft Saved')}</span>
                  </span>
                )}
                <span className="text-[10px] text-slate-400 font-normal">{isAr ? 'اختياري' : 'Opsiyonel'}</span>
              </div>
            </label>
            <textarea 
              rows={2} 
              value={note} 
              onChange={(e) => setNote(e.target.value)}
              className="w-full p-3 border border-slate-200 rounded-xl focus:ring-2 focus:ring-orange-500 outline-none text-xs sm:text-sm bg-white placeholder:text-slate-400 resize-none font-medium"
              placeholder={tr3('اكتب أي تفاصيل، نصوص، ألوان، أو روابط Google Drive / WeTransfer هنا...', 'Detayları, özel istekleri veya indirme linklerini buraya yazın...', 'Write any additional instructions, notes, or Google Drive / WeTransfer links here...')}
            ></textarea>
          </div>

          {/* SECTION 2: Dimensions / Variants / Calculator */}
          {isCalculatorProduct ? (
            <div className="bg-slate-50/90 border border-slate-200 rounded-2xl p-3.5 sm:p-4.5 space-y-3.5">
              <h4 className="font-bold text-slate-800 text-xs sm:text-sm flex items-center gap-2 border-b border-slate-200/70 pb-2">
                <i className="fas fa-calculator text-orange-600"></i>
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
                <div className="bg-orange-50/60 border border-orange-200/80 p-3.5 sm:p-4.5 rounded-2xl space-y-3">
                  <div className="flex justify-between items-center border-b border-orange-100 pb-2">
                    <h4 className="font-bold text-xs sm:text-sm flex items-center gap-2 text-slate-950">
                      <i className="fas fa-ruler-combined text-orange-600"></i>
                      <span>{tr3('الأبعاد والقياسات (بالسنتيمتر - cm)', 'Ölçüler ve Boyutlar (cm)', 'Dimensions & Measurements (cm)')}</span>
                    </h4>
                    {width && height && parseFloat(width) > 0 && parseFloat(height) > 0 && (
                      <span className="text-[11px] font-mono font-bold bg-orange-100 text-slate-900 px-2.5 py-0.5 rounded-lg border border-orange-200">
                        {((parseFloat(width) * parseFloat(height)) / 10000).toFixed(2)} {tr3('م²', 'm²', 'm²')}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:gap-4">
                    <div className="bg-white p-2.5 sm:p-3 rounded-xl border border-orange-200/80 shadow-2xs">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        {tr3('العرض (W) - سم', 'En (W) - cm', 'Width (W) - cm')}
                      </label>
                      <input 
                        type="number" 
                        value={width} 
                        onChange={(e) => setWidth(e.target.value)}
                        className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:ring-2 focus:ring-orange-500 outline-none text-center font-bold text-sm sm:text-base font-mono"
                        placeholder="0"
                      />
                    </div>
                    <div className="bg-white p-2.5 sm:p-3 rounded-xl border border-orange-200/80 shadow-2xs">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        {tr3('الارتفاع (H) - سم', 'Boy (H) - cm', 'Height (H) - cm')}
                      </label>
                      <input 
                        type="number" 
                        value={height} 
                        onChange={(e) => setHeight(e.target.value)}
                        className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:ring-2 focus:ring-orange-500 outline-none text-center font-bold text-sm sm:text-base font-mono"
                        placeholder="0"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Variant Selector Grid */}
              {product.variants && product.variants.length > 0 && (
                <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-3.5 sm:p-4.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs sm:text-sm font-black text-slate-800 flex items-center gap-2">
                      <i className="fas fa-layer-group text-orange-600"></i>
                      <span>{tr3('المواصفات والخيارات المتاحة لهذا المنتج:', 'Seçenekler:', 'Available Options & Specs:')}</span>
                      <span className="text-[10px] bg-orange-100 text-orange-700 px-2 py-0.5 rounded-full font-bold">
                        {product.variants.length} {tr3('خيارات', 'seçenek', 'options')}
                      </span>
                    </label>
                    {selectedVariant && (
                      <span className="text-xs font-bold text-orange-600 bg-orange-50 px-2 py-0.5 rounded-md border border-orange-200 truncate max-w-[170px]">
                        {getCleanVariantDisplayLabel(selectedVariant, product, lang)}
                      </span>
                    )}
                  </div>

                  {(() => {
                    const variantsList = product.variants || [];
                    const showVariantEbat = hasDistinctVariantSizes(variantsList, product.ebat);
                    const allShortLabels =
                      variantsList.length > 0 &&
                      variantsList.every((v) => getCompactVariantCardLabel(v, product, lang).length <= 18);
                    const gridColsClass =
                      allShortLabels && variantsList.length === 4
                        ? 'grid-cols-2 sm:grid-cols-4'
                        : 'grid-cols-2 sm:grid-cols-3';

                    return (
                      <div className={`grid ${gridColsClass} gap-2 sm:gap-2.5`}>
                        {variantsList.map((v) => {
                          const isSelected = selectedVariant?.id === v.id;
                          const cleanLabel = getCompactVariantCardLabel(v, product, lang);
                          const ebatNorm = (v.ebat || '').toLowerCase().replace(/[×*]/g, 'x').replace(/\s+/g, '');
                          const labelNorm = cleanLabel.toLowerCase().replace(/[×*]/g, 'x').replace(/\s+/g, '');
                          const alreadyInLabel = Boolean(ebatNorm) && labelNorm.includes(ebatNorm.replace(/\(.*\)/, '').replace(/(cm|mm|سم|مم)$/i, ''));
                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => setSelectedVariant(v)}
                              className={`p-3 rounded-xl border transition-all duration-200 flex flex-col justify-between gap-1.5 text-start cursor-pointer group relative ${
                                isSelected
                                  ? 'bg-orange-600 text-white border-orange-600 shadow-md ring-2 ring-orange-200'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-orange-50/60 hover:border-orange-300'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 w-full">
                                <span className="font-black text-xs sm:text-sm leading-snug">
                                  {cleanLabel}
                                </span>
                                {isSelected ? (
                                  <i className="fas fa-check-circle text-xs shrink-0 text-white"></i>
                                ) : (
                                  <span className="w-2 h-2 rounded-full bg-slate-200 group-hover:bg-orange-300 shrink-0"></span>
                                )}
                              </div>

                              <div className="flex items-center justify-between gap-1 w-full pt-1 border-t border-current/10">
                                {v.price ? (
                                  <span className={`text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-full font-mono ${
                                    isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                                  }`}>
                                    {v.price} TL
                                  </span>
                                ) : (
                                  <span className="text-[10px] opacity-70">{tr3('حسب الطلب', 'İsteğe Bağlı', 'On Request')}</span>
                                )}
                                {showVariantEbat && v.ebat && !alreadyInLabel && (
                                  <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'}`}>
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
                </div>
              )}

              {/* 👕 Clothing / Uniform / Custom Size Selector (Driven by Excel devNotes or Apparel Category) */}
              {isWearableApparelProduct && (
                <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-3.5 sm:p-4 space-y-2.5 text-start">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
                      <i className="fas fa-shirt text-orange-600"></i>
                      <span>{tr3('اختر القياس المطلوب (Beden Seçimi):', 'Beden Seçimi:', 'Select Size:')}</span>
                    </span>
                    <span className="text-[11px] font-extrabold text-orange-700 bg-orange-50 px-2.5 py-0.5 rounded-lg border border-orange-200">
                      {selectedClothingSize === 'MIX'
                        ? tr3('تشكيلة مقاسات للكميات', 'Karışık Beden', 'Mixed Sizes')
                        : `${tr3('المقاس:', 'Beden:', 'Size:')} ${selectedClothingSize}`}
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
                              ? 'bg-orange-600 text-white border-orange-600 shadow-sm ring-2 ring-orange-200'
                              : 'bg-white hover:bg-orange-50/60 text-slate-800 border-slate-200 hover:border-orange-300'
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
                        ? 'bg-orange-600 text-white border-orange-600 shadow-sm ring-2 ring-orange-200'
                        : 'bg-white hover:bg-orange-50/60 text-slate-700 border-slate-200 hover:border-orange-300'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <i className="fas fa-layer-group text-xs"></i>
                      <span>
                        {tr3(
                          'تشكيلة مقاسات متعددة للكميات والشركات (اكتب توزيع الأعداد في الملاحظات)',
                          'Toplu Sipariş İçin Karışık Beden Dağılımı (Notlarda belirtiniz)',
                          'Mixed Sizes for Bulk Orders (Specify breakdown in notes)'
                        )}
                      </span>
                    </span>
                    {selectedClothingSize === 'MIX' && <i className="fas fa-check-circle text-xs shrink-0"></i>}
                  </button>
                </div>
              )}

              {/* 🎨 Dynamic Color Selector (Activated via Excel devNotes e.g. "اختيار اللون" or "ألوان: أبيض، أسود...") */}
              {devDirectives.enableColors && (
                <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-3.5 sm:p-4 space-y-2.5 text-start">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
                      <i className="fas fa-palette text-orange-600"></i>
                      <span>{tr3('اختر اللون المطلوب:', 'Renk Seçimi:', 'Select Color:')}</span>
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
                              ? 'bg-orange-600 text-white border-orange-600 shadow-sm ring-2 ring-orange-200'
                              : 'bg-white hover:bg-orange-50/60 text-slate-800 border-slate-200 hover:border-orange-300'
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
                <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-3.5 sm:p-4 space-y-2 text-start">
                  <label className="block text-xs sm:text-sm font-black text-slate-900">
                    <i className="fas fa-pen-nib text-orange-600 me-1.5"></i>
                    {isAr ? devDirectives.customTextPromptAr : devDirectives.customTextPromptTr}
                  </label>
                  <input
                    type="text"
                    value={customEngravingText}
                    onChange={(e) => setCustomEngravingText(e.target.value)}
                    placeholder={tr3('مثال: اسم الشركة أو الاسم الشخصي المطلوب...', 'Örn: Firma adı veya yazılacak isim...', 'e.g. Company or personal name...')}
                    className="w-full bg-white border border-slate-200 focus:border-orange-400 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 outline-none"
                  />
                </div>
              )}

              {/* Quantity Input Box (Input shows 1, 2, 3... with semantic unit suffix & unified +/- placement across AR/TR/EN) */}
              {(() => {
                const modalQtyDisplay = resolveQuantityStepperDisplay(product, selectedVariant, lang);
                return (
              <div className="bg-slate-50 border border-slate-200 p-3.5 sm:p-4 rounded-2xl flex justify-between items-center gap-3">
                <div className="flex flex-col items-start gap-1">
                  <h4 className="font-bold text-slate-800 text-xs sm:text-sm flex items-center gap-2">
                    <i className="fas fa-cubes text-slate-500"></i>
                    <span>{modalQtyDisplay.label}</span>
                  </h4>
                  {qtyRule.isFixedPack && (() => {
                    const isCardItem = /(كرت|كروت|بطاق|kartvizit)/i.test(`${product.nameAr || ''} ${product.nameTr || ''} ${product.printType || ''}`);
                    const unitWord = isAr ? (isCardItem ? 'كرت' : 'قطعة') : 'Adet';
                    const currentQty = Math.max(1, Number(quantity) || 1);
                    const totalPackCount = currentQty * qtyRule.step;
                    return (
                      <span className="text-[10px] font-bold text-amber-800 bg-amber-100/90 px-2 py-0.5 rounded-md border border-amber-200/90 whitespace-nowrap">
                        {`${totalPackCount.toLocaleString('en-US')} ${unitWord}`}
                      </span>
                    );
                  })()}
                </div>
                <div className="flex items-center gap-1.5">
                  <button 
                    onClick={() => setQuantity((prev) => Math.max(1, (Number(prev) || 1) - 1))}
                    disabled={(Number(quantity) || 1) <= 1}
                    aria-label={tr3('تقليل الكمية', 'Miktarı Azalt', 'Decrease quantity')}
                    className="w-9 h-9 sm:w-10 sm:h-10 bg-white border border-slate-200 rounded-xl shadow-2xs hover:bg-slate-100 active:scale-95 font-bold text-slate-700 flex items-center justify-center cursor-pointer transition disabled:opacity-40 disabled:cursor-not-allowed"
                    type="button"
                  >−</button>
                  <div className="flex items-center justify-center gap-1 bg-white border border-slate-300 rounded-xl px-2 py-1.5 min-w-[68px] sm:min-w-[82px]">
                    <input 
                      dir="ltr"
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
                      className={`${modalQtyDisplay.unitSuffix ? 'w-10 sm:w-12' : 'w-14 sm:w-16'} text-center font-bold font-mono text-sm sm:text-base bg-transparent text-slate-900 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none cursor-text select-all`}
                    />
                    {modalQtyDisplay.unitSuffix && (
                      <span className="text-[11px] font-bold text-slate-500 select-none shrink-0">{modalQtyDisplay.unitSuffix}</span>
                    )}
                  </div>
                  <button 
                    onClick={() => setQuantity((prev) => Math.max(1, (Number(prev) || 1) + 1))}
                    aria-label={tr3('زيادة الكمية', 'Miktarı Artır', 'Increase quantity')}
                    className="w-9 h-9 sm:w-10 sm:h-10 bg-white border border-slate-200 rounded-xl shadow-2xs hover:bg-slate-100 active:scale-95 font-bold text-slate-700 flex items-center justify-center cursor-pointer transition"
                    type="button"
                  >+</button>
                </div>
              </div>
                );
              })()}

              {/* Total Price Display Card (No Total Cost label, formatted with + KDV) */}
              {totalPrice !== null && (
                <div className="bg-slate-50/80 border border-slate-200/80 p-3.5 sm:p-4 rounded-2xl space-y-2 animate-fade-in shadow-2xs">
                  {activeDesignFee > 0 && (
                    <div className="flex justify-between items-center text-xs text-amber-900 font-bold bg-amber-100/70 px-2.5 py-1 rounded-lg border border-amber-200">
                      <span className="flex items-center gap-1.5">
                        <i className="fas fa-palette text-amber-700 text-xs"></i>
                        <span>{tr3('خدمة التصميم الاحترافي:', 'Tasarım Hizmet Bedeli:', 'Design Service Fee:')}</span>
                      </span>
                      <span dir="ltr" className="font-mono">+{activeDesignFee.toLocaleString('en-US')} TL</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-1">
                    <div dir="ltr" className="flex items-baseline gap-2">
                      <span className="text-xl sm:text-2xl font-black text-orange-600 font-mono tracking-tight">
                        {(totalPrice || 0).toLocaleString('en-US')} TL
                      </span>
                      <span className="text-xs font-black text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 font-mono">
                        + KDV
                      </span>
                    </div>
                    {Boolean(product.freeShipping) && (
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 inline-flex items-center gap-1">
                        <i className="fas fa-truck text-[10px]"></i>
                        <span>{isAr ? 'شحن مجاني' : 'Kargo Bedava'}</span>
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SECTION 4: Universal Dynamic Information Tabs (Specs, Files, Shipping) */}
          <div className="border-t border-slate-100 pt-4 space-y-3.5 text-start">
            {/* Dynamic Tab Navigation Headers (Safely hides tabs if no data) */}
            <div className="flex border-b border-slate-150 pb-2.5 gap-4 text-xs font-bold overflow-x-auto scrollbar-none whitespace-nowrap">
              {/* Tab 1: المواصفات الفنية */}
              <button
                type="button"
                onClick={() => setModalActiveTab('specs')}
                className={`pb-2 transition relative cursor-pointer ${
                  modalActiveTab === 'specs'
                    ? 'text-orange-600 font-extrabold after:absolute after:bottom-[-10px] after:left-0 after:w-full after:h-0.5 after:bg-orange-600'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {tr3('المواصفات الفنية', 'Teknik Özellikler', 'Specifications')}
              </button>

              {/* Tab 2: تعليمات الملفات */}
              {fileInstructions && fileInstructions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setModalActiveTab('instructions')}
                  className={`pb-2 transition relative cursor-pointer ${
                    modalActiveTab === 'instructions'
                      ? 'text-orange-600 font-extrabold after:absolute after:bottom-[-10px] after:left-0 after:w-full after:h-0.5 after:bg-orange-600'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {tr3('تعليمات تجهيز الملفات', 'Dosya Hazırlama Rehberi', 'File Instructions')}
                </button>
              )}
            </div>

            {/* Tab 1 Content: Specifications (Pull from Column V) */}
            {modalActiveTab === 'specs' && (
              isDigital ? (
                /* Digital Services View */
                <div className="space-y-3 animate-fade-in">
                  <div className="bg-orange-50/80 text-slate-800 p-3.5 rounded-xl border border-orange-200 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] text-orange-600 font-bold block">{tr3('الخدمات البرمجية والحلول الرقمية', 'Yazılım ve Dijital Çözümler', 'Digital Services')}</span>
                      <h5 className="text-xs font-black text-slate-800">{tr3('المواصفات الفنية للحل الرقمي', 'Dijital Çözüm Teknik Detayları', 'Technical Specifications')}</h5>
                    </div>
                    {displayProductionDuration && (
                      <span className="text-[10px] bg-white text-orange-700 border border-orange-200 px-2 py-1 rounded-md font-bold inline-flex items-center gap-1 shadow-2xs">
                        <i className="fas fa-bolt text-[9px] text-orange-500"></i>
                        <span>{displayProductionDuration}</span>
                      </span>
                    )}
                  </div>

                  {/* Bullet Specs List */}
                  <ul className="space-y-1.5 text-xs">
                    {technicalSpecifications.map((spec, idx) => (
                      <li key={idx} className="flex items-start gap-2 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                        <i className="fas fa-check text-emerald-600 text-[10px] mt-1 shrink-0"></i>
                        <span className="text-slate-700 leading-relaxed">{spec}</span>
                      </li>
                    ))}
                  </ul>

                  {!quickOnly && currentDescription && (
                    <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line bg-slate-50 p-3 rounded-xl border border-slate-100">
                      {currentDescription}
                    </p>
                  )}
                </div>
              ) : (
                /* Physical Products View - Clean Modern Bullet List Layout */
                <div className="space-y-3.5 animate-fade-in">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
                    {/* Right Column: Technical Specifications Bullet List */}
                    <div className="md:col-span-7 bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs space-y-2.5 text-start">
                      <div className="border-b border-slate-100 pb-2">
                        <h5 className="font-extrabold text-xs text-slate-900 flex items-center gap-1.5">
                          <i className="fas fa-list-check text-orange-600 text-xs"></i>
                          <span>{tr3('المواصفات الفنية الخاصة بالمنتج:', 'Ürüne Özel Teknik Özellikler:', 'Product Technical Specifications:')}</span>
                        </h5>
                      </div>

                      <ul className="space-y-2 text-xs text-slate-700 pt-1">
                        {technicalSpecifications.map((spec, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="text-amber-500 font-black text-sm shrink-0 leading-none mt-0.5">•</span>
                            <span className="leading-relaxed font-medium">{spec}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Left Column: Production & Express Shipping Box */}
                    <div className="md:col-span-5 bg-slate-50/90 p-4 rounded-2xl border border-slate-200/90 shadow-2xs space-y-3 text-start flex flex-col justify-between">
                      <div>
                        <h5 className="font-extrabold text-xs text-slate-900 flex items-center gap-1.5 border-b border-slate-200/70 pb-2 mb-2">
                          <i className="fas fa-truck text-emerald-600 text-xs"></i>
                          <span>{tr3('معلومات الإنتاج والشحن والتوصيل السريع:', 'Üretim ve Hızlı Kargo Bilgisi:', 'Production & Express Shipping:')}</span>
                        </h5>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          {tr3(
                            'مدة الإنتاج والتوصيل تُحدد بحسب نوع المنتج والبلد وشركة الشحن، وتُعرض كمدة تقديرية حتى تأكيد الطلب.',
                            'Üretim ve teslimat süresi ürün türü ve kargo firmasına göre belirlenir ve sipariş onayına kadar tahmini olarak gösterilir.',
                            'Production and shipping lead time is estimated based on product type and courier company until order confirmation.'
                          )}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-slate-200/70">
                        {(currentUser?.city || (typeof window !== 'undefined' && localStorage.getItem('alaa_selected_city'))) ? (
                          <ShippingDeliveryEstimateBox
                            isShipping={true}
                            daysCount={estDelivery.productionDays || 1}
                            deliveryDateStr={isAr ? estDelivery.formattedDateAr : estDelivery.formattedDateTr}
                            lang={lang}
                          />
                        ) : (
                          <div className="py-2 px-3 rounded-xl bg-orange-50/80 border border-dashed border-orange-300 text-orange-800 flex items-center gap-2">
                            <i className="fas fa-map-location-dot text-orange-600 text-xs shrink-0"></i>
                            <span className="text-[11px] font-black text-slate-900">
                              {tr3('اختر عنوانك لمعرفة تاريخ التسليم!', 'Teslimat tarihini öğrenmek için adresinizi seçin!', 'Select your address to see delivery date!')}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {!quickOnly && currentDescription && (
                    <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line bg-slate-50 p-3 rounded-xl border border-slate-100">
                      {currentDescription}
                    </p>
                  )}
                </div>
              )
            )}

            {/* Tab 2 Content: File Preparation Guidelines */}
            {modalActiveTab === 'instructions' && fileInstructions && (
              <div className="space-y-3 animate-fade-in bg-slate-50/70 p-4 rounded-2xl border border-slate-200 text-start shadow-2xs">
                <div className="border-b border-slate-200/80 pb-2.5">
                  <h5 className="font-extrabold text-xs text-slate-900 flex items-center gap-1.5">
                    <i className="fas fa-lightbulb text-amber-500 text-xs"></i>
                    <span>{tr3('دليل وقواعد تجهيز وتسليم الملفات لهذا المنتج:', 'Bu Ürün İçin Dosya Hazırlama Rehberi:', 'File Setup Guide & Delivery Rules:')}</span>
                  </h5>
                </div>

                <ul className="space-y-2 text-xs text-slate-700 pt-1">
                  {fileInstructions.map((instruction, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-slate-400 font-bold shrink-0 leading-none mt-0.5">•</span>
                      <span className="leading-relaxed font-medium">{instruction}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Tab 3 Content: Production & Shipping */}
            {modalActiveTab === 'shipping' && (
              <div className="space-y-3 animate-fade-in bg-emerald-50/40 p-4 rounded-2xl border border-emerald-100">
                <div className="flex items-center justify-between border-b border-emerald-100/80 pb-2.5">
                  <h5 className="font-bold text-xs text-emerald-950 flex items-center gap-1.5">
                    <i className="fas fa-truck text-emerald-600"></i>
                    <span>{tr3('مراحل التصنيع والشحن والتسليم:', 'Üretim ve Kargo Süreci:', 'Production & Delivery Journey:')}</span>
                  </h5>
                  {(product.productionDuration || product.prepTime) && (
                    <span className="text-[10px] font-black bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-md">
                      {formatDurationWithShipping(product.productionDuration || product.prepTime || '', lang)}
                    </span>
                  )}
                </div>

                {/* Standard Shipping Steps */}
                {shippingInfo?.steps && (
                  <div className="space-y-2 pt-1">
                    {shippingInfo.steps.map((st, idx) => (
                      <div key={idx} className="bg-white p-2.5 rounded-xl border border-emerald-100 flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <div>
                          <h6 className="text-[11px] font-bold text-slate-800">{st.title}</h6>
                          <p className="text-[10px] text-slate-500 leading-normal">{st.desc}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Custom product shipping info if available */}
                {product.shippingInfo && (
                  <div className="bg-white/80 p-2.5 rounded-xl border border-emerald-100 text-[11px] text-slate-700 leading-relaxed">
                    <span className="font-bold block mb-0.5 text-emerald-900">
                      {tr3('معلومات إضافية للشحن والتغليف:', 'Ek Kargo ve Paketleme Bilgisi:', 'Additional Shipping Details:')}
                    </span>
                    <span className="whitespace-pre-line">
                      {Array.isArray(product.shippingInfo) ? product.shippingInfo.join('\n') : product.shippingInfo}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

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
                    <span className="text-xs text-slate-400 font-medium ms-1">
                      ({ratingData.count} {tr3('تقييم تاريخي', 'Geçmiş Değerlendirme', 'reviews')})
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 leading-normal mt-1 max-w-sm">
                    {tr3("هذا التقييم يعتمد على الطلبات التاريخية المنفذة في السوق التركي والآراء المضافة حديثاً.", "Bu değerlendirme, Türkiye pazarında tamamlanan sipariş geçmişine ve yeni eklenen müşteri yorumlarına dayanmaktadır.", "This rating is based on completed customer orders and verified reviews in Turkey.")}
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
                      className="mt-2 text-[10px] text-orange-600 font-bold hover:underline cursor-pointer"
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
                        <span className="text-xs font-bold text-amber-600 ms-1 font-mono">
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
                        className="w-full bg-orange-600 text-white text-xs font-bold py-2.5 px-3 rounded-lg hover:bg-orange-700 disabled:opacity-40 disabled:cursor-not-allowed transition duration-150 cursor-pointer"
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
                
                <div className="space-y-2 max-h-[160px] overflow-y-auto pe-1 custom-scrollbar">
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
                              <span className="text-[11px] text-slate-400 font-mono shrink-0">
                                {rev.date}
                              </span>
                            </div>
                            
                            {/* Stars */}
                            <div className="flex text-amber-400 text-[11px] gap-0.5 mb-1">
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
            {/* Urgency Badge */}
            {displayProductionDuration && (
              <div className="flex items-center gap-2 bg-emerald-50/90 border border-emerald-200/80 px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-emerald-900 w-fit">
                <i className="fas fa-box text-emerald-700 text-xs shrink-0"></i>
                <span>
                  {isAr 
                    ? `جاهز خلال ${formatDurationWithShipping(displayProductionDuration, 'ar')}` 
                    : formatDurationWithShipping(displayProductionDuration, lang === 'en' ? 'en' : 'tr')}
                </span>
                <span className="text-[10px] text-emerald-700/80 font-normal">
                  {isAr ? '• إنتاج وتسليم سريع' : '• Hızlı üretim ve kargo'}
                </span>
              </div>
            )}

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

              {/* Add to Cart */}
              <button 
                onClick={handleAddToCart}
                className="flex-1 h-11 sm:h-12 rounded-xl font-extrabold flex items-center justify-center gap-2 shadow-md hover:shadow-lg transition bg-orange-600 hover:bg-orange-700 text-white text-xs sm:text-sm active:scale-95 cursor-pointer"
              >
                <i className="fas fa-shopping-cart text-xs sm:text-sm"></i>
                <span>{tr3('أضف إلى السلة', 'Sepete Ekle', 'Add to Cart')}</span>
              </button>

              {/* Buy Now (Direct Checkout) */}
              <button 
                onClick={handleBuyNow}
                className="flex-1 h-11 sm:h-12 rounded-xl font-extrabold flex items-center justify-center gap-2 shadow-xs hover:shadow-md transition bg-orange-50 hover:bg-orange-100 text-orange-700 border-2 border-orange-500 text-xs sm:text-sm active:scale-95 cursor-pointer"
              >
                <i className="fas fa-bolt text-xs sm:text-sm text-orange-600"></i>
                <span>{tr3('اشتري الآن', 'Hemen Satın Al', 'Buy Now')}</span>
                {totalPrice !== null && (
                  <span className="font-mono bg-orange-600/10 text-orange-800 px-2 py-0.5 rounded-lg text-xs font-bold me-0.5" dir="ltr">
                    {totalPrice.toLocaleString('en-US')} TL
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
              src={getOptimizedImageUrl(imagesList[activeImageIndex], { width: 1400, quality: 'auto' })} 
              alt={`${getProductName(product, lang)} - ${tr3('عرض مكبر', 'büyütülmüş', 'zoomed')}`}
              onError={handleImageError}
              referrerPolicy="no-referrer"
              className="max-w-[95vw] max-h-[85vh] rounded-2xl object-contain shadow-2xl transition-all duration-300 ring-4 ring-white/10" loading="lazy" decoding="async"  width={400} height={400}/>
            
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

      {/* Ask Question to Manager / Admin Modal */}
      {isAskManagerOpen && (
        <div
          className="fixed inset-0 z-[20500] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onClick={() => {
            setIsAskManagerOpen(false);
            setManagerQuestionSent(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 text-start relative overflow-hidden space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-orange-500 to-amber-500 text-white flex items-center justify-center text-lg font-black shadow-md">
                  <i className="fas fa-user-shield"></i>
                </div>
                <div>
                  <h3 className="font-black text-sm text-slate-900">
                    {tr3('طرح سؤال لمدير الشركة / المسؤول', 'Yöneticiye / Yetkiliye Soru Sor', 'Ask Manager / Specialist')}
                  </h3>
                  <p className="text-[10px] text-slate-400 font-bold truncate max-w-[220px]">
                    {getProductName(product, lang)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsAskManagerOpen(false);
                  setManagerQuestionSent(false);
                  setManagerQuestionText('');
                }}
                className="w-8 h-8 rounded-full bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center transition cursor-pointer"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            {managerQuestionSent ? (
              <div className="py-6 text-center space-y-3">
                <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center text-2xl mx-auto shadow-inner">
                  <i className="fas fa-check-circle"></i>
                </div>
                <h4 className="font-black text-base text-slate-800">
                  {tr3('تم إرسال سؤالك بنجاح إلى المدير!', 'Sorunuz Yöneticiye İletildi!', 'Your question was sent to the manager!')}
                </h4>
                <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                  {tr3(
                    'سيقوم المدير الفني بالرد على استفسارك في أقرب وقت عبر النظام والواتساب.',
                    'Yönetici ekibimiz en kısa sürede yanıt verecektir.',
                    'Our team will respond to your inquiry shortly.'
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setIsAskManagerOpen(false);
                    setManagerQuestionSent(false);
                    setManagerQuestionText('');
                  }}
                  className="bg-orange-500 hover:bg-orange-600 text-white font-black text-xs px-6 py-2.5 rounded-xl transition cursor-pointer mt-2 shadow-sm"
                >
                  {tr3('موافق', 'Tamam', 'OK')}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="bg-amber-50 border border-amber-200/80 p-3 rounded-2xl flex items-start gap-2.5">
                  <i className="fas fa-info-circle text-amber-600 text-sm shrink-0 mt-0.5"></i>
                  <p className="text-xs text-amber-900 font-medium leading-relaxed">
                    {tr3(
                      'يمكنك كتابة سؤالك أو مواصفاتك الخاصة مباشرة لمدير الشركة والمطبعة:',
                      'Sorunuzu veya özel talebinizi doğrudan yöneticiye iletebilirsiniz:',
                      'Write your question or custom requirements directly to the production manager:'
                    )}
                  </p>
                </div>

                <textarea
                  value={managerQuestionText}
                  onChange={(e) => setManagerQuestionText(e.target.value)}
                  placeholder={tr3('اكتب سؤالك هنا...', 'Sorunuzu buraya yazın...', 'Write your question here...')}
                  rows={4}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 focus:outline-none focus:border-orange-500 transition resize-none"
                />

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsAskManagerOpen(false)}
                    className="px-4 py-2 bg-slate-100 text-slate-600 font-black text-xs rounded-xl hover:bg-slate-200 transition cursor-pointer"
                  >
                    {tr3('إلغاء', 'İptal', 'Cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={!managerQuestionText.trim() || isSendingManagerQuestion}
                    onClick={async () => {
                      if (!managerQuestionText.trim()) return;
                      setIsSendingManagerQuestion(true);
                      try {
                        await submitManagerQuestion({
                          productId: product.id,
                          productName: getProductName(product, lang),
                          question: managerQuestionText.trim(),
                          userEmail: currentUser?.email || 'guest',
                          userName: currentUser?.name || 'Visitor',
                        });
                        setManagerQuestionSent(true);
                        try {
                          localStorage.removeItem(draftKey);
                        } catch (_) {}
                      } catch (err) {
                        console.warn('Manager question submit error:', err);
                      } finally {
                        setIsSendingManagerQuestion(false);
                      }
                    }}
                    className="px-5 py-2 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white font-black text-xs rounded-xl transition cursor-pointer shadow-sm flex items-center gap-1.5"
                  >
                    <i className="fas fa-paper-plane text-xs"></i>
                    <span>{tr3('إرسال للمدير', 'Yöneticiye Gönder', 'Send to Manager')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </motion.div>
  );
};

export default React.memo(ProductDetailModal);
