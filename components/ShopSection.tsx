
import React, { useState, useMemo, useEffect } from 'react';
import CategorySidebar from './CategorySidebar';
import ProductCard from './ProductCard';
import { CATEGORIES, PRODUCTS_DB } from '../constants';
import { Lang, Product, CartItem } from '../types';
import { semanticSearchProducts, normalizeText, AR_COLLOQUIAL_MAPS, TR_COLLOQUIAL_MAPS } from '../searchUtils';

interface ShopSectionProps {
  lang: Lang;
  selectedCategory?: number | null;
  onOpenModal: (product: Product) => void;
  onOpenOptionModal?: (product: Product) => void;
  favorites: string[];
  toggleFavorite: (id: string) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  addToCart?: (item: CartItem) => void;
}

const ProductSkeleton = () => (
  <div className="bg-white rounded-lg md:rounded-xl p-4 border border-gray-100 animate-pulse space-y-4">
    <div className="h-48 md:h-60 bg-slate-200 rounded-lg w-full"></div>
    <div className="h-4 bg-slate-200 rounded w-3/4"></div>
    <div className="h-3 bg-slate-200 rounded w-1/2"></div>
    <div className="pt-2 flex justify-between items-center">
      <div className="h-6 bg-slate-200 rounded w-1/3"></div>
      <div className="h-8 bg-slate-200 rounded-lg w-1/2"></div>
    </div>
  </div>
);

