
import React, { useState, useEffect } from 'react';
import { Lang, SmartCalcResult } from '../types';

interface SmartCalculatorProps {
  lang: Lang;
  onAddToCart: (result: SmartCalcResult) => void;
  onClose?: () => void;
  initialCategory?: 'bags' | 'boxes';
  hideHeader?: boolean;
}

// --- Internal Data Structure (From provided HTML) ---
// Note: In a real app, this might come from the backend or constants.ts, 
// but we keep it here to match the specific logic of the calculator.

const CUSTOM_OPTION_ID = 'CUSTOM_BEST_FIT';

const CALC_PRODUCTS: any = {
    bags: {
        name: "حقائب ورقية",
        unit: "طقم",
        material: "ورق أمريكان بريستول 230 غرام", 
        quantityOptions: [250, 500, 1000], 
        baseAddons: [
            { id: 'varnish_standard', ar: 'سلوفان عادي / لميع', tr: 'Parlak/Mat Selefon', priceKeyBase: 'varnishStd500' },
            { id: 'varnish_embossed', ar: 'سلوفان نافر / بارز (Spot UV)', tr: 'Kabartma Lak (Spot UV)', priceKeyBase: 'varnishEmb500' }
        ],
        sizes: [
            // CAN SIZES
            { id: 'CAN1', ar: 'مقاس 1', size: '17x25x7', w: 17, h: 25, d: 7, price250: 3450, price500: 5405, price1000: 8855 },
            { id: 'CAN2', ar: 'مقاس 2', size: '23x32x6', w: 23, h: 32, d: 6, price250: 5463, price500: 7130, price1000: 11500 },
            { id: 'CAN3', ar: 'مقاس 3', size: '25x35x8', w: 25, h: 35, d: 8, price250: 5750, price500: 7475, price1000: 12075 },
            { id: 'CAN6', ar: 'مقاس 6', size: '22x24x8', w: 22, h: 24, d: 8, price250: 4600, price500: 6555, price1000: 10350 },
            { id: 'CAN12', ar: 'مقاس 12', size: '32x44x7', w: 32, h: 44, d: 7, price250: 9200, price500: 12362, price1000: 19838 },
            { id: 'CAN16', ar: 'مقاس 16', size: '35x25x8', w: 35, h: 25, d: 8, price250: 7475, price500: 9775, price1000: 15525 },
            
            // TU-CNT SIZES (With Addons support)
            { id: 'TU-CNT1', ar: 'مقاس TU-CNT1', size: '25x37x8', w: 25, h: 37, d: 8, price500: 10000, price1000: 15000, varnishStd500: 1000, varnishEmb500: 1500 },
            { id: 'TU-CNT2', ar: 'مقاس TU-CNT2', size: '38x23x9', w: 38, h: 23, d: 9, price500: 11500, price1000: 17000, varnishStd500: 1000, varnishEmb500: 1500 },
            { id: 'TU-CNT3', ar: 'مقاس TU-CNT3', size: '17x24x7', w: 17, h: 24, d: 7, price500: 8500, price1000: 12000, varnishStd500: 1000, varnishEmb500: 1500 },
        ],
    },
    boxes: {
        name: "علب المنتجات",
        unit: "طقم",
        material: "ورق بريستول 350 غرام",
        quantityOptions: [1000], 
        baseAddons: [
            { id: 'base_gluing', ar: 'لصق القاعدة', tr: 'Dip Yapıştırma', price: 400 },
            { id: 'varnish_embossed_box', ar: 'سلوفان نافر / بارز (Spot UV)', tr: 'Kabartma Lak (Spot UV)', price: 1250 }
        ],
        basePrintingSheetCM: { w: 32, h: 51.6 }, 
        sizes: [
            { id: 'KT1', ar: 'مقاس 1', size: '17.2x21.4', w: 17.2, h: 21.4, d: 0, basePrice1000: 4300 },
            { id: 'KT2', ar: 'مقاس 2', size: '16x25.8', w: 16, h: 25.8, d: 0, basePrice1000: 4600 },
            { id: 'KT3', ar: 'مقاس 3', size: '21.4x25.8', w: 21.4, h: 25.8, d: 0, basePrice1000: 5400 },
            { id: 'KT4', ar: 'مقاس 4', size: '25.8x26.7', w: 25.8, h: 26.7, d: 0, basePrice1000: 6300 },
            { id: 'KT7', ar: 'مقاس 7', size: '26.7x43', w: 26.7, h: 43, d: 0, basePrice1000: 9400 },
            { id: 'KT11', ar: 'مقاس 11', size: '32x51.6', w: 32, h: 51.6, d: 0, basePrice1000: 12350 },
            { id: 'KT13', ar: 'مقاس 13', size: '42.8x51.6', w: 42.8, h: 51.6, d: 0, basePrice1000: 16000 },
        ]
    }
};

