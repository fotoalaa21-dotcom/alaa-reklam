
import React, { useState, useEffect } from 'react';
import { Lang, Product, CartItem, SiteConfig, User } from '../types';
import { CATEGORIES, OFFICIAL_UMBRELLAS, TESTIMONIALS, CONTACT_INFO, PRODUCTS_DB } from '../constants';
import ProductCard from './ProductCard';
import { DEFAULT_SITE_CONFIG, saveReviewToFirestore, signInWithGoogleAuth, StoredProductReview } from '../firebaseService';
import { getCategoryName } from '../src/utils/translations';
import { useSiteConfig } from '../SiteConfigContext';
import { getCategoryUrl, isModifiedClick } from '../utils/urlRoutes';
import { getActiveSeasonalPromo } from '../utils/seasonalPromoEngine';
import { getAllCachedStoreReviews, getCuratedStoreTestimonials, startGlobalReviewsSync } from '../ratings';
import { getOptimizedImageUrl, getResponsiveImageSrcSet } from '../utils/cloudinary';
import { getProductDefaultImage, NO_IMAGE_PLACEHOLDER_SVG } from '../utils/productImageHelper';
import { auth } from '../firebase';

import { useHorizontalScrollArrows } from '../hooks/useDraggableScroll';

interface HomeWidgetsProps {
  lang: Lang;
  onCategoryClick: (id: number) => void;
}

interface NeonCategoryCircleItem {
  id: string;
  targetCatId: number;
  titleAr: string;
  titleTr: string;
  titleEn: string;
  accentTone: 'orange' | 'amber' | 'deepOrange';
  renderIllustration: () => React.ReactNode;
}

