import { Order, SupportMessage } from '../types';
import { formatOrderId } from './orderUtils';
import { playOrderAlertSound } from './sound';
import { authFetch } from './authFetch';

export interface AdminNotificationSettings {
  soundAlertsEnabled: boolean;
  telegramAlertsEnabled: boolean;
  emailAlertsEnabled: boolean;
  browserPopupsEnabled: boolean;
  telegramBotToken: string;
  telegramChatId: string;
  autoBackupReminderEnabled?: boolean;
  autoBackupIntervalDays?: number;
  lastBackupDate?: string;
}

export const STORAGE_KEY = 'alaa_admin_notif_settings';

export const DEFAULT_ADMIN_NOTIF_SETTINGS: AdminNotificationSettings = {
  soundAlertsEnabled: true,
  telegramAlertsEnabled: true,
  emailAlertsEnabled: true,
  browserPopupsEnabled: true,
  telegramBotToken: process.env.VITE_TELEGRAM_BOT_TOKEN || '',
  telegramChatId: process.env.VITE_TELEGRAM_CHAT_ID || '',
  autoBackupReminderEnabled: true,
  autoBackupIntervalDays: 7,
  lastBackupDate: '',
};

export function getAdminNotifSettings(): AdminNotificationSettings {
  if (typeof window === 'undefined') return DEFAULT_ADMIN_NOTIF_SETTINGS;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return DEFAULT_ADMIN_NOTIF_SETTINGS;
    return { ...DEFAULT_ADMIN_NOTIF_SETTINGS, ...JSON.parse(saved) };
  } catch {
    return DEFAULT_ADMIN_NOTIF_SETTINGS;
  }
}

export function saveAdminNotifSettings(settings: AdminNotificationSettings): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch (err) {
    console.error("Failed to save admin notification settings:", err);
  }
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const permission = await Notification.requestPermission();
    return permission;
  } catch (err) {
    console.error("Error requesting notification permission:", err);
    return 'denied';
  }
}

/**
 * Method 2: Telegram Bot API Integration
 */
export async function sendTelegramAdminAlert(message: string, customToken?: string, customChatId?: string): Promise<{ success: boolean; error?: string }> {
  const settings = getAdminNotifSettings();
  const token = (customToken || settings.telegramBotToken || '').trim();
  const chatId = (customChatId || settings.telegramChatId || '').trim();

  if (!token || !chatId) {
    console.warn("Telegram alert skipped: Token or Chat ID is missing.");
    return { success: false, error: "توكن البوت أو معرف القناة غير متوفر" };
  }

  try {
    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'HTML'
      })
    });

    const data = await response.json();
    if (!response.ok || !data.ok) {
      console.error("Telegram API Error:", data);
      return { success: false, error: data.description || "فشل إرسال رسالة تليجرام" };
    }

    return { success: true };
  } catch (err: any) {
    console.error("Telegram alert network exception:", err);
    return { success: false, error: err.message || "خطأ اتصال أثناء إرسال تليجرام" };
  }
}

/**
 * Method 3: Resend Email Alerts
 */
export async function sendResendEmailAlert(order: Order): Promise<{ success: boolean; error?: string }> {
  try {
    const response = await authFetch('/api/admin/send-alert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order,
        lang: 'ar',
        subject: `[NEW ORDER] Alaa Reklam - Order #${formatOrderId(order.id)}`
      })
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      return { success: false, error: errData.error || "فشل إرسال إيميل التنبيه" };
    }

    return { success: true };
  } catch (err: any) {
    console.error("Email alert network exception:", err);
    return { success: false, error: err.message || "خطأ في الشبكة أثناء إرسال الإيميل" };
  }
}

/**
 * Combined Alert Trigger Pipeline for New Orders
 */
export async function triggerNewOrderAlerts(order: Order, options?: { skipSound?: boolean }): Promise<void> {
  const settings = getAdminNotifSettings();

  // 1. Browser Sound Alert
  if (settings.soundAlertsEnabled && !options?.skipSound) {
    try {
      playOrderAlertSound();
    } catch (e) {
      console.error("Sound alert error:", e);
    }
  }

  // 2. Browser Visual System Popup
  if (settings.browserPopupsEnabled && typeof window !== 'undefined' && 'Notification' in window) {
    if (Notification.permission === 'granted') {
      try {
        const title = `📦 طلب جديد ${formatOrderId(order.id)}`;
        const body = `الزبون: ${order.customerName || 'عميل جديد'} | القيمة: ${order.totalAmount} TL`;
        new Notification(title, {
          body,
          icon: '/favicon.ico',
          tag: `order-${order.id}`
        });
      } catch (err) {
        console.error("Browser notification error:", err);
      }
    }
  }

  // 3. Telegram Bot Alert
  if (settings.telegramAlertsEnabled) {
    const formattedId = formatOrderId(order.id);
    const dateStr = new Date().toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' });
    const telegramMessage = 
      `<b>📦 طلب جديد!</b>\n` +
      `<b>━━━━━━━━━━━━━━━</b>\n` +
      `<b>الرقم:</b> ${formattedId}\n` +
      `<b>الزبون:</b> ${order.customerName || 'غير محدد'}\n` +
      `<b>الهاتف:</b> <code>${order.customerPhone || 'غير محدد'}</code>\n` +
      `<b>القيمة:</b> <b>${order.totalAmount} TL</b>\n` +
      `<b>المنتجات:</b> ${order.items?.length || 1} عنصر\n` +
      `<b>الوقت:</b> ${dateStr}\n` +
      `<b>━━━━━━━━━━━━━━━</b>\n` +
      `<i>منصة علاء ريكلام للدعاية والإعلان</i>`;

    sendTelegramAdminAlert(telegramMessage);
  }

  // 4. Resend Email Alert
  if (settings.emailAlertsEnabled) {
    sendResendEmailAlert(order);
  }

  // 5. Dispatch Custom Event for Active Admin Dashboard Toast
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('alaa-new-order-toast', {
      detail: {
        order,
        message: `طلب جديد ${formatOrderId(order.id)} من ${order.customerName} بقيمة ${order.totalAmount} TL`
      }
    }));
  }
}

