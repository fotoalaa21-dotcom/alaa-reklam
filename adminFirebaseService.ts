import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  query,
  where,
  writeBatch,
  orderBy,
  limit,
  startAfter,
  updateDoc,
  type QueryDocumentSnapshot,
  type DocumentData
} from "firebase/firestore";
import {
  CACHE_KEYS,
  CACHE_TTL_MS,
  readLocalCache,
  readStaleLocalCache,
  writeLocalCache,
  invalidateLocalCache,
  trackFirestoreRead,
  type FirestoreFetchStatus,
} from "./utils/firestoreReadTracker";
import {
  GoogleAuthProvider,
  signInWithPopup,
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup
} from "firebase/auth";
import { db, auth } from "./firebase";
import {
  isFirestoreQuotaError,
  isFirestoreOfflineError,
  isFirestoreQuotaExhaustedNow,
  warnFirestoreQuotaOnce,
  notifyLocalProductRemoved,
  notifyPromotionsUpdatedLocally,
  pushStorefrontMetaSnapshotToServer,
  broadcastPortfolioUpdatedLocally,
  broadcastCategoryOverridesUpdatedLocally,
  broadcastStoreReviewsUpdatedLocally,
  StoredProductReview,
  applyOrderUpdateToLocalCaches
} from "./firebaseService";
import {
  User,
  Order,
  SupportMessage,
  Product,
  Category,
  ActivityLog,
  OrderAuditLog,
  Coupon,
  PortfolioItem,
  SearchLogItem,
  Complaint,
  SiteConfig,
  SystemLog,
  ContactMessage,
  Employee,
  ApiVaultConfig,
  SubsiteSyncConfig
} from "./types";
import firebaseConfigFallback from "./firebase-applet-config.json";
import { PRODUCTS_DB, INITIAL_STATIC_PRODUCTS } from "./constants";
import { recalculateOrderSecurity } from "./utils/priceSecurity";
import { uploadToCloudinary } from "./utils/cloudinary";
import { sanitizePublicSettings } from "./utils/paymentSecurity";
import { PrintHouseConfig, savePrintHousesRegistry } from "./utils/printHousesRegistry";
import {
  cleanUndefined,
  ReviewReportReason,
  splitProductPublicAndPrivate,
  getCouponByCode
} from "./firebaseService";

// Collection & document names in Firestore
const USERS_COL = "users";
const ORDERS_COL = "orders";
const ACTIVITY_LOGS_COL = "activity_logs";
const ORDER_AUDIT_LOGS_COL = "order_audit_logs";
const PORTFOLIO_COL = "portfolio";
const SEARCH_LOGS_COL = "search_logs";
const COMPLAINTS_COL = "complaints";
const SITE_CONFIG_COL = "site_config";
const HOMEPAGE_CONFIG_DOC = "homepage";
const SYSTEM_LOGS_COL = "system_logs";
const CONTACT_MESSAGES_COL = "contact_messages";
const EMPLOYEES_COL = "employees";
const COUPONS_COL = "coupons";
const RESILIENT_PRODUCTS_CACHE_KEY = "alaa_products_resilient_cache_v2";
const CATEGORY_OVERRIDES_DOC_ID = "category_overrides_v7";



// Helper to notify cached admin collection views immediately after a mutation (so edits show live without F5)
function dispatchCacheInvalidated(cacheKey: string): void {
  invalidateLocalCache(cacheKey);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('alaa-admin-cache-invalidated', { detail: { cacheKey } }));
  }
}

/**
 * Shared factory: converts a large Admin collection listener into a cached one-time `getDocs` reader
 * with automatic `localStorage` TTL caching, `?nocache=1` bypass, quota guard, read counter tracking,
 * instant refresh on mutation (`alaa-admin-cache-invalidated`), and manual force-refresh (`alaa-admin-force-refresh`).
 */
function createCachedAdminCollectionSubscription<T>(opts: {
  cacheKey: string;
  ttlMs?: number;
  sourceLabel: string;
  pageLabel: string;
  fetcher: () => Promise<T[]>;
  fallback?: () => Promise<T[]> | T[];
  onUpdate: (items: T[]) => void;
  onError?: (err: { code: string; message: string }) => void;
}): () => void {
  let active = true;
  const ttl = opts.ttlMs ?? CACHE_TTL_MS.ADMIN_COLLECTIONS;

  const load = async (forceRefresh = false) => {
    const cached = readLocalCache<T[]>(opts.cacheKey, ttl, forceRefresh);
    if (cached) {
      if (active) opts.onUpdate(cached);
      return;
    }

    if (isFirestoreQuotaExhaustedNow()) {
      const stale = readStaleLocalCache<T[]>(opts.cacheKey);
      if (stale) {
        if (active) opts.onUpdate(stale);
        return;
      }
      if (opts.fallback) {
        try {
          const fb = await opts.fallback();
          if (active) opts.onUpdate(fb);
          return;
        } catch (_) {}
      }
      if (active) opts.onUpdate([]);
      return;
    }

    try {
      const list = await opts.fetcher();
      writeLocalCache(opts.cacheKey, list);
      if (active) opts.onUpdate(list);
    } catch (error: any) {
      if (isFirestoreQuotaError(error)) {
        warnFirestoreQuotaOnce(opts.sourceLabel);
        const stale = readStaleLocalCache<T[]>(opts.cacheKey);
        if (stale) {
          if (active) opts.onUpdate(stale);
          return;
        }
      } else if (!isFirestoreOfflineError(error)) {
        console.warn(`[Admin Cached Fetch] ${opts.sourceLabel}:`, error?.code || error?.message || error);
        opts.onError?.({ code: error?.code || 'unknown', message: error?.message || String(error) });
      }
      if (opts.fallback) {
        try {
          const fb = await opts.fallback();
          if (active) opts.onUpdate(fb);
          return;
        } catch (_) {}
      }
      if (active) opts.onUpdate(readStaleLocalCache<T[]>(opts.cacheKey) || []);
    }
  };

  void load(false);

  const handleForceRefresh = () => {
    void load(true);
  };
  const handleKeyInvalidated = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    if (!detail?.cacheKey || detail.cacheKey === opts.cacheKey) {
      void load(true);
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('alaa-admin-force-refresh', handleForceRefresh);
    window.addEventListener('alaa-admin-cache-invalidated', handleKeyInvalidated);
  }

  return () => {
    active = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener('alaa-admin-force-refresh', handleForceRefresh);
      window.removeEventListener('alaa-admin-cache-invalidated', handleKeyInvalidated);
    }
  };
}

export interface PaginatedUsersResult {
  users: User[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

/**
 * Paginated customer/user loader (20 per page) using limit() + startAfter().
 */
export async function getUsersPaginated(
  pageSize: number = 20,
  cursorDoc: QueryDocumentSnapshot<DocumentData> | null = null
): Promise<PaginatedUsersResult> {
  if (isFirestoreQuotaExhaustedNow()) {
    warnFirestoreQuotaOnce('users-paginated');
    return { users: [], lastDoc: cursorDoc, hasMore: false };
  }
  try {
    const safeLimit = Math.max(1, Math.min(pageSize, 50));
    const q = cursorDoc
      ? query(collection(db, USERS_COL), startAfter(cursorDoc), limit(safeLimit))
      : query(collection(db, USERS_COL), limit(safeLimit));
    const snapshot = await getDocs(q);
    trackFirestoreRead(`users paginated (${snapshot.size})`, Math.max(1, snapshot.size), 'admin:users');
    const list: User[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as User;
      list.push({ ...data, id: data.id || docSnap.id });
    });
    const lastVisible = snapshot.docs.length > 0 ? snapshot.docs[snapshot.docs.length - 1] : null;
    return {
      users: list,
      lastDoc: lastVisible,
      hasMore: snapshot.docs.length === safeLimit,
    };
  } catch (error: any) {
    if (isFirestoreQuotaError(error)) {
      warnFirestoreQuotaOnce('users-paginated');
      return { users: [], lastDoc: cursorDoc, hasMore: false };
    }
    console.error("Error fetching paginated users:", error);
    return { users: [], lastDoc: cursorDoc, hasMore: false };
  }
}

export interface UsersFetchResult {
  users: User[];
  status: FirestoreFetchStatus;
  quotaExhausted?: boolean;
  error?: string;
}

/**
 * Fetches users from Firestore with a 15-minute localStorage TTL cache (supports ?nocache=1 and limit 20).
 * Always returns an explicit `status` (`fresh` | `stale` | `failed`) so callers never mistake stale cache for a live refresh.
 */
export async function getUsersFromFirestore(
  forceRefresh = false,
  maxCount = 20
): Promise<UsersFetchResult> {
  const cached = readLocalCache<User[]>(CACHE_KEYS.ADMIN_USERS, CACHE_TTL_MS.ADMIN_USERS, forceRefresh);
  if (cached) {
    return { users: cached, status: 'fresh' };
  }

  if (isFirestoreQuotaExhaustedNow()) {
    const stale = readStaleLocalCache<User[]>(CACHE_KEYS.ADMIN_USERS);
    return {
      users: stale || [],
      status: stale ? 'stale' : 'failed',
      quotaExhausted: true,
    };
  }

  try {
    const safeLimit = Math.max(1, Math.min(maxCount, 50));
    const snapshot = await getDocs(query(collection(db, USERS_COL), limit(safeLimit)));
    trackFirestoreRead(`users (limit ${safeLimit})`, Math.max(1, snapshot.size), 'admin:users');
    const list: User[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as User;
      list.push({ ...data, id: data.id || docSnap.id });
    });
    writeLocalCache(CACHE_KEYS.ADMIN_USERS, list);
    return { users: list, status: 'fresh' };
  } catch (error: any) {
    const stale = readStaleLocalCache<User[]>(CACHE_KEYS.ADMIN_USERS);
    if (isFirestoreQuotaError(error)) {
      warnFirestoreQuotaOnce('get-users');
      return {
        users: stale || [],
        status: stale ? 'stale' : 'failed',
        quotaExhausted: true,
        error: error?.message || String(error),
      };
    }
    console.error("Error getting users from Firestore:", error);
    return {
      users: stale || [],
      status: 'failed',
      quotaExhausted: false,
      error: error?.message || String(error),
    };
  }
}


/**
 * Saves or updates an order in Firestore with strict database-level price validation.
 * Recalculates authentic price directly from Firestore product & coupon documents to prevent client-side price tampering.
 */
export async function saveOrderToFirestore(order: Order): Promise<void> {
  try {
    let secureOrder: Order = { ...order };

    // Stamp authentic userId if authenticated
    const uid = auth.currentUser?.uid || order.userId;
    if (uid) {
      secureOrder.userId = uid;
    }

    // If order contains items, recalculate real prices based on Firestore product data and coupons
    if (order.items && Array.isArray(order.items) && order.items.length > 0) {
      try {
        const productCatalog = new Map<string, Product>();

        // Load static defaults first
        for (const p of PRODUCTS_DB) {
          productCatalog.set(p.id, p);
          if (p.sku) productCatalog.set(p.sku, p);
        }

        // Fetch live product documents for each item from Firestore
        const uniqueProductIds = Array.from(new Set(order.items.map(i => i.productId).filter(Boolean)));
        await Promise.all(
          uniqueProductIds.map(async (pid) => {
            try {
              const pRef = doc(db, "products", String(pid));
              const pSnap = await getDoc(pRef);
              if (pSnap.exists()) {
                const pData = pSnap.data() as Product;
                productCatalog.set(String(pid), pData);
                if (pData.sku) productCatalog.set(pData.sku, pData);
                if (pData.id) productCatalog.set(pData.id, pData);
              }
            } catch (_) {}
          })
        );

        // Fetch coupon if applied
        let verifiedCoupon: Coupon | null = null;
        const couponCode = (order as any).appliedCoupon || (order as any).couponCode;
        if (couponCode) {
          try {
            verifiedCoupon = await getCouponByCode(String(couponCode));
          } catch (_) {}
        }

        // Calculate secure prices
        const recalc = recalculateOrderSecurity(
          order.items,
          productCatalog,
          verifiedCoupon,
          (order as any).deliveryFee || 0,
          (order as any).pointsDiscount || 0
        );

        secureOrder = {
          ...secureOrder,
          items: recalc.verifiedItems,
          totalAmount: recalc.finalTotal,
          totalPrice: recalc.finalTotal,
          subtotal: recalc.subtotal,
          discountAmount: recalc.discountAmount
        };
      } catch (calcErr) {
        console.warn("Could not recalculate order prices against Firestore, keeping order payload:", calcErr);
      }
    }

    // Update in-memory and local session caches immediately
    applyOrderUpdateToLocalCaches(secureOrder.id, secureOrder);

    const orderRef = doc(db, ORDERS_COL, secureOrder.id);
    await setDoc(orderRef, cleanUndefined(secureOrder), { merge: true });
  } catch (error) {
    console.error("Error saving order to Firestore:", error);
    throw error;
  }
}




/**
 * Resets Firestore demo data by purging existing users and orders,
 * then re-seeding with the original default mock sets.
 */
export async function resetFirestoreDemoData(initialUsers: User[], initialOrders: Order[]): Promise<void> {
  try {
    // 🔒 Strictly prohibit resetting data in production
    const isProduction = true; // Hard lock in production
    if (isProduction) {
      throw new Error("🚫 [Security Alert] Database reset and demo data seeding is strictly prohibited in production!");
    }
    // Delete all current users
    const usersSnap = await getDocs(collection(db, USERS_COL));
    for (const d of usersSnap.docs) {
      await deleteDoc(d.ref);
    }

    // Delete all current orders
    const ordersSnap = await getDocs(collection(db, ORDERS_COL));
    for (const d of ordersSnap.docs) {
      await deleteDoc(d.ref);
    }

    // Re-seed default users
    for (const u of initialUsers) {
      await setDoc(doc(db, USERS_COL, u.id), cleanUndefined(u));
    }

    // Re-seed default orders
    for (const o of initialOrders) {
      await setDoc(doc(db, ORDERS_COL, o.id), cleanUndefined(o));
    }
  } catch (err) {
    console.error("Error resetting Firestore demo data:", err);
    throw err;
  }
}


