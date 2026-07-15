
import React, { useState, useEffect, useRef } from 'react';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '../firebase';
import { Lang, Product, Variant, CartItem, SmartCalcResult, User } from '../types';
import SmartCalculator from './SmartCalculator';
import { LogoVisualizer } from './LogoVisualizer';
import { getProductRatingData, saveUserRating, addProductReview } from '../ratings';
import { saveUserToFirestore } from '../firebaseService';
import { motion } from 'motion/react';

interface ProductDetailModalProps {
  product: Product;
  lang: Lang;
  onClose: () => void;
  addToCart: (item: CartItem) => void;
  prefilledWidth?: string;
  prefilledHeight?: string;
  currentUser: User | null;
  setCurrentUser: (user: User | null) => void;
}

const ProductDetailModal: React.FC<ProductDetailModalProps> = ({ 
  product, 
  lang, 
  onClose, 
  addToCart,
  prefilledWidth = "",
  prefilledHeight = "",
  currentUser,
  setCurrentUser
}) => {
  const [selectedVariant, setSelectedVariant] = useState<Variant | null>(product.variants ? product.variants[0] : null);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isZoomed, setIsZoomed] = useState(false);
  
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
  const [note, setNote] = useState(prefilledWidth ? (lang === 'ar' ? "تمت القياسات عبر الكاميرا (تقديرية) - ستتم المراجعة النهائية قبل التصنيع" : "Ölçümler kamera ile yapılmıştır (tahmini) - üretim öncesi kontrol edilecektir") : "");
  const [fileName, setFileName] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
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
      showModalAlert(lang === 'ar' ? "⚠️ يرجى تسجيل الدخول أولاً للتمكن من كتابة مراجعة أو تقييم." : "⚠️ Değerlendirme yapabilmek için lütfen önce giriş yapın.", "error");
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
      setNote(lang === 'ar' ? "تمت القياسات عبر الكاميرا (تقديرية) - ستتم المراجعة النهائية قبل التصنيع" : "Ölçümler kamera ile yapılmıştır (tahmini) - üretim öncesi kontrol edilecektir");
    }
  }, [prefilledWidth, prefilledHeight, lang]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const isAreaProduct = selectedVariant ? selectedVariant.pricingMode === 'area' : product.pricingMode === 'area';
  
  // Detect if this is a box/bag product that fits the Smart-Calculator pricing
  const isCalculatorProduct = product.catId === 14 || product.id === 'PAPER-BAG' || product.id === 'BOX-CARTON' || product.id === 'BOX-CUSTOM';
  const calculatorCategory: 'bags' | 'boxes' = (product.id === 'PAPER-BAG' || product.id.toLowerCase().includes('bag')) ? 'bags' : 'boxes';

  // Determine active price
  const activePrice = selectedVariant?.price || product.price;

  // Calculate Total Price (Non-calculator standard products)
  useEffect(() => {
    if (activePrice) {
      if (isAreaProduct) {
        let w = parseFloat(width);
        let h = parseFloat(height);

        if (!isNaN(w) && !isNaN(h) && w > 0 && h > 0) {
          // Area in m2: (cm * cm) / 10000
          const area = (w * h) / 10000;
          setTotalPrice(Math.ceil(area * activePrice * quantity)); 
        } else {
          setTotalPrice(null);
        }
      } else {
        setTotalPrice(activePrice * quantity);
      }
    } else {
      setTotalPrice(null);
    }
  }, [activePrice, quantity, width, height, isAreaProduct]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!currentUser) {
      showModalAlert(lang === 'ar' ? "⚠️ يرجى تسجيل الدخول أولاً للتمكن من رفع الملفات." : "⚠️ Dosya yüklemek için lütfen önce giriş yapın.", "error");
      return;
    }
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setFileName(file.name);
      setIsUploading(true);
      try {
        const fileRef = ref(storage, `design_requests/TEMP_${Date.now()}_${file.name}`);
        await uploadBytes(fileRef, file);
        const url = await getDownloadURL(fileRef);
        setFileUrl(url);
      } catch (err) {
        console.error("Storage upload failed:", err);
        showModalAlert(lang === 'ar' ? "⚠️ فشل رفع الملف. يرجى إعادة المحاولة." : "⚠️ Dosya yüklenemedi. Lütfen tekrar deneyin.", "error");
      } finally {
        setIsUploading(false);
      }
    }
  };

  const handleAddToCart = () => {
    if (!currentUser) {
        showModalAlert(lang === 'ar' ? "⚠️ يرجى تسجيل الدخول أولاً لإضافة منتجات إلى السلة والتمكن من إتمام الطلب." : "⚠️ Sepete eklemek ve siparişinizi tamamlamak için lütfen önce giriş yapın.", "error");
        return;
    }

    // Validation
    if (isAreaProduct && (!width || !height)) {
        showModalAlert(lang === 'ar' ? "يرجى إدخال الطول والعرض" : "Lütfen en ve boy giriniz", "error");
        return;
    }

    if (isUploading) {
        showModalAlert(lang === 'ar' ? "يرجى الانتظار حتى اكتمال رفع الملف ⏳" : "Lütfen dosya yüklemesinin tamamlanmasını bekleyin ⏳", "error");
        return;
    }

    const newItem: CartItem = {
        id: Date.now().toString(),
        productId: product?.id || "",
        productName: lang === 'ar' ? (product?.nameAr || "منتج") : (product?.nameTr || "Ürün"),
        variantName: selectedVariant ? (lang === 'ar' ? selectedVariant.nameAr : selectedVariant.nameTr) : undefined,
        price: totalPrice || 0,
        quantity: quantity,
        note: note,
        image: imagesList[activeImageIndex] || product?.image || "",
        width: (width) ? parseFloat(width) : undefined,
        height: (height) ? parseFloat(height) : undefined,
        fileUrl: fileUrl || undefined,
        fileName: fileName || undefined
    };

    addToCart(newItem);
    setAddedSuccessfully(true);
    // Auto-clear success state after 4.5 seconds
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
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[1000] flex items-center justify-center p-4"
    >
      <motion.div 
        initial={{ scale: 0.95, opacity: 0, y: 15 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.95, opacity: 0, y: 15 }}
        transition={{ type: "spring", duration: 0.35, bounce: 0.15 }}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="bg-blue-900 text-white p-4 flex justify-between items-center shrink-0">
          <h3 className="font-bold text-lg">
            {lang === 'ar' ? 'تفاصيل المنتج' : 'Ürün Detayları'}
          </h3>
          <button onClick={onClose} className="hover:text-red-300 text-2xl w-8 h-8 flex items-center justify-center rounded-full hover:bg-white/10 transition">&times;</button>
        </div>

        <div className="p-6 overflow-y-auto custom-scrollbar">
          {modalAlert && (
            <div className={`border rounded-xl p-3.5 mb-4 text-xs flex items-center gap-2.5 shadow-sm animate-fade-in ring-2 ${
              modalAlert.type === 'error' ? 'bg-rose-50 border-rose-200 text-rose-800 ring-rose-500/10' : 'bg-emerald-50 border-emerald-200 text-emerald-800 ring-emerald-500/10'
            }`}>
              <i className={`fas ${modalAlert.type === 'error' ? 'fa-exclamation-circle text-rose-600' : 'fa-check-circle text-emerald-600'} text-lg shrink-0`}></i>
              <p className="font-bold leading-relaxed">{modalAlert.message}</p>
            </div>
          )}

          {addedSuccessfully && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-3.5 mb-6 text-xs leading-relaxed font-sans flex items-center justify-between shadow-sm animate-fade-in ring-2 ring-emerald-500/10">
              <div className="flex items-center gap-2.5">
                <i className="fas fa-check-circle text-emerald-600 text-lg shrink-0"></i>
                <div>
                  <p className="font-bold text-emerald-900 mb-0.5">
                    {lang === 'ar' ? 'تمت إضافة هذا النموذج للسلة! 🎉' : 'Özellik Sepete Eklendi! 🎉'}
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
          
          {/* Elegant Product Image Carousel */}
          <div className="relative w-full aspect-[16/10] sm:aspect-[16/9] rounded-2xl overflow-hidden border border-slate-100 bg-slate-100 shadow-md mb-6 group select-none">
            {/* Slide Image */}
            <img 
              src={imagesList[activeImageIndex]} 
              alt={`${product.id}-${activeImageIndex}`} 
              onError={handleImageError}
              referrerPolicy="no-referrer"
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

            {/* Quick Zoom Indicator Badge */}
            <button 
              type="button"
              onClick={() => setIsZoomed(true)}
              className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/50 backdrop-blur-md border border-white/10 text-white flex items-center justify-center hover:bg-black/70 transition-all duration-200 z-10 shadow-md"
              title={lang === 'ar' ? 'تكبير الصورة' : 'Resmi Büyüt'}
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

          {/* Product Name & Description */}
          <div className="mb-6">
            <div className="flex justify-between items-start gap-4">
              <h2 className="text-xl font-bold text-gray-800 leading-tight text-start">
                {lang === 'ar' ? product.nameAr : product.nameTr}
              </h2>
              {/* WhatsApp Share Button */}
              <button
                onClick={() => {
                  const shareUrl = `${window.location.origin}/#/product/${product.id}`;
                  const text = lang === 'ar' 
                    ? `السلام عليكم، أود مشاركة هذا المنتج الرائع معك: *${product.nameAr}* 🌟\nالرابط: ${shareUrl}`
                    : `Merhaba, bu harika ürünü seninle paylaşmak istedim: *${product.nameTr}* 🌟\nLink: ${shareUrl}`;
                  window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
                }}
                className="shrink-0 flex items-center gap-1.5 bg-[#25D366] hover:bg-[#20ba5a] text-white text-xs font-bold py-1.5 px-3 rounded-lg shadow-xs hover:shadow transition-all duration-300 cursor-pointer"
                title={lang === 'ar' ? 'مشاركة عبر واتساب' : 'WhatsApp ile Paylaş'}
              >
                <i className="fab fa-whatsapp text-sm"></i>
                <span>{lang === 'ar' ? 'مشاركة' : 'Paylaş'}</span>
              </button>
            </div>
            <div className="flex items-center gap-2 mt-2">
               <span className="text-[10px] bg-slate-100 text-slate-500 px-2 py-0.5 rounded border border-slate-200 font-mono">
                  #{product.id}
               </span>
               {activePrice && (
                 <span className="text-sm font-bold text-green-700 bg-green-50 px-2 py-0.5 rounded border border-green-100">
                     {activePrice} TL {isAreaProduct ? '/ m²' : '/ Adet'}
                 </span>
               )}
            </div>
            
            <p className="text-sm text-gray-600 mt-3 leading-relaxed whitespace-pre-line border-t border-slate-100 pt-3">
               {currentDescription}
            </p>
          </div>

          <div className="space-y-5">
            {isCalculatorProduct ? (
              <>
                {/* File Upload Section */}
                <div className="border-2 border-dashed border-gray-300 rounded-xl p-4 text-center hover:bg-gray-50 transition cursor-pointer group" onClick={() => !isUploading && fileInputRef.current?.click()}>
                    <input 
                        type="file" 
                        className="hidden" 
                        ref={fileInputRef} 
                        disabled={isUploading}
                        onChange={handleFileChange}
                        accept="image/*,.pdf,.ai,.psd,.eps"
                    />
                    {isUploading ? (
                      <div className="flex flex-col items-center justify-center py-2">
                        <i className="fas fa-spinner fa-spin text-2xl text-blue-600 mb-2"></i>
                        <span className="text-xs font-bold text-slate-500">
                          {lang === 'ar' ? 'جاري رفع الملف للتخزين السحابي...' : 'Dosya yükleniyor...'}
                        </span>
                      </div>
                    ) : (
                      <>
                        <i className={`fas ${fileName ? 'fa-check-circle text-green-500' : 'fa-cloud-upload-alt text-gray-400 group-hover:text-blue-500'} text-2xl mb-2`}></i>
                        <div className="text-sm font-bold text-gray-600">
                            {fileName ? fileName : (lang === 'ar' ? 'اضغط لرفع ملف التصميم (اختياري)' : 'Tasarım Dosyası Yükle (Opsiyonel)')}
                        </div>
                        {!fileName && <div className="text-xs text-gray-400 mt-1">{lang === 'ar' ? 'PDF, AI, PSD, JPG' : 'PDF, AI, PSD, JPG'}</div>}
                      </>
                    )}
                </div>

                {/* Note Input */}
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-2">
                    {lang === 'ar' ? 'ملاحظات إضافية (اختياري)' : 'Ek Notlar (Opsiyonel)'}
                  </label>
                  <textarea 
                    rows={2} 
                    value={note} 
                    onChange={(e) => setNote(e.target.value)}
                    className="w-full p-3 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                    placeholder={lang === 'ar' ? 'اكتب أي تفاصيل أخرى هنا...' : 'Detayları buraya yazın...'}
                  ></textarea>
                </div>

                <div className="border-t border-gray-100 pt-4">
                  <h4 className="font-bold text-slate-800 text-sm mb-3 flex items-center gap-2">
                    <i className="fas fa-calculator text-blue-600"></i>
                    {lang === 'ar' ? 'حاسبة المواصفات والمقاسات الذكية للتسعير المباشر' : 'Doğrudan Fiyatlandırma İçin Akıllı Ölçü ve Özellik Hesaplayıcı'}
                  </h4>
                  <SmartCalculator
                    lang={lang}
                    initialCategory={calculatorCategory}
                    hideHeader={true}
                    onAddToCart={(result) => {
                      const newItem: CartItem = {
                        id: Date.now().toString(),
                        productId: product.id,
                        productName: lang === 'ar' 
                          ? `${product.nameAr} (${result.type === 'Custom' ? 'مقاس مخصص' : 'مقاس قياسي'})` 
                          : `${product.nameTr} (${result.type === 'Custom' ? 'Özel Ölçü' : 'Standart Ölçü'})`,
                        variantName: `${result.size} cm | ${result.quantity} ${lang === 'ar' ? 'قطعة' : 'Adet'}`,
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
              </>
            ) : (
              <>
                {/* Variant Selector Grid */}
                {product.variants && product.variants.length > 0 && (
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-2">
                      {lang === 'ar' ? 'اختر النوع / الموديل' : 'Model / Tip Seçiniz'}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {product.variants.map((v) => (
                        <button
                          key={v.id}
                          onClick={() => setSelectedVariant(v)}
                          className={`p-3 rounded-xl border transition-all duration-200 flex flex-col items-center justify-center gap-1 group relative ${
                            selectedVariant?.id === v.id
                              ? 'bg-blue-600 text-white border-blue-600 shadow-lg ring-2 ring-blue-200 transform scale-[1.02]'
                              : 'bg-white text-gray-700 border-gray-200 hover:bg-blue-50 hover:border-blue-300'
                          }`}
                        >
                          <span className="font-bold text-sm text-center leading-tight">
                            {lang === 'ar' ? v.nameAr : v.nameTr}
                          </span>
                          {v.price && (
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full mt-1 ${
                              selectedVariant?.id === v.id 
                                ? 'bg-white/20 text-white' 
                                : 'bg-gray-100 text-gray-500 group-hover:bg-white group-hover:text-blue-600'
                            }`}>
                              {v.price} TL
                            </span>
                          )}
                          {selectedVariant?.id === v.id && (
                            <div className="absolute top-2 right-2 w-1.5 h-1.5 bg-white rounded-full shadow-sm animate-pulse"></div>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Custom / Area Inputs */}
                {isAreaProduct && (
                  <div className="bg-blue-50 border-blue-100 p-4 rounded-xl border">
                    <div className="flex justify-between items-center mb-3">
                        <h4 className="font-bold text-sm flex items-center gap-2 text-blue-900">
                        <i className="fas fa-ruler-combined"></i>
                        {lang === 'ar' ? 'حدد القياسات (سم)' : 'Ölçüleri Belirleyin (cm)'}
                        </h4>
                    </div>

                    <div className="flex gap-4">
                      <div className="flex-1">
                        <label className="block text-xs text-gray-500 mb-1">{lang === 'ar' ? 'العرض (W)' : 'En (W)'}</label>
                        <input 
                          type="number" 
                          value={width} 
                          onChange={(e) => setWidth(e.target.value)}
                          className="w-full p-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-center font-bold"
                          placeholder="0"
                        />
                      </div>
                      <div className="flex-1">
                        <label className="block text-xs text-gray-500 mb-1">{lang === 'ar' ? 'الارتفاع (H)' : 'Boy (H)'}</label>
                        <input 
                          type="number" 
                          value={height} 
                          onChange={(e) => setHeight(e.target.value)}
                          className="w-full p-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-center font-bold"
                          placeholder="0"
                        />
                      </div>
                    </div>

                  </div>
                )}

                {/* File Upload Section */}
                <div className="border-2 border-dashed border-gray-300 rounded-xl p-4 text-center hover:bg-gray-50 transition cursor-pointer group" onClick={() => !isUploading && fileInputRef.current?.click()}>
                    <input 
                        type="file" 
                        className="hidden" 
                        ref={fileInputRef} 
                        disabled={isUploading}
                        onChange={handleFileChange}
                        accept="image/*,.pdf,.ai,.psd,.eps"
                    />
                    {isUploading ? (
                      <div className="flex flex-col items-center justify-center py-2">
                        <i className="fas fa-spinner fa-spin text-2xl text-blue-600 mb-2"></i>
                        <span className="text-xs font-bold text-slate-500">
                          {lang === 'ar' ? 'جاري رفع الملف للتخزين السحابي...' : 'Dosya yükleniyor...'}
                        </span>
                      </div>
                    ) : (
                      <>
                        <i className={`fas ${fileName ? 'fa-check-circle text-green-500' : 'fa-cloud-upload-alt text-gray-400 group-hover:text-blue-500'} text-2xl mb-2`}></i>
                        <div className="text-sm font-bold text-gray-600">
                            {fileName ? fileName : (lang === 'ar' ? 'اضغط لرفع ملف التصميم (اختياري)' : 'Tasarım Dosyası Yükle (Opsiyonel)')}
                        </div>
                        {!fileName && <div className="text-xs text-gray-400 mt-1">{lang === 'ar' ? 'PDF, AI, PSD, JPG' : 'PDF, AI, PSD, JPG'}</div>}
                      </>
                    )}
                </div>

                {/* Quantity Input */}
                <div className="bg-gray-50 p-4 rounded-xl border border-gray-100 flex justify-between items-center">
                  <h4 className="font-bold text-gray-800 text-sm flex items-center gap-2">
                    <i className="fas fa-cubes"></i>
                    {lang === 'ar' ? 'الكمية المطلوبة' : 'Adet'}
                  </h4>
                  <div className="flex items-center gap-3">
                    <button 
                      onClick={() => setQuantity(Math.max(1, quantity - 1))}
                      className="w-8 h-8 bg-white border rounded-full shadow-sm hover:bg-gray-100 font-bold text-gray-600"
                      type="button"
                    >-</button>
                    <input 
                      type="number" 
                      value={quantity} 
                      onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                      className="w-12 text-center font-bold bg-transparent border-b border-gray-300 focus:outline-none"
                    />
                    <button 
                      onClick={() => setQuantity(quantity + 1)}
                      className="w-8 h-8 bg-white border rounded-full shadow-sm hover:bg-gray-100 font-bold text-gray-600"
                      type="button"
                    >+</button>
                  </div>
                </div>

                {/* Total Price Display */}
                {totalPrice !== null && (
                  <div className="bg-green-50 border border-green-200 p-4 rounded-xl flex justify-between items-center animate-fade-in">
                      <span className="text-green-800 font-bold text-sm">
                          {lang === 'ar' ? 'السعر الإجمالي:' : 'Toplam Tutar:'}
                      </span>
                      <span className="text-xl font-bold text-green-700">
                          {totalPrice.toLocaleString()} TL
                      </span>
                  </div>
                )}

                {/* Note Input */}
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-2">
                    {lang === 'ar' ? 'ملاحظات إضافية (اختياري)' : 'Ek Notlar (Opsiyonel)'}
                  </label>
                  <textarea 
                    rows={2} 
                    value={note} 
                    onChange={(e) => setNote(e.target.value)}
                    className="w-full p-3 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                    placeholder={lang === 'ar' ? 'اكتب أي تفاصيل أخرى هنا...' : 'Detayları buraya yazın...'}
                  ></textarea>
                </div>
              </>
            )}
          </div>

          {/* Logo Visualizer Canvas Tool (Moved here so dimensions and quantity selection are shown first) */}
          <div className="border-t border-slate-100 pt-5 mt-5">
            <h4 className="font-black text-slate-800 text-xs mb-3 flex items-center gap-1.5 text-start">
              <i className="fas fa-magic text-blue-600"></i>
              <span>{lang === 'ar' ? 'تخيل شعارك على المنتج (ستوديو التصميم الثنائي) 🎨' : 'Logonuzu Üzerinde Görün (2D Stüdyo) 🎨'}</span>
            </h4>
            <LogoVisualizer 
              productImage={product.image} 
              productName={lang === 'ar' ? product.nameAr : product.nameTr} 
              lang={lang} 
            />
          </div>

          {/* Interactive Rating System & Reviews (Moved to bottom of modal scrollable area as requested) */}
          <div className="bg-gradient-to-br from-amber-50/70 to-amber-100/30 border border-amber-200/60 rounded-2xl p-4.5 mt-6 mb-2 animate-fade-in shadow-sm flex flex-col gap-4 text-start">
            {/* Top row: Overall Stats */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-amber-200/40 pb-3">
              <div className="flex flex-col">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                  {lang === 'ar' ? 'متوسط تقييم المنتج' : 'Ürün Ortalama Puanı'}
                </span>
                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                  <span className="text-2xl font-black text-slate-800 font-mono">
                    {ratingData.average.toFixed(1)}
                  </span>
                  <span className="text-xs font-bold text-slate-500">
                    / 5.0
                  </span>
                  <span className="text-xs text-slate-400 font-medium ml-1">
                    ({ratingData.count} {lang === 'ar' ? 'تقييم تاريخي' : 'Geçmiş Değerlendirme'})
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 leading-normal mt-1 max-w-sm">
                  {lang === 'ar' 
                    ? "⭐ هذا التقييم يعتمد على الطلبات التاريخية المنفذة في السوق التركي والآراء المضافة حديثاً." 
                    : "⭐ Bu değerlendirme, Türkiye pazarında tamamlanan sipariş geçmişine ve yeni eklenen müşteri yorumlarına dayanmaktadır."}
                </p>
              </div>
              
              {/* Star visuals for the average */}
              <div className="flex text-amber-400 text-sm gap-0.5 bg-white/80 px-2.5 py-1 rounded-full shadow-sm border border-amber-100 self-start md:self-center">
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
            <div className="bg-white/80 rounded-xl p-3.5 border border-amber-200/30 shadow-xs">
              {reviewSubmitted ? (
                <div className="text-center py-2 animate-fade-in">
                  <i className="fas fa-check-circle text-emerald-500 text-2xl mb-1.5"></i>
                  <h4 className="text-xs font-bold text-slate-800">
                    {lang === 'ar' ? 'تمت إضافة تقييمك بنجاح!' : 'Değerlendirmeniz başarıyla eklendi!'}
                  </h4>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    {lang === 'ar' ? 'شكراً لمشاركتك رأيك القيمة معنا.' : 'Değerli görüşlerinizi paylaştığınız için teşekkür ederiz.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setReviewSubmitted(false)}
                    className="mt-3 text-[10px] text-blue-600 font-bold hover:underline"
                  >
                    {lang === 'ar' ? 'كتابة تقييم آخر' : 'Yeni bir değerlendirme yaz'}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleReviewSubmit} className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <span className="text-xs font-bold text-slate-700">
                      {lang === 'ar' ? 'أضف تقييمك الشخصي ورأيك' : 'Kişisel Değerlendirmenizi Yazın'}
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
                          className="transition transform hover:scale-125 active:scale-95 duration-100 focus:outline-none"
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
                      placeholder={lang === 'ar' ? 'اسمك الكريم' : 'Adınız'}
                      className="w-full text-xs p-2 border border-slate-200 rounded-lg focus:ring-1 focus:ring-amber-400 outline-none bg-white"
                    />
                    <button
                      type="submit"
                      disabled={!reviewName.trim() || !reviewComment.trim()}
                      className="w-full bg-slate-900 text-white text-xs font-bold py-2 px-3 rounded-lg hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition duration-150 order-last sm:order-none"
                    >
                      {lang === 'ar' ? 'نشر التقييم' : 'Değerlendirmeyi Yayınla'}
                    </button>
                  </div>

                  <textarea
                    required
                    rows={2}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder={lang === 'ar' ? 'اكتب رأيك عن جودة المنتج والخدمة هنا...' : 'Ürün kalitesi ve hizmet hakkındaki görüşlerinizi buraya yazın...'}
                    className="w-full text-xs p-2 border border-slate-200 rounded-lg focus:ring-1 focus:ring-amber-400 outline-none bg-white resize-none"
                  ></textarea>
                </form>
              )}
            </div>

            {/* List of customer reviews */}
            <div className="mt-1">
              <h4 className="text-xs font-bold text-slate-700 mb-2 flex items-center gap-1.5">
                <i className="fas fa-comments text-amber-500"></i>
                <span>{lang === 'ar' ? 'تعليقات وآراء الزبائن' : 'Müşteri Yorumları'}</span>
              </h4>
              
              <div className="space-y-2 max-h-[160px] overflow-y-auto pr-1 scrollbar-thin">
                {!ratingData?.reviews || ratingData.reviews.length === 0 ? (
                  <p className="text-[11px] text-slate-400 text-center py-2">
                    {lang === 'ar' ? 'لا توجد تعليقات بعد لهذا المنتج.' : 'Bu ürün için henüz yorum yapılmamış.'}
                  </p>
                ) : (
                  ratingData.reviews.map((rev) => {
                    const initials = (rev.name || '').substring(0, 1).toUpperCase() || '?';
                    return (
                      <div key={rev.id} className="bg-white/60 hover:bg-white transition duration-150 border border-slate-100 p-2.5 rounded-xl shadow-2xs flex gap-2.5 items-start">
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
        </div>

        {/* Footer Actions */}
        {!isCalculatorProduct && (
          <div className="p-4 border-t bg-gray-50 flex flex-col gap-2 shrink-0 z-10">
              <button 
                onClick={handleAddToCart}
                className="w-full py-3.5 rounded-xl font-bold flex items-center justify-center gap-2 shadow-lg transition transform hover:scale-[1.01] bg-blue-600 hover:bg-blue-700 text-white shadow-blue-200"
              >
                <i className="fas fa-cart-plus text-xl"></i>
                {lang === 'ar' ? 'إضافة للسلة' : 'Sepete Ekle'}
              </button>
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
            title={lang === 'ar' ? 'إغلاق' : 'Kapat'}
          >
            &times;
          </button>
          
          <div className="relative max-w-full max-h-full flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
            <img 
              src={imagesList[activeImageIndex]} 
              alt={`${product.id}-zoomed`}
              onError={handleImageError}
              referrerPolicy="no-referrer"
              className="max-w-[95vw] max-h-[85vh] rounded-2xl object-contain shadow-2xl transition-all duration-300 ring-4 ring-white/10" 
            />
            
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