/**
 * Combined Alert Trigger Pipeline for New Contact Form Submissions
 */
export async function triggerNewContactAlert(contactData: {
  name: string;
  email?: string;
  phone?: string;
  subject?: string;
  message: string;
}): Promise<void> {
  const settings = getAdminNotifSettings();

  // 1. Sound Alert
  if (settings.soundAlertsEnabled) {
    try {
      playOrderAlertSound();
    } catch (e) {
      console.error("Sound alert error:", e);
    }
  }

  // 2. Browser Visual Notification
  if (settings.browserPopupsEnabled && typeof window !== 'undefined' && 'Notification' in window) {
    if (Notification.permission === 'granted') {
      try {
        new Notification(`📬 رسالة تواصل جديدة: ${contactData.name}`, {
          body: `الموضوع: ${contactData.subject || 'استفسار عام'} | ${contactData.message.slice(0, 80)}`,
          icon: '/favicon.ico',
          tag: `contact-${Date.now()}`
        });
      } catch (e) {
        console.error("Contact popup error:", e);
      }
    }
  }

  // 3. Telegram Alert
  if (settings.telegramAlertsEnabled) {
    const telegramMsg = 
      `<b>📬 رسالة تواصل جديدة عبر نموذج الموقع!</b>\n` +
      `<b>━━━━━━━━━━━━━━━</b>\n` +
      `<b>الاسم:</b> ${contactData.name}\n` +
      `<b>البريد:</b> ${contactData.email || 'غير محدد'}\n` +
      `<b>الهاتف:</b> <code>${contactData.phone || 'غير محدد'}</code>\n` +
      `<b>الموضوع:</b> ${contactData.subject || 'استفسار عام'}\n` +
      `<b>الرسالة:</b>\n${contactData.message}\n` +
      `<b>الوقت:</b> ${new Date().toLocaleTimeString('ar-EG-u-nu-latn')}\n` +
      `<b>━━━━━━━━━━━━━━━</b>`;

    sendTelegramAdminAlert(telegramMsg);
  }

  // 4. Custom Browser Event for Live Notification Center / Toast
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('alaa-new-contact-toast', {
      detail: {
        contact: contactData,
        message: `رسالة تواصل جديدة من ${contactData.name}: ${contactData.subject || contactData.message.slice(0, 50)}`
      }
    }));
  }
}

/**
 * Combined Alert Trigger Pipeline for New Support Tickets / Messages
 */
export async function triggerNewSupportAlert(supportMsg: SupportMessage): Promise<void> {
  const settings = getAdminNotifSettings();

  // 1. Sound
  if (settings.soundAlertsEnabled) {
    try {
      playOrderAlertSound();
    } catch (e) {
      console.error("Sound alert error:", e);
    }
  }

  // 2. Browser Popup
  if (settings.browserPopupsEnabled && typeof window !== 'undefined' && 'Notification' in window) {
    if (Notification.permission === 'granted') {
      try {
        new Notification(`💬 رسالة دعم جديدة من ${supportMsg.userName || 'عميل'}`, {
          body: supportMsg.message || 'لديك رسالة استفسار جديدة في المنصة',
          icon: '/favicon.ico',
          tag: `support-${supportMsg.id}`
        });
      } catch (e) {
        console.error("Support popup error:", e);
      }
    }
  }

  // 3. Telegram
  if (settings.telegramAlertsEnabled) {
    const telegramMsg = 
      `<b>💬 رسالة استفسار جديدة بالمنصة!</b>\n` +
      `<b>━━━━━━━━━━━━━━━</b>\n` +
      `<b>العميل:</b> ${supportMsg.userName || 'زائر'}\n` +
      `<b>نص الرسالة:</b> ${supportMsg.message || ''}\n` +
      `<b>الوقت:</b> ${new Date(supportMsg.createdAt || Date.now()).toLocaleTimeString('ar-EG-u-nu-latn')}\n` +
      `<b>━━━━━━━━━━━━━━━</b>`;

    sendTelegramAdminAlert(telegramMsg);
  }
}


