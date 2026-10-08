import React, { useState, useMemo, useEffect } from 'react';
import { Lang, SiteConfig, SiteFAQItem } from '../types';
import { getSiteConfigFromFirestore } from '../firebaseService';

interface FAQSectionProps {
  lang: Lang;
  onContactClick?: () => void;
  siteConfig?: SiteConfig;
}

const FAQ_ITEMS: SiteFAQItem[] = [
  {
    id: 'faq-1',
    qAr: 'كيف يمكنني رفع تصميم مخصص لمطبوعاتي؟',
    qTr: 'Kendi özel tasarımımı nasıl yükleyebilirim?',
    aAr: 'يمكنك بسهولة رفع الملفات مباشرة في صفحة تفاصيل المنتج عند إضافته لسلة الشراء، أو إرسال تصميمك مباشرة إلى فريقنا الهندسي عبر مستشار الدعم الذكي بأي صيغة تفضلها (PDF, PSD, PNG, AI).',
    aTr: 'Ürünü sepete eklerken detay sayfasından dosyalarınızı yükleyebilir veya PDF, PSD, PNG, AI formatlarındaki tasarımınızı Canlı Destek üzerinden teknik ekibimize iletebilirsiniz.'
  },
  {
    id: 'faq-2',
    qAr: 'ما هي صيغ الملفات والدقة المطلوبة للحصول على أعلى جودة طباعة؟',
    qTr: 'En yüksek baskı kalitesi için hangi dosya formatı ve çözünürlük gereklidir?',
    aAr: 'للحصول على أفضل نتائج طباعة حادة وخالية من التبكسل، نوصي باستعمال ملفات متجهة (Vector) مثل PDF أو AI أو EPS. في حال رفع صور نقطية (PNG/JPG)، يفضل أن تكون بدقة لا تقل عن 300 DPI ومضبوطة وفق نظام الألوان CMYK.',
    aTr: 'Net ve keskin baskı sonuçları için PDF, AI veya EPS gibi vektörel formatlar önerilir. Görsel yüklemelerinde ise CMYK renk modunda ve en az 300 DPI çözünürlükte olması tavsiye edilir.'
  },
  {
    id: 'faq-3',
    qAr: 'كم تستغرق عملية التجهيز والطباعة والشحن؟',
    qTr: 'Üretim, baskı ve kargo süreci ne kadar sürer?',
    aAr: 'تستغرق المراجعة الفنية والطباعة والقص الرقمي من 24 إلى 48 ساعة عمل. بعد التسليم لشركة الشحن أو سائق التوصيل الخاص بِنَا، تصل الطلبات خلال 1 إلى 3 أيام عمل حسب ولايتك ومنطقتك.',
    aTr: 'Teknik kontrol, baskı ve kesim işlemleri 24-48 iş saati sürer. Kargoya teslim edildikten sonra adresinize ulaşması 1-3 iş günü alır.'
  },
  {
    id: 'faq-4',
    qAr: 'هل توفرون خدمة تصميم الجرافيك واللوغو من الصفر؟',
    qTr: 'Tasarımım yoksa sıfırdan grafik tasarım hizmeti sunuyor musunuz?',
    aAr: 'نعم! يضم فريق "شركة علاء الإعلانية" مصممين محترفين جاهزين لمساعدتك في ابتشار الهويات البصرية، شعارات الشركات (Logo)، الكروت الشخصية، البروشورات واللوحات النيون من الصفر لتجعل مشروعك يبرز بتميز.',
    aTr: 'Evet! Alaa Reklam profesyonel tasarım ekibimiz, kurumsal kimlik, logo, kartvizit, broşür ve ışıklı tabela tasarımlarınızı sıfırdan hazırlamak için hazır beklemektedir.'
  },
  {
    id: 'faq-5',
    qAr: 'ماذا يحدث إذا وصلت المطبوعات بها عيب تصنيعي أو تلف ناتج عن الشحن؟',
    qTr: 'Kargo hasarlı gelirse veya baskı hatası olursa ne yapılır?',
    aAr: 'جميع منتجات شركة علاء مكفولة بنسبة 100%! إذا تبين وجود أي خطأ مطبعي أو تلف أثناء الشحن، نقوم فوراً بإعادة طباعة الطلب وشحنه إليك مجاناً وبأعلى أولوية دون أي تكلفة إضافية.',
    aTr: 'Tüm ürünlerimiz %100 garantimiz altındadır! Kargo kaynaklı hasar veya baskı kusuru durumunda, siparişiniz derhal ücretsiz olarak yeniden basılır ve kargolanır.'
  },
  {
    id: 'faq-6',
    qAr: 'هل توفرون خصومات خاصة للكميات الكبيرة والشركات والوكالات؟',
    qTr: 'Toptan ve yüksek adetli siparişler için özel indirim var mı?',
    aAr: 'بالتأكيد! تعتمد المنصة نظام حساب تلقائي يخفض السعر تدريجياً كلما زادت الكمية. كما نوفر باقات خاصة وحسومات استثنائية للشركات والوكالات الإعلانية والطلبات الدورية.',
    aTr: 'Kesinlikle! Sistemimiz adet sayısı arttıkça otomatik olarak uygulanan kademeli indirim sunar. Ayrıca kurumsal şirketler ve reklam ajansları için özel indirim paketleri sağlıyoruz.'
  },
  {
    id: 'faq-7',
    qAr: 'ما هي طرق الدفع المتاحة لدى شركة العلاء؟',
    qTr: 'Hangi ödeme yöntemlerini kabul ediyorsunuz?',
    aAr: 'نوفر خيارات دفع متعددة وآمنة تشمل: الدفع عند الاستلام (Kapıda Ödeme)، البطاقات الائتمانية والبنكية، التحويل البنكي المباشر (EFT/Havale)، ومحفظة الرصيد الإلكتروني داخل حسابك.',
    aTr: 'Kapıda Ödeme, kredi/banka kartı, Havale/EFT ve hesabınızdaki bakiye cüzdanı dahil olmak üzere esnek ve güvenli ödeme yöntemleri sunuyoruz.'
  },
  {
    id: 'faq-8',
    qAr: 'هل تصدرون فواتير ضريبية رسمية للشركات والأفراد؟',
    qTr: 'Resmi e-Fatura veya e-Arşiv faturası kesiyor musunuz?',
    aAr: 'نعم، شركة علاء ريكلام مسجلة رسمياً، ونقوم بإصدار فاتورة إلكترونية رسمية (e-Fatura / e-Arşiv) معتمدة تتضمن الرقم الضريبي وتصلك إلى بريدك الإلكتروني مع الشحنة.',
    aTr: 'Evet, Alaa Reklam Türkiye\'de resmi kayıtlı bir limited şirketidir. Tüm siparişleriniz için Vergi Kimlik Numarası içeren resmi e-Fatura / e-Arşiv düzenlenmektedir.'
  },
  {
    id: 'faq-9',
    qAr: 'هل ألوان الطباعة مطابقة تماماً لما أراه على شاشة الهاتف أو الكمبيوتر؟',
    qTr: 'Baskı renkleri dijital ekranımla birebir aynı mı olur?',
    aAr: 'نستخدم أحدث ماكينات الطباعة اليابانية المجهزة بأنظمة معايرة ألوان CMYK دقيقة لضمان تطابق الألوان بنسبة تتجاوز 98% مع الملف المطبوع.',
    aTr: 'Gelişmiş Japon baskı makinelerimiz ve CMYK renk kalibrasyon sistemlerimiz sayesinde ekranınızda gördüğünüz renklerle %98 oranında birebir uyumlu baskılar elde edilmektedir.'
  },
  {
    id: 'faq-10',
    qAr: 'كيف يمكنني تتبع حالة طلبي ومسار التوصيل المباشر؟',
    qTr: 'Sipariş durumumu ve teslimat aşamalarını nasıl canlı takip edebilirim?',
    aAr: 'يمكنك الانتقال إلى قسم "تتبع الطلبات" داخل حسابك لمشاهدة شريط التتبع الحي بخطواته الثلاث، وفي حال التوصيل المحلي يتم تفعيل خريطة التتبع المباشر للسائق.',
    aTr: 'Hesabınızdaki "Sipariş Takibi" bölümünden 3 aşamalı canlı takip çubuğunu görüntüleyebilir, yerel teslimatlarda harita üzerinden kurye konumunu anlık takip edebilirsiniz.'
  }
];

