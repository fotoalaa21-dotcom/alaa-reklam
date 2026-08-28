
export type Lang = 'ar' | 'tr';

export interface Variant {
  id: string;
  sku?: string;
  nameAr: string;
  nameTr: string;
  pricingMode: 'unit' | 'area';
  descAr?: string;
  descTr?: string;
  image?: string;
  price?: number; // Price per unit or per m2 (Selling price)
  costPriceTRY?: number; // Internal secret cost price in TRY
  costPriceUSD?: number; // Internal secret cost price in USD
  ebat?: string; // Size / Dimensions (e.g. 35x50 cm, A4)
  unitNote?: string;
  material?: string; // Material specs (e.g. كروم ذهبي + LED)
  prepTime?: string;
  weightKg?: number | string;
  seoTitle?: string;
  supplier?: string; // Printing partner / supplier
  internalNotes?: string; // Internal shop notes
  designFee?: number; // Custom design fee in TRY
  stock?: number; // Stock count for this variant
}

export interface Product {
  id: string; // SKU / Code
  sku?: string; // Explicit SKU if different from id
  parentSku?: string; // Parent SKU for variants/series
  productType?: 'single' | 'parent' | 'variant' | 'منتج' | 'أب' | 'متغير';
  subCatName?: string; // القسم الفرعي
  catId: number;
  nameAr: string;
  nameTr: string;
  descAr: string;
  descTr?: string;
  image: string;
  images?: string[]; // Optional array of images for carousel
  aiDraftImage?: string;
  aiImageStatus?: 'pending' | 'approved' | 'rejected';
  pricingMode: 'unit' | 'area';
  note?: string;
  keywords?: string | string[];
  tags?: string | string[];
  variants?: Variant[];
  price?: number; // Base selling price in TRY
  costPriceTRY?: number; // Wholesale / Cost price in TRY (Admin-only confidential)
  costPriceUSD?: number; // Wholesale / Cost price in USD (Admin-only confidential)
  designFee?: number; // Design service fee in TRY (اختيار مع تصميم / بدون تصميم)
  ebat?: string; // Size / Dimensions (المقاس)
  unitNote?: string; // Unit note (m², Adet, بالمشروع, باقة شهرية, إلخ)
  material?: string; // Material specifications (المادة والخامة)
  prepTime?: string; // Production / preparation lead time (e.g. 5 أيام, 2 يوم)
  weightKg?: number | string; // Weight in kg
  seoTitle?: string; // SEO meta title
  supplier?: string; // Confidential supplier / printing house name (المورد / اسم المطبعة)
  internalNotes?: string; // Confidential workshop notes & profit margins (ملاحظات داخلية)
  stock?: number; // Stock count if no variants, or total stock
}

export interface Category {
  id: number;
  nameAr: string;
  nameTr: string;
  icon: string;
}

export interface ContactInfo {
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  instagram: string;
}

export interface CartItem {
  id: string;
  productId: string;
  productName: string;
  title?: string;
  titleAr?: string;
  titleTr?: string;
  nameAr?: string;
  nameTr?: string;
  variantName?: string;
  price: number;
  totalPrice?: number;
  quantity: number;
  width?: number;
  height?: number;
  area?: number;
  hasBleed?: boolean;
  note?: string;
  image: string;
  fileName?: string; // For uploaded design files
  fileUrl?: string; // For design files uploaded to Firebase Storage
  customDesignUrl?: string;
  designFileUrl?: string;
  isCustomizationPending?: boolean; // Flagged when added via Quick Add without customization
  designOption?: 'upload' | 'request_service';
  designFee?: number; // Added design service fee amount in TRY
  basePrice?: number; // Base product printing price before design fee
  designRequestNotes?: string;
  shopPhotoName?: string;
  shopPhotoUrl?: string;
  selected?: boolean;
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

export type OrderStatus = 'received' | 'review' | 'production' | 'packaging' | 'delivery' | 'delivered' | 'cancelled' | 'pending_payment' | 'approved' | 'pending' | 'designing' | 'customer_approval';
export type PaymentStatus = 'paid' | 'pending';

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
  walletBalance?: number;
  isWhiteSeller?: boolean;
  whiteSellerStoreName?: string;
  taxId?: string;
  role?: string;
  createdAt?: string;
  whiteSellerLogoUrl?: string;
  whiteSellerDiscountRate?: number;
  whiteSellerBlindShipping?: boolean;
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
  paymentMethod?: string;
  date: string;
  createdAt?: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  items: CartItem[];
  totalAmount: number;
  totalPrice?: number;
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
  customerReportedIssue?: boolean;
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
}

export interface SavedCard {
  id: string;
  userId: string;
  cardHolder: string;
  cardNumber: string;
  expiry: string;
  cvv: string;
  bankNameAr: string;
  bankNameTr: string;
  cardType: 'visa' | 'mastercard';
  isAlaaPlus?: boolean;
  isAlaaReklamPro?: boolean;
  nicknameAr?: string;
  nicknameTr?: string;
}

export interface SupportMessage {
  id: string;
  senderId: string; // user.id or 'admin'
  senderName: string;
  userName?: string;
  recipientId: string; // user.id or 'admin' or general
  text: string;
  message?: string;
  timestamp: string; // ISO string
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
  timestamp: string; // ISO string
  targetId?: string;  // e.g. orderId or productId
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
}

export interface SearchLogItem {
  id: string;
  query: string;
  resultCount: number;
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

  // Advanced Group Discount & Wallet fields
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
  categoryScores: Record<number, number>; // catId -> weighted score
  keywordScores: Record<string, number>;  // keyword -> weighted score
  viewedProductIds: string[];
  favoriteProductIds: string[];
  cartProductIds: string[];
  orderedProductIds: string[];
  lastUpdated: number;
}

export interface Complaint {
  id: string;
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
  probability: number; // 0 to 100, sum of all prizes = 100
  minOrderValue: number;
  label: string;
}

export interface SpinWheelConfig {
  enabledAfterLogin: boolean;
  enabledAfterPurchase: boolean;
  spinsAllowedPerPeriod: number;
  periodInDays: number; // e.g., 1 for daily or 999999 for lifetime once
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






