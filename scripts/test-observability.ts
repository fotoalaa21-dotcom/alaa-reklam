/**
 * Automated Unit Tests for Production Observability, Structured Logging & Alert Spike Detection
 * Run via: npm run test:observability
 */

import {
  ObservabilityStore,
  computePercentile,
  formatStructuredLog,
  normalizeRoutePath,
  redactSensitiveData,
  sanitizeLogMessage,
  validateWebVitalPayload,
} from '../utils/observability';
import {
  escapeTelegramHtml,
  formatCustomerOrderStatusTelegramMessage,
  formatErrorSpikeTelegramMessage,
  formatNewOrderTelegramMessage,
  formatOrderCardForTelegramCustomer,
  isValidTelegramBotToken,
  isValidTelegramChatId,
} from '../utils/telegramAlert';

let passed = 0;
let failed = 0;

function assertTest(name: string, condition: boolean, details?: string) {
  if (condition) {
    passed++;
    console.log(`✅ [PASS] ${name}`);
  } else {
    failed++;
    console.error(`❌ [FAIL] ${name}${details ? ` — ${details}` : ''}`);
  }
}

console.log('\n==============================================================');
console.log('📊 ALAA REKLAM — OBSERVABILITY & METRICS UNIT TEST SUITE');
console.log('==============================================================\n');

// 1. Secret redaction in structured logs
const redacted = redactSensitiveData({
  email: 'user@example.com',
  password: 'super-secret-password',
  authorization: 'Bearer eyJhbGciOi...',
  nested: {
    apiKey: 'sk_live_123456',
    iban: 'TR1234567890',
    safeField: 'ok',
  },
}) as any;

assertTest(
  'Redacts sensitive keys (password, authorization, apiKey, iban) recursively',
  redacted.password === '[REDACTED]' &&
    redacted.authorization === '[REDACTED]' &&
    redacted.nested.apiKey === '[REDACTED]' &&
    redacted.nested.iban === '[REDACTED]' &&
    redacted.nested.safeField === 'ok' &&
    redacted.email === 'user@example.com',
  JSON.stringify(redacted)
);

const logLine = formatStructuredLog('warn', 'TEST_EVENT', { secretToken: 'abc', route: '/api/health' });
assertTest(
  'Structured log emits valid single-line JSON without leaking secretToken',
  !logLine.includes('\n') && !logLine.includes('abc') && JSON.parse(logLine).event === 'TEST_EVENT',
  logLine
);

// 2. Route normalization
assertTest(
  'Normalizes order IDs, numeric IDs, and strips query strings from route paths',
  normalizeRoutePath('/api/orders/ORD-2026-991?token=xyz') === '/api/orders/:orderId' &&
    normalizeRoutePath('/api/products/12345?secret=1') === '/api/products/:num',
  `${normalizeRoutePath('/api/orders/ORD-2026-991?token=xyz')} | ${normalizeRoutePath('/api/products/12345?secret=1')}`
);

// 3. Web Vitals payload validation
assertTest(
  'Accepts valid LCP Web Vital payload and normalizes path',
  (() => {
    const res = validateWebVitalPayload({ name: 'LCP', value: 1842.55, path: '/ar/shop?ref=test' });
    return res.valid && res.sample.name === 'LCP' && res.sample.value === 1842.55 && res.sample.path === '/ar/shop';
  })()
);

assertTest(
  'Rejects unsupported Web Vital metric name',
  !validateWebVitalPayload({ name: 'EVIL_METRIC', value: 100, path: '/' }).valid
);

assertTest(
  'Rejects negative, NaN, or absurdly large Web Vital values',
  !validateWebVitalPayload({ name: 'LCP', value: -5, path: '/' }).valid &&
    !validateWebVitalPayload({ name: 'CLS', value: 999, path: '/' }).valid &&
    !validateWebVitalPayload({ name: 'INP', value: 'not-a-number', path: '/' }).valid
);

// 4. Percentile calculations
assertTest(
  'Computes accurate P50 and P95 latency percentiles',
  computePercentile([10, 20, 30, 40, 50, 60, 70, 80, 90, 100], 50) === 50 &&
    computePercentile([10, 20, 30, 40, 50, 60, 70, 80, 90, 100], 95) === 100
);

// 5. ObservabilityStore metrics + 5xx spike alert + cooldown
const store = new ObservabilityStore({
  maxApiSamples: 10,
  maxRecentErrors: 3,
  spikeWindowMs: 60_000,
  spikeThreshold: 3,
  spikeCooldownMs: 300_000,
});