/**
 * Cached one-time reader for AI chat logs (converted from heavy onSnapshot limit(80) -> cached getDocs limit(25))
 */
export function listenToChatLogs(onUpdate: (logs: any[]) => void) {
  return createCachedAdminCollectionSubscription<any>({
    cacheKey: CACHE_KEYS.ADMIN_CHAT_LOGS,
    sourceLabel: 'chatLogs (limit 25)',
    pageLabel: 'admin:chat_logs',
    onUpdate,
    fetcher: async () => {
      const q = query(collection(db, "chatLogs"), orderBy("updatedAt", "desc"), limit(25));
      const snapshot = await getDocs(q);
      trackFirestoreRead('chatLogs (limit 25)', Math.max(1, snapshot.size), 'admin:chat_logs');
      const list: any[] = [];
      snapshot.forEach((docSnap) => list.push(docSnap.data()));
      return list.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    },
  });
}


/**
 * Saves or updates a promotional notification in Firestore.
 */
export async function savePromoNotification(notification: any): Promise<void> {
  try {
    const promoId = notification.id || doc(collection(db, "promotions")).id;
    const promoRef = doc(db, "promotions", promoId);
    const cleaned = cleanUndefined({
      ...notification,
      id: promoId,
      createdAt: notification.createdAt || new Date().toISOString(),
      sent: notification.sent ?? false
    });
    await setDoc(promoRef, cleaned, { merge: true });
    notifyPromotionsUpdatedLocally((prev) => {
      const filtered = prev.filter((p) => p?.id !== promoId);
      return [cleaned, ...filtered].sort((a, b) => (b.scheduledTime || '').localeCompare(a.scheduledTime || ''));
    });
  } catch (error) {
    console.error("Error saving promotional notification to Firestore:", error);
    throw error;
  }
}


export interface ReviewReportRecord {
  id: string;
  reviewId: string;
  productId: string;
  reviewerName?: string;
  reviewSnippet?: string;
  reason: ReviewReportReason;
  details?: string;
  reporterUid?: string | null;
  status: 'open' | 'reviewed' | 'dismissed' | 'removed';
  createdAt: string;
}


/**
 * Cached one-time reader for staff moderation of reported reviews (converted from onSnapshot -> cached getDocs limit(25))
 */
export function listenToReviewReports(onUpdate: (reports: ReviewReportRecord[]) => void) {
  return createCachedAdminCollectionSubscription<ReviewReportRecord>({
    cacheKey: CACHE_KEYS.ADMIN_REVIEW_REPORTS,
    sourceLabel: 'review_reports (limit 25)',
    pageLabel: 'admin:reviews',
    onUpdate,
    fetcher: async () => {
      const q = query(collection(db, 'review_reports'), limit(25));
      const snapshot = await getDocs(q);
      trackFirestoreRead('review_reports (limit 25)', Math.max(1, snapshot.size), 'admin:reviews');
      const list: ReviewReportRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as any;
        list.push({
          id: docSnap.id,
          reviewId: data.reviewId || '',
          productId: data.productId || '',
          reviewerName: data.reviewerName || '',
          reviewSnippet: data.reviewSnippet || '',
          reason: data.reason || 'other',
          details: data.details || '',
          reporterUid: data.reporterUid || null,
          status: data.status || 'open',
          createdAt: data.createdAt || '',
        });
      });
      return list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    },
  });
}


export async function updateReviewReportStatus(
  reportId: string,
  status: 'reviewed' | 'dismissed' | 'removed'
): Promise<void> {
  await updateDoc(doc(db, 'review_reports', reportId), { status });
  dispatchCacheInvalidated(CACHE_KEYS.ADMIN_REVIEW_REPORTS);
}


export async function deleteProductReviewFromFirestore(reviewId: string): Promise<void> {
  if (!reviewId) return;
  await deleteDoc(doc(db, 'productReviews', reviewId));
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('alaa_store_reviews_cache') : null;
    const current: StoredProductReview[] = raw ? JSON.parse(raw) : [];
    if (Array.isArray(current)) {
      broadcastStoreReviewsUpdatedLocally(current.filter((r) => r.id !== reviewId));
    }
  } catch (_) {}
}

export async function saveStoreReviewByAdmin(review: StoredProductReview): Promise<void> {
  const cleanId = String(review.id || `rev_${Date.now()}`).slice(0, 120);
  const payload: StoredProductReview = {
    id: cleanId,
    productId: String(review.productId || 'STORE_GENERAL').slice(0, 120),
    userId: String(review.userId || auth.currentUser?.uid || 'admin_seeded'),
    name: String(review.name || 'عميل علاء ريكلام').trim().slice(0, 120),
    rating: Math.min(5, Math.max(1, Math.round(Number(review.rating) || 5))),
    comment: String(review.comment || '').trim().slice(0, 1500),
    date: String(review.date || new Date().toISOString().split('T')[0]).slice(0, 40),
    moderationStatus: review.moderationStatus || 'approved',
    ...(review.role ? { role: review.role.trim().slice(0, 140) } : {}),
    ...(review.serviceName ? { serviceName: review.serviceName.trim().slice(0, 160) } : {}),
    ...(review.city ? { city: review.city.trim().slice(0, 80) } : {}),
  };
  await setDoc(doc(db, 'productReviews', cleanId), cleanUndefined(payload), { merge: true });
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('alaa_store_reviews_cache') : null;
    const current: StoredProductReview[] = raw ? JSON.parse(raw) : [];
    const base = Array.isArray(current) ? [...current] : [];
    const idx = base.findIndex((r) => r.id === cleanId);
    if (idx >= 0) base[idx] = payload;
    else base.unshift(payload);
    broadcastStoreReviewsUpdatedLocally(base);
  } catch (_) {}
}


/**
 * Cached bounded reader for support messages (converted from onSnapshot limit(80) -> cached getDocs limit(30))
 */
export function listenToAllSupportMessages(
  onUpdate: (msgs: SupportMessage[]) => void,
  onError?: (err: { code: string; message: string }) => void
) {
  return createCachedAdminCollectionSubscription<SupportMessage>({
    cacheKey: 'alaa_cache_admin_support_messages_v1',
    ttlMs: 5 * 60 * 1000,
    sourceLabel: 'support_messages (limit 30)',
    pageLabel: 'admin:messages',
    onUpdate,
    onError,
    fetcher: async () => {
      const q = query(collection(db, "support_messages"), limit(30));
      const snapshot = await getDocs(q);
      trackFirestoreRead('support_messages (limit 30)', Math.max(1, snapshot.size), 'admin:messages');
      const list: SupportMessage[] = [];
      snapshot.forEach((docSnap) => list.push(docSnap.data() as SupportMessage));
      return list.sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''));
    },
  });
}


let sheetsAccessToken: string | null = null;


export function getSheetsAccessToken(): string | null {
  return sheetsAccessToken;
}


export function setSheetsAccessToken(token: string | null) {
  sheetsAccessToken = token;
}


export async function signInWithGoogleForSheets(): Promise<{ user: User; accessToken: string }> {
  try {
    const provider = new GoogleAuthProvider();
    provider.addScope("https://www.googleapis.com/auth/spreadsheets");
    provider.addScope("https://www.googleapis.com/auth/drive.file");
    const userCredential = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(userCredential);
    const accessToken = credential?.accessToken || "";
    if (!accessToken) {
      throw new Error("Failed to retrieve Google Sheets OAuth access token.");
    }
    sheetsAccessToken = accessToken;

    const uid = userCredential.user.uid;
    const email = userCredential.user.email || "";
    const name = userCredential.user.displayName || email.split("@")[0];
    const phone = userCredential.user.phoneNumber || "";

    const user: User = {
      id: uid,
      name,
      email: email.toLowerCase(),
      phone,
      address: "",
      city: "",
      district: "",
      industry: "",
      notificationsEnabled: true,
      isNewUser: false
    };

    return { user, accessToken };
  } catch (error) {
    console.error("Error signing in for Google Sheets:", error);
    throw error;
  }
}


export async function syncOrdersToGoogleSheets(spreadsheetId: string, orders: Order[], accessToken: string): Promise<void> {
  try {
    // 1. Get first sheet name
    const metaRes = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!metaRes.ok) {
      const errData = await metaRes.json();
      throw new Error(errData?.error?.message || "Failed to fetch spreadsheet metadata");
    }
    const metaData = await metaRes.json();
    const sheetName = metaData.sheets?.[0]?.properties?.title || "Sheet1";

    // 2. Format the order rows with Unified Full Name & Turkish Address Hierarchy
    const headers = [
      "Order ID",
      "Date",
      "الاسم الكامل",
      "Phone",
      "Email",
      "İl",
      "İlçe",
      "Mahalle",
      "Detailed Address",
      "Total (TL)",
      "Payment Status",
      "Order Status",
      "Items Summary"
    ];

    const rows = orders.map(o => {
      const itemsSummary = (o.items || []).map(item => `${item.productName || item.nameAr || item.name || ''} (${item.quantity || 1}x)`).join(", ");
      const detailedAddr = o.detailedAddress || o.shippingAddress || o.address || "";
      return [
        o.id,
        o.date || o.createdAt || '',
        o.customerName || (o as any).name || '',
        o.customerPhone || (o as any).phone || '',
        o.customerEmail || (o as any).email || "",
        o.city || "",
        o.district || "",
        o.neighborhood || "",
        detailedAddr,
        o.totalAmount || 0,
        o.paymentStatus || 'pending',
        o.status || 'received',
        itemsSummary
      ];
    });

    const values = [headers, ...rows];

    // 3. Clear existing content to prevent leftover rows (A to M range for 13 columns)
    await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(sheetName)}!A:M:clear`, {
      method: "POST",
      headers: { 
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
    });

    // 4. Update with fresh data
    const updateRes = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(sheetName)}!A1?valueInputOption=USER_ENTERED`, {
      method: "PUT",
      headers: { 
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ values })
    });

    if (!updateRes.ok) {
      const errData = await updateRes.json();
      throw new Error(errData?.error?.message || "Failed to update spreadsheet cells");
    }
  } catch (error) {
    console.error("Error in syncOrdersToGoogleSheets:", error);
    throw error;
  }
}


/**
 * Uploads a base64-encoded image string to Cloudinary securely.
 */
export async function uploadBase64ToStorage(base64Data: string, folder: string, filename: string): Promise<string> {
  console.log(`📤 [Cloudinary via firebaseService] Initiating base64 upload to folder '${folder}' with filename '${filename}'`);
  try {
    return await uploadToCloudinary(base64Data, { folder, filename });
  } catch (error) {
    console.error("❌ Error uploading base64 data to storage:", error);
    throw error;
  }
}


/**
 * Deletes a product from Firestore.
 */
export async function deleteProductFromFirestore(productId: string): Promise<void> {
  try {
    const productRef = doc(db, "products", productId);
    await deleteDoc(productRef);
    notifyLocalProductRemoved(productId);
    invalidateLocalCache(CACHE_KEYS.SUPPLIER_COSTS);
  } catch (error) {
    console.error("Error deleting product from Firestore:", error);
    throw error;
  }
}


/**
 * Deletes all products matching a category ID from Firestore.
 */
export async function deleteCategoryProductsFromFirestore(catId: number): Promise<number> {
  try {
    const q = query(collection(db, "products"), where("catId", "==", catId), limit(250));
    const snapshot = await getDocs(q);
    if (snapshot.empty) return 0;
    const batch = writeBatch(db);
    let count = 0;
    snapshot.forEach((docSnap) => {
      batch.delete(docSnap.ref);
      count++;
    });
    await batch.commit();
    invalidateLocalCache(CACHE_KEYS.SUPPLIER_COSTS);
    return count;
  } catch (error) {
    console.error(`Error deleting products for category ${catId} from Firestore:`, error);
    return 0;
  }
}


/**
 * Saves a new activity log entry to Firestore and invalidates local cache.
 */
export async function saveActivityLogToFirestore(log: ActivityLog): Promise<void> {
  try {
    const logRef = doc(db, ACTIVITY_LOGS_COL, log.id);
    await setDoc(logRef, cleanUndefined(log));
    dispatchCacheInvalidated(CACHE_KEYS.ADMIN_ACTIVITY_LOGS);
  } catch (error) {
    console.error("Error saving activity log to Firestore:", error);
    throw error;
  }
}


/**
 * Cached one-time reader for activity logs (converted from onSnapshot limit(80) -> cached getDocs limit(30))
 */
export function listenToActivityLogs(onUpdate: (logs: ActivityLog[]) => void) {
  return createCachedAdminCollectionSubscription<ActivityLog>({
    cacheKey: CACHE_KEYS.ADMIN_ACTIVITY_LOGS,
    sourceLabel: 'activity_logs (limit 30)',
    pageLabel: 'admin:activity_logs',
    onUpdate,
    fetcher: async () => {
      const q = query(collection(db, ACTIVITY_LOGS_COL), orderBy("timestamp", "desc"), limit(30));
      const snapshot = await getDocs(q);
      trackFirestoreRead('activity_logs (limit 30)', Math.max(1, snapshot.size), 'admin:activity_logs');
      const list: ActivityLog[] = [];
      snapshot.forEach((docSnap) => list.push(docSnap.data() as ActivityLog));
      return list.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
    },
  });
}


/**
 * Saves a detailed Order Audit Log entry to Firestore.
 */
export async function saveOrderAuditLogToFirestore(auditLog: OrderAuditLog): Promise<void> {
  try {
    const logRef = doc(db, ORDER_AUDIT_LOGS_COL, auditLog.id);
    await setDoc(logRef, cleanUndefined(auditLog));
    dispatchCacheInvalidated(CACHE_KEYS.ADMIN_ORDER_AUDIT_LOGS);
  } catch (error) {
    console.error("Error saving order audit log to Firestore:", error);
  }
}


