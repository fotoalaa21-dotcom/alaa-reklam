
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { CATEGORIES, OFFICIAL_UMBRELLAS, CONTACT_INFO, PRODUCTS_DB } from '../constants';
import { Lang, User, CartItem, Product, SupportMessage } from '../types';
import { signInWithGoogleAuth, listenToPromoNotifications, listenToSupportMessages, saveSupportMessage, deletePromoNotification, clearAllPromoNotifications } from '../firebaseService';
import { motion } from 'motion/react';
import { 
  normalizeText, 
  findCategoryForSearch, 
  semanticSearchProducts, 
  AR_COLLOQUIAL_MAPS, 
  TR_COLLOQUIAL_MAPS 
} from '../searchUtils';
import { useCurrency } from '../CurrencyContext';
import { trackUserBehavior } from '../recommendationEngine';
import { PWAInstallButton } from './PWAInstallButton';
import { t, getCategoryName, getProductName, applyPageTranslation } from '../src/utils/translations';
import { useHorizontalScrollArrows } from '../hooks/useDraggableScroll';
import { getCategoryUrl, getProductUrl, getPageUrl, isModifiedClick } from '../utils/urlRoutes';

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

  const { currency, setCurrency, usdToTry, eurToTry, isLive, visibleCurrencies } = useCurrency();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [showMegaMenu, setShowMegaMenu] = useState(false);
  const [hoveredCategory, setHoveredCategory] = useState<number | null>(null);
  const [mobileCatsOpen, setMobileCatsOpen] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [localQuery, setLocalQuery] = useState(searchQuery);
  const [megaMenuSearchQuery, setMegaMenuSearchQuery] = useState("");
  const [showNotificationsDropdown, setShowNotificationsDropdown] = useState(false);
  const [showLocaleMenu, setShowLocaleMenu] = useState(false);
  const [showSupportDropdown, setShowSupportDropdown] = useState(false);
  const [newSupportMsg, setNewSupportMsg] = useState("");
  const [isSendingSupportMsg, setIsSendingSupportMsg] = useState(false);

  const notificationsRef = useRef<HTMLDivElement>(null);
  const localeMenuRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const categoryBarRef = useRef<HTMLDivElement>(null);
  const { canScrollPrev: canScrollCatPrev, canScrollNext: canScrollCatNext } = useHorizontalScrollArrows(categoryBarRef, [lang]);
  const [profileMobileSubTitle, setProfileMobileSubTitle] = useState<string>('');
  const [profileMobileView, setProfileMobileView] = useState<string>('menu');
  const [, setCategoriesSyncTick] = useState(0);

  useEffect(() => {
    const onCategoriesUpdated = () => setCategoriesSyncTick((t) => t + 1);
    window.addEventListener('alaa-categories-updated', onCategoriesUpdated);
    return () => window.removeEventListener('alaa-categories-updated', onCategoriesUpdated);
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

  // Dynamic Header Height Calculation via ResizeObserver
  useEffect(() => {
    const updateHeaderHeight = () => {
      if (navRef.current) {
        const height = navRef.current.offsetHeight;
        if (height > 0) {
          document.documentElement.style.setProperty('--header-height', `${height}px`);
        }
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

    window.addEventListener('resize', updateHeaderHeight);
    return () => {
      window.removeEventListener('resize', updateHeaderHeight);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
    };
  }, [currentPage, scrolled, mobileMenuOpen]);

  // Close dropdowns on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (notificationsRef.current && !notificationsRef.current.contains(target)) {
        setShowNotificationsDropdown(false);
      }
      if (localeMenuRef.current && !localeMenuRef.current.contains(target)) {
        setShowLocaleMenu(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Sync with global query
  useEffect(() => {
    setLocalQuery(searchQuery);
  }, [searchQuery]);

  // Debounce input to prevent freezes
  useEffect(() => {
    const handler = setTimeout(() => {
      setSearchQuery(localQuery);
    }, 300);
    return () => clearTimeout(handler);
  }, [localQuery, setSearchQuery]);

  // Promotional Notifications States & Listener
  const [activePromos, setActivePromos] = useState<any[]>([]);
  const [notificationSearch, setNotificationSearch] = useState('');
  const [isConfirmingClearAll, setIsConfirmingClearAll] = useState(false);
  const [isClearingNotifications, setIsClearingNotifications] = useState(false);
  const [dismissedNotifications, setDismissedNotifications] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('alaa_dismissed_notifications');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Custom toast notification system
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'info' | 'error' } | null>(null);

  // Support Messages States & Listener
  const [supportMessages, setSupportMessages] = useState<SupportMessage[]>([]);

  useEffect(() => {
    if (!currentUser) {
      setSupportMessages([]);
      return;
    }
    const unsubscribe = listenToSupportMessages(currentUser.id, (msgs) => {
      setSupportMessages(msgs);
    });
    return () => unsubscribe();
  }, [currentUser]);

  const unreadSupportCount = supportMessages.filter(
    (m) => m.recipientId === currentUser?.id && m.read === false
  ).length;

  const showToast = (message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 4000);
  };

  // Notification Details Modal State
  const [selectedNotificationModal, setSelectedNotificationModal] = useState<any | null>(null);

  const isTestNotification = (p: any) => {
    if (!p) return true;
    const title = ((p.titleAr || '') + (p.titleTr || '') + (p.title || '')).toLowerCase();
    const body = ((p.bodyAr || '') + (p.bodyTr || '') + (p.body || '')).toLowerCase();
    return title.includes('fcm test') ||
           title.includes('اختبار إشعار') ||
           title.includes('إشعار تجريبي') ||
           body.includes('fcm test') ||
           body.includes('إشعار تجريبي') ||
           body.includes('مطبعة علاء ريكلام للتأكد');
  };

  useEffect(() => {
    const unsubscribe = listenToPromoNotifications((promos) => {
      // Filter: only promos scheduled in the past or present and NOT test notifications
      const active = promos.filter(p => {
        if (isTestNotification(p)) return false;
        if (!p.scheduledTime) return true;
        const parsedTime = Date.parse(p.scheduledTime);
        if (isNaN(parsedTime)) return true;
        return new Date(parsedTime) <= new Date();
      });
      setActivePromos(active);
    });
    return () => unsubscribe();
  }, []);

  const userRole = currentUser?.role;
  const isNotificationAdmin = userRole === 'admin' || userRole === 'super_admin' || Boolean(currentUser?.isAdmin);

  const visiblePromos = useMemo(() => {
    let list = activePromos.filter(p => !dismissedNotifications.includes(p.id));
    if (!isNotificationAdmin) {
      if (currentUser?.email) {
        list = list.filter(p => !p.targetUserEmail || p.targetUserEmail.toLowerCase() === currentUser.email.toLowerCase());
      } else {
        list = list.filter(p => !p.targetUserEmail);
      }
    }
    if (!notificationSearch.trim()) return list;

    const q = notificationSearch.trim().toLowerCase();
    return list.filter(p => {
      const tAr = (p.titleAr || '').toLowerCase();
      const tTr = (p.titleTr || '').toLowerCase();
      const tEn = (p.titleEn || '').toLowerCase();
      const bAr = (p.bodyAr || '').toLowerCase();
      const bTr = (p.bodyTr || '').toLowerCase();
      const bEn = (p.bodyEn || '').toLowerCase();
      const coupon = (p.couponCode || p.discountCode || '').toLowerCase();
      const idStr = (p.id || '').toLowerCase();
      return tAr.includes(q) || tTr.includes(q) || tEn.includes(q) ||
             bAr.includes(q) || bTr.includes(q) || bEn.includes(q) ||
             coupon.includes(q) || idStr.includes(q);
    });
  }, [activePromos, dismissedNotifications, currentUser, isNotificationAdmin, notificationSearch]);

  const unreadPromoCount = useMemo(() => {
    let list = activePromos.filter(p => !dismissedNotifications.includes(p.id));
    if (!isNotificationAdmin) {
      if (currentUser?.email) {
        list = list.filter(p => !p.targetUserEmail || p.targetUserEmail.toLowerCase() === currentUser.email.toLowerCase());
      } else {
        list = list.filter(p => !p.targetUserEmail);
      }
    }
    return list.length;
  }, [activePromos, dismissedNotifications, currentUser, isNotificationAdmin]);

  const handleDeleteNotification = async (promoId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = Array.from(new Set([...dismissedNotifications, promoId]));
    setDismissedNotifications(updated);
    localStorage.setItem('alaa_dismissed_notifications', JSON.stringify(updated));
    setActivePromos(prev => prev.filter(p => p.id !== promoId));

    if (isNotificationAdmin) {
      try {
        await deletePromoNotification(promoId);
      } catch (err) {
        console.error("Error deleting promo notification from firestore:", err);
      }
    }
    showToast(tr3('تم حذف الإشعار بنجاح.', 'Bildirim silindi.', 'Notification deleted successfully.'), 'info');
  };

  const handleClearAllNotifications = async () => {
    setIsClearingNotifications(true);
    try {
      const currentIds = activePromos.map(p => p.id);
      const updated = Array.from(new Set([...dismissedNotifications, ...currentIds]));
      setDismissedNotifications(updated);
      localStorage.setItem('alaa_dismissed_notifications', JSON.stringify(updated));
      setActivePromos([]);
      setIsConfirmingClearAll(false);

      if (isNotificationAdmin && currentIds.length > 0) {
        await clearAllPromoNotifications(currentIds);
      }
      showToast(tr3('تم مسح جميع الإشعارات بنجاح.', 'Tüm bildirimler silindi.', 'All notifications cleared.'), 'success');
    } catch (err) {
      console.error("Error clearing notifications:", err);
      showToast(tr3('حدث خطأ أثناء مسح الإشعارات.', 'Bildirimler silinirken hata oluştu.', 'Error clearing notifications.'), 'error');
    } finally {
      setIsClearingNotifications(false);
    }
  };

  const handleNavbarLogin = async () => {
    try {
      const loggedUser = await signInWithGoogleAuth();
      setCurrentUser(loggedUser);
      localStorage.setItem('alaa_logged_in_user', JSON.stringify(loggedUser));
      sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(loggedUser));
      window.dispatchEvent(new Event('alaa-user-changed'));
      
      // Redirect to home page
      setPage('home');
    } catch (err: any) {
      console.error(err);
      if (err?.code !== 'auth/popup-closed-by-user') {
        showToast(tr3('فشل تسجيل الدخول بواسطة Google. يرجى المحاولة لاحقاً.', 'Google ile giriş başarısız. Lütfen tekrar deneyin.', 'Google sign-in failed. Please try again later.'), 'error');
      }
    }
  };

  const toggleNotifications = () => {
    setShowNotificationsDropdown(!showNotificationsDropdown);
    setShowSupportDropdown(false);
  };

  const toggleSupport = () => {
    const nextState = !showSupportDropdown;
    setShowSupportDropdown(nextState);
    setShowNotificationsDropdown(false);
    if (nextState && currentUser) {
      // Mark support messages as read
      const unreadMsgs = supportMessages.filter(
        (m) => m.recipientId === currentUser.id && m.read === false
      );
      unreadMsgs.forEach(msg => {
        saveSupportMessage({ ...msg, read: true }).catch(err => console.error(err));
      });
    }
  };

  const handleSendSupportMsg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !newSupportMsg.trim() || isSendingSupportMsg) return;

    setIsSendingSupportMsg(true);
    try {
      const msg: SupportMessage = {
        id: "msg_" + Date.now() + "_" + Math.random().toString(36).substr(2, 5),
        userId: currentUser.id,
        senderId: currentUser.id,
        senderName: currentUser.name,
        recipientId: "admin",
        text: newSupportMsg.trim(),
        timestamp: new Date().toISOString(),
        read: false
      };
      await saveSupportMessage(msg);
      setNewSupportMsg("");
    } catch (err) {
      console.error("Failed to send support message:", err);
    } finally {
      setIsSendingSupportMsg(false);
    }
  };

  // Advanced Autocomplete suggestions based on input (Colloquial Arabic/Turkish, Plurals, Synonyms, and Typos)
  const getSmartSuggestions = () => {
    const trimmed = searchQuery.trim();

    // Default popular searches and quick categories when search input is empty or focused
    if (!trimmed) {
      return {
        categories: CATEGORIES.slice(0, 5).map(cat => ({
          id: cat.id,
          text: getCategoryName(cat, lang),
          icon: cat.icon
        })),
        products: [],
        popular: lang === 'ar' 
          ? ["كروت شخصية", "لوحات مضيئة", "ملصقات وستيكرات", "أعلام مكاتب", "علب كرتون"]
          : lang === 'en'
            ? ["Business Cards", "Lightboxes", "Stickers", "Desk Flags", "Cardboard Boxes"]
            : ["Kartvizit", "Işıklı Tabela", "Cam Sticker", "Masa Bayrağı", "Karton Kutu"]
      };
    }

    const queryLower = trimmed.toLowerCase();
    const normQuery = normalizeText(queryLower);
    const queryTokens = normQuery.split(/\s+/).filter(Boolean);

    const matchedCats: Array<{ id: number; text: string; icon: string }> = [];
    const matchedProds: Array<{ id: string; text: string; category: string; catId: number }> = [];
    const matchedPopular: string[] = [];

    // Tracks matched categories so we don't duplicate them
    const matchedCatIds = new Set<number>();

    // 1. Synonym-based colloquial mapping matching
    const colloquialMaps = lang === 'ar' ? AR_COLLOQUIAL_MAPS : TR_COLLOQUIAL_MAPS;
    
    colloquialMaps.forEach(map => {
      // Check if any search token matches/contains or is contained within any map keys
      const hasMatch = queryTokens.some(token => 
        map.keys.some(k => {
          const normKey = normalizeText(k);
          return token.includes(normKey) || normKey.includes(token);
        })
      );

      if (hasMatch) {
        // Add popular searches of this colloquial map
        map.popular.forEach(pop => {
          if (!matchedPopular.includes(pop)) {
            matchedPopular.push(pop);
          }
        });

        // Add the Category to match list
        if (!matchedCatIds.has(map.catId)) {
          const cat = CATEGORIES.find(c => c.id === map.catId);
          if (cat) {
            matchedCatIds.add(cat.id);
            matchedCats.push({
              id: cat.id,
              text: getCategoryName(cat, lang),
              icon: cat.icon
            });
          }
        }
      }
    });

    // 2. Categories Direct Search Matching (if query directly matches category name)
    CATEGORIES.forEach(cat => {
      if (matchedCatIds.has(cat.id)) return;
      const name = getCategoryName(cat, lang);
      const normName = normalizeText(name);
      
      const matchesAllTokens = queryTokens.every(token => normName.includes(token));
      if (matchesAllTokens || normName.includes(normQuery)) {
        matchedCatIds.add(cat.id);
        matchedCats.push({
          id: cat.id,
          text: name,
          icon: cat.icon
        });
      }
    });

    // 3. Products Search Matching (using high-performance semantic search)
    const semMatches = semanticSearchProducts(trimmed, lang);
    semMatches.forEach(prod => {
      const name = getProductName(prod, lang);
      const cat = CATEGORIES.find(c => c.id === prod.catId);
      matchedProds.push({
        id: prod.id,
        text: name,
        category: cat ? getCategoryName(cat, lang) : '',
        catId: prod.catId
      });
    });

    // Add extra popular fallback recommendations if popular list is short
    if (matchedPopular.length < 3) {
      const fallbackSuggestions = lang === 'ar'
        ? ["كروت شخصية", "لوحات مضيئة", "ملصقات وستيكرات", "أعلام مكاتب", "علب كرتون"]
        : lang === 'en'
          ? ["Business Cards", "Lightboxes", "Stickers", "Desk Flags", "Cardboard Boxes"]
          : ["Kartvizit", "Işıklı Tabela", "Cam Sticker", "Masa Bayrağı", "Karton Kutu"];
        
      fallbackSuggestions.forEach(fav => {
        if (!matchedPopular.includes(fav) && matchedPopular.length < 5) {
          // Only add if it partially matches or if matched list is super empty
          const normFav = normalizeText(fav);
          const sharesToken = queryTokens.some(token => normFav.includes(token));
          if (sharesToken || matchedPopular.length < 2) {
            matchedPopular.push(fav);
          }
        }
      });
    }

    return {
      categories: matchedCats.slice(0, 4),
      products: matchedProds.slice(0, 6),
      popular: matchedPopular.slice(0, 5)
    };
  };

  const smartSuggestions = React.useMemo(() => {
    return getSmartSuggestions();
  }, [searchQuery, lang]);

  const renderUnifiedSuggestionsDropdown = () => {
    if (!showSuggestions) return null;
    const hasContent = smartSuggestions.categories.length > 0 || smartSuggestions.products.length > 0 || smartSuggestions.popular.length > 0;
    if (!hasContent) return null;

    return (
      <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200/90 shadow-2xl rounded-2xl z-[9999] overflow-hidden p-3 animate-fade-in flex flex-col gap-3 max-w-full max-h-[340px] overflow-y-auto custom-scrollbar text-start">
        
        {/* AI Smart Search Banner Prompt */}
        {onOpenAISearch && localQuery.trim().length > 0 && (
          <div 
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onOpenAISearch(localQuery);
              setShowSuggestions(false);
            }}
            className="p-2.5 bg-gradient-to-r from-orange-500/10 via-amber-500/10 to-orange-500/5 hover:from-orange-500/20 border border-orange-300/80 rounded-xl cursor-pointer transition flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-orange-600 text-white flex items-center justify-center font-black text-xs shrink-0 shadow-xs">
                <i className="fas fa-sparkles"></i>
              </div>
              <div className="min-w-0">
                <h5 className="text-[11px] font-black text-slate-900 flex items-center gap-1">
                  <span>{tr3('تشغيل مستشار المبيعات لمطابقة المطبوعات', 'Satış Danışmanı İle Arama', 'Smart Sales Consultant')}</span>
                </h5>
                <p className="text-[10px] text-slate-600 font-semibold truncate">
                  "{localQuery}"
                </p>
              </div>
            </div>
            <span className="text-[10px] font-black text-orange-600 shrink-0 flex items-center gap-1">
              <span>{tr3('تشغيل', 'Başlat', 'Start')}</span>
              <i className="fas fa-arrow-left rtl:rotate-0 ltr:rotate-180 text-[10px]"></i>
            </span>
          </div>
        )}

        {/* 1. Categorized Search / Quick Sections */}
        {smartSuggestions.categories.length > 0 && (
          <div>
            <div className="text-[11px] font-black text-slate-400 uppercase tracking-wider mb-1 px-1 flex items-center gap-1">
              <i className="fas fa-th-large text-slate-400"></i>
              <span>{tr3('الأقسام المقترحة', 'Önerilen Kategoriler', 'Suggested Categories')}</span>
            </div>
            <div className="flex flex-wrap gap-1">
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
                  className="bg-slate-50 hover:bg-orange-50 text-slate-700 hover:text-orange-600 border border-slate-100 hover:border-orange-200 rounded-lg px-2 py-1 text-[10px] font-bold transition flex items-center gap-1 cursor-pointer no-underline"
                >
                  <i className={`fas ${cat.icon} text-[11px]`}></i>
                  <span>{cat.text}</span>
                </a>
              ))}
            </div>
          </div>
        )}

        {/* 2. Product Matches with Product Thumbnail Image */}
        {smartSuggestions.products.length > 0 && (
          <div>
            <div className="text-[11px] font-black text-slate-400 uppercase tracking-wider mb-1 px-1 flex items-center gap-1">
              <i className="fas fa-box text-slate-400"></i>
              <span>{tr3('المنتجات المطابقة', 'Eşleşen Ürünler', 'Matching Products')}</span>
            </div>
            <div className="grid grid-cols-1 gap-1">
              {smartSuggestions.products.map((prod) => {
                const actualProduct = PRODUCTS_DB.find(p => p.id === String(prod.id));
                const prodHref = actualProduct ? getProductUrl(actualProduct, lang) : getCategoryUrl(prod.catId, lang);
                return (
                  <div
                    key={prod.id}
                    className="w-full flex items-center justify-between p-1 rounded-xl hover:bg-slate-50 border border-transparent hover:border-slate-100 transition group/prod"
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
                        setLocalQuery(prod.text);
                        setSearchQuery(prod.text);
                        setPage('shop');
                        setSelectedCategory(prod.catId);
                        setShowSuggestions(false);
                      }}
                      className="text-start text-xs font-black text-slate-700 hover:text-orange-600 transition flex items-center gap-2 flex-grow cursor-pointer min-w-0 no-underline"
                    >
                      {actualProduct?.image?.trim() ? (
                        <img 
                          src={actualProduct.image.trim()} 
                          alt={prod.text} 
                          className="w-8 h-8 rounded-lg object-cover shrink-0 border border-slate-100 shadow-2xs" loading="lazy" decoding="async" />
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                          <i className="fas fa-search text-[10px]"></i>
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-extrabold text-slate-800 group-hover/prod:text-orange-600 truncate">
                          {prod.text}
                        </p>
                        {prod.category && (
                          <p className="text-[11px] text-slate-400 truncate">
                            {prod.category}
                          </p>
                        )}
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
                          } else {
                            if (addToCart) {
                              addToCart({
                                id: actualProduct.id + "_" + Date.now(),
                                productId: actualProduct.id,
                                productName: getProductName(actualProduct, lang),
                                price: actualProduct.price || 0,
                                quantity: 1,
                                image: actualProduct.image
                              });
                            }
                          }
                          setShowSuggestions(false);
                        }}
                        className="px-2 py-1 bg-orange-50 hover:bg-orange-600 text-orange-600 hover:text-white rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer shrink-0 ml-1"
                      >
                        <i className="fas fa-plus text-[11px]"></i>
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

        {/* 3. Popular / Quick Suggestions */}
        {smartSuggestions.popular.length > 0 && (
          <div>
            <div className="text-[11px] font-black text-slate-400 uppercase tracking-wider mb-1 px-1 flex items-center gap-1">
              <i className="fas fa-lightbulb text-amber-500"></i>
              <span>{t('quick_search_suggestions', lang)}</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {smartSuggestions.popular.map((sug, idx) => (
                <button
                  key={idx}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setLocalQuery(sug);
                    setSearchQuery(sug);
                    setPage('shop');
                    const matchedCatId = findCategoryForSearch(sug, lang);
                    setSelectedCategory(matchedCatId);
                    setShowSuggestions(false);
                  }}
                  className="bg-slate-50 hover:bg-orange-50 text-slate-600 hover:text-orange-600 border border-slate-100 text-[10px] font-bold px-2 py-0.5 rounded-lg transition cursor-pointer"
                >
                  {sug}
                </button>
              ))}
            </div>
          </div>
        )}

      </div>
    );
  };

  React.useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 40) {
        setScrolled(true);
      } else {
        setScrolled(false);
      }
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const SECTORS = [
    {
      titleAr: "اللوحات والآرمات والتركيب الميداني",
      titleTr: "Tabela, Baskı & Montaj",
      icon: "fa-sign-hanging text-amber-600 bg-amber-50",
      categoryIds: [2, 8, 28, 3, 4, 7, 26]
    },
    {
      titleAr: "المطبوعات الورقية والتجارية",
      titleTr: "Kurumsal Matbaa & Baskı",
      icon: "fa-print text-orange-600 bg-orange-50",
      categoryIds: [9, 12, 13, 11]
    },
    {
      titleAr: "الهدايا الدعائية والتعبئة والتغليف",
      titleTr: "Promosyon, Hediye & Ambalaj",
      icon: "fa-box-open text-emerald-600 bg-emerald-50",
      categoryIds: [14, 18, 19, 20, 22]
    },
    {
      titleAr: "الملابس والمنسوجات والرايات",
      titleTr: "Tekstil, Üniforma & Bayrak",
      icon: "fa-tshirt text-slate-800 bg-slate-100",
      categoryIds: [17, 5, 15, 21]
    },
    {
      titleAr: "الوكالة الرقمية والتصميم والتسويق",
      titleTr: "Dijital Ajans, Web & Tasarım",
      icon: "fa-laptop-code text-slate-800 bg-slate-100",
      categoryIds: [27, 1]
    },
    {
      titleAr: "التصوير الفوتوغرافي والإنتاج المرئي",
      titleTr: "Fotoğrafçılık, Video & Albüm",
      icon: "fa-camera text-orange-600 bg-orange-50",
      categoryIds: [24]
    }
  ];

  return (
    <nav ref={navRef} className="font-sans antialiased w-full bg-white fixed top-0 left-0 right-0 z-[100] border-b border-slate-200/80 shadow-sm navbar-container">
      {/* 1. Compact Pre-Header Utility Bar */}
      <div className="bg-slate-50/90 border-b border-slate-200/70 py-1.5 px-3 sm:px-5 lg:px-8 text-[11px] text-slate-600 font-medium hidden md:block">
        <div className="w-full max-w-[1680px] mx-auto flex justify-between items-center gap-4">
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => { setPage('about'); setSelectedCategory(null); }}
              className="hover:text-slate-900 transition font-semibold cursor-pointer whitespace-nowrap"
            >
              {t('common.aboutUs', lang, 'About Us')}
            </button>

            <button
              type="button"
              onClick={() => { setPage('ai-chat'); setSelectedCategory(null); }}
              className="hover:text-emerald-700 transition flex items-center gap-1.5 text-emerald-700 font-bold cursor-pointer whitespace-nowrap"
            >
              <i className="fas fa-user-tie text-[11px]"></i>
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
                    <div className="grid grid-cols-3 gap-1">
                      {(['TRY', 'USD', 'EUR'] as const)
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
                            {curr === 'TRY' ? '₺ TRY' : curr === 'USD' ? '$ USD' : '€ EUR'}
                          </button>
                        ))}
                    </div>
                  </div>

                  {/* Live Exchange Rate Footnote (On-demand, no top bar clutter) */}
                  <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500 font-mono" dir="ltr">
                    <span>$1 = {usdToTry.toFixed(2)} TL</span>
                    <span>€1 = {eurToTry.toFixed(2)} TL</span>
                    <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-emerald-500' : 'bg-amber-500'}`} title={isLive ? 'Live' : 'Offline'}></span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Header Container (Contains Main Header & Category Row) */}
      <div className="bg-white nav-main-wrapper relative z-30">
        {/* 2. Main Header Bar */}
        <div className={`bg-white border-b border-slate-100 transition-all duration-300 px-3 sm:px-5 lg:px-8 ${currentPage === 'shop' ? 'pt-2.5 pb-3.5 md:py-3.5 shadow-2xs' : (currentPage === 'product' || currentPage === 'product-detail' || currentPage === 'profile' || currentPage === 'profile-page' || currentPage === 'cart-page') ? 'py-2 shadow-2xs' : scrolled ? 'py-2 shadow-md shadow-slate-100/30' : 'py-2 md:py-3.5'}`}>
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

              {/* Top Right: Share Cart Icon */}
              <button 
                type="button"
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('alaa-open-share-cart'));
                }}
                className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition cursor-pointer shadow-2xs shrink-0"
                title={tr3('مشاركة السلة', 'Sepeti Paylaş', 'Share Cart')}
              >
                <i className="fas fa-share-alt text-xs text-slate-700"></i>
              </button>
            </div>
          ) : (currentPage === 'product' || currentPage === 'product-detail') ? (
            /* 📱 Mobile Product Page Header (iOS / Trendyol Style) */
            <div className="md:hidden flex items-center justify-between gap-2 py-0.5">
              {/* Back Chevron / Arrow Button */}
              <button 
                type="button"
                onClick={() => setPage(previousPage || 'shop')} 
                className="w-8 h-8 flex items-center justify-center rounded-full text-slate-700 text-sm shrink-0 transition active:scale-95 cursor-pointer hover:bg-slate-100"
                title={tr3('رجوع', 'Geri', 'Back')}
              >
                <i className={`fas ${lang === 'ar' ? 'fa-chevron-right' : 'fa-chevron-left'} text-sm`}></i>
              </button>

              {/* Center Search Pill Bar */}
              <div className="flex-1 relative min-w-0">
                <div className="w-full flex items-center bg-slate-100/90 hover:bg-slate-200/60 focus-within:bg-white focus-within:ring-2 focus-within:ring-orange-500/20 border border-slate-200/80 rounded-full py-1.5 px-2.5 transition-all duration-200">
                  <i className="fas fa-search text-orange-500 text-xs shrink-0 mr-1.5 rtl:mr-0 rtl:ml-1.5"></i>
                  <input 
                    type="text" 
                    placeholder={tr3("البحث عن منتج، قسم، أو ماركة...", "Ürün, kategori veya marka ara...", "Search products, categories or brands...")}
                    className="w-full bg-transparent outline-none text-xs font-medium text-slate-800 placeholder-slate-400 text-start"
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
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                  />
                  <i 
                    onClick={openCameraMeasurer}
                    className="fas fa-camera text-slate-400 hover:text-orange-500 text-xs shrink-0 cursor-pointer transition" 
                    title={tr3('البحث بالصورة', 'Görsel ile ara', 'Search with Image')}
                  ></i>
                </div>
                {renderUnifiedSuggestionsDropdown()}
              </div>

              {/* Right Action Icons: Profile, Wishlist, Cart (Matching Trendyol / iOS layout) */}
              <div className="flex items-center gap-0.5 shrink-0">
                {/* Profile Icon */}
                <button 
                  type="button"
                  onMouseEnter={() => onPrefetchPage?.('profile')}
                  onTouchStart={() => onPrefetchPage?.('profile')}
                  onClick={() => setPage('profile')}
                  className="w-8 h-8 flex items-center justify-center rounded-full text-slate-700 hover:text-orange-600 hover:bg-slate-100 transition active:scale-95 cursor-pointer"
                  title={tr3('حسابي', 'Hesabım', 'Account')}
                >
                  <i className="far fa-user text-sm"></i>
                </button>

                {/* Wishlist / Favorites Icon with Badge */}
                <button 
                  type="button"
                  onMouseEnter={() => onPrefetchPage?.('favorites-page')}
                  onTouchStart={() => onPrefetchPage?.('favorites-page')}
                  onClick={openFav}
                  className="relative w-8 h-8 flex items-center justify-center rounded-full text-slate-700 hover:text-rose-500 hover:bg-slate-100 transition active:scale-95 cursor-pointer"
                  title={tr3('المفضلة', 'Favorilerim', 'Favorites')}
                >
                  <i className="far fa-heart text-sm"></i>
                  {favCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 bg-rose-500 text-white font-black font-mono text-[11px] w-3.5 h-3.5 rounded-full flex items-center justify-center border-2 border-white">
                      {favCount}
                    </span>
                  )}
                </button>

                {/* Cart Icon with Badge */}
                <button 
                  type="button"
                  onClick={openCart}
                  className="relative w-8 h-8 flex items-center justify-center rounded-full text-slate-700 hover:text-orange-600 hover:bg-slate-100 transition active:scale-95 cursor-pointer"
                  title={tr3('سلة التسوق', 'Sepetim', 'My Cart')}
                >
                  <i className="fas fa-shopping-cart text-sm"></i>
                  {cartCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 bg-orange-500 text-white font-black font-mono text-[11px] w-3.5 h-3.5 rounded-full flex items-center justify-center border-2 border-white">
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
                    className="w-full bg-transparent outline-none text-xs font-medium px-2 text-slate-800 placeholder-slate-400"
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
                        const matchedCatId = findCategoryForSearch(localQuery, lang);
                        setSelectedCategory(matchedCatId);
                        setSearchQuery(localQuery);
                        setShowSuggestions(false);
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                  />
                  <button 
                    type="button"
                    aria-label={tr3('بحث', 'Ara', 'Search')}
                    onClick={() => {
                      const matchedCatId = findCategoryForSearch(localQuery, lang);
                      setSelectedCategory(matchedCatId);
                      setSearchQuery(localQuery);
                      setShowSuggestions(false);
                    }}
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
                    <div className="leading-tight truncate">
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
                <i className="fas fa-shopping-cart text-xs"></i>
                {cartCount > 0 && (
                  <span className="absolute -top-1 -right-1 bg-orange-500 text-white font-black font-mono text-[11px] w-4 h-4 rounded-full flex items-center justify-center border-2 border-white">
                    {cartCount}
                  </span>
                )}
              </button>
            </div>
          ) : (
            /* Default Mobile Header */
            <div className="md:hidden flex items-center justify-between gap-2 py-1">
              {/* Left Icons: Notifications Bell & Support Envelope */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button 
                  type="button"
                  onClick={() => {
                    localStorage.setItem('alaa_active_dashboard_tab', 'notifications');
                    window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'notifications' }));
                    setPage('profile');
                  }}
                  className="relative w-9 h-9 flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                  title={tr3('الإشعارات', 'Bildirimler', 'Notifications')}
                >
                  <i className="far fa-bell text-sm"></i>
                  {unreadPromoCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-red-500 text-white font-black text-[11px] rounded-full flex items-center justify-center border-2 border-white">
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
                  className="relative w-9 h-9 flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                  title={tr3('مركز الرسائل والدعم', 'Mesajlar', 'Messages & Support')}
                >
                  <i className="far fa-envelope text-sm"></i>
                  {currentUser && unreadSupportCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-orange-600 rounded-full border-2 border-white"></span>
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
                    className="w-full bg-transparent outline-none text-[11px] font-medium px-2 text-slate-800 placeholder-slate-400"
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
                        if (onOpenAISearch && localQuery.length > 8) {
                          onOpenAISearch(localQuery);
                          setShowSuggestions(false);
                          return;
                        }
                        setPage('shop');
                        const matchedCatId = findCategoryForSearch(localQuery, lang);
                        setSelectedCategory(matchedCatId);
                        setSearchQuery(localQuery);
                        setShowSuggestions(false);
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                  />
                  <button 
                    type="button"
                    aria-label={tr3('بحث', 'Ara', 'Search')}
                    onClick={() => {
                      if (onOpenAISearch && localQuery.length > 5) {
                        onOpenAISearch(localQuery);
                        setShowSuggestions(false);
                        return;
                      }
                      setPage('shop');
                      const matchedCatId = findCategoryForSearch(localQuery, lang);
                      setSelectedCategory(matchedCatId);
                      setSearchQuery(localQuery);
                      setShowSuggestions(false);
                    }}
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
          <div className="hidden md:flex justify-between items-center gap-4 md:gap-8">
          {/* Logo */}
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
            className="flex items-center gap-2 cursor-pointer group shrink-0 no-underline"
          >
            <span className={`font-black tracking-tight text-slate-900 group-hover:text-orange-600 transition-all duration-300 uppercase ${scrolled ? 'text-base md:text-lg' : 'text-lg md:text-xl'}`}>
              {t('common.appShortName', lang, 'Alaa Reklam')}
            </span>
            <span className="bg-orange-500 text-white text-[11px] font-black uppercase px-2 py-0.5 rounded-md shadow-sm transform -rotate-2 group-hover:rotate-0 transition">
              PRO
            </span>
          </a>

          {/* Central Search Bar (Orange touch + AI Smart Search) */}
          <div className="hidden md:flex flex-1 max-w-3xl relative">
            <div className="w-full flex items-center bg-slate-100 hover:bg-slate-200/50 rounded-xl overflow-hidden border border-transparent focus-within:border-orange-500 transition-all duration-300">
              
              {/* AI Smart Search Dedicated Trigger Button */}
              {onOpenAISearch && (
                <button
                  type="button"
                  onClick={() => onOpenAISearch(localQuery)}
                  className="ms-2 px-2.5 py-1 rounded-lg bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-black text-[11px] flex items-center gap-1.5 shadow-2xs transition active:scale-95 cursor-pointer shrink-0"
                  title={tr3('تشغيل البحث السريع', 'Hızlı Arama', 'Run Quick Search')}
                >
                  <i className="fas fa-search text-[10px]"></i>
                  <span>{tr3('البحث السريع', 'Hızlı Ara', 'Quick Search')}</span>
                </button>
              )}

              <input 
                type="text" 
                placeholder={tr3('ابحث عن منتج، قسم أو خدمة إعلانية...', 'Ürün veya kategori ara...', 'Search products, categories or signs...')}
                className="w-full bg-transparent outline-none border-none py-2.5 px-3 text-slate-800 text-xs md:text-sm placeholder-slate-400 font-medium"
                value={localQuery}
                aria-label="Search"
                id="search-input-field"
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
                    if (localQuery.trim()) {
                      trackUserBehavior({ action: 'search', query: localQuery.trim() });
                    }
                    if (onOpenAISearch && (localQuery.length > 8 || localQuery.includes('أريد') || localQuery.includes('بدي') || localQuery.includes('كرت') || localQuery.includes('لوحة'))) {
                      onOpenAISearch(localQuery);
                      setShowSuggestions(false);
                      return;
                    }
                    setPage('shop');
                    const matchedCatId = findCategoryForSearch(localQuery, lang);
                    setSelectedCategory(matchedCatId);
                    setSearchQuery(localQuery);
                    setShowSuggestions(false);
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
                  className="p-1.5 text-slate-400 hover:text-slate-650 transition mx-1 rounded-full hover:bg-slate-200 shrink-0 cursor-pointer"
                >
                  <i className="fas fa-times text-xs"></i>
                </button>
              )}
              <button 
                aria-label={tr3('بحث', 'Ara', 'Search')}
                onClick={() => {
                  setPage('shop');
                  const matchedCatId = findCategoryForSearch(localQuery, lang);
                  setSelectedCategory(matchedCatId);
                  setSearchQuery(localQuery);
                  setShowSuggestions(false);
                }} 
                className="bg-orange-500 hover:bg-orange-600 text-white p-3 px-5 flex items-center justify-center transition-all duration-300"
                id="search-submit-btn"
              >
                <i className="fas fa-search text-sm"></i>
              </button>
            </div>

            {renderUnifiedSuggestionsDropdown()}
          </div>

          {/* User Actions */}
          <div className="flex items-center gap-3 md:gap-5 shrink-0 text-slate-700">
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
                      className="absolute -top-1.5 -right-1.5 bg-red-500 text-white text-[11px] font-black w-5 h-5 rounded-full flex items-center justify-center border-2 border-white animate-badge-pop"
                    >
                      {unreadPromoCount}
                    </span>
                  )}
                </div>
                <span className="hidden lg:inline">{tr3('الإشعارات', 'Bildirimler', 'Notifications')}</span>
              </button>

              {showNotificationsDropdown && (
                <div 
                  className="fixed inset-x-3 top-16 sm:inset-x-auto sm:top-full sm:mt-2 sm:absolute right-0 rtl:right-auto rtl:left-0 sm:rtl:left-0 w-auto sm:w-96 max-w-md bg-white border border-slate-200 shadow-2xl z-[9999] p-3.5 sm:p-4 text-start rounded-2xl max-h-[500px] flex flex-col animate-in fade-in slide-in-from-top-2 duration-200"
                >
                    <div className="flex justify-between items-center border-b border-slate-100 pb-2.5 mb-2.5">
                      <div className="flex items-center gap-2">
                        <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                          <i className="fas fa-bell text-orange-500"></i>
                          <span>{tr3('الإشعارات والتحديثات', 'Bildirimler ve Güncellemeler', 'Notifications & Updates')}</span>
                        </h4>
                        {unreadPromoCount > 0 && (
                          <span className="bg-orange-100 text-orange-800 text-[11px] font-black px-2 py-0.5 rounded-full">
                            {unreadPromoCount} {tr3('جديد', 'Yeni', 'New')}
                          </span>
                        )}
                      </div>

                      {/* Clear Notifications (Single click: مسح) */}
                      {visiblePromos.length > 0 && (
                        <button
                          onClick={handleClearAllNotifications}
                          disabled={isClearingNotifications}
                          className="text-[10px] text-slate-400 hover:text-red-600 font-bold flex items-center gap-1 transition px-2 py-1 rounded-lg hover:bg-red-50 cursor-pointer active:scale-95 disabled:opacity-50"
                          title={tr3('مسح', 'Sil', 'Clear')}
                        >
                          <i className="far fa-trash-alt text-[10px]"></i>
                          <span>{isClearingNotifications ? '...' : tr3('مسح', 'Sil', 'Clear')}</span>
                        </button>
                      )}
                    </div>

                    {/* Live Search Input */}
                    <div className="relative mb-2.5">
                      <i className="fas fa-search absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none rtl:right-3 rtl:left-auto rtl:right-auto"></i>
                      <input
                        type="text"
                        value={notificationSearch}
                        onChange={(e) => setNotificationSearch(e.target.value)}
                        placeholder={tr3('ابحث برقم الطلب أو الكلمات...', 'Sipariş no veya kelime ara...', 'Search by order # or keywords...')}
                        className="w-full text-xs bg-slate-50 border border-slate-200/90 rounded-xl px-8 py-2 focus:bg-white focus:border-orange-500 focus:outline-none transition shadow-2xs placeholder:text-slate-400"
                      />
                      {notificationSearch && (
                        <button
                          onClick={() => setNotificationSearch('')}
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs p-1"
                        >
                          <i className="fas fa-times-circle"></i>
                        </button>
                      )}
                    </div>
                    
                    <div className="flex-grow overflow-y-auto space-y-2.5 pr-1 divide-y divide-slate-100 max-h-72">
                      {visiblePromos.length === 0 ? (
                        <div className="text-center py-8 text-slate-400 text-xs space-y-1">
                          <i className="far fa-bell-slash text-2xl mb-1 block opacity-60"></i>
                          <span className="font-bold">
                            {notificationSearch.trim()
                              ? tr3(`لا توجد نتائج مطابقة لبحثك: "${notificationSearch}"`, `Aramanıza uygun bildirim bulunamadı: "${notificationSearch}"`, `No notifications found matching: "${notificationSearch}"`)
                              : tr3('لا توجد إشعارات حالياً.', 'Henüz bir bildirim yok.', 'No notifications at this time.')
                            }
                          </span>
                        </div>
                      ) : (
                        visiblePromos.map((promo) => {
                          const isOrder = promo.id?.startsWith('status-') || promo.id?.startsWith('ship-') || promo.titleAr?.includes('طلب') || promo.orderId;
                          const isShip = promo.id?.startsWith('ship-');
                          return (
                            <div 
                              key={promo.id} 
                              onClick={() => {
                                setSelectedNotificationModal(promo);
                                setShowNotificationsDropdown(false);
                              }}
                              className={`p-2.5 rounded-xl border transition-all cursor-pointer flex flex-col gap-1.5 hover:border-orange-300 hover:shadow-xs active:scale-[0.99] ${
                                isOrder 
                                  ? (isShip ? 'bg-orange-50/70 border-orange-100' : 'bg-amber-50/60 border-amber-100')
                                  : 'bg-orange-50/60 border-orange-100'
                              }`}
                            >
                              <div className="flex justify-between items-start gap-2">
                                <span className="text-xs font-black text-slate-800 leading-tight hover:text-orange-600 transition flex items-center gap-1.5">
                                  <i className={`${isShip ? 'fas fa-truck text-orange-600' : isOrder ? 'fas fa-box-open text-amber-600' : 'fas fa-gift text-orange-500'} text-xs shrink-0`}></i>
                                  <span>{isAr ? promo.titleAr : isEn ? (promo.titleEn || promo.titleTr || promo.titleAr) : promo.titleTr}</span>
                                </span>
                                <button
                                  onClick={(e) => handleDeleteNotification(promo.id, e)}
                                  className="text-slate-400 hover:text-red-600 hover:bg-red-50 transition shrink-0 p-1 rounded-lg text-xs"
                                  title={tr3('حذف الإشعار', 'Sil', 'Delete')}
                                >
                                  <i className="far fa-trash-alt text-[11px]"></i>
                                </button>
                              </div>
                              <p className="text-[11px] text-slate-600 font-medium line-clamp-2 leading-relaxed">
                                {isAr ? promo.bodyAr : isEn ? (promo.bodyEn || promo.bodyTr || promo.bodyAr) : promo.bodyTr}
                              </p>
                              <div className="flex items-center justify-between text-[10px] text-orange-600 font-bold pt-1 border-t border-orange-100/60">
                                <span className="flex items-center gap-1 hover:underline">
                                  <span>{tr3('عرض الإشعار', 'Bildirimi Gör', 'View Notification')}</span>
                                  <i className="fas fa-arrow-left rtl:rotate-0 rotate-180 text-[11px]"></i>
                                </span>
                                {(promo.couponCode || promo.discountCode) && (
                                  <span className="bg-orange-500 text-white font-black px-1.5 py-0.5 rounded-full text-[11px]">
                                    {promo.discountPercent ? `${promo.discountPercent}%` : ''} {tr3('كوبون', 'Kupon', 'Coupon')}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Footer: View in Profile Link */}
                    <div className="pt-2 mt-2 border-t border-slate-100">
                      <button
                        onClick={() => {
                          setShowNotificationsDropdown(false);
                          localStorage.setItem('alaa_active_dashboard_tab', 'notifications');
                          window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'notifications' }));
                          setPage('profile');
                        }}
                        className="w-full py-2 px-3 bg-slate-50 hover:bg-orange-50 text-slate-700 hover:text-orange-600 font-black rounded-xl transition text-center flex items-center justify-center gap-2 text-[11px] border border-slate-200/60 cursor-pointer"
                      >
                        <i className="fas fa-user-circle text-orange-500 text-xs"></i>
                        <span>{tr3('عرض كافة الإشعارات والرسائل في الملف الشخصي', 'Profildeki Bildirim ve Mesajları Aç', 'View All in Profile')}</span>
                      </button>
                    </div>
                  </div>
                )}

              {/* Notification Details Modal Popup */}
              {selectedNotificationModal && (
                <div className="fixed inset-0 z-[999999] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in text-start">
                  <div className="bg-white rounded-3xl max-w-md w-full p-6 text-start shadow-2xl border border-slate-100 relative overflow-hidden animate-scale-up">
                    {/* Top Decorative Gradient */}
                    <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-amber-500 via-orange-500 to-red-500"></div>

                    {/* Close button */}
                    <button 
                      onClick={() => setSelectedNotificationModal(null)}
                      aria-label={tr3('إغلاق', 'Kapat', 'Close')}
                      className="absolute top-4 left-4 rtl:left-auto rtl:right-4 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition cursor-pointer text-xs"
                    >
                      <i className="fas fa-times"></i>
                    </button>

                    <div className="flex items-center gap-3 mb-4 pt-2">
                      <div className="w-12 h-12 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center text-xl shrink-0 shadow-inner">
                        <i className="fas fa-bell"></i>
                      </div>
                      <div className="pr-6 rtl:pr-0 rtl:pl-6 min-w-0">
                        <span className="inline-block bg-orange-100 text-orange-800 text-[10px] font-black px-2.5 py-0.5 rounded-full mb-1">
                          {tr3('تفاصيل الإشعار والعرض', 'Bildirim Detayı', 'Notification Details')}
                        </span>
                        <h3 className="text-base font-black text-slate-900 leading-tight truncate">
                          {isAr ? selectedNotificationModal.titleAr : isEn ? (selectedNotificationModal.titleEn || selectedNotificationModal.titleTr || selectedNotificationModal.titleAr) : selectedNotificationModal.titleTr}
                        </h3>
                      </div>
                    </div>

                    <div className="space-y-4 my-4">
                      <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 text-xs font-medium text-slate-700 leading-relaxed max-h-60 overflow-y-auto whitespace-pre-line">
                        {isAr ? selectedNotificationModal.bodyAr : isEn ? (selectedNotificationModal.bodyEn || selectedNotificationModal.bodyTr || selectedNotificationModal.bodyAr) : selectedNotificationModal.bodyTr}
                      </div>

                      {(selectedNotificationModal.couponCode || selectedNotificationModal.discountCode) && (
                        <div className="bg-gradient-to-r from-orange-500/10 via-amber-500/10 to-orange-500/10 border-2 border-dashed border-orange-300 rounded-2xl p-4 text-center space-y-2">
                          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                            {tr3('كوبون الخصم الحصري', 'Özel İndirim Kuponu', 'Exclusive Discount Coupon')}
                          </p>
                          <div className="flex items-center justify-center gap-2">
                            <span className="text-lg font-mono font-black text-orange-600 bg-white px-4 py-1.5 rounded-xl border border-orange-200 shadow-2xs tracking-wider select-all">
                              {selectedNotificationModal.couponCode || selectedNotificationModal.discountCode}
                            </span>
                            <button
                              onClick={() => {
                                const code = selectedNotificationModal.couponCode || selectedNotificationModal.discountCode;
                                navigator.clipboard.writeText(code);
                                showToast(tr3('تم نسخ كود الخصم بنجاح!', 'Kupon kopyalandı!', 'Coupon code copied!'), 'success');
                              }}
                              className="bg-orange-600 hover:bg-orange-700 text-white font-extrabold text-xs px-3.5 py-2 rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow-xs active:scale-95"
                            >
                              <i className="fas fa-copy"></i>
                              <span>{tr3('نسخ', 'Kopyala', 'Copy')}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-3 pt-2 border-t border-slate-100">
                      {(selectedNotificationModal.id?.startsWith('status-') || selectedNotificationModal.id?.startsWith('ship-') || selectedNotificationModal.titleAr?.includes('طلب') || selectedNotificationModal.orderId) ? (
                        <button
                          onClick={() => {
                            setSelectedNotificationModal(null);
                            localStorage.setItem('alaa_active_dashboard_tab', 'orders');
                            window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'orders' }));
                            setPage('profile');
                          }}
                          className="flex-1 bg-slate-900 hover:bg-slate-800 text-white text-xs font-black py-3 rounded-2xl transition cursor-pointer text-center shadow-md active:scale-95 flex items-center justify-center gap-2"
                        >
                          <i className="fas fa-receipt"></i>
                          <span>{tr3('متابعة وتتبع طلباتي', 'Siparişimi Takip Et', 'Track My Orders')}</span>
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            setSelectedNotificationModal(null);
                            setPage('shop');
                          }}
                          className="flex-1 bg-orange-600 hover:bg-orange-700 text-white text-xs font-black py-3 rounded-2xl transition cursor-pointer text-center shadow-md shadow-orange-600/20 active:scale-95 flex items-center justify-center gap-2"
                        >
                          <i className="fas fa-shopping-bag"></i>
                          <span>{tr3('تصفح واستخدم الخصم الآن', 'Alışverişe Başla', 'Shop & Use Discount')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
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
                <i className={`fas fa-heart text-sm ${favCount > 0 ? 'text-red-500' : ''}`}></i>
                {favCount > 0 && (
                  <span 
                    key={favCount}
                    className="absolute -top-1.5 -right-1.5 bg-red-500 text-white text-[11px] font-black w-5 h-5 rounded-full flex items-center justify-center border-2 border-white animate-badge-pop"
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
                if (!currentUser) {
                  showToast(tr3('يرجى تسجيل الدخول أولاً لعرض السلة', 'Sepeti görmek için lütfen önce giriş yapın', 'Please log in first to view your cart'), 'info');
                  setPage('profile');
                  return;
                }
                openCart();
              }} 
              className="flex items-center gap-1.5 text-xs font-semibold hover:text-orange-600 transition group relative animate-fade-in cursor-pointer"
            >
              <div className="w-8.5 h-8.5 rounded-full bg-orange-50 text-orange-600 flex items-center justify-center group-hover:bg-orange-600 group-hover:text-white transition relative">
                <i className="fas fa-shopping-basket text-sm"></i>
                {cartCount > 0 && (
                  <span 
                    key={cartCount} 
                    className="absolute -top-1.5 -right-1.5 bg-red-500 text-white text-[11px] font-black w-5 h-5 rounded-full flex items-center justify-center border-2 border-white animate-badge-pop"
                  >
                    {cartCount}
                  </span>
                )}
              </div>
              <span className="hidden lg:inline">{tr3('السلة', 'Sepetim', 'My Cart')}</span>
            </button>

            {/* PWA Install Button */}
            <PWAInstallButton lang={lang} className="hidden md:flex" />

            {/* Elegant Admin Pill Button - Strictly Restricted to Admin / Staff Role */}
            {currentUser && (currentUser.isAdmin || (currentUser.role && ['super_admin', 'sales', 'production', 'finance', 'support', 'content_manager', 'warehouse'].includes(currentUser.role))) && (
              <button 
                onMouseEnter={() => onPrefetchPage?.('admin')}
                onTouchStart={() => onPrefetchPage?.('admin')}
                onClick={() => setPage('admin')}
                className="flex items-center gap-1.5 text-xs font-black bg-orange-50 hover:bg-orange-100 border border-orange-200 text-orange-700 rounded-full py-2 px-3.5 md:px-4 shadow-2xs hover:shadow-xs transition-all duration-200 cursor-pointer"
                id="header-admin-pill"
                title={t('nav.adminPanel', lang, 'Yönetim Paneline Git')}
              >
                <i className="fas fa-chart-line text-[11px] text-orange-600"></i>
                <span className="text-[11px] font-black">{t('nav.adminPanelShort', lang, 'Yönetim Paneli')}</span>
              </button>
            )}


            {currentUser ? (
              <button 
                onMouseEnter={() => onPrefetchPage?.('profile')}
                onTouchStart={() => onPrefetchPage?.('profile')}
                onClick={() => {
                  try {
                    localStorage.setItem('alaa_active_dashboard_tab', 'orders');
                    window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'orders' }));
                  } catch (_) {}
                  setPage('profile');
                }}
                className="flex items-center gap-2 text-xs font-black transition-all duration-300 bg-white border border-slate-200/90 hover:border-orange-500 hover:text-orange-600 rounded-full py-2 px-4 text-slate-700 shadow-xs shrink-0 hover:shadow-md hover:scale-[1.02] cursor-pointer"
                id="header-login-pill"
                title={t('nav.myAccount', lang, 'Hesabım')}
              >
                <div className="relative">
                  <i className="far fa-user text-sm text-slate-500 hover:text-orange-500"></i>
                  {unreadSupportCount > 0 ? (
                    <span className="absolute -top-1 -right-1 w-2 h-2 bg-red-500 border border-white rounded-full"></span>
                  ) : unreadPromoCount > 0 ? (
                    <span className="absolute -top-1 -right-1 w-2 h-2 bg-orange-500 border border-white rounded-full"></span>
                  ) : null}
                </div>
                <span>{currentUser.name}</span>
              </button>
            ) : (
              <button 
                onMouseEnter={() => onPrefetchPage?.('profile')}
                onTouchStart={() => onPrefetchPage?.('profile')}
                onClick={handleNavbarLogin}
                className="flex items-center gap-2 text-xs font-black transition-all duration-300 bg-white border border-slate-200/90 hover:border-orange-500 hover:text-orange-600 rounded-full py-2 px-4.5 text-slate-700 shadow-xs shrink-0 hover:shadow-md hover:scale-[1.02]"
                id="header-login-pill"
              >
                <div className="relative">
                  <i className="far fa-user text-sm text-slate-500 hover:text-orange-500"></i>
                </div>
                <span>{t('nav.login', lang, 'Giriş Yap')}</span>
              </button>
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
                  const available = (['TRY', 'USD', 'EUR'] as const).filter(c => c === 'TRY' || (visibleCurrencies && visibleCurrencies[c]));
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
        className="bg-white border-b border-slate-200/80 relative z-40 hidden md:block"
        onMouseLeave={() => {
          setShowMegaMenu(false);
        }}
      >
        <div className="w-full max-w-[1680px] mx-auto px-3 sm:px-5 lg:px-8 relative flex items-center gap-1.5">
          {/* Previous Scroll Button */}
          {canScrollCatPrev && (
            <button
              type="button"
              onClick={() => scrollCategoryBar('prev')}
              aria-label={tr3('تمرير لليمين', 'Sola kaydır', 'Scroll left')}
              className="w-7 h-7 rounded-full bg-white hover:bg-orange-50 text-slate-600 hover:text-orange-600 border border-slate-200 shadow-2xs flex items-center justify-center shrink-0 transition cursor-pointer"
            >
              <i className={`fas ${isAr ? 'fa-chevron-right' : 'fa-chevron-left'} text-[10px]`}></i>
            </button>
          )}

          <div
            ref={categoryBarRef}
            className="flex-1 min-w-0 flex items-center justify-start gap-1.5 lg:gap-2 py-2 px-1 whitespace-nowrap overflow-x-auto no-scrollbar scroll-smooth"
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
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors duration-200 flex items-center gap-1.5 border cursor-pointer shrink-0 no-underline ${
                showMegaMenu
                  ? 'bg-orange-600 text-white border-orange-600'
                  : 'bg-slate-900 text-white border-slate-900 hover:bg-orange-600 hover:border-orange-600'
              }`}
            >
              <i className="fas fa-bars text-[11px]"></i>
              <span>{tr3('جميع الأقسام', 'Tüm Kategoriler', 'All Categories')}</span>
            </a>

            <span className="h-4 w-px bg-slate-200 mx-1 shrink-0" aria-hidden="true"></span>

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
                  className={`px-2.5 py-1.5 rounded-lg text-[11.5px] lg:text-xs font-bold transition-colors duration-150 flex items-center gap-1.5 relative cursor-pointer shrink-0 no-underline ${
                    isActive 
                      ? 'text-orange-600 bg-orange-50' 
                      : 'text-slate-700 hover:text-orange-600 hover:bg-slate-50'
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
              className="w-7 h-7 rounded-full bg-white hover:bg-orange-50 text-slate-600 hover:text-orange-600 border border-slate-200 shadow-2xs flex items-center justify-center shrink-0 transition cursor-pointer"
            >
              <i className={`fas ${isAr ? 'fa-chevron-left' : 'fa-chevron-right'} text-[10px]`}></i>
            </button>
          )}
        </div>

        {/* Floating Mega-Menu Panel Dropdown (7 Official Umbrellas & 41 Sub-Categories) */}
        {showMegaMenu && (
          <div 
            onMouseEnter={() => setShowMegaMenu(true)}
            onMouseLeave={() => setShowMegaMenu(false)}
            className="absolute top-full left-0 right-0 bg-white border-t border-slate-200 shadow-2xl rounded-b-[24px] p-6 lg:p-8 z-55 animate-fade-in w-full max-w-[1680px] mx-auto max-h-[78vh] overflow-y-auto"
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
              {OFFICIAL_UMBRELLAS.map(umb => {
                const subCats = CATEGORIES.filter(c => umb.catIds.includes(c.id));
                const filteredSubCats = megaMenuSearchQuery.trim()
                  ? subCats.filter(sc => {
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
                  <div key={umb.id} className="bg-slate-50/70 hover:bg-slate-50 border border-slate-200/80 hover:border-orange-200 rounded-2xl p-4 transition duration-200 flex flex-col justify-between group/catcard">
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
                            <span className="font-black text-xs text-slate-900 group-hover/catcard:text-orange-600 transition leading-tight block">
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
                      <div className="space-y-1 max-h-60 overflow-y-auto pr-1 custom-scrollbar">
                        {filteredSubCats.map(sc => (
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
                  {tr3('تصفح واطلب جميع أنواع اللوحات، المطبوعات، التغليف، والهدايا بأعلى معايير الجودة', 'Seçilen adet ve özelliklere göre tüm fiyatlar anlık hesaplanır.', 'Browse and order all signage, prints, packaging, and gifts with instant pricing.')}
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
        )}
      </div>
      </div>

      {/* Mobile Menu */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-white border-t border-slate-200 p-4 shadow-2xl space-y-2.5 animate-fade-in text-slate-800 relative z-[999] rounded-b-3xl">
          {/* Mobile Search Bar inline */}
          <div className="relative mb-3 md:hidden">
            <input 
              type="text" 
              placeholder={tr3("ابحث عن منتج، قسم، أو طباعة...", "Ürün veya Kategori Ara...", "Search products, categories or prints...")}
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
            {renderUnifiedSuggestionsDropdown()}
          </div>

          {Boolean(currentUser?.isAdmin || (currentUser?.role && ['super_admin', 'sales', 'production', 'finance', 'support', 'content_manager', 'warehouse'].includes(currentUser.role))) && (
            <button 
              onClick={() => { setPage('admin'); setMobileMenuOpen(false); }} 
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
              onClick={() => { setPage('home'); setSelectedCategory(null); setMobileMenuOpen(false); }} 
              className={`w-full text-center py-2.5 rounded-xl font-black text-[11px] transition border active:scale-95 min-h-[44px] flex flex-col items-center justify-center gap-1 ${
                currentPage === 'home' ? 'bg-orange-600 text-white border-orange-600' : 'bg-slate-50 text-slate-800 border-slate-200/80 hover:bg-orange-50'
              }`}
            >
              <i className="fas fa-home text-xs"></i>
              <span>{tr3('الرئيسية', 'Anasayfa', 'Home')}</span>
            </button>
            <button 
              onClick={() => { setPage('portfolio'); setSelectedCategory(null); setMobileMenuOpen(false); }} 
              className={`w-full text-center py-2.5 rounded-xl font-black text-[11px] transition border active:scale-95 min-h-[44px] flex flex-col items-center justify-center gap-1 ${
                currentPage === 'portfolio' ? 'bg-orange-600 text-white border-orange-600' : 'bg-slate-50 text-slate-800 border-slate-200/80 hover:bg-orange-50'
              }`}
            >
              <i className={`fas fa-palette text-xs ${currentPage === 'portfolio' ? 'text-white' : 'text-orange-500'}`}></i>
              <span>{tr3('معرض أعمالنا', 'Portfolyo', 'Portfolio')}</span>
            </button>
            <button 
              onClick={() => { setPage('shop'); setSelectedCategory(null); setMobileMenuOpen(false); }} 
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
              <div className="mt-2 pl-2 pr-1 space-y-2.5 bg-slate-50/80 p-2.5 rounded-2xl border border-slate-200/80 max-h-[340px] overflow-y-auto custom-scrollbar">
                {OFFICIAL_UMBRELLAS.map(umb => {
                  const subCats = CATEGORIES.filter(c => umb.catIds.includes(c.id));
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
                        {subCats.map(cat => (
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
            onClick={() => { setPage('favorites-page'); setSelectedCategory(null); setMobileMenuOpen(false); }} 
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
              onClick={() => { setPage('about'); setSelectedCategory(null); setMobileMenuOpen(false); }} 
              className="w-full text-center py-2.5 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-xl font-extrabold text-xs transition border border-slate-200/80 active:scale-95 min-h-[40px]"
            >
              {tr3('من نحن', 'Hakkımızda', 'About Us')}
            </button>
            <button 
              onClick={() => { setPage('contact'); setSelectedCategory(null); setMobileMenuOpen(false); }} 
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
            onClick={() => { openCameraMeasurer(); setMobileMenuOpen(false); }} 
            className="w-full text-center py-3.5 bg-gradient-to-r from-orange-500 to-amber-500 text-white rounded-2xl transition font-black text-xs flex items-center justify-center gap-2 shadow-md active:scale-95 min-h-[46px] mt-2"
          >
            <i className="fas fa-camera-retro text-sm"></i>
            <span>{tr3('القياس الذكي بالكاميرا', 'Kamerayla Akıllı Ölçüm', 'Smart Camera Measure')}</span>
          </button>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[10000] p-4 pointer-events-none w-full max-w-xs flex justify-center">
          <div className="bg-slate-900/95 backdrop-blur-md border border-slate-700/50 shadow-2xl rounded-2xl p-4 flex items-center gap-3 text-start pointer-events-auto ring-4 ring-slate-900/10 w-full animate-slide-up text-white text-xs font-black">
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
    </nav>
  );
};

export default React.memo(Navbar);
