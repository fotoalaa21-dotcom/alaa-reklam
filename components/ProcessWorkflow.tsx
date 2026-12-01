import React from 'react';
import { Lang, SiteConfig } from '../types';
import { CONTACT_INFO } from '../constants';
import { DEFAULT_SITE_CONFIG } from '../firebaseService';
import { getPageUrl, isModifiedClick } from '../utils/urlRoutes';

export const ProcessWorkflow: React.FC<{
  lang: Lang;
  siteConfig?: SiteConfig;
  setPage?: (page: string) => void;
}> = React.memo(({ lang, siteConfig, setPage }) => {
  const isAr = lang === 'ar';
  const cj = siteConfig?.customerJourney || DEFAULT_SITE_CONFIG.customerJourney;
  const contactPhone = siteConfig?.contactInfo?.phone || CONTACT_INFO.phone;

  const sectionHeading = isAr
    ? (cj?.headingAr || 'كيف نعمل؟ من الفكرة إلى باب بيتك')
    : (cj?.headingTr || 'Nasıl Çalışıyoruz? Fikirden Kapınıza');

  const steps = [
    {
      num: '1',
      titleAr: '1. تخصيص وطلب',
      titleTr: '1. Özelleştir ve Sipariş Ver',
      descAr: 'اختر المنتج والمقاس والكمية المطلوبة، وارفع تصميمك الجاهز أو اطلب خدمة التصميم الاحترافي بسهولة.',
      descTr: 'Ürünü, ölçüyü ve adedi seçin; hazır tasarımınızı yükleyin veya profesyonel tasarım desteği talep edin.',
      icon: 'fa-sliders',
      iconBoxClass: 'bg-orange-50 text-orange-600 border-orange-200/80 group-hover:bg-orange-600 group-hover:text-white',
    },
    {
      num: '2',
      titleAr: '2. مراجعة وتجهيز الملفات',
      titleTr: '2. Dosya Kontrolü ve Hazırlık',
      descAr: 'فحص وتدقيق دقة الألوان بنظام CMYK وتأكيد أمان المقاسات وهوامش القص بواسطة فريقنا الفني المتخصص.',
      descTr: 'Uzman grafik ekibimiz tarafından CMYK renk profili, çözünürlük ve kesim payı kontrolleri titizlikle yapılır.',
      icon: 'fa-file-circle-check',
      iconBoxClass: 'bg-amber-50 text-amber-600 border-amber-200/80 group-hover:bg-amber-500 group-hover:text-white',
    },
    {
      num: '3',
      titleAr: '3. إنتاج وطباعة فائقة',
      titleTr: '3. Yüksek Kaliteli Baskı ve Üretim',
      descAr: 'تنفيذ وطباعة طلبك بأحدث ماكينات الطباعة الرقمية والليزر وخامات تركية معتمدة بأعلى معايير الإتقان.',
      descTr: 'Son teknoloji dijital baskı ve lazer makineleriyle birinci sınıf malzemeler kullanılarak kusursuz üretim.',
      icon: 'fa-print',
      iconBoxClass: 'bg-orange-100/70 text-orange-700 border-orange-200/90 group-hover:bg-orange-600 group-hover:text-white',
    },
    {
      num: '4',
      titleAr: '4. شحن وتسليم آمن',
      titleTr: '4. Güvenli Kargo ve Teslimat',
      descAr: 'تغليف متين مقاوم للصدمات وشحن سريع وموثوق من ورشتنا مباشرة إلى عنوانك في كافة الولايات والعالم.',
      descTr: 'Darbeye dayanıklı özel ambalajlama ile atölyemizden doğrudan adresinize hızlı ve güvenli sevkiyat.',
      icon: 'fa-truck-fast',
      iconBoxClass: 'bg-slate-100 text-slate-800 border-slate-200/90 group-hover:bg-slate-900 group-hover:text-amber-400',
    },
  ];

  return (
    <section className="py-12 sm:py-16 bg-gradient-to-b from-white to-slate-50/70 overflow-hidden border-t border-slate-200/70">
      <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center mb-8 sm:mb-10">
          <h2 className="text-xl sm:text-2xl md:text-3xl font-black text-slate-900 tracking-tight">
            {sectionHeading}
          </h2>
          <div className="w-16 h-1 bg-gradient-to-r from-orange-600 to-amber-500 mx-auto rounded-full mt-3"></div>
        </div>

        {/* 4 Steps Grid (Matching image_a7c5c59d.png in Alaa Reklam brand palette) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5 relative z-10">
          {steps.map((step) => (
            <div
              key={step.num}
              className="group bg-white px-5 py-6 sm:p-7 rounded-2xl border border-slate-200/90 hover:border-orange-400 shadow-2xs hover:shadow-xl hover:-translate-y-1 transition-all duration-300 flex flex-col items-center text-center"
            >
              {/* Centered Rounded Square Icon Badge */}
              <div
                className={`w-13 h-13 sm:w-14 sm:h-14 rounded-2xl border flex items-center justify-center mb-4 transition-all duration-300 shadow-2xs group-hover:scale-110 ${step.iconBoxClass}`}
              >
                <i className={`fas ${step.icon} text-lg sm:text-xl`}></i>
              </div>

              {/* Step Title */}
              <h3 className="text-sm sm:text-base font-black text-slate-900 group-hover:text-orange-600 transition-colors mb-2">
                {isAr ? step.titleAr : step.titleTr}
              </h3>

              {/* Step Description */}
              <p className="text-slate-500 text-xs sm:text-[13px] leading-relaxed font-bold">
                {isAr ? step.descAr : step.descTr}
              </p>
            </div>
          ))}
        </div>

        {/* 2 Sleek Bottom Action Banner Cards Side-by-Side (Matching image_a7c5c59d.png in site colors) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 mt-5 sm:mt-6">
          {/* Card 1: Ready-to-Print Design CTA */}
          <a
            href={getPageUrl('shop', lang)}
            onClick={(e) => {
              if (isModifiedClick(e)) return;
              if (setPage) {
                e.preventDefault();
                setPage('shop');
              }
            }}
            className="group relative rounded-2xl overflow-hidden bg-slate-900 hover:bg-slate-800 text-white px-6 py-5 sm:py-6 border border-slate-800 hover:border-orange-500/60 shadow-lg hover:shadow-xl transition-all duration-300 flex flex-col items-center justify-center text-center no-underline cursor-pointer"
          >
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(249,115,22,0.16),transparent_65%)]" />
            <h4 className="relative z-10 text-sm sm:text-base font-black text-white group-hover:text-amber-300 transition-colors mb-1">
              {isAr ? 'لديك تصميم جاهز للطباعة؟' : 'Baskıya Hazır Tasarımınız Var mı?'}
            </h4>
            <p className="relative z-10 text-xs sm:text-sm font-bold text-orange-400 flex items-center gap-1.5">
              <i className="fas fa-cloud-arrow-up text-xs"></i>
              <span>{isAr ? 'أرسل ملفاتك الآن ودع الباقي علينا!' : 'Dosyalarınızı hemen yükleyin, gerisini bize bırakın!'}</span>
            </p>
          </a>

          {/* Card 2: Consult an Expert Now CTA */}
          <a
            href={`tel:${contactPhone}`}
            className="group relative rounded-2xl overflow-hidden bg-slate-900 hover:bg-slate-800 text-white px-6 py-5 sm:py-6 border border-slate-800 hover:border-orange-500/60 shadow-lg hover:shadow-xl transition-all duration-300 flex flex-col items-center justify-center text-center no-underline cursor-pointer"
          >
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_bottom_left,rgba(245,158,11,0.16),transparent_65%)]" />
            <h4 className="relative z-10 text-sm sm:text-base font-black text-white group-hover:text-amber-300 transition-colors mb-1">
              {isAr ? 'الخبرة والإتقان معاً في كل خدمة نقدمها' : 'Sunduğumuz Her Hizmette Deneyim ve Ustalık Bir Arada'}
            </h4>
            <p className="relative z-10 text-xs sm:text-sm font-bold text-amber-400 flex items-center gap-2">
              <i className="fas fa-phone-volume text-orange-500 text-xs animate-pulse"></i>
              <span>{isAr ? 'استشر خبيراً الآن' : 'Hemen Uzmanımıza Danışın'}</span>
              <i className="fas fa-phone text-orange-500 text-xs"></i>
            </p>
          </a>
        </div>
      </div>
    </section>
  );
});

export default ProcessWorkflow;

