export type Lang = 'ar' | 'tr' | 'en';

export interface Variant {
  id: string;
  sku?: string;
  nameAr: string;
  nameTr: string;
  nameEn?: string;
  pricingMode: 'unit' | 'area';
  descAr?: string;
  descTr?: string;
  descEn?: string;
  image?: string;
  price?: number; // Price per unit or per m2 (Selling price)
  costPriceTRY?: number; // Internal secret cost price in TRY (Cheapest / effective)
  costPriceUSD?: number; // Internal secret cost price in USD
  supplier1Name?: string; // Supplier 1 Name (e.g. Toraman / مطبعة الشمال)
  supplier1CostTRY?: number; // Supplier 1 Cost in TRY
  supplier2Name?: string; // Supplier 2 Name (e.g. Turmatsan / مطبعة الجنوب)
  supplier2CostTRY?: number; // Supplier 2 Cost in TRY
  supplier3Name?: string; // Supplier 3 Name (e.g. SENTEZ / مصنع إسطنبول)
  supplier3CostTRY?: number; // Supplier 3 Cost in TRY
  supplierToramanCostTRY?: number; // Specific Cost Toraman
  supplierTurmatsanCostTRY?: number; // Specific Cost Turmatsan
  supplierSentezCostTRY?: number; // Specific Cost Sentez
  supplierVinilturkCostTRY?: number; // Cost Vinilturk TRY
  supplierVinilturkCostUSD?: number; // Cost Vinilturk USD
  supplierPrestijCostTRY?: number; // Cost Prestij TRY
  supplierPrestijCostUSD?: number; // Cost Prestij USD
  supplierTeknobaskiCostTRY?: number; // Cost Teknobaski TRY
  supplierTeknobaskiCostUSD?: number; // Cost Teknobaski USD
  supplierRifCostTRY?: number; // Cost rif (₺)
  supplierRifCostUSD?: number; // Cost rif ($)
  customSuppliers?: { id?: string; name: string; code?: string; url?: string; costTRY?: number; costUSD?: number }[]; // Custom added print houses
  ebat?: string; // Size / Dimensions (e.g. 35x50 cm, A4)
  unitNote?: string;
  material?: string; // Material specs (e.g. كروم ذهبي + LED)
  prepTime?: string;
  productionDuration?: string; // Production duration (e.g. 2-3 أيام عمل)
  specifications?: string | string[]; // Technical specifications (المواصفات الفنية الخاصة بالمنتج)
  fileInstructions?: string | string[]; // File preparation instructions (تعليمات وتجهيز الملفات)
  shippingInfo?: string | string[]; // Production & Shipping information (معلومات الإنتاج والشحن)
  weightKg?: number | string;
  seoTitle?: string;
  seoMetaDesc?: string;
  expandedDescAr?: string;
  expandedDescTr?: string;
  expandedDescEn?: string;
  printType?: string;
  devNotes?: string;
  supplier?: string; // Printing partner / supplier (Admin-only confidential)
  supplierCode?: string; // Supplier / manufacturer item code (Admin-only confidential)
  supplierUrl?: string; // Supplier reference URL for price comparison (Admin-only confidential)
  internalNotes?: string; // Internal shop notes
  designFee?: number; // Custom design fee in TRY
  stock?: number; // Stock count for this variant
  availabilityStatus?: 'available' | 'in_production' | 'out_of_stock'; // ⚡ Available | 🖨️ In Production | ❌ Out of Stock
  pricingTiers?: { minQty?: number; minQuantity?: number; minArea?: number; price: number }[];
  minPrice?: number;
  hasDesignTemplate?: boolean; // تفعيل تحميل قالب التصميم
  enableTemplateDownload?: boolean; // Synchronized toggle for template download
  designTemplateUrl?: string; // رابط قالب التصميم
  subscriptionDays?: number; // مدة الاشتراك بالأيام (7 / 90 / 180 / 365)
  isFreeTrial?: boolean; // متغير تجربة مجانية (0 ₺) يتجاوز بوابة الدفع
}