const SmartCalculator: React.FC<SmartCalculatorProps> = ({ lang, onAddToCart, onClose, initialCategory, hideHeader }) => {
  // State
  const [category, setCategory] = useState<'bags' | 'boxes'>(initialCategory || 'bags');
  const [selectedSizeId, setSelectedSizeId] = useState<string>(''); // 'CAN1', 'KT1', or 'CUSTOM_BEST_FIT'
  const [quantity, setQuantity] = useState<number>(500);
  const [checkedAddons, setCheckedAddons] = useState<Record<string, boolean>>({});
  const [filterAddonSizes, setFilterAddonSizes] = useState(false);
  
  // Custom Search State
  const [customW, setCustomW] = useState<number>(25);
  const [customH, setCustomH] = useState<number>(37);
  const [customD, setCustomD] = useState<number>(8);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);
  const [customOptionData, setCustomOptionData] = useState<any>(null);

  // Derived Values
  const productInfo = CALC_PRODUCTS[category];

  // Helper Functions
  const formatPrice = (p: number) => (p || 0).toLocaleString('en-US') + ' TL';

  const getScaledAddonPrice = (size: any, qty: number, addonKeyBase: string) => {
    if (!size.hasOwnProperty(addonKeyBase)) return 0;
    const basePrice500 = size.price500 || 1; 
    const priceQ = size[`price${qty}`] || 0; 
    const addonPrice500 = size[addonKeyBase] || 0; 
    if (basePrice500 <= 1 || addonPrice500 === 0) return 0;
    if (qty === 500) return addonPrice500;
    if (priceQ > 0) {
        return Math.round(addonPrice500 * (priceQ / basePrice500));
    }
    return 0;
  };

  const calculateArea = (w: number, h: number, d: number) => {
      if (category === 'bags' && d > 0) return (2 * w * h) + (2 * d * h) + (w * d);
      return w * h;
  };

  const calculateBaseUnitsAndWaste = (baseW: number, baseH: number, designArea: number) => {
    const baseArea = baseW * baseH;
    if (baseArea <= 0) return { requiredUnits: 1, wastePercent: 0 };
    const requiredUnits = Math.ceil(designArea / baseArea);
    const wasteArea = (requiredUnits * baseArea) - designArea;
    const wastePercent = ((wasteArea / (requiredUnits * baseArea)) * 100);
    return { requiredUnits, wastePercent: wastePercent.toFixed(2) };
  };

  const checkFit = (cW: number, cH: number, cD: number, sW: number, sH: number, sD: number) => {
    if (category === 'bags') {
        const cDims = [cW, cH, cD].filter(v => v > 0).sort((a, b) => a - b);
        const sDims = [sW, sH, sD].filter(v => v > 0).sort((a, b) => a - b);
        if (cDims.length === 3 && sDims.length === 3) {
            return cDims[0] <= sDims[0] && cDims[1] <= sDims[1] && cDims[2] <= sDims[2];
        }
        return false;
    } else {
        const fit1 = (cW <= sW && cH <= sH);
        const fit2 = (cH <= sW && cW <= sH);
        return fit1 || fit2;
    }
  };

  // Logic: Search Best Option
  const handleSearchBestOption = () => {
    const w = customW;
    const h = customH;
    const d = category === 'bags' ? customD : 0;
    
    if (w <= 0 || h <= 0 || (category === 'bags' && d <= 0)) {
        setSearchMessage(lang === 'ar' ? 'الرجاء إدخال أبعاد صحيحة' : 'Lütfen geçerli ölçüler giriniz');
        return;
    }

    setSearchMessage(lang === 'ar' ? 'جاري البحث...' : 'Aranıyor...');
    const customArea = calculateArea(w, h, d);
    const sizeString = category === 'bags' ? `${w}x${h}x${d}` : `${w}x${h}`;

    let bestOption: any = { price: Infinity };
    
    // 1. Proportional Calculation
    let closestSizeByArea: any = null;
    let minDiff = Infinity;
    productInfo.sizes.forEach((size: any) => {
        const stdArea = calculateArea(size.w, size.h, size.d);
        const diff = Math.abs(customArea - stdArea);
        if (diff < minDiff) { minDiff = diff; closestSizeByArea = size; }
    });

    let bestProportionalOption = { price: Infinity, type: 'proportional', message: '', baseSizeId: '' };

    if (closestSizeByArea) {
        const stdArea = calculateArea(closestSizeByArea.w, closestSizeByArea.h, closestSizeByArea.d);
        const basePriceStd = closestSizeByArea[`price${quantity}`] || closestSizeByArea.basePrice1000 || 0;
        const areaRatio = customArea / stdArea;
        let finalBasePrice = 0;
        
        if (category === 'boxes' && productInfo.basePrintingSheetCM) {
             const wasteInfo = calculateBaseUnitsAndWaste(productInfo.basePrintingSheetCM.w, productInfo.basePrintingSheetCM.h, customArea);
             const wasteFactor = 1 + (parseFloat(wasteInfo.wastePercent as string) / 100);
             finalBasePrice = (basePriceStd * areaRatio) * wasteFactor;
             finalBasePrice = Math.min(Math.max(finalBasePrice, basePriceStd * 0.8), basePriceStd * 2.0);
        } else {
             finalBasePrice = basePriceStd * areaRatio;
             finalBasePrice = Math.min(Math.max(finalBasePrice, basePriceStd * 0.8), basePriceStd * 1.5);
        }

        // Addons for proportional
        let propAddons = 0;
        if (category === 'bags' && closestSizeByArea.hasOwnProperty('varnishStd500')) {
             propAddons += getScaledAddonPrice(closestSizeByArea, quantity, 'varnishStd500');
             propAddons += getScaledAddonPrice(closestSizeByArea, quantity, 'varnishEmb500');
        } else if (category === 'boxes') {
             productInfo.baseAddons.forEach((a: any) => propAddons += a.price || 0);
        }

        bestProportionalOption = {
            price: finalBasePrice + propAddons,
            type: 'proportional',
            baseSizeId: closestSizeByArea.id,
            message: lang === 'ar' 
                ? `سعر تناسبي بناءً على مقاس ${closestSizeByArea.ar}`
                : `Orantılı fiyat: ${closestSizeByArea.size} baz alındı.`
        };
    }

    // 2. Best Fit Standard Calculation
    let bestFitPrice = Infinity;
    let bestFitSize: any = null;
    let minFitArea = Infinity;

    productInfo.sizes.forEach((size: any) => {
         const stdPrice = size[`price${quantity}`] || size.basePrice1000 || Infinity;
         if (stdPrice !== Infinity && checkFit(w, h, d, size.w, size.h, size.d)) {
             const currentFitArea = calculateArea(size.w, size.h, size.d);
             if (currentFitArea < minFitArea) {
                 minFitArea = currentFitArea;
                 bestFitPrice = stdPrice;
                 bestFitSize = size;
             }
         }
    });

    let bestFitOption = { price: Infinity, type: 'single_fit', message: '', baseSizeId: '' };

    if (bestFitSize) {
        let fitAddons = 0;
        if (category === 'bags' && bestFitSize.hasOwnProperty('varnishStd500')) {
             fitAddons += getScaledAddonPrice(bestFitSize, quantity, 'varnishStd500');
             fitAddons += getScaledAddonPrice(bestFitSize, quantity, 'varnishEmb500');
        } else if (category === 'boxes') {
             productInfo.baseAddons.forEach((a: any) => fitAddons += a.price || 0);
        }
        bestFitOption = {
            price: bestFitPrice + fitAddons,
            type: 'single_fit',
            baseSizeId: bestFitSize.id,
            message: lang === 'ar'
                ? `أفضل مقاس قياسي مناسب: ${bestFitSize.ar}`
                : `En uygun standart boy: ${bestFitSize.size}`
        };
    }

    // Determine Winner
    if (bestProportionalOption.price < bestFitOption.price) {
        bestOption = bestProportionalOption;
    } else {
        bestOption = bestFitOption;
    }

    if (bestOption.price === Infinity) {
        setSearchMessage(lang === 'ar' ? 'لم يتم العثور على خيار مناسب تلقائياً. يرجى التواصل معنا.' : 'Uygun seçenek bulunamadı. Lütfen iletişime geçin.');
        setCustomOptionData(null);
    } else {
        const resultData = {
            basePrice: bestOption.price, // This is technically base + assumed addons, simplified for demo
            baseId: bestOption.baseSizeId,
            sizeString: sizeString,
            message: bestOption.message,
            w, h, d
        };
        setCustomOptionData(resultData);
        setSelectedSizeId(CUSTOM_OPTION_ID);
        setSearchMessage(bestOption.message);
    }
  };

  // Effects
  useEffect(() => {
      // Set initial size
      if (productInfo.sizes.length > 0) setSelectedSizeId(productInfo.sizes[0].id);
      if (category === 'boxes') setQuantity(1000);
      else setQuantity(500);
      setCustomOptionData(null);
      setSearchMessage(null);
      setCheckedAddons({});
  }, [category]);

  // Main Price Calculation
  const calculateFinalPrice = () => {
      let basePrice = 0;
      let currentSize: any = null;

      if (selectedSizeId === CUSTOM_OPTION_ID && customOptionData) {
            // For simplicity, using the pre-calculated custom price. 
            // In a real app, we'd recalculate based on quantity changes here.
            basePrice = customOptionData.basePrice; 
            currentSize = productInfo.sizes.find((s: any) => s.id === customOptionData.baseId);
      } else {
            currentSize = productInfo.sizes.find((s: any) => s.id === selectedSizeId);
            if (currentSize) {
                basePrice = currentSize[`price${quantity}`] || currentSize.basePrice1000 || 0;
            }
      }

      // Addons
      let addonsTotal = 0;
      Object.keys(checkedAddons).forEach(addonId => {
          if (checkedAddons[addonId]) {
              const addonDef = productInfo.baseAddons.find((a: any) => a.id === addonId);
              if (addonDef) {
                  if (category === 'bags' && currentSize) {
                      addonsTotal += getScaledAddonPrice(currentSize, quantity, addonDef.priceKeyBase);
                  } else if (category === 'boxes') {
                      addonsTotal += addonDef.price || 0;
                  }
              }
          }
      });

      return basePrice + addonsTotal;
  };

  const totalPrice = calculateFinalPrice();

  const handleConfirm = () => {
    let desc = '';
    let sizeStr = '';
    
    if (selectedSizeId === CUSTOM_OPTION_ID && customOptionData) {
        sizeStr = customOptionData.sizeString;
        desc = `Custom: ${customOptionData.message}`;
    } else {
        const size = productInfo.sizes.find((s: any) => s.id === selectedSizeId);
        sizeStr = size?.size || '';
        desc = size ? (lang === 'ar' ? size.ar : size.id) : '';
    }

    // Add addons to desc
    const addons = Object.keys(checkedAddons)
        .filter(k => checkedAddons[k])
        .map(k => {
             const a = productInfo.baseAddons.find((x: any) => x.id === k);
             return lang === 'ar' ? a.ar : a.tr;
         })
         .join(', ');
     
     if (addons) desc += ` | + ${addons}`;
 
     const result: SmartCalcResult = {
         category: category,
         type: selectedSizeId === CUSTOM_OPTION_ID ? 'Custom' : 'Standard',
         size: sizeStr,
         description: desc,
         quantity: quantity,
         price: totalPrice,
         w: selectedSizeId === CUSTOM_OPTION_ID ? customOptionData?.w : undefined,
         h: selectedSizeId === CUSTOM_OPTION_ID ? customOptionData?.h : undefined,
         d: selectedSizeId === CUSTOM_OPTION_ID ? customOptionData?.d : undefined,
     };
     onAddToCart(result);
   };
 
   // Filter Logic
   const filteredSizes = filterAddonSizes && category === 'bags'
     ? productInfo.sizes.filter((s: any) => s.hasOwnProperty('varnishStd500'))
     : productInfo.sizes;
 
   return (
     <div className="bg-orange-50/30 rounded-xl p-4 border border-orange-200/80 shadow-inner animate-fade-in">
        {!hideHeader && (
          <div className="flex justify-between items-center mb-4 border-b border-orange-200/60 pb-2">
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                  <i className="fas fa-calculator text-orange-600"></i>
                  {lang === 'ar' ? 'حاسبة المقاسات الذكية' : 'Akıllı Ölçü Hesaplayıcı'}
              </h3>
              {onClose && (
                <button onClick={onClose} className="text-slate-400 hover:text-red-500 text-sm">
                    {lang === 'ar' ? 'إلغاء' : 'İptal'}
                </button>
              )}
          </div>
        )}
 
         {/* Category Toggle - Hidden if preselected category is provided */}
         {!initialCategory && (
            <div className="flex gap-2 mb-4 bg-white p-1 rounded-lg border border-slate-200">
                <button 
                    onClick={() => setCategory('bags')} 
                    className={`flex-1 py-2 rounded-md font-bold text-sm transition ${category === 'bags' ? 'bg-orange-600 text-white' : 'text-slate-600 hover:bg-orange-50'}`}
                >
                    {lang === 'ar' ? 'حقائب ورقية' : 'Karton Çanta'}
                </button>
                <button 
                    onClick={() => setCategory('boxes')} 
                    className={`flex-1 py-2 rounded-md font-bold text-sm transition ${category === 'boxes' ? 'bg-orange-600 text-white' : 'text-slate-600 hover:bg-orange-50'}`}
                >
                    {lang === 'ar' ? 'علب كرتون' : 'Kutu'}
                </button>
            </div>
         )}

        {/* Standard Selection */}
        <div className="mb-4">
             <label className="block text-xs font-bold text-slate-700 mb-1">
                 {lang === 'ar' ? 'اختر مقاس قياسي:' : 'Standart Ölçü Seçin:'}
             </label>
             {category === 'bags' && (
                 <div className="mb-2">
                     <label className="inline-flex items-center text-xs text-orange-700 cursor-pointer">
                         <input type="checkbox" checked={filterAddonSizes} onChange={e => setFilterAddonSizes(e.target.checked)} className="me-1 accent-orange-600" />
                         {lang === 'ar' ? 'إظهار المقاسات التي تدعم الإضافات فقط' : 'Sadece ekstralı ölçüleri göster'}
                     </label>
                 </div>
             )}
             <div className="relative custom-select-wrapper">
                <select 
                    value={selectedSizeId} 
                    onChange={(e) => { setSelectedSizeId(e.target.value); setCustomOptionData(null); setSearchMessage(null); }}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-lg text-sm font-medium appearance-none focus:ring-2 focus:ring-orange-500 outline-none"
                >
                    {filteredSizes.map((s: any) => (
                        <option key={s.id} value={s.id}>{lang === 'ar' ? s.ar : s.id} ({s.size} cm)</option>
                    ))}
                    {customOptionData && (
                        <option value={CUSTOM_OPTION_ID}>
                            {lang === 'ar' ? 'خيار مخصص:' : 'Özel:'} {customOptionData.sizeString} cm
                        </option>
                    )}
                </select>
                <div className={`absolute top-1/2 transform -translate-y-1/2 pointer-events-none text-slate-500 ${lang === 'ar' ? 'left-3' : 'right-3'}`}>
                    <i className="fas fa-chevron-down"></i>
                </div>
             </div>
        </div>

        {/* Custom Search Box */}
        <div className="mb-6 bg-white p-3 rounded-lg border border-dashed border-orange-300">
            <h4 className="text-xs font-bold text-orange-700 mb-2">
                <i className="fas fa-ruler-combined me-1"></i>
                {lang === 'ar' ? 'أو ابحث عن مقاس خاص:' : 'Veya Özel Ölçü Ara:'}
            </h4>
            <div className="flex gap-2 mb-2">
                <input type="number" value={customW} onChange={e => setCustomW(parseFloat(e.target.value))} className="w-full p-1.5 border rounded text-center text-sm" placeholder="W" />
                <input type="number" value={customH} onChange={e => setCustomH(parseFloat(e.target.value))} className="w-full p-1.5 border rounded text-center text-sm" placeholder="H" />
                {category === 'bags' && (
                    <input type="number" value={customD} onChange={e => setCustomD(parseFloat(e.target.value))} className="w-full p-1.5 border rounded text-center text-sm" placeholder="D" />
                )}
            </div>
            <button onClick={handleSearchBestOption} className="w-full bg-orange-50 text-orange-700 border border-orange-200 py-1.5 rounded-lg text-xs font-bold hover:bg-orange-100 transition">
                {lang === 'ar' ? 'بحث عن أفضل سعر' : 'En İyi Fiyatı Bul'}
            </button>
            {searchMessage && (
                <div className="mt-2 text-xs text-amber-700 bg-amber-50 p-2 rounded border border-amber-100">
                    {searchMessage}
                </div>
            )}
        </div>

        {/* Quantity */}
        <div className="mb-4">
            <label className="block text-xs font-bold text-slate-700 mb-1">{lang === 'ar' ? 'الكمية:' : 'Adet:'}</label>
            <div className="flex flex-wrap gap-2">
                {productInfo.quantityOptions.map((q: number) => {
                    // Check if current size allows this quantity (mostly for TU-CNT bags)
                    let disabled = false;
                    const size = productInfo.sizes.find((s: any) => s.id === selectedSizeId);
                    if (size && size.id.startsWith('TU-CNT') && q === 250) disabled = true;

                    return (
                        <button 
                            key={q} 
                            onClick={() => setQuantity(q)}
                            disabled={disabled}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                                quantity === q 
                                ? 'bg-orange-600 text-white border-orange-600' 
                                : disabled ? 'bg-slate-100 text-slate-300 cursor-not-allowed' : 'bg-white text-slate-600 hover:bg-orange-50'
                            }`}
                        >
                            {q}
                        </button>
                    )
                })}
            </div>
        </div>

        {/* Addons */}
        <div className="mb-4 space-y-2">
            <label className="block text-xs font-bold text-slate-700">{lang === 'ar' ? 'الإضافات:' : 'Ekstralar:'}</label>
            {productInfo.baseAddons.map((addon: any) => {
                 let price = 0;
                 if (selectedSizeId === CUSTOM_OPTION_ID && customOptionData) {
                     // Simplified addon logic for custom for now
                     const baseSize = productInfo.sizes.find((s: any) => s.id === customOptionData.baseId);
                     if (baseSize) {
                         if (category === 'bags') price = getScaledAddonPrice(baseSize, quantity, addon.priceKeyBase);
                         else price = addon.price || 0;
                     }
                 } else {
                     const size = productInfo.sizes.find((s: any) => s.id === selectedSizeId);
                     if (size) {
                        if (category === 'bags') price = getScaledAddonPrice(size, quantity, addon.priceKeyBase);
                        else price = addon.price || 0;
                     }
                 }

                 if (price === 0) return null;

                 return (
                    <label key={addon.id} className="flex items-center gap-2 p-2 bg-white border rounded-lg cursor-pointer hover:bg-orange-50/40">
                        <input 
                            type="checkbox" 
                            checked={!!checkedAddons[addon.id]}
                            onChange={e => setCheckedAddons(prev => ({ ...prev, [addon.id]: e.target.checked }))}
                            className="text-orange-600 accent-orange-600 rounded focus:ring-orange-500"
                        />
                        <span className="text-xs text-slate-700 flex-1">{lang === 'ar' ? addon.ar : addon.tr}</span>
                        <span dir="ltr" className="text-xs font-bold text-slate-900 font-mono inline-block">+{formatPrice(price)}</span>
                    </label>
                 )
            })}
             {/* Show message if no addons available */}
             {productInfo.baseAddons.every((a:any) => {
                 const size = productInfo.sizes.find((s: any) => s.id === selectedSizeId);
                 if(!size) return true;
                 return category === 'bags' ? getScaledAddonPrice(size, quantity, a.priceKeyBase) === 0 : false;
             }) && (
                 <p className="text-xs text-gray-400 italic">{lang === 'ar' ? 'لا توجد إضافات متاحة لهذا المقاس' : 'Bu ölçü için ekstra özellik yok'}</p>
             )}
        </div>

        {/* Total & Action */}
        <div className="border-t pt-3 mt-3">
             <div className="flex justify-between items-end mb-3">
                 <span className="text-sm font-bold text-gray-600">{lang === 'ar' ? 'الإجمالي:' : 'Toplam:'}</span>
                 <span dir="ltr" className="text-2xl font-bold text-green-600 font-mono inline-block">{formatPrice(totalPrice)}</span>
             </div>
             <button 
                onClick={handleConfirm}
                className="w-full bg-green-600 hover:bg-green-700 text-white py-3 rounded-xl font-bold flex items-center justify-center gap-2 shadow-lg transition"
             >
                 <i className="fas fa-cart-plus"></i>
                 {lang === 'ar' ? 'اعتماد السعر وإضافة للسلة' : 'Fiyatı Onayla ve Sepete Ekle'}
             </button>
        </div>
    </div>
  );
};

export default React.memo(SmartCalculator);
