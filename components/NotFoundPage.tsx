import React, { useEffect, useState } from 'react';
import { Search, Home, Store, Headphones } from 'lucide-react';
import { Lang } from '../types';
import { logSystemErrorToFirestore } from '../firebaseService';
import { Button, ButtonGroup, Input } from './ui';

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
    <div className="flex-1 min-h-[calc(100dvh-var(--header-height,148px))] flex items-center justify-center py-6 sm:py-8 px-4 sm:px-6 lg:px-8 bg-gradient-to-b from-slate-50 via-white to-orange-50/20 text-slate-800">
      <div className="max-w-2xl w-full text-center space-y-5 bg-white border border-zinc-200/90 rounded-2xl p-5 sm:p-8 shadow-sm relative overflow-hidden">
        {/* Background Subtle Accent Pattern */}
        <div className="absolute -top-24 -right-24 w-48 h-48 bg-orange-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* 404 Visual Icon Badge */}
        <div className="relative inline-block">
          <div className="text-6xl sm:text-7xl font-black font-mono tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-orange-600 via-amber-500 to-orange-500 select-none leading-none">
            404
          </div>
          <div className="mt-1 inline-block bg-slate-900 text-white text-[11px] font-black uppercase px-3 py-0.5 rounded-full border border-slate-700 shadow-sm whitespace-nowrap">
            {pick('الصفحة غير موجودة', 'Sayfa Bulunamadı', 'Page Not Found')}
          </div>
        </div>

        {/* Text Content */}
        <div className="space-y-2 pt-1">
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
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
          <Input
            type="text"
            controlSize="lg"
            value={searchVal}
            onChange={(e) => setSearchVal(e.target.value)}
            placeholder={pick('ابحث عن كروت، بروشورات، لوحات...', 'Ürün, kartvizit, tabela ara...', 'Search cards, brochures, signage...')}
            className="ps-4 pe-24"
          />
          <Button
            type="submit"
            size="sm"
            variant="default"
            className="absolute end-1.5 top-1/2 -translate-y-1/2"
          >
            <Search className="w-4 h-4" />
            <span>{pick('بحث', 'Ara', 'Search')}</span>
          </Button>
        </form>

        {/* Quick Nav Action Links — Uniform height, radius, font weight & aligned icons */}
        <ButtonGroup className="pt-1">
          <Button
            type="button"
            size="md"
            variant="dark"
            onClick={() => setPage('home')}
            className="w-full sm:w-auto"
          >
            <Home className="w-4 h-4 text-orange-400" />
            <span>{pick('العودة للصفحة الرئيسية', 'Ana Sayfaya Dön', 'Back to Home')}</span>
          </Button>

          <Button
            type="button"
            size="md"
            variant="soft"
            onClick={() => setPage('shop')}
            className="w-full sm:w-auto"
          >
            <Store className="w-4 h-4" />
            <span>{pick('تصفح المتجر والمطبوعات', 'Ürün Kataloğu', 'Browse Catalog')}</span>
          </Button>

          <Button
            type="button"
            size="md"
            variant="secondary"
            onClick={() => setPage('contact')}
            className="w-full sm:w-auto"
          >
            <Headphones className="w-4 h-4 text-zinc-500" />
            <span>{pick('الدعم والمساعدة', 'Yardım', 'Support')}</span>
          </Button>
        </ButtonGroup>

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