const ShopSection: React.FC<ShopSectionProps> = ({ lang, selectedCategory, onOpenModal, onOpenOptionModal, favorites, toggleFavorite, searchQuery, setSearchQuery, addToCart }) => {
  const [activeCat, setActiveCat] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Local state for the input field to make typing feel incredibly snappy and instant
  const [localSearch, setLocalSearch] = useState(searchQuery);
  const [showSuggestions, setShowSuggestions] = useState(false);

  // Sync prop with local state when it changes
  useEffect(() => {
    if (selectedCategory !== undefined) {
      setActiveCat(selectedCategory);
    }
  }, [selectedCategory]);

  // Sync search input when global query changes
  useEffect(() => {
    setLocalSearch(searchQuery);
  }, [searchQuery]);

  // 300ms Debounce search query update
  useEffect(() => {
    const handler = setTimeout(() => {
      setSearchQuery(localSearch);
    }, 300);
    return () => clearTimeout(handler);
  }, [localSearch, setSearchQuery]);

  // Handle visual loading state to prevent Layout Shift
  useEffect(() => {
    setIsLoading(true);
    const timer = setTimeout(() => {
      setIsLoading(false);
    }, 600);
    return () => clearTimeout(timer);
  }, [activeCat, searchQuery]);

  // Advanced Multi-field Semantic & Fuzzy Search
  const filteredProducts = useMemo(() => {
    return semanticSearchProducts(searchQuery, lang, activeCat);
  }, [activeCat, searchQuery, lang]);

  // Compute Smart Search Suggestions on-the-fly for Shop page search bar
  const smartSuggestions = useMemo(() => {
    const trimmed = localSearch.trim();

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

    const matchedCatIds = new Set<number>();
    const colloquialMaps = lang === 'ar' ? AR_COLLOQUIAL_MAPS : TR_COLLOQUIAL_MAPS;
    
    colloquialMaps.forEach(map => {
      const hasMatch = queryTokens.some(token => 
        map.keys.some(k => {
          const normKey = normalizeText(k);
          return token.includes(normKey) || normKey.includes(token);
        })
      );

      if (hasMatch) {
        map.popular.forEach(pop => {
          if (!matchedPopular.includes(pop)) {
            matchedPopular.push(pop);
          }
        });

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

    if (matchedPopular.length < 3) {
      const fallbackSuggestions = lang === 'ar'
        ? ["كروت شخصية", "لوحات مضيئة", "ملصقات وستيكرات", "أعلام مكاتب", "علب كرتون"]
        : ["Kartvizit", "Işıklı Tabela", "Cam Sticker", "Masa Bayrağı", "Karton Kutu"];
        
      fallbackSuggestions.forEach(fav => {
        if (!matchedPopular.includes(fav) && matchedPopular.length < 5) {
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
  }, [localSearch, lang]);

  const activeCategoryName = activeCat 
    ? (lang === 'ar' ? CATEGORIES.find(c => c.id === activeCat)?.nameAr : CATEGORIES.find(c => c.id === activeCat)?.nameTr)
    : (lang === 'ar' ? "جميع الأقسام" : "Tüm Kategoriler");

  return (
    <div className="container mx-auto px-4 py-4 md:py-8 min-h-screen">
      <div className="flex flex-col lg:flex-row gap-6">
        <CategorySidebar activeCat={activeCat} setActiveCat={setActiveCat} lang={lang} />

        <div className="w-full lg:w-3/4">
          {/* Header & Search */}
          <div className="bg-white p-4 rounded-2xl shadow-sm mb-4 md:mb-6 border border-gray-100 flex flex-col md:flex-row gap-4 justify-between items-center sticky top-20 z-30">
            <h2 className="text-xl md:text-2xl font-bold text-gray-800 flex items-center gap-2 self-start md:self-center">
              <span className="w-1.5 h-6 md:w-2 md:h-8 bg-blue-600 rounded-full"></span>
              {activeCategoryName}
              <span className="text-xs md:text-sm font-normal text-gray-400 bg-gray-100 px-2 md:px-3 py-1 rounded-full">
                {filteredProducts.length}
              </span>
            </h2>
            <div className="relative w-full md:w-72">
              <input 
                type="text" 
                placeholder={lang === 'ar' ? "البحث عن منتج..." : "Ürün Ara..."}
                className="w-full pl-4 pr-10 py-2.5 md:py-3 rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:ring-2 focus:ring-blue-500 outline-none transition text-sm md:text-base placeholder-gray-400"
                value={localSearch}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 250)}
                onChange={(e) => {
                  setLocalSearch(e.target.value);
                  setShowSuggestions(true);
                }}
              />
              <i className={`fas fa-search absolute top-1/2 transform -translate-y-1/2 text-gray-400 ${lang === 'ar' ? 'left-3' : 'right-3'}`}></i>

              {/* Smart Search Assistant Dropdown */}
              {showSuggestions && (smartSuggestions.categories.length > 0 || smartSuggestions.products.length > 0 || smartSuggestions.popular.length > 0) && (
                <div className="absolute top-full left-0 right-0 mt-1.5 bg-white border border-slate-200 shadow-2xl rounded-2xl z-[999] overflow-hidden p-3 animate-fade-in flex flex-col gap-3 max-w-full w-[300px] md:w-[360px] md:-left-20 text-start">
                  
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
                              setActiveCat(cat.id);
                              setLocalSearch('');
                              setSearchQuery('');
                              setShowSuggestions(false);
                            }}
                            className="bg-slate-50 hover:bg-orange-50 text-slate-700 hover:text-orange-600 border border-slate-100 hover:border-orange-200 rounded-lg px-2.5 py-1 text-[10px] font-bold transition flex items-center gap-1"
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
                      <div className="text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1 px-1 flex items-center gap-1.5">
                        <i className="fas fa-box text-slate-400"></i>
                        <span>{lang === 'ar' ? 'المنتجات المطابقة' : 'Eşleşen Ürünler'}</span>
                      </div>
                      <div className="grid grid-cols-1 gap-0.5">
                        {smartSuggestions.products.map((prod) => {
                          const actualProduct = PRODUCTS_DB.find(p => p.id === String(prod.id));
                          return (
                            <div
                              key={prod.id}
                              className="w-full flex items-center justify-between px-2 py-1 rounded-lg hover:bg-slate-50 transition group/prod"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setLocalSearch(prod.text);
                                  setSearchQuery(prod.text);
                                  setActiveCat(prod.catId);
                                  setShowSuggestions(false);
                                }}
                                className="text-start text-[11px] font-black text-slate-700 hover:text-blue-600 transition flex items-center gap-1.5 flex-grow cursor-pointer"
                              >
                                <i className="fas fa-search text-slate-300 text-[9px] group-hover/prod:text-blue-500"></i>
                                <span className="truncate max-w-[140px] md:max-w-[180px]">{prod.text}</span>
                                {prod.category && (
                                  <span className="text-[8px] bg-slate-100 group-hover/prod:bg-blue-50 group-hover/prod:text-blue-600 text-slate-400 px-1 py-0.5 rounded font-bold ml-1">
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
                                      if (onOpenModal) onOpenModal(actualProduct);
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
                                  className="px-1.5 py-0.5 bg-blue-50 hover:bg-blue-600 text-blue-600 hover:text-white rounded-md text-[9px] font-bold transition flex items-center gap-0.5 cursor-pointer shrink-0"
                                >
                                  <i className="fas fa-plus text-[8px]"></i>
                                  <span>
                                    {((actualProduct.variants && actualProduct.variants.length > 0) || actualProduct.pricingMode === 'area') 
                                      ? (lang === 'ar' ? 'مواصفات' : 'Seç')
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
                  {!localSearch && smartSuggestions.popular.length > 0 && (
                    <div>
                      <div className="text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1.5 px-1 flex items-center gap-1.5">
                        <i className="fas fa-fire text-amber-500"></i>
                        <span>{lang === 'ar' ? 'الكلمات الأكثر بحثاً' : 'Popüler Aramalar'}</span>
                      </div>
                      <div className="flex flex-wrap gap-1 px-1">
                        {smartSuggestions.popular.map((sug) => (
                          <button
                            key={sug}
                            type="button"
                            onClick={() => {
                              setLocalSearch(sug);
                              setSearchQuery(sug);
                              setShowSuggestions(false);
                            }}
                            className="bg-amber-50/55 hover:bg-amber-100 text-amber-800 border border-amber-100/50 hover:border-amber-200 rounded-md px-2 py-0.5 text-[10px] font-bold transition flex items-center gap-1"
                          >
                            <i className="fas fa-search text-[8px] text-amber-400 font-bold"></i>
                            <span>{sug}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>



          {/* Grid: 2 cols on Mobile, 3 on Tablet, 4 on Desktop */}
          {isLoading ? (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-6 animate-fade-in">
              {Array.from({ length: 8 }).map((_, i) => (
                <ProductSkeleton key={i} />
              ))}
            </div>
          ) : filteredProducts.length > 0 ? (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-6 animate-fade-in">
              {filteredProducts.map(product => (
                <ProductCard 
                  key={product.id} 
                  product={product} 
                  lang={lang} 
                  onOpenModal={onOpenModal}
                  onOpenOptionModal={onOpenOptionModal}
                  isFavorite={favorites.includes(product.id)}
                  toggleFavorite={toggleFavorite}
                  addToCart={addToCart}
                />
              ))}
            </div>
          ) : (
            <div className="text-center py-20 bg-white rounded-2xl border-2 border-dashed border-gray-200">
              <div className="w-16 h-16 md:w-20 md:h-20 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4 text-3xl md:text-4xl text-gray-400">
                <i className="fas fa-box-open"></i>
              </div>
              <h3 className="text-lg md:text-xl font-bold text-gray-600 mb-2">
                {lang === 'ar' ? 'لا توجد نتائج' : 'Sonuç Bulunamadı'}
              </h3>
              <p className="text-sm md:text-base text-gray-400">
                {lang === 'ar' ? 'حاول البحث بكلمة أخرى أو تأكد من الكتابة' : 'Başka bir kelimeyle aramayı deneyin'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default React.memo(ShopSection);
