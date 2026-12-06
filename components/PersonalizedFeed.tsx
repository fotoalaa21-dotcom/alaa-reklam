import React, { useState } from 'react';
import { Lang, Product, CartItem } from '../types';
import { PRODUCTS_DB } from '../constants';
import { useCurrency } from '../CurrencyContext';
import { getProductDefaultImage } from '../utils/productImageHelper';

interface PersonalizedFeedProps {
  lang: Lang;
  onOpenProductModal: (prod: Product) => void;
  addToCart: (item: any) => void;
  favorites: string[];
  toggleFavorite: (id: string) => void;
  cart: CartItem[];
  setPage: (page: string) => void;
}

export const PersonalizedFeed: React.FC<PersonalizedFeedProps> = React.memo(({
  lang,
  onOpenProductModal,
  addToCart,
}) => {
  const { formatPrice } = useCurrency();
  const [selectedPersona, setSelectedPersona] = useState<string | null>(null);
  const [copiedCoupon, setCopiedCoupon] = useState<string | null>(null);

  const isAr = lang === 'ar';

  const bundles = [
    {
      id: 'new_restaurant',
      icon: '🍔',
      titleAr: 'تجهيز المطاعم والمقاهي 🍽️',
      titleTr: 'Restoran & Kafe Paketi 🍽️',
      descAr: 'كل ما تحتاجه لإطلاق مشروع الأطعمة والمشروبات بتميز: منيو فاخر، ستيكرات لاصقة للتغليف، ولوحات إعلانية مخصصة.',
      descTr: 'İşletmenizi gururla açın! Menü baskısı, ambalaj çıkartmaları ve ışıklı tabelayı bir arada sunan özel set.',
      coupon: 'ALAAMEAL15',
      discount: '15%',
      bgClass: 'bg-white border-slate-200/80 hover:border-emerald-300',
      iconBg: 'bg-emerald-50 text-emerald-600',
      products: PRODUCTS_DB.filter(p => p.catId === 14 || p.catId === 2 || p.catId === 3).slice(0, 3)
    },
    {
      id: 'brand_identity',
      icon: '👔',
      titleAr: 'الهوية البصرية والشركات 💼',
      titleTr: 'Kurumsal Kimlik Paketi 💼',
      descAr: 'انطباع أول يدوم لشركتك. كروت أعمال فاخرة بنقش الذهب البارز، مع أكياس ورقية مخصصة وفولدرات متميزة للوثائق.',
      descTr: 'İlk izlenim her şeydir! Kabartma laklı altın yaldızlı kartvizitler, kurumsal klasörler ve logolu poşetler.',
      coupon: 'ALAABRAND15',
      discount: '15%',
      bgClass: 'bg-white border-slate-200/80 hover:border-blue-300',
      iconBg: 'bg-blue-50 text-blue-600',
      products: PRODUCTS_DB.filter(p => p.catId === 9 || p.catId === 18 || p.catId === 14).slice(0, 3)
    },
    {
      id: 'shop_signage',
      icon: '🏢',
      titleAr: 'اللوحات والديكور الإعلاني 📣',
      titleTr: 'Mağaza Tabela Seti 📣',
      descAr: 'بوابتك الذهبية لجذب المشاة والسيارات. لوحات مضيئة ميتالايز وستيكرات الفينيل المقاومة للشمس والرطوبة وعوامل الجو.',
      descTr: 'Müşterilerinizi kapıda karşılayın! Solmaya dayanıklı kaliteli vinil folyolar ile modern ışıklı tabela çözümleri.',
      coupon: 'ALAASIGN15',
      discount: '15%',
      bgClass: 'bg-white border-slate-200/80 hover:border-orange-300',
      iconBg: 'bg-orange-50 text-orange-600',
      products: PRODUCTS_DB.filter(p => p.catId === 2 || p.catId === 3).slice(0, 3)
    }
  ];

  const handleSelectBundle = (id: string) => {
    setSelectedPersona(selectedPersona === id ? null : id);
  };

  const handleCopyCoupon = (coupon: string, e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(coupon).then(() => {
      setCopiedCoupon(coupon);
      setTimeout(() => setCopiedCoupon(null), 2000);
    }).catch(err => console.error("Could not copy code", err));
  };

  const activeBundles = selectedPersona 
    ? bundles.filter(b => b.id === selectedPersona) 
    : bundles;

  return (
    <div className="w-full bg-slate-50 border-y border-slate-200/60 py-8 text-start font-sans">
      <div className="container mx-auto px-4 max-w-5xl">
        
        {/* Section Header & Compact Filters */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <span className="bg-orange-500 text-white text-[11px] font-black uppercase px-2 py-0.5 rounded-md flex items-center gap-1 shadow-xs">
                <i className="fas fa-gift text-[11px]"></i>
                <span>{isAr ? 'عروض حصرية' : 'ÖZEL FIRSATLAR'}</span>
              </span>
            </div>
            <h2 className="text-lg md:text-xl font-black text-slate-800 tracking-tight">
              {isAr ? 'باقات المطبوعات المتكاملة 🎁' : 'İşletmenize Özel Hazır Paketler 🎁'}
            </h2>
            <p className="text-[11px] text-slate-500 max-w-xl leading-snug">
              {isAr 
                ? 'اختر باقة نشاطك التجاري المخصصة لتبدأ بقوة واحترافية عالية مع كود خصم فوري ومباشر.'
                : 'İşletmenizin türüne özel en uygun hazır baskı setini ve kuponunu keşfederek hemen başlayın.'}
            </p>
          </div>

          {/* Compact Filter Chips (Aligned Left/Center) */}
          <div className="flex flex-wrap items-center gap-1 bg-slate-100/80 p-1 rounded-xl border border-slate-200/60">
            <button
              onClick={() => setSelectedPersona(null)}
              className={`text-[10px] font-extrabold px-2.5 py-1 rounded-lg transition cursor-pointer ${!selectedPersona ? 'bg-white text-slate-800 shadow-2xs' : 'text-slate-500 hover:text-slate-800'}`}
            >
              {isAr ? 'عرض الكل' : 'Tümü'}
            </button>
            <button
              onClick={() => handleSelectBundle('new_restaurant')}
              className={`text-[10px] font-extrabold px-2.5 py-1 rounded-lg transition cursor-pointer ${selectedPersona === 'new_restaurant' ? 'bg-slate-900 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-800'}`}
            >
              🍔 {isAr ? 'مطعم ومقهى' : 'Restoran'}
            </button>
            <button
              onClick={() => handleSelectBundle('brand_identity')}
              className={`text-[10px] font-extrabold px-2.5 py-1 rounded-lg transition cursor-pointer ${selectedPersona === 'brand_identity' ? 'bg-slate-900 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-800'}`}
            >
              👔 {isAr ? 'هوية بصرية' : 'Kimlik'}
            </button>
            <button
              onClick={() => handleSelectBundle('shop_signage')}
              className={`text-[10px] font-extrabold px-2.5 py-1 rounded-lg transition cursor-pointer ${selectedPersona === 'shop_signage' ? 'bg-slate-900 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-800'}`}
            >
              🏢 {isAr ? 'لوحة وديكور' : 'Tabela'}
            </button>
          </div>
        </div>

        {/* Responsive Grid/Carousel Layout */}
        <div className="flex overflow-x-auto snap-x snap-mandatory scrollbar-none pb-2 -mx-4 px-4 md:mx-0 md:px-0 md:grid md:grid-cols-3 md:overflow-x-visible md:pb-0 gap-4">
          {activeBundles.map((bundle) => (
            <div
              key={bundle.id}
              className={`snap-center shrink-0 w-[85%] sm:w-[60%] md:w-auto bg-white p-4.5 rounded-2xl border shadow-2xs hover:shadow-xs transition-all duration-300 flex flex-col justify-between ${bundle.bgClass}`}
            >
              {/* Compact Card Header */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-base ${bundle.iconBg}`}>
                      {bundle.icon}
                    </div>
                    <h3 className="font-extrabold text-slate-800 text-xs tracking-tight line-clamp-1">
                      {isAr ? bundle.titleAr : bundle.titleTr}
                    </h3>
                  </div>
                  <span className="bg-red-500 text-white text-[11px] font-black px-1.5 py-0.5 rounded-md uppercase shrink-0">
                    {isAr ? `توفير ${bundle.discount}` : `%${bundle.discount} İNDİRİM`}
                  </span>
                </div>

                {/* 2-line Description */}
                <p className="text-[10px] text-slate-500 leading-relaxed font-medium line-clamp-2 min-h-[2.5rem]">
                  {isAr ? bundle.descAr : bundle.descTr}
                </p>
              </div>

              {/* Products included - Minimal layout */}
              <div className="mt-3 pt-2.5 border-t border-slate-100/80">
                <span className="text-[11px] text-slate-400 font-bold block mb-1.5 uppercase">
                  {isAr ? 'المحتويات الموصى بها:' : 'Önerilen İçerik:'}
                </span>
                <div className="flex flex-col gap-1.5">
                  {bundle.products.map((prod: Product) => (
                    <div
                      key={prod.id}
                      onClick={() => onOpenProductModal(prod)}
                      className="flex items-center justify-between gap-2 p-1.5 bg-slate-50/50 hover:bg-slate-50 border border-slate-100/50 rounded-lg transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={getProductDefaultImage(prod)}
                          alt={prod.nameAr}
                          className="w-7 h-7 object-cover rounded-md border border-slate-100 shrink-0 transition-opacity duration-300"
                          referrerPolicy="no-referrer"
                          loading="lazy"
                         decoding="async" width={28} height={28}/>
                        <span className="font-bold text-[10px] text-slate-700 truncate min-w-0">
                          {isAr ? prod.nameAr : prod.nameTr}
                        </span>
                      </div>
                      <span dir="ltr" className="text-[11px] text-slate-400 shrink-0 font-mono inline-block">
                        {formatPrice(prod.price || 0)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Sleek integrated Coupon & Copy Button */}
              <div className="mt-3 pt-2.5 border-t border-slate-100/80 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 min-w-0">
                  <span className="text-[11px] text-slate-400 font-bold shrink-0">
                    {isAr ? 'كوبون:' : 'Kupon:'}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => handleCopyCoupon(bundle.coupon, e)}
                    className="font-mono text-[11px] font-extrabold text-slate-900 bg-slate-900/5 hover:bg-slate-900/10 px-2 py-0.5 rounded-full transition flex items-center gap-1 cursor-pointer truncate min-w-0"
                    title={isAr ? 'نسخ الكود' : 'Kopyala'}
                  >
                    <span>{bundle.coupon}</span>
                    <i className={`fas ${copiedCoupon === bundle.coupon ? 'fa-check text-emerald-500' : 'fa-copy'} text-[11px]`}></i>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    // Quick-add all items of the bundle to the cart
                    bundle.products.forEach((prod) => {
                      addToCart({
                        id: `${prod.id}_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
                        productId: prod.id,
                        productName: isAr ? prod.nameAr : prod.nameTr,
                        price: prod.price,
                        quantity: 1,
                        image: prod.image,
                      });
                    });
                  }}
                  className="bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-extrabold px-2.5 py-1 rounded-lg transition shrink-0 cursor-pointer flex items-center gap-1"
                >
                  <i className="fas fa-shopping-bag text-[11px]"></i>
                  <span>{isAr ? 'إضافة الكل' : 'Seti Ekle'}</span>
                </button>
              </div>

            </div>
          ))}
        </div>

      </div>
    </div>
  );
});