const baseTime = 1_700_000_000_000;
store.recordApiRequest({ method: 'GET', path: '/api/health', status: 200, durationMs: 25, requestId: 'r1', nowMs: baseTime });
store.recordApiRequest({ method: 'GET', path: '/api/health', status: 200, durationMs: 35, requestId: 'r2', nowMs: baseTime + 100 });

const err1 = store.recordApiRequest({ method: 'POST', path: '/api/create-order', status: 500, durationMs: 420, requestId: 'r3', nowMs: baseTime + 1000 });
const err2 = store.recordApiRequest({ method: 'POST', path: '/api/create-order', status: 502, durationMs: 510, requestId: 'r4', nowMs: baseTime + 2000 });
const err3 = store.recordApiRequest({ method: 'POST', path: '/api/create-order', status: 500, durationMs: 600, requestId: 'r5', nowMs: baseTime + 3000 });
const err4 = store.recordApiRequest({ method: 'POST', path: '/api/create-order', status: 500, durationMs: 700, requestId: 'r6', nowMs: baseTime + 4000 });

assertTest(
  'Does not trigger 5xx spike alert below threshold',
  err1.spikeTriggered === null && err2.spikeTriggered === null
);

assertTest(
  'Triggers 5xx spike alert exactly when threshold is reached',
  err3.spikeTriggered !== null && err3.spikeTriggered.countInWindow === 3
);

assertTest(
  'Suppresses duplicate 5xx spike alert during cooldown window',
  err4.spikeTriggered === null
);

const errAfterCooldown = store.recordApiRequest({
  method: 'POST',
  path: '/api/create-order',
  status: 500,
  durationMs: 710,
  requestId: 'r7',
  nowMs: baseTime + 350_000, // beyond cooldown, outside old 60s window
});
assertTest(
  'Resets 5xx spike window after window expires (only 1 error in new window -> no alert)',
  errAfterCooldown.spikeTriggered === null
);

// 6. Snapshot bounds & Web Vitals aggregation
store.recordWebVital({ name: 'LCP', value: 1200, path: '/' });
store.recordWebVital({ name: 'LCP', value: 2100, path: '/ar/shop' });
store.recordWebVital({ name: 'LCP', value: 3800, path: '/ar/product/1' });
store.recordClientError();

const snap = store.getSnapshot({ release: 'v1.0.0-test', uptimeSec: 120 });
assertTest(
  'Recent server errors ring buffer enforces maxRecentErrors cap (<= 3)',
  snap.recentServerErrors.length === 3,
  `len=${snap.recentServerErrors.length}`
);

assertTest(
  'Snapshot computes Web Vitals P75 and goodPct accurately',
  snap.webVitals.LCP.count === 3 &&
    snap.webVitals.LCP.p75 === 3800 &&
    snap.webVitals.LCP.goodPct === 66.7 &&
    snap.api.clientErrorReports === 1 &&
    snap.release === 'v1.0.0-test',
  JSON.stringify(snap.webVitals.LCP)
);

// 7. Telegram Alert validator, HTML escaping & message formatters
assertTest(
  'Validates legitimate Telegram bot token & chat ID and rejects path-traversal / injection payloads',
  isValidTelegramBotToken('123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw') &&
    !isValidTelegramBotToken('123456:../admin/evil') &&
    isValidTelegramChatId('-1001234567890') &&
    isValidTelegramChatId('@alaa_alerts') &&
    !isValidTelegramChatId('1234;DROP TABLE')
);

const escapedTg = escapeTelegramHtml('<script>alert("x")</script> & <b>hi</b>');
assertTest(
  'Escapes HTML tags and ampersands in Telegram alert dynamic fields',
  !escapedTg.includes('<script>') && escapedTg.includes('&lt;script&gt;') && escapedTg.includes('&amp;')
);

const orderAlertMsg = formatNewOrderTelegramMessage({
  orderId: 'ORD-2026-88',
  customerName: 'Alaa <Test>',
  customerPhone: '+905551112233',
  totalAmount: 1250.5,
  itemsCount: 3,
  paymentMethod: 'تحويل بنكي',
  isGuestOrder: false,
});
assertTest(
  'Formats new order Telegram alert with escaped customer fields and total in TL',
  orderAlertMsg.includes('#ORD-2026-88') &&
    orderAlertMsg.includes('1250.50 TL') &&
    orderAlertMsg.includes('Alaa &lt;Test&gt;') &&
    !orderAlertMsg.includes('<Test>')
);

