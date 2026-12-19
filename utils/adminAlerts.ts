import { Order, SupportMessage } from '../types';
import { formatOrderId } from './orderUtils';
import { playOrderAlertSound } from './sound';
import { authFetch } from './authFetch';

export interface AdminNotificationSettings {
  soundAlertsEnabled: boolean;
  telegramAlertsEnabled: boolean;
  emailAlertsEnabled: boolean;
  browserPopupsEnabled: boolean;
  telegramChatId?: string;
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
  telegramChatId: '',
  autoBackupReminderEnabled: true,
  autoBackupIntervalDays: 7,
  lastBackupDate: '',
};

function sanitizeStoredAlertPrefs(raw: Record<string, any>): AdminNotificationSettings {
  const { telegramBotToken: _discardToken, botToken: _discardBotToken, ...rest } = raw || {};
  return {
    ...DEFAULT_ADMIN_NOTIF_SETTINGS,
    ...rest,
  };
}

export function getAdminNotifSettings(): AdminNotificationSettings {
  if (typeof window === 'undefined') return DEFAULT_ADMIN_NOTIF_SETTINGS;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return DEFAULT_ADMIN_NOTIF_SETTINGS;
    const parsed = JSON.parse(saved);
    const hadLegacySecret = Boolean(parsed && ('telegramBotToken' in parsed || 'botToken' in parsed));
    const clean = sanitizeStoredAlertPrefs(parsed);
    if (hadLegacySecret) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    }
    return clean;
  } catch {
    return DEFAULT_ADMIN_NOTIF_SETTINGS;
  }
}

export function saveAdminNotifSettings(settings: AdminNotificationSettings): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = sanitizeStoredAlertPrefs(settings as Record<string, any>);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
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
 * Server-Side Telegram Bot Verification / Test Dispatch (Super Admin only via settings/api_vault).
 * Never stores tokens in the browser or sends requests directly from browser JS to Telegram.
 */
export async function sendTelegramAdminAlert(
  _message: string,
  customToken?: string,
  customChatId?: string
): Promise<{ success: boolean; error?: string; message?: string; telegramMaskedToken?: string }> {
  try {
    const trimmedToken = (customToken || '').trim();
    const trimmedChatId = (customChatId || '').trim();
    const payload: Record<string, string> = {};
    if (trimmedToken && !trimmedToken.includes('•') && !trimmedToken.includes('*')) {
      payload.botToken = trimmedToken;
    }
    if (trimmedChatId) {
      payload.chatId = trimmedChatId;
    }

    const response = await authFetch('/api/admin/test-telegram-alert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) {
      return {
        success: false,
        error: data.error || data.message || 'فشل إرسال رسالة تليجرام عبر الخادم',
      };
    }

    return {
      success: true,
      message: data.message,
      telegramMaskedToken: data.telegramMaskedToken,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'خطأ اتصال أثناء اختبار تليجرام' };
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
 * Note: Server-side Telegram dispatch runs automatically inside POST /api/create-order via settings/api_vault.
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

  // 3. Dispatch Custom Event for Active Admin Dashboard Toast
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
 * Note: Server-side Telegram & Resend email alerts run inside POST /api/contact-submit via settings/api_vault.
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

  // 3. Custom Browser Event for Live Notification Center / Toast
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
}
