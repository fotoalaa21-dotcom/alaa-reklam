import React, { useState, useEffect, useMemo } from 'react';
import { Lang, PortfolioItem, SiteConfig } from '../types';
import { listenToPortfolio, DEFAULT_PORTFOLIO_ITEMS } from '../firebaseService';
import { CONTACT_INFO } from '../constants';
import { getOptimizedImageUrl } from '../utils/cloudinary';

interface HomePortfolioShowcaseProps {
  lang: Lang;
  setPage: (page: string) => void;
  onSelectProduct?: (productId: string) => void;
  siteConfig?: SiteConfig;
}

export const HomePortfolioShowcase: React.FC<HomePortfolioShowcaseProps> = ({ lang, setPage, siteConfig }) => {
  const [liveItems, setLiveItems] = useState<PortfolioItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<PortfolioItem | null>(null);

  useEffect(() => {
    const unsubscribe = listenToPortfolio((data) => {
      setLiveItems(Array.isArray(data) ? data : []);
    });
    return () => unsubscribe();
  }, []);

  const items = useMemo<PortfolioItem[]>(() => {
    if (liveItems.length > 0) return liveItems;

    const cmsItems = siteConfig?.portfolio?.items;
    if (Array.isArray(cmsItems) && cmsItems.length > 0) {
      return cmsItems.map((it: any, idx: number) => ({
        id: it.id || `cms-port-${idx}`,
        titleAr: it.titleAr || '',
        titleTr: it.titleTr || it.titleAr || '',
        descAr: it.descAr || '',
        descTr: it.descTr || it.descAr || '',
        imageUrl: it.imageUrl || DEFAULT_PORTFOLIO_ITEMS[idx % DEFAULT_PORTFOLIO_ITEMS.length].imageUrl,
        category: it.category || 'signage',
        tags: Array.isArray(it.tags) ? it.tags : [],
        featured: Boolean(it.featured ?? idx < 2),
        clientName: it.clientName || '',
        createdAt: it.createdAt || new Date().toISOString().slice(0, 10)
      }));
    }

    return DEFAULT_PORTFOLIO_ITEMS;
  }, [liveItems, siteConfig?.portfolio?.items]);

  if (items.length === 0) return null;

  // Display top 8 featured items in a structured grid
  const displayItems = items.slice(0, 8);

  const getCategoryBadge = (category?: string) => {
    switch (category) {
      case 'signage':
        return { ar: 'لوحات وأرمات', tr: 'Tabela & Kutu Harf', bg: 'bg-white/95 backdrop-blur-md text-orange-700 border-orange-200 shadow-2xs' };
      case 'printing':
        return { ar: 'مطبوعات تجارية', tr: 'Kurumsal Baskı', bg: 'bg-white/95 backdrop-blur-md text-orange-700 border-orange-200 shadow-2xs' };
      case 'vehicles':
        return { ar: 'تغليف سيارات', tr: 'Araç Giydirme', bg: 'bg-white/95 backdrop-blur-md text-emerald-700 border-emerald-200 shadow-2xs' };
      case 'packaging':
        return { ar: 'علب وأكياس', tr: 'Ambalaj & Poşet', bg: 'bg-white/95 backdrop-blur-md text-slate-700 border-slate-200 shadow-2xs' };
      default:
        return { ar: 'مشروع حقيقي', tr: 'Gerçek Proje', bg: 'bg-white/95 backdrop-blur-md text-orange-700 border-orange-200 shadow-2xs' };
    }
  };

  return (
    <section className="py-10 md:py-14 bg-gradient-to-b from-orange-50/40 via-white to-slate-50/80 text-slate-800 relative overflow-hidden border-t border-orange-100">
      {/* Background Decorative Blur Gradients */}
      <div className="absolute top-1/4 right-0 w-96 h-96 bg-amber-400/10 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-1/4 left-0 w-96 h-96 bg-orange-400/10 rounded-full blur-3xl pointer-events-none"></div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10">
        {/* Header Title Section - Centered in the middle of the screen */}
        <div className="flex flex-col items-center text-center justify-center mb-7 gap-3">
          <div className="max-w-2xl flex flex-col items-center">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-orange-50 border border-orange-200 text-orange-700 text-xs font-black tracking-wide uppercase mb-3">
              <i className="fas fa-camera text-orange-600"></i>
              <span>{lang === 'ar' ? (siteConfig?.portfolio?.titleAr || 'معرض الأعمال والمشاريع') : (siteConfig?.portfolio?.titleTr || 'Referanslarımız ve Başarı Ortaklarımız')}</span>
            </div>
            <h2 className="text-xl md:text-2xl font-extrabold text-slate-900 tracking-tight leading-snug text-center">
              {lang === 'ar' ? 'أعمالنا وشركاء النجاح' : 'Projelerimiz ve Referanslarımız'}
            </h2>
            {(siteConfig?.portfolio?.subtitleAr || siteConfig?.portfolio?.subtitleTr) && (
              <p className="text-slate-500 text-xs sm:text-sm mt-1.5">
                {lang === 'ar' ? siteConfig?.portfolio?.subtitleAr : siteConfig?.portfolio?.subtitleTr}
              </p>
            )}
          </div>

          <button
            onClick={() => setPage('portfolio')}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-2xl bg-orange-600 hover:bg-orange-700 text-white font-extrabold text-sm shadow-md shadow-orange-600/15 hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap self-center"
          >
            <span>{lang === 'ar' ? 'عرض جميع الأعمال' : 'Tüm Galeriyi İncele'}</span>
            <i className={`fas ${lang === 'ar' ? 'fa-arrow-left' : 'fa-arrow-right'} text-xs`}></i>
          </button>
        </div>

        {/* Portfolio Cards Grid - 2-Column Mobile Grid & Compact Minimalist Frame */}
        <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-5">
          {displayItems.map((item) => {
            const categoryBadge = getCategoryBadge(item.category);
            const title = lang === 'ar' ? item.titleAr : item.titleTr;
            const desc = lang === 'ar' ? item.descAr : item.descTr;

            return (
              <div
                key={item.id}
                onClick={() => setSelectedItem(item)}
                className="group bg-white hover:bg-orange-50/15 border border-slate-200/90 hover:border-orange-400 rounded-xl sm:rounded-2xl overflow-hidden shadow-xs hover:shadow-md transition-all duration-300 hover:-translate-y-1 cursor-pointer flex flex-col justify-between"
              >
                {/* Image Container with compact 4:3 ratio */}
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                  <img
                    src={getOptimizedImageUrl(item.imageUrl, { width: 600, quality: 'auto' })}
                    alt={title}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = 'https://images.unsplash.com/photo-1586281380349-632531db7ed4?auto=format&fit=crop&w=800&q=80';
                    }}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    loading="lazy"
                    decoding="async"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent opacity-60 group-hover:opacity-40 transition-opacity"></div>
                  
                  {/* Category Badge */}
                  <span
                    className={`absolute bottom-2 rtl:right-2 ltr:left-2 border text-[11px] sm:text-[10px] font-bold px-2 py-0.5 rounded-md ${categoryBadge.bg}`}
                  >
                    {lang === 'ar' ? categoryBadge.ar : categoryBadge.tr}
                  </span>

                  {/* Featured Tag */}
                  {item.featured && (
                    <span className="absolute top-2 rtl:right-2 ltr:left-2 bg-orange-600 text-white font-black text-[11px] sm:text-[10px] px-2 py-0.5 rounded-full uppercase shadow-xs flex items-center gap-1">
                      <i className="fas fa-star text-[10px] text-amber-200"></i>
                      <span>{lang === 'ar' ? 'مميز' : 'Öne Çıkan'}</span>
                    </span>
                  )}

                  {/* Zoom Icon Overlay */}
                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/20 backdrop-blur-2xs">
                    <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white text-orange-600 flex items-center justify-center text-xs sm:text-sm font-bold shadow-lg transform scale-75 group-hover:scale-100 transition-transform">
                      <i className="fas fa-search-plus"></i>
                    </span>
                  </div>
                </div>

                {/* Body Content - Clean Gallery Caption */}
                <div className="p-3 sm:p-4 flex-grow flex flex-col justify-start space-y-1.5">
                  <h3 className="font-bold text-xs sm:text-sm text-slate-900 group-hover:text-orange-600 transition-colors line-clamp-1 sm:line-clamp-2 leading-snug">
                    {title}
                  </h3>
                  {item.clientName && (
                    <p className="text-[10px] sm:text-[11px] text-orange-600 flex items-center gap-1 font-semibold line-clamp-1">
                      <i className="fas fa-building text-[10px]"></i>
                      <span>{item.clientName}</span>
                    </p>
                  )}
                  {desc && <p className="text-[11px] sm:text-xs text-slate-500 line-clamp-2 leading-relaxed">{desc}</p>}
                </div>
              </div>
            );
          })}
        </div>

        {/* View All Projects Footer Action */}
        <div className="mt-8 text-center">
          <button
            onClick={() => setPage('portfolio')}
            className="inline-flex items-center gap-3 px-8 py-3.5 rounded-2xl bg-white hover:bg-orange-600 text-orange-600 hover:text-white border-2 border-orange-500 text-sm font-black transition-all shadow-sm hover:shadow-md group cursor-pointer"
          >
            <span>{lang === 'ar' ? 'تصفح جميع أعمالنا بالكامل' : 'Tüm Proje Portföyünü İnceleyin'}</span>
            <i className="fas fa-images text-orange-500 group-hover:text-white transition-colors"></i>
          </button>
        </div>
      </div>

      {/* Detail Lightbox Modal */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-[999999] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-3xl max-w-2xl w-full overflow-hidden shadow-2xl animate-scale-up relative my-auto max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setSelectedItem(null)}
              className="absolute top-4 ltr:right-4 rtl:left-4 z-20 w-10 h-10 rounded-full bg-white/90 border border-slate-200 text-slate-600 hover:text-orange-600 flex items-center justify-center text-lg shadow-md cursor-pointer"
            >
              &times;
            </button>

            <div className="relative aspect-16/10 bg-slate-100">
              <img
                src={selectedItem.imageUrl}
                alt={lang === 'ar' ? selectedItem.titleAr : selectedItem.titleTr}
                className="w-full h-full object-contain" loading="lazy" decoding="async" />
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1 custom-scrollbar">
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-lg md:text-xl font-extrabold text-slate-800">
                  {lang === 'ar' ? selectedItem.titleAr : selectedItem.titleTr}
                </h3>
                {selectedItem.clientName && (
                  <span className="text-xs text-orange-700 font-bold bg-orange-50 px-3 py-1 rounded-full border border-orange-200">
                    {selectedItem.clientName}
                  </span>
                )}
              </div>

              <p className="text-slate-600 text-sm leading-relaxed">
                {lang === 'ar' ? selectedItem.descAr : selectedItem.descTr}
              </p>

              {selectedItem.tags && selectedItem.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {selectedItem.tags.map((tag, idx) => (
                    <span key={idx} className="text-xs text-slate-500 font-medium">
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              <div className="pt-4 flex items-center justify-end border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="px-6 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-all cursor-pointer"
                >
                  {lang === 'ar' ? 'إغلاق المعرض' : 'Kapat'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
