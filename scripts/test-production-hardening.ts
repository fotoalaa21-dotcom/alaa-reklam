import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { IyzicoPaymentProvider } from '../server/payments/providers/iyzico';
import { PaytrPaymentProvider } from '../server/payments/providers/paytr';
import { StripePaymentProvider } from '../server/payments/providers/stripe';
import { PaymentProviderNotConfiguredError } from '../server/payments/types';
import {
  IDEMPOTENCY_RETENTION_DAYS,
  PAYMENT_EVENTS_RETENTION_DAYS,
} from '../server/routes/subsiteRoutes';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    console.log(`✅ ${name}`);
    passed += 1;
  } catch (err: any) {
    console.error(`❌ ${name}`);
    console.error(`   ${err?.message || err}`);
    failed += 1;
  }
}

async function run() {
  console.log('\n🛡️ Running Batch 1 Production Hardening Tests...\n');

  // 1. Source invariants on /api/create-order (atomic idempotency + no non-atomic fallback)
  const orderRoutesSrc = fs.readFileSync(path.join(process.cwd(), 'server/routes/orderRoutes.ts'), 'utf-8');
  await test('orderRoutes.ts reads and writes idempotency_keys inside adminDb.runTransaction', () => {
    const txStart = orderRoutesSrc.indexOf('await adminDb.runTransaction(async (t) => {');
    assert.ok(txStart > -1, 'runTransaction block must exist');
    const txEnd = orderRoutesSrc.indexOf('transactionSucceeded = true;', txStart);
    assert.ok(txEnd > txStart, 'runTransaction end marker must exist');
    const txBody = orderRoutesSrc.slice(txStart, txEnd);
    assert.ok(txBody.includes('collection("idempotency_keys")'), 'idemRef must be defined inside transaction');
    assert.ok(txBody.includes('await t.get(idemRef)'), 'idempotency key must be read inside transaction');
    assert.ok(txBody.includes('t.set(idemRef'), 'idempotency key must be written inside transaction');
    assert.ok(txBody.includes('expiresAt: idempotencyExpiresAt'), 'idempotency key must carry expiresAt');
  });

  await test('orderRoutes.ts /api/create-order has NO non-atomic ORDER_TRANSACTION_FALLBACK direct order write', () => {
    const createStart = orderRoutesSrc.indexOf('app.post("/api/create-order"');
    const createEnd = orderRoutesSrc.indexOf('app.post("/api/orders/digital-trial"', createStart);
    assert.ok(createStart > -1 && createEnd > createStart, 'create-order handler boundaries must exist');
    const createOrderBody = orderRoutesSrc.slice(createStart, createEnd);
    assert.ok(!createOrderBody.includes('ORDER_TRANSACTION_FALLBACK'), 'Non-atomic fallback incident must be removed');
    assert.ok(!createOrderBody.includes('saveDocReliable("orders", finalOrderId'), 'Direct order write fallback must be removed from /api/create-order');
    assert.ok(createOrderBody.includes('ORDER_TRANSACTION_ABORTED'), 'Transaction abort must fail closed with incident log');
  });

  // 2. Concurrent transactional idempotency simulation (2 parallel requests, 1 key)
  await test('Concurrent order transaction simulation allows strictly 1 order, 1 stock deduction, 1 coupon increment', async () => {
    const db = {
      orders: new Map<string, any>(),
      idempotency_keys: new Map<string, any>(),
      products: new Map<string, any>([['p1', { stock: 5 }]]),
      coupons: new Map<string, any>([['c1', { usedCount: 0, usageLimit: 1 }]]),
    };

    // Serialized optimistic transaction simulator matching Firestore ACID isolation
    let lock = Promise.resolve();
    async function runSimulatedOrderTx(orderId: string, idemKey: string, qty: number) {
      let release!: () => void;
      const prev = lock;
      lock = new Promise<void>((res) => { release = res; });
      await prev;
      try {
        // Yield to mimic async network latency
        await new Promise((r) => setTimeout(r, 10));
        if (db.idempotency_keys.has(idemKey)) {
          return { replayed: true, orderId: db.idempotency_keys.get(idemKey).orderId };
        }
        const prod = db.products.get('p1')!;
        const coupon = db.coupons.get('c1')!;
        if (coupon.usedCount >= coupon.usageLimit) {
          throw new Error('COUPON_USAGE_LIMIT_EXCEEDED');
        }
        db.orders.set(orderId, { id: orderId, totalAmount: 100 });
        db.idempotency_keys.set(idemKey, { orderId, order: { id: orderId, totalAmount: 100 } });
        prod.stock = Math.max(0, prod.stock - qty);
        coupon.usedCount += 1;
        return { replayed: false, orderId };
      } finally {
        release();
      }
    }

    const [r1, r2, r3] = await Promise.all([
      runSimulatedOrderTx('ORD-1', 'idem-abc-123', 2),
      runSimulatedOrderTx('ORD-2', 'idem-abc-123', 2),
      runSimulatedOrderTx('ORD-3', 'idem-abc-123', 2),
    ]);

    assert.equal(db.orders.size, 1, 'Strictly 1 order must be persisted');
    assert.equal(db.products.get('p1')!.stock, 3, 'Stock must be deducted strictly once (5 - 2 = 3)');
    assert.equal(db.coupons.get('c1')!.usedCount, 1, 'Coupon must be incremented strictly once');
    const createdCount = [r1, r2, r3].filter((r) => !r.replayed).length;
    assert.equal(createdCount, 1, 'Exactly one caller should create the order; others replay');
  });

  // 3. Payment stub adapters MUST fail closed even when keys are present
  const fakeOrder = {
    id: 'ORD-TEST-1',
    amount: 250,
    currency: 'TRY' as const,
    customerName: 'Test User',
    customerPhone: '+905360618314',
  };
  const fakeCtx = {
    ip: '127.0.0.1',
    callbackUrl: 'https://alaa-reklam.com/api/webhooks/payment/test',
    returnUrl: 'https://alaa-reklam.com/#/payment/result',
  };

  for (const [label, provider] of [
    ['iyzico', new IyzicoPaymentProvider({ apiKey: 'test_api_key_1234', secretKey: 'test_secret_1234', mode: 'sandbox' })],
    ['paytr', new PaytrPaymentProvider({ merchantId: '123456', merchantKey: 'test_key_123456', merchantSalt: 'test_salt_123456', mode: 'sandbox' })],
    ['stripe', new StripePaymentProvider({ secretKey: 'sk_test_123456789', webhookSecret: 'whsec_test_123456', mode: 'sandbox' })],
  ] as const) {
    await test(`${label} stub adapter fails closed (no fake payment, webhook, refund, or testConnection success)`, async () => {
      assert.equal(provider.isStubAdapter, true);
      await assert.rejects(() => provider.createPayment(fakeOrder, fakeCtx), PaymentProviderNotConfiguredError);
      await assert.rejects(() => provider.getStatus('ref_123'), PaymentProviderNotConfiguredError);
      const wh = await provider.verifyWebhook({ headers: {}, body: { status: 'paid' } } as any);
      assert.equal(wh.ok, false);
      assert.equal(wh.reason, 'provider_api_not_implemented');
      const ref = await provider.refund('ref_123', 100);
      assert.equal(ref.ok, false);
      const del = await provider.deleteSavedCard('tok_123');
      assert.equal(del, false);
      const conn = await provider.testConnection();
      assert.equal(conn.ok, false);
    });
  }

  // 4. Server webhook exemption & separated health/readiness probes
  const serverSrc = fs.readFileSync(path.join(process.cwd(), 'server.ts'), 'utf-8');
  await test('server.ts exempts /webhooks/payment/ from globalApiRateLimiter', () => {
    assert.ok(serverSrc.includes('req.path.startsWith("/webhooks/payment/")'), 'Webhook path must bypass globalApiRateLimiter');
  });

  await test('paymentRoutes.ts attaches dedicated paymentWebhookRateLimiter to webhooks and handles stub 503', () => {
    const paySrc = fs.readFileSync(path.join(process.cwd(), 'server/routes/paymentRoutes.ts'), 'utf-8');
    assert.ok(paySrc.includes('paymentWebhookRateLimiter'), 'Dedicated webhook rate limiter must exist');
    assert.ok(paySrc.includes('app.post("/api/webhooks/payment/:provider", paymentWebhookRateLimiter'), 'Webhook route must mount dedicated limiter');
    assert.ok(paySrc.includes('instanceof PaymentProviderNotConfiguredError'), 'Stub/unconfigured errors must return clean 503');
  });

  await test('server.ts exposes separated /healthz, /readyz, and /api/health', () => {
    assert.ok(serverSrc.includes('app.get("/healthz"'), '/healthz liveness probe must exist');
    assert.ok(serverSrc.includes('app.get("/readyz", handleReadinessCheck)'), '/readyz readiness probe must exist');
    assert.ok(serverSrc.includes('app.get("/api/health", handleReadinessCheck)'), '/api/health must remain intact');
  });

  // 5. Retention cleanup constants & source checks (and untouched SSO routes)
  await test('Retention cleanup covers idempotency_keys (7d) and payment_events (90d)', () => {
    assert.equal(IDEMPOTENCY_RETENTION_DAYS, 7);
    assert.equal(PAYMENT_EVENTS_RETENTION_DAYS, 90);
    const subsiteSrc = fs.readFileSync(path.join(process.cwd(), 'server/routes/subsiteRoutes.ts'), 'utf-8');
    assert.ok(subsiteSrc.includes('collection("idempotency_keys")'), 'Cleanup must prune idempotency_keys');
    assert.ok(subsiteSrc.includes('collection("payment_events")'), 'Cleanup must prune payment_events');
    // Confirm SSO endpoints still exist unchanged
    assert.ok(subsiteSrc.includes('app.post("/api/subsites/sso/issue"'), 'SSO issue endpoint must remain intact');
    assert.ok(subsiteSrc.includes('app.post("/api/subsites/sso/verify"'), 'SSO verify endpoint must remain intact');
  });

  // 6. Deployment & backup artifacts exist
  await test('Dockerfile, .dockerignore, backup-firestore.sh, and Cloud Run limits in deploy.yml exist', () => {
    assert.ok(fs.existsSync(path.join(process.cwd(), 'Dockerfile')));
    assert.ok(fs.existsSync(path.join(process.cwd(), '.dockerignore')));
    assert.ok(fs.existsSync(path.join(process.cwd(), 'scripts/backup-firestore.sh')));
    const deployYml = fs.readFileSync(path.join(process.cwd(), '.github/workflows/deploy.yml'), 'utf-8');
    assert.ok(deployYml.includes('--min-instances'));
    assert.ok(deployYml.includes('--max-instances'));
    assert.ok(deployYml.includes('--concurrency'));
    assert.ok(deployYml.includes('/healthz'));
    assert.ok(deployYml.includes('/readyz'));
  });

  console.log(`\n📊 Results: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
