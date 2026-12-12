import React, { useState, useEffect } from 'react';

interface StartupSplashOverlayProps {
  onFinish?: () => void;
}

export const StartupSplashOverlay: React.FC<StartupSplashOverlayProps> = ({ onFinish }) => {
  const [visible, setVisible] = useState<boolean>(true);
  const [fading, setFading] = useState<boolean>(false);
  const [showReload, setShowReload] = useState<boolean>(false);
  const [logoSrc, setLogoSrc] = useState<string>('/assets/brand/alaa_brand_icon.jpg?v=2');

  useEffect(() => {
    try {
      const savedSiteLogo = localStorage.getItem('alaa_site_logo_url');
      const savedLogo = localStorage.getItem('alaa_custom_loader_logo');
      if (savedSiteLogo && savedSiteLogo.trim()) {
        setLogoSrc(savedSiteLogo.trim());
      } else if (savedLogo && savedLogo.trim()) {
        setLogoSrc(savedLogo.trim());
      }
    } catch (_) {}

    // Show fallback reload button after 4.5s if network is stuck
    const reloadTimer = setTimeout(() => {
      setShowReload(true);
    }, 4500);

    // Fade out smoothly and quickly shortly after initial mount for fast loading speed
    const fadeTimer = setTimeout(() => {
      setFading(true);
    }, 400);

    // Fully remove from DOM after fade animation completes
    const removeTimer = setTimeout(() => {
      setVisible(false);
      if (onFinish) onFinish();
    }, 850);

    return () => {
      clearTimeout(reloadTimer);
      clearTimeout(fadeTimer);
      clearTimeout(removeTimer);
    };
  }, [onFinish]);

  if (!visible) return null;

  return (
    <div
      id="startup-splash-overlay"
      className={`fixed inset-0 z-[99999] flex flex-col items-center justify-center bg-[#141136] p-6 transition-all duration-500 pointer-events-none select-none ${
        fading ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Centered Official Alaa Reklam Opening Logo */}
      <div className="relative flex items-center justify-center w-40 h-40 sm:w-52 sm:h-52 aspect-square">
        <div className="absolute -inset-3 rounded-3xl border border-[#F55628]/35 animate-ping opacity-25 pointer-events-none" />
        <img
          src={logoSrc || '/assets/brand/alaa_brand_icon.jpg?v=2'}
          alt="Alaa Reklam Logo"
          className="w-full h-full object-cover drop-shadow-[0_14px_34px_rgba(245,86,40,0.35)] rounded-3xl border border-white/10"
          loading="eager"
          decoding="async"
          width={208}
          height={208}
        />
      </div>

      {/* Connection retry button fallback */}
      {showReload && (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="pointer-events-auto mt-6 inline-flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-black text-xs md:text-sm rounded-xl shadow-lg shadow-amber-500/20 transition transform active:scale-95"
        >
          <span>
            {(() => {
              try {
                const l = localStorage.getItem('alaa_lang') || document.documentElement.lang || 'tr';
                if (l === 'ar') return 'إعادة تحميل الصفحة';
                if (l === 'en') return 'Reload Page';
                return 'Sayfayı Yenile';
              } catch {
                return 'Sayfayı Yenile';
              }
            })()}
          </span>
        </button>
      )}
    </div>
  );
};

export default StartupSplashOverlay;
