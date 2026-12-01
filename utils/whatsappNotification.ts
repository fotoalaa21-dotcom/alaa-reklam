import { Order, OrderStatus } from "../types";
import { getCompanyProfile } from "./companyProfile";

export interface WhatsAppNotificationPayload {
  recipientPhone: string;
  customerName: string;
  orderId: string;
  newStatus: OrderStatus | string;
  previousStatus?: OrderStatus | string;
  trackingNumber?: string;
  shippingCarrier?: string;
  lang?: 'ar' | 'tr';
  totalAmount?: number;
  itemsSummary?: string;
  storeUrl?: string;
  trackingToken?: string;
}

/**
 * Standard status titles in Arabic
 */
export const ORDER_STATUS_NAMES_AR: Record<string, string> = {
  received: 'تم استلام طلبكم وهو قيد التدقيق',
  review: 'قيد تدقيق التصميم وتجهيز الملفات',
  production: 'بدء الإنتاج والطباعة الفعلية 🏭',
  packaging: 'التغليف والتجهيز للشحن 📦',
  delivery: 'تم الشحن وهو في طريقه إليكم 🚚',
  delivered: 'تم التسليم بنجاح للعميل 🎉',
  pending: 'قيد الانتظار والمعالجة',
  approved: 'تمت الموافقة والاعتماد',
  cancelled: 'تم إلغاء الطلب ❌',
  pending_payment: 'بانتظار تأكيد الدفع 💳'
};

/**
 * Standard status titles in Turkish
 */
export const ORDER_STATUS_NAMES_TR: Record<string, string> = {
  received: 'Siparişiniz alındı ve incelemede',
  review: 'Tasarım ve grafik hazırlık aşamasında',
  production: 'Üretime ve baskıya başlandı 🏭',
  packaging: 'Paketlendi ve sevkiyata hazırlanıyor 📦',
  delivery: 'Kargoya verildi ve yolda 🚚',
  delivered: 'Başarıyla teslim edildi 🎉',
  pending: 'Beklemede ve işleme alınıyor',
  approved: 'Onaylandı',
  cancelled: 'İptal edildi ❌',
  pending_payment: 'Ödeme bekleniyor 💳'
};

/**
 * Cleans phone number to international E.164 without '+' for WhatsApp API and wa.me links
 * e.g., '05xx xxx xx xx' -> '905xxxxxxxxx'
 * '+90 5xx xxx xx xx' -> '905xxxxxxxxx'
 */
export function sanitizePhoneNumberForWhatsApp(phone: string): string {
  if (!phone) return '';
  let clean = phone.replace(/[^\d]/g, '');

  // Turkish mobile starting with 05xx
  if (clean.startsWith('05') && clean.length === 11) {
    clean = '9' + clean; // becomes 905xxxxxxxxx
  } else if (clean.startsWith('5') && clean.length === 10) {
    clean = '90' + clean; // becomes 905xxxxxxxxx
  }

  return clean;
}

/**
 * Formats WhatsApp order notification message in Arabic or Turkish
 */
