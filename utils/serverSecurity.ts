/**
 * Shared server-side security validation & authorization utilities.
 * Used directly by server.ts and exercised by scripts/test-security-hardening.ts.
 */

export const VALID_STAFF_ROLES = new Set<string>([
  'super_admin',
  'sales',
  'designer',
  'production',
  'finance',
  'accountant',
  'support',
  'content_manager',
  'warehouse',
  'cashier',
  'marketing',
  'viewer',
]);

export const AUTHORIZED_APP_ORIGINS = new Set<string>([
  'https://alaa-reklam.com',
  'https://www.alaa-reklam.com',
  'https://alaareklam.com',
  'https://www.alaareklam.com',
  'https://alaa-reklam.web.app',
  'https://alaa-reklam.firebaseapp.com',
  'https://reklam-alaa.web.app',
  'https://reklam-alaa.firebaseapp.com',
]);

export const ALLOWED_UPLOAD_MIMES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

/**
 * Resolves a verified staff role from decoded auth claims.
 * Returns null for regular customers or unknown role strings.
 */
export function resolveVerifiedStaffRole(decoded: any): string | null {
  if (!decoded || typeof decoded !== 'object') return null;
  if (typeof decoded.role === 'string' && VALID_STAFF_ROLES.has(decoded.role)) {
    return decoded.role;
  }
  if (decoded.admin === true) {
    return 'super_admin';
  }
  return null;
}

/**
 * Determines whether an authenticated user has write-capable staff upload privileges.
 * Explicitly rejects customers (null / 'customer') and read-only viewers ('viewer').
 */
export function isStaffUploadPrivileged(user: any): boolean {
  if (!user || typeof user !== 'object') return false;
  if (user.admin === true) return true;
  const staffRole = resolveVerifiedStaffRole(user);
  return Boolean(staffRole && staffRole !== 'viewer');
}

/**
 * Verifies binary magic bytes from a base64 payload.
 */
export function detectMagicByteMime(base64Payload: string): { valid: boolean; detectedFormat?: string } {
  try {
    if (typeof base64Payload !== 'string' || base64Payload.length < 8) {
      return { valid: false };
    }
    const headSlice = base64Payload.slice(0, 64);
    const buf = Buffer.from(headSlice, 'base64');
    if (buf.length < 4) return { valid: false };

    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return { valid: true, detectedFormat: 'image/jpeg' };
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    ) {
      return { valid: true, detectedFormat: 'image/png' };
    }
    // WebP: RIFF....WEBP
    if (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return { valid: true, detectedFormat: 'image/webp' };
    }
    // PDF: %PDF
    if (buf.subarray(0, 4).toString('ascii') === '%PDF') {
      return { valid: true, detectedFormat: 'application/pdf' };
    }

    return { valid: false };
  } catch {
    return { valid: false };
  }
}

/**
 * Validates a base64 data URI against MIME allowlist, size limit, and matching magic bytes.
 */
export function validateBase64DataUriUpload(
  dataUri: unknown,
  maxBytes: number = 8 * 1024 * 1024
): { valid: boolean; mime?: string; approxBytes?: number; error?: string } {
  if (typeof dataUri !== 'string' || !dataUri.startsWith('data:')) {
    return { valid: false, error: 'تنسيق بيانات الملف غير صالح.' };
  }

  const commaIndex = dataUri.indexOf(',');
  const semiIndex = dataUri.indexOf(';');
  if (commaIndex === -1 || semiIndex === -1 || semiIndex > commaIndex) {
    return { valid: false, error: 'تنسيق بيانات الملف غير صالح.' };
  }

  const metaSegment = dataUri.substring(semiIndex + 1, commaIndex).toLowerCase();
  if (!metaSegment.includes('base64')) {
    return { valid: false, error: 'يجب إرسال الملف بصيغة Base64 صالحة.' };
  }

  const mime = dataUri.substring(5, semiIndex).trim().toLowerCase();
  if (!ALLOWED_UPLOAD_MIMES.has(mime)) {
    return {
      valid: false,
      error: 'نوع الملف غير مدعوم. الصيغ المسموحة هي: jpeg, png, webp, pdf فقط.',
    };
  }

  const base64Payload = dataUri.substring(commaIndex + 1).trim();
  const approxBytes = (base64Payload.length * 3) / 4;
  if (approxBytes <= 0 || approxBytes > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    return {
      valid: false,
      error: `الحد الأقصى المسموح به لحجم الملف هو ${maxMb} ميغابايت.`,
    };
  }

  const magicCheck = detectMagicByteMime(base64Payload);
  if (!magicCheck.valid || magicCheck.detectedFormat !== mime) {
    return {
      valid: false,
      error: 'محتوى الملف الفعلي لا يطابق نوع الملف المعلن (JPEG, PNG, WebP, PDF فقط).',
    };
  }

  return { valid: true, mime, approxBytes };
}

