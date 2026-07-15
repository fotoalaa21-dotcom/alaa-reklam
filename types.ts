
export type Lang = 'ar' | 'tr';

export interface Variant {
  id: string;
  nameAr: string;
  nameTr: string;
  pricingMode: 'unit' | 'area';
  descAr?: string;
  descTr?: string;
  price?: number; // Price per unit or per m2
}

export interface Product {
  id: string;
  catId: number;
  nameAr: string;
  nameTr: string;
  descAr: string;
  descTr?: string;
  image: string;
  images?: string[]; // Optional array of images for carousel
  pricingMode: 'unit' | 'area';
  note?: string;
  keywords?: string;
  tags?: string | string[];
  variants?: Variant[];
  price?: number; // Base price if no variants, or default price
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
  variantName?: string;
  price: number;
  quantity: number;
  width?: number;
  height?: number;
  area?: number;
  hasBleed?: boolean;
  note?: string;
  image: string;
  fileName?: string; // For uploaded design files
  fileUrl?: string; // For design files uploaded to Firebase Storage
  isCustomizationPending?: boolean; // Flagged when added via Quick Add without customization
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

export type OrderStatus = 'received' | 'review' | 'production' | 'packaging' | 'delivery' | 'delivered';
export type PaymentStatus = 'paid' | 'pending';

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  password?: string;
  address?: string;
  city?: string;
  district?: string;
  neighborhood?: string;
  street?: string;
  buildingNo?: string;
  doorNo?: string;
  industry?: string;
  deliveryType?: string;
  notificationsEnabled?: boolean;
  photoUrl?: string;
  isNewUser?: boolean;
  savedDimensions?: { id: string; label: string; width: number; height: number; notes?: string }[];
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
  date: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  items: CartItem[];
  totalAmount: number;
  note?: string;
  invoiceId?: string;
  invoiceUrl?: string;
  confirmed?: boolean;
  rating?: number;
  reviewText?: string;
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
  isTrendyolPlus?: boolean;
  nicknameAr?: string;
  nicknameTr?: string;
}

export interface SupportMessage {
  id: string;
  senderId: string; // user.id or 'admin'
  senderName: string;
  recipientId: string; // user.id or 'admin' or general
  text: string;
  timestamp: string; // ISO string
  read?: boolean;
}


