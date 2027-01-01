import crypto from 'crypto';
import {
  ALLOWED_ATTACHMENT_MIMES,
  MAX_ATTACHMENT_BYTES,
} from './uploadAndCheckoutValidation';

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
  'https://alaareklam.com',
  'https://www.alaareklam.com',
  'https://menu.alaareklam.com',
  'https://linko.alaareklam.com',
  'https://sitepilot.alaareklam.com',
  'https://alaa-reklam.com',
  'https://www.alaa-reklam.com',
  'https://alaa-reklam.web.app',
  'https://alaa-reklam.firebaseapp.com',
  'https://reklam-alaa.web.app',
  'https://reklam-alaa.firebaseapp.com',
]);

export const ALLOWED_UPLOAD_MIMES = new Set<string>(ALLOWED_ATTACHMENT_MIMES);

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

const PRINT_GENERIC_BINARY_MIMES = new Set<string>([
  '',
  'application/octet-stream',
  'application/zip',
  'application/x-zip-compressed',
]);

const AI_ALLOWED_MIMES = new Set<string>([
  'application/pdf',
  'application/postscript',
  'application/illustrator',
  'application/vnd.adobe.illustrator',
  'application/octet-stream',
  '',
]);

const CDR_ALLOWED_MIMES = new Set<string>([
  'application/cdr',
  'application/x-cdr',
  'application/coreldraw',
  'application/vnd.corel-draw',
  'application/x-coreldraw',
  'application/zip',
  'application/x-zip-compressed',
  'application/octet-stream',
  '',
]);

/**
 * Verifies binary magic bytes (or safe SVG XML structure) from a base64 payload.
 */
