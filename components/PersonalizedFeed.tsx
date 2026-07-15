import React, { useState } from 'react';
import { Lang, Product, CartItem } from '../types';
import { PRODUCTS_DB } from '../constants';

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
  const [selectedPersona, setSelectedPersona] = useState<string | null>(null);

  const isAr = lang === 'ar';

  // Define our professional curated business bundles
  const bundles = [
    {
      id: 'new_restaurant',
      icon: '🍔',
      titleAr: 'باقة تجهيز المطاعم والمقاهي 🍽️',
      titleTr: 'Restoran & Kafe Paket Çözümü 🍽️',
      descAr: 'كل ما تحتاجه لإطلاق مشروع الأطعمة والمشروبات الخاص بك بتميز واحترافية: منيو فاخر، ستيكرات لاصقة للتغليف، ولوحات إعلانية خارجية.',
      descTr: 'İşletmenizi gururla açın! Menü baskısı, ambalaj çıkartmaları ve ışıklı dış cephe tabelasını tek bir indirimli pakette birleştirdik.',
      coupon: 'ALAAMEAL15',
      discount: '15%',
      bgClass: 'bg-emerald-50/40 border-emerald-100 hover:border-emerald-200',
      iconBg: 'bg-emerald-500 text-white',
      products: PRODUCTS_DB.filter(p => p.categoryId === 14 || p.categoryId === 2 || p.categoryId === 3).slice(0, 3)
    },
    {
      id: 'brand_identity',
      icon: '👔',
      titleAr: 'باقة الهوية البصرية وكروت الأعمال 💼',
      titleTr: 'Kurumsal Kimlik & Kartvizit Paketi 💼',
      descAr: 'انطباع أول يدوم للأبد لشركتك. نقترح عليك كروت أعمال فاخرة بنقش الذهب البارز، مع أكياس ورقية مخصصة وفولدرات تحمل شعارك الأنيق.',
      descTr: 'İlk izlenim her şeydir! Kabartma laklı altın yaldızlı kartvizitler, özel kağıt poşetler ve kurumsal dosyaları tek pakette toplayın.',
      coupon: 'ALAABRAND15',
      discount: '15%',
      bgClass: 'bg-blue-50/40 border-blue-100 hover:border-blue-200',
      iconBg: 'bg-blue-500 text-white',
      products: PRODUCTS_DB.filter(p => p.categoryId === 9 || p.categoryId === 18 || p.categoryId === 14).slice(0, 3)
    },
    {
      id: 'shop_signage',
      icon: '🏢',
      titleAr: 'باقة اللوحات والديكور الإعلاني للمتاجر 📣',
      titleTr: 'Mağaza Tabelası & Reklam Paketi 📣',
      descAr: 'لوحة المحل هي بوابتك الذهبية لجذب المشاة والسيارات. نقترح عليك لوحات مضيئة ميتالايز وستيكرات الفينيل المقاوم للرطوبة والشمس.',
      descTr: 'Müşterilerinizi kapıda karşılayın! Solmaya ve suya dayanıklı kaliteli vinil folyolar ile modern ışıklı tabela çözümleri bir arada.',
      coupon: 'ALAASIGN15',
      discount: '15%',
      bgClass: 'bg-orange-50/40 border-orange-100 hover:border-orange-200',
      iconBg: 'bg-orange-500 text-white',
      products: PRODUCTS_DB.filter(p => p.categoryId === 2 || p.categoryId === 3).slice(0, 3)
    }
  ];

  const handleSelectBundle = (id: string) => {
    setSelectedPersona(selectedPersona === id ? null : id);
  };

  const activeBundles = selectedPersona 
    ? bundles.filter(b => b.id === selectedPersona) 
    : bundles;

  return (
    <div className="w-full bg-[#fafbfc] border-y border-slate-200/60 py-12 text-start font-sans">
      <div className="container mx-auto px-4 max-w-5xl">
        
        {/* Section Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6 mb-8">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="bg-orange-500 text-white text-[10px] font-black uppercase px-2.5 py-1 rounded-md flex items-center gap-1 shadow-xs">
                <i className="fas fa-gift text-[9px]"></i>
                <span>{isAr ? 'عروض حصرية' : 'ÖZEL FIRSATLAR'}</span>
              </span>
            </div>
            <h2 className="text-xl md:text-2xl font-black text-slate-800 tracking-tight">
              {isAr ? 'باقات المطبوعات المتكاملة لمشروعك 🎁' : 'İşletmenize Özel Hazır Paketler 🎁'}
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed max-w-2xl">
              {isAr 
                ? 'اختر نوع نشاطك التجاري لنعرض لك الباقة المطبوعة الأنسب لاحتياجاتك لتبدأ بقوة مع كود خصم فوري وحصري!'
                : 'İşletmenizin türünü seçerek ihtiyacınız olan en uygun hazır baskı setini ve size özel tanımlı indirim kuponunu anında keşfedin!'}
            </p>
          </div>

          {/* Quick Filter Buttons */}
          <div className="flex flex-wrap items-center gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-xs max-w-full">
            <span className="text-[10px] text-slate-400 font-extrabold px-2 uppercase">
              {isAr ? 'تصفية حسب نوع عملك:' : 'İşletme Türü:'}
            </span>
            <button
              onClick={() => handleSelectBundle('new_restaurant')}
              className={`text-[11px] font-bold px-3 py-1.5 rounded-xl transition cursor-pointer ${selectedPersona === 'new_restaurant' ? 'bg-[#203a54] text-white' : 'bg-slate-50 hover:bg-slate-100 text-slate-700'}`}
            >
              🍔 {isAr ? 'مطعم ومقهى' : 'Restoran & Kafe'}
            </button>
            <button
              onClick={() => handleSelectBundle('brand_identity')}
              className={`text-[11px] font-bold px-3 py-1.5 rounded-xl transition cursor-pointer ${selectedPersona === 'brand_identity' ? 'bg-[#203a54] text-white' : 'bg-slate-50 hover:bg-slate-100 text-slate-700'}`}
            >
              👔 {isAr ? 'هوية بصرية' : 'Kurumsal Kimlik'}
            </button>
            <button
              onClick={() => handleSelectBundle('shop_signage')}
              className={`text-[11px] font-bold px-3 py-1.5 rounded-xl transition cursor-pointer ${selectedPersona === 'shop_signage' ? 'bg-[#203a54] text-white' : 'bg-slate-50 hover:bg-slate-100 text-slate-700'}`}
            >
              🏢 {isAr ? 'لوحة وديكور' : 'Tabela & Dış Cephe'}
            </button>
            {selectedPersona && (
              <button
                onClick={() => setSelectedPersona(null)}
                className="text-[10px] text-rose-500 hover:text-rose-700 font-extrabold px-2 py-1 bg-rose-50 rounded-lg hover:bg-rose-100 transition cursor-pointer"
              >
                {isAr ? 'عرض الكل' : 'Hepsini Göster'}
              </button>
            )}
          </div>
        </div>

        {/* Dynamic Display Grid */}
        <div className="grid grid-cols-1 gap-6">
          {activeBundles.map((bundle) => (
            <div
              key={bundle.id}
              className={`p-6 rounded-[28px] border shadow-xs transition-all duration-300 hover:shadow-md flex flex-col md:flex-row gap-5 items-start ${bundle.bgClass}`}
            >
              {/* Icon */}
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-xs text-xl ${bundle.iconBg}`}>
                {bundle.icon}
              </div>

              {/* Bundle Content */}
              <div className="flex-1 space-y-4 text-start w-full">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-extrabold text-[#203a54] text-base">
                      {isAr ? bundle.titleAr : bundle.titleTr}
                    </h3>
                    <span className="bg-red-500 text-white text-[9px] font-black px-2 py-0.5 rounded-md uppercase">
                      {isAr ? `توفير ${bundle.discount}` : `%${bundle.discount} İNDİRİM`}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed font-medium">
                    {isAr ? bundle.descAr : bundle.descTr}
                  </p>
                </div>

                {/* Display Products inside the bundle */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-2">
                  {bundle.products.map((prod: Product) => (
                    <div
                      key={prod.id}
                      className="bg-white border border-slate-100 rounded-2xl p-3 shadow-2xs hover:border-blue-200 transition flex flex-col justify-between"
                    >
                      <div className="flex gap-2.5 items-start mb-3">
                        <img
                          src={prod.image}
                          alt={prod.nameAr}
                          className="w-12 h-12 object-cover rounded-xl border border-slate-100 shrink-0"
                          referrerPolicy="no-referrer"
                        />
                        <div className="space-y-0.5">
                          <h4 className="font-extrabold text-xs text-slate-800 line-clamp-1">
                            {isAr ? prod.nameAr : prod.nameTr}
                          </h4>
                          <span className="text-[10px] text-slate-400 block font-mono">
                            {prod.price} {isAr ? 'ليرة' : 'TL'} {isAr ? 'تبدأ من' : 'başlayan'}
                          </span>
                        </div>
                      </div>

                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenProductModal(prod)}
                          className="flex-1 bg-slate-50 hover:bg-slate-100 text-slate-700 font-extrabold text-[10px] py-1.5 px-2 rounded-lg transition cursor-pointer text-center"
                        >
                          {isAr ? 'تفاصيل السعر' : 'Detayları Gör'}
                        </button>
                        <button
                          type="button"
                          onClick={() => addToCart({
                            id: `${prod.id}_${Date.now()}`,
                            productId: prod.id,
                            productName: isAr ? prod.nameAr : prod.nameTr,
                            price: prod.price,
                            quantity: 1,
                            image: prod.image,
                          })}
                          className="bg-[#203a54] hover:bg-slate-800 text-white p-1.5 rounded-lg transition shrink-0 cursor-pointer"
                          title="Add to Cart"
                        >
                          <i className="fas fa-shopping-bag text-xs"></i>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Coupon Badge */}
                <div className="flex flex-wrap items-center gap-3 bg-white/80 border border-slate-200/50 p-3 rounded-2xl max-w-md">
                  <i className="fas fa-bolt text-amber-500 text-xs animate-bounce"></i>
                  <div className="flex-1 min-w-[150px]">
                    <span className="text-[9px] uppercase tracking-wider text-slate-400 font-bold block">
                      {isAr ? 'كوبون الخصم الخاص بالباقة لتستخدمه بالسلة:' : 'Sepette Geçerli Pakete Özel Kupon:'}
                    </span>
                    <span className="font-mono font-black text-xs text-amber-700 bg-amber-100/60 px-2.5 py-1 rounded-md inline-block mt-0.5 select-all">
                      {bundle.coupon}
                    </span>
                  </div>
                </div>

              </div>
            </div>
          ))}
        </div>

      </div>
    </div>
  );
});
