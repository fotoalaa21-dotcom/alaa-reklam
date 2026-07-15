import React from 'react';
import { Product, Lang, CartItem } from '../types';
import { PRODUCTS_DB } from '../constants';

interface FavoritesPageProps {
  lang: Lang;
  favorites: string[];
  toggleFavorite: (productId: string) => void;
  addToCart: (item: CartItem) => void;
  setPage: (p: string) => void;
  onOpenProductModal?: (product: Product) => void;
}

export const FavoritesPage: React.FC<FavoritesPageProps> = React.memo(({
  lang,
  favorites,
  toggleFavorite,
  addToCart,
  setPage,
  onOpenProductModal
}) => {
  const isAr = lang === 'ar';
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);

  // Find actual product objects for favorites list
  const favoriteProducts = PRODUCTS_DB.filter(p => favorites.includes(p.id));

  const handleQuickAddFavoriteToCart = (product: Product) => {
    const newItem: CartItem = {
      id: `CART-${Date.now()}-${product.id}`,
      productId: product.id,
      productName: isAr ? product.nameAr : product.nameTr,
      price: product.price,
      quantity: 1,
      image: product.image || 'https://images.unsplash.com/photo-1589156280159-27698a70f29e?auto=format&fit=crop&w=400&q=80',
    };
    addToCart(newItem);
  };

  return (
    <div className="container mx-auto max-w-7xl px-4 py-8 font-sans">
      {/* Title Header */}
      <div className="border-b border-slate-200 pb-5 mb-8 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <i className="fas fa-heart text-rose-500"></i>
            <span>{isAr ? 'المنتجات المفضلة' : 'Favori Ürünlerim'}</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1.5">
            {isAr 
              ? 'المنتجات التي قمت بحفظها للرجوع إليها لاحقاً وشرائها بضغطة واحدة.' 
              : 'Daha sonra incelemek veya tek tıkla satın almak için kaydettiğiniz ürünler.'}
          </p>
        </div>
        <div>
          <button 
            onClick={() => setPage('shop')} 
            className="text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 px-4 py-2.5 rounded-xl transition flex items-center gap-2"
          >
            <i className="fas fa-chevron-left text-[10px]"></i>
            {isAr ? 'تصفح المزيد من المطبوعات 🛍' : 'Alışverişe Dön 🛍'}
          </button>
        </div>
      </div>

      {favoriteProducts.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-100 py-16 px-4 text-center max-w-lg mx-auto">
          <div className="w-16 h-16 bg-rose-50 text-rose-400 rounded-full flex items-center justify-center text-2xl mx-auto mb-4">
            <i className="far fa-heart animate-pulse"></i>
          </div>
          <h3 className="text-base font-extrabold text-slate-800">
            {isAr ? 'قائمة المفضلة فارغة حالياً' : 'Favori listeniz henüz boş'}
          </h3>
          <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
            {isAr 
              ? 'تصفح أقسام علاء ريكلام المختلفة واضغط على علامة القلب على أي منتج لحفظه وتسهيل الوصول إليه لاحقاً.' 
              : 'Gezinirken beğendiğiniz ürünlerdeki kalp ikonuna tıklayarak buraya kaydedebilir, dilediğiniz an satın alabilirsiniz.'}
          </p>
          <button 
            onClick={() => setPage('shop')} 
            className="mt-6 bg-gradient-to-r from-orange-500 to-amber-500 text-white font-extrabold text-xs px-6 py-3 rounded-xl shadow-md hover:shadow-orange-200 transition"
          >
            {isAr ? 'اكتشف المنتجات الآن 🚀' : 'Ürünleri Keşfet 🚀'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {favoriteProducts.map((product) => (
            <div 
              key={product.id} 
              className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden hover:shadow-md transition flex flex-col group"
            >
              {/* Product Image */}
              <div className="relative aspect-square bg-slate-50 overflow-hidden shrink-0">
                <img 
                  src={product.image || 'https://images.unsplash.com/photo-1589156280159-27698a70f29e?auto=format&fit=crop&w=400&q=80'} 
                  alt={isAr ? product.nameAr : product.nameTr}
                  className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                  referrerPolicy="no-referrer"
                />
                
                {/* Remove button overlay */}
                <button 
                  onClick={() => setConfirmDeleteId(product.id)}
                  className="absolute top-3 right-3 bg-white/90 backdrop-blur-xs text-red-500 hover:bg-red-50 w-8 h-8 rounded-full flex items-center justify-center shadow-xs transition z-10"
                  title={isAr ? 'إزالة من المفضلة' : 'Favorilerden Çıkar'}
                >
                  <i className="fas fa-heart text-rose-500"></i>
                </button>
              </div>

              {/* Product Info */}
              <div className="p-4 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="font-bold text-slate-800 text-sm leading-tight mb-1 truncate">
                    {isAr ? product.nameAr : product.nameTr}
                  </h3>
                  <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed mb-3">
                    {isAr ? product.descriptionAr : product.descriptionTr}
                  </p>
                </div>

                <div>
                  <div className="flex justify-between items-baseline mb-4">
                    <span className="text-[10px] text-slate-400 font-bold">{isAr ? 'تبدأ من:' : 'Başlangıç:'}</span>
                    <span className="text-base font-black text-orange-600">{product.price} TL</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button 
                      onClick={() => handleQuickAddFavoriteToCart(product)}
                      className="bg-orange-500 hover:bg-orange-600 text-white text-[11px] font-black py-2.5 rounded-xl transition flex items-center justify-center gap-1.5"
                    >
                      <i className="fas fa-shopping-basket"></i>
                      <span>{isAr ? 'شراء سريع' : 'Satın Al'}</span>
                    </button>
                    <button 
                      onClick={() => onOpenProductModal && onOpenProductModal(product)}
                      className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold py-2.5 rounded-xl transition flex items-center justify-center gap-1"
                    >
                      <i className="fas fa-sliders-h"></i>
                      <span>{isAr ? 'تخصيص' : 'Detay'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {confirmDeleteId && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-[5000] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 max-w-xs w-full text-center shadow-2xl animate-scale-in text-slate-800">
            <div className="w-14 h-14 bg-rose-50 text-rose-500 rounded-full flex items-center justify-center text-xl mx-auto mb-4">
              <i className="fas fa-heart-broken"></i>
            </div>
            <h3 className="text-sm font-black text-slate-800 mb-1.5">
              {isAr ? 'إزالة من المفضلة' : 'Favorilerden Çıkarma Onayı'}
            </h3>
            <p className="text-xs text-slate-500 mb-6 leading-relaxed">
              {isAr 
                ? 'هل أنت متأكد من رغبتك في إزالة هذا المنتج من قائمة المفضلة الخاصة بك؟' 
                : 'Bu ürünü favorilerinizden kaldırmak istediğinize emin misiniz?'}
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  toggleFavorite(confirmDeleteId);
                  setConfirmDeleteId(null);
                }}
                className="flex-1 bg-rose-600 hover:bg-rose-700 text-white font-black text-xs py-3 rounded-xl transition cursor-pointer"
              >
                {isAr ? 'نعم، إزالة' : 'Evet, Kaldır'}
              </button>
              <button
                onClick={() => setConfirmDeleteId(null)}
                className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs py-3 rounded-xl transition cursor-pointer"
              >
                {isAr ? 'تراجع' : 'Vazgeç'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
