import React, { useState, useEffect } from 'react';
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
  const [items, setItems] = useState<PortfolioItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<PortfolioItem | null>(null);

  useEffect(() => {
    const unsubscribe = listenToPortfolio((data) => {
      setItems(data && data.length > 0 ? data : DEFAULT_PORTFOLIO_ITEMS);
    });
    return () => unsubscribe();
  }, []);

  // Display top 8 featured items in a structured grid
  const displayItems = items.slice(0, 8);

  const getCategoryBadge = (category?: string) => {
    switch (category) {
      case 'signage':
        return { ar: 'لوحات وأرمات 🏢', tr: 'Tabela & Kutu Harf 🏢', bg: 'bg-slate-900/90 backdrop-blur-md text-amber-400 border-amber-500/30' };
      case 'printing':
        return { ar: 'مطبوعات تجارية 🖨️', tr: 'Kurumsal Baskı 🖨️', bg: 'bg-slate-900/90 backdrop-blur-md text-blue-400 border-blue-500/30' };
      case 'vehicles':
        return { ar: 'تغليف سيارات 🚗', tr: 'Araç Giydirme 🚗', bg: 'bg-slate-900/90 backdrop-blur-md text-emerald-400 border-emerald-500/30' };
      case 'packaging':
        return { ar: 'علب وأكياس 📦', tr: 'Ambalaj & Poşet 📦', bg: 'bg-slate-900/90 backdrop-blur-md text-purple-400 border-purple-500/30' };
      default:
        return { ar: 'مشروع حقيقي 🌟', tr: 'Gerçek Proje 🌟', bg: 'bg-slate-900/90 backdrop-blur-md text-amber-400 border-amber-500/30' };
    }
  };

  return (
    <section className="py-8 md:py-12 bg-gradient-to-b from-slate-900 via-slate-950 to-slate-900 text-white relative overflow-hidden border-t border-slate-800">
      {/* Background Decorative Blur Gradients */}
      <div className="absolute top-1/4 right-0 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-1/4 left-0 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none"></div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10">
        {/* Header Title Section - Centered in the middle of the screen */}
        <div className="flex flex-col items-center text-center justify-center mb-5 gap-3">
          <div className="max-w-2xl flex flex-col items-center">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-400/10 border border-amber-400/20 text-amber-400 text-xs font-black tracking-wide uppercase mb-3">
              <i className="fas fa-camera"></i>
              <span>{lang === 'ar' ? 'معرض الأعمال والمشاريع' : 'Referanslarımız ve Başarı Ortaklarımız'}</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-black text-white tracking-tight leading-tight text-center">
              {lang === 'ar' ? 'أعمالنا وشركاء النجاح' : 'Projelerimiz ve Referanslarımız'}
            </h2>
          </div>

          <button
            onClick={() => setPage('portfolio')}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm shadow-lg shadow-amber-500/20 hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap self-center"
          >
            <span>{lang === 'ar' ? 'عرض جميع الأعمال ➔' : 'Tüm Galeriyi İncele ➔'}</span>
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
                className="group bg-slate-800/80 hover:bg-slate-800 border border-slate-700/60 hover:border-amber-400/50 rounded-xl sm:rounded-2xl overflow-hidden shadow-md transition-all duration-300 hover:-translate-y-1 cursor-pointer flex flex-col justify-between"
              >
                {/* Image Container with compact 4:3 ratio */}
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-950">
                  <img
                    src={getOptimizedImageUrl(item.imageUrl, { width: 600, quality: 'auto' })}
                    alt={title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    loading="lazy"
                    decoding="async"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent opacity-80 group-hover:opacity-60 transition-opacity"></div>
                  
                  {/* Category Badge */}
                  <span
                    className={`absolute bottom-2 rtl:right-2 ltr:left-2 border text-[9px] sm:text-[10px] font-bold px-2 py-0.5 rounded-md ${categoryBadge.bg}`}
                  >
                    {lang === 'ar' ? categoryBadge.ar : categoryBadge.tr}
                  </span>

                  {/* Featured Tag */}
                  {item.featured && (
                    <span className="absolute top-2 rtl:right-2 ltr:left-2 bg-amber-500 text-slate-950 font-black text-[9px] sm:text-[10px] px-2 py-0.5 rounded-full uppercase shadow-xs flex items-center gap-1">
                      <i className="fas fa-star text-[8px]"></i>
                      <span>{lang === 'ar' ? 'مميز' : 'Öne Çıkan'}</span>
                    </span>
                  )}

                  {/* Zoom Icon Overlay */}
                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-slate-950/40 backdrop-blur-2xs">
                    <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center text-xs sm:text-sm font-bold shadow-lg transform scale-75 group-hover:scale-100 transition-transform">
                      <i className="fas fa-search-plus"></i>
                    </span>
                  </div>
                </div>

                {/* Body Content - Compact and refined */}
                <div className="p-2.5 sm:p-3.5 flex-grow flex flex-col justify-between space-y-2">
                  <div>
                    <h3 className="font-bold text-xs sm:text-sm text-white group-hover:text-amber-400 transition-colors line-clamp-1 sm:line-clamp-2 leading-tight mb-1">
                      {title}
                    </h3>
                    {item.clientName && (
                      <p className="text-[10px] sm:text-[11px] text-amber-400/90 flex items-center gap-1 font-semibold line-clamp-1 mb-1">
                        <i className="fas fa-building text-[9px]"></i>
                        <span>{item.clientName}</span>
                      </p>
                    )}
                    {desc && <p className="hidden sm:block text-[11px] text-slate-300/80 line-clamp-2 leading-snug">{desc}</p>}
                  </div>

                  {/* Footer Action Buttons */}
                  <div className="pt-2 sm:pt-2.5 border-t border-slate-700/50 flex items-center justify-between gap-1.5">
                    <a
                      href={`https://wa.me/${CONTACT_INFO.whatsapp}?text=${encodeURIComponent(
                        lang === 'ar'
                          ? `مرحباً ألاء للإعلانات، أرغب بالاستفسار وطلب تصميم مشابه لمشروع "${title}" (${item.imageUrl})`
                          : `Merhaba Alaa Reklam, "${title}" projenize benzer bir sipariş vermek istiyorum.`
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg sm:rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] sm:text-xs shadow-xs transition-all cursor-pointer"
                    >
                      <i className="fab fa-whatsapp text-xs sm:text-sm"></i>
                      <span className="truncate">{lang === 'ar' ? 'طلب مماثل' : 'Sipariş'}</span>
                    </a>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedItem(item);
                      }}
                      className="p-1.5 sm:p-2 rounded-lg sm:rounded-xl bg-slate-700/80 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors text-[10px] sm:text-xs font-bold shrink-0 cursor-pointer"
                      title={lang === 'ar' ? 'معاينة العمل' : 'İncele'}
                    >
                      <i className="fas fa-expand-alt"></i>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* View All Projects Footer Action */}
        <div className="mt-8 text-center">
          <button
            onClick={() => setPage('portfolio')}
            className="inline-flex items-center gap-3 px-8 py-4 rounded-2xl bg-gradient-to-r from-slate-800 to-slate-900 hover:from-amber-500 hover:to-orange-500 hover:text-slate-950 text-slate-200 border border-slate-700 hover:border-amber-400 text-sm font-black transition-all shadow-xl group cursor-pointer"
          >
            <span>{lang === 'ar' ? 'تصفح جميع أعمالنا بالكامل' : 'Tüm Proje Portföyünü İnceleyin'}</span>
            <i className="fas fa-images text-amber-400 group-hover:text-slate-950 group-hover:scale-110 transition-transform"></i>
          </button>
        </div>
      </div>

      {/* Detail Lightbox Modal */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-[999999] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="bg-slate-900 border border-slate-800 rounded-3xl max-w-2xl w-full overflow-hidden shadow-2xl animate-scale-up relative my-auto max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setSelectedItem(null)}
              className="absolute top-4 ltr:right-4 rtl:left-4 z-20 w-10 h-10 rounded-full bg-slate-950/80 border border-slate-700 text-slate-300 hover:text-white flex items-center justify-center text-lg shadow-lg"
            >
              &times;
            </button>

            <div className="relative aspect-16/10 bg-black">
              <img
                src={selectedItem.imageUrl}
                alt={lang === 'ar' ? selectedItem.titleAr : selectedItem.titleTr}
                className="w-full h-full object-contain" loading="lazy" decoding="async" />
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1 custom-scrollbar">
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-xl font-black text-white">
                  {lang === 'ar' ? selectedItem.titleAr : selectedItem.titleTr}
                </h3>
                {selectedItem.clientName && (
                  <span className="text-xs text-amber-400 font-bold bg-amber-500/10 px-3 py-1 rounded-full border border-amber-500/20">
                    {selectedItem.clientName}
                  </span>
                )}
              </div>

              <p className="text-slate-300 text-sm leading-relaxed">
                {lang === 'ar' ? selectedItem.descAr : selectedItem.descTr}
              </p>

              <div className="pt-4 flex flex-col sm:flex-row items-center gap-3 border-t border-slate-800">
                <a
                  href={`https://wa.me/${CONTACT_INFO.whatsapp}?text=${encodeURIComponent(
                    lang === 'ar'
                      ? `مرحباً ألاء للإعلانات، أرغب بالطلب أو الاستفسار عن مشروع "${selectedItem.titleAr}" (${selectedItem.imageUrl})`
                      : `Merhaba Alaa Reklam, "${selectedItem.titleTr}" projesi hakkında bilgi almak istiyorum.`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full sm:flex-1 inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm shadow-lg shadow-emerald-600/20 transition-all"
                >
                  <i className="fab fa-whatsapp text-lg"></i>
                  <span>{lang === 'ar' ? 'طلب مثل هذا المنتج عبر واتساب' : 'WhatsApp ile Sipariş Ver'}</span>
                </a>

                <button
                  onClick={() => {
                    setSelectedItem(null);
                    setPage('contact');
                  }}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm border border-slate-700 transition-all"
                >
                  <i className="fas fa-envelope"></i>
                  <span>{lang === 'ar' ? 'طلب كشف/عروض أسعار' : 'Teklif Al'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
