
import React from 'react';
import { Lang } from '../types';
import { PRODUCTS_DB } from '../constants';
import { getProductDefaultImage } from '../utils/productImageHelper';

interface FavoritesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  favorites: string[];
  lang: Lang;
  toggleFavorite: (id: string) => void;
  onOpenModal: (product: any) => void;
}

const FavoritesDrawer: React.FC<FavoritesDrawerProps> = ({ isOpen, onClose, favorites, lang, toggleFavorite, onOpenModal }) => {
  
  // Filter products based on favorites IDs
  const favoriteProducts = PRODUCTS_DB.filter(p =>
    favorites.some(f => String(f) === String(p.id) || (p.sku && String(f) === String(p.sku)))
  );

  const handleImageError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    e.currentTarget.src = "https://placehold.co/600x400/f1f5f9/18181b?text=Foto+Alaa";
    e.currentTarget.onerror = null;
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[999999] flex justify-end">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity" onClick={onClose}></div>
      
      {/* Drawer */}
      <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col animate-slide-in-right">
        <div className="p-4 bg-red-500 text-white flex justify-between items-center shadow-md">
            <h2 className="font-bold text-lg flex items-center gap-2">
                <i className="fas fa-heart"></i>
                {lang === 'ar' ? 'قائمة المفضلة' : 'Favorilerim'} 
                <span className="bg-white/20 text-sm px-2 py-0.5 rounded-full">{favoriteProducts.length}</span>
            </h2>
            <button 
              onClick={onClose} 
              className="hover:bg-white/10 p-2 rounded-full transition cursor-pointer"
              aria-label={lang === 'ar' ? 'إغلاق القائمة المفضلة' : 'Favorileri Kapat'}
            >
              <i className="fas fa-times text-xl"></i>
            </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
            {favoriteProducts.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-slate-400 space-y-3 p-6 text-center">
                    <div className="w-16 h-16 bg-rose-50 rounded-full flex items-center justify-center text-rose-500 text-3xl mb-1 shadow-inner">
                        <i className="fas fa-heart animate-pulse"></i>
                    </div>
                    <p className="font-black text-slate-800 text-base">{lang === 'ar' ? 'المس القلب' : 'Kalbe Dokunun'}</p>
                    <p className="text-xs text-slate-500 leading-relaxed px-2">{lang === 'ar' ? 'احتفظ بكل ما يعجبك في مكان واحد؛ وتلقَّ إشعارات عن أيّ خصومات على مفضلاتك.' : 'Beğendiğiniz tüm ürünleri tek bir yerde saklayın; favorilerinizdeki indirimlerden anında haberdar olun.'}</p>
                    <button onClick={onClose} className="mt-2 bg-brand hover:bg-orange-600 text-white font-black text-xs px-6 py-3 rounded-xl shadow-md transition cursor-pointer">
                        {lang === 'ar' ? 'متابعة التسوّق' : 'Alışverişe Devam Et'}
                    </button>
                </div>
            ) : (
                <div className="space-y-4">
                    {favoriteProducts.map((product) => (
                        <div key={product.id} onClick={() => { onClose(); onOpenModal(product); }} className="flex gap-3 bg-white p-3 rounded-xl border border-gray-100 shadow-sm relative group cursor-pointer hover:border-red-200 transition">
                            <div className="w-20 h-20 rounded-lg bg-gray-50 overflow-hidden shrink-0 border">
                                <img 
                                    src={getProductDefaultImage(product)} 
                                    alt="" 
                                    onError={handleImageError}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover group-hover:scale-110 transition duration-500" loading="lazy" decoding="async" />
                            </div>
                            <div className="flex-1 flex flex-col justify-center">
                                <h4 className="font-bold text-gray-800 text-sm line-clamp-2 mb-1">
                                    {lang === 'ar' ? product.nameAr : product.nameTr}
                                </h4>
                                <div className="text-xs text-gray-500 mb-2 line-clamp-1">
                                    {lang === 'ar' ? product.descAr : product.descTr}
                                </div>
                                <span className="text-sm font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded w-fit">
                                    {product.price ? `${product.price} TL` : (lang === 'ar' ? 'تخصيص الطلب' : 'Fiyat Sorunuz')}
                                </span>
                            </div>
                            <button 
                                onClick={(e) => { e.stopPropagation(); toggleFavorite(product.id); }}
                                className="absolute top-2 right-2 text-red-500 hover:text-red-700 transition bg-white rounded-full w-8 h-8 flex items-center justify-center shadow-sm cursor-pointer"
                                aria-label={lang === 'ar' ? 'إزالة المنتج من المفضلة' : 'Favorilerden Çıkar'}
                            >
                                <i className="fas fa-trash-alt"></i>
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </div>
        
        {favoriteProducts.length > 0 && (
             <div className="p-4 border-t bg-gray-50 text-center text-xs text-gray-400">
                 {lang === 'ar' ? 'اضغط على المنتج لعرض التفاصيل والإضافة للسلة' : 'Detaylar ve sepete eklemek için ürüne tıklayın'}
             </div>
        )}
      </div>
    </div>
  );
};

export default React.memo(FavoritesDrawer);
