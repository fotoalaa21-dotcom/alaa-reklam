import React, { useState, useMemo, useEffect } from 'react';
import { CATEGORIES, PRODUCTS_DB } from '../constants';
import { Lang, Product, CartItem, User } from '../types';
import ProductCard from './ProductCard';
import { getUserInterestProfile } from '../recommendationEngine';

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

  // Selected top department group for mobile horizontal pill bar
  const [selectedDept, setSelectedDept] = useState<string>('all');
  // View mode for mobile (grid = 3-column subcategory/product cards as in screenshot, list = detailed product list)
  const [mobileViewMode, setMobileViewMode] = useState<'grid' | 'list'>('grid');

  const DEPARTMENT_GROUPS = useMemo(() => [
    { id: 'all', nameAr: 'جميع الفئات', nameTr: 'Tüm Kategoriler', catIds: [] },
    { id: 'print', nameAr: 'الكروت والمطبوعات', nameTr: 'Kartvizit & Baskı', catIds: [9, 11, 12, 13, 10] },
    { id: 'signs', nameAr: 'اللوحات والأرمات', nameTr: 'Tabela & Reklam', catIds: [2, 3, 4, 7, 8, 26] },
    { id: 'promo', nameAr: 'الهدايا والملابس', nameTr: 'Tekstil & Hediyelik', catIds: [17, 18, 19, 21, 22] },
    { id: 'packaging', nameAr: 'التغليف والمطاعم', nameTr: 'Ambalaj & Restoran', catIds: [14, 15, 16, 5, 6] },
    { id: 'design', nameAr: 'التصميم والتصوير', nameTr: 'Tasarım & Medya', catIds: [1, 20, 23, 24, 25] },
  ], []);

  // Filtered categories for selected top department
  const filteredCategoriesForDept = useMemo(() => {
    if (selectedDept === 'all') return CATEGORIES;
    const group = DEPARTMENT_GROUPS.find(g => g.id === selectedDept);
    if (!group || !group.catIds || group.catIds.length === 0) return CATEGORIES;
    const list = CATEGORIES.filter(c => group.catIds.includes(c.id));
    return list.length > 0 ? list : CATEGORIES;
  }, [selectedDept, DEPARTMENT_GROUPS]);

  // Default to selectedCategory if provided, otherwise default to category ID 1
  const [activeCat, setActiveCat] = useState<number>(() => {
    if (selectedCategory && CATEGORIES.some(c => c.id === selectedCategory)) {
      return selectedCategory;
    }
    return CATEGORIES[0]?.id || 1;
  });

  // Mobile Collapsible Sidebar State
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(true);
  const [productsVersion, setProductsVersion] = useState<number>(0);

  // Re-render immediately when products are updated or synced
  useEffect(() => {
    const handleProductsSynced = () => {
      setProductsVersion(v => v + 1);
    };

    window.addEventListener('alaa-products-synced', handleProductsSynced);
    return () => {
      window.removeEventListener('alaa-products-synced', handleProductsSynced);
    };
  }, []);

  // Keep state in sync if prop changes
  useEffect(() => {
    if (selectedCategory && CATEGORIES.some(c => c.id === selectedCategory)) {
      setActiveCat(selectedCategory);
    }
  }, [selectedCategory]);

  // Current active category object
  const activeCategoryObj = useMemo(() => {
    return CATEGORIES.find(c => c.id === activeCat) || CATEGORIES[0];
  }, [activeCat]);

  // Filter products for the active category & debounced search query
  const activeCategoryProducts = useMemo(() => {
    let products = PRODUCTS_DB.filter(p => p.catId === activeCat);
    
    if (products.length === 0) {
      // Keyword fallback
      const catName = (activeCategoryObj.nameAr + ' ' + activeCategoryObj.nameTr).toLowerCase();
      const keywords = catName.split(' ').filter(k => k.length > 2);
      
      products = PRODUCTS_DB.filter(p => {
        const fullText = (p.nameAr + ' ' + p.nameTr + ' ' + (p.keywords || '')).toLowerCase();
        return keywords.some(k => fullText.includes(k));
      });
      if (products.length === 0) {
        products = PRODUCTS_DB.slice(0, 12);
      }
    }

    if (debouncedSearchQuery.trim()) {
      const q = debouncedSearchQuery.trim().toLowerCase();
      products = products.filter(p => 
        (p.nameAr + ' ' + p.nameTr + ' ' + (p.descAr || '') + ' ' + (p.keywords || '')).toLowerCase().includes(q)
      );
    }

    // Apply Smart Recommendation Sorting dynamically in background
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
          productName: isAr ? (product.nameAr || "منتج") : (product.nameTr || "Ürün"),
          price: typeof product.price === 'number' ? product.price : 150,
          quantity: 1,
          image: product.image || ""
        });
      }
    }
  };

  return (
    <div className="w-full bg-slate-50 font-sans min-h-screen py-2 sm:py-3 md:py-6">
      <div className="max-w-7xl mx-auto px-2 sm:px-4 md:px-6">

        {/* MOBILE TOP NAVIGATION BAR & CATEGORY PILLS (Clean single search experience) */}
        <div className="block md:hidden space-y-2.5 mb-3 mt-2 sm:mt-3">
          
          {/* Top Horizontal Department Pills Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar pb-1 px-1">
            {DEPARTMENT_GROUPS.map((group) => {
              const isSelected = selectedDept === group.id;
              return (
                <button
                  key={group.id}
                  type="button"
                  onClick={() => {
                    setSelectedDept(group.id);
                    if (group.catIds && group.catIds.length > 0) {
                      setActiveCat(group.catIds[0]);
                    }
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-black whitespace-nowrap transition-all duration-150 cursor-pointer ${
                    isSelected
                      ? 'bg-orange-500 text-white shadow-xs scale-102'
                      : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200/90'
                  }`}
                >
                  {isAr ? group.nameAr : group.nameTr}
                </button>
              );
            })}
          </div>

        </div>
        
        {/* MAIN LAYOUT SPLIT (Desktop vs Mobile) */}
        <div className="flex flex-col md:flex-row items-start gap-4 md:gap-6 mt-3 sm:mt-4 md:mt-6">
          
          {/* DESKTOP CATEGORIES SIDEBAR (`hidden md:block`) */}
          <aside className="hidden md:block w-64 bg-white border border-slate-200/80 rounded-2xl p-3 shadow-2xs shrink-0 sticky top-28 z-10">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 px-2">
              <span className="text-xs font-black text-slate-800 flex items-center gap-2">
                <i className="fas fa-th-large text-orange-500 text-sm"></i>
                {isAr ? 'الأقسام الرئيسية' : 'Kategoriler'}
              </span>
            </div>

            <div className="flex flex-col gap-1.5 p-0">
              {CATEGORIES.map(cat => {
                const isActive = cat.id === activeCat;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCat(cat.id)}
                    className={`w-full text-start px-2.5 py-2 rounded-xl transition-all duration-150 flex items-center justify-between gap-2.5 cursor-pointer text-xs ${
                      isActive
                        ? 'bg-orange-500 text-white font-black shadow-sm'
                        : 'text-slate-700 font-bold hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-xs transition ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-orange-50 text-orange-600 border border-orange-200/60'
                      }`}>
                        <i className={`fas ${cat.icon}`}></i>
                      </div>
                      <span className="truncate whitespace-nowrap">
                        {isAr ? cat.nameAr : cat.nameTr}
                      </span>
                    </div>
                    {isActive && (
                      <i className={`fas ${isAr ? 'fa-chevron-left' : 'fa-chevron-right'} text-[10px]`}></i>
                    )}
                  </button>
                );
              })}
            </div>
          </aside>

          {/* MOBILE CATEGORY EXPLORER LAYOUT (`md:hidden`) */}
          <div className="block md:hidden w-full bg-white border border-slate-200/90 rounded-2xl shadow-2xs overflow-hidden mb-16 relative">
            <div className="flex h-[calc(100vh-210px)] min-h-[480px] relative overflow-hidden">

              {/* VERTICAL SIDEBAR MENU WITH COLLAPSIBLE SLIDE & ANIMATION */}
              <div 
                className={`bg-slate-50/90 border-e border-slate-200/80 overflow-y-auto custom-scrollbar shrink-0 py-1 transition-all duration-300 ease-in-out ${
                  isMobileSidebarOpen ? 'w-24 sm:w-28 opacity-100' : 'w-0 opacity-0 border-none overflow-hidden'
                }`}
              >
                {filteredCategoriesForDept.map((cat) => {
                  const isActive = cat.id === activeCat;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setActiveCat(cat.id);
                        setMobileViewMode('grid');
                      }}
                      className={`w-full text-center px-1.5 py-2.5 transition-all relative flex flex-col items-center justify-center cursor-pointer border-b border-slate-100/80 ${
                        isActive
                          ? 'bg-white text-orange-600 font-black shadow-2xs'
                          : 'text-slate-700 font-bold hover:bg-slate-100'
                      }`}
                    >
                      {/* Active Orange Vertical Accent Bar */}
                      {isActive && (
                        <span className="absolute top-0 bottom-0 start-0 w-1 bg-orange-500 rounded-e-md"></span>
                      )}

                      {/* Expressive Category Icon */}
                      <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs mb-1.5 transition ${
                        isActive
                          ? 'bg-orange-500 text-white shadow-2xs'
                          : 'bg-white text-slate-600 border border-slate-200/80 shadow-2xs'
                      }`}>
                        <i className={`fas ${cat.icon}`}></i>
                      </div>

                      {/* Category Name */}
                      <span className="text-[10px] leading-tight line-clamp-2 text-center font-bold px-0.5">
                        {isAr ? cat.nameAr : cat.nameTr}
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
                title={isAr ? (isMobileSidebarOpen ? 'إخفاء الأقسام' : 'إظهار الأقسام') : (isMobileSidebarOpen ? 'Kategorileri Gizle' : 'Kategorileri Göster')}
              >
                {/* Sleek Pull Handle Tab */}
                <div className="w-5 h-12 bg-white/95 backdrop-blur-xs border border-slate-300/90 text-slate-700 hover:text-orange-600 hover:bg-orange-50 shadow-md rounded-e-xl flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-all">
                  <span className="w-1 h-3 rounded-full bg-orange-500 group-hover:bg-orange-600 transition"></span>
                  <i className={`fas ${
                    isAr 
                      ? (isMobileSidebarOpen ? 'fa-chevron-right' : 'fa-chevron-left') 
                      : (isMobileSidebarOpen ? 'fa-chevron-left' : 'fa-chevron-right')
                  } text-[8px]`}></i>
                </div>
              </button>

              {/* MAIN SUBCATEGORY / PRODUCTS CONTENT AREA */}
              <div className="flex-1 bg-white p-2 sm:p-3 overflow-y-auto custom-scrollbar flex flex-col min-w-0 transition-all duration-300">
                
                {/* VIEW MODE 1: 3-COLUMN SUBCATEGORY VISUAL GRID */}
                {mobileViewMode === 'grid' ? (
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
                        {isAr ? 'عرض الكل' : 'Tümünü Gör'}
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
                            alt={isAr ? product.nameAr : product.nameTr}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            loading="lazy"
                            onError={(e) => {
                              e.currentTarget.src = "https://placehold.co/200x200/f1f5f9/1e3a8a?text=Foto+Alaa";
                            }}
                          />
                        </div>

                        <span className="text-[10px] font-extrabold text-slate-800 text-center line-clamp-2 leading-tight px-0.5">
                          {isAr ? product.nameAr : product.nameTr}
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
                  {isAr ? 'لم يتم العثور على منتجات في هذا القسم.' : 'Bu kategoride ürün bulunamadı.'}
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
