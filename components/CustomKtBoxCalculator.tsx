import React, { useMemo, useState } from 'react';
import { CartItem, Lang, Product } from '../types';
import { PRODUCTS_DB, CONTACT_INFO } from '../constants';
import { useCurrency } from '../CurrencyContext';

interface KtSheetSpec {
  sku: string;
  shortW: number; // cm
  longH: number;  // cm
  defaultPrice: number; // TRY per 1,000 sheets
}

// Internal factory offset sheet grid (KT1–KT14) — matches any box size automatically behind the scenes
const INTERNAL_KT_SHEETS: KtSheetSpec[] = [
  { sku: 'KT1',  shortW: 17.2, longH: 21.4, defaultPrice: 6890 },
  { sku: 'KT2',  shortW: 16.0, longH: 25.8, defaultPrice: 7390 },
  { sku: 'KT3',  shortW: 21.4, longH: 25.8, defaultPrice: 8890 },
  { sku: 'KT4',  shortW: 25.8, longH: 26.7, defaultPrice: 10150 },
  { sku: 'KT5',  shortW: 21.4, longH: 34.4, defaultPrice: 10550 },
  { sku: 'KT6',  shortW: 26.7, longH: 34.4, defaultPrice: 12550 },
  { sku: 'KT7',  shortW: 26.7, longH: 43.0, defaultPrice: 14950 },
  { sku: 'KT8',  shortW: 21.4, longH: 60.0, defaultPrice: 15950 },
  { sku: 'KT9',  shortW: 32.0, longH: 43.0, defaultPrice: 16950 },
  { sku: 'KT10', shortW: 26.7, longH: 60.0, defaultPrice: 18950 },
  { sku: 'KT11', shortW: 32.0, longH: 51.6, defaultPrice: 19750 },
  { sku: 'KT12', shortW: 37.0, longH: 51.6, defaultPrice: 22950 },
  { sku: 'KT13', shortW: 42.8, longH: 51.6, defaultPrice: 24750 },
  { sku: 'KT14', shortW: 42.8, longH: 60.0, defaultPrice: 28250 },
];

const EMBOSS_FOIL_ADDON_TRY = 2500; // Print-shop cost 1,750 TL -> retail 2,500 TL
const BOTTOM_GLUE_ADDON_TRY = 1500; // Print-shop cost 1,000 TL -> retail 1,500 TL

interface SilentSheetMatch {
  internalRef: string; // e.g. "KT6" or "2×KT11"
  sheetDimensions: string; // e.g. "26.7×34.4 cm"
  sheetsPerBox: number;
  basePackPrice: number; // TRY per 1,000 boxes
}

interface CustomKtBoxCalculatorProps {
  product: Product;
  lang: Lang;
  onAddToCart: (item: CartItem) => void;
}

