import React, { useState, useEffect, useMemo, memo } from 'react';
import { Lang, Product, CartItem, User } from '../types';
import { getProductRatingData } from '../ratings';
import { useCurrency } from '../CurrencyContext';
import { getOptimizedImageUrl } from '../utils/cloudinary';
import { t, getProductName } from '../src/utils/translations';
import { getProductDefaultImage } from '../utils/productImageHelper';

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

  // Free shipping rules: only when explicitly enabled on product by merchant
  const isFreeShipping = Boolean(product.freeShipping);

  const productImage = getProductDefaultImage(product);

  const handleImageError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    const fallbackUrl = 'https://images.unsplash.com/photo-1586281380349-632531db7ed4?auto=format&fit=crop&w=600&q=80';
    if (e.currentTarget.src !== fallbackUrl) {
      e.currentTarget.src = fallbackUrl;
    }
    e.currentTarget.onerror = null;
    setIsImageLoaded(true);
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
        image: productImage
      });
      setJustAdded(true);
      setTimeout(() => setJustAdded(false), 1500);
    }
  };

  return (
    <div 
      onClick={() => onOpenModal(product)}
      className="bg-white rounded-2xl shadow-2xs hover:shadow-lg transition-all duration-300 border border-slate-200/90 hover:border-brand/50 cursor-pointer group overflow-hidden flex flex-col h-full product-card relative"
    >
      {/* Single Clean Corner Status Tag (Top Start) */}
      <div className="absolute top-2 start-2 z-20 flex items-center max-w-[calc(100%-2.75rem)]">
        {isFreeShipping ? (
          <div className="bg-emerald-600/95 backdrop-blur-xs text-white text-[8.5px] sm:text-[9.5px] font-semibold px-1.5 py-0.5 rounded shadow-2xs flex items-center gap-1 min-w-0">
            <i className="fas fa-truck-fast text-[8px] shrink-0"></i>
            <span className="truncate">{lang === 'ar' ? 'شحن مجاني' : lang === 'en' ? 'Free Shipping' : 'Kargo Bedava'}</span>
          </div>
        ) : product.marketingBadges && product.marketingBadges.split(/[|,]/)[0]?.trim() && product.marketingBadges.split(/[|,]/)[0]?.trim() !== 'عادي' ? (
          <div className="bg-orange-600/95 backdrop-blur-xs text-white text-[8.5px] sm:text-[9.5px] font-semibold px-1.5 py-0.5 rounded shadow-2xs flex items-center gap-1 min-w-0">
            <i className="fas fa-tag text-[8px] text-amber-200 shrink-0"></i>
            <span className="truncate">{product.marketingBadges.split(/[|,]/)[0].trim()}</span>
          </div>
        ) : isBestseller ? (
          <div className="bg-amber-500 backdrop-blur-xs text-white text-[8.5px] sm:text-[9.5px] font-semibold px-1.5 py-0.5 rounded shadow-2xs flex items-center gap-1 min-w-0">
            <i className="fas fa-fire-alt text-[8px] text-white shrink-0"></i>
            <span className="truncate">{lang === 'ar' ? 'الأكثر مبيعاً' : lang === 'en' ? 'Bestseller' : 'Çok Satan'}</span>
          </div>
        ) : (product.isAdvantageous || isAdvantage) ? (
          <div className="bg-orange-600 text-white text-[8.5px] sm:text-[9.5px] font-semibold px-1.5 py-0.5 rounded shadow-2xs flex items-center gap-1 min-w-0">
            <i className="fas fa-star text-[8px] text-amber-200 shrink-0"></i>
            <span className="truncate">{lang === 'ar' ? 'الأكثر تفاعلاً' : lang === 'en' ? 'Popular' : 'Avantajlı'}</span>
          </div>
        ) : isNew ? (
          <div className="bg-orange-600 text-white text-[8.5px] sm:text-[9.5px] font-semibold px-1.5 py-0.5 rounded shadow-2xs flex items-center gap-1 min-w-0">
            <i className="fas fa-bolt text-[8px] text-amber-200 shrink-0"></i>
            <span className="truncate">{lang === 'ar' ? 'وصل حديثاً' : lang === 'en' ? 'New' : 'Yeni'}</span>
          </div>
        ) : null}
      </div>

      {/* Favorite Heart Button (Top End) */}
      <button 
        type="button"
        aria-label={lang === 'ar' ? 'إضافة إلى المفضلة' : lang === 'en' ? 'Toggle Favorite' : 'Favorilere Ekle'}
        onClick={(e) => {
          e.stopPropagation();
          toggleFavorite && toggleFavorite(product.id);
        }}
        className={`absolute top-2 end-2 w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center shadow-2xs z-30 transition transform hover:scale-105 active:scale-95 border ${
          isFavorite 
            ? 'bg-white text-rose-600 border-rose-200' 
            : 'bg-white/95 text-slate-500 hover:text-rose-500 border-slate-200/80 hover:bg-white'
        }`}
      >
        <i className={`${isFavorite ? 'fas' : 'far'} fa-heart text-[10px] sm:text-[11px] ${isFavorite ? 'text-rose-600' : 'text-slate-400'}`}></i>
      </button>

      {/* Image Container (Optimized Aspect Ratio and Full Image Fit) */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-50/80 p-2 sm:p-2.5 flex items-center justify-center border-b border-slate-100 group-hover:bg-slate-100/60 transition duration-300">
        {!isImageLoaded && (
          <div className="absolute inset-0 bg-slate-100 animate-shimmer flex items-center justify-center z-10">
            <div className="w-6 h-6 rounded-full border-2 border-orange-500/20 border-t-orange-600 animate-spin opacity-50"></div>
          </div>
        )}
        <img 
          src={getOptimizedImageUrl(productImage, { width: 500, quality: 'auto', crop: 'limit' })} 
          alt={getProductName(product, lang)} 
          onError={handleImageError}
          onLoad={() => setIsImageLoaded(true)}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          className={`w-full h-full object-contain group-hover:scale-105 transition-all duration-300 select-none ${isImageLoaded ? 'opacity-100' : 'opacity-0'}`} 
        />

        {/* Quick View Hover Pill */}
        {!isFreeShipping && (
          <div className="absolute bottom-0 inset-x-0 bg-white/95 backdrop-blur-xs text-orange-600 border-t border-orange-100 text-[9.5px] font-semibold text-center py-1 z-20 opacity-0 group-hover:opacity-100 transition duration-200 translate-y-full group-hover:translate-y-0 flex items-center justify-center gap-1">
            <i className="fas fa-eye text-orange-600 text-[9px]"></i>
            <span>{lang === 'ar' ? 'شاهد التفاصيل' : lang === 'en' ? 'View Details' : 'Detayları Gör'}</span>
          </div>
        )}
      </div>

      {/* Signature Trendyol Interactive Promotional Strip (Unified Print-House Palette) */}
      {(product.hasCoupon || isBestseller || isAdvantage || product.isAdvantageous || (product.marketingBadges && product.marketingBadges.trim() && product.marketingBadges.trim() !== 'عادي')) && (
        <div className="bg-gradient-to-r from-orange-600 to-amber-500 text-white px-2 py-0.5 flex items-center justify-between gap-1 text-[8.5px] sm:text-[9.5px] font-semibold shrink-0">
          <div className="flex items-center gap-1 truncate min-w-0">
            <i className={`fas ${product.hasCoupon ? 'fa-ticket-alt' : isBestseller ? 'fa-award' : 'fa-bolt'} text-amber-100 text-[8.5px] shrink-0`}></i>
            <span className="truncate">
              {product.hasCoupon 
                ? (lang === 'ar' ? 'خصم كوبون بالسلة' : lang === 'en' ? 'Cart Coupon' : 'Sepette Kupon')
                : (isBestseller 
                    ? (lang === 'ar' ? 'الأكثر طلباً ومبيعاً' : lang === 'en' ? 'Best Choice' : 'Çok Tercih Edilen')
                    : (lang === 'ar' ? 'منتج مميز بتقييم عالٍ' : lang === 'en' ? 'Top Rated' : 'Yüksek Puanlı'))
              }
            </span>
          </div>
          <span className="bg-white/20 text-white px-1 py-0.2 rounded text-[7.5px] sm:text-[8px] font-mono font-bold tracking-tight shrink-0">
            {product.hasCoupon ? (lang === 'ar' ? 'كوبون' : 'Kupon') : 'TOP'}
          </span>
        </div>
      )}
      
      {/* Content Container */}
      <div className="p-2 sm:p-2.5 flex flex-col flex-grow text-start justify-start bg-white gap-1 font-sans">
        <div>
          {/* Title */}
          <div className="mb-0.5">
            <h3 className="font-semibold text-slate-800 text-[11px] sm:text-xs leading-normal line-clamp-2 group-hover:text-orange-600 transition-colors">
              {getProductName(product, lang)}
            </h3>
          </div>

          {/* Rating Stars & Sold Count (Strictly Single Row) */}
          <div className="flex items-center gap-1 my-0.5 text-[9.5px] sm:text-[10px] text-slate-500 flex-nowrap overflow-hidden whitespace-nowrap">
            <div className="flex text-amber-400 text-[9px] sm:text-[10px] gap-0.5 shrink-0">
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
            <span className="font-semibold text-slate-600 text-[9.5px] sm:text-[10px] font-mono shrink-0">({ratingData?.count || 0})</span>
            <span className="text-slate-300 font-normal shrink-0">•</span>
            <span className="text-slate-500 font-medium text-[9.5px] sm:text-[10px] truncate">
              {lang === 'ar' ? `تم بيع ${soldCount}` : lang === 'en' ? `${soldCount} sold` : `${soldCount} satıldı`}
            </span>
          </div>

        </div>
        
        {/* Price & Cart Action Row (Placed Side-by-Side on the Same Line) */}
        <div className="mt-auto pt-1.5 border-t border-slate-100 flex items-center justify-between gap-1">
          {/* Price Block */}
          <div className="flex flex-col min-w-0">
            <div dir="ltr" className="flex items-baseline gap-1 leading-none">
              <span className="text-xs sm:text-sm font-extrabold text-orange-600 font-mono tracking-tight truncate">
                {priceDisplay}
              </span>
            </div>
            {isSimplifiedMode && originalPrice > basePrice && (
              <span dir="ltr" className="text-[9.5px] sm:text-[10px] text-slate-400 line-through font-normal truncate mt-0.5 inline-block text-start">
                {formattedOriginal}
              </span>
            )}
          </div>
          
          {/* Action Row: Cart Icon + Options Dropdown side-by-side */}
          <div className="flex items-center gap-1 shrink-0">
            {/* Round Cart Button (Orange Outline Trendyol Style) */}
            <button
              type="button"
              onClick={handleCartClick}
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full border flex items-center justify-center transition-all duration-200 cursor-pointer shrink-0 shadow-2xs active:scale-90 ${
                justAdded
                  ? 'bg-emerald-500 text-white border-emerald-500'
                  : 'border-brand text-brand hover:bg-brand hover:text-white bg-white'
              }`}
              title={lang === 'ar' ? 'إضافة إلى السلة' : lang === 'en' ? 'Add to Cart' : 'Sepete Ekle'}
            >
              {justAdded ? (
                <i className="fas fa-check text-[11px]"></i>
              ) : (
                <i className="fas fa-cart-plus text-[11px]"></i>
              )}
            </button>

            {/* Options Dropdown Pill Button */}
            {product.variants && product.variants.length > 0 ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onOpenOptionModal) {
                    onOpenOptionModal(product);
                  } else {
                    onOpenModal(product);
                  }
                }}
                className="flex items-center gap-1 px-2 py-1 rounded-full border border-slate-300 hover:border-brand bg-white text-slate-700 hover:text-brand text-[9.5px] sm:text-[10px] font-semibold transition shadow-2xs cursor-pointer group/opt shrink-0"
              >
                <span className="truncate max-w-[50px] sm:max-w-[65px]">
                  {lang === 'ar' ? 'الخيارات' : lang === 'en' ? 'Options' : 'Seçenekler'}
                </span>
                <i className="fas fa-chevron-down text-[9px] text-slate-400 group-hover/opt:text-brand transition-colors"></i>
              </button>
            ) : requiresSpecs ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenModal(product);
                }}
                className="flex items-center gap-1 px-2 py-1 rounded-full border border-slate-300 hover:border-brand bg-white text-slate-700 hover:text-brand text-[9.5px] sm:text-[10px] font-semibold transition shadow-2xs cursor-pointer group/opt shrink-0"
              >
                <span className="truncate max-w-[50px] sm:max-w-[65px]">
                  {lang === 'ar' ? 'تخصيص' : lang === 'en' ? 'Custom' : 'Özel'}
                </span>
                <i className="fas fa-sliders-h text-[9px] text-slate-400 group-hover/opt:text-brand"></i>
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};

export default memo(ProductCard);
