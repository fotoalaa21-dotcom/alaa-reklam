import express from "express";
import crypto from "crypto";
import type { ServerContext } from "../context";
import { VALID_PAYMENT_STATUSES } from "../context";
import type { Product, Coupon, Order, CartItem } from "../../types";
import { PRODUCTS_DB } from "../../constants";
import { recalculateOrderSecurity, UnknownProductError } from "../../utils/priceSecurity";
import { DEFAULT_COMMERCIAL_SETTINGS, normalizeCommercialSettings } from "../../utils/commercialDefaults";
import {
  calculateEarnedLoyaltyPoints,
  authorizeIdempotentOrderReplay,
  isOrderReadRole,
  sanitizeOrderDesignUrl,
  isValidFirestoreDocId,
} from "../../utils/serverSecurity";
import { validateCheckoutPhone, validateCheckoutAddress } from "../../utils/uploadAndCheckoutValidation";
import {
  getSubscriptionDurationDays,
  isFreeTrialVariant,
  computeSubscriptionExpiryDate,
  getCanonicalDigitalServiceFamily,
} from "../../utils/digitalSubscription";
import { formatNewOrderTelegramMessage } from "../../utils/telegramAlert";

export function registerOrderRoutes(app: express.Express, ctx: ServerContext) {
  const {
    adminDb,
    adminAuth,
    safeAdminDb,
    saveDocReliable,
    addDocReliable,
    cleanUndefined,
    generateServerUniqueOrderId,
    getFriendlyServerErrorMessage,
    isServerFirestoreQuotaError,
    recordSecurityIncident,
    idempotencyStore,
    requireAuth,
    resolveUserRoleWithDbFallback,
    createRateLimiter,
    orderCreationRateLimiter,
    serverCatalogCache,
    serverStorefrontMetaCache,
    getOrHydrateSharedCatalogProducts,
    sendAdminTelegramAlert,
  } = ctx;

  app.post("/api/orders/claim-history", requireAuth, async (req, res) => {
    try {
      const user = (req as any).user;
      const uid = typeof user?.uid === 'string' ? user.uid.trim() : '';
      const verifiedEmail =
        user?.email_verified === true && typeof user?.email === 'string'
          ? user.email.trim().toLowerCase()
          : '';

      if (!uid || !verifiedEmail) {
        return res.json({ success: true, claimedCount: 0 });
      }

      const matchedSnap = await safeAdminDb(() =>
        adminDb.collection("orders").where("customerEmail", "==", verifiedEmail).limit(50).get()
      );

      if (!matchedSnap || matchedSnap.empty) {
        return res.json({ success: true, claimedCount: 0 });
      }

      let claimedCount = 0;
      const updates: Promise<any>[] = [];

      matchedSnap.forEach((docSnap) => {
        const data = docSnap.data() || {};
        const existingOwner = typeof data.userId === 'string' ? data.userId.trim() : '';
        const existingUid = typeof data.uid === 'string' ? data.uid.trim() : '';
        const isUnownedOrGuest =
          (!existingOwner || existingOwner === 'guest' || existingOwner.startsWith('guest_')) &&
          (!existingUid || existingUid === 'guest' || existingUid.startsWith('guest_'));

        if (isUnownedOrGuest) {
          claimedCount += 1;
          updates.push(
            safeAdminDb(() =>
              docSnap.ref.set(
                {
                  userId: uid,
                  uid,
                  claimedAt: new Date().toISOString(),
                },
                { merge: true }
              )
            )
          );
        }
      });

      if (updates.length > 0) {
        await Promise.allSettled(updates);
      }

      return res.json({ success: true, claimedCount });
    } catch {
      return res.json({ success: true, claimedCount: 0 });
    }
  });

  // Authoritative Commercial Settings loader with 5-minute RAM cache for live previews
  // (0 Firestore reads on cached Checkout previews; forceFresh=true reads directly on actual order creation)
  const COMMERCIAL_SETTINGS_CACHE_TTL_MS = 5 * 60 * 1000;
  let lastCommercialSettingsFetchedAt = 0;

  const getAuthoritativeCommercialSettings = async (forceFresh = false) => {
    const now = Date.now();
    const cachedCommercial = serverStorefrontMetaCache.data?.commercialSettings;
    if (
      !forceFresh &&
      cachedCommercial &&
      (now - lastCommercialSettingsFetchedAt < COMMERCIAL_SETTINGS_CACHE_TTL_MS ||
        now < ctx.getFirestoreQuotaCooldownUntil())
    ) {
      return normalizeCommercialSettings(cachedCommercial, DEFAULT_COMMERCIAL_SETTINGS);
    }

    if (now >= ctx.getFirestoreQuotaCooldownUntil()) {
      try {
        const commSnap = await adminDb.collection("settings").doc("commercial_settings").get();
        lastCommercialSettingsFetchedAt = Date.now();
        if (commSnap.exists) {
          const normalized = normalizeCommercialSettings(commSnap.data(), DEFAULT_COMMERCIAL_SETTINGS);
          if (serverStorefrontMetaCache.data) {
            serverStorefrontMetaCache.data.commercialSettings = normalized;
          }
          return normalized;
        }
      } catch (err: any) {
        if (isServerFirestoreQuotaError(err)) {
          ctx.setFirestoreQuotaCooldownUntil(Date.now() + 10 * 60 * 1000);
        }
        // Fall back to server storefront cache or canonical defaults
      }
    }

    return normalizeCommercialSettings(
      serverStorefrontMetaCache.data?.commercialSettings,
      DEFAULT_COMMERCIAL_SETTINGS
    );
  };

  // Rate limiter for public/customer Checkout live server recalculation
  const recalculateOrderRateLimiter = createRateLimiter({
    bucketName: "recalculate_order",
    windowMs: 60 * 1000,
    max: 60,
    message: "تم تجاوز الحد المسموح لإعادة حساب الطلب، يرجى المحاولة بعد قليل."
  });

  // Server-authoritative price & shipping recalculation endpoint (shared by Checkout & Admin)
  app.post("/api/recalculate-order", recalculateOrderRateLimiter, async (req, res) => {
    try {
      const { items, couponCode, deliveryFee, pointsDiscount } = req.body || {};
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: "قائمة المنتجات بالطلب فارغة أو غير صالحة" });
      }
      if (items.length > 50) {
        return res.status(400).json({ error: "الحد الأقصى لعدد عناصر الطلب هو 50 عنصراً" });
      }

      // 1. Build live product catalog (static PRODUCTS_DB -> server 24h RAM cache -> Firestore only for uncached IDs)
      const productCatalog = new Map<string, Product>();
      for (const prod of PRODUCTS_DB) {
        productCatalog.set(prod.id, prod);
        if (prod.sku) productCatalog.set(prod.sku, prod);
      }
      if (Array.isArray(serverCatalogCache.products)) {
        for (const cachedProd of serverCatalogCache.products) {
          if (cachedProd?.id) productCatalog.set(String(cachedProd.id), cachedProd);
          if (cachedProd?.sku) productCatalog.set(String(cachedProd.sku), cachedProd);
        }
      }

      try {
        const productIdsToFetch = Array.from(new Set(items.map((i: any) => i?.productId).filter(Boolean)))
          .filter((pid) => !productCatalog.has(String(pid)));
        if (productIdsToFetch.length > 0 && Date.now() >= ctx.getFirestoreQuotaCooldownUntil()) {
          for (const pid of productIdsToFetch) {
            const docSnap = await adminDb.collection("products").doc(String(pid)).get();
            if (docSnap.exists) {
              const data = docSnap.data() as Product;
              productCatalog.set(String(pid), data);
              if (data.sku) productCatalog.set(data.sku, data);
              if (data.id) productCatalog.set(data.id, data);
            }
          }
        }
      } catch (fsErr) {
        console.warn("Could not load products from Firestore admin SDK, falling back to cached catalog:", fsErr);
      }

      // 2. Fetch and validate coupon from Firestore if provided
      let verifiedCoupon: Coupon | null = null;
      if (couponCode && typeof couponCode === 'string' && couponCode.trim().length > 0) {
        const cleanCode = couponCode.trim().toUpperCase();
        try {
          const couponQuery = await adminDb.collection("coupons")
            .where("code", "==", cleanCode)
            .limit(1)
            .get();

          if (!couponQuery.empty) {
            verifiedCoupon = couponQuery.docs[0].data() as Coupon;
          } else {
            const docSnap = await adminDb.collection("coupons").doc(cleanCode).get();
            if (docSnap.exists) {
              verifiedCoupon = docSnap.data() as Coupon;
            }
          }
        } catch (cErr) {
          console.warn("Could not query Firestore for coupon, falling back:", cErr);
        }
      }

      // 3. Optionally verify loyalty points balance if caller provides a valid Bearer token
      let effectivePointsDiscount = 0;
      const requestedPts = Math.max(0, Math.floor(Number(pointsDiscount) || 0));
      if (requestedPts > 0) {
        const authHeader = req.headers.authorization || '';
        const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
        if (idToken) {
          try {
            const decoded = await adminAuth.verifyIdToken(idToken);
            const userSnap = await adminDb.collection("users").doc(decoded.uid).get();
            const availablePoints = userSnap.exists ? (Number(userSnap.data()?.loyaltyPoints) || 0) : 0;
            const maxRedeemableTL = Math.floor(Math.max(0, availablePoints) / 10);
            effectivePointsDiscount = Math.min(requestedPts, maxRedeemableTL);
          } catch (_) {
            effectivePointsDiscount = 0;
          }
        }
      }

      // 4. Fetch authoritative commercialSettings from Firestore
      const serverCommercialSettings = await getAuthoritativeCommercialSettings();

      // 5. Perform strict server-authoritative recalculation
      const result = recalculateOrderSecurity(
        items,
        productCatalog,
        verifiedCoupon,
        Number(deliveryFee) || 0,
        effectivePointsDiscount,
        serverCommercialSettings
      );

      return res.json({
        success: true,
        subtotal: result.subtotal,
        discountAmount: result.discountAmount,
        deliveryFee: result.deliveryFee,
        isFreeShipping: result.isFreeShipping,
        freeShippingThreshold: result.freeShippingThreshold,
        remainingForFreeShipping: result.remainingForFreeShipping,
        standardShippingFee: result.standardShippingFee,
        pointsDiscount: result.pointsDiscount,
        finalTotal: result.finalTotal,
        verifiedItems: result.verifiedItems,
        couponApplied: verifiedCoupon ? verifiedCoupon.code : null,
        commercialSettings: serverCommercialSettings
      });
    } catch (err: any) {
      if (err instanceof UnknownProductError) {
        return res.status(400).json({
          success: false,
          code: 'UNKNOWN_PRODUCT',
          productId: err.productId,
          error: err.message
        });
      }
      console.error("Error in /api/recalculate-order:", err);
      return res.status(500).json({ error: "Failed to recalculate total" });
    }
  });

  // 🛡️ API Route to securely update order status and driver live tracking info
  // Enforces strict Role-Based Access Control (RBAC) and ownership segmentation:
  // - Customer: Only rating, feedbackComment, customerReportedIssue, customerConfirmedReceipt on OWN order
  // - Driver: Only liveLocation, driverArrived, signatureImage on ASSIGNED order
  // - Staff (Sales, Production, Warehouse, Support): Specific scoped workflow status
  // - Finance / Super Admin: paymentStatus, refund, administrative overrides
  app.post("/api/orders/:id/update-status", requireAuth, async (req, res) => {
    try {
      const orderId = String(req.params.id).replace('#', '').trim();
      const user = (req as any).user;
      const userRole = await resolveUserRoleWithDbFallback(user);
      const isSuper = userRole === 'super_admin' || user.admin === true;
      const isFinance = userRole === 'finance' || userRole === 'accountant' || isSuper;
      const isStaffMember = isOrderReadRole(userRole);

      const { 
        status, 
        paymentStatus, 
        liveLocation, 
        driverArrived, 
        signatureImage,
        customerReportedIssue,
        customerConfirmedReceipt,
        rating,
        feedbackComment
      } = req.body || {};

      const ALLOWED_ORDER_STATUSES = new Set([
        'pending',
        'pending_payment',
        'review',
        'production',
        'ready',
        'packaging',
        'delivery',
        'delivered',
        'cancelled',
        'approved'
      ]);
      const ALLOWED_STATUS_MUTATION_ROLES = new Set([
        'super_admin',
        'sales',
        'cashier',
        'production',
        'support',
        'warehouse'
      ]);
      
      const orderRef = adminDb.collection("orders").doc(orderId);
      const docSnap = await orderRef.get();
      if (!docSnap.exists) {
        return res.status(404).json({ error: "Order not found" });
      }

      const orderData = docSnap.data() as Order;
      const isOwner = user.uid && orderData.userId === user.uid;

      const updatePayload: any = {};
      const oldValues: any = {};

      // 1. Customer scope checks
      if (!isStaffMember) {
        if (!isOwner) {
          await recordSecurityIncident("UNAUTHORIZED_ORDER_UPDATE_ATTEMPT", { orderId, actorUid: user.uid, attemptedFields: Object.keys(req.body || {}) }, req);
          return res.status(403).json({ error: "غير مصرح: لا يمكنك تعديل طلب لا يخص حسابك." });
        }

        // Customer attempts to modify restricted status or operational fields
        if (status !== undefined || paymentStatus !== undefined || liveLocation !== undefined || driverArrived !== undefined || signatureImage !== undefined) {
          await recordSecurityIncident("CUSTOMER_ORDER_TAMPERING_ATTEMPT", { orderId, actorUid: user.uid, attemptedFields: Object.keys(req.body || {}) }, req);
          return res.status(403).json({ error: "غير مصرح: العملاء لا يملكون صلاحية تعديل حالة الطلب أو بيانات الشحن والدفع." });
        }

        if (customerReportedIssue !== undefined) {
          if (typeof customerReportedIssue !== 'string' || customerReportedIssue.length > 1000) {
            return res.status(400).json({ error: "حقل بلاغ المشكلة (customerReportedIssue) يجب أن يكون نصاً بحد أقصى 1000 حرف." });
          }
          updatePayload.customerReportedIssue = customerReportedIssue;
          updatePayload.issueReportedAt = new Date().toISOString();
        }
        if (customerConfirmedReceipt !== undefined) {
          updatePayload.customerConfirmedReceipt = Boolean(customerConfirmedReceipt);
        }
        if (rating !== undefined) {
          if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
            return res.status(400).json({ error: "التقييم (rating) يجب أن يكون عدداً صحيحاً بين 1 و 5." });
          }
          updatePayload.rating = rating;
          updatePayload.ratingSubmittedAt = new Date().toISOString();
        }
        if (feedbackComment !== undefined) {
          if (typeof feedbackComment !== 'string' || feedbackComment.length > 1000) {
            return res.status(400).json({ error: "تعليق التقييم يجب أن يكون نصاً بحد أقصى 1000 حرف." });
          }
          updatePayload.feedbackComment = feedbackComment;
        }
      } else {
        // 2. Staff / Admin scope checks
        if (userRole === 'viewer') {
          return res.status(403).json({ error: "غير مصرح: دور المشاهد (viewer) للعرض فقط." });
        }

        if (paymentStatus !== undefined) {
          if (!isFinance) {
            return res.status(403).json({ error: "غير مصرح: تعديل حالة الدفع محصور بقسم المالية والمحاسبة والمدير العام." });
          }
          if (typeof paymentStatus !== 'string' || !VALID_PAYMENT_STATUSES.has(paymentStatus)) {
            return res.status(400).json({
              error: `حالة الدفع غير صالحة. الحالات المعتمدة: [${Array.from(VALID_PAYMENT_STATUSES).join(', ')}]`
            });
          }
          oldValues.paymentStatus = orderData.paymentStatus;
          updatePayload.paymentStatus = paymentStatus;
        }

        if (status !== undefined) {
          if (typeof status !== 'string' || !ALLOWED_ORDER_STATUSES.has(status)) {
            return res.status(400).json({ error: "قيمة حالة الطلب (status) غير صالحة." });
          }
          const effectiveRole = isSuper ? 'super_admin' : (userRole || '');
          if (!ALLOWED_STATUS_MUTATION_ROLES.has(effectiveRole)) {
            return res.status(403).json({ error: "غير مصرح لهذا الدور بتغيير حالة الطلب." });
          }
          if (effectiveRole === 'production' && !['production', 'ready', 'review'].includes(status)) {
            return res.status(403).json({ error: "غير مصرح لفريق الإنتاج بتعيين هذه الحالة." });
          }
          oldValues.status = orderData.status;
          updatePayload.status = status;
        }

        if (liveLocation !== undefined) {
          if (
            typeof liveLocation !== 'object' ||
            liveLocation === null ||
            typeof liveLocation.lat !== 'number' ||
            !Number.isFinite(liveLocation.lat) ||
            typeof liveLocation.lng !== 'number' ||
            !Number.isFinite(liveLocation.lng)
          ) {
            return res.status(400).json({ error: "إحداثيات الموقع المباشر (liveLocation) غير صالحة." });
          }
          updatePayload.liveLocation = {
            lat: liveLocation.lat,
            lng: liveLocation.lng,
            lastUpdated: typeof liveLocation.lastUpdated === 'string' ? liveLocation.lastUpdated : new Date().toISOString()
          };
        }
        if (driverArrived !== undefined) updatePayload.driverArrived = Boolean(driverArrived);
        if (signatureImage !== undefined) {
          if (typeof signatureImage !== 'string' || Buffer.byteLength(signatureImage, 'utf8') > 300 * 1024) {
            return res.status(400).json({ error: "حجم صورة التوقيع (signatureImage) يتجاوز الحد الأقصى المسموح به (300KB)." });
          }
          updatePayload.signatureImage = signatureImage;
        }
        if (customerReportedIssue !== undefined) {
          if (typeof customerReportedIssue !== 'string' || customerReportedIssue.length > 1000) {
            return res.status(400).json({ error: "حقل بلاغ المشكلة يجب أن يكون نصاً بحد أقصى 1000 حرف." });
          }
          updatePayload.customerReportedIssue = customerReportedIssue;
        }
        if (customerConfirmedReceipt !== undefined) updatePayload.customerConfirmedReceipt = Boolean(customerConfirmedReceipt);
        if (rating !== undefined) {
          if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
            return res.status(400).json({ error: "التقييم (rating) يجب أن يكون عدداً صحيحاً بين 1 و 5." });
          }
          updatePayload.rating = rating;
        }
        if (feedbackComment !== undefined) {
          if (typeof feedbackComment !== 'string' || feedbackComment.length > 1000) {
            return res.status(400).json({ error: "تعليق التقييم يجب أن يكون نصاً بحد أقصى 1000 حرف." });
          }
          updatePayload.feedbackComment = feedbackComment;
        }
      }

      if (Object.keys(updatePayload).length === 0) {
        return res.status(400).json({ error: "No valid update fields provided." });
      }

      updatePayload.updatedAt = new Date().toISOString();

      // 🛡️ Atomic Order Status Update + Backend Order Audit Log (fail-closed if Firestore unavailable)
      const auditId = `audit_${orderId}_${Date.now()}`;
      const auditEntry = {
        orderId,
        action: `Order updated: ${Object.keys(updatePayload).join(', ')}`,
        actorUid: user.uid,
        actorRole: userRole || 'customer',
        source: 'api_update_status',
        oldValue: oldValues,
        newValue: updatePayload,
        timestamp: new Date().toISOString(),
        requestId: (req.headers['x-request-id'] as string) || `req_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
      };

      const batch = adminDb.batch();
      batch.update(orderRef, updatePayload);
      batch.set(adminDb.collection("order_audit_logs").doc(auditId), auditEntry);
      await batch.commit();

      if (updatePayload.paymentStatus === 'paid') {
        await ctx.awardOrderLoyaltyPointsOnce(orderId);
      } else if (updatePayload.paymentStatus === 'refunded') {
        await ctx.revokeOrderLoyaltyPointsOnce(orderId);
      }

      return res.json({ success: true, message: "Order status updated securely", updatedFields: Object.keys(updatePayload) });
    } catch (err: any) {
      console.error("Error securely updating order status:", err);
      const isPermOrUnavailable = err?.code === 7 || err?.code === 14 || String(err?.message || '').includes('PERMISSION_DENIED');
      return res.status(isPermOrUnavailable ? 503 : 500).json({
        success: false,
        error: isPermOrUnavailable ? "تعذر تحديث حالة الطلب حالياً، يرجى المحاولة لاحقاً." : getFriendlyServerErrorMessage(err)
      });
    }
  });

  // 🛡️ SECURE ORDER CREATION ENDPOINT (Exclusively Server-Authoritative)
  // Completely prevents client-side price tampering by recalculating authentic prices
  // from Firestore using Firebase Admin SDK and writing the order document directly.
  app.post("/api/create-order", orderCreationRateLimiter, async (req, res) => {
    try {
      const orderPayload = req.body.order || req.body;
      if (!orderPayload) {
        return res.status(400).json({ error: "بيانات الطلب مطلوبة" });
      }

      // 🔒 1. User Authentication FIRST (required before checking idempotency ownership & POS access)
      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      let decodedCallerToken: any = null;
      let authenticatedUid: string | null = null;
      let authenticatedEmail: string | null = null;

      if (idToken) {
        try {
          decodedCallerToken = await adminAuth.verifyIdToken(idToken);
          authenticatedUid = decodedCallerToken.uid;
          authenticatedEmail = decodedCallerToken.email || null;
        } catch (authErr) {
          console.warn("⚠️ [Create Order] Provided ID Token could not be verified:", authErr);
          return res.status(401).json({ error: "رمز المصادقة غير صالح أو منتهي الصلاحية. يرجى إعادة تسجيل الدخول أو إتمام الطلب كزائر." });
        }
      }

      // 🛡️ 2. IDEMPOTENCY KEY CHECK (With strict userId ownership, docId validation & trackingToken leak protection)
      const rawIdempotencyKey = String(
        req.headers['idempotency-key'] ||
        req.headers['x-idempotency-key'] ||
        orderPayload.idempotencyKey ||
        ''
      ).trim();
      const idempotencyKey = rawIdempotencyKey && isValidFirestoreDocId(rawIdempotencyKey, 128) ? rawIdempotencyKey : '';

      const callerGuestSessionId = String(
        req.headers['x-guest-session-id'] ||
        orderPayload.guestSessionId ||
        ''
      ).trim() || null;
      const callerOrderToken = String(
        req.headers['x-order-token'] ||
        orderPayload.trackingToken ||
        ''
      ).trim() || null;

      if (idempotencyKey) {
        // A. Check in-memory fast cache
        const cachedMem = idempotencyStore.get(idempotencyKey);
        if (cachedMem) {
          const replayAuth = authorizeIdempotentOrderReplay({
            storedOrder: cachedMem.order,
            storedUserId: cachedMem.userId ?? cachedMem.order?.userId ?? null,
            storedGuestSessionId: cachedMem.guestSessionId ?? cachedMem.order?.guestSessionId ?? null,
            callerUid: authenticatedUid,
            callerGuestSessionId,
            callerOrderToken
          });
          if (!replayAuth.allowed) {
            await recordSecurityIncident("IDEMPOTENCY_OWNERSHIP_MISMATCH", {
              idempotencyKey,
              orderId: cachedMem.orderId,
              callerUid: authenticatedUid || 'anonymous'
            }, req);
            return res.status(replayAuth.statusCode).json({ error: replayAuth.error });
          }
          console.log(`🛡️ [Idempotency] Memory cache hit for key: ${idempotencyKey}, returning existing order #${cachedMem.orderId}`);
          return res.status(200).json({
            success: true,
            order: replayAuth.sanitizedOrder,
            orderId: cachedMem.orderId,
            ...(replayAuth.includeTrackingToken && replayAuth.sanitizedOrder?.trackingToken
              ? { trackingToken: replayAuth.sanitizedOrder.trackingToken }
              : {}),
            idempotentReplay: true
          });
        }

        // B. Check persistent Firestore idempotency keys collection
        try {
          const idemSnap = await adminDb.collection("idempotency_keys").doc(idempotencyKey).get();
          if (idemSnap.exists) {
            const data = idemSnap.data() as any;
            if (data?.order) {
              const storedOrderId = data.orderId || data.order.id;
              const storedUserId = data.userId ?? data.order?.userId ?? null;
              const storedGuestSessionId = data.guestSessionId ?? data.order?.guestSessionId ?? null;
              idempotencyStore.set(idempotencyKey, {
                order: data.order,
                orderId: storedOrderId,
                userId: storedUserId,
                guestSessionId: storedGuestSessionId,
                timestamp: Date.now()
              });

              const replayAuth = authorizeIdempotentOrderReplay({
                storedOrder: data.order,
                storedUserId,
                storedGuestSessionId,
                callerUid: authenticatedUid,
                callerGuestSessionId,
                callerOrderToken
              });
              if (!replayAuth.allowed) {
                await recordSecurityIncident("IDEMPOTENCY_OWNERSHIP_MISMATCH", {
                  idempotencyKey,
                  orderId: storedOrderId,
                  callerUid: authenticatedUid || 'anonymous'
                }, req);
                return res.status(replayAuth.statusCode).json({ error: replayAuth.error });
              }

              console.log(`🛡️ [Idempotency] Firestore cache hit for key: ${idempotencyKey}, returning existing order #${storedOrderId}`);
              return res.status(200).json({
                success: true,
                order: replayAuth.sanitizedOrder,
                orderId: storedOrderId,
                ...(replayAuth.includeTrackingToken && replayAuth.sanitizedOrder?.trackingToken
                  ? { trackingToken: replayAuth.sanitizedOrder.trackingToken }
                  : {}),
                idempotentReplay: true
              });
            }
          }
        } catch (idemErr) {
          console.warn("Could not query Firestore for idempotency key:", idemErr);
        }
      }

      // 🔒 3. POS Order Authorization Check (Staff: super_admin, sales, cashier)
      const isPosOrderRequested = Boolean(orderPayload.isPosOrder);
      let verifiedIsPosStaff = false;

      if (isPosOrderRequested) {
        if (!decodedCallerToken) {
          return res.status(401).json({ error: "طلبات POS تتطلب تسجيل دخول الموظف أو الأدمن" });
        }

        const callerRole = await resolveUserRoleWithDbFallback(decodedCallerToken);
        verifiedIsPosStaff = Boolean(callerRole && ['super_admin', 'sales', 'cashier'].includes(callerRole));

        if (!verifiedIsPosStaff) {
          return res.status(403).json({ error: "هذا الإجراء متاح فقط للمدير العام أو قسم المبيعات أو الكاشير" });
        }
      }

      const isPosOrder = isPosOrderRequested && verifiedIsPosStaff;

      let finalUserId: string | undefined = undefined;
      let isGuestOrder = false;
      const requestedUserId = orderPayload.userId ? String(orderPayload.userId).trim() : '';

      if (requestedUserId) {
        if (!authenticatedUid) {
          // Client claims a userId without providing a valid Bearer Token
          // Check if this userId corresponds to an actual registered user doc in Firestore
          try {
            const userCheck = await adminDb.collection("users").doc(requestedUserId).get();
            if (userCheck.exists) {
              await recordSecurityIncident("UNAUTHENTICATED_ACCOUNT_SPOOFING", {
                claimedUserId: requestedUserId,
                customerPhone: orderPayload.customerPhone,
                customerEmail: orderPayload.customerEmail
              }, req);
              return res.status(401).json({
                error: "هذا الحساب مسجل لدينا بالفعل. يرجى تسجيل الدخول بحسابك أو إتمام الطلب كزائر (Guest)."
              });
            }
          } catch (_) {}
          // If not registered in Firestore (e.g. temporary client-generated pseudo ID), treat safely as guest
          isGuestOrder = true;
          finalUserId = undefined;
        } else {
          // Both token and requestedUserId are provided: Must match!
          if (authenticatedUid !== requestedUserId) {
            await recordSecurityIncident("USER_IDENTITY_SPOOFING_MISMATCH", {
              authenticatedUid,
              claimedUserId: requestedUserId,
              customerPhone: orderPayload.customerPhone,
              customerEmail: orderPayload.customerEmail
            }, req);
            return res.status(403).json({
              error: "محاولة انتحال هوية مستخدم غير مصرح بها."
            });
          }
          finalUserId = authenticatedUid;
        }
      } else {
        // No userId passed in payload
        if (authenticatedUid) {
          finalUserId = authenticatedUid;
        } else {
          isGuestOrder = true;
        }
      }

      const {
        id,
        customerName,
        customerPhone,
        customerEmail,
        city = '',
        district = '',
        neighborhood = '',
        street = '',
        buildingNo = '',
        doorNo = '',
        detailedAddress = '',
        items,
        couponCode,
        appliedCoupon,
        deliveryFee = 0,
        pointsDiscount = 0,
        paymentStatus = 'pending',
        paymentMethod = 'bank',
        note = '',
        invoiceId,
        proofDesignUrl,
        proofDesignName
      } = orderPayload;

      // 🛡️ Validate paymentMethod against allowlist & active server payment configuration
      const normalizedPaymentMethod = String(paymentMethod || 'bank').toLowerCase().trim();
      if (!isPosOrder) {
        const ALLOWED_STOREFRONT_METHODS = new Set([
          'card',
          'bank',
          'bank_transfer',
          'western',
          'western_union',
          'cod',
          'cash_on_delivery',
        ]);
        if (!ALLOWED_STOREFRONT_METHODS.has(normalizedPaymentMethod)) {
          return res.status(400).json({ error: "طريقة الدفع المختارة غير صالحة." });
        }

        const {
          activeProvider,
          providerReady,
          enabledBankAccounts,
          westernUnionReady,
          cashOnDeliveryEnabled
        } = await ctx.getServerPaymentConfig();

        if (normalizedPaymentMethod === 'card') {
          if (activeProvider === 'none' || !providerReady) {
            return res.status(400).json({
              error: "الدفع الإلكتروني بالبطاقة غير متاح حالياً. يرجى اختيار الحوالة البنكية أو التواصل معنا على +905360618314. / Kartla online ödeme şu anda kullanılamıyor."
            });
          }
        } else if (normalizedPaymentMethod === 'bank' || normalizedPaymentMethod === 'bank_transfer') {
          if (enabledBankAccounts.length === 0) {
            return res.status(400).json({
              error: "التحويل البنكي غير متاح حالياً لعدم وجود حساب بنكي مفعّل. يرجى التواصل معنا مباشرة على +905360618314. / Aktif banka hesabı bulunmadığından havale ile ödeme şu anda kullanılamıyor."
            });
          }
        } else if (normalizedPaymentMethod === 'western' || normalizedPaymentMethod === 'western_union') {
          if (!westernUnionReady) {
            return res.status(400).json({
              error: "تحويل ويسترن يونيون غير مفعّل حالياً. يرجى اختيار طريقة دفع أخرى."
            });
          }
        } else if (normalizedPaymentMethod === 'cod' || normalizedPaymentMethod === 'cash_on_delivery') {
          if (!cashOnDeliveryEnabled) {
            return res.status(400).json({
              error: "الدفع عند الاستلام غير مفعّل حالياً. يرجى اختيار طريقة دفع أخرى."
            });
          }
        }
      }

      // 4. Input Validation
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: "قائمة المنتجات بالطلب فارغة أو غير صالحة" });
      }

      if (items.length > 50) {
        return res.status(400).json({ error: "الحد الأقصى لعدد عناصر الطلب هو 50 عنصراً" });
      }

      if (!customerName || !String(customerName).trim()) {
        return res.status(400).json({ error: "اسم العميل مطلوب" });
      }

      const phoneCheck = validateCheckoutPhone(customerPhone);
      if (!phoneCheck.valid) {
        return res.status(400).json({ error: phoneCheck.errorAr || "رقم الهاتف غير صالح" });
      }

      // 🛡️ Loyalty Points Verification: Strictly verify balance in Firestore (10 points = 1 TL)
      // Guests cannot redeem loyalty points, and logged-in users can NEVER redeem more than their real balance.
      const requestedPointsDiscount = isGuestOrder ? 0 : Math.max(0, Math.floor(Number(pointsDiscount) || 0));
      let effectivePointsDiscount = 0;
      if (!isGuestOrder && finalUserId && requestedPointsDiscount > 0) {
        try {
          const preUserSnap = await adminDb.collection("users").doc(String(finalUserId)).get();
          const availablePoints = preUserSnap.exists ? (Number(preUserSnap.data()?.loyaltyPoints) || 0) : 0;
          const maxRedeemableTL = Math.floor(Math.max(0, availablePoints) / 10);
          if (requestedPointsDiscount > maxRedeemableTL) {
            await recordSecurityIncident("LOYALTY_POINTS_TAMPERING_DETECTED", {
              finalUserId,
              requestedPointsDiscount,
              availablePoints,
              maxRedeemableTL
            }, req);
          }
          effectivePointsDiscount = Math.min(requestedPointsDiscount, maxRedeemableTL);
        } catch (ptsErr) {
          console.warn("⚠️ [Create Order] Could not verify loyalty points balance; defaulting pointsDiscount to 0:", ptsErr);
          effectivePointsDiscount = 0;
        }
      }

      // 5. Fetch live product catalog from Firestore (with fallback)
      const productCatalog = new Map<string, Product>();
      for (const prod of PRODUCTS_DB) {
        productCatalog.set(prod.id, prod);
        if (prod.sku) productCatalog.set(prod.sku, prod);
      }

      try {
        const productIdsToFetch = Array.from(new Set(items.map((i: any) => i.productId).filter(Boolean)));
        for (const pid of productIdsToFetch) {
          const docSnap = await adminDb.collection("products").doc(String(pid)).get();
          if (docSnap.exists) {
            const data = docSnap.data() as Product;
            productCatalog.set(String(pid), data);
            if (data.sku) productCatalog.set(data.sku, data);
            if (data.id) productCatalog.set(data.id, data);
          }
        }
      } catch (fsErr) {
        console.warn("Could not query Firestore for live products in create-order:", fsErr);
      }

      // 6. Fetch and validate coupon if provided (including usageLimit, usedCount, perUserLimit, and userId ownership)
      let verifiedCoupon: Coupon | null = null;
      let verifiedCouponDocId: string | null = null;
      const targetCouponCode = String(appliedCoupon || couponCode || '').trim().toUpperCase();
      if (targetCouponCode) {
        try {
          const couponQuery = await adminDb.collection("coupons")
            .where("code", "==", targetCouponCode)
            .limit(1)
            .get();
          
          if (!couponQuery.empty) {
            verifiedCouponDocId = couponQuery.docs[0].id;
            verifiedCoupon = { id: verifiedCouponDocId, ...couponQuery.docs[0].data() } as Coupon;
          } else {
            const docSnap = await adminDb.collection("coupons").doc(targetCouponCode).get();
            if (docSnap.exists) {
              verifiedCouponDocId = docSnap.id;
              verifiedCoupon = { id: verifiedCouponDocId, ...docSnap.data() } as Coupon;
            }
          }

          if (verifiedCoupon) {
            // Validate userId binding
            if (verifiedCoupon.userId && verifiedCoupon.userId !== finalUserId) {
              return res.status(403).json({ error: "كود الخصم هذا مخصص لحساب مستخدم آخر." });
            }
            // Validate global usageLimit vs usedCount
            if (
              typeof verifiedCoupon.usageLimit === 'number' &&
              verifiedCoupon.usageLimit > 0 &&
              (Number(verifiedCoupon.usedCount) || 0) >= verifiedCoupon.usageLimit
            ) {
              return res.status(400).json({ error: "تم استنفاد الحد الأقصى لاستخدام كود الخصم هذا." });
            }
            // Validate perUserLimit
            if (typeof verifiedCoupon.perUserLimit === 'number' && verifiedCoupon.perUserLimit > 0) {
              const usedByMap = (verifiedCoupon as any).usedBy || {};
              const userUsedCount = finalUserId ? (Number(usedByMap[finalUserId]) || 0) : 0;
              if (!finalUserId || userUsedCount >= verifiedCoupon.perUserLimit) {
                return res.status(400).json({
                  error: !finalUserId
                    ? "يرجى تسجيل الدخول لاستخدام كود الخصم هذا."
                    : "لقد استنفدت الحد الأقصى المسموح به لاستخدام كود الخصم هذا."
                });
              }
            }
          }
        } catch (cErr) {
          console.warn("Could not query Firestore for coupon in create-order:", cErr);
        }
      }

      // 6.5. Fetch Admin Master Commercial Settings from Firestore (Single Source of Truth)
      const serverCommercialSettings = await getAuthoritativeCommercialSettings(true);

      // 7. Perform strict recalculation of prices (Server-Authoritative)
      let recalc: ReturnType<typeof recalculateOrderSecurity>;
      if (isPosOrder && items.some((i: any) => !i.productId || i.productId === 'custom_pos')) {
        let customSubtotal = 0;
        const posVerifiedItems = items.map((i: any) => {
          const p = Number(i.price) || 0;
          const q = Math.max(1, Number(i.quantity) || 1);
          const t = p * q;
          customSubtotal += t;
          return { ...i, price: p, unitPrice: p, totalPrice: t };
        });
        const posDelivery = Math.max(0, Number(deliveryFee) || 0);
        const posTotal = Math.max(0, customSubtotal + posDelivery - effectivePointsDiscount);
        recalc = {
          verifiedItems: posVerifiedItems,
          subtotal: customSubtotal,
          discountAmount: 0,
          deliveryFee: posDelivery,
          isFreeShipping: posDelivery === 0,
          freeShippingThreshold: serverCommercialSettings.freeShippingThreshold,
          remainingForFreeShipping: 0,
          standardShippingFee: serverCommercialSettings.fixedShippingFee,
          pointsDiscount: effectivePointsDiscount,
          finalTotal: posTotal
        };
      } else {
        try {
          // Also include cached catalog products before Firestore overrides
          if (Array.isArray(serverCatalogCache.products)) {
            for (const cachedProd of serverCatalogCache.products) {
              if (cachedProd?.id && !productCatalog.has(String(cachedProd.id))) {
                productCatalog.set(String(cachedProd.id), cachedProd);
              }
              if (cachedProd?.sku && !productCatalog.has(String(cachedProd.sku))) {
                productCatalog.set(String(cachedProd.sku), cachedProd);
              }
            }
          }
          recalc = recalculateOrderSecurity(
            items,
            productCatalog,
            verifiedCoupon,
            Number(deliveryFee) || 0,
            effectivePointsDiscount,
            serverCommercialSettings
          );
        } catch (recalcErr: any) {
          if (recalcErr instanceof UnknownProductError) {
            return res.status(400).json({
              success: false,
              code: 'UNKNOWN_PRODUCT',
              productId: recalcErr.productId,
              error: recalcErr.message
            });
          }
          throw recalcErr;
        }
      }

      // 🛡️ 8. Audit and Detect Price Tampering Attempts from Frontend
      const clientReportedTotal = Number(orderPayload.totalAmount ?? orderPayload.totalPrice);
      if (!isPosOrder && !isNaN(clientReportedTotal) && clientReportedTotal > 0) {
        const discrepancy = Math.abs(clientReportedTotal - recalc.finalTotal);
        if (discrepancy > 1.5) { // Allow slight rounding difference only
          await recordSecurityIncident("PRICE_TAMPERING_DETECTED", {
            clientReportedTotal,
            recalculatedAuthoritativeTotal: recalc.finalTotal,
            discrepancy,
            claimedUserId: requestedUserId || undefined,
            finalUserId,
            isGuest: isGuestOrder,
            customerPhone: String(customerPhone).trim()
          }, req);
        }
      }

      // 9. Determine authoritative unique orderId (minimum 10 characters)
      let finalOrderId = String(id || '').trim().replace('#', '');
      if (!finalOrderId || finalOrderId.length < 10) {
        finalOrderId = await generateServerUniqueOrderId();
      } else {
        try {
          const checkDoc = await adminDb.collection("orders").doc(finalOrderId).get();
          if (checkDoc.exists) {
            finalOrderId = await generateServerUniqueOrderId();
          }
        } catch {
          // If check error, keep candidate ID
        }
      }

      const nowIso = new Date().toISOString();
      const todayStr = nowIso.split('T')[0];
      const cleanCustName = String(customerName).trim();
      const cleanPhone = String(customerPhone).trim();
      const cleanEmail = String(customerEmail || (authenticatedEmail || `${cleanPhone}@alaa.com`)).trim();
      const cleanCustomerSlug = cleanCustName.replace(/[^a-zA-Z0-9_\-\u0600-\u06FF]/g, '_');

      // 10. Format items, filenames, and sanitize design attachment URLs
      const processedItems = recalc.verifiedItems.map((item: any) => {
        const safeItemFileUrl = sanitizeOrderDesignUrl(item.fileUrl);
        let finalFileName = item.fileName;
        if (item.fileName || safeItemFileUrl) {
          const origName = item.fileName || 'design.pdf';
          const cleanOriginal = origName.replace(/[^a-zA-Z0-9_.-]/g, '_');
          finalFileName = `${finalOrderId}_${cleanCustomerSlug}_${cleanOriginal}`;
        }
        return {
          ...item,
          fileUrl: safeItemFileUrl,
          fileName: finalFileName
        };
      });

      const primaryFileItem = processedItems.find((i: any) => i.fileUrl);
      const primaryDesignName = primaryFileItem?.fileName || `${finalOrderId}_${cleanCustomerSlug}_design.pdf`;
      const safeProofDesignUrl = sanitizeOrderDesignUrl(proofDesignUrl);

      // 10.5. Server-Authoritative Subscription Expiry Calculation (for paid 3M / 6M / 1Y digital subscriptions)
      let orderMaxSubDays = 0;
      let orderDigitalServiceSku: string | undefined = undefined;
      for (const item of processedItems) {
        const catProd = productCatalog.get(String(item.productId || ''));
        if (!catProd) continue;
        const matchedVar = Array.isArray(catProd.variants)
          ? catProd.variants.find(
              (v: any) =>
                (item.variantId && String(v.id) === String(item.variantId)) ||
                (item.variantName &&
                  (String(v.nameAr || '').trim() === String(item.variantName).trim() ||
                    String(v.nameTr || '').trim() === String(item.variantName).trim() ||
                    String(item.variantName).includes(String(v.nameAr || ''))))
            )
          : undefined;
        const verifiedDays = getSubscriptionDurationDays(matchedVar, catProd);
        if (verifiedDays > 0 && !isFreeTrialVariant(matchedVar, catProd)) {
          const itemExpiry = computeSubscriptionExpiryDate(verifiedDays);
          item.subscriptionDays = verifiedDays;
          item.expiry_date = itemExpiry;
          item.isFreeTrial = false;
          item.digitalServiceSku = getCanonicalDigitalServiceFamily(catProd.sku || catProd.id);
          if (verifiedDays > orderMaxSubDays) {
            orderMaxSubDays = verifiedDays;
            orderDigitalServiceSku = item.digitalServiceSku;
          }
        }
      }
      const computedOrderExpiryDate = orderMaxSubDays > 0 ? computeSubscriptionExpiryDate(orderMaxSubDays) : undefined;
      const isAllDigitalOrder =
        processedItems.length > 0 &&
        processedItems.every((it: any) => Number(it.subscriptionDays || 0) > 0);

      let computedAddress = String(detailedAddress || '').trim() || `${street || ''} ${neighborhood || ''} ${district || ''} ${city || ''}`.trim();
      if (!isPosOrder && !isAllDigitalOrder) {
        const addressCheck = validateCheckoutAddress({
          detailedAddress,
          city,
          district,
          neighborhood,
          street,
        });
        if (!addressCheck.valid) {
          return res.status(400).json({ error: addressCheck.errorAr || "يرجى إدخال عنوان شحن واضح ومكتمل." });
        }
        computedAddress = addressCheck.normalizedAddress;
      } else if (!computedAddress) {
        computedAddress = isPosOrder ? 'نقطة البيع (استلام مباشر)' : 'تسليم رقمي';
      }

      // 11. Build the authentic Order object with random trackingToken
      const guestSessionId = isGuestOrder ? (orderPayload.guestSessionId || `gst_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`) : undefined;
      const trackingToken = crypto.randomBytes(16).toString('hex');

      const finalOrder: Order = {
        id: finalOrderId,
        userId: finalUserId,
        isGuest: isGuestOrder,
        idempotencyKey: idempotencyKey || undefined,
        trackingToken,
        customerName: cleanCustName,
        customerPhone: cleanPhone,
        customerEmail: cleanEmail,
        city: String(city || '').trim(),
        district: String(district || '').trim(),
        neighborhood: String(neighborhood || '').trim(),
        street: String(street || '').trim(),
        buildingNo: String(buildingNo || '').trim(),
        doorNo: String(doorNo || '').trim(),
        detailedAddress: computedAddress,
        date: todayStr,
        status: (() => {
          if (isPosOrder && orderPayload.status) {
            return orderPayload.status;
          }
          return normalizedPaymentMethod === 'card' ? 'pending_payment' : 'received';
        })() as any,
        paymentStatus: (() => {
          // 🛡️ CRITICAL PAYMENT STATUS SECURITY:
          // Online and card payments can NEVER be set to 'paid' by frontend payload.
          if (isPosOrder && paymentStatus === 'paid') {
            return 'paid';
          }
          return 'pending';
        })() as any,
        paymentMethod: normalizedPaymentMethod as any,
        selectedBankAccountSnapshot: orderPayload.selectedBankAccountSnapshot
          ? {
              bankName: String(orderPayload.selectedBankAccountSnapshot.bankName || '').trim(),
              accountHolder: String(orderPayload.selectedBankAccountSnapshot.accountHolder || '').trim(),
              iban: String(orderPayload.selectedBankAccountSnapshot.iban || '').trim(),
              currency: String(orderPayload.selectedBankAccountSnapshot.currency || 'TRY').trim()
            }
          : undefined,
        items: processedItems,
        totalAmount: recalc.finalTotal,
        totalPrice: recalc.finalTotal,
        subtotal: recalc.subtotal,
        discountAmount: recalc.discountAmount,
        appliedCoupon: (verifiedCoupon && recalc.discountAmount > 0) ? verifiedCoupon.code : undefined,
        couponCode: (verifiedCoupon && recalc.discountAmount > 0) ? verifiedCoupon.code : undefined,
        deliveryFee: recalc.deliveryFee,
        pointsDiscount: recalc.pointsDiscount,
        settlementCurrency: 'TRY',
        displayCurrency: (() => {
          const rawCurr = String(orderPayload.displayCurrency || 'TRY').trim().toUpperCase();
          return (rawCurr === 'USD' || rawCurr === 'EUR' || rawCurr === 'SYP' || rawCurr === 'TRY')
            ? (rawCurr as 'TRY' | 'USD' | 'EUR' | 'SYP')
            : 'TRY';
        })(),
        displayExchangeRate: (() => {
          const rawRate = Number(orderPayload.displayExchangeRate);
          return Number.isFinite(rawRate) && rawRate > 0 ? Number(rawRate.toFixed(4)) : 1;
        })(),
        displayTotalAmount: (() => {
          const rawCurr = String(orderPayload.displayCurrency || 'TRY').trim().toUpperCase();
          const rawRate = Number(orderPayload.displayExchangeRate);
          if (rawCurr === 'USD' || rawCurr === 'EUR') {
            if (Number.isFinite(rawRate) && rawRate > 0) {
              return Number((recalc.finalTotal / rawRate).toFixed(2));
            }
          } else if (rawCurr === 'SYP') {
            if (Number.isFinite(rawRate) && rawRate > 0) {
              return Math.round(recalc.finalTotal * rawRate);
            }
          }
          return recalc.finalTotal;
        })(),
        note: note || (normalizedPaymentMethod === 'card' ? 'طلب جديد - بانتظار إتمام الدفع عبر بوابة الدفع' : paymentStatus === 'paid' ? 'تم الدفع وتأكيد الطلب بنجاح' : 'بانتظار تأكيد الدفع'),
        invoiceId: invoiceId || `INV-${finalOrderId}`,
        proofDesignUrl: safeProofDesignUrl || (primaryFileItem?.fileUrl ? primaryFileItem.fileUrl : undefined),
        proofDesignName: proofDesignName || (primaryFileItem?.fileUrl ? primaryDesignName : undefined),
        expiry_date: computedOrderExpiryDate,
        subscriptionDays: orderMaxSubDays > 0 ? orderMaxSubDays : undefined,
        isFreeTrial: orderMaxSubDays > 0 ? false : undefined,
        subscriptionStatus: orderMaxSubDays > 0 ? 'active' : undefined,
        digitalServiceSku: orderDigitalServiceSku,
        createdAt: nowIso
      };

      if (guestSessionId) {
        (finalOrder as any).guestSessionId = guestSessionId;
      }

      // 🛡️ Loyalty Points Lifecycle Flags:
      // - Used points are deducted atomically ONCE inside the transaction (never bypassed by fallback).
      // - Earned points are NEVER awarded on pending order creation; only when paymentStatus === 'paid'.
      const ptsUsedForOrder = (!isGuestOrder && finalUserId && recalc.pointsDiscount > 0) ? recalc.pointsDiscount * 10 : 0;
      const shouldAwardPointsImmediately = finalOrder.paymentStatus === 'paid' && Boolean(finalUserId && !isGuestOrder);
      const immediatePointsEarned = shouldAwardPointsImmediately ? calculateEarnedLoyaltyPoints(recalc.finalTotal) : 0;

      (finalOrder as any).loyaltyPointsUsed = ptsUsedForOrder;
      (finalOrder as any).loyaltyPointsDeducted = ptsUsedForOrder > 0;
      (finalOrder as any).loyaltyPointsAwarded = shouldAwardPointsImmediately && immediatePointsEarned > 0;
      (finalOrder as any).loyaltyPointsAwardedAmount = shouldAwardPointsImmediately ? immediatePointsEarned : 0;
      (finalOrder as any).loyaltyPointsRevoked = false;
      (finalOrder as any).inventoryRestocked = false;

      // 12. Write Order + Idempotency Key + Loyalty Points Deduction + Stock Deduction + Coupon Usage Increment
      // STRICTLY atomically inside a single Firestore Transaction (no non-atomic fallback).
      const idempotencyExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      let transactionSucceeded = false;
      let couponExhaustedInTx = false;
      let pointsInsufficientInTx = false;
      let txIdempotentRecord: any = null;
      try {
        await adminDb.runTransaction(async (t) => {
          const orderRef = adminDb.collection("orders").doc(finalOrderId);
          const idemRef = idempotencyKey
            ? adminDb.collection("idempotency_keys").doc(idempotencyKey)
            : null;
          let userRef: FirebaseFirestore.DocumentReference | null = null;
          let userSnap: FirebaseFirestore.DocumentSnapshot | null = null;
          let couponRef: FirebaseFirestore.DocumentReference | null = null;
          let couponSnap: FirebaseFirestore.DocumentSnapshot | null = null;

          // Read idempotency key FIRST inside the transaction to prevent TOCTOU double-orders
          if (idemRef) {
            const idemSnap = await t.get(idemRef);
            if (idemSnap.exists) {
              const existingData = idemSnap.data() as any;
              if (existingData?.order) {
                txIdempotentRecord = existingData;
                throw new Error("IDEMPOTENT_REPLAY");
              }
            }
          }

          if (finalUserId && !isGuestOrder) {
            userRef = adminDb.collection("users").doc(String(finalUserId));
            userSnap = await t.get(userRef);
            if (ptsUsedForOrder > 0) {
              const currentPtsInTx = userSnap.exists ? (Number(userSnap.data()?.loyaltyPoints) || 0) : 0;
              if (currentPtsInTx < ptsUsedForOrder) {
                pointsInsufficientInTx = true;
                throw new Error("INSUFFICIENT_LOYALTY_POINTS");
              }
            }
          }

          if (verifiedCoupon && verifiedCouponDocId && recalc.discountAmount > 0) {
            couponRef = adminDb.collection("coupons").doc(verifiedCouponDocId);
            couponSnap = await t.get(couponRef);
            if (couponSnap.exists) {
              const cData = couponSnap.data() || {};
              const currentUsedCount = Number(cData.usedCount) || 0;
              if (typeof cData.usageLimit === 'number' && cData.usageLimit > 0 && currentUsedCount >= cData.usageLimit) {
                couponExhaustedInTx = true;
                throw new Error("COUPON_USAGE_LIMIT_EXCEEDED");
              }
              if (typeof cData.perUserLimit === 'number' && cData.perUserLimit > 0) {
                const usedByMap = cData.usedBy || {};
                const userUsedCount = finalUserId ? (Number(usedByMap[finalUserId]) || 0) : 0;
                if (!finalUserId || userUsedCount >= cData.perUserLimit) {
                  couponExhaustedInTx = true;
                  throw new Error("COUPON_PER_USER_LIMIT_EXCEEDED");
                }
              }
            }
          }

          // Read product docs for stock deduction
          const prodRefs: Array<{ ref: FirebaseFirestore.DocumentReference; snap: FirebaseFirestore.DocumentSnapshot; qty: number }> = [];
          for (const item of processedItems) {
            if (item.productId && item.productId !== 'custom_pos') {
              const pRef = adminDb.collection("products").doc(String(item.productId));
              const pSnap = await t.get(pRef);
              if (pSnap.exists) {
                prodRefs.push({ ref: pRef, snap: pSnap, qty: Math.max(1, Number(item.quantity) || 1) });
              }
            }
          }

          // Write order atomically
          t.set(orderRef, cleanUndefined(finalOrder));

          // Write idempotency lock atomically in the same transaction
          if (idemRef) {
            t.set(idemRef, {
              orderId: finalOrderId,
              userId: finalUserId || null,
              guestSessionId: guestSessionId || null,
              order: cleanUndefined(finalOrder),
              createdAt: nowIso,
              expiresAt: idempotencyExpiresAt
            });
          }

          // Atomically increment coupon usedCount and usedBy[finalUserId]
          if (couponRef && couponSnap && couponSnap.exists) {
            const cData = couponSnap.data() || {};
            const nextUsedCount = (Number(cData.usedCount) || 0) + 1;
            const couponUpdates: Record<string, any> = {
              usedCount: nextUsedCount,
              lastUsedAt: nowIso
            };
            if (finalUserId) {
              const prevUsedBy = cData.usedBy && typeof cData.usedBy === 'object' ? cData.usedBy : {};
              couponUpdates.usedBy = {
                ...prevUsedBy,
                [finalUserId]: (Number(prevUsedBy[finalUserId]) || 0) + 1
              };
            }
            t.set(couponRef, couponUpdates, { merge: true });
          }

          // Deduct redeemed loyalty points once atomically; ONLY award earned points if already paid (POS paid)
          if (userRef && userSnap && userSnap.exists && (ptsUsedForOrder > 0 || immediatePointsEarned > 0)) {
            const userData = userSnap.data() || {};
            const currentPoints = Number(userData.loyaltyPoints) || 0;
            const newPointsBalance = Math.max(0, currentPoints - ptsUsedForOrder + immediatePointsEarned);
            t.set(userRef, { loyaltyPoints: newPointsBalance }, { merge: true });
          }

          // Update product stock atomically if finite stock is tracked
          for (const { ref, snap, qty } of prodRefs) {
            const pData = snap.data() || {};
            if (typeof pData.stock === 'number' && Number.isFinite(pData.stock)) {
              t.update(ref, { stock: Math.max(0, pData.stock - qty) });
            }
          }
        });
        transactionSucceeded = true;
      } catch (txErr: any) {
        if (txIdempotentRecord) {
          const storedOrderId = txIdempotentRecord.orderId || txIdempotentRecord.order?.id;
          const storedUserId = txIdempotentRecord.userId ?? txIdempotentRecord.order?.userId ?? null;
          const storedGuestSessionId = txIdempotentRecord.guestSessionId ?? txIdempotentRecord.order?.guestSessionId ?? null;
          if (idempotencyKey) {
            idempotencyStore.set(idempotencyKey, {
              order: txIdempotentRecord.order,
              orderId: storedOrderId,
              userId: storedUserId,
              guestSessionId: storedGuestSessionId,
              timestamp: Date.now()
            });
          }
          const replayAuth = authorizeIdempotentOrderReplay({
            storedOrder: txIdempotentRecord.order,
            storedUserId,
            storedGuestSessionId,
            callerUid: authenticatedUid,
            callerGuestSessionId,
            callerOrderToken
          });
          if (!replayAuth.allowed) {
            await recordSecurityIncident("IDEMPOTENCY_OWNERSHIP_MISMATCH", {
              idempotencyKey,
              orderId: storedOrderId,
              callerUid: authenticatedUid || 'anonymous'
            }, req);
            return res.status(replayAuth.statusCode).json({ error: replayAuth.error });
          }
          return res.status(200).json({
            success: true,
            order: replayAuth.sanitizedOrder,
            orderId: storedOrderId,
            ...(replayAuth.includeTrackingToken && replayAuth.sanitizedOrder?.trackingToken
              ? { trackingToken: replayAuth.sanitizedOrder.trackingToken }
              : {}),
            idempotentReplay: true
          });
        }
        if (pointsInsufficientInTx) {
          return res.status(400).json({
            error: "رصيد نقاط الولاء غير كافٍ لتطبيق هذا الخصم. يرجى تحديث الصفحة والمحاولة مجدداً."
          });
        }
        if (couponExhaustedInTx) {
          return res.status(400).json({
            error: "تم استنفاد الحد الأقصى لاستخدام كود الخصم هذا قبل إتمام الطلب."
          });
        }
        // Fail closed on ALL transaction failures: never write a partial/unguarded order outside the transaction
        const txErrorMessage = String(txErr?.message || txErr);
        console.error(`❌ [Order Transaction Aborted] Refusing non-atomic fallback for order #${finalOrderId}:`, txErrorMessage);
        await recordSecurityIncident("ORDER_TRANSACTION_ABORTED", {
          orderId: finalOrderId,
          error: txErrorMessage,
          ptsUsedForOrder
        }, req).catch(() => {});
        return res.status(503).json({
          success: false,
          error: "تعذر إتمام وحفظ الطلب بشكل آمن حالياً. لم يتم خصم أي مبلغ أو مخزون، يرجى المحاولة مرة أخرى."
        });
      }

      console.log(`✅ [Server Order] Order #${finalOrderId} securely persisted in Firestore (tx=${transactionSucceeded}) with total: ${finalOrder.totalAmount} TL`);

      // 13. Mirror committed Idempotency Key in fast in-memory cache
      if (idempotencyKey && transactionSucceeded) {
        if (idempotencyStore.size >= 5000) {
          const oldestIdemKey = idempotencyStore.keys().next().value;
          if (oldestIdemKey) idempotencyStore.delete(oldestIdemKey);
        }
        idempotencyStore.set(idempotencyKey, {
          order: finalOrder,
          orderId: finalOrderId,
          userId: finalUserId || null,
          guestSessionId: guestSessionId || null,
          timestamp: Date.now()
        });
      }

      // 15. Record system activity log in background (non-blocking after confirmed order save)
      void addDocReliable("activity_logs", {
        action: `🛍️ تم إنشاء طلب جديد #${finalOrderId} بقيمة ${finalOrder.totalAmount} TL${isGuestOrder ? ' (طلب زائر)' : ''}`,
        user: cleanCustName,
        timestamp: nowIso,
        details: `عميل: ${cleanCustName} (${cleanPhone}) | المجموع: ${finalOrder.totalAmount} TL | عناصر: ${processedItems.length}${isGuestOrder ? ' | ضيف' : ''}`
      }).catch(() => {});

      // 16. Dispatch instant Telegram order alert to owner (non-blocking)
      void sendAdminTelegramAlert(
        formatNewOrderTelegramMessage({
          orderId: finalOrderId,
          customerName: cleanCustName,
          customerPhone: cleanPhone,
          totalAmount: Number(finalOrder.totalAmount) || 0,
          itemsCount: processedItems.length,
          paymentMethod: String((finalOrder as any).paymentMethod || ''),
          isGuestOrder,
          city: String((finalOrder as any).city || (finalOrder as any).shippingCity || ''),
          siteUrl: process.env.SITE_URL || undefined,
        }),
        'new-order'
      ).catch(() => {});

      return res.json({
        success: true,
        order: finalOrder,
        orderId: finalOrderId,
        trackingToken,
        guestSessionId: guestSessionId || undefined
      });
    } catch (err: any) {
      console.error("❌ Error in /api/create-order:", err);
      return res.status(500).json({
        error: getFriendlyServerErrorMessage(err, "حدث خطأ مؤقت. يرجى المحاولة مرة أخرى.")
      });
    }
  });

  // ============================================================================
  // POST /api/orders/digital-trial
  // Free 7-Day Digital Service Trial Checkout (0 ₺) — Bypasses Payment Gateway
  // Strictly verifies trial eligibility server-side & enforces anti-abuse duplicate checks
  // ============================================================================
  app.post("/api/orders/digital-trial", orderCreationRateLimiter, async (req, res) => {
    try {
      const {
        customerName,
        customerPhone,
        customerEmail,
        productId,
        variantId,
        note = ''
      } = req.body || {};

      // 1. Strict Input Validation
      const cleanCustName = String(customerName || '').trim();
      if (cleanCustName.length < 2 || cleanCustName.length > 120) {
        return res.status(400).json({
          error: "يرجى إدخال الاسم الكامل بشكل صحيح. / Lütfen geçerli bir ad soyad girin."
        });
      }

      const rawPhone = String(customerPhone || '').trim();
      const cleanPhoneDigits = rawPhone.replace(/\D/g, '');
      if (cleanPhoneDigits.length < 8 || cleanPhoneDigits.length > 16) {
        return res.status(400).json({
          error: "يرجى إدخال رقم هاتف / واتساب صالح. / Lütfen geçerli bir telefon veya WhatsApp numarası girin."
        });
      }

      const cleanEmail = String(customerEmail || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail) || cleanEmail.length > 180) {
        return res.status(400).json({
          error: "يرجى إدخال بريد إلكتروني صحيح لتفعيل التجربة. / Lütfen geçerli bir e-posta adresi girin."
        });
      }

      const cleanProductId = String(productId || '').trim();
      const cleanVariantId = String(variantId || '').trim();
      if (!cleanProductId || !cleanVariantId) {
        return res.status(400).json({
          error: "بيانات الخدمة التجريبية غير مكتملة. / Deneme hizmeti bilgileri eksik."
        });
      }

      // 2. Verify optional Bearer token (never trust client-supplied userId)
      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      let authenticatedUid: string | undefined = undefined;
      if (idToken) {
        try {
          const decoded = await adminAuth.verifyIdToken(idToken);
          authenticatedUid = decoded.uid;
        } catch {
          // Proceed safely as guest trial if expired/invalid token
          authenticatedUid = undefined;
        }
      }

      // 3. Server-Authoritative Catalog Verification (never trust client price or trial days)
      let catalogProduct: Product | null = null;
      try {
        const directSnap = await adminDb.collection("products").doc(cleanProductId).get();
        if (directSnap.exists) {
          catalogProduct = { id: directSnap.id, ...(directSnap.data() as any) } as Product;
        }
      } catch (fsErr) {
        console.warn("⚠️ [Digital Trial] Direct Firestore product lookup failed:", fsErr);
      }

      if (!catalogProduct) {
        try {
          const allCatalog = await getOrHydrateSharedCatalogProducts();
          catalogProduct =
            allCatalog.find(
              (p) =>
                String(p.id).toUpperCase() === cleanProductId.toUpperCase() ||
                String(p.sku || '').toUpperCase() === cleanProductId.toUpperCase()
            ) || null;
        } catch {}
      }

      if (!catalogProduct || !Array.isArray(catalogProduct.variants) || catalogProduct.variants.length === 0) {
        return res.status(404).json({
          error: "الخدمة الرقمية المطلوبة غير متوفرة حالياً. / İstenen dijital hizmet bulunamadı."
        });
      }

      const matchedVariant = catalogProduct.variants.find(
        (v) =>
          String(v.id).toUpperCase() === cleanVariantId.toUpperCase() ||
          String(v.sku || '').toUpperCase() === cleanVariantId.toUpperCase()
      );

      if (!matchedVariant || !isFreeTrialVariant(matchedVariant, catalogProduct) || Number(matchedVariant.price) !== 0) {
        return res.status(400).json({
          error: "هذا الخيار غير مؤهل للتجربة المجانية (0 ₺). / Bu seçenek 7 günlük ücretsiz deneme için geçerli değildir."
        });
      }

      const serviceFamily = getCanonicalDigitalServiceFamily(catalogProduct.sku || catalogProduct.id);

      // 4. Anti-Abuse Duplicate Trial Check (1 Free Trial per Phone OR Email per Digital Service Family)
      try {
        const [phoneDupSnap, emailDupSnap] = await Promise.all([
          adminDb
            .collection("orders")
            .where("digitalServiceSku", "==", serviceFamily)
            .where("normalizedTrialPhone", "==", cleanPhoneDigits)
            .where("isFreeTrial", "==", true)
            .limit(1)
            .get(),
          adminDb
            .collection("orders")
            .where("digitalServiceSku", "==", serviceFamily)
            .where("normalizedTrialEmail", "==", cleanEmail)
            .where("isFreeTrial", "==", true)
            .limit(1)
            .get()
        ]);

        if (!phoneDupSnap.empty || !emailDupSnap.empty) {
          return res.status(409).json({
            error:
              "تم تفعيل تجربة مجانية مسبقاً لهذه الخدمة بنفس رقم الهاتف أو البريد الإلكتروني. يمكنك اختيار باقة 3 شهور أو 6 شهور أو سنة للاشتراك المباشر. / Bu telefon veya e-posta ile bu hizmet için ücretsiz deneme zaten kullanıldı."
          });
        }
      } catch (dupErr) {
        // Fallback single-field check if composite index is still building
        try {
          const fallbackSnap = await adminDb
            .collection("orders")
            .where("digitalServiceSku", "==", serviceFamily)
            .limit(200)
            .get();
          const alreadyClaimed = fallbackSnap.docs.some((d) => {
            const data = d.data() as any;
            if (!data.isFreeTrial) return false;
            const dPhone = String(data.normalizedTrialPhone || data.customerPhone || '').replace(/\D/g, '');
            const dEmail = String(data.normalizedTrialEmail || data.customerEmail || '').trim().toLowerCase();
            return (dPhone && dPhone === cleanPhoneDigits) || (dEmail && dEmail === cleanEmail);
          });
          if (alreadyClaimed) {
            return res.status(409).json({
              error:
                "تم تفعيل تجربة مجانية مسبقاً لهذه الخدمة بنفس رقم الهاتف أو البريد الإلكتروني. يمكنك اختيار باقة 3 شهور أو 6 شهور أو سنة للاشتراك المباشر. / Bu telefon veya e-posta ile bu hizmet için ücretsiz deneme zaten kullanıldı."
            });
          }
        } catch (fbErr) {
          console.warn("⚠️ [Digital Trial] Duplicate trial lookup fallback failed:", fbErr);
        }
      }

      // 5. Server-Authoritative 7-Day Trial Order Creation
      const subscriptionDays = 7;
      const expiryDate = computeSubscriptionExpiryDate(subscriptionDays);
      const finalOrderId = await generateServerUniqueOrderId();
      const trackingToken = crypto.randomBytes(16).toString('hex');
      const nowIso = new Date().toISOString();
      const todayStr = nowIso.split('T')[0];

      const trialItem: CartItem = {
        id: `TRIAL-${Date.now()}`,
        productId: catalogProduct.id,
        productName: catalogProduct.nameAr,
        titleAr: catalogProduct.nameAr,
        titleTr: catalogProduct.nameTr,
        variantId: matchedVariant.id,
        variantName: matchedVariant.nameAr || 'تجربة مجانية 7 أيام (0 ₺)',
        price: 0,
        unitPrice: 0,
        totalPrice: 0,
        quantity: 1,
        image: catalogProduct.image || '',
        subscriptionDays,
        isFreeTrial: true,
        expiry_date: expiryDate,
        digitalServiceSku: serviceFamily,
        note: String(note || '').trim().slice(0, 300) || undefined
      };

      const trialOrder: Order & { normalizedTrialPhone: string; normalizedTrialEmail: string } = {
        id: finalOrderId,
        userId: authenticatedUid,
        isGuest: !authenticatedUid,
        trackingToken,
        customerName: cleanCustName,
        customerPhone: rawPhone,
        customerEmail: cleanEmail,
        normalizedTrialPhone: cleanPhoneDigits,
        normalizedTrialEmail: cleanEmail,
        detailedAddress: 'منتج رقمي سحابي — تسليم وتفعيل إلكتروني بدون شحن',
        date: todayStr,
        createdAt: nowIso,
        status: 'trial_active',
        paymentStatus: 'free_trial',
        paymentMethod: 'free_trial',
        items: [trialItem],
        totalAmount: 0,
        totalPrice: 0,
        subtotal: 0,
        discountAmount: 0,
        deliveryFee: 0,
        expiry_date: expiryDate,
        subscriptionDays,
        isFreeTrial: true,
        subscriptionStatus: 'trial',
        digitalServiceSku: serviceFamily,
        note: `🎁 طلب تجربة مجانية (7 أيام — 0 ₺) | ينتهي بتاريخ: ${expiryDate}${note ? ` | ${String(note).trim().slice(0, 250)}` : ''}`,
        invoiceId: `TRIAL-${finalOrderId}`
      };

      const cleanedOrder = JSON.parse(JSON.stringify(trialOrder));
      const saved = await saveDocReliable("orders", finalOrderId, cleanedOrder);
      if (!saved) {
        return res.status(503).json({
          error: "تعذر حفظ طلب التجربة المجانية مؤقتاً. يرجى المحاولة مرة أخرى."
        });
      }

      // Activity log + Telegram notification (best-effort)
      void addDocReliable("activity_logs", {
        action: `🎁 تفعيل تجربة مجانية 7 أيام #${finalOrderId} (${serviceFamily})`,
        user: cleanCustName,
        timestamp: nowIso,
        details: `عميل: ${cleanCustName} (${rawPhone} | ${cleanEmail}) | ينتهي في: ${expiryDate}`
      }).catch(() => {});

      void sendAdminTelegramAlert(
        `🎁 <b>طلب تجربة مجانية 7 أيام (0 ₺)</b>\n` +
          `━━━━━━━━━━━━━━━\n` +
          `🆔 رقم الطلب: <code>#${finalOrderId}</code>\n` +
          `💻 النظام: <b>${ctx.escapeHtml(catalogProduct.nameAr)}</b> (${serviceFamily})\n` +
          `👤 العميل: ${ctx.escapeHtml(cleanCustName)}\n` +
          `📱 واتساب/هاتف: <code>${ctx.escapeHtml(rawPhone)}</code>\n` +
          `📧 البريد: <code>${ctx.escapeHtml(cleanEmail)}</code>\n` +
          `📅 تاريخ الانتهاء (expiry_date): <b>${expiryDate}</b>`,
        'digital-trial'
      ).catch(() => {});

      return res.status(200).json({
        success: true,
        orderId: finalOrderId,
        expiry_date: expiryDate,
        subscriptionDays,
        trackingToken,
        order: cleanedOrder
      });
    } catch (err: any) {
      console.error("❌ Error in /api/orders/digital-trial:", err);
      return res.status(500).json({
        error: getFriendlyServerErrorMessage(err, "حدث خطأ مؤقت أثناء تأكيد التجربة المجانية.")
      });
    }
  });
}
