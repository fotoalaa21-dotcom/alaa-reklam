
import React, { useState, useEffect } from 'react';
import { CATEGORIES, CONTACT_INFO, PRODUCTS_DB } from '../constants';
import { Lang, User, CartItem, Product, SupportMessage } from '../types';
import { signInWithGoogleAuth, listenToPromoNotifications, listenToSupportMessages, saveSupportMessage } from '../firebaseService';
import { motion, AnimatePresence } from 'motion/react';
import { 
  normalizeText, 
  findCategoryForSearch, 
  semanticSearchProducts, 
  AR_COLLOQUIAL_MAPS, 
  TR_COLLOQUIAL_MAPS 
} from '../searchUtils';

interface NavbarProps {
  lang: Lang;
  setLang: (l: Lang) => void;
  setPage: (p: string) => void;
  currentPage: string;
  cartCount: number;
  favCount: number;
  openCart: () => void;
  openFav: () => void;
  openCameraMeasurer: () => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  selectedCategory: number | null;
  setSelectedCategory: (catId: number | null) => void;
  currentUser: User | null;
  setCurrentUser: (u: User | null) => void;
  addToCart?: (item: CartItem) => void;
  onOpenProductModal?: (product: Product) => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  onOpenCompare?: () => void;
}

const Navbar: React.FC<NavbarProps> = ({ 
  lang, 
  setLang, 
  setPage, 
  currentPage,
  cartCount, 
  favCount, 
  openCart, 
  openFav, 
  openCameraMeasurer,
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
  onOpenCompare
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [showMegaMenu, setShowMegaMenu] = useState(false);
  const [hoveredCategory, setHoveredCategory] = useState<number | null>(null);
  const [mobileCatsOpen, setMobileCatsOpen] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [localQuery, setLocalQuery] = useState(searchQuery);
  const [compareCount, setCompareCount] = useState(0);
  const [showNotificationsDropdown, setShowNotificationsDropdown] = useState(false);
  const [showSupportDropdown, setShowSupportDropdown] = useState(false);
  const [newSupportMsg, setNewSupportMsg] = useState("");
  const [isSendingSupportMsg, setIsSendingSupportMsg] = useState(false);

  useEffect(() => {
    const updateCount = () => {
      try {
        const saved = localStorage.getItem('alaa_compared_products');
        const list = saved ? JSON.parse(saved) : [];
        setCompareCount(list.length);
      } catch {
        setCompareCount(0);
      }
    };
    updateCount();
    window.addEventListener('alaa-compare-updated', updateCount);
    return () => window.removeEventListener('alaa-compare-updated', updateCount);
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

  useEffect(() => {
    const unsubscribe = listenToPromoNotifications((promos) => {
      // Filter: only promos scheduled in the past or present are active for the customer view
      const active = promos.filter(p => new Date(p.scheduledTime) <= new Date());
      setActivePromos(active);
    });
    return () => unsubscribe();
  }, []);

  const unreadPromoCount = activePromos.filter(p => !dismissedNotifications.includes(p.id)).length;

  const handleNavbarLogin = async () => {
    try {
      const loggedUser = await signInWithGoogleAuth();
      setCurrentUser(loggedUser);
      sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(loggedUser));
      window.dispatchEvent(new Event('alaa-user-changed'));
      
      // Redirect to home page
      setPage('home');
    } catch (err: any) {
      console.error(err);
      if (err?.code !== 'auth/popup-closed-by-user') {
        showToast(lang === 'ar' ? 'فشل تسجيل الدخول بواسطة Google. يرجى المحاولة لاحقاً.' : 'Google ile giriş başarısız. Lütfen tekrar deneyin.', 'error');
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
          text: lang === 'ar' ? cat.nameAr : cat.nameTr,
          icon: cat.icon
        })),
        products: [],
        popular: lang === 'ar' 
          ? ["كروت شخصية", "لوحات مضيئة", "ملصقات وستيكرات", "أعلام مكاتب", "علب كرتون"]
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
              text: lang === 'ar' ? cat.nameAr : cat.nameTr,
              icon: cat.icon
            });
          }
        }
      }
    });

    // 2. Categories Direct Search Matching (if query directly matches category name)
    CATEGORIES.forEach(cat => {
      if (matchedCatIds.has(cat.id)) return;
      const name = lang === 'ar' ? cat.nameAr : cat.nameTr;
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
      const name = lang === 'ar' ? prod.nameAr : prod.nameTr;
      const cat = CATEGORIES.find(c => c.id === prod.catId);
      matchedProds.push({
        id: prod.id,
        text: name,
        category: cat ? (lang === 'ar' ? cat.nameAr : cat.nameTr) : '',
        catId: prod.catId
      });
    });

    // Add extra popular fallback recommendations if popular list is short
    if (matchedPopular.length < 3) {
      const fallbackSuggestions = lang === 'ar'
        ? ["كروت شخصية", "لوحات مضيئة", "ملصقات وستيكرات", "أعلام مكاتب", "علب كرتون"]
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
      categoryIds: [1, 23, 24, 26]
    }
  ];

  return (
    <nav className="font-sans antialiased w-full bg-white fixed top-0 left-0 right-0 z-50 border-b border-slate-100 shadow-sm">
      {/* 1. Pre-Header Utility Bar */}
      <div className="bg-slate-50 border-b border-slate-200/60 py-1.5 px-4 text-[11px] text-slate-500 font-medium hidden md:block transition-all duration-300">
          <div className="container mx-auto max-w-7xl flex justify-between items-center">
            <div className="flex items-center gap-5">
              <a href={`https://wa.me/${CONTACT_INFO.whatsapp}`} target="_blank" rel="noreferrer" className="hover:text-green-600 transition flex items-center gap-1">
                <i className="fab fa-whatsapp text-green-500 text-sm"></i>
                <span>{lang === 'ar' ? 'الدعم الفني والطلب المباشر' : 'Canlı Destek ve Sipariş'}</span>
              </a>
              <button onClick={() => { setPage('about'); setSelectedCategory(null); }} className="hover:text-slate-900 transition">
                {lang === 'ar' ? 'من نحن' : 'Hakkımızda'}
              </button>
              <button onClick={() => { setPage('contact'); setSelectedCategory(null); }} className="hover:text-slate-900 transition">
                {lang === 'ar' ? 'اتصل بنا' : 'İletişim'}
              </button>
              <button onClick={() => { setPage('profile'); setSelectedCategory(null); }} className="hover:text-amber-600 transition flex items-center gap-1 text-amber-600 font-bold">
                <i className="fas fa-boxes"></i>
                <span>{lang === 'ar' ? 'تتبع وإدارة الطلبات 📦' : 'Sipariş Takibi 📦'}</span>
              </button>
              <button onClick={() => { setPage('ai-chat'); setSelectedCategory(null); }} className="hover:text-blue-600 transition flex items-center gap-1 text-blue-600 font-bold">
                <i className="fas fa-headset animate-pulse"></i>
                <span>{lang === 'ar' ? 'مساعد الفواتير الذكي' : 'Yapay Zeka Fatura Asistanı'}</span>
              </button>
            </div>
            <div className="flex items-center gap-4">
              <button onClick={openCameraMeasurer} className="hover:text-orange-600 transition flex items-center gap-1 text-orange-600 font-bold">
                <i className="fas fa-camera-retro"></i>
                <span>{lang === 'ar' ? 'القياس بالكاميرا 📐' : 'Kamerayla Ölç 📐'}</span>
              </button>
              <span className="text-slate-200">|</span>
              {/* Language Toggle Link */}
              <button onClick={() => setLang(lang === 'ar' ? 'tr' : 'ar')} className="hover:text-blue-600 font-extrabold transition flex items-center gap-1 bg-white hover:bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                <i className="fas fa-globe text-slate-400"></i>
                <span>{lang === 'ar' ? 'العربية (AR)' : 'Türkçe (TR)'}</span>
                <span className="text-[9px] text-slate-400">→ {lang === 'ar' ? 'Türkçe' : 'العربية'}</span>
              </button>
            </div>
          </div>
        </div>

      {/* Sticky Header Container (Contains Main Header & Category Row) */}
      <div className="bg-white">
        {/* 2. Main Header Bar (Trendyol Style) */}
        <div className={`bg-white border-b border-slate-100 transition-all duration-300 px-4 ${scrolled ? 'py-1.5 shadow-md shadow-slate-100/30' : 'py-3.5'}`}>
        <div className="container mx-auto max-w-7xl flex justify-between items-center gap-4 md:gap-8">
          
          {/* Logo */}
          <div className="flex items-center gap-2 cursor-pointer group shrink-0" onClick={() => { setPage('home'); setSelectedCategory(null); setLocalQuery(''); setSearchQuery(''); }}>
            <span className={`font-black tracking-tight text-slate-900 group-hover:text-orange-500 transition-all duration-300 uppercase ${scrolled ? 'text-lg md:text-xl' : 'text-xl md:text-2xl'}`}>
              {lang === 'ar' ? 'علاء ريكلام' : 'Alaa Reklam'}
            </span>
            <span className="bg-orange-500 text-white text-[9px] font-black uppercase px-2 py-0.5 rounded-md shadow-sm transform -rotate-2 group-hover:rotate-0 transition">
              PRO
            </span>
          </div>

          {/* Central Search Bar (Trendyol design with Orange touch) */}
          <div className="hidden md:flex flex-1 max-w-2xl relative">
            <div className="w-full flex items-center bg-slate-100 hover:bg-slate-200/50 rounded-xl overflow-hidden border border-transparent focus-within:border-orange-500 transition-all duration-300">
              <input 
                type="text" 
                placeholder={lang === 'ar' ? 'ابحث عن منتج، قسم أو خدمة إعلانية...' : 'Ürün, kategori veya reklam ürünü ara...'}
                className="w-full bg-transparent outline-none border-none py-2.5 px-4 text-slate-800 text-xs md:text-sm placeholder-slate-400 font-medium"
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

            {/* Desktop Smart Search Assistant Dropdown */}
            {showSuggestions && (smartSuggestions.categories.length > 0 || smartSuggestions.products.length > 0 || smartSuggestions.popular.length > 0) && (
              <div className="absolute top-full left-0 right-0 mt-1.5 bg-white border border-slate-200/90 shadow-2xl rounded-2xl z-[999] overflow-hidden p-4 animate-fade-in flex flex-col gap-3.5 max-w-full">
                
                {/* 1. Categorized Search / Quick Sections */}
                {smartSuggestions.categories.length > 0 && (
                  <div>
                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1.5 px-1 flex items-center gap-1.5">
                      <i className="fas fa-th-large text-slate-400"></i>
                      <span>{lang === 'ar' ? 'الأقسام المقترحة' : 'Önerilen Kategoriler'}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {smartSuggestions.categories.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => {
                            setPage('shop');
                            setSelectedCategory(cat.id);
                            setLocalQuery('');
                            setSearchQuery('');
                            setShowSuggestions(false);
                          }}
                          className="bg-slate-50 hover:bg-orange-50 text-slate-700 hover:text-orange-600 border border-slate-100 hover:border-orange-200 rounded-lg px-2.5 py-1 text-[11px] font-bold transition flex items-center gap-1.5"
                        >
                          <i className={`fas ${cat.icon} text-[10px]`}></i>
                          <span>{cat.text}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 2. Product Matches */}
                {smartSuggestions.products.length > 0 && (
                  <div>
                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1 px-1 flex items-center gap-1.5">
                      <i className="fas fa-box text-slate-400"></i>
                      <span>{lang === 'ar' ? 'المنتجات المطابقة للبحث' : 'Eşleşen Ürünler'}</span>
                    </div>
                    <div className="grid grid-cols-1 gap-0.5">
                      {smartSuggestions.products.map((prod) => {
                        const actualProduct = PRODUCTS_DB.find(p => p.id === String(prod.id));
                        return (
                          <div
                            key={prod.id}
                            className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-50 transition group/prod"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setLocalQuery(prod.text);
                                setSearchQuery(prod.text);
                                setPage('shop');
                                setSelectedCategory(prod.catId);
                                setShowSuggestions(false);
                              }}
                              className="text-start text-xs font-black text-slate-700 hover:text-blue-600 transition flex items-center gap-2 flex-grow cursor-pointer"
                            >
                              <i className="fas fa-search text-slate-300 text-[10px] group-hover/prod:text-blue-500"></i>
                              <span>{prod.text}</span>
                              {prod.category && (
                                <span className="text-[9px] bg-slate-100 group-hover/prod:bg-blue-50 group-hover/prod:text-blue-600 text-slate-400 px-1.5 py-0.5 rounded font-bold ml-1.5">
                                  {prod.category}
                                </span>
                              )}
                            </button>
                            
                            {actualProduct && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if ((actualProduct.variants && actualProduct.variants.length > 0) || actualProduct.pricingMode === 'area') {
                                    if (onOpenProductModal) onOpenProductModal(actualProduct);
                                  } else {
                                    if (addToCart) {
                                      addToCart({
                                        id: actualProduct.id + "_" + Date.now(),
                                        productId: actualProduct.id,
                                        productName: lang === 'ar' ? actualProduct.nameAr : actualProduct.nameTr,
                                        price: actualProduct.price || 0,
                                        quantity: 1,
                                        image: actualProduct.image
                                      });
                                    }
                                  }
                                  setShowSuggestions(false);
                                }}
                                className="px-2 py-1 bg-blue-50 hover:bg-blue-600 text-blue-600 hover:text-white rounded-md text-[10px] font-bold transition flex items-center gap-1 cursor-pointer shrink-0"
                              >
                                <i className="fas fa-plus text-[9px]"></i>
                                <span>
                                  {((actualProduct.variants && actualProduct.variants.length > 0) || actualProduct.pricingMode === 'area') 
                                    ? (lang === 'ar' ? 'تحديد مواصفات' : 'Özellik Seç')
                                    : (lang === 'ar' ? 'إضافة' : 'Ekle')}
                                </span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 3. Popular / Smart Recommendations */}
                {smartSuggestions.popular.length > 0 && (
                  <div>
                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1 px-1 flex items-center gap-1.5">
                      <i className="fas fa-magic text-slate-400"></i>
                      <span>{lang === 'ar' ? 'اقتراحات وحلول بحث سريعة' : 'Önerilen Aramalar'}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {smartSuggestions.popular.map((sug, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setLocalQuery(sug);
                            setSearchQuery(sug);
                            setPage('shop');
                            const matchedCatId = findCategoryForSearch(sug, lang);
                            setSelectedCategory(matchedCatId);
                            setShowSuggestions(false);
                          }}
                          className="w-full text-start px-2 py-1.5 rounded-lg hover:bg-orange-50/50 text-[11px] font-bold text-slate-600 hover:text-orange-600 transition flex items-center gap-1.5"
                        >
                          <i className="fas fa-lightbulb text-orange-400/80 text-[10px]"></i>
                          <span>{sug}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 4. Default Empty Input Prompt / Helpers */}
                {!searchQuery && smartSuggestions.popular.length > 0 && (
                  <div>
                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1 px-1 flex items-center gap-1.5">
                      <i className="fas fa-fire text-orange-500 animate-pulse"></i>
                      <span>{lang === 'ar' ? 'الكلمات الأكثر بحثاً وطلباً' : 'Popüler Aramalar'}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {smartSuggestions.popular.map((sug, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setLocalQuery(sug);
                            setSearchQuery(sug);
                            setPage('shop');
                            const matchedCatId = findCategoryForSearch(sug, lang);
                            setSelectedCategory(matchedCatId);
                            setShowSuggestions(false);
                          }}
                          className="bg-slate-50 hover:bg-orange-50/70 border border-slate-100 hover:border-orange-200 text-slate-600 hover:text-orange-600 text-[11px] font-bold px-2.5 py-1 rounded-lg transition"
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                
              </div>
            )}
          </div>

          {/* User Actions */}
          <div className="flex items-center gap-3 md:gap-5 shrink-0 text-slate-700">
            {/* Favorites */}
            <button 
              onClick={openFav} 
              className="flex items-center gap-1.5 text-xs font-semibold hover:text-red-500 transition group relative"
            >
              <div className="w-8 h-8 rounded-full bg-slate-50 text-slate-600 flex items-center justify-center group-hover:bg-red-50 group-hover:text-red-500 transition">
                <i className={`fas fa-heart text-sm ${favCount > 0 ? 'text-red-500 animate-pulse' : ''}`}></i>
              </div>
              {favCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[9px] font-black w-4.5 h-4.5 rounded-full flex items-center justify-center border border-white">
                  {favCount}
                </span>
              )}
              <span className="hidden lg:inline">{lang === 'ar' ? 'المفضلة' : 'Favorilerim'}</span>
            </button>

            {/* Notifications Dropdown (Bell Icon) */}
            <div className="relative">
              <button 
                onClick={toggleNotifications} 
                className="flex items-center gap-1.5 text-xs font-semibold hover:text-orange-600 transition group relative"
                id="header-notification-button"
              >
                <div className="w-8.5 h-8.5 rounded-full bg-slate-50 text-slate-600 flex items-center justify-center group-hover:bg-orange-500 group-hover:text-white transition">
                  <i className={`fas fa-bell text-sm ${unreadPromoCount > 0 ? 'animate-bounce text-orange-500' : ''}`}></i>
                </div>
                {unreadPromoCount > 0 && (
                  <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[9px] font-black w-4.5 h-4.5 rounded-full flex items-center justify-center border border-white">
                    {unreadPromoCount}
                  </span>
                )}
                <span className="hidden lg:inline">{lang === 'ar' ? 'الإشعارات' : 'Bildirimler'}</span>
              </button>

              <AnimatePresence>
                {showNotificationsDropdown && (
                  <motion.div 
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                    className="absolute right-0 lg:left-0 mt-2 w-80 bg-white border border-slate-200/80 rounded-2xl shadow-xl z-50 p-4 text-start overflow-hidden max-h-96 flex flex-col"
                  >
                    <div className="flex justify-between items-center border-b border-slate-100 pb-2 mb-2">
                      <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                        <i className="fas fa-bell text-orange-500"></i>
                        <span>{lang === 'ar' ? 'آخر العروض والخصومات' : 'Teklifler ve Duyurular'}</span>
                      </h4>
                      {unreadPromoCount > 0 && (
                        <span className="bg-orange-100 text-orange-800 text-[9px] font-bold px-2 py-0.5 rounded-full">
                          {unreadPromoCount} {lang === 'ar' ? 'جديد' : 'Yeni'}
                        </span>
                      )}
                    </div>
                    
                    <div className="flex-grow overflow-y-auto space-y-3 pr-1 divide-y divide-slate-100">
                      {activePromos.length === 0 ? (
                        <div className="text-center py-6 text-slate-400 text-xs">
                          <i className="far fa-bell-slash text-lg mb-1 block opacity-60"></i>
                          <span>{lang === 'ar' ? 'لا توجد إشعارات حالياً.' : 'Henüz bir bildirim yok.'}</span>
                        </div>
                      ) : (
                        activePromos.map((promo) => {
                          const isDismissed = dismissedNotifications.includes(promo.id);
                          return (
                            <div 
                              key={promo.id} 
                              className={`pt-2.5 first:pt-0 pb-1 flex flex-col gap-1 transition-all ${isDismissed ? 'opacity-60' : 'bg-orange-50/20 p-2 rounded-lg border border-orange-100/10'}`}
                            >
                              <div className="flex justify-between items-start gap-2">
                                <span className="text-xs font-black text-slate-800 leading-tight">
                                  {lang === 'ar' ? promo.titleAr : promo.titleTr}
                                </span>
                                {!isDismissed && (
                                  <button
                                    onClick={() => {
                                      const updated = [...dismissedNotifications, promo.id];
                                      setDismissedNotifications(updated);
                                      localStorage.setItem('alaa_dismissed_notifications', JSON.stringify(updated));
                                    }}
                                    className="text-[10px] text-slate-400 hover:text-slate-600 transition shrink-0"
                                    title={lang === 'ar' ? 'تجاهل' : 'Kapat'}
                                  >
                                    <i className="fas fa-times"></i>
                                  </button>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 font-medium">
                                {lang === 'ar' ? promo.bodyAr : promo.bodyTr}
                              </p>
                              {promo.couponCode && (
                                <div className="flex items-center justify-between bg-white border border-dashed border-orange-300 rounded-lg p-1.5 mt-1">
                                  <span className="text-[10px] font-mono font-bold text-orange-600 uppercase select-all">
                                    {promo.couponCode}
                                  </span>
                                  <span className="text-[8px] bg-orange-100 text-orange-800 font-bold px-1 rounded">
                                    {promo.discountPercent}% {lang === 'ar' ? 'خصم' : 'İndirim'}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Live Support Dropdown (Headphones Icon) */}
            <div className="relative">
              <button 
                onClick={toggleSupport} 
                className="flex items-center gap-1.5 text-xs font-semibold hover:text-orange-600 transition group relative"
                id="header-support-button"
              >
                <div className="w-8.5 h-8.5 rounded-full bg-slate-50 text-slate-600 flex items-center justify-center group-hover:bg-orange-500 group-hover:text-white transition">
                  <i className={`fas fa-headset text-sm ${unreadSupportCount > 0 ? 'animate-pulse text-green-500' : ''}`}></i>
                </div>
                {unreadSupportCount > 0 && (
                  <span className="absolute -top-1 -right-1 bg-green-500 text-white text-[9px] font-black w-4.5 h-4.5 rounded-full flex items-center justify-center border border-white">
                    {unreadSupportCount}
                  </span>
                )}
                <span className="hidden lg:inline">{lang === 'ar' ? 'المحادثة الحية' : 'Canlı Destek'}</span>
              </button>

              <AnimatePresence>
                {showSupportDropdown && (
                  <motion.div 
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                    className="absolute right-0 lg:left-0 mt-2 w-80 bg-white border border-slate-200/80 rounded-2xl shadow-xl z-50 p-4 text-start overflow-hidden h-[400px] flex flex-col"
                  >
                    <div className="flex justify-between items-center border-b border-slate-100 pb-2 mb-2 shrink-0">
                      <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                        <i className="fas fa-headset text-green-500"></i>
                        <span>{lang === 'ar' ? 'محادثة الدعم الفني المباشر' : 'Müşteri Temsilcisi'}</span>
                      </h4>
                      <span className="w-2.5 h-2.5 bg-green-500 rounded-full animate-ping" title="Online"></span>
                    </div>

                    {!currentUser ? (
                      <div className="flex-grow flex flex-col items-center justify-center text-center p-4">
                        <i className="fas fa-user-lock text-3xl text-slate-300 mb-2"></i>
                        <p className="text-xs text-slate-500 font-bold mb-3">
                          {lang === 'ar' ? 'يرجى تسجيل الدخول لبدء محادثة حية مع الدعم الفني' : 'Destek ekibiyle görüşmek için lütfen giriş yapın.'}
                        </p>
                        <button 
                          onClick={handleNavbarLogin}
                          className="w-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-black py-2 rounded-xl transition"
                        >
                          {lang === 'ar' ? 'تسجيل الدخول الآن' : 'Giriş Yap'}
                        </button>
                      </div>
                    ) : (
                      <>
                        {/* Messages Flow Area */}
                        <div className="flex-grow overflow-y-auto space-y-2.5 pr-1 py-1.5 flex flex-col">
                          {supportMessages.length === 0 ? (
                            <div className="my-auto text-center p-4 text-slate-400 text-xs">
                              <i className="far fa-comments text-3xl mb-2 block opacity-40"></i>
                              <p className="font-bold text-slate-500 mb-1">
                                {lang === 'ar' ? 'أهلاً بك في الدعم المباشر!' : 'Canlı Desteğe Hoş Geldiniz!'}
                              </p>
                              <span>
                                {lang === 'ar' ? 'اكتب رسالتك وسيجيبك أحد موظفينا فوراً.' : 'Mesajınızı yazın, temsilcimiz en kısa sürede yanıtlasın.'}
                              </span>
                            </div>
                          ) : (
                            supportMessages.map((msg) => {
                              const isMe = msg.senderId === currentUser.id;
                              return (
                                <div 
                                  key={msg.id} 
                                  className={`flex flex-col max-w-[85%] ${isMe ? 'self-end items-end' : 'self-start items-start'}`}
                                >
                                  <div className={`px-3 py-2 rounded-2xl text-xs font-medium leading-relaxed shadow-xs ${
                                    isMe 
                                      ? 'bg-blue-600 text-white rounded-br-none' 
                                      : 'bg-slate-100 text-slate-800 rounded-bl-none'
                                  }`}>
                                    {msg.text}
                                  </div>
                                  <span className="text-[8px] text-slate-400 mt-0.5 font-mono">
                                    {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                  </span>
                                </div>
                              );
                            })
                          )}
                        </div>

                        {/* Input Message Area */}
                        <form onSubmit={handleSendSupportMsg} className="flex gap-1.5 pt-2 border-t border-slate-100 shrink-0">
                          <input
                            type="text"
                            required
                            placeholder={lang === 'ar' ? 'اكتب رسالتك هنا...' : 'Mesajınızı yazın...'}
                            value={newSupportMsg}
                            onChange={(e) => setNewSupportMsg(e.target.value)}
                            disabled={isSendingSupportMsg}
                            className="flex-grow bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2 text-xs outline-none focus:border-blue-500 font-medium"
                          />
                          <button
                            type="submit"
                            disabled={isSendingSupportMsg}
                            className="bg-blue-600 hover:bg-blue-700 text-white w-9 h-9 rounded-xl flex items-center justify-center transition shrink-0 disabled:opacity-50 cursor-pointer"
                          >
                            <i className="fas fa-paper-plane text-xs"></i>
                          </button>
                        </form>
                      </>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Cart / Basket */}
            <button 
              onClick={openCart} 
              className="flex items-center gap-1.5 text-xs font-semibold hover:text-orange-600 transition group relative animate-fade-in"
              id="header-cart-button"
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
              <span className="hidden lg:inline">{lang === 'ar' ? 'السلة' : 'Sepetim'}</span>
            </button>

            {/* Elegant Login / Account Pill Button (Screenshot Match) */}
            {currentUser?.email === 'fotoalaa21@gmail.com' && (
              <button 
                onClick={() => setPage('admin')}
                className="flex items-center gap-1.5 text-xs font-black bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-full py-2 px-4 shadow-sm hover:shadow transition-all duration-200 scale-100 hover:scale-[1.03]"
                id="header-admin-pill"
              >
                <i className="fas fa-chart-line text-[11px] text-amber-300"></i>
                <span>{lang === 'ar' ? 'لوحة المدير' : 'Yönetim Paneli'}</span>
              </button>
            )}

            <button 
              onClick={() => {
                if (currentUser) {
                  if (unreadSupportCount > 0) {
                    localStorage.setItem('alaa_active_dashboard_tab', 'support');
                  } else if (unreadPromoCount > 0) {
                    localStorage.setItem('alaa_active_dashboard_tab', 'notifications');
                  }
                  setPage('profile');
                } else {
                  handleNavbarLogin();
                }
              }}
              className="flex items-center gap-2 text-xs font-black transition-all duration-300 bg-white border border-slate-200/90 hover:border-orange-500 hover:text-orange-600 rounded-full py-2 px-4.5 text-slate-700 shadow-xs shrink-0 hover:shadow-md hover:scale-[1.02]"
              id="header-login-pill"
            >
              <div className="relative">
                <i className="far fa-user text-sm text-slate-500 hover:text-orange-500"></i>
                {(unreadSupportCount > 0 || unreadPromoCount > 0) && (
                  <span className="absolute -top-1 -right-1 w-2 h-2 bg-orange-500 border border-white rounded-full animate-pulse"></span>
                )}
              </div>
              <span>{currentUser ? currentUser.name : (lang === 'ar' ? 'تسجيل الدخول' : 'Giriş Yap')}</span>
              {currentUser && (unreadSupportCount > 0 || unreadPromoCount > 0) && (
                <span className="bg-orange-500 text-white text-[8px] font-black px-1.5 py-0.5 rounded-full leading-none">
                  {unreadSupportCount + unreadPromoCount}
                </span>
              )}
            </button>

            {/* Language switch on mobile only since desktop has it on Top utility bar */}
            <button onClick={() => setLang(lang === 'ar' ? 'tr' : 'ar')} className="md:hidden bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 rounded-lg text-xs font-black uppercase text-slate-700">
              {lang === 'ar' ? 'TR' : 'AR'}
            </button>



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

      {/* 3. Sub-Header Category Navigation Row (Trendyol Style) */}
      <div 
        className="bg-white border-b border-slate-200 shadow-sm relative z-40 hidden md:block"
        onMouseLeave={() => {
          setShowMegaMenu(false);
          setHoveredCategory(null);
        }}
      >
        <div className="container mx-auto max-w-7xl flex items-center justify-start md:justify-center gap-2 lg:gap-3.5 py-2.5 px-4 whitespace-nowrap overflow-x-auto no-scrollbar scroll-smooth">
          {/* Mega Menu Toggle Button - Trendyol Style */}
          <button 
            onMouseEnter={() => {
              setShowMegaMenu(true);
              setHoveredCategory(null);
            }}
            onClick={() => {
              setPage('shop');
              setSelectedCategory(null);
              setShowMegaMenu(false);
              setHoveredCategory(null);
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all duration-300 flex items-center gap-1.5 bg-orange-50 text-orange-600 border border-orange-200/50 shadow-sm hover:bg-orange-500 hover:text-white ${
              showMegaMenu ? 'bg-orange-500 text-white' : ''
            }`}
          >
            <i className="fas fa-th-large text-xs"></i>
            <span>{lang === 'ar' ? 'جميع الفئات ⊞' : 'Tüm Kategoriler ⊞'}</span>
          </button>

          {/* Mapped Core Popular Categories directly on horizontal row for quick easy access */}
          {[2, 3, 9, 14, 17, 18].map(catId => {
            const cat = CATEGORIES.find(c => c.id === catId);
            if (!cat) return null;
            const isActive = currentPage === 'shop' && selectedCategory === cat.id;
            const isHovered = hoveredCategory === cat.id;
            return (
              <button 
                key={cat.id}
                onMouseEnter={() => {
                  setHoveredCategory(cat.id);
                  setShowMegaMenu(false);
                }}
                onClick={() => {
                  setPage('shop');
                  setSelectedCategory(cat.id);
                  setHoveredCategory(null);
                  setShowMegaMenu(false);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all duration-300 flex items-center gap-1.5 border relative ${
                  isActive 
                    ? 'bg-blue-600 border-blue-600 text-white shadow-sm' 
                    : isHovered
                    ? 'bg-orange-50 border-orange-300 text-orange-600 shadow-sm scale-102'
                    : 'bg-white border-slate-150 hover:border-slate-300 text-slate-700 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <i className={`fas ${cat.icon} opacity-80 ${isActive ? 'text-white' : isHovered ? 'text-orange-500' : 'text-blue-500'}`}></i>
                <span>{lang === 'ar' ? cat.nameAr : cat.nameTr}</span>
                {/* Visual hover indicator dot */}
                {isHovered && (
                  <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 bg-orange-500 rounded-full animate-ping"></span>
                )}
              </button>
            );
          })}
        </div>

        {/* Floating Mega-Menu Panel Dropdown (Trendyol structure) */}
        {showMegaMenu && (
          <div 
            onMouseEnter={() => setShowMegaMenu(true)}
            onMouseLeave={() => setShowMegaMenu(false)}
            className="absolute top-full left-0 right-0 bg-white border-t border-slate-100 shadow-2xl rounded-b-[24px] py-10 px-8 z-55 animate-fade-in border-b border-slate-200/50 max-w-7xl mx-auto"
          >
            <div className="grid grid-cols-1 md:grid-cols-5 gap-8">
              {[
                { id: 2, nameAr: "اللوحات والأرمات", nameTr: "Tabela ve Kutu Harf", icon: "fa-sign-hanging", relatedCatIds: [2] },
                { id: 3, nameAr: "لواصق وفينيل", nameTr: "Cam Sticker ve Folyo", icon: "fa-sticky-note", relatedCatIds: [3] },
                { id: 9, nameAr: "بطاقات ومطبوعات", nameTr: "Kartvizit ve Matbaa", icon: "fa-id-card", relatedCatIds: [9, 11, 12, 13] },
                { id: 14, nameAr: "التغليف والعلب", nameTr: "Ambalaj ve Kutu", icon: "fa-box-open", relatedCatIds: [14] },
                { id: 17, nameAr: "الزي الموحد والهدايا", nameTr: "Tekstil ve Promosyon", icon: "fa-tshirt", relatedCatIds: [17, 18, 5, 21] }
              ].map((megaCat, idx) => {
                const relatedIds = megaCat.relatedCatIds || [megaCat.id];
                const matchingProducts = PRODUCTS_DB?.filter(p => relatedIds.includes(p.catId)).slice(0, 5) || [];
                
                return (
                  <div key={idx} className="space-y-4">
                    {/* Category Header */}
                    <div className="border-b border-slate-100 pb-3 mb-2">
                      <button
                        onClick={() => {
                          setPage('shop');
                          setSelectedCategory(megaCat.id);
                          setShowMegaMenu(false);
                        }}
                        className="font-black text-xs lg:text-sm text-slate-800 flex items-center gap-2 hover:text-orange-500 transition text-start w-full"
                      >
                        <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-orange-50 text-orange-500 shrink-0">
                          <i className={`fas ${megaCat.icon} text-xs`}></i>
                        </div>
                        <span className="tracking-tight leading-tight">{lang === 'ar' ? megaCat.nameAr : megaCat.nameTr}</span>
                      </button>
                    </div>
                    
                    {/* Product List */}
                    <div className="flex flex-col gap-1.5">
                      {matchingProducts.map(prod => (
                        <button
                          key={prod.id}
                          onClick={() => {
                            const pName = lang === 'ar' ? prod.nameAr : prod.nameTr;
                            setLocalQuery(pName);
                            setSearchQuery(pName);
                            setPage('shop');
                            setSelectedCategory(prod.catId);
                            setShowMegaMenu(false);
                          }}
                          className="w-full text-start py-1.5 px-2 rounded-lg text-[11px] transition duration-200 text-slate-500 hover:text-blue-600 hover:bg-slate-50 flex items-center gap-1.5 group/prod-btn"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-slate-200 group-hover/prod-btn:bg-blue-500 transition-colors shrink-0"></span>
                          <span className="truncate">{lang === 'ar' ? prod.nameAr : prod.nameTr}</span>
                        </button>
                      ))}
                      
                      {/* "View More" button for this category */}
                      <button
                        onClick={() => {
                          setPage('shop');
                          setSelectedCategory(megaCat.id);
                          setShowMegaMenu(false);
                        }}
                        className="w-full text-start py-1.5 px-2 rounded-lg text-[10px] font-bold text-orange-500 hover:text-orange-600 hover:underline flex items-center gap-1 group/more-btn mt-1"
                      >
                        <span>{lang === 'ar' ? 'عرض الكل ➔' : 'Tümünü Gör ➔'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Banner Section inside Mega Menu */}
            <div className="mt-8 pt-6 border-t border-slate-100 flex flex-col sm:flex-row justify-between items-center bg-slate-50/50 rounded-2xl p-4 gap-4">
              <div className="flex items-center gap-3">
                <span className="bg-orange-500 text-white text-[10px] font-black tracking-wider uppercase px-2 py-0.5 rounded-full shrink-0">
                  {lang === 'ar' ? 'خدمة متميزة ✨' : 'Üstün Hizmet ✨'}
                </span>
                <p className="text-slate-600 text-xs font-semibold">
                  {lang === 'ar' ? 'يمكنك دمج أكثر من قياس ونوع معاً بمساعدة مستشار الأسعار الفوري' : 'Alan ölçüm modülü ve yapay zeka asistanı ile en net siparişi anında iletin.'}
                </p>
              </div>
              <button 
                onClick={() => { setPage('shop'); setSelectedCategory(null); setShowMegaMenu(false); }}
                className="bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-extrabold px-4 py-2 rounded-xl transition duration-300"
              >
                {lang === 'ar' ? 'تصفح كل التشكيلة ➔' : 'Tüm Koleksiyonu İncele ➔'}
              </button>
            </div>
          </div>
        )}

        {/* Floating Category-specific Hover Dropdown Panel */}
        {hoveredCategory !== null && (
          <div 
            onMouseEnter={() => setHoveredCategory(hoveredCategory)}
            onMouseLeave={() => setHoveredCategory(null)}
            className="absolute top-full left-0 right-0 bg-white border-t border-slate-100 shadow-2xl rounded-b-[24px] py-8 px-8 z-55 animate-fade-in border-b border-slate-200/50 max-w-7xl mx-auto"
          >
            {(() => {
              const cat = CATEGORIES.find(c => c.id === hoveredCategory);
              if (!cat) return null;
              const matchingProducts = PRODUCTS_DB?.filter(p => p.catId === hoveredCategory) || [];
              
              return (
                <div className="space-y-6">
                  {/* Category Header */}
                  <div className="flex justify-between items-center border-b border-slate-100 pb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-blue-50 text-blue-600 shadow-sm border border-blue-100">
                        <i className={`fas ${cat.icon} text-sm`}></i>
                      </div>
                      <div>
                        <h3 className="font-black text-sm lg:text-base text-slate-800 tracking-tight">
                          {lang === 'ar' ? cat.nameAr : cat.nameTr}
                        </h3>
                        <p className="text-[10px] text-slate-400 font-medium">
                          {lang === 'ar' ? `تصفح منتجات ${cat.nameAr} المميزة والجاهزة للطلب` : `${cat.nameTr} kategorisindeki en çok tercih edilen ürünler`}
                        </p>
                      </div>
                    </div>
                    
                    <button
                      onClick={() => {
                        setPage('shop');
                        setSelectedCategory(cat.id);
                        setHoveredCategory(null);
                      }}
                      className="text-xs font-extrabold text-orange-500 hover:text-orange-600 hover:underline flex items-center gap-1 transition"
                    >
                      <span>{lang === 'ar' ? 'عرض كافة منتجات القسم ➔' : 'Tüm Kategoriyi Gör ➔'}</span>
                    </button>
                  </div>

                  {/* Lightweight Text-only Products List */}
                  {matchingProducts.length === 0 ? (
                    <div className="text-center py-6 text-slate-400 text-xs">
                      {lang === 'ar' ? 'لا توجد منتجات حالياً في هذا القسم' : 'Bu kategoride henüz ürün bulunmuyor'}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-6 gap-y-2 max-h-[250px] overflow-y-auto pr-2 custom-scrollbar">
                      {matchingProducts.map(prod => (
                        <div 
                          key={prod.id}
                          onClick={() => {
                            const pName = lang === 'ar' ? prod.nameAr : prod.nameTr;
                            setLocalQuery(pName);
                            setSearchQuery(pName);
                            setPage('shop');
                            setSelectedCategory(prod.catId);
                            setHoveredCategory(null);
                          }}
                          className="flex items-center gap-2 py-2 px-3 rounded-xl hover:bg-slate-50 text-slate-700 hover:text-blue-600 hover:translate-x-1 cursor-pointer transition-all duration-200 group/item border border-transparent hover:border-slate-100"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-slate-300 group-hover/item:bg-orange-500 transition-colors shrink-0" />
                          <span className="text-xs font-extrabold leading-snug line-clamp-1">
                            {lang === 'ar' ? prod.nameAr : prod.nameTr}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </div>
      </div>

      {/* Mobile Menu */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-white border-t border-slate-200 p-4 shadow-lg space-y-2 animate-fade-in text-slate-800 relative z-[999]">
          {/* Mobile Search Bar inline */}
          <div className="relative mb-3 md:hidden">
            <input 
              type="text" 
              placeholder={lang === 'ar' ? "البحث عن منتج..." : "Ürün Ara..."}
              className="w-full bg-slate-100 hover:bg-slate-200 focus:bg-white border border-slate-200 focus:border-orange-500 rounded-xl py-2 px-4 outline-none text-xs transition duration-300 placeholder-slate-400 text-slate-800"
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
            <i className={`fas fa-search absolute top-1/2 transform -translate-y-1/2 ${lang === 'ar' ? 'left-3' : 'right-3'} text-slate-400 pointer-events-none`}></i>

            {/* Mobile Smart Search Assistant Dropdown */}
            {showSuggestions && (smartSuggestions.categories.length > 0 || smartSuggestions.products.length > 0 || smartSuggestions.popular.length > 0) && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 shadow-2xl rounded-2xl z-[999] overflow-hidden p-3 animate-fade-in flex flex-col gap-2.5 max-h-[280px] overflow-y-auto custom-scrollbar">
                
                {/* 1. Categorized Search / Quick Sections */}
                {smartSuggestions.categories.length > 0 && (
                  <div>
                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-wider mb-1 px-1">
                      {lang === 'ar' ? 'الأقسام المقترحة' : 'Önerilen Kategoriler'}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {smartSuggestions.categories.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => {
                            setPage('shop');
                            setSelectedCategory(cat.id);
                            setLocalQuery('');
                            setSearchQuery('');
                            setShowSuggestions(false);
                            setMobileMenuOpen(false);
                          }}
                          className="bg-slate-50 hover:bg-orange-50 text-slate-700 hover:text-orange-600 border border-slate-100 rounded-lg px-2 py-0.5 text-[10px] font-bold transition flex items-center gap-1"
                        >
                          <i className={`fas ${cat.icon} text-[9px]`}></i>
                          <span>{cat.text}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 2. Product Matches */}
                {smartSuggestions.products.length > 0 && (
                  <div>
                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-wider mb-1 px-1">
                      {lang === 'ar' ? 'المنتجات المطابقة' : 'Eşleşen Ürünler'}
                    </div>
                    <div className="flex flex-col gap-0.5">
                      {smartSuggestions.products.map((prod) => {
                        const actualProduct = PRODUCTS_DB.find(p => p.id === String(prod.id));
                        return (
                          <div
                            key={prod.id}
                            className="w-full flex items-center justify-between px-2 py-1 rounded hover:bg-slate-50 transition"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setLocalQuery(prod.text);
                                setSearchQuery(prod.text);
                                setPage('shop');
                                setSelectedCategory(prod.catId);
                                setShowSuggestions(false);
                                setMobileMenuOpen(false);
                              }}
                              className="text-start text-[11px] font-extrabold text-slate-700 hover:text-blue-600 transition truncate flex-grow cursor-pointer mr-1 animate-fade-in"
                            >
                              <span>{prod.text}</span>
                              {prod.category && (
                                <span className="text-[8px] bg-slate-100 text-slate-400 px-1 rounded truncate max-w-[80px] ml-1">
                                  {prod.category}
                                </span>
                              )}
                            </button>

                            {actualProduct && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if ((actualProduct.variants && actualProduct.variants.length > 0) || actualProduct.pricingMode === 'area') {
                                    if (onOpenProductModal) onOpenProductModal(actualProduct);
                                  } else {
                                    if (addToCart) {
                                      addToCart({
                                        id: actualProduct.id + "_" + Date.now(),
                                        productId: actualProduct.id,
                                        productName: lang === 'ar' ? actualProduct.nameAr : actualProduct.nameTr,
                                        price: actualProduct.price || 0,
                                        quantity: 1,
                                        image: actualProduct.image
                                      });
                                    }
                                  }
                                  setShowSuggestions(false);
                                  setMobileMenuOpen(false);
                                }}
                                className="px-1.5 py-0.5 bg-blue-50 hover:bg-blue-600 text-blue-600 hover:text-white rounded text-[9px] font-bold transition flex items-center gap-0.5 shrink-0 cursor-pointer"
                              >
                                <i className="fas fa-plus text-[8px]"></i>
                                <span>
                                  {((actualProduct.variants && actualProduct.variants.length > 0) || actualProduct.pricingMode === 'area') 
                                    ? (lang === 'ar' ? 'تفاصيل' : 'Detay')
                                    : (lang === 'ar' ? 'إضافة' : 'Ekle')}
                                </span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 3. Popular Searches */}
                {smartSuggestions.popular.length > 0 && (
                  <div>
                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-wider mb-1 px-1">
                      {lang === 'ar' ? 'بحث سريع ومقترح' : 'Önerilen Aramalar'}
                    </div>
                    <div className="flex flex-col gap-0.5">
                      {smartSuggestions.popular.map((sug, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setLocalQuery(sug);
                            setSearchQuery(sug);
                            setPage('shop');
                            const matchedCatId = findCategoryForSearch(sug, lang);
                            setSelectedCategory(matchedCatId);
                            setShowSuggestions(false);
                            setMobileMenuOpen(false);
                          }}
                          className="w-full text-start px-2 py-1 rounded hover:bg-orange-50/50 text-[11px] font-bold text-slate-600 hover:text-orange-600 transition flex items-center gap-1.5"
                        >
                          <i className="fas fa-lightbulb text-orange-400 text-[9px]"></i>
                          <span>{sug}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <button onClick={() => { setPage('home'); setSelectedCategory(null); setMobileMenuOpen(false); }} className="block w-full text-start py-3 border-b border-slate-100 hover:bg-slate-50 px-2 rounded font-bold transition">
              {lang === 'ar' ? 'الرئيسية' : 'Anasayfa'}
          </button>
          <button onClick={() => { setPage('shop'); setSelectedCategory(null); setMobileMenuOpen(false); }} className="block w-full text-start py-3 border-b border-slate-100 hover:bg-slate-50 px-2 rounded font-bold transition">
              {lang === 'ar' ? 'المتجر' : 'Mağaza'}
          </button>
          
          {/* Custom Accordion for Categories on Mobile */}
          <div className="border-b border-slate-100 py-2">
            <button 
              onClick={() => setMobileCatsOpen(!mobileCatsOpen)}
              className="w-full flex justify-between items-center py-2 px-2 hover:bg-slate-50 text-xs font-bold text-slate-800 transition rounded-lg"
            >
              <span className="flex items-center gap-2">
                <i className="fas fa-boxes text-orange-500 animate-pulse"></i>
                {lang === 'ar' ? 'جميع تصنيفات المطبوعات واللوحات ⊞' : 'Tüm Ürün Sektörleri & Kategoriler ⊞'}
              </span>
              <i className={`fas fa-chevron-${mobileCatsOpen ? 'up' : 'down'} text-slate-400 text-[10px]`}></i>
            </button>
            
            {mobileCatsOpen && (
              <div className="mt-2 pl-3 pr-1 space-y-1 bg-slate-50/50 p-2 rounded-xl border border-slate-100 max-h-[280px] overflow-y-auto custom-scrollbar">
                {CATEGORIES.map(cat => (
                  <button 
                    key={cat.id} 
                    onClick={() => { 
                      setPage('shop'); 
                      setSelectedCategory(cat.id); 
                      setMobileMenuOpen(false); 
                    }}
                    className={`w-full text-start py-2 px-2.5 rounded-lg text-xs font-semibold transition flex items-center gap-2.5 ${
                      selectedCategory === cat.id 
                        ? 'bg-blue-50 text-blue-600 font-extrabold' 
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                     <i className={`fas ${cat.icon} text-slate-400 text-[10px] w-4 text-center`}></i>
                     <span>{lang === 'ar' ? cat.nameAr : cat.nameTr}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button onClick={() => { setPage('favorites-page'); setSelectedCategory(null); setMobileMenuOpen(false); }} className="block w-full text-start py-3 border-b border-slate-100 hover:bg-slate-50 px-2 rounded transition flex items-center gap-2 font-bold text-rose-600">
              <i className="fas fa-heart"></i>
              {lang === 'ar' ? 'المنتجات المفضلة ❤️' : 'Favori Ürünlerim ❤️'}
          </button>
          <button onClick={() => { setPage('ai-chat'); setSelectedCategory(null); setMobileMenuOpen(false); }} className="block w-full text-start py-3 border-b border-slate-100 hover:bg-slate-50 px-2 rounded transition flex items-center gap-2 font-bold text-blue-600">
              <i className="fas fa-headset"></i>
              {lang === 'ar' ? 'مساعد الفواتير الذكي' : 'Yapay Zeka Fatura Asistanı'}
          </button>
           <button onClick={() => { setPage('profile'); setSelectedCategory(null); setMobileMenuOpen(false); }} className="block w-full text-start py-3 border-b border-slate-100 hover:bg-slate-50 px-2 rounded transition flex items-center gap-2 font-bold text-amber-600">
               <i className="fas fa-boxes"></i>
               {lang === 'ar' ? 'تتبع وإدارة الطلبات 📦' : 'Sipariş Yönetimi & Takip 📦'}
           </button>
          <button onClick={() => { setPage('about'); setSelectedCategory(null); setMobileMenuOpen(false); }} className="block w-full text-start py-3 border-b border-slate-100 hover:bg-slate-50 px-2 rounded transition">
              {lang === 'ar' ? 'من نحن' : 'Hakkımızda'}
          </button>
          <button onClick={() => { setPage('contact'); setSelectedCategory(null); setMobileMenuOpen(false); }} className="block w-full text-start py-3 border-b border-slate-100 hover:bg-slate-50 px-2 rounded transition">
              {lang === 'ar' ? 'اتصل بنا' : 'İletişim'}
          </button>
          <button onClick={() => { openCameraMeasurer(); setMobileMenuOpen(false); }} className="block w-full text-start py-3 hover:bg-slate-50 px-2 rounded transition flex items-center gap-2 font-bold text-orange-500">
              <i className="fas fa-camera-retro"></i>
              {lang === 'ar' ? 'القياس الذكي بالكاميرا 📏' : 'Kamerayla Akıllı Ölçüm 📏'}
          </button>
        </div>
      )}
    </nav>
  );
};

export default React.memo(Navbar);
