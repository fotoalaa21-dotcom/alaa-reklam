import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_COMMERCIAL_SETTINGS,
  normalizeCommercialSettings,
  computeCommercialShipping,
} from '../utils/commercialDefaults';
import {
  calculateSecureItemPrice,
  calculateSecureCouponDiscount,
  recalculateOrderSecurity,
  getCategoryDesignFee,
  isExplicitDesignServiceRequested,
  UnknownProductError,
} from '../utils/priceSecurity';
import type { CartItem, Coupon, Product } from '../types';

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readAllServerSources = (): string => {
  const chunks = [read('server.ts')];
  const walk = (dirRel: string) => {
    const abs = path.join(ROOT, dirRel);
    if (!fs.existsSync(abs)) return;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const childRel = path.join(dirRel, entry.name);
      if (entry.isDirectory()) walk(childRel);
      else if (entry.name.endsWith('.ts')) chunks.push(read(childRel));
    }
  };
  walk('server');
  return chunks.join('\n');
};

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err: any) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${err?.message || err}`);
    process.exitCode = 1;
  }
}

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'test-prod-1',
    catId: 9,
    nameAr: 'منتج تجريبي',
    nameTr: 'Test Ürün',
    descAr: 'وصف تجريبي',
    pricingMode: 'unit',
    price: 200,
    image: '',
    ...overrides,
  };
}

function makeCartItem(overrides: Partial<CartItem> = {}): CartItem {
  return {
    id: 'cart-item-1',
    productId: 'test-prod-1',
    productName: 'منتج تجريبي',
    titleAr: 'منتج تجريبي',
    titleTr: 'Test Ürün',
    price: 200,
    quantity: 1,
    image: '',
    ...overrides,
  };
}

console.log('Running Phase 2 pricing, shipping, coupon, and currency unit tests...');

// =========================================================================
// 1. Unified Shipping & Commercial Defaults
// =========================================================================
test('1.1 Free shipping triggers when subtotal >= threshold (even if items are not explicitly free)', () => {
  const res = computeCommercialShipping(
    600,
    { freeShippingThreshold: 500, fixedShippingFee: 150 },
    false
  );
  assert.equal(res.isFreeShipping, true);
  assert.equal(res.shippingFee, 0);
  assert.equal(res.remainingForFreeShipping, 0);
  assert.equal(res.progressPercent, 100);
});

test('1.2 Free shipping triggers at exact threshold boundary (subtotal === threshold)', () => {
  const res = computeCommercialShipping(
    500,
    { freeShippingThreshold: 500, fixedShippingFee: 150 },
    false
  );
  assert.equal(res.isFreeShipping, true);
  assert.equal(res.shippingFee, 0);
  assert.equal(res.remainingForFreeShipping, 0);
});

test('1.3 Shipping charges configured fee below threshold and computes remaining amount accurately', () => {
  const res = computeCommercialShipping(
    320,
    { freeShippingThreshold: 500, fixedShippingFee: 150 },
    false
  );
  assert.equal(res.isFreeShipping, false);
  assert.equal(res.shippingFee, 150);
  assert.equal(res.remainingForFreeShipping, 180);
  assert.equal(res.progressPercent, 64);
});

test('1.4 fixedShippingFee === 0 means genuinely FREE shipping (never overwritten by || 150)', () => {
  const normalized = normalizeCommercialSettings({
    fixedShippingFee: 0,
    freeShippingThreshold: 1000,
    customDesignFee: 0,
    kdvTaxPercent: 0,
  });
  assert.equal(normalized.fixedShippingFee, 0);
  assert.equal(normalized.customDesignFee, 0);
  assert.equal(normalized.kdvTaxPercent, 0);

  const res = computeCommercialShipping(
    100,
    { freeShippingThreshold: 1000, fixedShippingFee: 0 },
    false
  );
  assert.equal(res.isFreeShipping, true);
  assert.equal(res.shippingFee, 0);
  assert.equal(res.standardFee, 0);
  assert.equal(res.remainingForFreeShipping, 0);
});

test('1.5 Free shipping applies when explicitAllItemsFreeShipping is true even below threshold', () => {
  const res = computeCommercialShipping(
    120,
    { freeShippingThreshold: 500, fixedShippingFee: 150 },
    true
  );
  assert.equal(res.isFreeShipping, true);
  assert.equal(res.shippingFee, 0);
});

test('1.6 Missing/null settings fall back to single canonical DEFAULT_COMMERCIAL_SETTINGS', () => {
  const res = computeCommercialShipping(200, null, false);
  assert.equal(res.threshold, DEFAULT_COMMERCIAL_SETTINGS.freeShippingThreshold);
  assert.equal(res.standardFee, DEFAULT_COMMERCIAL_SETTINGS.fixedShippingFee);
  assert.equal(res.shippingFee, DEFAULT_COMMERCIAL_SETTINGS.fixedShippingFee);
});

// =========================================================================
// 2. Price Security: Design Fee, Free Design (0), Area Tiers, Unknown Product
// =========================================================================
test('2.1 Customer note containing "تصميم" or "Tasarım" does NOT trigger a design fee', () => {
  const product = makeProduct({ id: 'p-note', catId: 9, price: 300 });
  const arNoteItem = makeCartItem({
    productId: 'p-note',
    note: 'أريد طباعة نفس تصميم اللوغو المرفق',
    designOption: 'upload',
  });
  const trNoteItem = makeCartItem({
    productId: 'p-note',
    note: 'Kendi Tasarım dosyamı yükledim',
    isCustomizationPending: true,
  });

  assert.equal(isExplicitDesignServiceRequested(arNoteItem), false);
  assert.equal(isExplicitDesignServiceRequested(trNoteItem), false);

  const r1 = calculateSecureItemPrice(product, arNoteItem, 150);
  const r2 = calculateSecureItemPrice(product, trNoteItem, 150);
  assert.equal(r1.designFee, 0);
  assert.equal(r1.totalPrice, 300);
  assert.equal(r2.designFee, 0);
  assert.equal(r2.totalPrice, 300);
});

test('2.2 Explicit designOption === "request_service" DOES charge design fee', () => {
  const product = makeProduct({ id: 'p-design', catId: 8, price: 400 });
  const item = makeCartItem({
    productId: 'p-design',
    designOption: 'request_service',
  });

  assert.equal(isExplicitDesignServiceRequested(item), true);
  const res = calculateSecureItemPrice(product, item, 180);
  assert.equal(res.designFee, 180);
  assert.equal(res.totalPrice, 580);
});

test('2.3 Free design fee (0) on product or commercialSettings stays 0 and is NOT replaced by getCategoryDesignFee', () => {
  assert.equal(getCategoryDesignFee(2, 0), 0);

  const freeDesignProduct = makeProduct({
    id: 'p-free-design',
    catId: 2,
    price: 500,
    designFee: 0,
  });
  const item = makeCartItem({
    productId: 'p-free-design',
    designOption: 'request_service',
  });

  const resProductZero = calculateSecureItemPrice(freeDesignProduct, item, 250);
  assert.equal(resProductZero.designFee, 0);
  assert.equal(resProductZero.totalPrice, 500);

  const regularProduct = makeProduct({ id: 'p-comm-free', catId: 2, price: 500 });
  const resCommercialZero = calculateSecureItemPrice(regularProduct, item, 0);
  assert.equal(resCommercialZero.designFee, 0);
  assert.equal(resCommercialZero.totalPrice, 500);
});

test('2.4 Area pricingMode evaluates pricingTiers against area (m²) rather than quantity', () => {
  const bannerProduct = makeProduct({
    id: 'p-banner-area',
    catId: 3,
    price: 100, // 100 TL/m² base
    pricingMode: 'area',
    pricingTiers: [
      { minQty: 1, price: 100 },
      { minQty: 5, price: 80 },
      { minQty: 10, price: 65 },
    ],
  });

  // 200cm x 500cm = 10 m², quantity = 1 -> total area = 10 m² -> must match 65 TL/m² tier (650 TL), NOT 100 TL/m² (1000 TL)
  const item = makeCartItem({
    productId: 'p-banner-area',
    quantity: 1,
    width: 200,
    height: 500,
  });

  const res = calculateSecureItemPrice(bannerProduct, item);
  assert.equal(res.basePrice, 650);
  assert.equal(res.totalPrice, 650);

  // Also test explicit minArea tier with quantity > 1 (2 pieces of 3m² = 6m² -> 80 TL/m² -> 480 TL)
  const itemMulti = makeCartItem({
    productId: 'p-banner-area',
    quantity: 2,
    area: 3,
  });
  const resMulti = calculateSecureItemPrice(bannerProduct, itemMulti);
  assert.equal(resMulti.basePrice, 480);
});

test('2.5 Unknown/missing product in recalculateOrderSecurity throws UnknownProductError (never defaults to 350 TL)', () => {
  const catalog = new Map<string, Product>([
    ['known-1', makeProduct({ id: 'known-1', price: 250 })],
  ]);

  assert.throws(
    () =>
      recalculateOrderSecurity(
        [makeCartItem({ productId: 'does-not-exist-999', quantity: 1 })],
        catalog,
        null,
        0,
        0,
        DEFAULT_COMMERCIAL_SETTINGS
      ),
    (err: unknown) =>
      err instanceof UnknownProductError &&
      err.productId === 'does-not-exist-999' &&
      err.statusCode === 400
  );
});

// =========================================================================
// 3. Coupons (scope === 'product_group') & Unified Recalculation
// =========================================================================
test('3.1 Coupon with scope === "product_group" discounts ONLY eligible products/categories', () => {
  const prodEligible = makeProduct({ id: 'prod-elig', catId: 9, price: 200 });
  const prodOther = makeProduct({ id: 'prod-other', catId: 3, price: 800 });
  const catalog = new Map<string, Product>([
    [prodEligible.id, prodEligible],
    [prodOther.id, prodOther],
  ]);

  const groupCoupon: Coupon = {
    id: 'c1',
    code: 'CARDS20',
    discountPercent: 20,
    discountType: 'percent',
    scope: 'product_group',
    applicableProductIds: ['prod-elig'],
    isActive: true,
    usedCount: 0,
  };

  const order = recalculateOrderSecurity(
    [
      makeCartItem({ productId: 'prod-elig', quantity: 1 }), // 200 TL
      makeCartItem({ productId: 'prod-other', quantity: 1 }), // 800 TL
    ],
    catalog,
    groupCoupon,
    0,
    0,
    { freeShippingThreshold: 500, fixedShippingFee: 150, customDesignFee: 150 }
  );

  assert.equal(order.subtotal, 1000);
  // 20% of 200 TL = 40 TL (NOT 20% of 1000 TL = 200 TL)
  assert.equal(order.discountAmount, 40);
  // subtotal 1000 >= 500 threshold -> free shipping
  assert.equal(order.deliveryFee, 0);
  assert.equal(order.isFreeShipping, true);
  assert.equal(order.finalTotal, 960);
});

test('3.2 Fixed coupon with scope === "product_group" is bounded by eligibleSubtotal', () => {
  const fixedGroupCoupon: Coupon = {
    id: 'c2',
    code: 'FIXED500',
    discountPercent: 0,
    discountType: 'fixed',
    discountAmount: 500,
    scope: 'product_group',
    applicableCategoryIds: [9],
    isActive: true,
    usedCount: 0,
  };

  const discount = calculateSecureCouponDiscount(fixedGroupCoupon, 1200, [
    { productId: 'a', totalPrice: 200, catId: 9 },
    { productId: 'b', totalPrice: 1000, catId: 3 },
  ]);
  assert.equal(discount, 200);
});

test('3.3 recalculateOrderSecurity respects fixedShippingFee === 0 from commercialSettings', () => {
  const prod = makeProduct({ id: 'p-ship-zero', price: 120 });
  const catalog = new Map<string, Product>([[prod.id, prod]]);

  const order = recalculateOrderSecurity(
    [makeCartItem({ productId: 'p-ship-zero', quantity: 1 })],
    catalog,
    null,
    0,
    0,
    { freeShippingThreshold: 5000, fixedShippingFee: 0, customDesignFee: 0 }
  );
  assert.equal(order.deliveryFee, 0);
  assert.equal(order.isFreeShipping, true);
  assert.equal(order.finalTotal, 120);
});

// =========================================================================
// 4. Static Architectural Invariants (Server, Checkout, Cart, Settings)
// =========================================================================
test('4.1 utils/commercialLogic.ts delegates to computeCommercialShipping and does not use "|| 150"', () => {
  const src = read('utils/commercialLogic.ts');
  assert.ok(src.includes('computeCommercialShipping'), 'commercialLogic must delegate to computeCommercialShipping');
  assert.ok(!src.includes('|| 150'), 'commercialLogic must not contain || 150 fallback');
});

test('4.2 server.ts uses getAuthoritativeCommercialSettings, rejects UnknownProductError with 400, and stores display currency', () => {
  const src = readAllServerSources();
  assert.ok(src.includes('getAuthoritativeCommercialSettings'), 'server.ts must resolve authoritative commercialSettings');
  assert.ok(src.includes('UnknownProductError'), 'server.ts must handle UnknownProductError');
  assert.ok(src.includes("settlementCurrency: 'TRY'"), 'server.ts must record settlementCurrency TRY');
  assert.ok(src.includes('displayCurrency'), 'server.ts must record displayCurrency');
  assert.ok(src.includes('displayExchangeRate'), 'server.ts must record displayExchangeRate');
  assert.ok(!src.includes('freeShippingThreshold: 5000'), 'server.ts must not contain conflicting 5000 threshold');
});

test('4.3 Checkout.tsx calls /api/recalculate-order, displays TRY settlement notice, transfers coupon, and comments out Routes API', () => {
  const src = read('components/Checkout.tsx');
  assert.ok(src.includes('/api/recalculate-order'), 'Checkout.tsx must call /api/recalculate-order');
  assert.ok(
    src.includes('الأسعار بالعملات الأخرى تقريبية، يتم الدفع بالليرة التركية'),
    'Checkout.tsx must display the exact TRY settlement notice'
  );
  assert.ok(src.includes('alaa_checkout_coupon'), 'Checkout.tsx must restore coupon from CartPage');
  assert.ok(
    src.includes('TEMPORARILY DISABLED') && src.includes('Google Maps Routes API'),
    'Google Maps Routes API block must be commented out'
  );
  assert.ok(
    !src.includes('currentUnitPrice = (item.price || 0) / (item.quantity || 1)'),
    'Checkout.tsx must not divide unit price by quantity'
  );
});

test('4.4 CartPage.tsx hands off applied coupon via sessionStorage and uses calculateSecureCouponDiscount', () => {
  const src = read('components/CartPage.tsx');
  assert.ok(src.includes('alaa_checkout_coupon'), 'CartPage.tsx must persist coupon for Checkout');
  assert.ok(src.includes('calculateSecureCouponDiscount'), 'CartPage.tsx must use calculateSecureCouponDiscount');
});

test('4.5 AdminMasterSystemSettings.tsx uses DEFAULT_COMMERCIAL_SETTINGS instead of conflicting 50/1000 defaults', () => {
  const src = read('components/AdminMasterSystemSettings.tsx');
  assert.ok(src.includes('DEFAULT_COMMERCIAL_SETTINGS'), 'AdminMasterSystemSettings must import DEFAULT_COMMERCIAL_SETTINGS');
  assert.ok(!src.includes('freeShippingThreshold: 1000'), 'Conflicting 1000 threshold must be removed');
});

console.log(`\nPricing & Shipping unit tests complete: ${passed} passed.`);
if (process.exitCode && process.exitCode !== 0) {
  process.exit(process.exitCode);
}