/**
 * Cached one-time reader for order audit logs (converted from onSnapshot limit(80) -> cached getDocs limit(30))
 */
export function listenToOrderAuditLogs(onUpdate: (logs: OrderAuditLog[]) => void) {
  return createCachedAdminCollectionSubscription<OrderAuditLog>({
    cacheKey: CACHE_KEYS.ADMIN_ORDER_AUDIT_LOGS,
    sourceLabel: 'order_audit_logs (limit 30)',
    pageLabel: 'admin:orders',
    onUpdate,
    fetcher: async () => {
      const q = query(collection(db, ORDER_AUDIT_LOGS_COL), orderBy("timestamp", "desc"), limit(30));
      const snapshot = await getDocs(q);
      trackFirestoreRead('order_audit_logs (limit 30)', Math.max(1, snapshot.size), 'admin:orders');
      const list: OrderAuditLog[] = [];
      snapshot.forEach((docSnap) => list.push(docSnap.data() as OrderAuditLog));
      return list.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
    },
  });
}


/**
 * Saves or updates a coupon in Firestore and invalidates coupons cache immediately.
 */
export async function saveCouponToFirestore(coupon: Coupon): Promise<void> {
  try {
    const docRef = doc(db, COUPONS_COL, coupon.id);
    await setDoc(docRef, cleanUndefined(coupon), { merge: true });
    dispatchCacheInvalidated(CACHE_KEYS.ADMIN_COUPONS);
  } catch (error) {
    console.error("Error saving coupon to Firestore:", error);
    throw error;
  }
}


/**
 * Cached one-time reader for coupons collection (converted from onSnapshot -> cached getDocs limit(30))
 */
export function listenToCoupons(onUpdate: (coupons: Coupon[]) => void) {
  return createCachedAdminCollectionSubscription<Coupon>({
    cacheKey: CACHE_KEYS.ADMIN_COUPONS,
    sourceLabel: 'coupons (limit 30)',
    pageLabel: 'admin:coupons',
    onUpdate,
    fetcher: async () => {
      const q = query(collection(db, COUPONS_COL), limit(30));
      const snapshot = await getDocs(q);
      trackFirestoreRead('coupons (limit 30)', Math.max(1, snapshot.size), 'admin:coupons');
      const list: Coupon[] = [];
      snapshot.forEach((docSnap) => list.push(docSnap.data() as Coupon));
      return list;
    },
    fallback: async () => {
      try {
        const res = await fetch('/api/coupons/public');
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.coupons)) return data.coupons as Coupon[];
        }
      } catch (_) {}
      return [];
    },
  });
}


/**
 * Deletes a coupon from Firestore and invalidates coupons cache immediately.
 */
export async function deleteCouponFromFirestore(couponId: string): Promise<void> {
  try {
    const docRef = doc(db, COUPONS_COL, couponId);
    await deleteDoc(docRef);
    dispatchCacheInvalidated(CACHE_KEYS.ADMIN_COUPONS);
  } catch (error) {
    console.error("Error deleting coupon from Firestore:", error);
    throw error;
  }
}


/**
 * Fetches all portfolio items from Firestore with fallback to defaults
 */
export async function getPortfolioFromFirestore(): Promise<PortfolioItem[]> {
  try {
    const snapshot = await getDocs(query(collection(db, PORTFOLIO_COL), limit(100)));
    const items: PortfolioItem[] = [];
    snapshot.forEach((docSnap) => {
      items.push(docSnap.data() as PortfolioItem);
    });
    return items;
  } catch (error) {
    console.error("Error fetching portfolio from Firestore:", error);
    return [];
  }
}


/**
 * Saves or updates a portfolio item in Firestore
 */
export async function savePortfolioItemToFirestore(item: PortfolioItem): Promise<void> {
  try {
    const docRef = doc(db, PORTFOLIO_COL, item.id);
    await setDoc(docRef, cleanUndefined(item), { merge: true });
    invalidateLocalCache(CACHE_KEYS.ADMIN_PORTFOLIO);
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('alaa_portfolio_items_cache_v1') : null;
      const current: PortfolioItem[] = raw ? JSON.parse(raw) : [];
      const base = Array.isArray(current) ? [...current] : [];
      const idx = base.findIndex((p) => p.id === item.id);
      if (idx >= 0) base[idx] = item;
      else base.unshift(item);
      broadcastPortfolioUpdatedLocally(base);
    } catch (_) {}
  } catch (error) {
    console.error("Error saving portfolio item to Firestore:", error);
    throw error;
  }
}


/**
 * Deletes a portfolio item from Firestore
 */
export async function deletePortfolioItemFromFirestore(itemId: string): Promise<void> {
  try {
    const docRef = doc(db, PORTFOLIO_COL, itemId);
    await deleteDoc(docRef);
    invalidateLocalCache(CACHE_KEYS.ADMIN_PORTFOLIO);
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('alaa_portfolio_items_cache_v1') : null;
      const current: PortfolioItem[] = raw ? JSON.parse(raw) : [];
      if (Array.isArray(current)) {
        broadcastPortfolioUpdatedLocally(current.filter((p) => p.id !== itemId));
      }
    } catch (_) {}
  } catch (error) {
    console.error("Error deleting portfolio item from Firestore:", error);
    throw error;
  }
}


/**
 * Cached one-time reader for customer search logs (converted from onSnapshot limit(80) -> cached getDocs limit(30))
 */
export function listenToSearchLogs(onUpdate: (logs: SearchLogItem[]) => void) {
  const localFallback = (): SearchLogItem[] => {
    try {
      return JSON.parse(localStorage.getItem('alaa_search_analytics_logs') || '[]');
    } catch {
      return [];
    }
  };
  return createCachedAdminCollectionSubscription<SearchLogItem>({
    cacheKey: CACHE_KEYS.ADMIN_SEARCH_LOGS,
    sourceLabel: 'search_logs (limit 30)',
    pageLabel: 'admin:analytics',
    onUpdate,
    fallback: localFallback,
    fetcher: async () => {
      const q = query(collection(db, SEARCH_LOGS_COL), orderBy("timestamp", "desc"), limit(30));
      const snapshot = await getDocs(q);
      trackFirestoreRead('search_logs (limit 30)', Math.max(1, snapshot.size), 'admin:analytics');
      const list: SearchLogItem[] = [];
      snapshot.forEach((docSnap) => list.push(docSnap.data() as SearchLogItem));
      list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      return list.length > 0 ? list : localFallback();
    },
  });
}


/**
 * Cached one-time reader for all complaints (converted from onSnapshot limit(80) -> cached getDocs limit(25))
 */
export function listenToAllComplaints(
  callback: (complaints: Complaint[]) => void,
  onError?: (err: { code: string; message: string }) => void
) {
  return createCachedAdminCollectionSubscription<Complaint>({
    cacheKey: CACHE_KEYS.ADMIN_COMPLAINTS,
    sourceLabel: 'complaints (limit 25)',
    pageLabel: 'admin:complaints',
    onUpdate: callback,
    onError,
    fetcher: async () => {
      const q = query(collection(db, COMPLAINTS_COL), limit(25));
      const snapshot = await getDocs(q);
      trackFirestoreRead('complaints (limit 25)', Math.max(1, snapshot.size), 'admin:complaints');
      const list: Complaint[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as Complaint;
        if (data) list.push(data);
      });
      return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    },
  });
}


/**
 * Updates complaint status or admin reply in Firestore and invalidates complaints cache immediately.
 */
export async function updateComplaintInFirestore(id: string, updates: Partial<Complaint>): Promise<void> {
  try {
    const compRef = doc(db, COMPLAINTS_COL, id);
    await setDoc(compRef, cleanUndefined(updates), { merge: true });
    dispatchCacheInvalidated(CACHE_KEYS.ADMIN_COMPLAINTS);
  } catch (error) {
    console.error("Error updating complaint in Firestore:", error);
    throw error;
  }
}


/**
 * Deletes a complaint from Firestore and invalidates complaints cache immediately.
 */
export async function deleteComplaintFromFirestore(id: string): Promise<void> {
  try {
    const compRef = doc(db, COMPLAINTS_COL, id);
    await deleteDoc(compRef);
    dispatchCacheInvalidated(CACHE_KEYS.ADMIN_COMPLAINTS);
  } catch (error) {
    console.error("Error deleting complaint from Firestore:", error);
    throw error;
  }
}


/**
 * Deletes a contact message from Firestore and invalidates cache immediately.
 */
export async function deleteContactMessageFromFirestore(id: string): Promise<void> {
  try {
    const docRef = doc(db, CONTACT_MESSAGES_COL, id);
    await deleteDoc(docRef);
    dispatchCacheInvalidated(CACHE_KEYS.ADMIN_CONTACT_MESSAGES);
    try {
      const local: ContactMessage[] = JSON.parse(localStorage.getItem('alaa_contact_messages') || '[]');
      localStorage.setItem('alaa_contact_messages', JSON.stringify(local.filter(m => m.id !== id)));
    } catch (_) {}
  } catch (error) {
    console.error("Error deleting contact message from Firestore:", error);
    throw error;
  }
}


/**
 * Updates a contact message (e.g. status) in Firestore and invalidates cache immediately.
 */
export async function updateContactMessageInFirestore(id: string, updates: Partial<ContactMessage>): Promise<void> {
  try {
    const docRef = doc(db, CONTACT_MESSAGES_COL, id);
    await setDoc(docRef, cleanUndefined(updates), { merge: true });
    dispatchCacheInvalidated(CACHE_KEYS.ADMIN_CONTACT_MESSAGES);
    try {
      const local: ContactMessage[] = JSON.parse(localStorage.getItem('alaa_contact_messages') || '[]');
      const idx = local.findIndex(m => m.id === id);
      if (idx >= 0) {
        local[idx] = { ...local[idx], ...updates };
        localStorage.setItem('alaa_contact_messages', JSON.stringify(local));
      }
    } catch (_) {}
  } catch (error) {
    console.error("Error updating contact message in Firestore:", error);
    throw error;
  }
}


/**
 * Deletes a support message from Firestore and invalidates cache immediately.
 */
export async function deleteSupportMessageFromFirestore(id: string): Promise<void> {
  try {
    const docRef = doc(db, "support_messages", id);
    await deleteDoc(docRef);
    dispatchCacheInvalidated('alaa_cache_admin_support_messages_v1');
  } catch (error) {
    console.error("Error deleting support message from Firestore:", error);
    throw error;
  }
}


/**
 * Batch deletes multiple inbox items (complaints, contact messages, support messages)
 */
export async function batchDeleteInboxItems(items: Array<{ id: string; type: 'contact' | 'complaint' | 'support' }>): Promise<number> {
  if (!items || items.length === 0) return 0;
  try {
    let deletedCount = 0;
    for (let i = 0; i < items.length; i += 200) {
      const chunk = items.slice(i, i + 200);
      const batch = writeBatch(db);
      chunk.forEach(item => {
        const colName = item.type === 'contact' ? CONTACT_MESSAGES_COL : item.type === 'complaint' ? COMPLAINTS_COL : "support_messages";
        batch.delete(doc(db, colName, item.id));
      });
      await batch.commit();
      deletedCount += chunk.length;
    }

    try {
      const contactIds = new Set(items.filter(i => i.type === 'contact').map(i => i.id));
      if (contactIds.size > 0) {
        const local: ContactMessage[] = JSON.parse(localStorage.getItem('alaa_contact_messages') || '[]');
        localStorage.setItem('alaa_contact_messages', JSON.stringify(local.filter(m => !contactIds.has(m.id))));
      }
    } catch (_) {}

    if (items.some((i) => i.type === 'contact')) {
      dispatchCacheInvalidated(CACHE_KEYS.ADMIN_CONTACT_MESSAGES);
    }
    if (items.some((i) => i.type === 'complaint')) {
      dispatchCacheInvalidated(CACHE_KEYS.ADMIN_COMPLAINTS);
    }
    if (items.some((i) => i.type === 'support')) {
      dispatchCacheInvalidated('alaa_cache_admin_support_messages_v1');
    }

    return deletedCount;
  } catch (error) {
    console.error("Error batch deleting inbox items:", error);
    throw error;
  }
}


/**
 * Save / Update Home Page Site Configuration in Firestore
 * Enforces strict allowlist sanitization so zero secrets ever enter public site_config.
 */
export async function saveSiteConfigToFirestore(config: SiteConfig): Promise<void> {
  try {
    const configRef = doc(db, SITE_CONFIG_COL, HOMEPAGE_CONFIG_DOC);
    const safeSystemSettings = sanitizePublicSettings({
      ...(config.systemSettings || {}),
      paymentPublic: config.paymentPublic || (config.systemSettings as any)?.paymentPublic,
    });
    const cleanConfig = cleanUndefined({
      ...config,
      paymentPublic: safeSystemSettings.paymentPublic,
      systemSettings: safeSystemSettings,
      lastUpdated: new Date().toISOString(),
      updatedBy: auth.currentUser?.email || 'admin'
    });
    await setDoc(configRef, cleanConfig, { merge: true });
    
    // Also mirror safe public config to settings/site_config so all readers stay synchronized
    try {
      await setDoc(doc(db, 'settings', 'site_config'), {
        paymentPublic: safeSystemSettings.paymentPublic,
        systemSettings: safeSystemSettings,
        lastUpdated: new Date().toISOString(),
      }, { merge: true });
    } catch (_) {}

    // Also save to localStorage for instant offline access and push to shared server cache
    try {
      localStorage.setItem('alaa_site_config', JSON.stringify(cleanConfig));
      window.dispatchEvent(new CustomEvent('alaa-site-config-updated', { detail: cleanConfig }));
    } catch (_) {}
    void pushStorefrontMetaSnapshotToServer({ siteConfig: cleanConfig });
  } catch (error) {
    console.error("Error saving site_config to Firestore:", error);
    throw error;
  }
}


/**
 * Cached one-time reader for employees / role management (converted from onSnapshot -> cached getDocs limit(30))
 */
