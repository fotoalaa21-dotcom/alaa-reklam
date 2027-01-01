/**
 * Automated Pre-Deployment Security Verification Suite
 * Exercises all security fixes directly against production utilities, rules, and server configurations.
 *
 * Run with: npm run test:security
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function readAllServerSources(): string {
  const chunks = [fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8')];
  const walk = (dirPath: string) => {
    if (!fs.existsSync(dirPath)) return;
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) walk(fullPath);
      else if (entry.name.endsWith('.ts')) chunks.push(fs.readFileSync(fullPath, 'utf8'));
    }
  };
  walk(path.resolve(process.cwd(), 'server'));
  return chunks.join('\n');
}
import {
  isStaffUploadPrivileged,
  resolveVerifiedStaffRole,
  validateBase64DataUriUpload,
  validateCoordinates,
  isValidCloudName,
  validateRefundAmount,
  resolveSafeEmailOrigin,
  sanitizeHttpsAttachmentUrl,
  escapeHtmlSafe,
  sanitizeSameOriginNotificationUrl,
  FINANCIAL_ORDER_ROLES,
  MANUAL_REFUND_SUCCESS_MESSAGE,
  isProtectedStaffRole,
  getAllowedRolesForSheetsExport,
  canRoleAccessSheetsExport,
  calculateEarnedLoyaltyPoints,
  computeLoyaltyPointsToAwardOnPaid,
  computeLoyaltyPointsToRevokeOnRefund,
  computeInventoryRestockMap,
  authorizeIdempotentOrderReplay,
  ORDER_READ_ROLES,
  isOrderReadRole,
  authorizeOrderTrackRead,
  buildSpinWheelLockId,
  executeSpinWheelWithLock,
  verifyTelegramOrderLookupAccess,
  ADMIN_FINGERPRINT_TTL_MS,
  normalizeClientIp,
  computeAdminFingerprintHash,
  buildAdminFingerprintDocId,
  isAdminFingerprintExpired,
  formatSuperAdminNewFingerprintTelegramMessage,
  formatAdminPrivilegedActionTelegramMessage,
  isValidFirestoreDocId,
  isValidEmailAddress,
  sanitizeOrderDesignUrl,
  canStartPaymentForOrder,
  canWebhookTransitionOrderPayment,
  COUPON_UNIFORM_INVALID_RESPONSE,
  checkTelegramVerifyRateLimit,
  recordTelegramVerifyFailure,
  resetTelegramVerifyFailures,
} from '../utils/serverSecurity';
import { formatOrderCardForTelegramCustomer } from '../utils/telegramAlert';
import { canAccessFinance, canModifyOrderFinancials, hasPermission } from '../utils/permissions';
import { recalculateOrderSecurity, calculateSecureItemPrice } from '../utils/priceSecurity';
import { assertNoSecretsInPublicConfig, sanitizePublicSettings, validateTurkishIban } from '../utils/paymentSecurity';
import { sanitizeDataForAI } from '../utils/aiSecurity';
import { detectDeviceLanguage, toLatinDigits } from '../utils/localeFormat';
import { splitProductPublicAndPrivate } from '../utils/productFinancialIsolation';
import { hasProductAssignedSupplier, sanitizeExternalSupplierUrl } from '../utils/excelProductValidation';
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_MB,
  ALLOWED_ATTACHMENT_ACCEPT,
  ALLOWED_ATTACHMENT_IMAGE_ACCEPT,
  validateClientAttachmentFile,
  validateCheckoutPhone,
  validateCheckoutAddress,
} from '../utils/uploadAndCheckoutValidation';
import type { CartItem, Product } from '../types';

let passed = 0;
let failed = 0;

function runTest(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`✅ PASS: ${name}`);
  } catch (err: any) {
    failed += 1;
    console.error(`❌ FAIL: ${name}`);
    console.error(`   ${err?.message || err}`);
  }
}

async function runAsyncTest(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`✅ PASS: ${name}`);
  } catch (err: any) {
    failed += 1;
    console.error(`❌ FAIL: ${name}`);
    console.error(`   ${err?.message || err}`);
  }
}

console.log('🔐 Running Pre-Deployment Security Hardening Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. Authorization: Cloudinary Staff Upload Privilege Escalation Fix (CRITICAL)
// ---------------------------------------------------------------------------
runTest('Authorization: Rejects regular customer & unroled users from staff upload privileges', () => {
  assert.equal(isStaffUploadPrivileged(null), false);
  assert.equal(isStaffUploadPrivileged(undefined), false);
  assert.equal(isStaffUploadPrivileged({ uid: 'cust_1' }), false);
  assert.equal(isStaffUploadPrivileged({ uid: 'cust_2', role: 'customer' }), false);
  assert.equal(isStaffUploadPrivileged({ uid: 'cust_3', role: 'unknown_role' }), false);
  assert.equal(isStaffUploadPrivileged({ uid: 'viewer_1', role: 'viewer' }), false);
  assert.equal(resolveVerifiedStaffRole({ uid: 'cust_2', role: 'customer' }), null);
});

runTest('Authorization: Allows verified write-capable staff roles and super_admin flag', () => {
  assert.equal(isStaffUploadPrivileged({ uid: 'admin_1', admin: true }), true);
  assert.equal(isStaffUploadPrivileged({ uid: 'staff_1', role: 'super_admin' }), true);
  assert.equal(isStaffUploadPrivileged({ uid: 'staff_2', role: 'content_manager' }), true);
  assert.equal(isStaffUploadPrivileged({ uid: 'staff_3', role: 'sales' }), true);
  assert.equal(isStaffUploadPrivileged({ uid: 'staff_4', role: 'designer' }), true);
  assert.equal(resolveVerifiedStaffRole({ uid: 'admin_1', admin: true }), 'super_admin');
});

// ---------------------------------------------------------------------------
// 2. Input Validation: Base64 Data URI MIME + Magic Bytes + Size Limits (HIGH)
// ---------------------------------------------------------------------------
runTest('File Upload Validation: Accepts authentic JPEG, PNG, WebP, PDF, AI, CDR, and clean SVG payloads', () => {
  const jpegB64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]).toString('base64');
  const pngB64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]).toString('base64');
  const webpB64 = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'latin1').toString('base64');
  const pdfB64 = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj', 'ascii').toString('base64');
  const aiB64 = Buffer.from('%!PS-Adobe-3.0\n%%Creator: Adobe Illustrator', 'ascii').toString('base64');
  const cdrB64 = Buffer.from('RIFF\x24\x00\x00\x00CDRGvrsn', 'latin1').toString('base64');
  const cleanSvgB64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>', 'utf8').toString('base64');

  assert.equal(validateBase64DataUriUpload(`data:image/jpeg;base64,${jpegB64}`).valid, true);
  assert.equal(validateBase64DataUriUpload(`data:image/png;base64,${pngB64}`).valid, true);
  assert.equal(validateBase64DataUriUpload(`data:image/webp;base64,${webpB64}`).valid, true);
  assert.equal(validateBase64DataUriUpload(`data:application/pdf;base64,${pdfB64}`).valid, true);
  assert.equal(validateBase64DataUriUpload(`data:application/postscript;base64,${aiB64}`, undefined, 'artwork.ai').valid, true);
  assert.equal(validateBase64DataUriUpload(`data:application/cdr;base64,${cdrB64}`, undefined, 'layout.cdr').valid, true);
  assert.equal(validateBase64DataUriUpload(`data:image/svg+xml;base64,${cleanSvgB64}`, undefined, 'logo.svg').valid, true);
});

runTest('File Upload Validation: Blocks malicious SVG XSS, HTML, JS, MIME-spoofed files, and oversized payloads', () => {
  const htmlPayload = Buffer.from('<html><script>alert(1)</script></html>', 'utf8').toString('base64');
  const svgPayload = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>', 'utf8').toString('base64');
  const jpegB64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]).toString('base64');

  // Disallowed MIME types & active-content XSS SVG
  assert.equal(validateBase64DataUriUpload(`data:text/html;base64,${htmlPayload}`).valid, false);
  assert.equal(validateBase64DataUriUpload(`data:image/svg+xml;base64,${svgPayload}`).valid, false);
  assert.equal(validateBase64DataUriUpload(`data:application/javascript;base64,${htmlPayload}`).valid, false);

  // MIME spoofing: HTML bytes disguised as image/png, JPEG bytes disguised as application/pdf
  assert.equal(validateBase64DataUriUpload(`data:image/png;base64,${htmlPayload}`).valid, false);
  assert.equal(validateBase64DataUriUpload(`data:application/pdf;base64,${jpegB64}`).valid, false);

  // Non-base64 data URI
  assert.equal(validateBase64DataUriUpload('data:image/png,rawdata').valid, false);

  // Oversized payload (> 5MB contact limit)
  const oversized = Buffer.alloc(5 * 1024 * 1024 + 2048, 0x00);
  oversized[0] = 0xff;
  oversized[1] = 0xd8;
  oversized[2] = 0xff;
  const oversizedResult = validateBase64DataUriUpload(
    `data:image/jpeg;base64,${oversized.toString('base64')}`,
    5 * 1024 * 1024
  );
  assert.equal(oversizedResult.valid, false);
});

// ---------------------------------------------------------------------------
// 3. Outbound Request Validation: Coordinates & Cloudinary Cloud Name (HIGH)
// ---------------------------------------------------------------------------
runTest('Outbound URL Validation: Strictly validates geographic coordinates and rejects query injection', () => {
  const validCoords = validateCoordinates(36.8121, 34.6415);
  assert.equal(validCoords.valid, true);
  assert.equal(validCoords.lat, 36.8121);
  assert.equal(validCoords.lng, 34.6415);

  const validNeg = validateCoordinates('-33.8688', '151.2093');
  assert.equal(validNeg.valid, true);

  // Query parameter injection attempts & out-of-range values
  assert.equal(validateCoordinates('36.81&key=attacker', 34.64).valid, false);
  assert.equal(validateCoordinates(36.81, '34.64&language=en#frag').valid, false);
  assert.equal(validateCoordinates(91, 34).valid, false);
  assert.equal(validateCoordinates(36, -181).valid, false);
  assert.equal(validateCoordinates(NaN, 34).valid, false);
  assert.equal(validateCoordinates(true, false).valid, false);
  assert.equal(validateCoordinates('', '').valid, false);
});

runTest('Outbound URL Validation: Rejects Cloudinary cloud name path traversal and special chars', () => {
  assert.equal(isValidCloudName('alaa_reklam-prod1'), true);
  assert.equal(isValidCloudName('../other-account'), false);
  assert.equal(isValidCloudName('demo?key=1'), false);
  assert.equal(isValidCloudName('demo/v2/admin'), false);
  assert.equal(isValidCloudName(''), false);
  assert.equal(isValidCloudName('a'.repeat(65)), false);
});

// ---------------------------------------------------------------------------
// 4. Email HTML Escaping & Untrusted Origin Header Mitigation (HIGH)
// ---------------------------------------------------------------------------
runTest('Email Injection Protection: Escapes HTML payloads in dynamic email fields', () => {
  const payload = `<script>alert('xss')</script><img src=x onerror="fetch('https://evil.example')">`;
  const escaped = escapeHtmlSafe(payload);
  assert.equal(escaped.includes('<script>'), false);
  assert.equal(escaped.includes('<img'), false);
  assert.equal(escaped.includes('&lt;script&gt;'), true);
  assert.equal(escaped.includes('&quot;'), true);
  assert.equal(escaped.includes('&#39;'), true);
});

runTest('Email Origin Allowlist: Rejects untrusted Origin headers and falls back to official domain', () => {
  assert.equal(resolveSafeEmailOrigin('https://alaareklam.com'), 'https://alaareklam.com');
  assert.equal(resolveSafeEmailOrigin('https://www.alaareklam.com/'), 'https://www.alaareklam.com');
  assert.equal(resolveSafeEmailOrigin('https://menu.alaareklam.com'), 'https://menu.alaareklam.com');
  assert.equal(resolveSafeEmailOrigin('https://linko.alaareklam.com'), 'https://linko.alaareklam.com');
  assert.equal(resolveSafeEmailOrigin('https://sitepilot.alaareklam.com'), 'https://sitepilot.alaareklam.com');
  // Backward-compatible domain aliases
  assert.equal(resolveSafeEmailOrigin('https://alaa-reklam.com'), 'https://alaa-reklam.com');
  assert.equal(resolveSafeEmailOrigin('https://www.alaa-reklam.com/'), 'https://www.alaa-reklam.com');

  // Untrusted phishing origin or javascript URI must NEVER be reflected
  assert.equal(resolveSafeEmailOrigin('https://evil-phishing.example'), 'https://alaareklam.com');
  assert.equal(resolveSafeEmailOrigin('javascript:alert(1)'), 'https://alaareklam.com');
  assert.equal(resolveSafeEmailOrigin('https://alaareklam.com.evil.example'), 'https://alaareklam.com');
  assert.equal(resolveSafeEmailOrigin('https://alaa-reklam.com.evil.example'), 'https://alaareklam.com');
  assert.equal(resolveSafeEmailOrigin(undefined, 'https://alaareklam.com'), 'https://alaareklam.com');
});

// ---------------------------------------------------------------------------
// 5. Attachment URL Sanitization & Push Notification Open Redirect Fix (MEDIUM)
// ---------------------------------------------------------------------------
runTest('Attachment URL Sanitization: Allows clean HTTPS URLs and rejects unsafe schemes/credentials', () => {
  assert.equal(
    sanitizeHttpsAttachmentUrl('https://res.cloudinary.com/demo/image/upload/sample.jpg'),
    'https://res.cloudinary.com/demo/image/upload/sample.jpg'
  );
  assert.equal(sanitizeHttpsAttachmentUrl('http://insecure.example/file.pdf'), '');
  assert.equal(sanitizeHttpsAttachmentUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeHttpsAttachmentUrl('https://user:pass@example.com/secret.pdf'), '');
  assert.equal(sanitizeHttpsAttachmentUrl('https://example.com/a\r\nBcc:evil@example.com'), '');
});

runTest('Service Worker Open Redirect Fix: Restricts notification click targets to same origin', () => {
  const origin = 'https://alaareklam.com';
  assert.equal(sanitizeSameOriginNotificationUrl('/orders/ORD-123', origin), '/orders/ORD-123');
  assert.equal(sanitizeSameOriginNotificationUrl('https://alaareklam.com/track?id=1', origin), '/track?id=1');
  assert.equal(sanitizeSameOriginNotificationUrl('https://evil.example/phish', origin), '/');
  assert.equal(sanitizeSameOriginNotificationUrl('//evil.example/phish', origin), '/');
  assert.equal(sanitizeSameOriginNotificationUrl('javascript:alert(1)', origin), '/');
});

// ---------------------------------------------------------------------------
// 6. Payment Refund Bounds & Server-Authoritative Order Pricing (MEDIUM/HIGH)
// ---------------------------------------------------------------------------
runTest('Refund Bounds Validation: Rejects negative, zero, NaN, and over-refund amounts', () => {
  assert.deepEqual(validateRefundAmount(undefined, 1500), { valid: true, amount: 1500 });
  assert.deepEqual(validateRefundAmount(500, 1500), { valid: true, amount: 500 });
  assert.equal(validateRefundAmount(0, 1500).valid, false);
  assert.equal(validateRefundAmount(-250, 1500).valid, false);
  assert.equal(validateRefundAmount(2500, 1500).valid, false);
  assert.equal(validateRefundAmount(NaN, 1500).valid, false);
  assert.equal(validateRefundAmount(100, 0).valid, false);
});

runTest('Order Pricing Integrity: Ignores forged client price, designFee=0, and undercut shipping fee', () => {
  const catalogProduct: Product = {
    id: 'prod_card_1',
    catId: 9, // Kartvizit (design fee 150 TL)
    nameAr: 'كروت شخصية',
    nameTr: 'Kartvizit',
    descAr: '',
    image: '',
    pricingMode: 'unit',
    price: 200,
  };

  const tamperedCartItem: CartItem = {
    id: 'ci_1',
    productId: 'prod_card_1',
    nameAr: 'كروت شخصية',
    nameTr: 'Kartvizit',
    price: 1, // Tampered client unit price
    totalPrice: 1, // Tampered client total
    quantity: 1,
    image: '',
    isCustomizationPending: true,
    designOption: 'request_service' as any,
    designFee: 0 as any, // Attempt to waive design fee
  } as any;

  const singleCalc = calculateSecureItemPrice(catalogProduct, tamperedCartItem);
  assert.equal(singleCalc.basePrice, 200);
  assert.equal(singleCalc.designFee, 150);
  assert.equal(singleCalc.totalPrice, 350);

  const recalc = recalculateOrderSecurity(
    [tamperedCartItem],
    [catalogProduct],
    null,
    1, // Attempt to undercut 50 TL shipping fee
    99999, // Excess points discount clamped to subtotal
    { freeShippingThreshold: 500, fixedShippingFee: 50 }
  );

  assert.equal(recalc.subtotal, 350);
  assert.equal(recalc.deliveryFee, 50); // Enforced standard floor
  assert.equal(recalc.pointsDiscount, 350); // Clamped to subtotal
  assert.equal(recalc.finalTotal, 50); // Shipping still preserved
});

// ---------------------------------------------------------------------------
// 7. Secret Isolation, IBAN Verification & AI PII Sanitization (HIGH)
// ---------------------------------------------------------------------------
runTest('Secret Isolation: Public settings sanitizer strips all gateway secrets and passes secret scan', () => {
  const dirtyConfig = {
    systemSettings: {
      paymentGateways: {
        stripe: { enabled: true, secretKey: 'sk_live_FAKE_SECRET_123', webhookSecret: 'whsec_FAKE' },
        paytr: { enabled: true, merchantId: '12345', merchantKey: 'SECRET_KEY', merchantSalt: 'SECRET_SALT' },
        iyzico: { enabled: true, apiKey: 'IYZ_KEY', secretKey: 'IYZ_SECRET' },
      },
    },
  };

  const clean = sanitizePublicSettings(dirtyConfig);
  const scan = assertNoSecretsInPublicConfig(clean);
  assert.equal(scan.ok, true, `Unexpected secret violations: ${scan.violations.join(', ')}`);

  // Confirm assertNoSecretsInPublicConfig detects raw secrets
  const dirtyScan = assertNoSecretsInPublicConfig(dirtyConfig);
  assert.equal(dirtyScan.ok, false);
});

runTest('IBAN Validation: Rejects dummy/test IBANs and invalid checksums', () => {
  assert.equal(validateTurkishIban('TR000000000000000000000000').valid, false);
  assert.equal(validateTurkishIban('TR120006200000112345678901').valid, false);
  assert.equal(validateTurkishIban('TR111111111111111111111111').valid, false);
  assert.equal(validateTurkishIban('INVALID-IBAN').valid, false);
});

runTest('AI Privacy Sanitizer: Redacts JWTs, IBANs, credit card numbers, and password fields', () => {
  const sample = {
    prompt:
      'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.sig_val IBAN TR330006100519786457841326 Card 4532 1488 0343 6467',
    password: 'SuperSecretPassword!',
    authToken: 'secret-token-value',
  };
  const sanitized = sanitizeDataForAI(sample);
  assert.equal(sanitized.prompt.includes('eyJhbGciOiJIUzI1NiJ9'), false);
  assert.equal(sanitized.prompt.includes('TR330006100519786457841326'), false);
  assert.equal(sanitized.prompt.includes('4532 1488 0343 6467'), false);
  assert.equal(sanitized.password, '[REDACTED_SENSITIVE_FIELD]');
  assert.equal(sanitized.authToken, '[REDACTED_SENSITIVE_FIELD]');
});

// ---------------------------------------------------------------------------
// 8. Static Security Policy & Rules Configuration Assertions
// ---------------------------------------------------------------------------
runTest('Firestore Rules: Blocks public list enumeration of shared_collections and denies client api_vault access', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  assert.match(
    rules,
    /match\s+\/shared_collections\/\{colId\}\s*\{[\s\S]*?allow\s+get:\s*if\s+true;[\s\S]*?allow\s+list:\s*if\s+isStaff\(\);/,
    'shared_collections must allow direct get only and restrict list to staff'
  );
  assert.match(
    rules,
    /match\s+\/settings\/api_vault\s*\{[\s\S]*?allow\s+read,\s*write:\s*if\s+false;/,
    'settings/api_vault must deny all client read/write access'
  );
  assert.match(
    rules,
    /match\s+\/\{document=\*\*\}\s*\{[\s\S]*?allow\s+read,\s*write:\s*if\s+false;/,
    'firestore.rules must maintain a default-deny catch-all rule'
  );
});

runTest('Server & Service Worker Configuration: Security headers, rate limiters, and same-origin SW checks present', () => {
  const serverSrc = readAllServerSources();
  const swSrc = fs.readFileSync(path.resolve(process.cwd(), 'public/firebase-messaging-sw.js'), 'utf8');

  assert.equal(serverSrc.includes("app.disable('x-powered-by')"), true, 'x-powered-by must be disabled');
  assert.equal(serverSrc.includes('X-Frame-Options'), true, 'X-Frame-Options production header must be configured');
  assert.equal(serverSrc.includes('orderTrackRateLimiter'), true, 'Order tracking rate limiter must be configured');
  assert.equal(serverSrc.includes('paymentStartRateLimiter'), true, 'Payment initiation rate limiter must be configured');
  assert.equal(serverSrc.includes('isStaffUploadPrivileged(user)'), true, 'Cloudinary upload must use isStaffUploadPrivileged');
  assert.equal(serverSrc.includes('validateBase64DataUriUpload('), true, 'Uploads must enforce validateBase64DataUriUpload');
  assert.equal(serverSrc.includes('validateCoordinates('), true, 'Reverse geocode must validate coordinates');
  assert.equal(serverSrc.includes('isValidCloudName('), true, 'Verify keys must validate Cloudinary cloudName');
  assert.equal(serverSrc.includes('resolveSafeEmailOrigin('), true, 'Status emails must allowlist origin links');
  assert.equal(serverSrc.includes('validateRefundAmount('), true, 'Refunds must validate amount bounds');
  assert.equal(serverSrc.includes('reviewReportRateLimiter'), true, 'Review reports must be rate-limited');
  assert.equal(swSrc.includes('resolved.origin === self.location.origin'), true, 'Service worker must enforce same-origin redirect check');
});

runTest('Compliance Controls: Safe self-delete rules, UGC review reports rules, and legal-payment route', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'App.tsx'), 'utf8');

  assert.match(
    rules,
    /match\s+\/users\/\{userId\}[\s\S]*?allow\s+delete:\s*if\s+isSuperAdmin\(\);/,
    'User profile deletion must be restricted to super_admin to prevent resetting protected fields via self-delete'
  );
  assert.match(
    rules,
    /match\s+\/review_reports\/\{reportId\}\s*\{[\s\S]*?allow\s+create:\s*if\s+false;/,
    'review_reports must forbid direct client creates (server-only via /api/reviews/report)'
  );
  const footerSrc = fs.readFileSync(path.resolve(process.cwd(), 'components/Footer.tsx'), 'utf8');
  assert.equal(
    footerSrc.includes("p: 'legal-payment'") &&
      appSrc.includes("normalizedPage.startsWith('legal-')") &&
      appSrc.includes("'payment'") &&
      appSrc.includes('/legal/${legalTab'),
    true,
    'Footer legal-payment route must be mapped to clean /legal/payment path'
  );
});

runTest('Security Audit Hardening: Trusted attachment URL filter, contact-submit IDOR fix, global error handler, CSP/HSTS, and key rotation tracking', () => {
  const serverSrc = readAllServerSources();
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  assert.equal(serverSrc.includes('GLOBAL EXPRESS ERROR HANDLER'), true, 'Global Express error handler must be registered');
  assert.equal(serverSrc.includes('GEMINI_API_KEY is not set on the server'), false, 'Must not expose internal env variable names in HTTP errors');
  assert.equal(serverSrc.includes("form-action 'self'"), true, 'CSP must restrict form-action to self');
  assert.equal(serverSrc.includes('upgrade-insecure-requests'), true, 'CSP must include upgrade-insecure-requests in production');
  assert.equal(serverSrc.includes('Cross-Origin-Resource-Policy'), true, 'API routes must set Cross-Origin-Resource-Policy');
  assert.equal(serverSrc.includes('sanitizeTrustedAttachmentUrl(rawAtt.url)'), true, 'Contact attachments must restrict external URLs to trusted hosts');
  assert.equal(serverSrc.includes('keyRotatedAt'), true, 'API vault must record per-key rotation timestamps');
  assert.doesNotMatch(rules, /getUserRole\(\)\s+in\s+\[[^\]]*'admin'/, 'Non-canonical admin role must not appear in getUserRole() allowlists');
  assert.match(
    rules,
    /match\s+\/system_logs\/\{logId\}\s*\{[\s\S]*?isValidId\(logId\)[\s\S]*?request\.resource\.data\.keys\(\)\.hasOnly\(/,
    'system_logs rule must enforce isValidId(logId) and strict field allowlist'
  );
});

runTest('Locale Hardening: Enforces Latin digits (0-9) and safe default language detection', () => {
  assert.equal(toLatinDigits('١٢٣٤٥٦٧٨٩٠'), '1234567890');
  assert.equal(toLatinDigits('السعر: ٢٥٠.٥٠ ليرة'), 'السعر: 250.50 ليرة');
  assert.equal(toLatinDigits('۲۰۲۶-۱۲-۰۶'), '2026-12-06');
  const detected = detectDeviceLanguage();
  assert.equal(['ar', 'tr', 'en'].includes(detected), true);
});

// ---------------------------------------------------------------------------
// 9. Phase 1 Security & Financial Hardening Suite (Items 1 through 8)
// ---------------------------------------------------------------------------
runTest('Phase 1.1 (firestore.rules): Blocks sales & cashier from modifying financial/ownership fields on orders', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(
    rules,
    /match\s+\/orders\/\{orderId\}[\s\S]*?allow\s+update:\s*if\s+isSuperAdmin\(\)\s*\|\|\s*\(\s*hasStaffRole\(\['sales',\s*'cashier',\s*'designer',\s*'production'\]\)\s*&&\s*!request\.resource\.data\.diff\(resource\.data\)\.affectedKeys\(\)\.hasAny\(\[\s*'total',\s*'totalAmount',\s*'totalPrice',\s*'subtotal',\s*'discount',\s*'discountAmount',\s*'tax',\s*'deliveryFee',\s*'pointsDiscount',\s*'paymentStatus',\s*'items',\s*'userId',\s*'uid',\s*'financials',\s*'paidAmount',\s*'couponCode',\s*'refundAmount',\s*'orderNumber',\s*'createdAt'\s*\]\)\s*\);/,
    'orders allow update must block sales and cashier from all 19 financial, audit, and ownership fields'
  );
  assert.doesNotMatch(
    rules,
    /allow\s+update:\s*if\s+hasStaffRole\(\['super_admin',\s*'sales',\s*'cashier'\]\)/,
    'sales and cashier must not have unrestricted allow update on orders'
  );
});

runTest('Phase 1.2 (Role Unification & Payment Status): Restricts payment-status to super_admin, finance, accountant and adds accountant to permissions.ts', () => {
  assert.deepEqual([...FINANCIAL_ORDER_ROLES], ['super_admin', 'finance', 'accountant']);
  assert.equal(FINANCIAL_ORDER_ROLES.includes('sales'), false);

  const accountant: any = { id: 'u_acc', role: 'accountant', isAdmin: false };
  const sales: any = { id: 'u_sales', role: 'sales', isAdmin: false };
  const cashier: any = { id: 'u_cash', role: 'cashier', isAdmin: false };

  assert.equal(canAccessFinance(accountant), true);
  assert.equal(canModifyOrderFinancials(accountant), true);
  assert.equal(hasPermission(accountant, 'finance.read'), true);
  assert.equal(hasPermission(accountant, 'finance.write'), true);
  assert.equal(hasPermission(accountant, 'orders.read'), true);
  assert.equal(canModifyOrderFinancials(sales), false);
  assert.equal(canModifyOrderFinancials(cashier), false);

  const serverSrc = readAllServerSources();
  assert.equal(
    serverSrc.includes('app.patch("/api/admin/orders/:orderId/payment-status", requireRoles([...FINANCIAL_ORDER_ROLES])'),
    true,
    'PATCH payment-status must use FINANCIAL_ORDER_ROLES (super_admin, finance, accountant)'
  );
  assert.equal(
    serverSrc.includes("const isFinance = userRole === 'finance' || userRole === 'accountant' || isSuper;"),
    true,
    'POST /api/orders/:id/update-status must unify finance and accountant roles'
  );
});

runTest('Phase 1.3 (Sheets Export RBAC): Blocks sales from purchases and summary exports while allowing financial roles', () => {
  assert.deepEqual(getAllowedRolesForSheetsExport('purchases'), ['super_admin', 'finance', 'accountant']);
  assert.deepEqual(getAllowedRolesForSheetsExport('summary'), ['super_admin', 'finance', 'accountant']);
  assert.equal(canRoleAccessSheetsExport('sales', 'purchases'), false);
  assert.equal(canRoleAccessSheetsExport('sales', 'summary'), false);
  assert.equal(canRoleAccessSheetsExport('sales', 'orders'), true);
  assert.equal(canRoleAccessSheetsExport('sales', 'products'), true);
  assert.equal(canRoleAccessSheetsExport('sales', 'customers'), true);
  assert.equal(canRoleAccessSheetsExport('finance', 'purchases'), true);
  assert.equal(canRoleAccessSheetsExport('accountant', 'summary'), true);
  assert.equal(canRoleAccessSheetsExport('super_admin', 'summary'), true);

  const serverSrc = readAllServerSources();
  assert.equal(
    serverSrc.includes('const allowedRolesForExport = getAllowedRolesForSheetsExport(exportType);'),
    true,
    'GET /api/sheets-export/:type must enforce per-type role restrictions'
  );
});

runTest('Phase 1.4 (Loyalty Points Lifecycle): Awards ONLY on paid, deducts once atomically, and revokes once on refund', () => {
  assert.equal(calculateEarnedLoyaltyPoints(1000), 50);
  assert.equal(calculateEarnedLoyaltyPoints(100), 10);
  assert.equal(calculateEarnedLoyaltyPoints(0), 0);

  // Never award on pending/unpaid order creation
  assert.equal(
    computeLoyaltyPointsToAwardOnPaid({ userId: 'u1', isGuest: false, paymentStatus: 'pending', totalAmount: 1000 }),
    0
  );
  // Never award to guest orders
  assert.equal(
    computeLoyaltyPointsToAwardOnPaid({ userId: null, isGuest: true, paymentStatus: 'paid', totalAmount: 1000 }),
    0
  );
  // Award once when paymentStatus === 'paid'
  assert.equal(
    computeLoyaltyPointsToAwardOnPaid({
      userId: 'u1',
      isGuest: false,
      paymentStatus: 'paid',
      totalAmount: 1000,
      loyaltyPointsAwarded: false,
    }),
    50
  );
  // Never double-award
  assert.equal(
    computeLoyaltyPointsToAwardOnPaid({
      userId: 'u1',
      isGuest: false,
      paymentStatus: 'paid',
      totalAmount: 1000,
      loyaltyPointsAwarded: true,
    }),
    0
  );
  // Revoke exact awarded amount once on refund
  assert.equal(
    computeLoyaltyPointsToRevokeOnRefund({
      userId: 'u1',
      isGuest: false,
      totalAmount: 1000,
      loyaltyPointsAwarded: true,
      loyaltyPointsAwardedAmount: 50,
      loyaltyPointsRevoked: false,
    }),
    50
  );
  // Never double-revoke or revoke if never awarded
  assert.equal(
    computeLoyaltyPointsToRevokeOnRefund({
      userId: 'u1',
      isGuest: false,
      totalAmount: 1000,
      loyaltyPointsAwarded: true,
      loyaltyPointsAwardedAmount: 50,
      loyaltyPointsRevoked: true,
    }),
    0
  );
  assert.equal(
    computeLoyaltyPointsToRevokeOnRefund({
      userId: 'u1',
      isGuest: false,
      totalAmount: 1000,
      loyaltyPointsAwarded: false,
      loyaltyPointsRevoked: false,
    }),
    0
  );

  const serverSrc = readAllServerSources();
  assert.equal(
    serverSrc.includes('ORDER_TRANSACTION_ABORTED') &&
      (serverSrc.includes('Refusing fallback for order') || serverSrc.includes('Refusing non-atomic fallback for order')),
    true,
    'create-order must fail closed when the order transaction cannot commit atomically'
  );
  assert.equal(
    serverSrc.includes('await awardOrderLoyaltyPointsOnce(orderId);') &&
      serverSrc.includes('await revokeOrderLoyaltyPointsOnce(orderId);'),
    true,
    'server must award loyalty points on paid transitions and revoke on refund'
  );
});

runTest('Phase 1.5 (Refund Restock, Points Clawback & Manual Message): Restocks inventory, revokes points, and returns manual gateway message', () => {
  const restockMap = computeInventoryRestockMap([
    { productId: 'prod_a', quantity: 2 },
    { productId: 'prod_a', quantity: 3 },
    { productId: 'prod_b', quantity: 1 },
    { productId: 'custom_pos', quantity: 5 },
  ]);
  assert.equal(restockMap.get('prod_a'), 5);
  assert.equal(restockMap.get('prod_b'), 1);
  assert.equal(restockMap.has('custom_pos'), false);

  assert.equal(
    MANUAL_REFUND_SUCCESS_MESSAGE,
    'تم تسجيل الاسترجاع بالنظام، نفّذ التحويل يدوياً من لوحة البوابة'
  );

  const serverSrc = readAllServerSources();
  assert.equal(
    serverSrc.includes('app.post("/api/payments/refund", requireRoles([...FINANCIAL_ORDER_ROLES])'),
    true,
    'POST /api/payments/refund must allow super_admin, finance, and accountant'
  );
  assert.equal(
    serverSrc.includes('computeInventoryRestockMap(orderData.items)') &&
      serverSrc.includes('computeLoyaltyPointsToRevokeOnRefund(orderData)') &&
      serverSrc.includes('message: MANUAL_REFUND_SUCCESS_MESSAGE'),
    true,
    'POST /api/payments/refund must restock inventory, revoke points, and return the manual gateway message'
  );
});

runTest('Phase 1.6 (Idempotency Ownership & trackingToken Protection): Verifies userId ownership and never leaks trackingToken to non-owners', () => {
  const userOrder = { id: 'ORD-1', userId: 'uid_owner', trackingToken: 'secret_tok_123', totalAmount: 500 };

  // Owner replays own registered order -> allowed with trackingToken
  const ownerReplay = authorizeIdempotentOrderReplay({
    storedOrder: userOrder,
    storedUserId: 'uid_owner',
    callerUid: 'uid_owner',
  });
  assert.equal(ownerReplay.allowed, true);
  assert.equal(ownerReplay.statusCode, 200);
  assert.equal(ownerReplay.includeTrackingToken, true);
  assert.equal(ownerReplay.sanitizedOrder?.trackingToken, 'secret_tok_123');

  // Another user attempts replay -> 403 denied
  const attackerReplay = authorizeIdempotentOrderReplay({
    storedOrder: userOrder,
    storedUserId: 'uid_owner',
    callerUid: 'uid_attacker',
  });
  assert.equal(attackerReplay.allowed, false);
  assert.equal(attackerReplay.statusCode, 403);
  assert.equal(attackerReplay.includeTrackingToken, false);
  assert.equal(attackerReplay.sanitizedOrder, undefined);

  // Unauthenticated caller attempts replay of registered order -> 403 denied
  const anonReplay = authorizeIdempotentOrderReplay({
    storedOrder: userOrder,
    storedUserId: 'uid_owner',
    callerUid: null,
  });
  assert.equal(anonReplay.allowed, false);
  assert.equal(anonReplay.statusCode, 403);

  // Guest order replay tests
  const guestOrder = {
    id: 'ORD-2',
    isGuest: true,
    guestSessionId: 'gst_abc123',
    trackingToken: 'guest_secret_tok',
    totalAmount: 300,
  };

  // Logged-in user cannot hijack guest idempotency key
  assert.equal(
    authorizeIdempotentOrderReplay({
      storedOrder: guestOrder,
      storedGuestSessionId: 'gst_abc123',
      callerUid: 'uid_other',
    }).allowed,
    false
  );

  // Mismatched guest session ID -> 403 denied
  assert.equal(
    authorizeIdempotentOrderReplay({
      storedOrder: guestOrder,
      storedGuestSessionId: 'gst_abc123',
      callerGuestSessionId: 'gst_wrong',
    }).allowed,
    false
  );

  // Matching guest session ID -> 200 with trackingToken
  const verifiedGuest = authorizeIdempotentOrderReplay({
    storedOrder: guestOrder,
    storedGuestSessionId: 'gst_abc123',
    callerGuestSessionId: 'gst_abc123',
  });
  assert.equal(verifiedGuest.allowed, true);
  assert.equal(verifiedGuest.includeTrackingToken, true);
  assert.equal(verifiedGuest.sanitizedOrder?.trackingToken, 'guest_secret_tok');

  // Unverified anonymous replay -> trackingToken strictly stripped
  const unverifiedGuest = authorizeIdempotentOrderReplay({
    storedOrder: guestOrder,
    storedGuestSessionId: 'gst_abc123',
  });
  assert.equal(unverifiedGuest.allowed, true);
  assert.equal(unverifiedGuest.includeTrackingToken, false);
  assert.equal('trackingToken' in (unverifiedGuest.sanitizedOrder || {}), false);

  const serverSrc = readAllServerSources();
  assert.equal(
    serverSrc.includes('authorizeIdempotentOrderReplay({'),
    true,
    'POST /api/create-order must enforce authorizeIdempotentOrderReplay'
  );
});

runTest('Phase 1.7 (Purge Dummy Data Staff Protection): Protects ALL staff roles including accountant, designer, cashier, marketing', () => {
  const allStaffRoles = [
    'super_admin',
    'admin',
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
  ];
  for (const role of allStaffRoles) {
    assert.equal(isProtectedStaffRole(role), true, `Staff role '${role}' must be protected from dummy-data purge`);
  }
  assert.equal(isProtectedStaffRole('customer'), false);
  assert.equal(isProtectedStaffRole(''), false);
  assert.equal(isProtectedStaffRole(undefined), false);
  assert.equal(isProtectedStaffRole(null), false);

  const serverSrc = readAllServerSources();
  const matches = serverSrc.match(/const isStaff = isProtectedStaffRole\(role\);/g) || [];
  assert.equal(matches.length >= 4, true, 'All dummy-data preview & purge paths must use isProtectedStaffRole(role)');
});

runTest('Phase 1.8 (Backups Download Restriction): Restricts GET /api/admin/backups/:id/download to super_admin ONLY', () => {
  const serverSrc = readAllServerSources();
  assert.equal(
    serverSrc.includes('app.get("/api/admin/backups/:id/download", requireRoles([\'super_admin\'])'),
    true,
    'GET /api/admin/backups/:id/download must require super_admin exclusively'
  );
  assert.equal(
    serverSrc.includes('app.get("/api/admin/backups/:id/download", requireRoles([\'super_admin\', \'sales\''),
    false,
    'sales/content_manager must no longer be permitted to download backups'
  );
});

runTest('Supplier Privacy Isolation: Strips supplierCode, supplierUrl, customSuppliers, and cost fields from public product & variants', () => {
  const dirtyProduct: Product = {
    id: 'TEST-SUP-PRIV-1',
    sku: 'TEST-SUP-PRIV-1',
    catId: 45,
    subCatName: 'مستلزمات وهدايا رمضان',
    nameAr: 'فانوس رمضان',
    nameTr: 'Ramazan Feneri',
    descAr: 'فانوس رمضان إعلاني مخصص للطباعة',
    image: 'https://example.com/ramadan.jpg',
    pricingMode: 'unit',
    price: 450,
    supplier: 'مورد إسطنبول السري',
    supplierCode: 'SUP-9988',
    supplierUrl: 'https://b2b.example.com/item/9988',
    costPriceTRY: 210,
    customSuppliers: [
      { id: 'cs-1', name: 'مورد احتياطي', code: 'ALT-22', url: 'https://alt-supplier.example.com', costTRY: 225 },
    ],
    variants: [
      {
        id: 'TEST-SUP-PRIV-1-V1',
        sku: 'TEST-SUP-PRIV-1-V1',
        nameAr: 'ذهبي',
        nameTr: 'Altin',
        price: 450,
        pricingMode: 'unit',
        supplier: 'مورد المتغير السري',
        supplierCode: 'VAR-CODE-7',
        supplierUrl: 'https://b2b.example.com/var/7',
        costPriceTRY: 205,
      },
    ],
  };

  const { publicProduct, privateFinancials } = splitProductPublicAndPrivate(dirtyProduct);
  assert.equal('supplier' in publicProduct, false, 'supplier must be stripped from public product');
  assert.equal('supplierCode' in publicProduct, false, 'supplierCode must be stripped from public product');
  assert.equal('supplierUrl' in publicProduct, false, 'supplierUrl must be stripped from public product');
  assert.equal('customSuppliers' in publicProduct, false, 'customSuppliers must be stripped from public product');
  assert.equal('costPriceTRY' in publicProduct, false, 'costPriceTRY must be stripped from public product');

  const pubVariant = publicProduct.variants?.[0] as Record<string, any>;
  assert.equal('supplier' in pubVariant, false, 'variant supplier must be stripped from public variant');
  assert.equal('supplierCode' in pubVariant, false, 'variant supplierCode must be stripped from public variant');
  assert.equal('supplierUrl' in pubVariant, false, 'variant supplierUrl must be stripped from public variant');
  assert.equal('costPriceTRY' in pubVariant, false, 'variant costPriceTRY must be stripped from public variant');

  assert.equal(privateFinancials?.supplierCode, 'SUP-9988');
  assert.equal(privateFinancials?.supplierUrl, 'https://b2b.example.com/item/9988');
  assert.equal(privateFinancials?.variantFinancials?.['TEST-SUP-PRIV-1-V1']?.supplierCode, 'VAR-CODE-7');

  // External URL validator blocks dangerous schemes
  assert.equal(sanitizeExternalSupplierUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeExternalSupplierUrl('data:text/html,<script>'), '');
  assert.equal(sanitizeExternalSupplierUrl('https://b2b.example.com/p/12?q=1'), 'https://b2b.example.com/p/12?q=1');

  // hasProductAssignedSupplier accurately flags no-supplier vs assigned products
  assert.equal(hasProductAssignedSupplier({ ...dirtyProduct, supplier: '', supplierCode: '', supplierUrl: '', costPriceTRY: 0, customSuppliers: [], variants: [] }), false);
  assert.equal(hasProductAssignedSupplier({ id: 'ONLY-URL', sku: 'ONLY-URL', catId: 1, nameAr: 'اختبار', nameTr: 'Test', descAr: 'اختبار', image: '', pricingMode: 'unit', price: 100, supplierUrl: 'https://shop.example.com/item' }), true);

  // Server catalog sanitizer must also strip supplierCode / supplierUrl / customSuppliers
  const serverSrc = readAllServerSources();
  assert.equal(serverSrc.includes("'supplierCode'"), true, 'server.ts must include supplierCode in SENSITIVE_CATALOG_KEYS');
  assert.equal(serverSrc.includes("'supplierUrl'"), true, 'server.ts must include supplierUrl in SENSITIVE_CATALOG_KEYS');
  assert.equal(serverSrc.includes("'customSuppliers'"), true, 'server.ts must include customSuppliers in SENSITIVE_CATALOG_KEYS');
});

// ---------------------------------------------------------------------------
// 10. Phase 2 Security Hardening Suite (Concurrency, Order RBAC, Flooding, Complaints & Telegram)
// ---------------------------------------------------------------------------
async function runPhase2SecurityHardeningTests() {
  await runAsyncTest(
    'Phase 2.1 (Spin Wheel Concurrency Race): 10 parallel requests for same user & order issue strictly 1 coupon',
    async () => {
      // Simulate Firestore optimistic transaction concurrency with mutex serialization + async delay
      const collections = new Map<string, Map<string, Record<string, any>>>([
        ['spin_wheel_locks', new Map()],
        ['coupons', new Map()],
        ['spin_wheel_history', new Map()],
        [
          'orders',
          new Map([
            [
              'ORD-RACE-100',
              {
                id: 'ORD-RACE-100',
                userId: 'usr_race_1',
                paymentStatus: 'paid',
                spinWheelUsed: false,
              },
            ],
          ]),
        ],
      ]);

      let txLock = Promise.resolve();
      const mockAdapter = {
        runTransaction: <T>(
          fn: (tx: {
            get: (col: string, id: string) => Promise<{ exists: boolean; data: () => any }>;
            set: (col: string, id: string, data: Record<string, any>, options?: { merge?: boolean }) => void;
          }) => Promise<T>
        ): Promise<T> => {
          const run = txLock.then(async () => {
            const pendingWrites: Array<() => void> = [];
            const res = await fn({
              get: async (col, id) => {
                await Promise.resolve();
                const store = collections.get(col);
                const doc = store?.get(id);
                return { exists: Boolean(doc), data: () => (doc ? { ...doc } : undefined) };
              },
              set: (col, id, data, options) => {
                pendingWrites.push(() => {
                  if (!collections.has(col)) collections.set(col, new Map());
                  const store = collections.get(col)!;
                  if (options?.merge) {
                    const prev = store.get(id) || {};
                    store.set(id, { ...prev, ...data });
                  } else {
                    store.set(id, { ...data });
                  }
                });
              },
            });
            for (const w of pendingWrites) w();
            return res;
          });
          txLock = run.then(
            () => undefined,
            () => undefined
          );
          return run;
        },
      };

      const prizes = [{ id: 'p1', discountAmount: 50, probability: 100, minOrderValue: 300 }];
      let seq = 0;

      // Fire 10 parallel afterPurchase requests for the SAME user & SAME order
      const afterPurchaseResults = await Promise.all(
        Array.from({ length: 10 }, () =>
          executeSpinWheelWithLock(mockAdapter, {
            userId: 'usr_race_1',
            triggerType: 'afterPurchase',
            cleanOrderId: 'ORD-RACE-100',
            prizes,
            generateCouponSuffix: () => `CODE${++seq}`,
            generateHistoryId: () => `hist_${seq}`,
          })
        )
      );

      const purchaseSuccesses = afterPurchaseResults.filter((r) => r.ok && r.status === 200);
      const purchaseRejects = afterPurchaseResults.filter((r) => !r.ok && r.status === 400);
      assert.equal(purchaseSuccesses.length, 1, 'Exactly 1 parallel afterPurchase request may succeed');
      assert.equal(purchaseRejects.length, 9, 'Remaining 9 parallel afterPurchase requests must fail with 400');
      assert.equal(collections.get('coupons')!.size, 1, 'Strictly 1 SPIN- coupon may be written');
      assert.equal(collections.get('spin_wheel_history')!.size, 1, 'Strictly 1 spin history record may be written');
      assert.equal(
        collections.get('spin_wheel_locks')!.has(buildSpinWheelLockId('afterPurchase', 'usr_race_1', 'ORD-RACE-100')),
        true,
        'Deterministic order_ lock doc must exist'
      );
      assert.equal(collections.get('orders')!.get('ORD-RACE-100')?.spinWheelUsed, true);

      // Fire 10 parallel afterLogin requests on same UTC day with spinsAllowedPerPeriod = 1
      const fixedNow = new Date('2026-12-15T12:00:00Z');
      const afterLoginSingleResults = await Promise.all(
        Array.from({ length: 10 }, () =>
          executeSpinWheelWithLock(mockAdapter, {
            userId: 'usr_race_1',
            triggerType: 'afterLogin',
            spinsAllowedPerPeriod: 1,
            prizes,
            now: fixedNow,
            generateCouponSuffix: () => `LOGIN${++seq}`,
            generateHistoryId: () => `hist_login_${seq}`,
          })
        )
      );
      const loginSingleSuccesses = afterLoginSingleResults.filter((r) => r.ok && r.status === 200);
      const loginSingleRejects = afterLoginSingleResults.filter((r) => !r.ok && r.status === 429);
      assert.equal(loginSingleSuccesses.length, 1, 'Exactly 1 parallel afterLogin request may succeed when spinsAllowedPerPeriod=1');
      assert.equal(loginSingleRejects.length, 9, 'Remaining 9 parallel afterLogin requests must return 429 when spinsAllowedPerPeriod=1');
      assert.equal(
        collections.get('spin_wheel_locks')!.has('usr_race_1_2026-12-15_1'),
        true,
        'Deterministic {userId}_{YYYY-MM-DD}_1 UTC lock doc must exist'
      );
      assert.equal(
        collections.get('spin_wheel_locks')!.has('usr_race_1_2026-12-15_2'),
        false,
        'Lock _2 must not be created when spinsAllowedPerPeriod=1'
      );

      // Fire 10 parallel afterLogin requests on same UTC day with spinsAllowedPerPeriod = 3
      const afterLoginMultiResults = await Promise.all(
        Array.from({ length: 10 }, () =>
          executeSpinWheelWithLock(mockAdapter, {
            userId: 'usr_race_multi',
            triggerType: 'afterLogin',
            spinsAllowedPerPeriod: 3,
            prizes,
            now: fixedNow,
            generateCouponSuffix: () => `MULTI${++seq}`,
            generateHistoryId: () => `hist_multi_${seq}`,
          })
        )
      );
      const loginMultiSuccesses = afterLoginMultiResults.filter((r) => r.ok && r.status === 200);
      const loginMultiRejects = afterLoginMultiResults.filter((r) => !r.ok && r.status === 429);
      assert.equal(loginMultiSuccesses.length, 3, 'Exactly 3 parallel afterLogin requests may succeed when spinsAllowedPerPeriod=3');
      assert.equal(loginMultiRejects.length, 7, 'Remaining 7 parallel afterLogin requests must return 429 when spinsAllowedPerPeriod=3');
      assert.equal(
        collections.get('spin_wheel_locks')!.has('usr_race_multi_2026-12-15_1') &&
          collections.get('spin_wheel_locks')!.has('usr_race_multi_2026-12-15_2') &&
          collections.get('spin_wheel_locks')!.has('usr_race_multi_2026-12-15_3') &&
          !collections.get('spin_wheel_locks')!.has('usr_race_multi_2026-12-15_4'),
        true,
        'Deterministic {userId}_{YYYY-MM-DD}_1..3 UTC lock docs must exist (and _4 must not exist)'
      );
      assert.equal(
        loginMultiRejects.every((r) => r.body?.reason === 'لقد استنفدت عدد مرات اللف المسموحة لهذه الفترة.'),
        true,
        '429 error message must remain unchanged'
      );

      const serverSrc = readAllServerSources();
      assert.equal(
        serverSrc.includes('adminDb.runTransaction') &&
          serverSrc.includes('executeSpinWheelWithLock(') &&
          serverSrc.includes('spinsAllowedPerPeriod: config.spinsAllowedPerPeriod'),
        true,
        'POST /api/spin-wheel must execute inside adminDb.runTransaction via executeSpinWheelWithLock with spinsAllowedPerPeriod'
      );
    }
  );

  runTest('Phase 2.2 (Order Track & Status RBAC + Anti-Enumeration): Rejects viewer/marketing/content_manager with unified 404 and allows sales', () => {
    assert.deepEqual(
      [...ORDER_READ_ROLES],
      ['super_admin', 'sales', 'designer', 'production', 'finance', 'accountant', 'support', 'warehouse', 'cashier']
    );
    assert.equal(isOrderReadRole('marketing'), false);
    assert.equal(isOrderReadRole('viewer'), false);
    assert.equal(isOrderReadRole('content_manager'), false);
    assert.equal(isOrderReadRole('sales'), true);

    const sampleOrder = { id: 'ORD-771', userId: 'uid_customer', trackingToken: 'tok_secret_1', totalAmount: 500 };
    const verifyStub = (stored: unknown, provided: unknown) => Boolean(stored && provided && stored === provided);

    // marketing & viewer must be rejected with identical 404 { error: 'Order not found' } as non-existent order
    const marketingRes = authorizeOrderTrackRead({
      orderExists: true,
      orderData: sampleOrder,
      authenticatedUid: 'uid_mkt',
      staffRole: 'marketing',
      verifyTokenFn: verifyStub,
    });
    const viewerRes = authorizeOrderTrackRead({
      orderExists: true,
      orderData: sampleOrder,
      authenticatedUid: 'uid_view',
      staffRole: 'viewer',
      verifyTokenFn: verifyStub,
    });
    const missingRes = authorizeOrderTrackRead({
      orderExists: false,
      orderData: null,
      authenticatedUid: 'uid_view',
      staffRole: 'viewer',
      verifyTokenFn: verifyStub,
    });
    assert.deepEqual(marketingRes, { allowed: false, status: 404, body: { error: 'Order not found' } });
    assert.deepEqual(viewerRes, missingRes, 'Unauthorized and non-existent responses must be indistinguishable (404)');

    // sales must be allowed
    const salesRes = authorizeOrderTrackRead({
      orderExists: true,
      orderData: sampleOrder,
      authenticatedUid: 'uid_sales',
      staffRole: 'sales',
      verifyTokenFn: verifyStub,
    });
    assert.deepEqual(salesRes, { allowed: true, status: 200 });

    const serverSrc = readAllServerSources();
    assert.equal(
      serverSrc.includes('isStaffCaller = Boolean(role && VALID_ROLES.has(role))') ||
        serverSrc.includes('isStaffMember = Boolean(userRole && VALID_ROLES.has(userRole))'),
      false,
      'server.ts must not use overly broad VALID_ROLES.has(...) for order/payment access'
    );
    assert.equal(
      (serverSrc.match(/isOrderReadRole\(/g) || []).length >= 4,
      true,
      'server.ts must enforce isOrderReadRole across payment start, payment status, confirmation, and status updates (plus authorizeOrderTrackRead)'
    );
    assert.equal(
      serverSrc.includes('authorizeOrderTrackRead({'),
      true,
      'GET /api/orders/track/:orderId must enforce authorizeOrderTrackRead'
    );
  });

  runTest('Phase 2.3 (Anti-Flooding): manager_questions and review_reports block client create and route via rate-limited server endpoints', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    const serverSrc = readAllServerSources();
    const fbServiceSrc = fs.readFileSync(path.resolve(process.cwd(), 'firebaseService.ts'), 'utf8');
    const modalSrc = fs.readFileSync(path.resolve(process.cwd(), 'components/ProductDetailModal.tsx'), 'utf8');
    const pageSrc = fs.readFileSync(path.resolve(process.cwd(), 'components/ProductPage.tsx'), 'utf8');

    assert.match(
      rules,
      /match\s+\/manager_questions\/\{questionId\}\s*\{[\s\S]*?allow\s+create:\s*if\s+false;/,
      'manager_questions must enforce allow create: if false;'
    );
    assert.match(
      rules,
      /match\s+\/review_reports\/\{reportId\}\s*\{[\s\S]*?allow\s+create:\s*if\s+false;/,
      'review_reports must enforce allow create: if false;'
    );
    assert.equal(
      serverSrc.includes('app.post("/api/manager-questions", managerQuestionRateLimiter'),
      true,
      'server.ts must expose rate-limited POST /api/manager-questions'
    );
    assert.equal(
      fbServiceSrc.includes("setDoc(doc(db, 'review_reports'"),
      false,
      'firebaseService.ts must not fall back to direct client Firestore writes on review_reports'
    );
    assert.equal(
      modalSrc.includes("collection(db, 'manager_questions')") || pageSrc.includes("collection(db, 'manager_questions')"),
      false,
      'Frontend components must not write directly to manager_questions in Firestore'
    );
  });

  runTest('Phase 2.4 (Complaints hasOnly & Telegram Order Lookup Verification): Restricts complaint fields and blocks unverified phone-only Telegram lookups', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    assert.match(
      rules,
      /match\s+\/complaints\/\{complaintId\}[\s\S]*?request\.resource\.data\.keys\(\)\.hasOnly\(\['id',\s*'userId',\s*'orderId',\s*'orderNumber',\s*'customerEmail',\s*'customerName',\s*'subject',\s*'message',\s*'status',\s*'createdAt'\]\)/,
      'complaints allow create must strictly enforce hasOnly on client fields and exclude admin fields'
    );

    // Phone-only Telegram lookup without prior binding or last-4 verification must be denied
    const phoneOnlyDeny = verifyTelegramOrderLookupAccess({
      orderId: 'ORD-2026-8214',
      orderPhone: '+905360618314',
      boundChatId: null,
      callerChatId: '999888777',
      isStaff: false,
      providedPhone: '05360618314',
    });
    assert.equal(phoneOnlyDeny.authorized, false);
    assert.equal(phoneOnlyDeny.shouldBindChat, false);

    // Phone + wrong last 4 must be denied
    const wrongLast4Deny = verifyTelegramOrderLookupAccess({
      orderId: 'ORD-2026-8214',
      orderPhone: '+905360618314',
      boundChatId: null,
      callerChatId: '999888777',
      isStaff: false,
      providedPhone: '05360618314',
      providedOrderLast4: '0000',
    });
    assert.equal(wrongLast4Deny.authorized, false);

    // Phone + matching last 4 of Order ID is authorized and binds chatId
    const validDualFactor = verifyTelegramOrderLookupAccess({
      orderId: 'ORD-2026-8214',
      orderPhone: '+905360618314',
      boundChatId: null,
      callerChatId: '999888777',
      isStaff: false,
      providedPhone: '05360618314',
      providedOrderLast4: '8214',
    });
    assert.equal(validDualFactor.authorized, true);
    assert.equal(validDualFactor.shouldBindChat, true);
    assert.equal(validDualFactor.reason, 'phone_and_last4');

    // Already bound Telegram user is allowed
    const alreadyBound = verifyTelegramOrderLookupAccess({
      orderId: 'ORD-2026-8214',
      orderPhone: '+905360618314',
      boundChatId: '999888777',
      callerChatId: '999888777',
      isStaff: false,
      providedPhone: '05360618314',
    });
    assert.equal(alreadyBound.authorized, true);

    // Telegram customer order card must omit personal customer PII (customerName, phone, email, address)
    const cardHtml = formatOrderCardForTelegramCustomer({
      id: 'ORD-2026-8214',
      customerName: 'Secret Customer Name',
      customerPhone: '+905360618314',
      customerEmail: 'secret@example.com',
      detailedAddress: 'Secret Street 12',
      status: 'production',
      totalAmount: 1200,
    });
    assert.equal(cardHtml.includes('Secret Customer Name'), false, 'Telegram card must omit customerName');
    assert.equal(cardHtml.includes('5360618314'), false, 'Telegram card must omit customerPhone');
    assert.equal(cardHtml.includes('secret@example.com'), false, 'Telegram card must omit customerEmail');
    assert.equal(cardHtml.includes('Secret Street 12'), false, 'Telegram card must omit detailedAddress');
    assert.equal(cardHtml.includes('#ORD-2026-8214') && cardHtml.includes('1200.00 TL'), true);
  });

  // ---------------------------------------------------------------------------
  // 11. Phase 3 Security Hardening Suite (Admin Alerts, Ops/Health & 7-Route Fixes)
  // ---------------------------------------------------------------------------
  runTest('Phase 3.1 (Super Admin Security Alerts): Fingerprint hashing, 30-day expiry, zero-secret messages, and server/rules wiring', () => {
    const hash1 = computeAdminFingerprintHash('203.0.113.10, 10.0.0.1', 'Mozilla/5.0 Chrome/120');
    const hash2 = computeAdminFingerprintHash('203.0.113.10', 'Mozilla/5.0 Chrome/120');
    const hash3 = computeAdminFingerprintHash('198.51.100.22', 'Mozilla/5.0 Chrome/120');
    assert.equal(normalizeClientIp('203.0.113.10, 10.0.0.1'), '203.0.113.10');
    assert.equal(hash1, hash2, 'Forwarded proxy list must normalize to client IP');
    assert.notEqual(hash1, hash3, 'Different IPs must produce distinct fingerprint hashes');
    assert.equal(/^[a-f0-9]{64}$/.test(hash1), true, 'Fingerprint hash must be SHA-256 hex');

    const docId = buildAdminFingerprintDocId('uid_super_1', hash1);
    assert.equal(docId.startsWith('uid_super_1_'), true);
    assert.equal(isValidFirestoreDocId(docId), true);

    const nowMs = Date.UTC(2026, 11, 15, 12, 0, 0);
    assert.equal(isAdminFingerprintExpired(nowMs - 29 * 24 * 60 * 60 * 1000, nowMs), false);
    assert.equal(isAdminFingerprintExpired(nowMs - 31 * 24 * 60 * 60 * 1000, nowMs), true);
    assert.equal(ADMIN_FINGERPRINT_TTL_MS, 30 * 24 * 60 * 60 * 1000);

    const fpAlert = formatSuperAdminNewFingerprintTelegramMessage({
      email: 'ceo@alaa-reklam.com',
      uid: 'uid_super_1',
      ip: '198.51.100.22',
      userAgent: 'Mozilla/5.0 TestBrowser',
      route: '/api/admin/secrets',
      timestamp: '2026-12-15T12:00:00.000Z',
    });
    assert.equal(fpAlert.includes('ceo@alaa-reklam.com'), true);
    assert.equal(fpAlert.includes('198.51.100.22'), true);
    assert.equal(/Bearer\s|eyJhbGci|sk_live_|AIza/.test(fpAlert), false, 'Alert must never include tokens or secrets');

    const vaultAlert = formatAdminPrivilegedActionTelegramMessage({
      actionType: 'save-api-vault',
      actorEmail: 'ceo@alaa-reklam.com',
      actorUid: 'uid_super_1',
      summary: 'Updated 2 vault section(s): paymentGateways, integrations',
      ip: '198.51.100.22',
      timestamp: '2026-12-15T12:00:00.000Z',
    });
    assert.equal(vaultAlert.includes('save-api-vault'), true);
    assert.equal(vaultAlert.includes('Updated 2 vault section(s)'), true);
    assert.equal(/sk_live_|whsec_|merchantSalt/.test(vaultAlert), false);

    const serverSrc = readAllServerSources();
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

    assert.equal(serverSrc.includes('trackAndAlertSuperAdminFingerprint('), true);
    assert.equal(serverSrc.includes('pruneExpiredAdminFingerprints('), true);
    assert.equal(serverSrc.includes("actionType: 'set-user-role'"), true);
    assert.equal(serverSrc.includes("actionType: 'save-api-vault'"), true);
    assert.equal(serverSrc.includes("actionType: 'secrets'"), true);
    assert.match(
      rules,
      /match\s+\/admin_login_fingerprints\/\{fingerprintId\}\s*\{[\s\S]*?allow\s+read,\s*write:\s*if\s+false;/,
      'admin_login_fingerprints must deny all client read/write access'
    );
  });

  runTest('Phase 3.2 (Health Endpoint, Deploy Gate & Ops Checklist): Verifies 503 health contract, CI gate name, and sanitized ops docs', () => {
    const serverSrc = readAllServerSources();
    const deployYml = fs.readFileSync(path.resolve(process.cwd(), '.github/workflows/deploy.yml'), 'utf8');
    const opsDoc = fs.readFileSync(path.resolve(process.cwd(), 'docs/ops-checklist.md'), 'utf8');

    assert.equal(
      serverSrc.includes('res.status(isHealthy ? 200 : 503).json('),
      true,
      'GET /api/health must return 200 when Firestore is healthy and 503 when unavailable'
    );
    assert.equal(
      deployYml.includes('name: Pre-Deploy Verification') && deployYml.includes('run: npm run ci'),
      true,
      'deploy.yml verification job must be named "Pre-Deploy Verification" and run npm run ci'
    );
    assert.equal(
      opsDoc.includes('/api/health') &&
        opsDoc.includes('UptimeRobot') &&
        opsDoc.includes('Pre-Deploy Verification') &&
        opsDoc.includes('GCP_PROJECT_ID') &&
        opsDoc.includes('GCP_SA_KEY') &&
        opsDoc.includes('PRODUCTION_SITE_URL'),
      true,
      'docs/ops-checklist.md must document UptimeRobot, Branch Protection, and required secret names'
    );
    assert.equal(
      /BEGIN PRIVATE KEY|sk_live_|AIzaSy/.test(opsDoc),
      false,
      'docs/ops-checklist.md must contain zero actual secret values'
    );
  });

  runTest('Phase 3.3 (7-Route Audit Hardening): Validates coupon anti-enumeration, webhook/payment state guards, URL/docId/email validators, and Telegram verify lockout', () => {
    // Firestore docId & email validation
    assert.equal(isValidFirestoreDocId('ORD-2026-100'), true);
    assert.equal(isValidFirestoreDocId('../secret'), false);
    assert.equal(isValidFirestoreDocId('a/b'), false);
    assert.equal(isValidFirestoreDocId(''), false);
    assert.equal(isValidEmailAddress('customer@alaa-reklam.com'), true);
    assert.equal(isValidEmailAddress('bad@'), false);
    assert.equal(isValidEmailAddress('a@b\nbcc:evil@x.com'), false);

    // Order design URL sanitization
    assert.equal(sanitizeOrderDesignUrl('https://res.cloudinary.com/demo/image/upload/v1/card.png'), 'https://res.cloudinary.com/demo/image/upload/v1/card.png');
    assert.equal(sanitizeOrderDesignUrl('/assets/templates/card.png'), '/assets/templates/card.png');
    assert.equal(sanitizeOrderDesignUrl('javascript:alert(1)'), undefined);
    assert.equal(sanitizeOrderDesignUrl('http://insecure.example/a.png'), undefined);
    assert.equal(sanitizeOrderDesignUrl('/assets/../etc/passwd'), undefined);

    // Payment start & webhook state transition guards
    assert.equal(canStartPaymentForOrder({ paymentStatus: 'pending', status: 'pending' }).allowed, true);
    assert.equal(canStartPaymentForOrder({ paymentStatus: 'paid', status: 'processing' }).allowed, false);
    assert.equal(canStartPaymentForOrder({ paymentStatus: 'refunded', status: 'cancelled' }).allowed, false);
    assert.equal(canStartPaymentForOrder({ paymentStatus: 'pending', status: 'cancelled' }).allowed, false);

    assert.equal(canWebhookTransitionOrderPayment('pending', 'paid'), true);
    assert.equal(canWebhookTransitionOrderPayment('failed', 'paid'), true);
    assert.equal(canWebhookTransitionOrderPayment('paid', 'failed'), false);
    assert.equal(canWebhookTransitionOrderPayment('refunded', 'paid'), false);

    // Telegram order lookup per-chat brute-force lockout (5 failed attempts -> locked)
    const testChat = 'tg_lock_test_chat_999';
    resetTelegramVerifyFailures(testChat);
    const t0 = 1_700_000_000_000;
    assert.equal(checkTelegramVerifyRateLimit(testChat, t0).allowed, true);
    for (let i = 0; i < 4; i++) {
      assert.equal(recordTelegramVerifyFailure(testChat, t0 + i * 1000), false);
      assert.equal(checkTelegramVerifyRateLimit(testChat, t0 + i * 1000).allowed, true);
    }
    assert.equal(recordTelegramVerifyFailure(testChat, t0 + 5000), true, '5th failure triggers temporary lockout');
    const lockedState = checkTelegramVerifyRateLimit(testChat, t0 + 6000);
    assert.equal(lockedState.allowed, false);
    assert.equal(lockedState.retryAfterSec > 0, true);
    resetTelegramVerifyFailures(testChat);
    assert.equal(checkTelegramVerifyRateLimit(testChat, t0 + 7000).allowed, true);

    // Server route enforcement checks
    const serverSrc = readAllServerSources();
    assert.equal(serverSrc.includes('COUPON_UNIFORM_INVALID_RESPONSE'), true);
    assert.equal(COUPON_UNIFORM_INVALID_RESPONSE.valid, false);
    assert.equal(serverSrc.includes('canStartPaymentForOrder(orderData)'), true);
    assert.equal(serverSrc.includes('canWebhookTransitionOrderPayment(orderData.paymentStatus, incomingPayStatus)'), true);
    assert.equal(serverSrc.includes('ALLOWED_STOREFRONT_METHODS'), true);
    assert.equal(serverSrc.includes('sanitizeOrderDesignUrl('), true);
  });

  // ---------------------------------------------------------------------------
  // 12. Phase 4 Storefront Remediation (Unified Attachments, Legal Consent & Checkout Validation)
  // ---------------------------------------------------------------------------
  runTest('Phase 4.1 (Unified Attachment Validation & Fail-Closed Uploads): Enforces 8MB AI/CDR/PDF/SVG/JPG/PNG/WebP across UI and server', () => {
    assert.equal(MAX_ATTACHMENT_BYTES, 8 * 1024 * 1024);
    assert.equal(MAX_ATTACHMENT_MB, 8);
    assert.equal(ALLOWED_ATTACHMENT_ACCEPT.includes('.pdf'), true);
    assert.equal(ALLOWED_ATTACHMENT_ACCEPT.includes('.ai'), true);
    assert.equal(ALLOWED_ATTACHMENT_ACCEPT.includes('.cdr'), true);
    assert.equal(ALLOWED_ATTACHMENT_ACCEPT.includes('.svg'), true);
    assert.equal(ALLOWED_ATTACHMENT_IMAGE_ACCEPT.includes('.pdf'), false);

    // Client file validator checks
    assert.equal(
      validateClientAttachmentFile({ name: 'design.jpg', size: 1024, type: 'image/jpeg' }).valid,
      true
    );
    assert.equal(
      validateClientAttachmentFile({ name: 'proof.pdf', size: 2 * 1024 * 1024, type: 'application/pdf' }).valid,
      true
    );
    assert.equal(
      validateClientAttachmentFile({ name: 'proof.pdf', size: 2048, type: 'application/pdf' }, { imagesOnly: true }).valid,
      false,
      'imagesOnly mode must reject PDFs (e.g. review photo upload)'
    );
    assert.equal(
      validateClientAttachmentFile({ name: 'vector.svg', size: 1024, type: 'image/svg+xml' }).valid,
      true,
      'Print artwork .svg must be accepted'
    );
    assert.equal(
      validateClientAttachmentFile({ name: 'vector.svg', size: 1024, type: 'image/svg+xml' }, { imagesOnly: true }).valid,
      false,
      'imagesOnly mode must reject SVG'
    );
    assert.equal(
      validateClientAttachmentFile({ name: 'source.ai', size: 1024, type: 'application/postscript' }).valid,
      true,
      'Print artwork .ai must be accepted'
    );
    assert.equal(
      validateClientAttachmentFile({ name: 'corel.cdr', size: 1024, type: 'application/cdr' }).valid,
      true,
      'Print artwork .cdr must be accepted'
    );
    assert.equal(
      validateClientAttachmentFile({ name: 'malware.exe', size: 1024, type: 'application/x-msdownload' }).valid,
      false,
      'Disallowed .exe must be rejected'
    );
    assert.equal(
      validateClientAttachmentFile({ name: 'empty.png', size: 0, type: 'image/png' }).valid,
      false,
      'Empty files must be rejected'
    );
    assert.equal(
      validateClientAttachmentFile({ name: 'huge.png', size: MAX_ATTACHMENT_BYTES + 1, type: 'image/png' }).valid,
      false,
      'Files > 8MB must be rejected'
    );

    // Server default base64 upload cap matches MAX_ATTACHMENT_BYTES (8MB)
    const over8Mb = Buffer.alloc(MAX_ATTACHMENT_BYTES + 1024, 0x00);
    over8Mb[0] = 0xff;
    over8Mb[1] = 0xd8;
    over8Mb[2] = 0xff;
    assert.equal(
      validateBase64DataUriUpload(`data:image/jpeg;base64,${over8Mb.toString('base64')}`).valid,
      false,
      'Default server Base64 validator limit must reject > 8MB payload'
    );

    // Static regression checks across server + storefront components
    const serverSrc = readAllServerSources();
    const contactSrc = fs.readFileSync(path.resolve(process.cwd(), 'components/Contact.tsx'), 'utf8');
    const checkoutSrc = fs.readFileSync(path.resolve(process.cwd(), 'components/Checkout.tsx'), 'utf8');
    const productPageSrc = fs.readFileSync(path.resolve(process.cwd(), 'components/ProductPage.tsx'), 'utf8');
    const modalSrc = fs.readFileSync(path.resolve(process.cwd(), 'components/ProductDetailModal.tsx'), 'utf8');

    assert.equal(
      /validateBase64DataUriUpload\(\s*image,\s*MAX_ATTACHMENT_BYTES/.test(serverSrc) &&
        /validateBase64DataUriUpload\(\s*rawAtt\.dataUrl,\s*MAX_ATTACHMENT_BYTES/.test(serverSrc),
      true,
      'Both /api/cloudinary/upload and /api/contact-submit must use unified MAX_ATTACHMENT_BYTES'
    );
    assert.equal(
      serverSrc.includes("return res.status(502).json({") &&
        serverSrc.includes("فشل رفع أحد المرفقات إلى التخزين السحابي"),
      true,
      '/api/contact-submit must fail closed if Cloudinary attachment upload fails'
    );
    assert.equal(
      contactSrc.includes('MAX_ATTACHMENT_BYTES') && contactSrc.includes('ALLOWED_ATTACHMENT_ACCEPT'),
      true,
      'Contact.tsx must share MAX_ATTACHMENT_BYTES and ALLOWED_ATTACHMENT_ACCEPT'
    );
    assert.equal(
      checkoutSrc.includes('handleFileDropSimulated'),
      false,
      'Checkout.tsx must not use simulated local URL.createObjectURL upload'
    );
    assert.equal(
      checkoutSrc.includes("folder: 'order_files'"),
      true,
      'Checkout.tsx must upload payment receipt via uploadToCloudinary into order_files'
    );
    assert.equal(
      modalSrc.includes("folder: 'uploads'"),
      false,
      'ProductDetailModal.tsx must not use disallowed folder: uploads'
    );
    assert.equal(
      productPageSrc.includes('ALLOWED_ATTACHMENT_ACCEPT') &&
        !productPageSrc.includes('Fallback for guests or failed server upload'),
      true,
      'ProductPage.tsx must use ALLOWED_ATTACHMENT_ACCEPT and must not silently fall back to Base64 on failure'
    );
  });

  runTest('Phase 4.2 (Legal Consent & Checkout Phone/Address Validation): Requires explicit user consent and real phone/address on storefront orders', () => {
    // Phone validator
    assert.equal(validateCheckoutPhone('').valid, false);
    assert.equal(validateCheckoutPhone('12345').valid, false);
    assert.equal(validateCheckoutPhone('0000000000').valid, false);
    assert.equal(validateCheckoutPhone('abcde12345').valid, false);
    assert.equal(validateCheckoutPhone('+9053606183141234567').valid, false);
    assert.equal(validateCheckoutPhone('+90 536 061 83 14').valid, true);
    assert.equal(validateCheckoutPhone('05360618314').valid, true);

    // Address validator
    assert.equal(validateCheckoutAddress({ detailedAddress: '' }).valid, false);
    assert.equal(validateCheckoutAddress({ detailedAddress: '123' }).valid, false);
    assert.equal(
      validateCheckoutAddress({ city: 'Mersin', district: 'Mezitli', detailedAddress: 'GMK Blv No:42' }).valid,
      true
    );

    const checkoutSrc = fs.readFileSync(path.resolve(process.cwd(), 'components/Checkout.tsx'), 'utf8');
    const contactSrc = fs.readFileSync(path.resolve(process.cwd(), 'components/Contact.tsx'), 'utf8');
    const serverSrc = readAllServerSources();

    // No pre-checked legal consent booleans in Checkout
    assert.equal(checkoutSrc.includes('useState(true); // Pre-checked'), false);
    assert.equal(
      checkoutSrc.includes('const [legalSalesAccepted, setLegalSalesAccepted] = useState(false);') &&
        checkoutSrc.includes('const [legalDesignAccepted, setLegalDesignAccepted] = useState(false);') &&
        checkoutSrc.includes('const [legalKvkkAccepted, setLegalKvkkAccepted] = useState(false);') &&
        checkoutSrc.includes('const [legalReturnAccepted, setLegalReturnAccepted] = useState(false);'),
      true,
      'All 4 Checkout legal consent checkboxes must default to false'
    );
    assert.equal(
      contactSrc.includes('const [privacyConsent, setPrivacyConsent] = useState(false);') &&
        contactSrc.includes('if (!privacyConsent)'),
      true,
      'Contact.tsx must require explicit privacyConsent before submission'
    );
    assert.equal(
      serverSrc.includes('validateCheckoutPhone(customerPhone)') &&
        serverSrc.includes('validateCheckoutAddress({') &&
        !serverSrc.includes("'العنوان الافتراضي'"),
      true,
      'POST /api/create-order must enforce validateCheckoutPhone & validateCheckoutAddress without dummy default address fallback'
    );
  });

  runTest('Phase 4.3 (Pre-Deployment Audit Hardening): Enforces zero client Telegram secrets and aligned Firestore settings exclusions', () => {
    const adminAlertsSrc = fs.readFileSync(path.resolve(process.cwd(), 'utils/adminAlerts.ts'), 'utf8');
    const alertSettingsSrc = fs.readFileSync(path.resolve(process.cwd(), 'components/AdminAlertSettings.tsx'), 'utf8');
    const rulesSrc = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    const storefrontSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/routes/storefrontRoutes.ts'), 'utf8');

    assert.equal(
      adminAlertsSrc.includes('VITE_TELEGRAM_BOT_TOKEN') ||
        adminAlertsSrc.includes('VITE_TELEGRAM_CHAT_ID') ||
        adminAlertsSrc.includes('api.telegram.org'),
      false,
      'utils/adminAlerts.ts must never reference VITE_TELEGRAM_* env vars or call api.telegram.org from browser JS'
    );
    assert.equal(
      adminAlertsSrc.includes('/api/admin/test-telegram-alert') &&
        adminAlertsSrc.includes('sanitizeStoredAlertPrefs'),
      true,
      'utils/adminAlerts.ts must route Telegram tests through /api/admin/test-telegram-alert and strip legacy cached tokens'
    );
    assert.equal(
      alertSettingsSrc.includes('type="password"') &&
        alertSettingsSrc.includes('/api/admin/api-vault-status') &&
        alertSettingsSrc.includes('/api/admin/secrets'),
      true,
      'AdminAlertSettings.tsx must use password input and persist Telegram secrets strictly via server vault endpoints'
    );
    assert.equal(
      storefrontSrc.includes("sendAdminTelegramAlert("),
      true,
      'POST /api/contact-submit must dispatch Telegram alerts strictly on the server'
    );
    assert.match(
      rulesSrc,
      /allow write:[\s\S]*?!\(docId in \['api_vault', 'admin_security', 'financial_secrets', 'commercial_private', 'alert_settings', 'supplierCosts'\]\)/,
      'firestore.rules /settings/{docId} write rule must exclude all dedicated private settings documents matching read rule'
    );
  });

  console.log(`\n📊 Security Test Summary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) {
    process.exit(1);
  }
  console.log('🛡️  All pre-deployment security hardening checks passed!');
}

void runPhase2SecurityHardeningTests();

