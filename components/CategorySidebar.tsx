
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
    <div className="w-full lg:w-1/4 space-y-3 h-fit lg:sticky lg:top-24 z-20">
      {/* Mobile View: Horizontal Scrollable Chips */}
      <div className="lg:hidden w-full -mx-4 px-4 md:mx-0 md:px-0">
        <label className="block text-sm font-bold text-gray-700 mb-2 px-1">
           {lang === 'ar' ? 'الأقسام' : 'Kategoriler'}
        </label>
        <div className="flex gap-3 overflow-x-auto pb-2 custom-scrollbar snap-x hide-scrollbar">
            <button 
                onClick={() => setActiveCat(null)}
                className={`shrink-0 px-5 py-2.5 rounded-full border flex items-center gap-2 text-sm font-bold whitespace-nowrap snap-start transition shadow-sm ${
                activeCat === null 
                    ? 'bg-blue-600 text-white border-blue-600 ring-2 ring-blue-200' 
                    : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}
            >
                <i className="fas fa-th-large"></i>
                {lang === 'ar' ? 'الكل' : 'Tümü'}
            </button>
            
            {CATEGORIES.map(cat => (
                <button 
                key={cat.id}
                onClick={() => setActiveCat(cat.id)}
                className={`shrink-0 px-5 py-2.5 rounded-full border flex items-center gap-2 text-sm font-bold whitespace-nowrap snap-start transition shadow-sm ${
                    activeCat === cat.id 
                    ? 'bg-blue-600 text-white border-blue-600 ring-2 ring-blue-200' 
                    : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}
                >
                <i className={`fas ${cat.icon}`}></i>
                {lang === 'ar' ? cat.nameAr : cat.nameTr}
                </button>
            ))}
        </div>
      </div>

      {/* Desktop View: Vertical Sidebar List */}
      <div className="hidden lg:block space-y-2 overflow-y-auto max-h-[calc(100vh-100px)] custom-scrollbar pb-4 pr-2 pl-2">
         <button 
            onClick={() => setActiveCat(null)}
            className={`w-full p-3 rounded-xl border transition-all flex items-center justify-between group ${
              activeCat === null 
                ? 'bg-white border-blue-500 ring-1 ring-blue-500 text-blue-700 shadow-sm' 
                : 'bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100'
            }`}
          >
            <div className="flex items-center gap-3">
               <i className={`fas fa-th-large ${activeCat === null ? 'text-blue-600' : 'text-gray-400 group-hover:text-gray-600'}`}></i>
               <span className="font-bold text-sm">
                 {lang === 'ar' ? 'كل الأقسام' : 'Tüm Kategoriler'}
               </span>
            </div>
            {activeCat === null && <i className="fas fa-check text-blue-600 text-xs"></i>}
          </button>

          {CATEGORIES.map(cat => (
            <button 
              key={cat.id}
              onClick={() => setActiveCat(cat.id)}
              className={`w-full p-3 rounded-xl border transition-all flex items-center justify-between group ${
                activeCat === cat.id 
                  ? 'bg-white border-blue-500 ring-1 ring-blue-500 text-blue-700 shadow-sm' 
                  : 'bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100'
              }`}
            >
              <div className="flex items-center gap-3">
                <i className={`fas ${cat.icon} w-5 text-center ${activeCat === cat.id ? 'text-blue-600' : 'text-gray-400 group-hover:text-gray-600'}`}></i>
                <span className="font-bold text-sm text-start">
                  {lang === 'ar' ? cat.nameAr : cat.nameTr}
                </span>
              </div>
              {activeCat === cat.id && <i className="fas fa-check text-blue-600 text-xs"></i>}
            </button>
          ))}
      </div>
    </div>
  );
};

export default React.memo(CategorySidebar);
