import React, { useState, useEffect } from 'react';
import { Lang, PortfolioItem } from '../types';
import { listenToPortfolio, DEFAULT_PORTFOLIO_ITEMS } from '../firebaseService';
import { CONTACT_INFO } from '../constants';
import { getOptimizedImageUrl } from '../utils/cloudinary';

interface PortfolioGalleryProps {
  lang: Lang;
  setPage?: (page: string) => void;
  onSelectProduct?: (productId: string) => void;
}

export const PortfolioGallery: React.FC<PortfolioGalleryProps> = ({ lang, setPage }) => {
  const [items, setItems] = useState<PortfolioItem[]>(DEFAULT_PORTFOLIO_ITEMS);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeModalItem, setActiveModalItem] = useState<PortfolioItem | null>(null);

  useEffect(() => {
    const unsubscribe = listenToPortfolio((data) => {
      setItems(Array.isArray(data) && data.length > 0 ? data : DEFAULT_PORTFOLIO_ITEMS);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const categories = [
    { id: 'all', nameAr: 'جميع الأعمال', nameTr: 'Tüm Çalışmalar', icon: 'fas fa-th-large' },
    { id: 'signage', nameAr: 'لوحات وأرمات', nameTr: 'Tabela & Kutu Harf', icon: 'fas fa-store' },
    { id: 'printing', nameAr: 'مطبوعات تجارية', nameTr: 'Kurumsal Baskı', icon: 'fas fa-print' },
    { id: 'vehicles', nameAr: 'تغليف سيارات', nameTr: 'Araç Giydirme', icon: 'fas fa-truck' },
    { id: 'packaging', nameAr: 'علب وأكياس', nameTr: 'Ambalaj & Poşet', icon: 'fas fa-box-open' },
    { id: 'gifts', nameAr: 'هدايا ودروع', nameTr: 'Plaket & Promosyon', icon: 'fas fa-award' },
    { id: 'other', nameAr: 'معارض وإكسسوارات', nameTr: 'Fuar & Stant', icon: 'fas fa-flag' },
  ];

  const filteredItems = items.filter((item) => {
    const matchesCategory = selectedCategory === 'all' || item.category === selectedCategory;
    const q = searchQuery.toLowerCase().trim();
    if (!q) return matchesCategory;

    const title = (lang === 'ar' ? item.titleAr : item.titleTr) || '';
    const desc = (lang === 'ar' ? item.descAr : item.descTr) || '';
    const client = item.clientName || '';
    const tags = item.tags?.join(' ') || '';

    const matchesSearch =
      title.toLowerCase().includes(q) ||
      desc.toLowerCase().includes(q) ||
      client.toLowerCase().includes(q) ||
      tags.toLowerCase().includes(q);

    return matchesCategory && matchesSearch;
  });

  const getCategoryLabel = (catId: string) => {
    const found = categories.find((c) => c.id === catId);
    if (!found) return catId;
    return lang === 'ar' ? found.nameAr : found.nameTr;
  };

  const handleOrderSimilar = (item: PortfolioItem) => {
    setActiveModalItem(null);
    if (setPage) {
      setPage('contact');
    }
  };

  return (
    <section className="py-10 md:py-16 bg-gradient-to-b from-orange-50/40 via-white to-slate-50/80 text-slate-800 min-h-screen relative overflow-hidden">
      {/* Glow Effects */}
      <div className="absolute top-0 right-1/4 w-96 h-96 bg-orange-400/10 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-0 left-1/4 w-96 h-96 bg-amber-400/10 rounded-full blur-3xl pointer-events-none"></div>

      <div className="w-full max-w-[1680px] mx-auto px-3 sm:px-5 lg:px-8 relative z-10">
        {/* Navigation Back Bar */}
        <div className="mb-6 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              if (setPage) {
                setPage('home');
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-orange-50 text-slate-700 hover:text-orange-600 border border-slate-200 hover:border-orange-300 text-xs font-bold transition cursor-pointer shadow-2xs"
          >
            <i className={`fas ${lang === 'ar' ? 'fa-arrow-right' : 'fa-arrow-left'} text-xs`}></i>
            <span>{lang === 'ar' ? 'رجوع' : 'Geri'}</span>
          </button>
        </div>

        {/* Header Title Section */}
        <div className="text-center max-w-3xl mx-auto mb-8 md:mb-10">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-orange-50 border border-orange-200 text-orange-700 text-xs font-black tracking-wide uppercase mb-3">
            <i className="fas fa-camera text-orange-600"></i>
            <span>{lang === 'ar' ? 'أعمالنا وشركاء النجاح' : 'Referanslarımız ve Başarı Ortaklarımız'}</span>
          </div>
          <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold text-slate-800 tracking-tight mb-2 leading-tight">
            {lang === 'ar' ? 'أعمالنا وشركاء النجاح' : 'Projelerimiz ve Referanslarımız'}
          </h1>
        </div>

        {/* Filter Bar & Category Pills */}
        <div className="mb-6 space-y-4">
          <div className="max-w-md mx-auto relative">
            <i className="fas fa-search absolute ltr:left-4 rtl:right-4 top-1/2 -translate-y-1/2 text-slate-400 text-sm"></i>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={lang === 'ar' ? 'ابحث في معرض الأعمال والمشاريع...' : 'Galeride ve projelerde ara...'}
              className="w-full bg-white border border-slate-200 rounded-2xl py-2.5 rtl:pr-11 rtl:pl-4 ltr:pl-11 ltr:pr-4 text-xs md:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 transition shadow-2xs"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute ltr:right-3 rtl:left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            )}
          </div>

          {/* Category Filter Pills */}
          <div className="flex items-center justify-start sm:justify-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar pb-1 px-1">
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-black transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 active:scale-95 ${
                  selectedCategory === cat.id
                    ? 'bg-orange-600 text-white shadow-sm shadow-orange-500/20'
                    : 'bg-white hover:bg-orange-50 text-slate-600 border border-slate-200 hover:border-orange-200 hover:text-orange-600'
                }`}
              >
                <i className={`${cat.icon} text-[10px]`}></i>
                <span>{lang === 'ar' ? cat.nameAr : cat.nameTr}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Portfolio Items Grid - 2-Column Mobile Grid & Compact Minimalist Cards */}
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-5">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <div key={n} className="bg-white rounded-xl sm:rounded-2xl overflow-hidden border border-slate-200/80 animate-pulse h-60 sm:h-72">
                <div className="h-32 sm:h-44 bg-slate-100"></div>
                <div className="p-3 space-y-2">
                  <div className="h-3.5 bg-slate-200 rounded w-3/4"></div>
                  <div className="h-2.5 bg-slate-100 rounded w-1/2"></div>
                </div>
              </div>
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-3xl border border-slate-200 p-8 max-w-lg mx-auto shadow-xs">
            <i className="fas fa-images text-4xl text-slate-300 mb-3 block"></i>
            <h3 className="text-lg font-bold text-slate-700">
              {lang === 'ar' ? 'لم نجد أعمالاً تطابق بحثك' : 'Aramanıza uygun çalışma bulunamadı'}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {lang === 'ar' ? 'جرّب البحث بكلمة أخرى أو اختر تصنيفاً مختلفاً.' : 'Farklı bir arama kelimesi veya kategori deneyin.'}
            </p>
            <button
              onClick={() => {
                setSelectedCategory('all');
                setSearchQuery('');
              }}
              className="mt-4 px-4 py-2 bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 rounded-xl text-xs font-bold transition cursor-pointer"
            >
              {lang === 'ar' ? 'إعادة ضبط الفلاتر' : 'Filtreleri Sıfırla'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-5">
            {filteredItems.map((item) => {
              const title = lang === 'ar' ? item.titleAr : item.titleTr;
              const desc = lang === 'ar' ? item.descAr : item.descTr;

              return (
                <div
                  key={item.id}
                  onClick={() => setActiveModalItem(item)}
                  className="group bg-white hover:bg-orange-50/20 border border-slate-200/80 hover:border-orange-300 rounded-xl sm:rounded-2xl overflow-hidden shadow-xs hover:shadow-md transition-all duration-300 hover:-translate-y-1 cursor-pointer flex flex-col justify-between"
                >
                  {/* Image Container with compact 4:3 ratio */}
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                    <img
                      src={getOptimizedImageUrl(item.imageUrl, { width: 600, quality: 'auto' })}
                      alt={title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" 
                      loading="lazy" 
                      decoding="async" 
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent opacity-70 group-hover:opacity-50 transition-opacity"></div>

                    {/* Featured Tag */}
                    {item.featured && (
                      <span className="absolute top-2 rtl:right-2 ltr:left-2 bg-amber-500 text-white font-black text-[11px] sm:text-[10px] px-2 py-0.5 rounded-full uppercase shadow-xs flex items-center gap-1">
                        <i className="fas fa-star text-[11px]"></i>
                        <span>{lang === 'ar' ? 'مميز' : 'Öne Çıkan'}</span>
                      </span>
                    )}

                    {/* Category Badge */}
                    <span className="absolute bottom-2 rtl:right-2 ltr:left-2 bg-white/95 backdrop-blur-md text-orange-700 border border-orange-200 text-[11px] sm:text-[10px] font-bold px-2 py-0.5 rounded-md shadow-2xs">
                      {getCategoryLabel(item.category)}
                    </span>

                    {/* Zoom Icon Overlay */}
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/25 backdrop-blur-2xs">
                      <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-orange-600 text-white flex items-center justify-center text-xs sm:text-sm font-bold shadow-lg transform scale-75 group-hover:scale-100 transition-transform">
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
        )}

        {/* CTA Footer Banner */}
        <div className="mt-16 bg-gradient-to-r from-orange-50 via-amber-50/70 to-orange-50 rounded-3xl p-8 border border-orange-200/80 text-center relative overflow-hidden shadow-sm">
          <div className="relative z-10 max-w-2xl mx-auto space-y-4">
            <h2 className="text-xl md:text-2xl font-extrabold text-slate-800">
              {lang === 'ar' ? 'هل تريد تنفيذ لوحة أو تصميم مماثل لشركتك؟' : 'Şirketiniz İçin Benzer Bir Proje mi İstiyorsunuz?'}
            </h2>
            <p className="text-slate-600 text-xs sm:text-sm">
              {lang === 'ar'
                ? 'فريق علاء ريكلام جاهز لمعاينة موقعك، تقديم استشارة هندسية مجانية، وتصميم لافتتك بأرقى الخامات.'
                : 'Alaa Reklam ekibi yerinde keşif, ücretsiz tasarım danışmanlığı ve en kaliteli malzemelerle hizmetinizde.'}
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                onClick={() => setPage && setPage('contact')}
                className="bg-orange-600 hover:bg-orange-700 text-white font-black text-xs md:text-sm px-6 py-3 rounded-2xl shadow-md shadow-orange-600/20 transition cursor-pointer flex items-center gap-2"
              >
                <i className="fas fa-paper-plane"></i>
                <span>{lang === 'ar' ? 'اطلب استشارة وتصميم مجاني' : 'Ücretsiz Tasarım & Teklif Al'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Lightbox / Details Modal */}
      {activeModalItem && (
        <div className="fixed inset-0 z-[999999] bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-fade-in">
          <div className="bg-white border border-slate-200 rounded-3xl max-w-3xl w-full overflow-hidden shadow-2xl relative my-auto max-h-[90vh] flex flex-col">
            {/* Modal Close Button */}
            <button
              onClick={() => setActiveModalItem(null)}
              className="absolute top-4 rtl:left-4 ltr:right-4 z-20 w-10 h-10 rounded-full bg-white/95 hover:bg-orange-600 hover:text-white text-slate-700 flex items-center justify-center transition cursor-pointer shadow-md border border-slate-200"
            >
              <i className="fas fa-times text-base"></i>
            </button>

            {/* Modal Image View */}
            <div className="relative max-h-[60vh] bg-slate-100 flex items-center justify-center overflow-hidden">
              <img
                src={getOptimizedImageUrl(activeModalItem.imageUrl, { width: 1200, quality: 'auto' })}
                alt={lang === 'ar' ? activeModalItem.titleAr : activeModalItem.titleTr}
                referrerPolicy="no-referrer"
                className="w-full max-h-[60vh] object-contain" loading="lazy" decoding="async" />
              <span className="absolute bottom-4 rtl:right-4 ltr:left-4 bg-white/95 border border-orange-200 text-orange-700 text-xs font-bold px-3 py-1.5 rounded-xl shadow-xs">
                {getCategoryLabel(activeModalItem.category)}
              </span>
            </div>

            {/* Modal Content */}
            <div className="p-6 md:p-8 space-y-4 overflow-y-auto flex-1 custom-scrollbar">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-slate-800 leading-snug">
                    {lang === 'ar' ? activeModalItem.titleAr : activeModalItem.titleTr}
                  </h2>
                  {activeModalItem.clientName && (
                    <p className="text-xs text-orange-600 font-bold flex items-center gap-2 mt-1">
                      <i className="fas fa-building"></i>
                      <span>{lang === 'ar' ? `العميل: ${activeModalItem.clientName}` : `Müşteri: ${activeModalItem.clientName}`}</span>
                    </p>
                  )}
                </div>
                {activeModalItem.createdAt && (
                  <span className="text-[11px] text-slate-500 font-mono bg-slate-50 px-3 py-1 rounded-full border border-slate-200">
                    {activeModalItem.createdAt}
                  </span>
                )}
              </div>

              {/* Description */}
              <p className="text-sm text-slate-600 leading-relaxed">
                {(lang === 'ar' ? activeModalItem.descAr : activeModalItem.descTr) ||
                  (lang === 'ar' ? 'تم تنفيذ هذا المشروع بجودة عالية وفق المواصفات المطلوبة.' : 'Bu proje yüksek kalite standartlarında tamamlanmıştır.')}
              </p>

              {/* Tags */}
              {activeModalItem.tags && activeModalItem.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {activeModalItem.tags.map((tag, idx) => (
                    <span key={idx} className="text-xs bg-orange-50 text-orange-700 border border-orange-200/80 px-2.5 py-1 rounded-lg">
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              {/* Actions */}
              <div className="pt-4 border-t border-slate-100 flex justify-end">
                <button
                  onClick={() => setActiveModalItem(null)}
                  className="px-6 py-2.5 rounded-xl text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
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

export default PortfolioGallery;
