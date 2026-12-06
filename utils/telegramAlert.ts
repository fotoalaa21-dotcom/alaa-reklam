/**
 * Server-Side Telegram Alert & Customer Service Bot Engine for Alaa Reklam
 * - Validates bot token and chat ID formats strictly (prevents path injection / SSRF)
 * - Escapes all dynamic text for Telegram HTML parse_mode
 * - Formats instant alerts for new customer orders, customer order status updates, and 5xx server error spikes
 * - Interactive Customer Service Bot (Long-Polling + Webhook compatible):
 *     * Answers customer questions in Arabic & Turkish about products, prices, address, and services
 *     * Tracks orders by Order ID (e.g., ORD-2026-101) or phone number
 *     * Links customer's Telegram chat_id to their order/account so they receive live status updates directly on Telegram
 */

const TELEGRAM_TOKEN_REGEX = /^\d{5,15}:[A-Za-z0-9_-]{20,80}$/;
const TELEGRAM_CHAT_ID_REGEX = /^(?:-?\d{4,20}|@[A-Za-z0-9_]{5,32})$/;
const MAX_TELEGRAM_TEXT_LENGTH = 3800;

export function isValidTelegramBotToken(token: unknown): token is string {
  return typeof token === 'string' && TELEGRAM_TOKEN_REGEX.test(token.trim());
}

export function isValidTelegramChatId(chatId: unknown): chatId is string {
  return typeof chatId === 'string' && TELEGRAM_CHAT_ID_REGEX.test(chatId.trim());
}

