import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { usePWAInstall, useOnlineStatus } from '../hooks/usePWA';
import { Lang } from '../types';

export const PWAInstallButton: React.FC<{ lang: Lang; className?: string }> = ({ lang, className = '' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // If already installed in standalone mode, hide
  if (isInstalled) {
    return null;
  }

  // Chromium / Android / Desktop flow
  if (isInstallable) {
    return (
      <button
        onClick={install}
        className={`flex items-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-3.5 py-2 text-xs font-black text-white shadow-md shadow-orange-500/20 hover:brightness-110 active:scale-95 transition cursor-pointer ${className}`}
        title={lang === 'ar' ? 'تثبيت التطبيق على جهازك' : 'Uygulamayı Cihazınıza Yükleyin'}
      >
        <i className="fas fa-download text-xs"></i>
        <span>{lang === 'ar' ? 'تثبيت التطبيق 📱' : 'Uygulamayı İndir 📱'}</span>
      </button>
    );
  }

  // iOS Safari flow
  if (isIOS) {
    return (
      <>
        <button
          onClick={() => setShowIOSGuide(true)}
          className={`flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/90 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer ${className}`}
          title={lang === 'ar' ? 'تثبيت على الآيفون والآيباد' : 'iPhone / iPad için Yükle'}
        >
          <i className="fab fa-apple text-slate-900 text-sm"></i>
          <span>{lang === 'ar' ? 'تثبيت التطبيق' : 'Uygulama Yükle'}</span>
        </button>

        {showIOSGuide && typeof document !== 'undefined' && createPortal(
          <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-fade-in">
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl border border-slate-100 text-start">
              <div className="flex items-center justify-between mb-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center text-lg font-black">
                    <i className="fab fa-apple"></i>
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-slate-900">
                      {lang === 'ar' ? 'تثبيت التطبيق على iPhone / iPad' : 'iPhone / iPad için Yükleme'}
                    </h3>
                    <p className="text-[10px] text-slate-500 font-bold">Alaa Reklam PWA</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowIOSGuide(false)}
                  className="w-7 h-7 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center hover:bg-slate-200"
                >
                  <i className="fas fa-times text-xs"></i>
                </button>
              </div>

              <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
                <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="w-5 h-5 rounded-full bg-blue-600 text-white font-bold flex items-center justify-center text-[10px] shrink-0">1</span>
                  <p>
                    {lang === 'ar' ? (
                      <>اضغط على زر <strong>المشاركة (Share <i className="fas fa-arrow-up-from-bracket text-blue-600 mx-1"></i>)</strong> أسفل شريط Safari.</>
                    ) : (
                      <>Safari alt çubuğundaki <strong>Paylaş (Share <i className="fas fa-arrow-up-from-bracket text-blue-600 mx-1"></i>)</strong> düğmesine dokunun.</>
                    )}
                  </p>
                </div>

                <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="w-5 h-5 rounded-full bg-orange-600 text-white font-bold flex items-center justify-center text-[10px] shrink-0">2</span>
                  <p>
                    {lang === 'ar' ? (
                      <>مرر للأسفل واضغط على <strong>إضافة إلى الصفحة الرئيسية (Add to Home Screen ➕)</strong>.</>
                    ) : (
                      <>Aşağı kaydırın ve <strong>Ana Ekrana Ekle (Add to Home Screen ➕)</strong> seçeneğine dokunun.</>
                    )}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 transition cursor-pointer"
              >
                {lang === 'ar' ? 'فهمت ذلك، إغلاق' : 'Anladım, Kapat'}
              </button>
            </div>
          </div>,
          document.body
        )}
      </>
    );
  }

  return null;
};

export const OfflineBanner: React.FC<{ lang: Lang }> = ({ lang }) => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 sm:bottom-6 start-4 end-4 sm:start-6 sm:end-auto z-50 flex items-center gap-3 rounded-2xl bg-gradient-to-r from-amber-600 to-orange-600 px-4 py-3 text-xs font-bold text-white shadow-2xl border border-amber-400/40 animate-bounce">
      <div className="w-2.5 h-2.5 rounded-full bg-white animate-ping" />
      <div className="text-start">
        <p className="font-black text-white">
          {lang === 'ar' ? '📡 وضع الأوفلاين (بدون إنترنت)' : '📡 Çevrimdışı Mod'}
        </p>
        <p className="text-[11px] text-amber-100">
          {lang === 'ar' ? 'يتم استخدام البيانات المحفوظة محلياً لاستعراض الطلبات والمنتجات.' : 'Kayıtlı çevrimdışı veriler görüntüleniyor.'}
        </p>
      </div>
    </div>
  );
};
