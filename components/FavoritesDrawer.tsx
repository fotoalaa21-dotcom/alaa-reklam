import React, { useEffect } from 'react';
import { Lang } from '../types';
import { PRODUCTS_DB } from '../constants';
import { useCurrency } from '../CurrencyContext';
import { getProductDefaultImage } from '../utils/productImageHelper';
import { getProductName } from '../translations';

interface FavoritesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  favorites: string[];
  lang: Lang;
  toggleFavorite: (id: string) => void;
  onOpenModal: (product: any) => void;
}

const FavoritesDrawer: React.FC<FavoritesDrawerProps> = ({ isOpen, onClose, favorites, lang, toggleFavorite, onOpenModal }) => {
  const { formatPrice } = useCurrency();
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const tr3 = (ar: string, tr: string, en: string) => (isAr ? ar : isEn ? en : tr);

  // Filter products based on favorites IDs
  const favoriteProducts = PRODUCTS_DB.filter(p =>
    favorites.some(f => String(f) === String(p.id) || (p.sku && String(f) === String(p.sku)))
  );

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const handleImageError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    e.currentTarget.src = "https://placehold.co/600x400/f8fafc/18181b?text=Alaa+Reklam";
    e.currentTarget.onerror = null;
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[999999] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={tr3('قائمة المفضلة', 'Favorilerim', 'My Favorites')}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity" onClick={onClose}></div>
      
      {/* Drawer */}
      <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col animate-in rtl:slide-in-from-left ltr:slide-in-from-right duration-200 border-s border-zinc-200">
        <div className="px-5 py-4 bg-white text-zinc-900 border-b border-zinc-200 flex justify-between items-center">
            <h2 className="font-bold text-base flex items-center gap-2 text-zinc-950 leading-snug">
                <i className="fas fa-heart text-rose-500 text-sm"></i>
                <span>{tr3('قائمة المفضلة', 'Favorilerim', 'My Favorites')}</span>
                <span className="text-zinc-400 font-mono text-sm tabular-nums">({favoriteProducts.length})</span>
            </h2>
            <button 
              type="button"
              onClick={onClose} 
              className="w-8 h-8 hover:bg-zinc-100 text-zinc-500 hover:text-zinc-900 rounded-lg flex items-center justify-center transition-colors cursor-pointer"
              aria-label={tr3('إغلاق القائمة المفضلة', 'Favorileri Kapat', 'Close Favorites')}
            >
              <i className="fas fa-times text-sm"></i>
            </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 custom-scrollbar">
            {favoriteProducts.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-zinc-400 space-y-3 p-6 text-center">
                    <div className="w-16 h-16 bg-rose-50 rounded-full flex items-center justify-center text-rose-500 text-2xl mb-1 border border-rose-100">
                        <i className="fas fa-heart"></i>
                    </div>
                    <p className="font-bold text-zinc-900 text-base">{tr3('قائمة المفضلة فارغة', 'Favori Listeniz Boş', 'Your Favorites List is Empty')}</p>
                    <p className="text-xs text-zinc-500 leading-relaxed px-2">{tr3('احتفظ بكل ما يعجبك في مكان واحد؛ وتلقَّ إشعارات عن أيّ خصومات على مفضلاتك.', 'Beğendiğiniz tüm ürünleri tek bir yerde saklayın; favorilerinizdeki indirimlerden anında haberdar olun.', 'Save your favorite printing products in one place for quick ordering.')}</p>
                    <button type="button" onClick={onClose} className="mt-2 bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs px-6 py-3 rounded-xl shadow-xs transition-colors cursor-pointer">
                        {tr3('متابعة التسوّق', 'Alışverişe Devam Et', 'Continue Shopping')}
                    </button>
                </div>
            ) : (
                <div className="space-y-3">
                    {favoriteProducts.map((product) => {
                        const prodTitle = getProductName(product, lang);
                        const prodDesc = isAr ? product.descAr : product.descTr;
                        return (
                            <div key={product.id} onClick={() => { onClose(); onOpenModal(product); }} className="flex gap-3.5 bg-zinc-50/70 p-3.5 rounded-xl border border-zinc-200/80 relative group cursor-pointer hover:border-zinc-300 hover:bg-white transition-colors">
                                <div className="w-16 h-16 rounded-lg bg-white overflow-hidden shrink-0 border border-zinc-200/80">
                                    <img 
                                        src={getProductDefaultImage(product)} 
                                        alt={prodTitle} 
                                        onError={handleImageError}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover group-hover:scale-105 transition duration-300" loading="lazy" decoding="async" width={64} height={64}/>
                                </div>
                                <div className="flex-1 min-w-0 pe-7 flex flex-col justify-center">
                                    <h4 title={prodTitle} className="font-semibold text-zinc-900 text-sm line-clamp-1 leading-snug mb-1 group-hover:text-orange-600 transition-colors">
                                        {prodTitle}
                                    </h4>
                                    <div title={prodDesc} className="text-xs text-zinc-500 mb-2 line-clamp-1">
                                        {prodDesc}
                                    </div>
                                    {product.price ? (
                                        <span dir="ltr" className="text-sm font-bold text-zinc-950 font-mono tabular-nums w-fit">
                                            {formatPrice(product.price)}
                                        </span>
                                    ) : (
                                        <span className="text-xs font-semibold text-orange-600 w-fit">
                                            {tr3('تخصيص الطلب', 'Fiyat Sorunuz', 'Custom Quote')}
                                        </span>
                                    )}
                                </div>
                                <button 
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); toggleFavorite(product.id); }}
                                    className="absolute top-3 end-3 text-zinc-400 hover:text-rose-600 transition-colors p-1 cursor-pointer"
                                    aria-label={tr3('إزالة المنتج من المفضلة', 'Favorilerden Çıkar', 'Remove from Favorites')}
                                >
                                    <i className="fas fa-trash-alt text-xs"></i>
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
        
        {favoriteProducts.length > 0 && (
             <div className="p-4 border-t border-zinc-200 bg-zinc-50 text-center text-xs text-zinc-500">
                 {tr3('اضغط على المنتج لعرض التفاصيل والإضافة للسلة', 'Detaylar ve sepete eklemek için ürüne tıklayın', 'Click an item to view details and add to cart')}
             </div>
        )}
      </div>
    </div>
  );
};

export default React.memo(FavoritesDrawer);