export function buildWhatsAppStatusMessage(payload: WhatsAppNotificationPayload): string {
  const isAr = payload.lang !== 'tr';
  const cleanOrderId = String(payload.orderId || '').replace('#', '').trim();
  const customerName = (payload.customerName || '').trim() || (isAr ? 'عميلنا العزيز' : 'Değerli Müşterimiz');
  const statusName = isAr
    ? (ORDER_STATUS_NAMES_AR[payload.newStatus] || payload.newStatus)
    : (ORDER_STATUS_NAMES_TR[payload.newStatus] || payload.newStatus);
  const storeUrl = payload.storeUrl || 'https://alaa-reklam.com';
  const trackingUrl = payload.trackingToken
    ? `${storeUrl}/?track=${cleanOrderId}&token=${encodeURIComponent(payload.trackingToken)}`
    : `${storeUrl}/?track=${cleanOrderId}`;

  const company = getCompanyProfile();

  if (isAr) {
    let msg = `✨ *مرحباً بك عزيزنا ${customerName}*\n`;
    msg += `تحية طيبة من شركة *Alâ Reklam* للدعاية والإعلان والطباعة 🌟\n\n`;
    msg += `📌 *تحديث فوري لحالة طلبك رقم (#${cleanOrderId}):*\n`;
    msg += `🔹 *الحالة الحالية:* ${statusName}\n`;

    if (payload.itemsSummary) {
      msg += `📦 *المنتجات:* ${payload.itemsSummary}\n`;
    }

    if (payload.totalAmount) {
      msg += `💰 *إجمالي الطلب:* ${payload.totalAmount.toLocaleString('en-US')} TL\n`;
    }

    if (payload.newStatus === 'delivery' || payload.newStatus === 'delivered') {
      if (payload.trackingNumber) {
        msg += `🚚 *رقم بوليصة التتبع:* ${payload.trackingNumber}\n`;
      }
      if (payload.shippingCarrier) {
        msg += `🏢 *شركة الشحن:* ${payload.shippingCarrier}\n`;
      }
    }

    msg += `\n🔗 *لمتابعة تفاصيل الطلب والتصميم مباشرة:*\n${trackingUrl}\n\n`;
    msg += `💬 لأي استفسار أو تعديل، يمكنك الرد على هذه الرسالة مباشرة أو التواصل مع خدمة العملاء:\n${company.phone}\n\n`;
    msg += `*Alâ Reklam - نسعد دائماً بخدمتكم!* ✨`;

    return msg;
  } else {
    let msg = `✨ *Merhaba Sayın ${customerName}*\n`;
    msg += `*Alâ Reklam* Reklam ve Dijital Baskı Merkezi'nden iyi günler dileriz 🌟\n\n`;
    msg += `📌 *#${cleanOrderId} Numaralı Siparişiniz Güncellendi:*\n`;
    msg += `🔹 *Yeni Durum:* ${statusName}\n`;

    if (payload.itemsSummary) {
      msg += `📦 *Ürünler:* ${payload.itemsSummary}\n`;
    }

    if (payload.totalAmount) {
      msg += `💰 *Toplam Tutar:* ${payload.totalAmount.toLocaleString('en-US')} TL\n`;
    }

    if (payload.newStatus === 'delivery' || payload.newStatus === 'delivered') {
      if (payload.trackingNumber) {
        msg += `🚚 *Kargo Takip No:* ${payload.trackingNumber}\n`;
      }
      if (payload.shippingCarrier) {
        msg += `🏢 *Kargo Firması:* ${payload.shippingCarrier}\n`;
      }
    }

    msg += `\n🔗 *Siparişinizi canlı takip etmek için:*\n${trackingUrl}\n\n`;
    msg += `💬 Her türlü soru ve destek için bu mesaja yanıt verebilir veya müşteri hattımızla iletişime geçebilirsiniz:\n${company.phone}\n\n`;
    msg += `*Alâ Reklam - Bizi tercih ettiğiniz için teşekkür ederiz!* ✨`;

    return msg;
  }
}

/**
 * Generates direct wa.me link to open WhatsApp app or web with pre-filled message
 */
export function generateWhatsAppDirectLink(phone: string, message: string): string {
  const cleanPhone = sanitizePhoneNumberForWhatsApp(phone);
  const encodedMsg = encodeURIComponent(message);
  return `https://wa.me/${cleanPhone}?text=${encodedMsg}`;
}

/**
 * Helper to extract item titles summary from Order object
 */
export function extractOrderItemsSummary(order: Order): string {
  if (!order.items || !Array.isArray(order.items) || order.items.length === 0) {
    return '';
  }
  return order.items
    .map(i => `${i.quantity || 1}x ${i.titleAr || i.title || i.productName || 'منتج'}`)
    .slice(0, 3)
    .join('، ');
}
