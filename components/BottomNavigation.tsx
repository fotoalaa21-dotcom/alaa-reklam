import React from 'react';
import { Lang } from '../types';

interface BottomNavigationProps {
  lang: Lang;
  currentPage: string;
  setCurrentPage: (page: string) => void;
  cartCount: number;
  favoritesCount: number;
}

const BottomNavigation: React.FC<BottomNavigationProps> = ({
  lang,
  currentPage,
  setCurrentPage,
  cartCount,
  favoritesCount,
}) => {
  const isAr = lang === 'ar';

  const navItems = [
    {
      id: 'home',
      labelAr: 'الرئيسية',
      labelTr: 'Ana Sayfa',
      icon: 'fa-home',
      page: 'home',
    },
    {
      id: 'categories',
      labelAr: 'الأقسام',
      labelTr: 'Kategoriler',
      icon: 'fa-th-large',
      page: 'shop',
    },
    {
      id: 'cart',
      labelAr: 'السلة',
      labelTr: 'Sepetim',
      icon: 'fa-shopping-basket',
      page: 'cart-page',
      badge: cartCount,
    },
    {
      id: 'favorites',
      labelAr: 'المفضلة',
      labelTr: 'Favorilerim',
      icon: 'fa-heart',
      page: 'favorites-page',
      badge: favoritesCount,
    },
    {
      id: 'account',
      labelAr: 'حسابي',
      labelTr: 'Hesabım',
      icon: 'fa-user',
      page: 'profile',
    },
  ];

  return (
    <div id="bottom-nav-bar" className="fixed bottom-0 left-0 right-0 z-[40] bg-white/90 backdrop-blur-md border-t border-slate-100 shadow-[0_-4px_20px_rgba(0,0,0,0.05)] md:hidden safe-bottom pb-safe">
      <div className="grid grid-cols-5 h-16 items-center justify-center">
        {navItems.map((item) => {
          const isActive = currentPage === item.page;
          const label = isAr ? item.labelAr : item.labelTr;

          return (
            <button
              key={item.id}
              onClick={() => setCurrentPage(item.page)}
              className="flex flex-col items-center justify-center h-full w-full relative transition-all duration-250 active:scale-95"
            >
              <div className="relative flex flex-col items-center justify-center">
                {/* Active Highlight Glow background */}
                {isActive && (
                  <span className="absolute -top-1 w-8 h-8 rounded-full bg-blue-50 -z-10 animate-scale-up" />
                )}

                {/* Icon */}
                <i
                  className={`fas ${item.icon} text-lg transition-colors duration-200 ${
                    isActive ? 'text-blue-600 scale-110' : 'text-slate-400'
                  }`}
                />

                {/* Badge if exists and is greater than 0 */}
                {item.badge !== undefined && item.badge > 0 ? (
                  <span className="absolute -top-2 -right-2 bg-rose-500 text-white text-[9px] font-black w-4.5 h-4.5 rounded-full flex items-center justify-center border border-white animate-pulse">
                    {item.badge}
                  </span>
                ) : null}

                {/* Label */}
                <span
                  className={`text-[9px] font-bold mt-1 tracking-tight transition-colors duration-200 ${
                    isActive ? 'text-blue-600' : 'text-slate-400'
                  }`}
                >
                  {label}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default React.memo(BottomNavigation);