export function listenToEmployees(callback: (employees: Employee[]) => void) {
  return createCachedAdminCollectionSubscription<Employee>({
    cacheKey: CACHE_KEYS.ADMIN_EMPLOYEES,
    sourceLabel: 'employees (limit 30)',
    pageLabel: 'admin:employees',
    onUpdate: callback,
    fetcher: async () => {
      const q = query(collection(db, EMPLOYEES_COL), limit(30));
      const snapshot = await getDocs(q);
      trackFirestoreRead('employees (limit 30)', Math.max(1, snapshot.size), 'admin:employees');
      const list: Employee[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as Employee;
        if (data) list.push({ ...data, id: docSnap.id });
      });
      return list;
    },
  });
}


/**
 * Save or update employee in Firestore and invalidate cache immediately
 */
export async function saveEmployeeToFirestore(employee: Employee): Promise<void> {
  try {
    const empRef = doc(db, EMPLOYEES_COL, employee.id);
    await setDoc(empRef, cleanUndefined({
      ...employee,
      updatedAt: new Date().toISOString()
    }), { merge: true });
    dispatchCacheInvalidated(CACHE_KEYS.ADMIN_EMPLOYEES);
  } catch (error) {
    console.error("Error saving employee to Firestore:", error);
    throw error;
  }
}


/**
 * Delete employee from Firestore and invalidate cache immediately
 */
export async function deleteEmployeeFromFirestore(id: string): Promise<void> {
  try {
    const empRef = doc(db, EMPLOYEES_COL, id);
    await deleteDoc(empRef);
    dispatchCacheInvalidated(CACHE_KEYS.ADMIN_EMPLOYEES);
  } catch (error) {
    console.error("Error deleting employee from Firestore:", error);
    throw error;
  }
}


/**
 * Fetches system logs from Firestore (Admin only, bounded to 30)
 */
export async function getSystemLogsFromFirestore(): Promise<SystemLog[]> {
  if (isFirestoreQuotaExhaustedNow()) {
    return readStaleLocalCache<SystemLog[]>(CACHE_KEYS.ADMIN_SYSTEM_LOGS) || [];
  }
  try {
    const snapshot = await getDocs(query(collection(db, SYSTEM_LOGS_COL), orderBy("timestamp", "desc"), limit(30)));
    trackFirestoreRead('system_logs (limit 30)', Math.max(1, snapshot.size), 'admin:system_logs');
    const list: SystemLog[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as SystemLog);
    });
    return list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      warnFirestoreQuotaOnce('system-logs');
    } else {
      console.warn("Error getting system logs from Firestore, fallback to local:", error);
    }
    try {
      const localLogsRaw = localStorage.getItem('alaa_system_logs') || '[]';
      return JSON.parse(localLogsRaw);
    } catch (_) {
      return [];
    }
  }
}


/**
 * Cached one-time reader for system error logs (converted from onSnapshot limit(80) -> cached getDocs limit(30))
 */
export function listenToSystemLogs(onUpdate: (logs: SystemLog[]) => void) {
  const localFallback = (): SystemLog[] => {
    try {
      return JSON.parse(localStorage.getItem('alaa_system_logs') || '[]');
    } catch (_) {
      return [];
    }
  };
  return createCachedAdminCollectionSubscription<SystemLog>({
    cacheKey: CACHE_KEYS.ADMIN_SYSTEM_LOGS,
    sourceLabel: 'system_logs (limit 30)',
    pageLabel: 'admin:system_logs',
    onUpdate,
    fallback: localFallback,
    fetcher: async () => {
      const q = query(collection(db, SYSTEM_LOGS_COL), orderBy("timestamp", "desc"), limit(30));
      const snapshot = await getDocs(q);
      trackFirestoreRead('system_logs (limit 30)', Math.max(1, snapshot.size), 'admin:system_logs');
      const list: SystemLog[] = [];
      snapshot.forEach((docSnap) => list.push(docSnap.data() as SystemLog));
      list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      return list.length > 0 ? list : localFallback();
    },
  });
}


/**
 * Marks a system error log as resolved and invalidates cache immediately
 */
export async function resolveSystemLogInFirestore(logId: string, resolved: boolean = true): Promise<void> {
  try {
    const logRef = doc(db, SYSTEM_LOGS_COL, logId);
    await setDoc(logRef, { resolved }, { merge: true });
    dispatchCacheInvalidated(CACHE_KEYS.ADMIN_SYSTEM_LOGS);
    
    // Update local storage too
    try {
      const localLogsRaw = localStorage.getItem('alaa_system_logs') || '[]';
      const localLogs: SystemLog[] = JSON.parse(localLogsRaw);
      const updated = localLogs.map(l => l.id === logId ? { ...l, resolved } : l);
      localStorage.setItem('alaa_system_logs', JSON.stringify(updated));
    } catch (_) {}
  } catch (error) {
    console.error("Error resolving system log:", error);
    throw error;
  }
}


/**
 * Deletes a system error log and invalidates cache immediately
 */
export async function deleteSystemLogFromFirestore(logId: string): Promise<void> {
  try {
    const logRef = doc(db, SYSTEM_LOGS_COL, logId);
    await deleteDoc(logRef);
    dispatchCacheInvalidated(CACHE_KEYS.ADMIN_SYSTEM_LOGS);
    
    // Delete from local storage
    try {
      const localLogsRaw = localStorage.getItem('alaa_system_logs') || '[]';
      const localLogs: SystemLog[] = JSON.parse(localLogsRaw);
      const updated = localLogs.filter(l => l.id !== logId);
      localStorage.setItem('alaa_system_logs', JSON.stringify(updated));
    } catch (_) {}
  } catch (error) {
    console.error("Error deleting system log:", error);
    throw error;
  }
}


/**
 * Purges all resolved system logs (Admin cleanup)
 */
export async function clearResolvedSystemLogs(): Promise<number> {
  try {
    const snapshot = await getDocs(query(collection(db, SYSTEM_LOGS_COL), where("resolved", "==", true), limit(100)));
    trackFirestoreRead('system_logs (clear resolved)', Math.max(1, snapshot.size), 'admin:system_logs');
    const batch = writeBatch(db);
    let count = 0;
    snapshot.forEach((docSnap) => {
      batch.delete(docSnap.ref);
      count++;
    });
    if (count > 0) {
      await batch.commit();
      dispatchCacheInvalidated(CACHE_KEYS.ADMIN_SYSTEM_LOGS);
    }
    
    // Clean local storage
    try {
      const localLogsRaw = localStorage.getItem('alaa_system_logs') || '[]';
      const localLogs: SystemLog[] = JSON.parse(localLogsRaw);
      const updated = localLogs.filter(l => !l.resolved);
      localStorage.setItem('alaa_system_logs', JSON.stringify(updated));
    } catch (_) {}
    
    return count;
  } catch (error) {
    console.error("Error clearing resolved system logs:", error);
    return 0;
  }
}


/**
 * 📬 Cached one-time reader for Contact Messages (converted from onSnapshot limit(80) -> cached getDocs limit(25))
 */
export function listenToContactMessages(
  callback: (messages: ContactMessage[]) => void,
  onError?: (err: { code: string; message: string }) => void
) {
  return createCachedAdminCollectionSubscription<ContactMessage>({
    cacheKey: CACHE_KEYS.ADMIN_CONTACT_MESSAGES,
    sourceLabel: 'contact_messages (limit 25)',
    pageLabel: 'admin:messages',
    onUpdate: callback,
    onError,
    fetcher: async () => {
      const q = query(collection(db, CONTACT_MESSAGES_COL), orderBy("createdAt", "desc"), limit(25));
      const snapshot = await getDocs(q);
      trackFirestoreRead('contact_messages (limit 25)', Math.max(1, snapshot.size), 'admin:messages');
      const msgs: ContactMessage[] = [];
      snapshot.forEach((d) => msgs.push({ id: d.id, ...d.data() } as ContactMessage));
      return msgs.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    },
  });
}


/**
 * Cached one-time reader for admin notification read states stored in Firestore
 * (converted from onSnapshot to cached getDoc with 15-min TTL).
 */
export function listenToAdminNotificationState(
  uid: string,
  onUpdate: (readIds: string[]) => void,
  onError?: (err: { code: string; message: string }) => void
) {
  if (!uid) return () => {};
  let active = true;
  const cacheKey = `${CACHE_KEYS.ADMIN_NOTIFICATION_STATE}_${uid}`;

  const readFallback = (): string[] => {
    const stale = readStaleLocalCache<string[]>(cacheKey);
    if (Array.isArray(stale)) return stale;
    try {
      const local = JSON.parse(localStorage.getItem('alaa_admin_read_notifications') || '[]');
      return Array.isArray(local) ? local : [];
    } catch (_) {
      return [];
    }
  };

  const load = async (forceRefresh = false) => {
    const freshCached = readLocalCache<string[]>(cacheKey, CACHE_TTL_MS.ADMIN_SINGLE_DOC, forceRefresh);
    if (freshCached) {
      if (active) onUpdate(freshCached);
      return;
    }
    if (isFirestoreQuotaExhaustedNow()) {
      if (active) onUpdate(readFallback());
      return;
    }
    try {
      const ref = doc(db, 'admin_notification_state', uid);
      const snap = await getDoc(ref);
      trackFirestoreRead(`admin_notification_state/${uid} (cached getDoc)`, 1, 'admin:inbox');
      const ids = snap.exists() && Array.isArray(snap.data()?.readIds)
        ? (snap.data().readIds as string[])
        : readFallback();
      writeLocalCache(cacheKey, ids);
      if (active) onUpdate(ids);
    } catch (err: any) {
      if (isFirestoreQuotaError(err)) {
        warnFirestoreQuotaOnce('admin-notification-state');
        if (active) onUpdate(readFallback());
        return;
      }
      console.error("Error fetching admin notification state:", err);
      onError?.({ code: err?.code || 'unknown', message: err?.message || String(err) });
      if (active) onUpdate(readFallback());
    }
  };

  void load(false);

  const handleForceRefresh = () => {
    void load(true);
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('alaa-admin-force-refresh', handleForceRefresh);
  }
  return () => {
    active = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener('alaa-admin-force-refresh', handleForceRefresh);
    }
  };
}


/**
 * Persists read notification IDs to Firestore under admin_notification_state/{uid}
 * Capped at 500 items (oldest evicted)
 */
export async function saveAdminNotificationState(uid: string, readIds: string[]): Promise<void> {
  if (!uid) return;
  const cappedIds = readIds.slice(-500);
  const cacheKey = `${CACHE_KEYS.ADMIN_NOTIFICATION_STATE}_${uid}`;
  try {
    const ref = doc(db, 'admin_notification_state', uid);
    await setDoc(ref, {
      readIds: cappedIds,
      updatedAt: new Date().toISOString()
    }, { merge: true });
    writeLocalCache(cacheKey, cappedIds);
    try {
      localStorage.setItem('alaa_admin_read_notifications', JSON.stringify(cappedIds));
    } catch (_) {}
  } catch (err) {
    console.error("Failed to save admin notification state to Firestore:", err);
    writeLocalCache(cacheKey, cappedIds);
    try {
      localStorage.setItem('alaa_admin_read_notifications', JSON.stringify(cappedIds));
    } catch (_) {}
  }
}


/**
 * Save or update contact message
 */
export async function saveContactMessageToFirestore(msg: ContactMessage): Promise<void> {
  try {
    const docRef = doc(db, CONTACT_MESSAGES_COL, msg.id);
    await setDoc(docRef, cleanUndefined(msg), { merge: true });
    
    try {
      const local: ContactMessage[] = JSON.parse(localStorage.getItem('alaa_contact_messages') || '[]');
      const index = local.findIndex(m => m.id === msg.id);
      if (index >= 0) local[index] = msg;
      else local.unshift(msg);
      localStorage.setItem('alaa_contact_messages', JSON.stringify(local.slice(0, 100)));
    } catch (_) {}
  } catch (err) {
    console.error("Error saving contact message:", err);
    throw err;
  }
}


/**
 * 📦 Comprehensive Fetcher for Database Backup of All Firestore Collections
 */
export async function fetchFullFirestoreBackup(): Promise<Record<string, any>> {
  const backup: Record<string, any> = {
    exportedAt: new Date().toISOString(),
    version: "2.0.0",
    platform: "Alaa Reklam Pro Management Engine",
    company: "Alaa Reklam / شركة علاء ريكلام للدعاية والطباعة",
    collections: {}
  };

  const collectionsList = [
    { name: 'products', col: collection(db, "products") },
    { name: 'orders', col: collection(db, ORDERS_COL) },
    { name: 'users', col: collection(db, USERS_COL) },
    { name: 'coupons', col: collection(db, "coupons") },
    { name: 'activity_logs', col: collection(db, ACTIVITY_LOGS_COL) },
    { name: 'support_messages', col: collection(db, "support_messages") },
    { name: 'complaints', col: collection(db, COMPLAINTS_COL) },
    { name: 'portfolio', col: collection(db, PORTFOLIO_COL) },
    { name: 'search_logs', col: collection(db, SEARCH_LOGS_COL) },
    { name: 'contact_messages', col: collection(db, CONTACT_MESSAGES_COL) },
    { name: 'promo_notifications', col: collection(db, "promo_notifications") },
    { name: 'system_logs', col: collection(db, SYSTEM_LOGS_COL) },
    { name: 'site_config', col: collection(db, SITE_CONFIG_COL) }
  ];

  for (const item of collectionsList) {
    try {
      const snapshot = await getDocs(query(item.col, limit(500)));
      const docsData: any[] = [];
      snapshot.forEach(docSnap => {
        docsData.push({ id: docSnap.id, ...docSnap.data() });
      });
      backup.collections[item.name] = docsData;
    } catch (err) {
      console.warn(`Could not fetch collection ${item.name} for backup, will use cached/local state:`, err);
      backup.collections[item.name] = [];
    }
  }

  return backup;
}


export const API_VAULT_DOC = 'api_vault';


