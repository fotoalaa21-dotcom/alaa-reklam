import React, { useState, useMemo, memo } from 'react';
import { Lang, Product, CartItem, User } from '../types';
import { getProductRatingData } from '../ratings';
import { useCurrency } from '../CurrencyContext';
import { getOptimizedImageUrl, getResponsiveImageSrcSet } from '../utils/cloudinary';
import { getProductName } from '../src/utils/translations';
import { getProductDefaultImage, isPlaceholderImage, NO_IMAGE_PLACEHOLDER_SVG } from '../utils/productImageHelper';
import { getProductDisplayOldPrice } from '../utils/productPricingHelper';
import { ProductPromoBadgesStack } from './ProductPromoBadge';
import { getProductUrl, isModifiedClick } from '../utils/urlRoutes';
import { prefetchProductPage } from '../utils/prefetch';
import { AnimatedHeartIcon, AnimatedCartBagIcon } from './ui/MicroIcons';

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
  const [cartTriggerKey, setCartTriggerKey] = useState(0);
  const [favBurstKey, setFavBurstKey] = useState(0);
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
  const displayOldPrice = getProductDisplayOldPrice(product, basePrice);
  const formattedOldPrice = displayOldPrice ? formatPrice(displayOldPrice) : '';

  const productImage = getProductDefaultImage(product);
  const displayImgSrc = hasRealImage
    ? getOptimizedImageUrl(productImage, { width: 520, quality: 'auto', crop: 'limit' })
    : productImage;
  const displayImgSrcSet = hasRealImage
    ? getResponsiveImageSrcSet(productImage, [320, 520, 760], { crop: 'limit' })
    : undefined;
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
      setCartTriggerKey((k) => k + 1);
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
      className="bg-white border border-zinc-200/90 hover:border-zinc-300 rounded-2xl p-3 flex flex-col justify-between relative group cursor-pointer no-underline text-inherit h-full product-card"
    >
      <div>
        {/* Product Photography Stage — Full-Bleed Square Frame (Fills 100% Top-to-Bottom, Zero White Gap) */}
        <div className="aspect-square w-full rounded-xl bg-zinc-100 overflow-hidden mb-3 relative border border-zinc-100 p-0">
          <img
            src={displayImgSrc}
            srcSet={displayImgSrcSet}
            sizes="(max-width: 640px) 46vw, (max-width: 1024px) 30vw, 260px"
            width={520}
            height={520}
            alt={getProductName(product, lang)}
            onError={handleImageError}
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover object-center block group-hover:scale-[1.03] transition-transform duration-200 ease-out select-none"
          />

          {/* Single Restrained Promo Tag (Strictly Inside Image Bounds) */}
          <div className="absolute top-2.5 start-2.5 z-10 max-w-[calc(100%-3.75rem)] pointer-events-none">
            <ProductPromoBadgesStack product={product} lang={lang} size="sm" maxBadges={1} />
          </div>

          {/* Favorite Heart Control (Strictly Inside Image Bounds with Frosted Surface) */}
          {toggleFavorite && (
            <button
              type="button"
              aria-label={isAr ? 'إضافة إلى المفضلة' : lang === 'en' ? 'Toggle Favorite' : 'Favorilere Ekle'}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!isFavorite) {
                  setFavBurstKey((k) => k + 1);
                }
                toggleFavorite(product.id);
              }}
              className="group/fav absolute top-2.5 end-2.5 w-9 h-9 rounded-full bg-white/92 backdrop-blur-md border border-zinc-200/80 shadow-xs flex items-center justify-center text-zinc-600 hover:text-rose-600 hover:border-rose-200 active:scale-90 transition-all duration-150 z-20 cursor-pointer"
              title={isAr ? 'إضافة للمفضلة' : lang === 'en' ? 'Add to Favorites' : 'Favorilere Ekle'}
            >
              <AnimatedHeartIcon active={isFavorite} burstKey={favBurstKey} size={16} />
            </button>
          )}
        </div>

        {/* Product Title — Legible Retail Scale */}
        <h3
          title={getProductName(product, lang)}
          className="text-[13px] sm:text-[14px] font-semibold text-zinc-900 line-clamp-2 leading-[1.45] mb-1.5 group-hover:text-orange-600 transition-colors duration-150 min-h-[2.9em] text-start"
        >
          {getProductName(product, lang)}
        </h3>

        {/* Quiet Inline Rating Metadata */}
        <div className="flex items-center gap-1.5 text-xs mb-2 min-h-[18px]">
          {ratingData?.count > 0 && (
            <>
              <i className="fas fa-star text-amber-500 text-[11px]" aria-hidden="true"></i>
              <span className="font-semibold text-zinc-800 font-mono tabular-nums">
                {ratingData.average.toFixed(1)}
              </span>
              <span className="text-zinc-500 font-mono tabular-nums">({ratingData.count})</span>
            </>
          )}
        </div>
      </div>

      {/* Price Baseline & Action */}
      <div className="pt-2.5 border-t border-zinc-100 mt-auto">
        <div className="flex items-baseline justify-start gap-2 mb-2.5 flex-wrap">
          {basePrice > 0 ? (
            <>
              <span dir="ltr" className="text-[14px] sm:text-[15.5px] font-bold text-zinc-900 font-mono tabular-nums">
                {formattedBase}
              </span>
              {displayOldPrice && displayOldPrice > basePrice && (
                <span dir="ltr" className="text-xs text-zinc-400 line-through font-mono tabular-nums">
                  {formattedOldPrice}
                </span>
              )}
            </>
          ) : (
            <span className="text-xs font-semibold text-zinc-600">
              {isAr ? 'حسب الطلب' : lang === 'en' ? 'Custom Quote' : 'Fiyat Sorun'}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleCartClick}
          className={`group/btn w-full h-10 px-3 rounded-xl border text-xs font-bold leading-none transition-all duration-150 active:scale-[0.98] cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap ${
            justAdded
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-zinc-50 hover:bg-orange-600 text-zinc-800 hover:text-white border-zinc-200 hover:border-orange-600'
          }`}
          title={isAr ? 'إضافة إلى السلة' : lang === 'en' ? 'Add to Cart' : 'Sepete Ekle'}
        >
          <AnimatedCartBagIcon checked={justAdded} triggerKey={cartTriggerKey} size={15} />
          <span>
            {justAdded
              ? (isAr ? 'تمت الإضافة' : lang === 'en' ? 'Added' : 'Eklendi')
              : requiresSpecs
                ? (isAr ? 'اختر المواصفات' : lang === 'en' ? 'Select Options' : 'Seçenekleri Gör')
                : (isAr ? 'إضافة للسلة' : lang === 'en' ? 'Add to Cart' : 'Sepete Ekle')}
          </span>
        </button>
      </div>
    </a>
  );
};

export default memo(ProductCard);