export interface Product {
  id: string; // SKU / Code
  sku?: string; // Explicit SKU if different from id
  parentSku?: string; // Parent SKU for variants/series
  productType?: 'single' | 'parent' | 'variant' | 'منتج' | 'أب' | 'متغير';
  subCatName?: string; // القسم الفرعي
  catId: number;
  extraCatIds?: number[]; // أقسام إضافية يظهر فيها نفس المنتج تلقائياً بدون تكرار الكود
  sortOrder?: number; // ترتيب العرض الدقيق حسب جدول المنتجات
  nameAr: string;
  nameTr: string;
  nameEn?: string;
  descAr: string;
  descTr?: string;
  descEn?: string;
  expandedDescAr?: string; // الوصف الموسّع والشامل - عربي
  expandedDescTr?: string; // Detailed Product Description - Turkish
  expandedDescEn?: string; // Detailed Product Description - English
  image: string;
  images?: string[]; // Optional array of images for carousel
  aiDraftImage?: string;
  aiImageStatus?: 'pending' | 'approved' | 'rejected';
  pricingMode: 'unit' | 'area';
  note?: string;
  keywords?: string | string[];
  tags?: string | string[];
  variants?: Variant[];
  price?: number; // Base selling price in TRY (Column J)
  oldPrice?: number; // Optional strikethrough compare-at price (only for top-selling / commercial-offer products)
  showDiscountPrice?: boolean; // Explicitly controls whether old strikethrough price is shown on storefront
  costPriceTRY?: number; // Wholesale / Cost price in TRY (Admin-only confidential - Effective lowest cost)
  costPriceUSD?: number; // Wholesale / Cost price in USD (Admin-only confidential)
  supplier1Name?: string; // Supplier 1 Name (e.g. Toraman)
  supplier1CostTRY?: number; // Supplier 1 Cost in TRY
  supplier2Name?: string; // Supplier 2 Name (e.g. Turmatsan)
  supplier2CostTRY?: number; // Supplier 2 Cost in TRY
  supplier3Name?: string; // Supplier 3 Name (e.g. SENTEZ)
  supplier3CostTRY?: number; // Supplier 3 Cost in TRY
  supplierToramanCostTRY?: number; // Specific Cost Toraman
  supplierTurmatsanCostTRY?: number; // Specific Cost Turmatsan
  supplierSentezCostTRY?: number; // Specific Cost Sentez
  supplierVinilturkCostTRY?: number; // Cost Vinilturk TRY
  supplierVinilturkCostUSD?: number; // Cost Vinilturk USD
  supplierPrestijCostTRY?: number; // Cost Prestij TRY
  supplierPrestijCostUSD?: number; // Cost Prestij USD
  supplierTeknobaskiCostTRY?: number; // Cost Teknobaski TRY
  supplierTeknobaskiCostUSD?: number; // Cost Teknobaski USD
  supplierRifCostTRY?: number; // Cost rif (₺)
  supplierRifCostUSD?: number; // Cost rif ($)
  customSuppliers?: { id?: string; name: string; code?: string; url?: string; costTRY?: number; costUSD?: number }[]; // Custom added print houses
  designFee?: number; // Design service fee in TRY (اختيار مع تصميم / بدون تصميم)
  pricingTiers?: { minQty?: number; minQuantity?: number; minArea?: number; price: number }[];
  minPrice?: number;
  ebat?: string; // Size / Dimensions (المقاس)
  unitNote?: string; // Unit note (m², Adet, بالمشروع, باقة شهرية, إلخ)
  material?: string; // Material specifications (المادة والخامة)
  prepTime?: string; // Production / preparation lead time (e.g. 5 أيام, 2 يوم)
  productionDuration?: string; // Explicit Production Duration (مدة الإنتاج - e.g. 2-3 أيام عمل)
  specifications?: string | string[]; // Technical Specifications (المواصفات الفنية)
  fileInstructions?: string | string[]; // File preparation instructions (تعليمات الملفات)
  shippingInfo?: string | string[]; // Production & Shipping information (الإنتاج والشحن)
  weightKg?: number | string; // Weight in kg
  seoTitle?: string; // SEO meta title
  seoMetaDesc?: string; // SEO meta description
  supplier?: string; // Confidential supplier / printing house name (المورد / اسم المطبعة)
  supplierCode?: string; // Confidential supplier product code (كود المنتج لدى المورد)
  supplierUrl?: string; // Confidential supplier URL for price comparison (رابط المورد للمقارنة)
  internalNotes?: string; // Confidential workshop notes & profit margins (ملاحظات داخلية)
  printType?: string; // Print technology type (نوع المطبوعات)
  devNotes?: string; // Developer & API integration notes (ملاحظات برمجة)
  stock?: number; // Stock count if no variants, or total stock
  freeShipping?: boolean; // 📦 Kargo Bedava / شحن مجاني
  hasCoupon?: boolean; // 🏷️ Kuponlu Ürün / منتج عليه كوبون
  isAdvantageous?: boolean; // ⭐⭐ Avantajlı Ürün / منتج مميز واقتصادي
  marketingBadges?: string; // 🏷️ Trendyol / Marketing Badges (منتج ترويجي, تنزيلات خاطفة, خصم سلة)
  isSensitive?: boolean; // 🔒 منتج حساس استراتيجي (محمي من تعديل مدير المحتوى)
  availabilityStatus?: 'available' | 'in_production' | 'out_of_stock'; // ⚡ Available | 🖨️ In Production | ❌ Out of Stock
  hasDesignTemplate?: boolean; // 📄 تفعيل زر تحميل قالب التصميم (PDF / AI / PSD)
  enableTemplateDownload?: boolean; // 📄 اسم حقل مرادف لتفعيل تحميل القالب
  designTemplateUrl?: string; // رابط القالب المخصص للتحميل
  templateUrl?: string; // اختياري: رابط بديل للقالب
  demo_url?: string; // رابط المعاينة التجريبية الحية (Canlı Demo) للخدمات الرقمية
  demoUrl?: string; // مرادف لرابط المعاينة الحية
  salesInfo?: string; // معلومات البيع والحد الأقصى للطلب
  maxOrderLimit?: string | number; // الحد الأقصى للطلب الفوري
  warrantyPolicy?: string; // سياسة الضمان والجودة
  originCountry?: string; // بلد المنشأ (مثال: TR 🇹🇷)
  careInstructions?: string; // تعليمات العناية والمحافظة على المنتج
  safetyInfo?: string; // معلومات السلامة ومواصفات الخامات المعتمدة
  conceptSummary?: string; // ملخص المفهوم والفكرة التسويقية
  materialAndLetterType?: string; // نوع الحروف والخامات المعتمدة
  lightingAndPower?: string; // نوع الإضاءة والتغذية
  mountingAndInstallation?: string; // آلية التركيب والتثبيت
  packagingAndTransit?: string; // آلية التغليف والحماية والشحن
  packagingOptions?: string[]; // خيارات التغليف (كرتين ملصوقين، إلخ)
  finishOptions?: string[]; // خيارات السلفان والتشطيب
  relatedProductSkus?: string[]; // منتجات مقترحة ومرتبطة مختارة
  customFaqs?: { question: string; answer: string }[]; // أسئلة وأجوبة مخصصة للمنتج
  fastDelivery?: boolean; // تسليم سريع خلال 24 ساعة ⚡
  bestSeller?: boolean; // الأكثر مبيعاً 🔥
  localProduction?: boolean; // إنتاج محلي تركي 100% 🇹🇷
  fieldInstallMode?: 'auto' | 'enabled' | 'disabled'; // 🛠️ التحكم بإظهار خدمة التركيب الميداني للمنتج
}

