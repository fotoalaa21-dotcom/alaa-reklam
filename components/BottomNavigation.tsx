import React from 'react';
import { motion } from 'motion/react';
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
  const isAr = lang === 'ar';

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
      icon: 'fa-shopping-cart',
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

  return (
    <div 
      id="bottom-nav-bar" 
      className="fixed bottom-0 left-0 right-0 z-[1000] bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] md:hidden safe-bottom pb-safe"
    >
      <div className="grid grid-cols-5 h-16 items-center justify-center px-1">
        {navItems.map((item) => {
          const isActive = currentPage === item.page;
          const label = lang === 'ar' ? item.labelAr : lang === 'en' ? item.labelEn : item.labelTr;

          return (
            <button
              key={item.id}
              onClick={() => setCurrentPage(item.page)}
              onMouseEnter={() => onPrefetchPage?.(item.page)}
              onTouchStart={() => onPrefetchPage?.(item.page)}
              onFocus={() => onPrefetchPage?.(item.page)}
              aria-label={label}
              className="flex flex-col items-center justify-center h-full w-full relative group cursor-pointer select-none active:scale-95 transition-transform duration-100"
            >
              {/* Animated Top Active Dot / Line */}
              {isActive && (
                <motion.div
                  layoutId="activeTabGlow"
                  className="absolute top-0 w-8 h-1 bg-brand rounded-b-full shadow-xs"
                  transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                />
              )}

              <div className="relative flex flex-col items-center justify-center">
                {/* Icon Wrapper with Animated Spring */}
                <motion.div
                  animate={{
                    scale: isActive ? 1.15 : 1,
                    y: isActive ? -2 : 0,
                  }}
                  transition={{ type: 'spring', stiffness: 350, damping: 25 }}
                  className={`px-2.5 py-0.5 rounded-xl transition-colors duration-200 flex items-center justify-center relative ${
                    isActive ? 'bg-orange-50 text-brand' : 'text-slate-400 group-hover:text-slate-600'
                  }`}
                >
                  <i className={`fas ${item.icon} text-base sm:text-lg`} />

                  {/* Animated Badge */}
                  {item.id !== 'account' && item.badge !== undefined && item.badge > 0 && (
                    <motion.span
                      key={item.badge}
                      initial={{ scale: 0.5, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: 'spring', stiffness: 500, damping: 20 }}
                      className="absolute -top-1.5 -right-2 bg-brand text-white text-[11px] font-black min-w-[1.125rem] h-4 px-1 rounded-full flex items-center justify-center border-2 border-white shadow-xs"
                    >
                      {item.badge}
                    </motion.span>
                  )}
                </motion.div>

                {/* Animated Label */}
                <motion.span
                  animate={{
                    fontWeight: isActive ? 800 : 500,
                  }}
                  className={`text-[10px] mt-0.5 tracking-tight transition-colors duration-200 ${
                    isActive ? 'text-brand' : 'text-slate-400'
                  }`}
                >
                  {label}
                </motion.span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default React.memo(BottomNavigation);

