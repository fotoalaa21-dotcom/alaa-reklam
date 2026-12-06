import React, { useState, useMemo, useEffect } from 'react';
import { Lang, SiteConfig, SiteFAQItem } from '../types';
import { getSiteConfigFromFirestore, DEFAULT_PRODUCT_FAQS } from '../firebaseService';
import SEOHelmet from './SEOHelmet';

interface FAQSectionProps {
  lang: Lang;
  onContactClick?: () => void;
  onViewAllClick?: () => void;
  siteConfig?: SiteConfig;
  compact?: boolean;
}

const FAQ_ITEMS: SiteFAQItem[] = DEFAULT_PRODUCT_FAQS;

export const FAQSection: React.FC<FAQSectionProps> = ({
  lang,
  onContactClick,
  onViewAllClick,
  siteConfig,
  compact = false,
}) => {
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const pick = (ar: string, tr: string, en: string) => (isAr ? ar : isEn ? en : tr);

  const [openId, setOpenId] = useState<string | null>(null);
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [dynamicFAQs, setDynamicFAQs] = useState<SiteFAQItem[]>(
    siteConfig?.faq?.items && siteConfig.faq.items.length > 0 ? siteConfig.faq.items : FAQ_ITEMS
  );

  useEffect(() => {
    if (siteConfig?.faq?.items && siteConfig.faq.items.length > 0) {
      setDynamicFAQs(siteConfig.faq.items);
    } else if (!siteConfig) {
      getSiteConfigFromFirestore()
        .then((cfg) => {
          if (cfg?.faq?.items && cfg.faq.items.length > 0) {
            setDynamicFAQs(cfg.faq.items);
          }
        })
        .catch(() => {});
    }
  }, [siteConfig]);

  const toggleFAQ = (id: string) => {
    if (compact) {
      setOpenId((prev) => (prev === id ? null : id));
    } else {
      setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
    }
  };

  const activeList = dynamicFAQs.length > 0 ? dynamicFAQs : FAQ_ITEMS;

  const filteredFAQs = useMemo(() => {
    if (compact) {
      return activeList.slice(0, 5);
    }
    const query = searchQuery.toLowerCase().trim();
    if (!query) return activeList;

    return activeList.filter((item) => {
      const qText = (isAr ? item.qAr : item.qTr).toLowerCase();
      const aText = (isAr ? item.aAr : item.aTr).toLowerCase();
      return qText.includes(query) || aText.includes(query);
    });
  }, [searchQuery, isAr, activeList, compact]);

  const renderBidiSafeAnswer = (text: string) => {
    const segments = text.split(/(\([A-Za-z0-9\s,./-]+\))/g);
    return segments.map((segment, index) => {
      if (/^\([A-Za-z0-9\s,./-]+\)$/.test(segment)) {
        return (
          <span key={index} dir="ltr" className="inline-block [unicode-bidi:isolate] font-medium text-zinc-700">
            {segment}
          </span>
        );
      }
      return <React.Fragment key={index}>{segment}</React.Fragment>;
    });
  };

  // Compact Homepage FAQ Section
  if (compact) {
    return (
      <section className="pt-14 pb-24 md:py-20 bg-[#fafafa] border-t border-zinc-200/80">
        <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-10">
          <div className="flex flex-col items-center text-center gap-2 max-w-2xl mx-auto mb-8 md:mb-10 pb-5 border-b border-zinc-200/80">
            <p className="text-xs font-semibold text-orange-600">
              {pick('دليل الطلب والطباعة', 'Sipariş Rehberi', 'Ordering Guide')}
            </p>
            <h2 className="text-2xl md:text-3xl font-extrabold text-zinc-950 tracking-tight">
              {pick('الأسئلة الشائعة حول الطباعة والطلب', 'Baskı ve Sipariş Hakkında Sık Sorulanlar', 'Frequently Asked Questions')}
            </h2>
          </div>

          <div className="space-y-2.5 max-w-4xl mx-auto">
            {filteredFAQs.map((faq) => {
              const isOpen = openId === faq.id;
              return (
                <div
                  key={faq.id}
                  className={`rounded-xl border transition-colors duration-150 overflow-hidden bg-white ${
                    isOpen
                      ? 'border-zinc-400'
                      : 'border-zinc-200/90 hover:border-zinc-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleFAQ(faq.id)}
                    aria-expanded={isOpen}
                    className="w-full min-h-[54px] px-5 py-4 flex items-center justify-between gap-4 text-start cursor-pointer select-none"
                  >
                    <span className={`text-sm md:text-[15px] font-semibold leading-snug ${isOpen ? 'text-orange-600' : 'text-zinc-900'}`}>
                      {isAr ? faq.qAr : faq.qTr}
                    </span>
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-150 ${
                        isOpen
                          ? 'bg-zinc-900 text-white rotate-180'
                          : 'bg-zinc-100 text-zinc-600'
                      }`}
                    >
                      <i className="fas fa-chevron-down text-[10px]"></i>
                    </span>
                  </button>

                  {isOpen && (
                    <div className="px-5 pb-5 pt-0.5 text-sm text-zinc-600 leading-relaxed text-start border-t border-zinc-100">
                      <p className="pt-3">{renderBidiSafeAnswer(isAr ? faq.aAr : faq.aTr)}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {onViewAllClick && (
            <div className="mt-7 flex justify-center">
              <button
                type="button"
                onClick={onViewAllClick}
                className="inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-zinc-900 hover:text-white bg-white hover:bg-zinc-900 border border-zinc-300 hover:border-zinc-900 px-5 py-2.5 rounded-xl transition-colors cursor-pointer whitespace-nowrap shadow-2xs"
              >
                <span>
                  {pick(
                    `عرض جميع الأسئلة (${activeList.length})`,
                    `Tüm Sorular (${activeList.length})`,
                    `View All FAQs (${activeList.length})`
                  )}
                </span>
                <i className={`fas ${isAr ? 'fa-arrow-left' : 'fa-arrow-right'} text-[11px]`}></i>
              </button>
            </div>
          )}

          {onContactClick && (
            <div className="mt-8 pt-6 border-t border-zinc-200/80 max-w-4xl mx-auto flex flex-col items-center justify-center gap-3 text-center">
              <p className="text-xs sm:text-sm text-zinc-600">
                {pick(
                  'عندك استفسار خاص عن مقاس أو خامة أو كمية جملة؟',
                  'Özel ölçü, malzeme veya toptan adet hakkında sorunuz mu var?',
                  'Need help with custom sizing, materials, or wholesale quantities?'
                )}
              </p>
              <button
                type="button"
                onClick={onContactClick}
                className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-white bg-zinc-900 hover:bg-orange-600 px-5 py-2.5 rounded-xl transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                <span>{pick('تواصل مع فريق المطبعة', 'Matbaa Ekibine Ulaşın', 'Contact Print Team')}</span>
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }

  // Full Standalone Searchable FAQ Page
  const faqSchemaItems = useMemo(
    () =>
      activeList.map((item) => ({
        question: isAr ? item.qAr : item.qTr,
        answer: isAr ? item.aAr : item.aTr,
      })),
    [activeList, isAr]
  );

  return (
    <div className="bg-white min-h-screen text-zinc-900 py-8 md:py-16 animate-fade-in">
      <SEOHelmet
        lang={lang}
        title={pick(
          'الأسئلة الشائعة حول الطباعة والشحن والدفع',
          'Sıkça Sorulan Sorular — Baskı, Kargo ve Ödeme',
          'Frequently Asked Questions — Printing, Shipping & Payment'
        )}
        description={pick(
          'إجابات مباشرة حول صيغ ملفات الطباعة (CMYK/PDF)، مدة التنفيذ، الشحن داخل تركيا، الفواتير الضريبية e-Fatura، وأسعار الجملة في علاء ريكلام.',
          'Alaa Reklam baskı dosyası formatları (PDF/CMYK), üretim süresi, kargo, e-Fatura ve toptan sipariş hakkında en çok sorulan soruların yanıtları.',
          'Direct answers on print file formats (PDF/CMYK), production turnaround, Turkey-wide delivery, e-Fatura invoicing, and wholesale pricing at Alaa Reklam.'
        )}
        faqItems={faqSchemaItems}
      />

      <div className="w-full max-w-5xl mx-auto px-4 md:px-8 space-y-8 md:space-y-10">
        {/* Header & Search */}
        <div className="flex flex-col items-center text-center gap-5 border-b border-zinc-200 pb-6 md:pb-8">
          <div className="max-w-2xl">
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-zinc-950 tracking-tight">
              {pick('الأسئلة الشائعة', 'Sıkça Sorulan Sorular', 'Frequently Asked Questions')}
            </h1>
            <p className="text-xs sm:text-sm text-zinc-500 mt-1.5">
              {pick(
                'إجابات واضحة عن تجهيز ملفات الطباعة، مدة التنفيذ، الشحن، وطرق الدفع',
                'Baskı dosyası hazırlama, üretim süresi, kargo ve ödeme hakkında net yanıtlar',
                'Clear answers about print files, production turnaround, delivery, and payment'
              )}
            </p>
          </div>

          <div className="w-full max-w-md h-11 flex items-center bg-[#fafafa] focus-within:bg-white border border-zinc-200 focus-within:border-zinc-900 rounded-xl px-3.5 transition-all duration-150">
            <i className="fas fa-search text-zinc-400 text-xs shrink-0 me-2.5"></i>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={pick('ابحث عن سؤال...', 'Soru ara...', 'Search questions...')}
              className="w-full bg-transparent text-xs font-semibold text-zinc-900 placeholder-zinc-400 outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-zinc-400 hover:text-zinc-700 text-xs cursor-pointer shrink-0 ms-2"
              >
                <i className="fas fa-times"></i>
              </button>
            )}
          </div>
        </div>

        {/* Mobile-friendly Accordion Cards */}
        <div className="space-y-3">
          {filteredFAQs.length > 0 ? (
            filteredFAQs.map((faq) => {
              const isOpen = !!openIds[faq.id];
              return (
                <div
                  key={faq.id}
                  className={`rounded-xl border transition-colors duration-150 overflow-hidden bg-white ${
                    isOpen ? 'border-zinc-400' : 'border-zinc-200 hover:border-zinc-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleFAQ(faq.id)}
                    aria-expanded={isOpen}
                    className={`w-full min-h-[54px] px-5 py-4 flex items-center justify-between gap-4 text-start font-semibold text-sm md:text-[15px] transition cursor-pointer select-none ${
                      isOpen ? 'text-orange-600' : 'text-zinc-900 hover:text-orange-600'
                    }`}
                  >
                    <span>{isAr ? faq.qAr : faq.qTr}</span>
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-150 ${
                        isOpen ? 'bg-zinc-950 text-white rotate-180' : 'bg-zinc-100 text-zinc-600'
                      }`}
                    >
                      <i className="fas fa-chevron-down text-[10px]"></i>
                    </span>
                  </button>

                  {isOpen && (
                    <div className="px-5 pb-5 pt-0.5 text-sm text-zinc-600 leading-relaxed font-normal text-start border-t border-zinc-100">
                      <p className="pt-3">{renderBidiSafeAnswer(isAr ? faq.aAr : faq.aTr)}</p>
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <div className="text-center py-12 space-y-3">
              <p className="text-zinc-500 text-sm font-medium">
                {pick('لم نجد أي نتائج تطابق بحثك', 'Aramanızla eşleşen bir soru bulunamadı', 'No matching questions found')}
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs font-bold text-orange-600 hover:underline cursor-pointer"
              >
                {pick('عرض جميع الأسئلة', 'Tüm soruları göster', 'Show all questions')}
              </button>
            </div>
          )}
        </div>

        {/* Support Prompt */}
        {onContactClick && (
          <div className="pt-6 border-t border-zinc-200 flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-xs sm:text-sm text-zinc-600 font-medium text-center sm:text-start">
              {pick(
                'لم تجد إجابة لسؤالك؟ تواصل معنا مباشرة وسيرد عليك فريق المطبعة.',
                'Sorunuza yanıt bulamadınız mı? Ekibimizle doğrudan iletişime geçebilirsiniz.',
                "Didn't find your answer? Reach out directly to our print workshop team."
              )}
            </p>
            <button
              type="button"
              onClick={onContactClick}
              className="text-xs sm:text-sm font-semibold text-white bg-zinc-950 hover:bg-orange-600 px-4 py-2.5 rounded-xl transition flex items-center gap-2 cursor-pointer"
            >
              <span>{pick('التواصل مع فريق المطبعة', 'Matbaa Ekibiyle Görüş', 'Contact Print Team')}</span>
              <i className={`fas ${isAr ? 'fa-arrow-left' : 'fa-arrow-right'} text-[10px]`}></i>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default React.memo(FAQSection);
