import { User, Product, Order } from '../types';

export type AdminPermission =
  | 'orders.read'
  | 'orders.update'
  | 'products.read'
  | 'products.write'
  | 'finance.read'
  | 'finance.write'
  | 'users.read'
  | 'users.write'
  | 'settings.write';

export const ALL_PERMISSIONS: { id: AdminPermission; labelAr: string; labelTr: string; descAr: string }[] = [
  { id: 'orders.read', labelAr: 'قراءة وسجل الطلبات', labelTr: 'Siparişleri Görüntüleme', descAr: 'عرض قائمة الطلبات وتفاصيلها والبحث فيها' },
  { id: 'orders.update', labelAr: 'تحديث وسحب الطلبات', labelTr: 'Sipariş Güncelleme', descAr: 'تعديل حالات الطلبيات وإصدار بوالص الشحن' },
  { id: 'products.read', labelAr: 'تصفح الكتالوج والمنتجات', labelTr: 'Ürün Kataloğu Okuma', descAr: 'عرض قائمة المنتجات والتصنيفات والأسعار' },
  { id: 'products.write', labelAr: 'إضافة وتعديل المنتجات', labelTr: 'Ürün Düzenleme & Ekleme', descAr: 'إنشاء وتعديل المنتجات والتصنيفات والتسعير والخصومات' },
  { id: 'finance.read', labelAr: 'قراءة التقارير المالية', labelTr: 'Finansal Rapor Okuma', descAr: 'عرض الأرباح والخسائر والمبيعات اليومية' },
  { id: 'finance.write', labelAr: 'إدارة المالية والفواتير', labelTr: 'Fatura & Finans İşlemleri', descAr: 'إصدار الفواتير وتسجيل المصاريف اليومية' },
  { id: 'users.read', labelAr: 'قراءة قائمة العملاء', labelTr: 'Müşteri Listesi Okuma', descAr: 'عرض بيانات وسجل الشراء للعملاء' },
  { id: 'users.write', labelAr: 'إدارة الموظفين والعملاء', labelTr: 'Kullanıcı & Yetki Yönetimi', descAr: 'تعديل بيانات المستخدمين وتوزيع الصلاحيات الأدوار' },
  { id: 'settings.write', labelAr: 'تعديل إعدادات النظام وCMS', labelTr: 'Sistem Ayarları Değiştirme', descAr: 'تغيير إعدادات المنظومة والمظهر ومفاتيح الـ API' },
];

export const SENSITIVE_PRODUCT_FIELDS = [
  'costPriceTRY',
  'costPriceUSD',
  'supplier',
  'supplier1Name',
  'supplier1CostTRY',
  'supplier2Name',
  'supplier2CostTRY',
  'supplier3Name',
  'supplier3CostTRY',
  'internalNotes',
  'isSensitive'
] as const;

export const FINANCIAL_ORDER_FIELDS = [
  'paymentStatus',
  'totalAmount',
  'totalPrice',
  'subtotal',
  'paidAmount',
  'remainingAmount',
  'discountAmount',
  'taxAmount',
  'items',
  'price'
] as const;

/**
 * Main Permission Verification Function
 * Enforces strict role boundaries and prevents role escalation.
 */
export function hasPermission(user: User | null | undefined, permission: AdminPermission): boolean {
  if (!user) return false;

  const role = (user.role || '').toLowerCase();

  // 1. Rule 4: Viewer is STRICTLY read-only! Cannot possess any write or update permission.
  if (role === 'viewer') {
    if (permission.endsWith('.write') || permission.endsWith('.update')) {
      return false;
    }
    return permission.endsWith('.read');
  }

  // 2. Rule 1: Cashier & Sales can NEVER access Finance!
  if ((role === 'cashier' || role === 'sales') && (permission === 'finance.read' || permission === 'finance.write')) {
    return false;
  }

  // Super admin or explicit isAdmin flag has full unrestricted access (except if role is viewer)
  if (user.isAdmin === true || role === 'super_admin' || role === 'admin') {
    return true;
  }

  // Explicit user permissions array check
  if (Array.isArray((user as any).permissions) && (user as any).permissions.includes(permission)) {
    // Re-verify invariant: Cashier cannot access finance even via custom perms
    if ((role === 'cashier' || role === 'sales') && (permission === 'finance.read' || permission === 'finance.write')) {
      return false;
    }
    // Re-verify invariant: Viewer cannot have write perms
    if (role === 'viewer' && (permission.endsWith('.write') || permission.endsWith('.update'))) {
      return false;
    }
    return true;
  }

  // Role-based defaults fallback for fine-grained permissions
  switch (role) {
    case 'cashier':
      return ['orders.read', 'orders.update', 'users.read', 'products.read'].includes(permission);
    case 'sales':
      return ['orders.read', 'orders.update', 'users.read', 'products.read'].includes(permission);
    case 'support':
      return ['orders.read', 'orders.update', 'users.read', 'users.write'].includes(permission);
    case 'production':
    case 'warehouse':
      return ['orders.read', 'orders.update', 'products.read'].includes(permission);
    case 'finance':
    case 'accountant':
      return ['finance.read', 'finance.write', 'orders.read'].includes(permission);
    case 'content_manager':
      return ['products.read', 'products.write', 'settings.write'].includes(permission);
    default:
      return false;
  }
}