export interface CuratedBundle {
  id: string;
  titleAr: string;
  titleTr: string;
  descAr: string;
  descTr: string;
  badgeAr?: string;
  badgeTr?: string;
  itemsSummaryAr?: string; // مثل (لوحة + أكياس + كروت + فواتير)
  itemsSummaryTr?: string;
  discountPercent?: number; // نسبة الخصم للباقة مثلاً 15%
  bundlePrice?: number; // سعر محدد إجمالي للباقة اختياري
  productsCount: number;
  productSkus: string[]; // المعرفات/الرموز للمنتجات المتضمنة في الباقة
  previewImages: string[]; // 4 صور مصغرة للمنتجات
  isActive: boolean;
  order?: number;
  featured?: boolean;
}

export interface UmbrellaGroup {
  id: string;
  umbrellaId: number;
  nameAr: string;
  nameTr: string;
  nameEn: string;
  shortNameAr: string;
  shortNameTr: string;
  icon: string;
  catIds: number[];
}

export interface Category {
  id: number;
  nameAr: string;
  nameTr: string;
  nameEn?: string;
  icon: string;
  umbrellaId?: number;
  umbrellaNameAr?: string;
  umbrellaNameTr?: string;
}

export interface ContactInfo {
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  instagram: string;
}

export interface ContactMessage {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  subject?: string;
  message: string;
  ip?: string;
  createdAt: string;
  status?: 'unread' | 'read' | 'replied';
}

export interface CartItem {
  id: string;
  productId: string;
  productName: string;
  title?: string;
  titleAr?: string;
  titleTr?: string;
  name?: string;
  nameAr?: string;
  nameTr?: string;
  category?: string;
  categoryNameAr?: string;
  categoryNameTr?: string;
  variantName?: string;
  variantId?: string;
  price: number; 
  unitPrice?: number; 
  totalPrice?: number; 
  quantity: number;
  width?: number;
  height?: number;
  area?: number;
  hasBleed?: boolean;
  note?: string;
  image: string;
  fileName?: string;
  fileUrl?: string; 
  customDesignUrl?: string;
  designFileUrl?: string;
  uploadedFile?: string;
  designFile?: string;
  designNote?: string;
  logoUrl?: string;
  isCustomizationPending?: boolean;
  designOption?: 'upload' | 'request_service';
  designFee?: number;
  basePrice?: number;
  designRequestNotes?: string;
  shopPhotoName?: string;
  shopPhotoUrl?: string;
  pricingMode?: 'unit' | 'area';
  material?: string;
  productionDuration?: string;
  selected?: boolean;
  subscriptionDays?: number;
  isFreeTrial?: boolean;
  expiry_date?: string;
  digitalServiceSku?: string;
}

export interface SmartCalcResult {
  category: 'bags' | 'boxes';
  type: 'Custom' | 'Standard';
  size: string;
  description: string;
  quantity: number;
  price: number;
  w?: number;
  h?: number;
  d?: number;
}

export interface ChatMessage {
  id: string;
  text: string;
  sender: 'user' | 'ai';
  timestamp: Date;
  relatedProductId?: string;
  options?: { text: string; query: string }[];
}

