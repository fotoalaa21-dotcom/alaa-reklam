import React, { useState } from 'react';
import { CartItem, Product, Lang } from '../types';
import { CATEGORIES, PRODUCTS_DB } from '../constants';
import { 
  semanticSearchProducts, 
  normalizeText, 
  findCategoryForSearch, 
  AR_COLLOQUIAL_MAPS, 
  TR_COLLOQUIAL_MAPS 
} from '../searchUtils';

interface CartPageProps {
  lang: Lang;
  cart: CartItem[];
  setCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
  removeFromCart: (itemId: string) => void;
  clearCart: () => void;
  setPage: (p: string) => void;
  addToCart: (item: CartItem) => void;
  onOpenProductModal?: (product: Product) => void;
}

export const CartPage: React.FC<CartPageProps> = React.memo(({
  lang,
  cart = [],
  setCart,
  removeFromCart,
  clearCart,
  setPage,
  addToCart,
  onOpenProductModal
}) => {
  const isAr = lang === 'ar';
  const [couponCode, setCouponCode] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [discountPercent, setDiscountPercent] = useState(0);
  const [flatDiscount, setFlatDiscount] = useState(0);
  const [couponError, setCouponError] = useState('');
  const [couponSuccess, setCouponSuccess] = useState('');

  // Quick Product Search & Fast Add To Cart states
  const [quickSearch, setQuickSearch] = useState("");
  const [selectedQuickProd, setSelectedQuickProd] = useState<Product | null>(null);
  const [selectedQuickVar, setSelectedQuickVar] = useState<any>(null);
  const [quickQty, setQuickQty] = useState(1);
  const [quickWidth, setQuickWidth] = useState("100");
  const [quickHeight, setQuickHeight] = useState("100");
  const [quickSuccess, setQuickSuccess] = useState("");

  const [showQuickSuggestions, setShowQuickSuggestions] = useState(false);

  const smartSuggestions = React.useMemo(() => {
    const trimmed = quickSearch.trim();
    if (!trimmed) {
      return {
        categories: CATEGORIES.slice(0, 5).map(cat => ({
          id: cat.id,
          text: isAr ? cat.nameAr : cat.nameTr,
          icon: cat.icon
        })),
        products: [],
        popular: isAr 
          ? ["كروت شخصية", "لوحات مضيئة", "ملصقات وستيكرات", "أعلام مكاتب", "علب كرتون"]
          : ["Kartvizit", "Işıklı Tabela", "Cam Sticker", "Masa Bayrağı", "Karton Kutu"]
      };
    }

    const queryLower = trimmed.toLowerCase();
    const normQuery = normalizeText(queryLower);
    const queryTokens = normQuery.split(/\s+/).filter(Boolean);

    const matchedCats: Array<{ id: number; text: string; icon: string }> = [];
    const matchedProds: Array<{ id: string; text: string; category: string; catId: number; price: number; image: string; pricingMode: string }> = [];
    const matchedPopular: string[] = [];
    const matchedCatIds = new Set<number>();

    // Colloquial matching
    const colloquialMaps = isAr ? AR_COLLOQUIAL_MAPS : TR_COLLOQUIAL_MAPS;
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
              text: isAr ? cat.nameAr : cat.nameTr,
              icon: cat.icon
            });
          }
        }
      }
    });

    // Direct Category match
    CATEGORIES.forEach(cat => {
      if (matchedCatIds.has(cat.id)) return;
      const name = isAr ? cat.nameAr : cat.nameTr;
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

    // Semantic search match
    const semMatches = semanticSearchProducts(trimmed, isAr ? 'ar' : 'tr');
    semMatches.forEach(prod => {
      const name = isAr ? prod.nameAr : prod.nameTr;
      const cat = CATEGORIES.find(c => c.id === prod.catId);
      matchedProds.push({
        id: prod.id,
        text: name,
        category: cat ? (isAr ? cat.nameAr : cat.nameTr) : '',
        catId: prod.catId,
        price: prod.price || 0,
        image: prod.image,
        pricingMode: prod.pricingMode || 'unit'
      });
    });

    if (matchedPopular.length < 3) {
      const fallbackSuggestions = isAr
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
      products: matchedProds.slice(0, 10),
      popular: matchedPopular.slice(0, 5)
    };
  }, [quickSearch, isAr]);

  const handleQuickAdd = () => {
    if (!selectedQuickProd) return;

    let finalPrice = selectedQuickProd.price || 0;
    let variantDetails = "";

    // If product has variants
    if (selectedQuickProd.variants && selectedQuickProd.variants.length > 0) {
      const v = selectedQuickVar || selectedQuickProd.variants[0];
      if (v) {
        finalPrice = v.price || selectedQuickProd.price || 0;
        variantDetails = isAr ? (v.nameAr || v.name || "") : (v.nameTr || v.name || "");
      }
    }

    // If product is area-priced
    if (selectedQuickProd.pricingMode === 'area') {
      const w = parseFloat(quickWidth) || 100;
      const h = parseFloat(quickHeight) || 100;
      const area = (w * h) / 10000;
      const areaToCharge = Math.max(1, area);
      const unitPrice = selectedQuickProd.price || 0;
      finalPrice = Math.round(unitPrice * areaToCharge);
      variantDetails = `${w}x${h} cm`;
    }

    const qty = typeof quickQty === 'number' && quickQty > 0 ? quickQty : 1;
    const newItem: CartItem = {
      id: `QUICK-${Date.now()}`,
      productId: selectedQuickProd.id || "",
      productName: isAr 
        ? (selectedQuickProd.nameAr || selectedQuickProd.name || "منتج غير معروف") 
        : (selectedQuickProd.nameTr || selectedQuickProd.name || "Bilinmeyen Ürün"),
      variantName: variantDetails || (isAr ? "خيارات افتراضية" : "Standart Seçenekler"),
      price: (finalPrice || 0) * qty,
      quantity: qty,
      image: selectedQuickProd.image || "https://placehold.co/600x400/f1f5f9/1e3a8a?text=Foto+Alaa",
      width: selectedQuickProd.pricingMode === 'area' ? (parseFloat(quickWidth) || 100) : undefined,
      height: selectedQuickProd.pricingMode === 'area' ? (parseFloat(quickHeight) || 100) : undefined
    };

    addToCart(newItem);
    setQuickSuccess(isAr 
      ? `🎉 تمت إضافة ${selectedQuickProd.nameAr || "المنتج"} بنجاح!` 
      : `🎉 ${selectedQuickProd.nameTr || "Ürün"} başarıyla eklendi!`);
    
    // Reset quick states for next fast entry
    setQuickSearch("");
    setSelectedQuickProd(null);
    setSelectedQuickVar(null);
    setQuickQty(1);
    setQuickWidth("100");
    setQuickHeight("100");

    setTimeout(() => setQuickSuccess(""), 3000);
  };

  // Cart total math
  const subtotal = (cart || []).reduce((sum, item) => sum + (item ? (item.price || 0) : 0), 0);
  
  // Free shipping goal (e.g. 1500 TL)
  const freeShippingThreshold = 1500;
  const isFreeShipping = subtotal >= freeShippingThreshold;
  const remainingForFreeShipping = freeShippingThreshold - subtotal;
  const shippingCost = isFreeShipping || (cart || []).length === 0 ? 0 : 75;

  // Coupon application logic
  const handleApplyCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    setCouponError('');
    setCouponSuccess('');
    const code = couponCode.trim().toUpperCase();

    if (!code) return;

    if (code === 'ALAAPLUS') {
      setDiscountPercent(15);
      setFlatDiscount(0);
      setCouponSuccess(isAr ? '🎉 تم تطبيق كود الخصم (15% خصم إضافي)!' : '🎉 Kupon uygulandı (Ek %15 İndirim)!');
    } else if (code === 'WELCOME') {
      setDiscountPercent(0);
      setFlatDiscount(100);
      setCouponSuccess(isAr ? '🎉 تم تطبيق كود الخصم (100 ليرة خصم فوري)!' : '🎉 Kupon uygulandı (100 TL İndirim)!');
    } else {
      setCouponError(isAr ? '❌ هذا الكود غير صالح أو منتهي الصلاحية' : '❌ Geçersiz veya süresi dolmuş kupon kodu');
      setDiscountPercent(0);
      setFlatDiscount(0);
    }
  };

  const discountAmount = Math.round((subtotal * discountPercent) / 100) + flatDiscount;
  const finalTotalWithTaxAndShipping = Math.max(0, subtotal - discountAmount + shippingCost);

  // Update item quantity
  const updateQuantity = (itemId: string, newQty: number) => {
    if (newQty <= 0) {
      removeFromCart(itemId);
      return;
    }
    setCart(prev => (prev || []).map(item => {
      if (item && item.id === itemId) {
        const currentQty = item.quantity || 1;
        const unitPrice = (item.price || 0) / currentQty;
        return {
          ...item,
          quantity: newQty,
          price: Math.round(unitPrice * newQty)
        };
      }
      return item;
    }).filter(Boolean) as CartItem[]);
  };

  return (
    <div className="container mx-auto max-w-7xl px-4 py-8 font-sans">
      {/* Title Header */}
      <div className="border-b border-slate-200 pb-5 mb-8 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <i className="fas fa-shopping-basket text-orange-500"></i>
            <span>{isAr ? 'عربة التسوق' : 'Alışveriş Sepetim'}</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1.5">
            {isAr 
              ? 'راجع سلتك بدقة، تحكم بالكميات والخيارات، وأكد طلبك للذهاب لبوابة الدفع والطلب الآمن.' 
              : 'Sepetinizdeki ürünleri kontrol edin, miktarları düzenleyin ve ödeme adımına güvenle geçin.'}
          </p>
        </div>
        <div className="flex gap-2">
          <button 
            onClick={() => setPage('shop')} 
            className="text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 px-4 py-2.5 rounded-xl transition flex items-center gap-2"
          >
            <i className="fas fa-chevron-left text-[10px]"></i>
            {isAr ? 'متابعة التسوق 🛍️' : 'Alışverişe Devam Et 🛍️'}
          </button>
          {cart.length > 0 && (
            <button 
              onClick={clearCart} 
              className="text-xs font-bold text-red-600 hover:bg-red-50 px-4 py-2.5 rounded-xl transition flex items-center gap-1.5"
            >
              <i className="fas fa-trash-alt"></i>
              {isAr ? 'تفريغ السلة 🗑️' : 'Sepeti Boşalt 🗑️'}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        {/* LEFT COLUMN: Cart Items & Favorites */}
        <div className="lg:col-span-2 space-y-8">
          
          {/* QUICK PRODUCT ADD PANEL */}
          <div className="bg-slate-50 rounded-2xl border border-slate-200/60 p-5 space-y-4 text-start">
            <h3 className="text-sm font-black text-slate-800 flex items-center gap-2">
              <span className="flex items-center justify-center w-6 h-6 rounded-lg bg-orange-500 text-white text-xs font-mono">⚡</span>
              <span>{isAr ? 'أضف منتجاً بنقرة واحدة ⚡' : 'Hızlı Ürün Ekle ⚡'}</span>
            </h3>
            
            <div className="relative">
              <div className="flex gap-2">
                <div className="relative flex-grow">
                  <span className="absolute inset-y-0 right-3 flex items-center text-slate-400">
                    <i className="fas fa-search text-xs"></i>
                  </span>
                  <input
                    type="text"
                    value={quickSearch}
                    onFocus={() => setShowQuickSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowQuickSuggestions(false), 250)}
                    onChange={(e) => {
                      setQuickSearch(e.target.value);
                      setShowQuickSuggestions(true);
                      if (selectedQuickProd) {
                        setSelectedQuickProd(null);
                        setSelectedQuickVar(null);
                      }
                    }}
                    placeholder={isAr ? 'اكتب اسم المنتج أو رمزه للبحث السريع والإضافة فوراً...' : 'Hızlı eklemek için ürün adı veya kodunu yazın...'}
                    className="w-full bg-white text-xs rounded-xl border border-slate-200 pr-9 pl-9 py-3 outline-none focus:border-orange-500 font-bold"
                  />
                  {quickSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickSearch("");
                        setSelectedQuickProd(null);
                        setSelectedQuickVar(null);
                        setShowQuickSuggestions(false);
                      }}
                      className="absolute inset-y-0 left-3 flex items-center text-slate-400 hover:text-slate-600 z-10"
                    >
                      <i className="fas fa-times-circle text-sm"></i>
                    </button>
                  )}
                </div>
                {selectedQuickProd && (
                  <button
                    type="button"
                    onClick={handleQuickAdd}
                    className="bg-orange-500 hover:bg-orange-600 text-white text-xs font-black px-5 py-3 rounded-xl transition flex items-center gap-1"
                  >
                    <i className="fas fa-plus"></i>
                    <span>{isAr ? 'إضافة فورية' : 'Hızlı Ekle'}</span>
                  </button>
                )}
              </div>

              {/* Smart Search Assistant Dropdown Panel */}
              {showQuickSuggestions && (smartSuggestions.categories.length > 0 || smartSuggestions.products.length > 0 || smartSuggestions.popular.length > 0) && !selectedQuickProd && (
                <div className="absolute z-30 left-0 right-0 mt-1.5 bg-white border border-slate-200 shadow-2xl rounded-2xl overflow-hidden p-4 flex flex-col gap-3.5 text-start animate-fade-in max-w-full">
                  
                  {/* 1. Categorized Search / Suggested Sections */}
                  {smartSuggestions.categories.length > 0 && (
                    <div>
                      <div className="text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1.5 px-1 flex items-center gap-1.5">
                        <i className="fas fa-th-large text-slate-400"></i>
                        <span>{isAr ? 'الأقسام المقترحة' : 'Önerilen Kategoriler'}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {smartSuggestions.categories.map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              setQuickSearch(isAr ? cat.text : cat.text);
                              setShowQuickSuggestions(false);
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
                        <span>{isAr ? 'المنتجات المطابقة للبحث' : 'Eşleşen Ürünler'}</span>
                      </div>
                      <div className="grid grid-cols-1 divide-y divide-slate-100">
                        {smartSuggestions.products.map((p) => {
                          const actualProduct = PRODUCTS_DB.find(prod => prod.id === p.id);
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                if (actualProduct) {
                                  setSelectedQuickProd(actualProduct);
                                  if (actualProduct.variants && actualProduct.variants.length > 0) {
                                    setSelectedQuickVar(actualProduct.variants[0]);
                                  }
                                  setQuickSearch(isAr ? actualProduct.nameAr : actualProduct.nameTr);
                                }
                                setShowQuickSuggestions(false);
                              }}
                              className="w-full text-start py-2.5 hover:bg-orange-50/40 flex items-center justify-between transition gap-2 group/prod-btn"
                            >
                              <div className="flex items-center gap-2.5">
                                <img src={p.image} alt={p.text} className="w-8 h-8 rounded-lg object-cover" referrerPolicy="no-referrer" />
                                <div>
                                  <p className="text-xs font-extrabold text-slate-800 group-hover/prod-btn:text-blue-600 transition-colors">{p.text}</p>
                                  <div className="flex items-center gap-1.5 mt-0.5">
                                    <span className="text-[9px] text-slate-400 font-mono font-bold uppercase">{p.id}</span>
                                    {p.category && (
                                      <span className="text-[8px] bg-slate-100 text-slate-400 px-1 py-0.2 rounded font-bold">
                                        {p.category}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <span className="text-xs font-bold text-blue-600 font-mono">
                                  {p.price} TL
                                </span>
                                <p className="text-[8px] text-slate-400">
                                  {p.pricingMode === 'area' ? (isAr ? 'حساب مساحة' : 'm² Hesabı') : (isAr ? 'قطعة' : 'Adet')}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* 3. Popular Searches */}
                  {smartSuggestions.popular.length > 0 && (
                    <div>
                      <div className="text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1 px-1 flex items-center gap-1.5">
                        <i className="fas fa-lightbulb text-slate-400"></i>
                        <span>{isAr ? 'مقترحات وبحث شائع' : 'Önerilen Aramalar'}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {smartSuggestions.popular.map((pop, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              setQuickSearch(pop);
                              setShowQuickSuggestions(true);
                            }}
                            className="bg-orange-50/50 hover:bg-orange-100 text-orange-800 border border-orange-100/40 rounded-lg px-2.5 py-1 text-[10px] font-bold transition flex items-center gap-1 cursor-pointer"
                          >
                            <i className="fas fa-search text-[8px] text-orange-400"></i>
                            <span>{pop}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* If a product is selected, show immediate fast configuration inline */}
            {selectedQuickProd && (
              <div className="bg-white p-3.5 rounded-xl border border-slate-200/70 grid grid-cols-1 md:grid-cols-3 gap-3.5 items-end text-start animate-fade-in">
                {selectedQuickProd.variants && selectedQuickProd.variants.length > 0 && (
                  <div className="space-y-1">
                    <label className="block text-[10px] font-black text-slate-500 uppercase">
                      {isAr ? 'النوع / الخيار:' : 'Seçenek:'}
                    </label>
                    <select
                      value={selectedQuickVar?.id || ""}
                      onChange={(e) => {
                        const found = selectedQuickProd.variants?.find(v => v.id === e.target.value);
                        if (found) setSelectedQuickVar(found);
                      }}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs font-bold"
                    >
                      {selectedQuickProd.variants.map((v) => (
                        <option key={v.id} value={v.id}>
                          {isAr ? v.nameAr : v.nameTr} ({v.price} TL)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {selectedQuickProd.pricingMode === 'area' && (
                  <>
                    <div className="space-y-1">
                      <label className="block text-[10px] font-black text-slate-500 uppercase">
                        {isAr ? 'العرض (سم):' : 'Genişlik (cm):'}
                      </label>
                      <input
                        type="number"
                        value={quickWidth}
                        onChange={(e) => setQuickWidth(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs font-mono font-bold"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] font-black text-slate-500 uppercase">
                        {isAr ? 'الارتفاع (سم):' : 'Yükseklik (cm):'}
                      </label>
                      <input
                        type="number"
                        value={quickHeight}
                        onChange={(e) => setQuickHeight(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs font-mono font-bold"
                      />
                    </div>
                  </>
                )}

                <div className="space-y-1">
                  <label className="block text-[10px] font-black text-slate-500 uppercase">
                    {isAr ? 'الكمية المطلوبة:' : 'Miktar (Adet):'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={quickQty}
                    onChange={(e) => setQuickQty(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs font-mono font-bold"
                  />
                </div>

                <div className="md:col-span-3 border-t border-slate-100 pt-2 flex justify-between items-center text-xs">
                  <span className="text-slate-500 font-bold">
                    {isAr ? 'السعر المقدر:' : 'Tahmini Fiyat:'}{' '}
                    <span className="text-blue-600 font-black font-mono">
                      {selectedQuickProd.pricingMode === 'area' 
                        ? Math.round((selectedQuickProd.price || 0) * Math.max(1, (parseFloat(quickWidth) * parseFloat(quickHeight)) / 10000)) * quickQty
                        : (selectedQuickVar?.price || selectedQuickProd.price || 0) * quickQty}{' '}
                      TL
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedQuickProd(null);
                      setSelectedQuickVar(null);
                      setQuickSearch("");
                    }}
                    className="text-rose-600 font-bold hover:underline"
                  >
                    {isAr ? 'إلغاء' : 'Vazgeç'}
                  </button>
                </div>
              </div>
            )}

            {quickSuccess && (
              <p className="text-xs text-emerald-600 font-black animate-pulse">{quickSuccess}</p>
            )}
          </div>
          
          {/* CART ITEMS BOX */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6">
            <h2 className="text-lg font-extrabold text-slate-800 border-b border-slate-100 pb-4 mb-4 flex items-center justify-between">
              <span className="flex items-center gap-2">
                <i className="fas fa-shopping-cart text-slate-400"></i>
                {isAr ? 'سلة المشتريات الحالية' : 'Alışveriş Sepetim'}
              </span>
              <span className="bg-orange-500/10 text-orange-600 text-xs px-2.5 py-1 rounded-full font-black">
                {cart.length} {isAr ? 'منتجات' : 'Ürün'}
              </span>
            </h2>

            {cart.length === 0 ? (
              <div className="py-12 text-center">
                <div className="w-16 h-16 bg-slate-50 text-slate-300 rounded-full flex items-center justify-center text-2xl mx-auto mb-4">
                  <i className="fas fa-shopping-basket"></i>
                </div>
                <p className="text-sm font-bold text-slate-600">
                  {isAr ? 'سلة التسوق فارغة حالياً' : 'Sepetiniz şu anda boş'}
                </p>
                <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto leading-relaxed">
                  {isAr 
                    ? 'تصفح المتجر وأضف تصاميمك، لوحاتك، أو مطبوعاتك الإعلانية المفضلة وسهّل إدارة أعمالك.' 
                    : 'Mağazamızı ziyaret ederek dilediğiniz reklam, tabela veya kurumsal baskı ürününü sepetinize ekleyebilirsiniz.'}
                </p>
                <button 
                  onClick={() => setPage('shop')} 
                  className="mt-5 bg-gradient-to-r from-orange-500 to-amber-500 text-white font-extrabold text-xs px-6 py-3 rounded-xl shadow-md hover:shadow-orange-200 transition"
                >
                  {isAr ? 'تصفح كافة الأقسام والمنتجات ➔' : 'Tüm Ürünleri İncele ➔'}
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {cart?.map((item) => {
                  const matchingProduct = PRODUCTS_DB.find(p => p.id === item.productId);
                  return (
                    <div key={item.id} className="py-5 flex flex-col sm:flex-row items-start gap-4 hover:bg-slate-50/50 -mx-4 px-4 rounded-xl transition">
                      <div 
                        onClick={() => {
                          if (matchingProduct && onOpenProductModal) {
                            onOpenProductModal(matchingProduct);
                          }
                        }}
                        className={`flex flex-1 gap-4 items-start w-full ${matchingProduct ? 'cursor-pointer group/item' : ''}`}
                      >
                        {/* Image */}
                        <div className="w-20 h-20 bg-slate-50 rounded-xl overflow-hidden border border-slate-100 shrink-0 relative">
                          <img 
                            src={item.image} 
                            alt={item.productName} 
                            className="w-full h-full object-cover group-hover/item:scale-105 transition duration-500"
                            referrerPolicy="no-referrer"
                          />
                          {matchingProduct && (
                            <div className="absolute inset-0 bg-black/0 group-hover/item:bg-black/5 flex items-center justify-center transition duration-300">
                              <i className="fas fa-search-plus text-white text-xs opacity-0 group-hover/item:opacity-100 transition duration-300"></i>
                            </div>
                          )}
                        </div>

                        {/* Details */}
                        <div className="flex-1 space-y-1 min-w-0 text-start">
                          <h3 className="font-bold text-slate-800 text-sm leading-snug group-hover/item:text-blue-600 transition">
                            {item.productName}
                          </h3>
                          
                          {item.variantName && (
                            <p className="text-[11px] text-slate-500 bg-slate-100 px-2 py-0.5 rounded inline-block max-w-full">
                              <strong className="text-slate-600">{isAr ? 'المواصفات: ' : 'Özellik: '}</strong>
                              {item.variantName}
                            </p>
                          )}

                          {/* Dimensions / Area */}
                          {(item.width && item.height) ? (
                            <p className="text-[11px] text-slate-500 block">
                              <i className="fas fa-ruler-combined text-slate-400 mr-1 ml-1"></i>
                              {isAr ? `المقاس المخصص: ${item.width} × ${item.height} سم` : `Özel Ölçü: ${item.width} x ${item.height} cm`}
                            </p>
                          ) : item.area ? (
                            <p className="text-[11px] text-slate-500 block">
                              <i className="fas fa-expand text-slate-400 mr-1 ml-1"></i>
                              {isAr ? `المساحة الإجمالية: ${item.area.toFixed(2)} م²` : `Toplam Alan: ${item.area.toFixed(2)} m²`}
                            </p>
                          ) : null}

                          {/* File Name */}
                          {item.fileName && (
                            <p className="text-[11px] text-emerald-600 font-bold flex items-center gap-1">
                              <i className="fas fa-file-upload text-xs"></i>
                              <span className="truncate max-w-[200px]">{isAr ? `الملف المرفق: ${item.fileName}` : `Yüklenen Dosya: ${item.fileName}`}</span>
                            </p>
                          )}

                          {/* Note */}
                          {item.note && (
                            <p className="text-[11px] text-amber-600 bg-amber-50 px-2 py-1 rounded border border-amber-100/50 block mt-1">
                              <strong>{isAr ? '💡 ملاحظة الطباعة: ' : '💡 Baskı Notu: '}</strong>
                              {item.note}
                            </p>
                          )}
                        </div>
                      </div>

                    {/* Quantity & Price */}
                    <div className="flex sm:flex-col items-end justify-between sm:justify-start gap-4 w-full sm:w-auto shrink-0 pt-2 sm:pt-0 border-t border-slate-100 sm:border-0">
                      <div className="flex items-center gap-2 border border-slate-200 rounded-lg p-1 bg-white shadow-sm">
                        <button 
                          onClick={() => updateQuantity(item.id, item.quantity - 1)}
                          className="w-7 h-7 text-xs text-slate-500 hover:bg-slate-50 rounded flex items-center justify-center transition"
                        >
                          <i className="fas fa-minus"></i>
                        </button>
                        <span className="w-8 text-center text-xs font-black text-slate-800">
                          {item.quantity}
                        </span>
                        <button 
                          onClick={() => updateQuantity(item.id, item.quantity + 1)}
                          className="w-7 h-7 text-xs text-slate-500 hover:bg-slate-50 rounded flex items-center justify-center transition"
                        >
                          <i className="fas fa-plus"></i>
                        </button>
                      </div>

                      <div className="text-right">
                        <p className="text-xs text-slate-400">{item.quantity} × {Math.round(item.price / item.quantity)} TL</p>
                        <p className="text-sm font-black text-slate-900">{item.price} TL</p>
                        
                        <button 
                          onClick={() => setConfirmDeleteId(item.id)}
                          className="text-[11px] font-bold text-red-500 hover:text-red-700 mt-1 transition"
                        >
                          {isAr ? 'حذف من السلة' : 'Sepetten Çıkar'}
                        </button>
                      </div>
                    </div>
                  </div>
                ); })}
              </div>
            )}
          </div>

        </div>

        {/* RIGHT COLUMN: Order Summary & Coupon */}
        <div className="space-y-6">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6 sticky top-24">
            <h2 className="text-base font-extrabold text-slate-800 border-b border-slate-100 pb-4 mb-4">
              {isAr ? 'ملخص الفاتورة والطلب 📊' : 'Sipariş Özeti 📊'}
            </h2>

            {/* Free Shipping Progress bar */}
            {cart.length > 0 && (
              <div className="bg-slate-50 border border-slate-100 rounded-xl p-3.5 mb-5 text-xs font-sans">
                {isFreeShipping ? (
                  <div className="flex items-center gap-2 text-emerald-600">
                    <span className="text-lg">🎉</span>
                    <div>
                      <p className="font-extrabold">{isAr ? 'شحن مجاني بالكامل!' : 'Ücretsiz Kargo Kazandınız!'}</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">{isAr ? 'تم تطبيق خصم الشحن على طلبك.' : 'Siparişinize ücretsiz kargo uygulandı.'}</p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-slate-600 font-bold">
                      {isAr 
                        ? `أضف بقيمة ${remainingForFreeShipping} TL أخرى للحصول على شحن مجاني!` 
                        : `Kargo bedava için ${remainingForFreeShipping} TL daha ekleyin!`}
                    </p>
                    {/* Progress Bar container */}
                    <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden">
                      <div 
                        className="bg-gradient-to-r from-orange-500 to-amber-500 h-full rounded-full transition-all duration-300"
                        style={{ width: `${Math.min(100, (subtotal / freeShippingThreshold) * 100)}%` }}
                      ></div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Price lines */}
            <div className="space-y-3 font-sans text-xs border-b border-slate-100 pb-4 mb-4">
              <div className="flex justify-between text-slate-500 font-medium">
                <span>{isAr ? 'المجموع الفرعي لمنتجاتك:' : 'Ürünler Toplamı:'}</span>
                <span className="font-bold">{subtotal} TL</span>
              </div>
              
              {discountAmount > 0 && (
                <div className="flex justify-between text-emerald-600 font-bold bg-emerald-50 px-2 py-1.5 rounded">
                  <span>{isAr ? 'الخصم الكود المطبق:' : 'Kupon İndirimi:'}</span>
                  <span>-{discountAmount} TL</span>
                </div>
              )}

              <div className="flex justify-between text-slate-500 font-medium">
                <span>{isAr ? 'تكلفة التوصيل والشحن:' : 'Kargo ve Teslimat:'}</span>
                <span>{shippingCost === 0 ? (isAr ? 'مجاني' : 'Bedava') : `${shippingCost} TL`}</span>
              </div>
              
              <div className="flex justify-between text-slate-400 text-[10px] pt-1">
                <span>{isAr ? 'شامل ضريبة القيمة المضافة (%20 KDV):' : 'KDV Dahil (%20 KDV):'}</span>
                <span>{Math.round(finalTotalWithTaxAndShipping * 0.1667)} TL</span>
              </div>
            </div>

            {/* Total */}
            <div className="flex justify-between items-center mb-6 font-sans">
              <span className="text-sm font-black text-slate-800">{isAr ? 'المجموع الإجمالي الكلي:' : 'Ödenecek Tutar:'}</span>
              <div className="text-right">
                <span className="text-xl font-black text-orange-600">{finalTotalWithTaxAndShipping} TL</span>
              </div>
            </div>

            {/* Coupon Code Form */}
            {cart.length > 0 && (
              <form onSubmit={handleApplyCoupon} className="mb-6 font-sans">
                <label className="block text-[11px] font-bold text-slate-500 mb-1.5">
                  {isAr ? '🎫 هل لديك رمز كوبون خصم؟' : '🎫 İndirim Kupon Kodunuz var mı?'}
                </label>
                <div className="flex gap-2">
                  <input 
                    type="text" 
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value)}
                    placeholder={isAr ? "مثال: ALAAPLUS" : "Örn: ALAAPLUS"}
                    className="flex-1 text-xs rounded-xl border border-slate-200 px-3 py-2 focus:border-orange-500 focus:ring-1 focus:ring-orange-500 outline-none uppercase font-bold"
                  />
                  <button 
                    type="submit"
                    className="bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs px-4 py-2 rounded-xl transition"
                  >
                    {isAr ? 'تطبيق' : 'Uygula'}
                  </button>
                </div>
                {couponError && <p className="text-[10px] text-red-500 font-bold mt-1.5">{couponError}</p>}
                {couponSuccess && <p className="text-[10px] text-emerald-600 font-bold mt-1.5">{couponSuccess}</p>}
                
                {/* Micro Hint */}
                <div className="mt-2 flex gap-1.5 flex-wrap">
                  <span className="text-[9px] text-slate-400 bg-slate-50 border border-slate-100 rounded px-1.5 py-0.5">
                    {isAr ? 'كود تجريبي: ' : 'Demo Kodu: '} <strong className="text-orange-500 select-all">ALAAPLUS</strong> (-15%)
                  </span>
                  <span className="text-[9px] text-slate-400 bg-slate-50 border border-slate-100 rounded px-1.5 py-0.5">
                    {isAr ? 'كود ترحيبي: ' : 'Demo Kodu: '} <strong className="text-orange-500 select-all">WELCOME</strong> (-100TL)
                  </span>
                </div>
              </form>
            )}

            {/* Action Buttons */}
            {cart.length > 0 ? (
              <div className="space-y-3 font-sans">
                <button 
                  onClick={() => setPage('checkout')}
                  className="w-full bg-orange-500 hover:bg-orange-600 text-white py-4 rounded-2xl font-black text-sm flex items-center justify-center gap-2 shadow-lg hover:shadow-orange-100 transition animate-pulse-once"
                >
                  <i className="fas fa-credit-card text-base"></i>
                  {isAr ? 'تأكيد عربة التسوق والذهاب للدفع 💳' : 'Sepeti Onayla ve Ödemeye Geç 💳'}
                </button>
                
                <p className="text-[10px] text-slate-400 text-center leading-relaxed">
                  <i className="fas fa-shield-alt text-emerald-500 mr-1 ml-1"></i>
                  {isAr 
                    ? 'اتصال مشفر 256-بت آمن بالكامل. لن نقوم بخصم أي مبالغ دون تأكيد 3D Secure.' 
                    : '256-bit SSL Güvenli Ödeme Alt Yapısı. 3D Secure onayı olmadan işlem yapılmaz.'}
                </p>
              </div>
            ) : (
              <button 
                onClick={() => setPage('shop')}
                className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 py-3 rounded-xl font-bold text-xs transition"
              >
                {isAr ? 'أضف منتجات للتفعيل' : 'Ödeme için Ürün Ekleyin'}
              </button>
            )}
          </div>
        </div>
      </div>

      {confirmDeleteId && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-[5000] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 max-w-xs w-full text-center shadow-2xl animate-scale-in text-slate-800">
            <div className="w-14 h-14 bg-red-50 text-red-500 rounded-full flex items-center justify-center text-xl mx-auto mb-4">
              <i className="fas fa-exclamation-triangle"></i>
            </div>
            <h3 className="text-sm font-black text-slate-800 mb-1.5">
              {isAr ? 'تأكيد الحذف من السلة' : 'Sepetten Çıkarma Onayı'}
            </h3>
            <p className="text-xs text-slate-500 mb-6 leading-relaxed">
              {isAr 
                ? 'هل أنت متأكد من رغبتك في حذف هذا المنتج من سلة المشتريات؟ لا يمكن التراجع عن هذا الإجراء.' 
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
    </div>
  );
});
