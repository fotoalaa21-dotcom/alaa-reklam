import React, { useState, useMemo, useEffect } from 'react';
import { Product, Lang, CartItem, User } from '../types';
import { PRODUCTS_DB, CATEGORIES } from '../constants';
import ProductCard from './ProductCard';
import { ProductPromoBadgesStack } from './ProductPromoBadge';
import { signInWithGoogleAuth, getGoogleAuthErrorMessage } from '../firebaseService';
import { useCurrency } from '../CurrencyContext';
import { getProductDefaultImage } from '../utils/productImageHelper';
import { getProductDisplayOldPrice } from '../utils/productPricingHelper';
import { getProductName } from '../translations';
import { Button, Select } from './ui';

interface FavoritesPageProps {
  lang: Lang;
  favorites: string[];
  toggleFavorite: (productId: string) => void;
  addToCart: (item: CartItem) => void;
  setPage: (p: string) => void;
  onOpenProductModal?: (product: Product) => void;
  currentUser?: User | null;
}

export const FavoritesPage: React.FC<FavoritesPageProps> = React.memo(({
  lang,
  favorites,
  toggleFavorite,
  addToCart,
  setPage,
  onOpenProductModal,
  currentUser
}) => {
  const { formatPrice } = useCurrency();
  const isAr = lang === 'ar';
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | 'discounted' | 'fast' | 'freeShipping'>('all');
  const [selectedCatId, setSelectedCatId] = useState<number | 'all'>('all');
  const [priceSort, setPriceSort] = useState<'default' | 'asc' | 'desc'>('default');
  const [syncTick, setSyncTick] = useState(0);
  const [googleAuthError, setGoogleAuthError] = useState<string>('');
  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState(false);

  useEffect(() => {
    const handleSync = () => setSyncTick(t => t + 1);
    window.addEventListener('alaa-products-synced', handleSync);
    return () => window.removeEventListener('alaa-products-synced', handleSync);
  }, []);

  // Find actual product objects for favorites list (always called before any conditional return)
  const baseProducts = useMemo(() => {
    return PRODUCTS_DB.filter(p =>
      favorites.some(f => String(f) === String(p.id) || (p.sku && String(f) === String(p.sku)))
    );
  }, [favorites, syncTick]);

  // Categories present in favorites
  const presentCategories = useMemo(() => {
    const catIds = new Set<number>();
    baseProducts.forEach(p => {
      if (p.catId) catIds.add(p.catId);
    });
    return CATEGORIES.filter(c => catIds.has(c.id));
  }, [baseProducts]);

  const favoriteProducts = useMemo(() => {
    let list = baseProducts.filter(p => {
      const title = getProductName(p, lang);
      const matchesSearch = !searchQuery || title.toLowerCase().includes(searchQuery.toLowerCase());
      if (!matchesSearch) return false;

      // Category filter
      if (selectedCatId !== 'all' && p.catId !== selectedCatId) return false;

      // Smart filter chips
      if (activeFilter === 'discounted') {
        const isDisc = Boolean(p.hasCoupon) || (p.costPriceTRY && p.price > p.costPriceTRY * 1.3);
        return isDisc;
      }
      if (activeFilter === 'fast') {
        const isAdvantage = Boolean(p.isAdvantageous) || ['NFC-CARD', 'VIP', 'BOX-CUSTOM', 'NEON-CUST', 'DTF-UV'].includes(p.id);
        return isAdvantage;
      }
      if (activeFilter === 'freeShipping') {
        return p.freeShipping === true;
      }
      return true;
    });

    // Price sorting
    if (priceSort === 'asc') {
      list = [...list].sort((a, b) => (a.price || 0) - (b.price || 0));
    } else if (priceSort === 'desc') {
      list = [...list].sort((a, b) => (b.price || 0) - (a.price || 0));
    }

    return list;
  }, [baseProducts, searchQuery, activeFilter, selectedCatId, priceSort, lang]);

  // If user is not logged in, show Guest Login Prompt Card
  if (!currentUser) {
    return (
      <div className="container mx-auto max-w-xl px-4 py-12 md:py-20 text-start">
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xl space-y-6 text-center">
          <div className="w-20 h-20 bg-rose-50 text-rose-500 rounded-full flex items-center justify-center text-3xl mx-auto shadow-inner">
            <i className="fas fa-heart"></i>
          </div>
          <div className="space-y-2">
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
              {isAr ? 'تسجيل الدخول مطلوب لعرض المفضلة' : 'Giriş Yapmanız Gerekiyor'}
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed max-w-md mx-auto">
              {isAr 
                ? 'قائمة المفضلة مخصصة لحسابك المسجل لتتمكن من حفظ المنتجات والوصول إليها وسرعة طلبها من جميع أجهزتك.' 
                : 'Favori listenize erişmek ve tüm cihazlarınızdan senkronize etmek için lütfen giriş yapın.'}
            </p>
          </div>
          {googleAuthError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs font-semibold text-start">
              <i className="fas fa-exclamation-circle me-1.5"></i>
              {googleAuthError}
            </div>
          )}
          <button
            type="button"
            disabled={isGoogleSigningIn}
            onClick={async () => {
              setGoogleAuthError('');
              setIsGoogleSigningIn(true);
              try {
                await signInWithGoogleAuth();
              } catch (err: any) {
                if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
                  return;
                }
                setGoogleAuthError(getGoogleAuthErrorMessage(err, lang));
              } finally {
                setIsGoogleSigningIn(false);
              }
            }}
            className="w-full bg-white hover:bg-orange-50 text-slate-800 border-2 border-slate-200 hover:border-orange-400 font-black text-xs sm:text-sm py-3.5 px-6 rounded-2xl shadow-sm transition duration-200 flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
            </svg>
            <span>{isAr ? 'تسجيل الدخول بواسطة Google' : lang === 'en' ? 'Sign in with Google' : 'Google ile Giriş Yap'}</span>
          </button>
          <button
            type="button"
            onClick={() => setPage('profile')}
            className="text-xs font-bold text-slate-500 hover:text-orange-600 underline cursor-pointer"
          >
            {isAr ? 'أو تسجيل الدخول بالبريد الإلكتروني' : lang === 'en' ? 'Or sign in with email' : 'Veya e-posta ile giriş yap'}
          </button>
        </div>
      </div>
    );
  }

  const handleAddProductToCart = (product: Product) => {
    addToCart({
      id: `${product.id}-${Date.now()}`,
      productId: product.id,
      productName: getProductName(product, lang),
      price: product.price,
      quantity: 1,
      image: product.image,
      selected: true
    });
  };

  return (
    <div className="container mx-auto max-w-7xl px-3 sm:px-6 py-4 sm:py-8 font-sans text-start">
      
      {/* 1. Search Bar & Filter Controls positioned directly above products */}
      <div
        className="sticky z-20 space-y-3 mb-5 bg-white/95 backdrop-blur-md p-3 sm:p-4 rounded-2xl border border-slate-200/80 shadow-sm"
        style={{ top: '12px' }}
      >
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {/* Search Input — Unified h-11 rounded-xl */}
          <div className="flex-1 relative">
            <div className="w-full h-11 flex items-center bg-zinc-50/70 hover:bg-zinc-50 focus-within:bg-white border border-zinc-200 focus-within:border-orange-500 focus-within:ring-2 focus-within:ring-orange-500/20 rounded-xl px-3.5 transition-all duration-150">
              <i className="fas fa-search text-zinc-400 text-xs shrink-0 me-2.5"></i>
              <input 
                type="text"
                placeholder={isAr ? "البحث في المفضلة..." : "Favorilerimde ara..."}
                className="w-full bg-transparent outline-none text-xs sm:text-sm font-medium text-zinc-900 placeholder-zinc-400"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-zinc-400 hover:text-zinc-700 text-xs shrink-0 px-1 cursor-pointer"
                >
                  <i className="fas fa-times"></i>
                </button>
              )}
            </div>
          </div>

          {/* Quick Price Sorting Select — Same h-11 height with explicit RTL/LTR chevron */}
          <div className="flex items-center gap-2 shrink-0">
            <label className="text-xs font-bold text-zinc-600 whitespace-nowrap">
              <i className="fas fa-sort text-zinc-400 me-1"></i>
              {isAr ? 'ترتيب الأسعار:' : 'Fiyat Sıralaması:'}
            </label>
            <Select
              value={priceSort}
              onChange={(e) => setPriceSort(e.target.value as any)}
              wrapperClassName="w-44 sm:w-48"
              className="text-xs"
            >
              <option value="default">{isAr ? 'الافتراضي' : 'Varsayılan'}</option>
              <option value="asc">{isAr ? 'السعر: من الأقل للأعلى' : 'Fiyat: Artan'}</option>
              <option value="desc">{isAr ? 'السعر: من الأعلى للأقل' : 'Fiyat: Azalan'}</option>
            </Select>
          </div>
        </div>

        {/* Filter Chips Bar — Uniform h-9 rounded-xl */}
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar text-xs">
          <button 
            type="button"
            onClick={() => setActiveFilter('all')}
            className={`h-9 px-3.5 rounded-xl border text-xs font-bold shrink-0 inline-flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
              activeFilter === 'all' 
                ? 'bg-zinc-900 text-white border-zinc-900 shadow-2xs' 
                : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
            }`}
          >
            <span>{isAr ? 'جميع المفضلة' : 'Tümü'}</span>
            <span className="text-[11px] opacity-80 tabular-nums">({baseProducts.length})</span>
          </button>

          <button 
            type="button"
            onClick={() => setActiveFilter('fast')}
            className={`h-9 px-3.5 rounded-xl border text-xs font-bold shrink-0 inline-flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
              activeFilter === 'fast' 
                ? 'bg-orange-600 text-white border-orange-600 shadow-2xs' 
                : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
            }`}
          >
            <i className={`fas fa-bolt text-[11px] shrink-0 ${activeFilter === 'fast' ? 'text-white' : 'text-orange-600'}`}></i>
            <span>{isAr ? 'منتجات مميزة' : 'Fırsat & Avantajlı'}</span>
          </button>

          <button 
            type="button"
            onClick={() => setActiveFilter('discounted')}
            className={`h-9 px-3.5 rounded-xl border text-xs font-bold shrink-0 inline-flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
              activeFilter === 'discounted' 
                ? 'bg-rose-600 text-white border-rose-600 shadow-2xs' 
                : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
            }`}
          >
            <i className={`fas fa-tag text-[11px] shrink-0 ${activeFilter === 'discounted' ? 'text-white' : 'text-rose-600'}`}></i>
            <span>{isAr ? 'كوبونات وخصومات' : 'Kuponlu & İndirimli'}</span>
          </button>

          <button 
            type="button"
            onClick={() => setActiveFilter('freeShipping')}
            className={`h-9 px-3.5 rounded-xl border text-xs font-bold shrink-0 inline-flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
              activeFilter === 'freeShipping' 
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs' 
                : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
            }`}
          >
            <i className={`fas fa-truck text-[11px] shrink-0 ${activeFilter === 'freeShipping' ? 'text-white' : 'text-emerald-600'}`}></i>
            <span>{isAr ? 'شحن مجاني' : 'Kargo Bedava'}</span>
          </button>
        </div>

        {/* Categories Bar (if multiple categories present in favorites) */}
        {presentCategories.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pt-1 pb-0.5 no-scrollbar border-t border-slate-100 text-[11px]">
            <span className="text-slate-400 font-bold shrink-0 me-1">
              <i className="fas fa-layer-group text-[10px] me-1"></i>
              {isAr ? 'الفئة:' : 'Kategori:'}
            </span>
            <button
              type="button"
              onClick={() => setSelectedCatId('all')}
              className={`px-2.5 py-1 rounded-lg font-bold shrink-0 transition cursor-pointer ${
                selectedCatId === 'all'
                  ? 'bg-slate-800 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {isAr ? 'الكل' : 'Hepsi'}
            </button>
            {presentCategories.map(cat => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCatId(cat.id)}
                className={`px-2.5 py-1 rounded-lg font-bold shrink-0 transition cursor-pointer flex items-center gap-1 ${
                  selectedCatId === cat.id
                    ? 'bg-amber-500 text-slate-950 font-black shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <i className={`fas ${cat.icon || 'fa-tag'} text-[11px]`}></i>
                <span>{isAr ? cat.nameAr : cat.nameTr}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 2. Product List / Grid Rendering */}
      {favoriteProducts.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-2xs border border-zinc-200/90 py-14 px-6 text-center max-w-lg mx-auto my-8 space-y-4">
          <div className="w-16 h-16 bg-rose-50 text-rose-500 rounded-2xl flex items-center justify-center text-2xl mx-auto">
            <i className="fas fa-heart"></i>
          </div>
          <h3 className="text-lg font-extrabold text-zinc-900">
            {searchQuery 
              ? (isAr ? 'لا توجد منتجات تطابق البحث' : 'Aramanıza uygun ürün bulunamadı')
              : (isAr ? 'المس القلب' : 'Kalbe Dokunun')}
          </h3>
          <p className="text-xs sm:text-sm text-zinc-500 leading-relaxed max-w-md mx-auto">
            {searchQuery
              ? (isAr ? 'جرّب البحث بكلمات أخرى أو تصفح جميع الأقسام' : 'Farklı kelimelerle aramayı deneyin')
              : (isAr 
                  ? 'احتفظ بكل ما يعجبك في مكان واحد؛ وتلقَّ إشعارات عن أيّ خصومات على مفضلاتك.' 
                  : 'Beğendiğiniz tüm ürünleri tek bir yerde saklayın; favorilerinizdeki indirimlerden anında haberdar olun.')}
          </p>
          <Button
            type="button"
            size="md"
            variant="default"
            onClick={() => setPage('shop')}
            className="mt-2"
          >
            <span>{isAr ? 'متابعة التسوّق' : 'Alışverişe Devam Et'}</span>
            <i className={`fas ${isAr ? 'fa-arrow-left' : 'fa-arrow-right'} text-xs`}></i>
          </Button>
        </div>
      ) : (
        <>
          {/* Desktop View: Clean Responsive Grid */}
          <div className="hidden md:grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
            {favoriteProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                lang={lang}
                onOpenModal={(p) => {
                  if (onOpenProductModal) {
                    onOpenProductModal(p);
                  } else {
                    setPage('shop');
                  }
                }}
                isFavorite={true}
                toggleFavorite={toggleFavorite}
                addToCart={addToCart}
                currentUser={currentUser}
              />
            ))}
          </div>

          {/* Mobile View: Cart-Style Horizontal Card List */}
          <div className="md:hidden space-y-3">
            {favoriteProducts.map((product) => {
              const storeName = isAr ? 'شركة العلاء للطباعة الإعلانية' : 'Alâ Print Studio';
              const itemPrice = Number(product.price) || 0;
              const originalPrice = getProductDisplayOldPrice(product, itemPrice);
              const discountPct =
                originalPrice && originalPrice > itemPrice && itemPrice > 0
                  ? Math.round(((originalPrice - itemPrice) / originalPrice) * 100)
                  : 0;

              return (
                <div 
                  key={product.id} 
                  className="bg-white border border-slate-200/80 rounded-2xl p-3.5 shadow-2xs hover:shadow-md transition-all duration-200 flex items-start justify-between gap-3 relative text-start"
                >
                  {/* Heart Button */}
                  <button
                    type="button"
                    onClick={() => toggleFavorite(product.id)}
                    className="absolute top-3 end-3 text-rose-500 hover:text-rose-600 transition cursor-pointer p-1"
                    title={isAr ? 'إزالة من المفضلة' : 'Favorilerden Çıkar'}
                  >
                    <i className="fas fa-heart text-base"></i>
                  </button>

                  {/* Left Section */}
                  <div className="flex-1 space-y-1.5 min-w-0 pe-1">
                    <span className="text-[11px] font-black text-slate-800 block">
                      {storeName}
                    </span>

                    <h3 
                      onClick={() => onOpenProductModal ? onOpenProductModal(product) : setPage('shop')}
                      className="font-black text-slate-800 text-xs md:text-sm leading-snug line-clamp-2 hover:text-orange-600 cursor-pointer"
                    >
                      {getProductName(product, lang)}
                    </h3>

                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                      <span className="font-extrabold text-slate-800 font-mono">4.9</span>
                      <div className="flex text-amber-400 text-[10px]">
                        <i className="fas fa-star"></i>
                        <i className="fas fa-star"></i>
                        <i className="fas fa-star"></i>
                        <i className="fas fa-star"></i>
                        <i className="fas fa-star"></i>
                      </div>
                      <span className="text-slate-400 font-mono text-[10px]">(29)</span>
                    </div>

                    <ProductPromoBadgesStack product={product} lang={lang} size="sm" maxBadges={2} className="pt-0.5" />

                    <div className="pt-1 flex items-center gap-2 flex-wrap">
                      {originalPrice && originalPrice > itemPrice && (
                        <span dir="ltr" className="text-xs text-slate-400 line-through font-mono inline-block">
                          {formatPrice(originalPrice)}
                        </span>
                      )}
                      <span dir="ltr" className="text-sm md:text-base font-black text-orange-600 font-mono inline-block">
                        {formatPrice(itemPrice)}
                      </span>
                      {discountPct > 0 && (
                        <span className="bg-red-500 text-white text-[11px] font-black px-1.5 py-0.5 rounded">
                          -{discountPct}%
                        </span>
                      )}
                    </div>

                    <div className="pt-2 flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="default"
                        onClick={() => handleAddProductToCart(product)}
                        className="flex-1"
                      >
                        <i className="fas fa-shopping-cart text-xs"></i>
                        <span>{isAr ? 'إضافة إلى السلة' : 'Sepete Ekle'}</span>
                      </Button>
                    </div>
                  </div>

                  {/* Right Section Image */}
                  <div 
                    onClick={() => onOpenProductModal ? onOpenProductModal(product) : setPage('shop')}
                    className="w-24 h-28 sm:w-28 sm:h-32 rounded-xl overflow-hidden border border-slate-100 shrink-0 relative cursor-pointer group bg-slate-50"
                  >
                    <img 
                      src={getProductDefaultImage(product)} 
                      alt={getProductName(product, lang)} 
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                      referrerPolicy="no-referrer" loading="lazy" decoding="async"  width={400} height={400}/>
                    <div className="absolute bottom-1 right-1 bg-white/95 text-orange-700 border border-orange-200 text-[10px] font-bold rounded-md px-1.5 py-0.5 shadow-2xs flex items-center gap-0.5">
                      <span>3 {isAr ? 'سنوات ضمان' : 'Yıl Garanti'}</span>
                    </div>
                  </div>

                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
});