export type OrderStatus = 'received' | 'review' | 'production' | 'packaging' | 'delivery' | 'delivered' | 'cancelled' | 'pending_payment' | 'approved' | 'pending' | 'designing' | 'customer_approval' | 'trial_active';
export type PaymentStatus = 
  | 'pending'
  | 'processing'
  | 'authorized'
  | 'paid'
  | 'deposit_paid'
  | 'partially_paid'
  | 'free_trial'
  | 'failed'
  | 'cancelled'
  | 'refunded'
  | 'partially_refunded';

export interface User {
  id: string;
  name: string;
  displayName?: string;
  lastName?: string;
  email: string;
  phone: string;
  address?: string;
  city?: string;
  region?: string;
  district?: string;
  neighborhood?: string;
  street?: string;
  buildingNo?: string;
  doorNo?: string;
  industry?: string;
  invoiceType?: 'individual' | 'commercial';
  deliveryType?: string;
  notificationsEnabled?: boolean;
  photoUrl?: string;
  isNewUser?: boolean;
  isAdmin?: boolean;
  savedDimensions?: { id: string; label: string; width: number; height: number; notes?: string }[];
  loyaltyPoints?: number;
  points?: number;
  walletBalance?: number;
  isWhiteSeller?: boolean;
  whiteSellerStoreName?: string;
  taxId?: string;
  role?: string;
  permissions?: ('orders.read' | 'orders.update' | 'products.read' | 'products.write' | 'finance.read' | 'finance.write' | 'users.read' | 'users.write' | 'settings.write')[];
  createdAt?: string;
  whiteSellerLogoUrl?: string;
  whiteSellerDiscountRate?: number;
  whiteSellerBlindShipping?: boolean;
  detectedIp?: string;
  detectedCity?: string;
  detectedRegion?: string;
  detectedCountry?: string;
  detectedPostal?: string;
  locationLastDetectedAt?: string;
}

export interface Invoice {
  id: string;
  orderId: string;
  date: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  items: CartItem[];
  totalAmount: number;
  paymentStatus: PaymentStatus;
}

export interface Order {
  id: string;
  userId?: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  city?: string;
  district?: string;
  neighborhood?: string;
  street?: string;
  buildingNo?: string;
  doorNo?: string;
  detailedAddress?: string;
  shippingAddress?: string;
  addressLine?: string;
  address?: string;
  paymentMethod?: string;
  date: string;
  createdAt?: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  items: CartItem[];
  totalAmount: number;
  total?: number;
  totalPrice?: number;
  subtotal?: number;
  discountAmount?: number;
  deliveryFee?: number;
  pointsDiscount?: number;
  couponCode?: string;
  appliedCoupon?: string;
  settlementCurrency?: 'TRY';
  displayCurrency?: 'TRY' | 'USD' | 'EUR' | 'SYP';
  displayExchangeRate?: number;
  displayTotalAmount?: number;
  designFile?: string;
  note?: string;
  notes?: string;
  invoiceId?: string;
  invoiceUrl?: string;
  confirmed?: boolean;
  rating?: number;
  reviewText?: string;
  shippingCarrier?: 'Aras' | 'Yurtiçi' | 'MNG' | 'PTT' | 'Internal' | 'Internal/Driver' | 'Driver';
  trackingNumber?: string;
  driverName?: string;
  liveLocation?: {
    lat: number;
    lng: number;
    lastUpdated: string;
  };
  driverArrived?: boolean;
  signatureImage?: string;
  customerConfirmedReceipt?: boolean;
  customerReportedIssue?: boolean | string;
  feedbackComment?: string;
  ratingSubmittedAt?: string;
  issueReportedAt?: string;
  proofDesignUrl?: string;
  proofDesignName?: string;
  proofDesignStatus?: 'pending_proof' | 'proof_uploaded' | 'approved' | 'revision_requested' | 'pending';
  proofDesignNote?: string;
  proofUploadedAt?: string;
  customerProofFeedback?: string;
  designServiceRequested?: boolean;
  designRequirementsNote?: string;
  designReferenceFiles?: string[];
  unreadStatusChangeNotification?: boolean;
  isGuest?: boolean;
  idempotencyKey?: string;
  trackingToken?: string;
  spinWheelUsed?: boolean;
  paidAmount?: number;
  remainingBalance?: number;
  expiry_date?: string; // تاريخ انتهاء الاشتراك السحابي (YYYY-MM-DD) لربط القفل التلقائي مستقبلاً
  subscriptionDays?: number;
  isFreeTrial?: boolean;
  subscriptionStatus?: 'trial' | 'active' | 'expired' | 'locked';
  digitalServiceSku?: string;
  paymentHistory?: Array<{
    id: string;
    amount: number;
    paymentMethod: string;
    refNumber?: string;
    notes?: string;
    date: string;
    recordedBy?: string;
  }>;
  needsStockReview?: boolean;
  selectedBankAccountSnapshot?: {
    id?: string;
    bankName: string;
    accountHolder: string;
    iban: string;
    currency: string;
    enabled?: boolean;
    sortOrder?: number;
  };
  paymentProviderRef?: string;
}

