import React, { useState, useMemo, useEffect } from 'react';
import { CATEGORIES, OFFICIAL_UMBRELLAS, PRODUCTS_DB } from '../constants';
import { Lang, Product, CartItem, User } from '../types';
import ProductCard from './ProductCard';
import { getUserInterestProfile } from '../recommendationEngine';
import SEOHelmet from './SEOHelmet';
import { t, getCategoryName, getProductName } from '../src/utils/translations';

interface ShopSectionProps {
  lang: Lang;
  selectedCategory?: number | null;
  onOpenModal: (product: Product) => void;
  onOpenOptionModal?: (product: Product) => void;
  favorites: string[];
  toggleFavorite: (id: string) => void;
  searchQuery?: string;
  setSearchQuery?: (q: string) => void;
  onOpenAISearch?: (q?: string) => void;
  addToCart?: (item: CartItem) => void;
  currentUser?: User | null;
}

const getGroupName = (group: any, lang: Lang) => {
  if (lang === 'ar') return group.nameAr;
  if (lang === 'tr') return group.nameTr;
  const englishMap: Record<string, string> = {
    all: 'All Categories',
    umbrella1: 'Signage & Large Format (Tabela & Dış Mekan)',
    umbrella2: 'Display Stands & Flags (Display & Bayrak)',
    umbrella3: 'Paper & Corporate Printing (Matbaa & Kurumsal)',
    umbrella4: 'Packaging, Boxes & HoReCa (Ambalaj & Kutu)',
    umbrella5: 'Promotional Gifts & Apparel (Promosyon & Tekstil)',
    umbrella6: 'Laser, Events & Epoxy (Özel Tasarım & El Sanatları)',
    umbrella7: 'Digital Agency, Production & Installation'
  };
  return englishMap[group.id] || group.nameTr;
};