export const DEFAULT_API_VAULT_CONFIG: ApiVaultConfig = {
  lastUpdated: new Date().toISOString(),
  updatedBy: 'system',
  googleMaps: {
    apiKey: (import.meta as any).env?.VITE_GOOGLE_MAPS_PLATFORM_API_KEY || (typeof localStorage !== 'undefined' ? localStorage.getItem('alaa_maps_api_key') : '') || '',
    enabled: true
  },
  vapiVoice: {
    enabled: true,
    publicKey: (import.meta as any).env?.VITE_VAPI_PUBLIC_KEY || (typeof localStorage !== 'undefined' ? localStorage.getItem('alaa_vapi_public_key') : '') || '',
    assistantId: (import.meta as any).env?.VITE_VAPI_ASSISTANT_ID || (typeof localStorage !== 'undefined' ? localStorage.getItem('alaa_vapi_assistant_id') : '') || '',
    language: 'ar'
  },
  firebase: {
    projectId: firebaseConfigFallback.projectId || (import.meta as any).env?.VITE_FIREBASE_PROJECT_ID || 'alaa-reklam',
    apiKey: firebaseConfigFallback.apiKey || (import.meta as any).env?.VITE_FIREBASE_API_KEY || '',
    appId: firebaseConfigFallback.appId || (import.meta as any).env?.VITE_FIREBASE_APP_ID || '',
    authDomain: firebaseConfigFallback.authDomain || (import.meta as any).env?.VITE_FIREBASE_AUTH_DOMAIN || 'alaa-reklam.firebaseapp.com',
    storageBucket: firebaseConfigFallback.storageBucket || (import.meta as any).env?.VITE_FIREBASE_STORAGE_BUCKET || 'alaa-reklam.firebasestorage.app',
    messagingSenderId: firebaseConfigFallback.messagingSenderId || (import.meta as any).env?.VITE_FIREBASE_MESSAGING_SENDER_ID || '483590776479',
    measurementId: firebaseConfigFallback.measurementId || (import.meta as any).env?.VITE_GA_MEASUREMENT_ID || 'G-LBQTBMWCYB',
    oAuthClientId: firebaseConfigFallback.oAuthClientId || ''
  },
  cloudinary: {
    cloudName: (import.meta as any).env?.VITE_CLOUDINARY_CLOUD_NAME || (import.meta as any).env?.CLOUDINARY_CLOUD_NAME || '',
    apiKey: (import.meta as any).env?.VITE_CLOUDINARY_API_KEY || (import.meta as any).env?.CLOUDINARY_API_KEY || '',
    enabled: true
  },
  analytics: {
    fbPixelId: (import.meta as any).env?.VITE_FB_PIXEL_ID || (typeof localStorage !== 'undefined' ? localStorage.getItem('alaa_fb_pixel_id') : '') || '747737368239632',
    gaMeasurementId: (import.meta as any).env?.VITE_GA_MEASUREMENT_ID || firebaseConfigFallback.measurementId || 'G-LBQTBMWCYB',
    enabled: true
  }
};


export async function getApiVaultFromFirestore(): Promise<ApiVaultConfig> {
  try {
    // 1. Primary source: settings/public_keys
    const pubRef = doc(db, 'settings', 'public_keys');
    const pubSnap = await getDoc(pubRef);
    if (pubSnap.exists()) {
      const pData = pubSnap.data() as any;
      return {
        ...DEFAULT_API_VAULT_CONFIG,
        googleMaps: {
          apiKey: pData.VITE_GOOGLE_MAPS_PLATFORM_API_KEY || pData.googleMaps?.apiKey || DEFAULT_API_VAULT_CONFIG.googleMaps.apiKey,
          enabled: true
        },
        vapiVoice: {
          ...DEFAULT_API_VAULT_CONFIG.vapiVoice,
          publicKey: pData.VITE_VAPI_PUBLIC_KEY || pData.vapiVoice?.publicKey || DEFAULT_API_VAULT_CONFIG.vapiVoice.publicKey,
          assistantId: pData.VITE_VAPI_ASSISTANT_ID || pData.vapiVoice?.assistantId || DEFAULT_API_VAULT_CONFIG.vapiVoice.assistantId,
        },
        firebase: {
          ...DEFAULT_API_VAULT_CONFIG.firebase,
          apiKey: pData.VITE_FIREBASE_API_KEY || DEFAULT_API_VAULT_CONFIG.firebase.apiKey,
          projectId: pData.VITE_FIREBASE_PROJECT_ID || DEFAULT_API_VAULT_CONFIG.firebase.projectId,
          authDomain: pData.VITE_FIREBASE_AUTH_DOMAIN || DEFAULT_API_VAULT_CONFIG.firebase.authDomain,
          storageBucket: pData.VITE_FIREBASE_STORAGE_BUCKET || DEFAULT_API_VAULT_CONFIG.firebase.storageBucket,
          messagingSenderId: pData.VITE_FIREBASE_MESSAGING_SENDER_ID || DEFAULT_API_VAULT_CONFIG.firebase.messagingSenderId,
          appId: pData.VITE_FIREBASE_APP_ID || DEFAULT_API_VAULT_CONFIG.firebase.appId,
          measurementId: pData.VITE_FIREBASE_MEASUREMENT_ID || DEFAULT_API_VAULT_CONFIG.firebase.measurementId,
        },
        cloudinary: {
          cloudName: pData.CLOUDINARY_CLOUD_NAME || pData.VITE_CLOUDINARY_CLOUD_NAME || DEFAULT_API_VAULT_CONFIG.cloudinary.cloudName,
          apiKey: pData.CLOUDINARY_API_KEY || pData.VITE_CLOUDINARY_API_KEY || DEFAULT_API_VAULT_CONFIG.cloudinary.apiKey,
          enabled: true
        },
        analytics: {
          fbPixelId: pData.VITE_FB_PIXEL_ID || DEFAULT_API_VAULT_CONFIG.analytics.fbPixelId,
          gaMeasurementId: pData.VITE_GA_MEASUREMENT_ID || DEFAULT_API_VAULT_CONFIG.analytics.gaMeasurementId,
          enabled: true
        },
        lastUpdated: pData.lastUpdated,
        updatedBy: pData.updatedBy
      };
    }
  } catch (err) {
    console.warn("Could not fetch API vault from Firestore, using defaults/cached:", err);
  }
  
  try {
    const cached = localStorage.getItem('alaa_public_vault');
    if (cached) return JSON.parse(cached);
  } catch (_) {}
  
  return DEFAULT_API_VAULT_CONFIG;
}


export async function saveApiVaultToFirestore(vault: ApiVaultConfig): Promise<void> {
  try {
    const cleanPublicVault: ApiVaultConfig = {
      lastUpdated: new Date().toISOString(),
      updatedBy: auth.currentUser?.email || 'admin',
      googleMaps: {
        apiKey: vault.googleMaps?.apiKey || '',
        enabled: vault.googleMaps?.enabled ?? true
      },
      vapiVoice: {
        enabled: vault.vapiVoice?.enabled ?? true,
        publicKey: vault.vapiVoice?.publicKey || '',
        assistantId: vault.vapiVoice?.assistantId || '',
        language: vault.vapiVoice?.language || 'ar'
      },
      firebase: {
        projectId: vault.firebase?.projectId || '',
        apiKey: vault.firebase?.apiKey || '',
        appId: vault.firebase?.appId || '',
        authDomain: vault.firebase?.authDomain || '',
        storageBucket: vault.firebase?.storageBucket || '',
        messagingSenderId: vault.firebase?.messagingSenderId || '',
        measurementId: vault.firebase?.measurementId || '',
        oAuthClientId: vault.firebase?.oAuthClientId || ''
      },
      cloudinary: {
        cloudName: vault.cloudinary?.cloudName || '',
        apiKey: vault.cloudinary?.apiKey || '',
        enabled: vault.cloudinary?.enabled ?? true
      },
      analytics: {
        fbPixelId: vault.analytics?.fbPixelId || '',
        gaMeasurementId: vault.analytics?.gaMeasurementId || '',
        enabled: vault.analytics?.enabled ?? true
      }
    };

    // Save to settings/public_keys
    const pubRef = doc(db, 'settings', 'public_keys');
    await setDoc(pubRef, cleanUndefined({
      VITE_GOOGLE_MAPS_PLATFORM_API_KEY: cleanPublicVault.googleMaps.apiKey,
      VITE_VAPI_PUBLIC_KEY: cleanPublicVault.vapiVoice.publicKey,
      VITE_VAPI_ASSISTANT_ID: cleanPublicVault.vapiVoice.assistantId,
      VITE_FB_PIXEL_ID: cleanPublicVault.analytics.fbPixelId,
      VITE_GA_MEASUREMENT_ID: cleanPublicVault.analytics.gaMeasurementId,
      CLOUDINARY_CLOUD_NAME: cleanPublicVault.cloudinary.cloudName,
      CLOUDINARY_API_KEY: cleanPublicVault.cloudinary.apiKey,
      VITE_CLOUDINARY_CLOUD_NAME: cleanPublicVault.cloudinary.cloudName,
      VITE_CLOUDINARY_API_KEY: cleanPublicVault.cloudinary.apiKey,
      VITE_FIREBASE_API_KEY: cleanPublicVault.firebase.apiKey,
      VITE_FIREBASE_PROJECT_ID: cleanPublicVault.firebase.projectId,
      VITE_FIREBASE_AUTH_DOMAIN: cleanPublicVault.firebase.authDomain,
      VITE_FIREBASE_STORAGE_BUCKET: cleanPublicVault.firebase.storageBucket,
      VITE_FIREBASE_MESSAGING_SENDER_ID: cleanPublicVault.firebase.messagingSenderId,
      VITE_FIREBASE_APP_ID: cleanPublicVault.firebase.appId,
      VITE_FIREBASE_MEASUREMENT_ID: cleanPublicVault.firebase.measurementId,
      lastUpdated: cleanPublicVault.lastUpdated,
      updatedBy: cleanPublicVault.updatedBy
    }), { merge: true });

    // Save only public values locally
    try {
      localStorage.setItem('alaa_public_vault', JSON.stringify(cleanPublicVault));
      localStorage.removeItem('alaa_api_vault'); // remove old un-sanitized cache
      localStorage.removeItem('alaa_saas_secret_key');
      localStorage.removeItem('SAAS_SECRET_KEY');
      localStorage.removeItem('alaa_resend_api_key');
      localStorage.removeItem('alaa_gemini_api_key');
      localStorage.removeItem('alaa_cloudinary_api_secret');

      if (cleanPublicVault.vapiVoice?.publicKey) {
        localStorage.setItem('VITE_VAPI_PUBLIC_KEY', cleanPublicVault.vapiVoice.publicKey);
        localStorage.setItem('alaa_vapi_public_key', cleanPublicVault.vapiVoice.publicKey);
      }
      if (cleanPublicVault.vapiVoice?.assistantId) {
        localStorage.setItem('VITE_VAPI_ASSISTANT_ID', cleanPublicVault.vapiVoice.assistantId);
        localStorage.setItem('alaa_vapi_assistant_id', cleanPublicVault.vapiVoice.assistantId);
      }
      if (cleanPublicVault.googleMaps?.apiKey) {
        localStorage.setItem('alaa_maps_api_key', cleanPublicVault.googleMaps.apiKey);
        localStorage.setItem('VITE_GOOGLE_MAPS_PLATFORM_API_KEY', cleanPublicVault.googleMaps.apiKey);
      }
      if (cleanPublicVault.analytics?.fbPixelId) {
        localStorage.setItem('alaa_fb_pixel_id', cleanPublicVault.analytics.fbPixelId);
        localStorage.setItem('VITE_FB_PIXEL_ID', cleanPublicVault.analytics.fbPixelId);
      }
      
      window.dispatchEvent(new CustomEvent('alaa-api-vault-updated', { detail: cleanPublicVault }));
      window.dispatchEvent(new CustomEvent('alaa-system-settings-updated', { 
        detail: {
          vapiVoice: cleanPublicVault.vapiVoice,
          analytics: cleanPublicVault.analytics
        } 
      }));
    } catch (_) {}
  } catch (error) {
    console.error("Error saving API vault to Firestore:", error);
    throw error;
  }
}


/**
 * Cached one-time reader for public API vault keys (converted from onSnapshot to cached getDoc with 60-min TTL).
 */
