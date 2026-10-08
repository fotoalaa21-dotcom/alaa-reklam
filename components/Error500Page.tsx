import React, { useState } from 'react';
import { Lang } from '../types';

interface Error500PageProps {
  lang?: Lang;
  errorId?: string;
  onRetry?: () => void;
  onGoHome?: () => void;
  isAdmin?: boolean;
  technicalError?: any;
}

export const Error500Page: React.FC<Error500PageProps> = ({
  lang = 'ar',
  errorId,
  onRetry,
  onGoHome,
  isAdmin = false,
  technicalError
}) => {
  const [showAdminDebug, setShowAdminDebug] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const referenceCode = errorId || `ERR-${Math.floor(100000 + Math.random() * 900000)}`;

  const handleCopyCode = () => {
    try {
      navigator.clipboard.writeText(referenceCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
    } catch (_) {}
  };

  const handleReload = () => {
    if (onRetry) {
      onRetry();
    } else {
      window.location.reload();
    }
  };

  const handleNavigateHome = () => {
    if (onGoHome) {
      onGoHome();
    } else {
      window.location.href = '/';
    }
  };

  const whatsappMessage = encodeURIComponent(
    lang === 'ar'
      ? `مرحباً، أواجه مشكلة فنية في الموقع. رمز الخطأ المرجعي هو: ${referenceCode}`
      : `Merhaba, sitede teknik bir sorunla karşılaştım. Hata referans kodu: ${referenceCode}`
  );

  const handleClearAndReset = () => {
    try {
      sessionStorage.clear();
      // Keep essential login and language, remove transient errors
      localStorage.removeItem('alaa_chunk_reload_attempted');
    } catch (_) {}
    window.location.href = '/';
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-gradient-to-b from-slate-50 via-white to-slate-100/60 text-slate-800 font-sans">
      <div className="max-w-xl w-full text-center space-y-7 bg-white border border-slate-200/90 rounded-3xl p-8 sm:p-12 shadow-2xl shadow-slate-300/40 relative overflow-hidden">
        {/* Top Decorative Ambient Bar */}
        <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-orange-500 via-red-500 to-amber-500" />
        
        {/* Visual Error Icon */}
        <div className="relative inline-flex items-center justify-center">
          <div className="w-20 h-20 bg-orange-50 border border-orange-200/80 rounded-3xl flex items-center justify-center text-3xl sm:text-4xl text-orange-500 shadow-inner">
            <i className="fas fa-shield-halved text-orange-500"></i>
          </div>
          <span className="absolute -bottom-1 -right-1 bg-red-600 text-white text-[10px] font-black uppercase px-2 py-0.5 rounded-full border-2 border-white shadow-xs">
            500
          </span>
        </div>

        {/* Friendly User-Facing Messaging (Privacy Guaranteed: No Stack Traces) */}
        <div className="space-y-3">
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            {lang === 'ar'
              ? 'عذراً، حدث خطأ فني، فريقنا يعمل على إصلاحه'
              : 'Özür dileriz, teknik bir sorun oluştu. Ekibimiz ilgileniyor'}
          </h1>
          <p className="text-slate-600 text-xs sm:text-sm leading-relaxed max-w-md mx-auto">
            {lang === 'ar'
              ? 'تم تسجيل تفاصيل هذا الخطأ تلقائياً في سجلات الأمان، وسيقوم فريق التطوير بحل المشكلة فوراً. يرجى تجربة إعادة تحديث الصفحة أو العودة لاحقاً.'
              : 'Bu durum sistem kayıtlarımıza otomatik olarak iletildi. Teknik ekibimiz sorunu çözmek için çalışıyor. Lütfen sayfayı yenilemeyi deneyin.'}
          </p>
        </div>

        {/* Reference Error Code Box for Friendly Customer Support Communication */}
        <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-4 flex items-center justify-between gap-3 text-start max-w-md mx-auto">
          <div className="space-y-0.5">
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              {lang === 'ar' ? 'رمز المراجعة الفني' : 'Hata Referans Kodu'}
            </div>
            <div className="font-mono font-black text-xs sm:text-sm text-slate-800 tracking-wider">
              #{referenceCode}
            </div>
          </div>
          
          <button
            type="button"
            onClick={handleCopyCode}
            className="bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-bold px-3 py-1.5 rounded-xl border border-slate-200 transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
          >
            <i className={`fas ${copiedCode ? 'fa-check text-emerald-600' : 'fa-copy text-slate-500'}`}></i>
            <span>{copiedCode ? (lang === 'ar' ? 'تم النسخ' : 'Kopyalandı') : (lang === 'ar' ? 'نسخ الرمز' : 'Kopyala')}</span>
          </button>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
          <button
            onClick={handleReload}
            className="w-full sm:w-auto bg-orange-600 hover:bg-orange-700 active:scale-95 text-white font-black text-xs sm:text-sm py-3.5 px-6 rounded-2xl shadow-lg shadow-orange-600/20 transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <i className="fas fa-sync-alt text-xs"></i>
            <span>{lang === 'ar' ? 'إعادة تحميل الصفحة الآن' : 'Sayfayı Yeniden Yükle'}</span>
          </button>

          <button
            onClick={handleNavigateHome}
            className="w-full sm:w-auto bg-slate-900 hover:bg-slate-800 active:scale-95 text-white font-bold text-xs sm:text-sm py-3.5 px-5 rounded-2xl transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <i className="fas fa-home text-orange-400"></i>
            <span>{lang === 'ar' ? 'الصفحة الرئيسية' : 'Ana Sayfa'}</span>
          </button>

          <a
            href={`https://wa.me/905362981504?text=${whatsappMessage}`}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:w-auto bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-black text-xs sm:text-sm py-3.5 px-5 rounded-2xl border border-emerald-200 transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <i className="fab fa-whatsapp text-emerald-600 text-sm"></i>
            <span>{lang === 'ar' ? 'الدعم الفني عبر واتساب' : 'WhatsApp Destek'}</span>
          </a>
        </div>

        {/* Self repair clear state */}
        <div>
          <button
            type="button"
            onClick={handleClearAndReset}
            className="text-[11px] text-slate-400 hover:text-slate-600 underline font-medium cursor-pointer"
          >
            {lang === 'ar' ? 'إعادة ضبط الجلسة والذاكرة المؤقتة وإصلاح الصفحة' : 'Oturumu ve önbelleği sıfırla'}
          </button>
        </div>

        {/* Confidential Admin-Only Diagnostic Panel (strictly hidden for ordinary visitors) */}
        {isAdmin && technicalError && (
          <div className="border-t border-slate-200 pt-4 text-start">
            <button
              onClick={() => setShowAdminDebug(!showAdminDebug)}
              className="text-[11px] font-bold text-slate-500 hover:text-slate-800 flex items-center gap-1.5 cursor-pointer"
            >
              <i className="fas fa-code text-slate-400"></i>
              <span>{showAdminDebug ? 'إخفاء تفاصيل المطور (خاص بالمسؤول)' : 'عرض تفاصيل المطور (خاص بالمسؤول)'}</span>
              <i className={`fas fa-chevron-${showAdminDebug ? 'up' : 'down'} text-[9px]`}></i>
            </button>

            {showAdminDebug && (
              <div className="mt-3 p-4 bg-slate-900 text-slate-200 rounded-2xl text-[11px] font-mono overflow-x-auto space-y-2 select-all">
                <div className="text-amber-400 font-bold">Admin Diagnostics (Private):</div>
                <div className="text-red-400 break-all">{String(technicalError?.message || technicalError)}</div>
                {technicalError?.stack && (
                  <pre className="text-[10px] text-slate-400 whitespace-pre-wrap max-h-40 overflow-y-auto border-t border-slate-800 pt-2">
                    {technicalError.stack}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}

        {/* Footer Brand Info */}
        <div className="border-t border-slate-100 pt-4 text-[11px] text-slate-400 flex items-center justify-center gap-2">
          <span>{lang === 'ar' ? 'نظام الحماية والاستقرار • شركة علاء للطباعة' : 'Alaa Reklam & Baskı Güvenlik ve Kararlılık'}</span>
        </div>
      </div>
    </div>
  );
};

export default Error500Page;
