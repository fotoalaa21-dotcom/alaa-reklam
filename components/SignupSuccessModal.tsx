import React, { useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import { PartyPopper, ArrowLeft, ArrowRight, X } from 'lucide-react';
import { Lang } from '../types';

interface SignupSuccessModalProps {
  isOpen: boolean;
  lang: Lang;
  onEnter: () => void;
}

const CONFETTI_DURATION_MS = 3000;
const CONFETTI_COLORS = ['#10b981', '#f97316', '#3b82f6', '#f59e0b', '#ec4899'];

export const SignupSuccessModal: React.FC<SignupSuccessModalProps> = ({
  isOpen,
  lang,
  onEnter,
}) => {
  const enterBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onEnter();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    const focusTimer = window.setTimeout(() => {
      enterBtnRef.current?.focus();
    }, 80);

    // Respect reduced motion preference
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let intervalId: number | null = null;

    if (!prefersReducedMotion) {
      const end = Date.now() + CONFETTI_DURATION_MS;

      // Immediate celebratory center burst
      try {
        confetti({
          particleCount: 70,
          spread: 75,
          origin: { y: 0.58 },
          colors: CONFETTI_COLORS,
          zIndex: 10070,
          disableForReducedMotion: true,
        });
      } catch (_) {}

      // Continuous side bursts across the screen for 3 seconds
      intervalId = window.setInterval(() => {
        const timeLeft = end - Date.now();
        if (timeLeft <= 0) {
          if (intervalId !== null) {
            window.clearInterval(intervalId);
            intervalId = null;
          }
          return;
        }

        const particleCount = Math.max(12, Math.round(30 * (timeLeft / CONFETTI_DURATION_MS)));

        try {
          confetti({
            particleCount,
            angle: 60,
            spread: 55,
            origin: { x: 0.05, y: 0.65 },
            colors: CONFETTI_COLORS,
            zIndex: 10070,
            disableForReducedMotion: true,
          });
          confetti({
            particleCount,
            angle: 120,
            spread: 55,
            origin: { x: 0.95, y: 0.65 },
            colors: CONFETTI_COLORS,
            zIndex: 10070,
            disableForReducedMotion: true,
          });
        } catch (_) {}
      }, 260);
    }

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.clearTimeout(focusTimer);
      if (intervalId !== null) window.clearInterval(intervalId);
      try {
        confetti.reset();
      } catch (_) {}
    };
  }, [isOpen, onEnter]);

  if (!isOpen) return null;

  const isAr = lang === 'ar';
  const isTr = lang === 'tr';

  const welcomeMessage = isAr
    ? 'أهلاً بك! تم إنشاء حسابك بنجاح 🎉'
    : isTr
      ? 'Hoş geldiniz! Hesabınız başarıyla oluşturuldu 🎉'
      : 'Welcome! Your account has been created successfully 🎉';

  const enterLabel = isAr ? 'دخول' : isTr ? 'Giriş' : 'Enter';

  return (
    <div
      className="fixed inset-0 z-[10060] flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-xs font-sans"
      dir={isAr ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="signup-success-modal-title"
      onClick={onEnter}
    >
      <div
        className="relative w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-7 text-slate-900 dark:text-slate-100 animate-toast-center"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onEnter}
          aria-label={isAr ? 'إغلاق' : isTr ? 'Kapat' : 'Close'}
          className="absolute top-4 end-4 w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex flex-col items-center text-center pt-1">
          <div className="w-16 h-16 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-center mb-5">
            <PartyPopper className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
          </div>

          <h2
            id="signup-success-modal-title"
            className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white leading-snug"
          >
            {welcomeMessage}
          </h2>

          <button
            ref={enterBtnRef}
            type="button"
            id="signup-success-enter-btn"
            onClick={onEnter}
            className="mt-6 w-full min-h-[46px] px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-extrabold text-sm shadow-md shadow-emerald-600/20 transition flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
          >
            <span>{enterLabel}</span>
            {isAr ? (
              <ArrowLeft className="w-4 h-4" />
            ) : (
              <ArrowRight className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default SignupSuccessModal;
