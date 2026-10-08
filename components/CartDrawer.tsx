
import React, { useState } from 'react';
import { Lang, CartItem, Order, User, Product } from '../types';
import { CONTACT_INFO, PRODUCTS_DB } from '../constants';
import { useCurrency } from '../CurrencyContext';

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
    e.currentTarget.src = "https://placehold.co/600x400/f1f5f9/1e3a8a?text=Foto+Alaa";
    e.currentTarget.onerror = null;
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[999999] flex justify-end">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity" onClick={onClose}></div>
      
      {/* Drawer */}
      <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col animate-slide-in-right">
        <div className="p-4 bg-blue-900 text-white flex justify-between items-center shadow-md">
            <h2 className="font-bold text-lg flex items-center gap-2">
                <i className="fas fa-shopping-cart"></i>
                {tr3('سلة المشتريات', 'Sepetim', 'My Cart')} 
                <span className="bg-white/20 text-sm px-2 py-0.5 rounded-full">{cart.length}</span>
            </h2>
            <button 
              onClick={onClose} 
              className="hover:bg-white/10 p-2 rounded-full transition cursor-pointer"
              aria-label={tr3('إغلاق السلة', 'Sepeti Kapat', 'Close Cart')}
            >
              <i className="fas fa-times text-xl"></i>
            </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
            {cart.length === 0 ? (
                <div className="py-12 flex flex-col items-center justify-center text-gray-400 space-y-4 text-center">
                    <i className="fas fa-shopping-basket text-6xl opacity-30"></i>
                    <p>{tr3('السلة فارغة', 'Sepetiniz boş', 'Your cart is empty')}</p>
                    <button onClick={onClose} className="text-blue-600 font-bold hover:underline text-sm">
                        {tr3('تصفح المنتجات 🔍', 'Ürünlere Göz At 🔍', 'Browse Products 🔍')}
                    </button>
                </div>
            ) : (
                <div className="space-y-4">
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
                                className={`flex gap-3 bg-gray-50 p-3 rounded-xl border border-gray-100 shadow-sm relative group transition-all duration-300 hover:shadow-md ${matchingProduct ? 'cursor-pointer hover:border-blue-200 hover:bg-blue-50/20' : ''}`}
                            >
                                <div className="w-16 h-16 rounded-lg bg-white overflow-hidden shrink-0 border relative">
                                    <img 
                                        src={item.image} 
                                        alt="" 
                                        onError={handleImageError}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover group-hover:scale-105 transition duration-500" loading="lazy" decoding="async" />
                                    {matchingProduct && (
                                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/5 flex items-center justify-center transition duration-300">
                                            <i className="fas fa-search-plus text-white text-xs opacity-0 group-hover:opacity-100 transition duration-300"></i>
                                        </div>
                                    )}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h4 className="font-bold text-gray-800 text-sm line-clamp-1 group-hover:text-blue-600 transition">{item.productName}</h4>
                                    <div className="text-xs text-gray-500 mt-1 space-y-0.5">
                                        {item.variantName && <span className="text-blue-600 font-medium block truncate">{item.variantName}</span>}
                                        {item.width && item.height && (
                                            <span className="block font-mono text-[10px] text-gray-600">
                                                {item.width}x{item.height} cm
                                            </span>
                                        )}
                                        {item.fileName && <span className="block text-blue-600 truncate"><i className="fas fa-paperclip"></i> {item.fileName}</span>}
                                    </div>
                                    <div className="flex justify-between items-center mt-2.5 pt-1.5 border-t border-slate-100">
                                        <div className="flex items-center gap-1.5 bg-slate-100 rounded-lg p-0.5 border border-slate-200">
                                            {updateCartQuantity && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        updateCartQuantity(item.id, Math.max(1, (item.quantity || 1) - 1));
                                                    }}
                                                    className="w-5 h-5 rounded flex items-center justify-center bg-white hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer shadow-2xs"
                                                    title={tr3('تقليل الكمية', 'Miktarı Azalt', 'Decrease Quantity')}
                                                >
                                                    -
                                                </button>
                                            )}
                                            <span className="text-xs font-bold px-1.5 min-w-[20px] text-center text-slate-800 font-mono">
                                                {item.quantity}
                                            </span>
                                            {updateCartQuantity && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        updateCartQuantity(item.id, (item.quantity || 1) + 1);
                                                    }}
                                                    className="w-5 h-5 rounded flex items-center justify-center bg-white hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer shadow-2xs"
                                                    title={tr3('زيادة الكمية', 'Miktarı Artır', 'Increase Quantity')}
                                                >
                                                    +
                                                </button>
                                            )}
                                        </div>
                                        <span className="font-bold text-green-700 text-sm">{formatPrice((item.unitPrice || item.price) * (item.quantity || 1))}</span>
                                    </div>
                                </div>
                                <button 
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setConfirmDeleteId(item.id);
                                    }}
                                    className="absolute top-2 right-2 text-gray-300 hover:text-red-500 transition p-1 cursor-pointer"
                                    aria-label={tr3('حذف المنتج', 'Ürünü Sil', 'Delete Item')}
                                >
                                    <i className="fas fa-trash-alt"></i>
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>

        {cart.length > 0 && (
            <div className="p-4 border-t bg-gray-50 space-y-4">
                <div className="space-y-1 bg-white p-3.5 rounded-xl border border-gray-100 shadow-xs">
                    <div className="flex justify-between text-xs text-gray-500 font-medium">
                        <span>{tr3('المجموع بدون ضريبة:', 'KDV Hariç Tutar:', 'Subtotal excl. VAT:')}</span>
                        <span className="font-mono">{formatPrice(Math.round(totalAmount / 1.20))}</span>
                    </div>
                    <div className="flex justify-between text-xs text-gray-500 font-medium">
                        <span>{tr3('ضريبة القيمة المضافة (20% KDV):', 'Katma Değer Vergisi (%20 KDV):', 'VAT (20% KDV):')}</span>
                        <span className="font-mono">{formatPrice(totalAmount - Math.round(totalAmount / 1.20))}</span>
                    </div>
                    <div className="flex justify-between items-center text-base font-bold text-gray-800 border-t pt-1.5 mt-1">
                        <span>{tr3('الإجمالي شامل الضريبة:', 'KDV Dahil Toplam:', 'Total incl. VAT:')}</span>
                        <span className="text-green-700">{formatPrice(totalAmount)}</span>
                    </div>
                </div>
                <button 
                    onClick={handleCheckout}
                    className="w-full bg-orange-500 hover:bg-orange-600 text-white py-3.5 rounded-xl font-bold flex items-center justify-center gap-2 shadow-lg hover:shadow-orange-200 transition animate-pulse-once"
                >
                    <i className="fas fa-shopping-cart text-base animate-bounce"></i>
                    {tr3('تأكيد عربة التسوق 🛒', 'Sepeti Onayla 🛒', 'Proceed to Checkout 🛒')}
                </button>
                <button 
                    onClick={clearCart}
                    className="w-full text-gray-400 hover:text-red-500 text-xs font-medium"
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