export interface BankAccountConfig {
  id: string;
  bankName: string;
  accountHolder: string;
  iban: string;
  swiftCode?: string;
  branchInfo?: string;
  currency: 'TRY' | 'USD' | 'EUR';
  enabled: boolean;
  isActive?: boolean;
  sortOrder: number;
  notesAr?: string;
  notesTr?: string;
}

export interface WesternUnionConfig {
  enabled: boolean;
  recipientName: string;
  country: string;
  city: string;
  idNumber?: string;
  phone?: string;
  notesAr?: string;
  notesTr?: string;
}

export interface PaymentPublicConfig {
  bankTransfer: {
    enabled: boolean;
    accounts: BankAccountConfig[];
    instructionsAr?: string;
    instructionsTr?: string;
  };
  westernUnion: WesternUnionConfig;
  cashOnDelivery: {
    enabled: boolean;
    additionalFee: number;
  };
  activeProvider: 'none' | 'iyzico' | 'paytr' | 'stripe';
  providerReady: boolean;
  providerMode: 'sandbox' | 'live';
  mode?: 'sandbox' | 'live';
  lastTestedAt?: string;
}

export interface TokenizedPaymentMethod {
  id: string;
  provider: 'iyzico' | 'paytr' | 'stripe';
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
  createdAt: string;
}

export interface SupportMessage {
  id: string;
  userId: string;
  senderId: string;
  senderName: string;
  userName?: string;
  recipientId: string;
  text: string;
  message?: string;
  timestamp: string;
  createdAt?: string;
  read?: boolean;
}

export interface ActivityLog {
  id: string;
  adminEmail?: string;
  userName?: string;
  actionType?: 'order_status_update' | 'order_shipping_update' | 'order_payment_toggle' | 'product_price_update' | 'product_create' | 'product_delete' | 'mock_order_create' | string;
  type?: string;
  details?: string;
  detailsAr?: string;
  detailsTr?: string;
  timestamp: string;
  targetId?: string;
}

export interface OrderAuditLog {
  id: string;
  orderId: string;
  action: string;
  changedBy: string;
  oldValue: string;
  newValue: string;
  timestamp: string;
  ipAddress?: string;
  requestId?: string;
  note?: string;
}

export interface SharedCollection {
  id: string;
  name: string;
  creatorName: string;
  creatorId?: string;
  items: CartItem[];
  createdAt: string;
  totalAmount: number;
}

export interface PortfolioItem {
  id: string;
  titleAr: string;
  titleTr: string;
  descAr?: string;
  descTr?: string;
  imageUrl: string;
  category: 'signage' | 'printing' | 'vehicles' | 'gifts' | 'packaging' | 'other';
  tags?: string[];
  featured?: boolean;
  clientName?: string;
  createdAt?: string;
  relatedProductId?: string;
  sortOrder?: number;
  imageRotation?: 0 | 90 | 180 | 270;
  imageFlipX?: boolean;
  imageFlipY?: boolean;
}

export interface SearchLogItem {
  id: string;
  query: string;
  resultCount: number;
  resultsCount?: number;
  timestamp: string;
  userId?: string;
  userName?: string;
}

export interface Coupon {
  id?: string;
  code: string;
  discountPercent: number;
  discountType?: 'fixed' | 'percent';
  discountAmount?: number;
  isActive: boolean;
  expiryDate?: string;
  minOrderAmount?: number;
  createdDate?: string;
  scope?: 'general' | 'product_group';
  applicableProductIds?: string[];
  applicableCategoryIds?: number[];
  titleAr?: string;
  titleTr?: string;
  descriptionAr?: string;
  descriptionTr?: string;
  badgeAr?: string;
  badgeTr?: string;
  bannerTheme?: 'orange' | 'purple' | 'blue' | 'emerald' | 'amber';
  bannerImage?: string;
  isSavedInWallet?: boolean;
  usedCount?: number;
  usageLimit?: number;
  perUserLimit?: number;
  userId?: string;
  usedBy?: Record<string, number>;
}

export interface UserBehaviorLog {
  id?: string;
  userId?: string;
  productId?: string;
  catId?: number;
  action: 'view' | 'search' | 'add_to_cart' | 'favorite' | 'order';
  query?: string;
  durationMs?: number;
  timestamp: number;
}

export interface UserProfileInterest {
  categoryScores: Record<number, number>;
  keywordScores: Record<string, number>;
  viewedProductIds: string[];
  favoriteProductIds: string[];
  cartProductIds: string[];
  orderedProductIds: string[];
  lastUpdated: number;
}

export interface Complaint {
  id: string;
  userId: string;
  orderId: string;
  orderNumber: string;
  customerEmail: string;
  customerName: string;
  userName?: string;
  userPhone?: string;
  subject: string;
  message: string;
  details?: string;
  status: 'open' | 'in_progress' | 'resolved';
  createdAt: string;
  adminReply?: string;
  adminReplyAt?: string;
}

export interface SpinWheelPrize {
  id: string;
  discountAmount: number;
  probability: number;
  minOrderValue: number;
  label: string;
}

