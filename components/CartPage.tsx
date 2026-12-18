import React, { useState, useEffect, useMemo, useRef } from 'react';
import { CartItem, Product, Lang, User, Coupon } from '../types';
import { PRODUCTS_DB } from '../constants';
import { semanticSearchProducts } from '../searchUtils';
import { saveSharedCollectionToFirestore, signInWithGoogleAuth, saveCartToFirestore, getCouponByCode } from '../firebaseService';
import { useCurrency } from '../CurrencyContext';
import { calculateCommercialShipping, useCommercialSettings } from '../utils/commercialLogic';
import { recalculateOrderSecurity, calculateSecureCouponDiscount } from '../utils/priceSecurity';
import { getProductDefaultImage, getSafeImageSrc } from '../utils/productImageHelper';
import { formatUnitsLtr, getProductName } from '../translations';

interface CartPageProps {
  lang: Lang;
  cart: CartItem[];
  setCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
  removeFromCart: (itemId: string) => void;
  clearCart: () => void;
  setPage: (p: string) => void;
  addToCart: (item: CartItem) => void;
  onOpenProductModal?: (product: Product) => void;
  onOpenOptionModal?: (product: Product) => void;
  simulateAbandonedHours?: boolean;
  setSimulateAbandonedHours?: (val: boolean) => void;
  currentUser?: User | null;
}

