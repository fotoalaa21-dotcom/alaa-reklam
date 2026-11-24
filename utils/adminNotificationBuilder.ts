import { Order, User, Lang, SupportMessage, Complaint, ContactMessage } from '../types';
import { formatOrderId } from './orderUtils';

export interface AdminNotification {
  id: string;
  type: 'order' | 'user' | 'support' | 'complaint' | 'contact';
  titleAr: string;
  titleTr: string;
  descAr: string;
  descTr: string;
  timestamp: string;
  timeAgo: string;
  isRead: boolean;
  targetId?: string;
  icon: string;
  colorClass: string;
  badgeTextAr: string;
  badgeTextTr: string;
  rawOrder?: Order;
  rawUser?: User;
  rawSupport?: SupportMessage;
  rawComplaint?: Complaint;
  rawContact?: ContactMessage;
}

export interface BuildNotificationsResult {
  notifications: AdminNotification[];
  unreadNotifications: AdminNotification[];
  unreadCount: number;
  countsByType: {
    all: number;
    order: number;
    user: number;
    support: number;
    complaint: number;
    contact: number;
  };
  unreadCountsByType: {
    all: number;
    order: number;
    user: number;
    support: number;
    complaint: number;
    contact: number;
  };
}

export function buildAdminNotifications({
  orders = [],
  users = [],
  supportMessages = [],
  complaints = [],
  contactMessages = [],
  readIds = [],
  lang = 'ar'
}: {
  orders?: Order[];
  users?: User[];
  supportMessages?: SupportMessage[];
  complaints?: Complaint[];
  contactMessages?: ContactMessage[];
  readIds?: string[];
  lang?: Lang;
}): BuildNotificationsResult {
  const isAr = lang === 'ar';
  const list: AdminNotification[] = [];
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  const nowMs = Date.now();

  // 1. Orders Notifications
  orders.forEach((ord) => {
    const cleanId = formatOrderId(ord.id);
    const orderDate = ord.createdAt || ord.date || new Date().toISOString();
    const notifId = `ord_${ord.id}`;
    const isActionableOrder = ord.status === 'received' || ord.status === 'pending_payment';
    const orderTimeMs = new Date(orderDate).getTime();
    const isRecent = !Number.isNaN(orderTimeMs) && nowMs - orderTimeMs <= SEVEN_DAYS_MS;
    const isCompletedOrCancelled = ord.status === 'delivered' || ord.status === 'cancelled';
    // Only count as unread if not explicitly read AND not completed/cancelled AND (requires action OR within 7 days)
    const isRead =
      readIds.includes(notifId) ||
      isCompletedOrCancelled ||
      (!isActionableOrder && !isRecent);

    list.push({
      id: notifId,
      type: 'order',
      titleAr: `طلب جديد ${cleanId} من ${ord.customerName || 'عميل'}`,
      titleTr: `Yeni Sipariş ${cleanId} - ${ord.customerName || 'Müşteri'}`,
      descAr: `قام العميل بطلب ${ord.items?.length || 1} منتجات بقيمة ${(ord.totalAmount || 0).toLocaleString('en-US')} TL (${ord.paymentStatus === 'paid' ? 'تم الدفع ✅' : 'في الانتظار ⏳'})`,
      descTr: `${ord.items?.length || 1} ürün, Toplam ${(ord.totalAmount || 0).toLocaleString('en-US')} TL (${ord.paymentStatus === 'paid' ? 'Ödendi' : 'Bekliyor'})`,
      timestamp: orderDate,
      timeAgo: orderDate,
      isRead,
      targetId: ord.id,
      icon: 'fas fa-shopping-bag',
      colorClass: 'bg-emerald-500 text-white',
      badgeTextAr: 'طلب جديد 📦',
      badgeTextTr: 'Sipariş 📦',
      rawOrder: ord
    });
  });

  // 2. User Signups
  users.forEach((u) => {
    const userDate = u.createdAt ? new Date(u.createdAt).toISOString() : new Date().toISOString();
    const notifId = `usr_${u.id}`;
    const userTimeMs = u.createdAt ? new Date(u.createdAt).getTime() : 0;
    const isRecent = userTimeMs > 0 && nowMs - userTimeMs <= SEVEN_DAYS_MS;
    // Customer signups older than 7 days (or without a timestamp) are automatically treated as read
    const isRead = readIds.includes(notifId) || !isRecent;

    list.push({
      id: notifId,
      type: 'user',
      titleAr: `تسجيل عميل جديد: ${u.name || ''} ${u.lastName || ''}`,
      titleTr: `Yeni Kullanıcı Kaydı: ${u.name || ''} ${u.lastName || ''}`,
      descAr: `هاتف: ${u.phone || 'غير محدد'} (${u.city || 'تركيا'})`,
      descTr: `Telefon: ${u.phone || 'N/A'}, Şehir: ${u.city || 'Türkiye'}`,
      timestamp: userDate,
      timeAgo: userDate,
      isRead,
      targetId: u.id,
      icon: 'fas fa-user-plus',
      colorClass: 'bg-blue-500 text-white',
      badgeTextAr: 'عميل جديد 👤',
      badgeTextTr: 'Müşteri 👤',
      rawUser: u
    });
  });

  // 3. Contact Form Messages
  contactMessages.forEach((msg) => {
    const msgDate = msg.createdAt ? new Date(msg.createdAt).toISOString() : new Date().toISOString();
    const notifId = `contact_${msg.id}`;
    const isRead = readIds.includes(notifId) || msg.status === 'read' || (msg.status as any) === 'replied';

    list.push({
      id: notifId,
      type: 'contact',
      titleAr: `📬 استفسار جديد من: ${msg.name}`,
      titleTr: `📬 Yeni İletişim Mesajı: ${msg.name}`,
      descAr: `الموضوع: ${msg.subject || 'استفسار'} | هاتف: ${msg.phone || 'غير محدد'} | ${(msg.message || '').slice(0, 70)}...`,
      descTr: `Konu: ${msg.subject || 'İletişim'} | Tel: ${msg.phone || 'N/A'} | ${(msg.message || '').slice(0, 70)}...`,
      timestamp: msgDate,
      timeAgo: 'جديد',
      isRead,
      targetId: msg.id,
      icon: 'fas fa-envelope-open-text',
      colorClass: 'bg-orange-500 text-white',
      badgeTextAr: 'رسالة تواصل 📬',
      badgeTextTr: 'İletişim 📬',
      rawContact: msg
    });
  });

  // 4. Support Messages (Incoming from customers ONLY — exclude admin replies)
  supportMessages
    .filter((msg) => msg.recipientId === 'admin' && msg.senderId !== 'admin' && (msg as any).sender !== 'admin')
    .forEach((msg) => {
      const msgDate = msg.timestamp ? new Date(msg.timestamp).toISOString() : (msg.createdAt || new Date().toISOString());
      const notifId = `sup_${msg.id}`;
      const isRead = readIds.includes(notifId) || msg.read === true;

      list.push({
        id: notifId,
        type: 'support',
        titleAr: `رسالة دعم من ${msg.senderName || msg.userName || 'مستخدم'}`,
        titleTr: `Destek Mesajı: ${msg.senderName || msg.userName || 'Kullanıcı'}`,
        descAr: `${(msg.text || msg.message || '').slice(0, 80)}...`,
        descTr: `${(msg.text || msg.message || '').slice(0, 80)}...`,
        timestamp: msgDate,
        timeAgo: 'جديد',
        isRead,
        targetId: msg.id,
        icon: 'fas fa-comment-dots',
        colorClass: 'bg-amber-500 text-white',
        badgeTextAr: 'دعم فني 💬',
        badgeTextTr: 'Canlı Destek 💬',
        rawSupport: msg
      });
    });

  // 5. Complaints
  complaints.forEach((cmp) => {
    const cmpDate = cmp.createdAt ? new Date(cmp.createdAt).toISOString() : new Date().toISOString();
    const notifId = `cmp_${cmp.id}`;
    const isRead = readIds.includes(notifId) || cmp.status === 'resolved';

    list.push({
      id: notifId,
      type: 'complaint',
      titleAr: `⚠️ شكوى على الطلب #${cmp.orderNumber || cmp.orderId}`,
      titleTr: `⚠️ Şikayet Bildirimi: #${cmp.orderNumber || cmp.orderId}`,
      descAr: `العميل: ${cmp.customerName || 'عميل'} | الموضوع: ${cmp.subject || ''} | الحالة: ${cmp.status === 'open' ? 'مفتوحة 🔴' : 'قيد المتابعة 🟡'}`,
      descTr: `Müşteri: ${cmp.customerName || 'Müşteri'} | Konu: ${cmp.subject || ''} | Durum: ${cmp.status}`,
      timestamp: cmpDate,
      timeAgo: 'شكوى',
      isRead,
      targetId: cmp.id,
      icon: 'fas fa-exclamation-triangle',
      colorClass: 'bg-rose-500 text-white',
      badgeTextAr: 'شكوى واعتراض ⚠️',
      badgeTextTr: 'Şikayet ⚠️',
      rawComplaint: cmp
    });
  });

  // Sort newest first
  list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const unreadNotifications = list.filter((n) => !n.isRead);

  const countsByType = {
    all: list.length,
    order: list.filter((n) => n.type === 'order').length,
    user: list.filter((n) => n.type === 'user').length,
    support: list.filter((n) => n.type === 'support').length,
    complaint: list.filter((n) => n.type === 'complaint').length,
    contact: list.filter((n) => n.type === 'contact').length
  };

  const unreadCountsByType = {
    all: unreadNotifications.length,
    order: unreadNotifications.filter((n) => n.type === 'order').length,
    user: unreadNotifications.filter((n) => n.type === 'user').length,
    support: unreadNotifications.filter((n) => n.type === 'support').length,
    complaint: unreadNotifications.filter((n) => n.type === 'complaint').length,
    contact: unreadNotifications.filter((n) => n.type === 'contact').length
  };

  return {
    notifications: list,
    unreadNotifications,
    unreadCount: unreadNotifications.length,
    countsByType,
    unreadCountsByType
  };
}
