
import React from 'react';
import { CATEGORIES } from '../constants';
import { Lang } from '../types';

interface CategorySidebarProps {
  activeCat: number | null;
  setActiveCat: (id: number | null) => void;
  lang: Lang;
}

const CategorySidebar: React.FC<CategorySidebarProps> = ({ activeCat, setActiveCat, lang }) => {
  const isAr = lang === 'ar';

  return (
    <div className="w-full lg:w-1/4 space-y-2 h-fit lg:sticky lg:top-24 z-20">
      {/* Mobile View: Horizontal Scrollable Category Chips */}
      <div className="lg:hidden w-full -mx-2 px-2">
        <div className="flex gap-2 overflow-x-auto pb-2 custom-scrollbar snap-x hide-scrollbar">
          {CATEGORIES.map(cat => (
            <button 
              key={cat.id}
              onClick={() => setActiveCat(cat.id === activeCat ? null : cat.id)}
              className={`shrink-0 px-3.5 py-2 rounded-2xl border flex items-center gap-2 text-xs font-bold whitespace-nowrap snap-start transition cursor-pointer ${
                activeCat === cat.id 
                  ? 'bg-orange-500 text-white border-orange-500 shadow-xs' 
                  : 'bg-white text-slate-700 border-slate-200/80 hover:bg-slate-50'
              }`}
            >
              <div className={`w-6 h-6 rounded-lg flex items-center justify-center text-[11px] ${
                activeCat === cat.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600 shadow-2xs'
              }`}>
                <i className={`fas ${cat.icon || 'fa-folder'}`}></i>
              </div>
              <span>{isAr ? cat.nameAr : cat.nameTr}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Desktop View: Modern Mac-style Sidebar List */}
      <div className="hidden lg:block bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-3xl p-3.5 shadow-sm space-y-2 overflow-y-auto max-h-[calc(100vh-120px)] custom-scrollbar">
        
        {/* Mac-style Window Controls Header */}
        <div className="flex items-center justify-between pb-3 mb-1 border-b border-slate-100 px-1 pt-0.5">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block shadow-2xs"></span>
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block shadow-2xs"></span>
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block shadow-2xs"></span>
          </div>

          <span className="text-xs font-black text-slate-800">
            {isAr ? 'الأقسام والخدمات' : 'Kategoriler'}
          </span>

          {activeCat !== null ? (
            <button
              onClick={() => setActiveCat(null)}
              className="text-[10px] font-extrabold text-orange-600 hover:text-orange-700 hover:underline cursor-pointer"
            >
              {isAr ? 'عرض الكل' : 'Tümü'}
            </button>
          ) : (
            <div className="w-4"></div>
          )}
        </div>

        {/* Category Items */}
        <div className="space-y-1 pt-1">
          {CATEGORIES.map(cat => {
            const isActive = activeCat === cat.id;
            return (
              <button 
                key={cat.id}
                onClick={() => setActiveCat(isActive ? null : cat.id)}
                className={`group w-full p-2.5 rounded-2xl transition-all duration-200 flex items-center justify-between relative cursor-pointer ${
                  isActive 
                    ? 'bg-orange-50/90 text-orange-950 font-black shadow-2xs' 
                    : 'hover:bg-slate-100/80 text-slate-700 hover:text-slate-900'
                }`}
              >
                {/* Active Accent Bar */}
                {isActive && (
                  <span className={`absolute top-2 bottom-2 w-1.5 bg-orange-500 rounded-full ${
                    isAr ? 'end-0.5' : 'start-0.5'
                  }`}></span>
                )}

                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs transition-all duration-200 shrink-0 ${
                    isActive 
                      ? 'bg-orange-500 text-white shadow-xs scale-105' 
                      : 'bg-slate-100 text-slate-600 group-hover:bg-slate-200 group-hover:text-slate-900 group-hover:scale-105'
                  }`}>
                    <i className={`fas ${cat.icon || 'fa-folder'}`}></i>
                  </div>
                  <span className="font-bold text-xs text-start truncate">
                    {isAr ? cat.nameAr : cat.nameTr}
                  </span>
                </div>

                {isActive ? (
                  <i className="fas fa-check text-orange-600 text-xs shrink-0 pe-2"></i>
                ) : (
                  <i className={`fas ${isAr ? 'fa-chevron-left' : 'fa-chevron-right'} text-slate-300 text-[10px] group-hover:text-slate-500 transition-transform shrink-0`}></i>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default React.memo(CategorySidebar);
