import React, { useState, useEffect } from 'react';
import { Lang, User, SiteConfig } from '../types';
import { CONTACT_INFO, CATEGORIES } from '../constants';
import SEOHelmet from './SEOHelmet';
import { authFetch } from '../utils/authFetch';

interface LandingPageProps {
  lang: Lang;
  setPage: (p: string) => void;
  currentUser?: User | null;
  siteConfig?: SiteConfig | null;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  lang,
  setPage,
  currentUser,
  siteConfig
}) => {
  const isAr = lang === 'ar';
  const isTr = lang === 'tr';

  // Lead Generation Form State
  const [leadName, setLeadName] = useState(currentUser?.name || '');
  const [leadPhone, setLeadPhone] = useState(currentUser?.phone || '');
  const [leadEmail, setLeadEmail] = useState(currentUser?.email || '');
  const [selectedService, setSelectedService] = useState('طباعة كروت وأوراق رسمية');
  const [leadNotes, setLeadNotes] = useState('');
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [fallbackWhatsappUrl, setFallbackWhatsappUrl] = useState<string | null>(null);

  // Real Offer End Date (calendar-anchored, never resets on page reload; hides cleanly once expired)
  const offerEndTimestamp = React.useMemo(() => {
    const configuredEnd = (siteConfig as any)?.promoBanner?.endsAt || (siteConfig as any)?.campaignEndsAt;
    if (configuredEnd) {
      const parsed = Date.parse(String(configuredEnd));
      if (!Number.isNaN(parsed)) return parsed;
    }
    const now = new Date();
    // Real end of current calendar month at 23:59:59 local time
    return new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59).getTime();
  }, [siteConfig]);

  const offerEndDateFormatted = React.useMemo(() => {
    try {
      return new Intl.DateTimeFormat(isAr ? 'ar-EG-u-nu-latn' : 'tr-TR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(new Date(offerEndTimestamp));
    } catch {
      return new Date(offerEndTimestamp).toISOString().split('T')[0];
    }
  }, [offerEndTimestamp, isAr]);

  const computeRemaining = React.useCallback(() => {
    const diff = offerEndTimestamp - Date.now();
    if (diff <= 0) {
      return { expired: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
    }
    const totalSeconds = Math.floor(diff / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return { expired: false, days, hours, minutes, seconds };
  }, [offerEndTimestamp]);

  const [timeLeft, setTimeLeft] = useState(() => computeRemaining());

  useEffect(() => {
    setTimeLeft(computeRemaining());
    const timer = setInterval(() => {
      setTimeLeft(computeRemaining());
    }, 1000);
    return () => clearInterval(timer);
  }, [computeRemaining]);

  // Handle Lead Form Submission
  const handleSubmitLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadName.trim() || !leadPhone.trim()) {
      setSubmitError(
        isAr
          ? 'يرجى كتابة الاسم ورقم الهاتف/الواتساب لإرسال العرض المخصص!'
          : 'Lütfen teklif alabilmek için Ad ve Telefon/WhatsApp bilginizi giriniz!'
      );
      return;
    }

    if (!privacyAccepted) {
      setSubmitError(
        isAr
          ? 'يرجى الموافقة على سياسة الخصوصية وحماية البيانات (KVKK) قبل إرسال الطلب.'
          : 'Lütfen formu göndermeden önce Gizlilik Politikası ve KVKK aydınlatma metnini onaylayınız.'
      );
      return;
    }

    setIsSubmitting(true);
    setSubmitError('');
    setFallbackWhatsappUrl(null);

    const waMsg = encodeURIComponent(
      `Hello Alaa Reklam! I requested a quote via Campaign Landing Page:\n- Name: ${leadName}\n- Phone: ${leadPhone}\n- Service: ${selectedService}\n- Notes: ${leadNotes || 'N/A'}`
    );
    const directWaLink = `https://wa.me/${CONTACT_INFO.whatsapp}?text=${waMsg}`;

    try {
      const res = await authFetch('/api/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'landing_lead',
          lang,
          leadData: {
            name: leadName,
            phone: leadPhone,
            email: leadEmail,
            service: selectedService,
            notes: leadNotes,
            privacyConsent: true,
            submittedAt: new Date().toISOString()
          }
        })
      });

      if (res.ok) {
        setSubmitSuccess(true);
      } else {
        setFallbackWhatsappUrl(directWaLink);
        setSubmitSuccess(true);
      }
    } catch {
      setFallbackWhatsappUrl(directWaLink);
      setSubmitSuccess(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans text-start selection:bg-orange-500 selection:text-white">
      {/* 🚀 SEO & OpenGraph Meta */}
      <SEOHelmet
        lang={lang}
        title={
          isAr
            ? 'عرض خاص: حلول الطباعة والدعاية والإعلان للشركات | Alaa Reklam'
            : 'Özel Kampanya: Kurumsal Baskı ve Reklam Çözümleri | Alaa Reklam'
        }
        description={
          isAr
            ? 'احصل على خصم 25% فورياً على مطبوعات الشركات والأرمات واللوحات الإعلانية. جودة فائقة، تصاميم مبتكرة، وشحن مجاني لجميع الولايات التركية.'
            : 'Kurumsal baskı, tabela ve matbaa siparişlerinizde %25 özel indirim fırsatı. Türkiye geneli hızlı kargo ve profesyonel tasarım.'
        }
      />

      {/* Real Calendar-Anchored Offer Bar (automatically hides once real end date passes) */}
      {!timeLeft.expired && (
        <div className="bg-gradient-to-r from-orange-600 via-amber-500 to-orange-600 text-slate-950 font-black text-xs md:text-sm py-2.5 px-4 text-center shadow-lg sticky top-0 z-[100] flex flex-wrap items-center justify-center gap-3">
          <span className="flex items-center gap-1.5">
            <i className="fas fa-tag text-sm"></i>
            <span>
              {isAr
                ? `عرض الشهر للشركات: خصم 25% للطلبات الجديدة — ساري حتى ${offerEndDateFormatted}`
                : `Ayın Kurumsal Kampanyası: Yeni Siparişlerde %25 İndirim — Bitiş: ${offerEndDateFormatted}`}
            </span>
          </span>

          <div
            className="hidden sm:flex items-center gap-1 bg-slate-950/90 text-amber-300 px-2.5 py-1 rounded-full text-xs font-mono font-bold shadow-inner"
            aria-label={isAr ? 'الوقت المتبقي الفعلي لنهاية العرض' : 'Kampanyanın bitimine kalan gerçek süre'}
          >
            {timeLeft.days > 0 && <span>{timeLeft.days}{isAr ? 'ي' : 'g'}</span>}
            <span>{String(timeLeft.hours).padStart(2, '0')}h</span>:
            <span>{String(timeLeft.minutes).padStart(2, '0')}m</span>:
            <span>{String(timeLeft.seconds).padStart(2, '0')}s</span>
          </div>
        </div>
      )}

      {/* 🌟 HERO SECTION - HIGH CONVERTING */}
      <section className="relative pt-12 pb-20 px-4 md:px-8 max-w-7xl mx-auto overflow-hidden">
        {/* Background glow effects */}
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-orange-500/10 rounded-full blur-3xl pointer-events-none"></div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center relative z-10">
          
          {/* Left Column: Value Proposition & High Impact Copy */}
          <div className="lg:col-span-7 space-y-6">
            
            <div className="inline-flex items-center gap-2 bg-orange-500/15 border border-orange-500/30 text-orange-400 px-3.5 py-1.5 rounded-full text-xs font-black uppercase tracking-wide">
              <i className="fas fa-award text-amber-400"></i>
              <span>
                {isAr ? 'الخيار الأول للشركات والمؤسسات في تركيا' : "Türkiye'nin Lider Kurumsal Matbaa ve Reklam Çözümü"}
              </span>
            </div>

            <h1 className="text-3xl sm:text-4xl md:text-5xl font-black text-white leading-snug tracking-tight">
              {isAr ? (
                <>
                  ارتقِ بهوية شركتك مع <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-400 via-amber-300 to-orange-500">أرقى حلول الطباعة والدعاية</span> واللوحات
                </>
              ) : (
                <>
                  Kurumsal Markanızı <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-400 via-amber-300 to-orange-500">En Yüksek Kalite Baskı ve Tabela</span> İle Büyütün
                </>
              )}
            </h1>

            <p className="text-slate-300 text-sm md:text-base leading-relaxed font-medium">
              {isAr
                ? 'نقدم لك تجربة طباعة فاخرة متكاملة: من استشارات التصميم والإنتاج الفوري بأحدث التقنيات إلى التوصيل السريع لجميع الولايات التركية بأعلى معايير الدقة والاحترافية.'
                : 'Tasarım aşamasından nihai üretime kadar yüksek kaliteli dijital baskı, kutu harf tabela, kartvizit ve promosyon çözümlerini en uygun fiyat garantisiyle sunuyoruz.'}
            </p>

            {/* Key Benefits Grid */}
            <div className="grid grid-cols-2 gap-4 pt-2">
              <div className="flex items-center gap-3 bg-slate-900/80 border border-slate-800 p-3 rounded-2xl">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                  <i className="fas fa-truck-fast"></i>
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">
                    {isAr ? 'شحن سريع ومجاني' : 'Hızlı ve Ücretsiz Kargo'}
                  </h4>
                  <p className="text-[10px] text-slate-400">
                    {isAr ? 'لكافة الولايات التركية' : "81 İle Güvenli Teslimat"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 bg-slate-900/80 border border-slate-800 p-3 rounded-2xl">
                <div className="w-9 h-9 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                  <i className="fas fa-wand-magic-sparkles"></i>
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">
                    {isAr ? 'تصميم مخصص مجاناً' : 'Ücretsiz Özel Tasarım'}
                  </h4>
                  <p className="text-[10px] text-slate-400">
                    {isAr ? 'مع كل طلب للشركات' : 'Uzman Ekip Desteği'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 bg-slate-900/80 border border-slate-800 p-3 rounded-2xl">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                  <i className="fas fa-shield-halved"></i>
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">
                    {isAr ? 'ضمان جودة الألوان' : 'Baskı Kalite Garantisi'}
                  </h4>
                  <p className="text-[10px] text-slate-400">
                    {isAr ? 'طباعة دقيقة 100%' : 'HD Renk Hassasiyeti'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 bg-slate-900/80 border border-slate-800 p-3 rounded-2xl">
                <div className="w-9 h-9 rounded-xl bg-purple-500/20 text-purple-400 flex items-center justify-center shrink-0">
                  <i className="fas fa-headset"></i>
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">
                    {isAr ? 'دعم فني مباشر' : '7/24 Müşteri Desteği'}
                  </h4>
                  <p className="text-[10px] text-slate-400">
                    {isAr ? 'عبر الواتساب والمكالمات' : 'WhatsApp ve Telefon'}
                  </p>
                </div>
              </div>
            </div>

            {/* Social Proof & Rating Counter */}
            <div className="pt-4 flex flex-wrap items-center gap-4 text-xs font-bold text-slate-300">
              <div className="flex items-center gap-1 text-amber-400 text-sm">
                <i className="fas fa-star"></i>
                <i className="fas fa-star"></i>
                <i className="fas fa-star"></i>
                <i className="fas fa-star"></i>
                <i className="fas fa-star"></i>
                <span className="text-white ms-1 font-black">4.9/5</span>
              </div>
              <span className="text-slate-600">|</span>
              <p className="text-slate-300">
                {isAr ? 'أكثر من +3,500 شركة تثق بشركة علاء ريكلام' : '3.500+ Mutlu Kurumsal Müşteri'}
              </p>
            </div>

          </div>

          {/* Right Column: Lead Generation Form (Instant Quote Capture) */}
          <div className="lg:col-span-5">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 md:p-8 shadow-2xl space-y-5 relative">
              <div className="absolute -top-3 right-6 bg-gradient-to-r from-orange-500 to-amber-500 text-slate-950 text-[10px] font-black uppercase px-3 py-1 rounded-full shadow-md">
                {isAr ? '⚡ طلب عرض سعر سريع خلال 10 دقائق' : '⚡ 10 Dakikada Hızlı Fiyat Teklifi Alın'}
              </div>

              <div className="text-start space-y-1 pt-2">
                <h3 className="text-xl font-black text-white">
                  {isAr ? 'احصل على عرض سعر مخصص الآن' : 'Anında Özel Fiyat Teklifi Alın'}
                </h3>
                <p className="text-xs text-slate-400">
                  {isAr 
                    ? 'أدخل تفاصيل طلبك وسيتواصل معك مهندس المطبوعات فوراً بخطة الأسعار والتخفيض' 
                    : 'İhtiyacınızı belirtin, uzman temsilcimiz size en uygun fiyat teklifini iletsin.'}
                </p>
              </div>

              {submitSuccess ? (
                <div className="p-6 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl text-center space-y-3">
                  <div className="w-12 h-12 bg-emerald-500/20 text-emerald-400 rounded-full flex items-center justify-center mx-auto text-2xl">
                    <i className="fas fa-check-circle"></i>
                  </div>
                  <h4 className="text-base font-black text-emerald-400">
                    {isAr ? 'تم استلام طلبك بنجاح! 🎉' : 'Talebiniz Başarıyla Alındı! 🎉'}
                  </h4>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {isAr 
                      ? 'قام مستشار المطبوعات بتلقي بياناتك وسيتواصل معك عبر الواتساب/الهاتف خلال دقائق معدودة.' 
                      : 'Uzman müşteri temsilcimiz talebinizi inceleyip en kısa sürede sizinle iletişime geçecektir.'}
                  </p>
                  {fallbackWhatsappUrl && (
                    <a
                      href={fallbackWhatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-4 py-2.5 rounded-xl transition"
                    >
                      <i className="fab fa-whatsapp"></i>
                      <span>{isAr ? 'إرسال الطلب عبر واتساب مباشرة' : 'Talebi WhatsApp ile Gönder'}</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setSubmitSuccess(false)}
                    className="text-xs text-orange-400 hover:underline font-extrabold cursor-pointer pt-2 block mx-auto"
                  >
                    {isAr ? 'إرسال طلب آخر' : 'Yeni bir talep gönder'}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmitLead} className="space-y-4">
                  
                  {/* Name Input */}
                  <div>
                    <label className="block text-xs font-extrabold text-slate-300 mb-1.5">
                      {isAr ? 'الاسم الكامل أو اسم الشركة *' : 'Ad Soyad / Firma Adı *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={leadName}
                      onChange={(e) => setLeadName(e.target.value)}
                      placeholder={isAr ? 'مثال: شركة النور للحلول البرمجية' : 'Örn: Ahmet Yılmaz'}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-orange-500 transition"
                    />
                  </div>

                  {/* Phone Input */}
                  <div>
                    <label className="block text-xs font-extrabold text-slate-300 mb-1.5">
                      {isAr ? 'رقم الهاتف أو الواتساب *' : 'Telefon / WhatsApp Numarası *'}
                    </label>
                    <input
                      type="tel"
                      required
                      value={leadPhone}
                      onChange={(e) => setLeadPhone(e.target.value)}
                      placeholder={isAr ? 'مثال: 05551234567' : 'Örn: 05551234567'}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-orange-500 transition"
                    />
                  </div>

                  {/* Service Selection */}
                  <div>
                    <label className="block text-xs font-extrabold text-slate-300 mb-1.5">
                      {isAr ? 'الخدمة أو المطبوعات المطلوبة' : 'İhtiyaç Duyulan Hizmet'}
                    </label>
                    <select
                      value={selectedService}
                      onChange={(e) => setSelectedService(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-xs text-white focus:outline-none focus:border-orange-500 transition cursor-pointer"
                    >
                      <option value="طباعة كروت وأوراق رسمية">{isAr ? 'كروت فيزيت وأوراق رسمية (Kartvizit & Kurumsal Evrak)' : 'Kartvizit ve Kurumsal Evraklar'}</option>
                      <option value="لوحات وأرمات إعلانية مضاءة">{isAr ? 'لوحات وأرمات إعلانية Lightbox (Tabela & Işıklı Tabela)' : 'Tabela ve Işıklı Reklamlar'}</option>
                      <option value="طباعة الفينيل والستيكر والبوستر">{isAr ? 'طباعة فينيل وبوستر وستيكر (Folyo & Dijital Baskı)' : 'Folyo ve Dijital Baskı'}</option>
                      <option value="بروشورات وكتالوجات">{isAr ? 'بروشورات وكتالوجات منتجات (Broşür & Katalog)' : 'Broşür ve Katalog Baskısı'}</option>
                      <option value="هدايا ومطبوعات ترويجية">{isAr ? 'هدايا ومطبوعات ترويجية (Promosyon Ürünleri)' : 'Promosyon ve Hediyelikler'}</option>
                      <option value="خدمات طباعة أخرى">{isAr ? 'خدمات طباعة مخصصة أخرى' : 'Diğer Özel Baskı İşleri'}</option>
                    </select>
                  </div>

                  {/* Notes & Specs */}
                  <div>
                    <label className="block text-xs font-extrabold text-slate-300 mb-1.5">
                      {isAr ? 'ملاحظات وتفاصيل إضافية (الكميات/المقاسات)' : 'Sipariş Detayları (Adet / Ölçü)'}
                    </label>
                    <textarea
                      rows={2}
                      value={leadNotes}
                      onChange={(e) => setLeadNotes(e.target.value)}
                      placeholder={isAr ? 'اكتب القياسات أو الكمية المطلوبة مثل: 1000 كروت فيزيت...' : 'Detayları ve istediğiniz miktarı yazabilirsiniz...'}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-orange-500 transition resize-none"
                    ></textarea>
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={privacyAccepted}
                      onChange={(e) => setPrivacyAccepted(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-slate-600 accent-orange-500 shrink-0 cursor-pointer"
                    />
                    <span className="leading-relaxed">
                      {isAr ? (
                        <>
                          أوافق على معالجة بياناتي للتواصل وتقديم عرض السعر وفق{' '}
                          <button type="button" onClick={() => setPage('legal-privacy')} className="text-orange-400 underline hover:text-orange-300 cursor-pointer">
                            سياسة الخصوصية
                          </button>{' '}
                          و{' '}
                          <button type="button" onClick={() => setPage('legal-kvkk')} className="text-orange-400 underline hover:text-orange-300 cursor-pointer">
                            حماية البيانات (KVKK)
                          </button>.
                        </>
                      ) : (
                        <>
                          Fiyat teklifi ve iletişim amacıyla verilerimin{' '}
                          <button type="button" onClick={() => setPage('legal-privacy')} className="text-orange-400 underline hover:text-orange-300 cursor-pointer">
                            Gizlilik Politikası
                          </button>{' '}
                          ve{' '}
                          <button type="button" onClick={() => setPage('legal-kvkk')} className="text-orange-400 underline hover:text-orange-300 cursor-pointer">
                            KVKK Aydınlatma Metni
                          </button>{' '}
                          kapsamında işlenmesini kabul ediyorum.
                        </>
                      )}
                    </span>
                  </label>

                  {submitError && (
                    <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400 text-xs font-bold">
                      {submitError}
                    </div>
                  )}

                  {/* High Converting CTA Button */}
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full bg-gradient-to-r from-orange-500 via-amber-500 to-orange-600 hover:from-orange-600 hover:to-amber-600 active:scale-98 text-slate-950 font-black text-sm py-3.5 px-6 rounded-xl shadow-xl shadow-orange-500/20 transition cursor-pointer flex items-center justify-center gap-2"
                  >
                    {isSubmitting ? (
                      <>
                        <div className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin"></div>
                        <span>{isAr ? 'جاري إرسال الطلب...' : 'Gönderiliyor...'}</span>
                      </>
                    ) : (
                      <>
                        <span>{isAr ? 'احصل على الخصم وعرض السعر الآن 🚀' : 'İndirimli Fiyat Teklifini Al 🚀'}</span>
                      </>
                    )}
                  </button>

                  <p className="text-[10px] text-slate-500 text-center">
                    {isAr ? '🔒 بياناتك محمية 100% وفق سياسة الخصوصية التركية (KVKK).' : '🔒 Verileriniz KVKK kapsamında %100 güvendedir.'}
                  </p>

                </form>
              )}

            </div>
          </div>

        </div>
      </section>

      {/* 💼 SERVICES & PRODUCT CATEGORIES GRID */}
      <section className="py-16 px-4 md:px-8 max-w-7xl mx-auto border-t border-slate-800">
        <div className="text-center space-y-3 mb-12">
          <h2 className="text-2xl md:text-3xl font-black text-white">
            {isAr ? 'أبرز خدمات المطبوعات والدعاية المتاحة' : 'Öne Çıkan Baskı ve Reklam Hizmetlerimiz'}
          </h2>
          <p className="text-slate-400 text-xs md:text-sm max-w-2xl mx-auto">
            {isAr 
              ? 'اختر من بين تشكيلة واسعة من حلول المطبوعات التجارية والأرمات المصممة بأعلى جودة لمؤسستك' 
              : 'Kurumsal ihtiyaçlarınıza özel en çok tercih edilen baskı ürünlerimizi keşfedin'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {CATEGORIES.slice(0, 8).map(cat => (
            <div 
              key={cat.id} 
              onClick={() => setPage('shop')}
              className="bg-slate-900 border border-slate-800 rounded-3xl p-5 hover:border-orange-500/50 transition-all cursor-pointer group space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="w-12 h-12 bg-orange-500/10 border border-orange-500/20 text-orange-400 rounded-2xl flex items-center justify-center text-xl group-hover:bg-orange-500 group-hover:text-slate-950 transition-all">
                  <i className={cat.icon || 'fas fa-print'}></i>
                </div>
                <h3 className="text-base font-black text-white group-hover:text-orange-400 transition">
                  {isAr ? cat.nameAr : cat.nameTr}
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {isAr 
                    ? `تصفح أرقى منتجات وتصاميم قسم ${cat.nameAr} بأفضل الأسعار وأعلى جودة.` 
                    : `${cat.nameTr} kategorisindeki en kaliteli ürünler ve uygun fiyatlı baskı çözümleri.`}
                </p>
              </div>

              <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs font-bold text-orange-400">
                <span>{isAr ? 'استعراض المنتجات' : 'Ürünleri İncele'}</span>
                <i className="fas fa-arrow-left group-hover:-translate-x-1 transition-transform dir-rtl:inline-block hidden"></i>
                <i className="fas fa-arrow-right group-hover:translate-x-1 transition-transform dir-ltr:inline-block hidden"></i>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 🚀 CALL TO ACTION / WHATSAPP SUPPORT DIRECT BUTTON */}
      <section className="py-12 bg-gradient-to-r from-orange-600 via-amber-600 to-orange-700 text-slate-950 px-4 md:px-8 text-center">
        <div className="max-w-4xl mx-auto space-y-6">
          <h2 className="text-2xl md:text-4xl font-black text-slate-950">
            {isAr ? 'هل لديك تصميم جاهز أو استفسار خاص؟' : 'Özel Bir Projeniz veya Hazır Tasarımınız Var mı?'}
          </h2>
          <p className="text-slate-900 text-xs md:text-sm font-bold max-w-xl mx-auto">
            {isAr 
              ? 'تحدث فوراً مع مهندس المطبوعات عبر المنصة للحصول على استشارة فنية مجانية وحساب التكلفة المباشرة.' 
              : 'Sistemimiz üzerinden temsilcimizle direkt görüşüp anında fiyat teklifi ve teknik destek alabilirsiniz.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
            <button
              onClick={() => setPage('contact')}
              className="bg-emerald-950 hover:bg-emerald-900 text-emerald-400 font-black text-sm px-6 py-3.5 rounded-2xl shadow-xl transition flex items-center gap-2 cursor-pointer"
            >
              <i className="fas fa-headset text-lg"></i>
              <span>{isAr ? 'الدعم الفني وعرض السعر المباشر' : 'Canlı Destek & Fiyat Al'}</span>
            </button>
            <button
              type="button"
              onClick={() => setPage('shop')}
              className="bg-slate-950 hover:bg-slate-900 text-white font-black text-sm px-6 py-3.5 rounded-2xl shadow-xl transition cursor-pointer"
            >
              {isAr ? 'تصفح المتجر الكامل 🛒' : 'Tüm Mağazayı Gez 🛒'}
            </button>
          </div>
        </div>
      </section>

    </div>
  );
};

export default LandingPage;
