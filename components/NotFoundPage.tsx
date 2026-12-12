import React, { useEffect, useState } from 'react';
import { Search, Home, Store, Headphones, MessageCircle } from 'lucide-react';
import { Lang } from '../types';
import { logSystemErrorToFirestore } from '../firebaseService';

export interface NotFoundPageProps {
  lang: Lang;
  setPage: (page: string) => void;
  onSearchClick?: (query?: string) => void;
}

export const NotFoundPage: React.FC<NotFoundPageProps> = ({ lang, setPage, onSearchClick }) => {
  const [searchVal, setSearchVal] = useState('');

  const pick = (ar: string, trVal: string, en: string) => (lang === 'ar' ? ar : lang === 'en' ? en : trVal);

  // Log 404 page visit to system_logs once for monitoring
  useEffect(() => {
    try {
      logSystemErrorToFirestore({
        type: 'page_404',
        message: `404 Page Not Found: ${window.location.href}`,
        friendlyMessage: pick('الصفحة المطلوبة غير موجودة', 'İstenen sayfa bulunamadı', 'Requested page not found'),
        url: window.location.href,
        pathname: window.location.pathname + window.location.hash
      });
    } catch (_) {}
  }, [lang]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (onSearchClick) {
      onSearchClick(searchVal.trim());
    } else {
      setPage('shop');
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-gradient-to-b from-slate-50 via-white to-orange-50/20 text-slate-800">
      <div className="max-w-xl w-full text-center space-y-8 bg-white border border-slate-200/90 rounded-3xl p-8 sm:p-12 shadow-xl shadow-slate-200/50 relative overflow-hidden">
        {/* Background Subtle Accent Pattern */}
        <div className="absolute -top-24 -right-24 w-48 h-48 bg-orange-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* 404 Visual Icon Badge */}
        <div className="relative inline-block">
          <div className="text-7xl sm:text-8xl font-black font-mono tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-orange-600 via-amber-500 to-orange-500 select-none">
            404
          </div>
          <div className="absolute -bottom-2 right-1/2 translate-x-1/2 bg-slate-900 text-white text-[11px] font-black uppercase px-3 py-0.5 rounded-full border border-slate-700 shadow-sm whitespace-nowrap">
            {pick('الصفحة غير موجودة', 'Sayfa Bulunamadı', 'Page Not Found')}
          </div>
        </div>

        {/* Text Content */}
        <div className="space-y-3 pt-2">
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            {pick('عذراً، لم نتمكن من العثور على الصفحة', 'Aradığınız Sayfayı Bulamadık', "Sorry, We Couldn't Find That Page")}
          </h1>
          <p className="text-slate-600 text-sm sm:text-base leading-relaxed max-w-md mx-auto">
            {pick(
              'يبدو أن الرابط الذي اتبعته غير صحيح أو أن الصفحة تم نقلها أو حذفها. يمكنك استخدام البحث أو العودة للصفحة الرئيسية.',
              'Görünüşe göre takip ettiğiniz bağlantı geçersiz veya sayfa taşınmış. Arama yapabilir veya ana sayfaya dönebilirsiniz.',
              'The link you followed may be outdated or moved. Try searching for a product or return to the homepage.'
            )}
          </p>
        </div>

        {/* In-page Quick Search Form */}
        <form onSubmit={handleSearchSubmit} className="max-w-md mx-auto relative flex items-center">
          <input
            type="text"
            value={searchVal}
            onChange={(e) => setSearchVal(e.target.value)}
            placeholder={pick('ابحث عن كروت، بروشورات، لوحات...', 'Ürün, kartvizit, tabela ara...', 'Search cards, brochures, signage...')}
            className="w-full bg-slate-50 hover:bg-slate-100/80 focus:bg-white text-xs sm:text-sm font-medium py-3.5 pe-11 ps-24 rounded-2xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all text-start"
          />
          <button
            type="submit"
            className="absolute left-1.5 bg-orange-500 hover:bg-orange-600 active:scale-95 text-white text-xs font-black px-4 py-2 rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow-sm"
          >
            <Search className="w-3.5 h-3.5" />
            <span>{pick('بحث', 'Ara', 'Search')}</span>
          </button>
        </form>

        {/* Quick Nav Action Links */}
        <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            onClick={() => setPage('home')}
            className="w-full sm:w-auto bg-slate-900 hover:bg-slate-800 active:scale-95 text-white font-black text-xs sm:text-sm py-3.5 px-6 rounded-2xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <Home className="w-4 h-4 text-orange-400" />
            <span>{pick('العودة للصفحة الرئيسية', 'Ana Sayfaya Dön', 'Back to Home')}</span>
          </button>

          <button
            onClick={() => setPage('shop')}
            className="w-full sm:w-auto bg-orange-50 hover:bg-orange-100 text-orange-600 hover:text-orange-700 font-black text-xs sm:text-sm py-3.5 px-6 rounded-2xl border border-orange-200 transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <Store className="w-4 h-4" />
            <span>{pick('تصفح المتجر والمطبوعات', 'Ürün Kataloğu', 'Browse Catalog')}</span>
          </button>

          <button
            onClick={() => setPage('contact')}
            className="w-full sm:w-auto bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm py-3.5 px-4 rounded-2xl transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <Headphones className="w-4 h-4 text-slate-500" />
            <span>{pick('الدعم والمساعدة', 'Yardım', 'Support')}</span>
          </button>
        </div>

        {/* Footer Support Tagline */}
        <div className="border-t border-slate-100 pt-4 text-[11px] text-slate-400 flex items-center justify-center gap-2">
          <span>{pick('شركة علاء للطباعة والإعلان', 'Alaa Reklam & Dijital Baskı', 'Alaa Reklam & Printing')}</span>
          <span>•</span>
          <button
            type="button"
            onClick={() => {
              try {
                localStorage.setItem('alaa_active_dashboard_tab', 'support');
              } catch (_) {}
              window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'support' }));
              setPage('profile');
            }}
            className="text-blue-600 hover:underline font-bold flex items-center gap-1 cursor-pointer"
          >
            <Headphones className="w-3.5 h-3.5" />
            <span>{pick('المحادثة والدعم المباشر', 'Canlı Destek', 'Live Support')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default NotFoundPage;