export function escapeTelegramHtml(input: unknown): string {
  const str = input === null || input === undefined ? '' : String(input);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export interface NewOrderTelegramPayload {
  orderId: string;
  customerName: string;
  customerPhone: string;
  totalAmount: number;
  itemsCount: number;
  paymentMethod?: string;
  isGuestOrder?: boolean;
  city?: string;
  siteUrl?: string;
}

export function formatNewOrderTelegramMessage(order: NewOrderTelegramPayload): string {
  const safeId = escapeTelegramHtml(order.orderId);
  const safeName = escapeTelegramHtml(order.customerName || 'عميل');
  const safePhone = escapeTelegramHtml(order.customerPhone || '—');
  const safeTotal = Number.isFinite(Number(order.totalAmount)) ? Number(order.totalAmount).toFixed(2) : '0.00';
  const safeItems = Number.isFinite(Number(order.itemsCount)) ? Math.max(0, Math.floor(Number(order.itemsCount))) : 0;
  const safeMethod = escapeTelegramHtml(order.paymentMethod || 'تحويل / عند الاستلام');
  const safeCity = order.city ? `\n📍 <b>المدينة:</b> ${escapeTelegramHtml(order.city)}` : '';
  const guestBadge = order.isGuestOrder ? ' (طلب زائر)' : ' (عضو مسجّل)';

  const lines = [
    `🛍️ <b>طلب جديد — علاء ريكلام</b>`,
    ``,
    `🆔 <b>رقم الطلب:</b> <code>#${safeId}</code>`,
    `👤 <b>العميل:</b> ${safeName}${guestBadge}`,
    `📞 <b>الهاتف:</b> <code>${safePhone}</code>${safeCity}`,
    `📦 <b>عدد العناصر:</b> ${safeItems}`,
    `💳 <b>طريقة الدفع:</b> ${safeMethod}`,
    `💰 <b>الإجمالي:</b> <b>${safeTotal} TL</b>`,
  ];

  if (order.siteUrl && /^https?:\/\//i.test(order.siteUrl)) {
    lines.push(``, `🔗 <a href="${escapeTelegramHtml(order.siteUrl)}">فتح لوحة التحكم</a>`);
  }

  return lines.join('\n').slice(0, MAX_TELEGRAM_TEXT_LENGTH);
}

export interface CustomerOrderStatusTelegramPayload {
  orderId: string;
  customerName: string;
  status: string;
  statusLabelAr: string;
  statusLabelTr: string;
  totalAmount?: number;
  trackingNumber?: string;
  siteUrl?: string;
}

export function formatCustomerOrderStatusTelegramMessage(payload: CustomerOrderStatusTelegramPayload): string {
  const safeId = escapeTelegramHtml(payload.orderId);
  const safeName = escapeTelegramHtml(payload.customerName || 'عميلنا العزيز');
  const safeAr = escapeTelegramHtml(payload.statusLabelAr);
  const safeTr = escapeTelegramHtml(payload.statusLabelTr);
  const trackingLine = payload.trackingNumber
    ? `\n🚚 <b>رقم تتبع الشحنة / Kargo Takip:</b> <code>${escapeTelegramHtml(payload.trackingNumber)}</code>`
    : '';
  const totalLine =
    typeof payload.totalAmount === 'number' && Number.isFinite(payload.totalAmount)
      ? `\n💰 <b>الإجمالي / Toplam:</b> <b>${payload.totalAmount.toFixed(2)} TL</b>`
      : '';

  const lines = [
    `🔔 <b>تحديث حالة طلبك — شركة علاء ريكلام (ALAA REKLAM)</b>`,
    ``,
    `مرحباً <b>${safeName}</b>،`,
    `🆔 <b>رقم الطلب / Sipariş No:</b> <code>#${safeId}</code>`,
    `📌 <b>الحالة الجديدة:</b> <b>${safeAr}</b>`,
    `🇹🇷 <b>Yeni Durum:</b> <b>${safeTr}</b>${trackingLine}${totalLine}`,
    ``,
    `شكراً لثقتكم بمطبعة ووكالة علاء ريكلام! 🎨🖨️`,
  ];

  if (payload.siteUrl && /^https?:\/\//i.test(payload.siteUrl)) {
    lines.push(`🔗 <a href="${escapeTelegramHtml(payload.siteUrl)}">زيارة المتجر ومتابعة الطلب</a>`);
  }

  return lines.join('\n').slice(0, MAX_TELEGRAM_TEXT_LENGTH);
}

export interface ErrorSpikeTelegramPayload {
  countInWindow: number;
  windowMinutes: number;
  latestRoute: string;
  latestStatus: number;
  release: string;
  timestamp: string;
}

export function formatErrorSpikeTelegramMessage(spike: ErrorSpikeTelegramPayload): string {
  const lines = [
    `🚨 <b>تنبيه عاجل — ارتفاع أخطاء السيرفر (5xx)</b>`,
    ``,
    `📊 <b>عدد الأخطاء:</b> ${Number(spike.countInWindow) || 0} خلال آخر ${Number(spike.windowMinutes) || 5} دقائق`,
    `🛣️ <b>آخر مسار:</b> <code>${escapeTelegramHtml(spike.latestRoute)}</code> (HTTP ${Number(spike.latestStatus) || 500})`,
    `🏷️ <b>الإصدار:</b> <code>${escapeTelegramHtml(spike.release)}</code>`,
    `🕒 <b>الوقت:</b> <code>${escapeTelegramHtml(spike.timestamp)}</code>`,
  ];

  return lines.join('\n').slice(0, MAX_TELEGRAM_TEXT_LENGTH);
}

export interface TelegramSendResult {
  sent: boolean;
  reason?: string;
}

export async function dispatchTelegramMessage(options: {
  botToken: string | undefined | null;
  chatId: string | undefined | null;
  htmlMessage: string;
  replyMarkup?: Record<string, unknown>;
}): Promise<TelegramSendResult> {
  const token = typeof options.botToken === 'string' ? options.botToken.trim() : '';
  const chatId = typeof options.chatId === 'string' ? options.chatId.trim() : '';

  if (!token || !chatId) {
    return { sent: false, reason: 'not_configured' };
  }
  if (!isValidTelegramBotToken(token)) {
    return { sent: false, reason: 'invalid_bot_token' };
  }
  if (!isValidTelegramChatId(chatId)) {
    return { sent: false, reason: 'invalid_chat_id' };
  }

  const text = String(options.htmlMessage || '').trim().slice(0, MAX_TELEGRAM_TEXT_LENGTH);
  if (!text) {
    return { sent: false, reason: 'empty_message' };
  }

  const endpoint = `https://api.telegram.org/bot${token}/sendMessage`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const payload: Record<string, unknown> = {
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      };
      if (options.replyMarkup) {
        payload.reply_markup = options.replyMarkup;
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        return { sent: false, reason: `http_${response.status}` };
      }

      const json = (await response.json().catch(() => null)) as { ok?: boolean } | null;
      if (json && json.ok === false) {
        return { sent: false, reason: 'telegram_api_rejected' };
      }
      return { sent: true };
    } finally {
      clearTimeout(timer);
    }
  } catch (err: any) {
    const reason = err?.name === 'AbortError' ? 'timeout' : 'network_error';
    return { sent: false, reason };
  }
}

