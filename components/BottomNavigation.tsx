import React from 'react';
import { createPortal } from 'react-dom';
import { Lang } from '../types';

interface BottomNavigationProps {
  lang: Lang;
  currentPage: string;
  setCurrentPage: (page: string) => void;
  cartCount: number;
  favoritesCount: number;
  isSimplifiedMode?: boolean;
  onPrefetchPage?: (page: string) => void;
}

const BottomNavigation: React.FC<BottomNavigationProps> = ({
  lang,
  currentPage,
  setCurrentPage,
  cartCount,
  favoritesCount,
  onPrefetchPage,
}) => {
  const navItems = [
    {
      id: 'home',
      labelAr: 'الرئيسية',
      labelTr: 'Ana Sayfa',
      labelEn: 'Home',
      icon: 'fa-home',
      page: 'home',
    },
    {
      id: 'categories',
      labelAr: 'المتجر',
      labelTr: 'Mağaza',
      labelEn: 'Shop',
      icon: 'fa-store',
      page: 'shop',
    },
    {
      id: 'favorites',
      labelAr: 'المفضلة',
      labelTr: 'Favorilerim',
      labelEn: 'Favorites',
      icon: 'fa-heart',
      page: 'favorites-page',
      badge: favoritesCount,
    },
    {
      id: 'cart',
      labelAr: 'السلة',
      labelTr: 'Sepetim',
      labelEn: 'Cart',
      icon: 'fa-shopping-bag',
      page: 'cart-page',
      badge: cartCount,
    },
    {
      id: 'account',
      labelAr: 'حسابي',
      labelTr: 'Hesabım',
      labelEn: 'Account',
      icon: 'fa-user',
      page: 'profile',
    },
  ];

  const navContent = (
    <nav
      id="bottom-nav-bar"
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      aria-label="Mobile navigation"
      className="fixed bottom-0 left-0 right-0 w-full z-[1050] bg-white/95 backdrop-blur-md border-t border-zinc-200/90 md:hidden safe-bottom pb-safe shadow-[0_-4px_16px_rgba(24,24,27,0.06)]"
    >
      <div className="grid grid-cols-5 h-16 items-center justify-center px-1.5">
        {navItems.map((item) => {
          const isActive = currentPage === item.page;
          const label = lang === 'ar' ? item.labelAr : lang === 'en' ? item.labelEn : item.labelTr;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setCurrentPage(item.page)}
              onMouseEnter={() => onPrefetchPage?.(item.page)}
              onTouchStart={() => onPrefetchPage?.(item.page)}
              onFocus={() => onPrefetchPage?.(item.page)}
              aria-label={label}
              aria-current={isActive ? 'page' : undefined}
              className="flex flex-col items-center justify-center min-h-[44px] min-w-[44px] h-full w-full relative group cursor-pointer select-none transition-transform duration-150 active:scale-95"
            >
              {isActive && (
                <span className="absolute top-0 inset-x-4 h-0.5 bg-orange-600 rounded-b-full" />
              )}

              <div className="relative flex flex-col items-center justify-center gap-1">
                <div
                  className={`relative flex items-center justify-center transition-colors duration-150 ${
                    isActive ? 'text-orange-600' : 'text-zinc-500 group-hover:text-zinc-800'
                  }`}
                >
                  <i className={`fas ${item.icon} text-[17px]`} />

                  {item.id !== 'account' && item.badge !== undefined && item.badge > 0 && (
                    <span className="absolute -top-1.5 -end-2.5 bg-orange-600 text-white text-[10.5px] font-bold font-mono tabular-nums min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center border-2 border-white">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </div>

                <span
                  className={`text-[11px] leading-none whitespace-nowrap transition-colors duration-150 ${
                    isActive ? 'text-orange-600 font-bold' : 'text-zinc-600 font-medium'
                  }`}
                >
                  {label}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </nav>
  );

  // Portal directly to document.body so Samsung Internet & Android Chrome never clip fixed bottom bars
  if (typeof document !== 'undefined' && document.body) {
    return createPortal(navContent, document.body);
  }

  return navContent;
};

export default React.memo(BottomNavigation);