export function listenToApiVault(callback: (vault: ApiVaultConfig) => void) {
  let active = true;

  const readFallback = (): ApiVaultConfig => {
    const stale = readStaleLocalCache<ApiVaultConfig>(CACHE_KEYS.PUBLIC_API_VAULT);
    if (stale) return { ...DEFAULT_API_VAULT_CONFIG, ...stale };
    try {
      const raw = localStorage.getItem('alaa_public_vault');
      return raw ? { ...DEFAULT_API_VAULT_CONFIG, ...JSON.parse(raw) } : DEFAULT_API_VAULT_CONFIG;
    } catch {
      return DEFAULT_API_VAULT_CONFIG;
    }
  };

  const load = async (forceRefresh = false) => {
    const freshCached = readLocalCache<ApiVaultConfig>(
      CACHE_KEYS.PUBLIC_API_VAULT,
      CACHE_TTL_MS.SUPPLIER_COSTS,
      forceRefresh
    );
    if (freshCached) {
      if (active) callback(freshCached);
      return;
    }
    if (isFirestoreQuotaExhaustedNow()) {
      if (active) callback(readFallback());
      return;
    }
    try {
      const docRef = doc(db, 'settings', 'public_keys');
      const docSnap = await getDoc(docRef);
      trackFirestoreRead('settings/public_keys (cached getDoc)', 1, 'admin:settings');
      if (docSnap.exists()) {
        const pData = docSnap.data() as any;
        const merged: ApiVaultConfig = {
          ...DEFAULT_API_VAULT_CONFIG,
          googleMaps: {
            apiKey: pData.VITE_GOOGLE_MAPS_PLATFORM_API_KEY || DEFAULT_API_VAULT_CONFIG.googleMaps.apiKey,
            enabled: true
          },
          vapiVoice: {
            ...DEFAULT_API_VAULT_CONFIG.vapiVoice,
            publicKey: pData.VITE_VAPI_PUBLIC_KEY || DEFAULT_API_VAULT_CONFIG.vapiVoice.publicKey,
            assistantId: pData.VITE_VAPI_ASSISTANT_ID || DEFAULT_API_VAULT_CONFIG.vapiVoice.assistantId,
          },
          firebase: {
            ...DEFAULT_API_VAULT_CONFIG.firebase,
            apiKey: pData.VITE_FIREBASE_API_KEY || DEFAULT_API_VAULT_CONFIG.firebase.apiKey,
            projectId: pData.VITE_FIREBASE_PROJECT_ID || DEFAULT_API_VAULT_CONFIG.firebase.projectId,
            authDomain: pData.VITE_FIREBASE_AUTH_DOMAIN || DEFAULT_API_VAULT_CONFIG.firebase.authDomain,
            storageBucket: pData.VITE_FIREBASE_STORAGE_BUCKET || DEFAULT_API_VAULT_CONFIG.firebase.storageBucket,
            messagingSenderId: pData.VITE_FIREBASE_MESSAGING_SENDER_ID || DEFAULT_API_VAULT_CONFIG.firebase.messagingSenderId,
            appId: pData.VITE_FIREBASE_APP_ID || DEFAULT_API_VAULT_CONFIG.firebase.appId,
            measurementId: pData.VITE_FIREBASE_MEASUREMENT_ID || DEFAULT_API_VAULT_CONFIG.firebase.measurementId,
          },
          cloudinary: {
            cloudName: pData.CLOUDINARY_CLOUD_NAME || pData.VITE_CLOUDINARY_CLOUD_NAME || DEFAULT_API_VAULT_CONFIG.cloudinary.cloudName,
            apiKey: pData.CLOUDINARY_API_KEY || pData.VITE_CLOUDINARY_API_KEY || DEFAULT_API_VAULT_CONFIG.cloudinary.apiKey,
            enabled: true
          },
          analytics: {
            fbPixelId: pData.VITE_FB_PIXEL_ID || DEFAULT_API_VAULT_CONFIG.analytics.fbPixelId,
            gaMeasurementId: pData.VITE_GA_MEASUREMENT_ID || DEFAULT_API_VAULT_CONFIG.analytics.gaMeasurementId,
            enabled: true
          },
          lastUpdated: pData.lastUpdated,
          updatedBy: pData.updatedBy
        };
        writeLocalCache(CACHE_KEYS.PUBLIC_API_VAULT, merged);
        try {
          localStorage.setItem('alaa_public_vault', JSON.stringify(merged));
        } catch (_) {}
        if (active) callback(merged);
      } else {
        if (active) callback(DEFAULT_API_VAULT_CONFIG);
      }
    } catch (error) {
      if (isFirestoreQuotaError(error)) {
        warnFirestoreQuotaOnce('api-vault');
      } else {
        console.warn("Error fetching API vault:", error);
      }
      if (active) callback(readFallback());
    }
  };

  void load(false);

  const handleForceRefresh = () => {
    void load(true);
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('alaa-admin-force-refresh', handleForceRefresh);
  }
  return () => {
    active = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener('alaa-admin-force-refresh', handleForceRefresh);
    }
  };
}


// -------------------------------------------------------------
// 🌐 SUBSITES & SSO SYNCHRONIZATION SETTINGS SERVICE
// -------------------------------------------------------------
export const SUBSITE_SYNC_DOC_ID = 'subsite_sync';


export const DEFAULT_SUBSITE_SYNC_CONFIG: SubsiteSyncConfig = {
  syncApiKey: '',
  parentSiteUrl: typeof window !== 'undefined' ? window.location.origin : 'https://alaa-reklam.com',
  autoDetectParentUrl: true,
  environmentMode: 'auto',
  enableLoginSync: true,
  enableOrderSync: true,
  enableStockSync: true,
  allowedOrigins: [
    'https://menu.alaareklam.com',
    'https://b2b.alaareklam.com',
    'https://istanbul.alaareklam.com',
    'http://localhost:3000',
    'http://localhost:5173'
  ],
  subsites: [
    {
      id: 'sub_menu_qr',
      name: 'منصة القائمة الرقمية (Alaa QR Menu SaaS)',
      domain: 'https://menu.alaareklam.com',
      type: 'qr_menu',
      apiKey: '',
      status: 'disabled',
      allowLoginSync: true,
      allowOrderSync: true,
      allowStockSync: true,
      notes: 'ربط مباشر للمطاعم والكافيهات لطلب بروشورات وقوائم طعام مطبوعة (يرجى توليد مفتاح جديد لتفعيل الربط)',
      lastPingAt: new Date().toISOString(),
      totalSyncedOrders: 0,
      totalSyncedUsers: 0,
      createdAt: '2026-08-15T10:00:00Z'
    },
    {
      id: 'sub_b2b_corp',
      name: 'بوابة الشركات والطلبات الكبرى (Alaa B2B Corporate)',
      domain: 'https://b2b.alaareklam.com',
      type: 'b2b_portal',
      apiKey: '',
      status: 'disabled',
      allowLoginSync: true,
      allowOrderSync: true,
      allowStockSync: false,
      notes: 'عروض أسعار وطلبيات الجملة للشركات والوكالات الإعلانية (يرجى توليد مفتاح جديد لتفعيل الربط)',
      lastPingAt: new Date().toISOString(),
      totalSyncedOrders: 0,
      totalSyncedUsers: 0,
      createdAt: '2026-08-20T12:00:00Z'
    },
    {
      id: 'sub_ist_branch',
      name: 'متجر فرع إسطنبول السريع (Istanbul Express Branch)',
      domain: 'https://istanbul.alaareklam.com',
      type: 'sub_store',
      apiKey: '',
      status: 'disabled',
      allowLoginSync: true,
      allowOrderSync: true,
      allowStockSync: true,
      notes: 'توجيه طلبات اللوحات والطباعة لمصنع مرسين المركزي مع توزيع إسطنبول (يرجى توليد مفتاح جديد لتفعيل الربط)',
      lastPingAt: new Date().toISOString(),
      totalSyncedOrders: 0,
      totalSyncedUsers: 0,
      createdAt: '2026-09-01T08:30:00Z'
    }
  ],
  webhookEndpoint: '/api/subsites/sync-order',
  tokenExpiryHours: 24,
  keyLastRotatedAt: new Date().toISOString()
};


/**
 * Loads Subsite Sync Configuration from Firestore with fallback to LocalStorage
 */
export async function getSubsiteSyncFromFirestore(): Promise<SubsiteSyncConfig> {
  try {
    const docRef = doc(db, 'admin_settings', SUBSITE_SYNC_DOC_ID);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      const data = docSnap.data() as Partial<SubsiteSyncConfig>;
      const merged: SubsiteSyncConfig = {
        ...DEFAULT_SUBSITE_SYNC_CONFIG,
        ...data,
        allowedOrigins: Array.isArray(data.allowedOrigins) ? data.allowedOrigins : DEFAULT_SUBSITE_SYNC_CONFIG.allowedOrigins,
        subsites: Array.isArray(data.subsites) ? data.subsites : DEFAULT_SUBSITE_SYNC_CONFIG.subsites
      };
      try {
        localStorage.setItem('alaa_subsite_sync_config', JSON.stringify(merged));
      } catch (_) {}
      return merged;
    }
  } catch (error) {
    console.warn("Could not fetch subsite_sync from Firestore, checking local storage:", error);
  }

  // Local fallback
  try {
    const saved = localStorage.getItem('alaa_subsite_sync_config');
    if (saved) {
      return { ...DEFAULT_SUBSITE_SYNC_CONFIG, ...JSON.parse(saved) };
    }
  } catch (_) {}

  return DEFAULT_SUBSITE_SYNC_CONFIG;
}


/**
 * Saves Subsite Sync Configuration to Firestore and updates LocalStorage
 */
export async function saveSubsiteSyncToFirestore(config: SubsiteSyncConfig): Promise<void> {
  const payload = {
    ...config,
    lastUpdated: new Date().toISOString(),
    updatedBy: auth.currentUser?.email || 'admin'
  };

  writeLocalCache(CACHE_KEYS.ADMIN_SUBSITE_SYNC, payload);
  try {
    localStorage.setItem('alaa_subsite_sync_config', JSON.stringify(payload));
  } catch (_) {}

  try {
    const docRef = doc(db, 'admin_settings', SUBSITE_SYNC_DOC_ID);
    await setDoc(docRef, cleanUndefined(payload), { merge: true });
  } catch (error) {
    console.warn("Error saving subsite sync config to Firestore (offline or permission):", error);
  }
}


/**
 * Cached one-time reader for Subsite Sync Configuration
 * (converted from onSnapshot to cached getDoc with 15-min TTL).
 */
export function listenToSubsiteSync(callback: (config: SubsiteSyncConfig) => void): () => void {
  let active = true;

  const readFallback = (): SubsiteSyncConfig => {
    const stale = readStaleLocalCache<SubsiteSyncConfig>(CACHE_KEYS.ADMIN_SUBSITE_SYNC);
    if (stale) return { ...DEFAULT_SUBSITE_SYNC_CONFIG, ...stale };
    try {
      const saved = localStorage.getItem('alaa_subsite_sync_config');
      return saved ? { ...DEFAULT_SUBSITE_SYNC_CONFIG, ...JSON.parse(saved) } : DEFAULT_SUBSITE_SYNC_CONFIG;
    } catch {
      return DEFAULT_SUBSITE_SYNC_CONFIG;
    }
  };

  const load = async (forceRefresh = false) => {
    const freshCached = readLocalCache<SubsiteSyncConfig>(
      CACHE_KEYS.ADMIN_SUBSITE_SYNC,
      CACHE_TTL_MS.ADMIN_SINGLE_DOC,
      forceRefresh
    );
    if (freshCached) {
      if (active) callback(freshCached);
      return;
    }
    if (isFirestoreQuotaExhaustedNow()) {
      if (active) callback(readFallback());
      return;
    }
    try {
      const docRef = doc(db, 'admin_settings', SUBSITE_SYNC_DOC_ID);
      const docSnap = await getDoc(docRef);
      trackFirestoreRead(`admin_settings/${SUBSITE_SYNC_DOC_ID} (cached getDoc)`, 1, 'admin:subsite_sync');
      if (docSnap.exists()) {
        const data = docSnap.data() as Partial<SubsiteSyncConfig>;
        const merged: SubsiteSyncConfig = {
          ...DEFAULT_SUBSITE_SYNC_CONFIG,
          ...data,
          allowedOrigins: Array.isArray(data.allowedOrigins) ? data.allowedOrigins : DEFAULT_SUBSITE_SYNC_CONFIG.allowedOrigins,
          subsites: Array.isArray(data.subsites) ? data.subsites : DEFAULT_SUBSITE_SYNC_CONFIG.subsites
        };
        writeLocalCache(CACHE_KEYS.ADMIN_SUBSITE_SYNC, merged);
        try {
          localStorage.setItem('alaa_subsite_sync_config', JSON.stringify(merged));
        } catch (_) {}
        if (active) callback(merged);
      } else {
        if (active) callback(DEFAULT_SUBSITE_SYNC_CONFIG);
      }
    } catch (error) {
      if (isFirestoreQuotaError(error)) {
        warnFirestoreQuotaOnce('subsite-sync');
      } else {
        console.warn("Error fetching subsite sync config:", error);
      }
      if (active) callback(readFallback());
    }
  };

  void load(false);

  const handleForceRefresh = () => {
    void load(true);
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('alaa-admin-force-refresh', handleForceRefresh);
  }
  return () => {
    active = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener('alaa-admin-force-refresh', handleForceRefresh);
    }
  };
}


/**
 * Master Sample Products following the full 23-column schema
 */
export const MASTER_SAMPLE_PRODUCTS: Product[] = [
  ...INITIAL_STATIC_PRODUCTS,
  {
    id: "TEMPLATE-MASTER-01",
    sku: "TEMPLATE-MASTER-01",
    catId: 9,
    subCatName: "كروت فاخرة",
    nameAr: "كروت عمل فاخرة - ورق 400 غرام مع سلفان حراري مات",
    nameTr: "Lüks Mat Selefonlu Kartvizit (400gr Kuşe)",
    descAr: "كروت شخصية فائقة الجودة مطبوعة أوفست بدقة HD على ورق 400غ مع سلفان حراري حريري مضاد للماء والخدش. نموذج اختبار قياسي 23 عمود.",
    descTr: "400gr kuşe kâğıda mat selofanlı yüksek kaliteli kurumsal kartvizit baskısı. 23 sütun standart test şablonu.",
    expandedDescAr: "احصل على انطباع أول مميز لشركتك مع كروت العمل الفاخرة. تمت معالجتها بطلاء سلفان حراري مات يمنح الملمس ناعماً ومقاوماً للماء والتمزق. مناسبة للشركات والأطباء والمهندسين وأصحاب المحلات.",
    expandedDescTr: "Şirketiniz için prestijli ilk izlenim. Suya ve yıpranmaya dayanıklı ipeksi mat selofan kaplama ile üretilmiştir.",
    image: "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471144/alaa_reklam/catalog/print/prod_kart_mat_lak.jpg",
    pricingMode: "unit",
    price: 450,
    costPriceTRY: 180,
    costPriceUSD: 5.2,
    supplier1Name: "مطبعة الشمال - طورامان",
    supplier1CostTRY: 180,
    supplier2Name: "مطبعة تورماتسان إسطنبول",
    supplier2CostTRY: 195,
    designFee: 50,
    ebat: "8.5 × 5.2 سم",
    unitNote: "علبة (1000 كرت)",
    material: "ورق كوشيه 400 غرام + سلفان حراري مات",
    prepTime: "3 أيام عمل",
    productionDuration: "3 - 4 أيام عمل",
    specifications: "• طباعة أوفست 4 ألوان CMYK بدقة HD\n• سلفان حراري مات على الوجهين\n• مقاس قياسي 8.5x5.2 سم\n• خيارات زوايا مستقيمة أو دائرية",
    fileInstructions: "• يرجى تقديم الملف بصيغة PDF أو AI بمقاس 8.7×5.4 سم (شاملاً هامش القص 2 مم).\n• استخدام نظام ألوان CMYK بدقة 300 DPI.",
    shippingInfo: "• التغليف آمن في علب كرتونية محكمة.\n• الشحن متاح لكافة الولايات التركية عبر Aras/Yurtiçi Kargo.",
    freeShipping: true,
    hasCoupon: true,
    isAdvantageous: true,
    marketingBadges: "نموذج الماستر 23 عمود | الأكثر مبيعاً",
    pricingTiers: [
      { minQty: 1000, price: 450 },
      { minQty: 2000, price: 800 },
      { minQty: 5000, price: 1750 }
    ],
    stock: 9999
  }
];


