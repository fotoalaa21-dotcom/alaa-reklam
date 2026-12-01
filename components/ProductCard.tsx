import React, { useState, useEffect, useMemo, memo } from 'react';
import { Lang, Product, CartItem, User } from '../types';
import { getProductRatingData } from '../ratings';
import { useCurrency } from '../CurrencyContext';
import { getOptimizedImageUrl } from '../utils/cloudinary';
import { getProductName } from '../src/utils/translations';
import { getProductDefaultImage, isPlaceholderImage, NO_IMAGE_PLACEHOLDER_SVG } from '../utils/productImageHelper';
import { getProductDisplayOldPrice } from '../utils/productPricingHelper';
import { ProductPromoBadgesStack } from './ProductPromoBadge';
import { getProductUrl, isModifiedClick } from '../utils/urlRoutes';
import { prefetchProductPage } from '../utils/prefetch';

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
}) => {
  const ratingData = useMemo(
    () => getProductRatingData(product?.id || '', lang, product),
    [product, lang]
  );
  const [justAdded, setJustAdded] = useState(false);
  const { formatPrice } = useCurrency();
  const isAr = lang === 'ar';

  const hasRealImage = useMemo(() => {
    if (product?.image && !isPlaceholderImage(product.image)) return true;
    if (Array.isArray(product?.images) && product.images.some((u) => u && !isPlaceholderImage(u))) return true;
    return false;
  }, [product?.image, product?.images]);

  if (!product) return null;

  const variantsCount = Array.isArray(product.variants) ? product.variants.length : 0;
  const requiresSpecs = variantsCount > 0 || product.pricingMode === 'area';

  // Calculate price display: use the FIRST variant's price (matching table order & ProductPage default)
  let basePrice = 0;
  if (variantsCount > 0) {
    const firstPricedVariant = product.variants!.find(
      (v) => typeof v.price === 'number' && v.price > 0
    );
    if (firstPricedVariant && typeof firstPricedVariant.price === 'number') {
      basePrice = firstPricedVariant.price;
    } else if (product.price) {
      basePrice = product.price;
    }
  } else if (product.price) {
    basePrice = product.price;
  }

  const formattedBase = formatPrice(basePrice);
  // Selective old strikethrough price — ONLY for qualifying best-sellers & commercial offers
  const displayOldPrice = getProductDisplayOldPrice(product, basePrice);
  const formattedOldPrice = displayOldPrice ? formatPrice(displayOldPrice) : '';

  const productImage = getProductDefaultImage(product);
  const displayImgSrc = hasRealImage
    ? getOptimizedImageUrl(productImage, { width: 500, quality: 'auto', crop: 'limit' })
    : productImage;
  const productUrl = getProductUrl(product, lang);

  const handleImageError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    if (e.currentTarget.src !== NO_IMAGE_PLACEHOLDER_SVG) {
      e.currentTarget.src = NO_IMAGE_PLACEHOLDER_SVG;
    }
    e.currentTarget.onerror = null;
  };

  const handleCartClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (requiresSpecs) {
      if (onOpenOptionModal) {
        onOpenOptionModal(product);
      } else {
        onOpenModal(product);
      }
    } else if (addToCart && product?.id) {
      addToCart({
        id: (product.id || '') + '_' + Date.now(),
        productId: product.id || '',
        productName: getProductName(product, lang) || 'Product',
        price: typeof product.price === 'number' ? product.price : 0,
        quantity: 1,
        image: productImage,
      });
      setJustAdded(true);
      setTimeout(() => setJustAdded(false), 1500);
    }
  };

  const handleCardClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (isModifiedClick(e)) {
      return;
    }
    e.preventDefault();
    onOpenModal(product);
  };

  return (
    <a
      href={productUrl}
      onClick={handleCardClick}
      onMouseEnter={prefetchProductPage}
      onTouchStart={prefetchProductPage}
      className="bg-white border border-slate-200/90 hover:border-orange-400/70 rounded-2xl p-2.5 shadow-2xs hover:shadow-md transition duration-200 flex flex-col justify-between relative group cursor-pointer no-underline text-inherit h-full product-card"
    >
      {/* Heart Favorite Button (Top End) */}
      {toggleFavorite && (
        <button
          type="button"
          aria-label={isAr ? 'إضافة إلى المفضلة' : lang === 'en' ? 'Toggle Favorite' : 'Favorilere Ekle'}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleFavorite(product.id);
          }}
          className="absolute top-3 end-3 w-7 h-7 rounded-full bg-white/95 backdrop-blur-xs border border-slate-200 shadow-xs flex items-center justify-center text-slate-400 hover:text-rose-500 hover:scale-105 transition z-20 cursor-pointer"
          title={isAr ? 'إضافة للمفضلة' : lang === 'en' ? 'Add to Favorites' : 'Favorilere Ekle'}
        >
          <i className={`${isFavorite ? 'fas text-rose-500' : 'far text-slate-400'} fa-heart text-xs`}></i>
        </button>
      )}

      <div>
        {/* Clean Square Thumbnail Frame (Approved Card Layout) */}
        <div className="aspect-square rounded-xl bg-slate-50 overflow-hidden mb-2 relative">
          <img
            src={displayImgSrc}
            alt={getProductName(product, lang)}
            onError={handleImageError}
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
            className={`w-full h-full ${hasRealImage ? 'object-contain p-1.5' : 'object-cover'} group-hover:scale-105 transition duration-300 select-none`}
          />

          {/* Top-Start Synced Promotional Badges (Single Source of Truth) */}
          <div className="absolute top-1.5 start-1.5 z-10 max-w-[calc(100%-2.5rem)] pointer-events-none">
            <ProductPromoBadgesStack product={product} lang={lang} size="sm" maxBadges={2} />
          </div>
        </div>

        {/* Product Name */}
        <h3 className="text-[11px] font-semibold text-slate-800 line-clamp-2 leading-[1.4] mb-1 group-hover:text-orange-600 transition min-h-[2.8em] text-start">
          {getProductName(product, lang)}
        </h3>

        {/* Compact Star Rating Row — shown only when product has real/popular reviews */}
        <div className="flex items-center gap-1 text-[9.5px] mb-1.5 min-h-[15px]">
          {ratingData?.count > 0 && (
            <>
              <div className="flex text-amber-400">
                <i className="fas fa-star text-[9px]"></i>
              </div>
              <span className="font-bold text-slate-700 text-[9.5px] font-mono">
                {ratingData.average.toFixed(1)}
              </span>
              <span className="text-slate-400 text-[9.5px] font-mono">({ratingData.count})</span>
            </>
          )}
        </div>
      </div>

      {/* Price & Full-Width Add-to-Cart Button */}
      <div className="pt-1.5 border-t border-slate-100 mt-auto">
        <div className="flex items-baseline justify-start gap-1.5 mb-1.5 flex-wrap">
          {basePrice > 0 ? (
            <>
              <span dir="ltr" className="text-[11.5px] sm:text-[12.5px] font-extrabold text-orange-600 font-mono">
                {formattedBase}
              </span>
              {displayOldPrice && displayOldPrice > basePrice && (
                <span dir="ltr" className="text-[9.5px] text-slate-400 line-through font-mono">
                  {formattedOldPrice}
                </span>
              )}
            </>
          ) : (
            <span className="text-[10.5px] font-bold text-slate-500">
              {isAr ? 'حسب الطلب' : lang === 'en' ? 'Quote' : 'Fiyat Sorun'}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleCartClick}
          className={`w-full py-1 px-2 rounded-lg border text-[10px] font-bold transition cursor-pointer flex items-center justify-center gap-1.5 active:scale-98 ${
            justAdded
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-orange-50 hover:bg-orange-600 text-orange-700 hover:text-white border-orange-200'
          }`}
          title={isAr ? 'إضافة إلى السلة' : lang === 'en' ? 'Add to Cart' : 'Sepete Ekle'}
        >
          <i className={`fas ${justAdded ? 'fa-check' : 'fa-shopping-cart'} text-[10px]`}></i>
          <span>
            {justAdded
              ? (isAr ? 'تمت الإضافة' : lang === 'en' ? 'Added' : 'Eklendi')
              : (isAr ? 'إضافة إلى السلة' : lang === 'en' ? 'Add to Cart' : 'Sepete Ekle')}
          </span>
        </button>
      </div>
    </a>
  );
};

export default memo(ProductCard);
