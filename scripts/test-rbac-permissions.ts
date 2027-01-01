/**
 * 🛡️ الاختبار الفعلي الشامل للصلاحيات والأمان (RBAC Security Test Suite)
 * 
 * يختبر القواعد الخمس الصارمة:
 * 1. Cashier لا يدخل Finance.
 * 2. Support لا يعدّل الطلبات المالية.
 * 3. Content Manager لا يعدّل المنتجات الحساسة.
 * 4. Viewer لا يعدّل أي شيء.
 * 5. العميل لا يستطيع تغيير السعر أو paymentStatus.
 */

import fs from 'node:fs';
import path from 'node:path';
import { 
  hasPermission, 
  canAccessFinance, 
  canModifyOrderFinancials, 
  canEditProduct, 
  isReadOnlyUser, 
  validateCustomerOrderAction 
} from '../utils/permissions';
import { User, Product, Order } from '../types';
import { CONTACT_INFO } from '../constants';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition: boolean, testName: string, details?: string) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✅ [نجاح]: ${testName}`);
  } else {
    failedTests++;
    console.error(`  ❌ [فشل]: ${testName}`);
    if (details) console.error(`     تفاصيل: ${details}`);
  }
}

// -------------------------------------------------------------
// MOCK USERS FIXTURES
// -------------------------------------------------------------
const cashierUser: User = {
  id: 'usr_cashier',
  name: 'كاشير الفرع',
  email: 'cashier@alaareklam.com',
  phone: CONTACT_INFO.phone,
  role: 'cashier',
  isAdmin: false
};

const salesUser: User = {
  id: 'usr_sales',
  name: 'موظف مبيعات',
  email: 'sales@alaareklam.com',
  phone: CONTACT_INFO.phone,
  role: 'sales',
  isAdmin: false
};

const supportUser: User = {
  id: 'usr_support',
  name: 'موظف خدمة عملاء',
  email: 'support@alaareklam.com',
  phone: CONTACT_INFO.phone,
  role: 'support',
  isAdmin: false
};

const contentManagerUser: User = {
  id: 'usr_content',
  name: 'مدير المحتوى',
  email: 'content@alaareklam.com',
  phone: CONTACT_INFO.phone,
  role: 'content_manager',
  isAdmin: false
};

const viewerUser: User = {
  id: 'usr_viewer',
  name: 'مشاهد ومراقب',
  email: 'viewer@alaareklam.com',
  phone: CONTACT_INFO.phone,
  role: 'viewer',
  isAdmin: false
};

const customerUser: User = {
  id: 'usr_customer_123',
  name: 'الزبون أحمد',
  email: 'ahmad@gmail.com',
  phone: CONTACT_INFO.phone,
  role: 'customer',
  isAdmin: false
};

const financeUser: User = {
  id: 'usr_finance',
  name: 'المسؤول المالي',
  email: 'finance@alaareklam.com',
  phone: CONTACT_INFO.phone,
  role: 'finance',
  isAdmin: false
};

const accountantUser: User = {
  id: 'usr_accountant',
  name: 'المحاسب القانوني',
  email: 'accountant@alaareklam.com',
  phone: CONTACT_INFO.phone,
  role: 'accountant',
  isAdmin: false
};

const superAdminUser: User = {
  id: 'usr_super_admin',
  name: 'المدير العام',
  email: 'admin@alaareklam.com',
  phone: CONTACT_INFO.phone,
  role: 'super_admin',
  isAdmin: true
};

// -------------------------------------------------------------
// MOCK PRODUCTS FIXTURES
// -------------------------------------------------------------
const normalProduct: Product = {
  id: 'prod_standard_cup',
  catId: 1,
  nameAr: 'كوب سيراميك عادي',
  nameTr: 'Standart Kupa',
  descAr: 'كوب مطبوع حراري',
  image: 'https://example.com/cup.jpg',
  pricingMode: 'unit',
  price: 150,
  isSensitive: false
};

const sensitiveProduct: Product = {
  id: 'prod_vip_led_sign',
  catId: 3,
  nameAr: 'لوحة نيون استراتيجية خاصة للشركات',
  nameTr: 'VIP Neon Tabela',
  descAr: 'لوحة مضيئة مخصصة للشركات الكبرى',
  image: 'https://example.com/neon.jpg',
  pricingMode: 'area',
  price: 4500,
  costPriceTRY: 1800,
  costPriceUSD: 55,
  supplier: 'مصنع إسطنبول الخاص',
  internalNotes: 'هامش الربح 60% - سري جداً',
  isSensitive: true // 🔒 منتج حساس
};

// -------------------------------------------------------------
// MOCK ORDERS FIXTURES
// -------------------------------------------------------------
const sampleOrder: Order = {
  id: 'ORD-98214',
  userId: 'usr_customer_123',
  customerName: 'الزبون أحمد',
  customerPhone: '+905551234567',
  customerEmail: 'ahmad@gmail.com',
  date: '2026-10-08',
  status: 'received',
  paymentStatus: 'pending',
  paymentMethod: 'bank',
  totalAmount: 1500,
  totalPrice: 1500,
  subtotal: 1500,
  items: [
    {
      id: 'item_1',
      productId: 'prod_standard_cup',
      productName: 'كوب سيراميك عادي',
      nameAr: 'كوب سيراميك',
      nameTr: 'Kupa',
      price: 150,
      quantity: 10,
      totalPrice: 1500,
      image: 'https://example.com/cup.jpg'
    }
  ]
};

console.log('================================================================');
console.log('🛡️ بدء الاختبار الفعلي الشامل لمنظومة الصلاحيات والأمان (RBAC) 🛡️');
console.log('================================================================\n');

// -------------------------------------------------------------
// TEST 1: Cashier لا يدخل Finance
// -------------------------------------------------------------
console.log('📌 [اختبار 1]: التحقق من منع الكاشير (Cashier) من دخول أقسام المالية (Finance)...');

assert(
  !canAccessFinance(cashierUser),
  '1.1 الكاشير لا يملك إمكانية الوصول إلى قسم المالية (canAccessFinance === false)'
);

assert(
  !canAccessFinance(salesUser),
  '1.2 موظف المبيعات لا يملك إمكانية الوصول إلى قسم المالية'
);

assert(
  !hasPermission(cashierUser, 'finance.read'),
  '1.3 الكاشير ممنوع من قراءة التقارير المالية (finance.read === false)'
);

assert(
  !hasPermission(cashierUser, 'finance.write'),
  '1.4 الكاشير ممنوع من إدارة المالية والفواتير (finance.write === false)'
);

// محاولة تلاعب بحقن صلاحية مالية مخصصة للكاشير
const rogueCashier: User = {
  ...cashierUser,
  permissions: ['finance.read', 'finance.write'] as any
};
assert(
  !canAccessFinance(rogueCashier) && !hasPermission(rogueCashier, 'finance.read'),
  '1.5 حماية ضد محاولة حقن صلاحيات مالية للكاشير (تم الحظر الصارم)'
);

// التأكد من أن المدير العام والمسؤول المالي والمحاسب فقط يدخلون المالية
assert(
  canAccessFinance(financeUser) && canAccessFinance(accountantUser) && canAccessFinance(superAdminUser),
  '1.6 التأكيد أن المالية متاحة حصراً للمدير العام ومسؤول المالية والمحاسب'
);

assert(
  hasPermission(accountantUser, 'finance.read') &&
    hasPermission(accountantUser, 'finance.write') &&
    hasPermission(accountantUser, 'orders.read') &&
    !hasPermission(accountantUser, 'settings.write'),
  '1.7 المحاسب (accountant) يملك صلاحيات المالية وقراءة الطلبات دون إعدادات النظام'
);

console.log('');

// -------------------------------------------------------------
// TEST 2: Support / Sales / Cashier لا يعدّلون الطلبات المالية
// -------------------------------------------------------------
console.log('📌 [اختبار 2]: التحقق من منع الدعم الفني والمبيعات والكاشير من تعديل المبالغ والبيانات المالية...');

assert(
  !canModifyOrderFinancials(supportUser),
  '2.1 موظف الدعم الفني ممنوع من تعديل البيانات المالية للطلبات (canModifyOrderFinancials === false)'
);

// محاولة Sales و Cashier تعديل البيانات المالية للطلبات
assert(
  !canModifyOrderFinancials(salesUser) && !canModifyOrderFinancials(cashierUser),
  '2.2 موظف المبيعات (sales) والكاشير (cashier) ممنوعان من تعديل البيانات المالية أو حالة الدفع للطلبات'
);

// موظف الدعم يمكنه قراءة الطلبات وخدمة العميل
assert(
  hasPermission(supportUser, 'orders.read'),
  '2.3 موظف الدعم يملك صلاحية قراءة الطلبات ومساعدة العملاء'
);

// المقارنة بالمدير والمسؤول المالي والمحاسب
assert(
  canModifyOrderFinancials(financeUser) &&
    canModifyOrderFinancials(accountantUser) &&
    canModifyOrderFinancials(superAdminUser),
  '2.4 التعديل المالي مسموح حصراً للإدارة المالية والمحاسبة والمدير العام'
);

console.log('');

// -------------------------------------------------------------
// TEST 3: Content Manager لا يعدّل المنتجات الحساسة
// -------------------------------------------------------------
console.log('📌 [اختبار 3]: التحقق من منع مدير المحتوى (Content Manager) من تعديل المنتجات الحساسة وأسرار التكلفة...');

// محاولة تعديل منتج مصنف كـ isSensitive
const attemptSensitiveEdit = canEditProduct(contentManagerUser, sensitiveProduct, ['nameAr']);
assert(
  !attemptSensitiveEdit.allowed,
  '3.1 مدير المحتوى ممنوع تماماً من تعديل أي منتج مصنف كـ isSensitive (حساس استراتيجي)'
);

// محاولة تعديل أسعار التكلفة والموردين في منتج عادي
const attemptCostPriceEdit = canEditProduct(contentManagerUser, normalProduct, ['costPriceTRY']);
assert(
  !attemptCostPriceEdit.allowed,
  '3.2 مدير المحتوى ممنوع من تعديل سعر التكلفة (costPriceTRY)'
);

const attemptSupplierEdit = canEditProduct(contentManagerUser, normalProduct, ['supplier', 'internalNotes']);
assert(
  !attemptSupplierEdit.allowed,
  '3.3 مدير المحتوى ممنوع من كشف أو تعديل بيانات الموردين والملاحظات الداخلية'
);

// مدير المحتوى مسموح له بتعديل الحقول التسويقية غير الحساسة لمنتج عادي
const attemptValidContentEdit = canEditProduct(contentManagerUser, normalProduct, ['nameAr', 'descAr', 'image', 'seoTitle']);
assert(
  attemptValidContentEdit.allowed,
  '3.4 مدير المحتوى مسموح له بتعديل الأسماء والأوصاف والصور والسيو للمنتجات العادية'
);

// المدير العام يملك صلاحية تعديل المنتج الحساس
const adminSensitiveEdit = canEditProduct(superAdminUser, sensitiveProduct, ['costPriceTRY', 'supplier']);
assert(
  adminSensitiveEdit.allowed,
  '3.5 المدير العام يملك الصلاحية الكاملة لتعديل المنتجات الحساسة وأسعار التكلفة'
);

console.log('');

// -------------------------------------------------------------
// TEST 4: Viewer لا يعدّل أي شيء
// -------------------------------------------------------------
console.log('📌 [اختبار 4]: التحقق من أن المشاهد (Viewer) في وضع قراءة فقط ولا يعدل أي شيء...');

assert(
  isReadOnlyUser(viewerUser),
  '4.1 تصنيف المشاهد كـ Read-Only User قطعي'
);

assert(
  !hasPermission(viewerUser, 'orders.update'),
  '4.2 المشاهد ممنوع من تعديل أي طلب (orders.update === false)'
);

assert(
  !hasPermission(viewerUser, 'products.write'),
  '4.3 المشاهد ممنوع من إضافة أو تعديل المنتجات (products.write === false)'
);

assert(
  !hasPermission(viewerUser, 'finance.write'),
  '4.4 المشاهد ممنوع من العمليات المالية والفواتير (finance.write === false)'
);

assert(
  !hasPermission(viewerUser, 'users.write'),
  '4.5 المشاهد ممنوع من تعديل بيانات العملاء أو الموظفين (users.write === false)'
);

assert(
  !hasPermission(viewerUser, 'settings.write'),
  '4.6 المشاهد ممنوع من تعديل الإعدادات (settings.write === false)'
);

assert(
  !canEditProduct(viewerUser, normalProduct).allowed,
  '4.7 المشاهد محظور من تعديل أي منتج'
);

assert(
  hasPermission(viewerUser, 'orders.read') && hasPermission(viewerUser, 'products.read'),
  '4.8 المشاهد يملك فقط صلاحية القراءة والتصفح (Read-Only)'
);

console.log('');

// -------------------------------------------------------------
// TEST 5: العميل لا يستطيع تغيير السعر أو paymentStatus
// -------------------------------------------------------------
console.log('📌 [اختبار 5]: التحقق من أن العميل لا يستطيع تغيير السعر أو paymentStatus...');

// محاولة عميل تخفيض السعر الإجمالي
const tamperPriceAttempt = validateCustomerOrderAction(customerUser, sampleOrder, {
  totalAmount: 10,
  totalPrice: 10
});
assert(
  !tamperPriceAttempt.allowed,
  '5.1 صد محاولة العميل لتعديل السعر الإجمالي للطلب (تم الرفض بنجاح)'
);

// محاولة عميل تغيير حالة الدفع إلى paid
const tamperPaymentAttempt = validateCustomerOrderAction(customerUser, sampleOrder, {
  paymentStatus: 'paid'
});
assert(
  !tamperPaymentAttempt.allowed,
  '5.2 صد محاولة العميل لتغيير حالة الدفع paymentStatus إلى مدفوع (تم الرفض بنجاح)'
);

// محاولة عميل التلاعب بأسعار عناصر الطلب
const tamperItemsAttempt = validateCustomerOrderAction(customerUser, sampleOrder, {
  items: [{ ...sampleOrder.items[0], price: 1 }]
});
assert(
  !tamperItemsAttempt.allowed,
  '5.3 صد محاولة العميل للتلاعب بأسعار عناصر وسلة الطلب (تم الرفض بنجاح)'
);

// العميل يمكنه كتابة ملاحظة أو تقييم دون المساس بالماليات
const safeCustomerNoteAttempt = validateCustomerOrderAction(customerUser, sampleOrder, {
  customerNote: 'يرجى التوصيل بعد العصر',
  feedbackComment: 'جودة ممتازة',
  rating: 5
});
assert(
  safeCustomerNoteAttempt.allowed,
  '5.4 السماح للعميل فقط بالحقول الآمنة (الملاحظات والتقييمات)'
);

console.log('');

// -------------------------------------------------------------
// TEST 6: صلاحيات التخزين (storage.rules) — عزل ملفات العملاء عن marketing و viewer و content_manager
// -------------------------------------------------------------
console.log('📌 [اختبار 6]: التحقق من صلاحيات التخزين (storage.rules) ومنع marketing و viewer من قراءة orders/ و design_requests/...');

const storageRulesPath = path.resolve(process.cwd(), 'storage.rules');
const storageRulesSrc = fs.readFileSync(storageRulesPath, 'utf8');

const orderStaffFnMatch = storageRulesSrc.match(/function\s+isOrderStaff\s*\(\)\s*\{([\s\S]*?)\n\s*\}/);
const orderStaffFnBody = orderStaffFnMatch ? orderStaffFnMatch[1] : '';
const orderStaffRoleListMatch = orderStaffFnBody.match(/in\s*\[([\s\S]*?)\]/);
const extractedOrderStaffRoles = new Set(
  Array.from((orderStaffRoleListMatch ? orderStaffRoleListMatch[1] : '').matchAll(/'([a-z_]+)'/g))
    .map((m) => m[1])
);

const canReadProtectedStorageFolder = (
  folder: 'orders' | 'design_requests' | 'users' | 'uploads',
  token: { uid: string; role?: string; admin?: boolean; email?: string; email_verified?: boolean },
  ownerUserId: string
): boolean => {
  const folderRegex = new RegExp(`match\\s+\\/${folder}\\/\\{userId\\}\\/\\{allFiles=\\*\\*\\}\\s*\\{([\\s\\S]*?)\\}`, 'm');
  const blockMatch = storageRulesSrc.match(folderRegex);
  if (!blockMatch) return false;
  const block = blockMatch[1];
  if (!/allow\s+read:\s*if\s*isOwner\(userId\)\s*\|\|\s*isOrderStaff\(\);/.test(block)) {
    return false;
  }
  const isOwner = Boolean(token.uid && token.uid === ownerUserId);
  const isOrderStaff =
    token.admin === true ||
    (token.email === 'fotoalaa21@gmail.com' && token.email_verified === true) ||
    Boolean(token.role && extractedOrderStaffRoles.has(token.role));
  return isOwner || isOrderStaff;
};

const canReadDesignProofs = (
  token: { uid: string; role?: string; admin?: boolean; email?: string; email_verified?: boolean }
): boolean => {
  const blockMatch = storageRulesSrc.match(/match\s+\/design_proofs\/\{allFiles=\*\*\}\s*\{([\s\S]*?)\}/m);
  if (!blockMatch) return false;
  if (!/allow\s+read:\s*if\s*isOrderStaff\(\);/.test(blockMatch[1])) return false;
  return (
    token.admin === true ||
    (token.email === 'fotoalaa21@gmail.com' && token.email_verified === true) ||
    Boolean(token.role && extractedOrderStaffRoles.has(token.role))
  );
};

assert(
  Boolean(orderStaffFnMatch) &&
    (orderStaffFnBody.includes("request.auth.token.get('admin', false) == true") ||
      orderStaffFnBody.includes('request.auth.token.admin == true')) &&
    (orderStaffFnBody.includes("request.auth.token.get('email_verified', false) == true") ||
      orderStaffFnBody.includes('request.auth.token.email_verified == true')),
  '6.1 دالة isOrderStaff() معرّفة في storage.rules وتتحقق من token.admin و email_verified'
);

assert(
  !extractedOrderStaffRoles.has('marketing') &&
    !extractedOrderStaffRoles.has('viewer') &&
    !extractedOrderStaffRoles.has('content_manager'),
  '6.2 قائمة أدوار isOrderStaff() تستبعد marketing و viewer و content_manager تماماً'
);

assert(
  !canReadProtectedStorageFolder('orders', { uid: 'u_mkt', role: 'marketing' }, 'u_cust_1') &&
    !canReadProtectedStorageFolder('design_requests', { uid: 'u_mkt', role: 'marketing' }, 'u_cust_1') &&
    !canReadProtectedStorageFolder('users', { uid: 'u_mkt', role: 'marketing' }, 'u_cust_1') &&
    !canReadProtectedStorageFolder('uploads', { uid: 'u_mkt', role: 'marketing' }, 'u_cust_1') &&
    !canReadDesignProofs({ uid: 'u_mkt', role: 'marketing' }),
  '6.3 دور marketing ممنوع من قراءة orders/ و design_requests/ و users/ و uploads/ و design_proofs/'
);

assert(
  !canReadProtectedStorageFolder('orders', { uid: 'u_view', role: 'viewer' }, 'u_cust_1') &&
    !canReadProtectedStorageFolder('design_requests', { uid: 'u_view', role: 'viewer' }, 'u_cust_1') &&
    !canReadProtectedStorageFolder('users', { uid: 'u_view', role: 'viewer' }, 'u_cust_1') &&
    !canReadProtectedStorageFolder('uploads', { uid: 'u_view', role: 'viewer' }, 'u_cust_1') &&
    !canReadDesignProofs({ uid: 'u_view', role: 'viewer' }),
  '6.4 دور viewer ممنوع من قراءة orders/ و design_requests/ و users/ و uploads/ و design_proofs/'
);

assert(
  !canReadProtectedStorageFolder('orders', { uid: 'u_cm', role: 'content_manager' }, 'u_cust_1') &&
    !canReadProtectedStorageFolder('design_requests', { uid: 'u_cm', role: 'content_manager' }, 'u_cust_1') &&
    !canReadProtectedStorageFolder('users', { uid: 'u_cm', role: 'content_manager' }, 'u_cust_1') &&
    !canReadProtectedStorageFolder('uploads', { uid: 'u_cm', role: 'content_manager' }, 'u_cust_1') &&
    !canReadDesignProofs({ uid: 'u_cm', role: 'content_manager' }),
  '6.5 دور content_manager ممنوع من الوصول لملفات العملاء في orders/ و design_requests/ و users/ و uploads/ و design_proofs/'
);

assert(
  canReadProtectedStorageFolder('orders', { uid: 'u_sales', role: 'sales' }, 'u_cust_1') &&
    canReadProtectedStorageFolder('design_requests', { uid: 'u_sales', role: 'sales' }, 'u_cust_1') &&
    canReadProtectedStorageFolder('users', { uid: 'u_sales', role: 'sales' }, 'u_cust_1') &&
    canReadProtectedStorageFolder('uploads', { uid: 'u_sales', role: 'sales' }, 'u_cust_1') &&
    canReadDesignProofs({ uid: 'u_sales', role: 'sales' }) &&
    canReadDesignProofs({ uid: 'u_super', role: 'super_admin', admin: true }),
  '6.6 دور sales و super_admin مسموح لهما بقراءة orders/ و design_requests/ و users/ و uploads/ و design_proofs/'
);

assert(
  /match\s+\/\{allPaths=\*\*\}\s*\{\s*allow\s+read:\s*if\s+false;\s*allow\s+write:\s*if\s+false;\s*\}/m.test(storageRulesSrc),
  '6.7 قاعدة المنع الافتراضي (Default Deny) محفوظة في storage.rules دون تغيير'
);

const readAllServerRbacSources = (): string => {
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
};
const serverTsSrc = readAllServerRbacSources();
assert(
  serverTsSrc.includes('app.get("/api/admin/observability", requireRoles([\'super_admin\'])') &&
    serverTsSrc.includes('app.get("/api/admin/ai-metrics", requireRoles([\'super_admin\', \'content_manager\', \'sales\', \'finance\'])') &&
    !/app\.get\(["']\/api\/[^"']+["'],\s*requireAdmin\b/.test(serverTsSrc),
  '6.8 مسارات GET الإدارية الحساسة (/api/admin/observability و /api/admin/ai-metrics) تمنع دور viewer عبر requireRoles الصريح'
);

console.log('\n================================================================');
console.log(`📊 النتيجة النهائية للاختبار: ${passedTests}/${totalTests} اختبارات ناجحة`);
if (failedTests === 0) {
  console.log('🎉 جميع اختبارات الصلاحيات اجتازت الفحص بنجاح 100%! منظومة الأمان محكمة.');
} else {
  console.error(`⚠️ يوجد ${failedTests} اختبارات فاشلة، يرجى المراجعة.`);
}
console.log('================================================================\n');

if (failedTests > 0) {
  process.exit(1);
}
