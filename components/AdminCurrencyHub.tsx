import React, { useState, useEffect } from 'react';
import { 
  Coins, 
  RefreshCw, 
  Sliders, 
  CheckCircle2, 
  Eye, 
  EyeOff, 
  ArrowLeftRight, 
  ShieldCheck, 
  Save, 
  RotateCcw 
} from 'lucide-react';
import { useCurrency, VisibleCurrencies } from '../CurrencyContext';

interface AdminCurrencyHubProps {
  lang: string;
  onShowToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export const AdminCurrencyHub: React.FC<AdminCurrencyHubProps> = ({ lang, onShowToast }) => {
  const isAr = lang === 'ar';
  const { 
    liveRates, 
    isManualOverride, 
    manualUsdToTry, 
    manualEurToTry, 
    manualTryToSyp,
    visibleCurrencies, 
    updateCurrencySettings, 
    refetchRates,
    loading: isFetchingRates
  } = useCurrency();

  // Local state for editing
  const [overrideEnabled, setOverrideEnabled] = useState<boolean>(isManualOverride);
  const [customUsd, setCustomUsd] = useState<number>(manualUsdToTry || 34.50);
  const [customEur, setCustomEur] = useState<number>(manualEurToTry || 37.80);
  const [customSyp, setCustomSyp] = useState<number>(manualTryToSyp || 380);
  const [visibilities, setVisibilities] = useState<VisibleCurrencies>(
    visibleCurrencies || { TRY: true, USD: true, EUR: true, SYP: false }
  );
  const [testAmountTry, setTestAmountTry] = useState<number>(1000);
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);

  // Keep local state synchronized if remote Firestore settings finish loading
  useEffect(() => {
    setOverrideEnabled(isManualOverride);
    setCustomUsd(manualUsdToTry || 34.50);
    setCustomEur(manualEurToTry || 37.80);
    setCustomSyp(manualTryToSyp || 380);
    setVisibilities(visibleCurrencies || { TRY: true, USD: true, EUR: true, SYP: false });
  }, [isManualOverride, manualUsdToTry, manualEurToTry, manualTryToSyp, visibleCurrencies]);

  const handleSave = () => {
    updateCurrencySettings({
      isManualOverride: overrideEnabled,
      manualUsdToTry: Number(customUsd) > 0 ? Number(customUsd) : 34.50,
      manualEurToTry: Number(customEur) > 0 ? Number(customEur) : 37.80,
      manualTryToSyp: Number(customSyp) > 0 ? Math.round(Number(customSyp)) : 380,
      visibleCurrencies: visibilities
    });

    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);

