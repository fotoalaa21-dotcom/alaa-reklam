"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.onOrderStatusChanged = void 0;
const firestore_1 = require("firebase-functions/v2/firestore");
const app_1 = require("firebase-admin/app");
const firestore_2 = require("firebase-admin/firestore");
if ((0, app_1.getApps)().length === 0) {
    (0, app_1.initializeApp)();
}
const db = (0, firestore_2.getFirestore)();
// Status labels in Arabic
const ORDER_STATUS_NAMES_AR = {
    received: "تم استلام طلبكم وهو قيد التدقيق",
    review: "قيد تدقيق التصميم وتجهيز الملفات",
    production: "بدء الإنتاج والطباعة الفعلية في المطبعة 🏭",
    packaging: "التغليف والتجهيز للشحن 📦",
    delivery: "تم الشحن وهو في طريقه إليكم 🚚",
    delivered: "تم التسليم بنجاح للعميل 🎉",
    pending: "قيد الانتظار والمعالجة",
    approved: "تمت الموافقة والاعتماد",
    cancelled: "تم إلغاء الطلب ❌",
    pending_payment: "بانتظار تأكيد الدفع 💳"
};
// Status labels in Turkish
const ORDER_STATUS_NAMES_TR = {
    received: "Siparişiniz alındı ve inceleme aşamasında",
    review: "Tasarım ve grafik hazırlık aşamasında",
    production: "Üretime ve baskıya başlandı 🏭",
    packaging: "Paketlendi ve sevkiyata hazırlanıyor 📦",
    delivery: "Kargoya verildi ve yolda 🚚",
    delivered: "Başarıyla teslim edildi 🎉",
    pending: "Beklemede ve işleme alınıyor",
    approved: "Onaylandı",
    cancelled: "İptal edildi ❌",
    pending_payment: "Ödeme bekleniyor 💳"
};
const DEFAULT_COMPANY_PHONE = "+905360618314";
/**
 * Clean phone number to E.164 international format without '+'
 * Handles Turkish mobile prefix 05xx -> 905xx
 */
function cleanPhoneNumber(rawPhone) {
    if (!rawPhone)
        return "";
    let digits = rawPhone.replace(/[^\d]/g, "");
    if (digits.startsWith("05") && digits.length === 11) {
        digits = "9" + digits; // 905xxxxxxxxx
    }
    else if (digits.startsWith("5") && digits.length === 10) {
        digits = "90" + digits;
    }
    return digits;
}
/**
 * Builds localized customer notification message for manual wa.me links
 */
