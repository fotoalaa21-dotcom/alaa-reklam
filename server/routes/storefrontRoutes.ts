import express from "express";
import crypto from "crypto";
import type { ServerContext } from "../context";
import type { Coupon } from "../../types";
import { checkAndIncrementAIQuotaAsync } from "../../utils/aiSecurity";
import { logStructured } from "../../utils/observability";
import {
  sanitizeTrustedAttachmentUrl,
  executeSpinWheelWithLock,
  COUPON_UNIFORM_INVALID_RESPONSE,
  validateBase64DataUriUpload,
  isValidFirestoreDocId,
} from "../../utils/serverSecurity";
import { MAX_ATTACHMENT_BYTES } from "../../utils/uploadAndCheckoutValidation";

export function registerStorefrontRoutes(app: express.Express, ctx: ServerContext) {
  const {
    adminDb,
    adminAuth,
    observabilityStore,
    safeAdminDb,
    saveDocReliable,
    cleanUndefined,
    getFriendlyServerErrorMessage,
    mirrorServerErrorToSystemLogs,
    getSecret,
    getCloudinaryClient,
    requireSuperAdmin,
    requireRoles,
    requireAuth,
    createRateLimiter,
    loginRateLimiter,
    spinWheelRateLimiter,
    contactFormRateLimiter,
    logErrorRateLimiter,
    couponValidationRateLimiter,
    sendAdminTelegramAlert,
    loadXlsx,
  } = ctx;

  // 🛡️ API Endpoint: Login Rate Check
  app.post("/api/auth/login-rate-check", loginRateLimiter, (req, res) => {
    res.json({ success: true, message: "Rate limit passed" });
  });

  // 📬 API Endpoint: Contact Form Submission with Rate Limiting & Daily Quota
  app.post("/api/contact-submit", contactFormRateLimiter, async (req, res) => {
    try {
      const clientIp = req.ip || "unknown";
      const quotaStatus = await checkAndIncrementAIQuotaAsync(`contact_${clientIp}`, adminDb);
      if (!quotaStatus.allowed) {
        return res.status(429).json({
          error: "تم تجاوز الحد اليومي المسموح به لإرسال رسائل التواصل. يرجى المحاولة غداً. / Günlük iletişim formu sınırı aşıldı."
        });
      }

      const { name, email, phone, subject, message, attachments } = req.body || {};
      if (!name || !message) {
        return res.status(400).json({ error: "الاسم ونص الرسالة مطلوبان" });
      }

      // 🛡️ Security: NEVER trust req.body.userId — derive caller UID strictly from verified Firebase Bearer token
      let cleanUserId = '';
      const contactAuthHeader = req.headers.authorization || '';
      if (contactAuthHeader.startsWith('Bearer ')) {
        const contactToken = contactAuthHeader.slice(7).trim();
        if (contactToken) {
          try {
            const decodedContactUser = await adminAuth.verifyIdToken(contactToken);
            cleanUserId = String(decodedContactUser.uid || '').trim().slice(0, 128);
          } catch (_) {
            // Invalid/expired token treated as guest submission (never spoofable)
          }
        }
      }

      const escapeHtmlSafe = (val: string) =>
        val
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#39;");

      const cleanName = String(name).trim().slice(0, 120);
      const cleanEmail = String(email || '').trim().slice(0, 150);
      const cleanPhone = String(phone || '').trim().slice(0, 40);
      const cleanSubject = String(subject || 'استفسار عام').trim().slice(0, 200);
      const cleanMessage = String(message).trim().slice(0, 3000);
      const nowIso = new Date().toISOString();

      // Process up to 3 optional file/image attachments safely (strict trusted host OR MIME + magic bytes + unified 8MB cap)
      const savedAttachments: Array<{ name: string; url: string; type: string; size: number }> = [];
      if (Array.isArray(attachments) && attachments.length > 0) {
        const cloudinaryClient = await getCloudinaryClient().catch(() => null);
        for (const rawAtt of attachments.slice(0, 3)) {
          if (!rawAtt || typeof rawAtt !== 'object') continue;
          const attName = String(rawAtt.name || 'attachment').trim().slice(0, 140);
          const attType = String(rawAtt.type || 'application/octet-stream').trim().slice(0, 100);
          const attSize = Number(rawAtt.size) || 0;
          let finalUrl = '';

          if (typeof rawAtt.url === 'string' && rawAtt.url.trim()) {
            const safeExternalUrl = sanitizeTrustedAttachmentUrl(rawAtt.url);
            if (!safeExternalUrl) {
              return res.status(400).json({ error: "رابط المرفق غير صالح أو غير موثوق." });
            }
            finalUrl = safeExternalUrl;
          } else if (typeof rawAtt.dataUrl === 'string' && rawAtt.dataUrl.startsWith('data:')) {
            const attValidation = validateBase64DataUriUpload(rawAtt.dataUrl, MAX_ATTACHMENT_BYTES, attName);
            if (!attValidation.valid) {
              return res.status(400).json({
                error: attValidation.error || "المرفق غير مدعوم. الصيغ المسموحة: AI, CDR, PDF, SVG, JPEG, PNG, WebP بحد أقصى 8 ميغابايت."
              });
            }
            if (!cloudinaryClient) {
              return res.status(503).json({
                error: "تعذر رفع المرفق لأن خدمة التخزين السحابي غير مهيأة حالياً."
              });
            }
            try {
              const uploadRes = await cloudinaryClient.uploader.upload(rawAtt.dataUrl, {
                folder: 'alaa_reklam/contact_attachments',
                resource_type: attValidation.isRawPrintFile ? 'raw' : 'image',
                use_filename: true,
                unique_filename: true,
                tags: ['alaa_reklam', 'contact_form'],
              });
              if (!uploadRes?.secure_url) {
                return res.status(502).json({
                  error: "فشل رفع أحد المرفقات إلى التخزين السحابي. يرجى المحاولة مرة أخرى."
                });
              }
              finalUrl = uploadRes.secure_url;
            } catch (uploadErr) {
              console.warn("Contact attachment Cloudinary upload error:", uploadErr);
              return res.status(502).json({
                error: "فشل رفع أحد المرفقات إلى التخزين السحابي. يرجى المحاولة مرة أخرى."
              });
            }
          } else {
            return res.status(400).json({
              error: "تعذر قراءة بيانات المرفق المرسل. يرجى إعادة إرفاق الملف والمحاولة مرة أخرى."
            });
          }

          savedAttachments.push({
            name: attName,
            url: finalUrl,
            type: attType,
            size: attSize,
          });
        }
      }

      // 1. Log contact message to Firestore contact_messages & activity_logs
      await safeAdminDb(async () => {
        const contactRef = adminDb.collection("contact_messages").doc();
        await contactRef.set({
          id: contactRef.id,
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          subject: cleanSubject,
          message: cleanMessage,
          ...(cleanUserId ? { userId: cleanUserId } : {}),
          ...(savedAttachments.length > 0 ? { attachments: savedAttachments } : {}),
          ip: clientIp,
          status: 'unread',
          createdAt: nowIso
        });

        // Add real-time activity log for the admin dashboard
        const activityRef = adminDb.collection("activity_logs").doc();
        const attTag = savedAttachments.length > 0 ? ` | 📎 ${savedAttachments.length} مرفق` : '';
        await activityRef.set({
          id: activityRef.id,
          action: `📬 رسالة تواصل جديدة من ${cleanName}: "${cleanSubject}"`,
          user: cleanName,
          timestamp: nowIso,
          details: `هاتف: ${cleanPhone || 'غير محدد'} | بريد: ${cleanEmail || 'غير محدد'}${attTag} | نص: ${cleanMessage.slice(0, 100)}`
        });
      });

      // 2. Dispatch instant server-side Telegram Alert via settings/api_vault (non-blocking)
      void sendAdminTelegramAlert(
        [
          `<b>📬 رسالة تواصل جديدة عبر نموذج الموقع!</b>`,
          `<b>━━━━━━━━━━━━━━━</b>`,
          `<b>الاسم:</b> ${escapeHtmlSafe(cleanName)}`,
          `<b>البريد:</b> ${escapeHtmlSafe(cleanEmail || 'غير محدد')}`,
          `<b>الهاتف:</b> <code>${escapeHtmlSafe(cleanPhone || 'غير محدد')}</code>`,
          `<b>الموضوع:</b> ${escapeHtmlSafe(cleanSubject)}`,
          `<b>الرسالة:</b>\n${escapeHtmlSafe(cleanMessage).slice(0, 800)}`,
          ...(savedAttachments.length > 0 ? [`<b>المرفقات:</b> ${savedAttachments.length}`] : []),
          `<b>━━━━━━━━━━━━━━━</b>`,
        ].join('\n'),
        'contact-submit'
      ).catch(() => {});

      // 3. Email Admin Notification via Resend if configured
      const RESEND_API_KEY = (await getSecret('RESEND_API_KEY')) || process.env.RESEND_API_KEY;
      const adminEmail = process.env.ADMIN_ALERT_EMAIL || "fotoalaa21@gmail.com";

      if (RESEND_API_KEY) {
        try {
          const attachmentsHtml = savedAttachments.length > 0
            ? `
              <tr style="border-top: 1px solid #f1f5f9;">
                <td style="color: #64748b; font-weight: bold; vertical-align: top;">📎 المرفقات:</td>
                <td style="color: #27272a;">
                  ${savedAttachments
                    .map((att) =>
                      att.url
                        ? `<div style="margin-bottom: 4px;"><a href="${escapeHtmlSafe(att.url)}" target="_blank" style="color: #ea580c; font-weight: bold;">${escapeHtmlSafe(att.name)}</a></div>`
                        : `<div style="margin-bottom: 4px;">${escapeHtmlSafe(att.name)}</div>`
                    )
                    .join('')}
                </td>
              </tr>
            `
            : '';

          const emailHtml = `
            <div dir="rtl" style="font-family: Arial, sans-serif; background-color: #f8fafc; padding: 24px; color: #27272a;">
              <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);">
                <div style="background: linear-gradient(135deg, #f97316 0%, #ea580c 100%); padding: 24px; text-align: center; color: #ffffff;">
                  <h1 style="margin: 0; font-size: 20px; font-weight: bold;">📬 رسالة تواصل جديدة عبر الموقع</h1>
                  <p style="margin: 6px 0 0 0; font-size: 13px; opacity: 0.9;">شركة العلاء للدعاية والإعلان والطباعة</p>
                </div>
                <div style="padding: 24px;">
                  <table width="100%" cellpadding="8" cellspacing="0" style="border-collapse: collapse; font-size: 14px;">
                    <tr style="border-bottom: 1px solid #f1f5f9;">
                      <td style="color: #64748b; font-weight: bold; width: 120px;">👤 الاسم:</td>
                      <td style="color: #18181b; font-weight: bold;">${escapeHtmlSafe(cleanName)}</td>
                    </tr>
                    <tr style="border-bottom: 1px solid #f1f5f9;">
                      <td style="color: #64748b; font-weight: bold;">📧 البريد الإلكتروني:</td>
                      <td style="color: #18181b;">${escapeHtmlSafe(cleanEmail || 'غير محدد')}</td>
                    </tr>
                    <tr style="border-bottom: 1px solid #f1f5f9;">
                      <td style="color: #64748b; font-weight: bold;">📱 الهاتف:</td>
                      <td style="color: #18181b; direction: ltr; text-align: right;">${escapeHtmlSafe(cleanPhone || 'غير محدد')}</td>
                    </tr>
                    <tr style="border-bottom: 1px solid #f1f5f9;">
                      <td style="color: #64748b; font-weight: bold;">📌 الموضوع:</td>
                      <td style="color: #ea580c; font-weight: bold;">${escapeHtmlSafe(cleanSubject)}</td>
                    </tr>
                    <tr>
                      <td style="color: #64748b; font-weight: bold; vertical-align: top;">💬 نص الرسالة:</td>
                      <td style="color: #27272a; line-height: 1.6; background-color: #f8fafc; padding: 12px; border-radius: 8px; border: 1px solid #e2e8f0;">
                        ${escapeHtmlSafe(cleanMessage).replace(/\n/g, '<br/>')}
                      </td>
                    </tr>
                    ${attachmentsHtml}
                  </table>
                  <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #f1f5f9; text-align: center; font-size: 12px; color: #94a3b8;">
                    تم الإرسال تلقائياً في: ${new Date().toLocaleString('ar-EG-u-nu-latn')}
                  </div>
                </div>
              </div>
            </div>
          `;

          await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${RESEND_API_KEY}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              from: "Alaa Reklam <onboarding@resend.dev>",
              to: [adminEmail],
              subject: `📬 [استفسار موقع جديد] ${cleanName} - ${cleanSubject}`,
              html: emailHtml
            })
          });
        } catch (mailErr) {
          console.warn("Could not dispatch contact email via Resend:", mailErr);
        }
      } else {
        console.log(`[Contact Form Received] From: ${cleanName} (${cleanEmail} / ${cleanPhone}) | Subject: ${cleanSubject} | Attachments: ${savedAttachments.length}`);
      }

      return res.json({
        success: true,
        message: "تم استلام رسالتك بنجاح، سيقوم فريق خدمة العملاء بالرد عليك قريباً."
      });
    } catch (err: any) {
      console.error("Error in /api/contact-submit:", err);
      return res.status(500).json({ error: "فشل إرسال الرسالة. يرجى المحاولة مرة أخرى." });
    }
  });

  // 🛡️ UGC Review Moderation Report Endpoint (Rate-limited & Validated)
  const reviewReportRateLimiter = createRateLimiter({
    bucketName: "review_report",
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: "تم إرسال عدد كبير من البلاغات. يرجى المحاولة لاحقاً."
  });

  app.post("/api/reviews/report", reviewReportRateLimiter, async (req, res) => {
    try {
      const { reportId, reviewId, productId, reviewerName, reviewSnippet, reason, details } = req.body || {};
      const ALLOWED_REASONS = new Set(['spam', 'offensive', 'misleading', 'inappropriate', 'other']);

      const cleanReviewId = String(reviewId || '').trim().slice(0, 128);
      const cleanProductId = String(productId || 'STORE_GENERAL').trim().slice(0, 128);
      const cleanReason = ALLOWED_REASONS.has(String(reason)) ? String(reason) : 'other';
      const cleanReviewerName = String(reviewerName || '').trim().slice(0, 120);
      const cleanSnippet = String(reviewSnippet || '').trim().slice(0, 400);
      const cleanDetails = String(details || '').trim().slice(0, 500);
      const cleanReportId =
        typeof reportId === 'string' && /^[a-zA-Z0-9_-]{4,128}$/.test(reportId.trim())
          ? reportId.trim()
          : `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      if (!cleanReviewId) {
        return res.status(400).json({ error: "معرّف التقييم مطلوب لتقديم البلاغ." });
      }

      // Optionally resolve verified reporter UID if Bearer token is present (never trust client-supplied reporterUid)
      let verifiedReporterUid: string | null = null;
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ') && adminAuth) {
        try {
          const decoded = await adminAuth.verifyIdToken(authHeader.split('Bearer ')[1].trim());
          verifiedReporterUid = decoded?.uid || null;
        } catch {}
      }

      const record = {
        reviewId: cleanReviewId,
        productId: cleanProductId,
        reviewerName: cleanReviewerName,
        reviewSnippet: cleanSnippet,
        reason: cleanReason,
        details: cleanDetails,
        reporterUid: verifiedReporterUid,
        status: 'open',
        createdAt: new Date().toISOString().slice(0, 64),
      };

      if (!adminDb) {
        return res.status(503).json({ error: "تعذّر حفظ البلاغ حالياً. يرجى المحاولة لاحقاً." });
      }
      try {
        await adminDb.collection('review_reports').doc(cleanReportId).set(record);
      } catch (dbErr) {
        console.warn("Could not persist review report via Admin DB:", dbErr);
        return res.status(503).json({ error: "تعذّر حفظ البلاغ حالياً. يرجى المحاولة لاحقاً." });
      }

      return res.json({ success: true, id: cleanReportId, persisted: true });
    } catch (err: any) {
      console.error("Error in /api/reviews/report:", err);
      return res.status(500).json({ error: "تعذّر إرسال البلاغ حالياً." });
    }
  });

  // 🛡️ Product Manager Questions Endpoint (Rate-limited, Strict Field/Size Validation, Admin SDK Only)
  const managerQuestionRateLimiter = createRateLimiter({
    bucketName: "manager_questions",
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: "تم إرسال عدد كبير من الأسئلة. يرجى المحاولة لاحقاً."
  });

  app.post("/api/manager-questions", managerQuestionRateLimiter, async (req, res) => {
    try {
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return res.status(400).json({ error: "بيانات السؤال غير صالحة." });
      }

      const cleanProductId = typeof body.productId === 'string' ? body.productId.trim() : '';
      const cleanQuestion = typeof body.question === 'string' ? body.question.trim() : '';
      const cleanProductName = typeof body.productName === 'string' ? body.productName.trim().slice(0, 300) : '';
      const cleanUserEmail = typeof body.userEmail === 'string' ? body.userEmail.trim().slice(0, 320) : '';
      const cleanUserName = typeof body.userName === 'string' ? body.userName.trim().slice(0, 200) : '';

      if (!cleanProductId || cleanProductId.length > 100) {
        return res.status(400).json({ error: "معرّف المنتج غير صالح." });
      }
      if (!cleanQuestion || cleanQuestion.length > 2000) {
        return res.status(400).json({ error: "يرجى كتابة سؤال صالح (بحد أقصى 2000 حرف)." });
      }

      // Optionally resolve verified UID from Bearer token (never trust client-supplied userId)
      let verifiedUserId: string | null = null;
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ') && adminAuth) {
        try {
          const decoded = await adminAuth.verifyIdToken(authHeader.split('Bearer ')[1].trim());
          verifiedUserId = decoded?.uid || null;
        } catch {}
      }

      if (!adminDb) {
        return res.status(503).json({ error: "تعذّر حفظ سؤالك حالياً. يرجى المحاولة لاحقاً." });
      }

      const record = cleanUndefined({
        productId: cleanProductId,
        productName: cleanProductName || undefined,
        question: cleanQuestion,
        userEmail: cleanUserEmail || undefined,
        userName: cleanUserName || undefined,
        userId: verifiedUserId,
        createdAt: new Date().toISOString().slice(0, 64),
      });

      const docRef = await adminDb.collection('manager_questions').add(record);
      return res.json({ success: true, id: docRef.id });
    } catch (err: any) {
      console.error("Error in /api/manager-questions:", err);
      return res.status(500).json({ error: "تعذّر إرسال السؤال حالياً." });
    }
  });

  // (Canonical /robots.txt is served below at line 6311 with full Disallow rules)

  // 📊 Google Sheets CSV Live Proxy Endpoint with Strict Hostname Allowlist (SSRF Protected)
  const ALLOWED_GOOGLE_SHEET_HOSTS = new Set([
    'docs.google.com',
    'drive.google.com',
    'drive.usercontent.google.com'
  ]);

  function isSafeGoogleSheetUrl(rawUrl: string): boolean {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:') return false;
      if (!ALLOWED_GOOGLE_SHEET_HOSTS.has(parsed.hostname.toLowerCase())) return false;
      return true;
    } catch {
      return false;
    }
  }

  app.post("/api/proxy-sheet-csv", requireRoles(['super_admin', 'sales', 'content_manager']), async (req, res) => {
    try {
      const { url } = req.body || {};
      if (!url || typeof url !== 'string') {
        return res.status(400).json({ error: "يرجى إدخال رابط جدول بيانات صالح" });
      }

      const inputUrl = url.trim();
      const urlsToTry: { url: string; isBinary?: boolean }[] = [];

      // Extract GID if present
      const gidMatch = inputUrl.match(/[#&?]gid=([0-9]+)/);
      const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '';
      const cacheBust = `&_t=${Date.now()}`;

      // 1. Direct CSV / Published URL (Only if on allowed Google hostname)
      if (
        isSafeGoogleSheetUrl(inputUrl) &&
        (inputUrl.includes('/pub?output=csv') || inputUrl.includes('/export?format=csv') || inputUrl.includes('out:csv'))
      ) {
        urlsToTry.push({ url: `${inputUrl}${inputUrl.includes('?') ? '&' : '?'}_t=${Date.now()}` });
      }

      // 2. Published Web Sheet (d/e/2PACX-...)
      const pubMatch = inputUrl.match(/\/spreadsheets\/d\/e\/([a-zA-Z0-9-_]{20,100})/);
      if (pubMatch) {
        const pubId = pubMatch[1];
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/e/${pubId}/pub?output=csv${gidParam}${cacheBust}` });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/e/${pubId}/pub?output=tsv${gidParam}${cacheBust}` });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/e/${pubId}/pub?output=xlsx${gidParam}${cacheBust}`, isBinary: true });
      }

      // 3. Drive File Link (drive.google.com/file/d/...) or open?id=...
      const driveMatch = inputUrl.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([a-zA-Z0-9-_]{20,80})/);
      if (driveMatch) {
        const driveId = driveMatch[1];
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${driveId}/gviz/tq?tqx=out:csv${gidParam}${cacheBust}` });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${driveId}/export?format=csv${gidParam}${cacheBust}` });
        urlsToTry.push({ url: `https://drive.google.com/uc?export=download&id=${driveId}&_t=${Date.now()}`, isBinary: true });
      }

      // 4. Standard Google Sheets doc ID (/spreadsheets/d/...)
      const sheetIdMatch = inputUrl.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9-_]{20,80})/);
      if (sheetIdMatch) {
        const sheetId = sheetIdMatch[1];
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${gidParam}${cacheBust}` });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv${gidParam}${cacheBust}` });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=tsv${gidParam}${cacheBust}` });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=xlsx&_t=${Date.now()}`, isBinary: true });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:json${gidParam}${cacheBust}` });
      }

      // 5. If user pasted just a Google Sheet ID directly
      if (/^[a-zA-Z0-9-_]{30,60}$/.test(inputUrl)) {
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${inputUrl}/gviz/tq?tqx=out:csv&_t=${Date.now()}` });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${inputUrl}/export?format=csv&_t=${Date.now()}` });
      }

      if (urlsToTry.length === 0) {
        return res.status(400).json({
          error: "الرابط غير مدعوم. يُسمح فقط بروابط جداول بيانات Google (docs.google.com / drive.google.com) عبر HTTPS."
        });
      }

      const MAX_BYTES = 10 * 1024 * 1024; // 10MB max
      let lastError = '';

      for (const item of urlsToTry) {
        if (!isSafeGoogleSheetUrl(item.url)) continue;

        try {
          const fetchCtrl = new AbortController();
          const fetchTimeout = setTimeout(() => fetchCtrl.abort(), 5000);

          let currentUrl = item.url;
          let response: Response | null = null;

          // Follow up to 3 redirects manually, validating every redirect target against SSRF
          for (let hop = 0; hop < 4; hop++) {
            const hopRes = await fetch(currentUrl, {
              headers: {
                'User-Agent': 'Mozilla/5.0 (Alaa-Reklam-Sheet-Sync)',
                'Accept': item.isBinary ? '*/*' : 'text/csv,text/plain,application/json,*/*'
              },
              redirect: 'manual',
              signal: fetchCtrl.signal
            });

            if (hopRes.status >= 300 && hopRes.status < 400) {
              const location = hopRes.headers.get('location');
              if (!location) break;
              const resolvedUrl = new URL(location, currentUrl).toString();
              const resolvedHost = new URL(resolvedUrl).hostname.toLowerCase();
              if (
                !resolvedUrl.startsWith('https://') ||
                (!ALLOWED_GOOGLE_SHEET_HOSTS.has(resolvedHost) && !resolvedHost.endsWith('.googleusercontent.com'))
              ) {
                throw new Error('Redirect target hostname is not permitted');
              }
              currentUrl = resolvedUrl;
              continue;
            }

            response = hopRes;
            break;
          }

          clearTimeout(fetchTimeout);
          if (!response || !response.ok) {
            lastError = response ? `Status ${response.status}: ${response.statusText}` : 'Redirect limit or invalid response';
            continue;
          }

          const contentLength = Number(response.headers.get('content-length') || 0);
          if (contentLength > MAX_BYTES) {
            lastError = 'Sheet file size exceeds 10MB limit';
            continue;
          }

          // Case A: Binary XLSX/buffer
          if (item.isBinary) {
            const arrayBuf = await response.arrayBuffer();
            if (arrayBuf && arrayBuf.byteLength > 100 && arrayBuf.byteLength <= MAX_BYTES) {
              try {
                const XLSX = await loadXlsx();
                const wb = XLSX.read(new Uint8Array(arrayBuf), { type: 'array' });
                if (wb.SheetNames && wb.SheetNames.length > 0) {
                  const ws = wb.Sheets[wb.SheetNames[0]];
                  const csvText = XLSX.utils.sheet_to_csv(ws);
                  if (csvText && csvText.trim().length > 10) {
                    return res.json({ success: true, csvText });
                  }
                }
              } catch (_) {}
            }
          }

          const text = await response.text();
          if (text.length > MAX_BYTES) {
            lastError = 'Sheet text size exceeds 10MB limit';
            continue;
          }
          const trimmed = text.trim();

          // Case B: GViz JSON response
          if (trimmed.includes('google.visualization.Query.setResponse(')) {
            try {
              const jsonStr = trimmed.replace(/^[^{]*/, '').replace(/[^}]*$/, '');
              const parsed = JSON.parse(jsonStr);
              if (parsed.table && parsed.table.rows) {
                const matrix: any[][] = [];
                const headers = (parsed.table.cols || []).map((c: any) => c.label || c.id || '');
                matrix.push(headers);
                parsed.table.rows.forEach((r: any) => {
                  const rowValues = (r.c || []).map((cell: any) => (cell ? (cell.v !== undefined ? cell.v : (cell.f || '')) : ''));
                  matrix.push(rowValues);
                });
                const XLSX = await loadXlsx();
                const ws = XLSX.utils.aoa_to_sheet(matrix);
                const csvText = XLSX.utils.sheet_to_csv(ws);
                if (csvText && csvText.trim().length > 10) {
                  return res.json({ success: true, csvText });
                }
              }
            } catch (_) {}
          }

          // Case C: Pure CSV / TSV text (check it's not an HTML login/error page)
          if (!trimmed.startsWith('<!DOCTYPE') && !trimmed.startsWith('<html') && trimmed.length > 0) {
            return res.json({ success: true, csvText: trimmed });
          }

          if (trimmed.includes('accounts.google.com') || trimmed.includes('ServiceLogin') || trimmed.includes('Sign in')) {
            lastError = 'الجدول محمي وخاص (يتطلب تسجيل الدخول). يرجى تغيير إذن المشاركة إلى "أي شخص لديه الرابط يمكنه العرض".';
          }
        } catch (e: any) {
          lastError = e.message;
        }
      }

      return res.status(400).json({
        error: lastError || `تعذر جلب الجدول. تأكد من ضبط إذن مشاركة جدول Google على: (أي شخص لديه الرابط يمكنه العرض - Anyone with the link can view).`
      });
    } catch (err: any) {
      console.error("Error in /api/proxy-sheet-csv:", err);
      return res.status(500).json({ error: getFriendlyServerErrorMessage(err, "فشل جلب بيانات جدول جوجل") });
    }
  });

  // 🎟️ Server-Side Coupon Validation Endpoint (Protects Firestore coupons collection & prevents coupon enumeration)
  app.post("/api/coupons/validate", couponValidationRateLimiter, async (req, res) => {
    try {
      const { code, orderSubtotal = 0 } = req.body || {};
      const cleanCode = String(code || '').trim().toUpperCase();
      if (!cleanCode || cleanCode.length > 50 || !isValidFirestoreDocId(cleanCode, 50)) {
        return res.status(400).json(COUPON_UNIFORM_INVALID_RESPONSE);
      }

      const rawSubtotal = Number(orderSubtotal);
      const subtotalNum = Number.isFinite(rawSubtotal) && rawSubtotal >= 0 ? rawSubtotal : 0;

      let foundCoupon: Coupon | null = null;
      try {
        const qSnap = await adminDb.collection("coupons").where("code", "==", cleanCode).limit(1).get();
        if (!qSnap.empty) {
          foundCoupon = { id: qSnap.docs[0].id, ...qSnap.docs[0].data() } as Coupon;
        } else {
          const docSnap = await adminDb.collection("coupons").doc(cleanCode).get();
          if (docSnap.exists) {
            foundCoupon = { id: docSnap.id, ...docSnap.data() } as Coupon;
          }
        }
      } catch (dbErr) {
        console.warn("⚠️ [Coupons Validate] Firestore read failed:", (dbErr as any)?.message || dbErr);
        return res.status(503).json({
          valid: false,
          messageAr: "تعذر التحقق من الكوبون حالياً، يرجى المحاولة لاحقاً.",
          messageTr: "Kupon şu anda doğrulanamıyor, lütfen daha sonra tekrar deneyin."
        });
      }

      if (!foundCoupon || (foundCoupon as Coupon).isActive === false) {
        return res.status(400).json(COUPON_UNIFORM_INVALID_RESPONSE);
      }

      const couponObj = foundCoupon as Coupon;
      if (couponObj.expiryDate) {
        const expTime = new Date(couponObj.expiryDate).getTime();
        if (!isNaN(expTime) && Date.now() > expTime) {
          return res.status(400).json(COUPON_UNIFORM_INVALID_RESPONSE);
        }
      }

      if (
        typeof couponObj.usageLimit === 'number' &&
        couponObj.usageLimit > 0 &&
        (Number(couponObj.usedCount) || 0) >= couponObj.usageLimit
      ) {
        return res.status(400).json(COUPON_UNIFORM_INVALID_RESPONSE);
      }

      // Optional authenticated user extraction for user-bound or perUserLimit coupons
      let callerUid: string | null = null;
      const authHeader = req.headers.authorization || '';
      if (authHeader.startsWith('Bearer ')) {
        try {
          const decoded = await adminAuth.verifyIdToken(authHeader.slice(7).trim());
          callerUid = decoded.uid || null;
        } catch {}
      }

      // Uniform response prevents attackers from probing user-bound / SPIN- coupon existence
      if (couponObj.userId && couponObj.userId !== callerUid) {
        return res.status(400).json(COUPON_UNIFORM_INVALID_RESPONSE);
      }

      if (typeof couponObj.perUserLimit === 'number' && couponObj.perUserLimit > 0) {
        const usedByMap = (couponObj as any).usedBy || {};
        const userUsedCount = callerUid ? (Number(usedByMap[callerUid]) || 0) : 0;
        if (!callerUid || userUsedCount >= couponObj.perUserLimit) {
          return res.status(400).json(COUPON_UNIFORM_INVALID_RESPONSE);
        }
      }

      const minOrder = Number(couponObj.minOrderAmount) || 0;
      if (subtotalNum > 0 && minOrder > 0 && subtotalNum < minOrder) {
        return res.status(400).json({
          valid: false,
          minOrderAmount: minOrder,
          messageAr: `الحد الأدنى للطلب لاستخدام هذا الكوبون هو ${minOrder} TL.`,
          messageTr: `Bu kuponu kullanmak için minimum sipariş tutarı ${minOrder} TL olmalıdır.`
        });
      }

      return res.json({
        valid: true,
        coupon: {
          id: couponObj.id,
          code: couponObj.code,
          discountType: couponObj.discountType || (couponObj.discountPercent ? 'percent' : 'fixed'),
          discountPercent: Number(couponObj.discountPercent) || 0,
          discountAmount: Number(couponObj.discountAmount) || 0,
          minOrderAmount: minOrder,
          isActive: true,
          expiryDate: couponObj.expiryDate || undefined,
          titleAr: couponObj.titleAr || '',
          titleTr: couponObj.titleTr || ''
        }
      });
    } catch (err: any) {
      console.error("Error in /api/coupons/validate:", err);
      return res.status(500).json({
        valid: false,
        messageAr: "حدث خطأ أثناء التحقق من الكوبون.",
        messageTr: "Kupon doğrulanırken bir hata oluştu."
      });
    }
  });

  // 🎟️ Public Promotional Coupons Showcase Endpoint (Returns only non-private active store coupons)
  app.get("/api/coupons/public", async (_req, res) => {
    const snap = await safeAdminDb(() =>
      adminDb.collection("coupons").where("isActive", "==", true).limit(30).get()
    );
    if (!snap) {
      return res.json({ success: true, coupons: [] });
    }
    const list: any[] = [];
    snap.docs.forEach(doc => {
      const d = doc.data();
      // Exclude user-specific Spin Wheel coupons from public listing
      if (d.userId || String(d.code || '').startsWith('SPIN-')) return;
      list.push({
        id: doc.id,
        code: d.code,
        discountType: d.discountType,
        discountPercent: d.discountPercent,
        discountAmount: d.discountAmount,
        minOrderAmount: d.minOrderAmount,
        isActive: d.isActive,
        expiryDate: d.expiryDate,
        titleAr: d.titleAr,
        titleTr: d.titleTr,
        descriptionAr: d.descriptionAr,
        descriptionTr: d.descriptionTr,
        badgeAr: d.badgeAr,
        badgeTr: d.badgeTr,
        categoryTagAr: d.categoryTagAr,
        categoryTagTr: d.categoryTagTr
      });
    });
    return res.json({ success: true, coupons: list });
  });

  // Client & Firebase Web error logging endpoint (rate-limited, strictly validated, max 20KB size)
  app.post("/api/log-error", logErrorRateLimiter, (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: "Invalid error payload." });
    }
    const rawSize = JSON.stringify(body).length;
    if (rawSize > 20480) { // 20KB limit
      return res.status(413).json({ error: "Payload too large. Max 20KB allowed." });
    }
    const { error, info, page, userAgent, source, code, operation } = body as Record<string, unknown>;
    const rawMsg = typeof error === 'string' ? error : (error && typeof error === 'object' && typeof (error as any).message === 'string' ? (error as any).message : 'Client Error');
    const cleanErrMsg = String(rawMsg).slice(0, 320);
    const cleanPage = typeof page === 'string' ? page.split('?')[0].slice(0, 200) : '/';
    const cleanSource = source === 'firebase_client' ? 'firebase_client' : 'client';
    const cleanCode = typeof code === 'string' ? code.slice(0, 64) : undefined;
    const cleanOperation = typeof operation === 'string' ? operation.slice(0, 120) : undefined;
    const reqId = typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'] : undefined;

    observabilityStore.recordClientError({
      message: cleanErrMsg,
      page: cleanPage,
      requestId: reqId,
      source: cleanSource,
      code: cleanCode,
      operation: cleanOperation,
    });
    logStructured('error', cleanSource === 'firebase_client' ? 'FIREBASE_CLIENT_ERROR' : 'CLIENT_ERROR_LOGGED', {
      error: cleanErrMsg,
      info: typeof info === 'string' ? info.slice(0, 400) : undefined,
      page: cleanPage,
      code: cleanCode,
      operation: cleanOperation,
      userAgent: typeof userAgent === 'string' ? userAgent.slice(0, 200) : undefined,
    });
    if (cleanSource === 'firebase_client') {
      void mirrorServerErrorToSystemLogs({
        type: 'firebase_error',
        message: cleanErrMsg,
        route: cleanPage,
        code: cleanCode,
        operation: cleanOperation,
        requestId: reqId,
      });
    }
    res.json({ success: true });
  });

  // 🎡 IN-MEMORY FALLBACK STORE FOR SPIN WHEEL (Disabled by default until enabled by Super Admin)
  let memorySpinConfig = {
    enabledAfterLogin: false,
    enabledAfterPurchase: false,
    spinsAllowedPerPeriod: 1,
    periodInDays: 1,
    prizes: [
      { id: "prize_1", discountAmount: 10, probability: 40, minOrderValue: 100, label: "خصم 10 TL" },
      { id: "prize_2", discountAmount: 25, probability: 30, minOrderValue: 250, label: "خصم 25 TL" },
      { id: "prize_3", discountAmount: 50, probability: 20, minOrderValue: 500, label: "خصم 50 TL" },
      { id: "prize_4", discountAmount: 100, probability: 10, minOrderValue: 1000, label: "خصم 100 TL" }
    ]
  };
  const memorySpinHistory: Array<{ userId: string; timestampMs: number; prizeId: string; couponCode: string; triggerType: string }> = [];

  // 🎡 SPIN WHEEL CONFIG ENDPOINTS
  app.get("/api/spin-wheel-config", async (req, res) => {
    const snap = await safeAdminDb(async () => {
      const docRef = adminDb.collection("spin_wheel_config").doc("default");
      return await docRef.get();
    });
    if (snap && snap.exists) {
      memorySpinConfig = snap.data() as any;
    }
    return res.json({ success: true, config: memorySpinConfig });
  });

  app.post("/api/spin-wheel-config", requireSuperAdmin, async (req, res) => {
    try {
      const { config } = req.body;
      if (!config || !Array.isArray(config.prizes)) {
        return res.status(400).json({ error: "Invalid config object" });
      }
      const saved = await saveDocReliable("spin_wheel_config", "default", config, { merge: true });
      if (!saved) {
        return res.status(503).json({ success: false, error: "تعذر حفظ إعدادات عجلة الحظ في قاعدة البيانات حالياً." });
      }
      memorySpinConfig = { ...memorySpinConfig, ...config };
      return res.json({ success: true });
    } catch (err: any) {
      console.error("Error saving spin wheel config:", err);
      return res.status(500).json({ error: "Error saving config" });
    }
  });

  // 🎡 SECURE SPIN WHEEL ENDPOINT (Requires verified user email, valid triggerType, and paid orderId for afterPurchase)
  app.post("/api/spin-wheel", requireAuth, spinWheelRateLimiter, async (req, res) => {
    try {
      const decodedUser = (req as any).user;
      const userId = decodedUser?.uid;
      const { triggerType, orderId } = req.body || {};
      if (!userId) {
        return res.status(401).json({ success: false, reason: "Authentication token with valid uid is required" });
      }

      if (decodedUser?.email_verified !== true) {
        return res.status(403).json({
          success: false,
          reason: "يرجى تأكيد بريدك الإلكتروني أولاً للاستفادة من جوائز عجلة الحظ."
        });
      }

      if (triggerType !== 'afterLogin' && triggerType !== 'afterPurchase') {
        return res.status(400).json({
          success: false,
          reason: "نوع التفعيل غير صالح. القيم المسموحة هي afterLogin أو afterPurchase فقط."
        });
      }

      let config = memorySpinConfig;
      const snap = await safeAdminDb(async () => {
        const docRef = adminDb.collection("spin_wheel_config").doc("default");
        return await docRef.get();
      });
      if (snap && snap.exists) {
        config = snap.data() as any;
        memorySpinConfig = config;
      }

      // Check event trigger activation
      if (triggerType === 'afterLogin' && !config.enabledAfterLogin) {
        return res.status(400).json({ success: false, reason: "Spin wheel is disabled after login" });
      }
      if (triggerType === 'afterPurchase' && !config.enabledAfterPurchase) {
        return res.status(400).json({ success: false, reason: "Spin wheel is disabled after purchase" });
      }

      // Require completed real customer profile (name, phone, and city/address) before awarding a spin
      try {
        const userSnap = await adminDb.collection("users").doc(userId).get();
        const uData = userSnap.exists ? (userSnap.data() || {}) : {};
        const nameStr = String(uData.name || '').trim();
        const phoneDigits = String(uData.phone || '').replace(/\D/g, '');
        const hasLocation = Boolean(String(uData.city || uData.address || uData.district || '').trim());
        if (!userSnap.exists || nameStr.length < 2 || phoneDigits.length < 7 || !hasLocation) {
          return res.status(400).json({
            success: false,
            reason: "يرجى إكمال بياناتك الشخصية الحقيقية (الاسم، رقم الهاتف، والمدينة/العنوان) أولاً للحصول على هدية عجلة الحظ."
          });
        }
      } catch {
        return res.status(503).json({
          success: false,
          reason: "تعذر التحقق من اكتمال بيانات حسابك حالياً، يرجى المحاولة لاحقاً."
        });
      }

      // If afterPurchase, normalize cleanOrderId before running atomic Firestore transaction
      let cleanOrderId = '';
      if (triggerType === 'afterPurchase') {
        cleanOrderId = String(orderId || '').trim().replace(/^#/, '');
        if (!cleanOrderId) {
          return res.status(400).json({
            success: false,
            reason: "رقم الطلب مطلوب لتفعيل عجلة الحظ بعد الشراء."
          });
        }
      }

      const prizes = config.prizes || [];
      if (prizes.length === 0) {
        return res.status(500).json({ success: false, reason: "No prizes configured" });
      }

      // 2. Atomic Transaction with deterministic lock docs:
      // - afterLogin: spin_wheel_locks/{userId}_{YYYY-MM-DD}_{n} (UTC, n = 1..spinsAllowedPerPeriod)
      // - afterPurchase: spin_wheel_locks/order_{cleanOrderId}
      let txResult: Awaited<ReturnType<typeof executeSpinWheelWithLock>>;
      try {
        txResult = await executeSpinWheelWithLock(
          {
            runTransaction: (fn) =>
              adminDb.runTransaction(async (tx) =>
                fn({
                  get: async (colName: string, docId: string) => {
                    const snap = await tx.get(adminDb.collection(colName).doc(docId));
                    return { exists: snap.exists, data: () => snap.data() };
                  },
                  set: (colName: string, docId: string, data: Record<string, any>, options?: { merge?: boolean }) => {
                    if (options?.merge) {
                      tx.set(adminDb.collection(colName).doc(docId), cleanUndefined(data), { merge: true });
                    } else {
                      tx.set(adminDb.collection(colName).doc(docId), cleanUndefined(data));
                    }
                  },
                })
              ),
          },
          {
            userId,
            triggerType,
            cleanOrderId,
            spinsAllowedPerPeriod: config.spinsAllowedPerPeriod,
            prizes,
            generateCouponSuffix: () => crypto.randomBytes(4).toString('hex').toUpperCase(),
            generateHistoryId: () => adminDb.collection("spin_wheel_history").doc().id,
          }
        );
      } catch (txErr: any) {
        console.warn("⚠️ [Spin Wheel] Firestore transaction failed:", txErr?.message || txErr);
        return res.status(503).json({
          success: false,
          reason: "تعذر حفظ جائزة عجلة الحظ حالياً، يرجى المحاولة لاحقاً."
        });
      }

      if (!txResult.ok) {
        return res.status(txResult.status).json(txResult.body);
      }

      if (txResult.historyRec) {
        memorySpinHistory.push(txResult.historyRec as any);
      }

      return res.json(txResult.body);
    } catch (err: any) {
      console.error("Error in /api/spin-wheel:", err);
      return res.status(500).json({ success: false, reason: "Spin processing failed" });
    }
  });

}