export const CartPage: React.FC<CartPageProps> = React.memo(({
  lang,
  cart = [],
  setCart,
  removeFromCart,
  clearCart,
  setPage,
  addToCart,
  onOpenProductModal,
  currentUser,
}) => {
  const isAr = lang === 'ar';
  const { formatPrice } = useCurrency();

  // 💎 Master Commercial Settings Dynamic Sync (Admin Controlled in Firestore)
  const { settings: commercialSettings } = useCommercialSettings();

  const [couponCode, setCouponCode] = useState(() => {
    try {
      return sessionStorage.getItem('alaa_checkout_coupon') || '';
    } catch (_) {
      return '';
    }
  });
  const [appliedCouponObj, setAppliedCouponObj] = useState<Coupon | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [discountPercent, setDiscountPercent] = useState(0);
  const [flatDiscount, setFlatDiscount] = useState(0);
  const [couponError, setCouponError] = useState('');
  const [couponSuccess, setCouponSuccess] = useState('');

  // Share Cart / Named Collections State
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareSelectedIds, setShareSelectedIds] = useState<string[]>([]);
  const [collectionName, setCollectionName] = useState('');
  const [isSavingCollection, setIsSavingCollection] = useState(false);
  const [savedCollectionId, setSavedCollectionId] = useState<string | null>(null);
  const [copiedShareToast, setCopiedShareToast] = useState(false);
  const [showInvoiceDetailsDrawer, setShowInvoiceDetailsDrawer] = useState(false);

  const [showCouponInput, setShowCouponInput] = useState(false);

  // Quick Add Product State & Logic
  const [quickAddSearch, setQuickAddSearch] = useState('');
  const [quickAddDropdownOpen, setQuickAddDropdownOpen] = useState(false);
  const [quickAddToastMessage, setQuickAddToastMessage] = useState<string | null>(null);
  const quickAddRef = useRef<HTMLDivElement>(null);

  const handleProceedToCheckout = () => {
    try {
      const activeCode = (appliedCouponObj?.code || '').trim().toUpperCase();
      if (activeCode) {
        sessionStorage.setItem('alaa_checkout_coupon', activeCode);
      } else {
        sessionStorage.removeItem('alaa_checkout_coupon');
      }
    } catch (_) {}

    if (!currentUser) {
      setPage('profile');
      return;
    }
    setPage('checkout');
  };

  // Close Quick Add dropdown when clicking outside (always called before any conditional return)
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (quickAddRef.current && !quickAddRef.current.contains(event.target as Node)) {
        setQuickAddDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const quickAddFilteredProducts = useMemo(() => {
    const q = quickAddSearch.trim();
    if (!q) return [];
    return semanticSearchProducts(q, lang).slice(0, 8);
  }, [quickAddSearch, lang]);

  // Listen for global share cart trigger from Navbar (always called before any conditional return)
  useEffect(() => {
    const handleOpenShare = () => {
      if (cart.length > 0) {
        setShareSelectedIds(cart.map(i => i.id));
        setShowShareModal(true);
      }
    };
    window.addEventListener('alaa-open-share-cart', handleOpenShare);
    return () => window.removeEventListener('alaa-open-share-cart', handleOpenShare);
  }, [cart]);

  // If user is not logged in, show Guest Login Prompt Card
  if (!currentUser) {
    return (
      <div className="container mx-auto max-w-xl px-4 py-12 md:py-20 text-start">
        <div className="bg-white rounded-2xl p-6 sm:p-8 border border-zinc-200 space-y-6 text-center">
          <div className="w-16 h-16 bg-zinc-100 text-zinc-900 rounded-2xl flex items-center justify-center text-2xl mx-auto">
            <i className="fas fa-shopping-basket"></i>
          </div>
          <div className="space-y-2">
            <h2 className="text-lg sm:text-xl font-extrabold text-zinc-950">
              {lang === 'ar' ? 'تسجيل الدخول مطلوب لعرض السلة' : lang === 'en' ? 'Log In Required to View Cart' : 'Giriş Yapmanız Gerekiyor'}
            </h2>
            <p className="text-xs text-zinc-500 leading-relaxed max-w-md mx-auto">
              {lang === 'ar' 
                ? 'سلة المشتريات مرتبطة بحسابك لحفظ منتجاتك ومقاساتك ومتابعة الطلبات بسهولة.' 
                : lang === 'en'
                  ? 'Your shopping cart is linked to your account so your print specs and orders stay saved.'
                  : 'Ürün ölçülerinizin ve siparişlerinizin kaybolmaması için lütfen giriş yapın.'}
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
            className="w-full bg-white hover:bg-zinc-50 text-zinc-900 border border-zinc-300 hover:border-zinc-900 font-bold text-xs sm:text-sm py-3.5 px-6 rounded-xl transition duration-200 flex items-center justify-center gap-3 cursor-pointer"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
            </svg>
            <span>{lang === 'ar' ? 'تسجيل الدخول بواسطة Google' : lang === 'en' ? 'Sign In with Google' : 'Google ile Giriş Yap'}</span>
          </button>
        </div>
      </div>
    );
  }

  const handleQuickAddProduct = (product: Product) => {
    const defaultVariant = product.variants && product.variants.length > 0 ? product.variants[0] : null;
    const unitPrice = defaultVariant?.price || product.price || 150;

    const displayTitle = getProductName(product, lang);
    const newItem: CartItem = {
      id: `${product.id}-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      productId: product.id,
      productName: displayTitle,
      variantName: defaultVariant ? formatUnitsLtr(isAr ? defaultVariant.nameAr : (lang === 'en' ? ((defaultVariant as any).nameEn || defaultVariant.nameTr) : defaultVariant.nameTr)) : undefined,
      price: unitPrice,
      quantity: 1,
      image: product.image,
      isCustomizationPending: true,
    };

    addToCart(newItem);
    setQuickAddSearch('');
    setQuickAddDropdownOpen(false);

    const msg = isAr 
      ? `تمت إضافة "${displayTitle}" إلى السلة بنجاح` 
      : `"${displayTitle}" sepetinize eklendi`;
    setQuickAddToastMessage(msg);
    setTimeout(() => setQuickAddToastMessage(null), 3000);
  };

  // Cart total math using unified pricing, shipping & coupon engine
  const selectedCartItems = (cart || []).filter(item => item && item.selected !== false);
  const cartRecalc = (() => {
    if (selectedCartItems.length === 0) {
      const emptyShip = calculateCommercialShipping(0, commercialSettings, false);
      return {
        subtotal: 0,
        discountAmount: 0,
        deliveryFee: 0,
        isFreeShipping: true,
        freeShippingThreshold: emptyShip.threshold,
        remainingForFreeShipping: emptyShip.remainingForFreeShipping,
        finalTotal: 0,
        itemsSummary: [] as { productId: string; totalPrice: number; catId?: number }[],
      };
    }
    try {
      const res = recalculateOrderSecurity(
        selectedCartItems,
        PRODUCTS_DB,
        appliedCouponObj,
        0,
        0,
        commercialSettings
      );
      return {
        subtotal: res.subtotal,
        discountAmount: res.discountAmount,
        deliveryFee: res.deliveryFee,
        isFreeShipping: res.isFreeShipping,
        freeShippingThreshold: res.freeShippingThreshold,
        remainingForFreeShipping: res.remainingForFreeShipping,
        finalTotal: res.finalTotal,
        itemsSummary: res.verifiedItems.map((vi) => {
          const matched = PRODUCTS_DB.find((p) => p.id === vi.productId || p.sku === vi.productId);
          return {
            productId: vi.productId,
            totalPrice: Number(vi.totalPrice ?? vi.price) || 0,
            catId: matched?.catId,
          };
        }),
      };
    } catch (_) {
      // Safe UI fallback if a custom/live-only product isn't in static PRODUCTS_DB yet (Checkout validates via /api/recalculate-order)
      const fallbackItemsSummary = selectedCartItems.map((item) => {
        const qty = Math.max(1, Math.min(99999, Math.floor(Number(item.quantity) || 1)));
        const match = PRODUCTS_DB.find((p) => p.id === item.productId || p.sku === item.productId);
        const unitPrice =
          typeof item.unitPrice === 'number' && item.unitPrice > 0
            ? item.unitPrice
            : typeof item.price === 'number' && item.price > 0
              ? item.price
              : match?.price || 0;
        return {
          productId: item.productId,
          totalPrice: unitPrice * qty,
          catId: match?.catId,
        };
      });
      const fallbackSubtotal = fallbackItemsSummary.reduce((sum, i) => sum + i.totalPrice, 0);
      const allExplicitlyFree = selectedCartItems.every((item) => {
        const match = PRODUCTS_DB.find((p) => p.id === item.productId || p.sku === item.productId);
        return match?.freeShipping === true;
      });
      const ship = calculateCommercialShipping(fallbackSubtotal, commercialSettings, allExplicitlyFree);
      const fallbackDiscount = calculateSecureCouponDiscount(appliedCouponObj, fallbackSubtotal, fallbackItemsSummary);
      return {
        subtotal: fallbackSubtotal,
        discountAmount: fallbackDiscount,
        deliveryFee: ship.shippingFee,
        isFreeShipping: ship.isFreeShipping,
        freeShippingThreshold: ship.threshold,
        remainingForFreeShipping: ship.remainingForFreeShipping,
        finalTotal: Math.max(0, fallbackSubtotal - fallbackDiscount + ship.shippingFee),
        itemsSummary: fallbackItemsSummary,
      };
    }
  })();

  const subtotal = cartRecalc.subtotal;
  const freeShippingThreshold = cartRecalc.freeShippingThreshold;
  const isFreeShipping = cartRecalc.isFreeShipping;
  const remainingForFreeShipping = cartRecalc.remainingForFreeShipping;
  const shippingCost = selectedCartItems.length === 0 ? 0 : cartRecalc.deliveryFee;

  // Coupon application logic (strictly real Firestore/Server validation + scope === 'product_group')
  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setCouponError('');
    setCouponSuccess('');
    const code = couponCode.trim().toUpperCase();

    if (!code) return;

    try {
      const matched = await getCouponByCode(code, subtotal);
      if (!matched || !matched.isActive) {
        setCouponError(isAr ? 'هذا الكود غير صالح أو منتهي الصلاحية' : 'Geçersiz veya süresi dolmuş kupon kodu');
        setAppliedCouponObj(null);
        setDiscountPercent(0);
        setFlatDiscount(0);
        try { sessionStorage.removeItem('alaa_checkout_coupon'); } catch (_) {}
        return;
      }

      if (matched.minOrderAmount && subtotal < matched.minOrderAmount) {
        setCouponError(isAr 
          ? `الحد الأدنى للطلب لاستخدام الكوبون هو ${matched.minOrderAmount} TL` 
          : `Kuponu kullanmak için minimum sipariş tutarı ${matched.minOrderAmount} TL'dir`);
        setAppliedCouponObj(null);
        setDiscountPercent(0);
        setFlatDiscount(0);
        try { sessionStorage.removeItem('alaa_checkout_coupon'); } catch (_) {}
        return;
      }

      const computedScopedDiscount = calculateSecureCouponDiscount(matched, subtotal, cartRecalc.itemsSummary);
      if (computedScopedDiscount <= 0) {
        setCouponError(
          isAr
            ? 'هذا الكوبون لا ينطبق على المنتجات المختارة في السلة'
            : 'Bu kupon sepetinizdeki seçili ürünler için geçerli değil'
        );
        setAppliedCouponObj(null);
        setDiscountPercent(0);
        setFlatDiscount(0);
        try { sessionStorage.removeItem('alaa_checkout_coupon'); } catch (_) {}
        return;
      }

      setAppliedCouponObj(matched);
      try {
        sessionStorage.setItem('alaa_checkout_coupon', matched.code || code);
      } catch (_) {}

      if (matched.discountType === 'fixed' && matched.discountAmount) {
        setFlatDiscount(computedScopedDiscount);
        setDiscountPercent(0);
        setCouponSuccess(isAr ? `تم تطبيق الكوبون (${computedScopedDiscount} TL خصم مباشر)` : `Kupon uygulandı (${computedScopedDiscount} TL İndirim)`);
      } else if (matched.discountPercent) {
        setDiscountPercent(matched.discountPercent);
        setFlatDiscount(0);
        setCouponSuccess(isAr ? `تم تطبيق الكوبون (${matched.discountPercent}% خصم — ${computedScopedDiscount} TL)` : `Kupon uygulandı (%${matched.discountPercent} İndirim — ${computedScopedDiscount} TL)`);
      }
    } catch {
      setCouponError(isAr ? 'هذا الكود غير صالح أو منتهي الصلاحية' : 'Geçersiz veya süresi dolmuş kupon kodu');
      setAppliedCouponObj(null);
      setDiscountPercent(0);
      setFlatDiscount(0);
    }
  };

  const discountAmount = appliedCouponObj
    ? cartRecalc.discountAmount
    : Math.round((subtotal * discountPercent) / 100) + flatDiscount;
  const finalTotalWithTaxAndShipping = Math.max(0, subtotal - discountAmount + shippingCost);
  // Safe alias for finalPrice in CartPage scope
  const finalPrice = finalTotalWithTaxAndShipping;

  // Update item quantity safely
  const updateQuantity = (itemId: string, newQty: number) => {
    const safeQty = Math.max(1, Math.floor(Number(newQty) || 1));
    if (newQty <= 0) {
      removeFromCart(itemId);
      return;
    }
    setCart(prev => {
      const updatedCart = (prev || []).map(item => {
        if (item && item.id === itemId) {
          const matched = PRODUCTS_DB.find(p => p.id === item.productId);
          const fallbackUnitPrice = matched?.price || 150;
          const unitPrice = (typeof item.unitPrice === 'number' && item.unitPrice > 0)
            ? item.unitPrice
            : (typeof item.price === 'number' && item.price > 0 ? item.price : fallbackUnitPrice);
          
          return {
            ...item,
            quantity: safeQty,
            unitPrice: unitPrice,
            price: unitPrice, // ALWAYS store unit price
            totalPrice: unitPrice * safeQty
          };
        }
        return item;
      }).filter(Boolean) as CartItem[];
      
      localStorage.setItem('alaa_cart', JSON.stringify(updatedCart));
      if (currentUser && currentUser.id) {
        saveCartToFirestore(currentUser.id, updatedCart).catch(console.error);
      }
      return updatedCart;
    });
  };

  // Share Collection Logic
  const handleShareCollection = async (shareType: 'whatsapp' | 'copy') => {
    const itemsToShare = cart.filter(i => shareSelectedIds.includes(i.id));
    if (itemsToShare.length === 0) return;

    const userName = currentUser?.name || (isAr ? 'عميل علاء ريكلام' : 'Alaa Reklam Müşterisi');
    const finalNote = collectionName.trim();
    const defaultTitle = isAr ? 'عروض أسعار ومستلزمات' : 'Teklif Koleksiyonu';

    let colId = savedCollectionId;

    if (!colId) {
      setIsSavingCollection(true);
      try {
        const totalAmt = itemsToShare.reduce((s, i) => s + (i.price || 0), 0);
        colId = await saveSharedCollectionToFirestore({
          name: finalNote || defaultTitle,
          creatorName: userName,
          creatorId: currentUser?.id || 'guest',
          items: itemsToShare,
          createdAt: new Date().toISOString(),
          totalAmount: totalAmt,
        });
        setSavedCollectionId(colId);
      } catch (err) {
        console.error("Error creating shared collection:", err);
      } finally {
        setIsSavingCollection(false);
      }
    }

    const shareLink = colId 
      ? `${window.location.origin}${window.location.pathname}?share=${colId}`
      : window.location.href;

    let shareText = isAr
      ? `السلام عليكم، شارك معك ${userName} مجموعة منتجات من مطبعة علاء ريكلام.`
      : `Merhaba, ${userName} sizinle Alaa Reklam'dan bir ürün koleksiyonu paylaştı.`;

    if (finalNote) {
      shareText += isAr ? `\n📝 ملاحظة: ${finalNote}` : `\n📝 Not: ${finalNote}`;
    }

    shareText += isAr
      ? `\n\nيمكنك استعراض السلة والطلب مباشرة عبر الرابط:\n${shareLink}`
      : `\n\nÜrünleri ve fiyatları incelemek için tıkla:\n${shareLink}`;

    if (navigator.share) {
      navigator.share({
        title: finalNote || defaultTitle,
        text: shareText,
        url: shareLink
      }).catch(() => {
        navigator.clipboard.writeText(shareText);
        setCopiedShareToast(true);
        setTimeout(() => setCopiedShareToast(false), 3000);
      });
    } else {
      navigator.clipboard.writeText(shareText);
      setCopiedShareToast(true);
      setTimeout(() => setCopiedShareToast(false), 3000);
    }
  };

  return (
    <div className="w-full max-w-[1680px] mx-auto px-3 sm:px-5 lg:px-8 py-4 sm:py-8 font-sans pb-28 md:pb-12">

      {/* Guest Browsing Mode Banner */}
      {!currentUser && (
        <div className="mb-5 bg-amber-50 border-2 border-amber-300/80 rounded-2xl p-4 text-amber-950 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center font-black text-lg shrink-0 shadow-2xs">
              <i className="fas fa-user-lock"></i>
            </div>
            <div className="text-start">
              <h4 className="font-black text-amber-950 text-sm flex items-center gap-2">
                <span>{isAr ? 'وضع العرض والتصفح للزوار (غير مسجل الدخول)' : 'Ziyaretçi Önizleme Modu'}</span>
                <span className="px-2 py-0.5 rounded-md bg-amber-200 text-amber-900 font-bold text-[10px]">{isAr ? 'للعرض فقط' : 'Sadece İnceleme'}</span>
              </h4>
              <p className="text-[11px] font-semibold text-amber-800 mt-0.5 leading-relaxed">
                {isAr 
                  ? 'أنت تتصفح السلة كزائر. لإتمام الشراء والاحتفاظ بمنتجاتك وتتبع طلباتك، يرجى تسجيل الدخول أو إنشاء حساب جديد.' 
                  : 'Sepeti ziyaretçi olarak inceliyorsunuz. Siparişinizi tamamlamak için lütfen giriş yapın.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPage('profile')}
            className="w-full sm:w-auto px-5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-black text-xs rounded-xl shadow-2xs transition active:scale-95 cursor-pointer shrink-0 whitespace-nowrap flex items-center justify-center gap-2"
          >
            <i className="fas fa-sign-in-alt"></i>
            <span>{isAr ? 'تسجيل الدخول / حساب جديد' : 'Giriş Yap / Kaydol'}</span>
          </button>
        </div>
      )}
      
      {/* 1. CLEAN CART HEADER (Desktop only, mobile uses Navbar sticky header) */}
      <div className="hidden md:flex border-b border-zinc-200 pb-4 mb-6 justify-between items-center gap-4">
        <h1 className="text-xl md:text-2xl font-extrabold text-zinc-950 tracking-tight flex items-center gap-2">
          <span>{isAr ? `سلة مشترياتي (${cart.length} منتجات)` : `Sepetim (${cart.length} Ürün)`}</span>
        </h1>

        {/* Share Button */}
        {cart.length > 0 && (
          <button 
            type="button"
            onClick={() => {
              setShareSelectedIds(cart.map(i => i.id));
              setShowShareModal(true);
            }}
            className="w-9 h-9 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-700 flex items-center justify-center transition cursor-pointer"
            title={isAr ? 'مشاركة السلة' : 'Sepeti Paylaş'}
          >
            <i className="fas fa-share-alt text-sm text-zinc-700"></i>
          </button>
        )}
      </div>

      {/* 2. MINIMALIST QUICK ADD PRODUCT SEARCH BAR */}
      <div ref={quickAddRef} className="relative mt-3 md:mt-0 mb-6 z-30">
        <div className="relative flex items-center bg-white border border-zinc-200 hover:border-zinc-300 focus-within:border-zinc-900 rounded-xl px-3.5 py-2.5 transition duration-200">
          <i className="fas fa-search text-zinc-400 text-xs me-2.5 shrink-0"></i>
          <input
            type="text"
            value={quickAddSearch}
            onChange={(e) => {
              setQuickAddSearch(e.target.value);
              setQuickAddDropdownOpen(true);
            }}
            onFocus={() => {
              if (quickAddSearch.trim().length > 0) {
                setQuickAddDropdownOpen(true);
              }
            }}
            placeholder={
              isAr
                ? 'اكتب اسم المنتج أو رمزه للإضافة السريعة...'
                : 'Hızlı eklemek için ürün adı veya kodu yazın...'
            }
            className="w-full text-xs md:text-sm text-zinc-900 placeholder-zinc-400 bg-transparent outline-none font-medium"
          />
          {quickAddSearch ? (
            <button
              type="button"
              onClick={() => {
                setQuickAddSearch('');
                setQuickAddDropdownOpen(false);
              }}
              className="text-zinc-400 hover:text-zinc-700 text-xs px-1.5 cursor-pointer shrink-0"
            >
              <i className="fas fa-times"></i>
            </button>
          ) : (
            <span className="text-[10px] font-bold text-orange-600 bg-orange-50 border border-orange-200/80 px-2 py-0.5 rounded-md shrink-0 flex items-center gap-1.5">
              <i className="fas fa-plus text-[10px]"></i>
              <span>{isAr ? 'إضافة' : 'Ekle'}</span>
            </span>
          )}
        </div>

        {/* DROPDOWN RESULTS */}
        {quickAddDropdownOpen && quickAddSearch.trim().length > 0 && (
          <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-zinc-200 rounded-xl shadow-lg z-50 max-h-72 overflow-y-auto divide-y divide-zinc-100 animate-fade-in custom-scrollbar">
            {quickAddFilteredProducts.length > 0 ? (
              quickAddFilteredProducts.map((p) => (
                <div
                  key={p.id}
                  onClick={() => handleQuickAddProduct(p)}
                  className="flex items-center justify-between p-3 hover:bg-zinc-50 transition cursor-pointer group gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={getProductDefaultImage(p)}
                      alt={getProductName(p, lang)}
                      className="w-10 h-10 object-cover rounded-lg border border-zinc-200/80 bg-[#fafafa] shrink-0" loading="lazy" decoding="async"  width={40} height={40}/>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-zinc-900 group-hover:text-orange-600 transition truncate">
                        {getProductName(p, lang)}
                      </p>
                      <p className="text-[10px] text-zinc-500 font-medium truncate">
                        {p.id} • {isAr ? (p.pricingMode === 'area' ? 'حسب المساحة' : 'بالقطعة') : (p.pricingMode === 'area' ? 'm² bazlı' : 'Adet')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="text-xs font-bold tabular-nums text-zinc-950">
                      {(p.price || 150).toLocaleString('en-US')}{''} ₺
                    </span>
                    <button
                      type="button"
                      className="bg-zinc-950 group-hover:bg-orange-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg transition duration-200 flex items-center gap-1 cursor-pointer"
                    >
                      <i className="fas fa-plus text-[10px]"></i>
                      <span className="hidden sm:inline">{isAr ? 'إضافة' : 'Ekle'}</span>
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <div className="p-4 text-center text-xs text-zinc-400 font-medium">
                {isAr ? 'لم نجد أي منتج يطابق بحثك' : 'Aramanızla eşleşen ürün bulunamadı'}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8 items-start">
        
        {/* LEFT COLUMN: Cart Items */}
        <div className="lg:col-span-2 space-y-4">
          
          <div className="w-full space-y-3">
            
            {cart.length === 0 ? (
              <div className="py-12 text-center bg-white rounded-2xl border border-zinc-200 p-6">
                <div className="w-14 h-14 bg-zinc-100 text-zinc-400 rounded-2xl flex items-center justify-center text-xl mx-auto mb-4">
                  <i className="fas fa-shopping-basket"></i>
                </div>
                <p className="text-sm font-bold text-zinc-900">
                  {isAr ? 'سلة التسوق فارغة حالياً' : 'Sepetiniz şu anda boş'}
                </p>
                <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto leading-relaxed">
                  {isAr 
                    ? 'تصفح الكتالوج واختر المطبوعات أو اللوحات الإعلانية المناسبة لمشروعك.' 
                    : 'Kataloğumuzu inceleyerek işletmenize uygun baskı, etiket veya tabela ürününü seçebilirsiniz.'}
                </p>
                <button 
                  onClick={() => setPage('shop')} 
                  className="mt-5 bg-zinc-950 hover:bg-orange-600 text-white font-bold text-xs px-6 py-3 rounded-xl transition cursor-pointer inline-flex items-center gap-2"
                >
                  <span>{isAr ? 'تصفح كافة الأقسام والمنتجات' : 'Tüm Ürünleri İncele'}</span>
                  <i className={`fas ${isAr ? 'fa-arrow-left' : 'fa-arrow-right'} text-[11px]`}></i>
                </button>
              </div>
            ) : (
              <div className="space-y-3">


                {/* Select All Toggle Bar */}
                <div className="flex items-center justify-between bg-[#fafafa] border border-zinc-200 rounded-xl p-3 mb-3 text-xs font-semibold text-zinc-700">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cart.every(item => item.selected !== false)}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        const updatedCart = cart.map(item => ({ ...item, selected: checked }));
                        setCart(updatedCart);
                      }}
                      className="w-4 h-4 rounded border-zinc-300 text-orange-600 focus:ring-orange-500 cursor-pointer accent-orange-600"
                    />
                    <span>{isAr ? 'تحديد الكل' : 'Tümünü Seç'}</span>
                  </label>
                  <span className="text-zinc-500 font-medium text-[11px] tabular-nums">
                    {isAr ? `${selectedCartItems.length} من ${cart.length} محددة` : `${selectedCartItems.length} / ${cart.length} seçildi`}
                  </span>
                </div>

                {/* ITEM CARDS */}
                {cart.map((item) => {
                  const matchingProduct = PRODUCTS_DB.find(p => p.id === item.productId);
                  const resolvedItemImage = getSafeImageSrc(
                    item.image || (matchingProduct ? getProductDefaultImage(matchingProduct) : '')
                  );

                  // Clean integer quantity (default 1, up to 99999)
                  const displayQty = Math.max(1, Math.min(99999, Math.floor(Number(item.quantity) || 1)));

                  // Clean numeric price calculation (safeguards against scientific notation, 0, or corrupt numbers)
                  const rawItemPrice = Number(item.price);
                  const fallbackUnitPrice = matchingProduct?.price || 150;
                  let baseUnitPrice = fallbackUnitPrice;
                  if (rawItemPrice && isFinite(rawItemPrice) && rawItemPrice > 0 && (rawItemPrice / displayQty) < 100000) {
                    baseUnitPrice = rawItemPrice / displayQty;
                  }
                  const effectivePrice = Math.round(baseUnitPrice * displayQty);

                  return (
                    <div 
                      key={item.id} 
                      className="bg-white border border-zinc-200 hover:border-zinc-300 rounded-2xl p-3.5 sm:p-4.5 transition duration-200 text-start w-full overflow-hidden"
                    >
                      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 md:gap-4">
                        
                        {/* 1. RIGHT SIDE: Checkbox + Product Image + Info Column */}
                        <div className="flex items-start gap-3 flex-1 min-w-0 w-full md:w-auto">
                          {/* Checkbox */}
                          <input
                            type="checkbox"
                            checked={item.selected !== false}
                            onChange={() => {
                              const updatedCart = cart.map(c => 
                                c.id === item.id ? { ...c, selected: c.selected === false } : c
                              );
                              setCart(updatedCart);
                            }}
                            className="w-5 h-5 rounded-md border-zinc-300 text-orange-600 focus:ring-orange-500 cursor-pointer accent-orange-600 shrink-0 mt-2"
                          />

                          {/* Product Image (Fixed 80x80px = w-20 h-20) */}
                          <div 
                            onClick={() => matchingProduct && onOpenProductModal && onOpenProductModal(matchingProduct)}
                            className="w-20 h-20 bg-[#fafafa] rounded-xl overflow-hidden border border-zinc-200/80 shrink-0 relative cursor-pointer group"
                          >
                            <img 
                              src={resolvedItemImage} 
                              alt={item.productName} 
                              loading="lazy"
                              decoding="async"
                              width={80}
                              height={80}
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).src = getSafeImageSrc(
                                  matchingProduct ? getProductDefaultImage(matchingProduct) : ''
                                );
                              }}
                              className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                              referrerPolicy="no-referrer"
                            />
                          </div>

                          {/* Info Column (Title, Description/Specs, Badges) */}
                          <div className="flex-1 min-w-0 space-y-1">
                            {/* Product Name */}
                            <h3 
                              onClick={() => matchingProduct && onOpenProductModal && onOpenProductModal(matchingProduct)}
                              className="font-bold text-zinc-950 text-sm sm:text-base leading-snug hover:text-orange-600 transition cursor-pointer line-clamp-2"
                            >
                              {item.productName}
                            </h3>

                            {/* Short Description / Specs (Size, Material, Option) */}
                            {(item.variantName || (item.width && item.height)) ? (
                              <p className="text-xs text-zinc-500 font-medium line-clamp-1">
                                {item.variantName} {item.width && item.height ? `(${item.width}×${item.height} cm)` : ''}
                              </p>
                            ) : (
                              <p className="text-xs text-zinc-500 font-medium line-clamp-1">
                                {isAr ? 'خامة معتمدة وجودة طباعة دقيقة' : 'Kaliteli malzeme ve hassas baskı'}
                              </p>
                            )}

                            {/* Badges: Free Shipping & Shipping Time & Design Service */}
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              {item.designOption === 'request_service' ? (
                                <span className="bg-amber-50 text-amber-950 border border-amber-200 px-2 py-0.5 rounded-md font-bold text-[10px] flex items-center gap-1 shrink-0">
                                  <i className="fas fa-pen-nib text-[10px] text-amber-700"></i>
                                  <span>{isAr ? `خدمة تصميم العلاء (+${item.designFee || 150} ₺)` : `Alaa Tasarım Hizmeti (+${item.designFee || 150} ₺)`}</span>
                                </span>
                              ) : (
                                <span className="bg-zinc-100 text-zinc-700 border border-zinc-200 px-2 py-0.5 rounded-md font-semibold text-[10px] flex items-center gap-1 shrink-0">
                                  <i className="fas fa-file-upload text-[10px] text-zinc-500"></i>
                                  <span>{isAr ? 'تصميم جاهز (طباعة فقط)' : 'Hazır Tasarım (Sadece Baskı)'}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* 2. MIDDLE & LEFT SECTION: Quantity Counter (Center) + Trash Icon & Big Orange Price (Left) */}
                        <div className="flex items-center justify-between md:justify-end gap-3 md:gap-6 w-full md:w-auto pt-2.5 md:pt-0 border-t md:border-t-0 border-zinc-100 shrink-0">
                          
                          {/* CENTER: Quantity Counter (- number + in natural RTL/LTR order) */}
                          <div className="inline-flex items-center bg-[#fafafa] border border-zinc-200 rounded-xl p-1 gap-1.5 shrink-0">
                            <button 
                              type="button"
                              onClick={() => updateQuantity(item.id, displayQty - 1)}
                              className="w-8 h-8 bg-white hover:bg-zinc-100 text-zinc-900 rounded-lg flex items-center justify-center transition active:scale-95 cursor-pointer text-sm font-bold border border-zinc-200/80 shrink-0"
                              title={isAr ? 'إنقاص الكمية' : 'Azalt'}
                            >
                              −
                            </button>
                            <input
                              dir="ltr"
                              type="number"
                              min="1"
                              max="99999"
                              value={displayQty}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => {
                                const raw = e.target.value;
                                if (raw === '') {
                                  updateQuantity(item.id, 0);
                                  return;
                                }
                                const val = parseInt(raw, 10);
                                if (!isNaN(val)) {
                                  updateQuantity(item.id, Math.max(0, val));
                                }
                              }}
                              onBlur={(e) => {
                                const val = parseInt(e.target.value, 10);
                                if (isNaN(val) || val < 1) {
                                  updateQuantity(item.id, 1);
                                }
                              }}
                              className="w-16 sm:w-20 text-center text-zinc-950 tabular-nums font-bold text-sm bg-white border border-zinc-200 rounded-lg py-1 px-1 focus:outline-none focus:ring-2 focus:ring-orange-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none cursor-text select-all"
                            />
                            <button 
                              type="button"
                              onClick={() => updateQuantity(item.id, displayQty + 1)}
                              className="w-8 h-8 bg-white hover:bg-zinc-100 text-zinc-900 rounded-lg flex items-center justify-center transition active:scale-95 cursor-pointer text-sm font-bold border border-zinc-200/80 shrink-0"
                              title={isAr ? 'زيادة الكمية' : 'Artır'}
                            >
                              +
                            </button>
                          </div>

                          {/* LEFT: Trash Icon (Top) & Big Bold Price (Bottom) */}
                          <div className="flex flex-col items-end justify-between gap-1.5 shrink-0 text-end">
                            {/* Trash Icon */}
                            <button 
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="text-zinc-400 hover:text-red-600 hover:bg-red-50 w-8 h-8 rounded-xl flex items-center justify-center transition cursor-pointer border border-zinc-200 active:scale-95"
                              title={isAr ? 'حذف من السلة' : 'Sil'}
                            >
                              <i className="far fa-trash-alt text-xs"></i>
                            </button>

                            {/* Price in Prominent Editorial Font */}
                            <div dir="ltr" className="font-extrabold text-lg sm:text-xl text-zinc-950 tabular-nums leading-snug tracking-tight">
                              {formatPrice(effectivePrice)}
                            </div>
                          </div>

                        </div>

                      </div>
                    </div>
                  );
                })}

              </div>
            )}

          </div>

        </div>

        {/* RIGHT COLUMN: Order Summary & Coupon (Hidden on Mobile, Visible on Desktop md+) */}
        <div className="hidden md:block space-y-6">
          <div className="bg-[#fafafa] rounded-2xl border border-zinc-200 p-5 sm:p-6 sticky top-24 text-start">
            <h2 className="text-base font-extrabold text-zinc-950 border-b border-zinc-200 pb-3 mb-4">
              {isAr ? 'ملخص الفاتورة والطلب' : 'Sipariş Özeti'}
            </h2>

            {/* Price lines */}
            <div className="space-y-2.5 font-sans text-xs border-b border-zinc-200 pb-4 mb-4">
              <div className="flex justify-between text-zinc-600 font-medium">
                <span>{isAr ? 'المجموع الفرعي لمنتجاتك:' : 'Ürünler Toplamı:'}</span>
                <span dir="ltr" className="font-bold text-zinc-950 tabular-nums">{formatPrice(subtotal)}</span>
              </div>
              
              {discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700 font-bold bg-emerald-50 border border-emerald-200/80 px-2.5 py-1.5 rounded-lg">
                  <span>{isAr ? 'خصم الكوبون المطبق:' : 'Kupon İndirimi:'}</span>
                  <span dir="ltr" className="tabular-nums">-{formatPrice(discountAmount)}</span>
                </div>
              )}

              <div className="flex justify-between text-zinc-600 font-medium">
                <span>{isAr ? 'تكلفة التوصيل والشحن:' : 'Kargo ve Teslimat:'}</span>
                <span dir="ltr" className={`font-bold tabular-nums ${isFreeShipping && selectedCartItems.length > 0 ? 'text-emerald-600' : 'text-zinc-950'}`}>
                  {isFreeShipping && selectedCartItems.length > 0 ? (isAr ? 'مجاني (0 TL)' : 'Bedava (0 TL)') : formatPrice(shippingCost)}
                </span>
              </div>
            </div>

            {/* Total */}
            <div className="flex justify-between items-center mb-6 font-sans">
              <span className="text-sm font-extrabold text-zinc-950">{isAr ? 'المجموع الإجمالي الكلي:' : 'Ödenecek Tutar:'}</span>
              <div className="text-right">
                <span dir="ltr" className="text-xl font-extrabold text-orange-600 tabular-nums">{formatPrice(finalTotalWithTaxAndShipping || 0)}</span>
              </div>
            </div>

            {/* Coupon Code Collapsible Section */}
            {cart.length > 0 && (
              <div className="mb-6 font-sans">
                {!showCouponInput && !discountAmount ? (
                  <button
                    type="button"
                    onClick={() => setShowCouponInput(true)}
                    className="w-full bg-white hover:bg-zinc-50 border border-zinc-200 hover:border-zinc-300 rounded-xl py-2.5 px-4 text-center transition flex items-center justify-center gap-1.5 text-xs font-bold text-zinc-900 hover:text-orange-600 cursor-pointer"
                  >
                    <span className="text-sm font-bold">+</span>
                    <span>{isAr ? 'أدخل رمز الخصم' : 'İndirim Kuponu Gir'}</span>
                  </button>
                ) : (
                  <form onSubmit={handleApplyCoupon} className="bg-white border border-zinc-200 rounded-xl p-3 space-y-2">
                    <div className="flex justify-between items-center">
                      <label className="block text-[11px] font-bold text-zinc-800">
                        {isAr ? 'رمز الخصم' : 'Kupon Kodu'}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setShowCouponInput(false);
                          setCouponError('');
                        }}
                        className="text-[10px] text-zinc-400 hover:text-zinc-700 font-bold"
                      >
                        {isAr ? 'إغلاق ✕' : 'Kapat ✕'}
                      </button>
                    </div>
                    <div className="flex gap-2">
                      <input 
                        type="text" 
                        value={couponCode}
                        onChange={(e) => setCouponCode(e.target.value)}
                        placeholder={isAr ? "أدخل رمز الخصم" : "Kupon kodunu girin"}
                        className="flex-1 text-xs rounded-xl bg-[#fafafa] border border-zinc-200 px-3 py-2.5 focus:border-zinc-900 outline-none uppercase font-bold text-zinc-900 placeholder:text-zinc-400"
                      />
                      <button 
                        type="submit"
                        className="bg-zinc-950 hover:bg-orange-600 text-white font-bold text-xs px-4 py-2.5 rounded-xl transition cursor-pointer"
                      >
                        {isAr ? 'تطبيق' : 'Uygula'}
                      </button>
                    </div>
                    {couponError && <p className="text-[10px] text-red-600 font-bold mt-1">{couponError}</p>}
                    {couponSuccess && <p className="text-[10px] text-emerald-600 font-bold mt-1">{couponSuccess}</p>}
                  </form>
                )}
              </div>
            )}

            {/* Desktop Action Button */}
            {cart.length > 0 ? (
              <div className="space-y-3 font-sans">
                <button 
                  onClick={handleProceedToCheckout}
                  className="w-full bg-orange-600 hover:bg-orange-700 text-white py-3.5 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2.5 transition active:scale-95 cursor-pointer"
                >
                  <span>{isAr ? 'متابعة وإتمام الدفع' : 'Ödeme Yap'}</span>
                  <i className={`fas ${isAr ? 'fa-arrow-left' : 'fa-arrow-right'} text-xs`}></i>
                </button>
              </div>
            ) : (
              <button 
                onClick={() => setPage('shop')}
                className="w-full bg-zinc-200 hover:bg-zinc-300 text-zinc-800 py-3 rounded-xl font-bold text-xs transition"
              >
                {isAr ? 'أضف منتجات للتفعيل' : 'Ödeme için Ürün Ekleyin'}
              </button>
            )}

          </div>
        </div>

      </div>

      {/* SHARE CART MODAL */}
      {showShareModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-[999999] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 p-5 md:p-6 max-w-md w-full shadow-2xl animate-scale-in text-slate-800 space-y-4">
            
            {/* Modal Header */}
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center text-sm">
                  <i className="fas fa-folder-plus"></i>
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900 leading-snug">
                    {isAr ? 'مشاركة السلة / عرض سعر' : 'Koleksiyon Oluştur & Paylaş'}
                  </h3>
                  <p className="text-[10px] text-slate-400 font-medium">
                    {isAr ? 'أنشئ رابطاً مخصصاً لمشاركة السلة كعرض سعر مع عميل أو إدارة' : 'Sepetinizi kalıcı bir teklif bağlantısı olarak paylaşın'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="w-7 h-7 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 flex items-center justify-center text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Logged in Sender Badge */}
            <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-2.5 flex items-center gap-2 text-start">
              <div className="w-7 h-7 rounded-full bg-emerald-600 text-white flex items-center justify-center text-xs font-black">
                <i className="far fa-user"></i>
              </div>
              <div className="flex-1 text-xs">
                <span className="text-[10px] text-slate-400 font-bold block">{isAr ? 'المرسل المسجل:' : 'Gönderen Müşteri:'}</span>
                <span className="font-black text-slate-800">{currentUser?.name || (isAr ? 'عميل علاء ريكلام' : 'Alaa Reklam Müşterisi')}</span>
              </div>
            </div>

            {/* Collection Note Input */}
            <div className="space-y-1 text-start">
              <label className="block text-[11px] font-black text-slate-700">
                {isAr ? 'اسم المجموعة أو ملاحظة/تعليق للعميل (اختياري):' : 'Koleksiyon Notu veya Açıklama:'}
              </label>
              <textarea
                value={collectionName}
                onChange={(e) => {
                  setCollectionName(e.target.value);
                  setSavedCollectionId(null);
                }}
                rows={2}
                placeholder={isAr ? 'مثال: عرض سعر المطبوعات والتصاميم لمكتب الفاتح مع الخصم الخاص' : 'Örn: Fatih Ofis Siparişi Notu'}
                className="w-full text-xs font-bold rounded-xl border border-slate-200 p-3 outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 bg-slate-50 text-slate-800 placeholder:text-slate-400 resize-none"
              />
            </div>

            {/* Selectable Products List */}
            <div className="space-y-1 text-start">
              <span className="block text-[11px] font-black text-slate-700">
                {isAr ? 'المنتجات المشمولة في المجموعة:' : 'Koleksiyona Dahil Edilecek Ürünler:'}
              </span>
              <div className="max-h-48 overflow-y-auto space-y-2 custom-scrollbar pe-1">
                {cart.map(item => {
                  const isSelected = shareSelectedIds.includes(item.id);
                  return (
                    <div 
                      key={item.id}
                      onClick={() => {
                        setSavedCollectionId(null);
                        if (isSelected) {
                          setShareSelectedIds(shareSelectedIds.filter(id => id !== item.id));
                        } else {
                          setShareSelectedIds([...shareSelectedIds, item.id]);
                        }
                      }}
                      className={`p-2.5 rounded-xl border flex items-center gap-3 cursor-pointer transition ${
                        isSelected ? 'border-emerald-500 bg-emerald-50/40' : 'border-slate-200 bg-slate-50/50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}} 
                        className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer accent-emerald-600"
                      />
                      <img src={getSafeImageSrc(item.image)} alt={item.productName} className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0" loading="lazy" decoding="async"  width={40} height={40}/>
                      <div className="flex-1 min-w-0 text-start">
                        <p className="text-xs font-black text-slate-800 truncate">{item.productName}</p>
                        <p dir="ltr" className="text-[10px] text-slate-500 font-mono">{(item.price || 0).toLocaleString('en-US')}{''} TL • {item.quantity}x</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Toast message if copied */}
            {copiedShareToast && (
              <p className="text-xs font-extrabold text-emerald-700 bg-emerald-50 p-2.5 rounded-xl text-center animate-fade-in border border-emerald-200">
                {isAr ? 'تم حفظ المجموعة ونسخ رابط العرض بنجاح' : 'Koleksiyon kaydedildi ve bağlantı kopyalandı'}
              </p>
            )}

            {/* Share Action Buttons */}
            <div className="pt-2">
              <button
                type="button"
                onClick={() => handleShareCollection('copy')}
                disabled={shareSelectedIds.length === 0 || isSavingCollection}
                className="w-full bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white font-extrabold text-xs py-3.5 px-3 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer shadow-md"
              >
                {isSavingCollection ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                ) : (
                  <i className="fas fa-link text-amber-200 text-sm"></i>
                )}
                <span>{isAr ? 'مشاركة ونسخ رابط التجميعة للمنصة' : 'Koleksiyon Bağlantısını Kopyala'}</span>
              </button>
            </div>

          </div>
        </div>
      )}

      {/* CONFIRM DELETE MODAL */}
      {confirmDeleteId && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-[999999] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 max-w-xs w-full text-center shadow-2xl animate-scale-in text-slate-800">
            <div className="w-14 h-14 bg-red-50 text-red-500 rounded-full flex items-center justify-center text-xl mx-auto mb-4">
              <i className="fas fa-exclamation-triangle"></i>
            </div>
            <h3 className="text-sm font-black text-slate-800 mb-1.5">
              {isAr ? 'تأكيد الحذف من السلة' : 'Sepetten Çıkarma Onayı'}
            </h3>
            <p className="text-xs text-slate-500 mb-6 leading-relaxed">
              {isAr 
                ? 'هل أنت متأكد من رغبتك في حذف هذا المنتج من سلة المشتريات؟' 
                : 'Bu ürünü sepetinizden kaldırmak istediğinize emin misiniz?'}
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  removeFromCart(confirmDeleteId);
                  setConfirmDeleteId(null);
                }}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white font-black text-xs py-3 rounded-xl transition cursor-pointer"
              >
                {isAr ? 'نعم، حذف' : 'Evet, Kaldır'}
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

      {/* 4. STICKY BOTTOM CHECKOUT BAR */}
      {cart.length > 0 && (
        <>
          {/* Invoice Details Mobile Drawer Overlay */}
          {showInvoiceDetailsDrawer && (
            <>
              <div 
                onClick={() => setShowInvoiceDetailsDrawer(false)}
                className="md:hidden fixed inset-0 bg-slate-950/40 backdrop-blur-2xs z-[43] animate-fade-in"
              />
              <div className="md:hidden fixed bottom-[115px] left-0 right-0 bg-white border-t border-slate-200/90 rounded-t-2xl shadow-2xl z-[44] p-4 text-start space-y-3 animate-slide-up">
                <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                  <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <i className="fas fa-file-invoice-dollar text-emerald-600"></i>
                    <span>{isAr ? 'تفاصيل وملخص السعر' : 'Fiyat Detayları'}</span>
                  </h4>
                  <button 
                    type="button"
                    onClick={() => setShowInvoiceDetailsDrawer(false)}
                    className="text-slate-400 hover:text-slate-600 text-xs font-bold p-1 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                <div className="space-y-2 text-xs text-slate-600 font-medium">
                  <div className="flex justify-between">
                    <span>{isAr ? 'المجموع الفرعي:' : 'Ürünler Toplamı:'}</span>
                    <span dir="ltr" className="font-bold font-mono">{subtotal.toLocaleString('en-US')}{''} TL</span>
                  </div>
                  {discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-600 font-bold bg-emerald-50 p-1.5 rounded-lg">
                      <span>{isAr ? 'خصم الكوبون:' : 'Kupon İndirimi:'}</span>
                      <span dir="ltr" className="font-mono">-{discountAmount.toLocaleString('en-US')}{''} TL</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>{isAr ? 'الشحن والتوصيل:' : 'Kargo:'}</span>
                    <span className="font-bold">
                      {isFreeShipping && selectedCartItems.length > 0 ? (
                        <span className="text-emerald-600 font-bold">{isAr ? 'مجاني' : 'Bedava'}</span>
                      ) : (
                        <span dir="ltr" className="font-mono">{shippingCost.toLocaleString('en-US')}{''} TL</span>
                      )}
                    </span>
                  </div>
                  <div className="border-t border-slate-100 pt-2 flex justify-between font-black text-slate-900 text-sm">
                    <span>{isAr ? 'المجموع الإجمالي:' : 'Toplam:'}</span>
                    <span dir="ltr" className="text-orange-600 font-mono">{(finalTotalWithTaxAndShipping || 0).toLocaleString('en-US')}{''} TL</span>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Unified Burnt Orange Checkout Bar Container */}
          <div className="md:hidden fixed bottom-14 left-0 right-0 z-[45] px-4 py-2.5 bg-white/95 backdrop-blur-md border-t border-slate-200/80 shadow-[0_-8px_30px_rgba(0,0,0,0.12)] safe-bottom">
            <div className="border-2 border-orange-600 rounded-2xl overflow-hidden flex items-center bg-white shadow-md">
              
              {/* Right Side: Total Price + Dropdown Toggle (White Background) */}
              <button
                type="button"
                onClick={() => setShowInvoiceDetailsDrawer(!showInvoiceDetailsDrawer)}
                className="bg-white hover:bg-slate-50 text-slate-900 font-mono font-black text-xs sm:text-sm px-3.5 py-3 flex items-center gap-1.5 border-l-2 border-orange-600/30 shrink-0 cursor-pointer transition select-none"
                title={isAr ? 'عرض ملخص السعر' : 'Fiyat Detayı'}
              >
                <span dir="ltr">{(finalTotalWithTaxAndShipping || 0).toLocaleString('en-US')}{''} TL</span>
                <i className={`fas fa-caret-${showInvoiceDetailsDrawer ? 'up' : 'down'} text-orange-600 text-xs transition-transform duration-200`}></i>
              </button>

              {/* Left Side: Burnt Orange Checkout Button with centered text and Arrow on far left */}
              <button 
                type="button"
                onClick={handleProceedToCheckout}
                className="flex-1 bg-orange-600 hover:bg-orange-700 active:scale-[0.99] text-white font-extrabold text-sm py-3 px-4 flex items-center justify-center transition cursor-pointer relative"
              >
                {/* Arrow Icon on the Far Left */}
                <div className="w-6 h-6 rounded-lg bg-white text-orange-600 flex items-center justify-center text-xs font-black shadow-2xs absolute left-3">
                  <i className={`fas ${isAr ? 'fa-arrow-left' : 'fa-arrow-right'}`}></i>
                </div>
                
                {/* Centered Text */}
                <span className="text-sm font-extrabold text-center">{isAr ? 'إتمام الشراء' : 'Siparişi Tamamla'}</span>
              </button>

            </div>
          </div>
        </>
      )}

      {/* QUICK ADD SUCCESS TOAST */}
      {quickAddToastMessage && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 bg-slate-900/95 text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-2xl z-[9999] flex items-center gap-2 border border-slate-700 backdrop-blur-md animate-fade-in pointer-events-none">
          <i className="fas fa-check-circle text-emerald-400 text-sm"></i>
          <span>{quickAddToastMessage}</span>
        </div>
      )}

    </div>
  );
});

export default CartPage;
