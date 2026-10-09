
import React, { useState, useEffect, useRef } from 'react';
import { CATEGORIES, CONTACT_INFO, PRODUCTS_DB } from '../constants';
import { Lang, User, CartItem, Product, SupportMessage } from '../types';
import { signInWithGoogleAuth, listenToPromoNotifications, listenToSupportMessages, saveSupportMessage } from '../firebaseService';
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

  const { currency, setCurrency, usdToTry, eurToTry, isLive } = useCurrency();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [showMegaMenu, setShowMegaMenu] = useState(false);
  const [hoveredCategory, setHoveredCategory] = useState<number | null>(null);
  const [mobileCatsOpen, setMobileCatsOpen] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [localQuery, setLocalQuery] = useState(searchQuery);
  const [megaMenuSearchQuery, setMegaMenuSearchQuery] = useState("");
  const [showNotificationsDropdown, setShowNotificationsDropdown] = useState(false);
  const [showSupportDropdown, setShowSupportDropdown] = useState(false);
  const [newSupportMsg, setNewSupportMsg] = useState("");
  const [isSendingSupportMsg, setIsSendingSupportMsg] = useState(false);

  const notificationsRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);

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

  // Close notifications on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (notificationsRef.current && !notificationsRef.current.contains(event.target as Node)) {
        setShowNotificationsDropdown(false);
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

  const unreadPromoCount = currentUser ? activePromos.filter(p => !dismissedNotifications.includes(p.id)).length : 0;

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
            className="p-2.5 bg-gradient-to-r from-orange-500/10 via-amber-500/10 to-blue-500/10 hover:from-orange-500/20 border border-orange-300/80 rounded-xl cursor-pointer transition flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-orange-500 text-white flex items-center justify-center font-black text-xs shrink-0 shadow-xs">
                <i className="fas fa-sparkles"></i>
              </div>
              <div className="min-w-0">
                <h5 className="text-[11px] font-black text-slate-900 flex items-center gap-1">
                  <span>{tr3('تشغيل مستشار المبيعات لمطابقة المطبوعات ✨', 'Satış Danışmanı İle Arama ✨', 'Smart Sales Consultant ✨')}</span>
                </h5>
                <p className="text-[10px] text-slate-600 font-semibold truncate">
                  "{localQuery}"
                </p>
              </div>
            </div>
            <span className="text-[10px] font-black text-orange-600 shrink-0">
              {tr3('تشغيل ➔', 'Başlat ➔', 'Start ➔')}
            </span>
          </div>
        )}

        {/* 1. Categorized Search / Quick Sections */}
        {smartSuggestions.categories.length > 0 && (
          <div>
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-wider mb-1 px-1 flex items-center gap-1">
              <i className="fas fa-th-large text-slate-400"></i>
              <span>{tr3('الأقسام المقترحة', 'Önerilen Kategoriler', 'Suggested Categories')}</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {smartSuggestions.categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setPage('shop');
                    setSelectedCategory(cat.id);
                    setLocalQuery('');
                    setSearchQuery('');
                    setShowSuggestions(false);
                  }}
                  className="bg-slate-50 hover:bg-orange-50 text-slate-700 hover:text-orange-600 border border-slate-100 hover:border-orange-200 rounded-lg px-2 py-1 text-[10px] font-bold transition flex items-center gap-1 cursor-pointer"
                >
                  <i className={`fas ${cat.icon} text-[9px]`}></i>
                  <span>{cat.text}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 2. Product Matches with Product Thumbnail Image */}
        {smartSuggestions.products.length > 0 && (
          <div>
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-wider mb-1 px-1 flex items-center gap-1">
              <i className="fas fa-box text-slate-400"></i>
              <span>{tr3('المنتجات المطابقة', 'Eşleşen Ürünler', 'Matching Products')}</span>
            </div>
            <div className="grid grid-cols-1 gap-1">
              {smartSuggestions.products.map((prod) => {
                const actualProduct = PRODUCTS_DB.find(p => p.id === String(prod.id));
                return (
                  <div
                    key={prod.id}
                    className="w-full flex items-center justify-between p-1 rounded-xl hover:bg-slate-50 border border-transparent hover:border-slate-100 transition group/prod"
                  >
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setLocalQuery(prod.text);
                        setSearchQuery(prod.text);
                        setPage('shop');
                        setSelectedCategory(prod.catId);
                        setShowSuggestions(false);
                      }}
                      className="text-start text-xs font-black text-slate-700 hover:text-blue-600 transition flex items-center gap-2 flex-grow cursor-pointer min-w-0"
                    >
                      {actualProduct?.image ? (
                        <img 
                          src={actualProduct.image} 
                          alt={prod.text} 
                          className="w-8 h-8 rounded-lg object-cover shrink-0 border border-slate-100 shadow-2xs" loading="lazy" decoding="async" />
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                          <i className="fas fa-search text-[10px]"></i>
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-extrabold text-slate-800 group-hover/prod:text-blue-600 truncate">
                          {prod.text}
                        </p>
                        {prod.category && (
                          <p className="text-[9px] text-slate-400 truncate">
                            {prod.category}
                          </p>
                        )}
                      </div>
                    </button>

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
                        className="px-2 py-1 bg-blue-50 hover:bg-blue-600 text-blue-600 hover:text-white rounded-lg text-[9px] font-bold transition flex items-center gap-1 cursor-pointer shrink-0 ml-1"
                      >
                        <i className="fas fa-plus text-[8px]"></i>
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
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-wider mb-1 px-1 flex items-center gap-1">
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
      titleAr: "الخدمات البرمجية والحلول الرقمية",
      titleTr: "Yazılım ve Dijital Hizmetler",
      icon: "fa-laptop-code text-indigo-600 bg-indigo-50/50",
      categoryIds: [27, 23]
    },
    {
      titleAr: "المطبوعات الورقية والتجارية",
      titleTr: "Kurumsal Matbaa & Baskı",
      icon: "fa-print text-blue-600 bg-blue-50/50",
      categoryIds: [9, 12, 13, 11]
    },
    {
      titleAr: "اللوحات والمجسمات واللوجو",
      titleTr: "Tabela & Reklam Panoları",
      icon: "fa-sign-hanging text-amber-600 bg-amber-50/50",
      categoryIds: [2, 6, 7, 4, 10]
    },
    {
      titleAr: "الهدايا الدعائية والتعبئة والتغليف",
      titleTr: "Promosyon, Hediye & Ambalaj",
      icon: "fa-box-open text-emerald-600 bg-emerald-50/50",
      categoryIds: [14, 18, 19, 20, 22]
    },
    {
      titleAr: "الملابس والمنسوجات والمطبوعات",
      titleTr: "Tekstil, Üniforma & Bayrak",
      icon: "fa-tshirt text-indigo-600 bg-indigo-50/50",
      categoryIds: [17, 5, 15, 21]
    },
    {
      titleAr: "الخدمات وتجهيز المعارض والتركيب",
      titleTr: "Tasarım, Montaj & Kurulum",
      icon: "fa-tools text-rose-600 bg-rose-50/50",
      categoryIds: [1, 24, 26]
    }
  ];

  return (
    <nav ref={navRef} className="font-sans antialiased w-full bg-white fixed top-0 left-0 right-0 z-[100] border-b border-slate-200/80 shadow-sm navbar-container">
      {/* 0. Live Currency Rates Ticker Bar */}
      {(currentPage === 'home' || currentPage === '' || !currentPage) && (
        <div className="bg-slate-900 text-slate-100 text-[10px] sm:text-[11px] py-1.5 px-3 sm:px-4 border-b border-slate-800 font-sans select-none">
          <div className="container mx-auto max-w-7xl flex items-center justify-between gap-2 overflow-x-auto whitespace-nowrap no-scrollbar">
            
            {/* Live Exchange Rates Ticker */}
            <div className="flex items-center gap-3 shrink-0">
              <div className="flex items-center gap-3 font-mono font-bold text-slate-200">
                <span className="flex items-center gap-1.5">
                  <span className="text-xs">🇺🇸</span>
                  <span className="text-slate-400">USD:</span>
                  <span className="text-emerald-400 font-black">{usdToTry.toFixed(2)}</span>
                  <span className="text-[9px] text-slate-400 font-sans">TL</span>
                </span>
                <span className="text-slate-700">|</span>
                <span className="flex items-center gap-1.5">
                  <span className="text-xs">🇪🇺</span>
                  <span className="text-slate-400">EUR:</span>
                  <span className="text-emerald-400 font-black">{eurToTry.toFixed(2)}</span>
                  <span className="text-[9px] text-slate-400 font-sans">TL</span>
                </span>
              </div>
            </div>

            {/* Live Status Indicator Badge with Pulsing Light */}
            <div className="flex items-center gap-2 shrink-0">
              {isLive ? (
                <span className="inline-flex items-center gap-1.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] px-2.5 py-0.5 rounded-full font-bold">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                  <span>{tr3('مباشر 🟢', 'Canlı 🟢', 'Live 🟢')}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[9px] px-1.5 py-0.5 rounded-full font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                  <span>{tr3('افتراضي (أوفلاين) ⚠️', 'Çevrimdışı ⚠️', 'Offline ⚠️')}</span>
                </span>
              )}
            </div>

          </div>
        </div>
      )}

      {/* 1. Pre-Header Utility Bar */}
      <div className="bg-slate-50 border-b border-slate-200/60 py-1.5 px-4 text-[11px] text-slate-500 font-medium hidden md:block transition-all duration-300">
          <div className="container mx-auto max-w-7xl flex justify-between items-center">
            <div className="flex items-center gap-5">
              <a href={`https://wa.me/${CONTACT_INFO.whatsapp}`} target="_blank" rel="noreferrer" className="hover:text-green-600 transition flex items-center gap-1 font-extrabold text-green-600">
                <i className="fab fa-whatsapp text-green-500 text-sm"></i>
                <span>{t('common.whatsappLiveSupport', lang, 'WhatsApp Live Support')}</span>
              </a>

              <button onClick={() => { setPage('about'); setSelectedCategory(null); }} className="hover:text-slate-900 transition font-bold">
                {t('common.aboutUs', lang, 'About Us')}
              </button>



              <button onClick={() => { setPage('ai-chat'); setSelectedCategory(null); }} className="hover:text-emerald-700 transition flex items-center gap-1 text-emerald-700 font-bold">
                <i className="fas fa-user-tie text-[#128c7e]"></i>
                <span>{t('common.salesAdvisor', lang, 'Sales Consultant')}</span>
              </button>

              <button 
                onClick={() => { 
                  localStorage.setItem('alaa_active_dashboard_tab', 'support');
                  window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'support' }));
                  setPage('profile'); 
                  setSelectedCategory(null); 
                }} 
                className="hover:text-slate-900 transition flex items-center gap-1 text-slate-700 font-bold"
              >
                <i className="fas fa-headset text-orange-500"></i>
                <span>{t('common.helpSupport', lang, 'Help & Support')}</span>
              </button>
            </div>
            <div className="flex items-center gap-4">
              <button onClick={openCameraMeasurer} className="hover:text-orange-600 transition flex items-center gap-1 text-orange-600 font-bold">
                <i className="fas fa-camera-retro"></i>
                <span>{t('common.cameraMeasure', lang, 'Measure with Camera')}</span>
              </button>
              <span className="text-slate-200">|</span>

              {/* Currency Selector in Pre-Header Utility Bar */}
              <div className="flex items-center gap-1 bg-white border border-slate-200/90 rounded-lg p-0.5 text-slate-700 font-bold shadow-2xs">
                <i className="fas fa-coins text-amber-500 text-[10px] ms-1"></i>
                {(['TRY', 'USD', 'EUR'] as const).map((curr) => (
                  <button
                    key={curr}
                    type="button"
                    onClick={() => setCurrency(curr)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-black transition cursor-pointer ${
                      currency === curr
                        ? 'bg-orange-500 text-white shadow-2xs'
                        : 'bg-transparent text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {curr === 'TRY' ? '₺ TRY' : curr === 'USD' ? '$ USD' : '€ EUR'}
                  </button>
                ))}
              </div>

              <span className="text-slate-200">|</span>
              {/* Segmented Language Selector Group */}
              <div className="flex items-center bg-slate-100 border border-slate-200 p-0.5 rounded-lg text-[11px] select-none shadow-3xs shrink-0 font-extrabold">
                <button
                  type="button"
                  onClick={() => {
                    setLang('ar');
                    applyPageTranslation('ar');
                  }}
                  className={`px-2 py-0.5 rounded transition duration-150 cursor-pointer ${
                    lang === 'ar'
                      ? 'bg-blue-600 text-white shadow-xs font-black'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
                  }`}
                  title="العربية"
                >
                  AR
                </button>
                <span className="text-[9px] text-slate-300 select-none">|</span>
                <button
                  type="button"
                  onClick={() => {
                    setLang('en');
                    applyPageTranslation('en');
                  }}
                  className={`px-2 py-0.5 rounded transition duration-150 cursor-pointer ${
                    lang === 'en'
                      ? 'bg-blue-600 text-white shadow-xs font-black'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
                  }`}
                  title="English"
                >
                  EN
                </button>
                <span className="text-[9px] text-slate-300 select-none">|</span>
                <button
                  type="button"
                  onClick={() => {
                    setLang('tr');
                    applyPageTranslation('tr');
                  }}
                  className={`px-2 py-0.5 rounded transition duration-150 cursor-pointer ${
                    lang === 'tr'
                      ? 'bg-blue-600 text-white shadow-xs font-black'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
                  }`}
                  title="Türkçe"
                >
                  TR
                </button>
              </div>
            </div>
          </div>
        </div>

      {/* Sticky Header Container (Contains Main Header & Category Row) */}
      <div className="bg-white nav-main-wrapper relative z-30">
        {/* 2. Main Header Bar */}
        <div className={`bg-white border-b border-slate-100 transition-all duration-300 px-3 sm:px-4 ${(currentPage === 'product' || currentPage === 'product-detail') ? 'py-1.5 shadow-2xs' : scrolled ? 'py-1.5 shadow-md shadow-slate-100/30' : 'py-2 md:py-3.5'}`}>
        <div className="container mx-auto max-w-7xl">
          {/* Mobile Top Header */}
          {currentPage === 'cart-page' ? (
            /* 📱 Mobile Cart Page Header */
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
              <div className="flex-1 text-center font-black text-slate-800 text-sm sm:text-base tracking-tight truncate">
                {tr3(`سلة مشترياتي (${cartCount})`, `Sepetim (${cartCount})`, `My Cart (${cartCount})`)}
              </div>

              {/* Top Right: Share Cart Icon */}
              <button 
                type="button"
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('alaa-open-share-cart'));
                }}
                className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition cursor-pointer shadow-2xs shrink-0"
                title={tr3('مشاركة السلة', 'Sepeti Paylaş', 'Share Cart')}
              >
                <i className="fas fa-share-alt text-sm text-slate-700"></i>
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
                      setPage('shop');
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
                  onClick={() => setPage('profile')}
                  className="w-8 h-8 flex items-center justify-center rounded-full text-slate-700 hover:text-orange-600 hover:bg-slate-100 transition active:scale-95 cursor-pointer"
                  title={tr3('حسابي', 'Hesabım', 'Account')}
                >
                  <i className="far fa-user text-sm"></i>
                </button>

                {/* Wishlist / Favorites Icon with Badge */}
                <button 
                  type="button"
                  onClick={openFav}
                  className="relative w-8 h-8 flex items-center justify-center rounded-full text-slate-700 hover:text-rose-500 hover:bg-slate-100 transition active:scale-95 cursor-pointer"
                  title={tr3('المفضلة', 'Favorilerim', 'Favorites')}
                >
                  <i className="far fa-heart text-sm"></i>
                  {favCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 bg-rose-500 text-white font-black font-mono text-[8px] w-3.5 h-3.5 rounded-full flex items-center justify-center border-2 border-white">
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
                    <span className="absolute -top-0.5 -right-0.5 bg-orange-500 text-white font-black font-mono text-[8px] w-3.5 h-3.5 rounded-full flex items-center justify-center border-2 border-white">
                      {cartCount}
                    </span>
                  )}
                </button>
              </div>
            </div>
          ) : currentPage === 'shop' ? (
            /* 📱 Mobile Shop Page Header (Simplified: Back Button & Search ONLY) */
            <div className="md:hidden flex items-center justify-between gap-2.5 py-1">
              {/* Back Arrow Button */}
              <button 
                type="button"
                onClick={() => setPage('home')} 
                className="w-9 h-9 flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm shrink-0 transition cursor-pointer"
                title={tr3('الرئيسية', 'Ana Sayfa', 'Home')}
              >
                <i className={`fas ${lang === 'ar' ? 'fa-arrow-right' : 'fa-arrow-left'}`}></i>
              </button>

              {/* Search Bar */}
              <div className="flex-1 relative min-w-0">
                <div className="w-full flex items-center bg-slate-100 focus-within:bg-white focus-within:ring-2 focus-within:ring-orange-500/30 border border-slate-200 rounded-full py-1.5 px-3 transition shadow-2xs">
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenAISearch) onOpenAISearch(localQuery);
                    }}
                    className="p-1 hover:text-orange-500 text-slate-400 text-xs shrink-0 transition cursor-pointer flex items-center gap-1"
                    title={tr3('البحث بالصورة', 'Görsel Arama', 'Image Search')}
                  >
                    <i className="fas fa-camera"></i>
                  </button>
                  <input 
                    type="text"
                    placeholder={tr3("البحث عن منتج، أو فئة...", "Ürün veya kategori ara...", "Search products or categories...")}
                    className="w-full bg-transparent outline-none text-[11px] font-medium px-2 text-slate-800 placeholder-slate-400"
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
                    onClick={() => {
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
            </div>
          ) : (currentPage === 'profile' || currentPage === 'profile-page') ? (
            /* 📱 Mobile Profile Page Header (Flush Native Model matching Cart Page) */
            <div className="md:hidden flex items-center justify-between gap-2 py-1 px-1 text-slate-800">
              {/* Left: Back Arrow */}
              <button 
                type="button"
                onClick={() => setPage('home')} 
                className="w-9 h-9 flex items-center justify-center rounded-full text-slate-800 text-base shrink-0 transition cursor-pointer hover:bg-slate-100"
                title={tr3('الرئيسية', 'Ana Sayfa', 'Home')}
              >
                <i className={`fas ${lang === 'ar' ? 'fa-arrow-right' : 'fa-arrow-left'}`}></i>
              </button>

              {/* Center: Title */}
              <div className="flex-1 text-center font-black text-slate-800 text-sm sm:text-base tracking-tight truncate">
                {currentUser ? tr3(`حسابي (${currentUser.name})`, `Hesabım (${currentUser.name})`, `My Account (${currentUser.name})`) : tr3('تسجيل الدخول / حسابي', 'Giriş / Hesabım', 'Log In / My Account')}
              </div>

              {/* Right: Quick Action Icons (Notifications Bell, Support Envelope & Settings Gear) */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button 
                  type="button"
                  onClick={() => {
                    localStorage.setItem('alaa_active_dashboard_tab', 'notifications');
                    window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'notifications' }));
                    setPage('profile');
                  }}
                  className="relative w-8 h-8 flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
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
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                  title={tr3('الدعم', 'Destek', 'Support')}
                >
                  <i className="far fa-envelope text-xs"></i>
                </button>

                <button 
                  type="button"
                  onClick={() => {
                    localStorage.setItem('alaa_active_dashboard_tab', 'profile');
                    window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'account-settings' }));
                    setPage('profile');
                  }}
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-orange-50 hover:bg-orange-100 text-orange-600 border border-orange-200 transition cursor-pointer"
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
              <div className="flex-1 text-center font-black text-slate-800 text-sm tracking-tight truncate">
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
              <div className="flex-1 text-center font-black text-slate-800 text-sm sm:text-base tracking-tight truncate">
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
                  <span className="absolute -top-1 -right-1 bg-orange-500 text-white font-black font-mono text-[9px] w-4 h-4 rounded-full flex items-center justify-center border-2 border-white">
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
                    <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-red-500 text-white font-black text-[9px] rounded-full flex items-center justify-center border-2 border-white">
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
                    <span className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-orange-500 rounded-full border-2 border-white animate-pulse"></span>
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
                    <i className="fas fa-sparkles text-[9px] text-amber-500"></i>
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
                      setPage('shop');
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
          <div className="flex items-center gap-2 cursor-pointer group shrink-0" onClick={() => { setPage('home'); setSelectedCategory(null); setLocalQuery(''); setSearchQuery(''); }}>
            <span className={`font-black tracking-tight text-slate-900 group-hover:text-orange-500 transition-all duration-300 uppercase ${scrolled ? 'text-lg md:text-xl' : 'text-xl md:text-2xl'}`}>
              {t('common.appShortName', lang, 'Alaa Reklam')}
            </span>
            <span className="bg-orange-500 text-white text-[9px] font-black uppercase px-2 py-0.5 rounded-md shadow-sm transform -rotate-2 group-hover:rotate-0 transition">
              PRO
            </span>
          </div>

          {/* Central Search Bar (Orange touch + AI Smart Search) */}
          <div className="hidden md:flex flex-1 max-w-2xl relative">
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
                  setPage('shop');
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
                className="flex items-center gap-1.5 text-xs font-semibold hover:text-orange-600 transition group relative"
                id="header-notification-button"
              >
                <div className="w-8.5 h-8.5 rounded-full bg-slate-50 text-slate-600 flex items-center justify-center group-hover:bg-orange-500 group-hover:text-white transition relative">
                  <i className={`fas fa-bell text-sm ${unreadPromoCount > 0 ? 'animate-bounce text-orange-500' : ''}`}></i>
                  {unreadPromoCount > 0 && (
                    <span 
                      key={unreadPromoCount}
                      className="absolute -top-1.5 -right-1.5 bg-red-500 text-white text-[9px] font-black w-5 h-5 rounded-full flex items-center justify-center border-2 border-white animate-badge-pop"
                    >
                      {unreadPromoCount}
                    </span>
                  )}
                </div>
                <span className="hidden lg:inline">{tr3('الإشعارات', 'Bildirimler', 'Notifications')}</span>
              </button>

              {showNotificationsDropdown && (
                <div 
                  className="absolute top-full mt-2 right-0 rtl:right-auto rtl:left-0 sm:rtl:left-0 w-[calc(100vw-1.5rem)] sm:w-80 max-w-sm bg-white border border-slate-200 shadow-2xl z-[9999] p-4 text-start rounded-2xl max-h-96 flex flex-col animate-in fade-in slide-in-from-top-2 duration-200"
                >
                    <div className="flex justify-between items-center border-b border-slate-100 pb-2 mb-2">
                      <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                        <i className="fas fa-bell text-orange-500"></i>
                        <span>{tr3('آخر العروض والخصومات', 'Teklifler ve Duyurular', 'Offers & Announcements')}</span>
                      </h4>
                      {unreadPromoCount > 0 && (
                        <span className="bg-orange-100 text-orange-800 text-[9px] font-bold px-2 py-0.5 rounded-full">
                          {unreadPromoCount} {tr3('جديد', 'Yeni', 'New')}
                        </span>
                      )}
                    </div>
                    
                    <div className="flex-grow overflow-y-auto space-y-3 pr-1 divide-y divide-slate-100">
                      {activePromos.length === 0 ? (
                        <div className="text-center py-6 text-slate-400 text-xs">
                          <i className="far fa-bell-slash text-lg mb-1 block opacity-60"></i>
                          <span>{tr3('لا توجد إشعارات حالياً.', 'Henüz bir bildirim yok.', 'No notifications at this time.')}</span>
                        </div>
                      ) : (
                        activePromos.map((promo) => {
                          const isDismissed = dismissedNotifications.includes(promo.id);
                          return (
                            <div 
                              key={promo.id} 
                              onClick={() => {
                                setSelectedNotificationModal(promo);
                                setShowNotificationsDropdown(false);
                              }}
                              className={`p-2.5 rounded-xl border transition-all cursor-pointer flex flex-col gap-1.5 hover:border-orange-300 hover:shadow-xs active:scale-[0.99] ${
                                isDismissed 
                                  ? 'opacity-60 bg-slate-50 border-slate-100' 
                                  : 'bg-gradient-to-r from-orange-50/60 to-amber-50/40 border-orange-100'
                              }`}
                            >
                              <div className="flex justify-between items-start gap-2">
                                <span className="text-xs font-black text-slate-800 leading-tight hover:text-orange-600 transition flex items-center gap-1.5">
                                  <i className="fas fa-gift text-orange-500 text-xs shrink-0"></i>
                                  <span>{isAr ? promo.titleAr : isEn ? (promo.titleEn || promo.titleTr || promo.titleAr) : promo.titleTr}</span>
                                </span>
                                {!isDismissed && (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const updated = [...dismissedNotifications, promo.id];
                                      setDismissedNotifications(updated);
                                      localStorage.setItem('alaa_dismissed_notifications', JSON.stringify(updated));
                                    }}
                                    className="text-[10px] text-slate-400 hover:text-slate-600 transition shrink-0 p-1"
                                    title={tr3('تجاهل', 'Kapat', 'Dismiss')}
                                  >
                                    <i className="fas fa-times"></i>
                                  </button>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-600 font-medium line-clamp-2 leading-relaxed">
                                {isAr ? promo.bodyAr : isEn ? (promo.bodyEn || promo.bodyTr || promo.bodyAr) : promo.bodyTr}
                              </p>
                              <div className="flex items-center justify-between text-[10px] text-orange-600 font-bold pt-1 border-t border-orange-100/60">
                                <span className="flex items-center gap-1 hover:underline">
                                  <span>{tr3('عرض التفاصيل والخصم', 'Detayları Göster', 'View Details & Discount')}</span>
                                  <i className="fas fa-arrow-left rtl:rotate-0 rotate-180 text-[8px]"></i>
                                </span>
                                {(promo.couponCode || promo.discountCode) && (
                                  <span className="bg-orange-500 text-white font-black px-1.5 py-0.5 rounded-full text-[9px]">
                                    {promo.discountPercent ? `${promo.discountPercent}%` : ''} {tr3('كوبون', 'Kupon', 'Coupon')}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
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
                      className="absolute top-4 left-4 rtl:left-auto rtl:right-4 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition cursor-pointer text-xs"
                    >
                      <i className="fas fa-times"></i>
                    </button>

                    <div className="flex items-center gap-3 mb-4 pt-2">
                      <div className="w-12 h-12 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center text-xl shrink-0 shadow-inner">
                        <i className="fas fa-bell animate-bounce"></i>
                      </div>
                      <div className="pr-6 rtl:pr-0 rtl:pl-6 min-w-0">
                        <span className="inline-block bg-orange-100 text-orange-800 text-[10px] font-black px-2.5 py-0.5 rounded-full mb-1">
                          {tr3('تفاصيل الإشعار والعرض 📣', 'Bildirim Detayı 📣', 'Notification Details 📣')}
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
                                showToast(tr3('تم نسخ كود الخصم بنجاح! 🎉', 'Kupon kopyalandı! 🎉', 'Coupon code copied! 🎉'), 'success');
                              }}
                              className="bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-xs px-3.5 py-2 rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow-xs active:scale-95"
                            >
                              <i className="fas fa-copy"></i>
                              <span>{tr3('نسخ', 'Kopyala', 'Copy')}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-3 pt-2 border-t border-slate-100">
                      <button
                        onClick={() => {
                          setSelectedNotificationModal(null);
                          setPage('shop');
                        }}
                        className="flex-1 bg-orange-500 hover:bg-orange-600 text-white text-xs font-black py-3 rounded-2xl transition cursor-pointer text-center shadow-md shadow-orange-500/20 active:scale-95 flex items-center justify-center gap-2"
                      >
                        <i className="fas fa-shopping-bag"></i>
                        <span>{tr3('تصفح واستخدم الخصم الآن 🛍️', 'Alışverişe Başla 🛍️', 'Shop & Use Discount 🛍️')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
 
            {/* Favorites */}
            <button 
              id="header-favorites-button"
              aria-label={tr3('عرض المنتجات المفضلة', 'Favori ürünleri görüntüle', 'View Favorite Products')}
              onClick={() => {
                if (!currentUser) {
                  showToast(tr3('يرجى تسجيل الدخول أولاً لعرض المفضلة 🔒', 'Favorilerinizi görmek için lütfen önce giriş yapın 🔒', 'Please log in first to view favorites 🔒'), 'info');
                  setPage('profile');
                  return;
                }
                openFav();
              }} 
              className="flex items-center gap-1.5 text-xs font-semibold hover:text-red-500 transition group relative cursor-pointer"
            >
              <div className="w-8.5 h-8.5 rounded-full bg-slate-50 text-slate-600 flex items-center justify-center group-hover:bg-red-50 group-hover:text-red-500 transition relative">
                <i className={`fas fa-heart text-sm ${favCount > 0 ? 'text-red-500 animate-pulse' : ''}`}></i>
                {favCount > 0 && (
                  <span 
                    key={favCount}
                    className="absolute -top-1.5 -right-1.5 bg-red-500 text-white text-[9px] font-black w-5 h-5 rounded-full flex items-center justify-center border-2 border-white animate-badge-pop"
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
              onClick={() => {
                if (!currentUser) {
                  showToast(tr3('يرجى تسجيل الدخول أولاً لعرض السلة 🔒', 'Sepeti görmek için lütfen önce giriş yapın 🔒', 'Please log in first to view your cart 🔒'), 'info');
                  setPage('profile');
                  return;
                }
                openCart();
              }} 
              className="flex items-center gap-1.5 text-xs font-semibold hover:text-orange-600 transition group relative animate-fade-in cursor-pointer"
            >
              <div className="w-8.5 h-8.5 rounded-full bg-orange-50 text-orange-600 flex items-center justify-center group-hover:bg-orange-500 group-hover:text-white transition relative">
                <i className="fas fa-shopping-basket text-sm"></i>
                {cartCount > 0 && (
                  <span 
                    key={cartCount} 
                    className="absolute -top-1.5 -right-1.5 bg-red-500 text-white text-[9px] font-black w-5 h-5 rounded-full flex items-center justify-center border-2 border-white animate-badge-pop"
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
                onClick={() => setPage('admin')}
                className="flex items-center gap-1.5 text-xs font-black bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white rounded-full py-2 px-3.5 md:px-4 shadow-sm hover:shadow transition-all duration-200 scale-100 hover:scale-[1.03] cursor-pointer"
                id="header-admin-pill"
                title={t('nav.adminPanel', lang, 'Yönetim Paneline Git')}
              >
                <i className="fas fa-chart-line text-[11px] text-amber-300"></i>
                <span className="text-[11px] font-black">{t('nav.adminPanelShort', lang, 'Yönetim Paneli')}</span>
              </button>
            )}


            {currentUser ? (
              <button 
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
                    <span className="absolute -top-1 -right-1 w-2 h-2 bg-red-500 border border-white rounded-full animate-pulse"></span>
                  ) : unreadPromoCount > 0 ? (
                    <span className="absolute -top-1 -right-1 w-2 h-2 bg-orange-500 border border-white rounded-full animate-pulse"></span>
                  ) : null}
                </div>
                <span>{currentUser.name}</span>
              </button>
            ) : (
              <button 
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
              <div className="flex items-center bg-slate-100 border border-slate-200 p-0.5 rounded-lg text-[10px] select-none shrink-0 font-extrabold">
                <button
                  type="button"
                  onClick={() => {
                    setLang('ar');
                    applyPageTranslation('ar');
                  }}
                  className={`px-1.5 py-0.5 rounded transition duration-150 cursor-pointer active:scale-95 ${
                    lang === 'ar'
                      ? 'bg-blue-600 text-white shadow-2xs font-black'
                      : 'text-slate-600 hover:bg-slate-200/50'
                  }`}
                >
                  AR
                </button>
                <span className="text-[8px] text-slate-300 select-none">|</span>
                <button
                  type="button"
                  onClick={() => {
                    setLang('en');
                    applyPageTranslation('en');
                  }}
                  className={`px-1.5 py-0.5 rounded transition duration-150 cursor-pointer active:scale-95 ${
                    lang === 'en'
                      ? 'bg-blue-600 text-white shadow-2xs font-black'
                      : 'text-slate-600 hover:bg-slate-200/50'
                  }`}
                >
                  EN
                </button>
                <span className="text-[8px] text-slate-300 select-none">|</span>
                <button
                  type="button"
                  onClick={() => {
                    setLang('tr');
                    applyPageTranslation('tr');
                  }}
                  className={`px-1.5 py-0.5 rounded transition duration-150 cursor-pointer active:scale-95 ${
                    lang === 'tr'
                      ? 'bg-blue-600 text-white shadow-2xs font-black'
                      : 'text-slate-600 hover:bg-slate-200/50'
                  }`}
                >
                  TR
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  const nextCurr = currency === 'TRY' ? 'USD' : currency === 'USD' ? 'EUR' : 'TRY';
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
              className="md:hidden text-slate-800 text-lg w-10 h-10 flex items-center justify-center rounded-lg active:bg-slate-100"
              id="mobile-menu-toggle-btn"
            >
              <i className={`fas ${mobileMenuOpen ? 'fa-times' : 'fa-bars'}`}></i>
            </button>
          </div>
        </div>
        </div>
      </div>

      {/* 3. Sub-Header Category Navigation Row */}
      <div 
        className="bg-white border-b border-slate-200 shadow-sm relative z-40 hidden md:block"
        onMouseLeave={() => {
          setShowMegaMenu(false);
        }}
      >
        <div className="container mx-auto max-w-7xl flex items-center justify-start md:justify-center gap-2 lg:gap-3.5 py-2.5 px-4 whitespace-nowrap overflow-x-auto no-scrollbar scroll-smooth">
          {/* Mega Menu Toggle Button */}
          <button 
            onMouseEnter={() => {
              setShowMegaMenu(true);
              onPrefetchPage?.('shop');
            }}
            onClick={() => {
              setPage('shop');
              setSelectedCategory(null);
              setShowMegaMenu(false);
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all duration-300 flex items-center gap-1.5 bg-slate-50 text-slate-700 border border-slate-200/80 shadow-xs hover:bg-orange-50 hover:text-orange-600 hover:border-orange-200 cursor-pointer ${
              showMegaMenu ? 'bg-orange-500 text-white border-orange-500' : ''
            }`}
          >
            <i className="fas fa-th-large text-xs"></i>
            <span>{tr3('جميع الأقسام ⊞', 'Tüm Kategoriler ⊞', 'All Categories ⊞')}</span>
          </button>

          {/* Mapped Core Popular Categories directly on horizontal row */}
          {[2, 3, 9, 14, 17, 18].map(catId => {
            const cat = CATEGORIES.find(c => c.id === catId);
            if (!cat) return null;
            const isActive = currentPage === 'shop' && selectedCategory === cat.id;
            return (
              <button 
                key={cat.id}
                onClick={() => {
                  setPage('shop');
                  setSelectedCategory(cat.id);
                  setShowMegaMenu(false);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all duration-300 flex items-center gap-1.5 border relative cursor-pointer ${
                  isActive 
                    ? 'bg-blue-600 border-blue-600 text-white shadow-sm' 
                    : 'bg-white border-slate-150 hover:border-slate-300 text-slate-700 hover:text-orange-600 hover:bg-orange-50/50'
                }`}
              >
                <i className={`fas ${cat.icon} opacity-80 ${isActive ? 'text-white' : 'text-blue-500'}`}></i>
                <span>{getCategoryName(cat, lang)}</span>
              </button>
            );
          })}
        </div>

        {/* Floating Mega-Menu Panel Dropdown (All Categories & Products) */}
        {showMegaMenu && (
          <div 
            onMouseEnter={() => setShowMegaMenu(true)}
            onMouseLeave={() => setShowMegaMenu(false)}
            className="absolute top-full left-0 right-0 bg-white border-t border-slate-200 shadow-2xl rounded-b-[24px] p-6 lg:p-8 z-55 animate-fade-in max-w-7xl mx-auto max-h-[75vh] overflow-y-auto"
          >
            {/* Header & Quick Search Bar */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b border-slate-100 pb-5 mb-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center text-lg font-black shrink-0 border border-orange-100">
                  <i className="fas fa-th-large"></i>
                </div>
                <div>
                  <h3 className="font-black text-sm sm:text-base text-slate-800 tracking-tight flex items-center gap-2">
                    <span>{tr3('جميع الفئات والمنتجات الشاملة', 'Tüm Kategoriler ve Ürün Kataloğu', 'All Categories & Catalog')}</span>
                  </h3>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    {tr3('اختر أي قسم أو منتج للانتقال المباشر وتخصيص طلبك', 'Hızlı erişim için bir kategori veya ürün seçin.', 'Select any category or product for direct customization.')}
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
                  placeholder={tr3('بحث سريع داخل الفئات والمنتجات...', 'Kategorilerde hızlı ara...', 'Quick search in categories & products...')}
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

            {/* Multi-Column Grid showing ALL Categories & Products */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 text-start">
              {CATEGORIES.map(cat => {
                const catProducts = PRODUCTS_DB?.filter(p => p.catId === cat.id) || [];
                
                // Search Filter inside Mega Menu
                if (megaMenuSearchQuery.trim()) {
                  const q = megaMenuSearchQuery.trim().toLowerCase();
                  const catMatch = getCategoryName(cat, lang).toLowerCase().includes(q);
                  const prodMatch = catProducts.some(p => getProductName(p, lang).toLowerCase().includes(q));
                  if (!catMatch && !prodMatch) return null;
                }

                const filteredProds = megaMenuSearchQuery.trim()
                  ? catProducts.filter(p => {
                      const q = megaMenuSearchQuery.trim().toLowerCase();
                      const catMatch = getCategoryName(cat, lang).toLowerCase().includes(q);
                      if (catMatch) return true;
                      return getProductName(p, lang).toLowerCase().includes(q);
                    })
                  : catProducts;

                return (
                  <div key={cat.id} className="bg-slate-50/70 hover:bg-slate-50 border border-slate-200/70 hover:border-orange-200 rounded-2xl p-4 transition duration-200 flex flex-col justify-between group/catcard">
                    <div>
                      {/* Category Header */}
                      <button
                        onClick={() => {
                          setPage('shop');
                          setSelectedCategory(cat.id);
                          setShowMegaMenu(false);
                        }}
                        className="w-full text-start flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-slate-200/80 group-hover/catcard:border-orange-200 transition cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-white text-orange-500 border border-slate-200/80 group-hover/catcard:border-orange-300 group-hover/catcard:bg-orange-500 group-hover/catcard:text-white transition flex items-center justify-center shrink-0 shadow-2xs">
                            <i className={`fas ${cat.icon} text-xs`}></i>
                          </div>
                          <span className="font-black text-xs text-slate-800 group-hover/catcard:text-orange-600 transition leading-tight">
                            {getCategoryName(cat, lang)}
                          </span>
                        </div>
                        <i className="fas fa-arrow-left rtl:block ltr:hidden text-[10px] text-slate-300 group-hover/catcard:text-orange-500 group-hover/catcard:-translate-x-1 transition"></i>
                        <i className="fas fa-arrow-right ltr:block rtl:hidden text-[10px] text-slate-300 group-hover/catcard:text-orange-500 group-hover/catcard:translate-x-1 transition"></i>
                      </button>

                      {/* Products List under this Category */}
                      {filteredProds.length > 0 ? (
                        <div className="space-y-1 max-h-52 overflow-y-auto pr-1 no-scrollbar">
                          {filteredProds.map(prod => (
                            <button
                              key={prod.id}
                              onClick={() => {
                                const pName = getProductName(prod, lang);
                                setLocalQuery(pName);
                                setSearchQuery(pName);
                                setPage('shop');
                                setSelectedCategory(prod.catId);
                                setShowMegaMenu(false);
                              }}
                              className="w-full text-start py-1 px-2 rounded-lg text-[11px] text-slate-600 hover:text-orange-600 hover:bg-white transition flex items-center gap-1.5 group/pitem font-medium cursor-pointer"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-300 group-hover/pitem:bg-orange-500 transition shrink-0"></span>
                              <span className="truncate">{getProductName(prod, lang)}</span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[10px] text-slate-400 italic py-1 px-2">
                          {t('no_stock_note', lang, 'On-demand custom production')}
                        </p>
                      )}
                    </div>

                    {/* View All Button in Category Card */}
                    <button
                      onClick={() => {
                        setPage('shop');
                        setSelectedCategory(cat.id);
                        setShowMegaMenu(false);
                      }}
                      className="mt-3 pt-2 border-t border-slate-200/60 w-full text-start text-[10px] font-extrabold text-orange-600 hover:text-orange-700 flex items-center gap-1 cursor-pointer"
                    >
                      <span>{tr3('عرض هذا القسم بالكامل ➔', 'Bu Kategoriyi Gör ➔', 'View Entire Category ➔')}</span>
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Bottom Bar inside Mega Menu */}
            <div className="mt-8 pt-5 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-50 rounded-2xl p-4">
              <div className="flex items-center gap-3">
                <span className="bg-orange-500 text-white text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full shrink-0">
                  {tr3('كتالوج المطبوعات الشامل', 'Tüm Matbaa Kataloğu', 'Comprehensive Catalog')}
                </span>
                <p className="text-xs text-slate-600 font-bold">
                  {tr3('يمكنك تصفح وطلب جميع أنواع اللوحات، المطبوعات، والهدايا مع حاسبة الأسعار الفورية', 'Seçilen adet ve özelliklere göre tüm fiyatlar anlık hesaplanır.', 'Browse and order all signage, prints, and gifts with instant price calculation.')}
                </p>
              </div>
              <button 
                onClick={() => { setPage('shop'); setSelectedCategory(null); setShowMegaMenu(false); }}
                className="bg-orange-600 hover:bg-orange-700 text-white text-xs font-black px-5 py-2.5 rounded-xl transition shadow-xs cursor-pointer shrink-0"
              >
                {tr3('عرض جميع المنتجات في المتجر ➔', 'Tümünü Mağazada Gör ➔', 'View All Products in Shop ➔')}
              </button>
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
                setPage('shop');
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
              className="w-full text-start py-3 px-4 rounded-2xl transition flex items-center justify-between font-black text-white bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 shadow-md my-2 cursor-pointer active:scale-95 min-h-[48px]"
            >
              <div className="flex items-center gap-2.5">
                <i className="fas fa-chart-line text-amber-300 text-base"></i>
                <span className="text-xs font-black">{tr3('لوحة التحكم والإدارة (Admin) 👑', 'Yönetim Paneli (Admin) 👑', 'Admin Control Panel 👑')}</span>
              </div>
              <i className="fas fa-chevron-left text-xs rtl:rotate-0 ltr:rotate-180 text-amber-200"></i>
            </button>
          )}

          <div className="grid grid-cols-3 gap-1.5 pb-2 border-b border-slate-100">
            <button 
              onClick={() => { setPage('home'); setSelectedCategory(null); setMobileMenuOpen(false); }} 
              className={`w-full text-center py-2.5 rounded-xl font-black text-[11px] transition border active:scale-95 min-h-[44px] flex flex-col items-center justify-center gap-1 ${
                currentPage === 'home' ? 'bg-orange-500 text-white border-orange-500' : 'bg-slate-50 text-slate-800 border-slate-200/80 hover:bg-orange-50'
              }`}
            >
              <i className="fas fa-home text-xs"></i>
              <span>{tr3('الرئيسية', 'Anasayfa', 'Home')}</span>
            </button>
            <button 
              onClick={() => { setPage('portfolio'); setSelectedCategory(null); setMobileMenuOpen(false); }} 
              className={`w-full text-center py-2.5 rounded-xl font-black text-[11px] transition border active:scale-95 min-h-[44px] flex flex-col items-center justify-center gap-1 ${
                currentPage === 'portfolio' ? 'bg-orange-500 text-white border-orange-500' : 'bg-slate-50 text-slate-800 border-slate-200/80 hover:bg-orange-50'
              }`}
            >
              <i className={`fas fa-palette text-xs ${currentPage === 'portfolio' ? 'text-white' : 'text-orange-500'}`}></i>
              <span>{tr3('معرض أعمالنا', 'Portfolyo', 'Portfolio')}</span>
            </button>
            <button 
              onClick={() => { setPage('shop'); setSelectedCategory(null); setMobileMenuOpen(false); }} 
              className={`w-full text-center py-2.5 rounded-xl font-black text-[11px] transition border active:scale-95 min-h-[44px] flex flex-col items-center justify-center gap-1 ${
                currentPage === 'shop' ? 'bg-orange-500 text-white border-orange-500' : 'bg-slate-50 text-slate-800 border-slate-200/80 hover:bg-orange-50'
              }`}
            >
              <i className={`fas fa-store text-xs ${currentPage === 'shop' ? 'text-white' : 'text-blue-500'}`}></i>
              <span>{tr3('المتجر', 'Mağaza', 'Shop')}</span>
            </button>
          </div>
          
          {/* Custom Accordion for Categories on Mobile */}
          <div className="border-b border-slate-100 py-1.5">
            <button 
              onClick={() => setMobileCatsOpen(!mobileCatsOpen)}
              className="w-full flex justify-between items-center py-3 px-3 hover:bg-slate-50 text-xs font-black text-slate-800 transition rounded-xl min-h-[44px] active:scale-98"
            >
              <span className="flex items-center gap-2.5">
                <i className="fas fa-boxes text-orange-500 text-sm"></i>
                <span>{tr3('جميع تصنيفات المطبوعات واللوحات ⊞', 'Tüm Ürün Sektörleri & Kategoriler ⊞', 'All Signage & Print Categories ⊞')}</span>
              </span>
              <i className={`fas fa-chevron-${mobileCatsOpen ? 'up' : 'down'} text-slate-400 text-xs`}></i>
            </button>
            
            {mobileCatsOpen && (
              <div className="mt-2 pl-2 pr-1 space-y-1 bg-slate-50/80 p-2 rounded-2xl border border-slate-200/80 max-h-[300px] overflow-y-auto custom-scrollbar">
                {CATEGORIES.map(cat => (
                  <button 
                    key={cat.id} 
                    onClick={() => { 
                      setPage('shop'); 
                      setSelectedCategory(cat.id); 
                      setMobileMenuOpen(false); 
                    }}
                    className={`w-full text-start py-2.5 px-3 rounded-xl text-xs font-bold transition flex items-center gap-2.5 min-h-[42px] active:scale-98 ${
                      selectedCategory === cat.id 
                        ? 'bg-blue-600 text-white font-extrabold shadow-2xs' 
                        : 'text-slate-700 hover:bg-white hover:text-orange-600'
                    }`}
                  >
                     <i className={`fas ${cat.icon} text-xs w-4 text-center ${selectedCategory === cat.id ? 'text-white' : 'text-slate-400'}`}></i>
                     <span className="truncate">{getCategoryName(cat, lang)}</span>
                  </button>
                ))}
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
            className="w-full text-start py-3 px-3 rounded-xl transition flex items-center justify-between font-black text-indigo-700 bg-indigo-50/60 hover:bg-indigo-100/50 border border-indigo-100 min-h-[44px] active:scale-98 text-xs"
          >
            <div className="flex items-center gap-2.5">
              <i className="fas fa-user-tie text-emerald-600 text-sm"></i>
              <span>{tr3('الأستاذ علاء (مستشار المبيعات)', 'Alâ Satış Danışmanı', 'Alaa Sales Advisor')}</span>
            </div>
            <span className="bg-emerald-500 text-white text-[9px] font-bold px-2 py-0.5 rounded-full">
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
              <span className="w-2.5 h-2.5 bg-red-500 rounded-full animate-pulse border border-white shrink-0"></span>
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
            <span>{tr3('القياس الذكي بالكاميرا 📏', 'Kamerayla Akıllı Ölçüm 📏', 'Smart Camera Measure 📏')}</span>
          </button>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[10000] p-4 pointer-events-none w-full max-w-xs flex justify-center">
          <div className="bg-slate-900/95 backdrop-blur-md border border-slate-700/50 shadow-2xl rounded-2xl p-4 flex items-center gap-3 text-start pointer-events-auto ring-4 ring-slate-900/10 w-full animate-slide-up text-white text-xs font-black">
            {toast.type === 'success' ? (
              <i className="fas fa-check-circle text-emerald-400 text-sm animate-pulse shrink-0"></i>
            ) : toast.type === 'error' ? (
              <i className="fas fa-exclamation-circle text-rose-400 text-sm animate-pulse shrink-0"></i>
            ) : (
              <i className="fas fa-info-circle text-blue-400 text-sm animate-pulse shrink-0"></i>
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      )}
    </nav>
  );
};

export default React.memo(Navbar);
