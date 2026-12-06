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
    wrapper: 'bg-zinc-900/90 text-white border border-zinc-800/60',
    icon: 'text-orange-400',
  },
  vip: {
    wrapper: 'bg-zinc-900/90 text-white border border-zinc-800/60',
    icon: 'text-amber-400',
  },
  shipping: {
    wrapper: 'bg-white/95 text-emerald-800 border border-emerald-200',
    icon: 'text-emerald-600',
  },
  bestseller: {
    wrapper: 'bg-white/95 text-zinc-900 border border-zinc-200',
    icon: 'text-orange-600',
  },
  fast: {
    wrapper: 'bg-white/95 text-zinc-900 border border-zinc-200',
    icon: 'text-amber-600',
  },
  coupon: {
    wrapper: 'bg-orange-600 text-white border border-orange-600',
    icon: 'text-white',
  },
  value: {
    wrapper: 'bg-white/95 text-zinc-900 border border-zinc-200',
    icon: 'text-orange-600',
  },
  craft: {
    wrapper: 'bg-white/95 text-zinc-900 border border-zinc-200',
    icon: 'text-zinc-700',
  },
  promo: {
    wrapper: 'bg-orange-600 text-white border border-orange-600',
    icon: 'text-white',
  },
};

const SIZE_CLASSES = {
  sm: {
    wrapper: 'px-2 py-0.5 gap-1 text-[10.5px] rounded-md',
    icon: 'text-[9.5px]',
  },
  md: {
    wrapper: 'px-2.5 py-1 gap-1.5 text-[11px] rounded-md',
    icon: 'text-[10px]',
  },
  lg: {
    wrapper: 'px-3 py-1 gap-1.5 text-xs rounded-lg',
    icon: 'text-[11px]',
  },
} as const;

export const ProductPromoBadge: React.FC<ProductPromoBadgeProps> = ({ badge, size = 'md' }) => {
  const tone = TONE_STYLES[badge.tone] || TONE_STYLES.promo;
  const dim = SIZE_CLASSES[size];

  return (
    <span
      className={`inline-flex items-center font-semibold tracking-tight leading-none select-none max-w-full backdrop-blur-xs shadow-2xs ${tone.wrapper} ${dim.wrapper}`}
    >
      <span className="truncate leading-snug">{badge.text}</span>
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
  maxBadges = 1,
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