    const msg = isAr 
      ? 'تم حفظ إعدادات العملات والصرف وتطبيقها فوراً على كامل المتجر!' 
      : 'Para birimi ve kur ayarları kaydedildi ve mağazaya uygulandı!';
    if (onShowToast) onShowToast(msg, 'success');
  };

  const handleToggleCurrency = (curr: keyof VisibleCurrencies) => {
    if (curr === 'TRY') return; // TRY is the base currency
    setVisibilities(prev => {
      const next = {
        ...prev,
        [curr]: !prev[curr]
      };
      // Apply visibility change immediately so toggling SYP on/off works right away and persists
      updateCurrencySettings({ visibleCurrencies: next });
      if (onShowToast) {
        const label =
          curr === 'SYP'
            ? (isAr ? 'الليرة السورية (SYP)' : 'Suriye Lirası (SYP)')
            : curr === 'USD'
            ? (isAr ? 'الدولار الأمريكي (USD)' : 'ABD Doları (USD)')
            : (isAr ? 'اليورو الأوروبي (EUR)' : 'Euro (EUR)');
        onShowToast(
          next[curr]
            ? (isAr ? `تم تفعيل ${label} في المتجر بنجاح.` : `${label} mağazada aktifleştirildi.`)
            : (isAr ? `تم إخفاء ${label} عن الزبائن.` : `${label} müşterilerden gizlendi.`),
          next[curr] ? 'success' : 'info'
        );
      }
      return next;
    });
  };

  const handleResetToLive = () => {
    setOverrideEnabled(false);
    if (liveRates.usdToTry) setCustomUsd(liveRates.usdToTry);
    if (liveRates.eurToTry) setCustomEur(liveRates.eurToTry);
    if (liveRates.tryToSyp) setCustomSyp(liveRates.tryToSyp);
    updateCurrencySettings({
      isManualOverride: false,
    });
    const msg = isAr ? 'تمت العودة للأسعار اللحظية المباشرة' : 'Canlı kurlara geri dönüldü';
    if (onShowToast) onShowToast(msg, 'info');
  };

  // Preview conversion
  const activeUsdRate = overrideEnabled ? customUsd : (liveRates.usdToTry || 34.00);
  const activeEurRate = overrideEnabled ? customEur : (liveRates.eurToTry || 37.00);
  const activeSypRate = overrideEnabled ? customSyp : (liveRates.tryToSyp || 380);
  const convertedUsd = activeUsdRate > 0 ? (testAmountTry / activeUsdRate).toFixed(2) : '0.00';
  const convertedEur = activeEurRate > 0 ? (testAmountTry / activeEurRate).toFixed(2) : '0.00';
  const convertedSyp = activeSypRate > 0 ? Math.round(testAmountTry * activeSypRate).toLocaleString('en-US') : '0';

  return (
    <div className="space-y-6 font-['Cairo'] text-slate-800">
      {/* Top Banner Header */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-orange-50 border border-orange-100 flex items-center justify-center text-orange-600 shrink-0">
              <Coins className="w-6 h-6 stroke-[2]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-black text-slate-900 tracking-tight">
                  {isAr ? 'إعدادات العملات والصرف' : 'Döviz ve Kur Ayarları'}
                </h2>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-orange-50 text-orange-600 border border-orange-200/70">
                  Currency Hub
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                {isAr 
                  ? 'إدارة أسعار تحويل العملات الحية، التثبيت اليدوي للأسعار، والتحكم بتفعيل أو إخفاء العملات (بما فيها الليرة السورية) للزبائن.'
                  : 'Canlı kurları görüntüleyin, sabit fiyat belirleyin ve müşterilere sunulan para birimlerini yönetin.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={refetchRates}
              disabled={isFetchingRates}
              className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold rounded-xl transition flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${isFetchingRates ? 'animate-spin' : ''}`} />
              <span>{isAr ? 'تحديث الأسعار الآن' : 'Kurları Yenile'}</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white text-xs font-black rounded-xl transition flex items-center gap-2 shadow-xs shadow-orange-500/20 cursor-pointer active:scale-95"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isAr ? 'حفظ التغييرات' : 'Değişiklikleri Kaydet'}</span>
            </button>
          </div>
        </div>

        {savedSuccess && (
          <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold flex items-center gap-2 animate-fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{isAr ? 'تم حفظ وتفعيل أسعار الصرف بنجاح!' : 'Ayarlar başarıyla kaydedildi!'}</span>
          </div>
        )}
      </div>

      {/* Grid of 3 Main Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        
        {/* Card 1: Live Exchange Rates Monitor */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <h3 className="text-sm font-black text-slate-900">
                  {isAr ? 'أسعار الصرف اللحظية (Live)' : 'Canlı Piyasa Kurları'}
                </h3>
              </div>
              <span className="text-[10px] font-mono text-slate-400">
                {liveRates.lastUpdated || 'API Sync'}
              </span>
            </div>

            <div className="mt-4 space-y-3">
              {/* USD Rate */}
              <div className="p-3.5 rounded-xl border border-slate-100 bg-slate-50/60 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 font-black text-xs">
                    $
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-900">USD / TRY</div>
                    <div className="text-[10px] text-slate-400">{isAr ? 'الدولار الأمريكي' : 'Amerikan Doları'}</div>
                  </div>
                </div>
                <div className="text-end">
                  <div dir="ltr" className="text-base font-black font-mono text-slate-900">
                    {liveRates.usdToTry?.toFixed(2) || '34.20'} ₺
                  </div>
                  <span className="text-[11px] font-bold text-emerald-600 bg-emerald-50 px-1.5 py-0.2 rounded-md">
                    {isAr ? 'لحظي' : 'Canlı'}
                  </span>
                </div>
              </div>

              {/* EUR Rate */}
              <div className="p-3.5 rounded-xl border border-slate-100 bg-slate-50/60 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 font-black text-xs">
                    €
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-900">EUR / TRY</div>
                    <div className="text-[10px] text-slate-400">{isAr ? 'اليورو الأوروبي' : 'Euro'}</div>
                  </div>
                </div>
                <div className="text-end">
                  <div dir="ltr" className="text-base font-black font-mono text-slate-900">
                    {liveRates.eurToTry?.toFixed(2) || '37.30'} ₺
                  </div>
                  <span className="text-[11px] font-bold text-blue-600 bg-blue-50 px-1.5 py-0.2 rounded-md">
                    {isAr ? 'لحظي' : 'Canlı'}
                  </span>
                </div>
              </div>

              {/* SYP Rate */}
              <div className={`p-3.5 rounded-xl border flex items-center justify-between ${visibilities.SYP ? 'border-emerald-200 bg-emerald-50/30' : 'border-slate-100 bg-slate-50/60'}`}>
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-100 flex items-center justify-center text-teal-700 font-black text-[11px]">
                    ل.س
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-900">TRY / SYP</div>
                    <div className="text-[10px] text-slate-400">{isAr ? 'الليرة السورية (1 ₺ =)' : 'Suriye Lirası (1 ₺ =)'}</div>
                  </div>
                </div>
                <div className="text-end">
                  <div dir="ltr" className="text-base font-black font-mono text-slate-900">
                    {(() => {
                      const val = Number(liveRates.tryToSyp || 2.38);
                      return val < 50
                        ? val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                        : Math.round(val).toLocaleString('en-US');
                    })()} ل.س
                  </div>
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${visibilities.SYP ? 'text-emerald-700 bg-emerald-100' : 'text-slate-500 bg-slate-200/80'}`}>
                    {visibilities.SYP ? (isAr ? 'مفعلة' : 'Aktif') : (isAr ? 'غير مفعلة' : 'Pasif')}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{isAr ? 'مصدر الأسعار: البنك المركزي والأسواق الحرة' : 'Veri Kaynağı: Merkez Bankası & Serbest Piyasa'}</span>
          </div>
        </div>

        {/* Card 2: Manual Price Override */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-orange-500" />
              <h3 className="text-sm font-black text-slate-900">
                {isAr ? 'تثبيت أسعار صرف يدوية' : 'Sabit Kur Belirleme'}
              </h3>
            </div>

            {/* Toggle Switch */}
            <label className="relative inline-flex items-center cursor-pointer">
              <input 
                type="checkbox" 
                checked={overrideEnabled} 
                onChange={(e) => setOverrideEnabled(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-slate-200 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-orange-500"></div>
            </label>
          </div>

          <p className="text-xs text-slate-500">
            {isAr 
              ? 'تفعيل سعر صرف ثابت لمتجرك لعزل الأسعار عن تقلبات السوق اليومية.' 
              : 'Piyasa dalgalanmalarından etkilenmemek için mağazanıza sabit kur belirleyin.'}
          </p>

          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                {isAr ? 'سعر صرف الدولار المخصص (1 USD = ? TRY)' : 'Sabit Dolar Kuru (1 USD = ? TL)'}
              </label>
              <div className="relative">
                <input 
                  type="number"
                  step="0.01"
                  disabled={!overrideEnabled}
                  value={customUsd}
                  onChange={(e) => setCustomUsd(parseFloat(e.target.value) || 0)}
                  className={`w-full px-3 py-2 text-xs font-mono font-bold rounded-xl border ${
                    overrideEnabled 
                      ? 'border-orange-300 bg-white text-slate-900 focus:ring-2 focus:ring-orange-400 focus:outline-hidden' 
                      : 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
                  }`}
                  placeholder="34.50"
                />
                <span className="absolute inset-y-0 end-3 flex items-center text-xs font-bold text-slate-400">
                  ₺
                </span>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                {isAr ? 'سعر صرف اليورو المخصص (1 EUR = ? TRY)' : 'Sabit Euro Kuru (1 EUR = ? TL)'}
              </label>
              <div className="relative">
                <input 
                  type="number"
                  step="0.01"
                  disabled={!overrideEnabled}
                  value={customEur}
                  onChange={(e) => setCustomEur(parseFloat(e.target.value) || 0)}
                  className={`w-full px-3 py-2 text-xs font-mono font-bold rounded-xl border ${
                    overrideEnabled 
                      ? 'border-orange-300 bg-white text-slate-900 focus:ring-2 focus:ring-orange-400 focus:outline-hidden' 
                      : 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
                  }`}
                  placeholder="37.80"
                />
                <span className="absolute inset-y-0 end-3 flex items-center text-xs font-bold text-slate-400">
                  ₺
                </span>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                {isAr ? 'سعر صرف الليرة السورية (1 TRY = ? SYP)' : 'Sabit Suriye Lirası Kuru (1 TL = ? SYP)'}
              </label>
              <div className="relative">
                <input 
                  type="number"
                  step="0.01"
                  disabled={!overrideEnabled}
                  value={customSyp}
                  onChange={(e) => setCustomSyp(parseFloat(e.target.value) || 0)}
                  className={`w-full px-3 py-2 text-xs font-mono font-bold rounded-xl border ${
                    overrideEnabled 
                      ? 'border-orange-300 bg-white text-slate-900 focus:ring-2 focus:ring-orange-400 focus:outline-hidden' 
                      : 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
                  }`}
                  placeholder="2.38"
                />
                <span className="absolute inset-y-0 end-3 flex items-center text-xs font-bold text-slate-400">
                  ل.س
                </span>
              </div>
              <p className="text-[10px] text-slate-400 mt-1">
                {isAr
                  ? 'السعر العالمي المباشر يعرض الليرة السورية الجديدة بعد حذف الصفرين (1 ₺ ≈ 2.38 ل.س جديدة). إذا أردت التسعير بالليرة القديمة (مثال: 238) فعّل التثبيت اليدوي واكتب الرقم هنا.'
                  : 'Canlı kur, iki sıfır atılmış yeni Suriye Lirasıdır (1 ₺ ≈ 2.38 SYP). Eski kurdan fiyatlamak için sabit kuru açıp dilediğiniz değeri girebilirsiniz.'}
              </p>
            </div>
          </div>

          {overrideEnabled && (
            <button
              type="button"
              onClick={handleResetToLive}
              className="text-[11px] text-orange-600 hover:text-orange-700 font-bold flex items-center gap-1.5 cursor-pointer pt-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isAr ? 'إلغاء التثبيت والعودة للسعر المباشر' : 'Canlı kura geri dön'}</span>
            </button>
          )}
        </div>

        {/* Card 3: Visible Currencies on Frontend */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-orange-500" />
              <h3 className="text-sm font-black text-slate-900">
                {isAr ? 'العملات المعروضة للزبائن' : 'Müşteriye Açık Para Birimleri'}
              </h3>
            </div>
            <span className="text-[10px] font-bold text-slate-400">
              Frontend Toggle
            </span>
          </div>

          <p className="text-xs text-slate-500">
            {isAr 
              ? 'اضغط على أي عملة لتفعيلها أو إخفائها فوراً في واجهة المتجر (الليرة السورية مطفأة افتراضياً حتى تفعّلها).' 
              : 'Müşterilerinizin sitede seçebileceği para birimlerini anında açıp kapatabilirsiniz.'}
          </p>

          <div className="space-y-2.5">
            {/* TRY (Base - always active) */}
            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-orange-500 text-white font-bold text-xs flex items-center justify-center">
                  ₺
                </span>
                <div>
                  <div className="text-xs font-black text-slate-900">TRY (Lira)</div>
                  <div className="text-[10px] text-slate-400">{isAr ? 'العملة الأساسية للنظام' : 'Ana Para Birimi'}</div>
                </div>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-600">
                {isAr ? 'أساسية' : 'Zorunlu'}
              </span>
            </div>

            {/* USD Toggle */}
            <button
              type="button"
              onClick={() => handleToggleCurrency('USD')}
              className={`w-full text-start p-3 rounded-xl border transition cursor-pointer flex items-center justify-between ${
                visibilities.USD 
                  ? 'border-emerald-200 bg-emerald-50/40' 
                  : 'border-slate-200 bg-white opacity-70 hover:opacity-100'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span className={`w-7 h-7 rounded-lg font-bold text-xs flex items-center justify-center ${
                  visibilities.USD ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
                }`}>
                  $
                </span>
                <div>
                  <div className="text-xs font-black text-slate-900">USD ($)</div>
                  <div className="text-[10px] text-slate-400">{isAr ? 'الدولار الأمريكي' : 'Amerikan Doları'}</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {visibilities.USD ? (
                  <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5" />
                    <span>{isAr ? 'مفعلة' : 'Açık'}</span>
                  </span>
                ) : (
                  <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>{isAr ? 'مخفية' : 'Kapalı'}</span>
                  </span>
                )}
              </div>
            </button>

            {/* EUR Toggle */}
            <button
              type="button"
              onClick={() => handleToggleCurrency('EUR')}
              className={`w-full text-start p-3 rounded-xl border transition cursor-pointer flex items-center justify-between ${
                visibilities.EUR 
                  ? 'border-blue-200 bg-blue-50/40' 
                  : 'border-slate-200 bg-white opacity-70 hover:opacity-100'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span className={`w-7 h-7 rounded-lg font-bold text-xs flex items-center justify-center ${
                  visibilities.EUR ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-600'
                }`}>
                  €
                </span>
                <div>
                  <div className="text-xs font-black text-slate-900">EUR (€)</div>
                  <div className="text-[10px] text-slate-400">{isAr ? 'اليورو الأوروبي' : 'Euro'}</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {visibilities.EUR ? (
                  <span className="text-[11px] font-bold text-blue-700 flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5" />
                    <span>{isAr ? 'مفعلة' : 'Açık'}</span>
                  </span>
                ) : (
                  <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>{isAr ? 'مخفية' : 'Kapalı'}</span>
                  </span>
                )}
              </div>
            </button>

            {/* SYP Toggle (Syrian Pound — disabled by default) */}
            <button
              type="button"
              onClick={() => handleToggleCurrency('SYP')}
              className={`w-full text-start p-3 rounded-xl border transition cursor-pointer flex items-center justify-between ${
                visibilities.SYP 
                  ? 'border-teal-300 bg-teal-50/50' 
                  : 'border-dashed border-slate-300 bg-slate-50/60 opacity-80 hover:opacity-100 hover:border-teal-300'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span className={`w-7 h-7 rounded-lg font-bold text-[11px] flex items-center justify-center ${
                  visibilities.SYP ? 'bg-teal-600 text-white' : 'bg-slate-200 text-slate-600'
                }`}>
                  ل.س
                </span>
                <div>
                  <div className="text-xs font-black text-slate-900">SYP (ل.س)</div>
                  <div className="text-[10px] text-slate-500">
                    {isAr
                      ? (visibilities.SYP ? 'الليرة السورية (ظاهرة للزبائن)' : 'الليرة السورية (موقفة — اضغط للتفعيل)')
                      : (visibilities.SYP ? 'Suriye Lirası (Açık)' : 'Suriye Lirası (Kapalı - Tıkla Aç)')}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {visibilities.SYP ? (
                  <span className="text-[11px] font-bold text-teal-700 flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5" />
                    <span>{isAr ? 'مفعلة' : 'Açık'}</span>
                  </span>
                ) : (
                  <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>{isAr ? 'مخفية' : 'Kapalı'}</span>
                  </span>
                )}
              </div>
            </button>
          </div>
        </div>

      </div>

      {/* Real-time Price Calculator & Simulator */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
        <div className="flex items-center gap-2 pb-3 mb-4 border-b border-slate-100">
          <ArrowLeftRight className="w-4 h-4 text-orange-500" />
          <h3 className="text-sm font-black text-slate-900">
            {isAr ? 'محاكي تحويل الأسعار الفوري للعملاء' : 'Canlı Fiyat Dönüşüm Simülatörü'}
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-center">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              {isAr ? 'سعر المنتج بالليرة التركية (TRY)' : 'Ürün Fiyatı (TL)'}
            </label>
            <div className="relative">
              <input 
                type="number"
                value={testAmountTry}
                onChange={(e) => setTestAmountTry(Math.max(0, parseFloat(e.target.value) || 0))}
                className="w-full px-3.5 py-2.5 text-sm font-mono font-black rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-orange-400 focus:outline-hidden"
              />
              <span className="absolute inset-y-0 end-3 flex items-center text-xs font-bold text-slate-400">
                ₺
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/50">
            <div className="text-[11px] font-bold text-slate-500">
              {isAr ? 'يظهر للزبون بالدولار ($)' : 'Müşteriye Dolar Fiyatı'}
            </div>
            <div dir="ltr" className="text-lg font-black font-mono text-emerald-700 mt-1">
              {convertedUsd} $
            </div>
            <div dir="ltr" className="text-[10px] text-slate-400 font-mono mt-0.5">
              1 USD = {activeUsdRate.toFixed(2)} {overrideEnabled ? `(${isAr ? 'مثبت' : 'Sabit'} ₺)` : '₺'}
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/50">
            <div className="text-[11px] font-bold text-slate-500">
              {isAr ? 'يظهر للزبون باليورو (€)' : 'Müşteriye Euro Fiyatı'}
            </div>
            <div dir="ltr" className="text-lg font-black font-mono text-blue-700 mt-1">
              {convertedEur} €
            </div>
            <div dir="ltr" className="text-[10px] text-slate-400 font-mono mt-0.5">
              1 EUR = {activeEurRate.toFixed(2)} {overrideEnabled ? `(${isAr ? 'مثبت' : 'Sabit'} ₺)` : '₺'}
            </div>
          </div>

          <div className={`p-3.5 rounded-xl border ${visibilities.SYP ? 'border-teal-200 bg-teal-50/40' : 'border-dashed border-slate-200 bg-slate-50/40 opacity-80'}`}>
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold text-slate-500">
                {isAr ? 'بالليرة السورية (ل.س)' : 'Suriye Lirası (SYP)'}
              </span>
              {!visibilities.SYP && (
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-600">
                  {isAr ? 'مخفية' : 'Kapalı'}
                </span>
              )}
            </div>
            <div dir="ltr" className="text-lg font-black font-mono text-teal-700 mt-1">
              {convertedSyp} ل.س
            </div>
            <div dir="ltr" className="text-[10px] text-slate-400 font-mono mt-0.5">
              1 TRY = {Math.round(activeSypRate).toLocaleString('en-US')} ل.س {overrideEnabled ? `(${isAr ? 'مثبت' : 'Sabit'})` : ''}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
