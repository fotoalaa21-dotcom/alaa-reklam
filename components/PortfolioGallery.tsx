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
      setItems(data && data.length > 0 ? data : DEFAULT_PORTFOLIO_ITEMS);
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
    <section className="py-10 md:py-16 bg-slate-900 text-white min-h-screen relative overflow-hidden">
      {/* Glow Effects */}
      <div className="absolute top-0 right-1/4 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-0 left-1/4 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none"></div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10">
        {/* Navigation Back Bar */}
        <div className="mb-6 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              if (setPage) {
                setPage('home');
              }
              window.location.hash = '#/';
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/80 text-xs font-bold transition cursor-pointer shadow-sm hover:text-white"
          >
            <i className={`fas ${lang === 'ar' ? 'fa-arrow-right' : 'fa-arrow-left'} text-xs`}></i>
            <span>{lang === 'ar' ? 'رجوع' : 'Geri'}</span>
          </button>
        </div>

        {/* Header Title Section */}
        <div className="text-center max-w-3xl mx-auto mb-8 md:mb-10">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-black tracking-wide uppercase mb-3">
            <i className="fas fa-camera text-amber-400"></i>
            <span>{lang === 'ar' ? 'أعمالنا وشركاء النجاح' : 'Referanslarımız ve Başarı Ortaklarımız'}</span>
          </div>
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-black text-white tracking-tight mb-2 leading-tight">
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
              className="w-full bg-slate-800/90 border border-slate-700/80 rounded-2xl py-2.5 rtl:pr-11 rtl:pl-4 ltr:pl-11 ltr:pr-4 text-xs md:text-sm text-white placeholder-slate-400 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400 transition shadow-inner"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute ltr:right-3 rtl:left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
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
                    ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                    : 'bg-slate-800/90 hover:bg-slate-750 text-slate-300 border border-slate-700/80 hover:text-white'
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
              <div key={n} className="bg-slate-800/50 rounded-xl sm:rounded-2xl overflow-hidden border border-slate-700/50 animate-pulse h-60 sm:h-72">
                <div className="h-32 sm:h-44 bg-slate-700/60"></div>
                <div className="p-3 space-y-2">
                  <div className="h-3.5 bg-slate-700 rounded w-3/4"></div>
                  <div className="h-2.5 bg-slate-700/60 rounded w-1/2"></div>
                </div>
              </div>
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="text-center py-16 bg-slate-800/40 rounded-3xl border border-slate-800 p-8 max-w-lg mx-auto">
            <i className="fas fa-images text-4xl text-slate-600 mb-3 block"></i>
            <h3 className="text-lg font-bold text-slate-200">
              {lang === 'ar' ? 'لم نجد أعمالاً تطابق بحثك' : 'Aramanıza uygun çalışma bulunamadı'}
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              {lang === 'ar' ? 'جرّب البحث بكلمة أخرى أو اختر تصنيفاً مختلفاً.' : 'Farklı bir arama kelimesi veya kategori deneyin.'}
            </p>
            <button
              onClick={() => {
                setSelectedCategory('all');
                setSearchQuery('');
              }}
              className="mt-4 px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-xl text-xs font-bold transition cursor-pointer"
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

                    {/* Featured Tag */}
                    {item.featured && (
                      <span className="absolute top-2 rtl:right-2 ltr:left-2 bg-amber-500 text-slate-950 font-black text-[9px] sm:text-[10px] px-2 py-0.5 rounded-full uppercase shadow-xs flex items-center gap-1">
                        <i className="fas fa-star text-[8px]"></i>
                        <span>{lang === 'ar' ? 'مميز' : 'Öne Çıkan'}</span>
                      </span>
                    )}

                    {/* Category Badge */}
                    <span className="absolute bottom-2 rtl:right-2 ltr:left-2 bg-slate-900/90 backdrop-blur-md text-amber-400 border border-amber-500/30 text-[9px] sm:text-[10px] font-bold px-2 py-0.5 rounded-md">
                      {getCategoryLabel(item.category)}
                    </span>

                    {/* Zoom Icon Overlay */}
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-slate-950/40 backdrop-blur-2xs">
                      <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center text-xs sm:text-sm font-bold shadow-lg transform scale-75 group-hover:scale-100 transition-transform">
                        <i className="fas fa-search-plus"></i>
                      </span>
                    </div>
                  </div>

                  {/* Body Content - Compact & Minimalist */}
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

                    {/* Action Footer */}
                    <div className="pt-2 sm:pt-2.5 border-t border-slate-700/50 flex items-center justify-between gap-1.5">
                      <a
                        href={`https://wa.me/${CONTACT_INFO.whatsapp}?text=${encodeURIComponent(
                          lang === 'ar'
                            ? `مرحباً ألاء للإعلانات، أرغب بطلب مشروع مماثل لـ "${title}"`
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
                          setActiveModalItem(item);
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
        )}

        {/* CTA Footer Banner */}
        <div className="mt-16 bg-gradient-to-r from-blue-900/60 via-slate-800 to-amber-950/50 rounded-3xl p-8 border border-slate-700/80 text-center relative overflow-hidden shadow-2xl">
          <div className="relative z-10 max-w-2xl mx-auto space-y-4">
            <h2 className="text-2xl sm:text-3xl font-black text-white">
              {lang === 'ar' ? 'هل تريد تنفيذ لوحة أو تصميم مماثل لشركتك؟' : 'Şirketiniz İçin Benzer Bir Proje mi İstiyorsunuz?'}
            </h2>
            <p className="text-slate-300 text-xs sm:text-sm">
              {lang === 'ar'
                ? 'فريق علاء ريكلام جاهز لمعاينة موقعك، تقديم استشارة هندسية مجانية، وتصميم لافتتك بأرقى الخامات.'
                : 'Alaa Reklam ekibi yerinde keşif, ücretsiz tasarım danışmanlığı ve en kaliteli malzemelerle hizmetinizde.'}
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                onClick={() => setPage && setPage('contact')}
                className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs md:text-sm px-6 py-3 rounded-2xl shadow-lg transition-transform hover:scale-105 cursor-pointer flex items-center gap-2"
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
        <div className="fixed inset-0 z-[999999] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-fade-in">
          <div className="bg-slate-900 border border-slate-700/90 rounded-3xl max-w-3xl w-full overflow-hidden shadow-2xl relative my-auto max-h-[90vh] flex flex-col">
            {/* Modal Close Button */}
            <button
              onClick={() => setActiveModalItem(null)}
              className="absolute top-4 rtl:left-4 ltr:right-4 z-20 w-10 h-10 rounded-full bg-slate-800/90 hover:bg-amber-500 hover:text-slate-950 text-white flex items-center justify-center transition cursor-pointer shadow-lg border border-slate-700"
            >
              <i className="fas fa-times text-base"></i>
            </button>

            {/* Modal Image View */}
            <div className="relative max-h-[60vh] bg-black flex items-center justify-center overflow-hidden">
              <img
                src={activeModalItem.imageUrl}
                alt={lang === 'ar' ? activeModalItem.titleAr : activeModalItem.titleTr}
                referrerPolicy="no-referrer"
                className="w-full max-h-[60vh] object-contain" loading="lazy" decoding="async" />
              <span className="absolute bottom-4 rtl:right-4 ltr:left-4 bg-slate-900/90 border border-amber-500/30 text-amber-400 text-xs font-bold px-3 py-1.5 rounded-xl">
                {getCategoryLabel(activeModalItem.category)}
              </span>
            </div>

            {/* Modal Content */}
            <div className="p-6 md:p-8 space-y-4 overflow-y-auto flex-1 custom-scrollbar">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-black text-white leading-snug">
                    {lang === 'ar' ? activeModalItem.titleAr : activeModalItem.titleTr}
                  </h2>
                  {activeModalItem.clientName && (
                    <p className="text-xs text-amber-400 font-bold flex items-center gap-2 mt-1">
                      <i className="fas fa-building"></i>
                      <span>{lang === 'ar' ? `العميل: ${activeModalItem.clientName}` : `Müşteri: ${activeModalItem.clientName}`}</span>
                    </p>
                  )}
                </div>
                {activeModalItem.createdAt && (
                  <span className="text-[11px] text-slate-400 font-mono bg-slate-800 px-3 py-1 rounded-full border border-slate-700">
                    {activeModalItem.createdAt}
                  </span>
                )}
              </div>

              {/* Description */}
              <p className="text-sm text-slate-300 leading-relaxed">
                {(lang === 'ar' ? activeModalItem.descAr : activeModalItem.descTr) ||
                  (lang === 'ar' ? 'تم تنفيذ هذا المشروع بجودة عالية وفق المواصفات المطلوبة.' : 'Bu proje yüksek kalite standartlarında tamamlanmıştır.')}
              </p>

              {/* Tags */}
              {activeModalItem.tags && activeModalItem.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {activeModalItem.tags.map((tag, idx) => (
                    <span key={idx} className="text-xs bg-slate-800 text-slate-300 border border-slate-700 px-2.5 py-1 rounded-lg">
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              {/* Actions */}
              <div className="pt-4 border-t border-slate-800 flex flex-wrap gap-3 justify-end">
                <button
                  onClick={() => setActiveModalItem(null)}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 transition"
                >
                  {lang === 'ar' ? 'إغلاق' : 'Kapat'}
                </button>
                <button
                  onClick={() => handleOrderSimilar(activeModalItem)}
                  className="px-6 py-2.5 rounded-xl text-xs font-black text-slate-950 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 shadow-lg transition-transform hover:scale-105 flex items-center gap-2 cursor-pointer"
                >
                  <i className="fas fa-magic"></i>
                  <span>{lang === 'ar' ? 'طلب عمل مشابه بنفس المواصفات 🚀' : 'Benzer Proje Teklifi İsteyin 🚀'}</span>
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
