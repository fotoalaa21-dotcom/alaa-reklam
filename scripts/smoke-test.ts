import { spawn, ChildProcess } from 'child_process';
import path from 'path';
import fs from 'fs';
import { cleanNumericPrice, validateProductExcelRows } from '../utils/excelProductValidation';

const TEST_PORT = 3099;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
const TEST_SHEETS_SECRET = 'alaa_smoke_test_secret_key_2026';

let passed = 0;
let failed = 0;

function assertCheck(name: string, condition: boolean, details?: string) {
  if (condition) {
    passed++;
    console.log(`✅ [PASS] ${name}`);
  } else {
    failed++;
    console.error(`❌ [FAIL] ${name}${details ? ` — ${details}` : ''}`);
  }
}

async function waitForServer(url: string, timeoutMs = 15000): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status > 0) return true;
    } catch (_) {
      // wait
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

async function runSmokeTests() {
  console.log('\n======================================================');
  console.log('🚀 ALAA REKLAM — AUTOMATED PRODUCTION SMOKE TEST SUITE');
  console.log('======================================================\n');

  // 1. Unit tests for Excel/Sheets sync parser & validator (Item 2.5)
  const parsedArabicPrice = cleanNumericPrice('١٢٥,٥ TL');
  assertCheck(
    'Excel Sync: cleanNumericPrice("١٢٥,٥ TL") parses Arabic-Indic digits & comma decimal to 125.5',
    parsedArabicPrice === 125.5,
    `Got ${parsedArabicPrice}`
  );

  const validationResult = validateProductExcelRows([
    { sku: 'PRD-100', nameAr: 'كروت فيزيت', nameTr: 'Kartvizit', price: 250, catId: 9 },
    { sku: 'PRD-100', nameAr: 'كروت مكرر', nameTr: 'Kartvizit Tekrar', price: 300, catId: 9 },
    { sku: 'PRD-200', nameAr: 'بروشور بدون سعر', nameTr: 'Broşür', price: 0, catId: 12 },
  ]);
  assertCheck(
    'Excel Sync: validateProductExcelRows flags duplicate SKU warning and rejects price <= 0',
    validationResult.validRowsToCommit.length === 2 && validationResult.duplicateSkusCount === 1 && validationResult.errorsCount === 1,
    `valid=${validationResult.validRowsToCommit.length}, dup=${validationResult.duplicateSkusCount}, errors=${validationResult.errorsCount}`
  );

  // 2. Ensure dist/server.cjs exists and dist bundle contains zero leaked literal u200E text and zero baseTraffic
  const distDir = path.resolve(process.cwd(), 'dist');
  const serverCjsPath = path.resolve(distDir, 'server.cjs');
  assertCheck('Build artifact dist/server.cjs exists', fs.existsSync(serverCjsPath), serverCjsPath);

  // Clean Launch Verification: Inspect all client JS/CSS bundles in dist
  let foundLeakedU200E = false;
  let foundBaseTraffic = false;
  const assetsDir = path.resolve(distDir, 'assets');
  if (fs.existsSync(assetsDir)) {
    const assetFiles = fs.readdirSync(assetsDir);
    for (const f of assetFiles) {
      if (f.endsWith('.js') || f.endsWith('.css')) {
        const content = fs.readFileSync(path.join(assetsDir, f), 'utf8');
        // Detect visible leaked "u200E" string (ignore escaped unicode regex /\u200E/)
        if (/(?<!\\)u200E/.test(content)) {
          foundLeakedU200E = true;
          console.error(`❌ Found leaked literal u200E in ${f}`);
        }
        if (content.includes('baseTraffic')) {
          foundBaseTraffic = true;
          console.error(`❌ Found baseTraffic in ${f}`);
        }
      }
    }
  }
  assertCheck('Clean Launch: dist/assets bundle contains ZERO leaked literal u200E strings', !foundLeakedU200E);
  assertCheck('Clean Launch: dist/assets bundle contains ZERO baseTraffic occurrences', !foundBaseTraffic);

  // 3. Start production server on TEST_PORT
  const serverProc: ChildProcess = spawn('node', [serverCjsPath], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(TEST_PORT),
      SHEETS_WEBHOOK_SECRET: TEST_SHEETS_SECRET,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    const ready = await waitForServer(`${BASE_URL}/`);
    assertCheck(`Production server booted on port ${TEST_PORT}`, ready);
    if (!ready) {
      throw new Error('Server failed to start within timeout');
    }

    // Test GET / and Security Headers
    const homeRes = await fetch(`${BASE_URL}/`);
    const csp = homeRes.headers.get('content-security-policy') || '';
    const coop = homeRes.headers.get('cross-origin-opener-policy') || '';
    const xss = homeRes.headers.get('x-xss-protection');

    assertCheck('GET / returns HTTP 200', homeRes.status === 200, `status=${homeRes.status}`);
    assertCheck(
      'GET / includes Content-Security-Policy without unsafe-eval',
      csp.length > 0 && !csp.includes("'unsafe-eval'"),
      csp
    );
    assertCheck(
      'GET / includes Cross-Origin-Opener-Policy: same-origin-allow-popups',
      coop === 'same-origin-allow-popups',
      coop
    );
    assertCheck('GET / omits deprecated X-XSS-Protection header', xss === null, String(xss));

    // Test manifest.json and PWA / OG PNG assets
    const manifestRes = await fetch(`${BASE_URL}/manifest.json`);
    assertCheck('GET /manifest.json returns HTTP 200', manifestRes.status === 200);

    const pngPaths = [
      '/icon-192.png',
      '/icon-512.png',
      '/icon-512-maskable.png',
      '/apple-touch-icon.png',
      '/og-banner.png',
    ];
    for (const pngPath of pngPaths) {
      const res = await fetch(`${BASE_URL}${pngPath}`);
      const ctype = res.headers.get('content-type') || '';
      const buf = await res.arrayBuffer();
      assertCheck(
        `GET ${pngPath} returns 200, image/png, size > 1KB (${buf.byteLength} bytes)`,
        res.status === 200 && ctype.includes('image/png') && buf.byteLength > 1024,
        `status=${res.status}, contentType=${ctype}, bytes=${buf.byteLength}`
      );
    }

    // Test explicit 404 block on /assets/aistudio even when a dummy file exists on disk
    const dummyAiStudioDir = path.join(distDir, 'assets', 'aistudio');
    const dummyAiStudioFile = path.join(dummyAiStudioDir, 'smoke-dummy-check.txt');
    const existedDirBefore = fs.existsSync(dummyAiStudioDir);
    fs.mkdirSync(dummyAiStudioDir, { recursive: true });
    fs.writeFileSync(dummyAiStudioFile, 'SMOKE_TEST_DUMMY_SECRET', 'utf8');
    try {
      const blockedRes = await fetch(`${BASE_URL}/assets/aistudio/smoke-dummy-check.txt`);
      const blockedBody = await blockedRes.text();
      assertCheck(
        'GET /assets/aistudio/<dummy> explicitly returns HTTP 404 even if file exists',
        blockedRes.status === 404 && !blockedBody.includes('SMOKE_TEST_DUMMY_SECRET'),
        `status=${blockedRes.status}`
      );
    } finally {
      if (fs.existsSync(dummyAiStudioFile)) fs.unlinkSync(dummyAiStudioFile);
      if (!existedDirBefore && fs.existsSync(dummyAiStudioDir)) {
        fs.rmSync(dummyAiStudioDir, { recursive: true, force: true });
      }
    }

      // Test POST /api/create-order with paymentMethod: 'card' -> 400 (Section 5c)
    const cardOrderRes = await fetch(`${BASE_URL}/api/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order: {
          paymentMethod: 'card',
          customerName: 'Smoke Test User',
          customerPhone: '+905360618314',
          items: [{ productId: '1', quantity: 1 }],
        },
      }),
    });
    assertCheck(
      "Section 5(c): POST /api/create-order with paymentMethod='card' is rejected with HTTP 400",
      cardOrderRes.status === 400,
      `status=${cardOrderRes.status}`
    );

    // Test POST /api/create-order with paymentMethod: 'bank' when no bank account is enabled -> 400 (Section 5b)
    const bankOrderRes = await fetch(`${BASE_URL}/api/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order: {
          paymentMethod: 'bank',
          customerName: 'Smoke Test User',
          customerPhone: '+905360618314',
          items: [{ productId: '1', quantity: 1 }],
        },
      }),
    });
    assertCheck(
      "Section 5(b): POST /api/create-order with paymentMethod='bank' when no bank account is enabled returns HTTP 400",
      bankOrderRes.status === 400,
      `status=${bankOrderRes.status}`
    );

    // Test POST /api/payments/start when activeProvider === 'none' -> 503 not_configured (Section 5d)
    const startPayRes = await fetch(`${BASE_URL}/api/payments/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: 'ORD-1001' }),
    });
    const startPayJson: any = await startPayRes.json().catch(() => ({}));
    assertCheck(
      "Section 5(d): POST /api/payments/start returns HTTP 503 { error: 'not_configured' }",
      startPayRes.status === 503 && startPayJson.error === 'not_configured',
      `status=${startPayRes.status}, error=${startPayJson.error}`
    );

    // Test Section 5(a): No fake IBAN in built dist/ directory
    const ibanRegex = /TR[0-9]{2} ?[0-9]{4}/;
    let foundIbanInDist = false;
    function scanDirForIban(dirPath: string) {
      if (!fs.existsSync(dirPath)) return;
      for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          scanDirForIban(fullPath);
        } else if (/\.(js|cjs|mjs|html|css|json)$/i.test(entry.name)) {
          const content = fs.readFileSync(fullPath, 'utf-8');
          if (ibanRegex.test(content)) {
            foundIbanInDist = true;
          }
        }
      }
    }
    scanDirForIban(distDir);
    assertCheck(
      'Section 5(a): Built dist/ bundle contains zero fake IBAN strings (TRxx xxxx)',
      !foundIbanInDist
    );

    // Test Section 5(e): Visitor read of settings/api_vault is denied in firestore.rules
    const rulesContent = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    const apiVaultDenied =
      rulesContent.includes('match /settings/api_vault') &&
      /match\s+\/settings\/api_vault\s*\{\s*allow\s+read,\s*write:\s*if\s+false;/m.test(rulesContent);
    assertCheck(
      'Section 5(e): Visitor read/write of settings/api_vault is explicitly denied in firestore.rules',
      apiVaultDenied
    );

    // Test Section 5(f): assertNoSecretsInPublicConfig passes on sanitized public settings
    const { sanitizePublicSettings, assertNoSecretsInPublicConfig } = await import('../utils/paymentSecurity');
    const samplePublic = sanitizePublicSettings({});
    const noSecretsCheck = assertNoSecretsInPublicConfig(samplePublic);
    assertCheck(
      'Section 5(f): assertNoSecretsInPublicConfig passes with 0 violations on public config',
      noSecretsCheck.ok && noSecretsCheck.violations.length === 0,
      noSecretsCheck.violations.join(', ')
    );

    // Test POST /api/google-sheets-webhook without x-sheets-secret -> 401
    const unauthWebhookRes = await fetch(`${BASE_URL}/api/google-sheets-webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ products: [] }),
    });
    assertCheck(
      'POST /api/google-sheets-webhook without x-sheets-secret returns HTTP 401',
      unauthWebhookRes.status === 401,
      `status=${unauthWebhookRes.status}`
    );

    // Test GET /api/sheets-export/orders without x-sheets-secret -> 401
    const unauthExportRes = await fetch(`${BASE_URL}/api/sheets-export/orders`);
    assertCheck(
      'GET /api/sheets-export/orders without x-sheets-secret returns HTTP 401',
      unauthExportRes.status === 401,
      `status=${unauthExportRes.status}`
    );

    // Test GET /api/sheets-export/:type with valid x-sheets-secret
    const exportTypes = ['orders', 'customers', 'products', 'purchases', 'summary'];
    for (const t of exportTypes) {
      const expRes = await fetch(`${BASE_URL}/api/sheets-export/${t}`, {
        headers: { 'x-sheets-secret': TEST_SHEETS_SECRET },
      });
      const rawText = await expRes.text();
      let parsed: any = null;
      try {
        parsed = JSON.parse(rawText);
      } catch (_) {}

      const hasValidShape =
        expRes.status === 200 &&
        parsed &&
        Array.isArray(parsed.headers) &&
        parsed.headers.length > 0 &&
        Array.isArray(parsed.rows);
      const hasArabicIndicDigits = /[٠-٩]/.test(rawText);
      const hasSensitiveFields = /passwordHash|fcmTokens|resetToken/.test(rawText);

      assertCheck(
        `GET /api/sheets-export/${t} with valid x-sheets-secret returns 200 { headers, rows }, zero Arabic-Indic digits, zero sensitive fields`,
        Boolean(hasValidShape && !hasArabicIndicDigits && !hasSensitiveFields),
        `status=${expRes.status}, arabicDigits=${hasArabicIndicDigits}, sensitive=${hasSensitiveFields}`
      );
    }

    // 4. Observability, Health, Request-ID & Auth Boundary Integration Checks
    const healthRes = await fetch(`${BASE_URL}/api/health`);
    const healthRawText = await healthRes.text();
    let healthJson: any = {};
    try {
      healthJson = JSON.parse(healthRawText);
    } catch (_) {}
    const reqIdHeader = healthRes.headers.get('x-request-id') || '';
    const isHealthy200 =
      healthRes.status === 200 &&
      healthJson.status === 'ok' &&
      healthJson.firestore === 'ok';
    const isDegraded503 =
      healthRes.status === 503 &&
      healthJson.status === 'degraded' &&
      healthJson.firestore === 'denied';
    const hasLeakedHealthDetails =
      'error' in healthJson ||
      'stack' in healthJson ||
      /private_key|apiKey|GEMINI_API_KEY|\/app\/applet/i.test(healthRawText);
    assertCheck(
      'GET /api/health returns 200 (ok) or 503 (degraded) cleanly with uptimeSec, release, timestamp, X-Request-Id, and zero internal leaks',
      (isHealthy200 || isDegraded503) &&
        !hasLeakedHealthDetails &&
        typeof healthJson.uptimeSec === 'number' &&
        typeof healthJson.release === 'string' &&
        typeof healthJson.timestamp === 'string' &&
        reqIdHeader.length >= 4,
      `status=${healthRes.status}, body=${healthRawText}, x-request-id=${reqIdHeader}`
    );

    const unauthObsRes = await fetch(`${BASE_URL}/api/admin/observability`);
    assertCheck(
      'GET /api/admin/observability rejects unauthenticated callers with HTTP 401',
      unauthObsRes.status === 401,
      `status=${unauthObsRes.status}`
    );

    const validVitalRes = await fetch(`${BASE_URL}/api/observability/vitals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'LCP', value: 1450.5, path: '/ar/shop' }),
    });
    assertCheck(
      'POST /api/observability/vitals accepts valid Core Web Vital payload with HTTP 204',
      validVitalRes.status === 204,
      `status=${validVitalRes.status}`
    );

    const invalidVitalRes = await fetch(`${BASE_URL}/api/observability/vitals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'INVALID', value: -10, path: '/' }),
    });
    assertCheck(
      'POST /api/observability/vitals rejects invalid metric payload with HTTP 400',
      invalidVitalRes.status === 400,
      `status=${invalidVitalRes.status}`
    );

    const invalidReviewReportRes = await fetch(`${BASE_URL}/api/reviews/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assertCheck(
      'POST /api/reviews/report rejects missing required fields with HTTP 400',
      invalidReviewReportRes.status === 400,
      `status=${invalidReviewReportRes.status}`
    );

    // 5. E2E Storefront SPA Route Resolution Checks
    const spaRoutes = ['/ar/shop', '/ar/legal/payment', '/ar/tracking', '/ar/cart'];
    for (const spaRoute of spaRoutes) {
      const routeRes = await fetch(`${BASE_URL}${spaRoute}`);
      const routeHtml = await routeRes.text();
      assertCheck(
        `GET ${spaRoute} serves HTTP 200 SPA shell (<div id="root">)`,
        routeRes.status === 200 && routeHtml.includes('id="root"'),
        `status=${routeRes.status}`
      );
    }
  } finally {
    serverProc.kill('SIGTERM');
  }

  console.log('\n------------------------------------------------------');
  console.log(`📊 SMOKE TEST SUMMARY: ${passed} Passed | ${failed} Failed`);
  console.log('------------------------------------------------------\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runSmokeTests().catch((err) => {
  console.error('❌ Smoke test runner fatal error:', err);
  process.exit(1);
});
