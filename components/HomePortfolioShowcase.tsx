import React, { useState, useEffect } from 'react';
import { Lang, PortfolioItem } from '../types';
import { listenToPortfolio, DEFAULT_PORTFOLIO_ITEMS } from '../firebaseService';
import { CONTACT_INFO } from '../constants';

interface HomePortfolioShowcaseProps {
  lang: Lang;
  setPage: (page: string) => void;
  onSelectProduct?: (productId: string) => void;
}

export const HomePortfolioShowcase: React.FC<HomePortfolioShowcaseProps> = ({ lang, setPage }) => {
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
    <section className="py-16 md:py-24 bg-gradient-to-b from-slate-900 via-slate-950 to-slate-900 text-white relative overflow-hidden border-t border-slate-800">
      {/* Background Decorative Blur Gradients */}
      <div className="absolute top-1/4 right-0 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-1/4 left-0 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none"></div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10">
        {/* Header Title Section */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-6">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-400/10 border border-amber-400/20 text-amber-400 text-xs font-black tracking-wide uppercase mb-3">
              <i className="fas fa-camera"></i>
              <span>{lang === 'ar' ? 'معرض الأعمال والمشاريع' : 'Referanslarımız ve Başarı Ortaklarımız'}</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-black text-white tracking-tight leading-tight">
              {lang === 'ar' ? 'أعمالنا وشركاء النجاح' : 'Projelerimiz ve Referanslarımız'}
            </h2>
          </div>

          <button
            onClick={() => setPage('portfolio')}
            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm shadow-lg shadow-amber-500/20 hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap self-start md:self-auto"
          >
            <span>{lang === 'ar' ? 'عرض جميع الأعمال ➔' : 'Tüm Galeriyi İncele ➔'}</span>
          </button>
        </div>

        {/* Portfolio Cards Grid - Exact match with PortfolioGallery style */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {displayItems.map((item) => {
            const categoryBadge = getCategoryBadge(item.category);
            const title = lang === 'ar' ? item.titleAr : item.titleTr;
            const desc = lang === 'ar' ? item.descAr : item.descTr;

            return (
              <div
                key={item.id}
                onClick={() => setSelectedItem(item)}
                className="group bg-slate-800/70 hover:bg-slate-800 border border-slate-700/70 hover:border-amber-400/50 rounded-2xl overflow-hidden shadow-lg transition-all duration-300 hover:-translate-y-1.5 cursor-pointer flex flex-col"
              >
                {/* Image Container with fixed 4:3 ratio */}
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-950">
                  <img
                    src={item.imageUrl}
                    alt={title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent opacity-80 group-hover:opacity-60 transition-opacity"></div>
                  
                  {/* Category Badge */}
                  <span
                    className={`absolute bottom-3 rtl:right-3 ltr:left-3 border text-[10px] font-bold px-2.5 py-1 rounded-lg ${categoryBadge.bg}`}
                  >
                    {lang === 'ar' ? categoryBadge.ar : categoryBadge.tr}
                  </span>

                  {/* Featured Tag */}
                  {item.featured && (
                    <span className="absolute top-3 rtl:right-3 ltr:left-3 bg-amber-500 text-slate-950 font-black text-[10px] px-2.5 py-1 rounded-full uppercase shadow-md flex items-center gap-1">
                      <i className="fas fa-star text-[9px]"></i>
                      <span>{lang === 'ar' ? 'مميز' : 'Öne Çıkan'}</span>
                    </span>
                  )}

                  {/* Zoom Icon Overlay */}
                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-slate-950/40 backdrop-blur-xs">
                    <span className="w-10 h-10 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center text-base font-bold shadow-xl transform scale-75 group-hover:scale-100 transition-transform">
                      <i className="fas fa-search-plus"></i>
                    </span>
                  </div>
                </div>

                {/* Body Content */}
                <div className="p-4 flex-grow flex flex-col justify-between space-y-3">
                  <div>
                    <h3 className="font-extrabold text-sm text-white group-hover:text-amber-400 transition-colors line-clamp-2 leading-snug mb-1">
                      {title}
                    </h3>
                    {item.clientName && (
                      <p className="text-[11px] text-amber-400/90 flex items-center gap-1.5 mb-1.5 font-bold">
                        <i className="fas fa-building text-[10px]"></i>
                        <span>{item.clientName}</span>
                      </p>
                    )}
                    {desc && <p className="text-xs text-slate-300/80 line-clamp-2 leading-relaxed">{desc}</p>}
                  </div>

                  {/* Footer Action Buttons */}
                  <div className="pt-3 border-t border-slate-700/50 flex items-center justify-between gap-2">
                    <a
                      href={`https://wa.me/${CONTACT_INFO.whatsapp}?text=${encodeURIComponent(
                        lang === 'ar'
                          ? `مرحباً ألاء للإعلانات، أرغب بالاستفسار وطلب تصميم مشابه لمشروع "${title}" (${item.imageUrl})`
                          : `Merhaba Alaa Reklam, "${title}" projenize benzer bir sipariş vermek istiyorum.`
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-md transition-all cursor-pointer"
                    >
                      <i className="fab fa-whatsapp text-sm"></i>
                      <span>{lang === 'ar' ? 'طلب مثل هذا العمل' : 'Sipariş Ver'}</span>
                    </a>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedItem(item);
                      }}
                      className="p-2 rounded-xl bg-slate-700/80 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors text-xs font-bold shrink-0 cursor-pointer"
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

        {/* Success Partners Showcase Section (شركاء النجاح) */}
        <div className="mt-20 pt-12 border-t border-slate-800/80">
          <div className="text-center max-w-2xl mx-auto mb-10 space-y-2">
            <span className="text-amber-400 font-extrabold text-xs uppercase tracking-widest bg-amber-400/10 px-3.5 py-1 rounded-full border border-amber-400/20">
              {lang === 'ar' ? '🤝 شركاء النجاح يثقون بعلاء ريكلام' : '🤝 Güvenilir Çözüm Ortaklarımız'}
            </span>
            <h3 className="text-2xl sm:text-3xl font-black text-white">
              {lang === 'ar' ? 'علامات تجارية ومؤسسات اخترتنا لإنتاج مطبوعاتها' : 'Bizi Tercih Eden Değerli Markalar'}
            </h3>
            <p className="text-xs text-slate-400">
              {lang === 'ar' ? 'نفخر بتقديم خدمات التصميم والطباعة والتغليف واللوحات لأكثر من 500+ شركة ومحل تجاري في تركيا والدول العربية.' : 'Türkiye ve yurtdışında 500+ kurumsal firma ve işletmenin reklam çözümlerini sunmaktan gurur duyuyoruz.'}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3.5">
            {[
              { nameAr: 'مطاعم المدينة الفاخرة', nameTr: 'El Madina Restoran', tag: 'لوحات + منيو', icon: 'fa-utensils', color: 'from-amber-500/20 to-orange-500/20 text-amber-400' },
              { nameAr: 'مجموعة باشا للسيارات', nameTr: 'Paşa Otomotiv', tag: 'تغليف فلل وسيارات', icon: 'fa-car', color: 'from-blue-500/20 to-indigo-500/20 text-blue-400' },
              { nameAr: 'شركة النور التجارية', nameTr: 'Al Noor Dış Ticaret', tag: 'علب وأكياس فاخرة', icon: 'fa-box-open', color: 'from-emerald-500/20 to-teal-500/20 text-emerald-400' },
              { nameAr: 'ماركة الشام أزياء', nameTr: 'Al Sham Moda', tag: 'كروت وهدايا', icon: 'fa-tshirt', color: 'from-purple-500/20 to-pink-500/20 text-purple-400' },
              { nameAr: 'كافيه مادو إسطنبول', nameTr: 'Mado Istanbul Cafe', tag: 'أرمات استانلس مضيئة', icon: 'fa-coffee', color: 'from-rose-500/20 to-red-500/20 text-rose-400' },
              { nameAr: 'مركز الشفاء الطبي', nameTr: 'Şifa Tıp Merkezi', tag: 'لوحات إرشادية وفينيل', icon: 'fa-hospital', color: 'from-cyan-500/20 to-blue-500/20 text-cyan-400' },
            ].map((partner, idx) => (
              <div 
                key={idx}
                className={`bg-gradient-to-b ${partner.color} border border-slate-700/60 rounded-2xl p-4 text-center flex flex-col items-center justify-center gap-2 hover:border-amber-400/50 transition duration-300 shadow-md group`}
              >
                <div className="w-10 h-10 rounded-xl bg-slate-900/90 border border-slate-700 flex items-center justify-center text-lg group-hover:scale-110 transition-transform">
                  <i className={`fas ${partner.icon}`}></i>
                </div>
                <span className="text-xs font-black text-white line-clamp-1">
                  {lang === 'ar' ? partner.nameAr : partner.nameTr}
                </span>
                <span className="text-[9px] font-bold text-slate-300 bg-slate-900/80 px-2 py-0.5 rounded-md border border-slate-800">
                  {partner.tag}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* View All Projects Footer Action */}
        <div className="mt-12 text-center">
          <button
            onClick={() => setPage('portfolio')}
            className="inline-flex items-center gap-3 px-8 py-4 rounded-2xl bg-gradient-to-r from-slate-800 to-slate-900 hover:from-amber-500 hover:to-orange-500 hover:text-slate-950 text-slate-200 border border-slate-700 hover:border-amber-400 text-sm font-black transition-all shadow-xl group cursor-pointer"
          >
            <span>{lang === 'ar' ? 'تصفح جميع أعمالنا وشركاء النجاح بالكامل' : 'Tüm Proje Portföyünü İnceleyin'}</span>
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
                className="w-full h-full object-contain"
              />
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
