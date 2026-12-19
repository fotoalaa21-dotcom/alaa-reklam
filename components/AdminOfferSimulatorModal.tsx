import React, { useMemo, useState } from 'react';
import { Lang } from '../types';

interface AdminOfferSimulatorModalProps {
  lang: Lang;
  isOpen: boolean;
  onClose: () => void;
}

interface PresetOffer {
  id: string;
  labelAr: string;
  labelTr: string;
  offerNameAr: string;
  offerNameTr: string;
  salePrice: number;
  materialCost: number;
  laborAndShippingCost: number;
  discountPercent: number;
  monthlyOverhead: number;
}

const PRESETS: PresetOffer[] = [
  {
    id: 'shop_opening',
    labelAr: 'باقة افتتاح محل',
    labelTr: 'Mağaza Açılış Paketi',
    offerNameAr: 'لوحة حروف بارزة + 1000 كرت + 50 كيس ورقي',
    offerNameTr: '3D Kutu Harf + 1000 Kartvizit + 50 Çanta',
    salePrice: 6500,
    materialCost: 3100,
    laborAndShippingCost: 1100,
    discountPercent: 10,
    monthlyOverhead: 45000,
  },
  {
    id: 'packaging_bundle',
    labelAr: 'باقة التغليف والعلب',
    labelTr: 'Ambalaj & Kutu Paketi',
    offerNameAr: '250 علبة كرتون + 250 ستيكر لوقو مخصص',
    offerNameTr: '250 Özel Kutu + 250 Logo Sticker',
    salePrice: 2800,
    materialCost: 1350,
    laborAndShippingCost: 420,
    discountPercent: 5,
    monthlyOverhead: 45000,
  },
  {
    id: 'cards_promo',
    labelAr: 'باقة كروت وبروشور',
    labelTr: 'Kartvizit & Broşür',
    offerNameAr: '1000 كرت 350gr + 1000 بروشور A5',
    offerNameTr: '1000 Kartvizit 350gr + 1000 A5 Broşür',
    salePrice: 1200,
    materialCost: 580,
    laborAndShippingCost: 180,
    discountPercent: 0,
    monthlyOverhead: 45000,
  },
];

