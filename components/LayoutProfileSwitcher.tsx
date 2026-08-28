import React, { useState, useEffect } from 'react';
import { Lang } from '../types';

export type LayoutProfile = 'classic' | 'minimal' | 'bento' | 'luxury';

interface LayoutProfileSwitcherProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Lang;
  currentLayout: LayoutProfile;
  onChangeLayout: (layout: LayoutProfile) => void;
}

export const LAYOUT_OPTIONS: { id: LayoutProfile; nameAr: string; nameTr: string; descAr: string; descTr: string; icon: string; badgeAr: string; badgeTr: string }[] = [
  {
    id: 'classic',
    nameAr: '1. الستايل الأساسي الكلاسيكي (المعتمد)',
    nameTr: '1. Klasik Alâ Düzeni (Varsayılan)',
    descAr: 'التصميم المعتمد لشركة العلاء: تنقل متوازن، شبكة منتجات أفقية ورأسية واضحة، وزوايا انحناء متناسقة.',
    descTr: 'Dengeli gezinti, net ürün ızgarası ve standart yuvarlatılmış kart yapısı.',
    icon: 'fas fa-store',
    badgeAr: 'الأساسي 👑',
    badgeTr: 'Varsayılan 👑'
  },
  {
    id: 'minimal',
    nameAr: '2. ستايل الاستوديو المينيمال (Modern Studio)',
    nameTr: '2. Modern Minimalist Stüdyo',
    descAr: 'تنسيق عصري مقتضب بالكامل: هيدر نحيف جداً، حواف حادة وأنيقة (rounded-lg)، شبكة منتجات مكثفة وعرض أسرع.',
    descTr: 'İnce modern header, keskin ve zarif kenarlıklar, yoğun ve hızlı ürün listelemesi.',
    icon: 'fas fa-bolt',
    badgeAr: 'سريع وعصري ⚡',
    badgeTr: 'Hızlı & Minimal ⚡'
  },
  {
    id: 'bento',
    nameAr: '3. ستايل شبكة البينتو العصرية (Bento Layout)',
    nameTr: '3. Çağdaş Bento Grid Düzeni',
    descAr: 'تنسيق البينتو التفاعلي: كروت مقوسة بحجم أكبر (rounded-3xl)، ظلال ناعمة متعددة الطبقات، وعرض شبكي بطاقة بصرية عالية.',
    descTr: 'Kavisli büyük kartlar (rounded-3xl), yumuşak katmanlı gölgeler ve dinamik blok düzeni.',
    icon: 'fas fa-cubes',
    badgeAr: 'بينتو تفاعلي 🧩',
    badgeTr: 'Dinamik Bento 🧩'
  },
  {
    id: 'luxury',
    nameAr: '4. ستايل الواجهة الفاخرة للطباعة (Luxury Flagship)',
    nameTr: '4. Lüks Amiral Mağaza Düzeni',
    descAr: 'تصميم راقٍ بلمسات فاخرة: حواف ذهبية وأمبر دافئة، كروت مظللة بعناية، وعناوين ملكية عريضة لمنتجات المطبعة.',
    descTr: 'Sıcak amber/altın detaylar, özenle gölgelendirilmiş kartlar ve amiral mağaza görünümü.',
    icon: 'fas fa-crown',
    badgeAr: 'فاخر وراقي 💎',
    badgeTr: 'Lüks & Premium 💎'
  }
];