/**
 * Validates latitude and longitude strictly as finite geographic numbers.
 */
export function validateCoordinates(
  rawLat: unknown,
  rawLng: unknown
): { valid: boolean; lat?: number; lng?: number } {
  if (rawLat === null || rawLat === undefined || rawLng === null || rawLng === undefined) {
    return { valid: false };
  }
  if (typeof rawLat === 'boolean' || typeof rawLng === 'boolean') {
    return { valid: false };
  }
  const latStr = String(rawLat).trim();
  const lngStr = String(rawLng).trim();
  if (!/^-?\d+(\.\d+)?$/.test(latStr) || !/^-?\d+(\.\d+)?$/.test(lngStr)) {
    return { valid: false };
  }
  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { valid: false };
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return { valid: false };
  }
  return { valid: true, lat, lng };
}

/**
 * Validates Cloudinary cloud name to prevent path traversal or URL injection.
 */
export function isValidCloudName(cloudName: unknown): boolean {
  if (typeof cloudName !== 'string') return false;
  return /^[a-zA-Z0-9_-]{1,64}$/.test(cloudName.trim());
}

/**
 * Validates a refund amount against an order's authoritative total.
 */
export function validateRefundAmount(
  requestedAmount: unknown,
  orderTotal: unknown
): { valid: boolean; amount?: number; error?: string } {
  const maxTotal = Number(orderTotal);
  if (!Number.isFinite(maxTotal) || maxTotal <= 0) {
    return { valid: false, error: 'إجمالي الطلب غير صالح لإجراء الاسترجاع.' };
  }

  if (requestedAmount === undefined || requestedAmount === null || requestedAmount === '') {
    return { valid: true, amount: Math.round(maxTotal * 100) / 100 };
  }

  const parsed = Number(requestedAmount);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return { valid: false, error: 'مبلغ الاسترجاع يجب أن يكون رقماً موجباً أكبر من الصفر.' };
  }
  if (parsed > maxTotal + 0.01) {
    return { valid: false, error: 'مبلغ الاسترجاع لا يمكن أن يتجاوز إجمالي الطلب المدفوع.' };
  }

  return { valid: true, amount: Math.round(parsed * 100) / 100 };
}

/**
 * Resolves a safe allowlisted origin URL for transactional email CTAs.
 * Never reflects arbitrary untrusted Origin headers.
 */
export function resolveSafeEmailOrigin(originHeader: unknown, configuredSiteUrl?: string): string {
  const fallback = String(configuredSiteUrl || 'https://alaa-reklam.com').trim().replace(/\/+$/, '');
  if (typeof originHeader === 'string') {
    const clean = originHeader.trim().replace(/\/+$/, '');
    if (AUTHORIZED_APP_ORIGINS.has(clean)) {
      return clean;
    }
  }
  try {
    const parsedFallback = new URL(fallback);
    if (parsedFallback.protocol === 'https:') {
      return parsedFallback.origin;
    }
  } catch {}
  return 'https://alaa-reklam.com';
}

export const TRUSTED_ATTACHMENT_HOSTS = new Set<string>([
  'res.cloudinary.com',
  'firebasestorage.googleapis.com',
  'alaa-reklam.com',
  'www.alaa-reklam.com',
]);

/**
 * Validates an external attachment URL strictly (https only, no embedded credentials or control chars).
 */
export function sanitizeHttpsAttachmentUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1000 || /[\r\n\t\s<>'"]/.test(trimmed)) {
    return '';
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    if (parsed.username || parsed.password) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

/**
 * Validates an attachment URL and restricts it to trusted media/storage hosts.
 */
export function sanitizeTrustedAttachmentUrl(rawUrl: unknown): string {
  const safeUrl = sanitizeHttpsAttachmentUrl(rawUrl);
  if (!safeUrl) return '';
  try {
    const parsed = new URL(safeUrl);
    if (!TRUSTED_ATTACHMENT_HOSTS.has(parsed.hostname.toLowerCase())) {
      return '';
    }
    return safeUrl;
  } catch {
    return '';
  }
}

/**
 * Escapes HTML special characters for safe interpolation inside email and print templates.
 */
export function escapeHtmlSafe(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Resolves a safe same-origin notification click target URL.
 */
export function sanitizeSameOriginNotificationUrl(rawUrl: unknown, origin: string): string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return '/';
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('//')) return '/';
  try {
    const base = new URL(origin);
    const resolved = new URL(trimmed, base);
    if (resolved.origin !== base.origin) return '/';
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return '/';
    return resolved.pathname + resolved.search + resolved.hash;
  } catch {
    return '/';
  }
}
