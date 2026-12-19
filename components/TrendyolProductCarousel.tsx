import React from 'react';
import { Product, Lang } from '../types';
import { useCurrency } from '../CurrencyContext';
import { getProductDefaultImage, isPlaceholderImage } from '../utils/productImageHelper';
import { getOptimizedImageUrl, getResponsiveImageSrcSet } from '../utils/cloudinary';
import { useDraggableScroll, useHorizontalScrollArrows } from '../hooks/useDraggableScroll';
import { getProductRatingData } from '../ratings';
import { ProductPromoBadgesStack } from './ProductPromoBadge';
import { getProductUrl, isModifiedClick } from '../utils/urlRoutes';
import { getProductDisplayOldPrice } from '../utils/productPricingHelper';
import { getProductName } from '../translations';

interface TrendyolProductCarouselProps {
  title: string;
  products: Product[];
  lang: Lang;
  onOpenProductModal: (product: Product) => void;
  addToCart?: (item: any) => void;
  toggleFavorite?: (productId: string) => void;
  favorites?: string[];
  badgeType?: 'freeShipping' | 'fastDelivery' | 'coupon' | 'discount';
}

export const TrendyolProductCarousel: React.FC<TrendyolProductCarouselProps> = ({
  title,
  products,
  lang,
  onOpenProductModal,
  addToCart,
  toggleFavorite,
  favorites = [],
}) => {
  const { formatPrice } = useCurrency();
  const isAr = lang === 'ar';
  const scrollRef = useDraggableScroll<HTMLDivElement>();
  const { canScrollPrev, canScrollNext } = useHorizontalScrollArrows(scrollRef, [products?.length, lang]);

  const scroll = (direction: 'left' | 'right') => {
    if (scrollRef.current) {
      const scrollAmount = 320;
      scrollRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth',
      });
    }
  };

  if (!products || products.length === 0) return null;

  return (
    <div className="relative py-4 text-start group">
      {/* Carousel Title */}
      <div className="flex items-center justify-between mb-3 px-1">
        <h3 className="text-sm md:text-base font-black text-slate-800 flex items-center gap-2">
          <span>{title}</span>
        </h3>
      </div>

      {/* Floating Circular Arrow Buttons (Only shown when scrollable in that direction) */}
      {canScrollPrev && (
        <button
          type="button"
          onClick={() => scroll(isAr ? 'right' : 'left')}
          className="absolute start-0 top-1/2 -translate-y-1/2 -translate-x-3 rtl:translate-x-3 w-9 h-9 rounded-full bg-white border border-slate-300 shadow-md text-slate-700 hover:text-orange-600 hover:border-orange-500 hover:shadow-lg flex items-center justify-center z-20 transition duration-200 cursor-pointer"
          aria-label="Scroll previous"
        >
          <i className={`fas fa-chevron-${isAr ? 'right' : 'left'} text-xs`}></i>
        </button>
      )}

      {canScrollNext && (
        <button
          type="button"
          onClick={() => scroll(isAr ? 'left' : 'right')}
          className="absolute end-0 top-1/2 -translate-y-1/2 translate-x-3 rtl:-translate-x-3 w-9 h-9 rounded-full bg-white border border-slate-300 shadow-md text-slate-700 hover:text-orange-600 hover:border-orange-500 hover:shadow-lg flex items-center justify-center z-20 transition duration-200 cursor-pointer"
          aria-label="Scroll next"
        >
          <i className={`fas fa-chevron-${isAr ? 'left' : 'right'} text-xs`}></i>
        </button>
      )}

      {/* Scrollable Track */}
      <div
        ref={scrollRef}
        className="flex gap-3 overflow-x-auto pb-3 pt-1 snap-x scrollbar-none no-scrollbar px-1 select-none cursor-grab active:cursor-grabbing"
        style={{ scrollSnapType: 'x mandatory' }}
      >
        {products.map((p) => {
          const firstPricedVariant = Array.isArray(p.variants)
            ? p.variants.find((v) => typeof v.price === 'number' && v.price > 0)
            : undefined;
          const itemPrice =
            (firstPricedVariant && Number(firstPricedVariant.price)) ||
            Number(p.price) ||
            0;
          const oldPrice = getProductDisplayOldPrice(p, itemPrice) || 0;
          const isFav = favorites.some((f) => String(f) === String(p.id));
          const rating = getProductRatingData(p.id, lang, p);
          const productUrl = getProductUrl(p, lang);

          return (
            <a
              key={p.id}
              href={productUrl}
              className="w-[168px] sm:w-[192px] shrink-0 bg-white border border-slate-200/90 hover:border-orange-400/70 rounded-xl p-2.5 shadow-2xs hover:shadow-md transition duration-200 flex flex-col justify-between snap-start relative group/card cursor-pointer no-underline text-inherit"
              onClick={(e) => {
                if (isModifiedClick(e)) return;
                e.preventDefault();
                onOpenProductModal(p);
              }}
            >
              <div>
                {/* Product Thumbnail — Full-Bleed Square Frame */}
                <div className="aspect-square w-full p-0 rounded-lg bg-slate-100 overflow-hidden mb-2 relative">
                  <img
                    src={!isPlaceholderImage(p.image) ? getOptimizedImageUrl(getProductDefaultImage(p), { width: 380, quality: 'auto', crop: 'limit' }) : getProductDefaultImage(p)}
                    srcSet={!isPlaceholderImage(p.image) ? getResponsiveImageSrcSet(getProductDefaultImage(p), [240, 380, 560], { crop: 'limit' }) : undefined}
                    sizes="192px"
                    width={380}
                    height={380}
                    alt={getProductName(p, lang)}
                    onError={(e) => {
                      e.currentTarget.src = getProductDefaultImage(p);
                      e.currentTarget.onerror = null;
                    }}
                    className="w-full h-full object-cover object-center block group-hover/card:scale-105 transition duration-300"
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                  />

                  {/* Top-Start Synced Promotional Badges (Strictly Inside Image Bounds) */}
                  <div className="absolute top-2 start-2 z-10 max-w-[calc(100%-2.75rem)] pointer-events-none">
                    <ProductPromoBadgesStack product={p} lang={lang} size="sm" maxBadges={2} />
                  </div>

                  {/* Heart Favorite Button (Strictly Inside Image Bounds) */}
                  {toggleFavorite && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        toggleFavorite(p.id);
                      }}
                      className="absolute top-2 end-2 w-7 h-7 rounded-full bg-white/95 backdrop-blur-xs border border-slate-200 shadow-xs flex items-center justify-center text-slate-400 hover:text-rose-500 hover:scale-105 transition z-20 cursor-pointer"
                      title={isAr ? 'إضافة للمفضلة' : 'Favorilere Ekle'}
                    >
                      <i className={`${isFav ? 'fas text-rose-500' : 'far text-slate-400'} fa-heart text-xs`}></i>
                    </button>
                  )}
                </div>

                {/* Product Name */}
                <h4 className="text-xs font-bold text-slate-800 line-clamp-2 leading-snug mb-1.5 group-hover/card:text-orange-600 transition">
                  {getProductName(p, lang)}
                </h4>

                {/* Star Rating — shown only when product has reviews */}
                <div className="flex items-center gap-1 text-[10px] mb-1.5 min-h-[15px]">
                  {rating?.count > 0 && (
                    <>
                      <div className="flex text-amber-400">
                        <i className="fas fa-star text-[10px]"></i>
                      </div>
                      <span className="font-bold text-slate-800 text-[10px] font-mono">
                        {rating.average.toFixed(1)}
                      </span>
                      <span className="text-slate-400 text-[10px] font-mono">({rating.count})</span>
                    </>
                  )}
                </div>

                {/* Advantageous Price Badge (only if explicitly enabled on product) */}
                {Boolean(p.isAdvantageous) && (
                  <div className="mb-2">
                    <span className="inline-block text-[10px] font-bold text-orange-700 bg-orange-50 border border-orange-200/70 px-1.5 py-0.5 rounded leading-none">
                      {isAr ? 'سعر مميز وعرض خاص' : 'Avantajlı Ürün'}
                    </span>
                  </div>
                )}
              </div>

              {/* Price and Add button */}
              <div className="pt-1.5 border-t border-slate-100">
                <div className="flex items-baseline justify-start gap-1.5 mb-1.5">
                  {itemPrice > 0 ? (
                    <>
                      <span dir="ltr" className="text-xs sm:text-sm font-extrabold text-orange-600 font-mono">
                        {formatPrice(itemPrice)}
                      </span>
                      {oldPrice > itemPrice && (
                        <span dir="ltr" className="text-[10px] text-slate-400 line-through font-mono">
                          {formatPrice(oldPrice)}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-[11px] font-bold text-slate-500">
                      {isAr ? 'حسب الطلب' : 'Fiyat Sorun'}
                    </span>
                  )}
                </div>

                {addToCart && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (Array.isArray(p.variants) && p.variants.length > 0) {
                        onOpenProductModal(p);
                        return;
                      }
                      addToCart({
                        id: Date.now().toString(),
                        productId: p.id,
                        productName: getProductName(p, lang),
                        price: itemPrice,
                        quantity: 1,
                        image: p.image,
                      });
                    }}
                    className="w-full py-1 px-2 rounded-lg bg-orange-50 hover:bg-orange-600 text-orange-700 hover:text-white border border-orange-200 text-[10px] font-extrabold transition cursor-pointer flex items-center justify-center gap-1"
                  >
                    <i className="fas fa-shopping-cart text-[11px]"></i>
                    <span>{isAr ? 'إضافة إلى السلة' : 'Sepete Ekle'}</span>
                  </button>
                )}
              </div>
            </a>
          );
        })}
      </div>
    </div>
  );
};
