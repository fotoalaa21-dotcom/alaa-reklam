import React, { useState, useEffect } from 'react';
import { Lang } from '../types';

interface CookiePreferences {
  essential: boolean;
  analytics: boolean;
  marketing: boolean;
  personalization: boolean;
  consentGiven: boolean;
}

interface CookieBannerProps {
  lang: Lang;
}

export const CookieBanner: React.FC<CookieBannerProps> = ({ lang }) => {
  const [showBanner, setShowBanner] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  // Individual toggle states for settings modal
  const [analyticsAllowed, setAnalyticsAllowed] = useState(false);
  const [marketingAllowed, setMarketingAllowed] = useState(false);
  const [personalizationAllowed, setPersonalizationAllowed] = useState(false);

  // Load consent status on mount
  useEffect(() => {
    try {
      const consentRaw = localStorage.getItem('alaa_cookie_consent');
      if (consentRaw) {
        const consentObj: CookiePreferences = JSON.parse(consentRaw);
        if (!consentObj.consentGiven) {
          setShowBanner(true);
        } else {
          // Sync state variables
          setAnalyticsAllowed(consentObj.analytics);
          setMarketingAllowed(consentObj.marketing);
          setPersonalizationAllowed(consentObj.personalization);
        }
      } else {
        setShowBanner(true);
      }
    } catch (_) {
      setShowBanner(true);
    }

    // Listen to permanent "إعدادات الخصوصية" trigger from footer
    const handleOpenSettings = () => {
      try {
        const consentRaw = localStorage.getItem('alaa_cookie_consent');
        if (consentRaw) {
          const consentObj: CookiePreferences = JSON.parse(consentRaw);
          setAnalyticsAllowed(consentObj.analytics);
          setMarketingAllowed(consentObj.marketing);
          setPersonalizationAllowed(consentObj.personalization);
        }
      } catch (_) {}
      setShowSettingsModal(true);
    };

    window.addEventListener('alaa-open-cookie-settings', handleOpenSettings);
    return () => {
      window.removeEventListener('alaa-open-cookie-settings', handleOpenSettings);
    };
  }, []);

  // Save cookie preferences and notify system
  const saveConsent = (prefs: CookiePreferences) => {
    try {
      localStorage.setItem('alaa_cookie_consent', JSON.stringify(prefs));
      // Backward compatibility with older code checks
      localStorage.setItem('alaa_cookie_accepted', prefs.analytics ? 'true' : 'false');
    } catch (_) {}

    // Dispatch global event for App.tsx to activate allowed scripts immediately
    window.dispatchEvent(new Event('alaa-cookie-consent-accepted'));
    
    // Sync state
    setAnalyticsAllowed(prefs.analytics);
    setMarketingAllowed(prefs.marketing);
    setPersonalizationAllowed(prefs.personalization);

    setShowBanner(false);
    setShowSettingsModal(false);
  };

  const handleAcceptAll = () => {
    const prefs: CookiePreferences = {
      essential: true,
      analytics: true,
      marketing: true,
      personalization: true,
      consentGiven: true
    };
    saveConsent(prefs);
  };

  const handleRejectAllNonEssential = () => {
    const prefs: CookiePreferences = {
      essential: true,
      analytics: false,
      marketing: false,
      personalization: false,
      consentGiven: true
    };
    saveConsent(prefs);
  };

  const handleSaveCustomSettings = () => {
    const prefs: CookiePreferences = {
      essential: true,
      analytics: analyticsAllowed,
      marketing: marketingAllowed,
      personalization: personalizationAllowed,
      consentGiven: true
    };
    saveConsent(prefs);
  };

  return (
    <>
      {/* 🍪 Standard Cookie Banner */}
      {showBanner && !showSettingsModal && (
        <div className="fixed bottom-20 sm:bottom-4 left-4 right-4 sm:left-auto sm:right-4 z-40 max-w-lg bg-slate-950/95 backdrop-blur-md text-white rounded-2xl p-5 shadow-2xl border border-slate-800/80 animate-slideUp font-sans">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center text-xl shrink-0">
                🍪
              </div>
              <div className="text-start">
                <h4 className="text-sm font-black text-white">
                  {lang === 'ar' ? 'إعدادات ملفات الكوكيز والخصوصية 🛡️' : 'Gizlilik ve Çerez Tercihleriniz 🛡️'}
                </h4>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  {lang === 'ar' ? 'نحن نحترم رغباتك وحقوقك في حماية البيانات' : 'Veri gizliliğinize ve tercihlerinize saygı duyuyoruz'}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed text-start">
              {lang === 'ar' ? (
                <>
                  نحن نستخدم ملفات تعريف الارتباط لتوفير مميزات أساسية للأمان وإتمام المعاملات وحفظ سلتك وتخصيص تجربتك التصفحية. يمكنك التحكم الكامل في التفضيلات واختيار ما ترغب في السماح به أدناه في أي وقت وفق قوانين حماية البيانات العامة.
                </>
              ) : (
                <>
                  Web sitemizde güvenli ödeme, sepet koruma ve kişiselleştirilmiş deneyim sağlamak amacıyla çerezler kullanmaktayız. Veri gizliliği yasaları uyarınca çerez tercihlerinizi dilediğiniz gibi özelleştirebilirsiniz.
                </>
              )}
            </p>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-slate-800/50">
              <button
                type="button"
                onClick={() => setShowSettingsModal(true)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs py-2 px-4 rounded-xl transition cursor-pointer active:scale-95 shrink-0"
              >
                {lang === 'ar' ? 'تخصيص الإعدادات ⚙️' : 'Tercihleri Özelleştir ⚙️'}
              </button>
              <button
                type="button"
                onClick={handleRejectAllNonEssential}
                className="bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-bold text-xs py-2 px-4 rounded-xl transition cursor-pointer active:scale-95 shrink-0"
              >
                {lang === 'ar' ? 'رفض غير الضروري' : 'Zorunlu Olmayanları Reddet'}
              </button>
              <button
                type="button"
                onClick={handleAcceptAll}
                className="bg-blue-600 hover:bg-blue-500 text-white font-black text-xs py-2 px-5 rounded-xl transition shadow-md shadow-blue-600/10 cursor-pointer active:scale-95 shrink-0"
              >
                {lang === 'ar' ? 'قبول الكل ✅' : 'Hepsini Kabul Et ✅'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ⚙️ Custom Settings Preference Modal */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-[999999] bg-slate-950/70 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto font-sans">
          <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl border border-slate-200 overflow-hidden flex flex-col text-start">
            
            {/* Modal Header */}
            <div className="bg-slate-900 px-6 py-5 text-white flex justify-between items-center shrink-0 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-500/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
                  <i className="fas fa-cookie-bite text-lg animate-pulse"></i>
                </div>
                <div>
                  <h3 className="text-sm font-black text-white">
                    {lang === 'ar' ? 'مركز تفضيلات ملفات الكوكيز والخصوصية 🛡️' : 'Çerez ve Gizlilik Tercihleri Merkezi 🛡️'}
                  </h3>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {lang === 'ar' ? 'اختر وتخصيص نوع البيانات التي تسمح بجمعها' : 'İzin vermek istediğiniz veri kategorilerini seçin'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-5 max-h-[60vh] overflow-y-auto custom-scrollbar">
              
              {/* Category 1: Essential (Mandatory) */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 bg-slate-900 rounded-full"></span>
                    {lang === 'ar' ? 'ملفات كوكيز ضرورية (Essential)' : 'Zorunlu Çerezler (Essential)'}
                  </h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed font-medium">
                    {lang === 'ar' 
                      ? 'ملفات تعريف ارتباط أساسية ضرورية لتشغيل المتجر والتصفح الآمن، حفظ سلتك وحماية معاملات الدفع. لا يمكن تعطيلها.'
                      : 'Güvenli ödeme, sepet koruma ve sitemizin temel işlevleri için zorunlu çerezler. Kapatılamaz.'}
                  </p>
                </div>
                <div className="shrink-0 flex items-center gap-1.5">
                  <span className="text-[10px] font-black text-emerald-600 bg-emerald-100 px-2 py-0.5 rounded-md">
                    {lang === 'ar' ? 'نشطة دائماً' : 'Aktif'}
                  </span>
                  <div className="relative inline-block w-9 h-5 align-middle select-none">
                    <input
                      type="checkbox"
                      checked={true}
                      disabled
                      className="absolute block w-5 h-5 rounded-full bg-slate-300 border-4 border-slate-300 appearance-none cursor-not-allowed right-0 top-0 checked:bg-slate-400 checked:translate-x-full transition-transform"
                    />
                    <label className="block overflow-hidden h-5 rounded-full bg-slate-200 cursor-not-allowed"></label>
                  </div>
                </div>
              </div>

              {/* Category 2: Analytics (تحليلات) */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 bg-blue-500 rounded-full"></span>
                    {lang === 'ar' ? 'ملفات كوكيز تحليلات (Analytics)' : 'Analitik Çerezler (Analytics)'}
                  </h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed font-medium">
                    {lang === 'ar'
                      ? 'تساعدنا في قياس عدد الزوار، وفهم كيفية تفاعل المستخدمين مع الصفحات والمنتجات لتحسين أداء متجر علاء ريكلام باستمرار.'
                      : 'Ziyaretçi sayılarını ölçmemizi ve kullanıcıların sitemizle nasıl etkileşime girdiğini analiz ederek deneyimi iyileştirmemizi sağlar.'}
                  </p>
                </div>
                <div className="shrink-0 pt-1">
                  <label className="relative inline-flex items-center cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={analyticsAllowed}
                      onChange={(e) => setAnalyticsAllowed(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                  </label>
                </div>
              </div>

              {/* Category 3: Marketing (تسويق) */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 bg-purple-500 rounded-full"></span>
                    {lang === 'ar' ? 'ملفات كوكيز تسويق وإعلانات (Marketing)' : 'Pazarlama Çerezleri (Marketing)'}
                  </h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed font-medium">
                    {lang === 'ar'
                      ? 'تستخدم لعرض الإعلانات وتوصيات المنتجات التي تناسب اهتماماتك الشخصية وقياس نجاح حملاتنا الترويجية (مثل Meta Pixel).'
                      : 'İlgi alanlarınıza uygun kişiselleştirilmiş ürünler ve reklamlar göstermek, kampanyaları ölçmek için kullanılır (örn. Meta Pixel).'}
                  </p>
                </div>
                <div className="shrink-0 pt-1">
                  <label className="relative inline-flex items-center cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={marketingAllowed}
                      onChange={(e) => setMarketingAllowed(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-purple-600"></div>
                  </label>
                </div>
              </div>

              {/* Category 4: Personalization (تخصيص) */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 bg-amber-500 rounded-full"></span>
                    {lang === 'ar' ? 'ملفات كوكيز تخصيص (Personalization)' : 'Kişiselleştirme Çerezleri (Personalization)'}
                  </h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed font-medium">
                    {lang === 'ar'
                      ? 'تسمح للموقع بتذكر خياراتك المفضلة وتثبيتها مثل اللغة (عربي / تركي)، والعملة المحلية، وتخصيص العرض والخطوط.'
                      : 'Dil seçiminiz, para biriminiz ve bölgeniz gibi tercihleri hatırlayarak sonraki ziyaretlerinizi kolaylaştıran çerezler.'}
                  </p>
                </div>
                <div className="shrink-0 pt-1">
                  <label className="relative inline-flex items-center cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={personalizationAllowed}
                      onChange={(e) => setPersonalizationAllowed(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-600"></div>
                  </label>
                </div>
              </div>

            </div>

            {/* Modal Footer */}
            <div className="bg-slate-50 px-6 py-4 border-t border-slate-200 flex justify-between items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleRejectAllNonEssential}
                className="bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs py-2.5 px-4 rounded-xl transition cursor-pointer"
              >
                {lang === 'ar' ? 'رفض الكل' : 'Hepsini Reddet'}
              </button>
              
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleSaveCustomSettings}
                  className="bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs py-2.5 px-4 rounded-xl transition cursor-pointer"
                >
                  {lang === 'ar' ? 'حفظ الخيارات التفضيلية' : 'Tercihleri Kaydet'}
                </button>
                <button
                  type="button"
                  onClick={handleAcceptAll}
                  className="bg-blue-600 hover:bg-blue-500 text-white font-black text-xs py-2.5 px-5 rounded-xl transition shadow-md shadow-blue-600/15 cursor-pointer"
                >
                  {lang === 'ar' ? 'قبول الكل ✅' : 'Tümünü Kabul Et ✅'}
                </button>
              </div>
            </div>

          </div>
        </div>
      )}
    </>
  );
};
