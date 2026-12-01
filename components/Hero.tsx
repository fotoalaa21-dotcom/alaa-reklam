import React, { useMemo, useState } from 'react';
import { Lang, SiteConfig } from '../types';
import { Button } from './ui/button';
import { CardContent } from './ui/card';
import { DEFAULT_SITE_CONFIG } from '../firebaseService';
import { t, tr } from '../translations';
import { resolveTopAnnouncementBar } from '../utils/seasonalPromoEngine';

import heroCommercialPrinting from '../src/assets/images/hero_commercial_printing_1795943803013.jpg';
import heroBusinessCards from '../src/assets/images/hero_business_cards_1795943803385.jpg';
import heroSignageStickers from '../src/assets/images/hero_signage_stickers_1795943805675.jpg';
import heroLuxuryPackaging from '../src/assets/images/hero_luxury_packaging_1795943805969.jpg';

interface HeroProps {
  lang: Lang;
  setPage: (p: string) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  onOpenQuoteModal?: () => void;
  siteConfig?: SiteConfig;
}

const Hero: React.FC<HeroProps> = ({ lang, setPage, onOpenQuoteModal, siteConfig }) => {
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

  const showcaseCards = [
    {
      id: 'commercial-printing',
      image: heroCommercialPrinting,
      icon: 'fa-newspaper',
      title: t('hero.feature1Title', lang),
      desc: t('hero.feature1Desc', lang),
      eager: true,
    },
    {
      id: 'business-cards',
      image: heroBusinessCards,
      icon: 'fa-id-card',
      title: t('hero.feature2Title', lang),
      desc: t('hero.feature2Desc', lang),
      eager: true,
    },
    {
      id: 'signage-stickers',
      image: heroSignageStickers,
      icon: 'fa-sign-hanging',
      title: t('hero.feature3Title', lang),
      desc: t('hero.feature3Desc', lang),
      eager: false,
    },
    {
      id: 'luxury-packaging',
      image: heroLuxuryPackaging,
      icon: 'fa-box-open',
      title: t('hero.feature4Title', lang),
      desc: t('hero.feature4Desc', lang),
      eager: false,
    },
  ];

  return (
    <div className="w-full font-sans">
      {/* Slim Dismissible Seasonal Promotional Strip (Auto Seasons & Occasions) */}
      {!isBannerDismissed && (
        <div className="bg-gradient-to-r from-orange-600 via-orange-600 to-amber-600 text-white py-2 px-3 sm:px-5 lg:px-8 relative overflow-hidden z-30 border-b border-orange-700/30">
          <div className="w-full max-w-[1680px] mx-auto flex flex-col sm:flex-row justify-between items-center gap-2 text-center sm:text-start">
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-center sm:justify-start gap-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-amber-200 whitespace-nowrap shrink-0">
                <i className={`fas ${seasonalBar.icon} text-[11px]`}></i>
                <span>{topBadge}</span>
              </span>
              <span className="hidden sm:inline text-orange-200/60" aria-hidden="true">·</span>
              <span className="tracking-tight text-[11px] md:text-xs font-semibold text-white/95 line-clamp-1">
                {topAnnouncement}
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="hidden lg:inline text-[11px] font-medium text-amber-100/90 whitespace-nowrap">
                {topStatusPill}
              </span>
              <button
                type="button"
                onClick={() => setPage('shop')}
                className="text-white hover:text-amber-200 text-[11px] font-extrabold underline underline-offset-4 cursor-pointer whitespace-nowrap shrink-0 transition"
              >
                {topLinkText}
              </button>
              <button
                type="button"
                onClick={handleDismissBanner}
                aria-label={tr('إغلاق الشريط', 'Kapat', 'Dismiss banner', lang)}
                className="w-6 h-6 rounded-md text-white/80 hover:text-white hover:bg-black/15 flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <i className="fas fa-times text-[10px]"></i>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hero Body Section - Clean Minimalist White & Warm Brand Orange */}
      <div
        className="bg-gradient-to-b from-orange-50/45 via-white to-slate-50/60 text-slate-900 py-10 md:py-16 relative overflow-hidden border-b border-slate-200/80"
        style={
          hero.bgImageUrl
            ? {
                backgroundImage: `linear-gradient(to bottom, rgba(255, 255, 255, 0.94), rgba(255, 255, 255, 0.98)), url(${hero.bgImageUrl})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center'
              }
            : undefined
        }
      >
        <div className="absolute top-0 right-0 w-96 h-96 bg-orange-500/5 rounded-full filter blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-amber-500/5 rounded-full filter blur-3xl pointer-events-none" />

        <div className="w-full max-w-[1680px] mx-auto px-3 sm:px-5 lg:px-8 flex flex-col lg:flex-row items-center justify-between gap-10 lg:gap-12 xl:gap-16 relative z-10">
          {/* Left Column: Heading, Value Prop, CTAs */}
          <div className="lg:w-[48%] text-center lg:text-start space-y-6">
            <p className="text-xs font-extrabold text-orange-700 tracking-wide">
              {tagline}
            </p>

            <h1 className="text-2xl sm:text-3xl lg:text-[2.6rem] xl:text-[2.85rem] font-extrabold leading-[1.4] tracking-normal text-slate-900 [text-wrap:balance]">
              <span className="block">{titleMain}</span>
              <span className="block mt-1.5 sm:mt-2 pb-1 bg-gradient-to-r from-orange-600 via-amber-600 to-orange-500 bg-clip-text text-transparent">
                {titleGradient}
              </span>
            </h1>

            <p className="text-sm sm:text-base lg:text-[17px] text-slate-600 max-w-2xl mx-auto lg:mx-0 leading-relaxed font-normal">
              {subtitle}
            </p>

            {/* CTAs */}
            <div className="flex flex-col sm:flex-row gap-3.5 justify-center lg:justify-start pt-2">
              <Button
                size="lg"
                onClick={() => setPage('shop')}
                className="bg-orange-600 hover:bg-orange-700 text-white font-extrabold shadow-md shadow-orange-600/20 cursor-pointer rounded-xl px-6 py-3 text-sm flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <i className="fas fa-shopping-bag text-sm text-white" />
                <span>{primaryBtnText}</span>
              </Button>

              <Button
                size="lg"
                type="button"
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
                className="bg-white hover:bg-orange-50 text-orange-700 font-extrabold border border-orange-300 cursor-pointer shadow-2xs rounded-xl px-6 py-3 text-sm flex items-center justify-center gap-2 transition whitespace-nowrap"
              >
                <span>{secondaryBtnText}</span>
              </Button>
            </div>

            {/* Quick Metrics */}
            <div className="grid grid-cols-3 gap-4 pt-5 border-t border-slate-200/80 text-center lg:text-start max-w-xl mx-auto lg:mx-0">
              <div>
                <div className="text-lg sm:text-xl font-black text-slate-900 tabular-nums">{stat1Val}</div>
                <div className="text-[11px] font-medium text-slate-500">{stat1Lbl}</div>
              </div>
              <div>
                <div className="text-lg sm:text-xl font-black text-orange-600 tabular-nums">{stat2Val}</div>
                <div className="text-[11px] font-medium text-slate-500">{stat2Lbl}</div>
              </div>
              <div>
                <div className="text-lg sm:text-xl font-black text-amber-600 tabular-nums">{stat3Val}</div>
                <div className="text-[11px] font-medium text-slate-500">{stat3Lbl}</div>
              </div>
            </div>
          </div>

          {/* Right Column: Bespoke Studio Showcase Cards */}
          <div className="lg:w-[52%] w-full">
            <div className="grid grid-cols-2 gap-3.5 sm:gap-4 lg:gap-5 w-full">
              {showcaseCards.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setPage('shop')}
                  className="group relative bg-white border border-slate-200/90 hover:border-orange-500/70 shadow-xs hover:shadow-md overflow-hidden rounded-2xl flex flex-col justify-between text-start cursor-pointer transition-all duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                >
                  <div className="relative h-28 sm:h-36 lg:h-40 w-full overflow-hidden bg-slate-100 flex items-center justify-center">
                    <img
                      src={card.image}
                      alt={card.title}
                      width={800}
                      height={600}
                      fetchPriority={card.eager ? 'high' : 'auto'}
                      className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                      loading={card.eager ? 'eager' : 'lazy'}
                      decoding="async"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/55 via-slate-900/10 to-transparent pointer-events-none" />
                    <span className="absolute top-2.5 rtl:right-2.5 ltr:left-2.5 w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-white/95 border border-slate-200/80 text-orange-600 flex items-center justify-center text-xs sm:text-sm shadow-xs z-10">
                      <i className={`fas ${card.icon}`} />
                    </span>
                  </div>
                  <CardContent className="p-3 sm:p-3.5 bg-white border-t border-slate-100 w-full">
                    <h3 className="font-extrabold text-slate-900 text-xs sm:text-sm mb-1 line-clamp-1 group-hover:text-orange-600 transition-colors duration-200">
                      {card.title}
                    </h3>
                    <p className="text-[11px] sm:text-xs text-slate-600 leading-snug line-clamp-2">
                      {card.desc}
                    </p>
                  </CardContent>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default React.memo(Hero);
