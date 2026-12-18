import React from 'react';
import { Lang } from '../types';
import SEOHelmet from './SEOHelmet';
const aboutPrintingPressImg = 'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/about_printing_press_1796294382271.jpg';
const aboutLaserWorkshopImg = 'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/about_laser_workshop_1796294371722.jpg';

interface AboutProps {
  lang: Lang;
  setPage?: (page: string) => void;
}

const About: React.FC<AboutProps> = ({ lang, setPage }) => {
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const pick = (ar: string, tr: string, en: string) => (isAr ? ar : isEn ? en : tr);

  const handleContactClick = () => {
    if (setPage) {
      setPage('contact');
    } else {
      window.location.hash = '#/contact';
    }
  };

  return (
    <div className="bg-white min-h-screen text-zinc-900 py-10 md:py-16 animate-fade-in">
      <SEOHelmet
        lang={lang}
        title={pick(
          'من نحن — مطبعة ومصنع علاء ريكلام منذ 1997',
          'Hakkımızda — 1997’den Beri Alaa Reklam Matbaa & Üretim',
          'About Us — Alaa Reklam Print & Signage Factory Since 1997'
        )}
        description={pick(
          'تعرف على مطبعة ومصنع علاء ريكلام في مرسين، تركيا. أكثر من 25 عاماً في الطباعة الرقمية، اللوحات المضيئة، التغليف والهدايا الدعائية مع شحن لجميع الولايات التركية.',
          'Mersin merkezli Alaa Reklam; 1997’den beri dijital baskı, ışıklı tabela, ambalaj ve promosyon ürünlerini doğrudan atölyesinden tüm Türkiye’ye üretir.',
          'Learn about Alaa Reklam in Mersin, Turkey. Over 25 years of in-house digital printing, illuminated signage, packaging, and promotional production shipping nationwide.'
        )}
      />

      <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-10 space-y-16 md:space-y-24">
        
        {/* Hero & Intro Section */}
        <div className="max-w-4xl mx-auto text-center space-y-5">
          <p className="text-xs font-bold uppercase tracking-wider text-orange-600">
            {pick('مرسين، تركيا • منذ عام 1997', 'Mersin, Türkiye • 1997’den Beri', 'Mersin, Turkey • Established 1997')}
          </p>
          
          <h1 className="text-2xl sm:text-3xl md:text-5xl font-extrabold text-zinc-950 tracking-tight leading-snug">
            {pick(
              'مطبعة ومصنع علاء ريكلام للدعاية والإعلان',
              'Alaa Reklam Matbaa ve Tabela Üretim Merkezi',
              'Alaa Reklam Printing & Signage Factory'
            )}
          </h1>
          
          <p className="text-base md:text-lg text-zinc-600 leading-relaxed max-w-3xl mx-auto">
            {pick(
              'نطبع ونصنّع كل ما يحتاجه مشروعك داخل ورشتنا مباشرة — من الكروت الشخصية والملصقات والعلب إلى اللوحات المضيئة وتجهيز واجهات المحلات — بجودة ثابتة وسعر المصنع دون وسطاء.',
              'Kartvizit, etiket ve kutudan ışıklı tabelaya kadar işletmenizin tüm baskı ve reklam ihtiyaçlarını aracı olmadan, doğrudan kendi atölyemizde üretip adresinize gönderiyoruz.',
              'We print and fabricate everything your business needs in-house—from business cards, labels, and packaging to illuminated storefronts—at direct factory prices with no middlemen.'
            )}
          </p>
        </div>

        {/* Corporate Story & Production Visuals */}
        <div className="grid md:grid-cols-2 gap-10 md:gap-16 items-center">
          <div className="space-y-5 text-zinc-700 leading-relaxed text-base text-start">
            <h2 className="text-2xl md:text-3xl font-extrabold text-zinc-950 border-b border-zinc-200 pb-3 tracking-tight">
              {pick('كيف نعمل منذ أكثر من 25 عاماً', '25 Yılı Aşkın Üretim Tecrübemiz', 'Over 25 Years of In-House Production')}
            </h2>
            <p>
              {pick(
                'بدأت علاء ريكلام كورشة طباعة وتنفيذ إعلانات في عام 1997، وتطورت اليوم إلى مصنع مجهز بخطوط طباعة أوفست وديجيتال وقص ليزري وتصنيع حروف بارزة في مرسين. لأن الإنتاج يتم داخل ورشتنا، نضبط الألوان والخامات ومواعيد التسليم بأنفسنا في كل طلب.',
                '1997 yılında bir baskı ve reklam atölyesi olarak başlayan yolculuğumuz, bugün Mersin’de ofset, dijital baskı, lazer kesim ve kutu harf hatlarına sahip bir üretim merkezine dönüştü. Üretimi kendi bünyemizde yaptığımız için renk, malzeme ve teslim süresini her siparişte bizzat kontrol ediyoruz.',
                'What started in 1997 as a dedicated print workshop is now an in-house production facility in Mersin equipped with offset, digital, laser-cutting, and 3D signage lines. Because we produce directly under one roof, we control color accuracy, paper stock, and turnaround on every order.'
              )}
            </p>
            <p>
              {pick(
                'عبر متجرنا الإلكتروني يمكنك اختيار المقاس والكمية، رؤية السعر الفوري، رفع ملف التصميم أو طلب تجهيزه من فريقنا، ثم متابعة طباعة طلبك وشحنه خطوة بخطوة إلى أي ولاية في تركيا.',
                'Online mağazamız üzerinden ölçü ve adedinizi seçip anlık fiyat görebilir, hazır dosyanızı yükleyebilir veya ekibimizden tasarım talep ederek siparişinizi kargo aşamasına kadar takip edebilirsiniz.',
                'Through our online storefront, you can pick exact sizes and quantities, see instant transparent pricing, upload print-ready artwork or request custom layout design, and track your shipment anywhere in Turkey.'
              )}
            </p>
            
            <div className="pt-2 flex items-center gap-3 text-sm font-semibold text-zinc-900">
              <span className="w-8 h-0.5 bg-orange-600 shrink-0"></span>
              <span>
                {pick(
                  'سعر مباشر من المطبعة • شحن مؤمّن لجميع الولايات التركية',
                  'Doğrudan atölye fiyatı • 81 ile güvenli kargo',
                  'Direct factory pricing • Insured delivery across all 81 Turkish provinces'
                )}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-4">
              <img
                src={aboutPrintingPressImg}
                alt={pick('ماكينات الطباعة الرقمية في مطبعة علاء ريكلام', 'Alaa Reklam dijital baskı makineleri', 'Digital printing presses at Alaa Reklam')}
                className="w-full h-56 md:h-72 object-cover rounded-2xl border border-zinc-200/80" loading="lazy" decoding="async" width={600} height={800}/>
              <div className="p-5 bg-[#fafafa] rounded-2xl border border-zinc-200 text-start">
                <p dir="ltr" className="text-2xl font-extrabold text-zinc-950 tabular-nums">+10,000</p>
                <p className="text-xs text-zinc-600 font-medium mt-1">
                  {pick('طلب ومشروع إعلاني تم تسليمه', 'Teslim Edilen Baskı & Tabela İşi', 'Completed Print & Signage Orders')}
                </p>
              </div>
            </div>

            <div className="space-y-4 pt-6">
              <div className="p-5 bg-zinc-950 text-white rounded-2xl border border-zinc-900 text-start">
                <p dir="ltr" className="text-2xl font-extrabold text-orange-400 tabular-nums">100%</p>
                <p className="text-xs text-zinc-300 font-medium mt-1">
                  {pick('إعادة طباعة مجانية عند أي خطأ مصنعي', 'Üretim Hatasında Ücretsiz Yeniden Baskı', 'Free Reprint on Any Production Defect')}
                </p>
              </div>
              <img
                src={aboutLaserWorkshopImg}
                alt={pick('خط الإنتاج والقص الليزري في علاء ريكلام', 'Alaa Reklam üretim ve lazer kesim hattı', 'Production and laser-cutting workshop at Alaa Reklam')}
                className="w-full h-56 md:h-72 object-cover rounded-2xl border border-zinc-200/80" loading="lazy" decoding="async" width={600} height={800}/>
            </div>
          </div>
        </div>

        {/* Pillars / Features Grid */}
        <div className="py-12 border-t border-b border-zinc-200">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h3 className="text-2xl md:text-3xl font-extrabold text-zinc-950 tracking-tight">
              {pick('ما الذي يميز الشغل معنا؟', 'Neden Alaa Reklam ile Çalışmalısınız?', 'Why Businesses Print With Us')}
            </h3>
            <p className="text-zinc-500 text-sm mt-2">
              {pick('تفاصيل عملية تريحك من عناء متابعة المطابع', 'Baskı sürecini sizin için kolaylaştıran gerçek avantajlar', 'Practical standards built around reliable turnaround')}
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8 md:gap-12 text-start">
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-zinc-950 text-white flex items-center justify-center text-lg">
                <i className="fas fa-print"></i>
              </div>
              <h4 className="text-lg font-bold text-zinc-950">
                {pick('ألوان دقيقة وماكينات معايرة', 'Kalibreli Makineler & Net Renkler', 'Calibrated Presses & True Color')}
              </h4>
              <p className="text-zinc-600 text-sm leading-relaxed">
                {pick(
                  'نستخدم ماكينات طباعة يابانية وأجهزة قص ليزري وCNC مضبوطة على نظام CMYK لتخرج الألوان والخطوط نظيفة وحادة في كل دفعة.',
                  'CMYK renk kalibrasyonlu Japon baskı makineleri ve hassas lazer kesim hatları sayesinde her partide aynı netlik ve renk tutarlılığını alırsınız.',
                  'Our CMYK-calibrated Japanese presses and precision laser cutters keep colors consistent and edges razor-sharp across every batch.'
                )}
              </p>
            </div>

            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-orange-50 text-orange-600 border border-orange-200/80 flex items-center justify-center text-lg">
                <i className="fas fa-pen-nib"></i>
              </div>
              <h4 className="text-lg font-bold text-zinc-950">
                {pick('فحص مجاني للملف قبل الطباعة', 'Baskı Öncesi Ücretsiz Dosya Kontrolü', 'Pre-Print File Check & Design')}
              </h4>
              <p className="text-zinc-600 text-sm leading-relaxed">
                {pick(
                  'نراجع هوامش القص ودقة الصور قبل تشغيل الماكينة. وإذا لم يكن لديك ملف جاهز، يجهّز مصممونا البروفا ويرسلونها لاعتمادك قبل الطباعة.',
                  'Baskı başlamadan önce kesim payı ve çözünürlüğü kontrol ediyoruz. Hazır dosyanız yoksa tasarımcılarımız provayı hazırlayıp onayınıza sunar.',
                  'We check bleed margins and resolution before going to press. Need artwork from scratch? Our designers prepare a digital proof for your approval first.'
                )}
              </p>
            </div>

            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/80 flex items-center justify-center text-lg">
                <i className="fas fa-truck-fast"></i>
              </div>
              <h4 className="text-lg font-bold text-zinc-950">
                {pick('تجهيز سريع خلال 24–48 ساعة', '24–48 Saatte Hızlı Hazırlık', '24–48h Production Turnaround')}
              </h4>
              <p className="text-zinc-600 text-sm leading-relaxed">
                {pick(
                  'معظم المطبوعات القياسية تجهز للشحن خلال يوم إلى يومين عمل، مع تغليف محكم وتتبع مباشر لحالة الطلب حتى الاستلام.',
                  'Standart baskı siparişlerinin çoğu 1–2 iş gününde özenle paketlenip kargoya teslim edilir ve panelinizden canlı takip edilir.',
                  'Most standard print jobs are packed and dispatched within 1–2 business days with protective packaging and live order tracking.'
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Direct Corporate Contact Banner */}
        <div className="bg-[#fafafa] border border-zinc-200 rounded-2xl p-6 md:p-8 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-1 text-center md:text-start">
            <h3 className="text-xl md:text-2xl font-extrabold text-zinc-950 tracking-tight">
              {pick('عندك طلب جملة أو مقاس خاص لمشروعك؟', 'Toptan Adet veya Özel Ölçü Teklifi mi Gerekiyor?', 'Need a Wholesale or Custom-Size Quote?')}
            </h3>
            <p className="text-zinc-600 text-sm">
              {pick(
                'أرسل لنا الكمية والمقاس وسيرد عليك فريق المطبعة بتسعيرة واضحة ووقت تسليم دقيق.',
                'Ölçü ve adedinizi paylaşın; üretim ekibimiz net fiyat ve teslim süresiyle hızlıca dönüş yapsın.',
                'Share your dimensions and quantity and our workshop team will reply with clear pricing and exact turnaround.'
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={handleContactClick}
            className="bg-orange-600 hover:bg-orange-700 text-white font-bold text-sm px-6 py-3.5 rounded-xl transition cursor-pointer shrink-0"
          >
            {pick('تواصل مع فريق المبيعات', 'Satış Ekibiyle İletişime Geç', 'Contact Sales Team')}
          </button>
        </div>

      </div>
    </div>
  );
};

export default React.memo(About);
