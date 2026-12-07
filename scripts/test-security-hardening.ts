/**
 * Automated Pre-Deployment Security Verification Suite
 * Exercises all security fixes directly against production utilities, rules, and server configurations.
 *
 * Run with: npm run test:security
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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
} from '../utils/serverSecurity';
import { recalculateOrderSecurity, calculateSecureItemPrice } from '../utils/priceSecurity';
import { assertNoSecretsInPublicConfig, sanitizePublicSettings, validateTurkishIban } from '../utils/paymentSecurity';
import { sanitizeDataForAI } from '../utils/aiSecurity';
import { detectDeviceLanguage, toLatinDigits } from '../utils/localeFormat';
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
runTest('File Upload Validation: Accepts authentic JPEG, PNG, WebP, and PDF payloads', () => {
  const jpegB64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]).toString('base64');
  const pngB64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]).toString('base64');
  const webpB64 = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'latin1').toString('base64');
  const pdfB64 = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj', 'ascii').toString('base64');

  assert.equal(validateBase64DataUriUpload(`data:image/jpeg;base64,${jpegB64}`).valid, true);
  assert.equal(validateBase64DataUriUpload(`data:image/png;base64,${pngB64}`).valid, true);
  assert.equal(validateBase64DataUriUpload(`data:image/webp;base64,${webpB64}`).valid, true);
  assert.equal(validateBase64DataUriUpload(`data:application/pdf;base64,${pdfB64}`).valid, true);
});

runTest('File Upload Validation: Blocks SVG, HTML, JS, MIME-spoofed files, and oversized payloads', () => {
  const htmlPayload = Buffer.from('<html><script>alert(1)</script></html>', 'utf8').toString('base64');
  const svgPayload = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>', 'utf8').toString('base64');
  const jpegB64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]).toString('base64');

  // Disallowed MIME types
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
  assert.equal(resolveSafeEmailOrigin('https://alaa-reklam.com'), 'https://alaa-reklam.com');
  assert.equal(resolveSafeEmailOrigin('https://www.alaa-reklam.com/'), 'https://www.alaa-reklam.com');

  // Untrusted phishing origin or javascript URI must NEVER be reflected
  assert.equal(resolveSafeEmailOrigin('https://evil-phishing.example'), 'https://alaa-reklam.com');
  assert.equal(resolveSafeEmailOrigin('javascript:alert(1)'), 'https://alaa-reklam.com');
  assert.equal(resolveSafeEmailOrigin('https://alaa-reklam.com.evil.example'), 'https://alaa-reklam.com');
  assert.equal(resolveSafeEmailOrigin(undefined, 'https://alaa-reklam.com'), 'https://alaa-reklam.com');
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
  const origin = 'https://alaa-reklam.com';
  assert.equal(sanitizeSameOriginNotificationUrl('/orders/ORD-123', origin), '/orders/ORD-123');
  assert.equal(sanitizeSameOriginNotificationUrl('https://alaa-reklam.com/track?id=1', origin), '/track?id=1');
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
  const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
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
    /allow\s+delete:\s*if\s+isSuperAdmin\(\)\s*\|\|\s*\(isOwner\(userId\)\s*&&\s*!isStaff\(\)\);/,
    'Customer self-delete must allow own account while protecting staff accounts'
  );
  assert.match(
    rules,
    /match\s+\/review_reports\/\{reportId\}\s*\{[\s\S]*?isValidReviewReportCreate\(request\.resource\.data\);/,
    'review_reports must enforce strict schema validation helper on create'
  );
  assert.equal(appSrc.includes("'legal-payment': '#/legal/payment'"), true, 'Footer legal-payment route must be mapped');
});

runTest('Security Audit Hardening: Trusted attachment URL filter, contact-submit IDOR fix, global error handler, CSP/HSTS, and key rotation tracking', () => {
  const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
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

console.log(`\n📊 Security Test Summary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
console.log('🛡️  All pre-deployment security hardening checks passed!');
