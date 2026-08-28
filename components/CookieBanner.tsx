import React, { useState, useEffect } from 'react';
import { Lang } from '../types';

interface CookieBannerProps {
  lang: Lang;
}

export const CookieBanner: React.FC<CookieBannerProps> = ({ lang }) => {
  const [showBanner, setShowBanner] = useState(false);

  useEffect(() => {
    const accepted = localStorage.getItem('alaa_cookie_accepted');
    if (!accepted) {
      setShowBanner(true);
    }
  }, []);

  const handleAccept = () => {
    localStorage.setItem('alaa_cookie_accepted', 'true');
    setShowBanner(false);
  };

  if (!showBanner) return null;

  return (
    <div className="fixed bottom-16 sm:bottom-4 left-4 right-4 sm:left-auto sm:right-4 z-40 max-w-md bg-slate-900/95 backdrop-blur-md text-white rounded-2xl p-4 shadow-2xl border border-slate-800/80 animate-slideUp">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-orange-500/20 text-orange-400 flex items-center justify-center text-lg shrink-0 mt-0.5">
          🍪
        </div>
        <div className="space-y-2 text-start flex-1">
          <p className="text-xs text-slate-200 leading-relaxed font-medium">
            {lang === 'ar' ? (
              <>
                نحن نستخدم ملفات تعريف الارتباط لتحسين تجربتك وضمان أمان عمليات الدفع. باستمرارك في التصفح، فإنك توافق على{' '}
                <a href="#privacy" className="text-orange-400 font-bold underline hover:text-orange-300">
                  سياسة الخصوصية (KVKK)
                </a>
                .
              </>
            ) : (
              <>
                Deneyiminizi iyileştirmek ve ödeme güvenliğini sağlamak için çerezler (cookies) kullanıyoruz. Göz atmaya devam ederek{' '}
                <a href="#privacy" className="text-orange-400 font-bold underline hover:text-orange-300">
                  Gizlilik Politikamızı (KVKK)
                </a>{' '}
                kabul etmiş olursunuz.
              </>
            )}
          </p>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              onClick={handleAccept}
              className="bg-orange-500 hover:bg-orange-600 text-white font-black text-xs py-1.5 px-5 rounded-xl transition-all shadow-md shadow-orange-500/20 cursor-pointer active:scale-95"
            >
              {lang === 'ar' ? 'موافق 🍪' : 'Kabul Et 🍪'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