export const CustomKtBoxCalculator: React.FC<CustomKtBoxCalculatorProps> = ({
  product,
  lang,
  onAddToCart,
}) => {
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const { formatPrice } = useCurrency();

  const [inputMode, setInputMode] = useState<'assembled' | 'flat'>('assembled');
  const [boxStyle, setBoxStyle] = useState<'tuck' | 'hinged'>('tuck');
  // Closed/assembled box dimensions (cm): Front Width (العرض الأمامي) × Side Depth (العمق الجانبي) × Height (الارتفاع)
  const [frontWidth, setFrontWidth] = useState<string>('10');
  const [sideDepth, setSideDepth] = useState<string>('6');
  const [boxHeight, setBoxHeight] = useState<string>('15');
  // Flat/unfolded sheet dimensions (cm)
  const [flatInputW, setFlatInputW] = useState<string>('24');
  const [flatInputH, setFlatInputH] = useState<string>('19');

  // Customer-facing production options (Standard print-shop tariff is fixed: 350gr Amerikan Bristol + Mat Selefon)
  const [withEmbossFoil, setWithEmbossFoil] = useState<boolean>(false);
  const [withBottomGlue, setWithBottomGlue] = useState<boolean>(false);
  const [packCount, setPackCount] = useState<number>(1); // 1 pack = 1,000 boxes
  const [addedFeedback, setAddedFeedback] = useState<boolean>(false);

  // Sync live sheet prices silently from PRODUCTS_DB
  const liveSheets = useMemo(() => {
    return INTERNAL_KT_SHEETS.map((sheet) => {
      const dbMatch = PRODUCTS_DB.find(
        (p) => String(p.sku || p.id || '').toUpperCase() === sheet.sku
      );
      const parsed = Number(dbMatch?.price);
      return {
        ...sheet,
        livePrice: Number.isFinite(parsed) && parsed > 0 ? parsed : sheet.defaultPrice,
      };
    }).sort((a, b) => a.livePrice - b.livePrice);
  }, []);

  // Parsed numeric closed dimensions
  const closedNums = useMemo(() => {
    const fw = Math.max(0, parseFloat(frontWidth) || 0);
    const sd = Math.max(0, parseFloat(sideDepth) || 0);
    const h = Math.max(0, parseFloat(boxHeight) || 0);
    return { fw, sd, h, valid: fw > 0 && sd > 0 && h > 0 };
  }, [frontWidth, sideDepth, boxHeight]);

  // Compute required unfolded flat sheet size (cm)
  const requiredFlat = useMemo(() => {
    if (inputMode === 'assembled') {
      if (!closedNums.valid) return { w: 0, h: 0, valid: false };
      const { fw, sd, h } = closedNums;
      if (boxStyle === 'hinged') {
        // Hinged lid box (baklava / sweets / pizza / gift box):
        // Flat Width = FrontWidth + 2*Height + 1.5 cm | Flat Length = 2*SideDepth + 2*Height + 2.0 cm
        const calcW = Number((fw + 2 * h + 1.5).toFixed(1));
        const calcH = Number((2 * sd + 2 * h + 2.0).toFixed(1));
        return { w: calcW, h: calcH, valid: true };
      }
      // Standard top-opening tuck-end folding carton:
      // Flat Width = 2*(FrontWidth + SideDepth) + 1.5 cm glue flap
      // Flat Height = Height + 2*SideDepth + 3.0 cm top/bottom tuck flaps
      const calcW = Number((2 * (fw + sd) + 1.5).toFixed(1));
      const calcH = Number((h + 2 * sd + 3.0).toFixed(1));
      return { w: calcW, h: calcH, valid: true };
    }

    const fw = Math.max(0, parseFloat(flatInputW) || 0);
    const fh = Math.max(0, parseFloat(flatInputH) || 0);
    return {
      w: Number(fw.toFixed(1)),
      h: Number(fh.toFixed(1)),
      valid: fw > 0 && fh > 0,
    };
  }, [inputMode, boxStyle, closedNums, flatInputW, flatInputH]);

  // Silent internal matching engine: finds optimal 1-sheet KT or multi-sheet combination
  const silentMatch: SilentSheetMatch | null = useMemo(() => {
    if (!requiredFlat.valid) return null;
    const reqW = requiredFlat.w;
    const reqH = requiredFlat.h;

    for (const sheet of liveSheets) {
      const fitsNormal = reqW <= sheet.longH && reqH <= sheet.shortW;
      const fitsRotated = reqH <= sheet.longH && reqW <= sheet.shortW;
      if (fitsNormal || fitsRotated) {
        return {
          internalRef: sheet.sku,
          sheetDimensions: `${sheet.shortW}×${sheet.longH} cm`,
          sheetsPerBox: 1,
          basePackPrice: sheet.livePrice,
        };
      }
    }

    let best: SilentSheetMatch | null = null;
    for (const sheet of liveSheets) {
      const sheetsNormal = Math.ceil(reqW / sheet.longH) * Math.ceil(reqH / sheet.shortW);
      const sheetsRotated = Math.ceil(reqH / sheet.longH) * Math.ceil(reqW / sheet.shortW);
      const minSheets = Math.max(2, Math.min(sheetsNormal, sheetsRotated));
      const candidateCost = minSheets * sheet.livePrice;

      if (!best || candidateCost < best.basePackPrice) {
        best = {
          internalRef: `${minSheets}×${sheet.sku}`,
          sheetDimensions: `${minSheets} × (${sheet.shortW}×${sheet.longH} cm)`,
          sheetsPerBox: minSheets,
          basePackPrice: candidateCost,
        };
      }
    }

    return best;
  }, [requiredFlat, liveSheets]);

  // Final customer pricing
  const pricing = useMemo(() => {
    if (!silentMatch) return null;
    const addonsPerPack =
      (withEmbossFoil ? EMBOSS_FOIL_ADDON_TRY : 0) +
      (withBottomGlue ? BOTTOM_GLUE_ADDON_TRY : 0);
    const packUnitPrice = silentMatch.basePackPrice + addonsPerPack;
    const totalPrice = packUnitPrice * packCount;
    const totalBoxes = packCount * 1000;
    const pricePerBox = totalPrice / totalBoxes;

    return {
      packUnitPrice,
      totalPrice,
      totalBoxes,
      pricePerBox,
    };
  }, [silentMatch, withEmbossFoil, withBottomGlue, packCount]);

  // Large, crystal-clear isometric 3D box geometry (viewBox 360x220)
  const isoBoxPreview = useMemo(() => {
    const fw = Math.max(2, closedNums.fw || 10);
    const sd = Math.max(2, closedNums.sd || 6);
    const h = Math.max(2, closedNums.h || 12);
    const maxDim = Math.max(fw, sd, h, 1);

    const normFW = Math.max(0.36, Math.pow(fw / maxDim, 0.68));
    const normSD = Math.max(0.30, Math.pow(sd / maxDim, 0.68));
    const normH = Math.max(0.28, Math.pow(h / maxDim, 0.68));

    const unit = 104;
    const dxFW = normFW * unit * 0.92; // Front width extends right-up
    const dyFW = normFW * unit * 0.34;
    const dxSD = normSD * unit * 0.78; // Side depth extends left-up
    const dySD = normSD * unit * 0.34;
    const dzH = normH * unit * 0.90;   // Height extends straight up

    const totalH = dyFW + dySD + dzH;
    const cx = 178 + (dxSD - dxFW) * 0.45;
    const bottomY = 104 + totalH * 0.45;

    const B = { x: cx, y: bottomY };
    const T = { x: cx, y: bottomY - dzH };
    const BL = { x: cx - dxSD, y: bottomY - dySD };
    const TL = { x: cx - dxSD, y: bottomY - dySD - dzH };
    const BR = { x: cx + dxFW, y: bottomY - dyFW };
    const TR = { x: cx + dxFW, y: bottomY - dyFW - dzH };
    const TOP = { x: cx + dxFW - dxSD, y: bottomY - dyFW - dySD - dzH };

    const frontCenter = {
      x: (B.x + BR.x + TR.x + T.x) / 4,
      y: (B.y + BR.y + TR.y + T.y) / 4,
    };

    return { B, T, BL, TL, BR, TR, TOP, frontCenter };
  }, [closedNums]);

  // Dynamic 2D flat unfolded preview geometry (viewBox 360x210)
  const flatPreview = useMemo(() => {
    const w = Math.max(5, requiredFlat.w || 24);
    const h = Math.max(5, requiredFlat.h || 19);
    const scale = Math.min(230 / w, 130 / h);
    const dw = w * scale;
    const dh = h * scale;
    const x = (360 - dw) / 2;
    const y = (210 - dh) / 2 + 8;
    return { x, y, dw, dh, w, h };
  }, [requiredFlat]);

  const handleAddCustomToCart = () => {
    if (!silentMatch || !pricing) return;

    const styleLabelAr = boxStyle === 'hinged' ? 'علبة بغطاء مفصلي' : 'علبة تفتح من الأعلى (لسان)';
    const styleLabelTr = boxStyle === 'hinged' ? 'Kapaklı Kutu' : 'Üstten Kapaklı Ürün Kutusu';

    const sizeLabelAr =
      inputMode === 'assembled'
        ? `${styleLabelAr} مسكّرة: عرض ${frontWidth} × عمق ${sideDepth} × ارتفاع ${boxHeight} سم (مفرود ${requiredFlat.w}×${requiredFlat.h} سم)`
        : `مقاس مفرود ${requiredFlat.w}×${requiredFlat.h} سم`;
    const sizeLabelTr =
      inputMode === 'assembled'
        ? `${styleLabelTr} Kapalı: En ${frontWidth} × Derinlik ${sideDepth} × Yükseklik ${boxHeight} cm (Açık ${requiredFlat.w}x${requiredFlat.h} cm)`
        : `Açık Ölçü ${requiredFlat.w}x${requiredFlat.h} cm`;

    const finishLabel = isAr
      ? '350 غرام أمريكان بريستول + سلوفان مات'
      : '350 gr Amerikan Bristol + Mat Selefon';

    const extrasList: string[] = [finishLabel];
    if (withEmbossFoil) extrasList.push(isAr ? 'نافر بارز (Kabartma Lak)' : 'Kabartma Lak');
    if (withBottomGlue) extrasList.push(isAr ? 'لصق سفلي (Dip Yapıştırma)' : 'Dip Yapıştırma');

    const noteText = isAr
      ? `📦 ${sizeLabelAr} | الكمية: ${pricing.totalBoxes.toLocaleString()} علبة | ${extrasList.join(' + ')} | [معلومات المطبعة: ${silentMatch.internalRef} — ${silentMatch.sheetDimensions}]`
      : `📦 ${sizeLabelTr} | Adet: ${pricing.totalBoxes.toLocaleString()} | ${extrasList.join(' + ')} | [Matbaa Kalıp: ${silentMatch.internalRef} — ${silentMatch.sheetDimensions}]`;

    const variantLabel = isAr
      ? `${inputMode === 'assembled' ? `${frontWidth}×${sideDepth}×${boxHeight} سم` : `${requiredFlat.w}×${requiredFlat.h} سم مفرود`} — ${pricing.totalBoxes.toLocaleString()} علبة`
      : `${inputMode === 'assembled' ? `${frontWidth}x${sideDepth}x${boxHeight} cm` : `${requiredFlat.w}x${requiredFlat.h} cm açık`} — ${pricing.totalBoxes.toLocaleString()} Adet`;

    const item: CartItem = {
      id: `CART-KTCUSTOM-${Date.now()}`,
      productId: product.id,
      productName: isAr ? product.nameAr : product.nameTr || product.nameAr,
      variantId: `CUSTOM-${silentMatch.internalRef}`,
      variantName: variantLabel,
      price: pricing.packUnitPrice,
      unitPrice: pricing.packUnitPrice,
      totalPrice: pricing.totalPrice,
      quantity: packCount,
      width: requiredFlat.w,
      height: requiredFlat.h,
      note: noteText,
      image: product.image || '/assets/catalog/packaging/prod_pkg_kt_custom_hero.jpg',
    };

    onAddToCart(item);
    setAddedFeedback(true);
    setTimeout(() => setAddedFeedback(false), 2600);
  };

  const whatsappNumber = (CONTACT_INFO.whatsapp || '905360618314').replace(/\D/g, '');
  const consultWhatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
    isAr
      ? `مرحباً علاء ريكلام، أرغب بالاستفسار حول تفصيل علبة بمقاس مخصص:\n${
          inputMode === 'assembled'
            ? `المقاس المسكّر: عرض ${frontWidth} × عمق ${sideDepth} × ارتفاع ${boxHeight} سم (المفرود: ${requiredFlat.w}×${requiredFlat.h} سم)`
            : `المقاس المفرود: ${requiredFlat.w}×${requiredFlat.h} سم`
        }\nالكمية: ${(packCount * 1000).toLocaleString()} علبة`
      : `Merhaba Alaa Reklam, özel ölçü kutu siparişi hakkında bilgi almak istiyorum:\n${
          inputMode === 'assembled'
            ? `Kapalı ölçü: En ${frontWidth} × Derinlik ${sideDepth} × Yükseklik ${boxHeight} cm (Açık: ${requiredFlat.w}x${requiredFlat.h} cm)`
            : `Açık ölçü: ${requiredFlat.w}x${requiredFlat.h} cm`
        }\nAdet: ${(packCount * 1000).toLocaleString()} Adet`
  )}`;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm text-start">
      {/* Header */}
      <div className="pb-3 border-b border-slate-100">
        <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center text-xs shrink-0">
            <i className="fas fa-ruler-combined"></i>
          </span>
          {isAr
            ? 'حاسبة تفصيل العلب بمقاسك الخاص'
            : isEn
              ? 'Custom Box Size Calculator'
              : 'Özel Ölçü Kutu Hesaplayıcı'}
        </h3>
        <p className="text-[11.5px] text-slate-500 mt-1">
          {isAr
            ? 'أدخل أبعاد علبتك (مسكّرة أو مفرودة قبل التجميع) لمعاينة الرسم التوضيحي والحصول على السعر الفوري.'
            : isEn
              ? 'Enter your box dimensions (closed or flat unfolded) to preview the size diagram and get instant pricing.'
              : 'Kutu ölçülerinizi (kapalı veya açık bıçak ölçüsü) girin, ölçü şemasını görün ve anında fiyat alın.'}
        </p>
      </div>

      {/* Mode Switcher: Closed vs Open/Flat */}
      <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
        <button
          type="button"
          onClick={() => setInputMode('assembled')}
          className={`py-2 px-3 rounded-lg text-xs font-extrabold transition cursor-pointer flex items-center justify-center gap-1.5 ${
            inputMode === 'assembled'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <i className="fas fa-cube text-[11px] text-orange-500"></i>
          {isAr ? 'مقاس العلبة مسكّرة (عرض×عمق×ارتفاع)' : isEn ? 'Closed Box (W×D×H)' : 'Kapalı Kutu Ölçüsü'}
        </button>
        <button
          type="button"
          onClick={() => setInputMode('flat')}
          className={`py-2 px-3 rounded-lg text-xs font-extrabold transition cursor-pointer flex items-center justify-center gap-1.5 ${
            inputMode === 'flat'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <i className="fas fa-expand text-[11px] text-emerald-600"></i>
          {isAr ? 'مقاس العلبة مفتوحة (مفرودة)' : isEn ? 'Flat Unfolded Size' : 'Açık (Serili) Ölçü'}
        </button>
      </div>

      {/* Dimension Inputs */}
      {inputMode === 'assembled' ? (
        <div className="space-y-3">
          {/* Visual Box Opening Style Cards (Crystal clear icons + simple explanations) */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-slate-600">
              {isAr ? 'اختر طريقة فتح العلبة (شكل القالب):' : 'Kutu açılış şeklini seçin:'}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {/* Tuck-end top-opening box */}
              <button
                type="button"
                onClick={() => setBoxStyle('tuck')}
                className={`p-2.5 rounded-xl border text-start transition cursor-pointer flex items-center gap-2.5 ${
                  boxStyle === 'tuck'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                    : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-slate-400'
                }`}
              >
                <svg viewBox="0 0 40 40" className="w-9 h-9 shrink-0" aria-hidden="true">
                  {/* Upright box with open top tuck lid */}
                  <polygon points="10,16 24,11 32,15 18,20" fill={boxStyle === 'tuck' ? '#fb923c' : '#fed7aa'} stroke="currentColor" strokeWidth="1.5" />
                  <polygon points="10,16 18,20 18,35 10,31" fill={boxStyle === 'tuck' ? '#334155' : '#e2e8f0'} stroke="currentColor" strokeWidth="1.5" />
                  <polygon points="18,20 32,15 32,30 18,35" fill={boxStyle === 'tuck' ? '#1e293b' : '#ffffff'} stroke="currentColor" strokeWidth="1.5" />
                  {/* Open top flap */}
                  <polygon points="10,16 24,11 21,5 7,10" fill={boxStyle === 'tuck' ? '#f97316' : '#fdba74'} stroke="currentColor" strokeWidth="1.4" />
                </svg>
                <div className="min-w-0">
                  <div className="text-[11.5px] font-black leading-tight">
                    {isAr ? 'تُفتح من الأعلى (لسان)' : 'Üstten Kapaklı'}
                  </div>
                  <div className={`text-[10px] mt-0.5 leading-snug ${boxStyle === 'tuck' ? 'text-slate-300' : 'text-slate-500'}`}>
                    {isAr ? 'عطور، كريمات، أدوية، أجهزة' : 'Parfüm, kozmetik, cihaz'}
                  </div>
                </div>
              </button>

              {/* Hinged full-lid box */}
              <button
                type="button"
                onClick={() => setBoxStyle('hinged')}
                className={`p-2.5 rounded-xl border text-start transition cursor-pointer flex items-center gap-2.5 ${
                  boxStyle === 'hinged'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                    : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-slate-400'
                }`}
              >
                <svg viewBox="0 0 40 40" className="w-9 h-9 shrink-0" aria-hidden="true">
                  {/* Flat wide tray box with hinged lid lifted */}
                  <polygon points="6,24 19,30 34,23 21,17" fill={boxStyle === 'hinged' ? '#334155' : '#e2e8f0'} stroke="currentColor" strokeWidth="1.4" />
                  <polygon points="6,24 19,30 19,35 6,29" fill={boxStyle === 'hinged' ? '#1e293b' : '#cbd5e1'} stroke="currentColor" strokeWidth="1.4" />
                  <polygon points="19,30 34,23 34,28 19,35" fill={boxStyle === 'hinged' ? '#0f172a' : '#ffffff'} stroke="currentColor" strokeWidth="1.4" />
                  {/* Hinged lid raised up */}
                  <polygon points="21,17 34,23 28,9 15,4" fill={boxStyle === 'hinged' ? '#f97316' : '#fdba74'} stroke="currentColor" strokeWidth="1.4" />
                </svg>
                <div className="min-w-0">
                  <div className="text-[11.5px] font-black leading-tight">
                    {isAr ? 'غطاء مفصلي كامل' : 'Menteşeli Kapak'}
                  </div>
                  <div className={`text-[10px] mt-0.5 leading-snug ${boxStyle === 'hinged' ? 'text-slate-300' : 'text-slate-500'}`}>
                    {isAr ? 'بقلاوة، حلويات، بيتزا، شحن' : 'Baklava, tatlı, pizza, kargo'}
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* 3 Color-Coded Ruler Inputs Matching the 3D Diagram Below */}
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="flex items-center gap-1.5 text-[11px] font-extrabold text-blue-700 mb-1">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0"></span>
                {isAr ? 'العرض الأمامي (سم)' : isEn ? 'Front Width (cm)' : 'Ön Genişlik (cm)'}
              </label>
              <input
                type="number"
                min="2"
                max="120"
                step="0.5"
                value={frontWidth}
                onChange={(e) => setFrontWidth(e.target.value)}
                className="w-full px-3 py-2 text-sm font-black text-slate-900 bg-blue-50/40 border border-blue-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
              />
            </div>
            <div>
              <label className="flex items-center gap-1.5 text-[11px] font-extrabold text-orange-700 mb-1">
                <span className="w-2.5 h-2.5 rounded-full bg-orange-600 shrink-0"></span>
                {isAr ? 'العمق الجانبي (سم)' : isEn ? 'Side Depth (cm)' : 'Yan Derinlik (cm)'}
              </label>
              <input
                type="number"
                min="1.5"
                max="100"
                step="0.5"
                value={sideDepth}
                onChange={(e) => setSideDepth(e.target.value)}
                className="w-full px-3 py-2 text-sm font-black text-slate-900 bg-orange-50/40 border border-orange-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-600"
              />
            </div>
            <div>
              <label className="flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-700 mb-1">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 shrink-0"></span>
                {isAr ? 'الارتفاع (سم)' : isEn ? 'Height (cm)' : 'Yükseklik (cm)'}
              </label>
              <input
                type="number"
                min="1.5"
                max="100"
                step="0.5"
                value={boxHeight}
                onChange={(e) => setBoxHeight(e.target.value)}
                className="w-full px-3 py-2 text-sm font-black text-slate-900 bg-emerald-50/40 border border-emerald-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600"
              />
            </div>
          </div>

          {requiredFlat.valid && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2 text-[11.5px]">
              <span className="text-slate-600 font-semibold">
                {isAr
                  ? 'المقاس المفرود العملي للطباعة والقص:'
                  : 'Baskı ve kesim için açık bıçak ölçüsü:'}
              </span>
              <span className="font-black text-slate-900 dir-ltr">
                {requiredFlat.w} × {requiredFlat.h} cm
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2.5">
          <div>
            <label className="flex items-center gap-1.5 text-[11px] font-extrabold text-blue-700 mb-1">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0"></span>
              {isAr ? 'العرض المفرود (سم)' : isEn ? 'Flat Width (cm)' : 'Açık Genişlik (cm)'}
            </label>
            <input
              type="number"
              min="5"
              max="200"
              step="0.5"
              value={flatInputW}
              onChange={(e) => setFlatInputW(e.target.value)}
              className="w-full px-3 py-2 text-sm font-black text-slate-900 bg-blue-50/40 border border-blue-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
            />
          </div>
          <div>
            <label className="flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-700 mb-1">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 shrink-0"></span>
              {isAr ? 'الارتفاع المفرود (سم)' : isEn ? 'Flat Height (cm)' : 'Açık Yükseklik (cm)'}
            </label>
            <input
              type="number"
              min="5"
              max="200"
              step="0.5"
              value={flatInputH}
              onChange={(e) => setFlatInputH(e.target.value)}
              className="w-full px-3 py-2 text-sm font-black text-slate-900 bg-emerald-50/40 border border-emerald-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              const prevW = flatInputW;
              setFlatInputW(flatInputH);
              setFlatInputH(prevW);
            }}
            title={isAr ? 'عكس العرض والارتفاع' : isEn ? 'Swap Width & Height' : 'Ölçüleri Değiştir'}
            className="h-[38px] px-3 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-900 hover:text-white hover:border-slate-900 text-slate-700 text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0 active:scale-95"
          >
            <i className="fas fa-exchange-alt text-[11px]"></i>
            <span className="hidden sm:inline">{isAr ? 'عكس القياس' : isEn ? 'Swap' : 'Çevir'}</span>
          </button>
        </div>
      )}

      {/* Large Color-Coded Visual Dimension Diagram (Matches Input Colors 1-to-1) */}
      {requiredFlat.valid && (
        <div className="bg-slate-50 border border-slate-200/90 rounded-xl p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-600 mb-1">
            <span>
              {inputMode === 'assembled'
                ? isAr
                  ? 'دليل القياس على العلبة وهي مسكّرة (كل لون يطابق خانته أعلاه)'
                  : 'Kapalı Kutu Ölçü Rehberi (Her renk yukarıdaki kutuya eşittir)'
                : isAr
                  ? 'الرسم التوضيحي لمقاس العلبة مفرودة قبل التجميع'
                  : 'Açık (Serili) Kutu Ölçü Şeması'}
            </span>
          </div>

          {inputMode === 'assembled' ? (
            <svg
              viewBox="0 0 360 220"
              className="w-full h-48 sm:h-52 select-none"
              role="img"
              aria-label="Color-Coded 3D Box Dimension Guide"
            >
              <defs>
                <marker id="arrowBlue" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 8 4 L 0 7 z" fill="#2563eb" />
                </marker>
                <marker id="arrowOrange" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 8 4 L 0 7 z" fill="#ea580c" />
                </marker>
                <marker id="arrowGreen" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 8 4 L 0 7 z" fill="#059669" />
                </marker>
              </defs>

              {/* Top Face */}
              <polygon
                points={`${isoBoxPreview.T.x},${isoBoxPreview.T.y} ${isoBoxPreview.TR.x},${isoBoxPreview.TR.y} ${isoBoxPreview.TOP.x},${isoBoxPreview.TOP.y} ${isoBoxPreview.TL.x},${isoBoxPreview.TL.y}`}
                fill="#ffffff"
                stroke="#334155"
                strokeWidth="1.6"
              />
              {/* Subtle lid opening line hint on top face */}
              {boxStyle === 'tuck' ? (
                <line
                  x1={(isoBoxPreview.T.x + isoBoxPreview.TL.x) / 2}
                  y1={(isoBoxPreview.T.y + isoBoxPreview.TL.y) / 2}
                  x2={(isoBoxPreview.TR.x + isoBoxPreview.TOP.x) / 2}
                  y2={(isoBoxPreview.TR.y + isoBoxPreview.TOP.y) / 2}
                  stroke="#94a3b8"
                  strokeWidth="1.2"
                  strokeDasharray="4 3"
                />
              ) : (
                <line
                  x1={isoBoxPreview.T.x}
                  y1={isoBoxPreview.T.y + 8}
                  x2={isoBoxPreview.TR.x}
                  y2={isoBoxPreview.TR.y + 8}
                  stroke="#94a3b8"
                  strokeWidth="1.2"
                  strokeDasharray="4 3"
                />
              )}

              {/* Left Side Face (Depth = Orange tint) */}
              <polygon
                points={`${isoBoxPreview.B.x},${isoBoxPreview.B.y} ${isoBoxPreview.BL.x},${isoBoxPreview.BL.y} ${isoBoxPreview.TL.x},${isoBoxPreview.TL.y} ${isoBoxPreview.T.x},${isoBoxPreview.T.y}`}
                fill="#ffedd5"
                stroke="#334155"
                strokeWidth="1.6"
              />

              {/* Right Front Face (Front Width = Blue tint) */}
              <polygon
                points={`${isoBoxPreview.B.x},${isoBoxPreview.B.y} ${isoBoxPreview.BR.x},${isoBoxPreview.BR.y} ${isoBoxPreview.TR.x},${isoBoxPreview.TR.y} ${isoBoxPreview.T.x},${isoBoxPreview.T.y}`}
                fill="#eff6ff"
                stroke="#334155"
                strokeWidth="1.6"
              />

              {/* Front Face Subtle Watermark Label */}
              <text
                x={isoBoxPreview.frontCenter.x}
                y={isoBoxPreview.frontCenter.y + 3}
                textAnchor="middle"
                fontSize="10"
                fontWeight="800"
                fill="#1d4ed8"
                opacity="0.7"
              >
                {isAr ? 'الواجهة' : 'Ön Yüz'}
              </text>

              {/* BLUE ARROW: Front Width (العرض الأمامي) */}
              <line
                x1={isoBoxPreview.B.x + 6}
                y1={isoBoxPreview.B.y + 14}
                x2={isoBoxPreview.BR.x + 6}
                y2={isoBoxPreview.BR.y + 14}
                stroke="#2563eb"
                strokeWidth="1.8"
                markerStart="url(#arrowBlue)"
                markerEnd="url(#arrowBlue)"
              />
              <text
                x={(isoBoxPreview.B.x + isoBoxPreview.BR.x) / 2 + 22}
                y={(isoBoxPreview.B.y + isoBoxPreview.BR.y) / 2 + 31}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="900"
                fill="#1d4ed8"
              >
                {isAr ? `العرض ${frontWidth || 0} سم` : `En: ${frontWidth || 0} cm`}
              </text>

              {/* ORANGE ARROW: Side Depth (العمق الجانبي) */}
              <line
                x1={isoBoxPreview.B.x - 6}
                y1={isoBoxPreview.B.y + 14}
                x2={isoBoxPreview.BL.x - 6}
                y2={isoBoxPreview.BL.y + 14}
                stroke="#ea580c"
                strokeWidth="1.8"
                markerStart="url(#arrowOrange)"
                markerEnd="url(#arrowOrange)"
              />
              <text
                x={(isoBoxPreview.B.x + isoBoxPreview.BL.x) / 2 - 22}
                y={(isoBoxPreview.B.y + isoBoxPreview.BL.y) / 2 + 31}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="900"
                fill="#c2410c"
              >
                {isAr ? `العمق ${sideDepth || 0} سم` : `Derinlik: ${sideDepth || 0} cm`}
              </text>

              {/* GREEN ARROW: Vertical Height (الارتفاع) */}
              <line
                x1={isoBoxPreview.BR.x + 16}
                y1={isoBoxPreview.BR.y}
                x2={isoBoxPreview.TR.x + 16}
                y2={isoBoxPreview.TR.y}
                stroke="#059669"
                strokeWidth="1.8"
                markerStart="url(#arrowGreen)"
                markerEnd="url(#arrowGreen)"
              />
              <text
                x={Math.min(346, isoBoxPreview.BR.x + 48)}
                y={(isoBoxPreview.BR.y + isoBoxPreview.TR.y) / 2 + 4}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="900"
                fill="#047857"
              >
                {isAr ? `الارتفاع ${boxHeight || 0} سم` : `Yük.: ${boxHeight || 0} cm`}
              </text>
            </svg>
          ) : (
            <svg
              viewBox="0 0 360 210"
              className="w-full h-44 sm:h-48 select-none"
              role="img"
              aria-label="Flat Unfolded Box Dimension Diagram"
            >
              <defs>
                <marker id="arrowFlatBlue" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 8 4 L 0 7 z" fill="#2563eb" />
                </marker>
                <marker id="arrowFlatGreen" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 8 4 L 0 7 z" fill="#059669" />
                </marker>
              </defs>

              <rect
                x={flatPreview.x}
                y={flatPreview.y}
                width={flatPreview.dw}
                height={flatPreview.dh}
                fill="#ffffff"
                stroke="#334155"
                strokeWidth="1.6"
                rx="3"
              />
              <line x1={flatPreview.x + flatPreview.dw * 0.25} y1={flatPreview.y} x2={flatPreview.x + flatPreview.dw * 0.25} y2={flatPreview.y + flatPreview.dh} stroke="#cbd5e1" strokeWidth="1" strokeDasharray="4 3" />
              <line x1={flatPreview.x + flatPreview.dw * 0.5} y1={flatPreview.y} x2={flatPreview.x + flatPreview.dw * 0.5} y2={flatPreview.y + flatPreview.dh} stroke="#cbd5e1" strokeWidth="1" strokeDasharray="4 3" />
              <line x1={flatPreview.x + flatPreview.dw * 0.75} y1={flatPreview.y} x2={flatPreview.x + flatPreview.dw * 0.75} y2={flatPreview.y + flatPreview.dh} stroke="#cbd5e1" strokeWidth="1" strokeDasharray="4 3" />
              <line x1={flatPreview.x} y1={flatPreview.y + flatPreview.dh * 0.22} x2={flatPreview.x + flatPreview.dw} y2={flatPreview.y + flatPreview.dh * 0.22} stroke="#cbd5e1" strokeWidth="1" strokeDasharray="4 3" />
              <line x1={flatPreview.x} y1={flatPreview.y + flatPreview.dh * 0.78} x2={flatPreview.x + flatPreview.dw} y2={flatPreview.y + flatPreview.dh * 0.78} stroke="#cbd5e1" strokeWidth="1" strokeDasharray="4 3" />

              {/* Top Width Arrow (Blue) */}
              <line
                x1={flatPreview.x}
                y1={flatPreview.y - 11}
                x2={flatPreview.x + flatPreview.dw}
                y2={flatPreview.y - 11}
                stroke="#2563eb"
                strokeWidth="1.7"
                markerStart="url(#arrowFlatBlue)"
                markerEnd="url(#arrowFlatBlue)"
              />
              <text
                x={flatPreview.x + flatPreview.dw / 2}
                y={Math.max(14, flatPreview.y - 18)}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="900"
                fill="#1d4ed8"
              >
                {isAr ? `العرض المفرود ${flatPreview.w} سم` : `${flatPreview.w} cm`}
              </text>

              {/* Right Height Arrow (Green) */}
              <line
                x1={flatPreview.x + flatPreview.dw + 12}
                y1={flatPreview.y}
                x2={flatPreview.x + flatPreview.dw + 12}
                y2={flatPreview.y + flatPreview.dh}
                stroke="#059669"
                strokeWidth="1.7"
                markerStart="url(#arrowFlatGreen)"
                markerEnd="url(#arrowFlatGreen)"
              />
              <text
                x={Math.min(346, flatPreview.x + flatPreview.dw + 28)}
                y={flatPreview.y + flatPreview.dh / 2}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="900"
                fill="#047857"
                transform={`rotate(90, ${Math.min(346, flatPreview.x + flatPreview.dw + 28)}, ${flatPreview.y + flatPreview.dh / 2})`}
              >
                {isAr ? `الارتفاع ${flatPreview.h} سم` : `${flatPreview.h} cm`}
              </text>
            </svg>
          )}
        </div>
      )}

      {/* Clean Customer Pricing Summary */}
      {silentMatch && pricing && (
        <div className="space-y-4">
          <div className="bg-slate-900 text-white rounded-xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-[11px] text-slate-300 font-semibold">
                  {isAr ? 'السعر الإجمالي الفوري للمقاس المطلوب' : 'Girilen Ölçü İçin Anlık Toplam Fiyat'}
                </div>
                <div className="text-xl sm:text-2xl font-black text-orange-400">
                  {formatPrice(pricing.totalPrice)}
                </div>
              </div>
              <div className="text-end space-y-0.5">
                <div className="text-xs font-black text-white">
                  {isAr
                    ? `${pricing.totalBoxes.toLocaleString()} علبة مطبوعة`
                    : `${pricing.totalBoxes.toLocaleString()} Adet Baskılı Kutu`}
                </div>
                <div className="text-[11px] text-slate-300">
                  {isAr
                    ? `تكلفة العلبة الواحدة: ${formatPrice(pricing.pricePerBox)}`
                    : `Birim kutu maliyeti: ${formatPrice(pricing.pricePerBox)}`}
                </div>
              </div>
            </div>

            {/* Temporary Nearest-Matched Reference Strip (for owner verification — easy to remove later) */}
            <div className="pt-2 border-t border-slate-700/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-400">
                {isAr ? 'القالب الأقرب المطابق (للمراجعة الحالية):' : 'Eşleşen en yakın kalıp (geçici önizleme):'}
              </span>
              <span className="font-black text-emerald-300 dir-ltr">
                {silentMatch.internalRef} ({silentMatch.sheetDimensions})
              </span>
            </div>
          </div>

          {/* Quantity & Lamination */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-600">
                {isAr ? 'الكمية المطلوبة' : 'Sipariş Adedi'}
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {[1, 2, 3, 5].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setPackCount(cnt)}
                    className={`py-1.5 rounded-lg text-xs font-black border transition cursor-pointer ${
                      packCount === cnt
                        ? 'bg-orange-500 text-white border-orange-500'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-orange-300'
                    }`}
                  >
                    {cnt},000
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-600">
                {isAr ? 'الخامة والسلوفان' : 'Kağıt & Selefon'}
              </label>
              <div className="h-[34px] px-3 rounded-lg bg-slate-100 border border-slate-200 text-slate-800 text-[11.5px] font-extrabold flex items-center gap-1.5">
                <i className="fas fa-layer-group text-slate-500 text-[11px] shrink-0"></i>
                <span className="truncate">
                  {isAr ? '350 غرام أمريكان بريستول • سلوفان مات' : '350 gr Amerikan Bristol • Mat Selefon'}
                </span>
              </div>
            </div>
          </div>

          {/* Optional Finishing Add-ons (Kabartma Lak & Dip Yapıştırma) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer">
              <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <input
                  type="checkbox"
                  checked={withEmbossFoil}
                  onChange={(e) => setWithEmbossFoil(e.target.checked)}
                  className="accent-orange-500 w-4 h-4"
                />
                {isAr ? 'نافر بارز (Kabartma Lak)' : 'Kabartma Lak'}
              </span>
              <span className="text-[11px] font-black text-orange-600">
                +{formatPrice(EMBOSS_FOIL_ADDON_TRY)}
              </span>
            </label>
            <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer">
              <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <input
                  type="checkbox"
                  checked={withBottomGlue}
                  onChange={(e) => setWithBottomGlue(e.target.checked)}
                  className="accent-orange-500 w-4 h-4"
                />
                {isAr ? 'لصق سفلي (Dip Yapıştırma)' : 'Dip Yapıştırma'}
              </span>
              <span className="text-[11px] font-black text-orange-600">
                +{formatPrice(BOTTOM_GLUE_ADDON_TRY)}
              </span>
            </label>
          </div>

          {/* Actions */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={handleAddCustomToCart}
              className={`w-full py-3 px-4 rounded-xl text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer shadow-sm ${
                addedFeedback
                  ? 'bg-emerald-600 text-white'
                  : 'bg-orange-500 hover:bg-orange-600 active:bg-orange-700 text-white'
              }`}
            >
              <i className={`fas ${addedFeedback ? 'fa-check-circle' : 'fa-shopping-cart'}`}></i>
              {addedFeedback
                ? isAr
                  ? 'تمت إضافة العلبة بالمقاس المخصص إلى السلة!'
                  : 'Özel ölçü kutu sepete eklendi!'
                : isAr
                  ? `إضافة للسلة (${pricing.totalBoxes.toLocaleString()} علبة) — ${formatPrice(pricing.totalPrice)}`
                  : `Sepete Ekle (${pricing.totalBoxes.toLocaleString()} Adet) — ${formatPrice(pricing.totalPrice)}`}
            </button>

            <a
              href={consultWhatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-slate-700 hover:text-emerald-800 text-[11.5px] font-bold flex items-center justify-center gap-2 transition"
            >
              <i className="fab fa-whatsapp text-emerald-600 text-sm"></i>
              {isAr ? 'استشارة فورية حول مقاس علبتك وتجهيز السكين عبر واتساب' : 'Özel bıçak ve ölçü danışmanlığı için WhatsApp'}
            </a>
          </div>
        </div>
      )}
    </div>
  );
};

export default CustomKtBoxCalculator;
