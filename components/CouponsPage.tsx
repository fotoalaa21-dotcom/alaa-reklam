import React, { useState } from 'react';
import { Coupon, Lang, Product } from '../types';
import { PRODUCTS_DB } from '../constants';
import { getProductDefaultImage } from '../utils/productImageHelper';

interface CouponsPageProps {
  lang: Lang;
  coupons: Coupon[];
  onAddCouponCode?: (code: string) => boolean | Promise<boolean>;
  onNavigateToShop?: (coupon?: Coupon) => void;
  onApplyCouponToCart?: (coupon: Coupon) => void;
}

export const CouponsPage: React.FC<CouponsPageProps> = ({
  lang,
  coupons,
  onAddCouponCode,
  onNavigateToShop,
  onApplyCouponToCart
}) => {
  const [activeTab, setActiveTab] = useState<'all' | 'group' | 'general' | 'expired'>('all');
  const [inputCode, setInputCode] = useState('');
  const [inputMessage, setInputMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const [expandedCouponId, setExpandedCouponId] = useState<string | null>(null);

  const isAr = lang === 'ar';

  const handleAddCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputCode.trim()) return;
    const clean = inputCode.trim().toUpperCase();
    if (onAddCouponCode) {
      const success = await onAddCouponCode(clean);
      if (success) {
        setInputMessage({
          text: isAr ? 'تم إضافة الكوبون لمحفظتك بنجاح 🎉' : 'Kupon cüzdanınıza eklendi 🎉',
          type: 'success'
        });
        setInputCode('');
      } else {
        setInputMessage({
          text: isAr ? 'الكود غير صحيح أو منتهي الصلاحية ⚠️' : 'Geçersiz veya süresi dolmuş kupon ⚠️',
          type: 'error'
        });
      }
    } else {
      setInputMessage({
        text: isAr ? 'تم حفظ الكوبون بنجاح 🎉' : 'Kupon kaydedildi 🎉',
        type: 'success'
      });
      setInputCode('');
    }

    setTimeout(() => setInputMessage(null), 4000);
  };

  const copyToClipboard = (code: string) => {
    navigator.clipboard.writeText(code).then(() => {
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2500);
    });
  };

  // Filter coupons based on tab
  const filteredCoupons = coupons.filter(c => {
    const isExpired = c.expiryDate && new Date(c.expiryDate) < new Date();
    if (activeTab === 'expired') return isExpired || !c.isActive;
    if (isExpired || !c.isActive) return false;
    if (activeTab === 'group') return c.scope === 'product_group';
    if (activeTab === 'general') return c.scope === 'general';
    return true; // 'all'
  });

  const getThemeGradient = (theme?: string) => {
    switch (theme) {
      case 'orange':
        return 'from-orange-500 to-amber-600 border-orange-200 text-orange-900 bg-orange-50/50';
      case 'purple':
        return 'from-purple-600 to-indigo-600 border-purple-200 text-purple-900 bg-purple-50/50';
      case 'blue':
        return 'from-blue-600 to-cyan-600 border-blue-200 text-slate-900 bg-blue-50/50';
      case 'emerald':
        return 'from-emerald-600 to-teal-600 border-emerald-200 text-emerald-900 bg-emerald-50/50';
      default:
        return 'from-orange-500 to-amber-500 border-orange-200 text-orange-900 bg-orange-50/50';
    }
  };

  const getThemeBadgeBg = (theme?: string) => {
    switch (theme) {
      case 'orange': return 'bg-orange-500 text-white';
      case 'purple': return 'bg-purple-600 text-white';
      case 'blue': return 'bg-blue-600 text-white';
      case 'emerald': return 'bg-emerald-600 text-white';
      default: return 'bg-orange-500 text-white';
    }
  };

  return (
    <div className="container mx-auto px-3 md:px-6 py-6 md:py-10 max-w-7xl font-sans text-start animate-fade-in">
      
      {/* 1. Header Banner & Wallet Title */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-orange-950 rounded-3xl p-6 md:p-8 text-white shadow-xl relative overflow-hidden mb-8 border border-slate-800">
        <div className="absolute top-0 left-0 w-64 h-64 bg-orange-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute bottom-0 right-0 w-64 h-64 bg-purple-500/10 rounded-full blur-3xl pointer-events-none"></div>

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-orange-500/20 border border-orange-500/40 text-orange-400 text-xs font-bold mb-3">
              <i className="fas fa-ticket-alt text-xs"></i>
              <span>{isAr ? 'محفظة العروض والكوبونات الذكية' : 'Akıllı Kupon & Fırsat Cüzdanı'}</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-black text-white flex items-center gap-2">
              <span>{isAr ? 'كوبوناتي' : 'Kuponlarım'}</span>
              <span className="text-orange-400 text-lg">🎟️</span>
            </h1>
            <p className="text-xs md:text-sm text-slate-300 font-medium mt-1 max-w-xl">
              {isAr 
                ? 'استمتع بأقوى خصومات المجموعات والمنتجات المخصصة. استخدم الكوبونات مباشرة عند الشراء وضاعف توفيرك!'
                : 'Seçili ürünlerde geçerli özel grup indirimleri ve genel kuponlarınızla anında tasarruf edin!'}
            </p>
          </div>

          {/* Add Coupon Input Bar */}
          <div className="bg-white/10 backdrop-blur-md p-3 rounded-2xl border border-white/15 w-full md:w-auto md:min-w-[340px]">
            <form onSubmit={handleAddCode} className="flex gap-2">
              <input
                type="text"
                placeholder={isAr ? 'أدخل كود الكوبون هنا...' : 'Kupon kodunu girin...'}
                value={inputCode}
                onChange={(e) => setInputCode(e.target.value.toUpperCase())}
                className="bg-white/10 text-white placeholder-slate-400 text-xs font-mono font-black uppercase px-3 py-2.5 rounded-xl border border-white/20 focus:outline-none focus:ring-2 focus:ring-orange-500 flex-1 min-w-0"
              />
              <button
                type="submit"
                className="bg-orange-500 hover:bg-orange-600 text-white px-4 py-2.5 rounded-xl text-xs font-black transition shrink-0 shadow-md cursor-pointer flex items-center gap-1.5"
              >
                <i className="fas fa-plus"></i>
                <span>{isAr ? 'إضافة' : 'Ekle'}</span>
              </button>
            </form>
            {inputMessage && (
              <p className={`text-[11px] font-bold mt-2 ${inputMessage.type === 'success' ? 'text-emerald-400' : 'text-red-400'}`}>
                {inputMessage.text}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* 2. Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-6 no-scrollbar border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`px-4 py-2 rounded-xl text-xs font-black transition whitespace-nowrap cursor-pointer flex items-center gap-2 ${
            activeTab === 'all'
              ? 'bg-slate-900 text-white shadow-md'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
          }`}
        >
          <i className="fas fa-tags text-xs"></i>
          <span>{isAr ? 'جميع الكوبونات' : 'Tüm Kuponlar'}</span>
          <span className="bg-orange-500 text-white text-[10px] px-1.5 py-0.2 rounded-full">
            {coupons.filter(c => c.isActive && (!c.expiryDate || new Date(c.expiryDate) >= new Date())).length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('group')}
          className={`px-4 py-2 rounded-xl text-xs font-black transition whitespace-nowrap cursor-pointer flex items-center gap-2 ${
            activeTab === 'group'
              ? 'bg-orange-600 text-white shadow-md'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
          }`}
        >
          <i className="fas fa-boxes text-xs"></i>
          <span>{isAr ? 'خصومات المجموعات والمنتجات' : 'Grup ve Ürün İndirimleri'}</span>
          <span className="bg-orange-100 text-orange-800 text-[10px] px-1.5 py-0.2 rounded-full font-bold">
            {coupons.filter(c => c.scope === 'product_group' && c.isActive).length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('general')}
          className={`px-4 py-2 rounded-xl text-xs font-black transition whitespace-nowrap cursor-pointer flex items-center gap-2 ${
            activeTab === 'general'
              ? 'bg-blue-600 text-white shadow-md'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
          }`}
        >
          <i className="fas fa-percent text-xs"></i>
          <span>{isAr ? 'كوبونات عامة' : 'Genel Kuponlar'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('expired')}
          className={`px-4 py-2 rounded-xl text-xs font-black transition whitespace-nowrap cursor-pointer flex items-center gap-2 ${
            activeTab === 'expired'
              ? 'bg-slate-600 text-white shadow-md'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-500'
          }`}
        >
          <i className="fas fa-history text-xs"></i>
          <span>{isAr ? 'الكوبونات المنتهية' : 'Süresi Dolanlar'}</span>
        </button>
      </div>

      {/* 3. Coupon Cards Grid */}
      {filteredCoupons.length === 0 ? (
        <div className="bg-white border-2 border-slate-200 rounded-3xl p-12 text-center text-slate-400">
          <i className="fas fa-ticket-alt text-5xl mb-4 text-slate-300 block"></i>
          <h3 className="text-base font-black text-slate-700">
            {isAr ? 'لا توجد كوبونات في هذا القسم حالياً' : 'Bu kategoride kupon bulunamadı'}
          </h3>
          <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
            {isAr 
              ? 'تابع العروض الدورية واشترك في النشرة ليصلك أحدث كوبونات الخصم فور صدورها'
              : 'Yeni kuponlar eklendikçe burada listelenecektir.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredCoupons.map((coupon) => {
            const isExpired = coupon.expiryDate && new Date(coupon.expiryDate) < new Date();
            const isExpanded = expandedCouponId === coupon.id;

            // Resolve applicable products for group discounts
            const coveredProducts: Product[] = (coupon.applicableProductIds || [])
              .map(id => PRODUCTS_DB.find(p => p.id === id))
              .filter(Boolean) as Product[];

            const discountDisplay = coupon.discountType === 'percent' || (!coupon.discountType && coupon.discountPercent)
              ? `%${coupon.discountAmount || coupon.discountPercent}`
              : `${coupon.discountAmount || (coupon.discountPercent ? coupon.discountPercent * 10 : 350)} TL`;

            return (
              <div
                key={coupon.id}
                className={`relative rounded-3xl bg-white border-2 border-slate-200 shadow-xs hover:border-amber-400 hover:shadow-md transition-all duration-300 overflow-hidden flex flex-col justify-between p-5 ${
                  isExpired ? 'opacity-60 grayscale bg-slate-50' : ''
                }`}
              >
                {/* Top Badge & Code Header */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-xs font-black">
                      <i className="fas fa-bolt text-amber-600 text-[10px]"></i>
                      <span>{isAr ? (coupon.titleAr || 'كوبون خصم').replace(/(\d+)\s*(TL|₺|€|\$)/g, '$1 $2') : (coupon.titleTr || 'İndirim Kuponu')}</span>
                    </span>

                    <button
                      type="button"
                      onClick={() => copyToClipboard(coupon.code)}
                      className="inline-flex items-center gap-1 text-xs font-mono font-black text-slate-700 bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded-lg border border-slate-300 transition cursor-pointer"
                      title={isAr ? 'نسخ الكود' : 'Kodu Kopyala'}
                    >
                      <span>{coupon.code}</span>
                      <i className={`fas ${copiedCode === coupon.code ? 'fa-check text-emerald-600' : 'fa-copy text-slate-400'}`}></i>
                    </button>
                  </div>

                  {/* Prominent Discount Value */}
                  <div className="my-2">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                      {isAr ? 'قيمة الخصم المميزة' : 'İndirim Tutarı'}
                    </span>
                    <div dir="ltr" className="text-3xl md:text-4xl font-black text-amber-600 tracking-tight leading-none mt-1 inline-block">
                      {discountDisplay}
                    </div>
                  </div>

                  {/* Description / Scope */}
                  <p className="text-xs text-slate-600 font-medium leading-relaxed my-3 line-clamp-2">
                    {isAr 
                      ? (coupon.descriptionAr || 'خصم مميز يطبق عند استيفاء شروط الحد الأدنى للشراء.').replace(/(\d+)\s*(TL|₺|€|\$)/g, '$1 $2')
                      : (coupon.descriptionTr || 'Minimum sipariş tutarı sağlandığında geçerlidir.')}
                  </p>
                </div>

                {/* Condition Details Block */}
                <div className="space-y-2 py-3 my-2 border-t border-b border-slate-100 text-xs text-slate-700">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-semibold flex items-center gap-1.5">
                      <i className="fas fa-shopping-bag text-amber-500 text-[11px]"></i>
                      <span>{isAr ? 'الحد الأدنى للشراء:' : 'Minimum Sipariş:'}</span>
                    </span>
                    <span dir="ltr" className="font-extrabold text-slate-900">
                      {coupon.minOrderAmount ? `${coupon.minOrderAmount} TL` : (isAr ? 'بدون حد أدنى' : 'Alt Limit Yok')}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-semibold flex items-center gap-1.5">
                      <i className="fas fa-calendar-alt text-amber-500 text-[11px]"></i>
                      <span>{isAr ? 'تاريخ الانتهاء:' : 'Son Kullanma:'}</span>
                    </span>
                    <span className="font-extrabold text-slate-900 font-mono">
                      {coupon.expiryDate || '2026-12-31'}
                    </span>
                  </div>

                  {coveredProducts.length > 0 && (
                    <div className="pt-1">
                      <span className="text-[11px] text-slate-500 font-bold block mb-1.5">
                        {isAr ? 'المنتجات المشمولة بالعرض:' : 'Geçerli Ürünler:'}
                      </span>
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                        {coveredProducts.slice(0, 5).map((p, idx) => (
                          <img 
                            key={idx} 
                            src={getProductDefaultImage(p)} 
                            alt={p.nameAr} 
                            className="w-8 h-8 rounded-lg border border-slate-200 object-cover shrink-0" 
                            title={p.nameAr} loading="lazy" decoding="async"  width={32} height={32}/>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="flex items-center gap-2 pt-2">
                  {onApplyCouponToCart && (
                    <button
                      type="button"
                      onClick={() => onApplyCouponToCart(coupon)}
                      className="flex-1 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs py-2.5 px-3 rounded-xl transition cursor-pointer shadow-xs active:scale-95 flex items-center justify-center gap-1.5"
                    >
                      <i className="fas fa-check-circle"></i>
                      <span>{isAr ? 'تطبيق الكوبون' : 'Kuponu Uygula'}</span>
                    </button>
                  )}

                  {onNavigateToShop && (
                    <button
                      type="button"
                      onClick={() => onNavigateToShop(coupon)}
                      className="bg-slate-900 hover:bg-slate-800 text-white font-black text-xs py-2.5 px-3 rounded-xl transition cursor-pointer active:scale-95 flex items-center justify-center gap-1.5"
                    >
                      <i className="fas fa-shopping-basket text-[11px]"></i>
                      <span>{isAr ? 'تصفح العرض' : 'Ürünleri Gör'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

    </div>
  );
};
