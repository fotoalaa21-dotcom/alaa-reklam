import React, { useState, useEffect } from 'react';

interface StartupSplashOverlayProps {
  onFinish?: () => void;
}

export const StartupSplashOverlay: React.FC<StartupSplashOverlayProps> = ({ onFinish }) => {
  const [visible, setVisible] = useState<boolean>(true);
  const [fading, setFading] = useState<boolean>(false);
  const [showReload, setShowReload] = useState<boolean>(false);
  const [logoSrc, setLogoSrc] = useState<string>('/loading-logo.svg');

  useEffect(() => {
    try {
      const savedLogo = localStorage.getItem('alaa_custom_loader_logo');
      if (savedLogo && savedLogo.trim()) {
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
      className={`fixed inset-0 z-[99999] flex flex-col items-center justify-center bg-radial from-slate-800 via-slate-900 to-slate-950 p-6 transition-all duration-500 pointer-events-none select-none ${
        fading ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100 scale-100'
      }`}
      style={{
        backdropFilter: 'blur(8px)',
      }}
    >
      {/* Centered Responsive Animated Logo */}
      <div className="relative flex items-center justify-center w-[70vw] max-w-[200px] md:w-[380px] md:max-w-[400px] aspect-square animate-pulse">
        {/* Pulsing ambient gold shimmer aura */}
        <div className="absolute -inset-2 rounded-full border-2 border-amber-500/30 animate-ping opacity-30 pointer-events-none" />
        
        <img
          src={logoSrc || '/loading-logo.svg'}
          alt="Alaa Reklam Logo"
          className="w-full h-full object-contain drop-shadow-[0_0_25px_rgba(245,158,11,0.5)] rounded-2xl"
          loading="eager"
         decoding="async" width={400} height={400}/>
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