export interface SpinWheelConfig {
  enabledAfterLogin: boolean;
  enabledAfterPurchase: boolean;
  spinsAllowedPerPeriod: number;
  periodInDays: number;
  prizes: SpinWheelPrize[];
}

export interface SpinWheelRecord {
  id?: string;
  userId: string;
  timestamp: string;
  prizeId: string;
  couponCode: string;
  triggerType?: 'afterLogin' | 'afterPurchase';
}

export interface SiteHeroShowcaseCard {
  id: string;
  imageUrl: string;
  titleAr: string;
  titleTr: string;
  descAr: string;
  descTr: string;
  targetCatId?: number;
  linkPage?: string;
}

export interface SiteQuickCategoryItem {
  id: string;
  titleAr: string;
  titleTr: string;
  titleEn?: string;
  targetCatId: number;
  customImageUrl?: string;
  isActive?: boolean;
}

export interface SiteHeroConfig {
  siteLogoUrl?: string;
  seasonalAutoMode?: boolean;
  seasonalMode?: string;
  topBadgeAr?: string;
  topBadgeTr?: string;
  topAnnouncementAr?: string;
  topAnnouncementTr?: string;
  topLinkTextAr?: string;
  topLinkTextTr?: string;
  taglineAr?: string;
  taglineTr?: string;
  titleAr?: string;
  titleTr?: string;
  titleGradientAr?: string;
  titleGradientTr?: string;
  subtitleAr?: string;
  subtitleTr?: string;
  primaryButtonTextAr?: string;
  primaryButtonTextTr?: string;
  secondaryButtonTextAr?: string;
  secondaryButtonTextTr?: string;
  bgImageUrl?: string;
  stat1Value?: string;
  stat1LabelAr?: string;
  stat1LabelTr?: string;
  stat2Value?: string;
  stat2LabelAr?: string;
  stat2LabelTr?: string;
  stat3Value?: string;
  stat3LabelAr?: string;
  stat3LabelTr?: string;
  showcaseCards?: SiteHeroShowcaseCard[];
}

export interface SiteBannerItem {
  id: string;
  titleAr: string;
  titleTr: string;
  subtitleAr?: string;
  subtitleTr?: string;
  imageUrl?: string;
  linkUrl?: string;
  buttonTextAr?: string;
  buttonTextTr?: string;
  badgeAr?: string;
  badgeTr?: string;
  isActive: boolean;
  theme?: 'orange' | 'blue' | 'amber' | 'emerald' | 'purple';
}

export interface SitePromoConfig {
  summerOfferActive?: boolean;
  summerOfferTitleAr?: string;
  summerOfferTitleTr?: string;
  summerOfferTextAr?: string;
  summerOfferTextTr?: string;
  summerOfferDiscount?: string;
  ctaBannerTitleAr?: string;
  ctaBannerTitleTr?: string;
  ctaBannerSubtitleAr?: string;
  ctaBannerSubtitleTr?: string;
  ctaBannerButtonTextAr?: string;
  ctaBannerButtonTextTr?: string;
  ctaBannerPhone?: string;
  banners?: SiteBannerItem[];
}

export interface SitePartnerItem {
  id: string;
  name: string;
  logoUrl: string;
  websiteUrl?: string;
  order?: number;
}

export interface SiteMostRequestedItem {
  id: string;
  titleAr: string;
  titleTr: string;
  categoryNameAr?: string;
  categoryNameTr?: string;
  imageUrl: string;
  badgeAr?: string;
  badgeTr?: string;
  price?: string;
  linkUrl?: string;
}

export interface SitePortfolioItemCMS {
  id: string;
  titleAr: string;
  titleTr: string;
  categoryAr: string;
  categoryTr: string;
  imageUrl: string;
  descAr?: string;
  descTr?: string;
}

export interface SiteJourneyStep {
  id: string;
  stepNumber: string;
  titleAr: string;
  titleTr: string;
  descAr: string;
  descTr: string;
  icon: string;
}

export interface SiteTestimonialItem {
  id: string;
  name: string;
  role: string;
  textAr: string;
  textTr: string;
  stars: number;
  avatarUrl?: string;
}

export interface SiteFooterSocialConfig {
  quickLinksTitleAr?: string;
  quickLinksTitleTr?: string;
  aboutTextAr?: string;
  aboutTextTr?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  address?: string;
  mapsUrl?: string;
  facebookUrl?: string;
  instagramUrl?: string;
  tiktokUrl?: string;
}

export interface SiteStatisticsConfig {
  enabled?: boolean;
  stats: {
    id: string;
    number: string;
    labelAr: string;
    labelTr: string;
    icon: string;
    color?: string;
  }[];
}

export interface SiteFAQItem {
  id: string;
  qAr: string;
  qTr: string;
  aAr: string;
  aTr: string;
}

export interface SiteLegalDocItem {
  titleAr?: string;
  titleTr?: string;
  contentAr?: string;
  contentTr?: string;
}

