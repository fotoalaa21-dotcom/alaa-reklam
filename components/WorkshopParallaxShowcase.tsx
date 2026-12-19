import React, { useEffect, useRef, useState } from 'react';
import { Lang } from '../types';
import { DEFAULT_PORTFOLIO_ITEMS } from '../firebaseService';

interface WorkshopParallaxShowcaseProps {
  lang: Lang;
  onRequestQuote: () => void;
  onExploreCategory: (catId: number) => void;
}

interface ParallaxCraftStage {
  id: string;
  catId: number;
  tag: string;
  title: string;
  subtitle: string;
  specBadge: string;
  imageUrl: string;
  highlightLabel: string;
}

export const WorkshopParallaxShowcase: React.FC<WorkshopParallaxShowcaseProps> = ({
  lang,
  onRequestQuote,
  onExploreCategory,
}) => {
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const tr3 = (ar: string, tr: string, en: string) => (isAr ? ar : isEn ? en : tr);

  const sectionRef = useRef<HTMLElement>(null);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [activeStageIdx, setActiveStageIdx] = useState(0);
  const [pointerOffset, setPointerOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const stages: ParallaxCraftStage[] = [
    {
      id: 'led-3d',
      catId: 1,
      tag: tr3('صالة الإضاءة والحروف البارزة', '3D Işıklı Kutu Harf Atölyesi', '3D LED Signage Studio'),
      title: tr3('حروف بارزة مضيئة بإتقان معماري', 'Mimari Hassasiyette 3D LED Tabelalar', 'Architectural 3D Illuminated Letters'),
      subtitle: tr3(
        'تفصيل دقيق للأكريليك والستانلس ستيل مع شاسيه حديد مجلفن وإضاءة مقاومة للأمطار والشمس.',
        'Pleksi ve paslanmaz krom kesim, galvaniz şase ve dış mekan hava koşullarına dayanıklı LED sistemler.',
        'Precision acrylic & stainless steel fabrication with galvanized steel frame and weatherproof LEDs.'
      ),
      specBadge: '4 mm Acrylic + LED',
      imageUrl: DEFAULT_PORTFOLIO_ITEMS[0]?.imageUrl || '',
      highlightLabel: tr3('ضمان ألوان وإضاءة', 'Renk & LED Garantisi', 'Color & LED Warranty'),
    },
    {
      id: 'cnc-alucobond',
      catId: 2,
      tag: tr3('قسم الليزر وروتر CNC', 'Lazer & CNC Router Hattı', 'Laser & CNC Router Bay'),
      title: tr3('تكسية واجهات ألكوبوند وتفريز دقيق', 'Kompozit Cephe & Hassas CNC Kesim', 'Alucobond Facades & Precision CNC'),
      subtitle: tr3(
        'قص وتفريز ألواح الألكوبوند والفوركس على طاولات صناعية واسعة لتسليم مشاريع المحلات والمعارض بسرعة.',
        'Mağaza ve showroom projeleri için geniş tablalı CNC router ile kompozit ve forex kesim çözümleri.',
        'Wide-bed industrial CNC routing for composite panels, forex, and turnkey storefront facades.'
      ),
      specBadge: '200x400 cm CNC',
      imageUrl: DEFAULT_PORTFOLIO_ITEMS[2]?.imageUrl || DEFAULT_PORTFOLIO_ITEMS[0]?.imageUrl || '',
      highlightLabel: tr3('تنفيذ وتركيب متكامل', 'Anahtar Teslim Montaj', 'Turnkey Installation'),
    },
    {
      id: 'luxury-packaging',
      catId: 3,
      tag: tr3('مطبعة الأوفست والتغليف', 'Ofset Baskı & Lüks Ambalaj', 'Offset Print & Packaging'),
      title: tr3('علب وأكياس وكروت بهوية علامتك', 'Markanıza Özel Kutu, Çanta & Kartvizit', 'Custom Boxes, Bags & Brand Print'),
      subtitle: tr3(
        'طباعة أوفست 4 ألوان مع سلفان مطفي أو لامع وختم ذهبي حراري ترفع قيمة علامتك أمام كل عميل.',
        'Mat/parlak selefonlu ve altın yaldızlı 4 renk ofset baskı ile markanızın prestijini yükseltin.',
        '4-color offset printing with matte/gloss lamination and hot foil stamping that elevates your brand.'
      ),
      specBadge: '350gr + Spot UV',
      imageUrl: DEFAULT_PORTFOLIO_ITEMS[3]?.imageUrl || DEFAULT_PORTFOLIO_ITEMS[0]?.imageUrl || '',
      highlightLabel: tr3('جودة طباعة 4 ألوان', '4 Renk Ofset Kalite', '4-Color Offset Quality'),
    },
  ];

  const activeStage = stages[activeStageIdx] || stages[0];

  useEffect(() => {
    let rafId: number | null = null;
    const updateScroll = () => {
      rafId = null;
      const el = sectionRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      const total = vh + rect.height;
      const raw = total > 0 ? (vh - rect.top) / total : 0;
      const clamped = Math.max(0, Math.min(1, raw));
      setScrollProgress(clamped);
    };

    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(updateScroll);
      }
    };

    updateScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const bgTranslateY = Math.round((scrollProgress - 0.5) * -32);
  const fgTranslateY = Math.round((scrollProgress - 0.5) * 18);

  return (
    <section
      ref={sectionRef}
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 14;
        const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 10;
        setPointerOffset({ x: nx, y: ny });
      }}
      onMouseLeave={() => setPointerOffset({ x: 0, y: 0 })}
      className="py-10 sm:py-14 bg-[#fafafa] border-y border-[#e4e4e7] overflow-hidden"
    >
      <div className="container mx-auto px-4 max-w-6xl">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
          <div className="text-start">
            <span className="inline-flex items-center gap-1.5 bg-[#fff7ed] text-[#c2410c] border border-[#fed7aa] text-[11px] font-extrabold px-3 py-1 rounded-xl mb-2">
              <i className="fas fa-layer-group text-[#ea580c]"></i>
              <span>{tr3('جولة طبقات الورشة التفاعلية', 'İnteraktif Atölye Derinlik Turu', 'Interactive Workshop Layer Tour')}</span>
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-[#18181b] text-balance">
              {tr3('من الفكرة والتفصيل إلى التركيب النهائي', 'Tasarımdan Üretime ve Montaja Katmanlı Kalite', 'Layered Craft from Design to Final Install')}
            </h2>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {stages.map((st, idx) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setActiveStageIdx(idx)}
                className={`px-3.5 h-9 rounded-xl text-xs font-extrabold transition whitespace-nowrap cursor-pointer border ${
                  activeStageIdx === idx
                    ? 'bg-[#ea580c] text-white border-[#ea580c] shadow-sm'
                    : 'bg-white text-[#27272a] border-[#e4e4e7] hover:border-[#fed7aa]'
                }`}
              >
                <bdi dir="ltr">{st.specBadge}</bdi>
              </button>
            ))}
          </div>
        </div>

        {/* Multi-Plane 2.5D Parallax Stage */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center bg-white rounded-2xl border border-[#e4e4e7] p-4 sm:p-6 shadow-xs">
          {/* Layered Visual Frame */}
          <div className="lg:col-span-7 relative h-[280px] sm:h-[360px] rounded-2xl overflow-hidden bg-zinc-900 border border-zinc-200 select-none">
            {/* Plane 1: Background Image with Scroll + Pointer Depth */}
            {activeStage.imageUrl && (
              <img
                src={activeStage.imageUrl}
                alt={activeStage.title}
                loading="lazy"
                style={{
                  transform: `translate3d(${pointerOffset.x * -0.8}px, ${bgTranslateY + pointerOffset.y * -0.8}px, 0) scale(1.12)`,
                }}
                className="absolute inset-0 w-full h-full object-cover transition-transform duration-200 ease-out"
              />
            )}

            {/* Plane 2: Subtle Architectural Scrim */}
            <div className="absolute inset-0 bg-gradient-to-t from-zinc-950/85 via-zinc-950/25 to-transparent pointer-events-none" />

            {/* Plane 3: Floating Spec Layer */}
            <div
              style={{
                transform: `translate3d(${pointerOffset.x * 0.6}px, ${fgTranslateY * 0.5 + pointerOffset.y * 0.6}px, 0)`,
              }}
              className="absolute top-4 start-4 bg-white/95 backdrop-blur-xs border border-[#e4e4e7] rounded-xl px-3 py-2 shadow-lg transition-transform duration-200 ease-out"
            >
              <div className="text-[10px] font-bold text-[#52525b]">{activeStage.tag}</div>
              <bdi dir="ltr" className="text-xs font-black text-[#ea580c] tabular-nums">
                {activeStage.specBadge}
              </bdi>
            </div>

            {/* Plane 4: Foreground Guarantee Pill */}
            <div
              style={{
                transform: `translate3d(${pointerOffset.x * 1.1}px, ${fgTranslateY * 0.8 + pointerOffset.y * 1.1}px, 0)`,
              }}
              className="absolute bottom-4 inset-x-4 flex items-center justify-between gap-3 bg-zinc-950/85 backdrop-blur-sm border border-white/15 rounded-xl px-3.5 py-2.5 text-white transition-transform duration-200 ease-out"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-[#ea580c] shrink-0"></span>
                <span className="text-xs font-extrabold truncate">{activeStage.highlightLabel}</span>
              </div>
              <span className="text-[11px] font-bold text-orange-300 shrink-0">
                {tr3('صناعة ورشة العلاء', 'Alaa Reklam Üretimi', 'In-House Crafted')}
              </span>
            </div>
          </div>

          {/* Info & Conversion Column */}
          <div className="lg:col-span-5 space-y-4 text-start">
            <span className="inline-block bg-[#f4f4f5] text-[#27272a] border border-[#e4e4e7] text-[11px] font-extrabold px-2.5 py-1 rounded-lg">
              {activeStage.tag}
            </span>

            <h3 className="text-lg sm:text-xl font-black text-[#18181b] leading-snug">
              {activeStage.title}
            </h3>

            <p className="text-xs sm:text-sm font-medium text-[#52525b] leading-relaxed">
              {activeStage.subtitle}
            </p>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div className="bg-[#fafafa] border border-[#e4e4e7] rounded-xl p-3">
                <div className="text-[10px] font-bold text-[#52525b]">
                  {tr3('المواصفة المعتمدة', 'Standart Ölçü / Kalınlık', 'Standard Spec')}
                </div>
                <bdi dir="ltr" className="text-xs font-black text-[#18181b] mt-0.5 block tabular-nums">
                  {activeStage.specBadge}
                </bdi>
              </div>
              <div className="bg-[#fafafa] border border-[#e4e4e7] rounded-xl p-3">
                <div className="text-[10px] font-bold text-[#52525b]">
                  {tr3('التنفيذ المباشر', 'Üretim Süreci', 'Production')}
                </div>
                <div className="text-xs font-black text-[#15803d] mt-0.5">
                  {tr3('من الماكينة إليك مباشرة', 'Atölyeden Doğrudan', 'Direct Workshop')}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={onRequestQuote}
                className="flex-1 min-w-[160px] h-10 bg-[#ea580c] hover:bg-[#c2410c] text-white text-xs font-black rounded-xl transition cursor-pointer flex items-center justify-center gap-2 shadow-sm"
              >
                <i className="fas fa-file-invoice-dollar"></i>
                <span>{tr3('اطلب لوحة أو عرض مماثل', 'Benzer Teklif İste', 'Request Similar Quote')}</span>
              </button>
              <button
                type="button"
                onClick={() => onExploreCategory(activeStage.catId)}
                className="h-10 px-4 bg-white hover:bg-[#f4f4f5] text-[#18181b] border border-[#e4e4e7] text-xs font-extrabold rounded-xl transition cursor-pointer shrink-0"
              >
                {tr3('تصفح القسم', 'Kategoriyi Gör', 'Browse Category')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default WorkshopParallaxShowcase;
