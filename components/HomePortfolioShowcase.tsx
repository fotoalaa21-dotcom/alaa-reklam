import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Lang, PortfolioItem, SiteConfig } from '../types';
import { listenToPortfolio, DEFAULT_PORTFOLIO_ITEMS } from '../firebaseService';
import { getOptimizedImageUrl, getResponsiveImageSrcSet } from '../utils/cloudinary';
import { NO_IMAGE_PLACEHOLDER_SVG } from '../utils/productImageHelper';
import { getPortfolioImageTransformStyle } from '../utils/portfolioImageTransform';

interface HomePortfolioShowcaseProps {
  lang: Lang;
  setPage: (page: string) => void;
  onSelectProduct?: (productId: string) => void;
  siteConfig?: SiteConfig;
}

const isLegacyStarterCmsItem = (it: any): boolean => {
  const url = String(it?.imageUrl || '');
  return (
    (it?.id === 'port_1' || it?.id === 'port_2') &&
    url.includes('images.unsplash.com')
  );
};

export const HomePortfolioShowcase: React.FC<HomePortfolioShowcaseProps> = ({ lang, setPage, siteConfig }) => {
  const [liveItems, setLiveItems] = useState<PortfolioItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<PortfolioItem | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const trackRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Array<HTMLElement | null>>([]);
  const isUserScrollingRef = useRef(false);

  useEffect(() => {
    const unsubscribe = listenToPortfolio((data) => {
      setLiveItems(Array.isArray(data) ? data : []);
    });
    return () => unsubscribe();
  }, []);

  const items = useMemo<PortfolioItem[]>(() => {
    // 1. Prioritize real featured items from Firestore 'portfolio' collection (fallback to all live items if none flagged)
    if (liveItems.length > 0) {
      const featuredItems = liveItems.filter((it) => Boolean(it?.featured));
      return featuredItems.length > 0 ? featuredItems : liveItems;
    }

    // 2. Fallback to custom CMS items only if portfolio collection was emptied
    const cmsItems = Array.isArray(siteConfig?.portfolio?.items)
      ? siteConfig.portfolio.items.filter((it: any) => !isLegacyStarterCmsItem(it))
      : [];

    if (cmsItems.length > 0) {
      return cmsItems.map((it: any, idx: number) => ({
        id: it.id || `cms-port-${idx}`,
        titleAr: it.titleAr || '',
        titleTr: it.titleTr || it.titleAr || '',
        descAr: it.descAr || '',
        descTr: it.descTr || it.descAr || '',
        imageUrl: it.imageUrl || DEFAULT_PORTFOLIO_ITEMS[idx % DEFAULT_PORTFOLIO_ITEMS.length].imageUrl,
        category: it.category || 'signage',
        tags: Array.isArray(it.tags) ? it.tags : [],
        featured: Boolean(it.featured ?? idx < 3),
        clientName: it.clientName || '',
        createdAt: it.createdAt || new Date().toISOString().slice(0, 10),
      }));
    }

    // 3. Guaranteed fallback to official portfolio showcase items so the section never disappears
    return DEFAULT_PORTFOLIO_ITEMS;
  }, [liveItems, siteConfig?.portfolio?.items]);

  const displayItems = useMemo(() => items.slice(0, 10), [items]);
  const totalItems = displayItems.length;

  // Scroll smoothly inside the horizontal track ONLY (never hijacks vertical scroll, works in RTL & LTR)
  const scrollToIndex = useCallback(
    (index: number) => {
      const track = trackRef.current;
      if (!track || totalItems === 0) return;
      const safeIdx = ((index % totalItems) + totalItems) % totalItems;
      const card = cardRefs.current[safeIdx];
      setActiveIndex(safeIdx);
      if (!card) return;

      const trackRect = track.getBoundingClientRect();
      const cardRect = card.getBoundingClientRect();
      const isRtl = document.documentElement.dir === 'rtl' || lang === 'ar';

      const delta = isRtl
        ? cardRect.right - trackRect.right
        : cardRect.left - trackRect.left;

      track.scrollTo({
        left: track.scrollLeft + delta,
        behavior: 'smooth',
      });
    },
    [totalItems, lang]
  );

  // Auto-slide every 3.8 seconds (respecting prefers-reduced-motion, pauses on hover/touch/modal)
  useEffect(() => {
    if (totalItems <= 1 || isPaused || selectedItem) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const timer = window.setInterval(() => {
      if (isUserScrollingRef.current) return;
      setActiveIndex((prev) => {
        const next = (prev + 1) % totalItems;
        const track = trackRef.current;
        const card = cardRefs.current[next];
        if (track && card) {
          const trackRect = track.getBoundingClientRect();
          const cardRect = card.getBoundingClientRect();
          const isRtl = document.documentElement.dir === 'rtl' || lang === 'ar';
          const delta = isRtl
            ? cardRect.right - trackRect.right
            : cardRect.left - trackRect.left;
          track.scrollTo({
            left: track.scrollLeft + delta,
            behavior: 'smooth',
          });
        }
        return next;
      });
    }, 3800);

    return () => window.clearInterval(timer);
  }, [totalItems, isPaused, selectedItem, lang]);

  // Sync active dot when the user manually swipes or scrolls
  const handleTrackScroll = useCallback(() => {
    const track = trackRef.current;
    if (!track || totalItems === 0) return;
    const trackRect = track.getBoundingClientRect();
    const isRtl = document.documentElement.dir === 'rtl' || lang === 'ar';

    let closestIdx = 0;
    let closestDist = Infinity;

    for (let i = 0; i < totalItems; i++) {
      const card = cardRefs.current[i];
      if (!card) continue;
      const cardRect = card.getBoundingClientRect();
      const dist = isRtl
        ? Math.abs(cardRect.right - trackRect.right)
        : Math.abs(cardRect.left - trackRect.left);
      if (dist < closestDist) {
        closestDist = dist;
        closestIdx = i;
      }
    }
    setActiveIndex(closestIdx);
  }, [totalItems, lang]);

  if (totalItems === 0) return null;

  const getCategoryLabel = (category?: string) => {
    switch (category) {
      case 'signage':
        return lang === 'ar' ? 'لوحات وواجهات' : lang === 'en' ? 'Signage & Facades' : 'Tabela & Cephe';
      case 'printing':
        return lang === 'ar' ? 'مطبوعات تجارية' : lang === 'en' ? 'Commercial Printing' : 'Kurumsal Baskı';
      case 'vehicles':
        return lang === 'ar' ? 'تغليف مركبات' : lang === 'en' ? 'Vehicle Wraps' : 'Araç Giydirme';
      case 'packaging':
        return lang === 'ar' ? 'علب وتغليف' : lang === 'en' ? 'Packaging' : 'Ambalaj & Kutu';
      default:
        return lang === 'ar' ? 'مشروع منفذ' : lang === 'en' ? 'Completed Project' : 'Gerçek Proje';
    }
  };

  return (
    <section
      className="py-14 md:py-20 bg-[#fafafa] text-zinc-900 border-t border-zinc-200/80 overflow-hidden"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={() => {
        setIsPaused(true);
        isUserScrollingRef.current = true;
      }}
      onTouchEnd={() => {
        window.setTimeout(() => {
          isUserScrollingRef.current = false;
          setIsPaused(false);
        }, 2500);
      }}
    >
      <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-10">
        {/* Clean Editorial Section Header */}
        <div className="flex flex-col items-center text-center gap-1.5 max-w-2xl mx-auto mb-8 md:mb-10">
          <p className="text-xs font-semibold text-orange-600">
            {lang === 'ar' ? 'معرض الأعمال المنفذة' : lang === 'en' ? 'Selected Showcase' : 'Seçkin Referanslar'}
          </p>
          <h2 className="text-2xl md:text-3xl font-extrabold text-zinc-950 tracking-tight leading-snug text-balance">
            {lang === 'ar' ? 'بعض من أعمالنا' : lang === 'en' ? 'Some of Our Work' : 'Bazı Çalışmalarımız'}
          </h2>
        </div>

        {/* Auto-Sliding Full-Bleed Vertical Card Carousel */}
        <div className="relative group/carousel">
          {/* Desktop Navigation Arrows */}
          {totalItems > 1 && (
            <>
              <button
                type="button"
                onClick={() => scrollToIndex(activeIndex - 1)}
                aria-label={lang === 'ar' ? 'السابق' : lang === 'en' ? 'Previous' : 'Önceki'}
                className="hidden md:flex absolute top-1/2 -translate-y-1/2 ltr:-left-4 rtl:-right-4 z-20 w-11 h-11 rounded-full bg-white/95 hover:bg-zinc-950 text-zinc-800 hover:text-white border border-zinc-200 shadow-lg items-center justify-center transition-all duration-200 cursor-pointer opacity-0 group-hover/carousel:opacity-100 focus-visible:opacity-100"
              >
                <i className={`fas ${lang === 'ar' ? 'fa-chevron-right' : 'fa-chevron-left'} text-xs`}></i>
              </button>
              <button
                type="button"
                onClick={() => scrollToIndex(activeIndex + 1)}
                aria-label={lang === 'ar' ? 'التالي' : lang === 'en' ? 'Next' : 'Sonraki'}
                className="hidden md:flex absolute top-1/2 -translate-y-1/2 ltr:-right-4 rtl:-left-4 z-20 w-11 h-11 rounded-full bg-white/95 hover:bg-zinc-950 text-zinc-800 hover:text-white border border-zinc-200 shadow-lg items-center justify-center transition-all duration-200 cursor-pointer opacity-0 group-hover/carousel:opacity-100 focus-visible:opacity-100"
              >
                <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-xs`}></i>
              </button>
            </>
          )}

          {/* Horizontal Scroll-Snap Carousel Track (3 Full Tall Cards on Desktop) */}
          <div
            ref={trackRef}
            onScroll={handleTrackScroll}
            className="flex gap-4 sm:gap-5 overflow-x-auto snap-x snap-mandatory scroll-smooth no-scrollbar pb-2"
          >
            {displayItems.map((item, idx) => {
              const title = lang === 'ar' ? item.titleAr : item.titleTr || item.titleAr;
              const desc = lang === 'ar' ? item.descAr : item.descTr || item.descAr;
              const isLocalAsset = typeof item.imageUrl === 'string' && !item.imageUrl.startsWith('http');

              return (
                <article
                  key={item.id}
                  ref={(el) => {
                    cardRefs.current[idx] = el;
                  }}
                  onClick={() => setSelectedItem(item)}
                  className="group relative shrink-0 snap-start w-[85%] sm:w-[47%] lg:w-[calc((100%-40px)/3)] h-[400px] sm:h-[440px] lg:h-[470px] rounded-[24px] overflow-hidden bg-zinc-200 border border-zinc-200/80 shadow-xs hover:shadow-xl transition-all duration-300 cursor-pointer select-none"
                >
                  {/* Full-Bleed Vertical Background Photo */}
                  <img
                    src={isLocalAsset ? item.imageUrl : getOptimizedImageUrl(item.imageUrl, { width: 800, quality: 'auto' })}
                    srcSet={isLocalAsset ? undefined : getResponsiveImageSrcSet(item.imageUrl, [480, 768, 1080])}
                    sizes="(max-width: 640px) 85vw, (max-width: 1024px) 47vw, 32vw"
                    width={600}
                    height={800}
                    alt={title}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = NO_IMAGE_PLACEHOLDER_SVG;
                    }}
                    style={getPortfolioImageTransformStyle(item)}
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                    loading="lazy"
                    decoding="async"
                  />

                  {/* Subtle Measured Bottom Scrim */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent pointer-events-none" />

                  {/* Floating Frosted-White Text Overlay Box at Bottom */}
                  <div className="absolute bottom-3.5 inset-x-3.5 rounded-[18px] bg-white/92 backdrop-blur-md p-4 sm:p-5 border border-white/80 shadow-[0_8px_28px_rgba(0,0,0,0.12)] transition-transform duration-300 ease-out group-hover:-translate-y-1 text-start">
                    <h3 className="font-extrabold text-sm sm:text-base text-zinc-950 group-hover:text-orange-600 transition-colors duration-200 leading-snug line-clamp-1">
                      {title}
                    </h3>
                    {desc && (
                      <p className="text-xs sm:text-[13px] text-zinc-700 leading-relaxed line-clamp-2 mt-1.5 font-medium">
                        {desc}
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        {/* Interactive Carousel Pagination Dots (Elongated Active Indicator + Clean Dots) */}
        {totalItems > 1 && (
          <div className="mt-6 flex items-center justify-center gap-2" role="tablist" aria-label="Portfolio slides">
            {displayItems.map((item, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-label={`${idx + 1} / ${totalItems}`}
                  onClick={() => scrollToIndex(idx)}
                  className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                    isActive
                      ? 'w-7 bg-orange-500'
                      : 'w-2 bg-zinc-300 hover:bg-zinc-400'
                  }`}
                />
              );
            })}
          </div>
        )}

        {/* Centered View All Projects Button */}
        <div className="mt-7 flex justify-center">
          <button
            type="button"
            onClick={() => setPage('portfolio')}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white hover:bg-zinc-900 text-zinc-900 hover:text-white border border-zinc-300 hover:border-zinc-900 text-xs sm:text-sm font-semibold transition-colors duration-150 cursor-pointer whitespace-nowrap shadow-2xs"
          >
            <span>{lang === 'ar' ? 'عرض كل الأعمال' : lang === 'en' ? 'View All Projects' : 'Tüm Projeleri İncele'}</span>
            <i className={`fas ${lang === 'ar' ? 'fa-arrow-left' : 'fa-arrow-right'} text-xs`}></i>
          </button>
        </div>
      </div>

      {/* Detail Lightbox Modal */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-[999999] bg-zinc-950/70 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6"
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="bg-white border border-zinc-200 rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl relative my-auto max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedItem(null)}
              aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
              className="absolute top-3.5 ltr:right-3.5 rtl:left-3.5 z-20 w-9 h-9 rounded-lg bg-white/95 border border-zinc-200 text-zinc-700 hover:text-zinc-950 flex items-center justify-center text-base shadow-sm cursor-pointer transition-colors"
            >
              <i className="fas fa-times text-sm"></i>
            </button>

            <div className="relative aspect-[16/10] bg-zinc-100">
              <img
                src={
                  typeof selectedItem.imageUrl === 'string' && !selectedItem.imageUrl.startsWith('http')
                    ? selectedItem.imageUrl
                    : getOptimizedImageUrl(selectedItem.imageUrl, { width: 1200, quality: 'auto' })
                }
                width={1200}
                height={750}
                alt={lang === 'ar' ? selectedItem.titleAr : selectedItem.titleTr}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = NO_IMAGE_PLACEHOLDER_SVG;
                }}
                style={getPortfolioImageTransformStyle(selectedItem)}
                className="w-full h-full object-contain"
                loading="lazy"
                decoding="async"
              />
            </div>

            <div className="p-6 space-y-3 overflow-y-auto flex-1 custom-scrollbar text-start">
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 font-medium">
                <span className="text-orange-600 font-semibold">{getCategoryLabel(selectedItem.category)}</span>
                {selectedItem.clientName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{selectedItem.clientName}</span>
                  </>
                )}
              </div>

              <h3 className="text-lg md:text-xl font-bold text-zinc-950">
                {lang === 'ar' ? selectedItem.titleAr : selectedItem.titleTr}
              </h3>

              <p className="text-zinc-600 text-sm leading-relaxed">
                {lang === 'ar' ? selectedItem.descAr : selectedItem.descTr}
              </p>

              {selectedItem.tags && selectedItem.tags.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1 text-xs text-zinc-500">
                  {selectedItem.tags.map((tag, idx) => (
                    <span key={idx}>#{tag}</span>
                  ))}
                </div>
              )}

              <div className="pt-4 flex items-center justify-end border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="px-5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white font-semibold text-xs transition-colors cursor-pointer"
                >
                  {lang === 'ar' ? 'إغلاق' : lang === 'en' ? 'Close' : 'Kapat'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