export interface SiteLegalDocsConfig {
  privacy?: SiteLegalDocItem;
  terms?: SiteLegalDocItem;
  sales?: SiteLegalDocItem;
  pre?: SiteLegalDocItem;
  return?: SiteLegalDocItem;
  kvkk?: SiteLegalDocItem;
  delivery?: SiteLegalDocItem;
}

export interface SubsiteConnectionItem {
  id: string;
  name: string;
  domain: string;
  type: 'qr_menu' | 'b2b_portal' | 'sub_store' | 'agency' | 'custom';
  apiKey: string;
  status: 'active' | 'paused' | 'testing' | 'disabled';
  allowLoginSync: boolean;
  allowOrderSync: boolean;
  allowStockSync: boolean;
  notes?: string;
  lastPingAt?: string;
  totalSyncedOrders?: number;
  totalSyncedUsers?: number;
  createdAt: string;
}

export interface SubsiteSyncConfig {
  syncApiKey: string;
  parentSiteUrl: string;
  autoDetectParentUrl: boolean;
  environmentMode: 'auto' | 'development' | 'preview' | 'production';
  enableLoginSync: boolean;
  enableOrderSync: boolean;
  enableStockSync: boolean;
  allowedOrigins: string[];
  subsites: SubsiteConnectionItem[];
  webhookEndpoint: string;
  tokenExpiryHours: number;
  keyLastRotatedAt?: string;
  lastUpdated?: string;
  updatedBy?: string;
}

export interface SubSiteConnection {
  id: string;
  name: string;
  url: string;
  type: 'qr_menu' | 'sub_store' | 'b2b_portal' | 'pos_branch' | 'affiliate';
  apiKey: string;
  status: 'active' | 'inactive' | 'syncing';
  lastSyncAt?: string;
  syncProducts: boolean;
  syncOrders: boolean;
  syncPricing: boolean;
  notes?: string;
}

export interface MasterSystemSettings {
  siteNameAr: string;
  siteNameTr: string;
  siteSloganAr: string;
  siteSloganTr: string;
  contactPhone: string;
  contactWhatsapp: string;
  contactEmail: string;
  addressAr: string;
  addressTr: string;
  taxOffice?: string;
  taxNumber?: string;
  legalName?: string;
  currency: string;
  taxRatePercent: number;
  flatShippingFee: number;
  freeShippingThreshold: number;
  maintenanceMode: boolean;
  maintenanceMessageAr?: string;
  maintenanceMessageTr?: string;
  subSites: SubSiteConnection[];
  saasSecretKey: string;
  webhookEndpoint: string;
  autoSyncOrdersAcrossSites: boolean;
  autoSyncStockAcrossSites: boolean;
  googleSheets: {
    enabled: boolean;
    sheetId: string;
    autoSyncOnNewOrder: boolean;
    lastSyncTime?: string;
  };
  vapiVoice: {
    enabled: boolean;
    publicKey: string;
    assistantId: string;
    language: 'ar' | 'tr' | 'en';
  };
  analytics: {
    gaMeasurementId: string;
    fbPixelId: string;
    googleSiteVerification?: string;
  };
  aiConfig: {
    enabled: boolean;
    assistantName: string;
    welcomeMessageAr?: string;
    welcomeMessageTr?: string;
  };
  alertSettings: {
    soundEnabled: boolean;
    soundVolume: number;
    emailAlertsEnabled: boolean;
    whatsappAlertsEnabled: boolean;
    pushAlertsEnabled: boolean;
  };
  paymentGateways: {
    iyzico: {
      enabled: boolean;
      apiKey: string;
      secretKey?: string;
      baseUrl: string;
      sandboxMode: boolean;
    };
    stripe: {
      enabled: boolean;
      publishableKey: string;
      secretKey?: string;
      webhookSecret: string;
      testMode: boolean;
    };
    paytr: {
      enabled: boolean;
      merchantId: string;
      merchantKey: string;
      merchantSalt: string;
      testMode: boolean;
    };
    bankTransfer: {
      enabled: boolean;
      bankName: string;
      accountHolder: string;
      iban: string;
      notesAr?: string;
      notesTr?: string;
      bankAccounts?: Array<{
        id: string;
        bankName: string;
        accountHolder: string;
        iban: string;
        currency?: string;
        branchCode?: string;
        notesAr?: string;
        notesTr?: string;
        isPrimary?: boolean;
      }>;
    };
    cashOnDelivery: {
      enabled: boolean;
      additionalFee: number;
    };
  };
  printerSettings?: {
    thermalWidth?: '80mm' | '58mm' | 'A4' | 'A5';
    autoPrintOnPosSale?: boolean;
    autoPrintOnOrderReady?: boolean;
    showQrCodeOnReceipt?: boolean;
    showTaxDetailsOnReceipt?: boolean;
    showDepositAndBalanceOnReceipt?: boolean;
    receiptHeaderTitleAr?: string;
    receiptHeaderTitleTr?: string;
    receiptFooterTextAr?: string;
    receiptFooterTextTr?: string;
  };
  customApiKeys: Array<{
    id: string;
    name: string;
    serviceName: string;
    keyValue: string;
    secretValue?: string;
    description?: string;
    status: 'active' | 'inactive';
    createdAt: string;
  }>;
}