const BRAND_CATEGORY_CIRCLES: NeonCategoryCircleItem[] = [
  {
    id: 'signage-billboards',
    targetCatId: -1,
    titleAr: 'لوحات إعلانية',
    titleTr: 'Tabelalar',
    titleEn: 'Signage & Billboards',
    accentTone: 'orange',
    renderIllustration: () => (
      <svg viewBox="0 0 120 100" className="w-16 h-14 sm:w-20 sm:h-16 drop-shadow-[0_4px_8px_rgba(234,88,12,0.18)]">
        <defs>
          <linearGradient id="brBillboardScreen" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ea580c" />
            <stop offset="55%" stopColor="#f97316" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
        </defs>
        <circle cx="38" cy="16" r="2.2" fill="#f59e0b" />
        <circle cx="62" cy="14" r="2.2" fill="#f59e0b" />
        <circle cx="86" cy="12" r="2.2" fill="#f59e0b" />
        <line x1="38" y1="16" x2="38" y2="24" stroke="#64748b" strokeWidth="1.8" />
        <line x1="62" y1="14" x2="62" y2="22" stroke="#64748b" strokeWidth="1.8" />
        <line x1="86" y1="12" x2="86" y2="20" stroke="#64748b" strokeWidth="1.8" />
        <polygon points="22,24 98,18 98,64 22,70" fill="#1e293b" stroke="#ea580c" strokeWidth="2.5" />
        <polygon points="27,28 93,22 93,60 27,66" fill="url(#brBillboardScreen)" />
        <polygon points="56,59 93,34 93,60 27,66" fill="#fde68a" opacity="0.35" />
        <line x1="35" y1="40" x2="68" y2="37" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
        <line x1="35" y1="49" x2="54" y2="47" stroke="#ffedd5" strokeWidth="2" strokeLinecap="round" />
        <rect x="36" y="69" width="5" height="15" rx="1" fill="#475569" />
        <rect x="58" y="67" width="5" height="17" rx="1" fill="#475569" />
        <rect x="80" y="65" width="5" height="19" rx="1" fill="#475569" />
      </svg>
    ),
  },
  {
    id: 'business-cards',
    targetCatId: 9,
    titleAr: 'كروت وبطاقات',
    titleTr: 'Kartvizitler',
    titleEn: 'Business Cards',
    accentTone: 'amber',
    renderIllustration: () => (
      <svg viewBox="0 0 120 100" className="w-16 h-14 sm:w-20 sm:h-16 drop-shadow-[0_4px_8px_rgba(234,88,12,0.18)]">
        <defs>
          <linearGradient id="brGoldCard" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fde68a" />
            <stop offset="50%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#ea580c" />
          </linearGradient>
          <linearGradient id="brDarkCard" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#4c1d95" />
            <stop offset="100%" stopColor="#2e1065" />
          </linearGradient>
        </defs>
        <g transform="translate(65, 58) rotate(-22)">
          <rect x="-26" y="-15" width="52" height="30" rx="4" fill="#ffffff" stroke="#fdba74" strokeWidth="1.5" />
          <line x1="-18" y1="-5" x2="8" y2="-5" stroke="#ea580c" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="-18" y1="2" x2="14" y2="2" stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="-18" y1="7" x2="4" y2="7" stroke="#cbd5e1" strokeWidth="1.5" strokeLinecap="round" />
        </g>
        <g transform="translate(46, 40) rotate(-26)">
          <rect x="-28" y="-16" width="56" height="32" rx="4" fill="url(#brDarkCard)" stroke="#f59e0b" strokeWidth="1.2" />
          <path d="M0 -16 L28 -16 L28 16 L-10 16 Z" fill="url(#brGoldCard)" />
          <line x1="-20" y1="-4" x2="-2" y2="-4" stroke="#fde68a" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="-20" y1="3" x2="-6" y2="3" stroke="#e2e8f0" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      </svg>
    ),
  },
  {
    id: 'paper-corporate',
    targetCatId: -3,
    titleAr: 'مطبوعات ورقية',
    titleTr: 'Kurumsal Matbaa',
    titleEn: 'Paper Printing',
    accentTone: 'deepOrange',
    renderIllustration: () => (
      <svg viewBox="0 0 120 100" className="w-16 h-14 sm:w-20 sm:h-16 drop-shadow-[0_4px_8px_rgba(234,88,12,0.18)]">
        <defs>
          <linearGradient id="brPrinterBody" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f8fafc" />
            <stop offset="50%" stopColor="#cbd5e1" />
            <stop offset="100%" stopColor="#64748b" />
          </linearGradient>
          <linearGradient id="brPrintSheet" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fff7ed" />
            <stop offset="45%" stopColor="#fb923c" />
            <stop offset="100%" stopColor="#ea580c" />
          </linearGradient>
        </defs>
        <rect x="28" y="14" width="64" height="18" rx="4" fill="#1e293b" />
        <rect x="16" y="28" width="88" height="32" rx="7" fill="url(#brPrinterBody)" stroke="#94a3b8" strokeWidth="1" />
        <rect x="22" y="34" width="76" height="10" rx="3" fill="#2e1065" />
        <circle cx="90" cy="49" r="2.5" fill="#ea580c" />
        <circle cx="83" cy="49" r="2" fill="#f59e0b" />
        <rect x="26" y="54" width="68" height="6" rx="2" fill="#2e1065" />
        <polygon points="32,57 88,57 96,86 24,86" fill="url(#brPrintSheet)" stroke="#fdba74" strokeWidth="1" />
        <circle cx="66" cy="73" r="8" fill="#1e293b" opacity="0.85" />
        <path d="M36 78 Q52 62 72 78" stroke="#fef08a" strokeWidth="3" fill="none" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'display-stands',
    targetCatId: -2,
    titleAr: 'ستاندات وأعلام',
    titleTr: 'Stand & Bayrak',
    titleEn: 'Stands & Flags',
    accentTone: 'orange',
    renderIllustration: () => (
      <svg viewBox="0 0 120 100" className="w-16 h-14 sm:w-20 sm:h-16 drop-shadow-[0_4px_8px_rgba(234,88,12,0.18)]">
        <defs>
          <linearGradient id="brRollupBanner" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ea580c" />
            <stop offset="60%" stopColor="#f97316" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
        </defs>
        <rect x="30" y="16" width="34" height="58" rx="3" fill="url(#brRollupBanner)" stroke="#1e293b" strokeWidth="1.5" />
        <line x1="36" y1="28" x2="58" y2="28" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="36" y1="36" x2="52" y2="36" stroke="#fef08a" strokeWidth="2" strokeLinecap="round" />
        <circle cx="47" cy="54" r="8" fill="#ffffff" opacity="0.28" />
        <polygon points="24,74 70,74 74,81 20,81" fill="#64748b" />
        <path d="M78,78 L78,16 C96,18 98,38 89,52 C85,58 78,62 78,64" fill="#1e293b" stroke="#f97316" strokeWidth="1.5" />
        <rect x="73" y="77" width="12" height="4" rx="1.5" fill="#475569" />
      </svg>
    ),
  },
  {
    id: 'packaging-boxes',
    targetCatId: -4,
    titleAr: 'علب وتغليف',
    titleTr: 'Kutu & Ambalaj',
    titleEn: 'Packaging & Boxes',
    accentTone: 'amber',
    renderIllustration: () => (
      <svg viewBox="0 0 120 100" className="w-16 h-14 sm:w-20 sm:h-16 drop-shadow-[0_4px_8px_rgba(234,88,12,0.18)]">
        <defs>
          <linearGradient id="brBagFront" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fb923c" />
            <stop offset="100%" stopColor="#ea580c" />
          </linearGradient>
          <linearGradient id="brBagSide" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#c2410c" />
            <stop offset="100%" stopColor="#9a3412" />
          </linearGradient>
        </defs>
        <path d="M44,32 C44,16 62,16 62,32" stroke="#1e293b" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        <path d="M54,29 C54,15 70,15 70,29" stroke="#475569" strokeWidth="2" fill="none" strokeLinecap="round" />
        <polygon points="32,32 68,36 68,82 32,76" fill="url(#brBagFront)" />
        <polygon points="68,36 88,28 88,74 68,82" fill="url(#brBagSide)" />
        <circle cx="50" cy="56" r="8.5" fill="#fff7ed" />
        <path d="M46,56 L50,51 L54,56 L50,61 Z" fill="#ea580c" />
      </svg>
    ),
  },
  {
    id: 'promo-gifts',
    targetCatId: -5,
    titleAr: 'هدايا دعائية',
    titleTr: 'Promosyon & Hediye',
    titleEn: 'Promotional Gifts',
    accentTone: 'deepOrange',
    renderIllustration: () => (
      <svg viewBox="0 0 120 100" className="w-16 h-14 sm:w-20 sm:h-16 drop-shadow-[0_4px_8px_rgba(234,88,12,0.18)]">
        <defs>
          <linearGradient id="brGiftFront" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f97316" />
            <stop offset="100%" stopColor="#ea580c" />
          </linearGradient>
          <linearGradient id="brGiftSide" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#4c1d95" />
            <stop offset="100%" stopColor="#2e1065" />
          </linearGradient>
          <linearGradient id="brGoldRibbon" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="50%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
        </defs>
        <polygon points="30,44 62,54 62,86 30,74" fill="url(#brGiftFront)" />
        <polygon points="62,54 92,44 92,74 62,86" fill="url(#brGiftSide)" />
        <polygon points="26,35 62,25 96,35 62,46" fill="#fed7aa" />
        <polygon points="26,35 62,46 62,55 26,44" fill="url(#brGiftFront)" />
        <polygon points="62,46 96,35 96,44 62,55" fill="url(#brGiftSide)" />
        <polygon points="43,39 50,42 50,81 43,78" fill="url(#brGoldRibbon)" />
        <polygon points="73,42 80,39 80,78 73,81" fill="url(#brGoldRibbon)" />
        <ellipse cx="52" cy="24" rx="11" ry="6" transform="rotate(-18 52 24)" fill="url(#brGoldRibbon)" />
        <ellipse cx="70" cy="24" rx="11" ry="6" transform="rotate(18 70 24)" fill="url(#brGoldRibbon)" />
        <circle cx="61" cy="26" r="4.5" fill="#fef08a" />
      </svg>
    ),
  },
  {
    id: 'laser-events',
    targetCatId: -6,
    titleAr: 'ليزر ومناسبات',
    titleTr: 'Lazer & Organizasyon',
    titleEn: 'Laser & Events',
    accentTone: 'amber',
    renderIllustration: () => (
      <svg viewBox="0 0 120 100" className="w-16 h-14 sm:w-20 sm:h-16 drop-shadow-[0_4px_8px_rgba(234,88,12,0.18)]">
        <defs>
          <linearGradient id="brGoldPlaque" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fde68a" />
            <stop offset="45%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <linearGradient id="brDarkAcrylic" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#4c1d95" />
            <stop offset="100%" stopColor="#2e1065" />
          </linearGradient>
        </defs>
        <polygon points="48,18 96,34 74,84 28,66" fill="url(#brGoldPlaque)" stroke="#d97706" strokeWidth="1.2" />
        <line x1="56" y1="28" x2="86" y2="39" stroke="#78350f" strokeWidth="1.5" strokeDasharray="3 2" />
        <line x1="52" y1="38" x2="82" y2="49" stroke="#78350f" strokeWidth="1.5" strokeDasharray="3 2" />
        <line x1="48" y1="48" x2="78" y2="59" stroke="#78350f" strokeWidth="1.5" strokeDasharray="3 2" />
        <polygon points="36,16 72,26 54,66 18,54" fill="url(#brDarkAcrylic)" stroke="#f59e0b" strokeWidth="1.5" />
        <line x1="38" y1="28" x2="58" y2="35" stroke="#fde047" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="34" y1="37" x2="54" y2="44" stroke="#f97316" strokeWidth="2" strokeLinecap="round" />
        <line x1="30" y1="45" x2="46" y2="51" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'stamps-seals',
    targetCatId: 16,
    titleAr: 'أختام رسمية',
    titleTr: 'Kaşe & Mühür',
    titleEn: 'Official Stamps',
    accentTone: 'orange',
    renderIllustration: () => (
      <svg viewBox="0 0 120 100" className="w-16 h-14 sm:w-20 sm:h-16 drop-shadow-[0_4px_8px_rgba(234,88,12,0.18)]">
        <defs>
          <linearGradient id="brStampTop" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ea580c" />
            <stop offset="100%" stopColor="#c2410c" />
          </linearGradient>
        </defs>
        {/* Stamp Handle & Body */}
        <ellipse cx="60" cy="24" rx="16" ry="9" fill="url(#brStampTop)" />
        <path d="M48,28 L72,28 L78,56 L42,56 Z" fill="#1e293b" />
        <rect x="34" y="54" width="52" height="14" rx="4" fill="url(#brStampTop)" />
        <rect x="38" y="68" width="44" height="7" rx="2" fill="#475569" />
        {/* Stamp Impression Ring Below */}
        <ellipse cx="60" cy="83" rx="24" ry="5" fill="none" stroke="#ea580c" strokeWidth="2" strokeDasharray="4 2" />
      </svg>
    ),
  },
  {
    id: 'digital-agency',
    targetCatId: -7,
    titleAr: 'تصميم وبرمجة',
    titleTr: 'Tasarım & Dijital',
    titleEn: 'Design & Web',
    accentTone: 'amber',
    renderIllustration: () => (
      <svg viewBox="0 0 120 100" className="w-16 h-14 sm:w-20 sm:h-16 drop-shadow-[0_4px_8px_rgba(234,88,12,0.18)]">
        <defs>
          <linearGradient id="brScreenGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#4c1d95" />
            <stop offset="100%" stopColor="#2e1065" />
          </linearGradient>
        </defs>
        <rect x="22" y="18" width="76" height="50" rx="6" fill="url(#brScreenGrad)" stroke="#f97316" strokeWidth="2" />
        <rect x="28" y="25" width="26" height="36" rx="3" fill="#ea580c" opacity="0.9" />
        <rect x="58" y="25" width="34" height="15" rx="3" fill="#f59e0b" />
        <rect x="58" y="44" width="34" height="17" rx="3" fill="#334155" />
        <path d="M52,68 L68,68 L72,80 L48,80 Z" fill="#64748b" />
        <rect x="40" y="80" width="40" height="4" rx="2" fill="#475569" />
      </svg>
    ),
  },
];

const TONE_RING_STYLES = {
  orange: {
    ringColor: '#f97316',
    glowColor: 'rgba(249, 115, 22, 0.28)',
    innerBg: 'radial-gradient(circle at 50% 50%, #ffffff 0%, #fff7ed 65%, #ffedd5 100%)',
  },
  amber: {
    ringColor: '#f59e0b',
    glowColor: 'rgba(245, 158, 11, 0.28)',
    innerBg: 'radial-gradient(circle at 50% 50%, #ffffff 0%, #fffbeb 65%, #fef3c7 100%)',
  },
  deepOrange: {
    ringColor: '#ea580c',
    glowColor: 'rgba(234, 88, 12, 0.28)',
    innerBg: 'radial-gradient(circle at 50% 50%, #ffffff 0%, #fff7ed 60%, #fed7aa 100%)',
  },
} as const;

const FeaturedCategories: React.FC<HomeWidgetsProps> = React.memo(({ lang, onCategoryClick }) => {
  const isAr = lang === 'ar';
  const { siteConfig } = useSiteConfig();
  const scrollRef = React.useRef<HTMLDivElement>(null);

  const configuredQuickItems = React.useMemo(() => {
    const rawList = Array.isArray(siteConfig?.quickCategories) && siteConfig.quickCategories.length > 0
      ? siteConfig.quickCategories
      : DEFAULT_SITE_CONFIG.quickCategories || [];
    const illustrationById = new Map(BRAND_CATEGORY_CIRCLES.map((c) => [c.id, c]));
    return rawList
      .filter((item) => item && item.isActive !== false)
      .map((item) => {
        const base = illustrationById.get(item.id);
        return {
          id: item.id,
          targetCatId: typeof item.targetCatId === 'number' ? item.targetCatId : (base?.targetCatId ?? 0),
          titleAr: item.titleAr || base?.titleAr || '',
          titleTr: item.titleTr || base?.titleTr || item.titleAr || '',
          titleEn: item.titleEn || base?.titleEn || item.titleTr || item.titleAr || '',
          customImageUrl: item.customImageUrl?.trim() || '',
          renderIllustration: base?.renderIllustration,
        };
      });
  }, [siteConfig?.quickCategories]);

  const { canScrollPrev, canScrollNext } = useHorizontalScrollArrows(scrollRef, [lang, configuredQuickItems.length]);

  const scrollByAmount = (direction: 'prev' | 'next') => {
    const el = scrollRef.current;
    if (!el) return;
    const step = 320;
    const dirMultiplier = isAr ? -1 : 1;
    const delta = direction === 'next' ? step * dirMultiplier : -step * dirMultiplier;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  if (configuredQuickItems.length === 0) return null;

  return (
    <section className="relative py-8 sm:py-10 bg-white border-b border-zinc-200/80 overflow-hidden select-none">
      <div className="relative w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-10">
        <div className="relative group/catstrip">
          {/* Smart Previous Arrow */}
          {canScrollPrev && (
            <button
              type="button"
              onClick={() => scrollByAmount('prev')}
              aria-label={isAr ? 'السابق' : 'Önceki'}
              className="hidden md:flex absolute start-0 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-xl bg-white hover:bg-zinc-900 text-zinc-700 hover:text-white border border-zinc-200 shadow-sm items-center justify-center transition-colors cursor-pointer"
            >
              <i className={`fas fa-chevron-${isAr ? 'right' : 'left'} text-xs`}></i>
            </button>
          )}

          {/* Smart Next Arrow */}
          {canScrollNext && (
            <button
              type="button"
              onClick={() => scrollByAmount('next')}
              aria-label={isAr ? 'التالي' : 'Sonraki'}
              className="hidden md:flex absolute end-0 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-xl bg-white hover:bg-zinc-900 text-zinc-700 hover:text-white border border-zinc-200 shadow-sm items-center justify-center transition-colors cursor-pointer"
            >
              <i className={`fas fa-chevron-${isAr ? 'left' : 'right'} text-xs`}></i>
            </button>
          )}

          <div
            ref={scrollRef}
            className="flex items-stretch justify-start 2xl:justify-center gap-3.5 sm:gap-4 overflow-x-auto scrollbar-none py-1"
          >
            {configuredQuickItems.map((item) => {
              const label = isAr ? item.titleAr : lang === 'en' ? item.titleEn : item.titleTr;
              return (
                <a
                  key={item.id}
                  href={getCategoryUrl(item.targetCatId, lang)}
                  onClick={(e) => {
                    if (isModifiedClick(e)) return;
                    e.preventDefault();
                    onCategoryClick(item.targetCatId);
                  }}
                  className="group/tile relative shrink-0 w-32 sm:w-36 md:w-40 rounded-2xl bg-[#fafafa] hover:bg-white border border-zinc-200/90 hover:border-orange-500/70 flex flex-col items-center justify-between px-3 py-4 transition-all duration-180 hover:-translate-y-0.5 hover:shadow-sm cursor-pointer no-underline"
                >
                  <div className="flex-1 flex items-center justify-center w-full mb-2.5 group-hover/tile:scale-105 transition-transform duration-200">
                    {item.customImageUrl ? (
                      <img
                        src={getOptimizedImageUrl(item.customImageUrl, { width: 220, quality: 'auto', format: 'auto' })}
                        alt={label}
                        className="w-16 h-14 sm:w-20 sm:h-16 object-cover rounded-xl shadow-xs"
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                      />
                    ) : item.renderIllustration ? (
                      item.renderIllustration()
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-orange-50 border border-orange-200/70 text-orange-600 flex items-center justify-center">
                        <i className="fas fa-layer-group text-xl"></i>
                      </div>
                    )}
                  </div>
                  <span className="text-xs font-semibold text-zinc-800 group-hover/tile:text-orange-600 text-center leading-snug transition-colors whitespace-nowrap">
                    {label}
                  </span>
                </a>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
});

const LEGACY_PLACEHOLDER_TESTIMONIAL_IDS = new Set(['t_1', 't_2', 't_3']);
const LEGACY_PLACEHOLDER_NAMES = new Set(['م. خالد المنصور', 'سارة الدندشي', 'Mehmet Yılmaz']);

interface PinnedPartnerReview {
  id: string;
  nameAr: string;
  nameTr: string;
  nameEn: string;
  roleAr: string;
  roleTr: string;
  roleEn: string;
  serviceAr: string;
  serviceTr: string;
  serviceEn: string;
  cityAr: string;
  cityTr: string;
  cityEn: string;
  textAr: string;
  textTr: string;
  textEn: string;
  stars: number;
  date: string;
}

const PINNED_PARTNER_REVIEWS: PinnedPartnerReview[] = [
  {
    id: 'partner-alfursan',
    nameAr: 'مطعم الفرسان',
    nameTr: 'Al-Fursan Restoran',
    nameEn: 'Al-Fursan Restaurant',
    roleAr: 'إدارة المطعم',
    roleTr: 'Restoran Yönetimi',
    roleEn: 'Restaurant Management',
    serviceAr: 'لوحة واجهة مضيئة ومنيوهات مطاعم',
    serviceTr: 'Işıklı Tabela ve Restoran Menüleri',
    serviceEn: 'Illuminated Facade Signage & Menus',
    cityAr: 'مرسين',
    cityTr: 'Mersin',
    cityEn: 'Mersin',
    textAr: 'نفّذنا مع علاء ريكلام لوحة الواجهة المضيئة ومنيوهات الصالة والعلب المطبوعة، دقة الألوان وتشطيب الإضاءة الليلية كان على مستوى عالٍ جداً والالتزام بالموعد ممتاز.',
    textTr: 'Işıklı dış cephe tabelamızı, salon menülerimizi ve baskılı kutularımızı Alaa Reklam yaptı. Renk doğruluğu, gece aydınlatması ve zamanında teslimat gerçekten harikaydı.',
    textEn: 'Alaa Reklam produced our illuminated storefront sign, dine-in menus, and branded takeout boxes. Color accuracy, night brightness, and on-time delivery were outstanding.',
    stars: 5,
    date: '2026-02-18',
  },
  {
    id: 'partner-shahrour-coffee',
    nameAr: 'قهوة الشحرور',
    nameTr: 'Al-Shahrour Kahve',
    nameEn: 'Al-Shahrour Coffee',
    roleAr: 'محمصة ومقهى',
    roleTr: 'Kahve Kavurma & Kafe',
    roleEn: 'Coffee Roastery & Cafe',
    serviceAr: 'أكياس تغليف بن وأكواب ورقية مطبوعة',
    serviceTr: 'Kahve Ambalajı ve Baskılı Karton Bardak',
    serviceEn: 'Coffee Packaging & Printed Cups',
    cityAr: 'مرسين',
    cityTr: 'Mersin',
    cityEn: 'Mersin',
    textAr: 'طباعة أكواب القهوة وأكياس البن المخصصة طلعت بنفس درجات الهوية البصرية تماماً، الخامة متينة جداً ولا تتأثر بالحرارة، وتعامل الفريق راقٍ وسريع.',
    textTr: 'Özel baskılı kahve bardaklarımız ve kahve poşetlerimiz kurumsal renklerimizle birebir örtüştü. Malzeme kalitesi çok sağlam, ekip hızlı ve ilgili.',
    textEn: 'Our custom coffee cups and bean pouches matched our brand colors precisely. Thick, heat-resistant stock and responsive workshop support.',
    stars: 5,
    date: '2026-02-11',
  },
  {
    id: 'partner-nukhba-sweets',
    nameAr: 'حلويات ومخبوزات النخبة',
    nameTr: 'El-Nukhba Pastanesi',
    nameEn: 'Al-Nukhba Sweets & Bakery',
    roleAr: 'مخبوزات وحلويات',
    roleTr: 'Pastane & Tatlı',
    roleEn: 'Bakery & Patisserie',
    serviceAr: 'علب كرتون فاخرة وأكياس ورقية',
    serviceTr: 'Lüks Karton Kutu ve Kağıt Çanta',
    serviceEn: 'Luxury Boxes & Paper Bags',
    cityAr: 'غازي عنتاب',
    cityTr: 'Gaziantep',
    cityEn: 'Gaziantep',
    textAr: 'تغليف العلب مع السلفان المطفي والبصمة الذهبية أعطى منتجاتنا فخامة واضحة أمام الزبائن. وصلت الشحنة مغلفة بعناية كاملة دون أي علبة تالفة.',
    textTr: 'Mat selefonlu ve altın yaldızlı kutularımız müşterilerimizden tam not aldı. Kargo tek bir hasar bile olmadan eksiksiz ulaştı.',
    textEn: 'The matte-laminated gold-foil boxes elevated our presentation immediately. Every carton arrived cleanly packed with zero damage.',
    stars: 5,
    date: '2026-01-29',
  },
  {
    id: 'partner-qouja-upholstery',
    nameAr: 'قوجة لتنجيد المفروشات',
    nameTr: 'Qouja Döşeme & Mobilya',
    nameEn: 'Qouja Furniture Upholstery',
    roleAr: 'ورشة ومعرض مفروشات',
    roleTr: 'Mobilya & Döşeme Atölyesi',
    roleEn: 'Upholstery & Furniture Studio',
    serviceAr: 'لوحة إعلانية خارجية وتغليف سيارة الورشة',
    serviceTr: 'Dış Cephe Tabelası ve Araç Giydirme',
    serviceEn: 'Exterior Signage & Van Branding',
    cityAr: 'مرسين',
    cityTr: 'Mersin',
    cityEn: 'Mersin',
    textAr: 'شغل احترافي بكل معنى الكلمة من لحظة أخذ المقاسات حتى التركيب. اللوحة الخارجية وتغليف سيارة التوصيل صامدان أمام الشمس والأمطار وكأنهما رُكّبا اليوم.',
    textTr: 'Ölçü alımından montaja kadar kusursuz işçilik. Dış tabelamız ve servis aracımızın folyo kaplaması güneşe ve yağmura karşı ilk günkü gibi canlı duruyor.',
    textEn: 'Professional from site measurement through installation. Our exterior sign and delivery van wrap still look brand new under harsh sun and rain.',
    stars: 5,
    date: '2026-01-22',
  },
  {
    id: 'partner-alsayed-shipping',
    nameAr: 'شركة السيد للشحن الدولي',
    nameTr: 'Al-Sayed Uluslararası Kargo',
    nameEn: 'Al-Sayed International Shipping',
    roleAr: 'شحن ولوجستيات دولية',
    roleTr: 'Uluslararası Lojistik',
    roleEn: 'International Freight & Logistics',
    serviceAr: 'مطبوعات رسمية، أختام، وكروت شخصية',
    serviceTr: 'Kurumsal Matbaa, Kaşe ve Kartvizit',
    serviceEn: 'Corporate Print, Stamps & Business Cards',
    cityAr: 'إسطنبول / مرسين',
    cityTr: 'İstanbul / Mersin',
    cityEn: 'Istanbul / Mersin',
    textAr: 'نعتمد على علاء ريكلام في كافة مطبوعات فروعنا من فواتير شحن وملصقات طرود وأختام رسمية وكروت شخصية. السرعة في التجهيز وإصدار الفاتورة الضريبية يسهّل علينا العمل دائماً.',
    textTr: 'Şubelerimizin tüm kargo etiketleri, resmi kaşeleri, fatura formları ve kartvizitleri için Alaa Reklam ile çalışıyoruz. Hızlı üretim ve resmi e-Fatura süreci işimizi çok kolaylaştırıyor.',
    textEn: 'We rely on Alaa Reklam across our branches for shipping labels, official stamps, forms, and business cards. Fast turnaround and official e-Invoicing make every reorder effortless.',
    stars: 5,
    date: '2026-01-14',
  },
  {
    id: 'partner-alufuq-realestate',
    nameAr: 'مكتب الأفق للعقارات والاستثمار',
    nameTr: 'Al-Ufuq Gayrimenkul',
    nameEn: 'Al-Ufuq Real Estate',
    roleAr: 'استشارات عقارية',
    roleTr: 'Gayrimenkul Danışmanlığı',
    roleEn: 'Real Estate Advisory',
    serviceAr: 'أعلام ريشة، رول أب، وفولدرات عقارية',
    serviceTr: 'Yelken Bayrak, Roll-Up ve Sunum Dosyası',
    serviceEn: 'Feather Flags, Roll-Ups & Folders',
    cityAr: 'مرسين',
    cityTr: 'Mersin',
    cityEn: 'Mersin',
    textAr: 'جهّزنا معهم جناح معرض عقاري كامل بأعلام ريشة وستاندات رول أب وفولدرات فاخرة في وقت قياسي. الطباعة واضحة جداً والخامات ممتازة.',
    textTr: 'Emlak fuarı standımız için yelken bayraklar, roll-up standlar ve kurumsal sunum dosyalarını rekor sürede hazırladılar. Baskı netliği mükemmel.',
    textEn: 'Prepared our complete property expo kit—feather flags, roll-up banners, and presentation folders—in record time with sharp print quality.',
    stars: 5,
    date: '2025-12-27',
  },
  {
    id: 'partner-almalik-hookah',
    nameAr: 'أراكيل الملك',
    nameTr: 'Al-Malik Nargile & Lounge',
    nameEn: 'Al-Malik Lounge & Supply',
    roleAr: 'متجر ومستلزمات ضيافة',
    roleTr: 'Nargile & Mağaza',
    roleEn: 'Specialty Retail & Lounge',
    serviceAr: 'حروف بارزة 3D مضيئة وبنرات دعائية',
    serviceTr: '3D Işıklı Kutu Harf ve Vinil Afiş',
    serviceEn: '3D Illuminated Letters & Banners',
    cityAr: 'أضنة',
    cityTr: 'Adana',
    cityEn: 'Adana',
    textAr: 'الحروف البارزة المضيئة أعطت المحل حضوراً قوياً ولافتاً في الشارع، والتركيب كان متقناً ونظيفاً بدون أي أسلاك ظاهرة. تجربة ممتازة وسنكرر التعامل بكل تأكيد.',
    textTr: '3D ışıklı kutu harfler mağazamıza caddede çok dikkat çekici bir görünüm kazandırdı. Montaj tertemiz yapıldı, kesinlikle tavsiye ederiz.',
    textEn: 'The 3D LED channel letters gave our storefront unmistakable street presence, with clean wiring and solid mounting. We will definitely work together again.',
    stars: 5,
    date: '2025-12-19',
  },
  {
    id: 'partner-abu-adnan-dairy',
    nameAr: 'ألبان وأجبان أبو عدنان',
    nameTr: 'Ebu Adnan Süt ve Peynir',
    nameEn: 'Abu Adnan Dairy & Cheese',
    roleAr: 'منتجات ألبان وأجبان',
    roleTr: 'Süt Ürünleri ve Şarküteri',
    roleEn: 'Dairy & Artisanal Cheese',
    serviceAr: 'ستيكرات عبوات مقاومة للماء والبرودة',
    serviceTr: 'Suya ve Soğuğa Dayanıklı Ürün Etiketleri',
    serviceEn: 'Waterproof Cold-Storage Labels',
    cityAr: 'مرسين',
    cityTr: 'Mersin',
    cityEn: 'Mersin',
    textAr: 'كنا نعاني سابقاً من تلف لصاقات العلب داخل البرادات، لكن ستيكرات الـ PVC التي طبعها لنا علاء ريكلام ثابتة تماماً ومقاومة للماء والرطوبة بألوان زاهية.',
    textTr: 'Daha önce buzdolabında etiketlerimiz soyuluyordu; Alaa Reklam’ın bastığı PVC etiketler neme ve soğuğa tamamen dayanıklı, renkleri çok canlı.',
    textEn: 'We used to struggle with labels peeling in refrigerated displays. The waterproof PVC stickers from Alaa Reklam hold firmly and stay crisp in cold storage.',
    stars: 5,
    date: '2025-12-08',
  },
  {
    id: 'partner-alshifa-clinic',
    nameAr: 'عيادة الشفاء التخصصية',
    nameTr: 'Al-Shifa Özel Kliniği',
    nameEn: 'Al-Shifa Specialty Clinic',
    roleAr: 'مركز طبي وتجميلي',
    roleTr: 'Tıp & Sağlık Merkezi',
    roleEn: 'Medical & Dental Center',
    serviceAr: 'لوحات أكريليك ليزر وبروشورات تعريفية',
    serviceTr: 'Pleksi Yönlendirme ve Tanıtım Broşürü',
    serviceEn: 'Laser Acrylic Signs & Brochures',
    cityAr: 'غازي عنتاب',
    cityTr: 'Gaziantep',
    cityEn: 'Gaziantep',
    textAr: 'لوحات الأكريليك المقطوعة بالليزر للغرف والاستقبال جاءت بأناقة فائقة وحواف ناعمة جداً، والبروشورات الطبية طُبعت بدقة عالية.',
    textTr: 'Muayene odaları ve resepsiyon için lazer kesim pleksi tabelalar çok zarif oldu. Tanıtım broşürlerimiz de tertemiz basıldı.',
    textEn: 'The laser-cut acrylic room plaques and reception signage have spotless edges, and our clinic brochures printed cleanly.',
    stars: 5,
    date: '2025-11-26',
  },
  {
    id: 'partner-alnoor-autoparts',
    nameAr: 'مركز النور لقطع الغيار',
    nameTr: 'Al-Noor Otomotiv Yedek Parça',
    nameEn: 'Al-Noor Auto Parts Center',
    roleAr: 'تجارة قطع سيارات',
    roleTr: 'Otomotiv Yedek Parça',
    roleEn: 'Automotive Parts Supply',
    serviceAr: 'أكياس مقوّاة، بنرات عرض، وتقاويم مكتبية',
    serviceTr: 'Dayanıklı Poşet, Afiş ve Masa Takvimi',
    serviceEn: 'Heavy-Duty Bags, Banners & Calendars',
    cityAr: 'مرسين',
    cityTr: 'Mersin',
    cityEn: 'Mersin',
    textAr: 'أسعار الجملة عندهم منافسة جداً مقارنة بجودة الخامة، استلمنا طلبية الأكياس المقوّاة والبنرات في الوقت المحدد وبأفضل نتيجة.',
    textTr: 'Malzeme kalitesine göre toptan fiyatları oldukça avantajlı. Güçlendirilmiş poşet ve branda afiş siparişimiz tam vaktinde ve sorunsuz teslim edildi.',
    textEn: 'Very competitive wholesale pricing for the material thickness. Our reinforced bags and outdoor banners arrived on schedule with great finish.',
    stars: 5,
    date: '2025-11-15',
  },
];

interface TrustDetailItem {
  id: string;
  category: 'payment' | 'guarantee';
  titleAr: string;
  titleTr: string;
  titleEn: string;
  subtitleAr: string;
  subtitleTr: string;
  subtitleEn: string;
  detailsAr: string;
  detailsTr: string;
  detailsEn: string;
  targetPage: string;
  ctaAr: string;
  ctaTr: string;
  ctaEn: string;
  icon: string;
  accentColor: string;
}

const TRUST_DETAILS_MAP: Record<string, TrustDetailItem> = {
  visa: {
    id: 'visa',
    category: 'payment',
    titleAr: 'بطاقات فيزا (Visa)',
    titleTr: 'Visa Kredi & Banka Kartları',
    titleEn: 'Visa Credit & Debit Cards',
    subtitleAr: 'دفع إلكتروني محمي بتقنية 3D Secure',
    subtitleTr: '3D Secure Korumalı Online Ödeme',
    subtitleEn: '3D Secure Protected Checkout',
    detailsAr: 'نقبل جميع بطاقات Visa الائتمانية والبنكية الصادرة في تركيا ودولياً عبر بوابات الدفع المعتمدة مع تحقق فوري عبر رمز SMS البنكي (3D Secure) وبدون تخزين أي بيانات للبطاقة.',
    detailsTr: 'Türkiye ve yurt dışı tüm Visa banka ve kredi kartlarıyla 3D Secure doğrulaması üzerinden güvenle ödeme yapabilirsiniz. Kart bilgileriniz sistemimizde saklanmaz.',
    detailsEn: 'All domestic and international Visa cards are supported through encrypted payment gateways with 3D Secure verification. Zero card numbers are stored on our servers.',
    targetPage: 'legal-payment',
    ctaAr: 'عرض سياسة الدفع والفوترة',
    ctaTr: 'Ödeme ve Fatura Politikası',
    ctaEn: 'View Payment Policy',
    icon: 'fa-credit-card',
    accentColor: 'text-blue-700',
  },
  mastercard: {
    id: 'mastercard',
    category: 'payment',
    titleAr: 'بطاقات ماستركارد (Mastercard)',
    titleTr: 'Mastercard Kredi & Banka Kartları',
    titleEn: 'Mastercard Credit & Debit Cards',
    subtitleAr: 'حماية Mastercard ID Check وتشفير فوري',
    subtitleTr: 'Mastercard ID Check & Şifreli Ödeme',
    subtitleEn: 'Mastercard ID Check Protection',
    detailsAr: 'تتم معالجة جميع مدفوعات Mastercard عبر قنوات مشفرة متوافقة مع معايير الأمان البنكية الدولية مع إصدار فاتورة ضريبية رسمية تلقائياً لكل طلب.',
    detailsTr: 'Tüm Mastercard ödemeleri uluslararası güvenlik standartlarına uygun şifreli ödeme altyapısı ile işlenir ve her sipariş için resmi e-Fatura / e-Arşiv kesilir.',
    detailsEn: 'Every Mastercard payment is processed through encrypted banking channels with instant official e-Invoice issuance.',
    targetPage: 'legal-payment',
    ctaAr: 'عرض سياسة الدفع والفوترة',
    ctaTr: 'Ödeme ve Fatura Politikası',
    ctaEn: 'View Payment Policy',
    icon: 'fa-credit-card',
    accentColor: 'text-orange-600',
  },
  troy: {
    id: 'troy',
    category: 'payment',
    titleAr: 'بطاقات تروي التركية (Troy)',
    titleTr: 'Türkiye’nin Ödeme Yöntemi TROY',
    titleEn: 'TROY Local Turkish Card Network',
    subtitleAr: 'شبكة الدفع الوطنية التركية المعتمدة',
    subtitleTr: 'Ulusal Kartlı Ödeme Sistemi',
    subtitleEn: 'Turkish National Payment Network',
    detailsAr: 'ندعم بطاقات TROY المحلية الصادرة عن كافة البنوك التركية للدفع الآمن بالليرة التركية (TL) سواء للأفراد أو للشركات والمؤسسات.',
    detailsTr: 'Tüm Türk bankalarına ait TROY logolu banka ve kredi kartlarıyla TL cinsinden hızlı ve güvenli ödeme yapabilirsiniz.',
    detailsEn: 'Full support for TROY debit and credit cards issued by Turkish banks for seamless TRY checkout.',
    targetPage: 'legal-payment',
    ctaAr: 'عرض سياسة الدفع والفوترة',
    ctaTr: 'Ödeme ve Fatura Politikası',
    ctaEn: 'View Payment Policy',
    icon: 'fa-building-columns',
    accentColor: 'text-cyan-700',
  },
  iban: {
    id: 'iban',
    category: 'payment',
    titleAr: 'التحويل البنكي المباشر (IBAN / EFT / FAST)',
    titleTr: 'Banka Havalesi / EFT / FAST (IBAN)',
    titleEn: 'Direct Bank Transfer (IBAN / FAST)',
    subtitleAr: 'حوالة بنكية رسمية للشركات والأفراد في تركيا',
    subtitleTr: 'Kurumsal ve Bireysel Resmi IBAN Transferi',
    subtitleEn: 'Official Corporate & Retail Bank Transfer',
    detailsAr: 'يمكنك إتمام الدفع عبر التحويل البنكي السريع (FAST / EFT / Havale) مباشرة لحساب الشركة الرسمي في تركيا مع تأكيد فوري للطلب وإصدار فاتورة رسمية.',
    detailsTr: 'Siparişlerinizi resmi şirket IBAN hesabımıza 7/24 FAST veya Havale/EFT ile ödeyebilir, dekont onayı sonrası hızlı üretime geçebilirsiniz.',
    detailsEn: 'Pay via 24/7 Turkish FAST / EFT bank transfer directly to our verified corporate IBAN with instant invoice confirmation.',
    targetPage: 'legal-payment',
    ctaAr: 'تفاصيل التحويل والفوترة',
    ctaTr: 'Havale ve Fatura Detayları',
    ctaEn: 'Bank Transfer Details',
    icon: 'fa-university',
    accentColor: 'text-emerald-700',
  },
  ssl: {
    id: 'ssl',
    category: 'guarantee',
    titleAr: 'اتصال مشفّر بالكامل (SSL / HTTPS 256-Bit)',
    titleTr: '256-Bit SSL / HTTPS Şifreli Bağlantı',
    titleEn: '256-Bit SSL / HTTPS Encryption',
    subtitleAr: 'حماية فعلية لبيانات التصفح والملفات والطلبات',
    subtitleTr: 'Aktif Veri ve Dosya Şifreleme Koruması',
    subtitleEn: 'Active End-to-End Transport Security',
    detailsAr: 'جميع صفحات المتجر، تسجيل الدخول، ورفع ملفات التصميم محمية فعلياً ببروتوكول تشفير HTTPS (TLS/SSL) لضمان سرية ملفاتك التجارية وبيانات حسابك.',
    detailsTr: 'Mağazamızdaki tüm sayfalar, hesap girişleri ve baskı dosyası yüklemeleri aktif HTTPS/SSL şifrelemesi ile korunmaktadır.',
    detailsEn: 'All storefront pages, logins, and print artwork uploads are actively encrypted over HTTPS/TLS.',
    targetPage: 'legal-privacy',
    ctaAr: 'قراءة سياسة الخصوصية',
    ctaTr: 'Gizlilik Politikasını Oku',
    ctaEn: 'Read Privacy Policy',
    icon: 'fa-lock',
    accentColor: 'text-emerald-700',
  },
  secure3d: {
    id: 'secure3d',
    category: 'guarantee',
    titleAr: 'تحقق 3D Secure وعدم تخزين البطاقات',
    titleTr: '3D Secure & Sıfır Kart Kaydı Politikası',
    titleEn: '3D Secure & Zero Card Storage',
    subtitleAr: 'توافق تام مع أمان بوابات الدفع البنكية',
    subtitleTr: 'Banka Onaylı Güvenli Ödeme Altyapısı',
    subtitleEn: 'Bank-Verified Checkout Architecture',
    detailsAr: 'لا يقوم موقع علاء ريكلام بتخزين أرقام البطاقات البنكية أو رمز الأمان CVV إطلاقاً؛ تتم كل عملية دفع عبر بوابة الدفع المعتمدة وتأكيد البنك مباشرة.',
    detailsTr: 'Alaa Reklam hiçbir kart numarasını veya CVV bilgisini sunucularında saklamaz; tüm işlemler doğrudan banka 3D Secure ekranından onaylanır.',
    detailsEn: 'Alaa Reklam never stores raw card numbers or CVV codes. Every card payment is authorized directly through the bank.',
    targetPage: 'legal-payment',
    ctaAr: 'عرض سياسة أمان الدفع',
    ctaTr: 'Ödeme Güvenliği Politikası',
    ctaEn: 'View Payment Security',
    icon: 'fa-shield-halved',
    accentColor: 'text-blue-700',
  },
  kvkk: {
    id: 'kvkk',
    category: 'guarantee',
    titleAr: 'حماية البيانات الشخصية (KVKK رقم 6698)',
    titleTr: 'KVKK 6698 Kişisel Verilerin Korunması',
    titleEn: 'KVKK Law No. 6698 Data Protection',
    subtitleAr: 'التزام رسمي بقانون حماية البيانات التركي',
    subtitleTr: 'Türkiye Kişisel Verileri Koruma Kanunu Uyumu',
    subtitleEn: 'Turkish Personal Data Protection Compliance',
    detailsAr: 'نلتزم بالكامل بضوابط قانون حماية البيانات الشخصية التركي (KVKK) رقم 6698، ولا نشارك بيانات العملاء أو ملفات التصاميم مع أي جهة تسويقية خارجية.',
    detailsTr: '6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında müşteri bilgileri ve tasarım dosyaları kesinlikle üçüncü taraflarla paylaşılmaz.',
    detailsEn: 'Fully aligned with Turkish Law No. 6698 (KVKK); customer records and brand artwork files are never shared with third parties.',
    targetPage: 'legal-kvkk',
    ctaAr: 'قراءة وثيقة KVKK الرسمية',
    ctaTr: 'KVKK Aydınlatma Metni',
    ctaEn: 'Read KVKK Notice',
    icon: 'fa-user-shield',
    accentColor: 'text-indigo-700',
  },
  warranty: {
    id: 'warranty',
    category: 'guarantee',
    titleAr: 'فاتورة رسمية وضمان جودة الطباعة والتنفيذ',
    titleTr: 'Resmi e-Fatura & Baskı Kalite Garantisi',
    titleEn: 'Official Tax Invoice & Print Guarantee',
    subtitleAr: 'فحص ألوان ومقاسات قبل التسليم مع فاتورة رسمية',
    subtitleTr: 'Teslimat Öncesi Kalite Kontrol ve Resmi Fatura',
    subtitleEn: 'Pre-Shipment QC & Official e-Invoice',
    detailsAr: 'كل طلب يصدر بفاتورة ضريبية رسمية (e-Fatura / e-Arşiv) ويخضع لفحص جودة الطباعة والألوان والمقاسات في ورشنا قبل الشحن، مع التزامنا الكامل بسياسة الضمان وإعادة التنفيذ عند أي خطأ مصنعي.',
    detailsTr: 'Her sipariş resmi e-Fatura/e-Arşiv ile teslim edilir ve üretim hatalarına karşı yeniden basım / iade garantisi altındadır.',
    detailsEn: 'Every order ships with an official Turkish tax invoice and undergoes strict quality inspection before dispatch, backed by our print-error reprint guarantee.',
    targetPage: 'legal-return',
    ctaAr: 'عرض سياسة الضمان والاستبدال',
    ctaTr: 'İade ve Garanti Koşulları',
    ctaEn: 'View Warranty & Returns',
    icon: 'fa-file-invoice',
    accentColor: 'text-orange-600',
  },
};

const SERVICE_REVIEW_OPTIONS = [
  { ar: 'لوحات إعلانية وحروف بارزة 3D', tr: 'Işıklı Tabela & Kutu Harf', en: '3D Illuminated Signage' },
  { ar: 'كروت شخصية ومطبوعات ورقية', tr: 'Kartvizit & Kurumsal Matbaa', en: 'Business Cards & Print' },
  { ar: 'علب تغليف وأكياس كرتون', tr: 'Ambalaj Kutusu & Karton Çanta', en: 'Packaging & Bags' },
  { ar: 'ستيكرات وفينيل وملصقات', tr: 'Sticker, Folyo & Etiket', en: 'Stickers & Vinyl' },
  { ar: 'ستاندات عرض وأعلام إعلانية', tr: 'Roll-Up, Stand & Yelken Bayrak', en: 'Display Stands & Flags' },
  { ar: 'هدايا دعائية ومستلزمات مطاعم', tr: 'Promosyon & Restoran Ürünleri', en: 'Promo & Hospitality' },
];

interface TestimonialsProps {
  lang: Lang;
  siteConfig?: SiteConfig;
  setPage?: (p: string) => void;
  currentUser?: User | null;
  setCurrentUser?: (u: User | null) => void;
}

const Testimonials: React.FC<TestimonialsProps> = React.memo(({ lang, siteConfig, setPage, currentUser, setCurrentUser }) => {
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const pick = (ar: string, tr: string, en: string) => (isAr ? ar : isEn ? en : tr);

  const testConf = siteConfig?.testimonials || DEFAULT_SITE_CONFIG.testimonials;
  const heading = isAr
    ? 'ماذا يقول عملاؤنا'
    : isEn
    ? 'What Our Clients Say'
    : 'Müşterilerimiz Ne Diyor?';

  const [liveReviews, setLiveReviews] = useState<StoredProductReview[]>([]);
  const [isLoadingReviews, setIsLoadingReviews] = useState(true);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const testimonialsTrackRef = React.useRef<HTMLDivElement>(null);

  // Interactive Review Form State
  const [reviewName, setReviewName] = useState(currentUser?.name || '');
  const [reviewRole, setReviewRole] = useState('');
  const [reviewService, setReviewService] = useState(SERVICE_REVIEW_OPTIONS[0].ar);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewHoverRating, setReviewHoverRating] = useState(0);
  const [reviewComment, setReviewComment] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Interactive Trust/Payment Details Modal
  const [activeTrustModal, setActiveTrustModal] = useState<TrustDetailItem | null>(null);

  useEffect(() => {
    if (currentUser?.name && !reviewName) {
      setReviewName(currentUser.name);
    }
  }, [currentUser?.name]);

  useEffect(() => {
    startGlobalReviewsSync();
    const hydrate = () => {
      const cached = getAllCachedStoreReviews().slice(0, 60) as unknown as StoredProductReview[];
      setLiveReviews(cached);
      setIsLoadingReviews(false);
    };
    hydrate();
    window.addEventListener('rating-updated', hydrate);
    return () => window.removeEventListener('rating-updated', hydrate);
  }, []);

  // Filter out the 3 legacy hardcoded fake CMS entries if an old Firestore doc still holds them,
  // while keeping any real custom testimonials explicitly added by the store owner.
  const authenticCmsItems = (testConf?.items || []).filter((item: any) => {
    if (!item) return false;
    if (LEGACY_PLACEHOLDER_TESTIMONIAL_IDS.has(String(item.id || ''))) return false;
    if (LEGACY_PLACEHOLDER_NAMES.has(String(item.name || '').trim())) return false;
    const text = (item.textAr || item.quoteAr || item.text || '').trim();
    return text.length > 0;
  });

  useEffect(() => {
    if (!activeTrustModal) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveTrustModal(null);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [activeTrustModal]);

  // Combine live verified Firestore customer reviews and custom CMS testimonials (100% owner-controlled records)
  const seenReviewNames = new Set<string>();
  const rawCombinedReviews = [
    ...liveReviews.map((r) => {
      const matchedProd = r.productId && r.productId !== 'STORE_GENERAL'
        ? PRODUCTS_DB.find((p) => p.id === r.productId)
        : null;
      const serviceLabel = r.serviceName
        || (matchedProd ? (isAr ? matchedProd.nameAr : matchedProd.nameTr) : undefined);
      return {
        id: r.id,
        name: r.name || pick('عميل علاء ريكلام', 'Alaa Reklam Müşterisi', 'Alaa Reklam Customer'),
        role: r.role || '',
        service: serviceLabel || '',
        city: r.city || '',
        text: r.comment,
        stars: Math.min(5, Math.max(1, Math.round(r.rating || 5))),
        date: r.date || '',
        isFirestoreVerified: true,
      };
    }),
    ...authenticCmsItems.map((item: any, idx: number) => ({
      id: item.id || `cms_${idx}`,
      name: item.name || pick('عميل معتمد', 'Onaylı Müşteri', 'Customer'),
      role: (isAr ? (item.roleAr || item.role) : (item.roleTr || item.role)) || '',
      service: (isAr ? (item.serviceAr || item.service) : (item.serviceTr || item.service)) || '',
      city: (isAr ? item.locationAr : item.locationTr) || '',
      text: (isAr ? (item.textAr || item.quoteAr || item.text) : (item.textTr || item.quoteTr || item.textAr || item.text)) || '',
      stars: Math.min(5, Math.max(1, Math.round(item.stars || item.rating || 5))),
      date: (isAr ? item.dateAr : item.dateTr) || '',
      isFirestoreVerified: false,
    })),
  ];

  const combinedReviews = rawCombinedReviews.filter((rev) => {
    const key = rev.name.trim().toLowerCase();
    if (!key || seenReviewNames.has(key)) return false;
    seenReviewNames.add(key);
    return true;
  });

  const totalRealCount = combinedReviews.length;
  const avgRating = totalRealCount > 0
    ? (combinedReviews.reduce((acc, item) => acc + item.stars, 0) / totalRealCount).toFixed(1)
    : null;

  const { canScrollPrev: canScrollReviewsPrev, canScrollNext: canScrollReviewsNext } = useHorizontalScrollArrows(
    testimonialsTrackRef,
    [lang, totalRealCount]
  );

  const scrollTestimonials = (direction: 'prev' | 'next') => {
    const el = testimonialsTrackRef.current;
    if (!el) return;
    const step = Math.min(380, Math.max(280, Math.round(el.clientWidth * 0.8)));
    const delta = isAr
      ? (direction === 'next' ? -step : step)
      : (direction === 'next' ? step : -step);
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const handleQuickGoogleLogin = async () => {
    setIsSigningIn(true);
    setReviewFeedback(null);
    try {
      const loggedUser = await signInWithGoogleAuth();
      setCurrentUser?.(loggedUser);
      setReviewName(loggedUser.name || '');
      try {
        localStorage.setItem('alaa_logged_in_user', JSON.stringify(loggedUser));
        sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(loggedUser));
        window.dispatchEvent(new Event('alaa-user-changed'));
      } catch {
        // ignore storage errors
      }
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        setReviewFeedback({
          type: 'error',
          text: pick(
            'تعذر تسجيل الدخول عبر Google. يرجى المحاولة مرة أخرى.',
            'Google ile giriş yapılamadı. Lütfen tekrar deneyin.',
            'Google sign-in failed. Please try again.'
          ),
        });
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handlePublishReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewFeedback(null);

    if (!auth.currentUser) {
      setReviewFeedback({
        type: 'error',
        text: pick(
          'يرجى تسجيل الدخول بحساب Google أولاً لتوثيق تقييمك ونشره مباشرة.',
          'Yorumunuzu doğrulamak ve yayınlamak için lütfen önce Google ile giriş yapın.',
          'Please sign in with Google first to publish a verified review.'
        ),
      });
      return;
    }

    const trimmedComment = reviewComment.trim();
    const trimmedName = (reviewName || currentUser?.name || '').trim();
    if (!trimmedName || trimmedComment.length < 6) {
      setReviewFeedback({
        type: 'error',
        text: pick(
          'يرجى كتابة اسمك وتجربتك بشكل واضح (6 أحرف على الأقل).',
          'Lütfen adınızı ve deneyiminizi yazın (en az 6 karakter).',
          'Please enter your name and a brief review (at least 6 characters).'
        ),
      });
      return;
    }

    setIsSubmittingReview(true);
    try {
      await saveReviewToFirestore({
        id: `store_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        productId: 'STORE_GENERAL',
        userId: auth.currentUser.uid,
        name: trimmedName,
        rating: reviewRating,
        comment: trimmedComment,
        date: new Date().toISOString().split('T')[0],
        role: reviewRole.trim() || undefined,
        serviceName: reviewService || undefined,
        moderationStatus: 'pending',
      });
      setReviewComment('');
      setReviewRole('');
      setReviewRating(5);
      setReviewFeedback({
        type: 'success',
        text: pick(
          'شكراً لتقييمك! تم استلام تعليقك وإرسال إشعار للإدارة، وسيظهر على الموقع فور اعتماده.',
          'Teşekkürler! Yorumunuz alındı ve onay için yönetime iletildi; onaylandıktan sonra yayınlanacaktır.',
          'Thank you! Your review has been submitted for approval and will appear once approved.'
        ),
      });
    } catch (err) {
      console.error('Failed to publish store review:', err);
      setReviewFeedback({
        type: 'error',
        text: pick(
          'حدث خطأ أثناء حفظ التقييم. يرجى المحاولة مرة أخرى.',
          'Yorum kaydedilirken bir hata oluştu. Lütfen tekrar deneyin.',
          'Could not save your review. Please try again.'
        ),
      });
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const navigateToPolicy = (pageKey: string) => {
    setActiveTrustModal(null);
    if (setPage) {
      setPage(pageKey);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <section className="pt-10 pb-8 md:py-16 bg-slate-50 border-t border-slate-200/80">
      <div className="w-full max-w-[1680px] mx-auto px-3 sm:px-5 lg:px-8">
        {/* Centered Section Header + Live Average + Carousel Arrows */}
        <div className="flex flex-col items-center text-center gap-3.5 max-w-2xl mx-auto mb-6 md:mb-8 pb-5 border-b border-slate-200/80">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-orange-600">
              {pick('آراء وشهادات شركائنا', 'İş Ortaklarımızın Yorumları', 'Client Testimonials')}
            </p>
            <h2 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">
              {heading}
            </h2>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            {totalRealCount > 0 && avgRating && (
              <div className="flex items-center gap-2 text-xs text-slate-600 font-semibold bg-white px-3.5 py-1.5 rounded-xl border border-slate-200/90 shadow-2xs">
                <div className="flex items-center gap-0.5 text-amber-500">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <i key={s} className={`${Number(avgRating) >= s - 0.3 ? 'fas' : 'far'} fa-star text-xs`}></i>
                  ))}
                </div>
                <span className="font-mono font-black text-slate-900 tabular-nums">{avgRating} / 5</span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {pick(`${totalRealCount} تقييم`, `${totalRealCount} değerlendirme`, `${totalRealCount} reviews`)}
                </span>
              </div>
            )}

            {/* Carousel Navigation Arrows */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => scrollTestimonials('prev')}
                disabled={!canScrollReviewsPrev}
                aria-label={pick('التقييم السابق', 'Önceki yorum', 'Previous review')}
                className="w-9 h-9 rounded-xl bg-white border border-slate-200 hover:border-orange-300 hover:text-orange-600 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 flex items-center justify-center transition cursor-pointer shadow-2xs"
              >
                <i className={`fas ${isAr ? 'fa-chevron-right' : 'fa-chevron-left'} text-xs`}></i>
              </button>
              <button
                type="button"
                onClick={() => scrollTestimonials('next')}
                disabled={!canScrollReviewsNext}
                aria-label={pick('التقييم التالي', 'Sonraki yorum', 'Next review')}
                className="w-9 h-9 rounded-xl bg-white border border-slate-200 hover:border-orange-300 hover:text-orange-600 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 flex items-center justify-center transition cursor-pointer shadow-2xs"
              >
                <i className={`fas ${isAr ? 'fa-chevron-left' : 'fa-chevron-right'} text-xs`}></i>
              </button>
            </div>
          </div>
        </div>

        {/* Verified Customer Reviews Horizontal Carousel */}
        {isLoadingReviews && combinedReviews.length === 0 ? (
          <div className="flex gap-4 sm:gap-5 overflow-x-auto no-scrollbar pb-2">
            {[1, 2, 3].map((k) => (
              <div key={k} className="shrink-0 w-[84vw] sm:w-[340px] lg:w-[370px] bg-white p-6 rounded-2xl border border-slate-200/80 animate-pulse space-y-4">
                <div className="h-3 bg-slate-200 rounded w-1/3"></div>
                <div className="h-14 bg-slate-100 rounded w-full"></div>
                <div className="h-4 bg-slate-200 rounded w-1/2"></div>
              </div>
            ))}
          </div>
        ) : (
          <div className="relative">
            <div
              ref={testimonialsTrackRef}
              className="flex items-stretch gap-4 sm:gap-5 overflow-x-auto no-scrollbar scroll-smooth snap-x snap-mandatory pb-2"
            >
              {combinedReviews.slice(0, 20).map((item) => (
                <article
                  key={item.id}
                  className="shrink-0 w-[84vw] sm:w-[340px] lg:w-[370px] snap-start bg-white p-5 sm:p-6 rounded-2xl border border-slate-200/80 hover:border-orange-200 transition flex flex-col justify-between text-start shadow-2xs"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-1 text-amber-400 text-xs">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <i key={s} className={`${item.stars >= s ? 'fas' : 'far'} fa-star`}></i>
                        ))}
                        <span className="text-slate-600 font-mono font-bold text-xs ms-1 tabular-nums">
                          {item.stars}.0
                        </span>
                      </div>
                      {item.date && (
                        <span className="text-[11px] text-slate-400 font-medium tabular-nums">
                          {item.date}
                        </span>
                      )}
                    </div>

                    {item.service && (
                      <p className="text-[11px] font-bold text-orange-700 mb-2 truncate">
                        {item.service}
                      </p>
                    )}

                    <p className="text-slate-700 text-xs sm:text-sm leading-relaxed mb-5 font-normal line-clamp-4">
                      "{item.text}"
                    </p>
                  </div>

                  <div className="flex items-center gap-3 pt-4 border-t border-slate-100">
                    <div className="w-10 h-10 bg-orange-50 text-orange-700 rounded-full flex items-center justify-center font-black text-sm shrink-0 border border-orange-200/70">
                      {item.name.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-bold text-slate-900 text-xs sm:text-sm truncate">{item.name}</h4>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate">
                        {item.role && <span className="truncate">{item.role}</span>}
                        {item.role && item.city && <span aria-hidden="true">·</span>}
                        {item.city && <span>{item.city}</span>}
                        {!item.role && !item.city && (
                          <span>{pick('عميل مسجل', 'Kayıtlı Müşteri', 'Verified Customer')}</span>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        {/* Centered Single Write-a-Review Button Below Reviews */}
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={() => {
              setShowReviewForm((prev) => !prev);
              setReviewFeedback(null);
            }}
            className="inline-flex items-center justify-center gap-2 bg-white hover:bg-orange-600 text-slate-800 hover:text-white border border-slate-300 hover:border-orange-600 font-bold text-xs sm:text-sm px-5 py-2.5 rounded-xl transition-colors cursor-pointer whitespace-nowrap shadow-2xs"
          >
            <i className={`fas ${showReviewForm ? 'fa-times' : 'fa-pen-to-square'} text-xs`}></i>
            <span>
              {showReviewForm
                ? pick('إغلاق نموذج التقييم', 'Formu Kapat', 'Close Review Form')
                : pick('شاركنا تقييمك', 'Yorum Ekle', 'Write a Review')}
            </span>
          </button>
        </div>

        {/* Collapsible Live Review Submission Form */}
        {showReviewForm && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 mt-6 max-w-4xl mx-auto shadow-xs text-start">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                  {pick('شارك تجربتك مع علاء ريكلام', 'Alaa Reklam Deneyiminizi Paylaşın', 'Share Your Experience')}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {pick(
                    'يُحفظ تقييمك مباشرة ويظهر لجميع العملاء لمساعدتهم في اختيار المطبوعات واللوحات.',
                    'Yorumunuz doğrudan kaydedilir ve diğer müşterilere rehber olur.',
                    'Your review is saved directly and displayed live for shoppers.'
                  )}
                </p>
              </div>
              {!currentUser && (
                <button
                  type="button"
                  onClick={handleQuickGoogleLogin}
                  disabled={isSigningIn}
                  className="inline-flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <i className="fab fa-google text-amber-400"></i>
                  <span>
                    {isSigningIn
                      ? pick('جارٍ الدخول...', 'Giriş yapılıyor...', 'Signing in...')
                      : pick('تسجيل الدخول بحساب Google للتوثيق', 'Doğrulama için Google ile Giriş Yap', 'Sign in with Google to Post')}
                  </span>
                </button>
              )}
            </div>

            {reviewFeedback && (
              <div
                className={`mb-4 px-4 py-3 rounded-xl text-xs font-bold border ${
                  reviewFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {reviewFeedback.text}
              </div>
            )}

            <form onSubmit={handlePublishReview} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {pick('الاسم الكامل', 'Adınız Soyadınız', 'Full Name')} *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={reviewName}
                    onChange={(e) => setReviewName(e.target.value)}
                    placeholder={pick('مثال: محمد العلي', 'Örn: Ahmet Demir', 'Your name')}
                    className="w-full bg-slate-50 focus:bg-white border border-slate-200 focus:border-orange-500 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 outline-none transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {pick('اسم المشروع أو الشركة (اختياري)', 'İşletme / Şirket (İsteğe bağlı)', 'Business / Role (Optional)')}
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={reviewRole}
                    onChange={(e) => setReviewRole(e.target.value)}
                    placeholder={pick('مثال: مطعم / شركة عقارية', 'Örn: Kafe Sahibi - Mersin', 'e.g. Store Owner')}
                    className="w-full bg-slate-50 focus:bg-white border border-slate-200 focus:border-orange-500 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 outline-none transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {pick('الخدمة أو المنتج', 'Alınan Hizmet / Ürün', 'Service / Product')}
                  </label>
                  <select
                    value={reviewService}
                    onChange={(e) => setReviewService(e.target.value)}
                    className="w-full bg-slate-50 focus:bg-white border border-slate-200 focus:border-orange-500 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 outline-none transition"
                  >
                    {SERVICE_REVIEW_OPTIONS.map((opt, i) => {
                      const label = isAr ? opt.ar : isEn ? opt.en : opt.tr;
                      return (
                        <option key={i} value={label}>
                          {label}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-700">
                    {pick('تقييمك:', 'Puanınız:', 'Your Rating:')}
                  </span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onMouseEnter={() => setReviewHoverRating(star)}
                        onMouseLeave={() => setReviewHoverRating(0)}
                        onClick={() => setReviewRating(star)}
                        aria-label={`${star} / 5`}
                        className="p-1 text-lg transition-transform hover:scale-110 cursor-pointer"
                      >
                        <i
                          className={`${(reviewHoverRating || reviewRating) >= star ? 'fas text-amber-400' : 'far text-slate-300'} fa-star`}
                        ></i>
                      </button>
                    ))}
                  </div>
                  <span className="text-xs font-mono font-bold text-slate-600 tabular-nums">
                    {reviewRating}.0 / 5
                  </span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    {pick('تعليقك وتجربتك مع الجودة والتسليم', 'Yorumunuz ve Deneyiminiz', 'Your Review')} *
                  </label>
                  <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                    {reviewComment.length}/1500
                  </span>
                </div>
                <textarea
                  rows={3}
                  required
                  maxLength={1500}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder={pick(
                    'اكتب رأيك الصادق حول جودة الطباعة، الألوان، سرعة الشحن، أو التعامل...',
                    'Baskı kalitesi, teslimat hızı ve hizmet deneyiminiz hakkında görüşlerinizi yazın...',
                    'Share honest feedback about print quality, colors, shipping speed, or service...'
                  )}
                  className="w-full bg-slate-50 focus:bg-white border border-slate-200 focus:border-orange-500 rounded-xl p-3.5 text-xs sm:text-sm text-slate-900 outline-none transition resize-y"
                />
              </div>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowReviewForm(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 transition cursor-pointer"
                >
                  {pick('إلغاء', 'İptal', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingReview || !currentUser}
                  className="bg-orange-600 hover:bg-orange-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-xs sm:text-sm px-6 py-2.5 rounded-xl transition cursor-pointer flex items-center gap-2"
                >
                  <i className={`fas ${isSubmittingReview ? 'fa-spinner fa-spin' : 'fa-paper-plane'} text-xs`}></i>
                  <span>{pick('نشر التقييم الآن', 'Yorumu Yayınla', 'Publish Review')}</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Payment Methods & Authentic Trust Guarantees */}
        <div className="mt-10 pt-8 border-t border-slate-200/80 w-full">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

            {/* Card 1: Safe Shopping & Payment Methods (Clickable real brand vectors) */}
            <div className="bg-white border border-slate-200/80 p-4 sm:p-5 rounded-2xl flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-3">
                <div className="text-start">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <i className="fas fa-shield-alt text-orange-600 text-sm"></i>
                    <span>{pick('التسوق والدفع الآمن', 'Güvenli Alışveriş ve Ödeme', 'Safe Shopping & Payments')}</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {pick('اضغط على أي وسيلة دفع لعرض التفاصيل والأمان', 'Detaylar için ödeme yöntemine tıklayın', 'Click any payment method for security details')}
                  </p>
                </div>
                {setPage && (
                  <button
                    type="button"
                    onClick={() => navigateToPolicy('legal-payment')}
                    className="text-[11px] font-bold text-orange-600 hover:text-orange-700 underline underline-offset-4 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {pick('سياسة الدفع', 'Ödeme Politikası', 'Payment Policy')}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 w-full">
                {/* VISA */}
                <button
                  type="button"
                  onClick={() => setActiveTrustModal(TRUST_DETAILS_MAP.visa)}
                  title="Visa — 3D Secure"
                  className="group bg-slate-50/70 hover:bg-white p-2.5 rounded-xl border border-slate-200/90 hover:border-blue-600 h-14 flex items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                >
                  <svg viewBox="0 0 120 40" className="h-7 w-auto" role="img" aria-label="Visa">
                    <text
                      x="60"
                      y="29"
                      textAnchor="middle"
                      fill="#1434CB"
                      fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
                      fontWeight="900"
                      fontStyle="italic"
                      fontSize="28"
                      letterSpacing="-1"
                    >
                      VISA
                    </text>
                    <path d="M18 11 L29 11 L26 16 L21 16 Z" fill="#F7B600" />
                  </svg>
                </button>

                {/* MASTERCARD */}
                <button
                  type="button"
                  onClick={() => setActiveTrustModal(TRUST_DETAILS_MAP.mastercard)}
                  title="Mastercard — ID Check"
                  className="group bg-slate-50/70 hover:bg-white p-2.5 rounded-xl border border-slate-200/90 hover:border-orange-500 h-14 flex flex-col items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                >
                  <svg viewBox="0 0 120 48" className="h-9 w-auto" role="img" aria-label="Mastercard">
                    <circle cx="48" cy="20" r="14" fill="#EB001B" />
                    <circle cx="72" cy="20" r="14" fill="#F79E1B" />
                    <path d="M60 9.1 A 14 14 0 0 1 60 30.9 A 14 14 0 0 1 60 9.1 Z" fill="#FF5F00" />
                    <text
                      x="60"
                      y="44"
                      textAnchor="middle"
                      fill="#1E293B"
                      fontFamily="system-ui, -apple-system, sans-serif"
                      fontWeight="700"
                      fontSize="10.5"
                    >
                      mastercard
                    </text>
                  </svg>
                </button>

                {/* TROY */}
                <button
                  type="button"
                  onClick={() => setActiveTrustModal(TRUST_DETAILS_MAP.troy)}
                  title="TROY — Türkiye’nin Ödeme Yöntemi"
                  className="group bg-slate-50/70 hover:bg-white p-2.5 rounded-xl border border-slate-200/90 hover:border-cyan-600 h-14 flex items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                >
                  <svg viewBox="0 0 120 44" className="h-8 w-auto" role="img" aria-label="TROY">
                    <text
                      x="58"
                      y="27"
                      textAnchor="middle"
                      fill="#00A9CE"
                      fontFamily="system-ui, -apple-system, sans-serif"
                      fontWeight="900"
                      fontSize="26"
                      letterSpacing="-0.5"
                    >
                      troy
                    </text>
                    <path d="M26 34 Q 60 40 94 34" stroke="#0F172A" strokeWidth="3" strokeLinecap="round" fill="none" />
                  </svg>
                </button>

                {/* IBAN / FAST Bank Transfer */}
                <button
                  type="button"
                  onClick={() => setActiveTrustModal(TRUST_DETAILS_MAP.iban)}
                  title={pick('تحويل بنكي IBAN / FAST', 'Banka Havalesi IBAN / FAST', 'Bank Transfer IBAN')}
                  className="group bg-slate-50/70 hover:bg-white p-2.5 rounded-xl border border-slate-200/90 hover:border-emerald-600 h-14 flex items-center justify-center gap-1.5 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                >
                  <i className="fas fa-university text-emerald-700 text-base shrink-0"></i>
                  <div className="text-start leading-snug">
                    <span className="block text-[11px] font-black text-slate-900">IBAN / FAST</span>
                    <span className="block text-[9.5px] font-semibold text-emerald-700">
                      {pick('حوالة بنكية', 'Havale / EFT', 'Bank Transfer')}
                    </span>
                  </div>
                </button>
              </div>
            </div>

            {/* Card 2: Authentic Quality, Legal & Technical Guarantees (Clickable & Verifiable) */}
            <div className="bg-white border border-slate-200/80 p-4 sm:p-5 rounded-2xl flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-3">
                <div className="text-start">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <i className="fas fa-certificate text-emerald-600 text-sm"></i>
                    <span>{pick('ضمانات الحماية والجودة الفعلية', 'Gerçek Güvenlik ve Kalite Garantileri', 'Verified Security & Quality Guarantees')}</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {pick('معايير حماية فعلية مفعّلة في المتجر — اضغط للتحقق والاطلاع', 'Aktif koruma ve yasal belgeler — incelemek için tıklayın', 'Active protections enforced on this store — click to inspect')}
                  </p>
                </div>
                {setPage && (
                  <button
                    type="button"
                    onClick={() => navigateToPolicy('legal-kvkk')}
                    className="text-[11px] font-bold text-emerald-700 hover:text-emerald-800 underline underline-offset-4 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {pick('الوثائق القانونية', 'Yasal Belgeler', 'Legal Docs')}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 w-full">
                {/* 1. SSL 256-Bit HTTPS */}
                <button
                  type="button"
                  onClick={() => setActiveTrustModal(TRUST_DETAILS_MAP.ssl)}
                  className="bg-slate-50/70 hover:bg-white p-2.5 rounded-xl border border-slate-200/90 hover:border-emerald-600 h-14 flex items-center justify-center gap-2 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                >
                  <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <i className="fas fa-lock text-xs"></i>
                  </span>
                  <div className="text-start leading-snug min-w-0">
                    <span className="block text-[11px] font-black text-slate-900 truncate">SSL 256-Bit</span>
                    <span className="block text-[9.5px] font-semibold text-emerald-700 truncate">HTTPS</span>
                  </div>
                </button>

                {/* 2. 3D Secure */}
                <button
                  type="button"
                  onClick={() => setActiveTrustModal(TRUST_DETAILS_MAP.secure3d)}
                  className="bg-slate-50/70 hover:bg-white p-2.5 rounded-xl border border-slate-200/90 hover:border-blue-600 h-14 flex items-center justify-center gap-2 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                >
                  <span className="w-7 h-7 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                    <i className="fas fa-shield-halved text-xs"></i>
                  </span>
                  <div className="text-start leading-snug min-w-0">
                    <span className="block text-[11px] font-black text-slate-900 truncate">3D Secure</span>
                    <span className="block text-[9.5px] font-semibold text-blue-700 truncate">PCI-DSS</span>
                  </div>
                </button>

                {/* 3. KVKK 6698 */}
                <button
                  type="button"
                  onClick={() => setActiveTrustModal(TRUST_DETAILS_MAP.kvkk)}
                  className="bg-slate-50/70 hover:bg-white p-2.5 rounded-xl border border-slate-200/90 hover:border-indigo-600 h-14 flex items-center justify-center gap-2 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                >
                  <span className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                    <i className="fas fa-user-shield text-xs"></i>
                  </span>
                  <div className="text-start leading-snug min-w-0">
                    <span className="block text-[11px] font-black text-slate-900 truncate">KVKK</span>
                    <span className="block text-[9.5px] font-semibold text-indigo-700 truncate">
                      {pick('قانون 6698', '6698 Uyumlu', 'Law 6698')}
                    </span>
                  </div>
                </button>

                {/* 4. Official e-Fatura & Print Guarantee */}
                <button
                  type="button"
                  onClick={() => setActiveTrustModal(TRUST_DETAILS_MAP.warranty)}
                  className="bg-slate-50/70 hover:bg-white p-2.5 rounded-xl border border-slate-200/90 hover:border-orange-500 h-14 flex items-center justify-center gap-2 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                >
                  <span className="w-7 h-7 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                    <i className="fas fa-file-invoice text-xs"></i>
                  </span>
                  <div className="text-start leading-snug min-w-0">
                    <span className="block text-[11px] font-black text-slate-900 truncate">
                      {pick('فاتورة رسمية', 'e-Fatura', 'e-Invoice')}
                    </span>
                    <span className="block text-[9.5px] font-semibold text-orange-700 truncate">
                      {pick('ضمان طباعة', 'Kalite Garantisi', 'Print Guarantee')}
                    </span>
                  </div>
                </button>
              </div>
            </div>

          </div>
        </div>
      </div>

      {/* Interactive Payment & Trust Verification Modal */}
      {activeTrustModal && (
        <div
          className="fixed inset-0 z-[99999] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setActiveTrustModal(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 text-start space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className={`w-11 h-11 rounded-xl bg-slate-100 flex items-center justify-center text-lg shrink-0 ${activeTrustModal.accentColor}`}>
                  <i className={`fas ${activeTrustModal.icon}`}></i>
                </div>
                <div>
                  <h4 className="text-base font-extrabold text-slate-900 leading-snug">
                    {pick(activeTrustModal.titleAr, activeTrustModal.titleTr, activeTrustModal.titleEn)}
                  </h4>
                  <p className="text-xs font-semibold text-slate-500 mt-0.5">
                    {pick(activeTrustModal.subtitleAr, activeTrustModal.subtitleTr, activeTrustModal.subtitleEn)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTrustModal(null)}
                aria-label={pick('إغلاق', 'Kapat', 'Close')}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed bg-slate-50 border border-slate-200/80 rounded-xl p-4">
              {pick(activeTrustModal.detailsAr, activeTrustModal.detailsTr, activeTrustModal.detailsEn)}
            </p>

            {activeTrustModal.id === 'ssl' && typeof window !== 'undefined' && (
              <div className="flex items-center justify-between text-xs bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 text-emerald-800 font-bold">
                <span>{pick('حالة الاتصال الحالي:', 'Mevcut Bağlantı:', 'Current Protocol:')}</span>
                <span className="font-mono uppercase">{window.location.protocol.replace(':', '')} ✓</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setActiveTrustModal(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                {pick('إغلاق', 'Kapat', 'Close')}
              </button>
              {setPage && (
                <button
                  type="button"
                  onClick={() => navigateToPolicy(activeTrustModal.targetPage)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-orange-600 hover:bg-orange-700 text-white transition cursor-pointer flex items-center gap-1.5"
                >
                  <span>{pick(activeTrustModal.ctaAr, activeTrustModal.ctaTr, activeTrustModal.ctaEn)}</span>
                  <i className={`fas fa-arrow-${isAr ? 'left' : 'right'} text-[10px]`}></i>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
});

const CLIENT_LOGOS_DATA = [
  {
    name: "Saray Restaurant",
    svg: (
      <svg className="h-8 w-auto text-slate-400 group-hover:text-amber-600 transition-colors duration-300" viewBox="0 0 160 40" fill="currentColor">
        <g transform="translate(5, 5)">
          <path d="M15 2 A 12 12 0 0 0 3 14 A 12 12 0 0 0 15 26 A 12 12 0 0 0 27 14 A 12 12 0 0 0 15 2" className="opacity-30" />
          <path d="M11 9 C 11 9, 13 7, 15 7 C 17 7, 19 9, 19 9 L 19 19 C 19 19, 17 21, 15 21 C 13 21, 11 19, 11 19 Z" />
          <path d="M15 4 L 15 7 M9 14 L 11 14 M19 14 L 21 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </g>
        <text x="42" y="25" fontSize="18" fontWeight="bold" fontFamily="serif" letterSpacing="2">SARAY</text>
        <text x="42" y="34" fontSize="8" fontWeight="bold" fontFamily="sans-serif" letterSpacing="1" className="opacity-60">RESTAURANT</text>
      </svg>
    )
  },
  {
    name: "Golden Real Estate",
    svg: (
      <svg className="h-8 w-auto text-slate-400 group-hover:text-yellow-600 transition-colors duration-300" viewBox="0 0 180 40" fill="currentColor">
        <g transform="translate(5, 4)">
          <circle cx="16" cy="16" r="14" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M16 7 L 8 15 L 11 15 L 11 23 L 15 23 L 15 18 L 17 18 L 17 23 L 21 23 L 21 15 L 24 15 Z" />
        </g>
        <text x="44" y="22" fontSize="16" fontWeight="900" fontFamily="sans-serif" letterSpacing="3">GOLDEN</text>
        <text x="44" y="32" fontSize="8" fontWeight="bold" fontFamily="sans-serif" letterSpacing="1.5" className="opacity-60">REAL ESTATE</text>
      </svg>
    )
  },
  {
    name: "Yıldız Group",
    svg: (
      <svg className="h-8 w-auto text-slate-400 group-hover:text-orange-600 transition-colors duration-300" viewBox="0 0 160 40" fill="currentColor">
        <g transform="translate(5, 5)">
          <polygon points="15,2 18,10 27,10 20,15 23,24 15,18 7,24 10,15 3,10 12,10" />
          <path d="M 2 24 L 28 24" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3,3" />
        </g>
        <text x="42" y="23" fontSize="16" fontWeight="900" fontStyle="italic" fontFamily="sans-serif" letterSpacing="1">YILDIZ</text>
        <text x="42" y="32" fontSize="8" fontWeight="bold" fontFamily="sans-serif" letterSpacing="2" className="opacity-60">HOLDING</text>
      </svg>
    )
  },
  {
    name: "Alp İnşaat",
    svg: (
      <svg className="h-8 w-auto text-slate-400 group-hover:text-emerald-600 transition-colors duration-300" viewBox="0 0 160 40" fill="currentColor">
        <g transform="translate(5, 5)">
          <path d="M4 25 L 12 7 L 20 25 Z" />
          <path d="M15 25 L 21 12 L 27 25 Z" className="opacity-60" />
          <path d="M0 25 L 6 15 L 12 25 Z" className="opacity-80" />
        </g>
        <text x="38" y="23" fontSize="18" fontWeight="900" fontFamily="sans-serif" letterSpacing="2">ALP</text>
        <text x="38" y="32" fontSize="8" fontWeight="bold" fontFamily="sans-serif" letterSpacing="3" className="opacity-60">INSAAT</text>
      </svg>
    )
  },
  {
    name: "Pera Bakery",
    svg: (
      <svg className="h-8 w-auto text-slate-400 group-hover:text-orange-500 transition-colors duration-300" viewBox="0 0 160 40" fill="currentColor">
        <g transform="translate(5, 5)">
          <path d="M15 25 C 10 20, 10 10, 15 3 C 20 10, 20 20, 15 25 Z" className="opacity-30" />
          <circle cx="15" cy="8" r="2" />
          <circle cx="11" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
          <circle cx="11" cy="17" r="2" />
          <circle cx="19" cy="17" r="2" />
          <path d="M15 8 L 15 26" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </g>
        <text x="38" y="23" fontSize="18" fontWeight="bold" fontStyle="italic" fontFamily="serif" letterSpacing="1">Pera</text>
        <text x="38" y="32" fontSize="8" fontWeight="bold" fontFamily="sans-serif" letterSpacing="2.5" className="opacity-60">BAKERY</text>
      </svg>
    )
  },
  {
    name: "Mersin Port",
    svg: (
      <svg className="h-8 w-auto text-slate-400 group-hover:text-cyan-600 transition-colors duration-300" viewBox="0 0 170 40" fill="currentColor">
        <g transform="translate(5, 5)">
          <circle cx="15" cy="7" r="3" fill="none" stroke="currentColor" strokeWidth="2.5" />
          <path d="M15 7 L 15 21" stroke="currentColor" strokeWidth="2.5" />
          <path d="M7 12 L 23 12" stroke="currentColor" strokeWidth="2" />
          <path d="M6 16 C 6 22, 24 22, 24 16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        </g>
        <text x="38" y="22" fontSize="16" fontWeight="900" fontFamily="sans-serif" letterSpacing="1">MERSIN</text>
        <text x="38" y="32" fontSize="8" fontWeight="bold" fontFamily="sans-serif" letterSpacing="4" className="opacity-60">PORT</text>
      </svg>
    )
  }
];

const ClientLogos: React.FC<{ lang: Lang; siteConfig?: SiteConfig }> = React.memo(() => {
    return null;
});

const SummerOfferWidget: React.FC<{ lang: Lang; onExploreClick?: () => void; siteConfig?: SiteConfig }> = React.memo(({ lang, onExploreClick, siteConfig }) => {
  const isAr = lang === 'ar';
  const promos = siteConfig?.promos || DEFAULT_SITE_CONFIG.promos;
  
  if (promos.summerOfferActive === false) {
    return null;
  }

  const activeSeason = getActiveSeasonalPromo('auto');
  const isLegacySummer = !promos.summerOfferTitleAr || promos.summerOfferTitleAr.includes('عرض الصيف');
  const badgeTitle = isAr
    ? (!isLegacySummer ? promos.summerOfferTitleAr! : activeSeason.badgeAr)
    : (!isLegacySummer && promos.summerOfferTitleTr ? promos.summerOfferTitleTr : activeSeason.badgeTr);
  const offerText = isAr 
    ? (!isLegacySummer && promos.summerOfferTextAr ? promos.summerOfferTextAr : activeSeason.announcementAr)
    : (!isLegacySummer && promos.summerOfferTextTr ? promos.summerOfferTextTr : activeSeason.announcementTr);

  return (
    <div className="bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 text-slate-950 shadow-md relative overflow-hidden border-b border-amber-400/40 py-3 px-3 sm:px-5 lg:px-8 z-20">
      <div className="w-full max-w-[1680px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-start">
        <div className="flex items-center gap-2.5 text-xs sm:text-sm font-black text-slate-950">
          <span className="bg-slate-950 text-amber-400 text-[10px] sm:text-xs uppercase px-2.5 py-1 rounded-lg font-black tracking-wider shrink-0 flex items-center gap-1 shadow-xs">
            <i className={`fas ${activeSeason.icon} text-amber-400`}></i>
            {badgeTitle}
          </span>
          <p className="leading-snug">
            {offerText}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onExploreClick && (
            <button
              onClick={onExploreClick}
              className="bg-white hover:bg-orange-50 text-orange-700 border border-orange-200 font-black text-xs px-3.5 py-1.5 rounded-xl shadow-2xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <span>{isAr ? 'استكشف العروض' : 'Fırsatları İncele'}</span>
              <i className="fas fa-arrow-left text-[10px] rtl:rotate-0 ltr:rotate-180"></i>
            </button>
          )}
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('alaa-open-ai-chat', { detail: { initialQuery: isAr ? 'استفسار عن خصم العرض' : 'İndirim hakkında bilgi' } }))}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs px-3.5 py-1.5 rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer"
          >
            <i className="fas fa-headset text-sm"></i>
            <span>{isAr ? 'استفسار مباشر' : 'Canlı Destek'}</span>
          </button>
        </div>
      </div>
    </div>
  );
});

const PromoBanner: React.FC<{ lang: Lang; siteConfig?: SiteConfig }> = React.memo(({ lang, siteConfig }) => {
  const isAr = lang === 'ar';
  const promos = siteConfig?.promos || DEFAULT_SITE_CONFIG.promos;

  const title = isAr ? (promos.ctaBannerTitleAr || 'لديك تصميم جاهز؟') : (promos.ctaBannerTitleTr || 'Tasarımınız Hazır mı?');
  const subtitle = isAr 
    ? (promos.ctaBannerSubtitleAr || 'أرسل ملفك الآن ونحن نتكفل بالباقي بجودة لا تضاهى.')
    : (promos.ctaBannerSubtitleTr || 'Dosyanızı şimdi gönderin, gerisini eşsiz kalitemizle biz halledelim.');
  const buttonText = isAr ? (promos.ctaBannerButtonTextAr || 'تواصل معنا هاتفياً') : (promos.ctaBannerButtonTextTr || 'Bizi Arayın');
  const phone = promos.ctaBannerPhone || CONTACT_INFO.phone;

  return (
    <div className="bg-gradient-to-r from-orange-600 via-orange-500 to-amber-500 text-white py-10 md:py-12 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full blur-3xl transform translate-x-1/2 -translate-y-1/2"></div>
        <div className="absolute bottom-0 left-0 w-64 h-64 bg-white/10 rounded-full blur-3xl transform -translate-x-1/2 translate-y-1/2"></div>
        
        <div className="w-full max-w-[1680px] mx-auto px-3 sm:px-5 lg:px-8 relative z-10 flex flex-col md:flex-row items-center justify-between gap-6 text-center md:text-start">
            <div>
                <h2 className="text-xl md:text-2xl font-extrabold mb-1.5 text-white">
                    {title}
                </h2>
                <p className="text-orange-50 text-sm md:text-base font-medium">
                    {subtitle}
                </p>
            </div>
            <a 
                href={`tel:${phone}`} 
                className="bg-white text-orange-600 px-8 py-3 rounded-xl font-extrabold hover:bg-orange-50 transition shadow-md flex items-center gap-2"
            >
                <i className="fas fa-phone text-lg text-orange-600"></i>
                {buttonText}
            </a>
        </div>
    </div>
  );
});

/**
 * Dynamic Home Statistics Counter Widget
 */
const HomeStatisticsWidget: React.FC<{ lang: Lang; siteConfig?: SiteConfig }> = React.memo(({ lang, siteConfig }) => {
  const isAr = lang === 'ar';
  const statsConfig = siteConfig?.stats;

  if (!statsConfig || statsConfig.enabled !== true || !Array.isArray(statsConfig.stats) || statsConfig.stats.length === 0) {
    return null;
  }

  return (
    <section className="py-10 bg-white border-b border-zinc-200/80">
      <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-10">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 md:gap-8 text-center">
          {(statsConfig.stats || []).map((st, idx) => (
            <div
              key={st.id}
              className={`${idx > 0 ? 'md:border-s md:border-zinc-200 md:ps-6' : ''}`}
            >
              <div className="text-2xl sm:text-3xl font-extrabold text-zinc-950 font-mono tabular-nums mb-1">
                {st.number}
              </div>
              <div className="text-xs sm:text-sm font-medium text-zinc-500 leading-snug">
                {isAr ? st.labelAr : st.labelTr}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
});

/**
 * Dynamic Home Visual Banners Widget
 */
const HomeDynamicBanners: React.FC<{ lang: Lang; siteConfig?: SiteConfig; setPage?: (p: string) => void }> = React.memo(({ lang, siteConfig }) => {
  const isAr = lang === 'ar';
  const banners = (siteConfig?.promos?.banners || DEFAULT_SITE_CONFIG.promos.banners || []).filter(b => b.isActive);

  if (!banners.length) return null;

  return (
    <section className="py-10 md:py-14 bg-[#fafafa] border-b border-zinc-200/80">
      <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-10">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {banners.map((banner) => (
            <div
              key={banner.id}
              className="relative rounded-2xl overflow-hidden h-52 sm:h-60 md:h-72 border border-zinc-200 bg-zinc-950 select-none"
            >
              {banner.imageUrl?.trim() ? (
                <img
                  src={getOptimizedImageUrl(banner.imageUrl.trim(), { width: 960, quality: 'auto', format: 'auto' })}
                  srcSet={getResponsiveImageSrcSet(banner.imageUrl.trim(), [480, 768, 1080])}
                  sizes="(max-width: 768px) 94vw, 46vw"
                  width={960}
                  height={540}
                  alt={isAr ? banner.titleAr : banner.titleTr}
                  className="w-full h-full object-cover"
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-full h-full bg-zinc-900" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-zinc-950/90 via-zinc-950/45 to-transparent flex flex-col justify-end p-5 sm:p-7 text-white text-start">
                {banner.badgeAr && (
                  <span className="text-xs font-semibold text-orange-400 mb-1.5">
                    {isAr ? banner.badgeAr : banner.badgeTr || banner.badgeAr}
                  </span>
                )}
                <h3 className="text-lg sm:text-xl md:text-2xl font-extrabold text-white leading-snug mb-1.5 line-clamp-1">
                  {isAr ? banner.titleAr : banner.titleTr}
                </h3>
                {banner.subtitleAr && (
                  <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed line-clamp-2 max-w-lg">
                    {isAr ? banner.subtitleAr : banner.subtitleTr}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
});

// --- New Component: Curated Products for Homepage ---
interface LatestProductsProps {
    products?: Product[];
    currentUser?: User | null;
    lang: Lang;
    onOpenModal: (product: Product) => void;
    onOpenOptionModal?: (product: Product) => void;
    onViewAll: () => void;
    favorites?: string[];
    toggleFavorite?: (id: string) => void;
    addToCart?: (item: CartItem) => void;
}

const LatestProducts: React.FC<LatestProductsProps> = React.memo(({ 
    products = [],
    currentUser,
    lang, 
    onOpenModal, 
    onOpenOptionModal, 
    onViewAll, 
    favorites = [], 
    toggleFavorite, 
    addToCart 
}) => {
    const { siteConfig } = useSiteConfig();
    const catalog = (products && products.length > 0) ? products : PRODUCTS_DB;
    const mostReqControl = siteConfig?.recommendationsControl?.mostRequested;
    const isSectionEnabled = mostReqControl ? mostReqControl.enabled !== false : true;
    const maxDisplayCount = mostReqControl?.maxDisplayCount || 8;
    const shortcutSkus: string[] = mostReqControl?.customSkus || [];
    const cmsItems = siteConfig?.mostRequested?.items || [];

    const seenIds = new Set<string>();
    const matchedProducts: Product[] = [];

    const hasRealProductPhoto = (p: Product): boolean => {
        const raw = typeof p.image === 'string' ? p.image.trim() : '';
        if (raw && !raw.startsWith('data:image/svg') && raw !== NO_IMAGE_PLACEHOLDER_SVG) return true;
        const resolved = getProductDefaultImage(p);
        return Boolean(resolved && !resolved.startsWith('data:image/svg') && resolved !== NO_IMAGE_PLACEHOLDER_SVG);
    };

    // 1. Resolve live shortcut SKUs from recommendationsControl.mostRequested directly against the master catalog
    shortcutSkus.forEach((sku: string) => {
        const found = catalog.find(p => p.id === sku || p.sku === sku || (p.id && String(p.id).toUpperCase() === String(sku).toUpperCase()));
        if (found && !seenIds.has(found.id)) {
            seenIds.add(found.id);
            matchedProducts.push(found);
        }
    });

    // 2. Resolve any CMS featured item references directly against the master catalog (never using stale copied fields)
    if (cmsItems.length > 0) {
        cmsItems.forEach((item: any) => {
            const itemId = item.id || item.productId || item.sku;
            const found = catalog.find(p => p.id === itemId || p.sku === itemId || (p.id && String(p.id).toUpperCase() === String(itemId).toUpperCase()));
            if (found && !seenIds.has(found.id)) {
                seenIds.add(found.id);
                matchedProducts.push(found);
            }
        });
    }

    // 3. Fill remaining slots from flagged Best Seller products (`bestSeller: true`) and curated flagship items with real photos
    if (matchedProducts.length < maxDisplayCount) {
        for (const p of catalog) {
            if (matchedProducts.length >= maxDisplayCount) break;
            if (p.bestSeller === true && !seenIds.has(p.id) && hasRealProductPhoto(p)) {
                seenIds.add(p.id);
                matchedProducts.push(p);
            }
        }
        const defaultShowcaseIds = [
            'S-COK-KKBL',
            '115-A4-SERIES',
            'KRAFT-BAG',
            'Pizza',
            'PRJ-DAMLA',
            'ORUMCEK-STAND',
            'FOLYO-GRI-SERIES',
            'MAG-56'
        ];
        defaultShowcaseIds.forEach(id => {
            if (matchedProducts.length >= maxDisplayCount) return;
            const found = catalog.find(p => p.id === id || p.sku === id);
            if (found && !seenIds.has(found.id) && hasRealProductPhoto(found)) {
                seenIds.add(found.id);
                matchedProducts.push(found);
            }
        });
        // Next pass: fill strictly from products that HAVE real images
        for (const p of catalog) {
            if (matchedProducts.length >= maxDisplayCount) break;
            if (!seenIds.has(p.id) && hasRealProductPhoto(p)) {
                seenIds.add(p.id);
                matchedProducts.push(p);
            }
        }
        // Final safety fallback only if catalog has fewer imaged products than maxDisplayCount
        for (const p of catalog) {
            if (matchedProducts.length >= maxDisplayCount) break;
            if (!seenIds.has(p.id)) {
                seenIds.add(p.id);
                matchedProducts.push(p);
            }
        }
    }

    const finalDisplay = matchedProducts.slice(0, maxDisplayCount);

    if (!isSectionEnabled || finalDisplay.length === 0) return null;

    const sectionTitle =
        lang === 'ar'
            ? (mostReqControl?.titleAr || 'الأكثر طلباً')
            : lang === 'en'
            ? 'Bestsellers'
            : (mostReqControl?.titleTr || 'En Çok Satanlar');

    const sectionSubtitle =
        lang === 'ar'
            ? (mostReqControl?.subtitleAr || 'خدماتنا الإعلانية ومطبوعاتنا الأكثر طلباً ورواجاً في تركيا')
            : lang === 'en'
            ? 'Our most demanded printing and advertising services in Turkey'
            : (mostReqControl?.subtitleTr || "Türkiye'de en çok tercih edilen reklam ve baskı çözümlerimiz");

    return (
        <section className="py-14 md:py-20 bg-white">
            <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-10">
                <div className="flex flex-col items-center text-center gap-1.5 max-w-2xl mx-auto mb-8 md:mb-10">
                    <p className="text-xs font-semibold text-orange-600">
                        {lang === 'ar' ? 'مختارات المطبعة' : lang === 'en' ? 'Featured Collection' : 'Öne Çıkan Ürünler'}
                    </p>
                    <h2 className="text-2xl md:text-3xl font-extrabold text-zinc-950 tracking-tight">
                        {sectionTitle}
                    </h2>
                    <p className="text-zinc-500 text-sm">
                        {sectionSubtitle}
                    </p>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5 lg:gap-6">
                    {finalDisplay.map(product => (
                        <ProductCard 
                            key={product.id} 
                            product={product} 
                            lang={lang} 
                            currentUser={currentUser}
                            onOpenModal={onOpenModal}
                            onOpenOptionModal={onOpenOptionModal}
                            isFavorite={favorites?.some(f => String(f) === String(product.id))}
                            toggleFavorite={toggleFavorite}
                            addToCart={addToCart}
                        />
                    ))}
                </div>

                <div className="mt-8 flex justify-center">
                    <a
                        href={getCategoryUrl(0, lang)}
                        onClick={(e) => {
                            if (isModifiedClick(e)) return;
                            e.preventDefault();
                            onViewAll();
                        }}
                        className="inline-flex items-center justify-center gap-2 bg-white border border-zinc-300 text-zinc-900 px-5 py-2.5 rounded-xl font-semibold text-xs sm:text-sm hover:bg-zinc-900 hover:text-white hover:border-zinc-900 transition-colors duration-150 cursor-pointer no-underline whitespace-nowrap shadow-2xs"
                    >
                        <span>{lang === 'ar' ? 'عرض كل المنتجات' : lang === 'en' ? 'View All Products' : 'Tüm Ürünleri Gör'}</span>
                        <i className={`fas ${lang === 'ar' ? 'fa-arrow-left' : 'fa-arrow-right'} text-xs`}></i>
                    </a>
                </div>
            </div>
        </section>
    );
});

export { FeaturedCategories, Testimonials, ClientLogos, PromoBanner, LatestProducts, SummerOfferWidget, HomeStatisticsWidget, HomeDynamicBanners };
