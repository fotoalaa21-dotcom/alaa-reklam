import React, { useState, useEffect, useMemo, memo } from 'react';
import { Lang, Product, CartItem, User } from '../types';
import { getProductRatingData } from '../ratings';
import { useCurrency } from '../CurrencyContext';
import { getOptimizedImageUrl } from '../utils/cloudinary';
import { t, getProductName } from '../src/utils/translations';

interface ProductCardProps {
  product: Product;
  lang: Lang;
  onOpenModal: (p: Product) => void;
  onOpenOptionModal?: (p: Product) => void;
  isFavorite?: boolean;
  toggleFavorite?: (id: string) => void;
  addToCart?: (item: CartItem) => void;
  currentUser?: User | null;
}

const ProductCard: React.FC<ProductCardProps> = ({
  product,
  lang,
  onOpenModal,
  onOpenOptionModal,
  isFavorite = false,
  toggleFavorite,
  addToCart,
  currentUser
}) => {
  // All hooks strictly declared at the top level
  const [ratingData, setRatingData] = useState(() => getProductRatingData(product?.id || '', lang));
  const [isImageLoaded, setIsImageLoaded] = useState(false);
  const [justAdded, setJustAdded] = useState(false);
  const { formatPrice } = useCurrency();

  const [isSimplifiedMode, setIsSimplifiedMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('alaa_simplified_mode');
      return saved !== 'false';
    } catch (_) {
      return true;
    }
  });

  const isUserLoggedIn = Boolean(
    currentUser || 
    (typeof window !== 'undefined' && (
      localStorage.getItem('alaa_logged_in_user') || 
      localStorage.getItem('alaa_user_session')
    ))
  );

  const soldCount = useMemo(() => {
    if (!product?.id) return 45;
    return 45 + (product.id.charCodeAt(0) * 11) % 450;
  }, [product?.id]);

  useEffect(() => {
    const handleModeChange = (e: any) => {
      if (e.detail && typeof e.detail.active === 'boolean') {
        setIsSimplifiedMode(e.detail.active);
      }
    };
    window.addEventListener('simplified-mode-changed', handleModeChange);
    return () => {
      window.removeEventListener('simplified-mode-changed', handleModeChange);
    };
  }, []);

  useEffect(() => {
    if (product?.id) {
      setRatingData(getProductRatingData(product.id, lang));
    }
  }, [product?.id, lang]);

  if (!product) return null;

  const requiresSpecs = (product.variants && product.variants.length > 0) || product.pricingMode === 'area';

  // Calculate price display
  let basePrice = 0;
  if (product.variants && product.variants.some(v => v.price)) {
    const prices = product.variants.map(v => v.price).filter((p): p is number => p !== undefined);
    if (prices.length > 0) {
      basePrice = Math.min(...prices);
    }
  } else if (product.price) {
    basePrice = product.price;
  }

  const formattedBase = formatPrice(basePrice);
  let priceDisplay = formattedBase;
  if (product.variants && product.variants.some(v => v.price)) {
    priceDisplay = lang === 'ar' ? `${formattedBase} يبدأ` : lang === 'en' ? `From ${formattedBase}` : `${formattedBase} Başlıyor`;
  }

  // Original price for strikethrough (for psychological discount in simplified mode)
  const originalPrice = Math.round(basePrice * 1.35); // 35% higher original price
  const formattedOriginal = formatPrice(originalPrice);

  // --- Smart Badge Logic ---
  const bestSellerIds = [
    'CYP', 'BRO-A5', 'ROLLUP', 'LBL-PAPER', 'PRO-PEN', 'BAG-KRAFT', 'PAPER-BAG', 'WIPES', 'STICK-SUGAR', 'MUG', 'STAMP', 'RECEIPT', 'YELKEN-SERIES'
  ];
  const isBestseller = bestSellerIds.includes(product.id) || (product.note && product.note.includes('الأكثر'));

  const advantageIds = [
    'NFC-CARD', 'VIP', 'BOX-CUSTOM', 'NEON-CUST', 'KHT-SERIES', 'LB-SERIES', 'O-SEK', 'EPX-NAME', 'PLAQUE', 'DSG-ID', 'LOGO', 'WIPES-OFFER'
  ];
  const isAdvantage = advantageIds.includes(product.id);

  const newIds = [
    'DTF-UV', 'WALL-3D', 'DIG-ADS', 'EPX-CAR', 'NFC-CARD', 'SMART-CARD', 'DEC-MAR', 'MENU', 'INVIT'
  ];
  const isNew = newIds.includes(product.id);

  // Free shipping rules
  const heavyCategories = [2, 4, 6, 7, 26];
  const isFreeShipping = (basePrice >= 3000 && !heavyCategories.includes(product.catId)) || product.id === 'NFC-CARD' || isSimplifiedMode;

  const handleImageError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    e.currentTarget.src = "https://placehold.co/600x400/f1f5f9/1e3a8a?text=Foto+Alaa";
    e.currentTarget.onerror = null; 
  };

  const handleCartClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (requiresSpecs) {
      if (onOpenOptionModal) {
        onOpenOptionModal(product);
      } else {
        onOpenModal(product);
      }
    } else if (addToCart && product?.id) {
      addToCart({
        id: (product.id || "") + "_" + Date.now(),
        productId: product.id || "",
        productName: getProductName(product, lang) || "Product",
        price: typeof product.price === 'number' ? product.price : 0,
        quantity: 1,
        image: product.image || ""
      });
      setJustAdded(true);
      setTimeout(() => setJustAdded(false), 1500);
    }
  };

  return (
    <div 
      onClick={() => onOpenModal(product)}
      className="bg-white rounded-2xl shadow-2xs hover:shadow-lg transition-all duration-300 border border-slate-200/90 hover:border-[#f27a1a]/50 cursor-pointer group overflow-hidden flex flex-col h-full product-card relative"
    >
      {/* Top Left Badges */}
      <div className="absolute top-2 left-2 z-20 flex flex-col gap-1 items-start">
        {isNew && (
          <div className="bg-[#f27a1a] text-white text-[9px] font-bold px-2 py-0.5 rounded-md shadow-xs flex items-center gap-1">
            <i className="fas fa-sparkles text-[8px]"></i>
            {lang === 'ar' ? 'وصل حديثاً' : lang === 'en' ? 'New' : 'Yeni'}
          </div>
        )}
        {isAdvantage && (
          <div className="bg-amber-500 text-white text-[9px] font-bold px-2 py-0.5 rounded-md shadow-xs flex items-center gap-1">
            <i className="fas fa-star text-[8px]"></i>
            {lang === 'ar' ? 'مميز' : lang === 'en' ? 'Featured' : 'Fırsat'}
          </div>
        )}
        {isBestseller && (
          <div className="bg-red-500 text-white text-[9px] font-bold px-2 py-0.5 rounded-md shadow-xs flex items-center gap-1">
            <i className="fas fa-fire-alt text-[8px]"></i>
            {lang === 'ar' ? 'الأكثر مبيعاً' : lang === 'en' ? 'Bestseller' : 'Çok Satan'}
          </div>
        )}
      </div>

      {/* Favorite Heart Button */}
      <button 
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          toggleFavorite && toggleFavorite(product.id);
        }}
        className={`absolute top-2 right-2 w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center shadow-2xs z-30 transition transform hover:scale-110 active:scale-95 border ${
          isFavorite 
            ? 'bg-white text-rose-600 border-rose-200' 
            : 'bg-white/90 text-slate-500 hover:text-rose-500 border-slate-200 hover:bg-white'
        }`}
      >
        <i className={`${isFavorite ? 'fas' : 'far'} fa-heart text-xs sm:text-sm ${isFavorite ? 'text-rose-600' : 'text-slate-400'}`}></i>
      </button>

      {/* Image Container (1:1 Square Ratio + 15% Reduced Inner Image with Cloudinary Optimization) */}
      <div className="relative aspect-square w-full overflow-hidden bg-slate-50/70 p-4 sm:p-5 flex items-center justify-center border-b border-slate-100 group-hover:bg-slate-100/50 transition duration-300">
        {!isImageLoaded && (
          <div className="absolute inset-0 bg-slate-100 animate-shimmer flex items-center justify-center z-10">
            <div className="w-8 h-8 rounded-full border-2 border-amber-500/20 border-t-amber-500 animate-spin opacity-40"></div>
          </div>
        )}
        <img 
          src={getOptimizedImageUrl(product.image, { width: 500, quality: 'auto', crop: 'limit' })} 
          alt={getProductName(product, lang)} 
          onError={handleImageError}
          onLoad={() => setIsImageLoaded(true)}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          className={`max-h-[85%] max-w-[85%] object-contain group-hover:scale-105 transition-all duration-300 select-none ${isImageLoaded ? 'opacity-100' : 'opacity-0'}`} 
        />

        {/* Shipping badge overlay */}
        {isFreeShipping ? (
          <div className="absolute bottom-0 inset-x-0 bg-slate-900/80 text-white backdrop-blur-xs text-[9px] sm:text-[10px] font-bold text-center py-0.5 z-20 flex items-center justify-center gap-1">
            <i className="fas fa-truck text-[#f27a1a]"></i>
            {lang === 'ar' ? 'شحن مجاني' : lang === 'en' ? 'Free Shipping' : 'Kargo Bedava'}
          </div>
        ) : (
          <div className="absolute bottom-0 inset-x-0 bg-[#f27a1a] text-white text-[9px] sm:text-[10px] font-bold text-center py-0.5 z-20 opacity-0 group-hover:opacity-100 transition duration-300 translate-y-full group-hover:translate-y-0 flex items-center justify-center gap-1">
            <i className="fas fa-eye text-white"></i>
            {lang === 'ar' ? 'شاهد التفاصيل' : lang === 'en' ? 'View Details' : 'Detayları Gör'}
          </div>
        )}
      </div>
      
      {/* Content Container */}
      <div className="p-2.5 sm:p-3 flex flex-col flex-grow text-start justify-between bg-white gap-1.5">
        <div>
          {/* Title */}
          <div className="mb-1">
            <h3 className="font-bold text-slate-900 text-xs sm:text-sm leading-snug line-clamp-2 group-hover:text-[#f27a1a] transition-colors">
              {getProductName(product, lang)}
            </h3>
          </div>

          {/* Rating Stars & Sold Count */}
          <div className="flex items-center gap-1.5 my-1 text-[10px] sm:text-xs text-slate-500 flex-wrap">
            <span className="font-extrabold text-slate-800">{ratingData?.count || 0}</span>
            <div className="flex text-amber-400 text-[9px] sm:text-[10px] gap-0.5">
              {[1, 2, 3, 4, 5].map((star) => {
                const avg = ratingData?.average || 5;
                const diff = avg - star + 1;
                let starClass = 'far fa-star text-slate-300';
                if (diff >= 0.8) {
                  starClass = 'fas fa-star';
                } else if (diff >= 0.3) {
                  starClass = 'fas fa-star-half-alt';
                }
                return (
                  <i 
                    key={star} 
                    className={starClass}
                  ></i>
                );
              })}
            </div>
            <span className="text-slate-300 font-normal">•</span>
            <span className="text-slate-500 font-semibold text-[10px]">
              {lang === 'ar' ? `تم بيع ${soldCount}` : lang === 'en' ? `${soldCount} sold` : `${soldCount} adet satıldı`}
            </span>
          </div>
        </div>
        
        {/* Price & Compact Round Cart Button Row */}
        <div className="mt-1 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
          {/* Price Block */}
          <div className="flex flex-col text-start min-w-0">
            <span className="text-xs sm:text-sm md:text-base font-black text-slate-900 truncate leading-none">
              {priceDisplay}
            </span>
            {isSimplifiedMode && originalPrice > basePrice && (
              <span className="text-[10px] text-slate-400 line-through font-medium mt-1 truncate">
                {formattedOriginal}
              </span>
            )}
          </div>
          
          {/* Compact Circular Cart Icon Button */}
          <button
            type="button"
            onClick={handleCartClick}
            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full border flex items-center justify-center transition-all duration-200 cursor-pointer shrink-0 shadow-2xs active:scale-90 ${
              justAdded
                ? 'bg-emerald-500 text-white border-emerald-500 shadow-emerald-200'
                : 'bg-white hover:bg-[#f27a1a] text-slate-800 hover:text-white border-slate-300 hover:border-[#f27a1a]'
            }`}
            title={requiresSpecs ? (lang === 'ar' ? 'اختر الخيارات' : lang === 'en' ? 'Select Options' : 'Seçenekleri Seç') : (lang === 'ar' ? 'إضافة إلى السلة' : lang === 'en' ? 'Add to Cart' : 'Sepete Ekle')}
          >
            {justAdded ? (
              <i className="fas fa-check text-xs"></i>
            ) : requiresSpecs ? (
              <i className="fas fa-sliders-h text-xs"></i>
            ) : (
              <i className="fas fa-cart-plus text-xs sm:text-sm"></i>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default memo(ProductCard);
