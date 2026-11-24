import { formatTRY, formatPrice, fmtTL, fmtUSD, fmtEUR } from '../utils/money';
import { cleanNumericPrice } from '../utils/excelProductSync';
import { searchAdminEntries, normalizeAdminSearch } from '../utils/adminSearchIndex';

let passed = 0;
let failed = 0;

function assert(desc: string, cond: boolean, extra?: any) {
  if (cond) {
    passed++;
    console.log(`✅ [PASS] ${desc}`);
  } else {
    failed++;
    console.error(`❌ [FAIL] ${desc}`, extra !== undefined ? extra : '');
  }
}

console.log('\n======================================================');
console.log('📊 TEST: Clean Launch Statistics & Empty-State Calculations');
console.log('======================================================\n');

// 1. Test money formatting with 0 and empty
assert('formatTRY(0) is "0 TL"', formatTRY(0) === '0 TL', formatTRY(0));
assert('fmtTL(0) is "0 TL"', fmtTL(0) === '0 TL', fmtTL(0));
assert('fmtUSD(0) is "0 $"', fmtUSD(0) === '0 $', fmtUSD(0));
assert('fmtEUR(0) is "0 €"', fmtEUR(0) === '0 €', fmtEUR(0));
assert('formatPrice(0, "TRY") is "0 TL"', formatPrice(0, 'TRY') === '0 TL', formatPrice(0, 'TRY'));
assert('formatPrice(350, "TRY") puts number before symbol', formatPrice(350, 'TRY') === '350 TL', formatPrice(350, 'TRY'));

// Verify no Unicode mark / LRM in output
const res0 = formatTRY(0);
assert('formatTRY(0) contains NO \\u200E or \\u200F', !/[\u200E\u200F]/.test(res0) && !res0.includes('u200E'), res0);

// 2. Empty orders calculations (Section 3.4)
const emptyOrders: any[] = [];

// Total sales from empty orders
const totalSales = emptyOrders.reduce((sum, o) => sum + (o.total || 0), 0);
assert('Empty orders totalSales === 0', totalSales === 0, totalSales);
assert('Empty orders totalSales is NOT NaN', !Number.isNaN(totalSales));

// Average order value guard (must never divide by zero)
const avgOrderValue = emptyOrders.length > 0 ? totalSales / emptyOrders.length : 0;
assert('Empty orders avgOrderValue === 0 without division by zero', avgOrderValue === 0 && Number.isFinite(avgOrderValue), avgOrderValue);

// Real profit calculation with empty orders
const totalProfit = emptyOrders.reduce((sum, o) => {
  const cost = (o.items || []).reduce(
    (cSum: number, it: any) => cSum + ((it.supplierCost || it.costPrice || 0) * (it.quantity || 1)),
    0
  );
  return sum + ((o.total || 0) - cost);
}, 0);
assert('Empty orders totalProfit === 0', totalProfit === 0, totalProfit);

// Daily traffic stats with empty site_stats records
const emptyStats: Record<string, number> = {};
const todayKey = new Date().toISOString().split('T')[0];
const todayVisits = emptyStats[todayKey] || 0;
assert('Empty site_stats todayVisits === 0', todayVisits === 0, todayVisits);

// Zero check on traffic chart series
const last7Days = Array.from({ length: 7 }, (_, i) => {
  const d = new Date();
  d.setDate(d.getDate() - (6 - i));
  const dateStr = d.toISOString().split('T')[0];
  return {
    date: dateStr,
    visits: emptyStats[dateStr] || 0,
  };
});
const total7DaysVisits = last7Days.reduce((acc, curr) => acc + curr.visits, 0);
assert('7-day visits total is 0 with empty data', total7DaysVisits === 0, total7DaysVisits);

// Customer count with empty customer list
const emptyCustomers: any[] = [];
const customerCount = emptyCustomers.length;
assert('Empty customers count === 0', customerCount === 0, customerCount);

// 3. Smart Admin Search Index & Master Settings Deep-Linking Tests
assert(
  'normalizeAdminSearch maps أ/إ/ة/ى cleanly',
  normalizeAdminSearch('إعدادات الضريبة الكبرى') === 'اعدادات الضريبه الكبري',
  normalizeAdminSearch('إعدادات الضريبة الكبرى')
);

const stripeHits = searchAdminEntries('Stripe');
assert(
  'Search "Stripe" resolves master_payments (system_settings -> payments)',
  stripeHits.some((e) => e.id === 'master_payments' && e.tab === 'system_settings' && e.masterSubTab === 'payments'),
  stripeHits.map((e) => e.id)
);

const iyzicoHits = searchAdminEntries('iyzico');
assert(
  'Search "iyzico" resolves master_payments',
  iyzicoHits.some((e) => e.id === 'master_payments' && e.masterSubTab === 'payments'),
  iyzicoHits.map((e) => e.id)
);

const payHitsAr = searchAdminEntries('دفع');
assert(
  'Search "دفع" resolves master_payments',
  payHitsAr.some((e) => e.id === 'master_payments' && e.masterSubTab === 'payments'),
  payHitsAr.map((e) => e.id)
);

const ibanHitsAr = searchAdminEntries('إيبان');
assert(
  'Search "إيبان" (normalized hamza) resolves master_payments',
  ibanHitsAr.some((e) => e.id === 'master_payments' && e.masterSubTab === 'payments'),
  ibanHitsAr.map((e) => e.id)
);

const purgeHits = searchAdminEntries('تصفير');
assert(
  'Search "تصفير" resolves master_purge_test with openPurgeModal=true',
  purgeHits[0]?.id === 'master_purge_test' && purgeHits[0]?.openPurgeModal === true && purgeHits[0]?.masterSubTab === 'backup',
  purgeHits.map((e) => e.id)
);

const testHits = searchAdminEntries('تيست');
assert(
  'Search "تيست" resolves master_purge_test with openPurgeModal=true',
  testHits.some((e) => e.id === 'master_purge_test' && e.openPurgeModal === true),
  testHits.map((e) => e.id)
);

const printerHits = searchAdminEntries('طابعة');
assert(
  'Search "طابعة" resolves master_printer (masterSubTab=printer)',
  printerHits.some((e) => e.id === 'master_printer' && e.masterSubTab === 'printer'),
  printerHits.map((e) => e.id)
);

const taxHits = searchAdminEntries('الضريبه');
assert(
  'Search "الضريبه" (with ه instead of ة) matches commercial_settings or master_general',
  taxHits.some((e) => e.tab === 'commercial_settings' || e.id === 'master_general'),
  taxHits.map((e) => e.id)
);

console.log('\n------------------------------------------------------');
console.log(`📊 STATS EMPTY-STATE SUMMARY: ${passed} Passed | ${failed} Failed`);
console.log('------------------------------------------------------\n');

if (failed > 0) {
  process.exit(1);
}

