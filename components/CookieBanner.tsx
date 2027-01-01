import React, { useState, useEffect } from 'react';
import { Lang } from '../types';
import { Button } from './ui';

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

  useEffect(() => {
    if (!showSettingsModal) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowSettingsModal(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [showSettingsModal]);

  const navigateToLegalPage = (pageKey: 'legal-cookies' | 'legal-privacy') => {
    setShowSettingsModal(false);
    window.dispatchEvent(new CustomEvent('alaa-navigate-page', { detail: pageKey }));
  };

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

  const pick = (ar: string, trVal: string, en: string) => (lang === 'ar' ? ar : lang === 'en' ? en : trVal);

  return (
    <>
      {/* Slim Compact Bottom Cookie Consent Bar */}
      {showBanner && !showSettingsModal && (
        <div
          role="region"
          aria-label={pick('إعدادات ملفات الكوكيز والخصوصية', 'Gizlilik ve Çerez Tercihleriniz', 'Privacy & Cookie Preferences')}
          className="fixed inset-x-3 sm:inset-x-5 bottom-[70px] md:bottom-3 z-[10010] max-w-[1680px] mx-auto bg-zinc-950 text-zinc-100 border border-zinc-800 rounded-xl shadow-[0_10px_28px_rgba(9,9,11,0.32)] animate-slideUp font-sans"
        >
          <div className="px-3.5 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-4">
            <p className="text-xs text-zinc-200 leading-snug text-start min-w-0">
              {lang === 'ar' ? (
                <>
                  نستخدم ملفات تعريف الارتباط الأساسية لتحسين تجربتك وحفظ سلتك.{' '}
                  <button type="button" onClick={() => navigateToLegalPage('legal-cookies')} className="text-zinc-300 underline underline-offset-2 hover:text-orange-400 font-semibold cursor-pointer">
                    سياسة الكوكيز
                  </button>
                  {' · '}
                  <button type="button" onClick={() => navigateToLegalPage('legal-privacy')} className="text-zinc-300 underline underline-offset-2 hover:text-orange-400 font-semibold cursor-pointer">
                    الخصوصية
                  </button>
                </>
              ) : lang === 'en' ? (
                <>
                  We use essential cookies to keep your cart and improve your experience.{' '}
                  <button type="button" onClick={() => navigateToLegalPage('legal-cookies')} className="text-zinc-300 underline underline-offset-2 hover:text-orange-400 font-semibold cursor-pointer">
                    Cookie Policy
                  </button>
                  {' · '}
                  <button type="button" onClick={() => navigateToLegalPage('legal-privacy')} className="text-zinc-300 underline underline-offset-2 hover:text-orange-400 font-semibold cursor-pointer">
                    Privacy
                  </button>
                </>
              ) : (
                <>
                  Sepetinizi korumak ve deneyiminizi iyileştirmek için zorunlu çerezler kullanıyoruz.{' '}
                  <button type="button" onClick={() => navigateToLegalPage('legal-cookies')} className="text-zinc-300 underline underline-offset-2 hover:text-orange-400 font-semibold cursor-pointer">
                    Çerez Politikası
                  </button>
                  {' · '}
                  <button type="button" onClick={() => navigateToLegalPage('legal-privacy')} className="text-zinc-300 underline underline-offset-2 hover:text-orange-400 font-semibold cursor-pointer">
                    Gizlilik
                  </button>
                </>
              )}
            </p>

            <div className="flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowSettingsModal(true)}
                className="h-8 px-2.5 rounded-lg text-[11px] font-bold text-zinc-400 hover:text-white hover:bg-zinc-800/80 transition cursor-pointer whitespace-nowrap"
              >
                {pick('تخصيص', 'Ayarlar', 'Settings')}
              </button>
              <button
                type="button"
                onClick={handleRejectAllNonEssential}
                className="h-8 px-3.5 rounded-lg border border-zinc-700 bg-transparent hover:bg-zinc-800 text-zinc-100 text-xs font-bold transition cursor-pointer whitespace-nowrap"
              >
                {pick('رفض', 'Reddet', 'Reject')}
              </button>
              <button
                type="button"
                onClick={handleAcceptAll}
                className="h-8 px-4 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold transition cursor-pointer whitespace-nowrap"
              >
                {pick('قبول', 'Kabul Et', 'Accept')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Settings Preference Modal */}
      {showSettingsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={pick('مركز تفضيلات ملفات الكوكيز والخصوصية', 'Çerez ve Gizlilik Tercihleri Merkezi', 'Cookie & Privacy Preference Center')}
          className="fixed inset-0 z-[999999] bg-black/60 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto font-sans"
        >
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-slate-200 overflow-hidden flex flex-col text-start">
            
            {/* Modal Header */}
            <div className="bg-orange-50/90 px-6 py-5 text-slate-800 flex justify-between items-center shrink-0 border-b border-orange-200/80">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white border border-orange-200 flex items-center justify-center text-orange-600 shadow-2xs shrink-0">
                  <i className="fas fa-cookie-bite text-lg"></i>
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-800">
                    {pick('مركز تفضيلات ملفات الكوكيز والخصوصية', 'Çerez ve Gizlilik Tercihleri Merkezi', 'Cookie & Privacy Preference Center')}
                  </h3>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    {pick('اختر وتخصيص نوع البيانات التي تسمح بجمعها', 'İzin vermek istediğiniz veri kategorilerini seçin', 'Choose which categories of cookies you allow')}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={() => setShowSettingsModal(false)}
                aria-label={pick('إغلاق', 'Kapat', 'Close')}
              >
                <i className="fas fa-times text-xs"></i>
              </Button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-5 max-h-[60vh] overflow-y-auto custom-scrollbar">
              
              {/* Category 1: Essential (Mandatory) */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full"></span>
                    {pick('ملفات كوكيز ضرورية (Essential)', 'Zorunlu Çerezler (Essential)', 'Essential Cookies')}
                  </h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed font-medium">
                    {pick(
                      'ملفات تعريف ارتباط أساسية ضرورية لتشغيل المتجر والتصفح الآمن، حفظ سلتك وحماية معاملات الدفع. لا يمكن تعطيلها.',
                      'Güvenli ödeme, sepet koruma ve sitemizin temel işlevleri için zorunlu çerezler. Kapatılamaz.',
                      'Required for core store operation, secure browsing, saving your cart, and protecting checkout transactions. Cannot be disabled.'
                    )}
                  </p>
                </div>
                <div className="shrink-0 flex items-center gap-1.5">
                  <span className="text-[10px] font-black text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-md">
                    {pick('نشطة دائماً', 'Aktif', 'Always Active')}
                  </span>
                </div>
              </div>

              {/* Category 2: Analytics */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 bg-orange-500 rounded-full"></span>
                    {pick('ملفات كوكيز تحليلات (Analytics)', 'Analitik Çerezler (Analytics)', 'Analytics Cookies')}
                  </h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed font-medium">
                    {pick(
                      'تساعدنا في قياس عدد الزوار، وفهم كيفية تفاعل المستخدمين مع الصفحات والمنتجات لتحسين أداء متجر علاء ريكلام باستمرار.',
                      'Ziyaretçi sayılarını ölçmemizi ve kullanıcıların sitemizle nasıl etkileşime girdiğini analiz ederek deneyimi iyileştirmemizi sağlar.',
                      'Help us understand how visitors interact with pages and products so we can continuously improve the Alaa Reklam store.'
                    )}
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
                    <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-orange-600"></div>
                  </label>
                </div>
              </div>

              {/* Category 3: Marketing */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 bg-orange-500 rounded-full"></span>
                    {pick('ملفات كوكيز تسويق وإعلانات (Marketing)', 'Pazarlama Çerezleri (Marketing)', 'Marketing Cookies')}
                  </h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed font-medium">
                    {pick(
                      'تستخدم لعرض الإعلانات وتوصيات المنتجات التي تناسب اهتماماتك الشخصية وقياس نجاح حملاتنا الترويجية (مثل Meta Pixel).',
                      'İlgi alanlarınıza uygun kişiselleştirilmiş ürünler ve reklamlar göstermek, kampanyaları ölçmek için kullanılır (örn. Meta Pixel).',
                      'Used to display relevant product offers and measure the effectiveness of our promotional campaigns (e.g., Meta Pixel).'
                    )}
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
                    <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-orange-600"></div>
                  </label>
                </div>
              </div>

              {/* Category 4: Personalization */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 bg-amber-500 rounded-full"></span>
                    {pick('ملفات كوكيز تخصيص (Personalization)', 'Kişiselleştirme Çerezleri (Personalization)', 'Personalization Cookies')}
                  </h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed font-medium">
                    {pick(
                      'تسمح للموقع بتذكر خياراتك المفضلة وتثبيتها مثل اللغة والعملة المحلية وتفضيلات العرض.',
                      'Dil seçiminiz, para biriminiz ve bölgeniz gibi tercihleri hatırlayarak sonraki ziyaretlerinizi kolaylaştıran çerezler.',
                      'Remember your preferred language, local currency (EUR / USD / TRY), and display settings across visits.'
                    )}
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
            <div className="bg-slate-50 px-6 py-4 border-t border-slate-200 flex flex-wrap justify-between items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleRejectAllNonEssential}
              >
                {pick('رفض الكل', 'Hepsini Reddet', 'Reject All')}
              </Button>
              
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="soft"
                  size="sm"
                  onClick={handleSaveCustomSettings}
                >
                  {pick('حفظ الخيارات التفضيلية', 'Tercihleri Kaydet', 'Save Preferences')}
                </Button>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  onClick={handleAcceptAll}
                >
                  {pick('قبول الكل', 'Tümünü Kabul Et', 'Accept All')}
                </Button>
              </div>
            </div>

          </div>
        </div>
      )}
    </>
  );
};