export function detectMagicByteMime(base64Payload: string): { valid: boolean; detectedFormat?: string } {
  try {
    if (typeof base64Payload !== 'string' || base64Payload.length < 8) {
      return { valid: false };
    }
    const headSlice = base64Payload.slice(0, 512);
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
    // PDF / Modern Adobe Illustrator (.ai saved with PDF compatibility): %PDF
    if (buf.subarray(0, 4).toString('ascii') === '%PDF') {
      return { valid: true, detectedFormat: 'application/pdf' };
    }
    // Legacy PostScript / EPS / Adobe Illustrator (.ai): %!PS-Adobe or %!
    if (buf.subarray(0, 2).toString('ascii') === '%!') {
      return { valid: true, detectedFormat: 'application/postscript' };
    }
    // Legacy CorelDRAW (.cdr): RIFF....CDR
    if (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 11).toString('ascii') === 'CDR'
    ) {
      return { valid: true, detectedFormat: 'application/cdr' };
    }
    // Modern CorelDRAW X4+ (.cdr ZIP container): PK\x03\x04
    if (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
      return { valid: true, detectedFormat: 'application/zip' };
    }
    // SVG XML vector
    const textHead = buf.toString('utf8').replace(/^\uFEFF/, '').trimStart().toLowerCase();
    if (textHead.startsWith('<svg') || (textHead.startsWith('<?xml') && textHead.includes('<svg')) || textHead.startsWith('<!--')) {
      const fullSvg = Buffer.from(base64Payload, 'base64').toString('utf8');
      if (/<svg[\s>]/i.test(fullSvg)) {
        // Strictly reject active scripting / XSS payloads inside SVG uploads
        if (/<script\b|on[a-z]+\s*=|javascript:|<foreignobject\b/i.test(fullSvg)) {
          return { valid: false };
        }
        return { valid: true, detectedFormat: 'image/svg+xml' };
      }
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
  maxBytes: number = MAX_ATTACHMENT_BYTES,
  filenameHint?: string
): { valid: boolean; mime?: string; approxBytes?: number; isRawPrintFile?: boolean; error?: string } {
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
  const extMatch = String(filenameHint || '').trim().toLowerCase().match(/(\.[a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : '';

  const isPrintExtensionFallback =
    (ext === '.ai' && AI_ALLOWED_MIMES.has(mime)) ||
    (ext === '.cdr' && CDR_ALLOWED_MIMES.has(mime)) ||
    (ext === '.svg' && (mime === 'image/svg+xml' || PRINT_GENERIC_BINARY_MIMES.has(mime))) ||
    (ext === '.pdf' && (mime === 'application/pdf' || PRINT_GENERIC_BINARY_MIMES.has(mime)));

  if (!ALLOWED_UPLOAD_MIMES.has(mime) && !isPrintExtensionFallback) {
    return {
      valid: false,
      error: 'نوع الملف غير مدعوم. الصيغ المسموحة هي: AI, CDR, PDF, SVG, JPEG, PNG, WebP فقط.',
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
  const detected = magicCheck.detectedFormat;
  const magicMatches =
    magicCheck.valid &&
    (detected === mime ||
      (ext === '.ai' && (detected === 'application/pdf' || detected === 'application/postscript')) ||
      (ext === '.cdr' && (detected === 'application/cdr' || detected === 'application/zip')) ||
      (ext === '.svg' && detected === 'image/svg+xml') ||
      (ext === '.pdf' && detected === 'application/pdf') ||
      (mime === 'application/illustrator' && (detected === 'application/pdf' || detected === 'application/postscript')) ||
      (mime === 'application/vnd.adobe.illustrator' && (detected === 'application/pdf' || detected === 'application/postscript')) ||
      (mime === 'application/postscript' && (detected === 'application/pdf' || detected === 'application/postscript')) ||
      ((mime === 'application/cdr' || mime === 'application/x-cdr' || mime === 'application/coreldraw' || mime === 'application/vnd.corel-draw' || mime === 'application/x-coreldraw') &&
        (detected === 'application/cdr' || detected === 'application/zip')));

  if (!magicMatches) {
    return {
      valid: false,
      error: 'محتوى الملف الفعلي لا يطابق نوع الملف المعلن (AI, CDR, PDF, SVG, JPEG, PNG, WebP فقط).',
    };
  }

  const effectiveMime =
    ext === '.cdr'
      ? 'application/cdr'
      : ext === '.ai'
      ? detected === 'application/pdf'
        ? 'application/pdf'
        : 'application/postscript'
      : detected || mime;

  const isRawPrintFile =
    effectiveMime === 'application/pdf' ||
    effectiveMime === 'application/postscript' ||
    effectiveMime === 'application/cdr' ||
    effectiveMime === 'image/svg+xml' ||
    ext === '.ai' ||
    ext === '.cdr' ||
    ext === '.pdf' ||
    ext === '.svg';

  return { valid: true, mime: effectiveMime, approxBytes, isRawPrintFile };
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
  const fallback = String(configuredSiteUrl || 'https://alaareklam.com').trim().replace(/\/+$/, '');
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
  return 'https://alaareklam.com';
}

export const TRUSTED_ATTACHMENT_HOSTS = new Set<string>([
  'res.cloudinary.com',
  'firebasestorage.googleapis.com',
  'alaareklam.com',
  'www.alaareklam.com',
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

// ============================================================================
// Phase 1 Security & Financial Hardening Helpers
// ============================================================================

/**
 * Unified financial roles authorized for payment status changes, refunds,
 * and sensitive financial exports (consistent across server, UI, and rules).
 */
export const FINANCIAL_ORDER_ROLES: readonly string[] = [
  'super_admin',
  'finance',
  'accountant',
] as const;

/**
 * Manual refund confirmation message returned when recording a refund in the system
 * without an automated live payment gateway reversal.
 */
export const MANUAL_REFUND_SUCCESS_MESSAGE =
  'تم تسجيل الاسترجاع بالنظام، نفّذ التحويل يدوياً من لوحة البوابة';

/**
 * All staff/admin roles protected from dummy-data preview & purge operations.
 * Includes every canonical staff role plus legacy 'admin'.
 */
export const PROTECTED_STAFF_ROLES = new Set<string>([
  ...Array.from(VALID_STAFF_ROLES),
  'admin',
]);

/**
 * Returns true if the given role belongs to any protected staff/admin account
 * that must never be flagged or deleted by dummy-data purge routines.
 */
export function isProtectedStaffRole(role: unknown): boolean {
  if (typeof role !== 'string') return false;
  return PROTECTED_STAFF_ROLES.has(role.trim().toLowerCase());
}

/**
 * Returns the authorized staff roles for a given /api/sheets-export/:type report.
 * Blocks 'sales' from financial reports ('purchases' and 'summary').
 */
export function getAllowedRolesForSheetsExport(exportType: string): string[] {
  const normalized = String(exportType || '').toLowerCase().trim();
  if (normalized === 'purchases' || normalized === 'summary') {
    return [...FINANCIAL_ORDER_ROLES];
  }
  return ['super_admin', 'sales', 'finance', 'accountant'];
}

/**
 * Checks whether a given staff role is permitted to export a specific sheets report type.
 */
export function canRoleAccessSheetsExport(role: unknown, exportType: string): boolean {
  if (typeof role !== 'string') return false;
  const normalizedRole = role.trim().toLowerCase();
  if (!normalizedRole) return false;
  return getAllowedRolesForSheetsExport(exportType).includes(normalizedRole);
}

/**
 * Computes loyalty points earned for a paid order (5% of order total, minimum 10 points).
 */
export function calculateEarnedLoyaltyPoints(orderTotal: unknown): number {
  const numericTotal = Number(orderTotal);
  if (!Number.isFinite(numericTotal) || numericTotal <= 0) return 0;
  return Math.max(10, Math.floor(numericTotal * 0.05));
}

/**
 * Computes how many loyalty points should be awarded when an order transitions to 'paid'.
 * Ensures points are awarded ONLY when paymentStatus === 'paid', only for registered users,
 * and strictly once (idempotent via loyaltyPointsAwarded / loyaltyPointsRevoked flags).
 */
export function computeLoyaltyPointsToAwardOnPaid(order: {
  userId?: string | null;
  isGuest?: boolean;
  paymentStatus?: string;
  totalAmount?: number;
  totalPrice?: number;
  loyaltyPointsAwarded?: boolean;
  loyaltyPointsRevoked?: boolean;
}): number {
  if (!order || !order.userId || order.isGuest) return 0;
  if (order.paymentStatus !== 'paid') return 0;
  if (order.loyaltyPointsAwarded === true || order.loyaltyPointsRevoked === true) return 0;
  return calculateEarnedLoyaltyPoints(order.totalAmount ?? order.totalPrice);
}

/**
 * Computes how many previously awarded loyalty points should be clawed back on refund.
 * Guarded by loyaltyPointsAwarded && !loyaltyPointsRevoked to prevent double clawback.
 */
export function computeLoyaltyPointsToRevokeOnRefund(order: {
  userId?: string | null;
  isGuest?: boolean;
  totalAmount?: number;
  totalPrice?: number;
  loyaltyPointsAwarded?: boolean;
  loyaltyPointsAwardedAmount?: number;
  loyaltyPointsRevoked?: boolean;
}): number {
  if (!order || !order.userId || order.isGuest) return 0;
  if (!order.loyaltyPointsAwarded || order.loyaltyPointsRevoked === true) return 0;
  const recorded = Number(order.loyaltyPointsAwardedAmount);
  if (Number.isFinite(recorded) && recorded > 0) {
    return Math.floor(recorded);
  }
  return calculateEarnedLoyaltyPoints(order.totalAmount ?? order.totalPrice);
}

/**
 * Computes aggregated restock quantities per productId for order refund inventory restoration.
 * Ignores custom_pos and invalid/non-positive quantities.
 */
export function computeInventoryRestockMap(
  items: Array<{ productId?: unknown; quantity?: unknown }> | undefined | null
): Map<string, number> {
  const restockMap = new Map<string, number>();
  if (!Array.isArray(items)) return restockMap;
  for (const item of items) {
    const pid = item?.productId !== undefined && item?.productId !== null ? String(item.productId).trim() : '';
    if (!pid || pid === 'custom_pos') continue;
    const qty = Math.max(1, Math.floor(Number(item?.quantity) || 1));
    restockMap.set(pid, (restockMap.get(pid) || 0) + qty);
  }
  return restockMap;
}

function timingSafeStringMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  let diff = 0;
  for (let i = 0; i < bufA.length; i++) {
    diff |= bufA[i] ^ bufB[i];
  }
  return diff === 0;
}

export interface IdempotentReplayAuthInput {
  storedOrder: Record<string, any>;
  storedUserId?: string | null;
  storedGuestSessionId?: string | null;
  callerUid?: string | null;
  callerGuestSessionId?: string | null;
  callerOrderToken?: string | null;
}

export interface IdempotentReplayAuthResult {
  allowed: boolean;
  statusCode: number;
  includeTrackingToken: boolean;
  sanitizedOrder?: Record<string, any>;
  error?: string;
}

/**
 * Authorizes an idempotent order replay in POST /api/create-order.
 * - For registered user orders (ownerUid present): strictly verifies callerUid === ownerUid (else 403).
 * - For guest orders: rejects logged-in cross-user replay and mismatched guestSessionId with 403;
 *   never exposes trackingToken unless caller proves ownership via matching guestSessionId or trackingToken.
 */
export function authorizeIdempotentOrderReplay(
  input: IdempotentReplayAuthInput
): IdempotentReplayAuthResult {
  const order = input.storedOrder && typeof input.storedOrder === 'object' ? input.storedOrder : {};
  const ownerUid = String(input.storedUserId || order.userId || '').trim();
  const callerUid = String(input.callerUid || '').trim();
  const storedGuestSession = String(input.storedGuestSessionId || order.guestSessionId || '').trim();
  const callerGuestSession = String(input.callerGuestSessionId || '').trim();
  const storedToken = String(order.trackingToken || '').trim();
  const callerToken = String(input.callerOrderToken || '').trim();

  if (ownerUid) {
    if (!callerUid || callerUid !== ownerUid) {
      return {
        allowed: false,
        statusCode: 403,
        includeTrackingToken: false,
        error: 'غير مصرح بالوصول إلى هذا الطلب.',
      };
    }
    return {
      allowed: true,
      statusCode: 200,
      includeTrackingToken: true,
      sanitizedOrder: { ...order },
    };
  }

  // Guest order replay
  if (callerUid) {
    return {
      allowed: false,
      statusCode: 403,
      includeTrackingToken: false,
      error: 'غير مصرح بالوصول إلى هذا الطلب.',
    };
  }

  if (callerGuestSession && storedGuestSession && !timingSafeStringMatch(callerGuestSession, storedGuestSession)) {
    return {
      allowed: false,
      statusCode: 403,
      includeTrackingToken: false,
      error: 'غير مصرح بالوصول إلى هذا الطلب.',
    };
  }

  const provedGuestOwnership =
    (Boolean(callerGuestSession && storedGuestSession) &&
      timingSafeStringMatch(callerGuestSession, storedGuestSession)) ||
    (Boolean(callerToken && storedToken) && timingSafeStringMatch(callerToken, storedToken));

  if (provedGuestOwnership) {
    return {
      allowed: true,
      statusCode: 200,
      includeTrackingToken: true,
      sanitizedOrder: { ...order },
    };
  }

  // Strip trackingToken so it is NEVER returned to an unverified caller
  const { trackingToken: _strippedTrackingToken, ...safeOrder } = order;
  return {
    allowed: true,
    statusCode: 200,
    includeTrackingToken: false,
    sanitizedOrder: safeOrder,
  };
}

// ============================================================================
// Security Hardening: Order Read RBAC, Spin Wheel Lock Transaction & Telegram Lookup
// ============================================================================

/**
 * Exact set of operational & financial staff roles authorized to read orders,
 * aligned 1-to-1 with firestore.rules `/orders/{orderId}` allow read.
 * Excludes 'viewer', 'marketing', and 'content_manager'.
 */
export const ORDER_READ_ROLES: readonly string[] = [
  'super_admin',
  'sales',
  'designer',
  'production',
  'finance',
  'accountant',
  'support',
  'warehouse',
  'cashier',
] as const;

export const ORDER_READ_ROLES_SET = new Set<string>(ORDER_READ_ROLES);

export function isOrderReadRole(role: unknown): boolean {
  if (typeof role !== 'string') return false;
  return ORDER_READ_ROLES_SET.has(role.trim());
}

export interface OrderTrackAccessInput {
  orderExists: boolean;
  orderData?: Record<string, any> | null;
  authenticatedUid?: string | null;
  staffRole?: string | null;
  providedToken?: unknown;
  verifyTokenFn: (storedToken: unknown, providedToken: unknown) => boolean;
}

export interface OrderTrackAccessResult {
  allowed: boolean;
  status: 200 | 404;
  body?: { error: 'Order not found' };
}

/**
 * Authorizes order tracking reads with unified 404 responses for both missing
 * orders and unauthorized callers to prevent order-ID enumeration.
 */
export function authorizeOrderTrackRead(input: OrderTrackAccessInput): OrderTrackAccessResult {
  if (!input.orderExists || !input.orderData) {
    return { allowed: false, status: 404, body: { error: 'Order not found' } };
  }

  const isStaffCaller = isOrderReadRole(input.staffRole);
  const hasValidToken = input.verifyTokenFn(input.orderData.trackingToken, input.providedToken);
  const isOwner = Boolean(
    input.authenticatedUid &&
    input.orderData.userId &&
    input.orderData.userId === input.authenticatedUid
  );

  if (!input.orderData.userId) {
    if (!isStaffCaller && !hasValidToken) {
      return { allowed: false, status: 404, body: { error: 'Order not found' } };
    }
  } else {
    if (!isOwner && !isStaffCaller && !hasValidToken) {
      return { allowed: false, status: 404, body: { error: 'Order not found' } };
    }
  }

  return { allowed: true, status: 200 };
}

export type SpinWheelTriggerType = 'afterLogin' | 'afterPurchase';

export function buildSpinWheelLockId(
  triggerType: SpinWheelTriggerType,
  userId: string,
  cleanOrderId?: string,
  now: Date = new Date(),
  spinIndex: number = 1
): string {
  if (triggerType === 'afterLogin') {
    const utcDate = now.toISOString().slice(0, 10);
    const safeIndex = Math.max(1, Math.floor(Number(spinIndex) || 1));
    return `${userId}_${utcDate}_${safeIndex}`;
  }
  return `order_${cleanOrderId || ''}`;
}

export interface SpinWheelTxAdapter {
  runTransaction<T>(fn: (tx: {
    get: (collectionName: string, docId: string) => Promise<{ exists: boolean; data: () => any }>;
    set: (collectionName: string, docId: string, data: Record<string, any>, options?: { merge?: boolean }) => void;
  }) => Promise<T>): Promise<T>;
}

export interface ExecuteSpinWheelParams {
  userId: string;
  triggerType: SpinWheelTriggerType;
  cleanOrderId?: string;
  spinsAllowedPerPeriod?: number;
  prizes: Array<{ id?: string; discountAmount: number; probability: number; minOrderValue: number; label?: string }>;
  now?: Date;
  generateCouponSuffix: () => string;
  generateHistoryId: () => string;
}

export interface ExecuteSpinWheelResult {
  ok: boolean;
  status: number;
  body: Record<string, any>;
  historyRec?: Record<string, any>;
}

/**
 * Executes spin wheel eligibility lock checks, coupon creation, spin history logging,
 * and order spinWheelUsed marking inside a single atomic Firestore transaction.
 */
export async function executeSpinWheelWithLock(
  dbAdapter: SpinWheelTxAdapter,
  params: ExecuteSpinWheelParams
): Promise<ExecuteSpinWheelResult> {
  const now = params.now || new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  if (!Array.isArray(params.prizes) || params.prizes.length === 0) {
    return { ok: false, status: 500, body: { success: false, reason: 'No prizes configured' } };
  }

  if (params.triggerType === 'afterPurchase' && !params.cleanOrderId) {
    return {
      ok: false,
      status: 400,
      body: { success: false, reason: 'رقم الطلب مطلوب لتفعيل عجلة الحظ بعد الشراء.' },
    };
  }

  return await dbAdapter.runTransaction(async (tx) => {
    let lockId = '';

    if (params.triggerType === 'afterLogin') {
      const maxSpins = Math.max(1, Math.min(50, Math.floor(Number(params.spinsAllowedPerPeriod) || 1)));
      for (let n = 1; n <= maxSpins; n++) {
        const candidateLockId = buildSpinWheelLockId('afterLogin', params.userId, undefined, now, n);
        const lockSnap = await tx.get('spin_wheel_locks', candidateLockId);
        if (!lockSnap.exists) {
          lockId = candidateLockId;
          break;
        }
      }
      if (!lockId) {
        return {
          ok: false,
          status: 429,
          body: {
            success: false,
            reason: 'لقد استنفدت عدد مرات اللف المسموحة لهذه الفترة.',
            remainingSpins: 0,
          },
        };
      }
    } else {
      lockId = buildSpinWheelLockId('afterPurchase', params.userId, params.cleanOrderId, now);
      const lockSnap = await tx.get('spin_wheel_locks', lockId);
      const orderSnap = params.cleanOrderId ? await tx.get('orders', params.cleanOrderId) : null;

      if (!orderSnap || !orderSnap.exists) {
        return {
          ok: false,
          status: 404,
          body: { success: false, reason: 'لم يتم العثور على الطلب المحدد.' },
        };
      }
      const orderData = orderSnap.data() || {};
      if (orderData.userId !== params.userId) {
        return {
          ok: false,
          status: 403,
          body: { success: false, reason: 'غير مصرح: هذا الطلب لا ينتمي لحسابك.' },
        };
      }
      if (orderData.paymentStatus !== 'paid') {
        return {
          ok: false,
          status: 400,
          body: { success: false, reason: 'يجب أن يكون الطلب مدفوعاً ومؤكداً لتفعيل عجلة الحظ بعد الشراء.' },
        };
      }
      if (lockSnap.exists || orderData.spinWheelUsed === true) {
        return {
          ok: false,
          status: 400,
          body: { success: false, reason: 'تم استخدام فرصة عجلة الحظ لهذا الطلب مسبقاً.' },
        };
      }
    }

    // Weighted Random prize selection
    const prizes = params.prizes;
    const totalProb = prizes.reduce((sum: number, p: any) => sum + (Number(p.probability) || 0), 0) || 100;
    const rand = Math.random() * totalProb;
    let cumulative = 0;
    let winningIndex = 0;
    for (let i = 0; i < prizes.length; i++) {
      cumulative += Number(prizes[i].probability) || 0;
      if (rand <= cumulative) {
        winningIndex = i;
        break;
      }
    }
    const winningPrize = prizes[winningIndex];

    const couponCode = `SPIN-${params.generateCouponSuffix()}`;
    const expiryDate = new Date(nowMs + 7 * 24 * 60 * 60 * 1000).toISOString();

    const newCoupon = {
      id: couponCode,
      code: couponCode,
      discountAmount: Number(winningPrize.discountAmount) || 0,
      discountPercent: 0,
      discountType: 'fixed' as const,
      isActive: true,
      minOrderAmount: Number(winningPrize.minOrderValue) || 0,
      createdDate: nowIso,
      expiryDate,
      titleAr: `جائزة عجلة الحظ - خصم ${winningPrize.discountAmount} TL`,
      titleTr: `Çark Felek Ödülü - ${winningPrize.discountAmount} TL İndirim`,
      badgeAr: 'جائزة عجلة الحظ 🎡',
      badgeTr: 'Şans Çarkı Ödülü 🎡',
      descriptionAr: `كوبون خصم بقيمة ${winningPrize.discountAmount} TL للطلبات بقيمة ${winningPrize.minOrderValue} TL أو أكثر`,
      descriptionTr: `${winningPrize.minOrderValue} TL üzeri siparişlerde ${winningPrize.discountAmount} TL indirim`,
      userId: params.userId,
      usageLimit: 1,
      perUserLimit: 1,
      usedCount: 0,
    };

    const historyRec: Record<string, any> = {
      userId: params.userId,
      timestamp: nowIso,
      timestampMs: nowMs,
      prizeId: winningPrize.id || `prize_${winningIndex}`,
      couponCode,
      triggerType: params.triggerType,
    };
    if (params.cleanOrderId) {
      historyRec.orderId = params.cleanOrderId;
    }

    tx.set('spin_wheel_locks', lockId, {
      lockId,
      triggerType: params.triggerType,
      userId: params.userId,
      orderId: params.cleanOrderId || null,
      couponCode,
      createdAt: nowIso,
    });
    tx.set('coupons', couponCode, newCoupon);
    tx.set('spin_wheel_history', params.generateHistoryId(), historyRec);

    if (params.triggerType === 'afterPurchase' && params.cleanOrderId) {
      tx.set(
        'orders',
        params.cleanOrderId,
        {
          spinWheelUsed: true,
          spinWheelUsedAt: nowIso,
        },
        { merge: true }
      );
    }

    return {
      ok: true,
      status: 200,
      body: {
        success: true,
        prizeIndex: winningIndex,
        prize: winningPrize,
        coupon: newCoupon,
      },
      historyRec,
    };
  });
}

export interface TelegramOrderVerificationInput {
  orderId: string;
  orderPhone?: string | null;
  boundChatId?: string | null;
  callerChatId: string;
  isStaff?: boolean;
  verifiedContactPhone?: string | null;
  providedPhone?: string | null;
  providedOrderLast4?: string | null;
  providedFullOrderId?: string | null;
}

export function normalizeLast9PhoneDigits(raw: unknown): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 9) return '';
  return digits.slice(-9);
}

export function normalizeOrderLast4(raw: unknown): string {
  const clean = String(raw || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (clean.length < 4) return '';
  return clean.slice(-4);
}

/**
 * Verifies whether a Telegram user is authorized to view/bind an order:
 * 1) Already bound (`boundChatId === callerChatId`)
 * 2) Authorized staff caller (`isStaff === true`)
 * 3) Verified Telegram Contact phone matching the order's phone + matching order ID/last4
 * 4) Dual-factor verification: matching phone (last 9 digits) AND matching last 4 chars of orderId
 */
export function verifyTelegramOrderLookupAccess(input: TelegramOrderVerificationInput): {
  authorized: boolean;
  shouldBindChat: boolean;
  reason: 'already_bound' | 'staff' | 'phone_and_last4' | 'verified_contact' | 'missing_verification';
} {
  const cleanCallerChat = String(input.callerChatId || '').trim();
  const cleanBoundChat = String(input.boundChatId || '').trim();
  if (cleanBoundChat && cleanCallerChat && cleanBoundChat === cleanCallerChat) {
    return { authorized: true, shouldBindChat: false, reason: 'already_bound' };
  }

  if (input.isStaff) {
    return { authorized: true, shouldBindChat: false, reason: 'staff' };
  }

  const orderPhoneLast9 = normalizeLast9PhoneDigits(input.orderPhone);
  const orderLast4 = normalizeOrderLast4(input.orderId);
  const providedPhoneLast9 = normalizeLast9PhoneDigits(input.providedPhone);
  const verifiedContactLast9 = normalizeLast9PhoneDigits(input.verifiedContactPhone);
  const providedLast4 = normalizeOrderLast4(input.providedOrderLast4 || input.providedFullOrderId);

  if (orderPhoneLast9 && verifiedContactLast9 && orderPhoneLast9 === verifiedContactLast9) {
    return { authorized: true, shouldBindChat: true, reason: 'verified_contact' };
  }

  if (
    orderPhoneLast9 &&
    providedPhoneLast9 &&
    orderPhoneLast9 === providedPhoneLast9 &&
    orderLast4 &&
    providedLast4 &&
    orderLast4 === providedLast4
  ) {
    return { authorized: true, shouldBindChat: true, reason: 'phone_and_last4' };
  }

  return { authorized: false, shouldBindChat: false, reason: 'missing_verification' };
}

// ============================================================================
// Security Alerts (Super Admin Fingerprints & Privileged Actions) & Route Hardening
// ============================================================================

export const ADMIN_FINGERPRINT_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function escapeTelegramSafe(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function normalizeClientIp(rawIp: unknown): string {
  const s = String(rawIp || '').trim();
  if (!s) return 'unknown';
  return s.split(',')[0].trim().slice(0, 100) || 'unknown';
}

export function computeAdminFingerprintHash(ip: unknown, userAgent: unknown): string {
  const cleanIp = normalizeClientIp(ip);
  const cleanUa = String(userAgent || '').trim().slice(0, 300) || 'unknown';
  return crypto.createHash('sha256').update(`${cleanIp}|${cleanUa}`).digest('hex');
}

export function buildAdminFingerprintDocId(uid: string, fingerprintHash: string): string {
  const cleanUid = String(uid || 'unknown').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'unknown';
  const cleanHash = String(fingerprintHash || '').replace(/[^a-f0-9]/gi, '').slice(0, 32);
  return `${cleanUid}_${cleanHash}`;
}

export function isAdminFingerprintExpired(
  lastSeenMs: number,
  nowMs: number = Date.now(),
  ttlMs: number = ADMIN_FINGERPRINT_TTL_MS
): boolean {
  if (!Number.isFinite(lastSeenMs) || lastSeenMs <= 0) return true;
  return nowMs - lastSeenMs > ttlMs;
}

export function formatSuperAdminNewFingerprintTelegramMessage(params: {
  email?: string;
  uid: string;
  ip: string;
  userAgent: string;
  route: string;
  timestamp: string;
}): string {
  const lines = [
    `🛡️ <b>تنبيه أمني — استخدام جديد لصلاحية Super Admin</b>`,
    ``,
    `👤 <b>الحساب:</b> <code>${escapeTelegramSafe(params.email || params.uid)}</code>`,
    `🆔 <b>UID:</b> <code>${escapeTelegramSafe(params.uid)}</code>`,
    `🌐 <b>IP الجديد:</b> <code>${escapeTelegramSafe(normalizeClientIp(params.ip))}</code>`,
    `🖥️ <b>User-Agent:</b> <code>${escapeTelegramSafe(String(params.userAgent || 'unknown').slice(0, 160))}</code>`,
    `🛣️ <b>المسار:</b> <code>${escapeTelegramSafe(params.route)}</code>`,
    `🕒 <b>الوقت:</b> <code>${escapeTelegramSafe(params.timestamp)}</code>`,
  ];
  return lines.join('\n');
}

export function formatAdminPrivilegedActionTelegramMessage(params: {
  actionType: 'set-user-role' | 'save-api-vault' | 'secrets';
  actorEmail?: string;
  actorUid: string;
  summary: string;
  ip: string;
  timestamp: string;
}): string {
  const titles: Record<typeof params.actionType, string> = {
    'set-user-role': '👑 تعديل صلاحيات مستخدم (/api/admin/set-user-role)',
    'save-api-vault': '🔐 تحديث خزنة المفاتيح (/api/admin/save-api-vault)',
    secrets: '🗝️ تحديث مفاتيح السيرفر (/api/admin/secrets)',
  };
  const lines = [
    `🚨 <b>تنبيه أمني إداري — ${escapeTelegramSafe(titles[params.actionType])}</b>`,
    ``,
    `👤 <b>المنفّذ:</b> <code>${escapeTelegramSafe(params.actorEmail || params.actorUid)}</code>`,
    `📝 <b>التفاصيل:</b> ${escapeTelegramSafe(params.summary)}`,
    `🌐 <b>IP:</b> <code>${escapeTelegramSafe(normalizeClientIp(params.ip))}</code>`,
    `🕒 <b>الوقت:</b> <code>${escapeTelegramSafe(params.timestamp)}</code>`,
  ];
  return lines.join('\n');
}

export function isValidFirestoreDocId(raw: unknown, maxLen: number = 128): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > maxLen) return false;
  if (trimmed === '.' || trimmed === '..' || trimmed.includes('/') || trimmed.includes('\\')) return false;
  return /^[a-zA-Z0-9_.:#-]+$/.test(trimmed);
}

export function isValidEmailAddress(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.length < 5 || trimmed.length > 254 || /[\r\n\s]/.test(trimmed)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function sanitizeOrderDesignUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1200 || /[\r\n\t\s<>'"]/.test(trimmed)) return undefined;
  if (trimmed.startsWith('/assets/') && !trimmed.includes('..')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return undefined;
    if (parsed.username || parsed.password) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function canStartPaymentForOrder(orderData: Record<string, any> | null | undefined): {
  allowed: boolean;
  reason?: string;
} {
  if (!orderData) {
    return { allowed: false, reason: 'Order not found' };
  }
  const payStatus = String(orderData.paymentStatus || '').toLowerCase();
  const status = String(orderData.status || '').toLowerCase();
  if (payStatus === 'paid') {
    return { allowed: false, reason: 'Order is already paid' };
  }
  if (payStatus === 'refunded') {
    return { allowed: false, reason: 'Order has been refunded' };
  }
  if (status === 'cancelled') {
    return { allowed: false, reason: 'Order is cancelled' };
  }
  return { allowed: true };
}

export function canWebhookTransitionOrderPayment(
  currentPaymentStatus: unknown,
  incomingStatus: 'paid' | 'failed'
): boolean {
  const current = String(currentPaymentStatus || '').toLowerCase();
  if (current === 'paid' || current === 'refunded') {
    return false;
  }
  return incomingStatus === 'paid' || incomingStatus === 'failed';
}

export const COUPON_UNIFORM_INVALID_RESPONSE = {
  valid: false as const,
  messageAr: 'كود الخصم غير صالح أو غير متاح حالياً.',
  messageTr: 'Kupon kodu geçersiz veya şu anda kullanılamıyor.',
};

interface TelegramVerifyAttemptState {
  failures: number;
  windowStartMs: number;
  lockedUntilMs: number;
}

const telegramVerifyAttempts = new Map<string, TelegramVerifyAttemptState>();
const TELEGRAM_VERIFY_MAX_FAILURES = 5;
const TELEGRAM_VERIFY_WINDOW_MS = 10 * 60 * 1000;
const TELEGRAM_VERIFY_LOCKOUT_MS = 10 * 60 * 1000;

export function checkTelegramVerifyRateLimit(
  chatId: string,
  nowMs: number = Date.now()
): { allowed: boolean; retryAfterSec: number } {
  const key = String(chatId || '').trim();
  if (!key) return { allowed: false, retryAfterSec: 60 };
  const state = telegramVerifyAttempts.get(key);
  if (!state) return { allowed: true, retryAfterSec: 0 };
  if (state.lockedUntilMs > nowMs) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((state.lockedUntilMs - nowMs) / 1000)),
    };
  }
  if (nowMs - state.windowStartMs > TELEGRAM_VERIFY_WINDOW_MS) {
    telegramVerifyAttempts.delete(key);
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordTelegramVerifyFailure(chatId: string, nowMs: number = Date.now()): boolean {
  const key = String(chatId || '').trim();
  if (!key) return true;
  if (telegramVerifyAttempts.size > 5000) {
    for (const [k, v] of telegramVerifyAttempts.entries()) {
      if (nowMs - v.windowStartMs > TELEGRAM_VERIFY_WINDOW_MS && v.lockedUntilMs <= nowMs) {
        telegramVerifyAttempts.delete(k);
      }
    }
    if (telegramVerifyAttempts.size > 5000) {
      telegramVerifyAttempts.clear();
    }
  }
  const prev = telegramVerifyAttempts.get(key);
  if (!prev || nowMs - prev.windowStartMs > TELEGRAM_VERIFY_WINDOW_MS) {
    telegramVerifyAttempts.set(key, {
      failures: 1,
      windowStartMs: nowMs,
      lockedUntilMs: 0,
    });
    return false;
  }
  prev.failures += 1;
  if (prev.failures >= TELEGRAM_VERIFY_MAX_FAILURES) {
    prev.lockedUntilMs = nowMs + TELEGRAM_VERIFY_LOCKOUT_MS;
    return true;
  }
  return false;
}

export function resetTelegramVerifyFailures(chatId: string): void {
  const key = String(chatId || '').trim();
  if (key) telegramVerifyAttempts.delete(key);
}



