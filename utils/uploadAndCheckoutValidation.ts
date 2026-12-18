/**
 * Shared client & server validation utilities for file attachments,
 * phone numbers, and shipping addresses.
 * Must remain 100% browser-safe (no Node-only imports).
 */

export const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024; // 8 MB unified ceiling
export const MAX_ATTACHMENT_MB = 8;

export const ALLOWED_ATTACHMENT_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'image/svg+xml',
  'application/postscript',
  'application/illustrator',
  'application/vnd.adobe.illustrator',
  'application/cdr',
  'application/x-cdr',
  'application/coreldraw',
  'application/vnd.corel-draw',
  'application/x-coreldraw',
] as const;

export const ALLOWED_ATTACHMENT_IMAGE_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_ATTACHMENT_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.pdf',
  '.ai',
  '.cdr',
  '.svg',
] as const;

export const ALLOWED_ATTACHMENT_ACCEPT =
  'image/jpeg,image/png,image/webp,application/pdf,image/svg+xml,application/postscript,.jpg,.jpeg,.png,.webp,.pdf,.ai,.cdr,.svg';

export const ALLOWED_ATTACHMENT_IMAGE_ACCEPT =
  'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';

export interface ClientAttachmentValidationResult {
  valid: boolean;
  normalizedMime?: string;
  errorAr?: string;
  errorTr?: string;
  errorEn?: string;
}

export function validateClientAttachmentFile(
  file: { name?: string; type?: string; size?: number } | null | undefined,
  options?: { maxBytes?: number; imagesOnly?: boolean }
): ClientAttachmentValidationResult {
  if (!file) {
    return {
      valid: false,
      errorAr: 'لم يتم اختيار أي ملف.',
      errorTr: 'Dosya seçilmedi.',
      errorEn: 'No file selected.',
    };
  }

  const maxBytes = options?.maxBytes ?? MAX_ATTACHMENT_BYTES;
  const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
  const size = Number(file.size) || 0;

  if (size <= 0) {
    return {
      valid: false,
      errorAr: 'الملف المختار فارغ أو غير صالح.',
      errorTr: 'Seçilen dosya boş veya geçersiz.',
      errorEn: 'The selected file is empty or invalid.',
    };
  }

  if (size > maxBytes) {
    return {
      valid: false,
      errorAr: `حجم الملف يتجاوز الحد الأقصى المسموح به (${maxMb} ميغابايت).`,
      errorTr: `Dosya boyutu izin verilen sınırı (${maxMb} MB) aşıyor.`,
      errorEn: `File size exceeds the maximum allowed limit (${maxMb} MB).`,
    };
  }

  const rawMime = String(file.type || '').trim().toLowerCase();
  const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const extMatch = String(file.name || '').trim().toLowerCase().match(/(\.[a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : '';

  const allowedMimes: readonly string[] = options?.imagesOnly
    ? ALLOWED_ATTACHMENT_IMAGE_MIMES
    : ALLOWED_ATTACHMENT_MIMES;

  const allowedExts: readonly string[] = options?.imagesOnly
    ? ['.jpg', '.jpeg', '.png', '.webp']
    : ALLOWED_ATTACHMENT_EXTENSIONS;

  const isPrintVectorFallbackMime =
    !options?.imagesOnly &&
    (ext === '.ai' || ext === '.cdr') &&
    (!normalizedMime ||
      normalizedMime === 'application/octet-stream' ||
      normalizedMime === 'application/x-zip-compressed' ||
      normalizedMime === 'application/zip' ||
      normalizedMime === 'application/pdf' ||
      normalizedMime === 'application/postscript');

  const mimeOk = normalizedMime ? allowedMimes.includes(normalizedMime) || isPrintVectorFallbackMime : false;
  const extOk = ext ? allowedExts.includes(ext) : false;

  const formatsText = options?.imagesOnly ? 'JPG, PNG, WebP' : 'AI, CDR, PDF, SVG, JPG, PNG, WebP';

  if ((normalizedMime && !mimeOk) || (!normalizedMime && !extOk) || (ext && !extOk)) {
    return {
      valid: false,
      errorAr: `نوع الملف غير مدعوم. الصيغ المسموحة فقط: ${formatsText}.`,
      errorTr: `Desteklenmeyen dosya türü. Yalnızca şu formatlara izin verilir: ${formatsText}.`,
      errorEn: `Unsupported file type. Allowed formats: ${formatsText}.`,
    };
  }

  if (!mimeOk && !extOk) {
    return {
      valid: false,
      errorAr: `نوع الملف غير مدعوم. الصيغ المسموحة فقط: ${formatsText}.`,
      errorTr: `Desteklenmeyen dosya türü. Yalnızca şu formatlara izin verilir: ${formatsText}.`,
      errorEn: `Unsupported file type. Allowed formats: ${formatsText}.`,
    };
  }

  return { valid: true, normalizedMime: normalizedMime || ext };
}

export interface CheckoutPhoneValidationResult {
  valid: boolean;
  digits: string;
  errorAr?: string;
  errorTr?: string;
}

export function validateCheckoutPhone(rawPhone: unknown): CheckoutPhoneValidationResult {
  const trimmed = String(rawPhone ?? '').trim();
  if (!trimmed) {
    return {
      valid: false,
      digits: '',
      errorAr: 'رقم هاتف العميل مطلوب.',
      errorTr: 'Müşteri telefon numarası zorunludur.',
    };
  }
  if (/[a-zA-Z\u0600-\u06FF]/.test(trimmed) || !/^\+?[\d\s\-().]{7,24}$/.test(trimmed)) {
    return {
      valid: false,
      digits: '',
      errorAr: 'يرجى إدخال رقم هاتف صحيح (أرقام صحيحة بدون حروف).',
      errorTr: 'Lütfen geçerli bir telefon numarası girin.',
    };
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15 || /^(\d)\1+$/.test(digits)) {
    return {
      valid: false,
      digits,
      errorAr: 'رقم الهاتف غير صالح (يجب أن يتكون من 7 إلى 15 رقماً حقيقياً).',
      errorTr: 'Geçersiz telefon numarası (7 ile 15 arası gerçek rakam olmalıdır).',
    };
  }
  return { valid: true, digits };
}

export interface CheckoutAddressValidationResult {
  valid: boolean;
  normalizedAddress: string;
  errorAr?: string;
  errorTr?: string;
}

export function validateCheckoutAddress(input: {
  detailedAddress?: unknown;
  address?: unknown;
  city?: unknown;
  district?: unknown;
  neighborhood?: unknown;
  street?: unknown;
}): CheckoutAddressValidationResult {
  const parts = [
    input.detailedAddress,
    input.address,
    input.street,
    input.neighborhood,
    input.district,
    input.city,
  ]
    .map((v) => String(v ?? '').trim())
    .filter(Boolean);

  const normalized = parts.join(' ').replace(/\s+/g, ' ').trim();
  const meaningfulChars = normalized.replace(/[\s\-_|/.,،]/g, '');

  if (meaningfulChars.length < 5) {
    return {
      valid: false,
      normalizedAddress: normalized,
      errorAr: 'يرجى إدخال عنوان شحن واضح ومكتمل (5 أحرف على الأقل).',
      errorTr: 'Lütfen geçerli ve eksiksiz bir teslimat adresi girin (en az 5 karakter).',
    };
  }

  return { valid: true, normalizedAddress: normalized };
}
