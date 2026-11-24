import React, { useState } from 'react';
import { Lang, SiteConfig } from '../types';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Card, CardContent } from './ui/card';
import { DEFAULT_SITE_CONFIG } from '../firebaseService';
import { t, tr } from '../translations';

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

  const topBadge = isAr 
    ? (hero.topBadgeAr || t('hero.topBadge', lang)) 
    : isEn 
    ? t('hero.topBadge', lang) 
    : (hero.topBadgeTr || t('hero.topBadge', lang));

  const topAnnouncement = isAr
    ? (hero.topAnnouncementAr || t('hero.topAnnouncement', lang))
    : isEn
    ? t('hero.topAnnouncement', lang)
    : (hero.topAnnouncementTr || t('hero.topAnnouncement', lang));

  const topLinkText = isAr 
    ? (hero.topLinkTextAr || t('hero.topLinkText', lang)) 
    : isEn 
    ? t('hero.topLinkText', lang) 
    : (hero.topLinkTextTr || t('hero.topLinkText', lang));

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

  return (
    <div className="w-full font-sans">
      {/* Top Promotional Announcement Strip */}
      <div className="bg-gradient-to-r from-orange-600 via-amber-600 to-orange-700 text-white py-2 px-4 shadow-inner relative overflow-hidden z-30">
        <div className="container mx-auto max-w-7xl flex flex-col sm:flex-row justify-between items-center gap-2.5 text-center sm:text-start">
          <div className="flex flex-col sm:flex-row items-center gap-2.5">
            <Badge variant="amber" className="text-[10px] uppercase tracking-wider py-0.5">
              {topBadge}
            </Badge>
            <span className="tracking-tight text-[11px] md:text-xs font-bold text-orange-50">
              {topAnnouncement}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Badge variant="secondary" className="bg-black/20 text-amber-200 border-none text-[10px]">
              {t('hero.countdownBadge', lang)}
            </Badge>
            <Button
              variant="link"
              size="sm"
              onClick={() => setPage('shop')}
              className="text-white hover:text-amber-200 p-0 h-auto text-[11px] font-black uppercase cursor-pointer"
            >
              {topLinkText}
            </Button>
          </div>
        </div>
      </div>

      {/* Hero Body Section - Clean Minimalist White & Trendyol Orange */}
      <div
        className="bg-gradient-to-b from-orange-50/50 via-white to-slate-50/60 text-slate-900 py-12 md:py-20 relative overflow-hidden border-b border-slate-200/80"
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
        {/* Background Subtle Gradient Blobs */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-orange-500/5 rounded-full filter blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-amber-500/5 rounded-full filter blur-3xl pointer-events-none" />

        <div className="container mx-auto max-w-7xl px-4 flex flex-col lg:flex-row items-center gap-10 md:gap-14 relative z-10">
          {/* Left Column: Heading, Value Prop, CTAs */}
          <div className="lg:w-1/2 text-center lg:text-start space-y-6">
            <div className="inline-flex items-center gap-2 bg-orange-100/80 border border-orange-200/90 px-3.5 py-1.5 rounded-full text-orange-800 text-xs font-bold backdrop-blur-md">
              <span className="w-1.5 h-1.5 rounded-full bg-orange-600" />
              <span>{tagline}</span>
            </div>

            <h1 className="text-2xl sm:text-3xl lg:text-[2.35rem] font-extrabold leading-[1.55] sm:leading-[1.5] tracking-normal text-slate-900">
              <span className="block">{titleMain}</span>
              <span className="block mt-1.5 sm:mt-2 pb-1 bg-gradient-to-r from-orange-600 via-amber-600 to-orange-500 bg-clip-text text-transparent">
                {titleGradient}
              </span>
            </h1>

            <p className="text-sm sm:text-base text-slate-600 max-w-xl mx-auto lg:mx-0 leading-relaxed font-normal">
              {subtitle}
            </p>

            {/* CTAs */}
            <div className="flex flex-col sm:flex-row gap-3.5 justify-center lg:justify-start pt-2">
              <Button
                size="lg"
                onClick={() => setPage('shop')}
                className="bg-orange-600 hover:bg-orange-700 text-white font-extrabold shadow-md shadow-orange-600/20 cursor-pointer rounded-2xl px-6 py-3 text-sm flex items-center justify-center gap-2"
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
                className="bg-white hover:bg-orange-50 text-orange-600 font-extrabold border-2 border-orange-500/80 cursor-pointer shadow-xs rounded-2xl px-6 py-3 text-sm flex items-center justify-center gap-2 transition"
              >
                <span>{secondaryBtnText}</span>
              </Button>
            </div>

            {/* Quick Metrics */}
            <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-200/80 text-center lg:text-start max-w-lg mx-auto lg:mx-0">
              <div>
                <div className="text-lg sm:text-xl font-black text-slate-900">{stat1Val}</div>
                <div className="text-[11px] font-medium text-slate-500">{stat1Lbl}</div>
              </div>
              <div>
                <div className="text-lg sm:text-xl font-black text-orange-600">{stat2Val}</div>
                <div className="text-[11px] font-medium text-slate-500">{stat2Lbl}</div>
              </div>
              <div>
                <div className="text-lg sm:text-xl font-black text-amber-600">{stat3Val}</div>
                <div className="text-[11px] font-medium text-slate-500">{stat3Lbl}</div>
              </div>
            </div>
          </div>

          {/* Right Column: High-End Visual Image Showcase Cards */}
          <div className="lg:w-1/2 w-full">
            <div className="grid grid-cols-2 gap-3 sm:gap-4 max-w-lg mx-auto">
              {/* Feature 1: Commercial & Corporate Printing */}
              <div 
                className="group relative bg-white border border-slate-200/90 hover:border-orange-500/70 shadow-sm hover:shadow-md overflow-hidden rounded-2xl flex flex-col justify-between select-none cursor-default transition-all duration-300 hover:-translate-y-1"
              >
                <div className="relative h-24 sm:h-28 md:h-32 w-full overflow-hidden bg-slate-100 flex items-center justify-center">
                  <img
                    src="https://images.unsplash.com/photo-1562654501-a0ccc0fc3fb1?auto=format&fit=crop&w=800&q=80"
                    alt={t('hero.feature1Title', lang)}
                    width={800}
                    height={512}
                    fetchPriority="high"
                    className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                    loading="eager"
                    decoding="async"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-slate-900/10 to-transparent pointer-events-none" />
                  <span className="absolute top-2 rtl:right-2 ltr:left-2 w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-white/95 border border-slate-200/80 text-orange-600 flex items-center justify-center text-xs sm:text-sm shadow-sm z-10">
                    <i className="fas fa-newspaper" />
                  </span>
                </div>
                <CardContent className="p-2.5 sm:p-3.5 bg-white border-t border-slate-100">
                  <h3 className="font-extrabold text-slate-900 text-xs sm:text-sm mb-1 line-clamp-1 group-hover:text-orange-600 transition-colors duration-300">
                    {t('hero.feature1Title', lang)}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-600 leading-snug line-clamp-2">
                    {t('hero.feature1Desc', lang)}
                  </p>
                </CardContent>
              </div>

              {/* Feature 2: Business Cards */}
              <div 
                className="group relative bg-white border border-slate-200/90 hover:border-orange-500/70 shadow-sm hover:shadow-md overflow-hidden rounded-2xl flex flex-col justify-between select-none cursor-default transition-all duration-300 hover:-translate-y-1"
              >
                <div className="relative h-24 sm:h-28 md:h-32 w-full overflow-hidden bg-slate-100 flex items-center justify-center">
                  <img
                    src="https://images.unsplash.com/photo-1606857521015-7f9fcf423740?auto=format&fit=crop&w=800&q=80"
                    alt={t('hero.feature2Title', lang)}
                    width={800}
                    height={512}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = 'https://images.unsplash.com/photo-1586281380349-632531db7ed4?auto=format&fit=crop&w=800&q=80';
                    }}
                    className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                    loading="eager"
                    decoding="async"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-slate-900/10 to-transparent pointer-events-none" />
                  <span className="absolute top-2 rtl:right-2 ltr:left-2 w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-white/95 border border-slate-200/80 text-orange-600 flex items-center justify-center text-xs sm:text-sm shadow-sm z-10">
                    <i className="fas fa-id-card" />
                  </span>
                </div>
                <CardContent className="p-2.5 sm:p-3.5 bg-white border-t border-slate-100">
                  <h3 className="font-extrabold text-slate-900 text-xs sm:text-sm mb-1 line-clamp-1 group-hover:text-orange-600 transition-colors duration-300">
                    {t('hero.feature2Title', lang)}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-600 leading-snug line-clamp-2">
                    {t('hero.feature2Desc', lang)}
                  </p>
                </CardContent>
              </div>

              {/* Feature 3: Posters, Stickers & Vinyl */}
              <div 
                className="group relative bg-white border border-slate-200/90 hover:border-orange-500/70 shadow-sm hover:shadow-md overflow-hidden rounded-2xl flex flex-col justify-between select-none cursor-default transition-all duration-300 hover:-translate-y-1"
              >
                <div className="relative h-24 sm:h-28 md:h-32 w-full overflow-hidden bg-slate-100 flex items-center justify-center">
                  <img
                    src="https://images.unsplash.com/photo-1572044162444-ad60f128bdea?auto=format&fit=crop&w=800&q=80"
                    alt={t('hero.feature3Title', lang)}
                    width={800}
                    height={512}
                    className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-slate-900/10 to-transparent pointer-events-none" />
                  <span className="absolute top-2 rtl:right-2 ltr:left-2 w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-white/95 border border-slate-200/80 text-orange-600 flex items-center justify-center text-xs sm:text-sm shadow-sm z-10">
                    <i className="fas fa-tags" />
                  </span>
                </div>
                <CardContent className="p-2.5 sm:p-3.5 bg-white border-t border-slate-100">
                  <h3 className="font-extrabold text-slate-900 text-xs sm:text-sm mb-1 line-clamp-1 group-hover:text-orange-600 transition-colors duration-300">
                    {t('hero.feature3Title', lang)}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-600 leading-snug line-clamp-2">
                    {t('hero.feature3Desc', lang)}
                  </p>
                </CardContent>
              </div>

              {/* Feature 4: Packaging & Luxury Boxes */}
              <div 
                className="group relative bg-white border border-slate-200/90 hover:border-orange-500/70 shadow-sm hover:shadow-md overflow-hidden rounded-2xl flex flex-col justify-between select-none cursor-default transition-all duration-300 hover:-translate-y-1"
              >
                <div className="relative h-24 sm:h-28 md:h-32 w-full overflow-hidden bg-slate-100 flex items-center justify-center">
                  <img
                    src="https://images.unsplash.com/photo-1549465220-1a8b9238cd48?auto=format&fit=crop&w=800&q=80"
                    alt={t('hero.feature4Title', lang)}
                    width={800}
                    height={512}
                    className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-slate-900/10 to-transparent pointer-events-none" />
                  <span className="absolute top-2 rtl:right-2 ltr:left-2 w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-white/95 border border-slate-200/80 text-orange-600 flex items-center justify-center text-xs sm:text-sm shadow-sm z-10">
                    <i className="fas fa-box-open" />
                  </span>
                </div>
                <CardContent className="p-2.5 sm:p-3.5 bg-white border-t border-slate-100">
                  <h3 className="font-extrabold text-slate-900 text-xs sm:text-sm mb-1 line-clamp-1 group-hover:text-orange-600 transition-colors duration-300">
                    {t('hero.feature4Title', lang)}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-600 leading-snug line-clamp-2">
                    {t('hero.feature4Desc', lang)}
                  </p>
                </CardContent>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default React.memo(Hero);

