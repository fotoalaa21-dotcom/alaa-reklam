import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import {
  isExcludedCollection,
  isExcludedDocumentPath,
  isSensitiveFieldKey,
  isSensitiveStringValue,
  sanitizeBackupDocumentData,
  type BackupSanitizationStats,
} from '../utils/firestoreBackupSanitizer';
import { registerAdminVaultRoutes } from '../server/routes/adminVaultRoutes';

async function runTests() {
  let passed = 0;
  const check = (name: string, fn: () => void) => {
    fn();
    passed += 1;
    console.log(`✅ ${name}`);
  };

  // 1. Collection exclusion tests
  check('Excludes secret & token collections while keeping business collections', () => {
    for (const col of [
      'sso_codes',
      'subsite_sso_codes',
      'admin_login_fingerprints',
      'sessions',
      'fcm_tokens',
      'api_keys',
      'secrets',
      'savedCards',
      'paymentMethods',
    ]) {
      assert.equal(isExcludedCollection(col), true, `Expected collection "${col}" to be excluded`);
    }

    for (const col of [
      'orders',
      'products',
      'users',
      'addresses',
      'audit_logs',
      'private_financials',
      'subsites_registry',
      'settings',
      'site_config',
      'coupons',
      'portfolio',
    ]) {
      assert.equal(isExcludedCollection(col), false, `Expected collection "${col}" to be included`);
    }
  });

  // 2. Document path exclusion tests
  check('Excludes vault and security documents while keeping standard settings docs', () => {
    assert.equal(isExcludedDocumentPath('settings/api_vault'), true);
    assert.equal(isExcludedDocumentPath('settings/admin_security'), true);
    assert.equal(isExcludedDocumentPath('settings/financial_secrets'), true);
    assert.equal(isExcludedDocumentPath('admin_settings/api_vault'), true);
    assert.equal(isExcludedDocumentPath('settings/commercial_settings'), false);
    assert.equal(isExcludedDocumentPath('site_config/homepage'), false);
    assert.equal(isExcludedDocumentPath('orders/ORD-1001'), false);
  });

  // 3. Field key & value sanitization tests
  check('Strips passwords, tokens, API keys, and secret-shaped strings while preserving safe fields', () => {
    const stats: BackupSanitizationStats = {
      redactedFieldsCount: 0,
      excludedCollections: [],
      excludedDocuments: [],
    };

    const fakeTimestamp = {
      seconds: 1700000000,
      nanoseconds: 0,
      toDate: () => new Date('2027-01-01T00:00:00.000Z'),
    };

    const sampleDoc = {
      name: 'Alaa Store',
      email: 'customer@example.com',
      spinWheelEnabled: true,
      shippingFee: 150,
      couponCode: 'ALAA10',
      orderCode: 'ORD-55',
      productKey: 'card-350gr',
      createdAt: fakeTimestamp,
      password: 'plain-password-123',
      passwordHash: '$2b$10$hashvalue',
      pin: '4455',
      apiKey: 'secret-api-key',
      syncApiKey: 'sync-key-123',
      keyHash: 'abcdef123456',
      ALAA_SAAS_API_SECRET: 'super-secret-saas-key',
      fcmToken: 'fcm-device-token',
      refreshToken: 'refresh-token-value',
      nested: {
        city: 'Mersin',
        webhookSecret: 'whsec_hidden',
        botToken: '123456789:AAFakeBotTokenValue12345678901234567',
        disguisedKey: 'AIzaSyFakeGoogleKeyValue12345678901234',
        disguisedJwt:
          'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
      },
      items: [
        { title: 'Business Card', secretNote: 'must-be-removed', qty: 1000 },
      ],
    };

    const sanitized = sanitizeBackupDocumentData(sampleDoc, stats);

    // Safe business fields preserved
    assert.equal(sanitized.name, 'Alaa Store');
    assert.equal(sanitized.email, 'customer@example.com');
    assert.equal(sanitized.spinWheelEnabled, true);
    assert.equal(sanitized.shippingFee, 150);
    assert.equal(sanitized.couponCode, 'ALAA10');
    assert.equal(sanitized.orderCode, 'ORD-55');
    assert.equal(sanitized.productKey, 'card-350gr');
    assert.equal(sanitized.createdAt, '2027-01-01T00:00:00.000Z');
    assert.equal((sanitized.nested as any).city, 'Mersin');
    assert.equal((sanitized.items as any)[0].title, 'Business Card');
    assert.equal((sanitized.items as any)[0].qty, 1000);

    // Secrets completely omitted
    const serialized = JSON.stringify(sanitized);
    for (const forbidden of [
      'plain-password-123',
      '$2b$10$hashvalue',
      '4455',
      'secret-api-key',
      'sync-key-123',
      'abcdef123456',
      'super-secret-saas-key',
      'fcm-device-token',
      'refresh-token-value',
      'whsec_hidden',
      'AAFakeBotTokenValue',
      'AIzaSyFakeGoogleKeyValue',
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
      'must-be-removed',
    ]) {
      assert.ok(!serialized.includes(forbidden), `Secret value leaked into backup: ${forbidden}`);
    }
    assert.ok(stats.redactedFieldsCount >= 12);
    assert.equal(isSensitiveFieldKey('spinWheelEnabled'), false);
    assert.equal(isSensitiveStringValue('normal order note'), false);
  });

  // 4. End-to-end route test with mock read-only Firestore tree (root + subcollections)
  const makeMockCollection = (
    id: string,
    docs: Array<{
      id: string;
      path: string;
      data: Record<string, any>;
      subcollections?: any[];
    }>
  ) => ({
    id,
    get: async () => ({
      size: docs.length,
      docs: docs.map((d) => ({
        id: d.id,
        data: () => d.data,
        ref: {
          path: d.path,
          listCollections: async () => d.subcollections || [],
          set: () => {
            throw new Error('Backup must NEVER write to Firestore!');
          },
          update: () => {
            throw new Error('Backup must NEVER update Firestore!');
          },
          delete: () => {
            throw new Error('Backup must NEVER delete from Firestore!');
          },
        },
      })),
    }),
  });

  const mockDb = {
    listCollections: async () => [
      makeMockCollection('orders', [
        {
          id: 'ORD-1',
          path: 'orders/ORD-1',
          data: { totalAmount: 500, customerName: 'Ali', paymentToken: 'tok_secret_123' },
          subcollections: [
            makeMockCollection('audit_logs', [
              {
                id: 'log-1',
                path: 'orders/ORD-1/audit_logs/log-1',
                data: { action: 'created', actor: 'admin' },
              },
            ]),
          ],
        },
      ]),
      makeMockCollection('settings', [
        {
          id: 'api_vault',
          path: 'settings/api_vault',
          data: { GEMINI_API_KEY: 'AIzaSyShouldNeverAppear1234567890123' },
        },
        {
          id: 'commercial_settings',
          path: 'settings/commercial_settings',
          data: { vatRate: 20, shippingFreeThreshold: 1500 },
        },
      ]),
      makeMockCollection('sso_codes', [
        {
          id: 'code-1',
          path: 'sso_codes/code-1',
          data: { code: 'secret-one-time-sso-code' },
        },
      ]),
    ],
  };

  let trackedReads = 0;
  const app = express();
  registerAdminVaultRoutes(app, {
    adminDb: mockDb as any,
    adminAuth: {} as any,
    adminProjectId: 'alaa-reklam',
    adminDatabaseId: 'ai-studio-alaacompany-test',
    safeAdminDb: async (fn: any) => fn(),
    cleanUndefined: (v: any) => v,
    getFriendlyServerErrorMessage: (_e: any, fb: string) => fb,
    saveRuntimeVaultSecrets: async () => ({ savedKeysCount: 0, savedKeys: [] }),
    getSecret: async () => '',
    clearSecretsCache: () => {},
    requireSuperAdmin: (req, res, next) => {
      if (req.headers.authorization === 'Bearer SUPER_ADMIN_TOKEN') {
        (req as any).user = { email: 'fotoalaa21@gmail.com', role: 'super_admin' };
        return next();
      }
      return res.status(403).json({ error: 'Forbidden: Super Admin only' });
    },
    sendAdminTelegramAlert: async () => {},
    trackServerFirestoreOp: (_source: string, op: string, count = 1) => {
      if (op === 'read') trackedReads += count;
    },
  } as any);

  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // 4a. Unauthenticated / non-super-admin rejected with 403
    const unauthRes = await fetch(`${baseUrl}/api/admin/firestore-backup`);
    assert.equal(unauthRes.status, 403);
    passed += 1;
    console.log('✅ Rejects non-Super-Admin requests with HTTP 403');

    // 4b. Super Admin succeeds with subcollections & zero secrets
    const okRes = await fetch(`${baseUrl}/api/admin/firestore-backup`, {
      headers: { Authorization: 'Bearer SUPER_ADMIN_TOKEN' },
    });
    assert.equal(okRes.status, 200);
    const bodyText = await okRes.text();
    const json = JSON.parse(bodyText);

    assert.equal(json._meta.readOnly, true);
    assert.equal(json._meta.documentsCount, 3); // ORD-1, log-1, commercial_settings (api_vault excluded)
    assert.equal(json._meta.subcollectionsCount, 1);
    assert.equal(json._meta.estimatedFirestoreReads, 4); // orders(1) + audit_logs(1) + settings(2); sso_codes skipped(0)
    assert.equal(trackedReads, 4);
    assert.ok(json._meta.excludedCollections.includes('sso_codes'));
    assert.ok(json._meta.excludedDocuments.includes('settings/api_vault'));
    assert.equal(json.collections.orders['ORD-1'].data.totalAmount, 500);
    assert.equal(
      json.collections.orders['ORD-1'].subcollections.audit_logs['log-1'].data.action,
      'created'
    );
    assert.equal(json.collections.settings.commercial_settings.data.vatRate, 20);
    assert.equal(json.collections.settings.api_vault, undefined);
    assert.equal(json.collections.sso_codes, undefined);
    assert.ok(!bodyText.includes('tok_secret_123'));
    assert.ok(!bodyText.includes('AIzaSyShouldNeverAppear'));
    assert.ok(!bodyText.includes('secret-one-time-sso-code'));
    passed += 1;
    console.log('✅ Exports root + nested subcollections read-only, tracks reads, and strips all secrets');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  console.log(`\n🎉 All ${passed} Firestore backup tests passed!`);
}

runTests().catch((err) => {
  console.error('❌ Firestore backup test failed:', err);
  process.exit(1);
});