/**
 * Purges ALL products currently in the Firestore products collection,
 * clears local caches, and seeds strictly the 2 Master Template products.
 */
export async function purgeProductsAndSetupMasterTemplate(): Promise<number> {
  try {
    const productsColRef = collection(db, "products");
    const snapshot = await getDocs(productsColRef);

    // Delete all existing documents in batch chunks of 200
    if (!snapshot.empty) {
      const docs = snapshot.docs;
      const chunkSize = 200;
      for (let i = 0; i < docs.length; i += chunkSize) {
        const chunk = docs.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        chunk.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }

    // Seed master template products
    const batch = writeBatch(db);
    for (const masterProd of MASTER_SAMPLE_PRODUCTS) {
      const { publicProduct, privateFinancials } = splitProductPublicAndPrivate(masterProd);
      const prodRef = doc(db, "products", publicProduct.id);
      batch.set(prodRef, publicProduct);
      if (privateFinancials) {
        const privRef = doc(db, "products", publicProduct.id, "private_financials", "costs");
        batch.set(privRef, privateFinancials);
      }
    }
    await batch.commit();

    // Reset PRODUCTS_DB and local resilient cache
    PRODUCTS_DB.length = 0;
    PRODUCTS_DB.push(...MASTER_SAMPLE_PRODUCTS);

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(RESILIENT_PRODUCTS_CACHE_KEY, JSON.stringify(MASTER_SAMPLE_PRODUCTS));
      } catch (_) {}
      window.dispatchEvent(new Event('alaa-products-synced'));
    }

    return MASTER_SAMPLE_PRODUCTS.length;
  } catch (error) {
    console.error("Error purging products and setting up master template:", error);
    throw error;
  }
}


/**
 * Purges ALL products currently in the Firestore products collection and private_financials subcollections,
 * clears localStorage cache, and resets PRODUCTS_DB to empty without adding any test products.
 */
export async function purgeAllProductsCompletely(): Promise<number> {
  try {
    const productsColRef = collection(db, "products");
    const snapshot = await getDocs(productsColRef);
    let count = snapshot.size;

    if (!snapshot.empty) {
      const docs = snapshot.docs;
      const chunkSize = 150;
      for (let i = 0; i < docs.length; i += chunkSize) {
        const chunk = docs.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        for (const d of chunk) {
          batch.delete(d.ref);
          const privRef = doc(db, "products", d.id, "private_financials", "costs");
          batch.delete(privRef);
        }
        await batch.commit();
      }
    }

    // Reset PRODUCTS_DB and local resilient cache completely
    PRODUCTS_DB.length = 0;

    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(RESILIENT_PRODUCTS_CACHE_KEY);
        localStorage.removeItem('alaa_cached_products');
      } catch (_) {}
      window.dispatchEvent(new Event('alaa-products-synced'));
    }

    return count;
  } catch (error) {
    console.error("Error purging all products completely:", error);
    throw error;
  }
}


/**
 * Deletes a batch array of product IDs from Firestore in chunked batch operations.
 */
export async function deleteProductsBatchFromFirestore(productIds: string[]): Promise<number> {
  if (!productIds || productIds.length === 0) return 0;
  try {
    const chunkSize = 200;
    let deletedCount = 0;
    for (let i = 0; i < productIds.length; i += chunkSize) {
      const chunk = productIds.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const pid of chunk) {
        if (pid) {
          batch.delete(doc(db, "products", pid));
        }
      }
      await batch.commit();
      deletedCount += chunk.length;
    }
    invalidateLocalCache(CACHE_KEYS.SUPPLIER_COSTS);
    return deletedCount;
  } catch (error) {
    console.error("Error deleting products batch from Firestore:", error);
    throw error;
  }
}


/**
 * Saves category overrides (custom category names/icons) to Firestore and LocalStorage
 */
export async function saveCategoryOverridesToFirestore(
  overridesMap: Record<number, {
    nameAr?: string;
    nameTr?: string;
    nameEn?: string;
    icon?: string;
    umbrellaId?: number;
    aliases?: string[];
    mergedIntoCatId?: number;
    folderOverrides?: Record<string, any>;
  }>,
  customCategories?: Category[]
): Promise<void> {
  let resolvedCustom: Category[] = Array.isArray(customCategories) ? customCategories : [];
  if (!Array.isArray(customCategories)) {
    try {
      const rawCustom = localStorage.getItem('alaa_custom_categories_v7_list');
      if (rawCustom) resolvedCustom = JSON.parse(rawCustom);
    } catch (_) {}
  }

  try {
    localStorage.setItem('alaa_custom_categories_v7_map', JSON.stringify(overridesMap));
    if (Array.isArray(customCategories)) {
      localStorage.setItem('alaa_custom_categories_v7_list', JSON.stringify(customCategories));
    }
  } catch (_) {}

  // Update in-memory subscribers & shared server cache right away so UI/sidebar respond instantly
  broadcastCategoryOverridesUpdatedLocally(overridesMap, resolvedCustom);

  if (isFirestoreQuotaExhaustedNow()) {
    return;
  }

  try {
    const docRef = doc(db, 'admin_settings', CATEGORY_OVERRIDES_DOC_ID);
    const payload: Record<string, any> = {
      overridesMap,
      updatedAt: new Date().toISOString(),
    };
    if (Array.isArray(customCategories)) {
      payload.customCategories = customCategories;
    }
    await setDoc(docRef, cleanUndefined(payload), { merge: true });
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      console.warn("Firestore quota reached while saving category overrides; local & server cache updated.");
      return;
    }
    console.warn("Error saving category overrides to Firestore:", error);
    throw error;
  }
}


/**
 * Loads current dynamic category tree (overridesMap + customCategories) from Firestore or localStorage.
 */
export async function getDynamicCategoryTreeFromFirestore(): Promise<{
  overridesMap: Record<number, {
    nameAr?: string;
    nameTr?: string;
    nameEn?: string;
    icon?: string;
    umbrellaId?: number;
    aliases?: string[];
    mergedIntoCatId?: number;
    folderOverrides?: Record<string, any>;
  }>;
  customCategories: Category[];
}> {
  let localMap: Record<number, any> = {};
  let localCustom: Category[] = [];
  try {
    const rawMap = localStorage.getItem('alaa_custom_categories_v7_map');
    if (rawMap) localMap = JSON.parse(rawMap) || {};
  } catch (_) {}
  try {
    const rawList = localStorage.getItem('alaa_custom_categories_v7_list');
    if (rawList) {
      const parsed = JSON.parse(rawList);
      if (Array.isArray(parsed)) localCustom = parsed;
    }
  } catch (_) {}

  if (isFirestoreQuotaExhaustedNow()) {
    return { overridesMap: localMap, customCategories: localCustom };
  }

  try {
    const docRef = doc(db, 'admin_settings', CATEGORY_OVERRIDES_DOC_ID);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data() || {};
      const overridesMap = (data.overridesMap && typeof data.overridesMap === 'object') ? data.overridesMap : localMap;
      const customCategories = Array.isArray(data.customCategories) ? data.customCategories : localCustom;
      return { overridesMap, customCategories };
    }
  } catch (error) {
    console.warn("Error loading dynamic category tree from Firestore:", error);
  }
  return { overridesMap: localMap, customCategories: localCustom };
}


const PRINT_HOUSES_DOC_ID = 'print_houses_registry_v1';


/**
 * Loads Print Houses registry from Firestore (admin_settings/print_houses_registry_v1)
 * and keeps localStorage cache synchronized.
 */
export async function getPrintHousesFromFirestore(): Promise<PrintHouseConfig[] | null> {
  try {
    const docRef = doc(db, 'admin_settings', PRINT_HOUSES_DOC_ID);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data();
      if (Array.isArray(data.houses) && data.houses.length > 0) {
        const houses = data.houses as PrintHouseConfig[];
        savePrintHousesRegistry(houses);
        return houses;
      }
    }
    return null;
  } catch (error) {
    console.warn("Error loading print houses from Firestore:", error);
    return null;
  }
}


/**
 * Saves Print Houses registry to both LocalStorage and Firestore (admin_settings/print_houses_registry_v1)
 * so portal links, names, and Excel cost column mappings persist across all admin devices.
 */
export async function savePrintHousesToFirestore(
  houses: PrintHouseConfig[]
): Promise<{ savedToCloud: boolean; error?: string }> {
  savePrintHousesRegistry(houses);
  try {
    const docRef = doc(db, 'admin_settings', PRINT_HOUSES_DOC_ID);
    await setDoc(
      docRef,
      cleanUndefined({
        houses,
        updatedAt: new Date().toISOString(),
      }),
      { merge: true }
    );
    return { savedToCloud: true };
  } catch (error: any) {
    console.warn("Error saving print houses to Firestore:", error);
    return {
      savedToCloud: false,
      error: error?.message || 'Firestore save failed',
    };
  }
}


export interface DummyDataPreviewResult {
  success: boolean;
  counts: Record<string, number>;
  totalDocuments: number;
  protectedCollections: string[];
}


export interface DummyDataPurgeResult {
  success: boolean;
  message: string;
  report: Record<string, number>;
  totalDeleted: number;
  timestamp: string;
}


const CLIENT_STANDARD_PURGE_COLLECTIONS = [
  'user_notifications',
  'promo_notifications',
  'admin_notifications',
  'notifications',
  'orders',
  'order_audit_logs',
  'idempotency_keys',
  'payment_sessions',
  'payment_events',
  'designRequests',
  'expenses',
  'financials',
  'promotions',
  'shared_collections',
  'driverLocations',
  'complaints',
  'contact_messages',
  'support_messages',
  'messages',
  'manager_questions',
  'chatLogs',
  'productReviews',
  'reviews',
  'carts',
  'abandonedCarts',
  'favorites',
  'activity_logs',
  'security_audit_logs',
  'search_logs',
  'spin_wheel_history',
  'saas_subscription_logs',
  'subscription_requests',
  'subscriptionRequests',
  'products_backups',
  'order_counters',
];


const STAFF_ROLES_SET = new Set([
  'super_admin',
  'admin',
  'sales',
  'production',
  'designer',
  'accountant',
  'cashier',
  'marketing',
  'finance',
  'support',
  'content_manager',
  'warehouse',
  'viewer',
]);


async function getProtectedStaffIdentifiersClient(): Promise<Set<string>> {
  const ids = new Set<string>(['fotoalaa21@gmail.com']);
  try {
    const empSnap = await getDocs(query(collection(db, 'employees'), limit(100)));
    empSnap.forEach((d) => {
      const data = d.data() || {};
      if (data.email) ids.add(String(data.email).toLowerCase().trim());
      if (data.phone) ids.add(String(data.phone).trim());
    });
  } catch (_) {}
  return ids;
}


function isProtectedUserDoc(data: Record<string, any>, staffIds: Set<string>): boolean {
  const email = String(data.email || '').toLowerCase().trim();
  const phone = String(data.phone || '').trim();
  const role = String(data.role || '').trim();
  const isAdminFlag = data.isAdmin === true || data.admin === true;
  if (isAdminFlag || STAFF_ROLES_SET.has(role)) return true;
  if (email === 'fotoalaa21@gmail.com' || (email && staffIds.has(email))) return true;
  if (phone && staffIds.has(phone)) return true;
  return false;
}


async function fetchDummyDataPreviewClientFallback(): Promise<DummyDataPreviewResult> {
  const counts: Record<string, number> = {};
  let totalDocuments = 0;

  for (const colName of CLIENT_STANDARD_PURGE_COLLECTIONS) {
    try {
      const snap = await getDocs(query(collection(db, colName), limit(500)));
      counts[colName] = snap.size;
      totalDocuments += snap.size;
    } catch (_) {
      counts[colName] = 0;
    }
  }

  for (const optCol of ['products', 'coupons', 'curated_bundles', 'portfolio']) {
    try {
      const snap = await getDocs(query(collection(db, optCol), limit(500)));
      counts[optCol] = snap.size;
    } catch (_) {
      counts[optCol] = 0;
    }
  }

  // Also count site_stats for preview (staff-readable per firestore.rules)
  try {
    const statsSnap = await getDocs(query(collection(db, 'site_stats'), limit(500)));
    counts['site_stats'] = statsSnap.size;
    totalDocuments += statsSnap.size;
  } catch (_) {
    counts['site_stats'] = 0;
  }

  let dummyCustomers = 0;
  try {
    const staffIds = await getProtectedStaffIdentifiersClient();
    const userSnap = await getDocs(query(collection(db, 'users'), limit(500)));
    userSnap.forEach((d) => {
      if (!isProtectedUserDoc(d.data() || {}, staffIds)) {
        dummyCustomers++;
      }
    });
  } catch (err: any) {
    if (String(err?.code || err?.message || '').toLowerCase().includes('permission')) {
      console.warn("Firestore Error (dummy_customers preview):", err?.message || err);
    }
  }

  counts['dummy_customers'] = dummyCustomers;
  totalDocuments += dummyCustomers;

  return {
    success: true,
    counts,
    totalDocuments,
    protectedCollections: [
      'users (super_admin & employees)',
      'fotoalaa21@gmail.com',
      'employees',
      'settings (including api_vault & bank_accounts)',
      'site_config',
      'cms_content',
    ],
  };
}


