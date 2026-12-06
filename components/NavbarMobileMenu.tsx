import React, { useState } from 'react';
import { CATEGORIES, OFFICIAL_UMBRELLAS } from '../constants';
import { Lang, User } from '../types';
import { findCategoryForSearch } from '../searchUtils';
import { PWAInstallButton } from './PWAInstallButton';
import { getCategoryName } from '../src/utils/translations';

interface NavbarMobileMenuProps {
  lang: Lang;
  currentPage: string;
  selectedCategory: number | null;
  setPage: (p: string) => void;
  setSelectedCategory: (catId: number | null) => void;
  setMobileMenuOpen: (open: boolean) => void;
  localQuery: string;
  setLocalQuery: (q: string) => void;
  setSearchQuery: (q: string) => void;
  setShowSuggestions: (show: boolean) => void;
  suggestionsDropdown: React.ReactNode;
  currentUser: User | null;
  favCount: number;
  unreadSupportCount?: number;
  openCameraMeasurer: () => void;
}

const NavbarMobileMenu: React.FC<NavbarMobileMenuProps> = ({
  lang,
  currentPage,
  selectedCategory,
  setPage,
  setSelectedCategory,
  setMobileMenuOpen,
  localQuery,
  setLocalQuery,
  setSearchQuery,
  setShowSuggestions,
  suggestionsDropdown,
  currentUser,
  favCount,
  unreadSupportCount = 0,
  openCameraMeasurer,
}) => {
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const tr3 = (ar: string, tr: string, en: string) => (isAr ? ar : isEn ? en : tr);
  const [mobileCatsOpen, setMobileCatsOpen] = useState(false);

  return (
    <div className="lg:hidden bg-white border-t border-slate-200 p-4 shadow-2xl space-y-2.5 animate-fade-in text-slate-800 relative z-[999] rounded-b-3xl">
      {/* Mobile Search Bar inline */}
      <div className="relative mb-3 md:hidden">
        <input
          type="text"
          placeholder={tr3('ابحث عن منتج، قسم، أو طباعة...', 'Ürün veya Kategori Ara...', 'Search products, categories or prints...')}
          className="w-full bg-slate-100 focus:bg-white border border-slate-200 focus:border-orange-500 rounded-2xl py-3 px-4 outline-none text-xs font-bold transition duration-300 placeholder-slate-400 text-slate-800 shadow-2xs min-h-[44px]"
          value={localQuery}
          onFocus={() => setShowSuggestions(true)}
          onBlur={() => {
            setTimeout(() => setShowSuggestions(false), 200);
          }}
          onChange={(e) => {
            setLocalQuery(e.target.value);
            setShowSuggestions(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              setPage('shop');
              const matchedCatId = findCategoryForSearch(localQuery, lang);
              setSelectedCategory(matchedCatId);
              setSearchQuery(localQuery);
              setShowSuggestions(false);
              setMobileMenuOpen(false);
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        {localQuery && (
          <button
            type="button"
            onClick={() => {
              setLocalQuery('');
              setSearchQuery('');
              setSelectedCategory(null);
              setShowSuggestions(false);
            }}
            className={`absolute top-1/2 transform -translate-y-1/2 ${lang === 'ar' ? 'right-3.5' : 'left-3.5'} p-2 text-slate-400 hover:text-slate-650 transition rounded-full hover:bg-slate-200 z-10 cursor-pointer min-w-[36px] min-h-[36px] flex items-center justify-center`}
          >
            <i className="fas fa-times text-xs"></i>
          </button>
        )}
        <i className={`fas fa-search absolute top-1/2 transform -translate-y-1/2 ${lang === 'ar' ? 'left-3.5' : 'right-3.5'} text-slate-400 pointer-events-none text-sm`}></i>

        {/* Mobile Smart Search Assistant Dropdown */}
        {suggestionsDropdown}
      </div>

      {Boolean(
        currentUser?.isAdmin ||
          (currentUser?.role &&
            ['super_admin', 'sales', 'production', 'finance', 'support', 'content_manager', 'warehouse'].includes(currentUser.role))
      ) && (
        <button
          onClick={() => {
            setPage('admin');
            setMobileMenuOpen(false);
          }}
          className="w-full text-start py-3 px-4 rounded-2xl transition flex items-center justify-between font-black text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 shadow-xs my-2 cursor-pointer active:scale-95 min-h-[48px]"
        >
          <div className="flex items-center gap-2.5">
            <i className="fas fa-chart-line text-orange-400 text-base"></i>
            <span className="text-xs font-black">{tr3('لوحة التحكم والإدارة (Admin)', 'Yönetim Paneli (Admin)', 'Admin Control Panel')}</span>
          </div>
          <i className="fas fa-chevron-left text-xs rtl:rotate-0 ltr:rotate-180 text-orange-300"></i>
        </button>
      )}

      <div className="grid grid-cols-3 gap-1.5 pb-2 border-b border-slate-100">
        <button
          onClick={() => {
            setPage('home');
            setSelectedCategory(null);
            setMobileMenuOpen(false);
          }}
          className={`w-full text-center py-2.5 rounded-xl font-black text-[11px] transition border active:scale-95 min-h-[44px] flex flex-col items-center justify-center gap-1 ${
            currentPage === 'home' ? 'bg-orange-600 text-white border-orange-600' : 'bg-slate-50 text-slate-800 border-slate-200/80 hover:bg-orange-50'
          }`}
        >
          <i className="fas fa-home text-xs"></i>
          <span>{tr3('الرئيسية', 'Anasayfa', 'Home')}</span>
        </button>
        <button
          onClick={() => {
            setPage('portfolio');
            setSelectedCategory(null);
            setMobileMenuOpen(false);
          }}
          className={`w-full text-center py-2.5 rounded-xl font-black text-[11px] transition border active:scale-95 min-h-[44px] flex flex-col items-center justify-center gap-1 ${
            currentPage === 'portfolio' ? 'bg-orange-600 text-white border-orange-600' : 'bg-slate-50 text-slate-800 border-slate-200/80 hover:bg-orange-50'
          }`}
        >
          <i className={`fas fa-palette text-xs ${currentPage === 'portfolio' ? 'text-white' : 'text-orange-500'}`}></i>
          <span>{tr3('معرض أعمالنا', 'Portfolyo', 'Portfolio')}</span>
        </button>
        <button
          onClick={() => {
            setPage('shop');
            setSelectedCategory(null);
            setMobileMenuOpen(false);
          }}
          className={`w-full text-center py-2.5 rounded-xl font-black text-[11px] transition border active:scale-95 min-h-[44px] flex flex-col items-center justify-center gap-1 ${
            currentPage === 'shop' ? 'bg-orange-600 text-white border-orange-600' : 'bg-slate-50 text-slate-800 border-slate-200/80 hover:bg-orange-50'
          }`}
        >
          <i className={`fas fa-store text-xs ${currentPage === 'shop' ? 'text-white' : 'text-orange-500'}`}></i>
          <span>{tr3('المتجر', 'Mağaza', 'Shop')}</span>
        </button>
      </div>

      {/* Custom Accordion for Store Categories on Mobile */}
      <div className="border-b border-slate-100 py-1.5">
        <button
          onClick={() => setMobileCatsOpen(!mobileCatsOpen)}
          className="w-full flex justify-between items-center py-3 px-3 hover:bg-slate-50 text-xs font-black text-slate-800 transition rounded-xl min-h-[44px] active:scale-98"
        >
          <span className="flex items-center gap-2.5">
            <i className="fas fa-sitemap text-orange-500 text-sm"></i>
            <span>{tr3('أقسام المتجر والفئات', 'Mağaza Kategorileri', 'Store Categories')}</span>
          </span>
          <i className={`fas fa-chevron-${mobileCatsOpen ? 'up' : 'down'} text-slate-400 text-xs`}></i>
        </button>

        {mobileCatsOpen && (
          <div className="mt-2 ps-2 pe-1 space-y-2.5 bg-slate-50/80 p-2.5 rounded-2xl border border-slate-200/80 max-h-[340px] overflow-y-auto custom-scrollbar">
            {OFFICIAL_UMBRELLAS.map((umb) => {
              const subCats = CATEGORIES.filter((c) => umb.catIds.includes(c.id));
              return (
                <div key={umb.id} className="bg-white rounded-xl p-2 border border-slate-200/70 space-y-1">
                  <button
                    onClick={() => {
                      setPage('shop');
                      setSelectedCategory(-umb.umbrellaId);
                      setMobileMenuOpen(false);
                    }}
                    className="w-full text-start py-1.5 px-2 rounded-lg text-xs font-black text-orange-700 bg-orange-50/80 hover:bg-orange-100 flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <i className={`fas ${umb.icon} text-xs text-orange-600`}></i>
                      <span className="truncate">{lang === 'ar' ? umb.nameAr : umb.nameTr}</span>
                    </span>
                    <i className="fas fa-chevron-left rtl:rotate-0 ltr:rotate-180 text-[10px] text-orange-500 shrink-0"></i>
                  </button>
                  <div className="space-y-0.5 ps-2 pt-1">
                    {subCats.map((cat) => (
                      <button
                        key={cat.id}
                        onClick={() => {
                          setPage('shop');
                          setSelectedCategory(cat.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full text-start py-2 px-2.5 rounded-lg text-[11px] font-bold transition flex items-center gap-2 ${
                          selectedCategory === cat.id
                            ? 'bg-orange-600 text-white font-extrabold shadow-2xs'
                            : 'text-slate-700 hover:bg-slate-50 hover:text-orange-600'
                        }`}
                      >
                        <i className={`fas ${cat.icon} text-[10px] w-3.5 text-center ${selectedCategory === cat.id ? 'text-white' : 'text-slate-400'}`}></i>
                        <span className="truncate">{getCategoryName(cat, lang)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <button
        onClick={() => {
          setPage('favorites-page');
          setSelectedCategory(null);
          setMobileMenuOpen(false);
        }}
        className="w-full text-start py-3 px-3 rounded-xl transition flex items-center justify-between font-black text-rose-600 bg-rose-50/50 hover:bg-rose-50 border border-rose-100 min-h-[44px] active:scale-98 text-xs"
      >
        <div className="flex items-center gap-2.5">
          <i className="fas fa-heart text-sm text-rose-500"></i>
          <span>{tr3('المنتجات المفضلة', 'Favori Ürünlerim', 'Favorite Products')}</span>
        </div>
        {favCount > 0 && (
          <span className="bg-rose-500 text-white text-[10px] font-mono font-bold px-2 py-0.5 rounded-full">
            {favCount}
          </span>
        )}
      </button>

      <button
        onClick={() => {
          localStorage.setItem('alaa_active_dashboard_tab', 'ai-chat');
          window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'ai-chat' }));
          setPage('profile');
          setSelectedCategory(null);
          setMobileMenuOpen(false);
        }}
        className="w-full text-start py-3 px-3 rounded-xl transition flex items-center justify-between font-black text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 min-h-[44px] active:scale-98 text-xs"
      >
        <div className="flex items-center gap-2.5">
          <i className="fas fa-user-tie text-emerald-600 text-sm"></i>
          <span>{tr3('الأستاذ علاء (مستشار المبيعات)', 'Alâ Satış Danışmanı', 'Alaa Sales Advisor')}</span>
        </div>
        <span className="bg-emerald-600 text-white text-[11px] font-bold px-2 py-0.5 rounded-full">
          {tr3('مباشر', 'Canlı', 'Live')}
        </span>
      </button>

      <button
        onClick={() => {
          setPage('faq');
          setSelectedCategory(null);
          setMobileMenuOpen(false);
        }}
        className="w-full text-start py-3 px-3 rounded-xl transition flex items-center gap-2.5 font-black text-slate-700 hover:bg-slate-50 min-h-[44px] active:scale-98 text-xs border-b border-slate-100"
      >
        <i className="fas fa-question-circle text-orange-500 text-sm"></i>
        <span>{tr3('الأسئلة الشائعة والمساعدة', 'Sıkça Sorulan Sorular', 'FAQ & Help')}</span>
      </button>

      <button
        onClick={() => {
          try {
            localStorage.setItem('alaa_active_dashboard_tab', 'orders');
            window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'orders' }));
          } catch (_) {}
          setPage('profile');
          setSelectedCategory(null);
          setMobileMenuOpen(false);
        }}
        className="w-full text-start py-3 px-3 rounded-xl transition flex items-center justify-between font-black text-amber-700 hover:bg-amber-50/50 min-h-[44px] active:scale-98 text-xs border-b border-slate-100"
      >
        <div className="flex items-center gap-2.5">
          <i className="far fa-user text-sm text-amber-600"></i>
          <span>{tr3('حسابي الشخصي', 'Hesabım', 'My Account')}</span>
        </div>
        {unreadSupportCount > 0 && (
          <span className="w-2.5 h-2.5 bg-red-600 rounded-full border border-white shrink-0"></span>
        )}
      </button>

      <div className="grid grid-cols-2 gap-2 pt-1">
        <button
          onClick={() => {
            setPage('about');
            setSelectedCategory(null);
            setMobileMenuOpen(false);
          }}
          className="w-full text-center py-2.5 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-xl font-extrabold text-xs transition border border-slate-200/80 active:scale-95 min-h-[40px]"
        >
          {tr3('من نحن', 'Hakkımızda', 'About Us')}
        </button>
        <button
          onClick={() => {
            setPage('contact');
            setSelectedCategory(null);
            setMobileMenuOpen(false);
          }}
          className="w-full text-center py-2.5 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-xl font-extrabold text-xs transition border border-slate-200/80 active:scale-95 min-h-[40px]"
        >
          {tr3('اتصل بنا', 'İletişim', 'Contact Us')}
        </button>
      </div>

      {/* PWA Install Button Mobile */}
      <div className="pt-1">
        <PWAInstallButton lang={lang} className="w-full" />
      </div>

      <button
        onClick={() => {
          openCameraMeasurer();
          setMobileMenuOpen(false);
        }}
        className="w-full text-center py-3.5 bg-gradient-to-r from-orange-500 to-amber-500 text-white rounded-2xl transition font-black text-xs flex items-center justify-center gap-2 shadow-md active:scale-95 min-h-[46px] mt-2"
      >
        <i className="fas fa-camera-retro text-sm"></i>
        <span>{tr3('القياس الذكي بالكاميرا', 'Kamerayla Akıllı Ölçüm', 'Smart Camera Measure')}</span>
      </button>
    </div>
  );
};

export default NavbarMobileMenu;