export interface RecommendationWidgetConfig {
  id: string; // 'most_requested' | 'similar_products' | 'inspired_by_interests' | 'shoppers_also_viewed' | 'curated_bundles'
  enabled: boolean;
  titleAr: string;
  titleTr: string;
  subtitleAr?: string;
  subtitleTr?: string;
  maxDisplayCount?: number;
  selectionMode?: 'auto' | 'custom_skus';
  customSkus?: string[];
}

export interface RecommendationsControlConfig {
  mostRequested: RecommendationWidgetConfig;
  similarProducts: RecommendationWidgetConfig;
  inspiredByInterests: RecommendationWidgetConfig;
  shoppersAlsoViewed: RecommendationWidgetConfig;
  curatedBundles: RecommendationWidgetConfig;
}

export interface SiteConfig {
  hero: SiteHeroConfig;
  quickCategories?: SiteQuickCategoryItem[];
  promos: SitePromoConfig;
  stats: SiteStatisticsConfig;
  partners?: SitePartnerItem[] | any;
  recommendationsControl?: RecommendationsControlConfig;
  mostRequested?: {
    titleAr?: string;
    titleTr?: string;
    subtitleAr?: string;
    subtitleTr?: string;
    items?: SiteMostRequestedItem[];
  } | any;
  portfolio?: {
    titleAr?: string;
    titleTr?: string;
    subtitleAr?: string;
    subtitleTr?: string;
    items?: SitePortfolioItemCMS[];
  } | any;
  journey?: {
    titleAr?: string;
    titleTr?: string;
    subtitleAr?: string;
    subtitleTr?: string;
    steps?: SiteJourneyStep[];
  } | any;
  customerJourney?: any;
  testimonials?: {
    titleAr?: string;
    titleTr?: string;
    subtitleAr?: string;
    subtitleTr?: string;
    badgeAr?: string;
    badgeTr?: string;
    headingAr?: string;
    headingTr?: string;
    items?: SiteTestimonialItem[] | any;
  } | any;
  faq?: {
    titleAr?: string;
    titleTr?: string;
    subtitleAr?: string;
    subtitleTr?: string;
    items?: SiteFAQItem[];
  };
  legalDocs?: SiteLegalDocsConfig;
  footer?: any;
  contactInfo?: any;
  footerSocial?: SiteFooterSocialConfig;
  paymentPublic?: PaymentPublicConfig;
  systemSettings?: MasterSystemSettings | any;
  subsiteSyncSettings?: SubsiteSyncConfig;
  lastUpdated?: string;
  updatedBy?: string;
}

export type AdminRole = 
  | 'super_admin'
  | 'cashier'
  | 'sales'
  | 'production'
  | 'finance'
  | 'support'
  | 'content_manager'
  | 'warehouse'
  | 'viewer';

export type EmployeeRole = AdminRole | 'Admin' | 'Designer' | 'Printer' | 'Sales' | 'Cashier' | 'admin' | 'designer' | 'printer' | 'sales' | 'cashier';

export interface Employee {
  id: string;
  name: string;
  email: string;
  phone?: string;
  telegramChatId?: string;
  role: EmployeeRole;
  department?: string;
  isActive: boolean;
  notes?: string;
  createdAt?: string;
  permissions?: string[];
}

export interface SystemLog {
  id: string;
  type: 'critical_error' | 'unhandled_rejection' | 'global_error' | 'api_error' | 'react_error' | 'page_404' | 'firebase_error' | 'server_error';
  message: string;
  friendlyMessage?: string;
  errorName?: string;
  stack?: string;
  componentStack?: string;
  url: string;
  pathname?: string;
  userAgent: string;
  userId?: string;
  userEmail?: string;
  userName?: string;
  timestamp: string;
  resolved?: boolean;
  metadata?: Record<string, any>;
}

export interface ApiVaultConfig {
  lastUpdated?: string;
  updatedBy?: string;
  googleMaps: {
    apiKey: string;
    enabled: boolean;
  };
  vapiVoice: {
    enabled: boolean;
    publicKey: string;
    assistantId: string;
    language: 'ar' | 'tr';
  };
  firebase: {
    projectId: string;
    apiKey: string;
    appId: string;
    authDomain: string;
    storageBucket: string;
    messagingSenderId: string;
    measurementId: string;
    oAuthClientId?: string;
  };
  cloudinary: {
    cloudName: string;
    apiKey: string;
    apiSecret?: string;
    enabled: boolean;
  };
  analytics: {
    fbPixelId: string;
    gaMeasurementId: string;
    enabled: boolean;
  };
  resend?: {
    apiKey?: string;
    fromEmail?: string;
    enabled?: boolean;
  };
  saasMaster?: {
    secretKey?: string;
    webhookUrl?: string;
    enabled?: boolean;
  };
  gemini?: {
    apiKey?: string;
    enabled?: boolean;
  };
}