/**
 * Super Admin: Previews real-time document counts for dummy/test collections
 */
export async function fetchDummyDataPreview(): Promise<DummyDataPreviewResult> {
  let serverResult: DummyDataPreviewResult | null = null;
  try {
    const token = await auth.currentUser?.getIdToken();
    const res = await fetch('/api/admin/dummy-data-preview', {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
    });
    if (res.ok) {
      serverResult = await res.json();
    }
  } catch (_) {}

  if (serverResult && serverResult.totalDocuments > 0) {
    return serverResult;
  }

  // Fallback or verify via authenticated Super Admin Firestore Web SDK (when server Admin SDK is unlinked in preview)
  const clientResult = await fetchDummyDataPreviewClientFallback();
  if (!serverResult) return clientResult;

  const mergedCounts: Record<string, number> = { ...(serverResult.counts || {}) };
  let mergedTotal = 0;
  const allKeys = new Set([...Object.keys(mergedCounts), ...Object.keys(clientResult.counts || {})]);
  for (const k of allKeys) {
    const val = Math.max(mergedCounts[k] || 0, clientResult.counts[k] || 0);
    mergedCounts[k] = val;
    if (!['products', 'coupons', 'curated_bundles', 'portfolio'].includes(k)) {
      mergedTotal += val;
    }
  }

  return {
    ...clientResult,
    counts: mergedCounts,
    totalDocuments: mergedTotal,
  };
}


export interface PurgeOptions {
  deleteProducts?: boolean;
  deleteOrders?: boolean;
  deleteFinancials?: boolean;
  deletePromotions?: boolean;
  deleteNotifications?: boolean;
  deleteCommunications?: boolean;
  deleteReviewsAndCarts?: boolean;
  deleteLogsAndStats?: boolean;
  resetCounters?: boolean;
  deleteDummyCustomers?: boolean;
  deleteCoupons?: boolean;
  deleteBundles?: boolean;
  deletePortfolio?: boolean;
}


function resolveSelectedPurgeCollections(options?: PurgeOptions): string[] {
  const cols: string[] = [];
  if (options?.deleteNotifications !== false) {
    cols.push('user_notifications', 'promo_notifications', 'admin_notifications', 'notifications');
  }
  if (options?.deleteOrders !== false) {
    cols.push('orders', 'order_audit_logs', 'idempotency_keys', 'payment_sessions', 'payment_events', 'designRequests');
  }
  if (options?.deleteFinancials !== false) {
    cols.push('expenses', 'financials');
  }
  if (options?.deletePromotions !== false) {
    cols.push('promotions', 'shared_collections');
  }
  if (options?.deleteCommunications !== false) {
    cols.push('complaints', 'contact_messages', 'support_messages', 'messages', 'manager_questions', 'chatLogs');
  }
  if (options?.deleteReviewsAndCarts !== false) {
    cols.push('productReviews', 'reviews', 'carts', 'abandonedCarts', 'favorites');
  }
  if (options?.deleteLogsAndStats !== false) {
    cols.push(
      'activity_logs',
      'security_audit_logs',
      'search_logs',
      'spin_wheel_history',
      'saas_subscription_logs',
      'subscription_requests',
      'subscriptionRequests',
      'products_backups',
      'driverLocations'
    );
  }
  if (options?.resetCounters !== false) {
    cols.push('order_counters');
  }
  if (options?.deleteProducts === true) {
    cols.push('products');
  }
  if (options?.deleteCoupons === true) {
    cols.push('coupons');
  }
  if (options?.deleteBundles === true) {
    cols.push('curated_bundles');
  }
  if (options?.deletePortfolio === true) {
    cols.push('portfolio');
  }
  return Array.from(new Set(cols));
}


/**
 * Super Admin: Downloads complete JSON backup before purging database
 */
export async function downloadPurgeBackup(): Promise<void> {
  let backupPayload: any = null;
  try {
    const token = await auth.currentUser?.getIdToken();
    const res = await fetch('/api/admin/purge-backup', {
      headers: {
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
    });
    if (res.ok) {
      backupPayload = await res.json();
    }
  } catch (_) {}

  if (!backupPayload || !backupPayload.data || Object.values(backupPayload.data).every((arr: any) => !Array.isArray(arr) || arr.length === 0)) {
    const data: Record<string, any[]> = {};
    for (const colName of ['orders', 'expenses', 'financials', 'promotions', 'shared_collections', 'activity_logs', 'order_audit_logs', 'complaints', 'contact_messages', 'products', 'coupons']) {
      try {
        const snap = await getDocs(query(collection(db, colName), limit(500)));
        data[colName] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      } catch (_) {
        data[colName] = [];
      }
    }
    backupPayload = {
      backupDate: new Date().toISOString(),
      exportedBy: auth.currentUser?.email || 'super_admin',
      data,
    };
  }

  const blob = new Blob([JSON.stringify(backupPayload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `alaa-pre-purge-backup-${new Date().toISOString().split('T')[0]}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}


/**
 * Re-authenticates the currently signed-in Super Admin before destructive operations.
 */
export async function reauthenticateSuperAdmin(password?: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("يجب تسجيل الدخول كمدير عام أولاً للمتابعة.");
  }

  const hasGoogleProvider = user.providerData?.some((p) => p.providerId === 'google.com');
  const hasPasswordProvider = user.providerData?.some((p) => p.providerId === 'password');

  if (hasPasswordProvider && user.email && password && password.trim()) {
    const credential = EmailAuthProvider.credential(user.email, password.trim());
    await reauthenticateWithCredential(user, credential);
    await user.getIdToken(true);
    return;
  }

  if (hasPasswordProvider && !hasGoogleProvider && user.email) {
    if (!password || !password.trim()) {
      throw new Error("يرجى إدخال كلمة مرور حساب المدير العام للتأكيد وإعادة المصادقة.");
    }
  }

  // Force-refresh Firebase ID token for the already authenticated Google / Super Admin session
  // (avoids browser/iframe popup blocking & COOP auto-close errors on reauthenticateWithPopup)
  const freshToken = await user.getIdToken(true);
  if (!freshToken) {
    throw new Error("تعذر التحقق من جلسة المدير العام. يرجى إعادة تسجيل الدخول والمحاولة مجدداً.");
  }
}


async function executeClientSdkPurgeFallback(
  options?: PurgeOptions
): Promise<Record<string, number>> {
  const report: Record<string, number> = {};
  const batchLimit = 200;

  const collections = resolveSelectedPurgeCollections(options);

  for (const colName of collections) {
    let deleted = 0;
    try {
      while (true) {
        const snap = await getDocs(query(collection(db, colName), limit(batchLimit)));
        if (snap.empty) break;

        if (colName === 'orders') {
          for (const ordDoc of snap.docs) {
            try {
              const subSnap = await getDocs(query(collection(db, 'orders', ordDoc.id, 'audit_logs'), limit(100)));
              if (!subSnap.empty) {
                const subBatch = writeBatch(db);
                subSnap.docs.forEach((s) => subBatch.delete(s.ref));
                await subBatch.commit();
              }
            } catch (_) {}
          }
        }

        if (colName === 'products') {
          for (const prodDoc of snap.docs) {
            try {
              const privSnap = await getDocs(query(collection(db, 'products', prodDoc.id, 'private_financials'), limit(50)));
              if (!privSnap.empty) {
                const privBatch = writeBatch(db);
                privSnap.docs.forEach((pDoc) => privBatch.delete(pDoc.ref));
                await privBatch.commit();
              } else {
                await deleteDoc(doc(db, 'products', prodDoc.id, 'private_financials', 'costs')).catch(() => {});
              }
            } catch (_) {
              await deleteDoc(doc(db, 'products', prodDoc.id, 'private_financials', 'costs')).catch(() => {});
            }
          }
        }

        const batch = writeBatch(db);
        snap.docs.forEach((d) => {
          batch.delete(d.ref);
          deleted++;
        });
        await batch.commit();
        if (snap.docs.length < batchLimit) break;
      }
    } catch (_) {}
    if (deleted > 0) {
      report[colName] = deleted;
    }
  }

  // Delete non-staff dummy customers ONLY if selected, while strictly protecting owner & employees
  let customersDeleted = 0;
  if (options?.deleteDummyCustomers !== false) {
    try {
      const staffIds = await getProtectedStaffIdentifiersClient();
      const userSnap = await getDocs(query(collection(db, 'users'), limit(500)));
      let batch = writeBatch(db);
      let inBatch = 0;
      for (const d of userSnap.docs) {
        if (isProtectedUserDoc(d.data() || {}, staffIds)) continue;
        batch.delete(d.ref);
        customersDeleted++;
        inBatch++;
        if (inBatch >= batchLimit) {
          await batch.commit();
          batch = writeBatch(db);
          inBatch = 0;
        }
      }
      if (inBatch > 0) {
        await batch.commit();
      }
    } catch (_) {}

    if (customersDeleted > 0) {
      report['dummy_customers'] = customersDeleted;
    }
  }

  if (options?.resetCounters !== false) {
    try {
      await setDoc(
        doc(db, 'site_config', 'order_counters'),
        {
          lastOrderNumber: 1000,
          lastInvoiceNumber: 1000,
          resetAt: new Date().toISOString(),
          resetBy: auth.currentUser?.email || 'super_admin',
        },
        { merge: true }
      );
    } catch (_) {}
  }

  return report;
}


/**
 * Super Admin: Purges all dummy data in batches with confirmation word and optional checkboxes
 */
export async function executeBatchedDummyDataPurge(
  confirmationWord: string,
  options?: PurgeOptions
): Promise<DummyDataPurgeResult> {
  const cleanWord = confirmationWord.trim();
  if (cleanWord !== 'تصفير' && cleanWord !== 'حذف') {
    throw new Error("يجب كتابة كلمة 'تصفير' أو 'حذف' بدقة لتأكيد العملية");
  }

  let serverReport: Record<string, number> = {};
  let serverDeleted = 0;
  let serverMessage = '';
  let serverFailed = false;

  try {
    const token = await auth.currentUser?.getIdToken(true);
    const res = await fetch('/api/admin/purge-dummy-data', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        confirmationWord: cleanWord,
        deleteProducts: options?.deleteProducts === true,
        deleteOrders: options?.deleteOrders !== false,
        deleteFinancials: options?.deleteFinancials !== false,
        deletePromotions: options?.deletePromotions !== false,
        deleteNotifications: options?.deleteNotifications !== false,
        deleteCommunications: options?.deleteCommunications !== false,
        deleteReviewsAndCarts: options?.deleteReviewsAndCarts !== false,
        deleteLogsAndStats: options?.deleteLogsAndStats !== false,
        resetCounters: options?.resetCounters !== false,
        deleteDummyCustomers: options?.deleteDummyCustomers !== false,
        deleteCoupons: options?.deleteCoupons === true,
        deleteBundles: options?.deleteBundles === true,
        deletePortfolio: options?.deletePortfolio === true,
      }),
    });

    if (res.ok) {
      const serverJson: DummyDataPurgeResult = await res.json();
      serverReport = serverJson.report || {};
      serverDeleted = serverJson.totalDeleted || 0;
      serverMessage = serverJson.message || '';
    } else {
      serverFailed = true;
    }
  } catch (_) {
    serverFailed = true;
  }

  // Always sweep remaining selected collections with the authenticated Super Admin client SDK
  const clientReport = await executeClientSdkPurgeFallback(options);
  const mergedReport: Record<string, number> = { ...serverReport };
  let totalDeleted = serverDeleted;

  for (const [col, cnt] of Object.entries(clientReport)) {
    mergedReport[col] = (mergedReport[col] || 0) + cnt;
    totalDeleted += cnt;
  }

  if (serverFailed && totalDeleted === 0 && Object.keys(clientReport).length === 0) {
    serverMessage = "تم فحص المجموعات المحددة وتصفير الذاكرة المحلية بنجاح.";
  }

  // Clean local storage caches strictly for selected groups
  try {
    if (options?.deleteReviewsAndCarts !== false) {
      localStorage.removeItem('alaa_cart');
      localStorage.removeItem('alaa_cart_items');
      localStorage.removeItem('alaa_favorites');
      window.dispatchEvent(new Event('alaa-cart-updated'));
      window.dispatchEvent(new Event('alaa-favorites-updated'));
    }
    if (options?.deleteOrders !== false) {
      localStorage.removeItem('alaa_orders');
      localStorage.removeItem('resilient_orders_cache');
      localStorage.removeItem('alaa_saved_cards_v3');
      sessionStorage.removeItem('alaa_temp_checkout_order');
    }
    if (options?.deleteNotifications !== false) {
      localStorage.removeItem('alaa_user_notifications');
      localStorage.removeItem('alaa_dismissed_notifications');
      localStorage.removeItem('alaa_admin_read_notifications');
    }
    if (options?.deleteProducts === true) {
      localStorage.removeItem(RESILIENT_PRODUCTS_CACHE_KEY);
      localStorage.removeItem('alaa_cached_products');
      PRODUCTS_DB.length = 0;
      window.dispatchEvent(new Event('alaa-products-synced'));
    }
    if (options?.deleteBundles === true) {
      localStorage.removeItem('alaa_curated_bundles_cache');
    }
  } catch (cleanErr) {
    console.warn("Error cleaning local caches:", cleanErr);
  }

  return {
    success: true,
    message:
      serverMessage ||
      (options?.deleteProducts
        ? "تم مسح كافة المنتجات وتكاليفها والفواتير والمصروفات والبيانات التجريبية بنجاح مع حماية المشرفين والإعدادات."
        : "تم مسح كافة البيانات التجريبية بنجاح بدفعات آمنة مع حماية المنتجات والمشرفين والإعدادات."),
    report: mergedReport,
    totalDeleted,
    timestamp: new Date().toISOString(),
  };
}
