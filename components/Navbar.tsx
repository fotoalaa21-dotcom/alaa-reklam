
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { OFFICIAL_UMBRELLAS, PRODUCTS_DB } from '../constants';
import { Lang, User, CartItem, Product } from '../types';
import { listenToPromoNotificationBadge, listenToUnreadSupportCount, signOutUser, clearLocalSessionCache } from '../firebaseService';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Package,
  Crown,
  Heart,
  Settings,
  ShoppingBag,
  Layers,
  Factory,
} from 'lucide-react';
import {
  findCategoryForSearch,
  getPredictiveSearchSuggestions,
} from '../searchUtils';
import { getProductDefaultImage } from '../utils/productImageHelper';

import NavbarMegaMenu from './NavbarMegaMenu';
import NavbarMobileMenu from './NavbarMobileMenu';
import NavbarNotificationsPanel from './NavbarNotificationsPanel';
import { useCurrency } from '../CurrencyContext';
import { trackUserBehavior } from '../recommendationEngine';
import { PWAInstallButton } from './PWAInstallButton';
import { t, getProductName, applyPageTranslation } from '../src/utils/translations';
import { useHorizontalScrollArrows } from '../hooks/useDraggableScroll';
import { getCategoryUrl, getProductUrl, getPageUrl, isModifiedClick } from '../utils/urlRoutes';
import { useSiteConfig } from '../SiteConfigContext';
import { AnimatedHeartIcon, AnimatedCartBagIcon } from './ui/MicroIcons';

interface NavbarProps {
  lang: Lang;
  setLang: (l: Lang) => void;
  setPage: (p: string) => void;
  currentPage: string;
  previousPage?: string;
  cartCount: number;
  favCount: number;
  openCart: () => void;
  openFav: () => void;
  openCameraMeasurer: () => void;
  onOpenAISearch?: (initialQuery?: string) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  selectedCategory: number | null;
  setSelectedCategory: (catId: number | null) => void;
  currentUser: User | null;
  setCurrentUser: (u: User | null) => void;
  addToCart?: (item: CartItem) => void;
  onOpenProductModal?: (product: Product) => void;
  darkMode?: boolean;
  toggleDarkMode?: () => void;
  onPrefetchPage?: (page: string) => void;
}

