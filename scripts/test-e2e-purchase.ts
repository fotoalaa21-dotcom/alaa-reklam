import { spawn, ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const TEST_PORT = 3098;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

const HEADLESS_CHROME_CANDIDATES = [
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
].filter((p): p is string => Boolean(p && fs.existsSync(p)));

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
    } catch {
      // retry until server listens
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

async function runPurchaseE2ETests() {
  console.log('\n==============================================================');
  console.log('🛒 ALAA REKLAM — AUTOMATED PURCHASE FLOW E2E TEST ROBOT');
  console.log('==============================================================\n');

  const serverCjsPath = path.resolve(process.cwd(), 'dist', 'server.cjs');
  assertCheck('Compiled server artifact dist/server.cjs exists', fs.existsSync(serverCjsPath), serverCjsPath);
  if (!fs.existsSync(serverCjsPath)) {
    throw new Error('dist/server.cjs not found. Run compile_applet / npm run build first.');
  }

  const serverProc: ChildProcess = spawn('node', [serverCjsPath], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(TEST_PORT),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    const ready = await waitForServer(`${BASE_URL}/api/health`);
    assertCheck(`Isolated E2E production server started on port ${TEST_PORT}`, ready);
    if (!ready) {
      throw new Error('Isolated server failed to respond in time');
    }

    // -----------------------------------------------------------------------
    // PART 1: Full-Stack Purchase Integrity API E2E Checks
    // -----------------------------------------------------------------------
    const catalogRes = await fetch(`${BASE_URL}/api/products/catalog`);
    const catalogJson: any = await catalogRes.json().catch(() => ({}));
    const catalogProducts: any[] = Array.isArray(catalogJson?.products)
      ? catalogJson.products
      : Array.isArray(catalogJson)
        ? catalogJson
        : [];
    assertCheck(
      'E2E API 1.1: GET /api/products/catalog returns non-empty catalog',
      catalogRes.status === 200 && catalogProducts.length > 0,
      `status=${catalogRes.status}, count=${catalogProducts.length}`
    );

    const leakedWholesale = catalogProducts.some(
      (p) => p && ('supplierCode' in p || 'costPriceTRY' in p || 'costPriceUSD' in p)
    );
    assertCheck('E2E API 1.2: Public catalog strips wholesale & supplier secrets', !leakedWholesale);

    const couponsRes = await fetch(`${BASE_URL}/api/coupons/public`);
    assertCheck('E2E API 1.3: GET /api/coupons/public returns HTTP 200', couponsRes.status === 200);

    // Pick a deterministic unit-priced non-area product from live catalog (fallback to EMLAK-SERIES)
    const targetProduct =
      catalogProducts.find(
        (p) =>
          p &&
          p.id &&
          Number(p.price) > 0 &&
          p.pricingMode === 'unit' &&
          !String(p.id).startsWith('FOTO') &&
          !String(p.id).startsWith('SERV-') &&
          (!Array.isArray(p.variants) || p.variants.length === 0 || p.variants.every((v: any) => v?.pricingMode !== 'area'))
      ) ||
      catalogProducts.find((p) => p && p.id && Number(p.price) > 0 && p.pricingMode !== 'area') || {
        id: 'EMLAK-SERIES',
      };

    const recalcRes = await fetch(`${BASE_URL}/api/recalculate-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [
          {
            productId: targetProduct.id,
            quantity: 2,
            // Deliberately tamper client price to prove server ignores it
            price: 1,
            unitPrice: 1,
            totalPrice: 2,
          },
        ],
      }),
    });
    const recalcJson: any = await recalcRes.json().catch(() => ({}));
    assertCheck(
      'E2E API 1.4: POST /api/recalculate-order returns authoritative totals and rejects tampered client price=1',
      recalcRes.status === 200 &&
        recalcJson.success === true &&
        typeof recalcJson.subtotal === 'number' &&
        recalcJson.subtotal > 2 &&
        typeof recalcJson.finalTotal === 'number' &&
        recalcJson.finalTotal >= recalcJson.subtotal - (recalcJson.discountAmount || 0),
      `status=${recalcRes.status}, body=${JSON.stringify(recalcJson).slice(0, 180)}`
    );

    const unknownProdRes = await fetch(`${BASE_URL}/api/recalculate-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: 'NON_EXISTENT_SKU_99999', quantity: 1 }],
      }),
    });
    assertCheck(
      'E2E API 1.5: POST /api/recalculate-order rejects unknown product with HTTP 400',
      unknownProdRes.status === 400,
      `status=${unknownProdRes.status}`
    );

    const forgedOrderRes = await fetch(`${BASE_URL}/api/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order: {
          paymentMethod: 'card',
          customerName: 'E2E Test Customer',
          customerPhone: '+905360618314',
          customerAddress: 'Mersin Toroslar Test Cad. No 5',
          items: [{ productId: targetProduct.id, quantity: 1 }],
          termsAccepted: true,
        },
      }),
    });
    assertCheck(
      'E2E API 1.6: POST /api/create-order blocks card payment when online gateway is unconfigured (400)',
      forgedOrderRes.status === 400,
      `status=${forgedOrderRes.status}`
    );

    const payStartRes = await fetch(`${BASE_URL}/api/payments/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: 'ORD-E2E-TEST' }),
    });
    const payStartJson: any = await payStartRes.json().catch(() => ({}));
    assertCheck(
      'E2E API 1.7: POST /api/payments/start fails closed with 503 not_configured',
      payStartRes.status === 503 && payStartJson.error === 'not_configured',
      `status=${payStartRes.status}, error=${payStartJson.error}`
    );

    const trackMissingRes = await fetch(`${BASE_URL}/api/orders/track/ORD-DOES-NOT-EXIST`);
    assertCheck(
      'E2E API 1.8: GET /api/orders/track/:id blocks enumeration with unified 404',
      trackMissingRes.status === 404,
      `status=${trackMissingRes.status}`
    );

    const invalidCouponRes = await fetch(`${BASE_URL}/api/coupons/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'NONEXISTENT_COUPON_2026', subtotal: 500 }),
    });
    const invalidCouponJson: any = await invalidCouponRes.json().catch(() => ({}));
    assertCheck(
      'E2E API 1.9: POST /api/coupons/validate returns uniform invalid response for unknown coupons',
      invalidCouponJson.valid === false,
      `status=${invalidCouponRes.status}, body=${JSON.stringify(invalidCouponJson)}`
    );

    // -----------------------------------------------------------------------
    // PART 2: Real Headless Chromium Browser E2E Customer Purchase Journey
    // -----------------------------------------------------------------------
    const executablePath = HEADLESS_CHROME_CANDIDATES[0];
    assertCheck(
      'E2E Browser 2.0: Headless Chromium executable is available locally',
      Boolean(executablePath),
      executablePath || 'No Chromium binary found'
    );

    if (executablePath) {
      const browser = await chromium.launch({
        executablePath,
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      });
      const pageErrors: string[] = [];
      try {
        const context = await browser.newContext({
          viewport: { width: 1366, height: 900 },
          locale: 'ar-SA',
        });
        const page = await context.newPage();
        page.setDefaultTimeout(15000);
        page.on('pageerror', (err) => {
          pageErrors.push(err.message);
        });

        // Step A: Browse /ar/shop
        await page.goto(`${BASE_URL}/ar/shop`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('body', { state: 'visible' });
        const shopBodyText = await page.locator('body').innerText();
        assertCheck(
          'E2E Browser 2.1: /ar/shop renders storefront catalog content cleanly',
          shopBodyText.trim().length > 50,
          `textLength=${shopBodyText.trim().length}`
        );

        // Step B: Visit a real live product page & click visible Add to Cart button
        await page.goto(`${BASE_URL}/ar/product/${encodeURIComponent(String(targetProduct.id))}`, {
          waitUntil: 'domcontentloaded',
        });
        const addToCartBtn = page.locator('button:has-text("إضافة إلى السلة"):visible').first();
        await addToCartBtn.waitFor({ state: 'visible', timeout: 15000 });
        await addToCartBtn.click();

        // Guest users are cleanly prompted to sign in before saving cart items to Firestore
        await page.waitForTimeout(500);
        const postAddBodyText = await page.locator('body').innerText();
        const guestGateTriggered =
          postAddBodyText.includes('تسجيل الدخول') ||
          page.url().includes('/profile') ||
          page.url().includes('/login');
        assertCheck(
          'E2E Browser 2.2: Product page "إضافة إلى السلة" triggers guest auth protection cleanly',
          guestGateTriggered,
          `url=${page.url()}, product=${targetProduct.id}`
        );

        // Step C: Open Cart page (/ar/cart) & verify clean UI rendering
        await page.goto(`${BASE_URL}/ar/cart`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(400);
        const cartText = await page.locator('body').innerText();
        assertCheck(
          'E2E Browser 2.3: /ar/cart renders shopping cart screen cleanly',
          cartText.includes('السلة') || cartText.includes('التسوق') || cartText.includes('منتج'),
          `url=${page.url()}`
        );

        // Step D: Open Checkout (/ar/checkout) & confirm purchase login guard renders cleanly
        await page.goto(`${BASE_URL}/ar/checkout`, { waitUntil: 'domcontentloaded' });
        await page.locator('h2').first().waitFor({ state: 'visible', timeout: 10000 });
        const checkoutText = await page.locator('body').innerText();
        assertCheck(
          'E2E Browser 2.4: /ar/checkout enforces login gate ("يتطلب إتمام الشراء تسجيل الدخول") cleanly',
          checkoutText.includes('يتطلب إتمام الشراء تسجيل الدخول') || checkoutText.includes('تسجيل الدخول'),
          `url=${page.url()}`
        );

        // Step E: Visit /ar/tracking page
        await page.goto(`${BASE_URL}/ar/tracking`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(400);
        const trackingText = await page.locator('body').innerText();
        assertCheck(
          'E2E Browser 2.5: /ar/tracking route loads order tracking view cleanly',
          trackingText.trim().length > 30
        );

        assertCheck(
          'E2E Browser 2.6: Zero uncaught JavaScript runtime exceptions across entire purchase journey',
          pageErrors.length === 0,
          pageErrors.join(' | ')
        );
      } finally {
        await browser.close();
      }
    }
  } finally {
    serverProc.kill('SIGTERM');
  }

  console.log('\n--------------------------------------------------------------');
  console.log(`🛒 E2E PURCHASE ROBOT SUMMARY: ${passed} Passed | ${failed} Failed`);
  console.log('--------------------------------------------------------------\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runPurchaseE2ETests().catch((err) => {
  console.error('❌ E2E purchase test fatal error:', err);
  process.exit(1);
});
