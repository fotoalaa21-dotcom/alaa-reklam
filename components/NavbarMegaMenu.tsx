import React, { useState } from 'react';
import { CATEGORIES, OFFICIAL_UMBRELLAS } from '../constants';
import { Lang } from '../types';
import { getCategoryName } from '../src/utils/translations';
import { getCategoryUrl, isModifiedClick } from '../utils/urlRoutes';

interface NavbarMegaMenuProps {
  lang: Lang;
  setPage: (p: string) => void;
  setSelectedCategory: (catId: number | null) => void;
  setShowMegaMenu: (open: boolean) => void;
}

const NavbarMegaMenu: React.FC<NavbarMegaMenuProps> = ({
  lang,
  setPage,
  setSelectedCategory,
  setShowMegaMenu,
}) => {
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const tr3 = (ar: string, tr: string, en: string) => (isAr ? ar : isEn ? en : tr);
  const [megaMenuSearchQuery, setMegaMenuSearchQuery] = useState('');

  return (
    <div
      onMouseEnter={() => setShowMegaMenu(true)}
      onMouseLeave={() => setShowMegaMenu(false)}
      className="absolute top-full left-0 right-0 bg-white border-t border-slate-200 shadow-2xl rounded-b-[24px] p-6 lg:p-8 z-[95] animate-fade-in w-full max-w-[1680px] mx-auto max-h-[calc(100dvh-var(--header-height,148px)-16px)] overflow-y-auto"
    >
      {/* Header & Quick Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b border-slate-100 pb-5 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center text-lg font-black shrink-0 border border-orange-100">
            <i className="fas fa-sitemap"></i>
          </div>
          <div>
            <h3 className="font-black text-sm sm:text-base text-slate-800 tracking-tight flex items-center gap-2">
              <span>{tr3('تصفح جميع أقسام المتجر والخدمات', 'Tüm Mağaza Kategorileri ve Hizmetler', 'All Store Categories & Services')}</span>
            </h3>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              {tr3('اختر القسم المطلوب للانتقال المباشر وتصفح المنتجات', 'Hızlı erişim için bir kategori veya alt bölüm seçin.', 'Select any category for direct customization.')}
            </p>
          </div>
        </div>

        {/* Internal Quick Search for Mega Menu */}
        <div className="relative w-full sm:w-72">
          <i className="fas fa-search absolute rtl:right-3 ltr:left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none"></i>
          <input
            type="text"
            value={megaMenuSearchQuery}
            onChange={(e) => setMegaMenuSearchQuery(e.target.value)}
            placeholder={tr3('بحث سريع داخل الأقسام...', 'Kategorilerde hızlı ara...', 'Quick search in categories...')}
            className="w-full bg-slate-50 border border-slate-200 rounded-xl rtl:pr-8 rtl:pl-8 ltr:pl-8 ltr:pr-8 py-2 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-orange-500 focus:bg-white transition"
          />
          {megaMenuSearchQuery && (
            <button
              onClick={() => setMegaMenuSearchQuery('')}
              className="absolute rtl:left-2.5 ltr:right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
            >
              <i className="fas fa-times"></i>
            </button>
          )}
        </div>
      </div>

      {/* Multi-Column Grid showing the Main Categories and their Sub-Categories */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 text-start">
        {OFFICIAL_UMBRELLAS.map((umb) => {
          const subCats = CATEGORIES.filter((c) => umb.catIds.includes(c.id));
          const filteredSubCats = megaMenuSearchQuery.trim()
            ? subCats.filter((sc) => {
                const q = megaMenuSearchQuery.trim().toLowerCase();
                return (
                  sc.nameAr.toLowerCase().includes(q) ||
                  sc.nameTr.toLowerCase().includes(q) ||
                  umb.nameAr.toLowerCase().includes(q) ||
                  umb.nameTr.toLowerCase().includes(q)
                );
              })
            : subCats;

          if (megaMenuSearchQuery.trim() && filteredSubCats.length === 0) return null;

          return (
            <div
              key={umb.id}
              className="bg-slate-50/70 hover:bg-slate-50 border border-slate-200/80 hover:border-orange-200 rounded-2xl p-4 transition duration-200 flex flex-col justify-between group/catcard"
            >
              <div>
                {/* Section Header */}
                <a
                  href={getCategoryUrl(-umb.umbrellaId, lang)}
                  onClick={(e) => {
                    if (isModifiedClick(e)) return;
                    e.preventDefault();
                    setPage('shop');
                    setSelectedCategory(-umb.umbrellaId);
                    setShowMegaMenu(false);
                  }}
                  className="w-full text-start flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-slate-200/80 group-hover/catcard:border-orange-200 transition cursor-pointer no-underline"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-white text-orange-600 border border-slate-200/80 group-hover/catcard:border-orange-300 group-hover/catcard:bg-orange-500 group-hover/catcard:text-white transition flex items-center justify-center shrink-0 shadow-2xs">
                      <i className={`fas ${umb.icon} text-xs`}></i>
                    </div>
                    <div className="min-w-0">
                      <span className="font-black text-xs text-slate-900 group-hover/catcard:text-orange-600 transition leading-snug block">
                        {lang === 'ar' ? umb.nameAr : lang === 'en' ? umb.nameEn : umb.nameTr}
                      </span>
                      <span className="text-[10px] font-bold text-slate-400 block truncate">
                        {lang === 'ar' ? umb.shortNameTr : umb.shortNameAr}
                      </span>
                    </div>
                  </div>
                  <i className="fas fa-arrow-left rtl:block ltr:hidden text-[10px] text-slate-300 group-hover/catcard:text-orange-500 group-hover/catcard:-translate-x-1 transition shrink-0"></i>
                  <i className="fas fa-arrow-right ltr:block rtl:hidden text-[10px] text-slate-300 group-hover/catcard:text-orange-500 group-hover/catcard:translate-x-1 transition shrink-0"></i>
                </a>

                {/* Sub-Categories List */}
                <div className="space-y-1 max-h-60 overflow-y-auto pe-1 custom-scrollbar">
                  {filteredSubCats.map((sc) => (
                    <a
                      key={sc.id}
                      href={getCategoryUrl(sc.id, lang)}
                      onClick={(e) => {
                        if (isModifiedClick(e)) return;
                        e.preventDefault();
                        setPage('shop');
                        setSelectedCategory(sc.id);
                        setShowMegaMenu(false);
                      }}
                      className="w-full text-start py-1.5 px-2 rounded-lg text-[11px] text-slate-700 hover:text-orange-600 hover:bg-white transition flex items-center gap-2 group/pitem font-bold cursor-pointer no-underline"
                    >
                      <i className={`fas ${sc.icon} text-[10px] text-slate-400 group-hover/pitem:text-orange-500 transition w-3.5 text-center shrink-0`}></i>
                      <span className="leading-snug">{getCategoryName(sc, lang)}</span>
                    </a>
                  ))}
                </div>
              </div>

              {/* View Entire Category Group Link */}
              <a
                href={getCategoryUrl(-umb.umbrellaId, lang)}
                onClick={(e) => {
                  if (isModifiedClick(e)) return;
                  e.preventDefault();
                  setPage('shop');
                  setSelectedCategory(-umb.umbrellaId);
                  setShowMegaMenu(false);
                }}
                className="mt-3 pt-2 border-t border-slate-200/60 w-full text-start text-[10px] font-extrabold text-orange-600 hover:text-orange-700 flex items-center justify-between gap-1 cursor-pointer no-underline"
              >
                <span>{tr3('تصفح كافة منتجات القسم', `Tüm ${umb.shortNameTr} Ürünleri`, 'Browse All Category Products')}</span>
                <i className="fas fa-arrow-left rtl:rotate-0 ltr:rotate-180 text-[10px]"></i>
              </a>
            </div>
          );
        })}
      </div>

      {/* Bottom Bar inside Mega Menu */}
      <div className="mt-8 pt-5 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-50 rounded-2xl p-4">
        <div className="flex items-center gap-3">
          <span className="bg-orange-600 text-white text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full shrink-0">
            {tr3('جودة المصنع مباشرة', 'Fabrikadan Doğrudan', 'Factory Direct Quality')}
          </span>
          <p className="text-xs text-slate-600 font-bold">
            {tr3(
              'تصفح واطلب جميع أنواع اللوحات، المطبوعات، التغليف، والهدايا بأعلى معايير الجودة',
              'Seçilen adet ve özelliklere göre tüm fiyatlar anlık hesaplanır.',
              'Browse and order all signage, prints, packaging, and gifts with instant pricing.'
            )}
          </p>
        </div>
        <a
          href={getCategoryUrl(0, lang)}
          onClick={(e) => {
            if (isModifiedClick(e)) return;
            e.preventDefault();
            setPage('shop');
            setSelectedCategory(0);
            setShowMegaMenu(false);
          }}
          className="bg-orange-600 hover:bg-orange-700 text-white text-xs font-black px-5 py-2.5 rounded-xl transition shadow-xs cursor-pointer shrink-0 flex items-center gap-2 no-underline"
        >
          <span>{tr3('عرض جميع المنتجات في المتجر', 'Tümünü Mağazada Gör', 'View All Products in Shop')}</span>
          <i className="fas fa-arrow-left rtl:rotate-0 ltr:rotate-180 text-[10px]"></i>
        </a>
      </div>
    </div>
  );
};

export default NavbarMegaMenu;