const Navbar: React.FC<NavbarProps> = ({ 
  lang, 
  setLang, 
  setPage, 
  currentPage,
  previousPage,
  cartCount, 
  favCount, 
  openCart, 
  openFav, 
  openCameraMeasurer,
  onOpenAISearch,
  searchQuery,
  setSearchQuery,
  selectedCategory,
  setSelectedCategory,
  currentUser,
  setCurrentUser,
  addToCart,
  onOpenProductModal,
  darkMode,
  toggleDarkMode,
  onPrefetchPage
}) => {
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const tr3 = (ar: string, tr: string, en: string) => isAr ? ar : isEn ? en : tr;

  const { currency, setCurrency, usdToTry, eurToTry, tryToSyp, isLive, visibleCurrencies } = useCurrency();
  const { siteConfig } = useSiteConfig();
  const headerBrandLogo = siteConfig?.hero?.siteLogoUrl?.trim() || '/assets/brand/alaa_brand_icon.jpg?v=2';
  useEffect(() => {
    try {
      if (siteConfig?.hero?.siteLogoUrl?.trim()) {
        localStorage.setItem('alaa_site_logo_url', siteConfig.hero.siteLogoUrl.trim());
      } else {
        localStorage.removeItem('alaa_site_logo_url');
      }
    } catch (_) {}
  }, [siteConfig?.hero?.siteLogoUrl]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showMegaMenu, setShowMegaMenu] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [localQuery, setLocalQuery] = useState(searchQuery);
  const [showNotificationsDropdown, setShowNotificationsDropdown] = useState(false);
  const [showLocaleMenu, setShowLocaleMenu] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [unreadPromoCount, setUnreadPromoCount] = useState(0);
  const [unreadSupportCount, setUnreadSupportCount] = useState(0);

  useEffect(() => {
    setAvatarFailed(false);
  }, [currentUser?.photoUrl]);

  const notificationsRef = useRef<HTMLDivElement>(null);
  const localeMenuRef = useRef<HTMLDivElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const categoryBarRef = useRef<HTMLDivElement>(null);
  const { canScrollPrev: canScrollCatPrev, canScrollNext: canScrollCatNext } = useHorizontalScrollArrows(categoryBarRef, [lang]);
  const [profileMobileSubTitle, setProfileMobileSubTitle] = useState<string>('');
  const [profileMobileView, setProfileMobileView] = useState<string>('menu');
  const [catalogSyncTick, setCatalogSyncTick] = useState(0);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState<number>(-1);

  useEffect(() => {
    const onCatalogUpdated = () => setCatalogSyncTick((t) => t + 1);
    window.addEventListener('alaa-categories-updated', onCatalogUpdated);
    window.addEventListener('alaa-products-synced', onCatalogUpdated);
    return () => {
      window.removeEventListener('alaa-categories-updated', onCatalogUpdated);
      window.removeEventListener('alaa-products-synced', onCatalogUpdated);
    };
  }, []);

  const scrollCategoryBar = (direction: 'prev' | 'next') => {
    const el = categoryBarRef.current;
    if (!el) return;
    const step = 280;
    const delta = isAr
      ? (direction === 'next' ? -step : step)
      : (direction === 'next' ? step : -step);
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  useEffect(() => {
    const handleProfileViewChanged = (e: any) => {
      const view = e.detail?.view || 'menu';
      const title = e.detail?.title || '';
      setProfileMobileView(view);
      setProfileMobileSubTitle(title);
    };
    window.addEventListener('alaa-profile-view-changed', handleProfileViewChanged);
    return () => window.removeEventListener('alaa-profile-view-changed', handleProfileViewChanged);
  }, []);

  // Dynamic Header Height Calculation via useLayoutEffect + ResizeObserver + fonts.ready
  useLayoutEffect(() => {
    let isMounted = true;
    const updateHeaderHeight = () => {
      if (!isMounted || !navRef.current) return;
      const rect = navRef.current.getBoundingClientRect();
      const height = Math.ceil(rect.height);
      if (height > 0) {
        document.documentElement.style.setProperty('--header-height', `${height}px`);
      }
    };

    updateHeaderHeight();

    let resizeObserver: ResizeObserver | null = null;
    if (navRef.current && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        updateHeaderHeight();
      });
      resizeObserver.observe(navRef.current);
    }

    window.addEventListener('resize', updateHeaderHeight, { passive: true });
    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
      document.fonts.ready.then(updateHeaderHeight).catch(() => {});
    }

    return () => {
      isMounted = false;
      window.removeEventListener('resize', updateHeaderHeight);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
    };
  }, [currentPage, lang]);

  // Reset --header-height when Navbar unmounts (e.g. entering Admin or Invoice view)
  useEffect(() => {
    return () => {
      document.documentElement.style.setProperty('--header-height', '0px');
    };
  }, []);

  // Close dropdowns on click outside or Escape key
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (notificationsRef.current && !notificationsRef.current.contains(target)) {
        setShowNotificationsDropdown(false);
      }
      if (localeMenuRef.current && !localeMenuRef.current.contains(target)) {
        setShowLocaleMenu(false);
      }
      if (accountMenuRef.current && !accountMenuRef.current.contains(target)) {
        setShowAccountMenu(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setShowAccountMenu(false);
        setShowNotificationsDropdown(false);
        setShowLocaleMenu(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!currentUser) {
      setShowAccountMenu(false);
    }
  }, [currentUser]);

  // Sync with global query
  useEffect(() => {
    setLocalQuery(searchQuery);
  }, [searchQuery]);

  // Debounce input to prevent freezes while keeping shop filtering snappy
  useEffect(() => {
    const handler = setTimeout(() => {
      setSearchQuery(localQuery);
    }, 150);
    return () => clearTimeout(handler);
  }, [localQuery, setSearchQuery]);

  // Custom toast notification system
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'info' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 4000);
  };

  // Notification Details Modal State (rendered lazily inside NavbarNotificationsPanel)
  const [selectedNotificationModal, setSelectedNotificationModal] = useState<any | null>(null);

  // Lightweight live badge-only listener for Notification Bell (heavy panel & full 100-item list load lazily on click)
  const isNotificationAdmin =
    currentUser?.role === 'admin' ||
    currentUser?.role === 'super_admin' ||
    Boolean(currentUser?.isAdmin);

  useEffect(() => {
    const unsubscribe = listenToPromoNotificationBadge(
      { userEmail: currentUser?.email || null, isAdmin: isNotificationAdmin },
      (count) => setUnreadPromoCount(count)
    );
    return () => unsubscribe();
  }, [currentUser?.email, isNotificationAdmin]);

  // Lightweight live badge-only listener for unread Support messages (message content loads only in ProfilePage -> Support)
  useEffect(() => {
    if (!currentUser?.id) {
      setUnreadSupportCount(0);
      return;
    }
    const unsubscribe = listenToUnreadSupportCount(currentUser.id, (count) => {
      setUnreadSupportCount(count);
    });
    return () => unsubscribe();
  }, [currentUser?.id]);

  const handleNavbarLogout = async () => {
    setShowAccountMenu(false);
    setMobileMenuOpen(false);
    try {
      await signOutUser();
    } catch (err) {
      console.error('Error signing out:', err);
    }
    clearLocalSessionCache();
    setCurrentUser(null);
    window.dispatchEvent(new Event('alaa-user-changed'));
    showToast(
      tr3('🔒 تم تسجيل الخروج بنجاح. نراك قريباً!', '🔒 Başarıyla çıkış yapıldı. Tekrar görüşmek üzere!', '🔒 Signed out successfully. See you soon!'),
      'success'
    );
    if (currentPage === 'admin' || currentPage === 'profile' || currentPage === 'profile-page') {
      setPage('home');
    }
  };

  const toggleNotifications = () => {
    setShowNotificationsDropdown((prev) => !prev);
  };

  // Live Keystroke-by-Keystroke Predictive Autocomplete ("reads the customer's mind as they type")
  const smartSuggestions = React.useMemo(() => {
    return getPredictiveSearchSuggestions(localQuery, lang);
  }, [localQuery, lang, catalogSyncTick]);

  // Reset highlighted keyboard row whenever query changes
  useEffect(() => {
    setActiveSuggestionIdx(-1);
  }, [localQuery]);

  const executeLiveSearch = (queryValue: string, explicitCatId?: number | null) => {
    const trimmed = queryValue.trim();
    if (trimmed) {
      trackUserBehavior({ action: 'search', query: trimmed });
    }
    setLocalQuery(queryValue);
    setSearchQuery(queryValue);
    setPage('shop');
    const matchedCatId = explicitCatId !== undefined ? explicitCatId : findCategoryForSearch(trimmed, lang);
    setSelectedCategory(matchedCatId);
    setShowSuggestions(false);
  };

  const renderHighlightedMatch = (text: string, query: string) => {
    const q = query.trim();
    if (!q) return text;
    const tokens = q.split(/\s+/).filter(t => t.length >= 1);
    if (tokens.length === 0) return text;
    try {
      const escaped = tokens.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
      const regex = new RegExp(`(${escaped})`, 'gi');
      const parts = text.split(regex);
      return parts.map((part, i) =>
        tokens.some(t => part.toLowerCase() === t.toLowerCase()) ? (
          <mark key={i} className="bg-orange-100 text-orange-800 rounded px-0.5 font-black">{part}</mark>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      );
    } catch {
      return text;
    }
  };

  const renderUnifiedSuggestionsDropdown = () => {
    if (!showSuggestions) return null;
    const hasContent =
      smartSuggestions.completions.length > 0 ||
      smartSuggestions.categories.length > 0 ||
      smartSuggestions.products.length > 0 ||
      smartSuggestions.popular.length > 0;
    if (!hasContent) return null;

    const trimmedLocal = localQuery.trim();

    return (
      <div className="absolute top-full left-0 right-0 mt-1.5 bg-white border border-slate-200 shadow-2xl rounded-2xl z-[9999] overflow-hidden p-3 animate-fade-in flex flex-col gap-3 max-w-full max-h-[440px] overflow-y-auto custom-scrollbar text-start ring-1 ring-slate-900/5">
        
        {/* 0. Instant Predictive Auto-Completions as Customer Types */}
        {trimmedLocal.length > 0 && smartSuggestions.completions.length > 0 && (
          <div>
            <div className="text-[11px] font-black text-orange-600 uppercase tracking-wider mb-1.5 px-1 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <i className="fas fa-bolt text-orange-500"></i>
                <span>{tr3('توقعات البحث الفورية', 'Anlık Arama Tahminleri', 'Instant Search Predictions')}</span>
              </span>
              <span className="text-[10px] font-bold text-slate-400">
                {tr3('يتم التحديث مع كل حرف', 'Yazdıkça güncellenir', 'Live as you type')}
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              {smartSuggestions.completions.map((comp, idx) => (
                <button
                  key={`${comp}-${idx}`}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => executeLiveSearch(comp)}
                  className={`w-full text-start px-2.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center justify-between gap-2 cursor-pointer ${
                    activeSuggestionIdx === idx
                      ? 'bg-orange-50 text-orange-700'
                      : 'text-slate-700 hover:bg-orange-50/70 hover:text-orange-700'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <i className="fas fa-search text-[10px] text-orange-400 shrink-0"></i>
                    <span className="truncate">{renderHighlightedMatch(comp, trimmedLocal)}</span>
                  </span>
                  <span className="text-[10px] font-bold text-slate-400 shrink-0">
                    {tr3('بحث', 'Ara', 'Search')}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 1. Categorized Search / Quick Sections */}
        {smartSuggestions.categories.length > 0 && (
          <div>
            <div className="text-[11px] font-black text-slate-400 uppercase tracking-wider mb-1 px-1 flex items-center gap-1">
              <i className="fas fa-th-large text-slate-400"></i>
              <span>{tr3('الأقسام المطابقة', 'Eşleşen Kategoriler', 'Matching Categories')}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {smartSuggestions.categories.map((cat) => (
                <a
                  key={cat.id}
                  href={getCategoryUrl(cat.id, lang)}
                  onMouseDown={(e) => {
                    if (isModifiedClick(e)) return;
                    e.preventDefault();
                  }}
                  onClick={(e) => {
                    if (isModifiedClick(e)) return;
                    e.preventDefault();
                    setPage('shop');
                    setSelectedCategory(cat.id);
                    setLocalQuery('');
                    setSearchQuery('');
                    setShowSuggestions(false);
                  }}
                  className="bg-slate-50 hover:bg-orange-50 text-slate-700 hover:text-orange-600 border border-slate-200/80 hover:border-orange-300 rounded-lg px-2.5 py-1 text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer no-underline"
                >
                  <i className={`fas ${cat.icon} text-[11px] text-orange-500`}></i>
                  <span>{cat.text}</span>
                  {cat.count > 0 && (
                    <span className="text-[10px] text-slate-400 font-mono">({cat.count})</span>
                  )}
                </a>
              ))}
            </div>
          </div>
        )}

        {/* 2. Live Product Matches with Product Thumbnail Image */}
        {smartSuggestions.products.length > 0 && (
          <div>
            <div className="text-[11px] font-black text-slate-400 uppercase tracking-wider mb-1 px-1 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1">
                <i className="fas fa-box text-slate-400"></i>
                <span>{tr3('المنتجات المطابقة فوراً', 'Anında Eşleşen Ürünler', 'Instant Product Matches')}</span>
              </span>
              {trimmedLocal && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => executeLiveSearch(trimmedLocal)}
                  className="text-[10px] font-black text-orange-600 hover:text-orange-700 cursor-pointer"
                >
                  {tr3('عرض كل النتائج', 'Tümünü Gör', 'View All')}
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-1">
              {smartSuggestions.products.map((prod) => {
                const actualProduct = PRODUCTS_DB.find(p => p.id === String(prod.id));
                const prodHref = actualProduct ? getProductUrl(actualProduct, lang) : getCategoryUrl(prod.catId, lang);
                const thumbSrc = actualProduct ? getProductDefaultImage(actualProduct) : prod.image;
                return (
                  <div
                    key={prod.id}
                    className="w-full flex items-center justify-between p-1.5 rounded-xl hover:bg-orange-50/50 border border-transparent hover:border-orange-200/60 transition group/prod"
                  >
                    <a
                      href={prodHref}
                      onMouseDown={(e) => {
                        if (isModifiedClick(e)) return;
                        e.preventDefault();
                      }}
                      onClick={(e) => {
                        if (isModifiedClick(e)) return;
                        e.preventDefault();
                        if (actualProduct && onOpenProductModal) {
                          onOpenProductModal(actualProduct);
                          setShowSuggestions(false);
                          return;
                        }
                        executeLiveSearch(prod.text, prod.catId);
                      }}
                      className="text-start text-xs font-black text-slate-700 hover:text-orange-600 transition flex items-center gap-2.5 flex-grow cursor-pointer min-w-0 no-underline"
                    >
                      {thumbSrc?.trim() ? (
                        <img 
                          src={thumbSrc.trim()} 
                          alt={prod.text} 
                          className="w-9 h-9 rounded-lg object-cover shrink-0 border border-slate-200/80 shadow-2xs" loading="lazy" decoding="async" width={36} height={36}
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                          <i className="fas fa-search text-[10px]"></i>
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-[11.5px] font-extrabold text-slate-800 group-hover/prod:text-orange-600 truncate">
                          {renderHighlightedMatch(prod.text, trimmedLocal)}
                        </p>
                        <div className="flex items-center gap-2 text-[10.5px] text-slate-400 truncate">
                          {prod.category && <span className="truncate">{prod.category}</span>}
                          {prod.price > 0 && (
                            <span dir="ltr" className="font-mono font-black text-emerald-600 shrink-0">
                              {prod.price} TL
                            </span>
                          )}
                        </div>
                      </div>
                    </a>

                    {actualProduct && (
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => {
                          e.stopPropagation();
                          if ((actualProduct.variants && actualProduct.variants.length > 0) || actualProduct.pricingMode === 'area') {
                            if (onOpenProductModal) onOpenProductModal(actualProduct);
                          } else if (addToCart) {
                            addToCart({
                              id: actualProduct.id + "_" + Date.now(),
                              productId: actualProduct.id,
                              productName: getProductName(actualProduct, lang),
                              price: actualProduct.price || 0,
                              quantity: 1,
                              image: thumbSrc || actualProduct.image
                            });
                          }
                          setShowSuggestions(false);
                        }}
                        className="px-2.5 py-1 bg-orange-50 hover:bg-orange-600 text-orange-600 hover:text-white rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer shrink-0 ms-1"
                      >
                        <i className="fas fa-plus text-[10px]"></i>
                        <span>
                          {((actualProduct.variants && actualProduct.variants.length > 0) || actualProduct.pricingMode === 'area') 
                            ? tr3('تحديد', 'Seç', 'Select')
                            : tr3('إضافة', 'Ekle', 'Add')}
                        </span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 3. Popular / Quick Suggestions (when input is empty) */}
        {!trimmedLocal && smartSuggestions.popular.length > 0 && (
          <div>
            <div className="text-[11px] font-black text-slate-400 uppercase tracking-wider mb-1 px-1 flex items-center gap-1">
              <i className="fas fa-lightbulb text-amber-500"></i>
              <span>{t('quick_search_suggestions', lang)}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {smartSuggestions.popular.map((sug, idx) => (
                <button
                  key={idx}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => executeLiveSearch(sug)}
                  className="bg-slate-50 hover:bg-orange-50 text-slate-600 hover:text-orange-600 border border-slate-200/80 text-[11px] font-bold px-2.5 py-1 rounded-lg transition cursor-pointer"
                >
                  {sug}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 4. Optional AI Consultant / Visual Search Banner */}
        {onOpenAISearch && trimmedLocal.length > 0 && (
          <div 
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onOpenAISearch(localQuery);
              setShowSuggestions(false);
            }}
            className="p-2 bg-gradient-to-r from-orange-500/10 via-amber-500/10 to-orange-500/5 hover:from-orange-500/20 border border-orange-200/80 rounded-xl cursor-pointer transition flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 rounded-lg bg-orange-600 text-white flex items-center justify-center font-black text-[10px] shrink-0">
                <i className="fas fa-camera"></i>
              </div>
              <span className="text-[11px] font-bold text-slate-700 truncate">
                {tr3(`البحث بالصور والمواصفات عن "${trimmedLocal}"`, `"${trimmedLocal}" için görsel/detaylı ara`, `Visual & Spec Search for "${trimmedLocal}"`)}
              </span>
            </div>
            <span className="text-[10px] font-black text-orange-600 shrink-0">
              {tr3('فتح', 'Aç', 'Open')}
            </span>
          </div>
        )}

      </div>
    );
  };

  return (
    <>
    <nav ref={navRef} className="font-sans antialiased w-full bg-white relative z-[100] shrink-0 border-b border-zinc-200/80 navbar-container">
      {/* 1. Compact Pre-Header Utility Bar */}
      <div className="bg-zinc-50 border-b border-zinc-200/70 py-1.5 px-4 sm:px-6 lg:px-10 text-xs text-zinc-600 font-medium hidden md:block relative z-[60]">
        <div className="w-full max-w-[1680px] mx-auto flex justify-between items-center gap-4">
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => { setPage('about'); setSelectedCategory(null); }}
              className="hover:text-zinc-950 transition-colors font-medium cursor-pointer whitespace-nowrap"
            >
              {t('common.aboutUs', lang, 'About Us')}
            </button>

            <button
              type="button"
              onClick={() => { setPage('ai-chat'); setSelectedCategory(null); }}
              className="hover:text-orange-600 transition-colors flex items-center gap-1.5 text-zinc-800 font-semibold cursor-pointer whitespace-nowrap"
            >
              <span>{t('common.salesAdvisor', lang, 'Sales Consultant')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                localStorage.setItem('alaa_active_dashboard_tab', 'support');
                window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'support' }));
                setPage('profile');
                setSelectedCategory(null);
              }}
              className="hover:text-orange-600 transition flex items-center gap-1.5 text-slate-700 font-semibold cursor-pointer whitespace-nowrap"
            >
              <i className="fas fa-headset text-orange-500 text-[11px]"></i>
              <span>{t('common.helpSupport', lang, 'Help & Support')}</span>
            </button>
          </div>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={openCameraMeasurer}
              className="hover:text-orange-600 transition flex items-center gap-1.5 text-slate-700 font-semibold cursor-pointer whitespace-nowrap"
            >
              <i className="fas fa-camera-retro text-orange-500 text-[11px]"></i>
              <span>{t('common.cameraMeasure', lang, 'Measure with Camera')}</span>
            </button>

            <span className="text-slate-200 select-none">|</span>

            {/* Unified Compact Language & Currency Popover */}
            <div ref={localeMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setShowLocaleMenu((prev) => !prev)}
                aria-expanded={showLocaleMenu}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-orange-300 text-slate-800 font-bold text-[11px] transition cursor-pointer whitespace-nowrap"
              >
                <i className="fas fa-globe text-orange-500 text-[11px]"></i>
                <span>{lang === 'ar' ? 'العربية' : lang === 'en' ? 'English' : 'Türkçe'}</span>
                <span className="text-slate-300">·</span>
                <span className="font-mono font-extrabold text-slate-900">
                  {currency === 'TRY' ? '₺ TRY' : currency === 'USD' ? '$ USD' : '€ EUR'}
                </span>
                <i className={`fas fa-chevron-down text-[9px] text-slate-400 transition-transform ${showLocaleMenu ? 'rotate-180' : ''}`}></i>
              </button>

              {showLocaleMenu && (
                <div className="absolute end-0 top-full mt-1.5 w-60 bg-white rounded-xl border border-slate-200 shadow-xl p-3 z-[120] text-start">
                  {/* Language Selection */}
                  <div className="mb-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                      {tr3('اللغة', 'Dil', 'Language')}
                    </p>
                    <div className="grid grid-cols-3 gap-1">
                      {([
                        { code: 'ar' as Lang, label: 'العربية' },
                        { code: 'tr' as Lang, label: 'Türkçe' },
                        { code: 'en' as Lang, label: 'English' },
                      ]).map((item) => (
                        <button
                          key={item.code}
                          type="button"
                          onClick={() => {
                            setLang(item.code);
                            applyPageTranslation(item.code);
                            setShowLocaleMenu(false);
                          }}
                          className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                            lang === item.code
                              ? 'bg-orange-600 text-white'
                              : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Currency Selection */}
                  <div className="pt-2.5 border-t border-slate-100">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                      {tr3('العملة', 'Para Birimi', 'Currency')}
                    </p>
                    <div className={`grid gap-1 ${visibleCurrencies?.SYP ? 'grid-cols-2' : 'grid-cols-3'}`}>
                      {(['TRY', 'USD', 'EUR', 'SYP'] as const)
                        .filter((c) => c === 'TRY' || (visibleCurrencies && visibleCurrencies[c]))
                        .map((curr) => (
                          <button
                            key={curr}
                            type="button"
                            onClick={() => {
                              setCurrency(curr);
                              setShowLocaleMenu(false);
                            }}
                            className={`py-1.5 px-2 rounded-lg text-[11px] font-extrabold font-mono transition cursor-pointer ${
                              currency === curr
                                ? 'bg-slate-900 text-white'
                                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {curr === 'TRY' ? '₺ TRY' : curr === 'USD' ? '$ USD' : curr === 'EUR' ? '€ EUR' : lang === 'ar' ? 'ل.س SYP' : 'SYP'}
                          </button>
                        ))}
                    </div>
                  </div>

                  {/* Live Exchange Rate Footnote (On-demand, no top bar clutter) */}
                  <div className="mt-2.5 pt-2 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-1 text-[11px] text-zinc-500 font-mono tabular-nums" dir="ltr">
                    <span>$1 = {usdToTry.toFixed(2)} TL</span>
                    <span>€1 = {eurToTry.toFixed(2)} TL</span>
                    {visibleCurrencies?.SYP && <span>1 TL = {Math.round(tryToSyp)} {lang === 'ar' ? 'ل.س' : 'SYP'}</span>}
                    <span className="text-[10px] font-sans font-medium text-zinc-500">{isLive ? 'Live' : 'Ref'}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Header Container (Contains Main Header & Category Row) */}
      <div className="bg-white nav-main-wrapper relative z-30">
        {/* 2. Main Header Bar (z-50 keeps search suggestions dropdown cleanly above the Category Row z-40) */}
        <div className={`bg-white border-b border-slate-100 relative z-50 transition-shadow duration-200 px-3 sm:px-5 lg:px-8 ${currentPage === 'shop' ? 'pt-2.5 pb-3.5 md:py-3.5 shadow-2xs' : (currentPage === 'product' || currentPage === 'product-detail' || currentPage === 'profile' || currentPage === 'profile-page' || currentPage === 'cart-page') ? 'py-2 shadow-2xs' : 'py-2 md:py-3.5'}`}>
        <div className="w-full max-w-[1680px] mx-auto">
          {/* Mobile Top Header */}
          {currentPage === 'cart-page' ? (
            /* 📱 Mobile Cart Page Header */
            <div className="md:hidden flex items-center justify-between gap-2 py-0.5 px-0.5 text-slate-800">
              {/* Left: Back Arrow */}
              <button 
                type="button"
                onClick={() => setPage('shop')} 
                className="w-8 h-8 flex items-center justify-center rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm shrink-0 transition cursor-pointer active:scale-95"
                title={tr3('رجوع', 'Geri', 'Back')}
              >
                <i className={`fas ${lang === 'ar' ? 'fa-arrow-right' : 'fa-arrow-left'}`}></i>
              </button>

              {/* Center: Title */}
              <div className="flex-1 min-w-0 text-center font-black text-slate-800 text-sm tracking-tight truncate">
                {tr3(`سلة مشترياتي (${cartCount})`, `Sepetim (${cartCount})`, `My Cart (${cartCount})`)}
              </div>

              {/* Top End: Share Cart Icon */}
              <button 
                type="button"
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('alaa-open-share-cart'));
                }}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition cursor-pointer shadow-2xs shrink-0"
                title={tr3('مشاركة السلة', 'Sepeti Paylaş', 'Share Cart')}
                aria-label={tr3('مشاركة السلة', 'Sepeti Paylaş', 'Share Cart')}
              >
                <i className="fas fa-share-alt text-sm text-slate-700"></i>
              </button>
            </div>
          ) : (currentPage === 'product' || currentPage === 'product-detail') ? (
            /* 📱 Mobile Product Page Header (iOS / Trendyol Style) */
            <div className="md:hidden flex items-center justify-between gap-1.5 py-0.5">
              {/* Back Chevron / Arrow Button */}
              <button 
                type="button"
                onClick={() => setPage(previousPage || 'shop')} 
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-700 text-sm shrink-0 transition active:scale-95 cursor-pointer hover:bg-slate-100"
                title={tr3('رجوع', 'Geri', 'Back')}
                aria-label={tr3('رجوع', 'Geri', 'Back')}
              >
                <i className={`fas ${lang === 'ar' ? 'fa-chevron-right' : 'fa-chevron-left'} text-sm`}></i>
              </button>

              {/* Center Search Pill Bar */}
              <div className="flex-1 relative min-w-0">
                <div className="w-full flex items-center bg-slate-100/90 hover:bg-slate-200/60 focus-within:bg-white focus-within:ring-2 focus-within:ring-orange-500/20 border border-slate-200/80 rounded-full py-1 ps-2.5 pe-1 transition-all duration-200">
                  <i className="fas fa-search text-orange-500 text-xs shrink-0 me-1.5"></i>
                  <input 
                    type="text" 
                    placeholder={tr3("البحث عن منتج، قسم، أو ماركة...", "Ürün, kategori veya marka ara...", "Search products, categories or brands...")}
                    className="w-full min-w-0 flex-1 bg-transparent outline-none text-xs font-medium text-slate-800 placeholder-slate-400 text-start"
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
                        e.preventDefault();
                        executeLiveSearch(localQuery);
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={openCameraMeasurer}
                    aria-label={tr3('البحث بالصورة', 'Görsel ile ara', 'Search with Image')}
                    title={tr3('البحث بالصورة', 'Görsel ile ara', 'Search with Image')}
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full text-slate-500 hover:text-orange-600 hover:bg-white/70 text-xs shrink-0 cursor-pointer transition"
                  >
                    <i className="fas fa-camera" aria-hidden="true"></i>
                  </button>
                </div>
                {renderUnifiedSuggestionsDropdown()}
              </div>

              {/* End Action Icons: Profile, Wishlist, Cart */}
              <div className="flex items-center gap-0.5 shrink-0">
                {/* Profile Icon */}
                <button 
                  type="button"
                  onMouseEnter={() => onPrefetchPage?.('profile')}
                  onTouchStart={() => onPrefetchPage?.('profile')}
                  onClick={() => setPage('profile')}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-700 hover:text-orange-600 hover:bg-slate-100 transition active:scale-95 cursor-pointer"
                  title={tr3('حسابي', 'Hesabım', 'Account')}
                  aria-label={tr3('حسابي', 'Hesabım', 'Account')}
                >
                  <i className="far fa-user text-sm"></i>
                </button>

                {/* Wishlist / Favorites Icon with Badge */}
                <button 
                  type="button"
                  onMouseEnter={() => onPrefetchPage?.('favorites-page')}
                  onTouchStart={() => onPrefetchPage?.('favorites-page')}
                  onClick={openFav}
                  className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-700 hover:text-rose-500 hover:bg-slate-100 transition active:scale-95 cursor-pointer"
                  title={tr3('المفضلة', 'Favorilerim', 'Favorites')}
                  aria-label={tr3('المفضلة', 'Favorilerim', 'Favorites')}
                >
                  <AnimatedHeartIcon active={favCount > 0} size={16} />
                  {favCount > 0 && (
                    <span className="absolute top-1 -end-1 bg-rose-500 text-white font-black font-mono text-[10px] min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center border-2 border-white">
                      {favCount}
                    </span>
                  )}
                </button>

                {/* Cart Icon with Badge */}
                <button 
                  type="button"
                  onClick={openCart}
                  className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-700 hover:text-orange-600 hover:bg-slate-100 transition active:scale-95 cursor-pointer"
                  title={tr3('سلة التسوق', 'Sepetim', 'My Cart')}
                  aria-label={tr3('سلة التسوق', 'Sepetim', 'My Cart')}
                >
                  <AnimatedCartBagIcon triggerKey={cartCount} size={16} />
                  {cartCount > 0 && (
                    <span className="absolute top-1 -end-1 bg-[#ea580c] text-white font-black font-mono text-[10px] min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center border-2 border-white">
                      {cartCount}
                    </span>
                  )}
                </button>
              </div>
            </div>
          ) : currentPage === 'shop' ? (
            /* 📱 Mobile Shop Page Header (Spacious Search & Back Navigation) */
            <div className="md:hidden flex items-center justify-between gap-2.5 pt-1 pb-1">
              {/* Back Arrow Button */}
              <button 
                type="button"
                onClick={() => setPage('home')} 
                className="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-base shrink-0 transition cursor-pointer active:scale-95"
                title={tr3('الرئيسية', 'Ana Sayfa', 'Home')}
              >
                <i className={`fas ${lang === 'ar' ? 'fa-arrow-right' : 'fa-arrow-left'}`}></i>
              </button>

              {/* Search Bar */}
              <div className="flex-1 relative min-w-0">
                <div className="w-full min-h-[42px] flex items-center bg-slate-100 focus-within:bg-white focus-within:ring-2 focus-within:ring-orange-500/30 border border-slate-200 rounded-full py-1.5 px-3 transition shadow-2xs">
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenAISearch) onOpenAISearch(localQuery);
                    }}
                    className="p-1.5 hover:text-orange-500 text-slate-500 text-sm shrink-0 transition cursor-pointer flex items-center gap-1"
                    title={tr3('البحث بالصورة', 'Görsel Arama', 'Image Search')}
                  >
                    <i className="fas fa-camera"></i>
                  </button>
                  <input 
                    type="text"
                    placeholder={tr3("البحث عن منتج، أو فئة...", "Ürün veya kategori ara...", "Search products or categories...")}
                    className="w-full min-w-0 flex-1 bg-transparent outline-none text-xs font-medium px-2 text-slate-800 placeholder-slate-400"
                    value={localQuery}
                    onFocus={() => setShowSuggestions(true)}
                    onBlur={() => {
                      setTimeout(() => setShowSuggestions(false), 200);
                    }}
                    onChange={(e) => {
                      setLocalQuery(e.target.value);
                      setSearchQuery(e.target.value);
                      setShowSuggestions(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        executeLiveSearch(localQuery);
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                  />
                  <button 
                    type="button"
                    aria-label={tr3('بحث', 'Ara', 'Search')}
                    onClick={() => executeLiveSearch(localQuery)}
                    className="w-7 h-7 rounded-full bg-orange-500 hover:bg-orange-600 text-white flex items-center justify-center shrink-0 transition-transform active:scale-95 shadow-xs cursor-pointer"
                  >
                    <i className="fas fa-search text-xs"></i>
                  </button>
                </div>
                {renderUnifiedSuggestionsDropdown()}
              </div>
            </div>
          ) : (currentPage === 'profile' || currentPage === 'profile-page') ? (
            /* 📱 Mobile Profile Page Header (Unified Single Back Navigation & Dynamic Sub-View Title) */
            <div className="md:hidden flex items-center justify-between gap-2 py-0.5 px-0.5 text-slate-800">
              {/* Start: Unified Back Arrow + Dynamic Title */}
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <button 
                  type="button"
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent('alaa-profile-mobile-back'));
                  }} 
                  className="w-8 h-8 flex items-center justify-center rounded-xl bg-slate-100 hover:bg-orange-50 text-slate-800 hover:text-orange-600 text-sm shrink-0 transition cursor-pointer active:scale-95 border border-slate-200/70"
                  title={tr3('رجوع', 'Geri', 'Back')}
                >
                  <i className={`fas ${lang === 'ar' ? 'fa-arrow-right' : 'fa-arrow-left'}`}></i>
                </button>

                <div className="min-w-0 flex-1 text-start">
                  {currentUser && profileMobileView !== 'menu' && profileMobileSubTitle ? (
                    <div className="leading-snug truncate">
                      <span className="block font-black text-slate-900 text-xs sm:text-sm truncate">
                        {profileMobileSubTitle}
                      </span>
                      <span className="block text-[10px] font-bold text-slate-400 truncate">
                        {tr3(`حسابي • ${currentUser.name}`, `Hesabım • ${currentUser.name}`, `Account • ${currentUser.name}`)}
                      </span>
                    </div>
                  ) : (
                    <div className="font-black text-slate-900 text-xs sm:text-sm tracking-tight truncate">
                      {currentUser ? tr3(`حسابي (${currentUser.name})`, `Hesabım (${currentUser.name})`, `My Account (${currentUser.name})`) : tr3('تسجيل الدخول / حسابي', 'Giriş / Hesabım', 'Log In / My Account')}
                    </div>
                  )}
                </div>
              </div>

              {/* End: Quick Action Icons (Notifications Bell, Support Envelope & Settings Gear) */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button 
                  type="button"
                  onClick={() => {
                    localStorage.setItem('alaa_active_dashboard_tab', 'notifications');
                    window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'notifications' }));
                    setPage('profile');
                  }}
                  className={`relative w-8 h-8 flex items-center justify-center rounded-xl transition cursor-pointer active:scale-95 ${
                    profileMobileView === 'notifications'
                      ? 'bg-orange-500 text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                  title={tr3('الإشعارات', 'Bildirimler', 'Notifications')}
                >
                  <i className="far fa-bell text-xs"></i>
                </button>

                <button 
                  type="button"
                  onClick={() => {
                    localStorage.setItem('alaa_active_dashboard_tab', 'support');
                    window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'support' }));
                    setPage('profile');
                  }}
                  className={`w-8 h-8 flex items-center justify-center rounded-xl transition cursor-pointer active:scale-95 ${
                    profileMobileView === 'support'
                      ? 'bg-orange-500 text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                  title={tr3('الدعم', 'Destek', 'Support')}
                >
                  <i className="far fa-envelope text-xs"></i>
                </button>

                <button 
                  type="button"
                  onClick={() => {
                    localStorage.setItem('alaa_active_dashboard_tab', 'account-settings');
                    window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'account-settings' }));
                    setPage('profile');
                  }}
                  className={`w-8 h-8 flex items-center justify-center rounded-xl border transition cursor-pointer active:scale-95 ${
                    ['account-settings', 'profile', 'password', 'notification-preferences', 'payments', 'legal-documents', 'saved-cards'].includes(profileMobileView)
                      ? 'bg-orange-500 text-white border-orange-500 shadow-xs'
                      : 'bg-orange-50 hover:bg-orange-100 text-orange-600 border-orange-200'
                  }`}
                  title={tr3('إعدادات الحساب', 'Hesap Ayarları', 'Account Settings')}
                >
                  <i className="fas fa-cog text-xs"></i>
                </button>
              </div>
            </div>
          ) : currentPage === 'legal-page' ? (
            /* 📱 Mobile Legal Pages Header */
            <div className="md:hidden flex items-center justify-between gap-2 py-1 px-1 text-slate-800">
              {/* Left: Back Arrow */}
              <button 
                type="button"
                onClick={() => {
                  if (previousPage && previousPage !== 'legal-page') {
                    setPage(previousPage);
                  } else {
                    setPage('profile');
                  }
                }} 
                className="w-9 h-9 flex items-center justify-center rounded-full text-slate-800 text-base shrink-0 transition cursor-pointer hover:bg-slate-100"
                title={tr3('رجوع', 'Geri', 'Back')}
              >
                <i className={`fas ${lang === 'ar' ? 'fa-arrow-right' : 'fa-arrow-left'}`}></i>
              </button>

              {/* Center: Title */}
              <div className="flex-1 min-w-0 text-center font-black text-slate-800 text-sm tracking-tight truncate">
                {tr3('الشروط والوثائق القانونية', 'Yasal Bilgilendirme ve Koşullar', 'Legal Terms & Conditions')}
              </div>

              {/* Right: Home Button */}
              <button 
                type="button"
                onClick={() => setPage('home')} 
                className="w-9 h-9 flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer shrink-0"
                title={tr3('الرئيسية', 'Ana Sayfa', 'Home')}
              >
                <i className="fas fa-home text-xs"></i>
              </button>
            </div>
          ) : (currentPage === 'favorites' || currentPage === 'favorites-page') ? (
            /* 📱 Mobile Favorites Page Header */
            <div className="md:hidden flex items-center justify-between gap-2 py-1 px-1 text-slate-800">
              {/* Left: Back Arrow */}
              <button 
                type="button"
                onClick={() => setPage('shop')} 
                className="w-9 h-9 flex items-center justify-center rounded-full text-slate-800 text-base shrink-0 transition cursor-pointer hover:bg-slate-100"
                title={tr3('رجوع', 'Geri', 'Back')}
              >
                <i className={`fas ${lang === 'ar' ? 'fa-arrow-right' : 'fa-arrow-left'}`}></i>
              </button>

              {/* Center: Title */}
              <div className="flex-1 min-w-0 text-center font-black text-slate-800 text-sm sm:text-base tracking-tight truncate">
                {tr3('قائمة المفضلة', 'Favorilerim', 'Favorites')}
              </div>

              {/* Right: Cart Icon */}
              <button 
                type="button"
                onClick={openCart} 
                className="relative w-9 h-9 flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer shrink-0"
                title={tr3('السلة', 'Sepet', 'Cart')}
              >
                <AnimatedCartBagIcon triggerKey={cartCount} size={15} />
                {cartCount > 0 && (
                  <span className="absolute -top-1 -end-1 bg-[#ea580c] text-white font-black font-mono text-[10px] min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center border-2 border-white">
                    {cartCount}
                  </span>
                )}
              </button>
            </div>
          ) : (
            /* Default Mobile Header */
            <div className="md:hidden flex items-center justify-between gap-2 py-1">
              {/* Start Icons: Notifications Bell & Support Envelope */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button 
                  type="button"
                  onClick={() => {
                    localStorage.setItem('alaa_active_dashboard_tab', 'notifications');
                    window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'notifications' }));
                    setPage('profile');
                  }}
                  className="relative min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                  title={tr3('الإشعارات', 'Bildirimler', 'Notifications')}
                  aria-label={tr3('الإشعارات', 'Bildirimler', 'Notifications')}
                >
                  <i className="far fa-bell text-sm"></i>
                  {unreadPromoCount > 0 && (
                    <span className="absolute -top-0.5 -end-0.5 min-w-[18px] h-[18px] px-1 bg-red-500 text-white font-black text-[10px] rounded-full flex items-center justify-center border-2 border-white">
                      {unreadPromoCount > 9 ? '9+' : unreadPromoCount}
                    </span>
                  )}
                </button>

                <button 
                  type="button"
                  onClick={() => {
                    localStorage.setItem('alaa_active_dashboard_tab', 'support');
                    window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'support' }));
                    setPage('profile');
                  }}
                  className="relative min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                  title={tr3('مركز الرسائل والدعم', 'Mesajlar', 'Messages & Support')}
                  aria-label={tr3('مركز الرسائل والدعم', 'Mesajlar', 'Messages & Support')}
                >
                  <i className="far fa-envelope text-sm"></i>
                  {currentUser && unreadSupportCount > 0 && (
                    <span className="absolute top-0.5 end-0.5 w-2 h-2 bg-orange-600 rounded-full border-2 border-white"></span>
                  )}
                </button>
              </div>

              {/* Center Pill Search Bar with Camera Icon & Orange Search Button */}
              <div className="flex-1 relative min-w-0">
                <div className="w-full flex items-center bg-slate-100 hover:bg-slate-200/60 focus-within:bg-white focus-within:ring-2 focus-within:ring-orange-500/30 border border-slate-200 rounded-full py-1.5 px-2 transition-all duration-200 shadow-2xs">
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenAISearch) onOpenAISearch(localQuery);
                    }}
                    className="p-1 hover:text-orange-500 text-slate-400 text-xs shrink-0 transition cursor-pointer flex items-center gap-1"
                    title={tr3('البحث بالصورة', 'Görsel Arama', 'Image Search')}
                  >
                    <i className="fas fa-camera"></i>
                    <i className="fas fa-sparkles text-[11px] text-amber-500"></i>
                  </button>
                  <input 
                    type="text" 
                    placeholder={tr3("ابحث عن منتج، قسم أو خدمة إعلانية...", "Ürün veya kategori ara...", "Search products, categories or signage...")}
                    className="w-full min-w-0 flex-1 bg-transparent outline-none text-[11px] font-medium px-2 text-slate-800 placeholder-slate-400"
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
                        e.preventDefault();
                        executeLiveSearch(localQuery);
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                  />
                  <button 
                    type="button"
                    aria-label={tr3('بحث', 'Ara', 'Search')}
                    onClick={() => executeLiveSearch(localQuery)}
                    className="w-7 h-7 rounded-full bg-orange-500 hover:bg-orange-600 text-white flex items-center justify-center shrink-0 transition-transform active:scale-95 shadow-xs cursor-pointer"
                  >
                    <i className="fas fa-search text-[10px]"></i>
                  </button>
                </div>
                {renderUnifiedSuggestionsDropdown()}
              </div>

              {/* Right Hamburger Menu Icon */}
              <button 
                type="button"
                aria-label={tr3('القائمة الجانبية', 'Menü', 'Toggle Menu')}
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)} 
                className="w-9 h-9 flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-base shrink-0 transition cursor-pointer"
                id="mobile-menu-toggle-btn"
              >
                <i className={`fas ${mobileMenuOpen ? 'fa-times' : 'fa-bars'}`}></i>
              </button>
            </div>
          )}

          {/* Desktop Top Header Bar */}
          <div className="hidden md:flex justify-between items-center gap-3 lg:gap-6 xl:gap-8">
          {/* Clean Single-Element Brand Wordmark */}
          <a
            href={getPageUrl('home', lang)}
            onClick={(e) => {
              if (isModifiedClick(e)) return;
              e.preventDefault();
              setPage('home');
              setSelectedCategory(null);
              setLocalQuery('');
              setSearchQuery('');
            }}
            className="flex items-center gap-2.5 cursor-pointer group shrink-0 no-underline whitespace-nowrap"
          >
            <img
              src={headerBrandLogo}
              alt="ALAA REKLAM MATBAA"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg object-cover border border-slate-200/90 shadow-xs shrink-0 transition-all duration-150"
            />
            <span className="font-extrabold tracking-tight text-zinc-950 group-hover:text-orange-600 transition-colors duration-150 text-lg lg:text-xl">
              {t('common.appShortName', lang, 'Alaa Reklam')}
            </span>
          </a>

          {/* Central Search Bar */}
          <div className="hidden md:flex flex-1 min-w-0 max-w-2xl relative">
            <div className="w-full flex items-center bg-zinc-100/80 hover:bg-zinc-100 focus-within:bg-white rounded-xl overflow-hidden border border-zinc-200/80 focus-within:border-zinc-900 transition-colors duration-150">
              
              {/* Quick Smart Search Trigger */}
              {onOpenAISearch && (
                <button
                  type="button"
                  onClick={() => onOpenAISearch(localQuery)}
                  className="ms-1.5 lg:ms-2 px-2 lg:px-2.5 py-1.5 rounded-lg bg-white hover:bg-orange-50 text-zinc-700 hover:text-orange-700 border border-zinc-200/90 font-semibold text-xs flex items-center gap-1.5 transition-colors duration-150 cursor-pointer shrink-0 whitespace-nowrap"
                  title={tr3('تشغيل البحث السريع', 'Hızlı Arama', 'Run Quick Search')}
                >
                  <i className="fas fa-sliders text-[10px] text-orange-600"></i>
                  <span className="hidden xl:inline">{tr3('بحث ذكي', 'Akıllı Ara', 'Smart Search')}</span>
                </button>
              )}

              <input 
                type="text" 
                placeholder={tr3('ابحث عن منتج، قسم أو خدمة إعلانية...', 'Ürün veya kategori ara...', 'Search products, categories or signs...')}
                className="w-full min-w-0 flex-1 bg-transparent outline-none border-none py-2.5 px-3 text-zinc-900 text-xs md:text-sm placeholder-zinc-400 font-medium"
                value={localQuery}
                aria-label="Search"
                id="search-input-field"
                autoComplete="off"
                onFocus={() => setShowSuggestions(true)}
                onClick={() => setShowSuggestions(true)}
                onBlur={() => {
                  setTimeout(() => setShowSuggestions(false), 220);
                }}
                onChange={(e) => {
                  setLocalQuery(e.target.value);
                  setShowSuggestions(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setShowSuggestions(true);
                    setActiveSuggestionIdx(prev =>
                      Math.min(smartSuggestions.completions.length - 1, prev + 1)
                    );
                    return;
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveSuggestionIdx(prev => Math.max(-1, prev - 1));
                    return;
                  }
                  if (e.key === 'Escape') {
                    setShowSuggestions(false);
                    return;
                  }
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const picked =
                      activeSuggestionIdx >= 0 && smartSuggestions.completions[activeSuggestionIdx]
                        ? smartSuggestions.completions[activeSuggestionIdx]
                        : localQuery;
                    executeLiveSearch(picked);
                    (e.target as HTMLInputElement).blur();
                  }
                }}
              />
              {localQuery && (
                <button
                  type="button"
                  aria-label={tr3('مسح البحث', 'Aramayı temizle', 'Clear search')}
                  onClick={() => {
                    setLocalQuery('');
                    setSearchQuery('');
                    setSelectedCategory(null);
                    setShowSuggestions(false);
                  }}
                  className="p-1.5 text-zinc-400 hover:text-zinc-700 transition-colors mx-1 rounded-full hover:bg-zinc-200/70 shrink-0 cursor-pointer"
                >
                  <i className="fas fa-times text-xs"></i>
                </button>
              )}
              <button 
                aria-label={tr3('بحث', 'Ara', 'Search')}
                onClick={() => {
                  executeLiveSearch(localQuery);
                }} 
                className="bg-zinc-900 hover:bg-orange-600 text-white py-2.5 px-4 flex items-center justify-center transition-colors duration-150 cursor-pointer shrink-0"
                id="search-submit-btn"
              >
                <i className="fas fa-search text-sm"></i>
              </button>
            </div>

            {renderUnifiedSuggestionsDropdown()}
          </div>

          {/* User Actions */}
          <div className="flex items-center gap-2.5 lg:gap-4 xl:gap-5 shrink-0 text-slate-700">
            {/* Notifications Dropdown (Bell Icon) */}
            <div ref={notificationsRef} className="relative" onMouseLeave={() => setShowNotificationsDropdown(false)}>
              <button 
                onClick={toggleNotifications} 
                aria-label={tr3('الإشعارات', 'Bildirimler', 'Notifications')}
                className="flex items-center gap-1.5 text-xs font-semibold hover:text-orange-600 transition group relative"
                id="header-notification-button"
              >
                <div className="w-8.5 h-8.5 rounded-full bg-slate-50 text-slate-600 flex items-center justify-center group-hover:bg-orange-500 group-hover:text-white transition relative">
                  <i className={`fas fa-bell text-sm ${unreadPromoCount > 0 ? 'text-orange-600' : ''}`}></i>
                  {unreadPromoCount > 0 && (
                    <span 
                      key={unreadPromoCount}
                      className="absolute -top-1.5 -end-1.5 bg-red-500 text-white text-[10px] font-black min-w-[20px] h-5 px-1 rounded-full flex items-center justify-center border-2 border-white animate-badge-pop"
                    >
                      {unreadPromoCount}
                    </span>
                  )}
                </div>
                <span className="hidden lg:inline">{tr3('الإشعارات', 'Bildirimler', 'Notifications')}</span>
              </button>

              {(showNotificationsDropdown || selectedNotificationModal) && (
                <NavbarNotificationsPanel
                  lang={lang}
                  currentUser={currentUser}
                  isOpen={showNotificationsDropdown}
                  onClose={() => setShowNotificationsDropdown(false)}
                  selectedNotificationModal={selectedNotificationModal}
                  setSelectedNotificationModal={setSelectedNotificationModal}
                  setPage={setPage}
                  showToast={showToast}
                  onUnreadCountChange={setUnreadPromoCount}
                />
              )}
            </div>
 
            {/* Favorites */}
            <button 
              id="header-favorites-button"
              aria-label={tr3('عرض المنتجات المفضلة', 'Favori ürünleri görüntüle', 'View Favorite Products')}
              onMouseEnter={() => onPrefetchPage?.('favorites-page')}
              onTouchStart={() => onPrefetchPage?.('favorites-page')}
              onClick={() => {
                if (!currentUser) {
                  showToast(tr3('يرجى تسجيل الدخول أولاً لعرض المفضلة', 'Favorilerinizi görmek için lütfen önce giriş yapın', 'Please log in first to view favorites'), 'info');
                  setPage('profile');
                  return;
                }
                openFav();
              }} 
              className="flex items-center gap-1.5 text-xs font-semibold hover:text-red-500 transition group relative cursor-pointer"
            >
              <div className="w-8.5 h-8.5 rounded-full bg-slate-50 text-slate-600 flex items-center justify-center group-hover:bg-red-50 group-hover:text-red-500 transition relative">
                <AnimatedHeartIcon active={favCount > 0} size={15} />
                {favCount > 0 && (
                  <span 
                    key={favCount}
                    className="absolute -top-1.5 -end-1.5 bg-red-500 text-white text-[10px] font-black min-w-[20px] h-5 px-1 rounded-full flex items-center justify-center border-2 border-white animate-badge-pop"
                  >
                    {favCount}
                  </span>
                )}
              </div>
              <span className="hidden lg:inline">{tr3('المفضلة', 'Favorilerim', 'Favorites')}</span>
            </button>

            {/* Cart / Basket */}
            <button 
              id="header-cart-button"
              aria-label={tr3('عرض سلة المشتريات', 'Alışveriş sepetini görüntüle', 'View Shopping Cart')}
              onMouseEnter={() => onPrefetchPage?.('cart-page')}
              onTouchStart={() => onPrefetchPage?.('cart-page')}
              onClick={() => {
                openCart();
              }} 
              className="flex items-center gap-1.5 text-xs font-semibold hover:text-orange-600 transition group relative animate-fade-in cursor-pointer"
            >
              <div className="w-8.5 h-8.5 rounded-full bg-orange-50 text-orange-600 flex items-center justify-center group-hover:bg-orange-600 group-hover:text-white transition relative">
                <AnimatedCartBagIcon triggerKey={cartCount} size={15} />
                {cartCount > 0 && (
                  <span 
                    key={cartCount} 
                    className="absolute -top-1.5 -end-1.5 bg-red-500 text-white text-[10px] font-black min-w-[20px] h-5 px-1 rounded-full flex items-center justify-center border-2 border-white animate-badge-pop"
                  >
                    {cartCount}
                  </span>
                )}
              </div>
              <span className="hidden lg:inline">{tr3('السلة', 'Sepetim', 'My Cart')}</span>
            </button>

            {/* PWA Install Button */}
            <PWAInstallButton lang={lang} className="hidden md:flex" />

            {/* Unified Executive Account Trigger & Command Popover */}
            {currentUser ? (() => {
              const isExecutiveAdmin = Boolean(
                currentUser.isAdmin ||
                  (currentUser.role &&
                    ['super_admin', 'admin', 'sales', 'production', 'finance', 'accountant', 'support', 'content_manager', 'warehouse', 'designer'].includes(currentUser.role))
              );
              const isTopDirector = Boolean(
                currentUser.isAdmin || currentUser.role === 'super_admin' || currentUser.role === 'admin'
              );
              const displayUserName = (currentUser.name || '').trim() || tr3('الحساب', 'Hesabım', 'Account');
              const nameParts = displayUserName.split(/\s+/).filter(Boolean);
              const userInitials =
                nameParts.length >= 2
                  ? `${nameParts[0].charAt(0)}${nameParts[1].charAt(0)}`.toUpperCase()
                  : displayUserName.slice(0, 2).toUpperCase();
              const showPhotoAvatar = Boolean(currentUser.photoUrl && !avatarFailed);
              const hasUnread = unreadSupportCount > 0 || unreadPromoCount > 0;
              const roleLabel = isTopDirector
                ? tr3('المدير التنفيذي', 'Genel Yönetici', 'Executive Director')
                : tr3('فريق الإدارة', 'Yönetim Ekibi', 'Management Team');

              const navigateAdminTab = (tabId: 'orders' | 'products' | 'kanban') => {
                setShowAccountMenu(false);
                try {
                  localStorage.setItem('alaa_admin_active_tab', tabId);
                  window.dispatchEvent(new CustomEvent('alaa-switch-admin-tab', { detail: tabId }));
                } catch (_) {}
                setPage('admin');
              };

              const navigateProfileTab = (tabId: 'orders' | 'account-settings') => {
                setShowAccountMenu(false);
                try {
                  localStorage.setItem('alaa_active_dashboard_tab', tabId);
                  window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: tabId }));
                } catch (_) {}
                setPage('profile');
              };

              return (
                <div ref={accountMenuRef} className="relative shrink-0">
                  <button
                    type="button"
                    id="header-login-pill"
                    aria-expanded={showAccountMenu}
                    aria-haspopup="menu"
                    onClick={() => setShowAccountMenu((prev) => !prev)}
                    title={displayUserName}
                    className={`group flex items-center gap-2 text-xs font-black rounded-full py-1.5 ps-1.5 pe-3 transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
                      isExecutiveAdmin
                        ? 'bg-zinc-950 hover:bg-zinc-900 text-amber-50 border border-amber-400/55 hover:border-amber-400/85 shadow-[0_3px_14px_-4px_rgba(245,158,11,0.35)]'
                        : 'bg-zinc-950 hover:bg-zinc-800 text-white border border-zinc-800 shadow-xs'
                    }`}
                  >
                    <span
                      className={`relative w-6.5 h-6.5 rounded-full flex items-center justify-center shrink-0 text-[10px] font-black tracking-tight overflow-hidden ${
                        isExecutiveAdmin
                          ? 'bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 text-zinc-950 ring-1 ring-amber-300/60'
                          : 'bg-zinc-800 text-white ring-1 ring-white/15'
                      }`}
                    >
                      {showPhotoAvatar ? (
                        <img
                          src={currentUser.photoUrl}
                          alt={displayUserName}
                          onError={() => setAvatarFailed(true)}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span>{userInitials}</span>
                      )}
                      {hasUnread && (
                        <span
                          className={`absolute bottom-0 end-0 w-2 h-2 rounded-full border border-zinc-950 ${
                            unreadSupportCount > 0 ? 'bg-red-500' : 'bg-orange-500'
                          }`}
                        />
                      )}
                    </span>

                    {isExecutiveAdmin && (
                      <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" strokeWidth={2.2} />
                    )}

                    <span className="max-w-[132px] truncate">{displayUserName}</span>

                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-150 shrink-0 ${
                        isExecutiveAdmin ? 'text-amber-300/90' : 'text-zinc-400'
                      } ${showAccountMenu ? 'rotate-180' : ''}`}
                      strokeWidth={2.2}
                    />
                  </button>

                  {showAccountMenu && (
                    <div
                      role="menu"
                      className="absolute top-full end-0 mt-2.5 w-[296px] bg-white rounded-2xl shadow-[0_24px_60px_-15px_rgba(9,9,11,0.32)] border border-slate-200/90 ring-1 ring-zinc-950/5 overflow-hidden z-[9999] text-start animate-fade-in"
                    >
                      {/* Identity Header */}
                      <div
                        className={`px-4 py-3.5 relative overflow-hidden ${
                          isExecutiveAdmin
                            ? 'bg-zinc-950 text-white'
                            : 'bg-slate-50/90 text-slate-900 border-b border-slate-100'
                        }`}
                      >
                        {isExecutiveAdmin && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0"
                            style={{
                              background:
                                'radial-gradient(circle at 12% 0%, rgba(245, 158, 11, 0.18), transparent 60%)',
                            }}
                          />
                        )}
                        <div className="relative flex items-center gap-3">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-xs font-black overflow-hidden ${
                              isExecutiveAdmin
                                ? 'bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 text-zinc-950 ring-1 ring-amber-300/70 shadow-sm'
                                : 'bg-zinc-900 text-white'
                            }`}
                          >
                            {showPhotoAvatar ? (
                              <img
                                src={currentUser.photoUrl}
                                alt={displayUserName}
                                onError={() => setAvatarFailed(true)}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span>{userInitials}</span>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`text-sm font-black truncate ${
                                  isExecutiveAdmin ? 'text-white' : 'text-slate-900'
                                }`}
                              >
                                {displayUserName}
                              </span>
                            </div>
                            {isExecutiveAdmin && (
                              <div className="flex items-center gap-1 text-[11px] font-bold text-amber-300/95 mt-0.5">
                                <Crown className="w-3 h-3 text-amber-400 shrink-0" strokeWidth={2.2} />
                                <span>{roleLabel}</span>
                              </div>
                            )}
                            {currentUser.email && (
                              <p
                                className={`text-[11px] font-medium truncate mt-0.5 ${
                                  isExecutiveAdmin ? 'text-zinc-400' : 'text-slate-500'
                                }`}
                                dir="ltr"
                              >
                                {currentUser.email}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Executive Command Focal Card & 1-Click Operational Shortcuts */}
                      {isExecutiveAdmin && (
                        <div className="p-2.5 space-y-2 border-b border-slate-100 bg-gradient-to-b from-amber-50/45 to-white">
                          <a
                            id="header-admin-pill"
                            role="menuitem"
                            href={`/${lang}/admin`}
                            onMouseEnter={() => onPrefetchPage?.('admin')}
                            onTouchStart={() => onPrefetchPage?.('admin')}
                            onClick={(e) => {
                              if (isModifiedClick(e)) return;
                              e.preventDefault();
                              setShowAccountMenu(false);
                              setPage('admin');
                            }}
                            className="group w-full p-2.5 rounded-xl bg-zinc-950 hover:bg-zinc-900 border border-amber-400/50 hover:border-amber-400 flex items-center justify-between gap-2.5 shadow-sm transition-all duration-150 cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 text-zinc-950 flex items-center justify-center shrink-0 shadow-xs">
                                <Crown className="w-4 h-4" strokeWidth={2.25} />
                              </span>
                              <div className="min-w-0">
                                <div className="text-xs font-black text-amber-50 truncate">
                                  {tr3('لوحة المدير', 'Yönetici Paneli', 'Manager Panel')}
                                </div>
                                <div className="text-[11px] font-medium text-amber-200/75 truncate">
                                  {tr3('غرفة العمليات والطلبات والمطبعة', 'Operasyon, Sipariş & Matbaa', 'Operations, Orders & Press')}
                                </div>
                              </div>
                            </div>
                            {isAr ? (
                              <ChevronLeft
                                className="w-4 h-4 text-amber-400 shrink-0 transition-transform duration-150 group-hover:-translate-x-0.5"
                                strokeWidth={2.2}
                              />
                            ) : (
                              <ChevronRight
                                className="w-4 h-4 text-amber-400 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5"
                                strokeWidth={2.2}
                              />
                            )}
                          </a>

                          <div className="grid grid-cols-3 gap-1.5">
                            <button
                              type="button"
                              role="menuitem"
                              onMouseEnter={() => onPrefetchPage?.('admin')}
                              onClick={() => navigateAdminTab('orders')}
                              className="flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl bg-white hover:bg-amber-50/70 border border-slate-200/80 hover:border-amber-300 text-slate-700 hover:text-zinc-950 transition-colors cursor-pointer"
                            >
                              <ShoppingBag className="w-3.5 h-3.5 text-orange-600" strokeWidth={2} />
                              <span className="text-[11px] font-bold truncate max-w-full">
                                {tr3('الطلبات', 'Siparişler', 'Orders')}
                              </span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onMouseEnter={() => onPrefetchPage?.('admin')}
                              onClick={() => navigateAdminTab('products')}
                              className="flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl bg-white hover:bg-amber-50/70 border border-slate-200/80 hover:border-amber-300 text-slate-700 hover:text-zinc-950 transition-colors cursor-pointer"
                            >
                              <Layers className="w-3.5 h-3.5 text-amber-600" strokeWidth={2} />
                              <span className="text-[11px] font-bold truncate max-w-full">
                                {tr3('المنتجات', 'Ürünler', 'Products')}
                              </span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onMouseEnter={() => onPrefetchPage?.('admin')}
                              onClick={() => navigateAdminTab('kanban')}
                              className="flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl bg-white hover:bg-amber-50/70 border border-slate-200/80 hover:border-amber-300 text-slate-700 hover:text-zinc-950 transition-colors cursor-pointer"
                            >
                              <Factory className="w-3.5 h-3.5 text-zinc-700" strokeWidth={2} />
                              <span className="text-[11px] font-bold truncate max-w-full">
                                {tr3('المطبعة', 'Üretim', 'Press')}
                              </span>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Personal Concierge Navigation */}
                      <div className="p-1.5 space-y-0.5">
                        <a
                          role="menuitem"
                          href={`/${lang}/profile`}
                          onMouseEnter={() => onPrefetchPage?.('profile')}
                          onTouchStart={() => onPrefetchPage?.('profile')}
                          onClick={(e) => {
                            if (isModifiedClick(e)) return;
                            e.preventDefault();
                            navigateProfileTab('orders');
                          }}
                          className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-50 hover:text-zinc-950 transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5">
                            <Package className="w-4 h-4 text-slate-500 shrink-0" strokeWidth={1.85} />
                            <span>{tr3('طلباتي ومتابعة التنفيذ', 'Siparişlerim & Takip', 'My Orders')}</span>
                          </span>
                          {unreadSupportCount > 0 && (
                            <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
                          )}
                        </a>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setShowAccountMenu(false);
                            openFav();
                          }}
                          className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-50 hover:text-zinc-950 transition-colors cursor-pointer text-start"
                        >
                          <span className="flex items-center gap-2.5">
                            <Heart className="w-4 h-4 text-slate-500 shrink-0" strokeWidth={1.85} />
                            <span>{tr3('المفضلة', 'Favorilerim', 'Favorites')}</span>
                          </span>
                          {favCount > 0 && (
                            <span className="text-[11px] font-bold tabular-nums text-slate-400">
                              {favCount}
                            </span>
                          )}
                        </button>

                        <a
                          role="menuitem"
                          href={`/${lang}/profile`}
                          onMouseEnter={() => onPrefetchPage?.('profile')}
                          onTouchStart={() => onPrefetchPage?.('profile')}
                          onClick={(e) => {
                            if (isModifiedClick(e)) return;
                            e.preventDefault();
                            navigateProfileTab('account-settings');
                          }}
                          className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-50 hover:text-zinc-950 transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5">
                            <Settings className="w-4 h-4 text-slate-500 shrink-0" strokeWidth={1.85} />
                            <span>{tr3('إعدادات الحساب', 'Hesap Ayarları', 'Account Settings')}</span>
                          </span>
                        </a>
                      </div>

                      {/* Footer Sign Out */}
                      <div className="p-1.5 border-t border-slate-100">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => void handleNavbarLogout()}
                          aria-label={tr3('تسجيل الخروج', 'Çıkış Yap', 'Sign Out')}
                          title={tr3('تسجيل الخروج', 'Çıkış Yap', 'Sign Out')}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer text-start shrink-0"
                        >
                          <LogOut className="w-4 h-4 text-rose-500 shrink-0" strokeWidth={1.9} />
                          <span>{tr3('تسجيل الخروج', 'Çıkış Yap', 'Sign Out')}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })() : (
              <a
                href={`/${lang}/profile`}
                onMouseEnter={() => onPrefetchPage?.('profile')}
                onTouchStart={() => onPrefetchPage?.('profile')}
                onClick={(e) => {
                  if (isModifiedClick(e)) return;
                  e.preventDefault();
                  setPage('profile');
                }}
                className="flex items-center gap-2 text-xs font-black transition-all duration-300 bg-white border border-slate-200/90 hover:border-orange-500 hover:text-orange-600 rounded-full py-2 px-4.5 text-slate-700 shadow-xs shrink-0 hover:shadow-md hover:scale-[1.02] cursor-pointer whitespace-nowrap"
                id="header-login-pill"
              >
                <div className="relative">
                  <i className="far fa-user text-sm text-slate-500 hover:text-orange-500"></i>
                </div>
                <span>{t('nav.login', lang, 'Giriş Yap')}</span>
              </a>
            )}

            {/* Language & Currency quick buttons on mobile */}
            <div className="flex items-center gap-1.5 md:hidden">
              {/* Segmented Language Selector Group on mobile */}
              <div className="flex items-center bg-orange-50/70 border border-orange-200/80 p-0.5 rounded-lg text-[10px] select-none shrink-0 font-extrabold">
                <button
                  type="button"
                  onClick={() => {
                    setLang('ar');
                    applyPageTranslation('ar');
                  }}
                  className={`px-1.5 py-0.5 rounded transition duration-150 cursor-pointer active:scale-95 ${
                    lang === 'ar'
                      ? 'bg-orange-600 text-white shadow-2xs font-black'
                      : 'text-slate-600 hover:text-orange-600 hover:bg-orange-100/50'
                  }`}
                >
                  AR
                </button>
                <span className="text-[11px] text-orange-200 select-none">|</span>
                <button
                  type="button"
                  onClick={() => {
                    setLang('en');
                    applyPageTranslation('en');
                  }}
                  className={`px-1.5 py-0.5 rounded transition duration-150 cursor-pointer active:scale-95 ${
                    lang === 'en'
                      ? 'bg-orange-600 text-white shadow-2xs font-black'
                      : 'text-slate-600 hover:text-orange-600 hover:bg-orange-100/50'
                  }`}
                >
                  EN
                </button>
                <span className="text-[11px] text-orange-200 select-none">|</span>
                <button
                  type="button"
                  onClick={() => {
                    setLang('tr');
                    applyPageTranslation('tr');
                  }}
                  className={`px-1.5 py-0.5 rounded transition duration-150 cursor-pointer active:scale-95 ${
                    lang === 'tr'
                      ? 'bg-orange-600 text-white shadow-2xs font-black'
                      : 'text-slate-600 hover:text-orange-600 hover:bg-orange-100/50'
                  }`}
                >
                  TR
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  const available = (['TRY', 'USD', 'EUR', 'SYP'] as const).filter(c => c === 'TRY' || (visibleCurrencies && visibleCurrencies[c]));
                  const currIdx = available.indexOf(currency);
                  const nextCurr = available[(currIdx + 1) % available.length] || 'TRY';
                  setCurrency(nextCurr);
                }}
                className="bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 px-2 py-1.5 rounded-lg text-xs font-black uppercase flex items-center gap-1 cursor-pointer active:scale-95"
                title={tr3('تغيير العملة', 'Para Birimi Değiştir', 'Change Currency')}
              >
                <i className="fas fa-coins text-[10px] text-amber-600"></i>
                <span>{currency}</span>
              </button>
            </div>

            {/* Mobile Menu Icon */}
            <button 
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)} 
              aria-label={tr3('القائمة الجانبية', 'Menü', 'Toggle Menu')}
              className="md:hidden text-slate-800 text-lg w-10 h-10 flex items-center justify-center rounded-lg active:bg-slate-100"
              id="desktop-mobile-menu-toggle-btn"
            >
              <i className={`fas ${mobileMenuOpen ? 'fa-times' : 'fa-bars'}`}></i>
            </button>
          </div>
        </div>
        </div>
      </div>

      {/* 3. Sub-Header Category Navigation Row (7 Official Umbrellas) */}
      <div 
        className="bg-white border-b border-zinc-200/80 relative z-40 hidden md:block"
        onMouseLeave={() => {
          setShowMegaMenu(false);
        }}
      >
        <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-10 relative flex items-center gap-2">
          {/* Previous Scroll Button */}
          {canScrollCatPrev && (
            <button
              type="button"
              onClick={() => scrollCategoryBar('prev')}
              aria-label={tr3('تمرير لليمين', 'Sola kaydır', 'Scroll left')}
              className="w-7 h-7 rounded-lg bg-white hover:bg-zinc-100 text-zinc-600 hover:text-zinc-900 border border-zinc-200 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <i className={`fas ${isAr ? 'fa-chevron-right' : 'fa-chevron-left'} text-[10px]`}></i>
            </button>
          )}

          <div
            ref={categoryBarRef}
            className="flex-1 min-w-0 flex items-center justify-start gap-1 lg:gap-2 py-2 whitespace-nowrap overflow-x-auto no-scrollbar scroll-smooth"
          >
            {/* Mega Menu Toggle Link */}
            <a 
              href={getCategoryUrl(0, lang)}
              onMouseEnter={() => {
                setShowMegaMenu(true);
                onPrefetchPage?.('shop');
              }}
              onClick={(e) => {
                if (isModifiedClick(e)) return;
                e.preventDefault();
                setPage('shop');
                setSelectedCategory(0);
                setShowMegaMenu(false);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 flex items-center gap-1.5 border cursor-pointer shrink-0 no-underline ${
                showMegaMenu
                  ? 'bg-orange-600 text-white border-orange-600'
                  : 'bg-zinc-900 text-white border-zinc-900 hover:bg-orange-600 hover:border-orange-600'
              }`}
            >
              <i className="fas fa-bars text-[11px]"></i>
              <span>{tr3('جميع الأقسام', 'Tüm Kategoriler', 'All Categories')}</span>
            </a>

            <span className="h-4 w-px bg-zinc-200 mx-1.5 shrink-0" aria-hidden="true"></span>

            {/* Main Category Groups as clean typographic links */}
            {OFFICIAL_UMBRELLAS.map(umb => {
              const isActive = currentPage === 'shop' && (
                selectedCategory === -umb.umbrellaId ||
                (selectedCategory !== null && selectedCategory > 0 && umb.catIds.includes(selectedCategory))
              );
              return (
                <a 
                  key={umb.id}
                  href={getCategoryUrl(-umb.umbrellaId, lang)}
                  onClick={(e) => {
                    if (isModifiedClick(e)) return;
                    e.preventDefault();
                    setPage('shop');
                    setSelectedCategory(-umb.umbrellaId);
                    setShowMegaMenu(false);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 flex items-center gap-1.5 relative cursor-pointer shrink-0 no-underline ${
                    isActive 
                      ? 'text-orange-600 bg-orange-50/80' 
                      : 'text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100/70'
                  }`}
                >
                  <span>{lang === 'ar' ? umb.shortNameAr : lang === 'en' ? umb.nameEn : umb.shortNameTr}</span>
                </a>
              );
            })}
          </div>

          {/* Next Scroll Button */}
          {canScrollCatNext && (
            <button
              type="button"
              onClick={() => scrollCategoryBar('next')}
              aria-label={tr3('تمرير لليسار', 'Sağa kaydır', 'Scroll right')}
              className="w-7 h-7 rounded-lg bg-white hover:bg-zinc-100 text-zinc-600 hover:text-zinc-900 border border-zinc-200 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <i className={`fas ${isAr ? 'fa-chevron-left' : 'fa-chevron-right'} text-[10px]`}></i>
            </button>
          )}
        </div>

        {/* Floating Mega-Menu Panel Dropdown */}
        {showMegaMenu && (
          <NavbarMegaMenu
            lang={lang}
            setPage={setPage}
            setSelectedCategory={setSelectedCategory}
            setShowMegaMenu={setShowMegaMenu}
          />
        )}
      </div>
      </div>

      {/* Mobile Menu */}
      {mobileMenuOpen && (
        <NavbarMobileMenu
          lang={lang}
          currentPage={currentPage}
          selectedCategory={selectedCategory}
          setPage={setPage}
          setSelectedCategory={setSelectedCategory}
          setMobileMenuOpen={setMobileMenuOpen}
          localQuery={localQuery}
          setLocalQuery={setLocalQuery}
          setSearchQuery={setSearchQuery}
          setShowSuggestions={setShowSuggestions}
          suggestionsDropdown={renderUnifiedSuggestionsDropdown()}
          currentUser={currentUser}
          favCount={favCount}
          unreadSupportCount={unreadSupportCount}
          openCameraMeasurer={openCameraMeasurer}
          onLogout={() => void handleNavbarLogout()}
        />
      )}

    </nav>

      {toast && (
        <div className="fixed bottom-20 sm:bottom-8 left-1/2 -translate-x-1/2 z-[100000] px-4 pointer-events-none w-full max-w-md flex justify-center">
          <div className="bg-zinc-950/95 backdrop-blur-md border border-zinc-700/60 shadow-2xl rounded-2xl p-4 flex items-center gap-3 text-start pointer-events-auto ring-4 ring-zinc-950/15 w-full animate-fade-in text-white text-xs font-bold leading-relaxed">
            {toast.type === 'success' ? (
              <i className="fas fa-check-circle text-emerald-400 text-sm shrink-0"></i>
            ) : toast.type === 'error' ? (
              <i className="fas fa-exclamation-circle text-rose-400 text-sm shrink-0"></i>
            ) : (
              <i className="fas fa-info-circle text-orange-400 text-sm shrink-0"></i>
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      )}
    </>
  );
};

export default React.memo(Navbar);