/**
 * 🔒 Rule 1: Cashier لا يدخل Finance
 * Verifies if user can view or manage financial reports, P&L, balance sheets, or accounting.
 */
export function canAccessFinance(user: User | null | undefined): boolean {
  if (!user) return false;
  const role = (user.role || '').toLowerCase();
  if (role === 'viewer' || role === 'cashier' || role === 'sales' || role === 'support' || role === 'content_manager') {
    return false;
  }
  return role === 'finance' || role === 'accountant' || role === 'super_admin' || user.isAdmin === true;
}

/**
 * 🔒 Rule 2: Support / Sales / Cashier لا يعدّل الطلبات المالية
 * Verifies if user can modify financial fields of orders (totalAmount, paymentStatus, paidAmount, discounts, items).
 */
export function canModifyOrderFinancials(user: User | null | undefined): boolean {
  if (!user) return false;
  const role = (user.role || '').toLowerCase();
  if (
    role === 'support' ||
    role === 'sales' ||
    role === 'cashier' ||
    role === 'viewer' ||
    role === 'content_manager' ||
    !role ||
    role === 'customer'
  ) {
    return false;
  }
  return role === 'super_admin' || role === 'finance' || role === 'accountant' || user.isAdmin === true;
}

/**
 * 🔒 Rule 3: Content Manager لا يعدّل المنتجات الحساسة
 * Validates product modification against sensitivity rules.
 */
export function canEditProduct(
  user: User | null | undefined,
  product?: Product | null,
  modifiedFields?: string[]
): { allowed: boolean; reason?: string } {
  if (!user) {
    return { allowed: false, reason: 'يجب تسجيل الدخول أولاً' };
  }

  const role = (user.role || '').toLowerCase();

  // Viewer cannot edit any product
  if (role === 'viewer') {
    return { allowed: false, reason: 'المشاهد لا يملك صلاحية تعديل المنتجات (وضع القراءة فقط)' };
  }

  // Super admin has full access
  if (role === 'super_admin' || user.isAdmin === true) {
    return { allowed: true };
  }

  // Content Manager check
  if (role === 'content_manager') {
    // A. Sensitive product check
    if (product?.isSensitive === true || (product as any)?.isConfidential === true) {
      return {
        allowed: false,
        reason: 'هذا المنتج مصنف كمنتج استراتيجي حساس - وتعديله محصور بالمدير العام فقط'
      };
    }

    // B. Sensitive fields check
    if (modifiedFields && modifiedFields.length > 0) {
      const violatedFields = modifiedFields.filter(f => (SENSITIVE_PRODUCT_FIELDS as readonly string[]).includes(f));
      if (violatedFields.length > 0) {
        return {
          allowed: false,
          reason: `مدير المحتوى ممنوع من تعديل الحقول الحساسة: [${violatedFields.join(', ')}]`
        };
      }
    }

    return { allowed: true };
  }

  // Other staff (sales, production)
  if (['sales', 'production'].includes(role)) {
    return { allowed: true };
  }

  return { allowed: false, reason: 'لا تملك صلاحية تعديل المنتجات' };
}

/**
 * 🔒 Rule 4: Viewer لا يعدّل أي شيء
 * Returns true if user is in Read-Only mode.
 */
export function isReadOnlyUser(user: User | null | undefined): boolean {
  if (!user) return true;
  const role = (user.role || '').toLowerCase();
  return role === 'viewer';
}

/**
 * 🔒 Rule 5: العميل لا يستطيع تغيير السعر أو paymentStatus
 * Validates customer actions on orders.
 */
export function validateCustomerOrderAction(
  user: User | null | undefined,
  targetOrder: Order,
  attemptedModifications: Record<string, any>
): { allowed: boolean; reason?: string } {
  const role = (user?.role || '').toLowerCase();
  const isStaff = user?.isAdmin || ['super_admin', 'finance', 'accountant', 'sales', 'cashier', 'designer', 'production', 'support', 'warehouse'].includes(role);

  if (isStaff) {
    return { allowed: true };
  }

  // Customer cannot tamper with price, items or paymentStatus
  const forbiddenKeys = ['price', 'totalAmount', 'totalPrice', 'subtotal', 'paymentStatus', 'paidAmount', 'items', 'discountAmount'];
  const modifiedKeys = Object.keys(attemptedModifications);
  const violations = modifiedKeys.filter(k => forbiddenKeys.includes(k));

  if (violations.length > 0) {
    return {
      allowed: false,
      reason: `العميل ممنوع من تعديل الأسعار أو حالة الدفع: [${violations.join(', ')}]`
    };
  }

  return { allowed: true };
}
