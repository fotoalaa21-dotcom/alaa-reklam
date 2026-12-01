/**
 * Product Image Helper for Alaa Reklam
 * Uses a clean, minimalist branded studio placeholder whenever a product does not yet have
 * an authentic uploaded photo — never random stock people photos.
 */

import { Product } from '../types';

// Clean, lightweight inline SVG studio placeholder (no external network request, never breaks)
export const NO_IMAGE_PLACEHOLDER_SVG =
  "data:image/svg+xml;charset=UTF-8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" fill="none">
      <rect width="400" height="300" fill="#F8FAFC"/>
      <rect x="20" y="20" width="360" height="260" rx="16" stroke="#E2E8F0" stroke-width="1.5" stroke-dasharray="6 6"/>
      <g transform="translate(172 110)" stroke="#94A3B8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="4" y="8" width="48" height="36" rx="6" fill="#FFFFFF"/>
        <circle cx="19" cy="21" r="4"/>
        <path d="M52 34L39 21L20 40"/>
        <path d="M29 31L22 25L4 40"/>
      </g>
      <text x="200" y="184" text-anchor="middle" fill="#64748B" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="600">ALAA REKLAM</text>
      <text x="200" y="204" text-anchor="middle" fill="#94A3B8" font-family="system-ui, -apple-system, sans-serif" font-size="11">بانتظار رفع صورة المنتج</text>
    </svg>`
  );

// Known legacy stock Unsplash URLs that were previously injected as default placeholders
const LEGACY_STOCK_PLACEHOLDER_IDS = [
  'photo-1572021335469-31706a17aaef',
  'photo-1588075592446-245ef79787f4',
  'photo-1533750516457-a7f992034fec',
  'photo-1586075010923-2dd4570fb338',
];

/**
 * Checks whether an image string is empty, invalid, or a legacy auto-assigned stock placeholder.
 */
export function isPlaceholderImage(imgUrl?: string | null): boolean {
  if (!imgUrl || typeof imgUrl !== 'string') return true;
  const lower = imgUrl.toLowerCase().trim();
  if (lower === '' || lower === 'undefined' || lower === 'null') return true;
  if (lower.startsWith('data:image/svg+xml')) return true;
  if (lower.includes('placehold.co')) return true;
  if (lower.includes('placeholder')) return true;
  if (lower.includes('images.unsplash.com')) return true;
  if (lower.startsWith('/images/products/')) return true;
  if (LEGACY_STOCK_PLACEHOLDER_IDS.some((id) => lower.includes(id))) return true;
  return false;
}

/**
 * Returns the authentic uploaded product image if present, or the clean branded studio placeholder.
 */
export function getProductDefaultImage(product?: Partial<Product> | null): string {
  if (product?.image && !isPlaceholderImage(product.image)) {
    return product.image;
  }
  if (Array.isArray(product?.images)) {
    const firstReal = product.images.find((u) => u && !isPlaceholderImage(u));
    if (firstReal) return firstReal;
  }
  return NO_IMAGE_PLACEHOLDER_SVG;
}

/**
 * Guarantees a non-empty src string for <img> elements (prevents React src="" warnings).
 */
export function getSafeImageSrc(
  src?: string | null,
  fallback: string = NO_IMAGE_PLACEHOLDER_SVG
): string {
  if (typeof src === 'string' && src.trim().length > 0) {
    return src.trim();
  }
  return fallback;
}

