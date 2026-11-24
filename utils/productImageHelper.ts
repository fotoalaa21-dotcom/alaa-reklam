/**
 * Professional Printing & Advertising Image Helper for Alaa Reklam
 * Provides high-resolution, professional Unsplash fallback images for products lacking authentic photos.
 */

import { Product } from '../types';

// Curated high-resolution Unsplash photography assets grouped by advertising & printing domains
const CATEGORY_UNSPLASH_MAP: Record<number | string, string[]> = {
  // 9: Business Cards (كروت فيزيت وبطاقات أعمال)
  9: [
    'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1563231362-e67c824c94c9?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1606857521015-7f9fcf423740?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1572021335469-31706a17aaef?auto=format&fit=crop&w=800&q=80'
  ],
  // 2: Signage & Box Letters (أرمات ولوحات)
  2: [
    'https://images.unsplash.com/photo-1572949645841-094f3a9c4c94?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1563245372-f21724e3856d?auto=format&fit=crop&w=800&q=80'
  ],
  // 3, 11: Stickers & Labels (ستيكرات ولاواصق)
  3: [
    'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=800&q=80'
  ],
  11: [
    'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1572021335469-31706a17aaef?auto=format&fit=crop&w=800&q=80'
  ],
  // 12, 13: Brochures & Corporate Print (بروشورات ومطبوعات)
  12: [
    'https://images.unsplash.com/photo-1586281380349-632531db7ed4?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&w=800&q=80'
  ],
  13: [
    'https://images.unsplash.com/photo-1586281380349-632531db7ed4?auto=format&fit=crop&w=800&q=80'
  ],
  // 14: Packaging & Boxes (علب وتغليف)
  14: [
    'https://images.unsplash.com/photo-1589939705384-5185137a7f0f?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1549465220-1a8b9238cd48?auto=format&fit=crop&w=800&q=80'
  ],
  // 17: Apparel & Textiles (ملابس وتكستيل)
  17: [
    'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=800&q=80'
  ],
  // 18, 19: Promotional Gifts & Mugs (هدايا ترويجية وأكواب)
  18: [
    'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1577083552431-6e5fd01aa342?auto=format&fit=crop&w=800&q=80'
  ],
  19: [
    'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=80'
  ],
  // 5, 6: Banners & Flags (أعلام وستاندات)
  5: [
    'https://images.unsplash.com/photo-1541701494587-cb58502866ab?auto=format&fit=crop&w=800&q=80'
  ],
  6: [
    'https://images.unsplash.com/photo-1541701494587-cb58502866ab?auto=format&fit=crop&w=800&q=80'
  ]
};

const DEFAULT_PRINTING_FALLBACKS = [
  'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1563231362-e67c824c94c9?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1606857521015-7f9fcf423740?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1586281380349-632531db7ed4?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1572021335469-31706a17aaef?auto=format&fit=crop&w=800&q=80'
];

/**
 * Checks whether an image string is invalid or generic placeholder text
 */
export function isPlaceholderImage(imgUrl?: string | null): boolean {
  if (!imgUrl || typeof imgUrl !== 'string') return true;
  const lower = imgUrl.toLowerCase().trim();
  if (lower === '' || lower === 'undefined' || lower === 'null') return true;
  if (lower.includes('placehold.co') && lower.includes('foto+alaa')) return true;
  if (lower.includes('placeholder')) return true;
  return false;
}

/**
 * Gets a professional Unsplash high-resolution photography image for a product
 */
export function getProductDefaultImage(product?: Partial<Product> | null): string {
  if (!product) {
    return DEFAULT_PRINTING_FALLBACKS[0];
  }

  // If authentic product image exists and is NOT a generic "Foto Alaa" placeholder, return it!
  if (product.image && !isPlaceholderImage(product.image)) {
    return product.image;
  }

  // Determine fallback based on category
  const catId = product.catId;
  if (catId && CATEGORY_UNSPLASH_MAP[catId]) {
    const list = CATEGORY_UNSPLASH_MAP[catId];
    // Hash product id/name to pick a stable index
    const hashKey = (product.id || product.nameAr || '').split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
    const index = hashKey % list.length;
    return list[index];
  }

  // Keyword matching based on product name/keywords
  const text = `${product.nameAr || ''} ${product.nameTr || ''} ${product.keywords || ''}`.toLowerCase();

  if (text.includes('كرت') || text.includes('فيزيت') || text.includes('kartvizit') || text.includes('card')) {
    return CATEGORY_UNSPLASH_MAP[9][0];
  }
  if (text.includes('لوحة') || text.includes('أرمة') || text.includes('tabela')) {
    return CATEGORY_UNSPLASH_MAP[2][0];
  }
  if (text.includes('ستيكر') || text.includes('لاصق') || text.includes('etiket')) {
    return CATEGORY_UNSPLASH_MAP[11][0];
  }
  if (text.includes('علبة') || text.includes('تغليف') || text.includes('kutu')) {
    return CATEGORY_UNSPLASH_MAP[14][0];
  }
  if (text.includes('بروشور') || text.includes('منيو') || text.includes('broşür')) {
    return CATEGORY_UNSPLASH_MAP[12][0];
  }

  // General fallback stable hash
  const genHash = (product.id || 'alaa').split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
  return DEFAULT_PRINTING_FALLBACKS[genHash % DEFAULT_PRINTING_FALLBACKS.length];
}
