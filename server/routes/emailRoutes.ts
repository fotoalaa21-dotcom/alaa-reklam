import express from "express";
import crypto from "crypto";
import type { ServerContext, ResendSendOptions } from "../context";
import {
  resolveSafeEmailOrigin,
  sanitizeHttpsAttachmentUrl,
  escapeHtmlSafe as escapeHtmlUtil,
  isOrderReadRole,
} from "../../utils/serverSecurity";
import {
  dispatchTelegramMessage,
  formatCustomerOrderStatusTelegramMessage,
  isValidTelegramBotToken,
  isValidTelegramChatId,
} from "../../utils/telegramAlert";

export function registerEmailRoutes(app: express.Express, ctx: ServerContext) {
  const {
    adminDb,
    adminAuth,
    safeAdminDb,
    verifyOrderTrackingToken,
    getSecret,
    requireRoles,
    resolveUserRoleWithDbFallback,
    contactFormRateLimiter,
  } = ctx;

  function escapeHtml(str: any): string {
    if (typeof str !== 'string') {
      if (str === null || str === undefined) return '';
      return escapeHtml(String(str));
    }
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // =========================================================================
  // 📩 SIGNED EMAIL UNSUBSCRIBE & PREFERENCES (RFC 8058 + HMAC-SHA256)
  // =========================================================================
  const EMAIL_UNSUBSCRIBE_SECRET =
    process.env.EMAIL_UNSUBSCRIBE_SECRET || crypto.randomBytes(32).toString('hex');
  const unsubscribedEmailsSet = new Set<string>();

  function normalizeEmailForUnsubscribe(raw: string): string {
    return String(raw || '').trim().toLowerCase();
  }

  function createUnsubscribeToken(email: string): string {
    const normalized = normalizeEmailForUnsubscribe(email);
    return crypto
      .createHmac('sha256', EMAIL_UNSUBSCRIBE_SECRET)
      .update(`alaa_unsub:${normalized}`)
      .digest('hex')
      .slice(0, 32);
  }

  function verifyUnsubscribeToken(email: string, token: string): boolean {
    const normalized = normalizeEmailForUnsubscribe(email);
    const cleanToken = String(token || '').trim();
    if (!normalized || !normalized.includes('@') || cleanToken.length !== 32) {
      return false;
    }
    const expected = createUnsubscribeToken(normalized);
    try {
      return crypto.timingSafeEqual(
        Buffer.from(expected, 'utf8'),
        Buffer.from(cleanToken, 'utf8')
      );
    } catch {
      return false;
    }
  }

  function buildUnsubscribeUrl(email: string, origin?: string): string {
    const safeOrigin = resolveSafeEmailOrigin(origin);
    const normalized = normalizeEmailForUnsubscribe(email);
    const token = createUnsubscribeToken(normalized);
    return `${safeOrigin}/api/email/unsubscribe?email=${encodeURIComponent(normalized)}&token=${encodeURIComponent(token)}`;
  }

  function buildUnsubscribeFooterHtml(unsubscribeUrl: string): string {
    const safeUrl = escapeHtmlUtil(unsubscribeUrl);
    return `
      <div style="margin-top:28px;padding-top:16px;border-top:1px solid #e2e8f0;text-align:center;font-family:Arial,sans-serif;font-size:11px;color:#64748b;line-height:1.7;">
        <p style="margin:0 0 6px 0;" dir="rtl">
          لا ترغب باستلام رسائل البريد الإلكتروني التحديثية؟
          <a href="${safeUrl}" style="color:#c2410c;text-decoration:underline;font-weight:bold;">إلغاء الاشتراك بضغطة واحدة</a>
        </p>
        <p style="margin:0;" dir="ltr">
          E-posta bildirimlerini almak istemiyor musunuz?
          <a href="${safeUrl}" style="color:#c2410c;text-decoration:underline;font-weight:bold;">Abonelikten Çık / Unsubscribe</a>
        </p>
      </div>
    `;
  }

  app.get("/api/email/unsubscribe", (req, res) => {
    const email = normalizeEmailForUnsubscribe(String(req.query.email || ''));
    const token = String(req.query.token || '').trim();
    const action = String(req.query.action || 'unsubscribe').trim().toLowerCase();

    if (!verifyUnsubscribeToken(email, token)) {
      return res.status(400).type('html').send(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>رابط غير صالح</title></head><body style="font-family:system-ui,sans-serif;background:#faf5ff;color:#2e1065;padding:40px 16px;text-align:center;"><div style="max-width:460px;margin:0 auto;background:#fff;border:1px solid #e9d5ff;border-radius:18px;padding:28px;"><h1 style="font-size:18px;margin:0 0 10px;color:#2e1065;">رابط إلغاء الاشتراك غير صالح أو منتهي الصلاحية</h1><p style="font-size:13px;color:#581c87;margin:0;">Invalid or expired unsubscribe link.</p></div></body></html>`);
    }

    if (action === 'resubscribe') {
      unsubscribedEmailsSet.delete(email);
    } else {
      unsubscribedEmailsSet.add(email);
    }

    const safeEmail = escapeHtmlUtil(email);
    const toggleAction = action === 'resubscribe' ? 'unsubscribe' : 'resubscribe';
    const toggleUrl = `/api/email/unsubscribe?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}&action=${toggleAction}`;
    const isResubscribed = action === 'resubscribe';

    return res.status(200).type('html').send(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${isResubscribed ? 'تمت إعادة الاشتراك' : 'تم إلغاء الاشتراك'} — Alaa Reklam</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#faf5ff;color:#2e1065;padding:40px 16px;text-align:center;">
  <div style="max-width:500px;margin:0 auto;background:#fff;border:1px solid #e9d5ff;border-radius:20px;padding:32px;box-shadow:0 8px 30px rgba(46,16,101,0.08);">
    <h1 style="font-size:20px;margin:0 0 12px;color:#2e1065;">
      ${isResubscribed ? 'تمت إعادة تفعيل رسائل البريد بنجاح' : 'تم إلغاء اشتراكك في رسائل البريد بنجاح'}
    </h1>
    <p style="font-size:14px;color:#581c87;line-height:1.7;margin:0 0 14px;">
      البريد الإلكتروني: <strong dir="ltr">${safeEmail}</strong>
    </p>
    <p style="font-size:13px;color:#6b21a8;line-height:1.6;margin:0 0 22px;" dir="ltr">
      ${isResubscribed ? 'Your email notifications have been re-enabled.' : 'You have been unsubscribed from Alaa Reklam email notifications.'}
    </p>
    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
      <a href="${escapeHtmlUtil(toggleUrl)}" style="display:inline-block;background:#f3e8ff;color:#2e1065;text-decoration:none;font-weight:700;font-size:13px;padding:10px 18px;border-radius:12px;border:1px solid #d8b4fe;">
        ${isResubscribed ? 'إلغاء الاشتراك مرة أخرى' : 'تراجع وإعادة الاشتراك'}
      </a>
      <a href="/" style="display:inline-block;background:#c2410c;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:10px 18px;border-radius:12px;">
        العودة إلى المتجر
      </a>
    </div>
  </div>
</body>
</html>`);
  });

  app.post("/api/email/unsubscribe", (req, res) => {
    const email = normalizeEmailForUnsubscribe(String(req.query.email || req.body?.email || ''));
    const token = String(req.query.token || req.body?.token || '').trim();
    if (!verifyUnsubscribeToken(email, token)) {
      return res.status(400).json({ success: false, error: "Invalid unsubscribe token" });
    }
    unsubscribedEmailsSet.add(email);
    return res.status(200).json({ success: true, unsubscribed: true });
  });

  // Authenticated or token-verified marketing email preference endpoint (/api/unsubscribe)
  app.post("/api/unsubscribe", async (req, res) => {
    try {
      const action = String(req.body?.action || 'unsubscribe').trim().toLowerCase();
      let email = normalizeEmailForUnsubscribe(String(req.body?.email || req.query.email || ''));
      const token = String(req.body?.token || req.query.token || '').trim();

      const authHeader = String(req.headers.authorization || '');
      if (authHeader.startsWith('Bearer ') && adminAuth) {
        const idToken = authHeader.slice(7).trim();
        const decoded = await adminAuth.verifyIdToken(idToken);
        if (!decoded?.email || decoded.email_verified === false) {
          return res.status(403).json({ success: false, error: "Verified account email required to update preference" });
        }
        email = normalizeEmailForUnsubscribe(decoded.email);
      } else if (!verifyUnsubscribeToken(email, token)) {
        return res.status(401).json({ success: false, error: "Unauthorized unsubscribe request" });
      }

      if (!email) {
        return res.status(400).json({ success: false, error: "Missing email address" });
      }

      if (action === 'resubscribe' || req.body?.subscribed === true) {
        unsubscribedEmailsSet.delete(email);
        return res.status(200).json({ success: true, subscribed: true, unsubscribed: false });
      } else {
        unsubscribedEmailsSet.add(email);
        return res.status(200).json({ success: true, subscribed: false, unsubscribed: true });
      }
    } catch (err: any) {
      return res.status(400).json({ success: false, error: "Failed to update subscription preference" });
    }
  });

  // =========================================================================
  // 📧 BULLETPROOF RESEND EMAIL DISPATCH ENGINE
  // Automatically handles API keys, verified senders, and sandbox recipient restrictions
  // =========================================================================

  async function sendResendEmail(options: ResendSendOptions): Promise<{
    success: boolean;
    data?: any;
    error?: any;
    sandboxNotice?: boolean;
    skippedUnsubscribed?: boolean;
  }> {
    const { from: customFrom, to: rawTo, subject, html: rawHtml, replyTo, tag = "general", skipUnsubscribeFooter = false } = options;

    const apiKey = (await getSecret('RESEND_API_KEY')) || process.env.RESEND_API_KEY;
    if (!apiKey || apiKey.trim() === '') {
      console.warn(`⚠️ [Resend - ${tag}] RESEND_API_KEY is not configured on the server.`);
      return { success: false, error: { message: "RESEND_API_KEY is not configured", name: "missing_key" } };
    }

    // Resolve 'from' address
    const customConfiguredFrom = (await getSecret('RESEND_FROM_EMAIL')) || process.env.RESEND_FROM_EMAIL;
    const fromEmail = customFrom || customConfiguredFrom || "Alaa Reklam <onboarding@resend.dev>";
    const isSandboxDomain = fromEmail.includes("@resend.dev");
    const verifiedAccountEmail = process.env.ADMIN_ALERT_EMAIL || "fotoalaa21@gmail.com";

    const isInternalAdminEmail =
      skipUnsubscribeFooter ||
      /admin|alert|observability|staff/i.test(tag);

    // Normalize and sanitize recipient list
    const parsedRecipients: string[] = (Array.isArray(rawTo) ? rawTo : [rawTo])
      .map(e => String(e || '').trim())
      .filter(e => e.includes('@') && !e.includes(' '));

    // Honor unsubscribed preference for customer-facing non-critical emails
    const initialRecipients = isInternalAdminEmail
      ? parsedRecipients
      : parsedRecipients.filter((addr) => !unsubscribedEmailsSet.has(normalizeEmailForUnsubscribe(addr)));

    if (!isInternalAdminEmail && parsedRecipients.length > 0 && initialRecipients.length === 0) {
      return { success: true, skippedUnsubscribed: true };
    }

    if (initialRecipients.length === 0) {
      initialRecipients.push(verifiedAccountEmail);
    }

    const primaryRecipient = initialRecipients[0];
    const shouldAttachUnsubscribe =
      !isInternalAdminEmail &&
      !rawHtml.includes('/api/email/unsubscribe');
    const unsubscribeUrl = shouldAttachUnsubscribe
      ? buildUnsubscribeUrl(primaryRecipient)
      : '';
    const html = shouldAttachUnsubscribe
      ? `${rawHtml}${buildUnsubscribeFooterHtml(unsubscribeUrl)}`
      : rawHtml;

    const callApi = async (sendFrom: string, recipients: string[], mailSubject: string, mailHtml: string) => {
      const payload: Record<string, any> = {
        from: sendFrom,
        to: recipients,
        subject: mailSubject,
        html: mailHtml,
      };
      if (replyTo && replyTo.includes('@')) {
        payload.reply_to = replyTo;
      }
      if (unsubscribeUrl) {
        payload.headers = {
          'List-Unsubscribe': `<${unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        };
      }

      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey.trim()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload)
      });

      const body = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, data: body };
    };

    // If using the Resend testing sandbox (@resend.dev) and sending to external customer emails
    const hasExternalRecipients = initialRecipients.some(
      e => e.toLowerCase() !== verifiedAccountEmail.toLowerCase()
    );

    if (isSandboxDomain && hasExternalRecipients) {
      // 1. Try sending directly first
      const directAttempt = await callApi(fromEmail, initialRecipients, subject, html);
      if (directAttempt.ok) {
        return { success: true, data: directAttempt.data };
      }

      const errData = directAttempt.data || {};
      const errMsg = String(errData.message || '').toLowerCase();
      const isSandboxRestriction = 
        directAttempt.status === 403 || 
        directAttempt.status === 422 || 
        errData.name === 'validation_error' || 
        errMsg.includes('testing emails') || 
        errMsg.includes('only send');

      if (isSandboxRestriction) {
        console.warn(`ℹ️ [Resend Sandbox Handler - ${tag}] Sandbox domain cannot deliver directly to external email [${initialRecipients.join(', ')}]. Gracefully routing test notification to verified owner (${verifiedAccountEmail}).`);
        
        const sandboxNoticeHtml = `
          <div style="background-color: #fef3c7; border: 1px solid #f59e0b; border-radius: 8px; padding: 12px; margin-bottom: 20px; font-family: sans-serif; font-size: 13px; color: #92400e; direction: rtl; text-align: right;">
            <b>ℹ️ إشعار بيئة الاختبار (Resend Testing Sandbox):</b><br/>
            هذا الإشعار موجّه للعميل: <code>${escapeHtmlUtil(initialRecipients.join(', '))}</code>.<br/>
            نظراً لاستخدام نطاق الاختبار <code>onboarding@resend.dev</code>، تتيح Resend وصول الرسائل إلى البريد المعتمد للمتجر فقط (<code>${escapeHtmlUtil(verifiedAccountEmail)}</code>). لإرسال الرسائل لجميع العملاء مباشرة، يرجى تفعيل نطاقك الخاص على <a href="https://resend.com/domains" target="_blank" rel="noopener noreferrer" style="color: #b45309; text-decoration: underline;">resend.com/domains</a>.
          </div>
        `;
        const sandboxSubject = `[Sandbox - نسخة موجهة إلى ${initialRecipients[0]}] ${subject}`;

        const fallbackAttempt = await callApi(
          fromEmail, 
          [verifiedAccountEmail], 
          sandboxSubject, 
          sandboxNoticeHtml + html
        );

        if (fallbackAttempt.ok) {
          return { success: true, data: fallbackAttempt.data, sandboxNotice: true };
        }

        console.warn(`⚠️ [Resend - ${tag}] Fallback attempt failed:`, fallbackAttempt.data);
        return { success: false, error: fallbackAttempt.data };
      }

      console.warn(`⚠️ [Resend - ${tag}] Error sending email:`, directAttempt.data);
      return { success: false, error: directAttempt.data };
    }

    // Direct send (verified domain or recipient is verified email)
    const directResult = await callApi(fromEmail, initialRecipients, subject, html);
    if (directResult.ok) {
      return { success: true, data: directResult.data };
    }

    // If direct failed with sandbox validation error, recover to verified owner
    const errData = directResult.data || {};
    const errMsg = String(errData.message || '').toLowerCase();
    if (
      (directResult.status === 403 || directResult.status === 422 || errData.name === 'validation_error' || errMsg.includes('testing emails')) && 
      !initialRecipients.includes(verifiedAccountEmail)
    ) {
      console.warn(`ℹ️ [Resend Auto-Recovery - ${tag}] Routing email to verified owner (${verifiedAccountEmail})`);
      const recovery = await callApi(
        "Alaa Reklam <onboarding@resend.dev>",
        [verifiedAccountEmail],
        `[Sandbox Recovery] ${subject}`,
        html
      );
      if (recovery.ok) {
        return { success: true, data: recovery.data, sandboxNotice: true };
      }
    }

    console.warn(`⚠️ [Resend - ${tag}] Request was not successful:`, directResult.data);
    return { success: false, error: directResult.data };
  }

  // API Route to send order notifications via Resend (Rate-limited + ownership/freshness verified)
  app.post("/api/send-email", contactFormRateLimiter, async (req, res) => {
    try {
      const orderId = String(req.body?.order?.id || req.body?.orderId || req.body?.id || '').replace('#', '').trim();
      if (!orderId) {
        return res.status(400).json({ error: "Valid Order ID is required" });
      }

      // 🛡️ Security check: Must exist in Firestore (reject spoofed requests, never use body data)
      let orderDoc;
      try {
        orderDoc = await adminDb.collection("orders").doc(orderId).get();
      } catch (err: any) {
        console.error("Firestore lookup failed in /api/send-email:", err);
        return res.status(500).json({ error: "Database error verifying order" });
      }

      if (!orderDoc || !orderDoc.exists) {
        return res.status(404).json({ error: "Order does not exist in database. Spoofed requests rejected." });
      }

      const orderData = (orderDoc.data() as any) || {};

      // 🛡️ Prevent duplicate emails
      if (orderData.emailSent === true) {
        return res.status(400).json({ error: "Notification email has already been sent for this order." });
      }

      // 🛡️ Verify order age (must be created within last 15 minutes unless caller is staff)
      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      let callerUid: string | null = null;
      let isStaffCaller = false;
      if (idToken) {
        try {
          const decoded = await adminAuth.verifyIdToken(idToken);
          callerUid = decoded.uid;
          const role = await resolveUserRoleWithDbFallback(decoded);
          isStaffCaller = isOrderReadRole(role);
        } catch (_) {}
      }

      if (!isStaffCaller) {
        const createdTime = orderData.createdAt ? new Date(orderData.createdAt).getTime() : 0;
        if (createdTime && Date.now() - createdTime > 15 * 60 * 1000) {
          return res.status(403).json({ error: "Order confirmation window (15 minutes) has expired." });
        }

        if (orderData.userId) {
          if (callerUid !== orderData.userId) {
            return res.status(403).json({ error: "Forbidden: Order belongs to another user." });
          }
        } else {
          const providedToken = req.body?.token || req.body?.trackingToken || req.body?.order?.trackingToken || req.query?.token || req.headers['x-order-token'];
          if (!verifyOrderTrackingToken(orderData.trackingToken, providedToken)) {
            return res.status(403).json({ error: "Forbidden: valid tracking token required for guest order." });
          }
        }
      }

      // Strictly use Firestore verified data
      const verifiedOrder = { ...orderData, id: orderDoc.id };

      const lang = req.body?.lang || 'ar';
      const isAr = lang === 'ar';
      const subject = isAr 
        ? `🔔 طلب جديد من متجر ريكلام العلاء: ${verifiedOrder.id}` 
        : `🔔 Alaa Reklam Mağazasından Yeni Sipariş: ${verifiedOrder.id}`;

      // Construct a premium, highly detailed HTML Email Template with escaping
      const detailedAddressStr = escapeHtml(`${verifiedOrder.street || ''} ${verifiedOrder.neighborhood || ''} ${verifiedOrder.district || ''} ${verifiedOrder.city || ''}`);
      
      let itemsHtml = "";
      const orderItems = Array.isArray(verifiedOrder.items) ? verifiedOrder.items : [];
      for (const item of orderItems) {
        const itemTotal = (Number(item.unitPrice || item.price) || 0) * (Number(item.quantity) || 1);
        const widthText = item.width ? `${item.width}cm` : '';
        const heightText = item.height ? `${item.height}cm` : '';
        const dims = widthText && heightText ? `(${widthText} x ${heightText})` : '';
        
        let uploadLink = '';
        if (item.fileUrl && String(item.fileUrl).startsWith('https://')) {
          const escapedFileUrl = escapeHtml(item.fileUrl);
          uploadLink = `
            <div style="margin-top: 8px; background: #fffbeb; padding: 6px 10px; border-radius: 6px; border: 1px solid #fef3c7; display: inline-block;">
              <a href="${escapedFileUrl}" target="_blank" rel="noopener noreferrer" style="color: #b45309; text-decoration: none; font-weight: bold; font-size: 12px;">
                📂 عرض ملف التصميم المرفق / Design File
              </a>
            </div>
          `;
        }

        const safeImg = (item.image && String(item.image).startsWith('https://')) ? escapeHtml(item.image) : '';
        const safeProductName = escapeHtml(item.productName || '');
        const safeVariantName = item.variantName ? escapeHtml(item.variantName) : '';
        const safeNote = item.note ? escapeHtml(item.note) : '';

        itemsHtml += `
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 15px; margin-bottom: 12px;">
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="direction: ${isAr ? 'rtl' : 'ltr'}; text-align: ${isAr ? 'right' : 'left'};">
              <tr>
                ${safeImg ? `
                <td width="70" valign="top" style="padding-right: 12px; padding-left: 12px;">
                  <img src="${safeImg}" alt="${safeProductName}" width="60" height="60" style="border-radius: 8px; object-fit: cover; border: 1px solid #cbd5e1;" />
                </td>
                ` : ''}
                <td valign="top">
                  <div style="font-weight: bold; font-size: 14px; color: #27272a; margin-bottom: 4px;">
                    ${safeProductName} ${dims}
                  </div>
                  ${safeVariantName ? `<div style="font-size: 12px; color: #64748b; margin-bottom: 2px;">الخيار / Variant: <b>${safeVariantName}</b></div>` : ''}
                  ${safeNote ? `<div style="font-size: 12px; color: #b45309; margin-bottom: 2px;">📝 ملاحظة: ${safeNote}</div>` : ''}
                  <div style="font-size: 12px; color: #475569; margin-top: 4px;">
                    الكمية / Adet: <b>${item.quantity}</b> &nbsp;|&nbsp; السعر / Fiyat: <b>${item.price} TL</b>
                  </div>
                  ${uploadLink}
                </td>
                <td width="100" align="${isAr ? 'left' : 'right'}" valign="top" style="font-weight: bold; color: #18181b; font-size: 14px;">
                  ${itemTotal} TL
                </td>
              </tr>
            </table>
          </div>
        `;
      }

      const safeInvoiceId = escapeHtml(verifiedOrder.invoiceId || 'N/A');
      const safeNote = escapeHtml(verifiedOrder.note || '');
      const safeCustomerName = escapeHtml(verifiedOrder.customerName || '');
      const safeCustomerPhone = escapeHtml(verifiedOrder.customerPhone || '');
      const safeCustomerEmail = escapeHtml(verifiedOrder.customerEmail || 'N/A');
      const safeCity = escapeHtml(verifiedOrder.city || '');
      const safeDistrict = escapeHtml(verifiedOrder.district || '');
      const safeNeighborhood = escapeHtml(verifiedOrder.neighborhood || '');
      const safeStreet = escapeHtml(verifiedOrder.street || '');
      const safeBuildingNo = escapeHtml(verifiedOrder.buildingNo || '');
      const safeDoorNo = escapeHtml(verifiedOrder.doorNo || '');

      const htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>${subject}</title>
          <style>
            body { font-family: 'Segoe UI', system-ui, sans-serif; background-color: #f1f5f9; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
            .card { background: #ffffff; max-width: 650px; margin: 20px auto; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1); border: 1px solid #e2e8f0; }
            .header { background: linear-gradient(135deg, #18181b, #18181b); color: #ffffff; padding: 30px; text-align: center; }
            .badge { display: inline-block; padding: 6px 12px; border-radius: 9999px; font-weight: bold; font-size: 12px; text-transform: uppercase; margin-top: 10px; }
            .badge-paid { background-color: #dcfce7; color: #166534; }
            .badge-pending { background-color: #fef3c7; color: #92400e; }
            .content { padding: 30px; }
            .section-title { font-size: 16px; font-weight: bold; color: #18181b; border-bottom: 2px solid #f1f5f9; padding-bottom: 6px; margin-top: 25px; margin-bottom: 15px; }
            .info-table { width: 100%; border-collapse: collapse; margin-bottom: 15px; }
            .info-table td { padding: 8px 0; font-size: 13px; color: #334155; }
            .info-table td.label { font-weight: bold; color: #64748b; width: 35%; }
            .total-card { background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 12px; padding: 18px; margin-top: 25px; }
            .total-row { display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 13px; color: #18181b; }
            .footer { background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 20px; text-align: center; font-size: 11px; color: #64748b; }
          </style>
        </head>
        <body style="direction: ${isAr ? 'rtl' : 'ltr'}; text-align: ${isAr ? 'right' : 'left'};">
          <div class="card">
            <div class="header">
              <h1 style="margin: 0; font-size: 22px;">متجر ريكلام العلاء / Alaa Reklam</h1>
              <p style="margin: 5px 0 0; opacity: 0.9; font-size: 14px;">إشعار بطلب جديد / Yeni Sipariş Bildirimi</p>
              <div class="badge ${verifiedOrder.paymentStatus === 'paid' ? 'badge-paid' : 'badge-pending'}">
                ${verifiedOrder.paymentStatus === 'paid' ? (isAr ? 'تم الدفع وتأكيد الطلب' : 'Ödendi / Onaylandı') : (isAr ? 'بانتظار التحقق من الدفع' : 'Ödeme Bekliyor')}
              </div>
            </div>

            <div class="content">
              <div class="section-title">${isAr ? '📝 تفاصيل الطلب الأساسية' : '📝 Sipariş Genel Bilgileri'}</div>
              <table class="info-table" style="direction: ${isAr ? 'rtl' : 'ltr'};">
                <tr>
                  <td class="label">${isAr ? 'رقم الطلب:' : 'Sipariş Kodu:'}</td>
                  <td style="font-weight: bold; font-size: 15px; color: #18181b;">${verifiedOrder.id}</td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'الرقم المرجعي للفاتورة:' : 'Fatura Kodu:'}</td>
                  <td>${safeInvoiceId}</td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'تاريخ الطلب:' : 'Sipariş Tarihi:'}</td>
                  <td>${verifiedOrder.date}</td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'حالة الدفع وبوابة السداد:' : 'Ödeme Bilgisi:'}</td>
                  <td><b>${safeNote}</b></td>
                </tr>
              </table>

              <div class="section-title">${isAr ? '👤 بيانات العميل والشحن' : '👤 Müşteri ve Teslimat Bilgileri'}</div>
              <table class="info-table" style="direction: ${isAr ? 'rtl' : 'ltr'};">
                <tr>
                  <td class="label">${isAr ? 'اسم العميل الكامل:' : 'Müşteri Adı Soyadı:'}</td>
                  <td style="font-weight: bold;">${safeCustomerName}</td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'رقم الهاتف:' : 'Telefon No:'}</td>
                  <td><a href="tel:${safeCustomerPhone}" style="color: #18181b; text-decoration: none; font-weight: bold;">${safeCustomerPhone}</a></td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'البريد الإلكتروني:' : 'E-posta Adresi:'}</td>
                  <td>${safeCustomerEmail}</td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'المدينة والمديرية:' : 'İl / İlçe:'}</td>
                  <td>${safeCity} / ${safeDistrict}</td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'العنوان التفصيلي:' : 'Detaylı Adres:'}</td>
                  <td>
                    ${detailedAddressStr}
                    ${safeNeighborhood ? `<br/> حي: ${safeNeighborhood}` : ''}
                    ${safeStreet ? `<br/> شارع: ${safeStreet}` : ''}
                    ${safeBuildingNo ? `<br/> بناء رقم: ${safeBuildingNo}` : ''}
                    ${safeDoorNo ? ` - باب: ${safeDoorNo}` : ''}
                  </td>
                </tr>
              </table>

              <div class="section-title">${isAr ? '🛍️ المنتجات المطلوبة' : '🛍️ Sipariş Edilen Ürünler'}</div>
              <div>
                ${itemsHtml}
              </div>

              <div class="total-card">
                <table width="100%" cellpadding="0" cellspacing="0" border="0" style="direction: ${isAr ? 'rtl' : 'ltr'}; text-align: ${isAr ? 'right' : 'left'};">
                  <tr style="font-size: 14px; color: #475569;">
                    <td>${isAr ? 'المجموع الفرعي:' : 'Ara Toplam:'}</td>
                    <td align="${isAr ? 'left' : 'right'}" style="font-weight: bold; padding-bottom: 6px;">${verifiedOrder.subtotal || verifiedOrder.totalAmount} TL</td>
                  </tr>
                  <tr style="font-size: 18px; color: #18181b; font-weight: bold; border-top: 1px dashed #bfdbfe;">
                    <td style="padding-top: 10px;">${isAr ? 'الإجمالي الكلي:' : 'Genel Toplam:'}</td>
                    <td align="${isAr ? 'left' : 'right'}" style="padding-top: 10px; font-size: 20px; color: #111827;">${verifiedOrder.totalAmount} TL</td>
                  </tr>
                </table>
              </div>

              ${safeNote ? `
                <div style="margin-top: 20px; padding: 12px; background: #f8fafc; border-left: 4px solid #18181b; font-size: 13px; border-radius: 4px;">
                  <b>${isAr ? 'ملاحظة عامة على الطلب:' : 'Müşteri Notu:'}</b><br/>
                  ${safeNote}
                </div>
              ` : ''}
            </div>

            <div class="footer">
              <p style="margin: 0 0 5px;">هذا البريد الإلكتروني مرسل تلقائياً من متجر ريكلام العلاء.</p>
              <p style="margin: 0;">&copy; ${new Date().getFullYear()} Alaa Reklam. All rights reserved.</p>
            </div>
          </div>
        </body>
        </html>
      `;

      // Recipients: Send ONLY to store owner and verified customer email stored in Firestore document
      const recipients: string[] = ["fotoalaa21@gmail.com"];
      const customerEmail = (verifiedOrder.customerEmail || verifiedOrder.customer?.email || '').trim();
      if (customerEmail && customerEmail.includes("@") && !customerEmail.endsWith("@alaa.com")) {
        if (!recipients.includes(customerEmail)) {
          recipients.push(customerEmail);
        }
      }

      // API call to Resend using resilient dispatcher
      const sendResult = await sendResendEmail({
        to: recipients,
        subject: subject,
        html: htmlContent,
        tag: "order-confirmation"
      });

      // 🛡️ Record emailSent: true on Firestore order document to prevent duplicate sends
      try {
        await safeAdminDb(async () => {
          await adminDb.collection("orders").doc(orderId).update({ emailSent: true });
        });
      } catch (dbErr) {
        console.warn("Could not update emailSent flag on order document:", dbErr);
      }

      if (!sendResult.success && sendResult.error) {
        console.warn("⚠️ [Order Email Dispatch]:", sendResult.error?.message || sendResult.error);
        return res.json({ 
          success: false, 
          message: "Order confirmation email skipped by email provider", 
          details: sendResult.error?.message || "Delivery skipped"
        });
      }

      return res.json({ success: true, data: sendResult.data, sandboxNotice: sendResult.sandboxNotice });
    } catch (err: any) {
      console.warn("Handled error in send-email API:", err?.message || err);
      return res.json({ success: false, error: "Failed to dispatch email" });
    }
  });

  // 🛡️ Admin Order Alert Email Route (separated from public send-email, requires sales/support/super_admin privileges)
  app.post("/api/admin/send-alert", requireRoles(['sales', 'support']), async (req, res) => {
    try {
      const { order, lang, subject: customSubject } = req.body || {};
      if (!order || !order.id) {
        return res.status(400).json({ error: "Order object with valid ID is required" });
      }

      const isAr = lang === 'ar';
      const subject = customSubject || (isAr 
        ? `🔔 [تنبيه الإدارة] طلب جديد #${order.id} من متجر ريكلام العلاء` 
        : `🔔 [Admin Alert] Yeni Sipariş #${order.id} - Alaa Reklam`);

      const safeAlertOrderId = escapeHtml(order.id);
      const safeAlertName = escapeHtml(order.customerName || 'عميل');
      const safeAlertPhone = escapeHtml(order.customerPhone || 'غير متوفر');
      const safeAlertTotal = escapeHtml(order.totalAmount ?? 0);
      const safeAlertPaymentStatus = escapeHtml(order.paymentStatus || 'pending');

      const sendResult = await sendResendEmail({
        from: "Alaa Reklam Alerts <onboarding@resend.dev>",
        to: ["fotoalaa21@gmail.com"],
        subject: subject,
        html: `
          <div style="font-family: sans-serif; padding: 20px; direction: rtl; text-align: right;">
            <h2 style="color: #18181b;">📦 إشعار إداري بطلب جديد #${safeAlertOrderId}</h2>
            <p><b>اسم العميل:</b> ${safeAlertName}</p>
            <p><b>الهاتف:</b> ${safeAlertPhone}</p>
            <p><b>الإجمالي:</b> ${safeAlertTotal} TL</p>
            <p><b>حالة الدفع:</b> ${safeAlertPaymentStatus}</p>
            <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
            <p style="color: #64748b; font-size: 12px;">نظام الإشعارات الآمن لمتجر ريكلام العلاء</p>
          </div>
        `,
        tag: "admin-alert"
      });

      return res.json({ success: sendResult.success, data: sendResult.data });
    } catch (err: any) {
      console.warn("Handled error in /api/admin/send-alert:", err?.message || err);
      return res.json({ success: false, error: "Failed to send admin alert" });
    }
  });

  // API Route to send shipping tracking notification via Resend (Sales/Support/Super Admin Only)
  app.post("/api/send-shipping-email", requireRoles(['sales', 'support']), async (req, res) => {
    try {
      const { order, lang, carrier, trackingNumber } = req.body;
      if (!order) {
        return res.status(400).json({ error: "Order object is required" });
      }

      const RESEND_API_KEY = (await getSecret('RESEND_API_KEY')) || process.env.RESEND_API_KEY;
      if (!RESEND_API_KEY) {
        console.warn("RESEND_API_KEY missing on server");
      }

      const isAr = lang === 'ar';
      const subject = isAr 
        ? `🚚 تم شحن طلبك من متجر ريكلام العلاء: ${order.id}` 
        : `🚚 Siparişiniz Kargoya Verildi - Alaa Reklam: ${order.id}`;

      // Escape all parameters safely
      const safeCustomerName = escapeHtml(order.customerName || '');
      const safeCarrier = escapeHtml(carrier || '');
      const safeTrackingNumber = escapeHtml(trackingNumber || '');
      const safeOrderId = escapeHtml(order.id || '');
      const safeCity = escapeHtml(order.city || '');
      const safeDistrict = escapeHtml(order.district || '');
      const safeStreet = escapeHtml(order.street || '');
      const safeNeighborhood = escapeHtml(order.neighborhood || '');
      const safeBuildingNo = escapeHtml(order.buildingNo || '');
      const safeDoorNo = escapeHtml(order.doorNo || '');

      let trackingUrl = "";
      if (carrier === "Aras") {
        trackingUrl = `https://kargotakip.araskargo.com.tr/?code=${encodeURIComponent(trackingNumber)}`;
      } else if (carrier === "Yurtiçi") {
        trackingUrl = `https://www.yurticikargo.com/tr/online-servisler/gonderi-sorgula?code=${encodeURIComponent(trackingNumber)}`;
      } else if (carrier === "MNG") {
        trackingUrl = `https://www.mngkargo.com.tr/gonderitakip?gonderino=${encodeURIComponent(trackingNumber)}`;
      } else if (carrier === "PTT") {
        trackingUrl = `https://gonderitakip.ptt.gov.tr/Track/ActiveTrack?id=${encodeURIComponent(trackingNumber)}`;
      }

      const trackingTextAr = carrier === 'Internal' 
        ? "شحنتك يتم تسليمها عبر التوصيل الداخلي الخاص بالشركة." 
        : `شركة الشحن: ${safeCarrier} | رقم التتبع: ${safeTrackingNumber}`;
      const trackingTextTr = carrier === 'Internal' 
        ? "Kargonuz şirket içi özel kuryemiz ile teslim edilmektedir." 
        : `Kargo Firması: ${safeCarrier} | Takip Numarası: ${safeTrackingNumber}`;

      const trackingButtonHtml = (carrier !== 'Internal' && trackingUrl) ? `
        <div style="margin-top: 25px; text-align: center;">
          <a href="${trackingUrl}" target="_blank" rel="noopener noreferrer" style="background-color: #ea580c; color: #ffffff; text-decoration: none; font-weight: bold; font-size: 15px; padding: 12px 30px; border-radius: 9999px; display: inline-block; box-shadow: 0 4px 6px -1px rgba(234, 88, 12, 0.2);">
            ${isAr ? 'تتبع شحنتي 🚚' : 'Paketimi Takip Et 🚚'}
          </a>
        </div>
      ` : '';

      const htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>${subject}</title>
          <style>
            body { font-family: 'Segoe UI', system-ui, sans-serif; background-color: #f1f5f9; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
            .card { background: #ffffff; max-width: 650px; margin: 20px auto; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1); border: 1px solid #e2e8f0; }
            .header { background: linear-gradient(135deg, #ea580c, #18181b); color: #ffffff; padding: 30px; text-align: center; }
            .content { padding: 30px; }
            .section-title { font-size: 16px; font-weight: bold; color: #ea580c; border-bottom: 2px solid #f1f5f9; padding-bottom: 6px; margin-top: 25px; margin-bottom: 15px; }
            .info-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; font-size: 14px; color: #27272a; text-align: center; line-height: 1.6; }
            .footer { background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 20px; text-align: center; font-size: 11px; color: #64748b; }
          </style>
        </head>
        <body style="direction: ${isAr ? 'rtl' : 'ltr'}; text-align: ${isAr ? 'right' : 'left'};">
          <div class="card">
            <div class="header">
              <h1 style="margin: 0; font-size: 22px;">تم شحن طلبك بنجاح! / Siparişiniz Kargolandı!</h1>
              <p style="margin: 5px 0 0; opacity: 0.9; font-size: 14px;">متجر ريكلام العلاء / Alaa Reklam</p>
            </div>

            <div class="content">
              <div class="info-box">
                <p style="font-size: 16px; font-weight: bold; margin-top: 0; color: #111827;">
                  ${isAr ? `مرحباً ${safeCustomerName}،` : `Merhaba ${safeCustomerName},`}
                </p>
                <p>
                  ${isAr 
                    ? `يسعدنا إبلاغك بأنه قد تم تسليم طلبك رقم (${safeOrderId}) لشركة الشحن وبات في طريقه إليك الآن!` 
                    : `Siparişiniz (${safeOrderId}) kargo firmasına teslim edilmiştir ve şu anda size doğru yola çıkmıştır!`}
                </p>
                <div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 12px; margin: 15px 0; font-weight: bold; color: #18181b;">
                  ${isAr ? trackingTextAr : trackingTextTr}
                </div>
                ${trackingButtonHtml}
              </div>

              <div class="section-title">${isAr ? '📦 تفاصيل العنوان' : '📦 Adres Detayları'}</div>
              <p style="font-size: 13px; color: #475569; line-height: 1.5;">
                ${safeCustomerName}<br/>
                ${safeCity} / ${safeDistrict}<br/>
                ${safeStreet} ${safeNeighborhood} ${safeBuildingNo} ${safeDoorNo}
              </p>
            </div>

            <div class="footer">
              <p style="margin: 0 0 5px;">هذا البريد الإلكتروني مرسل تلقائياً من متجر ريكلام العلاء.</p>
              <p style="margin: 0;">&copy; ${new Date().getFullYear()} Alaa Reklam. All rights reserved.</p>
            </div>
          </div>
        </body>
        </html>
      `;

      const recipients: string[] = ["fotoalaa21@gmail.com"];
      if (order.customerEmail && order.customerEmail.includes("@") && !order.customerEmail.endsWith("@alaa.com")) {
        const customerEmail = order.customerEmail.trim();
        if (customerEmail && !recipients.includes(customerEmail)) {
          recipients.push(customerEmail);
        }
      }

      const sendResult = await sendResendEmail({
        to: recipients,
        subject: subject,
        html: htmlContent,
        tag: "shipping-email"
      });

      if (!sendResult.success && sendResult.error) {
        console.warn("⚠️ [Shipping Email Dispatch]:", sendResult.error?.message || sendResult.error);
        return res.json({ 
          success: false, 
          message: "Shipping email skipped by email provider", 
          details: sendResult.error?.message || "Delivery skipped"
        });
      }

      return res.json({ success: true, data: sendResult.data, sandboxNotice: sendResult.sandboxNotice });
    } catch (err: any) {
      console.warn("Handled error in send-shipping-email API:", err?.message || err);
      return res.json({ success: false, error: "Failed to dispatch shipping email" });
    }
  });

  // API Route to send order status updates via Resend (Sales/Support/Super Admin Only)
  app.post("/api/send-status-email", requireRoles(['sales', 'support']), async (req, res) => {
    try {
      const { order, lang, status } = req.body;
      if (!order) {
        return res.status(400).json({ error: "Order object is required" });
      }

      const isAr = lang === 'ar';
      
      const statusNamesAr: Record<string, string> = {
        received: 'تم استلام طلبكم وهو قيد التدقيق',
        review: 'بدأنا في مرحلة تصميم وتجهيز طلبكم',
        production: 'طلبكم الآن في مرحلة الطباعة والإنتاج الفعلي',
        packaging: 'طلبكم جاهز للشحن وهو في مرحلة التغليف الآن',
        delivery: 'تم تسليم طلبكم لشركة الشحن ليوصلكم بأسرع وقت',
        delivered: 'تم تسليم طلبكم بنجاح! يسعدنا تقييمكم للخدمة 🎉'
      };

      const statusNamesTr: Record<string, string> = {
        received: 'Siparişiniz alındı ve inceleme aşamasında',
        review: 'Tasarım ve grafik hazırlık aşamasına başlandı',
        production: 'Siparişiniz şu an baskı ve üretim sürecindedir',
        packaging: 'Siparişiniz paketlendi ve kargoya hazır hale getirildi',
        delivery: 'Siparişiniz kargo firmasına teslim edilmiştir',
        delivered: 'Siparişiniz başarıyla teslim edildi! Değerlendirmenizi bekliyoruz 🎉'
      };

      const safeCustomerName = escapeHtml(order.customerName || '');
      const safeOrderId = escapeHtml(order.id || '');
      const statusName = isAr ? (statusNamesAr[status] || status || '') : (statusNamesTr[status] || status || '');
      const safeStatusName = escapeHtml(statusName || '');

      const subject = isAr 
        ? `🔔 تحديث هام لطلبك رقم ${safeOrderId}: ${safeStatusName}` 
        : `🔔 Sipariş Durum Güncellemesi #${safeOrderId}: ${safeStatusName}`;

      const htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>${subject}</title>
          <style>
            body { font-family: 'Segoe UI', system-ui, sans-serif; background-color: #f1f5f9; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
            .card { background: #ffffff; max-width: 650px; margin: 20px auto; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1); border: 1px solid #e2e8f0; }
            .header { background: linear-gradient(135deg, #18181b, #3b82f6); color: #ffffff; padding: 30px; text-align: center; }
            .content { padding: 30px; }
            .section-title { font-size: 16px; font-weight: bold; color: #18181b; border-bottom: 2px solid #f1f5f9; padding-bottom: 6px; margin-top: 25px; margin-bottom: 15px; }
            .info-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; font-size: 14px; color: #27272a; text-align: center; line-height: 1.6; }
            .footer { background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 20px; text-align: center; font-size: 11px; color: #64748b; }
          </style>
        </head>
        <body style="direction: ${isAr ? 'rtl' : 'ltr'}; text-align: ${isAr ? 'right' : 'left'};">
          <div class="card">
            <div class="header">
              <h1 style="margin: 0; font-size: 22px;">تحديث حالة الطلب / Sipariş Durum Güncellemesi</h1>
              <p style="margin: 5px 0 0; opacity: 0.9; font-size: 14px;">متجر ريكلام العلاء / Alaa Reklam</p>
            </div>

            <div class="content">
              <p style="font-size: 16px; font-weight: bold; color: #27272a;">
                ${isAr ? `عزيزي العميل ${safeCustomerName}، تم تحديث حالة طلبك رقم ${safeOrderId} إلى:` : `Değerli Müşterimiz ${safeCustomerName}, #${safeOrderId} numaralı siparişinizin yeni durumu:`}
              </p>

              <div class="info-box" style="margin: 25px 0; border-left: 4px solid #3b82f6; border-right: 4px solid #3b82f6;">
                <span style="font-size: 18px; font-weight: 900; color: #18181b; display: block; margin-bottom: 5px;">
                  ${safeStatusName}
                </span>
                <span style="font-size: 12px; color: #64748b; font-weight: bold;">
                  ${isAr ? 'تاريخ التحديث:' : 'Güncelleme Tarihi:'} ${new Date().toLocaleDateString(isAr ? 'ar-EG-u-nu-latn' : 'tr-TR')}
                </span>
              </div>

              <p style="font-size: 13px; color: #475569; line-height: 1.6;">
                ${isAr 
                  ? 'يمكنك متابعة حالة طلبك والتصميم أولاً بأول، وتتبع الشحنة من خلال تسجيل الدخول إلى حسابك الشخصي في المتجر.' 
                  : 'Siparişinizin durumunu, tasarım süreçlerini ve kargo takibini mağazamızdaki üye profilinize giriş yaparak dilediğiniz an canlı takip edebilirsiniz.'}
              </p>

              <div style="margin-top: 25px; text-align: center;">
                <a href="${escapeHtml(resolveSafeEmailOrigin(req.headers.origin, process.env.SITE_URL))}" style="background-color: #18181b; color: #ffffff; text-decoration: none; font-weight: bold; font-size: 14px; padding: 12px 25px; border-radius: 12px; display: inline-block;">
                  ${isAr ? 'الانتقال إلى حسابي ومتابعة الطلب ↗' : 'Profilime Git ve Siparişi Takip Et ↗'}
                </a>
              </div>
            </div>

            <div class="footer">
              <p style="margin: 0;">© ${new Date().getFullYear()} Alaa Reklam. All rights reserved.</p>
              <p style="margin: 5px 0 0;">Demirtaş, 203. Cad. NO: 133, 33090 Toroslar/Mersin</p>
            </div>
          </div>
        </body>
        </html>
      `;

      const targetEmail = String(order.customerEmail || "").trim();
      const botToken = (await getSecret('TELEGRAM_BOT_TOKEN')) || process.env.TELEGRAM_BOT_TOKEN || '';

      // Also notify customer on Telegram if their order has a linked customerTelegramChatId (or look it up from Firestore)
      let customerTgChatId = String(order.customerTelegramChatId || '').trim();
      if (!customerTgChatId && order.id) {
        try {
          const ordSnap = await safeAdminDb(() => adminDb.collection("orders").doc(String(order.id)).get());
          if (ordSnap && ordSnap.exists) {
            customerTgChatId = String(ordSnap.data()?.customerTelegramChatId || '').trim();
          }
        } catch {}
      }

      let telegramCustomerNotified = false;
      if (isValidTelegramBotToken(botToken) && isValidTelegramChatId(customerTgChatId)) {
        const tgRes = await dispatchTelegramMessage({
          botToken,
          chatId: customerTgChatId,
          htmlMessage: formatCustomerOrderStatusTelegramMessage({
            orderId: String(order.id || ''),
            customerName: String(order.customerName || 'عميلنا العزيز'),
            status: String(status || order.status || 'received'),
            statusLabelAr: statusNamesAr[status] || String(status || ''),
            statusLabelTr: statusNamesTr[status] || String(status || ''),
            totalAmount: Number(order.totalAmount) || undefined,
            trackingNumber: order.trackingNumber ? String(order.trackingNumber) : undefined,
            siteUrl: process.env.SITE_URL || undefined,
          }),
        });
        telegramCustomerNotified = tgRes.sent;
      }

      if (!targetEmail || !targetEmail.includes("@") || targetEmail.endsWith("@alaa.com")) {
        return res.json({
          success: telegramCustomerNotified,
          telegramCustomerNotified,
          skipped: !telegramCustomerNotified,
          message: telegramCustomerNotified
            ? "تم إرسال إشعار تحديث الحالة للعميل عبر تيليجرام بنجاح ✅"
            : "لا يوجد بريد إلكتروني مسجل للعميل في هذا الطلب (تم تخطي الإرسال)."
        });
      }

      const sendResult = await sendResendEmail({
        to: targetEmail,
        subject: subject,
        html: htmlContent,
        tag: "status-email"
      });

      if (!sendResult.success && sendResult.error) {
        console.warn("⚠️ [Status Email Dispatch]:", sendResult.error?.message || sendResult.error);
        return res.json({ 
          success: telegramCustomerNotified, 
          telegramCustomerNotified,
          message: "Status update email skipped by email provider", 
          details: sendResult.error?.message || "Delivery skipped"
        });
      }

      return res.json({
        success: true,
        telegramCustomerNotified,
        data: sendResult.data,
        sandboxNotice: sendResult.sandboxNotice
      });
    } catch (err: any) {
      console.warn("Handled error in send-status-email API:", err?.message || err);
      return res.json({ success: false, error: "Failed to dispatch status email" });
    }
  });

  ctx.sendResendEmail = sendResendEmail;
  ctx.escapeHtml = escapeHtml;
}
