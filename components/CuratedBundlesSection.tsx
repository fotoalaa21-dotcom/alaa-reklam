import React, { useState, useEffect, useMemo, useRef } from 'react';
import { CuratedBundle, Product, CartItem, Lang } from '../types';
import { useCurrency } from '../CurrencyContext';
import { listenToCuratedBundles, calculateBundlePricing } from '../utils/curatedBundles';
import { PRODUCTS_DB } from '../constants';
import { useHorizontalScrollArrows } from '../hooks/useDraggableScroll';
import { getProductDefaultImage, getSafeImageSrc } from '../utils/productImageHelper';
import { getOptimizedImageUrl } from '../utils/cloudinary';
import { localizeUnitNoteString } from '../utils/productSpecs';
import { formatUnitsLtr, getProductName } from '../translations';
const bundleSignageImg = 'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-led-signage.png';
const bundlePackagingImg = 'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-luxury-packaging.png';
const bundlePrintImg = 'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-offset-print.png';
const bundleFleetImg = 'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-fleet-wrap.png';

interface CuratedBundlesSectionProps {
  lang: Lang;
  allProducts?: Product[];
  addToCart?: (item: CartItem) => void;
  onOpenProductModal?: (product: Product) => void;
  className?: string;
  titleOverride?: string;
}

export const CuratedBundlesSection: React.FC<CuratedBundlesSectionProps> = ({
  lang,
  allProducts = PRODUCTS_DB,
  addToCart,
  onOpenProductModal,
  className = '',
  titleOverride
}) => {
  const { formatPrice } = useCurrency();
  const isAr = lang === 'ar';

  const [bundles, setBundles] = useState<CuratedBundle[]>([]);
  const [selectedBundle, setSelectedBundle] = useState<CuratedBundle | null>(null);
  const [addedSuccessBundleId, setAddedSuccessBundleId] = useState<string | null>(null);

  // Subscribe to real-time curated bundles
  useEffect(() => {
    const unsub = listenToCuratedBundles((fetched) => {
      setBundles(fetched.filter(b => b.isActive !== false));
    });
    return () => unsub();
  }, []);

  // Compute pricing for selected bundle modal
  const bundlePricing = useMemo(() => {
    if (!selectedBundle) return null;
    return calculateBundlePricing(selectedBundle, allProducts);
  }, [selectedBundle, allProducts]);

  // Handle adding all items in the bundle to cart with discounted pricing
  const handleAddBundleToCart = (bundle: CuratedBundle) => {
    if (!addToCart) return;

    const pricing = calculateBundlePricing(bundle, allProducts);
    const discountFactor = 1 - ((bundle.discountPercent || 15) / 100);

    pricing.includedProducts.forEach((p, idx) => {
      const basePrice = Number(p.price) || (p.variants && p.variants[0]?.price) || 250;
      const effectivePrice = Math.round(basePrice * discountFactor);

      const cartItem: CartItem = {
        id: `BUNDLE-${bundle.id}-${p.id}-${Date.now()}-${idx}`,
        productId: p.id,
        productName: getProductName(p, lang),
        price: effectivePrice,
        unitPrice: effectivePrice,
        quantity: 1,
        note: isAr 
          ? `ضمن ${bundle.titleAr} (خصم ${bundle.discountPercent || 15}%)`
          : `${bundle.titleTr} Dahilinde (%${bundle.discountPercent || 15} İndirimli)`,
        image: p.image || bundle.previewImages[idx % bundle.previewImages.length]
      };

      addToCart(cartItem);
    });

    setAddedSuccessBundleId(bundle.id);
    setTimeout(() => {
      setAddedSuccessBundleId(null);
      setSelectedBundle(null);
    }, 1200);
  };

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const { canScrollPrev, canScrollNext } = useHorizontalScrollArrows(scrollRef, [bundles?.length, lang]);

  const scroll = (direction: 'left' | 'right') => {
    if (scrollRef.current) {
      const scrollAmount = 340;
      scrollRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth',
      });
    }
  };

  if (!bundles || bundles.length === 0) return null;

  return (
    <div className={`bg-brand-soft border border-brand-border rounded-2xl p-4 md:p-5 text-start relative group ${className}`}>
      {/* Section Header - Exact Trendyol style */}
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
          {titleOverride || (isAr ? 'مجموعات قد تعجبك' : lang === 'en' ? 'Curated Profession Bundles' : 'Beğenebileceğiniz Koleksiyonlar')}
        </h3>
      </div>

      {/* Floating Circular Navigation Arrow Buttons (< and >) */}
      {canScrollPrev && (
        <button
          type="button"
          onClick={() => scroll(isAr ? 'right' : 'left')}
          className="absolute start-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white border border-slate-300 shadow-md text-slate-700 hover:text-orange-600 hover:border-orange-500 hover:shadow-lg flex items-center justify-center z-20 transition duration-200 cursor-pointer"
          aria-label="Scroll previous"
        >
          <i className={`fas fa-chevron-${isAr ? 'right' : 'left'} text-xs`}></i>
        </button>
      )}

      {canScrollNext && (
        <button
          type="button"
          onClick={() => scroll(isAr ? 'left' : 'right')}
          className="absolute end-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white border border-slate-300 shadow-md text-slate-700 hover:text-orange-600 hover:border-orange-500 hover:shadow-lg flex items-center justify-center z-20 transition duration-200 cursor-pointer"
          aria-label="Scroll next"
        >
          <i className={`fas fa-chevron-${isAr ? 'left' : 'right'} text-xs`}></i>
        </button>
      )}

      {/* Horizontal Scrollable Carousel */}
      <div 
        ref={scrollRef}
        className="flex gap-4 overflow-x-auto pb-2 pt-1 snap-x scrollbar-none no-scrollbar px-1"
        style={{ scrollSnapType: 'x mandatory' }}
      >
        {bundles.map((bundle) => {
          const pricing = calculateBundlePricing(bundle, allProducts);
          const realProductImages = pricing.includedProducts.map(p => p.image).filter((img): img is string => Boolean(img && img.trim() !== ''));
          const defaultFallbackImages = [
            bundlePrintImg,
            bundlePackagingImg,
            bundleSignageImg,
            bundleFleetImg
          ];
          const images = Array.from({ length: 4 }, (_, idx) => realProductImages[idx] || bundle.previewImages?.[idx] || defaultFallbackImages[idx]);

          const count = bundle.productsCount || (bundle.productSkus?.length) || 4;

          return (
            <div
              key={bundle.id}
              className="w-[260px] sm:w-[285px] shrink-0 bg-white border border-slate-200/90 rounded-2xl p-3 shadow-xs hover:shadow-md transition-all duration-300 flex flex-col justify-between snap-start group/card relative"
            >
              <div>
                {/* 4-Thumbnails Collage (2x2 Grid) */}
                <div 
                  onClick={() => setSelectedBundle(bundle)}
                  className="grid grid-cols-2 gap-1 rounded-xl overflow-hidden bg-slate-50 p-1 border border-slate-200/60 cursor-pointer relative"
                >
                  {images.map((img, idx) => (
                    <div key={idx} className="aspect-square rounded-lg overflow-hidden bg-slate-100 relative">
                      <img
                        src={getOptimizedImageUrl(getSafeImageSrc(img), { width: 260, quality: 'auto', crop: 'limit' })}
                        width={260}
                        height={260}
                        alt="Bundle Product Thumbnail"
                        className="w-full h-full object-cover group-hover/card:scale-105 transition duration-300"
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                  ))}

                  {/* Discount / Badge Pill Floating */}
                  {(bundle.badgeAr || bundle.discountPercent) && (
                    <div className="absolute top-2.5 end-2.5 bg-red-600 text-white text-[9.5px] font-black px-2 py-0.5 rounded-full shadow-md flex items-center gap-1">
                      <i className="fas fa-tags text-[11px]"></i>
                      <span>{formatUnitsLtr(isAr ? (bundle.badgeAr || `وفر ${bundle.discountPercent}%`) : (bundle.badgeTr || `%${bundle.discountPercent} İndirim`))}</span>
                    </div>
                  )}
                </div>

                {/* Bundle Title */}
                <div className="mt-2.5 mb-2 text-center">
                  <h4 
                    onClick={() => setSelectedBundle(bundle)}
                    className="font-bold text-xs sm:text-sm text-slate-800 hover:text-orange-600 transition cursor-pointer line-clamp-1"
                  >
                    {formatUnitsLtr(isAr ? bundle.titleAr : bundle.titleTr)}
                  </h4>
                </div>
              </div>

              {/* Exact Trendyol Button: عرض المجموعة • X من المنتجات > */}
              <div className="pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSelectedBundle(bundle)}
                  className="w-full py-2 px-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 hover:border-orange-500 text-slate-700 hover:text-orange-600 text-xs font-black transition duration-200 flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
                >
                  <span>
                    {isAr 
                      ? `عرض المجموعة • ${count} من المنتجات` 
                      : lang === 'en'
                        ? `View Bundle • ${count} Items`
                        : `Koleksiyonu Gör • ${count} Ürün`}
                  </span>
                  <i className={`fas fa-chevron-${isAr ? 'left' : 'right'} text-[10px]`}></i>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal: Curated Bundle Showcase & 1-Click Purchase */}
      {selectedBundle && bundlePricing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
          <div 
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-2xl w-full border border-slate-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col text-start animate-scale-in"
          >
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-950 text-white p-5 flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="bg-orange-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full">
                    {isAr ? 'باقة مجمعة موفرة' : lang === 'en' ? 'Special Value Bundle' : 'Özel İndirimli Paket'}
                  </span>
                  <span className="text-xs text-orange-300 font-bold">
                    {isAr ? `توفير ${bundlePricing.savingsAmount} TL` : lang === 'en' ? `Save ${bundlePricing.savingsAmount} TL` : `${bundlePricing.savingsAmount} TL Tasarruf`}
                  </span>
                </div>
                <h3 className="text-lg font-black text-white">
                  {formatUnitsLtr(isAr ? selectedBundle.titleAr : selectedBundle.titleTr)}
                </h3>
                <p className="text-xs text-slate-300 mt-1">
                  {formatUnitsLtr(isAr ? selectedBundle.descAr : selectedBundle.descTr)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBundle(null)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            {/* Modal Body: Included Products List */}
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              <span className="text-xs font-black text-slate-800 block">
                {isAr ? '📦 المنتجات المتضمنة في هذه الباقة:' : '📦 Bu Paketteki Ürünler:'}
              </span>

              <div className="space-y-2.5">
                {bundlePricing.includedProducts.map((prod, idx) => {
                  const prodPrice = Number(prod.price) || (prod.variants && prod.variants[0]?.price) || 250;
                  const discountedProdPrice = Math.round(prodPrice * (1 - (selectedBundle.discountPercent || 15) / 100));
                  const realImg = getSafeImageSrc(
                    prod.image?.trim() || selectedBundle.previewImages?.[idx]?.trim(),
                    getProductDefaultImage(prod)
                  );

                  return (
                    <div
                      key={prod.id + idx}
                      onClick={() => {
                        if (onOpenProductModal) {
                          setSelectedBundle(null);
                          onOpenProductModal(prod);
                        }
                      }}
                      className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200/80 hover:bg-orange-50/60 hover:border-orange-200 transition cursor-pointer group"
                    >
                      <div className="flex items-center gap-3">
                        <img
                          src={getOptimizedImageUrl(realImg, { width: 120, quality: 'auto', crop: 'limit' })}
                          width={96}
                          height={96}
                          alt={getProductName(prod, lang)}
                          loading="lazy"
                          decoding="async"
                          className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0 group-hover:scale-105 transition"
                          referrerPolicy="no-referrer"
                        />
                        <div>
                          <h5 className="font-extrabold text-xs text-slate-900 group-hover:text-orange-600 transition">
                            {getProductName(prod, lang)}
                          </h5>
                          <span className="text-[10px] text-slate-500 font-mono flex items-center gap-1.5 mt-0.5">
                            <span>SKU: {prod.id}</span>
                            <span>•</span>
                            <span>{localizeUnitNoteString(prod.unitNote || '1 Adet', lang)}</span>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <div dir="ltr" className="text-end">
                          <span className="text-[10px] text-slate-400 line-through block font-mono">
                            {formatPrice(prodPrice)}
                          </span>
                          <span className="text-xs font-black text-orange-600 font-mono">
                            {formatPrice(discountedProdPrice)}
                          </span>
                        </div>

                        {onOpenProductModal && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedBundle(null);
                              onOpenProductModal(prod);
                            }}
                            className="p-2 rounded-xl bg-white border border-slate-200 group-hover:border-orange-500 group-hover:text-orange-600 text-slate-600 text-[11px] font-bold transition cursor-pointer shadow-2xs"
                            title={isAr ? 'عرض تفاصيل المنتج' : 'Ürün detayını gör'}
                          >
                            <i className="fas fa-eye"></i>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Total Price & Savings Banner */}
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <span className="text-xs font-black text-emerald-900 block">
                    {isAr ? 'إجمالي سعر الباقة مع الخصم:' : 'İndirimli Paket Toplamı:'}
                  </span>
                  <span className="text-[11px] text-emerald-700 font-medium">
                    {isAr 
                      ? `تم تطبيق خصم الباقة المجمعة (${bundlePricing.discountPercent}%) بنجاح.` 
                      : `%${bundlePricing.discountPercent} paket indirimi uygulandı.`}
                  </span>
                </div>
                <div dir="ltr" className="text-end">
                  <span className="text-xs text-slate-400 line-through block font-mono">
                    {formatPrice(bundlePricing.totalOriginalPrice)}
                  </span>
                  <span className="text-xl font-black text-emerald-700 font-mono">
                    {formatPrice(bundlePricing.discountedPrice)}
                  </span>
                </div>
              </div>
            </div>

            {/* Modal Footer Actions */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setSelectedBundle(null)}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200/80 transition cursor-pointer"
              >
                {isAr ? 'إغلاق' : 'Kapat'}
              </button>

              <button
                type="button"
                onClick={() => handleAddBundleToCart(selectedBundle)}
                disabled={addedSuccessBundleId === selectedBundle.id}
                className="bg-orange-600 hover:bg-orange-700 disabled:bg-emerald-600 text-white font-black text-xs px-5 py-2.5 rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer"
              >
                {addedSuccessBundleId === selectedBundle.id ? (
                  <>
                    <i className="fas fa-check"></i>
                    <span>{isAr ? 'تمت إضافة جميع منتجات الباقة للسلة!' : 'Tüm Ürünler Sepete Eklendi!'}</span>
                  </>
                ) : (
                  <>
                    <i className="fas fa-shopping-cart"></i>
                    <span>
                      {isAr 
                        ? `إضافة الباقة بالكامل للسلة (${formatPrice(bundlePricing.discountedPrice)})`
                        : `Paketi Sepete Ekle (${formatPrice(bundlePricing.discountedPrice)})`}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