const spikeAlertMsg = formatErrorSpikeTelegramMessage({
  countInWindow: 5,
  windowMinutes: 5,
  latestRoute: '/api/create-order',
  latestStatus: 500,
  release: 'v1.0.0',
  timestamp: '2026-12-03T12:00:00.000Z',
});
assertTest(
  'Formats 5xx spike Telegram alert with route, status, and count',
  spikeAlertMsg.includes('/api/create-order') && spikeAlertMsg.includes('HTTP 500') && spikeAlertMsg.includes('5')
);

const customerStatusMsg = formatCustomerOrderStatusTelegramMessage({
  orderId: 'ORD-2026-991',
  customerName: 'أحمد <عميل>',
  status: 'delivery',
  statusLabelAr: 'تم تسليم طلبكم لشركة الشحن',
  statusLabelTr: 'Siparişiniz kargo firmasına teslim edilmiştir',
  totalAmount: 1850,
  trackingNumber: 'YK-998877',
});
assertTest(
  'Formats customer order status Telegram notification with bilingual status and tracking code',
  customerStatusMsg.includes('#ORD-2026-991') &&
    customerStatusMsg.includes('YK-998877') &&
    customerStatusMsg.includes('1850.00 TL') &&
    customerStatusMsg.includes('أحمد &lt;عميل&gt;')
);

const customerTrackCard = formatOrderCardForTelegramCustomer({
  id: 'ORD-2026-500',
  customerName: 'Mustafa',
  status: 'production',
  totalAmount: 950,
  items: [{ nameAr: 'كروت شخصية سلفان', quantity: 1000 }],
});
assertTest(
  'Formats interactive customer Telegram order tracking card with items and status',
  customerTrackCard.includes('#ORD-2026-500') &&
    customerTrackCard.includes('950.00 TL') &&
    customerTrackCard.includes('كروت شخصية سلفان')
);

// 8. Inline credential sanitization & Firebase error tracking
const rawLeakyMsg =
  'Failed auth Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.sig_val key=AIzaSyDummyGoogleApiKeyValue123456 sk_live_1234567890abcdef tg=123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw';
const cleanedMsg = sanitizeLogMessage(rawLeakyMsg, 500);
assertTest(
  'sanitizeLogMessage redacts Bearer tokens, JWTs, Google API keys, sk_live keys, Telegram bot tokens, and ?key= params',
  !cleanedMsg.includes('eyJhbGciOiJIUzI1NiJ9') &&
    !cleanedMsg.includes('AIzaSyDummyGoogleApiKeyValue123456') &&
    !cleanedMsg.includes('sk_live_1234567890abcdef') &&
    !cleanedMsg.includes('AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw') &&
    cleanedMsg.includes('Bearer [REDACTED]'),
  cleanedMsg
);

const fbStore = new ObservabilityStore({ maxRecentErrors: 10 });
fbStore.recordServerOrFirebaseError({
  source: 'firebase_admin',
  message: 'PERMISSION_DENIED using Bearer secretTokenValue999',
  route: '/firestore/orders',
  code: 'permission-denied',
  operation: 'write:orders/ORD-1',
});
fbStore.recordClientError({
  source: 'firebase_client',
  message: 'Firestore offline with ?token=secretQueryToken',
  page: '/checkout',
  code: 'unavailable',
  operation: 'getDoc:settings',
});
const fbSnap = fbStore.getSnapshot();
assertTest(
  'Tracks both firebase_admin and firebase_client errors in totalFirebaseErrors and redacts secrets in messages',
  fbSnap.api.totalFirebaseErrors === 2 &&
    fbSnap.recentServerErrors.some((e) => e.source === 'firebase_admin' && !e.message?.includes('secretTokenValue999')) &&
    fbSnap.recentServerErrors.some((e) => e.source === 'firebase_client' && !e.message?.includes('secretQueryToken')),
  JSON.stringify(fbSnap.api)
);

console.log('\n--------------------------------------------------------------');
console.log(`📊 OBSERVABILITY TEST SUMMARY: ${passed} Passed | ${failed} Failed`);
console.log('--------------------------------------------------------------\n');

if (failed > 0) {
  process.exit(1);
}
