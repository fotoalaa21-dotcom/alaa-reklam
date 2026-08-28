import React, { useState } from 'react';
import { Product, Lang, CartItem, User } from '../types';
import { PRODUCTS_DB } from '../constants';
import ProductCard from './ProductCard';
import { signInWithGoogleAuth } from '../firebaseService';
import { useCurrency } from '../CurrencyContext';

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
  const [activeFilter, setActiveFilter] = useState<'all' | 'discounted' | 'fast'>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // If user is not logged in, show Guest Login Prompt Card
  if (!currentUser) {
    return (
      <div className="container mx-auto max-w-xl px-4 py-12 md:py-20 text-start">
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xl space-y-6 text-center">
          <div className="w-20 h-20 bg-rose-50 text-rose-500 rounded-full flex items-center justify-center text-3xl mx-auto shadow-inner">
            <i className="fas fa-heart animate-pulse"></i>
          </div>
          <div className="space-y-2">
            <h2 className="text-lg sm:text-xl font-black text-slate-800">
              {isAr ? 'تسجيل الدخول مطلوب لعرض المفضلة 🔒' : 'Giriş Yapmanız Gerekiyor 🔒'}
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed max-w-md mx-auto">
              {isAr 
                ? 'قائمة المفضلة مخصصة لحسابك المسجل لتتمكن من حفظ المنتجات والوصول إليها وسرعة طلبها من جميع أجهزتك.' 
                : 'Favori listenize erişmek ve tüm cihazlarınızdan senkronize etmek için lütfen giriş yapın.'}
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              try {
                await signInWithGoogleAuth();
              } catch (err) {
                setPage('profile');
              }
            }}
            className="w-full bg-slate-900 hover:bg-slate-800 text-white font-black text-xs sm:text-sm py-3.5 px-6 rounded-2xl shadow-lg transition duration-200 flex items-center justify-center gap-3 cursor-pointer"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
            </svg>
            <span>{isAr ? 'تسجيل الدخول بواسطة Google' : 'Google ile Giriş Yap'}</span>
          </button>
        </div>
      </div>
    );
  }

  // Find actual product objects for favorites list
  const baseProducts = PRODUCTS_DB.filter(p => favorites.some(f => String(f) === String(p.id)));

  const favoriteProducts = baseProducts.filter(p => {
    const title = isAr ? p.nameAr : p.nameTr;
    const matchesSearch = !searchQuery || title.toLowerCase().includes(searchQuery.toLowerCase());
    if (!matchesSearch) return false;

    if (activeFilter === 'discounted') return true;
    if (activeFilter === 'fast') return true;
    return true;
  });

  const handleAddProductToCart = (product: Product) => {
    addToCart({
      id: `${product.id}-${Date.now()}`,
      productId: product.id,
      productName: isAr ? product.nameAr : product.nameTr,
      price: product.price,
      quantity: 1,
      image: product.image,
      selected: true
    });
  };

  return (
    <div className="container mx-auto max-w-7xl px-3 sm:px-6 py-4 sm:py-8 font-sans text-start">
      
      {/* 1. Search Bar & Filter Chips positioned directly above products */}
      <div className="sticky top-0 sm:top-16 z-20 space-y-3 mb-5 bg-white/95 backdrop-blur-md p-3 sm:p-4 rounded-2xl border border-slate-200/80 shadow-sm">
        <div className="flex items-center gap-2">
          {/* Pill Search Input */}
          <div className="flex-1 relative">
            <div className="w-full h-11 flex items-center bg-white hover:bg-slate-50 focus-within:bg-white border border-slate-200/90 focus-within:border-amber-500 focus-within:ring-2 focus-within:ring-amber-500/20 rounded-2xl px-3.5 transition-all duration-200 shadow-2xs">
              <i className="fas fa-search text-slate-400 text-xs shrink-0 me-2.5"></i>
              <input 
                type="text"
                placeholder={isAr ? "البحث في المفضلة..." : "Favorilerimde ara..."}
                className="w-full bg-transparent outline-none text-xs font-bold text-slate-800 placeholder-slate-400"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-slate-400 hover:text-slate-600 text-xs shrink-0 px-1"
                >
                  <i className="fas fa-times"></i>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Filter Chips Bar */}
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar text-xs">
          <button 
            type="button"
            onClick={() => setActiveFilter('all')}
            className={`px-3.5 py-1.5 rounded-full border text-xs font-extrabold shrink-0 flex items-center gap-1.5 transition cursor-pointer ${
              activeFilter === 'all' 
                ? 'bg-slate-800 text-white border-slate-800 shadow-xs' 
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <span>{isAr ? 'جميع المفضلة' : 'Tümü'}</span>
          </button>

          <button 
            type="button"
            onClick={() => setActiveFilter('fast')}
            className={`px-3.5 py-1.5 rounded-full border text-xs font-extrabold shrink-0 flex items-center gap-1.5 transition cursor-pointer ${
              activeFilter === 'fast' 
                ? 'bg-orange-500 text-white border-orange-500 shadow-xs' 
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <span className="text-orange-500">⚡</span>
            <span>{isAr ? 'تخفيضات ومختارات' : 'Fırsat Ürünleri'}</span>
          </button>

          <button 
            type="button"
            onClick={() => setActiveFilter('discounted')}
            className={`px-3.5 py-1.5 rounded-full border text-xs font-extrabold shrink-0 flex items-center gap-1.5 transition cursor-pointer ${
              activeFilter === 'discounted' 
                ? 'bg-rose-500 text-white border-rose-500 shadow-xs' 
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <span className="text-rose-500 bg-rose-100 p-0.5 rounded-full text-[10px]">🏷️</span>
            <span>{isAr ? 'أسعار مخفضة' : 'İndirimli Ürünler'}</span>
          </button>
        </div>
      </div>

      {/* 2. Product List / Grid Rendering */}
      {favoriteProducts.length === 0 ? (
        <div className="bg-white rounded-3xl shadow-sm border border-slate-200/80 py-16 px-6 text-center max-w-lg mx-auto my-8 space-y-4">
          <div className="w-20 h-20 bg-rose-50 text-rose-500 rounded-full flex items-center justify-center text-3xl mx-auto shadow-inner">
            <i className="fas fa-heart animate-pulse"></i>
          </div>
          <h3 className="text-lg font-black text-slate-800">
            {searchQuery 
              ? (isAr ? 'لا توجد منتجات تطابق البحث' : 'Aramanıza uygun ürün bulunamadı')
              : (isAr ? 'المس القلب' : 'Kalbe Dokunun')}
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 leading-relaxed max-w-md mx-auto">
            {searchQuery
              ? (isAr ? 'جرّب البحث بكلمات أخرى أو تصفح جميع الأقسام' : 'Farklı kelimelerle aramayı deneyin')
              : (isAr 
                  ? 'احتفظ بكل ما يعجبك في مكان واحد؛ وتلقَّ إشعارات عن أيّ خصومات على مفضلاتك.' 
                  : 'Beğendiğiniz tüm ürünleri tek bir yerde saklayın; favorilerinizdeki indirimlerden anında haberdar olun.')}
          </p>
          <button 
            onClick={() => setPage('shop')} 
            className="mt-4 bg-[#f27a1a] hover:bg-orange-600 text-white font-black text-xs sm:text-sm px-8 py-3.5 rounded-2xl shadow-md transition-all duration-200 cursor-pointer inline-flex items-center gap-2"
          >
            <span>{isAr ? 'متابعة التسوّق' : 'Alışverişe Devam Et'}</span>
            <i className={`fas ${isAr ? 'fa-arrow-left' : 'fa-arrow-right'} text-xs`}></i>
          </button>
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
              const originalPrice = Math.round((product.price || 100) * 1.35);

              return (
                <div 
                  key={product.id} 
                  className="bg-white border border-slate-200/80 rounded-2xl p-3.5 shadow-2xs hover:shadow-md transition-all duration-200 flex items-start justify-between gap-3 relative text-start"
                >
                  {/* Heart Button */}
                  <button
                    type="button"
                    onClick={() => toggleFavorite(product.id)}
                    className="absolute top-3 left-3 text-rose-500 hover:text-rose-600 transition cursor-pointer p-1"
                    title={isAr ? 'إزالة من المفضلة' : 'Favorilerden Çıkar'}
                  >
                    <i className="fas fa-heart text-base"></i>
                  </button>

                  {/* Left Section */}
                  <div className="flex-1 space-y-1.5 min-w-0 pr-1">
                    <span className="text-[11px] font-black text-slate-800 block">
                      {storeName}
                    </span>

                    <h3 
                      onClick={() => onOpenProductModal ? onOpenProductModal(product) : setPage('shop')}
                      className="font-black text-slate-800 text-xs md:text-sm leading-snug line-clamp-2 hover:text-orange-600 cursor-pointer"
                    >
                      {isAr ? product.nameAr : product.nameTr}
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

                    <div className="flex items-center gap-1 font-extrabold text-[10px] text-emerald-600">
                      <i className="fas fa-shipping-fast text-[10px]"></i>
                      <span>{isAr ? 'يتوفر خيار التسليم السريع!' : 'Hızlı teslimat seçeneği mevcut!'}</span>
                    </div>

                    <div className="flex items-center gap-1 text-slate-500 font-bold text-[10px]">
                      <i className="fas fa-box text-slate-400 text-[9px]"></i>
                      <span>{isAr ? 'شحن مجاني' : 'Kargo Bedava'}</span>
                    </div>

                    <div className="pt-1 flex items-center gap-2 flex-wrap">
                      <span className="text-xs text-slate-400 line-through font-mono">
                        {formatPrice(originalPrice)}
                      </span>
                      <span className="text-sm md:text-base font-black text-orange-600 font-mono">
                        {formatPrice(product.price || 0)}
                      </span>
                      <span className="bg-red-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded">
                        -35%
                      </span>
                    </div>

                    <div className="pt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleAddProductToCart(product)}
                        className="flex-1 bg-orange-500 hover:bg-orange-600 text-white font-black text-xs py-2 px-4 rounded-xl transition text-center cursor-pointer active:scale-95 shadow-xs"
                      >
                        {isAr ? 'إضافة إلى السلة 🛒' : 'Sepete Ekle 🛒'}
                      </button>
                    </div>
                  </div>

                  {/* Right Section Image */}
                  <div 
                    onClick={() => onOpenProductModal ? onOpenProductModal(product) : setPage('shop')}
                    className="w-24 h-28 sm:w-28 sm:h-32 rounded-xl overflow-hidden border border-slate-100 shrink-0 relative cursor-pointer group bg-slate-50"
                  >
                    <img 
                      src={product.image} 
                      alt={isAr ? product.nameAr : product.nameTr} 
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute bottom-1 right-1 bg-sky-500 text-white text-[8px] font-black rounded-full px-1.5 py-0.5 shadow-xs flex items-center gap-0.5">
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


