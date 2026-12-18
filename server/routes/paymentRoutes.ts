import express from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import type { ServerContext } from "../context";
import { VALID_PAYMENT_STATUSES } from "../context";
import { getPaymentProvider } from "../payments/registry";
import type { PaymentProviderName } from "../payments/types";
import { getEnabledValidBankAccounts, isWesternUnionReady } from "../../utils/paymentSecurity";
import {
  FINANCIAL_ORDER_ROLES,
  MANUAL_REFUND_SUCCESS_MESSAGE,
  validateRefundAmount,
  computeLoyaltyPointsToAwardOnPaid,
  computeLoyaltyPointsToRevokeOnRefund,
  computeInventoryRestockMap,
  isOrderReadRole,
  authorizeOrderTrackRead,
  canStartPaymentForOrder,
  canWebhookTransitionOrderPayment,
  isValidFirestoreDocId,
  isValidEmailAddress,
} from "../../utils/serverSecurity";
import { formatCustomerOrderStatusTelegramMessage, dispatchTelegramMessage } from "../../utils/telegramAlert";

export function registerPaymentRoutes(app: express.Express, ctx: ServerContext) {
  const {
    adminDb,
    adminAuth,
    safeAdminDb,
    saveDocReliable,
    addDocReliable,
    verifyOrderTrackingToken,
    getFriendlyServerErrorMessage,
    recordSecurityIncident,
    getSecret,
    requireSuperAdmin,
    requireRoles,
    resolveUserRole,
    resolveUserRoleWithDbFallback,
    subscriptionRequestsRateLimiter,
    orderTrackRateLimiter,
    paymentStartRateLimiter,
    sendAdminTelegramAlert,
  } = ctx;

  // =========================================================================
  // 🛡️ PROVIDER-AGNOSTIC PAYMENT ARCHITECTURE (iyzico / PayTR / Stripe)
  // Disabled by default (activeProvider === 'none'). Zero card data on server.
  // =========================================================================

  // Helper: Read active payment configuration from public site_config + server api_vault
  async function getServerPaymentConfig(): Promise<{
    activeProvider: PaymentProviderName;
    mode: 'sandbox' | 'live';
    providerReady: boolean;
    enabledBankAccounts: ReturnType<typeof getEnabledValidBankAccounts>;
    westernUnionReady: boolean;
    cashOnDeliveryEnabled: boolean;
  }> {
    let rawSiteConfig: any = {};
    try {
      const homeSnap = await safeAdminDb(() => adminDb.collection("site_config").doc("homepage").get());
      if (homeSnap && homeSnap.exists) {
        rawSiteConfig = homeSnap.data() || {};
      } else {
        const legacySnap = await safeAdminDb(() => adminDb.collection("settings").doc("site_config").get());
        if (legacySnap && legacySnap.exists) {
          rawSiteConfig = legacySnap.data() || {};
        }
      }
    } catch (_) {}

    const publicPayment = rawSiteConfig?.paymentPublic || {};
    const rawProvider = String(publicPayment.activeProvider || 'none').toLowerCase();
    const activeProvider: PaymentProviderName =
      rawProvider === 'iyzico' || rawProvider === 'paytr' || rawProvider === 'stripe'
        ? rawProvider
        : 'none';
    const mode: 'sandbox' | 'live' = publicPayment.mode === 'live' ? 'live' : 'sandbox';

    const publicAccounts = publicPayment?.bankTransfer?.accounts;
    const fallbackAccounts = rawSiteConfig?.systemSettings?.paymentGateways?.bankAccounts;
    const enabledBankAccounts = getEnabledValidBankAccounts(
      Array.isArray(publicAccounts) && publicAccounts.length > 0 ? publicAccounts : fallbackAccounts
    );
    const westernUnionReady = isWesternUnionReady(
      publicPayment?.westernUnion || rawSiteConfig?.systemSettings?.paymentGateways?.westernUnion
    );
    const cashOnDeliveryEnabled = Boolean(
      publicPayment?.cashOnDelivery?.enabled ??
        rawSiteConfig?.systemSettings?.paymentGateways?.cashOnDelivery?.enabled ??
        false
    );

    let providerReady = false;
    if (activeProvider === 'iyzico') {
      const k = await getSecret('IYZICO_API_KEY');
      const s = await getSecret('IYZICO_SECRET_KEY');
      providerReady = Boolean(k && s);
    } else if (activeProvider === 'paytr') {
      const mId = await getSecret('PAYTR_MERCHANT_ID');
      const mKey = await getSecret('PAYTR_MERCHANT_KEY');
      const mSalt = await getSecret('PAYTR_MERCHANT_SALT');
      providerReady = Boolean(mId && mKey && mSalt);
    } else if (activeProvider === 'stripe') {
      const sk = await getSecret('STRIPE_SECRET_KEY');
      const wh = await getSecret('STRIPE_WEBHOOK_SECRET');
      providerReady = Boolean(sk && wh);
    }

    return { activeProvider, mode, providerReady, enabledBankAccounts, westernUnionReady, cashOnDeliveryEnabled };
  }

  // Helper: Hydrate provider secrets from settings/api_vault into process.env for provider adapters
  async function hydrateProviderEnvSecrets(providerName: PaymentProviderName, mode: 'sandbox' | 'live') {
    const keys = [
      'IYZICO_API_KEY', 'IYZICO_SECRET_KEY', 'IYZICO_BASE_URL',
      'PAYTR_MERCHANT_ID', 'PAYTR_MERCHANT_KEY', 'PAYTR_MERCHANT_SALT',
      'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'
    ];
    for (const k of keys) {
      const val = await getSecret(k);
      if (val) {
        process.env[k] = val;
      }
    }
    if (providerName === 'iyzico' && !process.env.IYZICO_BASE_URL) {
      process.env.IYZICO_BASE_URL = mode === 'live' ? 'https://api.iyzipay.com' : 'https://sandbox-api.iyzipay.com';
    }
  }

  // 1. POST /api/payments/start — Initiates a provider checkout session using ONLY the server-stored order amount
  app.post("/api/payments/start", paymentStartRateLimiter, async (req, res) => {
    try {
      const { activeProvider, mode, providerReady } = await getServerPaymentConfig();
      if (activeProvider === 'none' || !providerReady) {
        return res.status(503).json({
          error: "not_configured",
          message: "بوابة الدفع غير مفعّلة حالياً"
        });
      }

      const provider = getPaymentProvider(activeProvider);
      if (!provider) {
        return res.status(503).json({
          error: "not_configured",
          message: "بوابة الدفع غير مفعّلة حالياً"
        });
      }

      const orderId = String(req.body?.orderId || '').replace('#', '').trim();
      if (!orderId || !isValidFirestoreDocId(orderId)) {
        return res.status(400).json({ error: "orderId is required" });
      }

      const orderDoc = await adminDb.collection("orders").doc(orderId).get();
      if (!orderDoc.exists) {
        return res.status(404).json({ error: "Order not found" });
      }
      const orderData = orderDoc.data() as any;

      // Verify ownership if order belongs to a registered user, or trackingToken if guest order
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
      if (orderData.userId) {
        if (orderData.userId !== callerUid && !isStaffCaller) {
          return res.status(404).json({ error: "Order not found" });
        }
      } else if (!isStaffCaller) {
        const providedToken = req.body?.token || req.body?.trackingToken || req.query?.token || req.headers['x-order-token'];
        if (!verifyOrderTrackingToken(orderData.trackingToken, providedToken)) {
          return res.status(404).json({ error: "Order not found" });
        }
      }

      const paymentEligibility = canStartPaymentForOrder(orderData);
      if (!paymentEligibility.allowed) {
        return res.status(400).json({ error: paymentEligibility.reason || "Order is not eligible for payment" });
      }

      // CRITICAL: Ignore any amount sent by the client; strictly use orderData.totalAmount from Firestore
      const authoritativeAmount = Number(orderData.totalAmount || orderData.totalPrice || 0);
      if (!Number.isFinite(authoritativeAmount) || authoritativeAmount <= 0) {
        return res.status(400).json({ error: "Invalid order total amount on server" });
      }

      await hydrateProviderEnvSecrets(activeProvider, mode);
      const siteUrl = String(process.env.SITE_URL || 'https://alaa-reklam.com').trim().replace(/\/+$/, '');
      const returnTokenQuery = (!orderData.userId && orderData.trackingToken)
        ? `&token=${encodeURIComponent(String(orderData.trackingToken))}`
        : '';

      const session = await provider.createPayment(
        {
          id: orderId,
          userId: callerUid || undefined,
          amount: authoritativeAmount,
          currency: 'TRY',
          customerName: orderData.customerName || 'Customer',
          customerEmail: orderData.customerEmail || 'customer@alaareklam.com',
          customerPhone: orderData.customerPhone || '+905360618314',
          customerCity: orderData.city || 'Mersin',
          customerAddress: orderData.detailedAddress || 'Mersin, Turkey',
        },
        {
          ip: req.ip || '127.0.0.1',
          userAgent: String(req.headers['user-agent'] || ''),
          callbackUrl: `${siteUrl}/api/webhooks/payment/${activeProvider}`,
          returnUrl: `${siteUrl}/#/payment/result?orderId=${encodeURIComponent(orderId)}${returnTokenQuery}`,
          saveCard: Boolean(callerUid && req.body?.saveCard),
          cardToken: callerUid && req.body?.paymentMethodTokenId ? String(req.body.paymentMethodTokenId) : undefined,
          userRef: callerUid || undefined,
        }
      );

      const refSaved = await saveDocReliable("orders", orderId, {
        paymentProviderRef: session.providerRef,
        paymentProvider: activeProvider
      }, { merge: true });
      if (!refSaved) {
        return res.status(503).json({
          success: false,
          error: "تعذر حفظ مرجع جلسة الدفع في قاعدة البيانات، يرجى المحاولة لاحقاً."
        });
      }

      return res.json({
        success: true,
        provider: activeProvider,
        orderId,
        authoritativeAmount,
        currency: 'TRY',
        redirectUrl: session.url,
        embedHtml: session.iframeHtml,
        providerRef: session.providerRef
      });
    } catch (err: any) {
      console.error("Error in POST /api/payments/start:", err);
      return res.status(500).json({ error: getFriendlyServerErrorMessage(err) });
    }
  });

  // 2. POST /api/webhooks/payment/:provider — Verifies signature, checks amount & currency, enforces transactional idempotency
  app.post("/api/webhooks/payment/:provider", async (req, res) => {
    try {
      const providerParam = String(req.params.provider || '').toLowerCase() as PaymentProviderName;
      const provider = getPaymentProvider(providerParam);
      if (!provider) {
        return res.status(400).json({ error: "Unsupported payment provider" });
      }

      const { mode } = await getServerPaymentConfig();
      await hydrateProviderEnvSecrets(providerParam, mode);

      const verifiedEvent = await provider.verifyWebhook(req);
      if (!verifiedEvent.ok) {
        await recordSecurityIncident("PAYMENT_WEBHOOK_INVALID_SIGNATURE", {
          provider: providerParam,
          reason: verifiedEvent.reason,
          ip: req.ip
        }, req);
        return res.status(401).json({ error: "invalid_signature" });
      }

      const eventId = String(verifiedEvent.eventId || '').trim();
      const orderId = String(verifiedEvent.orderId || '').replace('#', '').trim();
      const webhookAmount = Number(verifiedEvent.amount ?? 0);
      const webhookCurrency = String(verifiedEvent.currency || 'TRY').toUpperCase();
      if (!eventId || !orderId || !isValidFirestoreDocId(eventId) || !isValidFirestoreDocId(orderId)) {
        return res.status(400).json({ error: "Invalid or missing eventId/orderId in webhook" });
      }

      const nowIso = new Date().toISOString();
      const eventRef = adminDb.collection("payment_events").doc(eventId);
      const orderRef = adminDb.collection("orders").doc(orderId);

      const txOutcome = await adminDb.runTransaction(async (tx) => {
        const existingEvent = await tx.get(eventRef);
        if (existingEvent.exists) {
          return { kind: 'idempotent' as const };
        }

        const orderSnap = await tx.get(orderRef);
        if (!orderSnap.exists) {
          return { kind: 'not_found' as const };
        }

        const orderData = orderSnap.data() as any;
        const expectedAmount = Number(orderData.totalAmount || orderData.totalPrice || 0);

        if (!Number.isFinite(webhookAmount) || Math.abs(webhookAmount - expectedAmount) >= 0.01 || webhookCurrency !== 'TRY') {
          tx.set(eventRef, {
            eventId,
            provider: providerParam,
            orderId,
            status: 'rejected_amount_mismatch',
            webhookAmount,
            expectedAmount,
            currency: webhookCurrency,
            ip: req.ip || 'unknown',
            createdAt: nowIso
          });
          return { kind: 'amount_mismatch' as const, expectedAmount };
        }

        tx.set(eventRef, {
          eventId,
          provider: providerParam,
          orderId,
          providerRef: verifiedEvent.providerRef,
          status: verifiedEvent.status,
          amount: webhookAmount,
          currency: webhookCurrency,
          ip: req.ip || 'unknown',
          createdAt: nowIso
        });

        const incomingPayStatus = verifiedEvent.status === 'paid' ? 'paid' : 'failed';
        if (canWebhookTransitionOrderPayment(orderData.paymentStatus, incomingPayStatus)) {
          if (incomingPayStatus === 'paid') {
            tx.set(orderRef, {
              paymentStatus: 'paid',
              status: 'review',
              paymentProvider: providerParam,
              paymentProviderRef: verifiedEvent.providerRef,
              paidAt: nowIso
            }, { merge: true });
            return { kind: 'processed' as const, becamePaid: true };
          } else {
            tx.set(orderRef, {
              paymentStatus: 'failed',
              status: 'pending_payment',
              paymentProvider: providerParam,
              paymentProviderRef: verifiedEvent.providerRef
            }, { merge: true });
          }
        }
        return { kind: 'processed' as const, becamePaid: false };
      });

      if (txOutcome.kind === 'idempotent') {
        return res.status(200).json({ success: true, idempotent: true });
      }
      if (txOutcome.kind === 'not_found') {
        return res.status(404).json({ error: "Order not found" });
      }
      if (txOutcome.kind === 'amount_mismatch') {
        await recordSecurityIncident("WEBHOOK_AMOUNT_MISMATCH", {
          provider: providerParam,
          orderId,
          webhookAmount,
          expectedAmount: txOutcome.expectedAmount,
          currency: webhookCurrency
        }, req);
        await safeAdminDb(async () => {
          await adminDb.collection("admin_notifications").add({
            type: "security_alert",
            title: `🚨 تعارض مبلغ الدفع للطلب #${orderId}`,
            message: `المبلغ الوارد من المزود (${webhookAmount} ${webhookCurrency}) لا يطابق مبلغ الطلب (${txOutcome.expectedAmount} TRY).`,
            createdAt: nowIso,
            read: false
          });
        });
        return res.status(400).json({ error: "amount_mismatch" });
      }

      if (txOutcome.becamePaid) {
        await awardOrderLoyaltyPointsOnce(orderId);
      }

      return res.status(200).json({ success: true, idempotent: false });
    } catch (err: any) {
      console.error("Error in POST /api/webhooks/payment/:provider:", err);
      return res.status(500).json({ error: "Webhook processing failed" });
    }
  });

  // 3. GET /api/payments/status/:orderId — Returns configured: false when activeProvider === 'none'
  app.get("/api/payments/status/:orderId", orderTrackRateLimiter, async (req, res) => {
    try {
      const { activeProvider, providerReady } = await getServerPaymentConfig();
      if (activeProvider === 'none' || !providerReady) {
        return res.status(200).json({ configured: false, error: "not_configured" });
      }

      const orderId = String(req.params.orderId).replace('#', '').trim();
      const orderDoc = await adminDb.collection("orders").doc(orderId).get();
      if (!orderDoc.exists) {
        return res.status(404).json({ error: "الطلب غير موجود" });
      }
      const orderData = orderDoc.data() as any;

      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      let authenticatedUid: string | null = null;
      let isStaffCaller = false;

      if (idToken) {
        try {
          const decoded = await adminAuth.verifyIdToken(idToken);
          authenticatedUid = decoded.uid;
          const role = await resolveUserRoleWithDbFallback(decoded);
          isStaffCaller = isOrderReadRole(role);
        } catch (_) {}
      }

      const isOwner = Boolean(authenticatedUid && orderData.userId && orderData.userId === authenticatedUid);
      if (orderData.userId) {
        if (!isOwner && !isStaffCaller) {
          return res.status(403).json({ error: "Forbidden" });
        }
      } else if (!isStaffCaller) {
        const providedToken = req.query?.token || req.headers['x-order-token'];
        if (!verifyOrderTrackingToken(orderData.trackingToken, providedToken)) {
          return res.status(403).json({ error: "Forbidden: valid tracking token required for guest order" });
        }
      }

      return res.json({
        orderId,
        paymentStatus: orderData?.paymentStatus || 'pending',
        status: orderData?.status,
        totalAmount: orderData?.totalAmount,
        paymentProviderRef: orderData?.paymentProviderRef || null
      });
    } catch (err: any) {
      return res.status(500).json({ error: getFriendlyServerErrorMessage(err) });
    }
  });

  // 3.5. GET /api/orders/track/:orderId — Secure order tracking endpoint (requires ownership, staff role, or constant-time trackingToken match)
  app.get("/api/orders/track/:orderId", orderTrackRateLimiter, async (req, res) => {
    try {
      const rawOrderId = String(req.params.orderId || '').trim();
      const cleanId = rawOrderId.replace('#', '');
      if (!cleanId) {
        return res.status(400).json({ error: "Order ID is required" });
      }

      let orderDoc = await adminDb.collection("orders").doc(cleanId).get();
      if (!orderDoc.exists) {
        orderDoc = await adminDb.collection("orders").doc(`#${cleanId}`).get();
      }
      if (!orderDoc.exists) {
        return res.status(404).json({ error: "Order not found" });
      }

      const orderData = orderDoc.exists ? (orderDoc.data() as any) : null;
      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      let authenticatedUid: string | null = null;
      let staffRole: string | null = null;

      if (idToken) {
        try {
          const decoded = await adminAuth.verifyIdToken(idToken);
          authenticatedUid = decoded.uid;
          staffRole = await resolveUserRoleWithDbFallback(decoded);
        } catch (_) {}
      }

      const providedToken = req.query?.token || req.headers['x-order-token'];
      const trackAccess = authorizeOrderTrackRead({
        orderExists: orderDoc.exists,
        orderData,
        authenticatedUid,
        staffRole,
        providedToken,
        verifyTokenFn: verifyOrderTrackingToken,
      });

      if (!trackAccess.allowed) {
        return res.status(404).json({ error: "Order not found" });
      }

      const { trackingToken: _omitToken, ...safeOrder } = orderData;
      return res.json({
        success: true,
        order: {
          ...safeOrder,
          id: orderDoc.id
        }
      });
    } catch (err: any) {
      return res.status(500).json({ error: getFriendlyServerErrorMessage(err) });
    }
  });

  // 4. Tokenized Payment Methods (Owner only, zero raw card fields)
  app.get("/api/payments/methods", async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      if (!idToken) return res.status(401).json({ error: "Authentication required" });

      const decoded = await adminAuth.verifyIdToken(idToken);
      const snap = await adminDb
        .collection("users")
        .doc(decoded.uid)
        .collection("paymentMethods")
        .orderBy("createdAt", "desc")
        .get();

      const methods = snap.docs.map(d => {
        const data = d.data();
        return {
          id: d.id,
          provider: data.provider,
          tokenId: data.tokenId,
          brand: data.brand,
          last4: data.last4,
          expMonth: data.expMonth,
          expYear: data.expYear,
          createdAt: data.createdAt
        };
      });

      return res.json({ success: true, methods });
    } catch (err: any) {
      return res.status(401).json({ error: "Unauthorized" });
    }
  });

  app.delete("/api/payments/methods/:tokenId", async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      if (!idToken) return res.status(401).json({ error: "Authentication required" });

      const decoded = await adminAuth.verifyIdToken(idToken);
      const tokenId = String(req.params.tokenId || '').trim();
      if (!tokenId) return res.status(400).json({ error: "tokenId is required" });

      const docRef = adminDb.collection("users").doc(decoded.uid).collection("paymentMethods").doc(tokenId);
      const docSnap = await docRef.get();
      if (docSnap.exists) {
        const data = docSnap.data() as any;
        const provider = getPaymentProvider(data?.provider || 'none');
        if (provider && data?.tokenId) {
          await provider.deleteSavedCard(data.tokenId, decoded.uid).catch(() => {});
        }
        await docRef.delete();
      }

      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: "Failed to delete tokenized payment method" });
    }
  });

  // 🛡️ Atomic Loyalty Points Award (ONLY when paymentStatus === 'paid', strictly once per order)
  async function awardOrderLoyaltyPointsOnce(orderId: string): Promise<{ awarded: number }> {
    try {
      let awarded = 0;
      await adminDb.runTransaction(async (t) => {
        const orderRef = adminDb.collection("orders").doc(orderId);
        const orderSnap = await t.get(orderRef);
        if (!orderSnap.exists) return;
        const orderData = orderSnap.data() as any;
        const pointsToAward = computeLoyaltyPointsToAwardOnPaid(orderData);
        if (pointsToAward <= 0 || !orderData.userId) return;

        const userRef = adminDb.collection("users").doc(String(orderData.userId));
        const userSnap = await t.get(userRef);
        const nowIso = new Date().toISOString();

        if (userSnap.exists) {
          const currentPoints = Number(userSnap.data()?.loyaltyPoints) || 0;
          t.set(userRef, { loyaltyPoints: currentPoints + pointsToAward }, { merge: true });
        }

        t.set(orderRef, {
          loyaltyPointsAwarded: true,
          loyaltyPointsAwardedAmount: pointsToAward,
          loyaltyPointsAwardedAt: nowIso
        }, { merge: true });
        awarded = pointsToAward;
      });
      return { awarded };
    } catch (err) {
      console.error(`⚠️ [Loyalty] Failed to award points for order #${orderId}:`, err);
      return { awarded: 0 };
    }
  }

  // 🛡️ Atomic Loyalty Points Clawback on Refund (strictly once per order)
  async function revokeOrderLoyaltyPointsOnce(orderId: string): Promise<{ revoked: number }> {
    try {
      let revoked = 0;
      await adminDb.runTransaction(async (t) => {
        const orderRef = adminDb.collection("orders").doc(orderId);
        const orderSnap = await t.get(orderRef);
        if (!orderSnap.exists) return;
        const orderData = orderSnap.data() as any;
        const pointsToRevoke = computeLoyaltyPointsToRevokeOnRefund(orderData);
        if (pointsToRevoke <= 0 || !orderData.userId) return;

        const userRef = adminDb.collection("users").doc(String(orderData.userId));
        const userSnap = await t.get(userRef);
        const nowIso = new Date().toISOString();

        if (userSnap.exists) {
          const currentPoints = Number(userSnap.data()?.loyaltyPoints) || 0;
          t.set(userRef, { loyaltyPoints: Math.max(0, currentPoints - pointsToRevoke) }, { merge: true });
        }

        t.set(orderRef, {
          loyaltyPointsRevoked: true,
          loyaltyPointsRevokedAmount: pointsToRevoke,
          loyaltyPointsRevokedAt: nowIso
        }, { merge: true });
        revoked = pointsToRevoke;
      });
      return { revoked };
    } catch (err) {
      console.error(`⚠️ [Loyalty] Failed to revoke points for order #${orderId}:`, err);
      return { revoked: 0 };
    }
  }

  // 5. Admin Refund Endpoint (Super Admin, Finance & Accountant Only)
  app.post("/api/payments/refund", requireRoles([...FINANCIAL_ORDER_ROLES]), async (req, res) => {
    try {
      const { orderId, amount, reason } = req.body || {};
      if (!orderId) {
        return res.status(400).json({ error: "معرف الطلب مطلوب (orderId is required)" });
      }

      const cleanOrderId = String(orderId).replace('#', '').trim();
      const nowIso = new Date().toISOString();

      let txOutcome: {
        status: number;
        error?: string;
        refundAmount?: number;
        restockedItemsCount?: number;
        revokedLoyaltyPoints?: number;
      } = { status: 200 };

      await adminDb.runTransaction(async (t) => {
        const orderRef = adminDb.collection("orders").doc(cleanOrderId);
        const orderDoc = await t.get(orderRef);
        if (!orderDoc.exists) {
          txOutcome = { status: 404, error: "الطلب غير موجود" };
          return;
        }

        const orderData = orderDoc.data() as any;
        if (orderData.paymentStatus !== 'paid') {
          txOutcome = { status: 400, error: "لا يمكن استرجاع طلب غير مدفوع" };
          return;
        }

        const refundCheck = validateRefundAmount(amount, orderData.totalAmount ?? orderData.totalPrice);
        if (!refundCheck.valid || refundCheck.amount === undefined) {
          txOutcome = { status: 400, error: refundCheck.error || "مبلغ الاسترجاع غير صالح" };
          return;
        }
        const refundAmount = refundCheck.amount;

        // Prepare reads BEFORE any writes (Firestore transaction invariant)
        const pointsToRevoke = computeLoyaltyPointsToRevokeOnRefund(orderData);
        let userRef: FirebaseFirestore.DocumentReference | null = null;
        let userSnap: FirebaseFirestore.DocumentSnapshot | null = null;
        if (pointsToRevoke > 0 && orderData.userId) {
          userRef = adminDb.collection("users").doc(String(orderData.userId));
          userSnap = await t.get(userRef);
        }

        const restockMap = !orderData.inventoryRestocked
          ? computeInventoryRestockMap(orderData.items)
          : new Map<string, number>();
        const productRestocks: Array<{ ref: FirebaseFirestore.DocumentReference; snap: FirebaseFirestore.DocumentSnapshot; qty: number }> = [];
        for (const [pid, qty] of restockMap.entries()) {
          const pRef = adminDb.collection("products").doc(pid);
          const pSnap = await t.get(pRef);
          if (pSnap.exists) {
            productRestocks.push({ ref: pRef, snap: pSnap, qty });
          }
        }

        // Atomic writes: order refund state + inventory restock + loyalty points clawback
        const orderUpdate: Record<string, any> = {
          paymentStatus: 'refunded',
          status: 'cancelled',
          refundAmount,
          refundReason: reason || 'طلب الإدارة',
          refundedAt: nowIso,
          inventoryRestocked: true,
          inventoryRestockedAt: orderData.inventoryRestockedAt || nowIso
        };

        let revokedLoyaltyPoints = 0;
        if (pointsToRevoke > 0) {
          if (userRef && userSnap && userSnap.exists) {
            const currentPts = Number(userSnap.data()?.loyaltyPoints) || 0;
            t.set(userRef, { loyaltyPoints: Math.max(0, currentPts - pointsToRevoke) }, { merge: true });
          }
          orderUpdate.loyaltyPointsRevoked = true;
          orderUpdate.loyaltyPointsRevokedAmount = pointsToRevoke;
          orderUpdate.loyaltyPointsRevokedAt = nowIso;
          revokedLoyaltyPoints = pointsToRevoke;
        }

        let restockedItemsCount = 0;
        for (const { ref, snap, qty } of productRestocks) {
          const pData = snap.data() || {};
          if (typeof pData.stock === 'number' && Number.isFinite(pData.stock)) {
            t.update(ref, { stock: pData.stock + qty });
            restockedItemsCount += qty;
          }
        }

        t.set(orderRef, orderUpdate, { merge: true });
        txOutcome = {
          status: 200,
          refundAmount,
          restockedItemsCount,
          revokedLoyaltyPoints
        };
      });

      if (txOutcome.status !== 200) {
        return res.status(txOutcome.status).json({ error: txOutcome.error || "فشل إجراء الاسترجاع" });
      }

      await addDocReliable("activity_logs", {
        action: `↩️ تم تسجيل استرجاع الطلب #${cleanOrderId} بمبلغ ${txOutcome.refundAmount} TL (مخزون مسترد: ${txOutcome.restockedItemsCount || 0} | نقاط مسحوبة: ${txOutcome.revokedLoyaltyPoints || 0})`,
        adminEmail: (req as any).user?.email || 'admin',
        timestamp: nowIso
      });

      return res.status(200).json({
        success: true,
        message: MANUAL_REFUND_SUCCESS_MESSAGE,
        orderId: cleanOrderId,
        refundAmount: txOutcome.refundAmount,
        restockedItemsCount: txOutcome.restockedItemsCount || 0,
        revokedLoyaltyPoints: txOutcome.revokedLoyaltyPoints || 0
      });
    } catch (err: any) {
      console.error("Refund error:", err);
      return res.status(500).json({ error: "فشل إجراء الاسترجاع" });
    }
  });


  // 🛡️ AUTHORITATIVE PAYMENT STATUS UPDATE ENDPOINT (Super Admin, Finance & Accountant Only)
  // Strictly forbids frontend client and non-financial staff (such as sales) from updating payment status.
  app.patch("/api/admin/orders/:orderId/payment-status", requireRoles([...FINANCIAL_ORDER_ROLES]), async (req, res) => {
    try {
      const orderId = String(req.params.orderId).replace('#', '').trim();
      const { paymentStatus, reason, refundAmount } = req.body || {};

      if (!paymentStatus || !VALID_PAYMENT_STATUSES.has(paymentStatus)) {
        return res.status(400).json({
          error: `حالة الدفع غير صالحة. الحالات المعتمدة: [${Array.from(VALID_PAYMENT_STATUSES).join(', ')}]`
        });
      }

      const orderDoc = await adminDb.collection("orders").doc(orderId).get();
      if (!orderDoc.exists) {
        return res.status(404).json({ error: "الطلب غير موجود" });
      }

      const nowIso = new Date().toISOString();
      const updateData: any = {
        paymentStatus,
        paymentStatusUpdatedAt: nowIso
      };

      if (paymentStatus === 'paid') {
        updateData.paidAt = nowIso;
      } else if (paymentStatus === 'refunded' || paymentStatus === 'partially_refunded') {
        updateData.refundedAt = nowIso;
        if (refundAmount !== undefined && refundAmount !== null && refundAmount !== '') {
          const orderData = orderDoc.data() as any;
          const refundCheck = validateRefundAmount(refundAmount, orderData?.totalAmount ?? orderData?.totalPrice);
          if (!refundCheck.valid) {
            return res.status(400).json({ error: refundCheck.error || "مبلغ الاسترجاع غير صالح" });
          }
          updateData.refundAmount = refundCheck.amount;
        }
        if (reason) updateData.refundReason = String(reason).slice(0, 500);
      }

      const paymentUpdated = await saveDocReliable("orders", orderId, updateData, { merge: true });
      if (!paymentUpdated) {
        return res.status(503).json({
          success: false,
          error: "تعذر تحديث حالة الدفع في قاعدة البيانات حالياً."
        });
      }

      if (paymentStatus === 'paid') {
        await awardOrderLoyaltyPointsOnce(orderId);
      } else if (paymentStatus === 'refunded') {
        await revokeOrderLoyaltyPointsOnce(orderId);
      }

      await addDocReliable("activity_logs", {
        action: `💳 تم تحديث حالة دفع الطلب #${orderId} إلى [${paymentStatus}] بواسطة الإدارة`,
        adminEmail: (req as any).user?.email || 'admin',
        timestamp: nowIso
      });

      return res.json({ success: true, orderId, paymentStatus });
    } catch (err: any) {
      console.error("Error updating order payment status:", err);
      return res.status(500).json({ error: "فشل تحديث حالة الدفع" });
    }
  });

  // 🍽️ RESILIENT STORAGE FOR SUBSCRIPTION RENEWAL REQUESTS
  interface SubscriptionRequestRecord {
    id: string;
    restaurantId: string;
    email: string;
    plan: 'monthly' | 'yearly';
    status: 'pending' | 'approved' | 'rejected';
    createdAt: string;
    approvedAt?: string;
    approvedBy?: string;
    rejectedAt?: string;
    rejectedBy?: string;
  }

  const SUBSCRIPTION_REQUESTS_FILE = path.join(process.cwd(), "subscription_requests.json");
  const subscriptionRequestsMap = new Map<string, SubscriptionRequestRecord>();

  function loadSubscriptionRequestsFromDisk(): void {
    try {
      if (fs.existsSync(SUBSCRIPTION_REQUESTS_FILE)) {
        const content = fs.readFileSync(SUBSCRIPTION_REQUESTS_FILE, 'utf-8');
        const parsed = JSON.parse(content);
        if (Array.isArray(parsed)) {
          parsed.forEach(item => {
            if (item && item.id) subscriptionRequestsMap.set(item.id, item);
          });
        }
      }
    } catch (_) {}
  }

  function saveSubscriptionRequestsToDisk(): void {
    try {
      const list = Array.from(subscriptionRequestsMap.values());
      fs.writeFileSync(SUBSCRIPTION_REQUESTS_FILE, JSON.stringify(list, null, 2), 'utf-8');
    } catch (err) {
      console.warn("⚠️ Failed to write subscription_requests.json:", err);
    }
  }

  loadSubscriptionRequestsFromDisk();

  // 🍽️ PUBLIC SUBSCRIPTION RENEWAL REQUEST ENDPOINT
  app.post("/api/subscription-requests", subscriptionRequestsRateLimiter, async (req, res) => {
    try {
      const { restaurantId, email, plan } = req.body || {};
      const cleanRestaurantId = typeof restaurantId === 'string' ? restaurantId.trim() : '';
      if (!cleanRestaurantId || cleanRestaurantId.length > 100 || !isValidFirestoreDocId(cleanRestaurantId, 100)) {
        return res.status(400).json({ error: "Invalid restaurantId. Must be an alphanumeric/dash ID under 100 characters." });
      }
      if (!isValidEmailAddress(email)) {
        return res.status(400).json({ error: "Invalid email address." });
      }
      if (plan !== 'monthly' && plan !== 'yearly') {
        return res.status(400).json({ error: "Invalid plan. Must be 'monthly' or 'yearly'." });
      }

      // Check request size limit implicitly using body length
      const bodyStr = JSON.stringify(req.body);
      if (bodyStr.length > 2000) {
        return res.status(400).json({ error: "Request body size exceeds safety limits." });
      }

      const now = new Date();
      const requestId = 'REQ-' + crypto.randomBytes(5).toString('hex').toUpperCase();

      const newReq: SubscriptionRequestRecord = {
        id: requestId,
        restaurantId: cleanRestaurantId,
        email: String(email).trim().slice(0, 254),
        plan,
        status: 'pending',
        createdAt: now.toISOString()
      };

      if (subscriptionRequestsMap.size >= 500) {
        const oldestKey = subscriptionRequestsMap.keys().next().value;
        if (oldestKey) subscriptionRequestsMap.delete(oldestKey);
      }
      subscriptionRequestsMap.set(requestId, newReq);
      saveSubscriptionRequestsToDisk();

      await safeAdminDb(async () => {
        await adminDb.collection('subscription_requests').doc(requestId).set(newReq);
      });

      return res.json({ success: true, requestId });
    } catch (err: any) {
      console.error("Error creating subscription request:", err);
      return res.status(500).json({ error: "Failed to submit subscription renewal request." });
    }
  });

  // 🛡️ ADMIN SUBSCRIPTION REQUESTS LIST ENDPOINT (Super Admin Only)
  app.get("/api/admin/subscription-requests", requireSuperAdmin, async (req, res) => {
    try {
      const snapshot = await safeAdminDb(async () => {
        return await adminDb.collection("subscription_requests")
          .orderBy("createdAt", "desc")
          .limit(200)
          .get();
      });

      if (snapshot && !snapshot.empty) {
        snapshot.forEach((docSnap) => {
          const item = { id: docSnap.id, ...docSnap.data() } as SubscriptionRequestRecord;
          subscriptionRequestsMap.set(docSnap.id, item);
        });
        saveSubscriptionRequestsToDisk();
      }

      const list = Array.from(subscriptionRequestsMap.values()).sort((a, b) => 
        (b.createdAt || '').localeCompare(a.createdAt || '')
      );
      return res.json({ success: true, requests: list });
    } catch (err: any) {
      console.warn("⚠️ [Subscription requests fallback]:", err?.message || err);
      const list = Array.from(subscriptionRequestsMap.values()).sort((a, b) => 
        (b.createdAt || '').localeCompare(a.createdAt || '')
      );
      return res.json({ success: true, requests: list });
    }
  });

  // 🛡️ ADMIN SUBSCRIPTION REQUEST APPROVE ENDPOINT
  app.post("/api/admin/subscription-requests/:id/approve", requireSuperAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const adminEmail = (req as any).user?.email || 'admin';
      const reqId = String(id);

      let request = subscriptionRequestsMap.get(reqId);
      if (!request) {
        const snap = await safeAdminDb(async () => adminDb.collection("subscription_requests").doc(reqId).get());
        if (snap && snap.exists) {
          request = { id: snap.id, ...snap.data() } as SubscriptionRequestRecord;
          subscriptionRequestsMap.set(reqId, request);
        }
      }

      if (!request) {
        return res.status(404).json({ error: "Subscription request not found." });
      }
      if (request.status !== "pending") {
        return res.status(400).json({ error: "Only pending requests can be approved." });
      }

      const restaurantId = request.restaurantId;
      const plan = request.plan;
      const days = plan === "yearly" ? 365 : 30;
      const amount = plan === "yearly" ? 5000 : 500;

      request.status = 'approved';
      request.approvedAt = new Date().toISOString();
      request.approvedBy = adminEmail;
      subscriptionRequestsMap.set(reqId, request);
      saveSubscriptionRequestsToDisk();

      // Find matching subsite if exists
      let matchedSubsiteId = '';
      for (const [sId, sub] of ctx.subsitesMemoryMap.entries()) {
        if (sub.restaurantId === restaurantId) {
          matchedSubsiteId = sId;
          break;
        }
      }

      const renewResult = await ctx.renewSubscription(restaurantId, plan, days, amount, 'REQ-APP-' + reqId);

      await safeAdminDb(async () => {
        await adminDb.collection("subscription_requests").doc(reqId).set({
          status: 'approved',
          approvedAt: request!.approvedAt,
          approvedBy: adminEmail
        }, { merge: true });
      });

      return res.json({ success: true, subsiteId: matchedSubsiteId || restaurantId, data: renewResult.data });
    } catch (err: any) {
      console.error("Error approving subscription request:", err);
      return res.status(400).json({ error: "Failed to approve subscription request." });
    }
  });

  // 🛡️ ADMIN SUBSCRIPTION REQUEST REJECT ENDPOINT
  app.post("/api/admin/subscription-requests/:id/reject", requireSuperAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const adminEmail = (req as any).user?.email || 'admin';
      const reqId = String(id);

      let request = subscriptionRequestsMap.get(reqId);
      if (!request) {
        const snap = await safeAdminDb(async () => adminDb.collection("subscription_requests").doc(reqId).get());
        if (snap && snap.exists) {
          request = { id: snap.id, ...snap.data() } as SubscriptionRequestRecord;
          subscriptionRequestsMap.set(reqId, request);
        }
      }

      if (!request) {
        return res.status(404).json({ error: "Subscription request not found." });
      }
      if (request.status !== "pending") {
        return res.status(400).json({ error: "Only pending requests can be rejected." });
      }

      request.status = 'rejected';
      request.rejectedAt = new Date().toISOString();
      request.rejectedBy = adminEmail;
      subscriptionRequestsMap.set(reqId, request);
      saveSubscriptionRequestsToDisk();

      await safeAdminDb(async () => {
        await adminDb.collection("subscription_requests").doc(reqId).set({
          status: 'rejected',
          rejectedAt: request!.rejectedAt,
          rejectedBy: adminEmail
        }, { merge: true });
      });

      return res.json({ success: true, message: "Subscription request rejected successfully." });
    } catch (err: any) {
      console.error("Error rejecting subscription request:", err);
      return res.status(500).json({ error: "Failed to reject subscription request." });
    }
  });

  ctx.getServerPaymentConfig = getServerPaymentConfig;
  ctx.hydrateProviderEnvSecrets = hydrateProviderEnvSecrets;
  ctx.awardOrderLoyaltyPointsOnce = awardOrderLoyaltyPointsOnce;
  ctx.revokeOrderLoyaltyPointsOnce = revokeOrderLoyaltyPointsOnce;
}
