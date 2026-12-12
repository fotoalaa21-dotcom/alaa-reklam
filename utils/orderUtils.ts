import { Lang } from '../types';

/**
 * Converts any Eastern Arabic digits (٠-٩) to standard English/Latin digits (0-9).
 */
export function toEnDigits(str: string | number | undefined | null): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString())
    .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d).toString())
    .replace(/٫/g, '.')
    .replace(/٬/g, ',');
}

/**
 * Helper to clean and format Order IDs consistently across the app.
 * Returns #XXXXXX (e.g. #119932 or #482910)
 */
export function formatOrderId(id: string | undefined | null): string {
  if (!id) return '#100001';
  let clean = String(id)
    .replace(/#/g, '')
    .replace(/[^\d]/g, '')
    .trim();

  if (!clean || clean.length === 0) {
    let hash = 0;
    const str = String(id);
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    clean = String(Math.abs(hash) % 900000 + 100000);
  }

  if (clean.length > 8) {
    clean = clean.slice(-6);
  }

  return `#${toEnDigits(clean)}`;
}

/**
 * Safely format order dates in Arabic, Turkish or English using standard English digits (0-9)
 */
export function formatOrderDate(dateStr: string | undefined | null, createdAtStr?: string, currentLang: Lang = 'ar'): string {
  if (dateStr && dateStr !== 'Invalid Date' && dateStr.trim().length > 0) {
    return toEnDigits(dateStr);
  }
  
  if (createdAtStr) {
    try {
      const parsed = new Date(createdAtStr);
      if (!isNaN(parsed.getTime())) {
        const locale = currentLang === 'ar' ? 'ar-EG-u-nu-latn' : currentLang === 'en' ? 'en-US-u-nu-latn' : 'tr-TR-u-nu-latn';
        const formatted = parsed.toLocaleDateString(locale, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          numberingSystem: 'latn',
        } as Intl.DateTimeFormatOptions);
        return toEnDigits(formatted);
      }
    } catch (_) {}
  }

  const now = new Date();
  return `${now.getDate().toString().padStart(2, '0')}/${(now.getMonth() + 1).toString().padStart(2, '0')}/${now.getFullYear()}`;
}
