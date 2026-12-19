import React, { useState, useEffect, useMemo } from 'react';
import { Lang, PortfolioItem } from '../types';
import { listenToPortfolio, DEFAULT_PORTFOLIO_ITEMS } from '../firebaseService';
import { getOptimizedImageUrl, getResponsiveImageSrcSet } from '../utils/cloudinary';
import { NO_IMAGE_PLACEHOLDER_SVG } from '../utils/productImageHelper';
import { getPortfolioImageTransformStyle } from '../utils/portfolioImageTransform';
import SEOHelmet from './SEOHelmet';

interface PortfolioGalleryProps {
  lang: Lang;
  setPage?: (page: string) => void;
  onSelectProduct?: (productId: string) => void;
}

export const PortfolioGallery: React.FC<PortfolioGalleryProps> = ({ lang, setPage }) => {
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const pick = (ar: string, tr: string, en: string) => (isAr ? ar : isEn ? en : tr);

  const [items, setItems] = useState<PortfolioItem[]>(DEFAULT_PORTFOLIO_ITEMS);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeModalIndex, setActiveModalIndex] = useState<number | null>(null);

  useEffect(() => {
    const unsubscribe = listenToPortfolio((data) => {
      setItems(Array.isArray(data) && data.length > 0 ? data : DEFAULT_PORTFOLIO_ITEMS);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const categories = useMemo(
    () => [
      { id: 'all', label: pick('جميع الأعمال', 'Tüm Çalışmalar', 'All Projects') },
      { id: 'signage', label: pick('لوحات وواجهات', 'Tabela & Cephe', 'Signage & Facades') },
      { id: 'vehicles', label: pick('تغليف مركبات', 'Araç Giydirme', 'Vehicle Wraps') },
      { id: 'packaging', label: pick('علب وأكياس', 'Ambalaj & Kutu', 'Packaging') },
      { id: 'printing', label: pick('مطبوعات تجارية', 'Kurumsal Baskı', 'Commercial Print') },
      { id: 'gifts', label: pick('هدايا ودروع', 'Plaket & Promosyon', 'Corporate Gifts') },
      { id: 'other', label: pick('معارض وإكسسوارات', 'Fuar & Stant', 'Displays & Stands') },
    ],
    [lang]
  );

  // Show 'all' plus categories that have items (or the 4 core showcase categories)
  const visibleCategories = useMemo(() => {
    const populated = new Set<string>(items.map((it) => it.category));
    const core = new Set<string>(['all', 'signage', 'vehicles', 'packaging', 'printing']);
    return categories.filter((c) => core.has(c.id) || populated.has(c.id));
  }, [categories, items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return items.filter((item) => {
      const matchesCategory = selectedCategory === 'all' || item.category === selectedCategory;
      if (!matchesCategory) return false;
      if (!q) return true;

      const title = (isAr ? item.titleAr : item.titleTr || item.titleAr) || '';
      const desc = (isAr ? item.descAr : item.descTr || item.descAr) || '';
      const client = item.clientName || '';
      const tags = item.tags?.join(' ') || '';

      return (
        title.toLowerCase().includes(q) ||
        desc.toLowerCase().includes(q) ||
        client.toLowerCase().includes(q) ||
        tags.toLowerCase().includes(q)
      );
    });
  }, [items, selectedCategory, searchQuery, isAr]);

  const activeModalItem =
    activeModalIndex !== null && filteredItems[activeModalIndex]
      ? filteredItems[activeModalIndex]
      : null;

  // Keyboard Escape + Arrow navigation inside lightbox
  useEffect(() => {
    if (activeModalIndex === null) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveModalIndex(null);
      } else if (e.key === 'ArrowRight' && filteredItems.length > 1) {
        setActiveModalIndex((prev) =>
          prev === null ? null : (prev + (isAr ? -1 : 1) + filteredItems.length) % filteredItems.length
        );
      } else if (e.key === 'ArrowLeft' && filteredItems.length > 1) {
        setActiveModalIndex((prev) =>
          prev === null ? null : (prev + (isAr ? 1 : -1) + filteredItems.length) % filteredItems.length
        );
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeModalIndex, filteredItems.length, isAr]);

  const getCategoryLabel = (catId?: string) => {
    const found = categories.find((c) => c.id === catId);
    if (found) return found.label;
    return pick('مشروع منفذ', 'Gerçek Proje', 'Completed Project');
  };

  const handleRequestSimilar = () => {
    setActiveModalIndex(null);
    if (setPage) {
      setPage('contact');
    } else {
      window.location.hash = '#/contact';
    }
  };

  return (
    <section className="min-h-screen bg-[#fafafa] text-zinc-900 py-8 md:py-14 animate-fade-in">
      <SEOHelmet
        lang={lang}
        title={pick(
          'معرض أعمالنا — علاء ريكلام للطباعة واللوحات الإعلانية',
          'Projelerimiz ve Referanslarımız — Alaa Reklam',
          'Our Portfolio — Alaa Reklam Print & Signage'
        )}
        description={pick(
          'تصفح نماذج من أعمالنا المنفذة في اللوحات المضيئة، تغليف السيارات، واجهات الألكوبوند، العلب الفاخرة والمطبوعات التجارية.',
          'Işıklı kutu harf tabela, araç giydirme, kompozit cephe, özel ambalaj ve kurumsal matbaa referanslarımızı inceleyin.',
          'Browse our completed signage, vehicle wrap, Alucobond facade, luxury packaging, and commercial offset print projects.'
        )}
      />

      <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-10">
        {/* Top Back Navigation */}
        <div className="mb-6 flex items-center justify-between">
          <button
            type="button"
            onClick={() => (setPage ? setPage('home') : (window.location.hash = '#/'))}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-zinc-950 text-zinc-800 hover:text-white border border-zinc-200 hover:border-zinc-950 text-xs font-semibold transition-colors duration-150 cursor-pointer whitespace-nowrap"
          >
            <i className={`fas ${isAr ? 'fa-arrow-right' : 'fa-arrow-left'} text-[11px]`}></i>
            <span>{pick('العودة للرئيسية', 'Ana Sayfaya Dön', 'Back to Home')}</span>
          </button>

          <span className="text-xs text-zinc-500 font-medium tabular-nums">
            {pick(
              `${filteredItems.length} عمل منفذ`,
              `${filteredItems.length} Proje`,
              `${filteredItems.length} Projects`
            )}
          </span>
        </div>

        {/* Clean Editorial Page Header */}
        <div className="text-center max-w-2xl mx-auto mb-8 md:mb-10 space-y-2">
          <p className="text-xs font-semibold text-orange-600">
            {pick('معرض الأعمال المنفذة', 'Seçkin Referanslar', 'Selected Showcase')}
          </p>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-zinc-950 tracking-tight leading-snug text-balance">
            {pick('بعض من أعمالنا ومشاريعنا', 'Projelerimiz ve Referanslarımız', 'Some of Our Work')}
          </h1>
          <p className="text-sm text-zinc-600 leading-relaxed">
            {pick(
              'نماذج حقيقية من خطوط الإنتاج والتركيب في ورشة علاء ريكلام — من اللوحات المضيئة وتغليف الأساطيل حتى العلب الفاخرة.',
              'Alaa Reklam atölyesinden çıkan ışıklı tabela, araç giydirme, cephe kaplama ve kurumsal baskı uygulamalarımız.',
              'Selected signage, fleet wrap, architectural cladding, luxury packaging, and commercial printing delivered by our workshop.'
            )}
          </p>
        </div>

        {/* Unified Filter Bar & Search Toolbar */}
        <div className="mb-8 md:mb-10 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4 border-b border-zinc-200/80 pb-5">
          {/* Interactive Category Filter Buttons */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 lg:pb-0">
            {visibleCategories.map((cat) => {
              const isActive = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat.id);
                    setActiveModalIndex(null);
                  }}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer border ${
                    isActive
                      ? 'bg-zinc-950 text-white border-zinc-950 shadow-xs'
                      : 'bg-white text-zinc-700 border-zinc-200 hover:border-orange-400 hover:text-orange-600'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* Compact Search Input */}
          <div className="relative w-full lg:w-72 shrink-0">
            <i className="fas fa-search absolute ltr:left-3.5 rtl:right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 text-xs pointer-events-none"></i>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={pick('ابحث في الأعمال...', 'Projelerde ara...', 'Search projects...')}
              className="w-full bg-white border border-zinc-200 rounded-xl py-2.5 rtl:pr-9 rtl:pl-8 ltr:pl-9 ltr:pr-8 text-xs text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15 transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={pick('مسح البحث', 'Aramayı temizle', 'Clear search')}
                className="absolute ltr:right-2.5 rtl:left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-800 p-1 cursor-pointer"
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            )}
          </div>
        </div>

        {/* Tall Full-Bleed Vertical Showcase Cards Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 lg:gap-6">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="h-[400px] sm:h-[430px] lg:h-[460px] rounded-[24px] bg-zinc-200/70 animate-pulse relative overflow-hidden"
              >
                <div className="absolute bottom-3.5 inset-x-3.5 h-24 rounded-[18px] bg-white/80" />
              </div>
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-3xl border border-zinc-200 p-8 max-w-lg mx-auto">
            <i className="fas fa-images text-3xl text-zinc-300 mb-3 block"></i>
            <h2 className="text-lg font-bold text-zinc-900">
              {pick('لم نجد أعمالاً تطابق بحثك', 'Aramanıza uygun çalışma bulunamadı', 'No matching projects found')}
            </h2>
            <p className="text-xs text-zinc-500 mt-1.5">
              {pick(
                'جرّب البحث بكلمة أخرى أو اختر تصنيفاً مختلفاً.',
                'Farklı bir arama kelimesi veya kategori seçmeyi deneyin.',
                'Try another keyword or reset the category filter.'
              )}
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('all');
                setSearchQuery('');
              }}
              className="mt-5 px-5 py-2.5 bg-zinc-950 hover:bg-zinc-800 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              {pick('عرض جميع الأعمال', 'Tüm Çalışmaları Göster', 'Show All Projects')}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 lg:gap-6">
            {filteredItems.map((item, idx) => {
              const title = isAr ? item.titleAr : item.titleTr || item.titleAr;
              const desc = isAr ? item.descAr : item.descTr || item.descAr;
              const isLocalAsset = typeof item.imageUrl === 'string' && !item.imageUrl.startsWith('http');

              return (
                <article
                  key={item.id}
                  onClick={() => setActiveModalIndex(idx)}
                  className="group relative h-[400px] sm:h-[430px] lg:h-[460px] rounded-[24px] overflow-hidden bg-zinc-200 border border-zinc-200/80 shadow-xs hover:shadow-xl transition-all duration-300 cursor-pointer select-none"
                >
                  {/* Full-Bleed Vertical Background Photo */}
                  <img
                    src={isLocalAsset ? item.imageUrl : getOptimizedImageUrl(item.imageUrl, { width: 800, quality: 'auto' })}
                    srcSet={isLocalAsset ? undefined : getResponsiveImageSrcSet(item.imageUrl, [480, 768, 1080])}
                    sizes="(max-width: 640px) 94vw, (max-width: 1024px) 47vw, 31vw"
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

                  {/* Floating Frosted-White Text Overlay Box at Bottom (Matching Homepage Showcase) */}
                  <div className="absolute bottom-3.5 inset-x-3.5 rounded-[18px] bg-white/92 backdrop-blur-md p-4 sm:p-5 border border-white/80 shadow-[0_8px_28px_rgba(0,0,0,0.12)] transition-transform duration-300 ease-out group-hover:-translate-y-1 text-start">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500 mb-1 truncate">
                      <span className="text-orange-600">{getCategoryLabel(item.category)}</span>
                      {item.clientName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{item.clientName}</span>
                        </>
                      )}
                    </div>

                    <h2 className="font-extrabold text-sm sm:text-base text-zinc-950 group-hover:text-orange-600 transition-colors duration-200 leading-snug line-clamp-1">
                      {title}
                    </h2>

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
        )}

        {/* Clean Consultation CTA Banner */}
        <div className="mt-14 md:mt-16 bg-white border border-zinc-200 rounded-2xl p-6 md:p-8 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-1.5 text-center md:text-start max-w-2xl">
            <h2 className="text-xl md:text-2xl font-extrabold text-zinc-950 tracking-tight">
              {pick(
                'هل تريد تنفيذ لوحة أو مشروع مماثل لعلامتك التجارية؟',
                'Markanız İçin Benzer Bir Proje mi İstiyorsunuz?',
                'Want a Similar Signage or Print Project for Your Brand?'
              )}
            </h2>
            <p className="text-zinc-600 text-sm leading-relaxed">
              {pick(
                'فريق علاء ريكلام جاهز لمعاينة مشروعك وتقديم استشارة وتصميماً مبدئياً بأعلى جودة خامات وبسعر الورشة المباشر.',
                'Alaa Reklam ekibi keşif, tasarım danışmanlığı ve doğrudan atölye üretimiyle projenizi en iyi kaliteyle hayata geçirir.',
                'Our workshop team provides layout consultation, material advice, and direct factory production shipped across Turkey.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={handleRequestSimilar}
            className="bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs sm:text-sm px-6 py-3.5 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {pick('اطلب عرض سعر واستشارة مجانية', 'Ücretsiz Teklif & Tasarım Al', 'Request Free Quote')}
          </button>
        </div>
      </div>

      {/* Fullscreen Lightbox Modal with Prev/Next Navigation */}
      {activeModalItem && activeModalIndex !== null && (
        <div
          className="fixed inset-0 z-[999999] bg-zinc-950/75 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 animate-fade-in"
          onClick={() => setActiveModalIndex(null)}
        >
          <div
            className="bg-white border border-zinc-200 rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl relative my-auto max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close Button */}
            <button
              type="button"
              onClick={() => setActiveModalIndex(null)}
              aria-label={pick('إغلاق', 'Kapat', 'Close')}
              className="absolute top-3.5 ltr:right-3.5 rtl:left-3.5 z-20 w-9 h-9 rounded-lg bg-white/95 border border-zinc-200 text-zinc-700 hover:text-zinc-950 flex items-center justify-center shadow-sm cursor-pointer transition-colors"
            >
              <i className="fas fa-times text-sm"></i>
            </button>

            {/* Lightbox Media Preview with Prev/Next Controls */}
            <div className="relative bg-zinc-100 flex items-center justify-center max-h-[58vh] min-h-[260px] overflow-hidden">
              <img
                src={
                  typeof activeModalItem.imageUrl === 'string' && !activeModalItem.imageUrl.startsWith('http')
                    ? activeModalItem.imageUrl
                    : getOptimizedImageUrl(activeModalItem.imageUrl, { width: 1200, quality: 'auto' })
                }
                width={1200}
                height={900}
                alt={isAr ? activeModalItem.titleAr : activeModalItem.titleTr || activeModalItem.titleAr}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = NO_IMAGE_PLACEHOLDER_SVG;
                }}
                style={getPortfolioImageTransformStyle(activeModalItem)}
                className="w-full max-h-[58vh] object-contain"
                loading="lazy"
                decoding="async"
              />

              {filteredItems.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveModalIndex((activeModalIndex - 1 + filteredItems.length) % filteredItems.length)
                    }
                    aria-label={pick('العمل السابق', 'Önceki Proje', 'Previous Project')}
                    className="absolute top-1/2 -translate-y-1/2 ltr:left-3 rtl:right-3 z-20 w-10 h-10 rounded-full bg-white/95 hover:bg-zinc-950 text-zinc-800 hover:text-white border border-zinc-200 shadow-md flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <i className={`fas ${isAr ? 'fa-chevron-right' : 'fa-chevron-left'} text-xs`}></i>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveModalIndex((activeModalIndex + 1) % filteredItems.length)}
                    aria-label={pick('العمل التالي', 'Sonraki Proje', 'Next Project')}
                    className="absolute top-1/2 -translate-y-1/2 ltr:right-3 rtl:left-3 z-20 w-10 h-10 rounded-full bg-white/95 hover:bg-zinc-950 text-zinc-800 hover:text-white border border-zinc-200 shadow-md flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <i className={`fas ${isAr ? 'fa-chevron-left' : 'fa-chevron-right'} text-xs`}></i>
                  </button>
                </>
              )}
            </div>

            {/* Modal Details Body */}
            <div className="p-6 space-y-3 overflow-y-auto flex-1 custom-scrollbar text-start">
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 font-medium">
                <span className="text-orange-600 font-semibold">{getCategoryLabel(activeModalItem.category)}</span>
                {activeModalItem.clientName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{activeModalItem.clientName}</span>
                  </>
                )}
                {activeModalItem.createdAt && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{activeModalItem.createdAt}</span>
                  </>
                )}
              </div>

              <h2 className="text-lg md:text-xl font-extrabold text-zinc-950 leading-snug">
                {isAr ? activeModalItem.titleAr : activeModalItem.titleTr || activeModalItem.titleAr}
              </h2>

              <p className="text-sm text-zinc-600 leading-relaxed">
                {(isAr ? activeModalItem.descAr : activeModalItem.descTr || activeModalItem.descAr) ||
                  pick(
                    'تم تنفيذ هذا المشروع بجودة عالية وفق المواصفات المطلوبة داخل ورشة علاء ريكلام.',
                    'Bu proje Alaa Reklam üretim standartlarında yüksek kaliteyle tamamlanmıştır.',
                    'Completed to exact specifications at the Alaa Reklam production workshop.'
                  )}
              </p>

              {activeModalItem.tags && activeModalItem.tags.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1 text-xs text-zinc-500">
                  {activeModalItem.tags.map((tag, i) => (
                    <span key={i}>#{tag}</span>
                  ))}
                </div>
              )}

              <div className="pt-4 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleRequestSimilar}
                  className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  {pick('اطلب عمل مشابه لمشروعك', 'Benzer Proje Talep Et', 'Request Similar Project')}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveModalIndex(null)}
                  className="px-5 py-2.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold transition-colors cursor-pointer"
                >
                  {pick('إغلاق', 'Kapat', 'Close')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default PortfolioGallery;
