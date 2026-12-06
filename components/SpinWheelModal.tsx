import React, { useState, useEffect, useRef } from 'react';
import { Lang, SpinWheelConfig, SpinWheelPrize, Coupon } from '../types';
import { checkRateLimit, SPIN_WHEEL_RATE_LIMIT_CONFIG } from '../utils/rateLimiter';
import { authFetch } from '../utils/authFetch';

interface SpinWheelModalProps {
  userId: string;
  lang: Lang;
  triggerType: 'afterLogin' | 'afterPurchase';
  orderId?: string;
  onClose: () => void;
  onCouponWon?: (coupon: Coupon) => void;
}

const SEGMENT_COLORS = [
  '#ef4444', // Red
  '#f59e0b', // Amber
  '#10b981', // Emerald
  '#3b82f6', // Blue
  '#8b5cf6', // Purple
  '#ec4899', // Pink
  '#06b6d4', // Cyan
  '#f97316', // Orange
];

export const SpinWheelModal: React.FC<SpinWheelModalProps> = ({
  userId,
  lang,
  triggerType,
  orderId,
  onClose,
  onCouponWon
}) => {
  const [config, setConfig] = useState<SpinWheelConfig | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [isSpinning, setIsSpinning] = useState(false);
  const [rotationDegree, setRotationDegree] = useState(0);
  const [wonCoupon, setWonCoupon] = useState<Coupon | null>(null);
  const [wonPrize, setWonPrize] = useState<SpinWheelPrize | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    let isMounted = true;
    async function fetchConfig() {
      try {
        const res = await fetch('/api/spin-wheel-config');
        const data = await res.json();
        if (isMounted && data.success && data.config) {
          setConfig(data.config);
        }
      } catch (err) {
        console.error("Failed to load spin wheel config", err);
      } finally {
        if (isMounted) setLoadingConfig(false);
      }
    }
    fetchConfig();
    return () => { isMounted = false; };
  }, []);

  const prizes = config?.prizes && config.prizes.length > 0 ? config.prizes : [
    { id: 'prize_1', label: lang === 'ar' ? 'خصم 10 TL' : lang === 'en' ? '10 TL Off' : '10 TL İndirim', discountAmount: 10, probability: 40, minOrderValue: 100 },
    { id: 'prize_2', label: lang === 'ar' ? 'خصم 25 TL' : lang === 'en' ? '25 TL Off' : '25 TL İndirim', discountAmount: 25, probability: 30, minOrderValue: 250 },
    { id: 'prize_3', label: lang === 'ar' ? 'خصم 50 TL' : lang === 'en' ? '50 TL Off' : '50 TL İndirim', discountAmount: 50, probability: 20, minOrderValue: 500 },
    { id: 'prize_4', label: lang === 'ar' ? 'خصم 100 TL' : lang === 'en' ? '100 TL Off' : '100 TL İndirim', discountAmount: 100, probability: 10, minOrderValue: 1000 },
  ];

  const handleSpin = async () => {
    if (isSpinning || loadingConfig) return;

    // 🛡️ Client-Side Anti-Spam Rate Limit Check
    const rateCheck = checkRateLimit(userId || 'anonymous_user', SPIN_WHEEL_RATE_LIMIT_CONFIG, lang);
    if (!rateCheck.allowed) {
      setErrorMessage(rateCheck.errorMessage);
      return;
    }

    setIsSpinning(true);
    setErrorMessage(null);
    setWonCoupon(null);
    setWonPrize(null);

    try {
      const res = await authFetch('/api/spin-wheel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ triggerType, orderId })
      });
      const data = await res.json();

      if (!data.success) {
        setErrorMessage(data.reason || (lang === 'ar' ? 'عذراً، لم تتمكن من التدوير الآن' : 'Çarkı şu an çeviremezsiniz'));
        setIsSpinning(false);
        return;
      }

      const winningIndex = data.prizeIndex ?? 0;
      const numSegments = prizes.length;
      const segmentAngle = 360 / numSegments;

      // Pointer is at TOP (270 degrees in canvas coords). Target center of segment:
      const targetAngle = 360 - (winningIndex * segmentAngle + segmentAngle / 2);
      const extraSpins = 5 * 360; // 5 full turns
      const totalDegree = rotationDegree + extraSpins + (targetAngle - (rotationDegree % 360));

      setRotationDegree(totalDegree);

      setTimeout(() => {
        setIsSpinning(false);
        setWonPrize(data.prize || prizes[winningIndex]);
        const createdCoupon: Coupon = data.coupon || {
          id: `SPIN-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
          code: `SPIN-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
          discountAmount: prizes[winningIndex].discountAmount || 10,
          discountPercent: 0,
          discountType: 'fixed',
          isActive: true,
          minOrderAmount: prizes[winningIndex].minOrderValue || 0,
          createdDate: new Date().toISOString(),
          expiryDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          titleAr: `جائزة عجلة الحظ - ${prizes[winningIndex].label}`,
          titleTr: `Çark Felek Ödülü - ${prizes[winningIndex].label}`,
          badgeAr: 'جائزة عجلة الحظ 🎡',
          badgeTr: 'Şans Çarkı Ödülü 🎡',
          descriptionAr: `كوبون خصم بقيمة ${prizes[winningIndex].label}`,
          descriptionTr: `Şans çarkından kazandığınız ${prizes[winningIndex].label} kuponu`
        };

        setWonCoupon(createdCoupon);
        if (onCouponWon) {
          onCouponWon(createdCoupon);
        }
      }, 4200);

    } catch (err: any) {
      console.error("Spin error:", err);
      setErrorMessage(lang === 'ar' ? 'حدث خطأ في الاتصال بالسيرفر' : 'Sunucu bağlantı hatası oluştu');
      setIsSpinning(false);
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 font-sans">
      <div className="bg-gradient-to-b from-slate-900 via-slate-950 to-slate-950 text-white rounded-3xl max-w-[350px] sm:max-w-md w-full p-4 sm:p-6 my-auto shadow-2xl border border-indigo-500/30 text-center relative overflow-hidden space-y-4 max-h-[92vh] overflow-y-auto">
        
        {/* Background decorative glow */}
        <div className="absolute -top-20 -left-20 w-48 h-48 bg-purple-500/20 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute -bottom-20 -right-20 w-48 h-48 bg-amber-500/20 rounded-full blur-3xl pointer-events-none"></div>

        {/* Close Button */}
        <button
          type="button"
          disabled={isSpinning}
          onClick={onClose}
          className="absolute top-3 right-3 rtl:right-auto rtl:left-3 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 flex items-center justify-center transition cursor-pointer disabled:opacity-50 z-30 shadow-md"
        >
          <i className="fas fa-times text-xs"></i>
        </button>

        {/* Header Title */}
        <div className="space-y-1 relative z-10 pt-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-300 text-[11px] font-black uppercase">
            <span>🎡 {lang === 'ar' ? 'عجلة الحظ والهدايا' : 'Şans Çarkı'}</span>
          </div>
          <h2 className="text-base sm:text-lg font-black text-white">
            {lang === 'ar' ? 'أدِر العجلة واكسب كوبون خصمك الفوري!' : 'Çarkı Çevir, Anında İndirim Kazan!'}
          </h2>
          <p className="text-[10px] sm:text-xs text-indigo-200/80">
            {triggerType === 'afterPurchase' 
              ? (lang === 'ar' ? 'هدية مميزة شكراً لتسوقك معنا! 🎁' : 'Alışverişiniz için teşekkürler! 🎁')
              : (lang === 'ar' ? 'هدية ترحيبية خاصة عند تسجيل الدخول 🎉' : 'Hoş geldiniz hediyesi 🎉')}
          </p>
        </div>

        {/* Error Message */}
        {errorMessage && (
          <div className="bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs p-2.5 rounded-xl font-bold">
            {errorMessage}
          </div>
        )}

        {/* Main Wheel Container OR Won Result */}
        {!wonCoupon ? (
          <div className="relative py-2 flex flex-col items-center justify-center">
            {/* Top Pointer */}
            <div className="absolute -top-1 left-1/2 -translate-x-1/2 z-20 w-0 h-0 border-l-[10px] border-l-transparent border-r-[10px] border-r-transparent border-t-[18px] border-t-amber-400 filter drop-shadow-[0_2px_4px_rgba(0,0,0,0.5)] animate-bounce"></div>

            {/* Wheel Canvas / SVG */}
            <div className="relative w-48 h-48 sm:w-56 sm:h-56 rounded-full border-4 border-amber-400 shadow-[0_0_25px_rgba(245,158,11,0.3)] overflow-hidden">
              <svg
                viewBox="0 0 200 200"
                className="w-full h-full transform transition-transform ease-out"
                style={{
                  transform: `rotate(${rotationDegree}deg)`,
                  transitionDuration: isSpinning ? '4000ms' : '0ms',
                  transitionTimingFunction: 'cubic-bezier(0.15, 0.90, 0.25, 1.00)'
                }}
              >
                {prizes.map((prize, idx) => {
                  const numSegments = prizes.length;
                  const angle = 360 / numSegments;
                  const startAngle = idx * angle;
                  const endAngle = (idx + 1) * angle;

                  const x1 = 100 + 100 * Math.cos((Math.PI * startAngle) / 180);
                  const y1 = 100 + 100 * Math.sin((Math.PI * startAngle) / 180);
                  const x2 = 100 + 100 * Math.cos((Math.PI * endAngle) / 180);
                  const y2 = 100 + 100 * Math.sin((Math.PI * endAngle) / 180);

                  const largeArcFlag = angle > 180 ? 1 : 0;
                  const pathData = `M 100 100 L ${x1} ${y1} A 100 100 0 ${largeArcFlag} 1 ${x2} ${y2} Z`;

                  const textAngle = startAngle + angle / 2;
                  const textRad = (Math.PI * textAngle) / 180;
                  const textX = 100 + 62 * Math.cos(textRad);
                  const textY = 100 + 62 * Math.sin(textRad);

                  return (
                    <g key={prize.id || idx}>
                      <path
                        d={pathData}
                        fill={SEGMENT_COLORS[idx % SEGMENT_COLORS.length]}
                        stroke="#1e1b4b"
                        strokeWidth="1.5"
                      />
                      <text
                        x={textX}
                        y={textY}
                        fill="#ffffff"
                        fontSize="10"
                        fontWeight="900"
                        textAnchor="middle"
                        dominantBaseline="central"
                        transform={`rotate(${textAngle + 90}, ${textX}, ${textY})`}
                        className="select-none font-sans drop-shadow-sm"
                      >
                        {prize.label}
                      </text>
                    </g>
                  );
                })}
              </svg>

              {/* Center Hub */}
              <div className="absolute inset-0 m-auto w-10 h-10 bg-amber-400 rounded-full border-2 border-white shadow-md flex items-center justify-center font-black text-slate-900 text-[10px]">
                {isSpinning ? '⏳' : lang === 'ar' ? 'أدر!' : lang === 'en' ? 'Spin!' : 'Çevir!'}
              </div>
            </div>
          </div>
        ) : (
          /* Won Coupon Prize View - Compact for mobile */
          <div className="bg-slate-900/40 border border-amber-400/30 rounded-2xl p-4 space-y-3 animate-fade-in relative">
            <div className="text-3xl animate-bounce">🎉</div>
            <div className="space-y-1">
              <span className="text-xs text-amber-300 font-extrabold block">
                {lang === 'ar' ? 'مبروك! لقد فزت بـ:' : 'Tebrikler! Kazandınız:'}
              </span>
              <div className="bg-amber-400 text-slate-950 px-3 py-2 rounded-xl font-black text-sm sm:text-base shadow-lg inline-block">
                {wonPrize?.label || wonCoupon.titleAr}
              </div>
              {wonCoupon.minOrderAmount ? (
                <p className="text-[10px] text-slate-300">
                  {lang === 'ar' 
                    ? `للطلبات بقيمة ${wonCoupon.minOrderAmount} TL أو أكثر` 
                    : `${wonCoupon.minOrderAmount} TL üzeri siparişlerde geçerli`}
                </p>
              ) : null}
            </div>

            {/* Coupon Code Box */}
            <div className="bg-slate-950/80 border border-dashed border-amber-400/50 p-2.5 rounded-xl flex items-center justify-between gap-2">
              <span className="font-mono text-xs sm:text-sm font-black text-amber-300 tracking-wider">
                {wonCoupon.code}
              </span>
              <button
                type="button"
                onClick={() => handleCopyCode(wonCoupon.code)}
                className="bg-amber-400 hover:bg-amber-300 text-slate-950 text-[10px] sm:text-xs font-black px-2.5 py-1 rounded-lg transition shrink-0 flex items-center gap-1"
              >
                <i className={`fas ${copiedCode ? 'fa-check' : 'fa-copy'}`}></i>
                <span>{copiedCode ? (lang === 'ar' ? 'تم النسخ' : 'Kopyalandı') : (lang === 'ar' ? 'نسخ' : 'Kopyala')}</span>
              </button>
            </div>

            <p className="text-[11px] text-indigo-200/70">
              {lang === 'ar' ? '⏳ تم حفظ الكوبون تلقائياً في حسابك لاستخدامه عند الشراء' : '⏳ Kupon hesabınıza kaydedildi'}
            </p>

            <button
              type="button"
              onClick={onClose}
              className="w-full bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:from-amber-500 hover:to-yellow-600 text-slate-950 font-extrabold text-xs py-2.5 rounded-xl transition shadow-md"
            >
              {lang === 'ar' ? 'استخدم الكوبون واستمتع بالخصم!' : 'Kuponu Kullan'}
            </button>
          </div>
        )}

        {/* Footer Spin Button */}
        {!wonCoupon && (
          <div className="pt-1">
            <button
              type="button"
              disabled={isSpinning || loadingConfig}
              onClick={handleSpin}
              className="w-full bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:from-amber-500 hover:to-yellow-600 text-slate-950 font-extrabold text-xs sm:text-sm py-2.5 sm:py-3 rounded-2xl transition shadow-lg cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isSpinning ? (
                <>
                  <i className="fas fa-spinner animate-spin"></i>
                  <span>{lang === 'ar' ? 'جاري دوران العجلة...' : 'Çark dönüyor...'}</span>
                </>
              ) : (
                <>
                  <i className="fas fa-play text-xs"></i>
                  <span>{lang === 'ar' ? 'اضغط هنا لتدوير العجلة الآن' : 'Çarkı Çevirmek İçin Tıklayın'}</span>
                </>
              )}
            </button>
          </div>
        )}

      </div>
    </div>
  );
};