export const FAQSection: React.FC<FAQSectionProps> = ({ lang, onContactClick, siteConfig }) => {
  const isAr = lang === 'ar';
  // Default open first item for immediate UX feedback
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({ 'faq-1': true });
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [dynamicFAQs, setDynamicFAQs] = useState<SiteFAQItem[]>(siteConfig?.faq?.items || FAQ_ITEMS);

  useEffect(() => {
    if (siteConfig?.faq?.items && siteConfig.faq.items.length > 0) {
      setDynamicFAQs(siteConfig.faq.items);
    } else {
      getSiteConfigFromFirestore().then(cfg => {
        if (cfg?.faq?.items && cfg.faq.items.length > 0) {
          setDynamicFAQs(cfg.faq.items);
        }
      }).catch(() => {});
    }
  }, [siteConfig]);

  const toggleFAQ = (id: string) => {
    setOpenIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const filteredFAQs = useMemo(() => {
    const activeList = dynamicFAQs.length > 0 ? dynamicFAQs : FAQ_ITEMS;
    const query = searchQuery.toLowerCase().trim();
    if (!query) return activeList;

    return activeList.filter(item => {
      const qText = (isAr ? item.qAr : item.qTr).toLowerCase();
      const aText = (isAr ? item.aAr : item.aTr).toLowerCase();
      return qText.includes(query) || aText.includes(query);
    });
  }, [searchQuery, isAr, dynamicFAQs]);

  return (
    <div className="bg-white min-h-screen text-slate-900 py-10 md:py-16 animate-fade-in">
      <div className="w-full max-w-5xl mx-auto px-4 md:px-8 space-y-10">
        
        {/* Simple Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 border-b border-slate-100 pb-8">
          <div>
            <h1 className="text-3xl md:text-4xl font-black text-slate-900 tracking-tight">
              {isAr ? 'الأسئلة الشائعة' : 'Sıkça Sorulan Sorular'}
            </h1>
          </div>

          {/* Minimalist Standardized Search Bar */}
          <div className="w-full md:w-80 h-11 flex items-center bg-white hover:bg-slate-50 focus-within:bg-white border border-slate-200/90 focus-within:border-amber-500 focus-within:ring-2 focus-within:ring-amber-500/20 rounded-2xl px-3.5 transition-all duration-200 shadow-2xs">
            <i className="fas fa-search text-slate-400 text-xs shrink-0 me-2.5"></i>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isAr ? 'ابحث عن سؤال...' : 'Soru ara...'}
              className="w-full bg-transparent text-xs font-bold text-slate-800 placeholder-slate-400 outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-slate-400 hover:text-slate-600 text-xs cursor-pointer shrink-0 ms-2"
              >
                <i className="fas fa-times"></i>
              </button>
            )}
          </div>
        </div>

        {/* Clean Unified Vertical Accordion List */}
        <div className="space-y-3">
          {filteredFAQs.length > 0 ? (
            filteredFAQs.map((faq) => {
              const isOpen = !!openIds[faq.id];
              return (
                <div
                  key={faq.id}
                  className="border-b border-slate-100 py-3 transition-colors duration-200"
                >
                  <button
                    type="button"
                    onClick={() => toggleFAQ(faq.id)}
                    className="w-full py-2 flex items-center justify-between gap-4 text-start font-bold text-sm md:text-base text-slate-850 hover:text-orange-600 transition cursor-pointer select-none"
                  >
                    <span>{isAr ? faq.qAr : faq.qTr}</span>
                    <span className={`text-slate-400 text-xs transition-transform duration-300 shrink-0 ${isOpen ? 'rotate-180 text-orange-600' : ''}`}>
                      <i className="fas fa-chevron-down"></i>
                    </span>
                  </button>

                  {isOpen && (
                    <div className="pt-2 pb-4 text-xs md:text-sm text-slate-600 leading-relaxed font-normal animate-fade-in">
                      <p>{isAr ? faq.aAr : faq.aTr}</p>
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <div className="text-center py-12 space-y-3">
              <p className="text-slate-500 text-sm font-medium">
                {isAr ? 'لم نجد أي نتائج تطابق بحثك' : 'Aramanızla eşleşen bir soru bulunamadı'}
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs font-bold text-orange-600 hover:underline cursor-pointer"
              >
                {isAr ? 'عرض جميع الأسئلة' : 'Tüm soruları göster'}
              </button>
            </div>
          )}
        </div>

        {/* Minimalist Support Prompt */}
        {onContactClick && (
          <div className="pt-8 border-t border-slate-100 flex flex-col md:flex-row items-center justify-between gap-4">
            <p className="text-xs text-slate-500 font-medium text-center md:text-start">
              {isAr ? 'لم تجد إجابة لسؤالك؟ يمكنك التواصل المباشر مع فريق الدعم.' : 'Sorunuza yanıt bulamadınız mı? Destek ekibimizle iletişime geçebilirsiniz.'}
            </p>
            <button
              type="button"
              onClick={onContactClick}
              className="text-xs font-bold text-slate-900 hover:text-orange-600 transition flex items-center gap-1.5 cursor-pointer"
            >
              <span>{isAr ? 'التحدث مع الدعم الفني' : 'Canlı Destekle Görüş'}</span>
              <i className="fas fa-arrow-left text-[10px]"></i>
            </button>
          </div>
        )}

      </div>
    </div>
  );
};

export default React.memo(FAQSection);
