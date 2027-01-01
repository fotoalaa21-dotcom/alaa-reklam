import React, { useMemo, useState } from 'react';
import { Lang, SiteConfig } from '../types';
import { Button } from './ui/button';
import { DEFAULT_SITE_CONFIG } from '../firebaseService';
import { t, tr } from '../translations';
import { resolveTopAnnouncementBar } from '../utils/seasonalPromoEngine';
import { getOptimizedImageUrl, getResponsiveImageSrcSet } from '../utils/cloudinary';

const DEFAULT_HERO_SHOWCASE_IMAGES = [
  'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_brosur_kurumsal.jpg',
  'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471152/alaa_reklam/catalog/categories/prod_kartvizit_cards.jpg',
  'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_tabela_signage.jpg',
  'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_kutu_ambalaj.jpg',
];

interface HeroProps {
  lang: Lang;
  setPage: (p: string) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  onOpenQuoteModal?: () => void;
  onCategoryClick?: (catId: number) => void;
  siteConfig?: SiteConfig;
}

const Hero: React.FC<HeroProps> = ({ lang, setPage, onOpenQuoteModal, onCategoryClick, siteConfig }) => {
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const hero = siteConfig?.hero || DEFAULT_SITE_CONFIG.hero;

  const [isBannerDismissed, setIsBannerDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('alaa_seasonal_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });

  const seasonalBar = useMemo(() => resolveTopAnnouncementBar(hero, lang), [hero, lang]);
  const topBadge = seasonalBar.badge;
  const topAnnouncement = seasonalBar.announcement;
  const topLinkText = seasonalBar.linkText;
  const topStatusPill = seasonalBar.statusPill;

  const handleDismissBanner = () => {
    setIsBannerDismissed(true);
    try {
      sessionStorage.setItem('alaa_seasonal_banner_dismissed', '1');
    } catch {
      // ignore storage errors
    }
  };

  const tagline = isAr
    ? (hero.taglineAr || t('hero.tagline', lang))
    : isEn
    ? t('hero.tagline', lang)
    : (hero.taglineTr || t('hero.tagline', lang));

  const titleMain = isAr
    ? (hero.titleAr || t('hero.titleMain', lang))
    : isEn
    ? t('hero.titleMain', lang)
    : (hero.titleTr || t('hero.titleMain', lang));

  const titleGradient = isAr
    ? (hero.titleGradientAr || t('hero.titleGradient', lang))
    : isEn
    ? t('hero.titleGradient', lang)
    : (hero.titleGradientTr || t('hero.titleGradient', lang));

  const isLegacySubtitle = !hero.subtitleAr ||
    hero.subtitleAr.includes("نقدم حلولاً طباعية متكاملة") ||
    hero.subtitleAr.includes("Fabrika fiyatlarıyla eksiksiz baskı çözümleri");

  const isLegacyPrimaryBtn = !hero.primaryButtonTextAr ||
    hero.primaryButtonTextAr.includes("تصفح المتجر والمطبوعات") ||
    hero.primaryButtonTextAr.includes("Ürün Kataloğunu İncele");

  const isLegacySecondaryBtn = !hero.secondaryButtonTextAr ||
    hero.secondaryButtonTextAr.includes("عروض الأسعار") ||
    hero.secondaryButtonTextAr.includes("Fiyat Teklifleri");

  const subtitle = isAr
    ? (!isLegacySubtitle ? hero.subtitleAr : t('hero.subtitle', lang))
    : isEn
    ? t('hero.subtitle', lang)
    : (!isLegacySubtitle && hero.subtitleTr ? hero.subtitleTr : t('hero.subtitle', lang));

  const primaryBtnText = isAr
    ? (!isLegacyPrimaryBtn ? hero.primaryButtonTextAr : t('hero.primaryBtn', lang))
    : isEn
    ? t('hero.primaryBtn', lang)
    : (!isLegacyPrimaryBtn && hero.primaryButtonTextTr ? hero.primaryButtonTextTr : t('hero.primaryBtn', lang));

  const secondaryBtnText = isAr
    ? (!isLegacySecondaryBtn ? hero.secondaryButtonTextAr : t('hero.secondaryBtn', lang))
    : isEn
    ? t('hero.secondaryBtn', lang)
    : (!isLegacySecondaryBtn && hero.secondaryButtonTextTr ? hero.secondaryButtonTextTr : t('hero.secondaryBtn', lang));

  const stat1Val = hero.stat1Value || '27+';
  const stat1Lbl = isAr
    ? (hero.stat1LabelAr || t('hero.stat1Label', lang))
    : isEn
    ? t('hero.stat1Label', lang)
    : (hero.stat1LabelTr || t('hero.stat1Label', lang));

  const stat2Val = hero.stat2Value || '100%';
  const stat2Lbl = isAr
    ? (hero.stat2LabelAr || t('hero.stat2Label', lang))
    : isEn
    ? t('hero.stat2Label', lang)
    : (hero.stat2LabelTr || t('hero.stat2Label', lang));

  const stat3Val = hero.stat3Value || '24/7';
  const stat3Lbl = isAr
    ? (hero.stat3LabelAr || t('hero.stat3Label', lang))
    : isEn
    ? t('hero.stat3Label', lang)
    : (hero.stat3LabelTr || t('hero.stat3Label', lang));

  const fallbackCards = DEFAULT_SITE_CONFIG.hero.showcaseCards || [];
  const configuredCards =
    Array.isArray(hero.showcaseCards) && hero.showcaseCards.length > 0
      ? hero.showcaseCards
      : fallbackCards;

  const featureKeys = [
    { title: 'hero.feature1Title', desc: 'hero.feature1Desc' },
    { title: 'hero.feature2Title', desc: 'hero.feature2Desc' },
    { title: 'hero.feature3Title', desc: 'hero.feature3Desc' },
    { title: 'hero.feature4Title', desc: 'hero.feature4Desc' },
  ] as const;

  const showcaseCards = [0, 1, 2, 3].map((idx) => {
    const cfg = configuredCards[idx] || fallbackCards[idx];
    const fk = featureKeys[idx];
    const rawImg = cfg?.imageUrl?.trim() || DEFAULT_HERO_SHOWCASE_IMAGES[idx];
    return {
      id: cfg?.id || `hero-card-${idx + 1}`,
      image: getOptimizedImageUrl(rawImg, { width: 800, quality: 'auto', format: 'auto' }),
      srcSet: getResponsiveImageSrcSet(rawImg, [360, 560, 800], { crop: 'limit' }),
      title: isAr
        ? (cfg?.titleAr || t(fk.title, lang))
        : isEn
        ? t(fk.title, lang)
        : (cfg?.titleTr || t(fk.title, lang)),
      desc: isAr
        ? (cfg?.descAr || t(fk.desc, lang))
        : isEn
        ? t(fk.desc, lang)
        : (cfg?.descTr || t(fk.desc, lang)),
      targetCatId: typeof cfg?.targetCatId === 'number' ? cfg.targetCatId : fallbackCards[idx]?.targetCatId,
      linkPage: cfg?.linkPage || 'shop',
      isLcp: idx === 0,
      eager: idx < 2,
    };
  });

  return (
    <section className="w-full font-sans bg-white border-b border-zinc-200/80">
      {/* Slim Dismissible Editorial Announcement Strip (<= 36px) */}
      {!isBannerDismissed && (
        <div className="bg-[#2A0E4A] text-purple-50 py-2 px-3 sm:px-5 lg:px-8 border-b border-[#3B1464]">
          <div className="w-full max-w-[1680px] mx-auto flex flex-wrap sm:flex-nowrap justify-between items-center gap-2 text-center sm:text-start">
            <div className="flex items-center justify-center sm:justify-start gap-2 min-w-0 text-xs">
              <span className="font-bold text-[#F55628] whitespace-nowrap shrink-0">
                {topBadge}
              </span>
              <span className="text-zinc-600 select-none" aria-hidden="true">·</span>
              <span className="text-zinc-200 font-medium line-clamp-1">
                {topAnnouncement}
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0 ms-auto">
              <span className="hidden lg:inline text-xs text-zinc-400 whitespace-nowrap">
                {topStatusPill}
              </span>
              <button
                type="button"
                onClick={() => setPage('shop')}
                className="text-orange-400 hover:text-orange-300 text-xs font-semibold underline underline-offset-4 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                {topLinkText}
              </button>
              <button
                type="button"
                onClick={handleDismissBanner}
                aria-label={tr('إغلاق الشريط', 'Kapat', 'Dismiss banner', lang)}
                className="w-9 h-9 -my-1.5 rounded-lg text-zinc-300 hover:text-white hover:bg-zinc-800 flex items-center justify-center transition-colors cursor-pointer shrink-0 active:scale-95"
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Editorial Split Hero */}
      <div
        className="bg-[#fafafa] text-zinc-900 py-10 md:py-16 lg:py-20 relative overflow-hidden"
        style={
          hero.bgImageUrl
            ? {
                backgroundImage: `linear-gradient(to bottom, rgba(250, 250, 250, 0.94), rgba(255, 255, 255, 0.97)), url(${getOptimizedImageUrl(hero.bgImageUrl, { width: 1400, quality: 'auto', format: 'auto' })})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }
            : undefined
        }
      >
        <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch gap-10 lg:gap-12 xl:gap-16">
            {/* Editorial Copy & Primary Action Column */}
            <div className="lg:col-span-5 flex flex-col justify-center text-center lg:text-start space-y-6">
              <div className="space-y-4">
                <p className="text-xs sm:text-[13px] font-semibold text-orange-600 tracking-wide">
                  {tagline}
                </p>

                <h1 className="text-2xl sm:text-3xl lg:text-[2.1rem] xl:text-[2.35rem] font-extrabold !leading-[1.45] tracking-tight text-zinc-900 [text-wrap:balance]">
                  <span className="block">{titleMain}</span>
                  <span className="block mt-2 text-orange-600">
                    {titleGradient}
                  </span>
                </h1>

                <p className="text-sm sm:text-base text-zinc-600 max-w-xl mx-auto lg:mx-0 leading-relaxed">
                  {subtitle}
                </p>
              </div>

              {/* Action Pair — Single Dominant Focal CTA + Crisp Secondary */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 justify-center lg:justify-start pt-1">
                <Button
                  type="button"
                  size="lg"
                  variant="default"
                  onClick={() => setPage('shop')}
                  className="w-full sm:w-auto"
                >
                  <span>{primaryBtnText}</span>
                  <i className={`fas ${isAr ? 'fa-arrow-left' : 'fa-arrow-right'} text-xs`} />
                </Button>

                <Button
                  type="button"
                  size="lg"
                  variant="outline"
                  onClick={() => {
                    if (onOpenQuoteModal) {
                      onOpenQuoteModal();
                    } else {
                      window.dispatchEvent(
                        new CustomEvent('alaa-open-ai-chat', {
                          detail: { initialQuery: tr('طلب عرض سعر مخصص', 'Teklif talebi', 'Request custom quote', lang) },
                        })
                      );
                    }
                  }}
                  className="w-full sm:w-auto border-zinc-300"
                >
                  <span>{secondaryBtnText}</span>
                </Button>
              </div>

              {/* Clean Tabular Proof Strip */}
              <div className="grid grid-cols-3 gap-4 pt-6 mt-2 border-t border-zinc-200 text-center lg:text-start max-w-lg mx-auto lg:mx-0">
                <div>
                  <div className="text-xl sm:text-2xl font-extrabold text-zinc-900 font-mono tabular-nums">
                    {stat1Val}
                  </div>
                  <div className="text-xs text-zinc-500 mt-0.5 leading-snug">{stat1Lbl}</div>
                </div>
                <div className="border-s border-zinc-200 ps-4">
                  <div className="text-xl sm:text-2xl font-extrabold text-zinc-900 font-mono tabular-nums">
                    {stat2Val}
                  </div>
                  <div className="text-xs text-zinc-500 mt-0.5 leading-snug">{stat2Lbl}</div>
                </div>
                <div className="border-s border-zinc-200 ps-4">
                  <div className="text-xl sm:text-2xl font-extrabold text-orange-600 font-mono tabular-nums">
                    {stat3Val}
                  </div>
                  <div className="text-xs text-zinc-500 mt-0.5 leading-snug">{stat3Lbl}</div>
                </div>
              </div>
            </div>

            {/* Editorial Studio Photography Showcase Grid */}
            <div className="lg:col-span-7 flex flex-col justify-center">
              <div className="grid grid-cols-2 gap-4 sm:gap-5 w-full h-full">
                {showcaseCards.map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => {
                      if (card.linkPage && card.linkPage !== 'shop') {
                        setPage(card.linkPage);
                      } else if (typeof card.targetCatId === 'number' && card.targetCatId !== 0 && onCategoryClick) {
                        onCategoryClick(card.targetCatId);
                      } else {
                        setPage('shop');
                      }
                    }}
                    className="group relative bg-zinc-900 border border-zinc-200 hover:border-zinc-400 overflow-hidden rounded-2xl text-start cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600 aspect-[4/3]"
                  >
                    <img
                      src={card.image}
                      srcSet={card.srcSet}
                      sizes={card.srcSet ? '(max-width: 640px) 46vw, (max-width: 1024px) 45vw, 28vw' : undefined}
                      alt={card.title}
                      width={800}
                      height={600}
                      fetchPriority={card.isLcp ? 'high' : 'auto'}
                      className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-105"
                      loading={card.eager ? 'eager' : 'lazy'}
                      decoding="async"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-zinc-950/85 via-zinc-950/30 to-transparent pointer-events-none" />
                    <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 lg:p-5 text-white">
                      <h2 className="font-bold text-white text-xs sm:text-sm lg:text-[15px] mb-0.5 line-clamp-1 group-hover:text-orange-300 transition-colors duration-150">
                        {card.title}
                      </h2>
                      <p className="text-[11px] sm:text-xs text-zinc-200/90 leading-snug line-clamp-1 sm:line-clamp-2">
                        {card.desc}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default React.memo(Hero);