const ShopSection: React.FC<ShopSectionProps> = ({
  lang,
  selectedCategory,
  onOpenModal,
  onOpenOptionModal,
  favorites,
  toggleFavorite,
  searchQuery = '',
  setSearchQuery,
  onOpenAISearch,
  addToCart,
  currentUser,
}) => {
  const isAr = lang === 'ar';
  
  // Local state for debouncing search input to optimize performance & UI responsiveness
  const [localSearchQuery, setLocalSearchQuery] = useState<string>(searchQuery);
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState<string>(searchQuery);

  // Sync with searchQuery prop if updated externally
  useEffect(() => {
    if (searchQuery !== debouncedSearchQuery) {
      setLocalSearchQuery(searchQuery);
      setDebouncedSearchQuery(searchQuery);
    }
  }, [searchQuery]);

  // Debounce logic: update debouncedSearchQuery and parent searchQuery after 300ms
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearchQuery(localSearchQuery);
      if (setSearchQuery && localSearchQuery !== searchQuery) {
        setSearchQuery(localSearchQuery);
      }
    }, 300);

    return () => {
      clearTimeout(handler);
    };
  }, [localSearchQuery]);

  const isDebouncing = localSearchQuery !== debouncedSearchQuery;

  // Selected top department group for horizontal umbrella bar
  const [selectedDept, setSelectedDept] = useState<string>(() => {
    if (selectedCategory && selectedCategory < 0) {
      return `umbrella${Math.abs(selectedCategory)}`;
    }
    if (selectedCategory && selectedCategory > 0) {
      const parentUmb = OFFICIAL_UMBRELLAS.find(u => u.catIds.includes(selectedCategory));
      if (parentUmb) return parentUmb.id;
    }
    return 'all';
  });
  // View mode for mobile ('list' = full detailed product cards grid, 'grid' = visual square tiles)
  const [mobileViewMode, setMobileViewMode] = useState<'grid' | 'list'>('list');

  const DEPARTMENT_GROUPS = useMemo(() => [
    { id: 'all', nameAr: 'جميع الأقسام', nameTr: 'Tüm Kategoriler', catIds: [] as number[] },
    ...OFFICIAL_UMBRELLAS.map(u => ({
      id: u.id,
      umbrellaId: u.umbrellaId,
      nameAr: u.shortNameAr,
      nameTr: u.shortNameTr,
      fullNameAr: u.nameAr,
      fullNameTr: u.nameTr,
      icon: u.icon,
      catIds: u.catIds
    }))
  ], []);

  // Filtered categories for selected top department
  const filteredCategoriesForDept = useMemo(() => {
    if (selectedDept === 'all') return CATEGORIES;
    const group = DEPARTMENT_GROUPS.find(g => g.id === selectedDept);
    if (!group || !group.catIds || group.catIds.length === 0) return CATEGORIES;
    const list = CATEGORIES.filter(c => group.catIds.includes(c.id));
    return list.length > 0 ? list : CATEGORIES;
  }, [selectedDept, DEPARTMENT_GROUPS]);

  // 🚀 Default to 0 (All Products / جميع المنتجات) unless explicit selectedCategory > 0 or URL ?cat= is provided
  const [activeCat, setActiveCat] = useState<number>(() => {
    if (selectedCategory && selectedCategory > 0 && CATEGORIES.some(c => c.id === selectedCategory)) {
      return selectedCategory;
    }
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlCat = Number(params.get('cat'));
      if (!isNaN(urlCat) && urlCat > 0 && CATEGORIES.some(c => c.id === urlCat)) {
        return urlCat;
      }
    }
    return 0; // 0 = ALL PRODUCTS in selected Umbrella or entire store
  });

  // Sync activeCat to URL query param (?cat=) for deep linking & sharing
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (activeCat > 0) {
        url.searchParams.set('cat', String(activeCat));
      } else {
        url.searchParams.delete('cat');
      }
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    } catch (_) {}
  }, [activeCat]);

  // Mobile Collapsible Sidebar State
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(true);
  const [productsVersion, setProductsVersion] = useState<number>(0);

  // Desktop Sidebar collapse state
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);

  // Map category product counts
  const categoryProductCounts = useMemo(() => {
    const counts: Record<number, number> = { 0: PRODUCTS_DB.length };
    PRODUCTS_DB.forEach(p => {
      counts[p.catId] = (counts[p.catId] || 0) + 1;
    });
    return counts;
  }, [productsVersion]);

  // Re-render immediately when products are updated or synced from Excel/Firestore & when categories are updated
  useEffect(() => {
    const handleProductsSynced = () => {
      setProductsVersion(v => v + 1);
    };

    window.addEventListener('alaa-products-synced', handleProductsSynced);
    window.addEventListener('alaa-categories-updated', handleProductsSynced);
    return () => {
      window.removeEventListener('alaa-products-synced', handleProductsSynced);
      window.removeEventListener('alaa-categories-updated', handleProductsSynced);
    };
  }, []);

  // Keep state in sync if prop changes
  useEffect(() => {
    if (selectedCategory !== undefined && selectedCategory !== null) {
      if (selectedCategory < 0) {
        const umbId = Math.abs(selectedCategory);
        setSelectedDept(`umbrella${umbId}`);
        setActiveCat(0);
      } else if (selectedCategory === 0) {
        setSelectedDept('all');
        setActiveCat(0);
      } else if (CATEGORIES.some(c => c.id === selectedCategory)) {
        setActiveCat(selectedCategory);
        const parentUmb = OFFICIAL_UMBRELLAS.find(u => u.catIds.includes(selectedCategory));
        if (parentUmb) {
          setSelectedDept(parentUmb.id);
        }
      }
    }
  }, [selectedCategory]);

  // Current active category object
  const activeCategoryObj = useMemo(() => {
    if (activeCat === 0) {
      if (selectedDept !== 'all') {
        const group = DEPARTMENT_GROUPS.find(g => g.id === selectedDept) as any;
        if (group) {
          return {
            id: 0,
            nameAr: group.fullNameAr || group.nameAr,
            nameTr: group.fullNameTr || group.nameTr,
            icon: group.icon || 'fa-sitemap'
          };
        }
      }
      return {
        id: 0,
        nameAr: 'جميع المنتجات والخدمات',
        nameTr: 'Tüm Ürünler ve Hizmetler',
        icon: 'fa-th-large'
      };
    }
    return CATEGORIES.find(c => c.id === activeCat) || {
      id: 0,
      nameAr: 'جميع المنتجات والخدمات',
      nameTr: 'Tüm Ürünler ve Hizmetler',
      icon: 'fa-th-large'
    };
  }, [activeCat, selectedDept, DEPARTMENT_GROUPS]);

  // Filter products for the active category/umbrella & debounced search query
  const activeCategoryProducts = useMemo(() => {
    let products: Product[] = [];
    if (activeCat > 0) {
      products = PRODUCTS_DB.filter(p => p.catId === activeCat);
      if (products.length === 0) {
        // Check if subCatName matches the active category's Arabic or Turkish name
        const catAr = activeCategoryObj.nameAr.toLowerCase();
        const catTr = activeCategoryObj.nameTr.toLowerCase();
        products = PRODUCTS_DB.filter(p => {
          const subText = (p.subCatName || '').toLowerCase();
          return subText && (subText.includes(catAr) || catAr.includes(subText) || subText.includes(catTr));
        });
      }
    } else if (selectedDept !== 'all') {
      const group = DEPARTMENT_GROUPS.find(g => g.id === selectedDept);
      if (group && group.catIds && group.catIds.length > 0) {
        products = PRODUCTS_DB.filter(p => group.catIds.includes(p.catId));
      } else {
        products = PRODUCTS_DB;
      }
    } else {
      products = PRODUCTS_DB;
    }

    if (debouncedSearchQuery.trim()) {
      const q = debouncedSearchQuery.trim().toLowerCase();
      products = products.filter(p => 
        (p.nameAr + ' ' + p.nameTr + ' ' + (p.descAr || '') + ' ' + (p.keywords || '') + ' ' + (p.sku || '') + ' ' + (p.subCatName || '')).toLowerCase().includes(q)
      );
    }

    // Apply Smart Recommendation Sorting
    try {
      const profile = getUserInterestProfile();
      const favSet = new Set(profile.favoriteProductIds || []);
      const viewedSet = new Set(profile.viewedProductIds || []);
      const keywordScores = profile.keywordScores || {};

      return [...products].sort((a, b) => {
        let scoreA = 0;
        let scoreB = 0;
        if (favSet.has(a.id)) scoreA += 5;
        if (favSet.has(b.id)) scoreB += 5;
        if (viewedSet.has(a.id)) scoreA += 2;
        if (viewedSet.has(b.id)) scoreB += 2;

        const textA = (a.nameAr + ' ' + a.nameTr + ' ' + (a.keywords || '')).toLowerCase();
        const textB = (b.nameAr + ' ' + b.nameTr + ' ' + (b.keywords || '')).toLowerCase();

        Object.entries(keywordScores).forEach(([kw, weight]) => {
          if (textA.includes(kw)) scoreA += weight;
          if (textB.includes(kw)) scoreB += weight;
        });

        return scoreB - scoreA;
      });
    } catch (e) {
      return products;
    }
  }, [activeCat, activeCategoryObj, debouncedSearchQuery, productsVersion]);

  // Quick direct add handler for simple items
  const handleQuickAddToCart = (e: React.MouseEvent, product: Product) => {
    e.stopPropagation();
    const requiresSpecs = (product.variants && product.variants.length > 0) || product.pricingMode === 'area';
    if (requiresSpecs) {
      if (onOpenOptionModal) {
        onOpenOptionModal(product);
      } else {
        onOpenModal(product);
      }
    } else {
      if (addToCart && product?.id) {
        addToCart({
          id: (product.id || "") + "_" + Date.now(),
          productId: product.id || "",
          productName: getProductName(product, lang) || "Product",
          price: typeof product.price === 'number' ? product.price : 150,
          quantity: 1,
          image: product.image || ""
        });
      }
    }
  };

  return (
    <div className="w-full bg-slate-50 font-sans min-h-screen py-2 sm:py-3 md:py-6">
      {/* 🚀 Dynamic SEO Category Metadata */}
      <SEOHelmet
        lang={lang}
        title={lang === 'ar' ? `قسم ${activeCategoryObj.nameAr} - طباعة وإعلان` : lang === 'en' ? `${getCategoryName(activeCategoryObj, lang)} Category - Printing & Signage` : `${activeCategoryObj.nameTr} - Dijital Baskı ve Tabela`}
        description={lang === 'ar' 
          ? `استكشف منتجات ${activeCategoryObj.nameAr} بأعلى مواصفات الجودة وأحدث تقنيات الطباعة في تركيا مع شركة العلاء.` 
          : lang === 'en'
            ? `Explore ${getCategoryName(activeCategoryObj, lang)} products with the highest quality standards and direct prices.`
            : `${activeCategoryObj.nameTr} kategorisindeki en kaliteli ürünler ve uygun fiyatlı baskı çözümleri.`}
        keywords={getCategoryName(activeCategoryObj, lang)}
      />

      <div className="max-w-7xl mx-auto px-2 sm:px-4 md:px-6">

        {/* TOP HORIZONTAL 7 OFFICIAL UMBRELLAS BAR (Visible on BOTH Desktop & Mobile) */}
        <div className="space-y-2.5 mb-3 mt-2 sm:mt-3">
          <div className="flex items-center gap-1.5 md:gap-2 overflow-x-auto custom-scrollbar pb-1.5 px-1">
            {DEPARTMENT_GROUPS.map((group: any) => {
              const isSelected = selectedDept === group.id;
              return (
                <button
                  key={group.id}
                  type="button"
                  onClick={() => {
                    setSelectedDept(group.id);
                    setActiveCat(0);
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap transition-all duration-150 cursor-pointer flex items-center gap-2 shrink-0 ${
                    isSelected
                      ? 'bg-orange-600 text-white shadow-sm scale-102 border border-orange-600'
                      : 'bg-white text-slate-700 hover:bg-orange-50/60 hover:text-orange-600 border border-slate-200/90'
                  }`}
                >
                  {group.icon && <i className={`fas ${group.icon} text-[11px] ${isSelected ? 'text-white' : 'text-orange-500'}`}></i>}
                  <span>{getGroupName(group, lang)}</span>
                </button>
              );
            })}
          </div>
        </div>
        
        {/* MAIN LAYOUT SPLIT (Desktop vs Mobile) */}
        <div className="flex flex-col md:flex-row items-start gap-4 md:gap-6 mt-2 sm:mt-3 md:mt-4">
          
          {/* DESKTOP CATEGORIES SIDEBAR (7 Official Umbrellas & 41 Sub-Categories) */}
          <aside className={`hidden md:block transition-all duration-300 ease-in-out shrink-0 sticky top-24 z-10 ${
            isSidebarCollapsed ? 'w-20' : 'w-80'
          }`}>
            <div className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-3xl p-3 shadow-sm flex flex-col max-h-[calc(100vh-120px)] overflow-hidden">
              
              {/* Mac-style Window Controls Header & Collapse Toggle */}
              <div className="flex items-center justify-between pb-3 mb-2 border-b border-slate-100 px-2 pt-1">
                {/* Traffic Light Dots */}
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block shadow-2xs"></span>
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block shadow-2xs"></span>
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block shadow-2xs"></span>
                </div>

                {/* Header Title & Brand when expanded */}
                {!isSidebarCollapsed && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black text-slate-800">
                      {isAr ? 'أقسام المتجر' : 'Mağaza Kategorileri'}
                    </span>
                  </div>
                )}

                {/* Sidebar Collapse/Expand Toggle Button */}
                <button
                  type="button"
                  onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
                  className="w-6 h-6 rounded-full bg-slate-100 hover:bg-orange-50 hover:text-orange-600 text-slate-600 flex items-center justify-center text-[10px] transition-all cursor-pointer shadow-2xs"
                  title={isSidebarCollapsed ? (isAr ? 'توسيع القائمة' : lang === 'en' ? 'Expand Menu' : 'Genişlet') : (isAr ? 'طي القائمة' : lang === 'en' ? 'Collapse Menu' : 'Daralt')}
                >
                  <i className={`fas ${
                    isSidebarCollapsed 
                      ? (isAr ? 'fa-chevron-left' : 'fa-chevron-right') 
                      : (isAr ? 'fa-chevron-right' : 'fa-chevron-left')
                  }`}></i>
                </button>
              </div>

              {/* Grouped Category Items List */}
              <div className="flex flex-col gap-2 overflow-y-auto custom-scrollbar flex-1 pe-1 py-1">
                {/* "All Products" Top Button */}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDept('all');
                    setActiveCat(0);
                  }}
                  className={`group w-full relative transition-all duration-200 flex items-center rounded-2xl cursor-pointer ${
                    isSidebarCollapsed ? 'justify-center p-2.5' : 'justify-start px-3 py-2.5'
                  } ${
                    activeCat === 0 && selectedDept === 'all'
                      ? 'bg-orange-500 text-white font-black shadow-xs'
                      : 'bg-slate-50 text-slate-800 font-black hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs shrink-0 ${
                      activeCat === 0 && selectedDept === 'all'
                        ? 'bg-white/20 text-white'
                        : 'bg-white text-orange-600 shadow-2xs'
                    }`}>
                      <i className="fas fa-th-large"></i>
                    </div>
                    {!isSidebarCollapsed && (
                      <span className="truncate text-xs font-black text-start">
                        {isAr ? 'جميع المنتجات والخدمات' : 'Tüm Ürünler ve Hizmetler'}
                      </span>
                    )}
                  </div>
                </button>

                {/* Render the Main Categories and their Sub-categories */}
                {OFFICIAL_UMBRELLAS.filter(u => selectedDept === 'all' || selectedDept === u.id).map(umb => {
                  const subCats = CATEGORIES.filter(c => umb.catIds.includes(c.id));
                  const isUmbrellaActive = selectedDept === umb.id && activeCat === 0;
                  return (
                    <div key={umb.id} className="space-y-1 border-t border-slate-100 pt-2 first:border-none first:pt-0">
                      {/* Main Category Section Header */}
                      {!isSidebarCollapsed && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedDept(umb.id);
                            setActiveCat(0);
                          }}
                          className={`w-full text-start px-2.5 py-2 rounded-xl text-[11px] font-black transition flex items-center justify-between gap-2 cursor-pointer ${
                            isUmbrellaActive
                              ? 'bg-orange-600 text-white shadow-2xs'
                              : 'bg-orange-50/70 text-orange-950 hover:bg-orange-100/80 border border-orange-200/60'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <i className={`fas ${umb.icon} text-xs shrink-0 ${isUmbrellaActive ? 'text-white' : 'text-orange-600'}`}></i>
                            <span className="truncate">{isAr ? umb.nameAr : umb.nameTr}</span>
                          </span>
                          <i className={`fas fa-chevron-left rtl:rotate-0 ltr:rotate-180 text-[9px] shrink-0 ${
                            isUmbrellaActive ? 'text-white/90' : 'text-orange-500'
                          }`}></i>
                        </button>
                      )}

                      {/* Sub-Categories under this Umbrella */}
                      <div className="space-y-0.5 ps-1">
                        {subCats.map(cat => {
                          const isActive = cat.id === activeCat;
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => setActiveCat(cat.id)}
                              className={`group w-full relative transition-all duration-200 flex items-center rounded-xl cursor-pointer ${
                                isSidebarCollapsed
                                  ? 'justify-center p-2'
                                  : 'justify-start px-2.5 py-2'
                              } ${
                                isActive
                                  ? 'bg-orange-50 text-orange-950 font-black shadow-2xs border border-orange-200/80'
                                  : 'text-slate-700 font-bold hover:bg-slate-100/80 hover:text-slate-900'
                              }`}
                              title={getCategoryName(cat, lang)}
                            >
                              {isActive && (
                                <span className={`absolute top-1.5 bottom-1.5 w-1 bg-orange-500 rounded-full ${
                                  isAr ? 'end-0.5' : 'start-0.5'
                                }`}></span>
                              )}

                              <div className="flex items-center gap-2 min-w-0">
                                <div className={`w-6 h-6 rounded-lg flex items-center justify-center text-[11px] transition-all duration-200 shrink-0 ${
                                  isActive
                                    ? 'bg-orange-500 text-white shadow-2xs'
                                    : 'bg-slate-100 text-slate-500 group-hover:bg-slate-200 group-hover:text-slate-800'
                                }`}>
                                  <i className={`fas ${cat.icon || 'fa-folder'}`}></i>
                                </div>

                                {!isSidebarCollapsed && (
                                  <span className="text-[11px] leading-snug font-bold text-start line-clamp-2">
                                    {getCategoryName(cat, lang)}
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

            </div>
          </aside>

          {/* MOBILE CATEGORY EXPLORER LAYOUT (`md:hidden`) */}
          <div className="block md:hidden w-full bg-white border border-slate-200/90 rounded-2xl shadow-2xs overflow-hidden mb-16 relative">
            <div className="flex h-[calc(100vh-210px)] min-h-[480px] relative overflow-hidden">

              {/* VERTICAL SIDEBAR MENU WITH COLLAPSIBLE SLIDE & ICONS */}
              <div 
                className={`bg-slate-50/95 border-e border-slate-200/80 overflow-y-auto custom-scrollbar shrink-0 py-1 transition-all duration-300 ease-in-out ${
                  isMobileSidebarOpen ? 'w-24 sm:w-28 opacity-100' : 'w-0 opacity-0 border-none overflow-hidden'
                }`}
              >
                {[{ id: 0, nameAr: 'جميع المنتجات', nameTr: 'Tüm Ürünler', icon: 'fa-th-large' }, ...filteredCategoriesForDept].map((cat) => {
                  const isActive = cat.id === activeCat;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setActiveCat(cat.id);
                        setMobileViewMode('grid');
                      }}
                      className={`w-full text-center px-1.5 py-3 transition-all relative flex flex-col items-center justify-center gap-1.5 cursor-pointer border-b border-slate-100/80 ${
                        isActive
                          ? 'bg-white text-orange-600 font-black shadow-2xs'
                          : 'text-slate-700 font-bold hover:bg-slate-100'
                      }`}
                    >
                      {/* Active Orange Vertical Accent Bar */}
                      {isActive && (
                        <span className="absolute top-0 bottom-0 start-0 w-1 bg-orange-500 rounded-e-md"></span>
                      )}

                      {/* CATEGORY ICON IN SOFT CONTAINER */}
                      <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs transition-all ${
                        isActive 
                          ? 'bg-orange-500 text-white shadow-2xs scale-105' 
                          : 'bg-slate-200/70 text-slate-600'
                      }`}>
                        <i className={`fas ${cat.icon || 'fa-folder'} text-[11px]`}></i>
                      </div>

                      {/* TEXT NAME */}
                      <span className="text-[10px] leading-snug line-clamp-2 text-center">
                        {getCategoryName(cat, lang)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* COLLAPSE/EXPAND PULL HANDLE BAR */}
              <button
                type="button"
                onClick={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)}
                className={`absolute top-1/2 -translate-y-1/2 z-30 transition-all duration-300 ease-in-out cursor-pointer group ${
                  isMobileSidebarOpen 
                    ? 'start-24 sm:start-28 -ms-2.5' 
                    : 'start-0'
                }`}
                title={lang === 'ar' ? (isMobileSidebarOpen ? 'إخفاء الأقسام' : 'إظهار الأقسام') : lang === 'en' ? (isMobileSidebarOpen ? 'Hide Categories' : 'Show Categories') : (isMobileSidebarOpen ? 'Kategorileri Gizle' : 'Kategorileri Göster')}
              >
                {/* Sleek Pull Handle Tab */}
                <div className="w-5 h-12 bg-white/95 backdrop-blur-xs border border-slate-300/90 text-slate-700 hover:text-orange-600 hover:bg-orange-50 shadow-md rounded-e-xl flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-all">
                  <span className="w-1 h-3 rounded-full bg-orange-500 group-hover:bg-orange-600 transition"></span>
                  <i className={`fas ${
                    isAr 
                      ? (isMobileSidebarOpen ? 'fa-chevron-right' : 'fa-chevron-left') 
                      : (isMobileSidebarOpen ? 'fa-chevron-left' : 'fa-chevron-right')
                  } text-[11px]`}></i>
                </div>
              </button>

              {/* MAIN SUBCATEGORY / PRODUCTS CONTENT AREA */}
              <div className="flex-1 bg-white p-2 sm:p-3 overflow-y-auto custom-scrollbar flex flex-col min-w-0 transition-all duration-300">
                
                {activeCategoryProducts.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center my-6 w-full">
                    <i className="fas fa-boxes-packing text-3xl text-slate-300 mb-2 block"></i>
                    <p className="text-xs font-bold text-slate-600">
                      {lang === 'ar' ? 'لا توجد منتجات حالياً في هذا القسم.' : lang === 'en' ? 'No products found in this category.' : 'Bu kategoride henüz ürün bulunmamaktadır.'}
                    </p>
                  </div>
                ) : mobileViewMode === 'grid' ? (
                  <div className={`grid gap-2 pb-6 ${isMobileSidebarOpen ? 'grid-cols-3' : 'grid-cols-3 sm:grid-cols-4'}`}>
                    
                    {/* First Tile: "عرض الكل" / "Tümünü Gör" Special Card */}
                    <button
                      type="button"
                      onClick={() => setMobileViewMode('list')}
                      className="bg-orange-50/80 hover:bg-orange-100 border border-orange-200 rounded-2xl p-1.5 flex flex-col items-center justify-center text-center aspect-square shadow-2xs transition active:scale-95 group cursor-pointer"
                    >
                      <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-orange-500 text-white flex items-center justify-center text-xs mb-1 shadow-2xs group-hover:scale-105 transition">
                        <i className="fas fa-border-all text-xs"></i>
                      </div>
                      <span className="text-[10px] font-black text-orange-950 leading-tight">
                        {lang === 'ar' ? 'عرض الكل' : lang === 'en' ? 'View All' : 'Tümünü Gör'}
                      </span>
                    </button>

                    {/* Category Products Visual Square Cards */}
                    {activeCategoryProducts.map((product) => (
                      <div
                        key={product.id}
                        onClick={() => onOpenModal(product)}
                        className="bg-white border border-slate-200/90 hover:border-orange-400 rounded-2xl p-1.5 flex flex-col items-center justify-between aspect-square shadow-2xs transition active:scale-95 cursor-pointer group"
                      >
                        <div className="w-full flex-1 rounded-xl overflow-hidden bg-slate-50 border border-slate-100 flex items-center justify-center mb-1 relative">
                          <img
                            src={product.image}
                            alt={getProductName(product, lang)}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            loading="lazy"
                            onError={(e) => {
                              e.currentTarget.src = "https://placehold.co/200x200/f1f5f9/1e3a8a?text=Foto+Alaa";
                            }}
                          />
                        </div>

                        <span className="text-[10px] font-extrabold text-slate-800 text-center line-clamp-2 leading-tight px-0.5">
                          {getProductName(product, lang)}
                        </span>
                      </div>
                    ))}

                  </div>
                ) : (
                  /* VIEW MODE 2: FULL PRODUCT CARDS GRID */
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5 pb-6">
                    {activeCategoryProducts.map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        lang={lang}
                        onOpenModal={onOpenModal}
                        onOpenOptionModal={onOpenOptionModal}
                        isFavorite={favorites?.some(f => String(f) === String(product.id))}
                        toggleFavorite={toggleFavorite}
                        addToCart={addToCart}
                        currentUser={currentUser}
                      />
                    ))}
                  </div>
                )}

              </div>

            </div>
          </div>

          {/* MAIN PRODUCTS GRID AREA (Desktop Only `hidden md:block`) */}
          <main className="hidden md:block flex-1 w-full min-w-0">

            {/* WEB/DESKTOP RICH GRID (4-5 columns) */}
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3 md:gap-3.5 lg:gap-4 pb-16">
              {activeCategoryProducts.map(product => (
                <ProductCard
                  key={product.id}
                  product={product}
                  lang={lang}
                  onOpenModal={onOpenModal}
                  onOpenOptionModal={onOpenOptionModal}
                  isFavorite={favorites?.some(f => String(f) === String(product.id))}
                  toggleFavorite={toggleFavorite}
                  addToCart={addToCart}
                  currentUser={currentUser}
                />
              ))}
            </div>

            {/* Empty State */}
            {activeCategoryProducts.length === 0 && (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center my-6">
                <i className="fas fa-search text-3xl text-slate-300 mb-2 block"></i>
                <p className="text-xs font-bold text-slate-600">
                  {lang === 'ar' ? 'لم يتم العثور على منتجات في هذا القسم.' : lang === 'en' ? 'No products found in this category.' : 'Bu kategoride ürün bulunamadı.'}
                </p>
              </div>
            )}

          </main>

        </div>

      </div>
    </div>
  );
};

export default React.memo(ShopSection);
