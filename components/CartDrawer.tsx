
import React, { useState, useEffect } from 'react';
import { Lang, CartItem, Order, User, Product } from '../types';
import { CONTACT_INFO, PRODUCTS_DB } from '../constants';
import { useCurrency } from '../CurrencyContext';
import { getSafeImageSrc } from '../utils/productImageHelper';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cart: CartItem[];
  lang: Lang;
  removeFromCart: (id: string) => void;
  clearCart: () => void;
  setPage?: (p: string) => void;
  addToCart?: (item: CartItem) => void;
  onOpenModal?: (p: Product) => void;
  updateCartQuantity?: (id: string, qty: number) => void;
}

const CartDrawer: React.FC<CartDrawerProps> = ({ isOpen, onClose, cart, lang, removeFromCart, clearCart, setPage, onOpenModal, updateCartQuantity }) => {
  const { formatPrice } = useCurrency();
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const tr3 = (ar: string, tr: string, en: string) => isAr ? ar : isEn ? en : tr;
  const totalAmount = (cart || []).reduce((sum, item) => sum + ((item.unitPrice || item.price) * (item.quantity || 1)), 0);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmDeleteId) {
          setConfirmDeleteId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, confirmDeleteId, onClose]);

  const formatDatePlain = (d: Date, isArabic: boolean) => {
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    const day = d.getDate();
    const hours = d.getHours();
    const minutes = d.getMinutes().toString().padStart(2, '0');
    const period = hours >= 12 ? (isArabic ? 'م' : 'PM') : (isArabic ? 'ص' : 'AM');
    const formattedHours = hours % 12 || 12;
    
    return `${year}/${month}/${day} - ${formattedHours}:${minutes} ${period}`;
  };

  const handleCheckout = () => {
    onClose();
    if (setPage) {
      setPage('cart-page');
    }
  };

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
      aria-label={tr3('سلة المشتريات', 'Sepetim', 'My Cart')}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity" onClick={onClose}></div>
      
      {/* Drawer */}
      <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col animate-in rtl:slide-in-from-left ltr:slide-in-from-right duration-200 border-s border-zinc-200">
        <div className="px-5 py-4 bg-white text-zinc-900 border-b border-zinc-200 flex justify-between items-center">
            <h2 className="font-bold text-base flex items-center gap-2 text-zinc-950 leading-snug">
                <span>{tr3('سلة المشتريات', 'Sepetim', 'My Cart')}</span>
                <span className="text-zinc-400 font-mono text-sm tabular-nums">({cart.length})</span>
            </h2>
            <button 
              type="button"
              onClick={onClose} 
              className="w-8 h-8 hover:bg-zinc-100 text-zinc-500 hover:text-zinc-900 rounded-lg flex items-center justify-center transition-colors cursor-pointer"
              aria-label={tr3('إغلاق السلة', 'Sepeti Kapat', 'Close Cart')}
            >
              <i className="fas fa-times text-sm"></i>
            </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 custom-scrollbar">
            {cart.length === 0 ? (
                <div className="py-16 flex flex-col items-center justify-center text-zinc-400 space-y-4 text-center">
                    <i className="fas fa-shopping-bag text-4xl text-zinc-300"></i>
                    <p className="text-sm text-zinc-600 font-medium">{tr3('السلة فارغة حالياً', 'Sepetiniz boş', 'Your cart is empty')}</p>
                    <button type="button" onClick={onClose} className="text-orange-600 font-semibold hover:underline text-sm cursor-pointer">
                        {tr3('تصفح المنتجات', 'Ürünlere Göz At', 'Browse Products')}
                    </button>
                </div>
            ) : (
                <div className="space-y-3">
                    {cart?.map((item) => {
                        const matchingProduct = PRODUCTS_DB.find(p => p.id === item.productId);
                        return (
                            <div 
                                key={item.id} 
                                onClick={() => {
                                    if (matchingProduct && onOpenModal) {
                                        onOpenModal(matchingProduct);
                                        onClose();
                                    }
                                }}
                                className={`flex gap-3.5 bg-zinc-50/70 p-3.5 rounded-xl border border-zinc-200/80 relative group transition-colors duration-150 ${matchingProduct ? 'cursor-pointer hover:border-zinc-300 hover:bg-white' : ''}`}
                            >
                                <div className="w-16 h-16 rounded-lg bg-white overflow-hidden shrink-0 border border-zinc-200/80 relative">
                                    <img 
                                        src={getSafeImageSrc(item.image)} 
                                        alt="" 
                                        onError={handleImageError}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover" loading="lazy" decoding="async"  width={400} height={400}/>
                                </div>
                                <div className="flex-1 min-w-0 pe-6">
                                    <h4 title={item.productName} className="font-semibold text-zinc-900 text-sm line-clamp-1 leading-snug group-hover:text-orange-600 transition-colors">{item.productName}</h4>
                                    <div className="text-xs text-zinc-500 mt-1 space-y-0.5">
                                        {item.variantName && <span title={item.variantName} className="text-zinc-600 font-medium block truncate">{item.variantName}</span>}
                                        {item.width && item.height && (
                                            <span dir="ltr" className="block font-mono tabular-nums text-[11px] text-zinc-500">
                                                {item.width}×{item.height} cm
                                            </span>
                                        )}
                                        {item.fileName && <span title={item.fileName} className="block text-orange-600 truncate"><i className="fas fa-paperclip me-1"></i>{item.fileName}</span>}
                                    </div>
                                    <div className="flex justify-between items-center mt-3 pt-2 border-t border-zinc-200/70">
                                        <div className="flex items-center gap-1 bg-white rounded-lg p-0.5 border border-zinc-200">
                                            {updateCartQuantity && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        updateCartQuantity(item.id, Math.max(1, (item.quantity || 1) - 1));
                                                    }}
                                                    className="w-6 h-6 rounded-md flex items-center justify-center hover:bg-zinc-100 text-zinc-700 text-xs font-bold transition-colors cursor-pointer"
                                                    title={tr3('تقليل الكمية', 'Miktarı Azalt', 'Decrease Quantity')}
                                                >
                                                    -
                                                </button>
                                            )}
                                            <span className="text-xs font-semibold px-2 min-w-[24px] text-center text-zinc-900 font-mono tabular-nums">
                                                {item.quantity}
                                            </span>
                                            {updateCartQuantity && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        updateCartQuantity(item.id, (item.quantity || 1) + 1);
                                                    }}
                                                    className="w-6 h-6 rounded-md flex items-center justify-center hover:bg-zinc-100 text-zinc-700 text-xs font-bold transition-colors cursor-pointer"
                                                    title={tr3('زيادة الكمية', 'Miktarı Artır', 'Increase Quantity')}
                                                >
                                                    +
                                                </button>
                                            )}
                                        </div>
                                        <span dir="ltr" className="font-bold text-zinc-950 text-sm font-mono tabular-nums inline-block">{formatPrice((item.unitPrice || item.price) * (item.quantity || 1))}</span>
                                    </div>
                                </div>
                                <button 
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setConfirmDeleteId(item.id);
                                    }}
                                    className="absolute top-3 end-3 text-zinc-400 hover:text-red-600 transition-colors p-1 cursor-pointer"
                                    aria-label={tr3('حذف المنتج', 'Ürünü Sil', 'Delete Item')}
                                >
                                    <i className="fas fa-trash-alt text-xs"></i>
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>

        {cart.length > 0 && (
            <div className="p-5 border-t border-zinc-200 bg-zinc-50 space-y-3">
                <div className="flex justify-between items-center text-base font-bold text-zinc-900 pb-1">
                    <span>{tr3('المجموع:', 'Toplam:', 'Subtotal:')}</span>
                    <span dir="ltr" className="text-zinc-950 font-extrabold font-mono tabular-nums inline-block">{formatPrice(totalAmount)}</span>
                </div>
                <button 
                    type="button"
                    onClick={handleCheckout}
                    className="w-full bg-orange-600 hover:bg-orange-700 text-white py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                    <span>{tr3('متابعة إتمام الطلب', 'Sepeti Onayla', 'Proceed to Checkout')}</span>
                </button>
                <button 
                    type="button"
                    onClick={clearCart}
                    className="w-full text-zinc-500 hover:text-red-600 text-xs font-medium py-1 transition-colors cursor-pointer"
                >
                    {tr3('إفراغ السلة', 'Sepeti Temizle', 'Clear Cart')}
                </button>
            </div>
        )}
      </div>

      {confirmDeleteId && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-[5000] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 max-w-xs w-full text-center shadow-2xl animate-scale-in text-slate-800">
            <div className="w-14 h-14 bg-red-50 text-red-500 rounded-full flex items-center justify-center text-xl mx-auto mb-4">
              <i className="fas fa-exclamation-triangle"></i>
            </div>
            <h3 className="text-sm font-black text-slate-800 mb-1.5">
              {tr3('تأكيد الحذف من السلة', 'Sepetten Çıkarma Onayı', 'Confirm Item Removal')}
            </h3>
            <p className="text-xs text-slate-500 mb-6 leading-relaxed">
              {tr3(
                'هل أنت متأكد من رغبتك في حذف هذا المنتج من سلة المشتريات؟ لا يمكن التراجع عن هذا الإجراء.',
                'Bu ürünü sepetinizden kaldırmak istediğinize emin misiniz?',
                'Are you sure you want to remove this item from your shopping cart?'
              )}
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  removeFromCart(confirmDeleteId);
                  setConfirmDeleteId(null);
                }}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white font-black text-xs py-3 rounded-xl transition cursor-pointer"
              >
                {tr3('نعم، حذف', 'Evet, Kaldır', 'Yes, Delete')}
              </button>
              <button
                onClick={() => setConfirmDeleteId(null)}
                className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs py-3 rounded-xl transition cursor-pointer"
              >
                {tr3('تراجع', 'Vazgeç', 'Cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default React.memo(CartDrawer);
