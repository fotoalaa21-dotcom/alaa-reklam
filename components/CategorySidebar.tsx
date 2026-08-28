
import React from 'react';
import { CATEGORIES } from '../constants';
import { Lang } from '../types';

interface CategorySidebarProps {
  activeCat: number | null;
  setActiveCat: (id: number | null) => void;
  lang: Lang;
}

const CategorySidebar: React.FC<CategorySidebarProps> = ({ activeCat, setActiveCat, lang }) => {
  return (
    <div className="w-full lg:w-1/4 space-y-2 h-fit lg:sticky lg:top-24 z-20">
      {/* Mobile View: Horizontal Scrollable Category Chips */}
      <div className="lg:hidden w-full -mx-2 px-2">
        <div className="flex gap-2 overflow-x-auto pb-2 custom-scrollbar snap-x hide-scrollbar">
          {CATEGORIES.map(cat => (
            <button 
              key={cat.id}
              onClick={() => setActiveCat(cat.id === activeCat ? null : cat.id)}
              className={`shrink-0 px-3.5 py-2 rounded-xl border flex items-center gap-2 text-xs font-bold whitespace-nowrap snap-start transition ${
                activeCat === cat.id 
                  ? 'bg-[#f27a1a] text-white border-[#f27a1a] shadow-xs' 
                  : 'bg-[#f3f3f4] text-slate-700 border-[#eeeeee] hover:bg-slate-200/80'
              }`}
            >
              <div className={`w-6 h-6 rounded-lg flex items-center justify-center text-[11px] ${
                activeCat === cat.id ? 'bg-white/20 text-white' : 'bg-white text-slate-500 shadow-2xs'
              }`}>
                <i className={`fas ${cat.icon}`}></i>
              </div>
              <span>{lang === 'ar' ? cat.nameAr : cat.nameTr}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Desktop View: Vertical Sidebar List with Split-View Layout */}
      <div className="hidden lg:block bg-[#f8fafc] border border-[#eeeeee] rounded-2xl p-3 space-y-1.5 overflow-y-auto max-h-[calc(100vh-120px)] custom-scrollbar">
        <div className="px-2 py-1.5 mb-1 border-b border-[#eeeeee] flex items-center justify-between">
          <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
            {lang === 'ar' ? 'تصنيفات المطبوعات والخدمات' : 'Kategoriler'}
          </span>
          {activeCat !== null && (
            <button
              onClick={() => setActiveCat(null)}
              className="text-[10px] font-bold text-[#f27a1a] hover:underline"
            >
              {lang === 'ar' ? 'عرض الكل' : 'Tümünü Göster'}
            </button>
          )}
        </div>

        {CATEGORIES.map(cat => (
          <button 
            key={cat.id}
            onClick={() => setActiveCat(cat.id === activeCat ? null : cat.id)}
            className={`w-full p-2.5 rounded-xl border transition-all flex items-center justify-between group ${
              activeCat === cat.id 
                ? 'bg-white border-l-4 rtl:border-r-4 rtl:border-l-0 border-[#f27a1a] text-[#f27a1a] font-black shadow-xs' 
                : 'bg-white/70 hover:bg-white border-[#eeeeee] text-slate-700 hover:text-slate-900'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs transition ${
                activeCat === cat.id 
                  ? 'bg-[#f27a1a] text-white shadow-xs' 
                  : 'bg-[#f3f3f4] text-slate-500 group-hover:bg-slate-200 group-hover:text-slate-800'
              }`}>
                <i className={`fas ${cat.icon}`}></i>
              </div>
              <span className="font-bold text-xs text-start">
                {lang === 'ar' ? cat.nameAr : cat.nameTr}
              </span>
            </div>
            {activeCat === cat.id ? (
              <i className="fas fa-check text-[#f27a1a] text-xs"></i>
            ) : (
              <i className="fas fa-chevron-left text-slate-300 text-[10px] group-hover:text-slate-500 rtl:rotate-0 ltr:rotate-180"></i>
            )}
          </button>
        ))}
      </div>
    </div>
  );
};

export default React.memo(CategorySidebar);