export const AdminOfferSimulatorModal: React.FC<AdminOfferSimulatorModalProps> = ({
  lang,
  isOpen,
  onClose,
}) => {
  const isAr = lang === 'ar';
  const tr = (ar: string, t: string) => (isAr ? ar : t);

  const [offerName, setOfferName] = useState(PRESETS[0].offerNameAr);
  const [salePrice, setSalePrice] = useState<number>(PRESETS[0].salePrice);
  const [materialCost, setMaterialCost] = useState<number>(PRESETS[0].materialCost);
  const [laborShipping, setLaborShipping] = useState<number>(PRESETS[0].laborAndShippingCost);
  const [discountPct, setDiscountPct] = useState<number>(PRESETS[0].discountPercent);
  const [monthlyOverhead, setMonthlyOverhead] = useState<number>(PRESETS[0].monthlyOverhead);

  const analysis = useMemo(() => {
    const safePrice = Math.max(0, Number(salePrice) || 0);
    const safeDiscount = Math.min(80, Math.max(0, Number(discountPct) || 0));
    const effectivePrice = Math.round(safePrice * (1 - safeDiscount / 100));
    const totalUnitCost = Math.max(0, Number(materialCost) || 0) + Math.max(0, Number(laborShipping) || 0);
    const netProfitPerOrder = effectivePrice - totalUnitCost;
    const marginPct = effectivePrice > 0 ? Math.round((netProfitPerOrder / effectivePrice) * 100) : 0;
    const safeOverhead = Math.max(0, Number(monthlyOverhead) || 0);
    const breakEvenMonthly = netProfitPerOrder > 0 ? Math.ceil(safeOverhead / netProfitPerOrder) : Infinity;
    const breakEvenDaily = Number.isFinite(breakEvenMonthly) ? Math.max(1, Math.ceil(breakEvenMonthly / 26)) : Infinity;

    const objections: string[] = [];
    if (effectivePrice >= 5000) {
      objections.push(
        tr(
          'السعر الإجمالي مرتفع على العميل الفردي — اقترح خيار تقسيم الدفعة (50% عربون + 50% عند التسليم) لزيادة الإغلاق.',
          'Toplam tutar bireysel müşteri için yüksek — %50 kapora + teslimde ödeme seçeneği dönüşümü artırır.'
        )
      );
    }
    if (safeDiscount >= 20) {
      objections.push(
        tr(
          'الخصم المرتفع يقلّص صافي الربح بشدة؛ الأفضل استبدال جزء من الخصم بهدية مطبوعة منخفضة التكلفة (مثل ستيكرات أو كروت إضافية).',
          'Yüksek indirim marjı eritiyor; indirim yerine düşük maliyetli promosyon eklemek daha kârlıdır.'
        )
      );
    }
    if (marginPct < 20 && netProfitPerOrder > 0) {
      objections.push(
        tr(
          'الهامش أقل من 20%؛ أي هدر في الخامات أو إعادة طباعة قد يحول الطلب لخسارة. ارفع السعر أو خفّض الخصم.',
          'Kâr marjı %20 altında; fire veya baskı hatasında zarar riski yüksek.'
        )
      );
    }
    if (netProfitPerOrder <= 0) {
      objections.push(
        tr(
          'تحذير: السعر بعد الخصم لا يغطي تكلفة المواد والتشغيل!',
          'Uyarı: İndirim sonrası fiyat maliyetleri karşılamıyor!'
        )
      );
    }
    if (objections.length === 0) {
      objections.push(
        tr(
          'تسعير متوازن! أضف «معاينة تصميم مجانية قبل الطباعة» لإزالة تردد العميل.',
          'Dengeli fiyat! «Ücretsiz baskı öncesi önizleme» vaadiyle dönüşümü hızlandırın.'
        )
      );
    }

    let verdict: { label: string; tone: 'ok' | 'warn' | 'danger' };
    if (netProfitPerOrder <= 0 || marginPct < 12) {
      verdict = {
        label: tr('يحتاج إعادة تسعير ❌', 'Yeniden Fiyatlandır ❌'),
        tone: 'danger',
      };
    } else if (marginPct < 25 || safeDiscount >= 20) {
      verdict = {
        label: tr('مقبول مع تعديل العرض ⚠️', 'Revizyonla Yayına Al ⚠️'),
        tone: 'warn',
      };
    } else {
      verdict = {
        label: tr('جاهز للإطلاق ومربح ✅', 'Kârlı & Yayına Hazır ✅'),
        tone: 'ok',
      };
    }

    return {
      effectivePrice,
      totalUnitCost,
      netProfitPerOrder,
      marginPct,
      breakEvenMonthly,
      breakEvenDaily,
      objections,
      verdict,
    };
  }, [salePrice, materialCost, laborShipping, discountPct, monthlyOverhead, isAr]);

  if (!isOpen) return null;

  const applyPreset = (p: PresetOffer) => {
    setOfferName(isAr ? p.offerNameAr : p.offerNameTr);
    setSalePrice(p.salePrice);
    setMaterialCost(p.materialCost);
    setLaborShipping(p.laborAndShippingCost);
    setDiscountPct(p.discountPercent);
    setMonthlyOverhead(p.monthlyOverhead);
  };

  return (
    <div className="fixed inset-0 z-[99999] bg-zinc-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 text-start">
      <div className="bg-white rounded-2xl border border-[#e4e4e7] shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#e4e4e7] pb-3.5">
          <div>
            <span className="inline-flex items-center gap-1.5 bg-[#fff7ed] text-[#c2410c] border border-[#fed7aa] text-[10px] font-extrabold px-2.5 py-0.5 rounded-lg mb-1">
              <i className="fas fa-calculator text-[#ea580c]"></i>
              <span>{tr('Founder Lab — صفر استهلاك حصة', 'Founder Lab — Sıfır Kota')}</span>
            </span>
            <h3 className="text-base sm:text-lg font-black text-[#18181b]">
              {tr('مختبر تسعير العروض ونقطة التعادل (CFO + Growth)', 'Teklif Fiyatlandırma & Başabaş Simülatörü')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('إغلاق', 'Kapat')}
            className="w-8 h-8 rounded-xl bg-[#f4f4f5] hover:bg-zinc-200 text-[#52525b] flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <i className="fas fa-times text-xs"></i>
          </button>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-[#52525b]">
            {tr('قوالب سريعة:', 'Hızlı Şablonlar:')}
          </span>
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p)}
              className="h-8 px-3 rounded-xl bg-[#fafafa] hover:bg-[#fff7ed] text-[#27272a] hover:text-[#c2410c] border border-[#e4e4e7] hover:border-[#fed7aa] text-[11px] font-extrabold transition cursor-pointer"
            >
              {isAr ? p.labelAr : p.labelTr}
            </button>
          ))}
        </div>

        {/* Inputs Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-[#52525b] mb-1">
              {tr('اسم الباقة أو المنتج', 'Paket / Ürün Adı')}
            </label>
            <input
              type="text"
              value={offerName}
              onChange={(e) => setOfferName(e.target.value)}
              className="w-full h-9 bg-[#fafafa] border border-[#e4e4e7] rounded-xl px-3 text-xs font-bold text-[#18181b] focus:bg-white focus:border-[#ea580c] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#52525b] mb-1">
              {tr('سعر البيع المقترح (TRY)', 'Önerilen Satış Fiyatı (TRY)')}
            </label>
            <input
              type="number"
              min={0}
              value={salePrice}
              onChange={(e) => setSalePrice(Number(e.target.value))}
              className="w-full h-9 bg-[#fafafa] border border-[#e4e4e7] rounded-xl px-3 text-xs font-black text-[#18181b] tabular-nums focus:bg-white focus:border-[#ea580c] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#52525b] mb-1">
              {tr('نسبة الخصم المخططة (%)', 'Planlanan İndirim (%)')}
            </label>
            <input
              type="number"
              min={0}
              max={80}
              value={discountPct}
              onChange={(e) => setDiscountPct(Number(e.target.value))}
              className="w-full h-9 bg-[#fafafa] border border-[#e4e4e7] rounded-xl px-3 text-xs font-black text-[#18181b] tabular-nums focus:bg-white focus:border-[#ea580c] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#52525b] mb-1">
              {tr('تكلفة الخامات والطباعة (TRY)', 'Malzeme & Baskı Maliyeti (TRY)')}
            </label>
            <input
              type="number"
              min={0}
              value={materialCost}
              onChange={(e) => setMaterialCost(Number(e.target.value))}
              className="w-full h-9 bg-[#fafafa] border border-[#e4e4e7] rounded-xl px-3 text-xs font-black text-[#18181b] tabular-nums focus:bg-white focus:border-[#ea580c] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#52525b] mb-1">
              {tr('التصميم والتركيب والشحن (TRY)', 'Tasarım, Montaj & Kargo (TRY)')}
            </label>
            <input
              type="number"
              min={0}
              value={laborShipping}
              onChange={(e) => setLaborShipping(Number(e.target.value))}
              className="w-full h-9 bg-[#fafafa] border border-[#e4e4e7] rounded-xl px-3 text-xs font-black text-[#18181b] tabular-nums focus:bg-white focus:border-[#ea580c] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-[#52525b] mb-1">
              {tr('مصاريف الورشة الثابتة شهرياً — إيجار/رواتب/كهرباء (TRY)', 'Aylık Sabit Atölye Gideri (TRY)')}
            </label>
            <input
              type="number"
              min={0}
              value={monthlyOverhead}
              onChange={(e) => setMonthlyOverhead(Number(e.target.value))}
              className="w-full h-9 bg-[#fafafa] border border-[#e4e4e7] rounded-xl px-3 text-xs font-black text-[#18181b] tabular-nums focus:bg-white focus:border-[#ea580c] focus:outline-none"
            />
          </div>
        </div>

        {/* Unit Economics Output Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="bg-[#fafafa] border border-[#e4e4e7] rounded-xl p-3">
            <div className="text-[10px] font-bold text-[#52525b]">{tr('الصافي للزبون', 'Net Satış')}</div>
            <bdi dir="ltr" className="text-sm font-black text-[#18181b] tabular-nums mt-0.5 block">
              {analysis.effectivePrice.toLocaleString('en-US')} TL
            </bdi>
          </div>
          <div className="bg-[#fafafa] border border-[#e4e4e7] rounded-xl p-3">
            <div className="text-[10px] font-bold text-[#52525b]">{tr('الربح للطلب', 'Sipariş Kârı')}</div>
            <bdi
              dir="ltr"
              className={`text-sm font-black tabular-nums mt-0.5 block ${
                analysis.netProfitPerOrder > 0 ? 'text-[#15803d]' : 'text-[#dc2626]'
              }`}
            >
              {analysis.netProfitPerOrder.toLocaleString('en-US')} TL
            </bdi>
          </div>
          <div className="bg-[#fafafa] border border-[#e4e4e7] rounded-xl p-3">
            <div className="text-[10px] font-bold text-[#52525b]">{tr('هامش الربح', 'Kâr Marjı')}</div>
            <bdi dir="ltr" className="text-sm font-black text-[#ea580c] tabular-nums mt-0.5 block">
              {analysis.marginPct}%
            </bdi>
          </div>
          <div className="bg-[#fafafa] border border-[#e4e4e7] rounded-xl p-3">
            <div className="text-[10px] font-bold text-[#52525b]">{tr('نقطة التعادل', 'Başabaş Adedi')}</div>
            <div className="text-xs font-black text-[#18181b] tabular-nums mt-0.5">
              {Number.isFinite(analysis.breakEvenMonthly)
                ? tr(`${analysis.breakEvenMonthly}/شهر (${analysis.breakEvenDaily}/يوم)`, `${analysis.breakEvenMonthly}/ay (${analysis.breakEvenDaily}/gün)`)
                : '∞'}
            </div>
          </div>
        </div>

        {/* Board Verdict & Buyer Objections */}
        <div
          className={`rounded-xl border p-3.5 space-y-2 ${
            analysis.verdict.tone === 'ok'
              ? 'bg-[#dcfce7]/50 border-[#15803d]/30'
              : analysis.verdict.tone === 'warn'
              ? 'bg-[#fef3c7]/60 border-[#b45309]/30'
              : 'bg-[#fee2e2]/60 border-[#dc2626]/30'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black text-[#18181b]">
              {tr('تقييم مجلس الإدارة وتوقع اعتراضات الزبائن:', 'Yönetim Kararı & Müşteri İtiraz Analizi:')}
            </span>
            <span className="text-xs font-black">{analysis.verdict.label}</span>
          </div>
          <ul className="space-y-1 text-[11px] font-semibold text-[#27272a]">
            {analysis.objections.map((obj, idx) => (
              <li key={idx} className="flex items-start gap-1.5">
                <span className="text-[#ea580c] shrink-0">•</span>
                <span>{obj}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};

export default AdminOfferSimulatorModal;
