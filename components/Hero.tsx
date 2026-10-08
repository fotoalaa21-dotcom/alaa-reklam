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

  const subtitle = isAr
    ? (hero.subtitleAr || t('hero.subtitle', lang))
    : isEn
    ? t('hero.subtitle', lang)
    : (hero.subtitleTr || t('hero.subtitle', lang));

  const primaryBtnText = isAr 
    ? (hero.primaryButtonTextAr || t('hero.primaryBtn', lang)) 
    : isEn 
    ? t('hero.primaryBtn', lang) 
    : (hero.primaryButtonTextTr || t('hero.primaryBtn', lang));

  const secondaryBtnText = isAr 
    ? (hero.secondaryButtonTextAr || t('hero.secondaryBtn', lang)) 
    : isEn 
    ? t('hero.secondaryBtn', lang) 
    : (hero.secondaryButtonTextTr || t('hero.secondaryBtn', lang));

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

      {/* Hero Body Section */}
      <div
        className="bg-slate-900 text-white py-12 md:py-20 relative overflow-hidden"
        style={
          hero.bgImageUrl
            ? {
                backgroundImage: `linear-gradient(to bottom, rgba(15, 23, 42, 0.92), rgba(15, 23, 42, 0.96)), url(${hero.bgImageUrl})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center'
              }
            : undefined
        }
      >
        {/* Background Subtle Gradient Blobs */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-orange-500/10 rounded-full filter blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-amber-500/10 rounded-full filter blur-3xl pointer-events-none" />

        <div className="container mx-auto max-w-7xl px-4 flex flex-col lg:flex-row items-center gap-10 md:gap-14 relative z-10">
          {/* Left Column: Heading, Value Prop, CTAs */}
          <div className="lg:w-1/2 text-center lg:text-start space-y-6">
            <div className="inline-flex items-center gap-2 bg-orange-500/10 border border-orange-500/30 px-3.5 py-1.5 rounded-full text-orange-300 text-xs font-bold backdrop-blur-md">
              <span className="w-2 h-2 rounded-full bg-orange-400 animate-ping" />
              <span>{tagline}</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black leading-tight tracking-tight text-white">
              {titleMain}{' '}
              <br className="hidden sm:inline" />
              <span className="bg-gradient-to-r from-orange-400 via-amber-300 to-orange-200 bg-clip-text text-transparent">
                {titleGradient}
              </span>
            </h1>

            <p className="text-sm sm:text-base text-slate-300 max-w-xl mx-auto lg:mx-0 leading-relaxed font-normal">
              {subtitle}
            </p>

            {/* CTAs */}
            <div className="flex flex-col sm:flex-row gap-3.5 justify-center lg:justify-start pt-2">
              <Button
                size="lg"
                onClick={() => setPage('shop')}
                className="shadow-lg shadow-orange-500/25 hover:shadow-orange-500/40 cursor-pointer"
              >
                <i className="fas fa-shopping-bag text-base" />
                <span>{primaryBtnText}</span>
              </Button>

              <Button
                variant="dark"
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
                className="hover:border-orange-500/50 cursor-pointer"
              >
                <i className="fas fa-calculator text-orange-400 text-base" />
                <span>{secondaryBtnText}</span>
              </Button>
            </div>

            {/* Quick Metrics */}
            <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-800 text-center lg:text-start max-w-lg mx-auto lg:mx-0">
              <div>
                <div className="text-lg sm:text-xl font-black text-white">{stat1Val}</div>
                <div className="text-[11px] font-medium text-slate-400">{stat1Lbl}</div>
              </div>
              <div>
                <div className="text-lg sm:text-xl font-black text-orange-400">{stat2Val}</div>
                <div className="text-[11px] font-medium text-slate-400">{stat2Lbl}</div>
              </div>
              <div>
                <div className="text-lg sm:text-xl font-black text-amber-400">{stat3Val}</div>
                <div className="text-[11px] font-medium text-slate-400">{stat3Lbl}</div>
              </div>
            </div>
          </div>

          {/* Right Column: High-End Visual Image Showcase Cards (Display Only - Static Magical Cards) */}
          <div className="lg:w-1/2 w-full">
            <div className="grid grid-cols-2 gap-3 sm:gap-4 max-w-lg mx-auto">
              {/* Feature 1: Commercial & Corporate Printing (بروشورات ومطبوعات ورقية) */}
              <div 
                className="group relative bg-slate-800/90 border border-slate-700/80 hover:border-orange-500/60 shadow-2xl overflow-hidden rounded-2xl flex flex-col justify-between select-none cursor-default transition-all duration-500 hover:-translate-y-1 hover:shadow-orange-500/20"
              >
                {/* Magical Light Shimmer Beam */}
                <div className="absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-in-out bg-gradient-to-r from-transparent via-white/15 to-transparent pointer-events-none z-20" />

                <div className="relative h-24 sm:h-28 md:h-32 w-full overflow-hidden bg-slate-950 flex items-center justify-center">
                  <img
                    src="https://images.unsplash.com/photo-1562654501-a0ccc0fc3fb1?auto=format&fit=crop&w=800&q=80"
                    alt={t('hero.feature1Title', lang)}
                    className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-110"
                    loading="eager"
                    decoding="async"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/30 to-transparent pointer-events-none" />
                  <span className="absolute top-2 rtl:right-2 ltr:left-2 w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-slate-900/90 border border-orange-500/40 text-orange-400 flex items-center justify-center text-xs sm:text-sm shadow-md backdrop-blur-md z-10 transition-transform duration-500 group-hover:scale-110 group-hover:rotate-3">
                    <i className="fas fa-newspaper" />
                  </span>
                  {/* Subtle Sparkle Badge */}
                  <div className="absolute bottom-2 ltr:right-2 rtl:left-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-slate-950/85 backdrop-blur-md px-2 py-0.5 rounded-full border border-orange-500/30 text-[9px] font-bold text-orange-300 flex items-center gap-1 pointer-events-none z-10">
                    <i className="fas fa-sparkles text-[8px]" />
                    <span>{lang === 'ar' ? 'طباعة أوفست' : 'Ofset Baskı'}</span>
                  </div>
                </div>
                <CardContent className="p-2.5 sm:p-3.5 bg-slate-900/95 border-t border-slate-800 transition-colors duration-300 group-hover:bg-slate-900">
                  <h3 className="font-extrabold text-white text-xs sm:text-sm mb-1 line-clamp-1 group-hover:text-orange-300 transition-colors duration-300">
                    {t('hero.feature1Title', lang)}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-300 leading-snug sm:leading-relaxed line-clamp-2">
                    {t('hero.feature1Desc', lang)}
                  </p>
                </CardContent>
              </div>

              {/* Feature 2: Business Cards (كروت فيزيت وبطاقات أعمال) */}
              <div 
                className="group relative bg-slate-800/90 border border-slate-700/80 hover:border-amber-500/60 shadow-2xl overflow-hidden rounded-2xl flex flex-col justify-between select-none cursor-default transition-all duration-500 hover:-translate-y-1 hover:shadow-amber-500/20"
              >
                {/* Magical Light Shimmer Beam */}
                <div className="absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-in-out bg-gradient-to-r from-transparent via-white/15 to-transparent pointer-events-none z-20" />

                <div className="relative h-24 sm:h-28 md:h-32 w-full overflow-hidden bg-slate-950 flex items-center justify-center">
                  <img
                    src="https://images.unsplash.com/photo-1589073860477-94e8a8b13972?auto=format&fit=crop&w=800&q=80"
                    alt={t('hero.feature2Title', lang)}
                    className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-110"
                    loading="eager"
                    decoding="async"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/30 to-transparent pointer-events-none" />
                  <span className="absolute top-2 rtl:right-2 ltr:left-2 w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-slate-900/90 border border-amber-500/40 text-amber-400 flex items-center justify-center text-xs sm:text-sm shadow-md backdrop-blur-md z-10 transition-transform duration-500 group-hover:scale-110 group-hover:rotate-3">
                    <i className="fas fa-id-card" />
                  </span>
                  {/* Subtle Sparkle Badge */}
                  <div className="absolute bottom-2 ltr:right-2 rtl:left-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-slate-950/85 backdrop-blur-md px-2 py-0.5 rounded-full border border-amber-500/30 text-[9px] font-bold text-amber-300 flex items-center gap-1 pointer-events-none z-10">
                    <i className="fas fa-sparkles text-[8px]" />
                    <span>{lang === 'ar' ? 'سلوفان فاخر' : 'Lüks Selefon'}</span>
                  </div>
                </div>
                <CardContent className="p-2.5 sm:p-3.5 bg-slate-900/95 border-t border-slate-800 transition-colors duration-300 group-hover:bg-slate-900">
                  <h3 className="font-extrabold text-white text-xs sm:text-sm mb-1 line-clamp-1 group-hover:text-amber-300 transition-colors duration-300">
                    {t('hero.feature2Title', lang)}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-300 leading-snug sm:leading-relaxed line-clamp-2">
                    {t('hero.feature2Desc', lang)}
                  </p>
                </CardContent>
              </div>

              {/* Feature 3: Posters, Stickers & Vinyl (ملصقات وستيكرات ورول أب) */}
              <div 
                className="group relative bg-slate-800/90 border border-slate-700/80 hover:border-emerald-500/60 shadow-2xl overflow-hidden rounded-2xl flex flex-col justify-between select-none cursor-default transition-all duration-500 hover:-translate-y-1 hover:shadow-emerald-500/20"
              >
                {/* Magical Light Shimmer Beam */}
                <div className="absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-in-out bg-gradient-to-r from-transparent via-white/15 to-transparent pointer-events-none z-20" />

                <div className="relative h-24 sm:h-28 md:h-32 w-full overflow-hidden bg-slate-950 flex items-center justify-center">
                  <img
                    src="https://images.unsplash.com/photo-1572044162444-ad60f128bdea?auto=format&fit=crop&w=800&q=80"
                    alt={t('hero.feature3Title', lang)}
                    className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-110"
                    loading="eager"
                    decoding="async"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/30 to-transparent pointer-events-none" />
                  <span className="absolute top-2 rtl:right-2 ltr:left-2 w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-slate-900/90 border border-emerald-500/40 text-emerald-400 flex items-center justify-center text-xs sm:text-sm shadow-md backdrop-blur-md z-10 transition-transform duration-500 group-hover:scale-110 group-hover:rotate-3">
                    <i className="fas fa-tags" />
                  </span>
                  {/* Subtle Sparkle Badge */}
                  <div className="absolute bottom-2 ltr:right-2 rtl:left-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-slate-950/85 backdrop-blur-md px-2 py-0.5 rounded-full border border-emerald-500/30 text-[9px] font-bold text-emerald-300 flex items-center gap-1 pointer-events-none z-10">
                    <i className="fas fa-sparkles text-[8px]" />
                    <span>{lang === 'ar' ? 'قص ليزري' : 'Lazer Kesim'}</span>
                  </div>
                </div>
                <CardContent className="p-2.5 sm:p-3.5 bg-slate-900/95 border-t border-slate-800 transition-colors duration-300 group-hover:bg-slate-900">
                  <h3 className="font-extrabold text-white text-xs sm:text-sm mb-1 line-clamp-1 group-hover:text-emerald-300 transition-colors duration-300">
                    {t('hero.feature3Title', lang)}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-300 leading-snug sm:leading-relaxed line-clamp-2">
                    {t('hero.feature3Desc', lang)}
                  </p>
                </CardContent>
              </div>

              {/* Feature 4: Packaging & Luxury Boxes (علب وتغليف منتجات) */}
              <div 
                className="group relative bg-slate-800/90 border border-slate-700/80 hover:border-cyan-500/60 shadow-2xl overflow-hidden rounded-2xl flex flex-col justify-between select-none cursor-default transition-all duration-500 hover:-translate-y-1 hover:shadow-cyan-500/20"
              >
                {/* Magical Light Shimmer Beam */}
                <div className="absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-in-out bg-gradient-to-r from-transparent via-white/15 to-transparent pointer-events-none z-20" />

                <div className="relative h-24 sm:h-28 md:h-32 w-full overflow-hidden bg-slate-950 flex items-center justify-center">
                  <img
                    src="https://images.unsplash.com/photo-1549465220-1a8b9238cd48?auto=format&fit=crop&w=800&q=80"
                    alt={t('hero.feature4Title', lang)}
                    className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-110"
                    loading="eager"
                    decoding="async"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/30 to-transparent pointer-events-none" />
                  <span className="absolute top-2 rtl:right-2 ltr:left-2 w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-slate-900/90 border border-cyan-500/40 text-cyan-400 flex items-center justify-center text-xs sm:text-sm shadow-md backdrop-blur-md z-10 transition-transform duration-500 group-hover:scale-110 group-hover:rotate-3">
                    <i className="fas fa-box-open" />
                  </span>
                  {/* Subtle Sparkle Badge */}
                  <div className="absolute bottom-2 ltr:right-2 rtl:left-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-slate-950/85 backdrop-blur-md px-2 py-0.5 rounded-full border border-cyan-500/30 text-[9px] font-bold text-cyan-300 flex items-center gap-1 pointer-events-none z-10">
                    <i className="fas fa-sparkles text-[8px]" />
                    <span>{lang === 'ar' ? 'علب وأكياس فاخرة' : 'Özel Ambalaj'}</span>
                  </div>
                </div>
                <CardContent className="p-2.5 sm:p-3.5 bg-slate-900/95 border-t border-slate-800 transition-colors duration-300 group-hover:bg-slate-900">
                  <h3 className="font-extrabold text-white text-xs sm:text-sm mb-1 line-clamp-1 group-hover:text-cyan-300 transition-colors duration-300">
                    {t('hero.feature4Title', lang)}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-300 leading-snug sm:leading-relaxed line-clamp-2">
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

