import React from 'react';
import { Clock, Trash2 } from 'lucide-react';
import type { Lang, Product } from '../types';
import { useCurrency } from '../CurrencyContext';
import { getProductName, tr } from '../translations';
import { getProductDefaultImage, NO_IMAGE_PLACEHOLDER_SVG } from '../utils/productImageHelper';
import { useRecentlyViewed } from '../hooks/useRecentlyViewed';
import { useDraggableScroll } from '../hooks/useDraggableScroll';

interface RecentlyViewedSectionProps {
  products: Product[];
  lang: Lang;
  onSelectProduct: (product: Product) => void;
  excludeProductId?: string | null;
  minItems?: number;
}

function getDisplayPriceTry(product: Product): number {
  const base = Number(product.price || 0);
  if (base > 0) return base;
  const variants = (product as any).variants;
  if (Array.isArray(variants) && variants.length > 0) {
    const prices = variants
      .map((v: any) => Number(v?.price || 0))
      .filter((n: number) => Number.isFinite(n) && n > 0);
    if (prices.length > 0) return Math.min(...prices);
  }
  return 0;
}

export const RecentlyViewedSection: React.FC<RecentlyViewedSectionProps> = React.memo(
  ({ products, lang, onSelectProduct, excludeProductId, minItems = 2 }) => {
    const { items, clearHistory } = useRecentlyViewed(products, excludeProductId);
    const { formatPrice } = useCurrency();
    const scrollRef = useDraggableScroll<HTMLDivElement>();

    if (items.length < minItems) {
      return null;
    }

    const heading = tr('شاهدته مؤخراً', 'Son İnceledikleriniz', 'Recently Viewed', lang);
    const clearLabel = tr('مسح السجل', 'Geçmişi Temizle', 'Clear history', lang);
    const quotePriceLabel = tr('حسب المقاس', 'Ölçüye Göre', 'Custom Quote', lang);

    return (
      <section
        aria-label={heading}
        className="w-full py-5 sm:py-6 bg-[#fafafa] border-b border-zinc-200/80"
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm sm:text-base font-extrabold text-zinc-900 flex items-center gap-2">
              <span className="w-7 h-7 rounded-xl bg-orange-50 border border-orange-200 text-orange-600 flex items-center justify-center shrink-0">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
              <span>{heading}</span>
            </h2>

            <button
              type="button"
              onClick={clearHistory}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-zinc-600 hover:text-rose-700 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition-colors cursor-pointer"
              aria-label={clearLabel}
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{clearLabel}</span>
            </button>
          </div>

          <div
            ref={scrollRef}
            className="flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-1 cursor-grab active:cursor-grabbing select-none"
          >
            {items.map((product) => {
              const name = getProductName(product, lang);
              const imgSrc = getProductDefaultImage(product);
              const priceTry = getDisplayPriceTry(product);

              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => onSelectProduct(product)}
                  className="group shrink-0 w-36 sm:w-44 bg-white hover:bg-white rounded-2xl border border-zinc-200 hover:border-orange-500/70 p-2.5 text-start flex flex-col justify-between gap-2 transition-all hover:-translate-y-0.5 shadow-2xs hover:shadow-sm cursor-pointer"
                >
                  <div className="w-full aspect-square rounded-xl overflow-hidden bg-zinc-50 border border-zinc-100">
                    <img
                      src={imgSrc}
                      alt={name}
                      loading="lazy"
                      decoding="async"
                      draggable={false}
                      onError={(e) => {
                        const img = e.currentTarget;
                        if (img.src !== NO_IMAGE_PLACEHOLDER_SVG) {
                          img.src = NO_IMAGE_PLACEHOLDER_SVG;
                        }
                      }}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>

                  <div className="space-y-1 flex-1 flex flex-col justify-between">
                    <p className="text-xs font-bold text-zinc-900 line-clamp-2 leading-snug group-hover:text-orange-600 transition-colors">
                      {name}
                    </p>
                    <p className="text-xs font-extrabold text-orange-600 tabular-nums">
                      {priceTry > 0 ? (
                        <bdi dir="ltr">{formatPrice(priceTry)}</bdi>
                      ) : (
                        <span className="text-[11px] font-bold text-zinc-600">{quotePriceLabel}</span>
                      )}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    );
  }
);

RecentlyViewedSection.displayName = 'RecentlyViewedSection';
export default RecentlyViewedSection;
