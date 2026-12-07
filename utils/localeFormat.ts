import type { Lang } from '../types';

/**
 * Converts any Eastern Arabic (٠-٩) or Persian (۰-۹) digits to standard Western Latin digits (0-9).
 */
export function toLatinDigits(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/٫/g, '.')
    .replace(/٬/g, ',');
}

/**
 * Returns a locale identifier that ALWAYS forces Western Latin numerals (0-9).
 */
export function getLatinLocale(lang?: Lang | string | null): string {
  if (lang === 'tr') return 'tr-TR-u-nu-latn';
  if (lang === 'en') return 'en-US-u-nu-latn';
  return 'ar-EG-u-nu-latn';
}

/**
 * Formats numbers strictly with Western Latin numerals (0-9).
 */
export function formatNumberLatin(
  value: number | string | null | undefined,
  options?: Intl.NumberFormatOptions
): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0';
  return toLatinDigits(num.toLocaleString('en-US', options));
}

/**
 * Formats a date string strictly with Western Latin numerals (0-9).
 */
export function formatDateLatin(
  dateInput: string | number | Date | null | undefined,
  lang: Lang | string = 'ar',
  options?: Intl.DateTimeFormatOptions
): string {
  if (!dateInput) return '—';
  const parsed = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(parsed.getTime())) return toLatinDigits(String(dateInput));
  try {
    const formatted = parsed.toLocaleDateString(getLatinLocale(lang), {
      ...(options || {}),
      numberingSystem: 'latn',
    } as Intl.DateTimeFormatOptions);
    return toLatinDigits(formatted);
  } catch {
    return toLatinDigits(parsed.toLocaleDateString('en-GB', options));
  }
}

/**
 * Formats a time string strictly with Western Latin numerals (0-9).
 */
export function formatTimeLatin(
  dateInput: string | number | Date | null | undefined,
  lang: Lang | string = 'ar',
  options?: Intl.DateTimeFormatOptions
): string {
  if (!dateInput) return '—';
  const parsed = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(parsed.getTime())) return toLatinDigits(String(dateInput));
  try {
    const formatted = parsed.toLocaleTimeString(getLatinLocale(lang), {
      hour: '2-digit',
      minute: '2-digit',
      ...(options || {}),
      numberingSystem: 'latn',
    } as Intl.DateTimeFormatOptions);
    return toLatinDigits(formatted);
  } catch {
    return toLatinDigits(parsed.toLocaleTimeString('en-GB', options));
  }
}

/**
 * Formats a date & time string strictly with Western Latin numerals (0-9).
 */
export function formatDateTimeLatin(
  dateInput: string | number | Date | null | undefined,
  lang: Lang | string = 'ar',
  options?: Intl.DateTimeFormatOptions
): string {
  if (!dateInput) return '—';
  const parsed = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(parsed.getTime())) return toLatinDigits(String(dateInput));
  try {
    const formatted = parsed.toLocaleString(getLatinLocale(lang), {
      ...(options || {}),
      numberingSystem: 'latn',
    } as Intl.DateTimeFormatOptions);
    return toLatinDigits(formatted);
  } catch {
    return toLatinDigits(parsed.toLocaleString('en-GB', options));
  }
}

/**
 * Automatically detects the user's phone/browser language (`ar`, `tr`, or `en`).
 * Falls back to `'ar'` when running in non-browser SSR contexts.
 */
export function detectDeviceLanguage(): Lang {
  if (typeof navigator === 'undefined') return 'ar';

  const candidates: string[] = [];
  if (Array.isArray(navigator.languages)) {
    candidates.push(...navigator.languages);
  }
  if (typeof navigator.language === 'string') {
    candidates.push(navigator.language);
  }

  for (const raw of candidates) {
    const code = String(raw || '').toLowerCase().trim();
    if (!code) continue;
    const base = code.split(/[-_]/)[0];
    if (base === 'tr') return 'tr';
    if (base === 'ar') return 'ar';
    if (base === 'en') return 'en';
  }

  // If device is in another non-Arabic/Turkish language (e.g. de, fr, ru), use English
  if (candidates.length > 0) {
    return 'en';
  }
  return 'ar';
}
