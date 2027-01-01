import React, { useState, useEffect } from 'react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Badge } from './ui/badge';

interface SubscriptionRenewPageProps {
  lang: 'ar' | 'tr';
  currency?: 'TRY' | 'USD' | 'EUR';
  setPage: (page: string) => void;
  onPaymentSuccess?: (orderData: any) => void;
}

export const SubscriptionRenewPage: React.FC<SubscriptionRenewPageProps> = ({
  lang,
  currency = 'TRY',
  setPage,
}) => {
  const isAr = lang === 'ar';

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastType, setToastType] = useState<'success' | 'error' | 'info'>('info');

  const safeToast = (msg: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToastMessage(msg);
    setToastType(type);
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  // Form fields
  const [restaurantId, setRestaurantId] = useState('');
  const [email, setEmail] = useState('');
  const [selectedPlan, setSelectedPlan] = useState<'monthly' | 'yearly'>('yearly');

  const [isProcessing, setIsProcessing] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  // Rates and Plans
  const PLANS = {
    monthly: {
      id: 'monthly',
      nameAr: 'الاشتراك الشهري',
      nameTr: 'Aylık Abonelik',
      priceTry: 500,
      badgeAr: 'مرن وسهل',
      badgeTr: 'Esnek',
      featuresAr: [
        'منيو إلكتروني ذكي يعمل عبر QR باركود',
        'تعديل الوجبات والأسعار بعدد غير محدود',
        'دعم فني سريع عبر الواتساب',
        'لوحة تحكم كاملة تدعم العربية والتركية'
      ],
      featuresTr: [
        'QR kod ile temassız dijital menü',
        'Sınırsız ürün ve fiyat güncelleme',
        'Hızlı WhatsApp teknik desteği',
        'Türkçe ve Arapça kontrol paneli'
      ]
    },
    yearly: {
      id: 'yearly',
      nameAr: 'الاشتراك السنوي (الأكثر توفيراً)',
      nameTr: 'Yıllık Abonelik (En Avantajlı)',
      priceTry: 5000,
      badgeAr: 'وفر شهرين مجاناً 🎁',
      badgeTr: '2 Ay Hediye 🎁',
      featuresAr: [
        'جميع مميزات الباقة الشهرية كاملة',
        'توفير شهرين مجاناً مقارنة بالشهري',
        'دعم فني مخصص ونسخ احتياطي دوري',
        'تفعيل فوري لمدة 365 يوماً دون انقطاع'
      ],
      featuresTr: [
        'Aylık paketteki tüm özellikler',
        'Aylık ödemeye kıyasla 2 ay hediye',
        'Öncelikli özel teknik destek',
        '365 gün kesintisiz anında kullanım'
      ]
    }
  };

  useEffect(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const acc = urlParams.get('account_id') || urlParams.get('restaurantId') || '';
      const em = urlParams.get('email') || '';
      const pl = urlParams.get('plan');

      if (acc) setRestaurantId(acc);
      if (em) setEmail(em);
      if (pl === 'monthly' || pl === 'yearly') setSelectedPlan(pl);
    } catch (e) {
      console.error("Failed to parse renew URL params:", e);
    }
  }, []);

  const currentPlan = PLANS[selectedPlan];

  // Price conversion display (symbol always after the number)
  const displayPrice = () => {
    if (currency === 'USD') {
      const rate = 38.0;
      return `${(currentPlan.priceTry / rate).toFixed(2)} $`;
    }
    if (currency === 'EUR') {
      const rate = 41.0;
      return `${(currentPlan.priceTry / rate).toFixed(2)} €`;
    }
    return `${currentPlan.priceTry.toLocaleString('en-US')} TL`;
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restaurantId.trim()) {
      safeToast(isAr ? 'يرجى إدخال رقم حساب المطعم أو المعرّف' : 'Lütfen restoran hesap numarasını veya kimliğini girin', 'error');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      safeToast(isAr ? 'يرجى إدخال بريد إلكتروني صحيح' : 'Lütfen geçerli bir e-posta girin', 'error');
      return;
    }

    setIsProcessing(true);

    try {
      const response = await fetch('/api/subscription-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurantId: restaurantId.trim(),
          email: email.trim(),
          plan: selectedPlan
        })
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Server error');
      }

      setIsProcessing(false);
      setIsSuccess(true);
      safeToast(isAr ? '🎉 تم إرسال طلب تجديد الاشتراك بنجاح! سيتم تفعيله من قبل الإدارة قريباً.' : '🎉 Abonelik yenileme talebi başarıyla gönderildi! Yakında yönetim tarafından aktif edilecektir.', 'success');
    } catch (err: any) {
      console.error("Renewal request failed:", err);
      setIsProcessing(false);
      safeToast(isAr ? `فشل إرسال الطلب: ${err.message}` : `Talep gönderilemedi: ${err.message}`, 'error');
    }
  };

  return (
    <div className="flex-1 min-h-[calc(100dvh-var(--header-height,148px))] bg-slate-900 text-white py-10 px-4 flex flex-col justify-center items-center font-sans antialiased relative">
      {/* Toast Alert */}
      {toastMessage && (
        <div
          className={`fixed z-[200] px-5 py-3 rounded-2xl shadow-2xl text-xs font-bold flex items-center gap-2 border animate-in fade-in slide-in-from-top-4 ${
            toastType === 'success' 
              ? 'bg-emerald-950 border-emerald-500 text-emerald-300' 
              : 'bg-rose-950 border-rose-500 text-rose-300'
          }`}
          style={{ top: '16px' }}
        >
          <i className={toastType === 'success' ? 'fas fa-check-circle' : 'fas fa-exclamation-triangle'}></i>
          <span>{toastMessage}</span>
        </div>
      )}

      <div className="w-full max-w-3xl">
        
        {/* Header Branding */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-2 bg-blue-500/10 border border-blue-500/30 px-3 py-1.5 rounded-full text-blue-400 text-xs font-bold mb-3 shadow-inner">
            <i className="fas fa-utensils"></i>
            <span>{isAr ? 'بوابة طلبات تجديد واشتراكات المنيو الإلكتروني الذكي' : 'Dijital QR Menü Abonelik Merkezi'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-black text-white tracking-tight">
            {isAr ? 'تقديم طلب تجديد اشتراك المنيو' : 'Menü Aboneliğini Yenileme Talebi'}
          </h1>
          <p className="text-slate-400 text-xs sm:text-sm mt-2 max-w-md mx-auto">
            {isAr 
              ? 'أرسل طلبك الآن لتفعيل أو تجديد اشتراك قائمة طعامك وباركود QR الخاص بمطعمك من شركة علاء الإعلانية' 
              : 'Alaa Reklam güvencesiyle QR menünüzün abonelik yenileme talebini buradan iletebilirsiniz.'}
          </p>
        </div>

        {isSuccess ? (
          /* Success View */
          <Card className="bg-slate-800/95 border border-emerald-500/50 shadow-2xl rounded-3xl p-6 sm:p-10 text-center text-white">
            <div className="w-20 h-20 bg-emerald-500/20 border-2 border-emerald-500 text-emerald-400 rounded-full flex items-center justify-center text-4xl mx-auto mb-6 shadow-lg shadow-emerald-500/20 animate-bounce">
              <i className="fas fa-check"></i>
            </div>
            
            <Badge variant="secondary" className="bg-emerald-500/20 text-emerald-300 text-xs px-3 py-1 rounded-full mb-3">
              {isAr ? 'تم استلام طلبك بنجاح' : 'Talebiniz Alındı'}
            </Badge>

            <h2 className="text-xl sm:text-2xl font-black text-white mb-2">
              {isAr ? 'تم إرسال طلب التجديد بنجاح!' : 'Yenileme Talebi Başarıyla İletildi'}
            </h2>
            <p className="text-slate-300 text-sm max-w-md mx-auto mb-6 leading-relaxed">
              {isAr 
                ? `تم تسجيل طلب تجديد ${currentPlan.nameAr} لحساب المطعم (${restaurantId}) بنجاح. سيقوم فريق الدعم الفني بمراجعة وتفعيل اشتراكك قريباً جداً.` 
                : `${restaurantId} hesabı için ${currentPlan.nameTr} talebi alındı. Ekibimiz kısa süre içinde aboneliğinizi aktif edecektir.`}
            </p>

            <div className="flex flex-col sm:flex-row gap-3 justify-center items-center">
              <Button
                variant="outline"
                onClick={() => setPage('home')}
                className="w-full sm:w-auto border-slate-700 text-slate-300 hover:bg-slate-800"
              >
                {isAr ? 'العودة لموقع المطبعة الرئيسي' : 'Ana Sayfaya Dön'}
              </Button>
            </div>
          </Card>
        ) : (
          /* Checkout & Plan Selection View */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            
            {/* Left: Plan Selector (7 cols) */}
            <div className="lg:col-span-7 space-y-4">
              
              {/* Plan Choice Cards */}
              <div className="space-y-3">
                <div className="text-xs font-black text-slate-300 flex items-center gap-1.5">
                  <i className="fas fa-layer-group text-amber-500"></i>
                  <span>{isAr ? 'اختر باقة الاشتراك المناسبة لك:' : 'Abonelik Planını Seçin:'}</span>
                </div>

                {/* Yearly Plan (Recommended) */}
                <div 
                  onClick={() => setSelectedPlan('yearly')}
                  className={`p-4 rounded-2xl border-2 transition-all cursor-pointer select-none relative overflow-hidden ${
                    selectedPlan === 'yearly' 
                      ? 'bg-slate-900/30 border-blue-500 shadow-lg shadow-blue-500/10' 
                      : 'bg-slate-800/60 border-slate-700/80 hover:border-slate-600'
                  }`}
                >
                  <div className="absolute top-0 rtl:left-0 ltr:right-0 bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black text-[10px] px-3 py-0.5 rounded-bl-xl rtl:rounded-bl-none rtl:rounded-br-xl shadow">
                    {PLANS.yearly.badgeAr}
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-1 mb-2">
                    <div className="flex items-center gap-2.5">
                      <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${selectedPlan === 'yearly' ? 'border-blue-500 bg-blue-500 text-white' : 'border-slate-500'}`}>
                        {selectedPlan === 'yearly' && <i className="fas fa-check text-[10px]"></i>}
                      </div>
                      <span className="font-extrabold text-sm sm:text-base text-white">
                        {isAr ? PLANS.yearly.nameAr : PLANS.yearly.nameTr}
                      </span>
                    </div>
                    <div className="text-end">
                      <span className="text-lg sm:text-xl font-black text-blue-400">
                        {PLANS.yearly.priceTry.toLocaleString('en-US')} ₺
                      </span>
                      <span className="text-[10px] text-slate-400 block font-normal">
                        {isAr ? '/ سنوياً' : '/ Yıllık'}
                      </span>
                    </div>
                  </div>

                  <ul className="text-xs text-slate-300 space-y-1.5 mt-3 pt-3 border-t border-slate-700/60">
                    {(isAr ? PLANS.yearly.featuresAr : PLANS.yearly.featuresTr).map((feat, i) => (
                      <li key={i} className="flex items-center gap-2">
                        <i className="fas fa-check-circle text-emerald-400 text-[11px] shrink-0"></i>
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Monthly Plan */}
                <div 
                  onClick={() => setSelectedPlan('monthly')}
                  className={`p-4 rounded-2xl border-2 transition-all cursor-pointer select-none ${
                    selectedPlan === 'monthly' 
                      ? 'bg-slate-900/30 border-blue-500 shadow-lg shadow-blue-500/10' 
                      : 'bg-slate-800/60 border-slate-700/80 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2.5">
                      <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${selectedPlan === 'monthly' ? 'border-blue-500 bg-blue-500 text-white' : 'border-slate-500'}`}>
                        {selectedPlan === 'monthly' && <i className="fas fa-check text-[10px]"></i>}
                      </div>
                      <span className="font-extrabold text-sm sm:text-base text-white">
                        {isAr ? PLANS.monthly.nameAr : PLANS.monthly.nameTr}
                      </span>
                    </div>
                    <div className="text-end">
                      <span className="text-lg sm:text-xl font-black text-slate-200">
                        {PLANS.monthly.priceTry.toLocaleString('en-US')} ₺
                      </span>
                      <span className="text-[10px] text-slate-400 block font-normal">
                        {isAr ? '/ شهرياً' : '/ Aylık'}
                      </span>
                    </div>
                  </div>

                  <ul className="text-xs text-slate-300 space-y-1.5 mt-3 pt-3 border-t border-slate-700/60">
                    {(isAr ? PLANS.monthly.featuresAr : PLANS.monthly.featuresTr).map((feat, i) => (
                      <li key={i} className="flex items-center gap-2">
                        <i className="fas fa-check-circle text-slate-400 text-[11px] shrink-0"></i>
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

              </div>
            </div>

            {/* Right: Request Submission Form (5 cols) */}
            <div className="lg:col-span-5">
              <Card className="bg-slate-800/90 border border-slate-700 rounded-3xl p-5 text-white shadow-2xl">
                <div className="flex items-center justify-between border-b border-slate-700/70 pb-3 mb-4">
                  <h3 className="font-black text-sm text-white flex items-center gap-2">
                    <i className="fas fa-paper-plane text-blue-400"></i>
                    <span>{isAr ? 'تقديم طلب التجديد' : 'Yenileme Başvurusu'}</span>
                  </h3>
                </div>

                <form onSubmit={handleSubmitRequest} className="space-y-4">
                  <div>
                    <label className="text-xs text-slate-300 font-bold block mb-1.5">
                      {isAr ? 'معرّف المطعم أو اسم الموقع الفرعي' : 'Restoran Kimliği / Alt Site Adı'}
                    </label>
                    <input 
                      type="text"
                      required
                      placeholder={isAr ? "مثال: my-restaurant" : "Örnek: my-restaurant"}
                      value={restaurantId}
                      onChange={(e) => setRestaurantId(e.target.value)}
                      className="w-full h-11 bg-slate-900/90 border border-slate-700 rounded-xl px-3.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition"
                    />
                  </div>

                  <div>
                    <label className="text-xs text-slate-300 font-bold block mb-1.5">
                      {isAr ? 'البريد الإلكتروني للتواصل وتأكيد التفعيل' : 'E-posta Adresi'}
                    </label>
                    <input 
                      type="email"
                      required
                      placeholder="email@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full h-11 bg-slate-900/90 border border-slate-700 rounded-xl px-3.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition"
                    />
                  </div>

                  {/* Summary & Price */}
                  <div className="bg-slate-950/70 p-3.5 rounded-xl border border-slate-800 space-y-1 mt-4">
                    <div className="flex justify-between text-xs text-slate-400">
                      <span>{isAr ? 'الباقة المختارة:' : 'Seçilen Plan:'}</span>
                      <span className="font-bold text-white">{isAr ? currentPlan.nameAr : currentPlan.nameTr}</span>
                    </div>
                    <div className="flex justify-between items-baseline pt-2 border-t border-slate-800">
                      <span className="text-xs font-bold text-slate-300">{isAr ? 'قيمة الاشتراك المتوقعة:' : 'Yenileme Ücreti:'}</span>
                      <span className="text-xl font-extrabold text-emerald-400 font-mono">
                        {displayPrice()}
                      </span>
                    </div>
                  </div>

                  {/* Submit Button */}
                  <Button
                    type="submit"
                    size="lg"
                    disabled={isProcessing}
                    className="w-full mt-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 border-blue-600 text-white shadow-sm"
                  >
                    {isProcessing ? (
                      <>
                        <i className="fas fa-spinner fa-spin text-xs"></i>
                        <span>{isAr ? 'جاري إرسال الطلب...' : 'Talep Gönderiliyor...'}</span>
                      </>
                    ) : (
                      <>
                        <i className="fas fa-paper-plane text-xs"></i>
                        <span>{isAr ? 'إرسال طلب التجديد' : 'Yenileme Talebini Gönder'}</span>
                      </>
                    )}
                  </Button>
                </form>
              </Card>
            </div>

          </div>
        )}

      </div>
    </div>
  );
};
export default SubscriptionRenewPage;
