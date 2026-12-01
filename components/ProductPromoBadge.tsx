import React from 'react';
import { Lang, Product } from '../types';
import { PromoBadgeTone, ResolvedPromoBadge, resolveProductPromoBadges } from '../utils/productBadges';

interface ProductPromoBadgeProps {
  badge: ResolvedPromoBadge;
  size?: 'sm' | 'md' | 'lg';
}

const TONE_STYLES: Record<
  PromoBadgeTone,
  {
    wrapper: string;
    icon: string;
  }
> = {
  trend: {
    wrapper: 'bg-orange-600 text-white border border-orange-400/50 shadow-xs',
    icon: 'text-white',
  },
  vip: {
    wrapper: 'bg-orange-600 text-white border border-orange-400/50 shadow-xs',
    icon: 'text-white',
  },
  shipping: {
    wrapper: 'bg-emerald-600 text-white border border-emerald-400/50 shadow-xs',
    icon: 'text-white',
  },
  bestseller: {
    wrapper: 'bg-orange-600 text-white border border-orange-400/50 shadow-xs',
    icon: 'text-white',
  },
  fast: {
    wrapper: 'bg-amber-600 text-white border border-amber-400/50 shadow-xs',
    icon: 'text-white',
  },
  coupon: {
    wrapper: 'bg-orange-600 text-white border border-orange-400/50 shadow-xs',
    icon: 'text-white',
  },
  value: {
    wrapper: 'bg-amber-600 text-white border border-amber-400/50 shadow-xs',
    icon: 'text-white',
  },
  craft: {
    wrapper: 'bg-amber-600 text-white border border-amber-400/50 shadow-xs',
    icon: 'text-white',
  },
  promo: {
    wrapper: 'bg-orange-600 text-white border border-orange-400/50 shadow-xs',
    icon: 'text-white',
  },
};

const SIZE_CLASSES = {
  sm: {
    wrapper: 'px-1.5 py-0.5 gap-1 text-[8.5px] rounded-md',
    icon: 'text-[8px]',
  },
  md: {
    wrapper: 'px-2 py-0.5 gap-1 text-[10px] rounded-md',
    icon: 'text-[9.5px]',
  },
  lg: {
    wrapper: 'px-2.5 py-1 gap-1.5 text-[11px] rounded-md',
    icon: 'text-[10.5px]',
  },
} as const;

export const ProductPromoBadge: React.FC<ProductPromoBadgeProps> = ({ badge, size = 'md' }) => {
  const tone = TONE_STYLES[badge.tone] || TONE_STYLES.promo;
  const dim = SIZE_CLASSES[size];

  return (
    <span
      className={`inline-flex items-center font-bold tracking-tight leading-none select-none max-w-full ${tone.wrapper} ${dim.wrapper}`}
    >
      <i className={`fas ${badge.icon} shrink-0 ${tone.icon} ${dim.icon}`}></i>
      <span className="truncate leading-tight">{badge.text}</span>
    </span>
  );
};

interface ProductPromoBadgesStackProps {
  product: Product | null | undefined;
  lang: Lang;
  size?: 'sm' | 'md' | 'lg';
  maxBadges?: number;
  className?: string;
}

export const ProductPromoBadgesStack: React.FC<ProductPromoBadgesStackProps> = ({
  product,
  lang,
  size = 'md',
  maxBadges = 2,
  className = '',
}) => {
  const badges = resolveProductPromoBadges(product, lang, { maxBadges });
  if (badges.length === 0) return null;

  return (
    <div className={`flex flex-col items-start gap-1 min-w-0 ${className}`}>
      {badges.map((badge) => (
        <ProductPromoBadge key={badge.id} badge={badge} size={size} />
      ))}
    </div>
  );
};

export default ProductPromoBadgesStack;
