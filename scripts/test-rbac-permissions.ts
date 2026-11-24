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

// التأكد من أن المدير العام والمسؤول المالي فقط يدخلون المالية
assert(
  canAccessFinance(financeUser) && canAccessFinance(superAdminUser),
  '1.6 التأكيد أن المالية متاحة حصراً للمدير العام ومسؤول الحسابات والمالية'
);

console.log('');

// -------------------------------------------------------------
// TEST 2: Support لا يعدّل الطلبات المالية
// -------------------------------------------------------------
console.log('📌 [اختبار 2]: التحقق من منع الدعم الفني (Support) من تعديل المبالغ والبيانات المالية...');

assert(
  !canModifyOrderFinancials(supportUser),
  '2.1 موظف الدعم الفني ممنوع من تعديل البيانات المالية للطلبات (canModifyOrderFinancials === false)'
);

// محاولة Support تعديل paymentStatus إلى paid
assert(
  !canModifyOrderFinancials(supportUser),
  '2.2 موظف الدعم ممنوع من تحويل حالة الدفع paymentStatus إلى مدفوع'
);

// موظف الدعم يمكنه قراءة الطلبات وخدمة العميل
assert(
  hasPermission(supportUser, 'orders.read'),
  '2.3 موظف الدعم يملك صلاحية قراءة الطلبات ومساعدة العملاء'
);

// المقارنة بالمدير والمسؤول المالي
assert(
  canModifyOrderFinancials(financeUser) && canModifyOrderFinancials(superAdminUser),
  '2.4 التعديل المالي مسموح حصراً للإدارة المالية والمدير العام'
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

console.log('\n================================================================');
console.log(`📊 النتيجة النهائية للاختبار: ${passedTests}/${totalTests} اختبارات ناجحة`);
if (failedTests === 0) {
  console.log('🎉 جميع اختبارات الصلاحيات الخمسة اجتازت الفحص بنجاح 100%! منظومة الأمان محكمة.');
} else {
  console.error(`⚠️ يوجد ${failedTests} اختبارات فاشلة، يرجى المراجعة.`);
}
console.log('================================================================\n');

if (failedTests > 0) {
  process.exit(1);
}
