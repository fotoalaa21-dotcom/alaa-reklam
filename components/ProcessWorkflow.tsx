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
  const isEn = lang === 'en';
  const cj = siteConfig?.customerJourney || DEFAULT_SITE_CONFIG.customerJourney;
  const journey = siteConfig?.journey;
  const contactPhone = siteConfig?.contactInfo?.phone || CONTACT_INFO.phone;

  const isLegacyThreeStepPlaceholder =
    Array.isArray(journey?.steps) &&
    journey.steps.length === 3 &&
    ['اختيار المنتج والمواصفات', '1. تصميم احترافي ومبتكر'].includes((journey.steps[0]?.titleAr || '').trim());

  const sectionHeading = isAr
    ? (!isLegacyThreeStepPlaceholder ? (journey?.titleAr || journey?.subtitleAr || cj?.headingAr || 'كيف نعمل؟ من الفكرة إلى التسليم') : 'كيف نعمل؟ من الفكرة إلى التسليم')
    : isEn
    ? 'How We Work: From Artwork to Delivery'
    : (!isLegacyThreeStepPlaceholder ? (journey?.titleTr || journey?.subtitleTr || cj?.headingTr || 'Nasıl Çalışıyoruz? Fikirden Kapınıza') : 'Nasıl Çalışıyoruz? Fikirden Kapınıza');

  const defaultSteps = [
    {
      num: '01',
      titleAr: 'تخصيص وطلب',
      titleTr: 'Özelleştir ve Sipariş Ver',
      titleEn: 'Configure & Order',
      descAr: 'اختر المنتج والمقاس والكمية المطلوبة، وارفع تصميمك الجاهز أو اطلب خدمة التصميم الاحترافي بسهولة.',
      descTr: 'Ürünü, ölçüyü ve adedi seçin; hazır tasarımınızı yükleyin veya profesyonel tasarım desteği talep edin.',
      descEn: 'Select your product, dimensions, and quantity. Upload print-ready artwork or request custom design.',
    },
    {
      num: '02',
      titleAr: 'مراجعة وتجهيز الملفات',
      titleTr: 'Dosya Kontrolü ve Hazırlık',
      titleEn: 'Pre-Press Verification',
      descAr: 'فحص وتدقيق دقة الألوان بنظام CMYK وتأكيد أمان المقاسات وهوامش القص بواسطة فريقنا الفني المتخصص.',
      descTr: 'Uzman grafik ekibimiz tarafından CMYK renk profili, çözünürlük ve kesim payı kontrolleri titizlikle yapılır.',
      descEn: 'Our pre-press technicians inspect CMYK color profiles, resolution, and bleed margins before printing.',
    },
    {
      num: '03',
      titleAr: 'إنتاج وطباعة فائقة',
      titleTr: 'Yüksek Kaliteli Baskı ve Üretim',
      titleEn: 'Precision Production',
      descAr: 'تنفيذ وطباعة طلبك بأحدث ماكينات الطباعة الرقمية والليزر وخامات تركية معتمدة بأعلى معايير الإتقان.',
      descTr: 'Son teknoloji dijital baskı ve lazer makineleriyle birinci sınıf malzemeler kullanılarak kusursuz üretim.',
      descEn: 'Produced on industrial digital, offset, and laser machinery with certified commercial materials.',
    },
    {
      num: '04',
      titleAr: 'شحن وتسليم آمن',
      titleTr: 'Güvenli Kargo ve Teslimat',
      titleEn: 'Protected Delivery',
      descAr: 'تغليف متين مقاوم للصدمات وشحن سريع وموثوق من ورشتنا مباشرة إلى عنوانك في كافة الولايات.',
      descTr: 'Darbeye dayanıklı özel ambalajlama ile atölyemizden doğrudan adresinize hızlı ve güvenli sevkiyat.',
      descEn: 'Impact-protected packaging dispatched directly from our facility to your address nationwide.',
    },
  ];

  const cmsSteps = !isLegacyThreeStepPlaceholder && Array.isArray(journey?.steps) && journey.steps.length > 0 ? journey.steps : null;
  const steps = cmsSteps
    ? cmsSteps.map((s, idx) => ({
        num: String(idx + 1).padStart(2, '0'),
        titleAr: (s.titleAr || '').replace(/^\d+\.\s*/, '').trim(),
        titleTr: (s.titleTr || s.titleAr || '').replace(/^\d+\.\s*/, '').trim(),
        titleEn: defaultSteps[idx]?.titleEn || (s.titleTr || s.titleAr || '').replace(/^\d+\.\s*/, '').trim(),
        descAr: s.descAr || '',
        descTr: s.descTr || s.descAr || '',
        descEn: defaultSteps[idx]?.descEn || s.descTr || s.descAr || '',
      }))
    : defaultSteps;

  return (
    <section className="py-14 md:py-20 bg-white border-t border-zinc-200/80">
      <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-10">
        {/* Clean Editorial Header */}
        <div className="max-w-2xl mx-auto mb-10 md:mb-12 text-center space-y-1.5">
          <p className="text-xs font-semibold text-orange-600">
            {isAr ? 'خطوات التنفيذ' : isEn ? 'Production Process' : 'Üretim Süreci'}
          </p>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-zinc-950 tracking-tight">
            {sectionHeading}
          </h2>
        </div>

        {/* Editorial Numbered Steps (synced with CMS Section 06) */}
        <div className={`grid grid-cols-1 sm:grid-cols-2 ${steps.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} gap-5`}>
          {steps.map((step) => (
            <div
              key={step.num}
              className="group bg-[#fafafa] hover:bg-white p-6 rounded-2xl border border-zinc-200/90 hover:border-zinc-300 transition-all duration-200 flex flex-col justify-between text-start"
            >
              <div>
                <div className="font-mono tabular-nums text-xs font-bold text-orange-600 mb-4">
                  {step.num}
                </div>
                <h3 className="text-base font-bold text-zinc-950 mb-2">
                  {isAr ? step.titleAr : isEn ? step.titleEn : step.titleTr}
                </h3>
                <p className="text-zinc-600 text-sm leading-relaxed">
                  {isAr ? step.descAr : isEn ? step.descEn : step.descTr}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* 2 Crisp Action Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mt-6">
          <a
            href={getPageUrl('shop', lang)}
            onClick={(e) => {
              if (isModifiedClick(e)) return;
              if (setPage) {
                e.preventDefault();
                setPage('shop');
              }
            }}
            className="group rounded-2xl bg-zinc-950 hover:bg-zinc-900 text-white px-6 py-6 border border-zinc-800 transition-colors duration-150 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-start no-underline cursor-pointer"
          >
            <div className="space-y-1">
              <h4 className="text-base font-bold text-white">
                {isAr ? 'لديك تصميم جاهز للطباعة؟' : isEn ? 'Have print-ready artwork?' : 'Baskıya Hazır Tasarımınız Var mı?'}
              </h4>
              <p className="text-xs sm:text-sm text-zinc-400">
                {isAr ? 'اختر المنتج وارفع ملفاتك مباشرة وسنتولى الفحص والتنفيذ.' : isEn ? 'Upload your files on any product page and we handle pre-press.' : 'Dosyalarınızı hemen yükleyin, gerisini bize bırakın.'}
              </p>
            </div>
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-600 group-hover:bg-orange-500 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors">
              <span>{isAr ? 'ابدأ الطلب' : isEn ? 'Start Order' : 'Siparişe Başla'}</span>
              <i className={`fas ${isAr ? 'fa-arrow-left' : 'fa-arrow-right'} text-[11px]`}></i>
            </span>
          </a>

          <a
            href={`tel:${contactPhone}`}
            className="group rounded-2xl bg-[#fafafa] hover:bg-zinc-100 text-zinc-900 px-6 py-6 border border-zinc-200 transition-colors duration-150 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-start no-underline cursor-pointer"
          >
            <div className="space-y-1">
              <h4 className="text-base font-bold text-zinc-950">
                {isAr ? 'تحتاج استشارة حول الخامات أو المقاسات؟' : isEn ? 'Need guidance on materials or sizing?' : 'Malzeme veya Ölçü Desteği mi Lazım?'}
              </h4>
              <p className="text-xs sm:text-sm text-zinc-600">
                {isAr ? 'تواصل مباشرة مع فريق المطبعة للحصول على توصية فنية دقيقة.' : isEn ? 'Speak directly with our production team for technical advice.' : 'Teknik ekibimizle doğrudan görüşüp en doğru çözümü seçin.'}
              </p>
            </div>
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-zinc-300 group-hover:border-zinc-900 text-zinc-900 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors">
              <i className="fas fa-phone text-[11px] text-orange-600"></i>
              <span>{isAr ? 'استشر خبيراً' : isEn ? 'Call Expert' : 'Uzmana Danış'}</span>
            </span>
          </a>
        </div>
      </div>
    </section>
  );
});

export default ProcessWorkflow;
