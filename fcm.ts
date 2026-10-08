import { getMessaging, getToken, onMessage, isSupported, Messaging } from "firebase/messaging";
import app, { auth, db } from "./firebase";
import { doc, setDoc, arrayUnion } from "firebase/firestore";

let messagingInstance: Messaging | null = null;

/**
 * Safely initializes Firebase Messaging if supported by the current browser/environment.
 */
export async function getFCMInstance(): Promise<Messaging | null> {
  if (messagingInstance) return messagingInstance;
  try {
    const supported = await isSupported();
    if (supported) {
      messagingInstance = getMessaging(app);
      return messagingInstance;
    } else {
      console.warn("[FCM] Firebase Cloud Messaging is not supported in this browser context.");
      return null;
    }
  } catch (err) {
    console.warn("[FCM] Error checking FCM support:", err);
    return null;
  }
}

/**
 * Requests Notification permission and registers the FCM Push Registration Token.
 * Saves token to current user's profile in Firestore.
 */
export async function requestFCMPermission(userId?: string): Promise<{ success: boolean; token?: string; error?: string }> {
  try {
    if (typeof window === "undefined" || !("Notification" in window)) {
      return { success: false, error: "المتصفح لا يدعم الإشعارات (Notifications API)." };
    }

    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      return { success: false, error: "تم رفض إذن الإشعارات من قبل المستخدم." };
    }

    const messaging = await getFCMInstance();
    if (!messaging) {
      return { success: false, error: "خدمة Firebase Cloud Messaging غير مدعومة في بيئة المتصفح الحالية." };
    }

    // Register service worker if supported
    let swRegistration: ServiceWorkerRegistration | undefined;
    if ("serviceWorker" in navigator) {
      try {
        swRegistration = await navigator.serviceWorker.register("/firebase-messaging-sw.js");
      } catch (swErr) {
        console.warn("[FCM] Service worker registration warning:", swErr);
      }
    }

    // Use custom VAPID key only if a real key is configured in env
    const customVapid = (import.meta as any).env?.VITE_FIREBASE_VAPID_KEY;
    const tokenOptions: any = { serviceWorkerRegistration: swRegistration };
    if (customVapid && typeof customVapid === 'string' && !customVapid.includes('MOCK')) {
      tokenOptions.vapidKey = customVapid;
    }

    let token: string | null = null;
    try {
      token = await getToken(messaging, tokenOptions);
    } catch (tokenErr: any) {
      console.warn("[FCM] Push token registration skipped or not configured:", tokenErr?.message || tokenErr);
      return { success: false, error: tokenErr?.message || "تعذر الحصول على رمز الإشعارات." };
    }

    if (token) {
      const uid = userId || auth.currentUser?.uid;
      if (uid) {
        const userRef = doc(db, "users", uid);
        await setDoc(userRef, {
          fcmToken: token,
          fcmTokens: arrayUnion(token),
          fcmNotificationsEnabled: true,
          fcmUpdatedAt: new Date().toISOString()
        }, { merge: true });
      }

      // Store in local storage for quick offline fallback
      localStorage.setItem("alaa_fcm_token", token);
      return { success: true, token };
    } else {
      return { success: false, error: "تعذر الحصول على رمز التسجيل (FCM Token)." };
    }
  } catch (error: any) {
    console.error("[FCM Error]:", error);
    return { success: false, error: error?.message || "حدث خطأ أثناء تفعيل إشعارات FCM." };
  }
}

/**
 * Listens for incoming foreground FCM notifications while the web app is active.
 */
export async function listenToForegroundFCM(onNotification: (payload: { title: string; body: string; data?: any }) => void) {
  try {
    const messaging = await getFCMInstance();
    if (!messaging) return () => {};

    return onMessage(messaging, (payload) => {
      const title = payload.notification?.title || payload.data?.title || "شركة علاء ريكلام";
      const body = payload.notification?.body || payload.data?.body || "لديك إشعار جديد.";
      
      // Trigger callback for UI toast
      onNotification({ title, body, data: payload.data });

      // Native browser notification display if app in background
      if ("Notification" in window && Notification.permission === "granted") {
        try {
          new Notification(title, {
            body,
            icon: "/icon.svg",
            data: payload.data
          });
        } catch (_) {}
      }
    });
  } catch (err) {
    console.warn("[FCM] Error setting up foreground message listener:", err);
    return () => {};
  }
}

/**
 * Helper to trigger an FCM push notification (simulated/recorded to Firestore for targeted user).
 */
export async function sendOrderStatusFCMNotification(
  userId: string,
  orderId: string,
  newStatusAr: string,
  newStatusTr: string
) {
  try {
    const titleAr = `📦 تحديث جديد لطلبك #${orderId}`;
    const bodyAr = `أصبحت حالة طلبك الآن: (${newStatusAr}). يمكنك متابعة تفاصيل الطلب عبر ملفك الشخصي.`;

    const titleTr = `📦 Sipariş Durum Güncellemesi #${orderId}`;
    const bodyTr = `Siparişinizin yeni durumu: (${newStatusTr}). Detayları profilinizden inceleyebilirsiniz.`;

    // Record notification in user's notification list in Firestore
    const notificationId = `fcm-status-${orderId}-${Date.now()}`;
    const notiRef = doc(db, "user_notifications", notificationId);
    
    await setDoc(notiRef, {
      id: notificationId,
      userId,
      orderId,
      type: "order_status",
      titleAr,
      bodyAr,
      titleTr,
      bodyTr,
      createdAt: new Date().toISOString(),
      read: false,
      viaFCM: true
    }, { merge: true });

    // Try native browser Push API notification if browser permissions are enabled
    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
      try {
        new Notification(titleAr, {
          body: bodyAr,
          icon: "/icon.svg",
          tag: `order-${orderId}`
        });
      } catch (_) {}
    }
  } catch (err) {
    console.error("[FCM Order Status Notification Error]:", err);
  }
}

/**
 * Helper to trigger a promotional broadcast FCM notification to all registered customers.
 */
export async function sendOfferFCMNotification(
  offerTitleAr: string,
  offerBodyAr: string,
  offerTitleTr?: string,
  offerBodyTr?: string
) {
  try {
    const promoId = `fcm-promo-${Date.now()}`;
    const promoRef = doc(db, "promotions", promoId);

    await setDoc(promoRef, {
      id: promoId,
      titleAr: offerTitleAr,
      bodyAr: offerBodyAr,
      titleTr: offerTitleTr || offerTitleAr,
      bodyTr: offerBodyTr || offerBodyAr,
      scheduledTime: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      sent: true,
      viaFCM: true
    }, { merge: true });

    // Show native browser notification for active session
    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
      try {
        new Notification(`🎉 ${offerTitleAr}`, {
          body: offerBodyAr,
          icon: "/icon.svg",
          tag: `promo-${promoId}`
        });
      } catch (_) {}
    }
  } catch (err) {
    console.error("[FCM Broadcast Offer Error]:", err);
  }
}
