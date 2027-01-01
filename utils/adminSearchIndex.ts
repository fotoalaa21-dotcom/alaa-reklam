import type { Lang } from '../types';

export type MasterSettingsSubTabId =
  | 'general'
  | 'payments'
  | 'subsites'
  | 'sync'
  | 'apikeys'
  | 'alerts'
  | 'printer'
  | 'backup'
  | 'migration'
  | 'errors';

export type AdminProductSubViewId =
  | 'catalog'
  | 'categories'
  | 'excel_sync'
  | 'financial'
  | 'bundles';

export interface AdminSearchEntry {
  id: string;
  tab: string;
  productSubView?: AdminProductSubViewId;
  masterSubTab?: MasterSettingsSubTabId;
  cmsSection?: string;
  openPurgeModal?: boolean;
  permission?: string;
  requiresFinance?: boolean;
  icon: string;
  titleAr: string;
  titleTr: string;
  categoryAr: string;
  categoryTr: string;
  keywords: string[];
}

/**
 * Normalizes Arabic & Latin text for forgiving bilingual admin search.
 * Maps أ/إ/آ/ٱ -> ا, ة -> ه, ى -> ي, ؤ -> و, ئ -> ي and removes tashkeel.
 */
export function normalizeAdminSearch(input: string): string {
  if (!input) return '';
  return input
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const ADMIN_SEARCH_INDEX: AdminSearchEntry[] = [
  // Core Overview
  {
    id: 'dashboard',
    tab: 'dashboard',
    icon: 'fa-th-large',
    titleAr: 'اللوحة الرئيسية والإحصائيات',
    titleTr: 'Ana Panel & Özet',
    categoryAr: 'عام',
    categoryTr: 'Genel',
    keywords: ['رئيسية', 'لوحة', 'تحكم', 'مبيعات', 'زيارات', 'احصائيات', 'ملخص', 'dashboard', 'home', 'stats', 'ana panel'],
  },
  {
    id: 'ai_virtual_company',
    tab: 'ai_virtual_company',
    icon: 'fa-robot',
    titleAr: 'الشركة الافتراضية الذكية (17 موظف AI + المكائن والمطبعة + خريطة المكتب)',
    titleTr: 'AI Sanal Şirket & Otonom Çalışanlar (Org Chart & Ofis Haritası)',
    categoryAr: 'الذكاء الاصطناعي',
    categoryTr: 'Yapay Zeka',
    keywords: ['شركة', 'موظفين', 'ذكاء', 'اصطناعي', 'مكائن', 'ليزر', 'cnc', 'مطبعة', 'خريطة', 'اجتماعات', 'موافقات', 'دردشة', 'ai', 'virtual company', 'org chart', 'devops', 'rollback', 'employees'],
  },
  {
    id: 'currency_hub',
    tab: 'currency_hub',
    icon: 'fa-coins',
    titleAr: 'إعدادات العملات وأسعار الصرف',
    titleTr: 'Döviz & Kur Ayarları',
    categoryAr: 'النظام والمالية',
    categoryTr: 'Sistem & Finans',
    keywords: ['عملات', 'صرف', 'دولار', 'يورو', 'ليرة', 'سوري', 'سورية', 'ليرة سورية', 'syp', 'سعر الصرف', 'usd', 'eur', 'try', 'tl', 'currency', 'doviz', 'kur'],
  },
  {
    id: 'commercial_settings',
    tab: 'commercial_settings',
    icon: 'fa-calculator',
    titleAr: 'التحكم التجاري (الضريبة والشحن والتصميم)',
    titleTr: 'Ticari Ayarlar (KDV, Kargo, Tasarım)',
    categoryAr: 'الإعدادات الماستر',
    categoryTr: 'Master Ayarlar',
    keywords: ['ضريبة', 'كديفي', 'kdv', 'شحن', 'توصيل', 'شحن مجاني', 'رسوم التصميم', 'اسعار', 'تجاري', 'tax', 'shipping', 'design fee', 'kargo'],
  },
  {
    id: 'coupons',
    tab: 'coupons',
    permission: 'products.write',
    icon: 'fa-ticket-alt',
    titleAr: 'الكوبونات وأكواد الخصم',
    titleTr: 'Kuponlar & İndirim Kodları',
    categoryAr: 'التسويق',
    categoryTr: 'Pazarlama',
    keywords: ['كوبون', 'خصم', 'برومو', 'عروض', 'تخفيض', 'اكواد', 'coupon', 'promo', 'discount', 'kupon', 'indirim'],
  },

  // Master System Settings & All 8 Sub-Tabs
  {
    id: 'master_general',
    tab: 'system_settings',
    masterSubTab: 'general',
    permission: 'settings.write',
    icon: 'fa-store',
    titleAr: 'الماستر: الهوية العامة واسم المتجر والضريبة',
    titleTr: 'Master: Genel Kimlik & Mağaza',
    categoryAr: 'إعدادات الماستر',
    categoryTr: 'Master Ayarlar',
    keywords: ['هوية', 'متجر', 'اسم الموقع', 'شعار', 'لوجو', 'logo', 'هاتف', 'واتساب', 'ايميل', 'عنوان', 'صيانة', 'وضع الصيانة', 'الرقم الضريبي', 'دومين', 'ماستر', 'general', 'identity', 'maintenance'],
  },
  {
    id: 'master_payments',
    tab: 'system_settings',
    masterSubTab: 'payments',
    permission: 'settings.write',
    icon: 'fa-credit-card',
    titleAr: 'الماستر: بوابات الدفع والحسابات البنكية (IBAN / Iyzico / Stripe)',
    titleTr: 'Master: Ödeme Ağ Geçitleri & Banka IBAN',
    categoryAr: 'إعدادات الماستر',
    categoryTr: 'Master Ayarlar',
    keywords: ['دفع', 'بوابات الدفع', 'بنك', 'حوالة', 'ايبان', 'iban', 'iyzico', 'stripe', 'paytr', 'ويسترن يونيون', 'western union', 'كاش', 'بطاقة', 'فيزا', 'ماستر كارد', 'payment', 'gateway', 'odeme', 'banka'],
  },
  {
    id: 'master_subsites',
    tab: 'system_settings',
    masterSubTab: 'subsites',
    permission: 'settings.write',
    icon: 'fa-network-wired',
    titleAr: 'الماستر: المواقع الفرعية والفروع والربط',
    titleTr: 'Master: Alt Siteler & Şubeler',
    categoryAr: 'إعدادات الماستر',
    categoryTr: 'Master Ayarlar',
    keywords: ['فروع', 'مواقع فرعية', 'فرع', 'ربط', 'webhook', 'saas', 'branch', 'subsite', 'alt site', 'sube'],
  },
  {
    id: 'master_sync',
    tab: 'system_settings',
    masterSubTab: 'sync',
    permission: 'settings.write',
    icon: 'fa-sync-alt',
    titleAr: 'الماستر: مزامنة Google Sheets والمساعد الصوتي Vapi',
    titleTr: 'Master: Google Sheets & Vapi Sesli Asistan',
    categoryAr: 'إعدادات الماستر',
    categoryTr: 'Master Ayarlar',
    keywords: ['مزامنة', 'جوجل شيت', 'sheets', 'vapi', 'صوتي', 'مساعد ذكي', 'بكسل', 'فيسبوك بكسل', 'اناليتكس', 'pixel', 'analytics', 'ga', 'sync', 'ai'],
  },
  {
    id: 'master_apikeys',
    tab: 'system_settings',
    masterSubTab: 'apikeys',
    permission: 'settings.write',
    icon: 'fa-key',
    titleAr: 'الماستر: خزنة مفاتيح الـ API والربط السحابي',
    titleTr: 'Master: API Anahtarları Kasası',
    categoryAr: 'إعدادات الماستر',
    categoryTr: 'Master Ayarlar',
    keywords: ['مفاتيح', 'خزنة', 'api', 'gemini', 'cloudinary', 'resend', 'telegram', 'تليجرام', 'أسرار', 'keys', 'vault', 'secrets'],
  },
  {
    id: 'master_alerts',
    tab: 'system_settings',
    masterSubTab: 'alerts',
    permission: 'settings.write',
    icon: 'fa-bell',
    titleAr: 'الماستر: التنبيهات والأصوات التلقائية',
    titleTr: 'Master: Bildirim & Ses Ayarları',
    categoryAr: 'إعدادات الماستر',
    categoryTr: 'Master Ayarlar',
    keywords: ['تنبيهات', 'اشعارات', 'صوت', 'نغمة', 'جرس', 'ايميل', 'واتساب', 'alert', 'sound', 'notification', 'bildirim', 'ses'],
  },
  {
    id: 'master_printer',
    tab: 'system_settings',
    masterSubTab: 'printer',
    permission: 'settings.write',
    icon: 'fa-print',
    titleAr: 'الماستر: إعدادات الطابعة الحرارية 80mm / 58mm',
    titleTr: 'Master: Termal Yazıcı & Fiş Ayarları',
    categoryAr: 'إعدادات الماستر',
    categoryTr: 'Master Ayarlar',
    keywords: ['طابعة', 'طباعة', 'حرارية', 'ايصال', 'ترويسة', 'كاشير', '80mm', '58mm', 'a4', 'printer', 'thermal', 'receipt', 'yazici', 'fis'],
  },
  {
    id: 'master_backup',
    tab: 'system_settings',
    masterSubTab: 'backup',
    permission: 'settings.write',
    icon: 'fa-database',
    titleAr: 'الماستر: النسخ الاحتياطي وتفريغ الكاش',
    titleTr: 'Master: Yedekleme & Önbellek',
    categoryAr: 'إعدادات الماستر',
    categoryTr: 'Master Ayarlar',
    keywords: ['نسخ احتياطي', 'نسخة', 'كاش', 'تفريغ', 'باك اب', 'backup', 'json', 'cache', 'yedek'],
  },
  {
    id: 'master_migration',
    tab: 'system_settings',
    masterSubTab: 'migration',
    permission: 'settings.write',
    icon: 'fa-server',
    titleAr: 'الماستر: جاهزية النقل والاستضافة الخارجية',
    titleTr: 'Master: Taşıma Hazırlığı & Harici Sunucu',
    categoryAr: 'إعدادات الماستر',
    categoryTr: 'Master Ayarlar',
    keywords: ['نقل', 'استضافة', 'سيرفر خارجي', 'دومين', 'cloud run', 'vps', 'firebase', 'migration', 'hosting', 'domain', 'tasima'],
  },
  {
    id: 'master_purge_test',
    tab: 'system_settings',
    masterSubTab: 'backup',
    openPurgeModal: true,
    permission: 'settings.write',
    icon: 'fa-broom',
    titleAr: 'تصفير البيانات التجريبية وإطلاق المتجر نظيفاً',
    titleTr: 'Deneme Verilerini Sıfırla (Temiz Başlangıç)',
    categoryAr: 'إطلاق نظيف / صيانة',
    categoryTr: 'Temiz Başlangıç',
    keywords: ['تصفير', 'صفر', 'حذف', 'مسح', 'تجريبي', 'تيست', 'test', 'اطلاق', 'نظيف', 'تنظيف', 'حذف الطلبات', 'تصفير الحسابات', 'purge', 'reset', 'clean', 'sifirla', 'temizle', 'dummy'],
  },

  // Group 1: Sales & POS
  {
    id: 'pos',
    tab: 'personal_invoice',
    permission: 'orders.update',
    icon: 'fa-cash-register',
    titleAr: 'نقطة البيع المباشر POS والكاشير',
    titleTr: 'Hızlı Satış POS / Kasa',
    categoryAr: 'المبيعات',
    categoryTr: 'Satış & POS',
    keywords: ['نقطة البيع', 'كاشير', 'فاتورة سريعة', 'بيع مباشر', 'عربون', 'pos', 'cashier', 'kasa'],
  },
  {
    id: 'orders',
    tab: 'orders',
    permission: 'orders.read',
    icon: 'fa-shipping-fast',
    titleAr: 'إدارة الطلبات والشحن',
    titleTr: 'Sipariş Yönetimi & Kargo',
    categoryAr: 'المبيعات',
    categoryTr: 'Satış & POS',
    keywords: ['طلبات', 'طلب', 'توصيل', 'شحن', 'معلقة', 'متاخرة', 'بوليصة', 'orders', 'siparis', 'kargo'],
  },
  {
    id: 'invoices',
    tab: 'invoices',
    permission: 'orders.read',
    icon: 'fa-file-invoice-dollar',
    titleAr: 'قائمة الفواتير الضريبية والطباعة',
    titleTr: 'Resmi Faturalar & Vergi',
    categoryAr: 'المبيعات',
    categoryTr: 'Satış & POS',
    keywords: ['فواتير', 'فاتورة', 'ضريبية', 'ايصال', 'invoices', 'fatura'],
  },
  {
    id: 'financial_reports',
    tab: 'financial_reports',
    requiresFinance: true,
    icon: 'fa-chart-pie',
    titleAr: 'تقارير الأرباح والخسائر (P&L) والمصاريف',
    titleTr: 'Kâr & Zarar Finansal Raporlar (P&L)',
    categoryAr: 'المالية',
    categoryTr: 'Finans',
    keywords: ['ارباح', 'خسائر', 'مالية', 'مصاريف', 'دخل', 'ايرادات', 'صافي', 'profit', 'loss', 'pl', 'finance', 'finans', 'kar'],
  },
  {
    id: 'users',
    tab: 'users',
    permission: 'users.read',
    icon: 'fa-users',
    titleAr: 'العملاء والولاء (CRM)',
    titleTr: 'Müşteriler & Sadakat (CRM)',
    categoryAr: 'المبيعات',
    categoryTr: 'Satış & POS',
    keywords: ['عملاء', 'زبائن', 'مستخدمين', 'نقاط', 'ولاء', 'crm', 'customers', 'users', 'musteri'],
  },
  {
    id: 'sales',
    tab: 'sales',
    permission: 'orders.read',
    icon: 'fa-shopping-basket',
    titleAr: 'السلال المتروكة وتحليلات المبيعات',
    titleTr: 'Terk Edilen Sepetler & Satışlar',
    categoryAr: 'المبيعات',
    categoryTr: 'Satış & POS',
    keywords: ['سلال متروكة', 'سلة', 'مبيعات', 'تخلي', 'abandoned', 'cart', 'sales', 'sepet'],
  },

  // Group 2: Products & Catalog
  {
    id: 'products_catalog',
    tab: 'products',
    productSubView: 'catalog',
    permission: 'products.read',
    icon: 'fa-book-open',
    titleAr: 'كتالوج المنتجات وإضافة منتج',
    titleTr: 'Ürün Kataloğu & Ekleme',
    categoryAr: 'المنتجات',
    categoryTr: 'Ürünler',
    keywords: ['منتجات', 'كتالوج', 'اضافة منتج', 'تعديل سعر', 'products', 'catalog', 'urunler', 'katalog'],
  },
  {
    id: 'products_financial',
    tab: 'products',
    productSubView: 'financial',
    permission: 'products.read',
    icon: 'fa-chart-line',
    titleAr: 'العرض المالي ومقارنة أسعار الموردين',
    titleTr: 'Maliyet & Tedarikçi Karşılaştırma',
    categoryAr: 'المنتجات',
    categoryTr: 'Ürünler',
    keywords: ['موردين', 'تكلفة', 'تورامان', 'تورماتسان', 'سنتيز', 'toraman', 'turmatsan', 'sentez', 'vinilturk', 'prestij', 'teknobaski', 'rif', 'suppliers', 'tedarikci', 'maliyet'],
  },
  {
    id: 'products_categories',
    tab: 'products',
    productSubView: 'categories',
    permission: 'products.read',
    icon: 'fa-tags',
    titleAr: 'التصنيفات والأقسام',
    titleTr: 'Kategoriler & Bölümler',
    categoryAr: 'المنتجات',
    categoryTr: 'Ürünler',
    keywords: ['تصنيفات', 'اقسام', 'فئات', 'categories', 'kategoriler'],
  },
  {
    id: 'products_bundles',
    tab: 'products',
    productSubView: 'bundles',
    permission: 'products.read',
    icon: 'fa-layer-group',
    titleAr: 'مجموعات قد تعجبك (الباقات)',
    titleTr: 'Özel Ürün Paketleri',
    categoryAr: 'المنتجات',
    categoryTr: 'Ürünler',
    keywords: ['مجموعات', 'باقات', 'حزم', 'bundles', 'paketler'],
  },
  {
    id: 'featured_products',
    tab: 'featured_products',
    permission: 'products.read',
    icon: 'fa-star',
    titleAr: 'إدارة المنتجات المميزة',
    titleTr: 'Öne Çıkan Ürünler',
    categoryAr: 'المنتجات',
    categoryTr: 'Ürünler',
    keywords: ['مميزة', 'ترويج', 'مختارة', 'featured', 'one cikan'],
  },
  {
    id: 'products_excel',
    tab: 'products',
    productSubView: 'excel_sync',
    permission: 'products.write',
    icon: 'fa-file-excel',
    titleAr: 'استيراد ومزامنة Excel (38 عمود)',
    titleTr: 'Excel İçe Aktarma & Senkronizasyon',
    categoryAr: 'المنتجات',
    categoryTr: 'Ürünler',
    keywords: ['اكسل', 'استيراد', 'تصدير', 'شيت', '38', 'tsv', 'excel', 'import', 'sync', 'ice aktar'],
  },

  // Group 3: Production
  {
    id: 'kanban',
    tab: 'kanban',
    permission: 'orders.read',
    icon: 'fa-cogs',
    titleAr: 'خط الإنتاج والورشة (Kanban)',
    titleTr: 'Üretim & Atölye (Kanban)',
    categoryAr: 'الإنتاج',
    categoryTr: 'Üretim',
    keywords: ['انتاج', 'ورشة', 'كانبان', 'مراحل', 'تصنيع', 'قيد التنفيذ', 'kanban', 'production', 'uretim'],
  },
  {
    id: 'print_files',
    tab: 'print_files',
    permission: 'orders.read',
    icon: 'fa-check-circle',
    titleAr: 'ملفات الطباعة والتصميمات الجاهزة',
    titleTr: 'Baskı Dosyaları & Tasarımlar',
    categoryAr: 'الإنتاج',
    categoryTr: 'Üretim',
    keywords: ['ملفات طباعة', 'ملفات', 'تصميم', 'pdf', 'print files', 'baski dosyalari'],
  },

  // Group 4: Marketing
  {
    id: 'homepage_cms',
    tab: 'homepage_cms',
    permission: 'settings.write',
    icon: 'fa-feather-alt',
    titleAr: 'إدارة محتوى الصفحة الرئيسية (CMS)',
    titleTr: 'Ana Sayfa İçerik Yönetimi (CMS)',
    categoryAr: 'التسويق والمحتوى',
    categoryTr: 'Pazarlama',
    keywords: ['محتوى', 'رئيسية', 'صفحة رئيسية', 'تعديل الموقع', 'بانر', 'بانرات', 'نصوص', 'صور', 'cms', 'homepage', 'banner'],
  },
  {
    id: 'cms_faq',
    tab: 'homepage_cms',
    cmsSection: 'faq',
    permission: 'settings.write',
    icon: 'fa-question-circle',
    titleAr: 'الأسئلة الشائعة والأجوبة الفنية (FAQ)',
    titleTr: 'Sıkça Sorulan Sorular (SSS / FAQ)',
    categoryAr: 'محتوى الصفحة الرئيسية (CMS)',
    categoryTr: 'Ana Sayfa CMS',
    keywords: ['اسئلة', 'الاسئلة', 'الشائعة', 'شائعة', 'اسالة', 'سؤال', 'اجوبة', 'جواب', 'استفسارات', 'دليل الطلب', 'faq', 'sss', 'questions', 'help'],
  },
  {
    id: 'cms_hero',
    tab: 'homepage_cms',
    cmsSection: 'hero',
    permission: 'settings.write',
    icon: 'fa-tv',
    titleAr: 'الهيدر والواجهة الرئيسية (Hero)',
    titleTr: 'Ana Başlık ve Vitrin (Hero)',
    categoryAr: 'محتوى الصفحة الرئيسية (CMS)',
    categoryTr: 'Ana Sayfa CMS',
    keywords: ['هيرو', 'هيدر', 'واجهة', 'غلاف', 'عنوان رئيسي', 'ازرار الرئيسية', 'hero', 'header', 'cover'],
  },
  {
    id: 'cms_promos',
    tab: 'homepage_cms',
    cmsSection: 'promos',
    permission: 'settings.write',
    icon: 'fa-tags',
    titleAr: 'العروض الموسمية والبانرات الإعلانية',
    titleTr: 'Kampanyalar ve Reklam Bannerları',
    categoryAr: 'محتوى الصفحة الرئيسية (CMS)',
    categoryTr: 'Ana Sayfa CMS',
    keywords: ['عروض', 'موسمية', 'بانر', 'بانرات', 'شريط علوي', 'اعلان', 'تخفيضات', 'promos', 'banners', 'kampanya'],
  },
  {
    id: 'cms_stats',
    tab: 'homepage_cms',
    cmsSection: 'stats',
    permission: 'settings.write',
    icon: 'fa-chart-line',
    titleAr: 'إحصائيات وأرقام الصفحة الرئيسية',
    titleTr: 'Ana Sayfa İstatistikleri',
    categoryAr: 'محتوى الصفحة الرئيسية (CMS)',
    categoryTr: 'Ana Sayfa CMS',
    keywords: ['ارقام', 'احصائيات', 'عداد', 'انجازات', 'stats', 'counters'],
  },
  {
    id: 'cms_partners',
    tab: 'homepage_cms',
    cmsSection: 'partners',
    permission: 'settings.write',
    icon: 'fa-handshake',
    titleAr: 'شركاء النجاح وشعارات الشركات',
    titleTr: 'İş Ortakları & Markalar',
    categoryAr: 'محتوى الصفحة الرئيسية (CMS)',
    categoryTr: 'Ana Sayfa CMS',
    keywords: ['شركاء', 'النجاح', 'شعارات', 'شركات', 'partners', 'brands', 'ortaklar'],
  },
  {
    id: 'cms_most_requested',
    tab: 'homepage_cms',
    cmsSection: 'mostRequested',
    permission: 'settings.write',
    icon: 'fa-fire',
    titleAr: 'قسم الأكثر طلباً في الصفحة الرئيسية',
    titleTr: 'En Çok Satanlar Bölümü',
    categoryAr: 'محتوى الصفحة الرئيسية (CMS)',
    categoryTr: 'Ana Sayfa CMS',
    keywords: ['اكثر طلبا', 'الاكثر طلبا', 'مختارات', 'مبيعا', 'bestsellers', 'most requested'],
  },
  {
    id: 'cms_journey',
    tab: 'homepage_cms',
    cmsSection: 'journey',
    permission: 'settings.write',
    icon: 'fa-route',
    titleAr: 'خطوات التنفيذ ورحلة الطلب (كيف نعمل)',
    titleTr: 'Üretim Süreci (Nasıl Çalışıyoruz)',
    categoryAr: 'محتوى الصفحة الرئيسية (CMS)',
    categoryTr: 'Ana Sayfa CMS',
    keywords: ['كيف نعمل', 'خطوات', 'رحلة الطلب', 'تنفيذ', 'مراحل', 'journey', 'workflow', 'process'],
  },
  {
    id: 'cms_testimonials',
    tab: 'homepage_cms',
    cmsSection: 'testimonials',
    permission: 'settings.write',
    icon: 'fa-comments',
    titleAr: 'ماذا يقول عملاؤنا (آراء العملاء في الرئيسية)',
    titleTr: 'Müşteri Yorumları Bölümü',
    categoryAr: 'محتوى الصفحة الرئيسية (CMS)',
    categoryTr: 'Ana Sayfa CMS',
    keywords: ['ماذا يقول عملاؤنا', 'اراء العملاء', 'شهادات', 'تقييمات الرئيسية', 'testimonials', 'yorumlar'],
  },
  {
    id: 'cms_legal_docs',
    tab: 'homepage_cms',
    cmsSection: 'legalDocs',
    permission: 'settings.write',
    icon: 'fa-scale-balanced',
    titleAr: 'الشروط والعقود والسياسات القانونية (الخصوصية و KVKK)',
    titleTr: 'Yasal Sözleşmeler & Politikalar (KVKK)',
    categoryAr: 'محتوى الصفحة الرئيسية (CMS)',
    categoryTr: 'Ana Sayfa CMS',
    keywords: ['شروط', 'سياسات', 'قانونية', 'خصوصية', 'كوكيز', 'استرجاع', 'ارجاع', 'ضمان', 'عقد البيع', 'kvkk', 'legal', 'privacy', 'terms', 'policy'],
  },
  {
    id: 'cms_footer_social',
    tab: 'homepage_cms',
    cmsSection: 'footerSocial',
    permission: 'settings.write',
    icon: 'fa-address-book',
    titleAr: 'الفوتر وروابط التواصل والسوشيال ميديا',
    titleTr: 'Altbilgi (Footer) & Sosyal Medya',
    categoryAr: 'محتوى الصفحة الرئيسية (CMS)',
    categoryTr: 'Ana Sayfa CMS',
    keywords: ['فوتر', 'تذييل', 'واتساب', 'انستغرام', 'فيسبوك', 'تيك توك', 'سوشيال', 'تواصل', 'footer', 'social', 'whatsapp', 'instagram', 'facebook', 'tiktok'],
  },
  {
    id: 'reviews',
    tab: 'reviews',
    permission: 'settings.write',
    icon: 'fa-star',
    titleAr: 'تقييمات العملاء والمنتجات',
    titleTr: 'Müşteri & Ürün Değerlendirmeleri',
    categoryAr: 'التسويق والمحتوى',
    categoryTr: 'Pazarlama',
    keywords: ['تقييمات', 'تقييم', 'آراء', 'عملاء', 'نجوم', 'تعليقات', 'reviews', 'ratings', 'yorum', 'değerlendirme'],
  },
  {
    id: 'portfolio',
    tab: 'portfolio',
    permission: 'settings.write',
    icon: 'fa-images',
    titleAr: 'معرض الأعمال والمشاريع',
    titleTr: 'Portfolyo & Projeler',
    categoryAr: 'التسويق والمحتوى',
    categoryTr: 'Pazarlama',
    keywords: ['معرض', 'اعمال', 'مشاريع', 'صور', 'portfolio', 'gallery', 'portfolyo'],
  },
  {
    id: 'analytics_hub',
    tab: 'analytics_hub',
    permission: 'finance.read',
    icon: 'fa-chart-area',
    titleAr: 'التحليلات ومؤشرات الأداء',
    titleTr: 'Analizler & Performans',
    categoryAr: 'التسويق والمحتوى',
    categoryTr: 'Pazarlama',
    keywords: ['تحليلات', 'مؤشرات', 'بحث', 'زوار', 'analytics', 'metrics', 'analiz'],
  },

  // Group 5: Support
  {
    id: 'messages',
    tab: 'messages',
    permission: 'users.read',
    icon: 'fa-inbox',
    titleAr: 'صندوق الرسائل والدعم المباشر',
    titleTr: 'Gelen Kutusu & Mesajlar',
    categoryAr: 'الدعم',
    categoryTr: 'Destek',
    keywords: ['رسائل', 'دعم', 'محادثات', 'تواصل', 'استفسار', 'messages', 'inbox', 'chat', 'mesajlar'],
  },
  {
    id: 'complaints',
    tab: 'complaints',
    permission: 'orders.read',
    icon: 'fa-headset',
    titleAr: 'تذاكر الشكاوى والبلاغات',
    titleTr: 'Şikayet & Destek Talepleri',
    categoryAr: 'الدعم',
    categoryTr: 'Destek',
    keywords: ['شكاوى', 'بلاغات', 'تذاكر', 'مشكلة', 'complaints', 'tickets', 'sikayet'],
  },
  {
    id: 'live_notifications',
    tab: 'live_notifications',
    permission: 'orders.read',
    icon: 'fa-bell',
    titleAr: 'سجل الإشعارات والتنبيهات الحية',
    titleTr: 'Canlı Bildirim Geçmişi',
    categoryAr: 'الدعم',
    categoryTr: 'Destek',
    keywords: ['اشعارات', 'تنبيهات', 'مباشر', 'جرس', 'notifications', 'live', 'bildirimler'],
  },

  // Group 6: System
  {
    id: 'employees_management',
    tab: 'employees_management',
    permission: 'users.read',
    icon: 'fa-user-shield',
    titleAr: 'إدارة الموظفين والصلاحيات (RBAC)',
    titleTr: 'Personel & Yetki Yönetimi (RBAC)',
    categoryAr: 'النظام',
    categoryTr: 'Sistem',
    keywords: ['موظفين', 'صلاحيات', 'ادوار', 'مدير', 'كاشير', 'مصمم', 'employees', 'rbac', 'roles', 'staff', 'personel', 'yetki'],
  },
  {
    id: 'api_vault',
    tab: 'api_vault',
    permission: 'settings.write',
    icon: 'fa-vault',
    titleAr: 'خزنة مفاتيح API السرية وتكامل السيرفر',
    titleTr: 'API Kasası & Sunucu Entegrasyonları',
    categoryAr: 'النظام',
    categoryTr: 'Sistem',
    keywords: ['خزنة', 'سيرفر', 'مفاتيح', 'api vault', 'secrets', 'gemini', 'resend', 'cloudinary'],
  },
  {
    id: 'subscription_requests',
    tab: 'subscription_requests',
    permission: 'settings.write',
    icon: 'fa-calendar-check',
    titleAr: 'طلبات تجديد اشتراك SaaS',
    titleTr: 'SaaS Abonelik Yenileme Talepleri',
    categoryAr: 'النظام',
    categoryTr: 'Sistem',
    keywords: ['اشتراك', 'تجديد', 'سآس', 'saas', 'subscription', 'abonelik'],
  },
  {
    id: 'subsite_sync',
    tab: 'subsite_sync',
    permission: 'settings.write',
    icon: 'fa-project-diagram',
    titleAr: 'إدارة ومزامنة المواقع الفرعية SSO',
    titleTr: 'Alt Site & SSO Senkronizasyonu',
    categoryAr: 'النظام',
    categoryTr: 'Sistem',
    keywords: ['مواقع فرعية', 'مزامنة', 'sso', 'subsite', 'alt site', 'لوحتي', 'فتح لوحتي', 'منصاتي'],
  },
  {
    id: 'system_logs',
    tab: 'system_logs',
    permission: 'settings.write',
    icon: 'fa-history',
    titleAr: 'سجل العمليات والتدقيق (Audit Logs)',
    titleTr: 'İşlem & Denetim Kayıtları (Audit)',
    categoryAr: 'النظام',
    categoryTr: 'Sistem',
    keywords: ['سجل', 'سجلات', 'تدقيق', 'اخطاء', 'عمليات', 'logs', 'audit', 'history', 'kayitlar'],
  },
];

function stripArabicAl(token: string): string {
  if (token.length > 3 && token.startsWith('ال')) {
    return token.slice(2);
  }
  return token;
}

function levenshteinBounded(a: string, b: string, maxDist: number): number {
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  if (a === b) return 0;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > maxDist) return maxDist + 1;
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function tokenMatchesHaystack(rawToken: string, haystack: string, hayWords: string[]): { matched: boolean; exact: boolean } {
  const stem = stripArabicAl(rawToken);
  if (haystack.includes(rawToken) || (stem.length >= 2 && haystack.includes(stem))) {
    return { matched: true, exact: true };
  }
  const maxDist = stem.length >= 7 ? 2 : stem.length >= 4 ? 1 : 0;
  if (maxDist === 0) return { matched: false, exact: false };

  for (const word of hayWords) {
    const wordStem = stripArabicAl(word);
    if (
      levenshteinBounded(rawToken, word, maxDist) <= maxDist ||
      levenshteinBounded(stem, wordStem, maxDist) <= maxDist
    ) {
      return { matched: true, exact: false };
    }
  }
  return { matched: false, exact: false };
}

export function searchAdminEntries(
  rawQuery: string,
  options?: {
    canAccessTab?: (entry: AdminSearchEntry) => boolean;
    limit?: number;
  }
): AdminSearchEntry[] {
  const normQuery = normalizeAdminSearch(rawQuery);
  if (!normQuery) return [];

  const tokens = normQuery.split(' ').filter(Boolean);
  const normQueryStem = tokens.map(stripArabicAl).join(' ');
  const scored: { entry: AdminSearchEntry; score: number }[] = [];

  for (const entry of ADMIN_SEARCH_INDEX) {
    if (options?.canAccessTab && !options.canAccessTab(entry)) {
      continue;
    }

    const titleArNorm = normalizeAdminSearch(entry.titleAr);
    const titleTrNorm = normalizeAdminSearch(entry.titleTr);
    const catArNorm = normalizeAdminSearch(entry.categoryAr);
    const catTrNorm = normalizeAdminSearch(entry.categoryTr);
    const keywordsNorm = entry.keywords.map(normalizeAdminSearch);
    const haystack = [titleArNorm, titleTrNorm, catArNorm, catTrNorm, ...keywordsNorm].join(' ');
    const hayWords = haystack.split(' ').filter(Boolean);

    let matchedTokenCount = 0;
    let exactTokenCount = 0;
    for (const tok of tokens) {
      const res = tokenMatchesHaystack(tok, haystack, hayWords);
      if (res.matched) {
        matchedTokenCount++;
        if (res.exact) exactTokenCount++;
      }
    }

    // Match if all tokens match, OR for multi-word queries at least half the tokens match
    const minRequired = tokens.length <= 1 ? 1 : Math.ceil(tokens.length * 0.5);
    if (matchedTokenCount < minRequired) continue;

    let score = 0;
    if (matchedTokenCount === tokens.length) score += 40;
    score += exactTokenCount * 15 + (matchedTokenCount - exactTokenCount) * 8;

    if (titleArNorm === normQuery || titleTrNorm === normQuery) score += 100;
    else if (titleArNorm.startsWith(normQuery) || titleTrNorm.startsWith(normQuery)) score += 60;
    else if (titleArNorm.includes(normQuery) || titleTrNorm.includes(normQuery) || (normQueryStem && titleArNorm.includes(normQueryStem))) score += 45;

    for (const kw of keywordsNorm) {
      const kwStem = stripArabicAl(kw);
      if (kw === normQuery || kwStem === normQueryStem) score += 50;
      else if (kw.startsWith(normQuery) || (normQueryStem && kwStem.startsWith(normQueryStem))) score += 30;
      else if (kw.includes(normQuery) || (normQueryStem && kw.includes(normQueryStem))) score += 20;
    }

    for (const tok of tokens) {
      const stem = stripArabicAl(tok);
      if (titleArNorm.includes(tok) || titleArNorm.includes(stem) || titleTrNorm.includes(tok)) score += 15;
      if (keywordsNorm.some((kw) => kw.includes(tok) || kw.includes(stem))) score += 10;
    }

    scored.push({ entry, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, options?.limit ?? 12).map((s) => s.entry);
}

export const getEntryLabel = (entry: AdminSearchEntry, lang: Lang): string =>
  lang === 'ar' ? entry.titleAr : entry.titleTr;

export const getEntryCategory = (entry: AdminSearchEntry, lang: Lang): string =>
  lang === 'ar' ? entry.categoryAr : entry.categoryTr;
