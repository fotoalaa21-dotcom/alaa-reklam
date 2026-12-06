import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Lang } from '../types';
import beforeFacadeRawImg from '../src/assets/images/before_facade_raw_1796294374351.jpg';
import afterFacadeLedImg from '../src/assets/images/after_facade_led_1796294372302.jpg';
import beforeCardsPlainImg from '../src/assets/images/before_cards_plain_1796294371635.jpg';
import afterCardsGoldImg from '../src/assets/images/after_cards_gold_1796294376860.jpg';
import beforeVanPlainImg from '../src/assets/images/before_van_plain_1796294372728.jpg';
import afterVanWrappedImg from '../src/assets/images/after_van_wrapped_1796294375043.jpg';

interface ComparisonCase {
  id: string;
  titleAr: string;
  titleTr: string;
  descAr: string;
  descTr: string;
  beforeImg: string;
  afterImg: string;
  categoryAr: string;
  categoryTr: string;
}

const COMPARISON_CASES: ComparisonCase[] = [
  {
    id: 'signage-1',
    titleAr: 'تركيب واجهة محل وكتابة 3D مضاءة LED',
    titleTr: 'Mağaza Dış Cephe 3D LED Işıklı Kutu Harf Tabela',
    descAr: 'تحويل واجهة مبنى قديمة إلى واجهة عصرية بستانلس ستيل ذهبي وإضاءة خلفية دافئة.',
    descTr: 'Eski bina cephesinin paslanmaz gold ve arkadan aydınlatmalı LED tabela ile modernleşmesi.',
    beforeImg: beforeFacadeRawImg,
    afterImg: afterFacadeLedImg,
    categoryAr: 'أرمات وواجهات',
    categoryTr: 'Tabela & Cephe',
  },
  {
    id: 'cards-1',
    titleAr: 'طباعة كروت شخصية مع سيلوفان مطفي وبصمة ذهبية',
    titleTr: 'Mat Selefonlu ve Altın Yaldızlı Lüks Kartvizit Baskısı',
    descAr: 'المقارنة بين الكرت العادي والكرت الفاخر المعالج بالحرارة وبصمة الذهب البارزة.',
    descTr: 'Standart ham kağıt ile 350gr mat selefon + kabartma lak altın yaldız farkı.',
    beforeImg: beforeCardsPlainImg,
    afterImg: afterCardsGoldImg,
    categoryAr: 'مطبوعات تجارية',
    categoryTr: 'Kurumsal Baskı',
  },
  {
    id: 'vehicle-1',
    titleAr: 'تغليف سيارة توزيع تجارية بشرائح فينيل مقاوِم للشمس',
    titleTr: 'Ticari Araç Giydirme ve Güneş Korumalı Cast Folyo',
    descAr: 'تغليف كامل لسيارة الشحن بشعار الشركة وتفاصيل التواصل بألوان حادة ومقاومة للخدش.',
    descTr: 'Şirket dağıtım aracının full dijital baskı cast folyo ile kaplanması.',
    beforeImg: beforeVanPlainImg,
    afterImg: afterVanWrappedImg,
    categoryAr: 'تغليف سيارات',
    categoryTr: 'Araç Giydirme',
  }
];

interface BeforeAfterSliderProps {
  lang: Lang;
  onOrderClick?: () => void;
}