export async function dispatchTelegramPhoto(options: {
  botToken: string | undefined | null;
  chatId: string | undefined | null;
  photoUrl: string | undefined | null;
  htmlCaption: string;
  replyMarkup?: Record<string, unknown>;
}): Promise<TelegramSendResult> {
  const token = typeof options.botToken === 'string' ? options.botToken.trim() : '';
  const chatId = typeof options.chatId === 'string' ? options.chatId.trim() : '';
  const photo = typeof options.photoUrl === 'string' ? options.photoUrl.trim() : '';

  if (!photo || !/^https?:\/\//i.test(photo)) {
    return dispatchTelegramMessage({
      botToken: token,
      chatId,
      htmlMessage: options.htmlCaption,
      replyMarkup: options.replyMarkup,
    });
  }

  if (!token || !chatId || !isValidTelegramBotToken(token) || !isValidTelegramChatId(chatId)) {
    return { sent: false, reason: 'not_configured' };
  }

  const caption = String(options.htmlCaption || '').trim().slice(0, 1000);
  const endpoint = `https://api.telegram.org/bot${token}/sendPhoto`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const payload: Record<string, unknown> = {
        chat_id: chatId,
        photo,
        caption,
        parse_mode: 'HTML',
      };
      if (options.replyMarkup) {
        payload.reply_markup = options.replyMarkup;
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (response.ok) {
        const json = (await response.json().catch(() => null)) as { ok?: boolean } | null;
        if (json?.ok !== false) {
          return { sent: true };
        }
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Fallback to text message below
  }

  return dispatchTelegramMessage({
    botToken: token,
    chatId,
    htmlMessage: options.htmlCaption,
    replyMarkup: options.replyMarkup,
  });
}

export async function fetchTelegramBotUsername(botToken: string | undefined | null): Promise<string> {
  const token = typeof botToken === 'string' ? botToken.trim() : '';
  if (!isValidTelegramBotToken(token)) return '';
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/getMe`, {
        method: 'GET',
        signal: controller.signal,
      });
      if (!res.ok) return '';
      const data = (await res.json().catch(() => null)) as { ok?: boolean; result?: { username?: string } } | null;
      return typeof data?.result?.username === 'string' ? data.result.username.trim() : '';
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return '';
  }
}

export async function answerTelegramCallbackQuery(
  botToken: string | undefined | null,
  callbackQueryId: string | undefined | null,
  text?: string
): Promise<void> {
  const token = typeof botToken === 'string' ? botToken.trim() : '';
  const cbId = typeof callbackQueryId === 'string' ? callbackQueryId.trim() : '';
  if (!isValidTelegramBotToken(token) || !cbId) return;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(text ? { callback_query_id: cbId, text: text.slice(0, 180) } : { callback_query_id: cbId }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Non-fatal
  }
}

export async function syncTelegramBotProfileAndCommands(botToken: string | undefined | null): Promise<void> {
  const token = typeof botToken === 'string' ? botToken.trim() : '';
  if (!isValidTelegramBotToken(token)) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/setMyName`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'ALAA REKLAM | علاء ريكلام' }),
    }).catch(() => {});

    await fetch(`https://api.telegram.org/bot${token}/setMyShortDescription`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        short_description: 'البوت الرسمي لشركة ومطبعة علاء ريكلام (ALAA REKLAM) للدعاية والإعلان والطباعة الرقمية — مرسين',
      }),
    }).catch(() => {});

    await fetch(`https://api.telegram.org/bot${token}/setMyDescription`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        description:
          '👋 أهلاً بكم في البوت الرسمي لشركة ومطبعة علاء ريكلام (ALAA REKLAM)!\n• تصفح أقسام المتجر والأسعار\n• طلب عرض سعر فوري\n• تتبع حالة الطلبات لحظة بلحظة\n• متوفر بالعربية والتركية والإنكليزية\nاضغط Start (بدء) للانطلاق!',
      }),
    }).catch(() => {});

    await fetch(`https://api.telegram.org/bot${token}/setMyCommands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        commands: [
          { command: 'start', description: '🏠 القائمة الرئيسية / Ana Menü' },
          { command: 'categories', description: '🗂️ أقسام المتجر والمنتجات / Ürünler' },
          { command: 'quote', description: '📝 طلب عرض سعر فوري / Fiyat Teklifi' },
          { command: 'track', description: '📦 تتبع حالة طلبي / Sipariş Takibi' },
          { command: 'search', description: '🔍 بحث عن منتج أو خدمة / Ürün Ara' },
          { command: 'lang', description: '🌐 تغيير اللغة (AR / TR / EN)' },
          { command: 'myid', description: '🆔 معرفة رقم حسابك (Chat ID)' },
        ],
      }),
    }).catch(() => {});
  } catch {
    // Non-fatal
  }
}

export function formatOrderCardForTelegramCustomer(order: any): string {
  const statusMapAr: Record<string, string> = {
    received: '📥 تم استلام الطلب وهو قيد المراجعة',
    review: '🎨 مرحلة التصميم والتدقيق الفني',
    production: '🖨️ في صالة الطباعة والإنتاج الفعلي',
    packaging: '📦 تم التجهيز والتغليف استعداداً للشحن',
    delivery: '🚚 تم التسليم لشركة الشحن وفي الطريق إليك',
    delivered: '✅ تم التسليم بنجاح',
    cancelled: '❌ ملغى',
  };
  const statusMapTr: Record<string, string> = {
    received: '📥 Sipariş Alındı & İnceleniyor',
    review: '🎨 Tasarım & Grafik Kontrol',
    production: '🖨️ Baskı ve Üretimde',
    packaging: '📦 Paketlendi & Kargoya Hazır',
    delivery: '🚚 Kargoya Verildi',
    delivered: '✅ Teslim Edildi',
    cancelled: '❌ İptal Edildi',
  };

  const st = String(order?.status || 'received');
  const safeId = escapeTelegramHtml(order?.id || '');
  const safeName = escapeTelegramHtml(order?.customerName || 'عميلنا العزيز');
  const safeTotal = Number.isFinite(Number(order?.totalAmount)) ? Number(order.totalAmount).toFixed(2) : '0.00';
  const itemsList = Array.isArray(order?.items)
    ? order.items
        .slice(0, 6)
        .map((it: any) => `• ${escapeTelegramHtml(it?.nameAr || it?.name || 'منتج طباعي')} (×${Number(it?.quantity) || 1})`)
        .join('\n')
    : '';

  const lines = [
    `📦 <b>تفاصيل وحالة طلبك — ALAA REKLAM</b>`,
    ``,
    `🆔 <b>رقم الطلب:</b> <code>#${safeId}</code>`,
    `👤 <b>الاسم:</b> ${safeName}`,
    `📌 <b>الحالة الحالية:</b> <b>${escapeTelegramHtml(statusMapAr[st] || st)}</b>`,
    `🇹🇷 <b>Durum:</b> <b>${escapeTelegramHtml(statusMapTr[st] || st)}</b>`,
    `💰 <b>الإجمالي:</b> <b>${safeTotal} TL</b>`,
  ];

  if (order?.trackingNumber) {
    lines.push(`🚚 <b>رقم تتبع الشحنة:</b> <code>${escapeTelegramHtml(order.trackingNumber)}</code>`);
  }
  if (itemsList) {
    lines.push(``, `🧾 <b>المنتجات:</b>`, itemsList);
  }
  lines.push(
    ``,
    `✅ <i>تم ربط هذا الطلب بحسابك في تيليجرام تلقائياً — سيصلك إشعار فوري هنا عند انتقال طلبك لأي مرحلة جديدة!</i>`
  );

  return lines.join('\n').slice(0, MAX_TELEGRAM_TEXT_LENGTH);
}