export const LayoutProfileSwitcher: React.FC<LayoutProfileSwitcherProps> = ({
  isOpen,
  onClose,
  lang,
  currentLayout,
  onChangeLayout
}) => {
  const isAr = lang === 'ar';
  const [selected, setSelected] = useState<LayoutProfile>(currentLayout);

  useEffect(() => {
    setSelected(currentLayout);
  }, [currentLayout, isOpen]);

  if (!isOpen) return null;

  const handleApply = (layoutId: LayoutProfile) => {
    setSelected(layoutId);
    onChangeLayout(layoutId);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-md z-[999999] flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full p-5 md:p-7 border border-slate-100 my-auto animate-fade-in text-start max-h-[90vh] overflow-y-auto custom-scrollbar">
        
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <span className="bg-orange-100 text-orange-600 text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider">
              {isAr ? 'تخصيص نمط الهيكل البصري' : 'Görsel Yapı Düzenleme'}
            </span>
            <h3 className="text-lg md:text-xl font-black text-slate-850 mt-1">
              {isAr ? 'اختر تصميم الموقع الهندسي (4 أشكال هيكلية)' : 'Site Yapısal Tasarımını Seçin (4 Düzen)'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 bg-slate-100 hover:bg-slate-200 text-slate-500 rounded-full flex items-center justify-center transition cursor-pointer"
          >
            <i className="fas fa-times text-sm"></i>
          </button>
        </div>

        <p className="text-xs text-slate-500 my-3 leading-relaxed">
          {isAr 
            ? 'يمكنك تغيير التنسيق الهيكلي الكامل للموقع والواجهات في أي وقت. يتوفر 4 أشكال هيكلية متكاملة، مع بقاء الستايل الأساسي هو الافتراضي.'
            : 'Sitenin tüm yapısal düzenini istediğiniz zaman değiştirebilirsiniz. 4 tam düzen seçeneği mevcuttur.'}
        </p>

        {/* 4 Layout Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 my-4">
          {LAYOUT_OPTIONS.map((opt) => {
            const isSelected = selected === opt.id;
            return (
              <div
                key={opt.id}
                onClick={() => handleApply(opt.id)}
                className={`p-4 rounded-2xl border-2 transition-all duration-300 cursor-pointer relative flex flex-col justify-between ${
                  isSelected 
                    ? 'border-orange-500 bg-orange-50/40 shadow-md ring-2 ring-orange-400/30' 
                    : 'border-slate-200/80 bg-slate-50/50 hover:bg-slate-100/60 hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className={`w-8 h-8 rounded-xl flex items-center justify-center text-sm ${
                      isSelected ? 'bg-orange-500 text-white shadow-xs' : 'bg-slate-200 text-slate-700'
                    }`}>
                      <i className={opt.icon}></i>
                    </span>
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                      isSelected ? 'bg-orange-500 text-white' : 'bg-slate-200 text-slate-600'
                    }`}>
                      {isAr ? opt.badgeAr : opt.badgeTr}
                    </span>
                  </div>

                  <h4 className="text-xs md:text-sm font-black text-slate-850 mb-1">
                    {isAr ? opt.nameAr : opt.nameTr}
                  </h4>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    {isAr ? opt.descAr : opt.descTr}
                  </p>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-200/60 flex items-center justify-between text-[11px] font-bold">
                  <span className={isSelected ? 'text-orange-600 font-extrabold' : 'text-slate-400'}>
                    {isSelected 
                      ? (isAr ? '✓ التصميم المطبق حالياً' : '✓ Etkin Düzen')
                      : (isAr ? 'اضغط لتطبيق هذا الهيكل' : 'Uygulamak için Tıklayın')}
                  </span>
                  <i className={`fas ${isSelected ? 'fa-check-circle text-orange-500 text-sm' : 'fa-arrow-left text-slate-300'}`}></i>
                </div>
              </div>
            );
          })}
        </div>

        {/* Modal Footer */}
        <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
          <button
            type="button"
            onClick={() => handleApply('classic')}
            className="text-xs text-slate-500 hover:text-slate-800 font-bold underline cursor-pointer"
          >
            {isAr ? 'إعادة للستايل الأساسي الافتراضي' : 'Varsayılan Klasik Düzene Dön'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-black transition cursor-pointer"
          >
            {isAr ? 'إغلاق' : 'Kapat'}
          </button>
        </div>

      </div>
    </div>
  );
};