export const BeforeAfterSlider: React.FC<BeforeAfterSliderProps> = ({ lang, onOrderClick }) => {
  const [activeCaseIndex, setActiveCaseIndex] = useState(0);
  const [sliderPosition, setSliderPosition] = useState(50); // percentage 0 - 100
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const activeCase = COMPARISON_CASES[activeCaseIndex];

  const handleMove = useCallback((clientX: number) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = clientX - rect.left;
    let percentage = (x / rect.width) * 100;
    if (percentage < 0) percentage = 0;
    if (percentage > 100) percentage = 100;
    setSliderPosition(percentage);
  }, []);

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    handleMove(e.clientX);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches[0]) {
      handleMove(e.touches[0].clientX);
    }
  };

  useEffect(() => {
    const handleMouseUp = () => setIsDragging(false);
    const handleMouseMove = (e: MouseEvent) => {
      if (isDragging) {
        handleMove(e.clientX);
      }
    };

    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('mousemove', handleMouseMove);
    return () => {
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('mousemove', handleMouseMove);
    };
  }, [isDragging, handleMove]);

  return (
    <section className="py-16 bg-gradient-to-b from-slate-900 via-slate-950 to-slate-900 text-white relative border-t border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-10 space-y-3">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-orange-500/10 border border-orange-500/30 text-orange-400 text-xs font-black tracking-wide uppercase">
            <span>✨ {lang === 'ar' ? 'معرض الأعمال قبل وبعد التنفيذ' : 'Önce & Sonra Baskı Karşılaştırması'}</span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-black text-white tracking-tight">
            {lang === 'ar' ? 'جودة وتأثير الطباعة على أرض الواقع 🔍' : 'Baskı ve Tabelada Dönüşüm Kalitesi 🔍'}
          </h2>
          <p className="text-slate-400 text-xs sm:text-sm font-medium leading-relaxed">
            {lang === 'ar'
              ? 'اسحب الشريط التفاعلي لمقارنة جودة وأناقة اللوحات والمطبوعات قبل وبعد معالجتها في مطبعة علاء.'
              : 'Alaa Reklam tesislerimizde işlenen tabela ve baskı ürünlerinin öncesi ve sonrası farkını kaydırarak görün.'}
          </p>
        </div>

        {/* Category Tabs */}
        <div className="flex flex-wrap items-center justify-center gap-2 mb-8">
          {COMPARISON_CASES.map((item, idx) => (
            <button
              key={item.id}
              onClick={() => {
                setActiveCaseIndex(idx);
                setSliderPosition(50);
              }}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer border ${
                activeCaseIndex === idx
                  ? 'bg-orange-500 text-white border-orange-400 shadow-lg shadow-orange-500/25 scale-105'
                  : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-700/80'
              }`}
            >
              {lang === 'ar' ? item.categoryAr : item.categoryTr}
            </button>
          ))}
        </div>

        {/* Main Interactive Comparison Container */}
        <div className="max-w-4xl mx-auto bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl">
          <div
            ref={containerRef}
            onMouseDown={handleMouseDown}
            onTouchMove={handleTouchMove}
            className="relative h-[340px] sm:h-[480px] w-full select-none cursor-ew-resize overflow-hidden group touch-none"
          >
            {/* After Image (Background / Base Layer) */}
            <img
              src={activeCase.afterImg}
              alt="After Print"
              className="absolute inset-0 w-full h-full object-cover pointer-events-none" loading="lazy" decoding="async"  width={400} height={400}/>
            {/* Badge AFTER */}
            <div className="absolute top-4 right-4 z-20 bg-emerald-600/90 backdrop-blur-md text-white px-3.5 py-1.5 rounded-xl font-black text-xs shadow-lg border border-emerald-400/30 flex items-center gap-1.5">
              <span>✨ {lang === 'ar' ? 'بعد التنفيذ (النتيجة النهائية)' : 'Sonra (Alaa Kalitesi)'}</span>
            </div>

            {/* Before Image (Clipped Overlay Layer) */}
            <div
              className="absolute inset-0 overflow-hidden pointer-events-none"
              style={{ width: `${sliderPosition}%` }}
            >
              <img
                src={activeCase.beforeImg}
                alt="Before Print"
                className="absolute inset-0 h-full max-w-none object-cover"
                style={{ width: containerRef.current ? `${containerRef.current.clientWidth}px` : '100%' }} loading="lazy" decoding="async"  width={400} height={400}/>
              {/* Badge BEFORE */}
              <div className="absolute top-4 left-4 z-20 bg-slate-900/90 backdrop-blur-md text-slate-200 px-3.5 py-1.5 rounded-xl font-black text-xs shadow-lg border border-slate-700 flex items-center gap-1.5">
                <span>📷 {lang === 'ar' ? 'قبل التنفيذ (الخام)' : 'Önce (Ham Hali)'}</span>
              </div>
            </div>

            {/* Draggable Vertical Slider Handle Line */}
            <div
              className="absolute top-0 bottom-0 w-1 bg-gradient-to-b from-orange-400 via-orange-500 to-amber-400 z-30 shadow-[0_0_15px_rgba(249,115,22,0.8)]"
              style={{ left: `${sliderPosition}%` }}
            >
              {/* Handle Knob */}
              <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-10 h-10 rounded-full bg-orange-500 text-white border-2 border-white shadow-2xl flex items-center justify-center font-black text-xs cursor-ew-resize group-hover:scale-110 transition-transform">
                <i className="fas fa-arrows-alt-h"></i>
              </div>
            </div>
          </div>

          {/* Details & CTA Banner under slider */}
          <div className="p-6 bg-slate-900/95 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 text-start">
              <h3 className="text-base sm:text-lg font-black text-white">
                {lang === 'ar' ? activeCase.titleAr : activeCase.titleTr}
              </h3>
              <p className="text-xs text-slate-400 font-medium max-w-2xl">
                {lang === 'ar' ? activeCase.descAr : activeCase.descTr}
              </p>
            </div>

            {onOrderClick && (
              <button
                onClick={onOrderClick}
                className="bg-orange-500 hover:bg-orange-600 active:scale-95 text-white font-black text-xs py-3 px-6 rounded-2xl shadow-xl shadow-orange-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer shrink-0"
              >
                <span>{lang === 'ar' ? 'اطلب تصميم مشابه الآن 🚀' : 'Benzer Tasarım Siparişi Ver'}</span>
                <i className="fas fa-arrow-left rtl:rotate-0 ltr:rotate-180"></i>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