function buildMessage(orderData, newStatus, lang = "ar", docOrderId) {
    const isAr = lang !== "tr";
    // Use event.params.orderId first (fallback to orderData.id) and encode tracking URL parameter
    const orderId = String(docOrderId || orderData.id || "").replace("#", "").trim();
    const customerName = (orderData.customerName || "").trim() || (isAr ? "عميلنا العزيز" : "Değerli Müşterimiz");
    const statusName = isAr
        ? (ORDER_STATUS_NAMES_AR[newStatus] || newStatus)
        : (ORDER_STATUS_NAMES_TR[newStatus] || newStatus);
    const trackingUrl = `https://alaa-reklam.com/?track=${encodeURIComponent(orderId)}`;
    // Summarize items with localized title priority (TR: title -> titleAr, AR: titleAr -> title)
    let itemsSummary = "";
    if (Array.isArray(orderData.items) && orderData.items.length > 0) {
        itemsSummary = orderData.items
            .map((i) => {
            const itemTitle = isAr
                ? (i.titleAr || i.title || i.productName || "منتج")
                : (i.title || i.titleAr || i.productName || "Ürün");
            return `${i.quantity || 1}x ${itemTitle}`;
        })
            .slice(0, 3)
            .join("، ");
    }
    // Validate numeric amount with Number.isFinite before displaying (Latin digits + TL suffix)
    const rawAmount = orderData.totalAmount ?? orderData.total;
    const parsedAmount = rawAmount !== null && rawAmount !== undefined && String(rawAmount).trim() !== ""
        ? Number(rawAmount)
        : NaN;
    const formattedAmount = Number.isFinite(parsedAmount)
        ? `${parsedAmount.toLocaleString("en-US")} TL`
        : "";
    if (isAr) {
        let msg = `✨ *مرحباً بك عزيزنا ${customerName}*\n`;
        msg += `تحية طيبة من شركة *Alâ Reklam* للدعاية والإعلان والطباعة 🌟\n\n`;
        msg += `📌 *تحديث فوري لحالة طلبك رقم (#${orderId}):*\n`;
        msg += `🔹 *الحالة الجديدة:* ${statusName}\n`;
        if (itemsSummary) {
            msg += `📦 *المنتجات:* ${itemsSummary}\n`;
        }
        if (formattedAmount) {
            msg += `💰 *إجمالي الفاتورة:* ${formattedAmount}\n`;
        }
        if (newStatus === "delivery" || newStatus === "delivered") {
            if (orderData.trackingNumber) {
                msg += `🚚 *رقم بوليصة التتبع:* ${orderData.trackingNumber}\n`;
            }
            if (orderData.shippingCarrier) {
                msg += `🏢 *شركة الشحن:* ${orderData.shippingCarrier}\n`;
            }
        }
        msg += `\n🔗 *رابط المتابعة وتفاصيل التصميم:*\n${trackingUrl}\n\n`;
        msg += `💬 لأي استفسار أو تعديل، يمكنك الرد مباشرة على هذه الرسالة أو التواصل معنا:\n${DEFAULT_COMPANY_PHONE}\n\n`;
        msg += `*Alâ Reklam - نعتز دائماً بخدمتكم!* ✨`;
        return msg;
    }
    else {
        let msg = `✨ *Merhaba Sayın ${customerName}*\n`;
        msg += `*Alâ Reklam* Reklam ve Dijital Baskı Merkezi'nden iyi günler dileriz 🌟\n\n`;
        msg += `📌 *#${orderId} Numaralı Siparişiniz Güncellendi:*\n`;
        msg += `🔹 *Yeni Durum:* ${statusName}\n`;
        if (itemsSummary) {
            msg += `📦 *Ürünler:* ${itemsSummary}\n`;
        }
        if (formattedAmount) {
            msg += `💰 *Toplam Tutar:* ${formattedAmount}\n`;
        }
        if (newStatus === "delivery" || newStatus === "delivered") {
            if (orderData.trackingNumber) {
                msg += `🚚 *Kargo Takip No:* ${orderData.trackingNumber}\n`;
            }
            if (orderData.shippingCarrier) {
                msg += `🏢 *Kargo Firması:* ${orderData.shippingCarrier}\n`;
            }
        }
        msg += `\n🔗 *Sipariş Takip Linki:*\n${trackingUrl}\n\n`;
        msg += `💬 Destek ve sorularınız için bu mesaja yanıt verebilir veya bize ulaşabilirsiniz:\n${DEFAULT_COMPANY_PHONE}\n\n`;
        msg += `*Alâ Reklam - Bizi tercih ettiğiniz için teşekkür ederiz!* ✨`;
        return msg;
    }
}
/**
 * ⚡ Firebase Cloud Function Trigger: onOrderStatusChanged
 * Records an internal audit log in Firestore when an order's status changes
 * and prepares a manual wa.me link for admin use (no automated third-party WhatsApp dispatch).
 */
exports.onOrderStatusChanged = (0, firestore_1.onDocumentUpdated)({
    document: "orders/{orderId}"
}, async (event) => {
    const beforeData = event.data?.before.data();
    const afterData = event.data?.after.data();
    if (!beforeData || !afterData) {
        return;
    }
    const previousStatus = beforeData.status;
    const newStatus = afterData.status;
    if (!newStatus || previousStatus === newStatus) {
        return;
    }
    // Prefer Firestore event.params.orderId (fallback to afterData.id)
    const orderId = String(event.params.orderId || afterData.id || "").trim();
    // Guarantee customerPhone is always a string before string operations
    const rawPhone = afterData.customerPhone ?? beforeData.customerPhone ?? "";
    const customerPhone = typeof rawPhone === "string" ? rawPhone : String(rawPhone);
    // Use afterData.language exclusively ("ar" | "tr"), defaulting to "ar" (no phone-prefix detection)
    const lang = afterData.language === "tr" ? "tr" : "ar";
    const message = buildMessage(afterData, newStatus, lang, orderId);
    const cleanPhone = cleanPhoneNumber(customerPhone);
    const directWaLink = cleanPhone ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}` : "";
    const nowIso = new Date().toISOString();
    try {
        // Idempotent audit log ID tied to event.id + merge to avoid duplicate logs on retries
        const auditLogId = `audit_status_${orderId}_${event.id}`;
        await db.collection("order_audit_logs").doc(auditLogId).set({
            id: auditLogId,
            orderId: orderId,
            action: `Order Status Updated: ${previousStatus} → ${newStatus}`,
            changedBy: "Firebase Cloud Function (onOrderStatusChanged)",
            oldValue: previousStatus,
            newValue: newStatus,
            timestamp: nowIso,
            provider: "manual_wa_link",
            deliveryStatus: "logged",
            recipientPhone: customerPhone,
            directWaLink,
            messagePreview: message.substring(0, 150) + "..."
        }, { merge: true });
    }
    catch (auditErr) {
        console.error("Failed to write order audit log:", auditErr);
    }
});
//# sourceMappingURL=index.js.map