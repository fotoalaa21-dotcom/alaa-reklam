import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  onSnapshot,
  query,
  where,
  getDocFromCache,
  writeBatch,
  orderBy,
  limit,
  updateDoc
} from "firebase/firestore";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  updatePassword as updateAuthPassword,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithPopup,
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  deleteUser,
  getIdTokenResult,
  browserPopupRedirectResolver,
  setPersistence,
  inMemoryPersistence
} from "firebase/auth";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { db, auth, storage } from "./firebase";
import { User, Order, CartItem, SupportMessage, Product, Category, SharedCollection, Coupon, PortfolioItem, SearchLogItem, Complaint, SiteConfig, SystemLog } from "./types";
import { PRODUCTS_DB, INITIAL_STATIC_PRODUCTS, CONTACT_INFO } from "./constants";
import { uploadToCloudinary } from "./utils/cloudinary";
import { autoDetectAndSaveUserIp } from "./utils/autoIpTracker";
import { DEFAULT_PAYMENT_PUBLIC_CONFIG, sanitizePublicSettings } from "./utils/paymentSecurity";
import { isPlaceholderImage, resolveBrandedCatalogPhoto, resolveAlaaHouseSamplePhoto } from "./utils/productImageHelper";
import { loadProductsFromIdb, saveProductsToIdb } from "./utils/productsIdbCache";
import portfolioLedImg from "./src/assets/images/portfolio_led_channel_letters_1796293614537.jpg";
import portfolioFleetImg from "./src/assets/images/portfolio_fleet_vehicle_wrap_1796293617301.jpg";
import portfolioFacadeImg from "./src/assets/images/portfolio_alucobond_facade_1796293616938.jpg";
import portfolioPackagingImg from "./src/assets/images/portfolio_luxury_packaging_boxes_1796293617354.jpg";
import portfolioOffsetImg from "./src/assets/images/portfolio_corporate_offset_print_1796293618848.jpg";
import portfolioTotemImg from "./src/assets/images/portfolio_laser_acrylic_totem_1796293619750.jpg";



// Collection names in Firestore
const USERS_COL = "users";

const ORDERS_COL = "orders";

const CARTS_COL = "carts";

const ACTIVITY_LOGS_COL = "activity_logs";

const ORDER_AUDIT_LOGS_COL = "order_audit_logs";

const SHARED_COLLECTIONS_COL = "shared_collections";

const PORTFOLIO_COL = "portfolio";

const SEARCH_LOGS_COL = "search_logs";

const COMPLAINTS_COL = "complaints";

const SITE_CONFIG_COL = "site_config";

const HOMEPAGE_CONFIG_DOC = "homepage";

const SYSTEM_LOGS_COL = "system_logs";

const CONTACT_MESSAGES_COL = "contact_messages";

const EMPLOYEES_COL = "employees";


export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}


export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}


function reportClientErrorToServer(payload: {
  error: string;
  source?: 'client' | 'firebase_client';
  code?: string;
  operation?: string;
  page?: string;
  info?: string;
}): void {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
  try {
    void fetch('/api/log-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        error: String(payload.error || 'Unknown error').slice(0, 320),
        source: payload.source || 'client',
        code: payload.code ? String(payload.code).slice(0, 64) : undefined,
        operation: payload.operation ? String(payload.operation).slice(0, 120) : undefined,
        page: payload.page || window.location.pathname,
        info: payload.info ? String(payload.info).slice(0, 400) : undefined,
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
      }),
    }).catch(() => {});
  } catch {
    // Ignore network failures during error telemetry
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errMessage = error instanceof Error ? error.message : String(error);
  const errCode = (error as any)?.code ? String((error as any).code) : undefined;
  const errInfo: FirestoreErrorInfo = {
    error: errMessage,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map((provider) => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  reportClientErrorToServer({
    error: `[Firestore ${operationType}] ${path || ''}: ${errMessage}`,
    source: 'firebase_client',
    code: errCode,
    operation: `${operationType}:${path || ''}`,
    page: typeof window !== 'undefined' ? window.location.pathname : '/',
  });
  throw new Error(JSON.stringify(errInfo));
}

const warnedQuotaScopes = new Set<string>();
const CLIENT_QUOTA_COOLDOWN_KEY = 'alaa_firestore_quota_cooldown_until_v1';
let clientFirestoreQuotaCooldownUntil = 0;

export function isFirestoreQuotaExhaustedNow(): boolean {
  const now = Date.now();
  if (clientFirestoreQuotaCooldownUntil > now) return true;
  if (typeof sessionStorage !== 'undefined') {
    try {
      const stored = Number(sessionStorage.getItem(CLIENT_QUOTA_COOLDOWN_KEY) || 0);
      if (stored > now) {
        clientFirestoreQuotaCooldownUntil = stored;
        return true;
      }
    } catch (_) {}
  }
  return false;
}

export function markFirestoreQuotaExhausted(cooldownMs = 10 * 60 * 1000): void {
  const until = Date.now() + cooldownMs;
  clientFirestoreQuotaCooldownUntil = until;
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.setItem(CLIENT_QUOTA_COOLDOWN_KEY, String(until));
    } catch (_) {}
  }
}

export function isFirestoreQuotaError(error: any): boolean {
  if (!error) return false;
  const code = String(error?.code || '').toLowerCase();
  const msg = String(error?.message || error || '').toLowerCase();
  return (
    code === 'resource-exhausted' ||
    msg.includes('quota limit exceeded') ||
    msg.includes('quota exceeded') ||
    msg.includes('free daily read units') ||
    msg.includes('free daily') ||
    msg.includes('resource-exhausted')
  );
}

export function isFirestoreOfflineError(error: any): boolean {
  if (!error) return false;
  const code = String(error?.code || '').toLowerCase();
  const msg = String(error?.message || error || '').toLowerCase();
  return code === 'unavailable' || msg.includes('offline');
}

export function warnFirestoreQuotaOnce(scope: string): void {
  markFirestoreQuotaExhausted();
  if (warnedQuotaScopes.has(scope)) return;
  warnedQuotaScopes.add(scope);
  console.warn(`⚠️ [Firestore Quota] ${scope}: Daily free read quota reached; serving cached/bundled catalog cleanly.`);
}

// =========================================================================
// ⚡ SHARED ZERO-QUOTA PUBLIC STOREFRONT METADATA CACHE CLIENT
// Single deduplicated GET /api/storefront/public-cache shared across
// siteConfig, categoryOverrides, portfolio, storeReviews, promotions,
// curatedBundles, and commercialSettings (0 Firestore reads per visitor).
// =========================================================================
export interface StorefrontPublicMetaPayload {
  siteConfig?: any;
  categoryOverrides?: {
    overridesMap: Record<number, { nameAr?: string; nameTr?: string; nameEn?: string; icon?: string; umbrellaId?: number }>;
    customCategories: Category[];
  };
  portfolio?: PortfolioItem[];
  storeReviews?: StoredProductReview[];
  promotions?: any[];
  curatedBundles?: any[];
  commercialSettings?: {
    kdvTaxPercent: number;
    freeShippingThreshold: number;
    fixedShippingFee: number;
    customDesignFee: number;
    updatedAt?: string;
  };
}

const STOREFRONT_META_CLIENT_TTL_MS = 15 * 60 * 1000;
let cachedStorefrontMeta: StorefrontPublicMetaPayload | null = null;
let lastStorefrontMetaFetchAt = 0;
let inFlightStorefrontMetaFetch: Promise<StorefrontPublicMetaPayload> | null = null;

export async function fetchStorefrontPublicCache(force = false): Promise<StorefrontPublicMetaPayload> {
  if (typeof window === 'undefined') return {};
  const now = Date.now();
  if (!force && cachedStorefrontMeta && now - lastStorefrontMetaFetchAt < STOREFRONT_META_CLIENT_TTL_MS) {
    return cachedStorefrontMeta;
  }
  if (!force && inFlightStorefrontMetaFetch) {
    return inFlightStorefrontMetaFetch;
  }

  inFlightStorefrontMetaFetch = (async () => {
    try {
      const url = force ? '/api/storefront/public-cache?force=1' : '/api/storefront/public-cache';
      const resp = await fetch(url, { method: 'GET' });
      if (resp.ok) {
        const json = await resp.json();
        if (json && json.success && json.data && typeof json.data === 'object') {
          cachedStorefrontMeta = { ...(cachedStorefrontMeta || {}), ...json.data };
          lastStorefrontMetaFetchAt = Date.now();
          return cachedStorefrontMeta;
        }
      }
    } catch (_) {
      // Non-fatal fallback to local/Firestore
    } finally {
      inFlightStorefrontMetaFetch = null;
    }
    return cachedStorefrontMeta || {};
  })();

  return inFlightStorefrontMetaFetch;
}

export async function pushStorefrontMetaSnapshotToServer(patch: StorefrontPublicMetaPayload): Promise<void> {
  if (!patch || typeof patch !== 'object') return;
  cachedStorefrontMeta = { ...(cachedStorefrontMeta || {}), ...patch };
  lastStorefrontMetaFetchAt = Date.now();

  if (typeof window === 'undefined') return;
  try {
    const user = auth.currentUser;
    if (!user) return;
    const token = await user.getIdToken();
    if (!token) return;
    await fetch('/api/storefront/cache-snapshot', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(patch),
    }).catch(() => {});
  } catch {
    // Non-fatal: only authorized admin/staff roles can update server snapshot
  }
}


/**
 * Recursively removes all undefined properties from an object so Firestore doesn't crash.
 */
export function cleanUndefined<T>(obj: T): T {
  if (obj === null || obj === undefined) {
    return null as any;
  }
  if (Array.isArray(obj)) {
    return obj.map(cleanUndefined) as any;
  }
  if (Object.prototype.toString.call(obj) === '[object Object]') {
    const cleanObj: any = {};
    for (const key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        const val = obj[key];
        if (val !== undefined) {
          cleanObj[key] = cleanUndefined(val);
        }
      }
    }
    return cleanObj;
  }
  return obj;
}


/**
 * Saves or updates a user in Firestore.
 * Ensures the currentUser's UID is used to prevent mismatches.
 * Automatically strips the deliveryType/shipping fields to avoid conflicts.
 */
export async function saveUserToFirestore(user: User): Promise<void> {
  const targetUid = user.id || auth.currentUser?.uid;
  if (!targetUid) {
    console.warn("No UID available to save user to Firestore!");
    return;
  }
  if (!auth.currentUser) {
    // Only authenticated sessions may persist user profile documents in Firestore
    return;
  }

  try {
    // Create a copy of the user and strip out shipping / delivery fields to prevent conflicts
    const cleanUser: Record<string, any> = { ...user, id: targetUid };

    delete cleanUser.deliveryType;
    delete cleanUser.profileDeliveryType;
    delete cleanUser.delivery;
    delete cleanUser.deliveryMethod;
    delete cleanUser.shippingType;
    delete cleanUser.shippingMethod;

    // Never allow client self-writes to include protected RBAC/balance keys that trigger Firestore userProtectedKeys() denial
    const isSelfWrite = auth.currentUser.uid === targetUid;
    if (isSelfWrite) {
      const protectedKeys = [
        'role', 'isAdmin', 'admin', 'permissions', 'customClaims',
        'points', 'loyaltyPoints', 'walletBalance', 'creditLimit',
        'tier', 'vipLevel', 'discountRate', 'isVerified', 'accountStatus',
        'totalSpent', 'orderCount'
      ];
      for (const k of protectedKeys) {
        delete cleanUser[k];
      }
    }

    const userToSave = cleanUndefined(cleanUser);
    const userRef = doc(db, USERS_COL, targetUid);
    await setDoc(userRef, userToSave, { merge: true });
  } catch (error: any) {
    if (error?.code === 'permission-denied' || String(error?.message || '').includes('PERMISSION_DENIED')) {
      handleFirestoreError(error, OperationType.WRITE, `${USERS_COL}/${targetUid}`);
    }
    console.error("Error saving user to Firestore:", error);
    throw error;
  }
}


export async function checkOrderIdExists(orderId: string): Promise<boolean> {
  try {
    const orderRef = doc(db, ORDERS_COL, orderId);
    const docSnap = await getDoc(orderRef);
    if (docSnap.exists()) return true;

    // Check local storage orders
    const stored = localStorage.getItem('alaa_orders');
    if (stored) {
      const existing: Order[] = JSON.parse(stored);
      if (Array.isArray(existing) && existing.some(o => o && String(o.id) === orderId)) {
        return true;
      }
    }
    return false;
  } catch (error) {
    console.warn("Error checking order ID existence:", error);
    return false;
  }
}


/**
 * Generates a unique order ID of 4 digits (e.g. 2841, 8392).
 * Checks against Firestore and local storage to prevent collisions.
 */
function generateRandom10DigitId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(2);
    crypto.getRandomValues(arr);
    const num = (BigInt(arr[0]) * 100000n + BigInt(arr[1])) % 9000000000n + 1000000000n;
    return num.toString();
  }
  return Math.floor(1000000000 + Math.random() * 9000000000).toString();
}


export async function generateUniqueOrderId(): Promise<string> {
  let attempts = 0;
  while (attempts < 15) {
    const candidateId = generateRandom10DigitId();
    const exists = await checkOrderIdExists(candidateId);
    if (!exists) {
      return candidateId;
    }
    attempts++;
  }
  return generateRandom10DigitId();
}


/**
 * Updates specific allowed fields of an order in Firestore.
 */
export async function updateOrderFieldsInFirestore(orderId: string, fieldsToUpdate: Partial<Order>): Promise<void> {
  try {
    const orderRef = doc(db, ORDERS_COL, orderId);
    await updateDoc(orderRef, cleanUndefined(fieldsToUpdate));
  } catch (error) {
    console.error("Error updating specific order fields in Firestore:", error);
    throw error;
  }
}


/**
 * Deletes an order from Firestore
 */
export async function deleteOrderFromFirestore(orderId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, ORDERS_COL, orderId));
  } catch (error) {
    console.error("Error deleting order from Firestore:", error);
    throw error;
  }
}


/**
 * Fetches all orders from Firestore
 */
export async function getOrdersFromFirestore(maxCount: number = 30): Promise<Order[]> {
  try {
    const q = query(collection(db, ORDERS_COL), orderBy("date", "desc"), limit(maxCount));
    const snapshot = await getDocs(q);
    const list: Order[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as Order);
    });
    return list.sort((a, b) => b.date.localeCompare(a.date));
  } catch (error) {
    console.error("Error getting orders from Firestore:", error);
    throw error;
  }
}




const ordersSubscribers = new Set<(orders: Order[]) => void>();
let sharedOrdersUnsub: (() => void) | null = null;
let cachedAllOrders: Order[] | null = null;

function detachSharedOrdersListener() {
  if (sharedOrdersUnsub) {
    try { sharedOrdersUnsub(); } catch (_) {}
    sharedOrdersUnsub = null;
  }
}

function ensureSharedOrdersListener() {
  if (sharedOrdersUnsub) return;
  if (isFirestoreQuotaExhaustedNow()) {
    ordersSubscribers.forEach((cb) => cb(cachedAllOrders || []));
    return;
  }
  try {
    const q = query(collection(db, ORDERS_COL), orderBy("date", "desc"), limit(120));
    sharedOrdersUnsub = onSnapshot(q, (snapshot) => {
      const list: Order[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as Order);
      });
      const sorted = list.sort((a, b) => (b.createdAt || b.date || '').localeCompare(a.createdAt || a.date || ''));
      cachedAllOrders = sorted;
      ordersSubscribers.forEach((cb) => cb(sorted));
    }, (error: any) => {
      // Clear dead listener reference so future subscribers / auth hydration can re-subscribe cleanly
      sharedOrdersUnsub = null;
      if (isFirestoreQuotaError(error)) {
        warnFirestoreQuotaOnce('orders');
      } else if (isFirestoreOfflineError(error)) {
        console.warn("Real-time orders listener offline warning:", error.message);
      } else {
        console.warn("Real-time orders listener error:", error?.code || error?.message || error);
      }
      // Always notify subscribers so loading skeletons clear instead of hanging forever
      ordersSubscribers.forEach((cb) => cb(cachedAllOrders || []));
    });
  } catch (error) {
    sharedOrdersUnsub = null;
    console.error("Failed to setup orders real-time listener:", error);
    ordersSubscribers.forEach((cb) => cb(cachedAllOrders || []));
  }
}

/**
 * Shared singleton real-time listener for orders collection (deduplicates reads across AdminDashboard & ProfilePage)
 */
export function listenToOrders(onUpdate: (orders: Order[]) => void) {
  try {
    if (cachedAllOrders) {
      onUpdate(cachedAllOrders);
    }
    ordersSubscribers.add(onUpdate);
    ensureSharedOrdersListener();
    return () => {
      ordersSubscribers.delete(onUpdate);
      if (ordersSubscribers.size === 0) {
        detachSharedOrdersListener();
      }
    };
  } catch (error) {
    console.error("Failed to setup orders real-time listener:", error);
    onUpdate(cachedAllOrders || []);
    return () => {};
  }
}


interface UserOrdersSharedEntry {
  subscribers: Set<(orders: Order[]) => void>;
  unsub: () => void;
  cached: Order[] | null;
}
const userOrdersSharedMap = new Map<string, UserOrdersSharedEntry>();

function readCachedUserOrders(userId: string): Order[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(`alaa_user_orders_cache_${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeCachedUserOrders(userId: string, list: Order[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(`alaa_user_orders_cache_${userId}`, JSON.stringify(list.slice(0, 50)));
  } catch {}
}

/**
 * Shared per-user real-time listener for current user's orders collection strictly scoped by userId & legacy uid
 * in Firestore queries (deduplicated across App.tsx & ProfilePage.tsx to minimize Firestore reads).
 */
export function listenToUserOrders(userId: string, onUpdate: (orders: Order[]) => void) {
  try {
    if (!userId) {
      onUpdate([]);
      return () => {};
    }
    if (isFirestoreQuotaExhaustedNow()) {
      onUpdate(readCachedUserOrders(userId));
      return () => {};
    }

    let entry = userOrdersSharedMap.get(userId);
    if (!entry) {
      const subscribers = new Set<(orders: Order[]) => void>();
      const byUserIdMap = new Map<string, Order>();
      const byUidMap = new Map<string, Order>();

      const newEntry: UserOrdersSharedEntry = {
        subscribers,
        unsub: () => {},
        cached: readCachedUserOrders(userId),
      };

      const emitMerged = () => {
        const merged = new Map<string, Order>();
        byUserIdMap.forEach((order, id) => merged.set(id, order));
        byUidMap.forEach((order, id) => {
          if (!merged.has(id)) merged.set(id, order);
        });
        const list = Array.from(merged.values()).sort((a, b) =>
          (b.createdAt || b.date || '').localeCompare(a.createdAt || a.date || '')
        );
        newEntry.cached = list;
        writeCachedUserOrders(userId, list);
        subscribers.forEach((cb) => cb(list));
      };

      const handleListenerError = (label: string) => (error: any) => {
        if (isFirestoreQuotaError(error)) {
          warnFirestoreQuotaOnce(`user-orders-${label}`);
          const fallback = newEntry.cached && newEntry.cached.length > 0 ? newEntry.cached : readCachedUserOrders(userId);
          subscribers.forEach((cb) => cb(fallback));
        } else if (isFirestoreOfflineError(error)) {
          console.warn(`Real-time user orders (${label}) listener offline warning:`, error.message);
        } else if (error?.code !== "permission-denied") {
          console.error(`Error in real-time user orders (${label}) listener:`, error);
        }
      };

      const qUserId = query(collection(db, ORDERS_COL), where("userId", "==", userId), limit(50));

      const unsubUserId = onSnapshot(qUserId, (snapshot) => {
        byUserIdMap.clear();
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as Order;
          byUserIdMap.set(data.id || docSnap.id, { ...data, id: data.id || docSnap.id });
        });
        emitMerged();
      }, handleListenerError('userId'));

      newEntry.unsub = () => {
        unsubUserId();
      };

      userOrdersSharedMap.set(userId, newEntry);
      entry = newEntry;
    }

    if (entry.cached && entry.cached.length > 0) {
      onUpdate(entry.cached);
    }

    entry.subscribers.add(onUpdate);

    return () => {
      const current = userOrdersSharedMap.get(userId);
      if (!current) return;
      current.subscribers.delete(onUpdate);
      if (current.subscribers.size === 0) {
        current.unsub();
        userOrdersSharedMap.delete(userId);
      }
    };
  } catch (error) {
    console.error("Failed to setup user orders real-time listener:", error);
    return () => {};
  }
}

/**
 * Explicit cross-device order history sync:
 * 1) Best-effort claims verified-email guest/legacy orders via /api/orders/claim-history.
 * 2) Reads scoped order queries only if newly claimed orders were linked or no cached orders exist.
 */
export async function syncUserOrdersFromFirestore(userId: string): Promise<{ orders: Order[]; claimedCount: number }> {
  if (!userId) return { orders: [], claimedCount: 0 };

  let claimedCount = 0;
  try {
    const idToken = await auth.currentUser?.getIdToken?.();
    if (idToken) {
      const resp = await fetch('/api/orders/claim-history', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
      });
      if (resp.ok) {
        const data = await resp.json().catch(() => ({}));
        claimedCount = Number(data?.claimedCount) || 0;
      }
    }
  } catch {
    // Non-fatal: continue with cached/listener orders
  }

  const cached = readCachedUserOrders(userId);
  if (claimedCount === 0 && cached.length > 0) {
    return { orders: cached, claimedCount: 0 };
  }

  const merged = new Map<string, Order>();
  const [snapByUserId, snapByUid] = await Promise.allSettled([
    getDocs(query(collection(db, ORDERS_COL), where("userId", "==", userId), limit(50))),
    getDocs(query(collection(db, ORDERS_COL), where("uid", "==", userId), limit(30))),
  ]);

  if (snapByUserId.status === 'fulfilled') {
    snapByUserId.value.forEach((docSnap) => {
      const data = docSnap.data() as Order;
      merged.set(data.id || docSnap.id, { ...data, id: data.id || docSnap.id });
    });
  }
  if (snapByUid.status === 'fulfilled') {
    snapByUid.value.forEach((docSnap) => {
      const data = docSnap.data() as Order;
      const key = data.id || docSnap.id;
      if (!merged.has(key)) merged.set(key, { ...data, id: key });
    });
  }

  const orders = Array.from(merged.values()).sort((a, b) =>
    (b.createdAt || b.date || '').localeCompare(a.createdAt || a.date || '')
  );
  if (orders.length > 0) {
    writeCachedUserOrders(userId, orders);
  }

  return { orders: orders.length > 0 ? orders : cached, claimedCount };
}


/**
 * Real-time listener for users collection
 */
export function listenToUsers(onUpdate: (users: User[]) => void) {
  if (isFirestoreQuotaExhaustedNow()) {
    onUpdate([]);
    return () => {};
  }
  try {
    const q = query(collection(db, USERS_COL), limit(120));
    return onSnapshot(q, (snapshot) => {
      const list: User[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as User);
      });
      onUpdate(list);
    }, (error: any) => {
      if (isFirestoreQuotaError(error)) {
        warnFirestoreQuotaOnce('users');
      } else if (isFirestoreOfflineError(error)) {
        console.warn("Real-time users listener offline warning:", error.message);
      } else {
        console.error("Error in real-time users listener:", error);
      }
    });
  } catch (error) {
    console.error("Failed to setup users real-time listener:", error);
    return () => {};
  }
}

/**
 * Lightweight bounded real-time listener for latest registered users (ordered by createdAt desc, default limit 10).
 * Intended for on-demand panels such as fullscreen operations room; caller MUST unsubscribe on close.
 */
export function listenToRecentUsers(
  onUpdate: (users: User[]) => void,
  maxCount = 10
): () => void {
  if (isFirestoreQuotaExhaustedNow()) {
    onUpdate([]);
    return () => {};
  }
  try {
    const boundedLimit = Math.max(1, Math.min(maxCount, 20));
    const q = query(
      collection(db, USERS_COL),
      orderBy("createdAt", "desc"),
      limit(boundedLimit)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const list: User[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as User;
          list.push({ ...data, id: data.id || docSnap.id });
        });
        onUpdate(list);
      },
      (error: any) => {
        if (isFirestoreQuotaError(error)) {
          warnFirestoreQuotaOnce('recent-users');
        } else if (isFirestoreOfflineError(error)) {
          console.warn("Recent users listener offline warning:", error.message);
        } else {
          console.warn("Recent users listener warning:", error?.code || error?.message || error);
        }
        onUpdate([]);
      }
    );
  } catch (error) {
    console.warn("Failed to setup recent users listener:", error);
    onUpdate([]);
    return () => {};
  }
}


/**
 * Background email simulation helper
 */
async function sendWelcomeEmailBackground(email: string, name: string): Promise<void> {
  // Silent background helper
}


/**
 * Background stats simulation helper
 */
async function updateRegistrationStatsBackground(userId: string): Promise<void> {
  // Silent background helper
}


/**
 * Loads a user profile from Firestore by UID, safely calculating admin rights and defaults.
 */
export async function loadUserProfileByUid(uid: string, firebaseUser?: any): Promise<User | null> {
  try {
    const userRef = doc(db, USERS_COL, uid);

    // Try reading from cache first for instant profile availability (~5ms)
    let cachedSnap: any = null;
    try {
      cachedSnap = await getDocFromCache(userRef);
    } catch {
      // cache miss
    }

    // Pass false to getIdTokenResult to avoid forced network token refresh
    const getIdTokenPromise = firebaseUser 
      ? getIdTokenResult(firebaseUser, false).catch(() => null) 
      : Promise.resolve(null);

    // Fetch network doc with a fast 1.0s timeout fallback to cache
    const getDocPromise = (async () => {
      try {
        const timeout = new Promise<null>((res) => setTimeout(() => res(null), 1000));
        const res = await Promise.race([getDoc(userRef), timeout]);
        return res;
      } catch {
        return null;
      }
    })();

    const [docSnapSettled, tokenResultSettled] = await Promise.allSettled([
      getDocPromise,
      getIdTokenPromise
    ]);

    let docSnap: any = (docSnapSettled.status === 'fulfilled' && docSnapSettled.value) 
      ? docSnapSettled.value 
      : cachedSnap;

    let isUserAdmin = false;
    if (firebaseUser) {
      if (tokenResultSettled.status === 'fulfilled' && tokenResultSettled.value) {
        isUserAdmin = Boolean(tokenResultSettled.value?.claims?.admin);
      }
    }

    if (docSnap && docSnap.exists()) {
      const data = docSnap.data() as User;
      const enriched: User = {
        ...data,
        id: uid,
        name: data.name || firebaseUser?.displayName || firebaseUser?.email?.split('@')[0] || 'مستخدم',
        email: (data.email || firebaseUser?.email || '').toLowerCase(),
        phone: data.phone || firebaseUser?.phoneNumber || '',
        isAdmin: isUserAdmin
      };
      // Trigger background IP location auto-detection silently to save directly into Firestore user file
      autoDetectAndSaveUserIp(uid).catch(() => {});
      return enriched;
    } else if (firebaseUser) {
      const defaultUser: User = {
        id: uid,
        name: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'مستخدم جديد',
        email: (firebaseUser.email || '').toLowerCase(),
        phone: firebaseUser.phoneNumber || '',
        address: '',
        city: '',
        district: '',
        industry: '',
        notificationsEnabled: true,
        isNewUser: true,
        isAdmin: isUserAdmin
      };
      // Non-blocking background save so profile loading is instant
      saveUserToFirestore(defaultUser).catch((saveErr) => {
        console.warn("Could not save initial profile to Firestore:", saveErr);
      });
      // Trigger background IP location auto-detection silently
      autoDetectAndSaveUserIp(uid).catch(() => {});
      return defaultUser;
    }
    return null;
  } catch (e) {
    console.error("Error loading user profile by UID:", e);
    return null;
  }
}


/**
 * Signs up a new user via Firebase Email/Password
 */
export async function signUpWithAuth(name: string, email: string, phone: string, password: string, address?: string, city?: string, district?: string): Promise<User> {
  try {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const uid = userCredential.user.uid;
    const cleanEmail = email.trim().toLowerCase();
    const isUserAdmin = false;
    
    const newUser: User = {
      id: uid,
      name: name.trim(),
      email: cleanEmail,
      phone: phone.trim(),
      address: address?.trim() || '',
      city: city?.trim() || '',
      district: district?.trim() || '',
      isAdmin: isUserAdmin,
      isNewUser: true
    };
    
    // Save profile to Firestore immediately
    await saveUserToFirestore(newUser);

    // Trigger secondary background stats & welcome email non-blockingly
    sendWelcomeEmailBackground(newUser.email, newUser.name).catch(() => {});
    updateRegistrationStatsBackground(newUser.id).catch(() => {});
    
    return newUser;
  } catch (error) {
    console.error("Registration error:", error);
    throw error;
  }
}


/**
 * Signs in an existing user via Firebase Email/Password
 */
export async function signInWithAuth(email: string, password: string): Promise<User> {
  try {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    const firebaseUser = userCredential.user;
    const profile = await loadUserProfileByUid(firebaseUser.uid, firebaseUser);
    if (!profile) {
      throw new Error("Failed to load user profile after authentication.");
    }
    return profile;
  } catch (error) {
    console.error("Error signing in with Firebase Auth:", error);
    throw error;
  }
}


/**
 * Sends a password reset email via Firebase Authentication.
 */
export async function resetPasswordWithAuth(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, email);
  } catch (error) {
    console.error("Error resetting password via Firebase Auth:", error);
    throw error;
  }
}


/**
 * Signs out the current authenticated user.
 */
export async function signOutUser(): Promise<void> {
  try {
    await signOut(auth);
  } catch (error) {
    console.error("Error signing out with Firebase Auth:", error);
    throw error;
  }
}


/**
 * Updates the authenticated user's password in Firebase Auth.
 */
export async function updateUserPasswordInAuth(password: string, currentPassword?: string): Promise<void> {
  try {
    const user = auth.currentUser;
    if (user) {
      if (currentPassword && user.email) {
        try {
          const credential = EmailAuthProvider.credential(user.email, currentPassword);
          await reauthenticateWithCredential(user, credential);
        } catch (reauthError: any) {
          console.warn("Reauthentication failed, attempting direct update:", reauthError);
          if (reauthError?.code === 'auth/wrong-password' || reauthError?.code === 'auth/invalid-credential') {
            throw reauthError;
          }
        }
      }
      await updateAuthPassword(user, password);
    } else {
      throw new Error("No active Firebase Auth user session.");
    }
  } catch (error) {
    console.error("Error updating password in Firebase Auth:", error);
    throw error;
  }
}


/**
 * Clears cached customer session and PII keys from browser storage on logout or account deletion.
 */
export function clearLocalSessionCache(): void {
  const keys = [
    'alaa_logged_in_user',
    'alaa_cart',
    'alaa_favorites',
    'alaa_orders',
    'alaa_users',
    'alaareklam_custom_users',
    'alaa_dismissed_notifications',
    'alaa_active_dashboard_tab',
  ];
  for (const key of keys) {
    try { localStorage.removeItem(key); } catch {}
    try { sessionStorage.removeItem(key); } catch {}
  }
}


/**
 * Permanently deletes the currently authenticated customer's account, profile document, cart, and favorites.
 * Staff/Super Admin accounts are blocked from accidental self-deletion and must be managed by Super Admin.
 */
export async function deleteCurrentUserAccount(currentPassword?: string): Promise<void> {
  const firebaseUser = auth.currentUser;
  if (!firebaseUser) {
    throw new Error('NO_ACTIVE_SESSION');
  }

  // Prevent accidental deletion of staff or store owner accounts
  try {
    const tokenRes = await getIdTokenResult(firebaseUser);
    const claims: any = tokenRes?.claims || {};
    const claimRole = typeof claims.role === 'string' ? claims.role : '';
    const isStaffAccount =
      claims.admin === true ||
      firebaseUser.email?.toLowerCase() === 'fotoalaa21@gmail.com' ||
      ['super_admin', 'admin', 'sales', 'designer', 'production', 'content_manager', 'accountant', 'finance', 'support', 'warehouse', 'cashier', 'marketing'].includes(claimRole);
    if (isStaffAccount) {
      throw new Error('STAFF_ACCOUNT_PROTECTED');
    }
  } catch (err: any) {
    if (err?.message === 'STAFF_ACCOUNT_PROTECTED') throw err;
  }

  const uid = firebaseUser.uid;
  const providerIds = (firebaseUser.providerData || []).map((p) => p.providerId);
  const usesPassword = providerIds.includes('password');
  const usesGoogle = providerIds.includes('google.com');

  // Re-authenticate proactively if password was supplied for email/password accounts
  if (usesPassword && currentPassword && firebaseUser.email) {
    const credential = EmailAuthProvider.credential(firebaseUser.email, currentPassword);
    await reauthenticateWithCredential(firebaseUser, credential);
  }

  // Clean up user-owned Firestore documents first while auth session is still active
  await Promise.allSettled([
    deleteDoc(doc(db, CARTS_COL, uid)),
    deleteDoc(doc(db, 'favorites', uid)),
    deleteDoc(doc(db, USERS_COL, uid)),
  ]);

  // Delete Firebase Auth account (with automatic Google re-auth retry on requires-recent-login)
  try {
    await deleteUser(firebaseUser);
  } catch (err: any) {
    if (err?.code === 'auth/requires-recent-login' && usesGoogle) {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await reauthenticateWithPopup(firebaseUser, provider);
      await deleteUser(firebaseUser);
    } else {
      throw err;
    }
  }

  clearLocalSessionCache();
}


/**
 * Returns a clear, localized message explaining why Google Sign-In failed
 */
export function getGoogleAuthErrorMessage(error: any, lang: string = 'ar'): string {
  const code = String(error?.code || '');
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const isAr = lang === 'ar';
  const isEn = lang === 'en';

  if (code === 'auth/unauthorized-domain') {
    if (isAr) return `النطاق (${host}) غير مضاف بعد في النطاقات المصرح بها (Authorized Domains) داخل Firebase Authentication.`;
    if (isEn) return `Domain (${host}) is not listed in Firebase Authentication Authorized Domains.`;
    return `Bu alan adı (${host}) Firebase Authentication Yetkili Alan Adları listesinde ekli değil.`;
  }
  if (code === 'auth/popup-blocked') {
    if (isAr) return 'المتصفح منع فتح نافذة تسجيل الدخول. يرجى السماح بالنوافذ المنبثقة (Pop-ups) والمحاولة مجدداً.';
    if (isEn) return 'Your browser blocked the sign-in popup. Please allow pop-ups and try again.';
    return 'Tarayıcı giriş penceresini engelledi. Lütfen açılır pencerelere izin verip tekrar deneyin.';
  }
  if (code === 'auth/operation-not-allowed') {
    if (isAr) return 'تسجيل الدخول عبر Google غير مفعّل حالياً في إعدادات Firebase.';
    if (isEn) return 'Google sign-in provider is not enabled in Firebase Authentication.';
    return 'Google ile giriş yöntemi Firebase ayarlarında etkin değil.';
  }
  if (code === 'auth/network-request-failed') {
    if (isAr) return 'تعذر الاتصال بخوادم Google. تحقق من اتصالك بالإنترنت وأعد المحاولة.';
    if (isEn) return 'Network error while contacting Google. Please check your connection and retry.';
    return 'Google sunucularına bağlanılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    if (isAr) return 'هذا البريد مسجل بالفعل بطريقة دخول أخرى. جرّب تسجيل الدخول بالبريد وكلمة المرور.';
    if (isEn) return 'An account already exists with this email using a different sign-in method.';
    return 'Bu e-posta adresi farklı bir giriş yöntemiyle zaten kayıtlı.';
  }
  if (code === 'auth/web-storage-unsupported') {
    if (isAr) return 'المتصفح يمنع التخزين المحلي أو ملفات تعريف الارتباط (Cookies). يرجى تفعيل الكوكيز أو فتح الموقع في تبويب مستقل.';
    if (isEn) return 'Browser storage or cookies are disabled. Please enable cookies or open the site in a separate tab.';
    return 'Tarayıcı depolama veya çerezler engellenmiş. Lütfen çerezleri etkinleştirin veya siteyi ayrı sekmede açın.';
  }
  if (code === 'auth/internal-error') {
    const rawMsg = String(error?.customData?.message || error?.message || '');
    const detailMatch = rawMsg.match(/An internal AuthError has occurred:\s*(.+?)(?:\s*\(auth\/|\s*$)/i);
    const cleanDetail = detailMatch?.[1]?.trim();
    const detailTag = cleanDetail ? ` [${cleanDetail.slice(0, 80)}]` : '';
    const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
    if (isAr) {
      return isInIframe
        ? `تعذر إكمال الدخول داخل نافذة المعاينة بسبب قيود المتصفح (auth/internal-error)${detailTag}. جرّب فتح الموقع في تبويب جديد أو تعطيل مانع الإعلانات وحظر كوكيز الطرف الثالث.`
        : `تعذر إكمال الدخول عبر Google (auth/internal-error)${detailTag}. تأكد من السماح بالنوافذ المنبثقة والكوكيز وتعطيل مانع الإعلانات ثم أعد المحاولة.`;
    }
    if (isEn) {
      return isInIframe
        ? `Could not complete Google sign-in inside the embedded preview (auth/internal-error)${detailTag}. Please open the app in a new tab or allow third-party cookies.`
        : `Google sign-in failed (auth/internal-error)${detailTag}. Please allow pop-ups/cookies, disable ad blockers, and retry.`;
    }
    return isInIframe
      ? `Önizleme penceresindeki tarayıcı kısıtlaması nedeniyle Google girişi tamamlanamadı (auth/internal-error)${detailTag}. Lütfen siteyi yeni sekmede açın veya üçüncü taraf çerezlere izin verin.`
      : `Google ile giriş tamamlanamadı (auth/internal-error)${detailTag}. Lütfen açılır pencerelere/çerezlere izin verip tekrar deneyin.`;
  }

  const suffix = code ? ` (${code})` : '';
  if (isAr) return `فشل تسجيل الدخول بواسطة Google${suffix}. يرجى المحاولة لاحقاً.`;
  if (isEn) return `Google sign-in failed${suffix}. Please try again later.`;
  return `Google ile giriş başarısız${suffix}. Lütfen tekrar deneyin.`;
}

/**
 * Signs in a user using real Google Provider popup with real Firebase OAuth
 */
export async function signInWithGoogleAuth(): Promise<User> {
  const previousUid = auth.currentUser?.uid || null;
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const userCredential = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
    const firebaseUser = userCredential.user;
    const profile = await loadUserProfileByUid(firebaseUser.uid, firebaseUser);
    if (!profile) {
      throw new Error("Failed to initialize user profile from Google sign in.");
    }
    return profile;
  } catch (error: any) {
    // Recovery: if Firebase Auth authenticated the user in memory before browser storage
    // (localStorage/IndexedDB) threw QuotaExceededError / SecurityError (mapped to auth/internal-error)
    if (error?.code === 'auth/internal-error' && auth.currentUser && auth.currentUser.uid !== previousUid) {
      try {
        await setPersistence(auth, inMemoryPersistence).catch(() => {});
        const recoveredUser = auth.currentUser;
        const profile = await loadUserProfileByUid(recoveredUser.uid, recoveredUser);
        if (profile) {
          return profile;
        }
      } catch (_) {}
    }

    console.error("Firebase Google Sign-In error:", {
      code: error?.code,
      message: error?.message,
      customData: error?.customData,
    });
    throw error;
  }
}


/**
 * Signs in a user using real Apple OAuthProvider ('apple.com') popup with Firebase Auth
 */
export async function signInWithAppleAuth(): Promise<User> {
  try {
    const provider = new OAuthProvider('apple.com');
    provider.addScope('email');
    provider.addScope('name');
    const userCredential = await signInWithPopup(auth, provider);
    const firebaseUser = userCredential.user;
    const profile = await loadUserProfileByUid(firebaseUser.uid, firebaseUser);
    if (!profile) {
      throw new Error("Failed to initialize user profile from Apple sign in.");
    }
    return profile;
  } catch (error: any) {
    console.error("Firebase Apple Sign-In error:", error);
    throw error;
  }
}


/**
 * Saves or updates a user's cart in Firestore
 */
export async function saveCartToFirestore(userId: string, items: CartItem[]): Promise<void> {
  if (!userId || !auth.currentUser || auth.currentUser.uid !== userId) {
    return;
  }
  try {
    const cartRef = doc(db, CARTS_COL, userId);
    await setDoc(cartRef, cleanUndefined({ items: (items || []).slice(0, 200) }), { merge: true });
  } catch (error: any) {
    if (error?.code === 'permission-denied' || String(error?.message || '').includes('PERMISSION_DENIED')) {
      handleFirestoreError(error, OperationType.WRITE, `${CARTS_COL}/${userId}`);
    }
    console.error("Error saving cart to Firestore:", error);
    throw error;
  }
}


/**
 * Real-time listener for a user's cart (with resilient localStorage fallback on quota/offline errors)
 */
export function listenToUserCart(userId: string, onUpdate: (items: CartItem[]) => void) {
  if (isFirestoreQuotaExhaustedNow()) {
    try {
      const cached = localStorage.getItem('alaa_cart');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) onUpdate(parsed);
      }
    } catch {}
    return () => {};
  }
  try {
    const cartRef = doc(db, CARTS_COL, userId);
    return onSnapshot(cartRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        onUpdate(data.items || []);
      } else {
        onUpdate([]);
      }
    }, (error: any) => {
      if (isFirestoreQuotaError(error)) {
        warnFirestoreQuotaOnce('user-cart');
        try {
          const cached = localStorage.getItem('alaa_cart');
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed)) onUpdate(parsed);
          }
        } catch {}
      } else if (isFirestoreOfflineError(error)) {
        console.warn("Cart listener offline warning:", error.message);
      } else {
        console.error("Error listening to user's cart:", error);
      }
    });
  } catch (error) {
    console.error("Failed to setup user's cart listener:", error);
    return () => {};
  }
}


/**
 * Saves or updates a design request in Firestore
 */
export async function saveDesignRequestToFirestore(request: {
  id: string;
  userId: string;
  productId: string;
  productName: string;
  note: string;
  fileName?: string;
  fileUrl?: string;
  date: string;
}): Promise<void> {
  try {
    const requestRef = doc(db, "designRequests", request.id);
    await setDoc(requestRef, cleanUndefined(request), { merge: true });
  } catch (error) {
    console.error("Error saving design request to Firestore:", error);
    throw error;
  }
}


/**
 * Saves or updates an AI Assistant chat log in Firestore
 */
export async function saveChatLogToFirestore(chatLog: {
  id: string;
  userId: string;
  userName: string;
  userEmail?: string;
  userPhone?: string;
  lastMessage: string;
  updatedAt: string;
  messages: {
    id: string;
    text: string;
    sender: 'user' | 'ai';
    timestamp: string;
  }[];
}): Promise<void> {
  try {
    const chatRef = doc(db, "chatLogs", chatLog.id);
    await setDoc(chatRef, cleanUndefined(chatLog), { merge: true });
  } catch (error) {
    console.error("Error saving chat log to Firestore:", error);
    throw error;
  }
}


const PROMOTIONS_CACHE_KEY = 'alaa_promotions_cache_v1';
const PROMOTIONS_CACHE_TTL_MS = 10 * 60 * 1000;
let cachedPromotionsList: any[] | null = null;
let lastPromotionsSyncAt = 0;
let inFlightPromotionsSync: Promise<any[]> | null = null;
const promoSubscribers = new Set<(promos: any[]) => void>();

function readCachedPromotions(): any[] {
  if (cachedPromotionsList) return cachedPromotionsList;
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(PROMOTIONS_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          cachedPromotionsList = parsed;
          return parsed;
        }
      }
    } catch {}
  }
  return [];
}

function writeCachedPromotions(list: any[]): void {
  cachedPromotionsList = list;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(PROMOTIONS_CACHE_KEY, JSON.stringify(list.slice(0, 50)));
    } catch {}
  }
}

export function notifyPromotionsUpdatedLocally(updater: (prev: any[]) => any[]): void {
  const next = updater(readCachedPromotions());
  writeCachedPromotions(next);
  lastPromotionsSyncAt = Date.now();
  promoSubscribers.forEach((cb) => cb(next));
  void pushStorefrontMetaSnapshotToServer({ promotions: next });
}

async function fetchPromotionsCached(force = false): Promise<any[]> {
  const now = Date.now();
  if (!force && cachedPromotionsList && now - lastPromotionsSyncAt < PROMOTIONS_CACHE_TTL_MS) {
    return cachedPromotionsList;
  }
  if (inFlightPromotionsSync) {
    return inFlightPromotionsSync;
  }

  inFlightPromotionsSync = (async () => {
    try {
      // Layer 1: Shared server-side public cache (0 Firestore reads across all visitors)
      const serverMeta = await fetchStorefrontPublicCache(force);
      if (Array.isArray(serverMeta.promotions)) {
        const sortedServer = [...serverMeta.promotions].sort((a, b) =>
          String(b.scheduledTime || b.createdAt || '').localeCompare(String(a.scheduledTime || a.createdAt || ''))
        );
        writeCachedPromotions(sortedServer);
        lastPromotionsSyncAt = Date.now();
        promoSubscribers.forEach((cb) => cb(sortedServer));
        return sortedServer;
      }

      if (isFirestoreQuotaExhaustedNow()) {
        return readCachedPromotions();
      }

      // Layer 2: Bounded one-time Firestore fetch only if server cache is cold
      const q = query(collection(db, "promotions"), orderBy("createdAt", "desc"), limit(50));
      const snapshot = await getDocs(q);
      const list: any[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data());
      });
      const sorted = list.sort((a, b) => (b.scheduledTime || '').localeCompare(a.scheduledTime || ''));
      writeCachedPromotions(sorted);
      lastPromotionsSyncAt = Date.now();
      promoSubscribers.forEach((cb) => cb(sorted));
      void pushStorefrontMetaSnapshotToServer({ promotions: sorted });
      return sorted;
    } catch (error: any) {
      if (isFirestoreQuotaError(error)) {
        warnFirestoreQuotaOnce('promotions');
      } else if (isFirestoreOfflineError(error)) {
        console.warn("Promotions fetch offline warning:", error.message);
      } else {
        console.warn("Promotions fetch warning:", error?.code || error?.message || error);
      }
      return readCachedPromotions();
    } finally {
      inFlightPromotionsSync = null;
    }
  })();

  return inFlightPromotionsSync;
}

/**
 * Quota-efficient shared listener for promotional notifications (bounded cached fetch instead of repeated onSnapshot listeners)
 */
export function listenToPromoNotifications(
  onUpdate: (promos: any[]) => void,
  _onError?: (err: { code: string; message: string }) => void
) {
  let active = true;
  const wrapped = (list: any[]) => {
    if (active) onUpdate(list);
  };

  promoSubscribers.add(wrapped);

  const initial = readCachedPromotions();
  if (cachedPromotionsList !== null || isFirestoreQuotaExhaustedNow()) {
    wrapped(initial);
  }

  if (!isFirestoreQuotaExhaustedNow()) {
    fetchPromotionsCached().then((list) => {
      if (active) onUpdate(list);
    });
  }

  return () => {
    active = false;
    promoSubscribers.delete(wrapped);
  };
}

const isTestPromoNotification = (p: any): boolean => {
  if (!p) return true;
  const title = ((p.titleAr || '') + (p.titleTr || '') + (p.title || '')).toLowerCase();
  const body = ((p.bodyAr || '') + (p.bodyTr || '') + (p.body || '')).toLowerCase();
  return (
    title.includes('fcm test') ||
    title.includes('اختبار إشعار') ||
    title.includes('إشعار تجريبي') ||
    body.includes('fcm test') ||
    body.includes('إشعار تجريبي') ||
    body.includes('مطبعة علاء ريكلام للتأكد')
  );
};

/**
 * Lightweight badge counter for the Navbar notification bell ONLY.
 * Reuses the shared cached promotions fetch to avoid duplicate Firestore reads.
 */
export function listenToPromoNotificationBadge(
  options: { userEmail?: string | null; isAdmin?: boolean },
  onCountChange: (count: number) => void
) {
  let latestMeta: Array<{ id: string; scheduledTime?: string; targetUserEmail?: string }> = [];

  const computeAndEmit = () => {
    let dismissed: string[] = [];
    try {
      const saved = localStorage.getItem('alaa_dismissed_notifications');
      dismissed = saved ? JSON.parse(saved) : [];
    } catch {
      dismissed = [];
    }
    const dismissedSet = new Set(dismissed);
    const now = Date.now();
    const userEmailLower = options.userEmail?.toLowerCase() || '';

    let count = 0;
    for (const item of latestMeta) {
      if (dismissedSet.has(item.id)) continue;
      if (item.scheduledTime) {
        const ts = Date.parse(item.scheduledTime);
        if (!isNaN(ts) && ts > now) continue;
      }
      if (!options.isAdmin && item.targetUserEmail) {
        if (!userEmailLower || item.targetUserEmail.toLowerCase() !== userEmailLower) continue;
      }
      count++;
    }
    onCountChange(count);
  };

  const onDismissedChanged = () => computeAndEmit();
  if (typeof window !== 'undefined') {
    window.addEventListener('alaa-notifications-dismissed', onDismissedChanged);
  }

  const unsub = listenToPromoNotifications((promos) => {
    const meta: Array<{ id: string; scheduledTime?: string; targetUserEmail?: string }> = [];
    for (const d of promos.slice(0, 20)) {
      if (isTestPromoNotification(d)) continue;
      meta.push({
        id: d.id,
        scheduledTime: d.scheduledTime,
        targetUserEmail: d.targetUserEmail,
      });
    }
    latestMeta = meta;
    computeAndEmit();
  });

  return () => {
    unsub();
    if (typeof window !== 'undefined') {
      window.removeEventListener('alaa-notifications-dismissed', onDismissedChanged);
    }
  };
}


/**
 * Deletes a promotional notification by ID
 */
export async function deletePromoNotification(id: string): Promise<void> {
  try {
    const promoRef = doc(db, "promotions", id);
    await deleteDoc(promoRef);
    notifyPromotionsUpdatedLocally((prev) => prev.filter((p) => p?.id !== id));
  } catch (error) {
    console.error("Error deleting promotional notification:", error);
    throw error;
  }
}


/**
 * Clears/Deletes multiple promotional notifications or all if ids array is not provided
 */
export async function clearAllPromoNotifications(ids?: string[]): Promise<void> {
  try {
    if (ids && ids.length > 0) {
      for (let i = 0; i < ids.length; i += 200) {
        const chunk = ids.slice(i, i + 200);
        const batch = writeBatch(db);
        chunk.forEach(id => {
          batch.delete(doc(db, "promotions", id));
        });
        await batch.commit();
      }
      return;
    }
    const snap = await getDocs(collection(db, "promotions"));
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 200) {
      const chunk = docs.slice(i, i + 200);
      const batch = writeBatch(db);
      chunk.forEach(d => {
        batch.delete(d.ref);
      });
      await batch.commit();
    }
  } catch (error) {
    console.error("Error clearing promotional notifications:", error);
    throw error;
  }
}


/**
 * Saves a product review to Firestore.
 */
export interface StoredProductReview {
  id: string;
  productId: string;
  userId: string;
  name: string;
  rating: number;
  comment: string;
  date: string;
  role?: string;
  serviceName?: string;
  city?: string;
  image?: string;
  moderationStatus?: 'pending' | 'approved' | 'rejected';
}


/**
 * Saves an authentic customer review (product or general store testimonial) to Firestore.
 * New customer reviews start as 'pending' and notify the store admin before going live.
 */
export async function saveReviewToFirestore(review: StoredProductReview): Promise<void> {
  try {
    const currentUid = auth.currentUser?.uid;
    if (!currentUid) {
      throw new Error('Authentication required to publish a review.');
    }

    const sanitizedRating = Math.min(5, Math.max(1, Math.round(Number(review.rating) || 5)));
    const moderationStatus: 'pending' | 'approved' | 'rejected' = review.moderationStatus || 'pending';
    const payload: Record<string, any> = {
      id: String(review.id || `rev_${Date.now()}`).slice(0, 120),
      productId: String(review.productId || 'STORE_GENERAL').slice(0, 120),
      userId: currentUid,
      name: String(review.name || 'عميل علاء ريكلام').trim().slice(0, 120),
      rating: sanitizedRating,
      comment: String(review.comment || '').trim().slice(0, 1500),
      date: String(review.date || new Date().toISOString().split('T')[0]).slice(0, 40),
      moderationStatus,
    };

    if (review.role && review.role.trim()) {
      payload.role = review.role.trim().slice(0, 140);
    }
    if (review.serviceName && review.serviceName.trim()) {
      payload.serviceName = review.serviceName.trim().slice(0, 160);
    }
    if (review.city && review.city.trim()) {
      payload.city = review.city.trim().slice(0, 80);
    }
    if (review.image && review.image.trim() && review.image.length < 400000) {
      payload.image = review.image.trim();
    }

    const reviewRef = doc(db, "productReviews", payload.id);
    await setDoc(reviewRef, cleanUndefined(payload), { merge: true });

    // Broadcast new review to shared cache (storefront filters pending out, admin CMS sees pending immediately)
    const savedReview = payload as unknown as StoredProductReview;
    const prevList = Array.isArray(cachedStoreReviews) ? cachedStoreReviews : [];
    const nextList = [savedReview, ...prevList.filter((r) => r.id !== savedReview.id)].slice(0, 100);
    cachedStoreReviews = nextList;
    hasStoreReviewsSynced = true;
    try {
      localStorage.setItem('alaa_store_reviews_cache', JSON.stringify(nextList));
    } catch {}
    storeReviewsSubscribers.forEach((cb) => cb(nextList));
    void pushStorefrontMetaSnapshotToServer({ storeReviews: nextList });

    // Trigger instant admin notification (in-app + Telegram) when review awaits moderation
    if (moderationStatus === 'pending' && auth.currentUser) {
      try {
        const idToken = await auth.currentUser.getIdToken();
        void fetch('/api/notify-review-pending', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            reviewId: payload.id,
            name: payload.name,
            rating: sanitizedRating,
            comment: payload.comment,
            serviceName: payload.serviceName || '',
            productId: payload.productId,
          }),
        }).catch(() => {});
      } catch {
        // non-blocking notification
      }
    }
  } catch (error) {
    console.error("Error saving review to Firestore:", error);
    throw error;
  }
}


/**
 * Zero-quota listener for approved product reviews on a specific product:
 * Filters directly from the shared server-cached `listenToAllStoreReviews` pool (0 Firestore reads).
 */
export function listenToProductReviews(productId: string, onUpdate: (reviews: StoredProductReview[]) => void) {
  try {
    const cleanPid = String(productId || '').trim();
    return listenToAllStoreReviews((allReviews) => {
      const filtered = (allReviews || [])
        .filter(
          (d) =>
            d &&
            d.comment &&
            d.moderationStatus !== 'pending' &&
            d.moderationStatus !== 'rejected' &&
            String(d.productId || '').trim() === cleanPid
        )
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      onUpdate(filtered);
    });
  } catch (error) {
    console.error("Failed to setup product reviews listener:", error);
    onUpdate([]);
    return () => {};
  }
}


export type ReviewReportReason = 'spam' | 'offensive' | 'misleading' | 'inappropriate' | 'other';


const VALID_REPORT_REASONS = new Set<ReviewReportReason>(['spam', 'offensive', 'misleading', 'inappropriate', 'other']);


/**
 * Submits a user moderation report for a product review.
 * Routes through rate-limited backend API first, falling back to hardened Firestore rules if preview server lacks Admin DB.
 */
export async function submitReviewReport(input: {
  reviewId: string;
  productId: string;
  reviewerName?: string;
  reviewSnippet?: string;
  reason: ReviewReportReason;
  details?: string;
}): Promise<{ id: string }> {
  const safeReason: ReviewReportReason = VALID_REPORT_REASONS.has(input.reason) ? input.reason : 'other';
  const reportId = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const payload = {
    reviewId: String(input.reviewId || 'unknown').trim().slice(0, 128),
    productId: String(input.productId || 'STORE_GENERAL').trim().slice(0, 128),
    reviewerName: String(input.reviewerName || '').trim().slice(0, 120),
    reviewSnippet: String(input.reviewSnippet || '').trim().slice(0, 400),
    reason: safeReason,
    details: String(input.details || '').trim().slice(0, 500),
    reporterUid: auth.currentUser?.uid || null,
    status: 'open' as const,
    createdAt: new Date().toISOString().slice(0, 64),
  };

  let persistedByServer = false;
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (auth.currentUser) {
      try {
        const token = await auth.currentUser.getIdToken();
        if (token) headers['Authorization'] = `Bearer ${token}`;
      } catch {}
    }
    const resp = await fetch('/api/reviews/report', {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...payload, reportId }),
    });
    if (resp.status === 429) {
      throw new Error('RATE_LIMITED');
    }
    if (resp.ok) {
      const json = await resp.json().catch(() => ({}));
      if (json?.persisted) {
        persistedByServer = true;
      }
    }
  } catch (err: any) {
    if (err?.message === 'RATE_LIMITED') throw err;
  }

  if (!persistedByServer) {
    await setDoc(doc(db, 'review_reports', reportId), cleanUndefined(payload));
  }

  return { id: reportId };
}


const storeReviewsSubscribers = new Set<(reviews: StoredProductReview[]) => void>();
let sharedStoreReviewsUnsub: (() => void) | null = null;
let cachedStoreReviews: StoredProductReview[] | null = null;
let storeReviewsSyncInFlight = false;
let hasStoreReviewsSynced = false;

export function broadcastStoreReviewsUpdatedLocally(nextList: StoredProductReview[]) {
  const sorted = [...nextList].sort(
    (a, b) => (b.date || '').localeCompare(a.date || '') || (b.id || '').localeCompare(a.id || '')
  );
  cachedStoreReviews = sorted;
  hasStoreReviewsSynced = true;
  try {
    localStorage.setItem('alaa_store_reviews_cache', JSON.stringify(sorted));
  } catch {}
  storeReviewsSubscribers.forEach((cb) => cb(sorted));
  void pushStorefrontMetaSnapshotToServer({ storeReviews: sorted });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('rating-updated'));
  }
}

/**
 * Shared singleton zero-quota listener for ALL authentic customer reviews across the store & products.
 * Powers both the homepage Testimonials section and live product ratings across the catalog.
 */
export function listenToAllStoreReviews(
  onUpdate: (reviews: StoredProductReview[]) => void,
  maxCount: number = 80
) {
    try {
      if (cachedStoreReviews) {
        onUpdate(cachedStoreReviews);
      } else if (typeof localStorage !== 'undefined') {
        try {
          const raw = localStorage.getItem('alaa_store_reviews_cache');
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) {
              cachedStoreReviews = parsed;
              onUpdate(parsed);
            }
          }
        } catch {}
      }

      storeReviewsSubscribers.add(onUpdate);

      if (!hasStoreReviewsSynced && !storeReviewsSyncInFlight) {
        storeReviewsSyncInFlight = true;
        (async () => {
          try {
            // Layer 1: Shared server cache (0 Firestore reads across all visitors)
            const serverMeta = await fetchStorefrontPublicCache(false);
            if (Array.isArray(serverMeta.storeReviews)) {
              const list = serverMeta.storeReviews.filter(
                (d) => d && typeof d.rating === 'number' && d.rating >= 1 && d.rating <= 5
              );
              cachedStoreReviews = list;
              hasStoreReviewsSynced = true;
              try {
                localStorage.setItem('alaa_store_reviews_cache', JSON.stringify(list));
              } catch {}
              storeReviewsSubscribers.forEach((cb) => cb(list));
              return;
            }

            if (isFirestoreQuotaExhaustedNow()) {
              storeReviewsSubscribers.forEach((cb) => cb(cachedStoreReviews || []));
              return;
            }

            // Layer 2: Single bounded one-time getDocs only if server cache is cold
            const q = query(collection(db, "productReviews"), limit(Math.min(maxCount, 80)));
            const snapshot = await getDocs(q);
            const list: StoredProductReview[] = [];
            snapshot.forEach((docSnap) => {
              const d = docSnap.data() as StoredProductReview;
              if (d && typeof d.rating === 'number' && d.rating >= 1 && d.rating <= 5) {
                list.push({ ...d, id: d.id || docSnap.id });
              }
            });
            list.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.id || '').localeCompare(a.id || ''));
            cachedStoreReviews = list;
            hasStoreReviewsSynced = true;
            try {
              localStorage.setItem('alaa_store_reviews_cache', JSON.stringify(list));
            } catch {}
            storeReviewsSubscribers.forEach((cb) => cb(list));
            void pushStorefrontMetaSnapshotToServer({ storeReviews: list });
          } catch (error: any) {
            if (isFirestoreQuotaError(error)) {
              warnFirestoreQuotaOnce('all-store-reviews');
              storeReviewsSubscribers.forEach((cb) => cb(cachedStoreReviews || []));
            } else if (isFirestoreOfflineError(error)) {
              console.warn("All-store reviews fetch offline warning:", error.message);
            } else {
              console.warn("Error loading all-store reviews:", error);
            }
          } finally {
            storeReviewsSyncInFlight = false;
          }
        })();
      }

      return () => {
        storeReviewsSubscribers.delete(onUpdate);
        if (storeReviewsSubscribers.size === 0 && sharedStoreReviewsUnsub) {
          sharedStoreReviewsUnsub();
          sharedStoreReviewsUnsub = null;
        }
      };
    } catch (error) {
      console.error("Failed to setup all-store reviews listener:", error);
      return () => {};
    }
  }


/**
 * Saves a support chat message to Firestore.
 */
export async function saveSupportMessage(msg: SupportMessage): Promise<void> {
  try {
    const currentUid = auth.currentUser?.uid;
    const finalMsg: SupportMessage = {
      ...msg,
      userId: msg.userId || currentUid || ''
    };
    const msgRef = doc(db, "support_messages", finalMsg.id);
    await setDoc(msgRef, cleanUndefined(finalMsg), { merge: true });
  } catch (error) {
    console.error("Error saving support message:", error);
    throw error;
  }
}


/**
 * Listens to support messages for a specific user.
 * Queries by userId with bounded limit so regular users satisfy Firestore security rules & quota limits.
 */
export function listenToSupportMessages(
  userId: string,
  onUpdate: (msgs: SupportMessage[]) => void,
  onError?: (err: { code: string; message: string }) => void
) {
  const cacheKey = `alaa_support_msgs_cache_${userId}`;
  if (isFirestoreQuotaExhaustedNow()) {
    try {
      const cached = localStorage.getItem(cacheKey);
      onUpdate(cached ? JSON.parse(cached) : []);
    } catch {
      onUpdate([]);
    }
    return () => {};
  }
  try {
    const q = query(collection(db, "support_messages"), where("userId", "==", userId), limit(100));
    return onSnapshot(q, (snapshot) => {
      const list: SupportMessage[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as SupportMessage;
        list.push(data);
      });
      const sorted = list.sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''));
      try {
        localStorage.setItem(cacheKey, JSON.stringify(sorted));
      } catch {}
      onUpdate(sorted);
    }, (error: any) => {
      if (isFirestoreQuotaError(error)) {
        warnFirestoreQuotaOnce('user-support-messages');
        try {
          const cached = localStorage.getItem(cacheKey);
          onUpdate(cached ? JSON.parse(cached) : []);
        } catch {
          onUpdate([]);
        }
        return;
      }
      if (isFirestoreOfflineError(error)) {
        console.warn("User support messages listener offline warning:", error.message);
        return;
      }
      console.error("Error listening to user support messages:", error);
      onError?.({ code: error?.code || 'unknown', message: error?.message || String(error) });
    });
  } catch (error: any) {
    console.error("Failed to setup user support messages listener:", error);
    onError?.({ code: error?.code || 'unknown', message: error?.message || String(error) });
    return () => {};
  }
}

/**
 * Lightweight real-time listener for unread support message count ONLY.
 * Emits only a single integer without storing message bodies in Navbar state.
 */
export function listenToUnreadSupportCount(
  userId: string,
  onCountChange: (count: number) => void
) {
  if (!userId || isFirestoreQuotaExhaustedNow()) {
    onCountChange(0);
    return () => {};
  }
  try {
    const q = query(collection(db, "support_messages"), where("userId", "==", userId), limit(30));
    return onSnapshot(q, (snapshot) => {
      let unread = 0;
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (data.recipientId === userId && data.read === false) {
          unread++;
        }
      });
      onCountChange(unread);
    }, (error: any) => {
      if (isFirestoreQuotaError(error)) {
        warnFirestoreQuotaOnce('unread-support-count');
      } else if (!isFirestoreOfflineError(error)) {
        console.warn("Lightweight support badge listener error:", error?.code || error?.message);
      }
    });
  } catch (error) {
    console.warn("Failed to setup unread support count listener:", error);
    return () => {};
  }
}


/**
 * Saves a user's favorites list to Firestore
 */
export async function saveFavoritesToFirestore(userId: string, productIds: string[]): Promise<void> {
  if (!userId || !auth.currentUser || auth.currentUser.uid !== userId) {
    return;
  }
  try {
    const favRef = doc(db, "favorites", userId);
    await setDoc(favRef, { productIds: (productIds || []).slice(0, 500) }, { merge: true });
  } catch (error: any) {
    if (error?.code === 'permission-denied' || String(error?.message || '').includes('PERMISSION_DENIED')) {
      handleFirestoreError(error, OperationType.WRITE, `favorites/${userId}`);
    }
    console.error("Error saving favorites to Firestore:", error);
    throw error;
  }
}


/**
 * Listens to a user's favorites list in real-time from Firestore
 */
export function listenToUserFavorites(userId: string, onUpdate: (productIds: string[]) => void) {
  if (isFirestoreQuotaExhaustedNow()) {
    try {
      const cached = localStorage.getItem('alaa_favorites');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) onUpdate(parsed);
      }
    } catch {}
    return () => {};
  }
  try {
    const favRef = doc(db, "favorites", userId);
    return onSnapshot(favRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        onUpdate(data.productIds || []);
      } else {
        onUpdate([]);
      }
    }, (error: any) => {
      if (isFirestoreQuotaError(error)) {
        warnFirestoreQuotaOnce('user-favorites');
        try {
          const cached = localStorage.getItem('alaa_favorites');
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed)) onUpdate(parsed);
          }
        } catch {}
      } else if (isFirestoreOfflineError(error)) {
        console.warn("Favorites listener offline warning:", error.message);
      } else {
        console.error("Error listening to user's favorites:", error);
      }
    });
  } catch (error) {
    console.error("Failed to setup user's favorites listener:", error);
    return () => {};
  }
}


/**
 * Synchronizes and caches the product database from Firestore.
 * If Firestore doesn't contain any products, it seeds them from the INITIAL constants.
 * It then mutates PRODUCTS_DB with the live, fetched values.
 */
const RESILIENT_PRODUCTS_CACHE_KEY = 'alaa_products_resilient_cache_v2';


const SENSITIVE_PRODUCT_FINANCIAL_KEYS = [
  'costPriceTRY',
  'costPriceUSD',
  'supplier',
  'supplier1Name',
  'supplier1CostTRY',
  'supplier2Name',
  'supplier2CostTRY',
  'supplier3Name',
  'supplier3CostTRY',
  'supplierToramanCostTRY',
  'supplierTurmatsanCostTRY',
  'supplierSentezCostTRY',
  'supplierVinilturkCostTRY',
  'supplierVinilturkCostUSD',
  'supplierPrestijCostTRY',
  'supplierPrestijCostUSD',
  'supplierTeknobaskiCostTRY',
  'supplierTeknobaskiCostUSD',
  'supplierRifCostTRY',
  'supplierRifCostUSD',
  'internalNotes'
] as const;


/**
 * Splits a product object into public storefront data and private financial/supplier data.
 */
export function splitProductPublicAndPrivate(product: Product): {
  publicProduct: Product;
  privateFinancials: Record<string, any> | null;
} {
  const publicCopy: Record<string, any> = { ...product };
  const privateData: Record<string, any> = {};
  let hasPrivate = false;

  for (const key of SENSITIVE_PRODUCT_FINANCIAL_KEYS) {
    if (publicCopy[key] !== undefined) {
      privateData[key] = publicCopy[key];
      delete publicCopy[key];
      hasPrivate = true;
    }
  }

  return {
    publicProduct: cleanUndefined(publicCopy as Product),
    privateFinancials: hasPrivate ? cleanUndefined({ ...privateData, updatedAt: new Date().toISOString() }) : null
  };
}


const STATIC_SAMPLE_IMAGES_BY_ID: Record<string, string> = {
  'ROLLUP': '/assets/products/rollup_alaa_sample.jpg',
  'ROLLUP-SERIES': '/assets/products/rollup_alaa_sample.jpg',
};

/**
 * Merges static baseline products with live Firestore products without duplicating ID/SKU pairs.
 */
function mergeStaticAndLiveProducts(liveProducts: Product[]): Product[] {
  const productById = new Map<string, Product>();
  const skuToCanonicalId = new Map<string, string>();

  // Seed baseline static products (including the user's O-SEK business card product)
  INITIAL_STATIC_PRODUCTS.forEach((p) => {
    if (!p) return;
    const canonicalId = String(p.id).trim();
    if (!canonicalId) return;
    productById.set(canonicalId, { ...p });
    skuToCanonicalId.set(canonicalId, canonicalId);
    if (p.sku) {
      skuToCanonicalId.set(String(p.sku).trim(), canonicalId);
      const primarySku = String(p.sku).split('/')[0]?.trim();
      if (primarySku) skuToCanonicalId.set(primarySku, canonicalId);
    }
  });

  // Overlay live Firestore products
  liveProducts.forEach((p) => {
    if (!p) return;
    const rawKey = String(p.id || p.sku || '').trim();
    if (!rawKey) return;
    const canonicalId = skuToCanonicalId.get(rawKey) || (p.sku && skuToCanonicalId.get(String(p.sku).trim())) || rawKey;

    const existingStatic = productById.get(canonicalId);
    const mergedItem: Product = {
      ...(existingStatic || {}),
      ...p,
      id: canonicalId
    };

    const sampleOverride =
      STATIC_SAMPLE_IMAGES_BY_ID[canonicalId] ||
      STATIC_SAMPLE_IMAGES_BY_ID[rawKey] ||
      (p.sku ? STATIC_SAMPLE_IMAGES_BY_ID[String(p.sku).trim()] : undefined);

    if (sampleOverride && isPlaceholderImage(mergedItem.image)) {
      mergedItem.image = sampleOverride;
      if (!Array.isArray(mergedItem.images) || mergedItem.images.every((img) => isPlaceholderImage(img))) {
        mergedItem.images = [sampleOverride];
      }
    } else if (
      existingStatic?.image &&
      !isPlaceholderImage(existingStatic.image) &&
      isPlaceholderImage(p.image)
    ) {
      mergedItem.image = existingStatic.image;
    }

    if (mergedItem.catId === 25) mergedItem.catId = 24;

    productById.set(canonicalId, mergedItem);
    if (mergedItem.sku) {
      skuToCanonicalId.set(String(mergedItem.sku).trim(), canonicalId);
    }
  });

  const mergedList = Array.from(productById.values()).map((item) => {
    const studioPhoto = resolveBrandedCatalogPhoto(item);
    const alaaHousePhoto = resolveAlaaHouseSamplePhoto(item);
    let primaryImg = item.image;
    if (isPlaceholderImage(primaryImg) && studioPhoto) {
      primaryImg = studioPhoto;
    }

    const existingRealImages = Array.isArray(item.images)
      ? item.images.filter((img) => img && !isPlaceholderImage(img))
      : [];
    const combinedImages: string[] = [];
    if (primaryImg && !isPlaceholderImage(primaryImg)) {
      combinedImages.push(primaryImg);
    }
    for (const img of existingRealImages) {
      if (!combinedImages.includes(img)) combinedImages.push(img);
    }
    if (alaaHousePhoto && !isPlaceholderImage(alaaHousePhoto) && !combinedImages.includes(alaaHousePhoto)) {
      combinedImages.push(alaaHousePhoto);
    }

    if (primaryImg !== item.image || combinedImages.length !== existingRealImages.length) {
      return {
        ...item,
        ...(primaryImg ? { image: primaryImg } : {}),
        ...(combinedImages.length > 0 ? { images: combinedImages } : {}),
      };
    }
    return item;
  });
  mergedList.sort((a, b) => {
    const orderA = typeof a.sortOrder === 'number' ? a.sortOrder : 999999;
    const orderB = typeof b.sortOrder === 'number' ? b.sortOrder : 999999;
    if (orderA !== orderB) return orderA - orderB;
    return (a.catId || 0) - (b.catId || 0);
  });

  // Keep full product catalog strictly in RAM (PRODUCTS_DB) to prevent localStorage QuotaExceededError.
  // Proactively remove legacy oversized product dumps if present from older sessions.
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(RESILIENT_PRODUCTS_CACHE_KEY);
      localStorage.removeItem('alaa_cached_products');
    } catch (_) {}
  }

  return mergedList;
}


const productsSubscribers = new Set<(products: Product[]) => void>();
const PRODUCTS_CACHE_TTL_MS = 15 * 60 * 1000; // 15-minute in-memory TTL to protect Firestore daily read quota
let lastProductsSyncedAt = 0;
let productsSyncInFlight: Promise<Product[]> | null = null;
let hasProductsSnapshotArrived = false;
let hasAttemptedIdbHydration = false;

function broadcastProductsUpdate(list: Product[], persistToIdb = true) {
  PRODUCTS_DB.length = 0;
  PRODUCTS_DB.push(...list);
  productsSubscribers.forEach((cb) => cb([...PRODUCTS_DB]));
  if (persistToIdb && list.length > 0) {
    void saveProductsToIdb(list);
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('alaa-products-synced'));
  }
}

export async function pushCatalogUpsertToServer(updatedProducts: Product[]): Promise<void> {
  if (typeof window === 'undefined' || !Array.isArray(updatedProducts) || updatedProducts.length === 0) return;
  try {
    const user = auth.currentUser;
    if (!user) return;
    const token = await user.getIdToken();
    if (!token) return;
    const publicProducts = updatedProducts.map((p) => splitProductPublicAndPrivate(p).publicProduct);
    await fetch('/api/products/cache-upsert', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ products: publicProducts }),
    }).catch(() => {});
  } catch {
    // Non-fatal
  }
}

export async function pushCatalogRemoveToServer(productId: string): Promise<void> {
  if (typeof window === 'undefined' || !productId) return;
  try {
    const user = auth.currentUser;
    if (!user) return;
    const token = await user.getIdToken();
    if (!token) return;
    await fetch('/api/products/cache-remove', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ productId }),
    }).catch(() => {});
  } catch {
    // Non-fatal
  }
}

export async function pushCatalogSnapshotToServer(products: Product[]): Promise<void> {
  if (typeof window === 'undefined' || !Array.isArray(products) || products.length === 0) return;
  try {
    const user = auth.currentUser;
    if (!user) return;
    const token = await user.getIdToken();
    if (!token) return;
    const publicProducts = products.map((p) => splitProductPublicAndPrivate(p).publicProduct);
    await fetch('/api/products/cache-snapshot', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ products: publicProducts }),
    }).catch(() => {});
  } catch {
    // Non-fatal: only staff/admin roles are authorized to update server snapshot
  }
}

function getFallbackStaticCatalog(): Product[] {
  if (PRODUCTS_DB.length > 0) return [...PRODUCTS_DB];
  return mergeStaticAndLiveProducts([]);
}

/**
 * Updates the in-memory product catalog, IndexedDB cache, server cache snapshot, and UI subscribers immediately.
 */
export function notifyLocalProductsUpserted(updatedProducts: Product[]) {
  if (!Array.isArray(updatedProducts) || updatedProducts.length === 0) return;
  const base = PRODUCTS_DB.length > 0 ? [...PRODUCTS_DB] : mergeStaticAndLiveProducts([]);
  const byId = new Map<string, Product>();
  base.forEach((p) => {
    if (p?.id) byId.set(String(p.id).trim(), p);
  });
  updatedProducts.forEach((p) => {
    if (!p) return;
    const id = String(p.id || p.sku || '').trim();
    if (!id) return;
    const prev = byId.get(id);
    byId.set(id, { ...(prev || {}), ...p, id });
  });
  const nextList = Array.from(byId.values()).sort((a, b) => {
    const orderA = typeof a.sortOrder === 'number' ? a.sortOrder : 999999;
    const orderB = typeof b.sortOrder === 'number' ? b.sortOrder : 999999;
    if (orderA !== orderB) return orderA - orderB;
    return (a.catId || 0) - (b.catId || 0);
  });
  hasProductsSnapshotArrived = true;
  lastProductsSyncedAt = Date.now();
  broadcastProductsUpdate(nextList, true);
  // Use lightweight delta upsert (few KB, instant) instead of pushing the entire 3MB snapshot
  void pushCatalogUpsertToServer(updatedProducts);
}

export function notifyLocalProductRemoved(productId: string) {
  const cleanId = String(productId || '').trim();
  if (!cleanId) return;
  const base = PRODUCTS_DB.length > 0 ? [...PRODUCTS_DB] : mergeStaticAndLiveProducts([]);
  const nextList = base.filter((p) => String(p.id).trim() !== cleanId);
  broadcastProductsUpdate(nextList, true);
  void pushCatalogRemoveToServer(cleanId);
}

async function hydrateFromIdbOnce(): Promise<Product[]> {
  if (PRODUCTS_DB.length > 0) return PRODUCTS_DB;
  if (hasAttemptedIdbHydration) return PRODUCTS_DB;
  hasAttemptedIdbHydration = true;
  try {
    const cached = await loadProductsFromIdb();
    if (cached && cached.products.length > 0 && PRODUCTS_DB.length === 0) {
      const merged = mergeStaticAndLiveProducts(cached.products);
      broadcastProductsUpdate(merged, false);
      return PRODUCTS_DB;
    }
  } catch {}
  return PRODUCTS_DB;
}

async function fetchCatalogFromServerCache(forceRefresh = false): Promise<Product[]> {
  if (typeof window === 'undefined') return [];
  try {
    const url = forceRefresh
      ? `/api/products/catalog?force=1&_t=${Date.now()}`
      : `/api/products/catalog?_t=${Date.now()}`;
    const resp = await fetch(url, { method: 'GET', cache: 'no-store' });
    if (!resp.ok) return [];
    const data = await resp.json().catch(() => null);
    if (data && Array.isArray(data.products) && data.products.length > 0) {
      return data.products as Product[];
    }
  } catch {}
  return [];
}

/**
 * Synchronizes and caches the product database using a 3-layer zero-quota waterfall:
 * 1) Browser IndexedDB instant hydration (0 Firestore reads)
 * 2) Shared Server-Side Cached Catalog (`GET /api/products/catalog` — 0 Firestore reads for visitors)
 * 3) Bounded client-side Firestore `getDocs(limit(500))` only if server cache is empty & quota allows
 * 4) Emergency read-only Google Sheets recovery if saved sheet URL exists and Firestore quota is exhausted
 */
export async function syncProductsFromFirestore(forceRefresh = false): Promise<Product[]> {
  const now = Date.now();
  if (!forceRefresh && hasProductsSnapshotArrived && PRODUCTS_DB.length > 0 && now - lastProductsSyncedAt < PRODUCTS_CACHE_TTL_MS) {
    return PRODUCTS_DB;
  }

  if (productsSyncInFlight) {
    return productsSyncInFlight;
  }

  productsSyncInFlight = (async () => {
    try {
      // Layer 1: Instant IndexedDB hydration so UI never flashes empty on reload
      await hydrateFromIdbOnce();

      // Layer 2: Shared server-side cached catalog (RAM + persistent disk snapshot, 0 visitor Firestore reads)
      const serverProducts = await fetchCatalogFromServerCache(forceRefresh);
      if (serverProducts.length > 0) {
        const mergedList = mergeStaticAndLiveProducts(serverProducts);
        lastProductsSyncedAt = Date.now();
        hasProductsSnapshotArrived = true;
        broadcastProductsUpdate(mergedList, true);
        return PRODUCTS_DB;
      }

      // Layer 3: Direct bounded Firestore fetch ONLY if server cache is empty and not in quota cooldown
      if (!isFirestoreQuotaExhaustedNow()) {
        try {
          const productsQuery = query(collection(db, "products"), limit(500));
          const snapshot = await getDocs(productsQuery);
          lastProductsSyncedAt = Date.now();
          hasProductsSnapshotArrived = true;

          if (!snapshot.empty) {
            const liveProducts: Product[] = [];
            snapshot.forEach((docSnap) => {
              liveProducts.push({ id: docSnap.id, ...(docSnap.data() as Product) });
            });
            const mergedList = mergeStaticAndLiveProducts(liveProducts);
            broadcastProductsUpdate(mergedList, true);
            // Warm server RAM + disk snapshot so ALL future visitors get 0-read instant catalog!
            void pushCatalogSnapshotToServer(mergedList);
            return PRODUCTS_DB;
          }
        } catch (error: any) {
          if (isFirestoreQuotaError(error)) {
            warnFirestoreQuotaOnce('products');
          } else if (!isFirestoreOfflineError(error)) {
            console.warn("Products Firestore sync fallback:", error?.message || error);
          }
        }
      } else {
        warnFirestoreQuotaOnce('products');
      }

      // Layer 4: If still 0 products, try read-only emergency recovery from saved Google Sheet URL (0 Firestore reads/writes)
      if (PRODUCTS_DB.length === 0 && typeof localStorage !== 'undefined') {
        const savedSheetUrl = (localStorage.getItem('alaa_last_google_sheet_url') || '').trim();
        if (savedSheetUrl && !savedSheetUrl.includes('1bQvsUq_bCHiv1hv8Oks5DbTt13vjLkKVaIjJQ1Rkg0s')) {
          try {
            const { syncAndApplyGoogleSheet } = await import('./utils/excelProductSync');
            const sheetRes = await syncAndApplyGoogleSheet(savedSheetUrl, [], false);
            if (sheetRes.success && PRODUCTS_DB.length > 0) {
              hasProductsSnapshotArrived = true;
              lastProductsSyncedAt = Date.now();
              broadcastProductsUpdate([...PRODUCTS_DB], true);
              void pushCatalogSnapshotToServer([...PRODUCTS_DB]);
              return PRODUCTS_DB;
            }
          } catch {}
        }
      }

      // Preserve any already-hydrated IndexedDB/in-memory products instead of wiping them
      const fallbackList = getFallbackStaticCatalog();
      hasProductsSnapshotArrived = true;
      lastProductsSyncedAt = Date.now();
      broadcastProductsUpdate(fallbackList, false);
      return PRODUCTS_DB;
    } finally {
      productsSyncInFlight = null;
    }
  })();

  return productsSyncInFlight;
}

/**
 * Shared singleton subscription for the products collection.
 * Hydrates instantly from IndexedDB + server-cached catalog (`GET /api/products/catalog`)
 * to cut daily Firestore read units by >99% and keep the storefront populated even if quota is reached.
 */
export function listenToProducts(onUpdate: (products: Product[]) => void) {
  try {
    const initialList = getFallbackStaticCatalog();
    if (PRODUCTS_DB.length === 0 && initialList.length > 0) {
      PRODUCTS_DB.push(...initialList);
    }
    onUpdate([...PRODUCTS_DB]);

    productsSubscribers.add(onUpdate);
    void syncProductsFromFirestore(false);

    return () => {
      productsSubscribers.delete(onUpdate);
    };
  } catch (error) {
    console.warn("Fallback to cached products catalog:", error);
    onUpdate(getFallbackStaticCatalog());
    return () => {};
  }
}


/**
 * Uploads a file (Logo, Profile Pic, Invoice Attachment) to Cloudinary securely.
 */
export async function uploadFileToStorage(file: File, folder: string, filename: string): Promise<string> {
  try {
    return await uploadToCloudinary(file, { folder, filename });
  } catch (error) {
    console.error("Error uploading file to storage:", error);
    throw error;
  }
}


/**
 * Saves or updates a product in Firestore while isolating sensitive cost/supplier fields
 * into the protected subcollection `/products/{id}/private_financials/costs`.
 */
export function toSafeFirestoreDocId(rawId: string): string {
  const trimmed = String(rawId || '').trim();
  if (!trimmed) return `PRD-${Date.now()}`;
  return trimmed
    .replace(/#/g, 'HASH-')
    .replace(/\s*\/\s*/g, '-')
    .replace(/[\/]+/g, '-')
    .replace(/-+/g, '-');
}


export async function saveProductToFirestore(product: Product): Promise<void> {
  try {
    const safeId = toSafeFirestoreDocId(product.id || product.sku || '');
    const normalizedProduct: Product = { ...product, id: safeId };
    const { publicProduct, privateFinancials } = splitProductPublicAndPrivate(normalizedProduct);
    const productRef = doc(db, "products", safeId);
    await setDoc(productRef, publicProduct, { merge: true });

    if (privateFinancials) {
      try {
        const privRef = doc(db, "products", safeId, "private_financials", "costs");
        await setDoc(privRef, privateFinancials, { merge: true });
      } catch (privErr) {
        // Non-finance staff (e.g., sales/content_manager) may not have write access to private_financials
        console.warn("Skipped writing private financials (requires Super Admin or Finance role):", privErr);
      }
    }
    notifyLocalProductsUpserted([normalizedProduct]);
    // Await lightweight server cache sync so an immediate page refresh (F5) ALWAYS displays the saved product!
    await pushCatalogUpsertToServer([normalizedProduct]);
  } catch (error) {
    console.error("Error saving product to Firestore:", error);
    throw error;
  }
}


// 🔐 Admin-only in-memory cache for `/products/{id}/private_financials/costs`
// Strictly kept in RAM (never written to public snapshots or unauthenticated caches).
const adminPrivateFinancialsCache = new Map<string, Record<string, any>>();
let adminPrivateFinancialsHydratedAt = 0;
let adminPrivateFinancialsInFlight: Promise<Map<string, Record<string, any>>> | null = null;
const ADMIN_PRIVATE_FINANCIALS_TTL_MS = 5 * 60 * 1000;

function extractPrivateFinancialFields(data: Record<string, any> | undefined): Record<string, any> | null {
  if (!data || typeof data !== 'object') return null;
  const extracted: Record<string, any> = {};
  let hasAny = false;
  for (const key of SENSITIVE_PRODUCT_FINANCIAL_KEYS) {
    if (data[key] !== undefined && data[key] !== null && data[key] !== '') {
      extracted[key] = data[key];
      hasAny = true;
    }
  }
  if (Array.isArray(data.customSuppliers) && data.customSuppliers.length > 0) {
    extracted.customSuppliers = data.customSuppliers;
    hasAny = true;
  }
  return hasAny ? extracted : null;
}

/**
 * Fetches `/products/{safeId}/private_financials/costs` for a single product on demand (Admin/Finance only).
 */
export async function fetchSingleProductPrivateFinancials(
  productId: string
): Promise<Record<string, any> | null> {
  if (!auth.currentUser || !productId) return null;
  const safeId = toSafeFirestoreDocId(productId);
  try {
    const snap = await getDoc(doc(db, 'products', safeId, 'private_financials', 'costs'));
    if (!snap.exists()) return null;
    const parsed = extractPrivateFinancialFields(snap.data());
    if (parsed) {
      adminPrivateFinancialsCache.set(safeId, parsed);
    }
    return parsed;
  } catch (err: any) {
    if (err?.code !== 'permission-denied') {
      console.warn(`Could not fetch private financials for ${safeId}:`, err?.message || err);
    }
    return null;
  }
}

/**
 * Hydrates confidential supplier prices and wholesale costs from `/products/{id}/private_financials/costs`
 * into the provided products array for authenticated Super Admin / Finance / Accountant users.
 */
export async function hydrateAdminPrivateFinancials(
  products: Product[],
  forceRefresh = false
): Promise<{ products: Product[]; hydratedCount: number }> {
  if (!auth.currentUser || !Array.isArray(products) || products.length === 0) {
    return { products, hydratedCount: 0 };
  }

  const applyCache = (list: Product[]) => {
    let hydratedCount = 0;
    const merged = list.map((p) => {
      const safeId = toSafeFirestoreDocId(p.id || p.sku || '');
      const priv = adminPrivateFinancialsCache.get(safeId) || adminPrivateFinancialsCache.get(p.id);
      if (!priv) return p;
      hydratedCount += 1;
      return { ...p, ...priv };
    });
    return { products: merged, hydratedCount };
  };

  const now = Date.now();
  if (!forceRefresh && adminPrivateFinancialsHydratedAt > 0 && now - adminPrivateFinancialsHydratedAt < ADMIN_PRIVATE_FINANCIALS_TTL_MS) {
    return applyCache(products);
  }

  if (!adminPrivateFinancialsInFlight || forceRefresh) {
    const uniqueSafeIds = Array.from(
      new Set(products.map((p) => toSafeFirestoreDocId(p.id || p.sku || '')).filter(Boolean))
    );

    adminPrivateFinancialsInFlight = (async () => {
      const chunkSize = 25;
      let permissionDeniedAbort = false;

      for (let i = 0; i < uniqueSafeIds.length && !permissionDeniedAbort; i += chunkSize) {
        const chunk = uniqueSafeIds.slice(i, i + chunkSize);
        let deniedInChunk = 0;

        await Promise.all(
          chunk.map(async (safeId) => {
            try {
              const snap = await getDoc(doc(db, 'products', safeId, 'private_financials', 'costs'));
              if (snap.exists()) {
                const parsed = extractPrivateFinancialFields(snap.data());
                if (parsed) {
                  adminPrivateFinancialsCache.set(safeId, parsed);
                }
              }
            } catch (err: any) {
              if (err?.code === 'permission-denied' || String(err?.message || '').includes('PERMISSION_DENIED')) {
                deniedInChunk += 1;
              }
            }
          })
        );

        // If the entire first chunk is denied, current user is not Super Admin / Finance / Accountant -> stop cleanly
        if (i === 0 && deniedInChunk === chunk.length) {
          permissionDeniedAbort = true;
        }
      }

      adminPrivateFinancialsHydratedAt = Date.now();
      return adminPrivateFinancialsCache;
    })().finally(() => {
      adminPrivateFinancialsInFlight = null;
    });
  }

  await adminPrivateFinancialsInFlight;
  const result = applyCache(products);

  // Sync hydrated supplier costs into RAM PRODUCTS_DB (never to public snapshots/IDB)
  if (result.hydratedCount > 0 && PRODUCTS_DB.length > 0) {
    for (let i = 0; i < PRODUCTS_DB.length; i++) {
      const safeId = toSafeFirestoreDocId(PRODUCTS_DB[i].id || PRODUCTS_DB[i].sku || '');
      const priv = adminPrivateFinancialsCache.get(safeId) || adminPrivateFinancialsCache.get(PRODUCTS_DB[i].id);
      if (priv) {
        PRODUCTS_DB[i] = { ...PRODUCTS_DB[i], ...priv };
      }
    }
  }

  return result;
}


export interface BatchSaveProgressInfo {
  current: number;
  total: number;
  percent: number;
  stage: 'public' | 'financials' | 'done';
  batchIndex: number;
  totalBatches: number;
}


/**
 * Saves a batch of products to Firestore using chunked batch writes,
 * separating public catalog attributes from private financial/supplier records.
 * Supports an optional onProgress callback for real-time progress bars.
 */
export async function saveProductsBatchToFirestore(
  products: Product[],
  onProgress?: (info: BatchSaveProgressInfo) => void
): Promise<number> {
  if (!products || products.length === 0) return 0;
  try {
    const chunkSize = 25;
    const total = products.length;
    const totalBatches = Math.ceil(total / chunkSize);
    let totalSaved = 0;

    onProgress?.({
      current: 0,
      total,
      percent: 0,
      stage: 'public',
      batchIndex: 1,
      totalBatches,
    });

    for (let i = 0; i < total; i += chunkSize) {
      const batchIndex = Math.floor(i / chunkSize) + 1;
      const chunk = products.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      const privWrites: { id: string; data: any }[] = [];

      for (const prod of chunk) {
        const safeId = toSafeFirestoreDocId(prod.id || prod.sku || '');
        const normalizedProd: Product = { ...prod, id: safeId };
        const { publicProduct, privateFinancials } = splitProductPublicAndPrivate(normalizedProd);
        const prodRef = doc(db, "products", safeId);
        batch.set(prodRef, publicProduct, { merge: true });
        if (privateFinancials) {
          privWrites.push({ id: safeId, data: privateFinancials });
        }
      }
      await batch.commit();

      if (privWrites.length > 0) {
        onProgress?.({
          current: Math.min(total, totalSaved + Math.ceil(chunk.length * 0.6)),
          total,
          percent: Math.min(99, Math.round(((totalSaved + chunk.length * 0.6) / total) * 100)),
          stage: 'financials',
          batchIndex,
          totalBatches,
        });
        try {
          const privBatch = writeBatch(db);
          for (const pw of privWrites) {
            privBatch.set(doc(db, "products", pw.id, "private_financials", "costs"), pw.data, { merge: true });
          }
          await privBatch.commit();
        } catch (privErr) {
          console.warn("Skipped batch writing private financials (requires Super Admin or Finance role):", privErr);
        }
      }
      totalSaved += chunk.length;
      const isLast = totalSaved >= total;
      onProgress?.({
        current: totalSaved,
        total,
        percent: isLast ? 100 : Math.min(99, Math.round((totalSaved / total) * 100)),
        stage: isLast ? 'done' : 'public',
        batchIndex,
        totalBatches,
      });
    }
    const normalizedBatch = products.map((p) => ({ ...p, id: toSafeFirestoreDocId(p.id || p.sku || '') }));
    notifyLocalProductsUpserted(normalizedBatch);
    await pushCatalogUpsertToServer(normalizedBatch);
    return totalSaved;
  } catch (error: any) {
    if (error?.code === 'permission-denied' || String(error?.message || '').includes('PERMISSION_DENIED')) {
      handleFirestoreError(error, OperationType.WRITE, 'products');
    }
    console.error("Error batch saving products to Firestore:", error);
    throw error;
  }
}


/**
 * Saves a new named shared collection to Firestore.
 */
export async function saveSharedCollectionToFirestore(collectionData: Omit<SharedCollection, 'id'>): Promise<string> {
  try {
    const colRef = collection(db, SHARED_COLLECTIONS_COL);
    const docRef = doc(colRef); // Autogenerates unique ID
    const newCollection: SharedCollection = {
      ...collectionData,
      id: docRef.id,
    };
    await setDoc(docRef, cleanUndefined(newCollection));
    return docRef.id;
  } catch (error) {
    console.error("Error saving shared collection to Firestore:", error);
    throw error;
  }
}


/**
 * Retrieves a shared collection by its ID from Firestore.
 */
export async function getSharedCollectionFromFirestore(collectionId: string): Promise<SharedCollection | null> {
  try {
    const docRef = doc(db, SHARED_COLLECTIONS_COL, collectionId);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return snap.data() as SharedCollection;
    }
    return null;
  } catch (error) {
    console.error("Error getting shared collection from Firestore:", error);
    return null;
  }
}


const COUPONS_COL = "coupons";


/**
 * Fetches all coupons from Firestore (falls back to public API endpoint for non-staff/guests).
 */
export async function getCouponsFromFirestore(): Promise<Coupon[]> {
  try {
    const res = await fetch('/api/coupons/public');
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.coupons)) {
        return data.coupons as Coupon[];
      }
    }
  } catch (_) {}
  if (isFirestoreQuotaExhaustedNow()) return [];
  try {
    const snapshot = await getDocs(query(collection(db, COUPONS_COL), limit(50)));
    const list: Coupon[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as Coupon);
    });
    return list;
  } catch (_) {
    return [];
  }
}


/**
 * Validates and fetches a coupon by code via the server-side validation endpoint.
 */
export async function getCouponByCode(code: string, orderSubtotal: number = 0): Promise<Coupon | null> {
  try {
    const formatted = code.trim().toUpperCase();
    if (!formatted) return null;
    const res = await fetch('/api/coupons/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: formatted, orderSubtotal })
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.valid && data.coupon) {
        return data.coupon as Coupon;
      }
      return null;
    }
    const coupons = await getCouponsFromFirestore();
    const found = coupons.find(c => c.code.trim().toUpperCase() === formatted);
    return found || null;
  } catch (error) {
    console.error("Error fetching coupon by code:", error);
    return null;
  }
}


export const DEFAULT_PORTFOLIO_ITEMS: PortfolioItem[] = [
  {
    id: "port-1",
    titleAr: "لافتات حروف بارزة مضيئة LED",
    titleTr: "Işıklı Kutu Harf Tabela",
    descAr: "لافتات حروف بارزة مضيئة وغير مضيئة مصنوعة من الستانلس ستيل والأكريليك بإضاءة LED عالية الكفاءة.",
    descTr: "Paslanmaz krom ve pleksi malzemeden üretilen yüksek verimli LED aydınlatmalı 3D kutu harf tabelalar.",
    imageUrl: portfolioLedImg,
    category: "signage",
    tags: ["لوحات مضيئة", "حروف بارزة", "LED", "أكريليك"],
    featured: true,
    clientName: "مطاعم وشركات تجارية",
    createdAt: "2026-06-15"
  },
  {
    id: "port-2",
    titleAr: "تغليف المركبات والأساطيل",
    titleTr: "Araç Giydirme ve Filo Kaplama",
    descAr: "تغليف كامل وجزئي لأساطيل المركبات التجارية والشاحنات بفينيل مقاوم للشمس والأمطار مع ضمان الألوان.",
    descTr: "Ticari araç filoları için güneş ve hava koşullarına dayanıklı tam ve kısmi profesyonel vinil araç giydirme.",
    imageUrl: portfolioFleetImg,
    category: "vehicles",
    tags: ["تغليف سيارات", "فينيل", "أساطيل"],
    featured: true,
    clientName: "شركات الشحن واللوجستيك",
    createdAt: "2026-06-20"
  },
  {
    id: "port-3",
    titleAr: "تكسية الواجهات بالألكوبوند",
    titleTr: "Kompozit Cephe Kaplama",
    descAr: "تجديد وتكسية واجهات المباني والمحلات التجارية بألواح الألمنيوم المركّب (Alucobond) والواجهات الزجاجية.",
    descTr: "Mağaza ve iş yerleri için modern alüminyum kompozit panel cephe kaplama ve ışıklı alın tabelası uygulamaları.",
    imageUrl: portfolioFacadeImg,
    category: "signage",
    tags: ["ألكوبوند", "كلادينج", "تكسية واجهات"],
    featured: true,
    clientName: "مجمعات ومعارض تجارية",
    createdAt: "2026-07-01"
  },
  {
    id: "port-4",
    titleAr: "التغليف الفاخر والعلب والأكياس",
    titleTr: "Lüks Kutu ve Karton Çanta",
    descAr: "تصميم وتصنيع علب كرتون مقوّى وأكياس ورقية فاخرة بختم ذهبي حراري وطباعة أوفست عالية الدقة.",
    descTr: "Markanıza özel altın yaldızlı sert kutular, mat selefonlu lüks karton çantalar ve ofset ambalaj üretimi.",
    imageUrl: portfolioPackagingImg,
    category: "packaging",
    tags: ["علب كرتون", "أكياس ورقية", "ختم ذهبي"],
    featured: true,
    clientName: "علامات تجارية ومطاعم",
    createdAt: "2026-07-05"
  },
  {
    id: "port-5",
    titleAr: "المطبوعات والهوية التجارية",
    titleTr: "Kurumsal Kimlik ve Ofset Baskı",
    descAr: "كروت عمل فاخرة بطبقة Spot UV، ملفات شركات، دفاتر ملاحظات، ومطبوعات رسمية بهوية متكاملة.",
    descTr: "Kabartma laklı lüks kartvizit, kurumsal sunum dosyası, antetli kâğıt ve özel baskılı defter setleri.",
    imageUrl: portfolioOffsetImg,
    category: "printing",
    tags: ["كروت شخصية", "Spot UV", "هوية بصرية"],
    featured: true,
    clientName: "شركات ومكاتب استشارية",
    createdAt: "2026-07-10"
  },
  {
    id: "port-6",
    titleAr: "لوحات التوتيم وقص الليزر",
    titleTr: "Totem Tabela ve Yönlendirme",
    descAr: "تصنيع وتركيب أعمدة التوتيم المضيئة ولوحات الإرشاد والتوجيه الخارجية والداخلية بقص CNC والليزر.",
    descTr: "Plaza ve iş merkezleri için ışıklı dış mekân totem tabelaları ve CNC / lazer kesim yönlendirme sistemleri.",
    imageUrl: portfolioTotemImg,
    category: "signage",
    tags: ["توتيم", "قص ليزر", "CNC"],
    featured: true,
    clientName: "مراكز أعمال ومجمعات",
    createdAt: "2026-07-18"
  }
];


const portfolioSubscribers = new Set<(items: PortfolioItem[]) => void>();
let sharedPortfolioUnsub: (() => void) | null = null;
let cachedPortfolioItems: PortfolioItem[] | null = null;
let hasPortfolioSynced = false;
let portfolioSyncInFlight = false;
const PORTFOLIO_LOCAL_CACHE_KEY = 'alaa_portfolio_items_cache_v1';

export function broadcastPortfolioUpdatedLocally(items: PortfolioItem[]) {
  cachedPortfolioItems = items;
  hasPortfolioSynced = true;
  try {
    localStorage.setItem(PORTFOLIO_LOCAL_CACHE_KEY, JSON.stringify(items));
  } catch {}
  portfolioSubscribers.forEach((cb) => cb(items));
  void pushStorefrontMetaSnapshotToServer({ portfolio: items });
}

/**
 * Shared zero-quota listener for portfolio items:
 * Hydrates from server public cache (0 Firestore reads), with one-time bounded Firestore fallback.
 */
export function listenToPortfolio(onUpdate: (items: PortfolioItem[]) => void) {
  try {
    if (cachedPortfolioItems) {
      onUpdate(cachedPortfolioItems);
    } else if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(PORTFOLIO_LOCAL_CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            cachedPortfolioItems = parsed;
            onUpdate(parsed);
          }
        }
      } catch {}
    }

    portfolioSubscribers.add(onUpdate);

    if (!hasPortfolioSynced && !portfolioSyncInFlight) {
      portfolioSyncInFlight = true;
      (async () => {
        try {
          // Layer 1: Shared server cache (0 Firestore reads across all visitors)
          const serverMeta = await fetchStorefrontPublicCache(false);
          if (Array.isArray(serverMeta.portfolio)) {
            cachedPortfolioItems = serverMeta.portfolio;
            hasPortfolioSynced = true;
            try {
              localStorage.setItem(PORTFOLIO_LOCAL_CACHE_KEY, JSON.stringify(serverMeta.portfolio));
            } catch {}
            portfolioSubscribers.forEach((cb) => cb(serverMeta.portfolio!));
            return;
          }

          if (isFirestoreQuotaExhaustedNow()) {
            portfolioSubscribers.forEach((cb) => cb(cachedPortfolioItems || []));
            return;
          }

          // Layer 2: Single bounded one-time getDocs only if server cache is cold
          const q = query(collection(db, PORTFOLIO_COL), limit(60));
          const snapshot = await getDocs(q);
          const list: PortfolioItem[] = [];
          snapshot.forEach((docSnap) => {
            list.push({ id: docSnap.id, ...(docSnap.data() as PortfolioItem) });
          });
          cachedPortfolioItems = list;
          hasPortfolioSynced = true;
          try {
            localStorage.setItem(PORTFOLIO_LOCAL_CACHE_KEY, JSON.stringify(list));
          } catch {}
          portfolioSubscribers.forEach((cb) => cb(list));
          void pushStorefrontMetaSnapshotToServer({ portfolio: list });
        } catch (error: any) {
          if (isFirestoreQuotaError(error)) {
            warnFirestoreQuotaOnce('portfolio');
            portfolioSubscribers.forEach((cb) => cb(cachedPortfolioItems || []));
          } else {
            console.warn("Portfolio fetch warning:", error?.message || error);
            portfolioSubscribers.forEach((cb) => cb(cachedPortfolioItems || []));
          }
        } finally {
          portfolioSyncInFlight = false;
        }
      })();
    }

    return () => {
      portfolioSubscribers.delete(onUpdate);
      if (portfolioSubscribers.size === 0 && sharedPortfolioUnsub) {
        sharedPortfolioUnsub();
        sharedPortfolioUnsub = null;
      }
    };
  } catch (error) {
    console.error("Failed to setup portfolio listener:", error);
    onUpdate(cachedPortfolioItems || []);
    return () => {};
  }
}


export interface FirestoreQuotaControls {
  logSearchesToCloud: boolean;
  logNonCriticalErrorsToCloud: boolean;
  lowReadAdminMode: boolean;
}

const DEFAULT_QUOTA_CONTROLS: FirestoreQuotaControls = {
  logSearchesToCloud: false,
  logNonCriticalErrorsToCloud: false,
  lowReadAdminMode: true,
};

let cachedQuotaControls: FirestoreQuotaControls = { ...DEFAULT_QUOTA_CONTROLS };

export function getFirestoreQuotaControls(): FirestoreQuotaControls {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem('alaa_firestore_quota_controls');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          cachedQuotaControls = {
            logSearchesToCloud: Boolean(parsed.logSearchesToCloud),
            logNonCriticalErrorsToCloud: Boolean(parsed.logNonCriticalErrorsToCloud),
            lowReadAdminMode: parsed.lowReadAdminMode !== undefined ? Boolean(parsed.lowReadAdminMode) : true,
          };
        }
      }
    }
  } catch (_) {}
  return cachedQuotaControls;
}

export function setFirestoreQuotaControlsLocal(controls: Partial<FirestoreQuotaControls>): FirestoreQuotaControls {
  cachedQuotaControls = {
    ...cachedQuotaControls,
    ...(typeof controls.logSearchesToCloud === 'boolean' ? { logSearchesToCloud: controls.logSearchesToCloud } : {}),
    ...(typeof controls.logNonCriticalErrorsToCloud === 'boolean' ? { logNonCriticalErrorsToCloud: controls.logNonCriticalErrorsToCloud } : {}),
    ...(typeof controls.lowReadAdminMode === 'boolean' ? { lowReadAdminMode: controls.lowReadAdminMode } : {}),
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('alaa_firestore_quota_controls', JSON.stringify(cachedQuotaControls));
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('alaa-quota-controls-updated', { detail: cachedQuotaControls }));
    }
  } catch (_) {}
  return cachedQuotaControls;
}

/**
 * Logs a customer search query to Firestore and local storage for admin demand analytics
 */
export async function logSearchQueryToFirestore(queryText: string, resultCount: number, userId?: string, userName?: string): Promise<void> {
  if (!queryText || queryText.trim().length < 2) return;
  const cleanQ = queryText.trim().toLowerCase();
  
  // Save locally for instant offline analytics sync
  try {
    const localLogsRaw = localStorage.getItem('alaa_search_analytics_logs') || '[]';
    const localLogs: SearchLogItem[] = JSON.parse(localLogsRaw);
    const newLog: SearchLogItem = {
      id: "search_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
      query: cleanQ,
      resultCount,
      timestamp: new Date().toISOString(),
      userId,
      userName
    };
    const updated = [newLog, ...localLogs].slice(0, 200);
    localStorage.setItem('alaa_search_analytics_logs', JSON.stringify(updated));
    window.dispatchEvent(new Event('alaa-search-logged'));
  } catch (e) {
    console.error("Local search log error:", e);
  }

  // Quota saver: only write search analytics to Firestore when explicitly enabled by Super Admin
  if (!getFirestoreQuotaControls().logSearchesToCloud) {
    return;
  }

  try {
    const id = "search_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6);
    const searchDoc: SearchLogItem = {
      id,
      query: cleanQ.slice(0, 180),
      resultCount,
      timestamp: new Date().toISOString(),
      userId: userId || auth.currentUser?.uid || undefined,
      userName: userName || auth.currentUser?.displayName || undefined
    };
    await setDoc(doc(db, SEARCH_LOGS_COL, id), cleanUndefined(searchDoc));
  } catch (error) {
    console.warn("Error logging search query to Firestore (offline fallback active):", error);
  }
}


/**
 * Submits a new complaint to Firestore
 */
export async function submitComplaint(complaintData: Omit<Complaint, 'id' | 'createdAt' | 'status'> & { id?: string; status?: 'open' | 'in_progress' | 'resolved'; createdAt?: string; userId?: string }): Promise<string> {
  try {
    const complaintId = complaintData.id || `CMP-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const currentUid = auth.currentUser?.uid || complaintData.userId || '';
    const newComplaint: Complaint = {
      id: complaintId,
      userId: currentUid,
      orderId: complaintData.orderId,
      orderNumber: complaintData.orderNumber,
      customerEmail: complaintData.customerEmail,
      customerName: complaintData.customerName,
      subject: complaintData.subject,
      message: complaintData.message,
      status: complaintData.status || 'open',
      createdAt: complaintData.createdAt || new Date().toISOString(),
      ...(complaintData.adminReply ? { adminReply: complaintData.adminReply } : {}),
      ...(complaintData.adminReplyAt ? { adminReplyAt: complaintData.adminReplyAt } : {})
    };
    const compRef = doc(db, COMPLAINTS_COL, complaintId);
    await setDoc(compRef, cleanUndefined(newComplaint), { merge: true });
    return complaintId;
  } catch (error) {
    console.error("Error submitting complaint:", error);
    throw error;
  }
}


/**
 * Real-time listener for user complaints by userId (preferred) or email
 */
export function listenToUserComplaints(
  emailOrUserId: string,
  callback: (complaints: Complaint[]) => void,
  onError?: (err: any) => void
) {
  if (isFirestoreQuotaExhaustedNow()) {
    callback([]);
    return () => {};
  }
  try {
    const currentUid = auth.currentUser?.uid;
    const targetUid = currentUid || (emailOrUserId && !emailOrUserId.includes('@') ? emailOrUserId : null);
    
    // Using where() filter ensures Firestore rules can validate the read request for non-admin users
    const q = targetUid
      ? query(collection(db, COMPLAINTS_COL), where("userId", "==", targetUid), limit(50))
      : query(collection(db, COMPLAINTS_COL), where("customerEmail", "==", emailOrUserId), limit(50));

    return onSnapshot(q, (snapshot) => {
      const list: Complaint[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as Complaint;
        list.push(data);
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      callback(list);
    }, (error: any) => {
      if (isFirestoreQuotaError(error)) {
        warnFirestoreQuotaOnce('user-complaints');
        callback([]);
        return;
      }
      console.warn("Error listening to user complaints:", error);
      onError?.(error);
      callback([]);
    });
  } catch (err: any) {
    console.error("Error setting up user complaints listener:", err);
    onError?.(err);
    callback([]);
    return () => {};
  }
}



/**
 * Default fallback site configuration for Home Page
 */
export const DEFAULT_SITE_CONFIG: SiteConfig = {
  hero: {
    seasonalAutoMode: true,
    seasonalMode: 'auto',
    topBadgeAr: 'عروض الموسم 🔥',
    topBadgeTr: 'SEZON FIRSATI 🔥',
    topAnnouncementAr: 'عروض الموسم للشركات والمتاجر: أسعار مصنع مباشرة وشحن سريع عبر Alaa Logistics لجميع الولايات التركية!',
    topAnnouncementTr: 'Kurumsal Baskılarda Sezona Özel Fabrika Fiyatları ve Tüm Türkiye\'ye Hızlı Kargo!',
    topLinkTextAr: 'تصفح المنتجات ➔',
    topLinkTextTr: 'Keşfet & Satın Al ➔',
    taglineAr: '⭐ مصنعك الإبداعي المباشر للطباعة والدعاية',
    taglineTr: '⭐ Doğrudan Baskı ve Reklam Üretim Merkeziniz',
    titleAr: 'شريكك الموثوق في عالم',
    titleTr: 'Güvenilir Ortağınız',
    titleGradientAr: 'الطباعة الرقمية واللوحات',
    titleGradientTr: 'Dijital Baskı ve Reklam',
    subtitleAr: 'من الفكرة إلى الواقع، نقدم لك خدمات طباعة متكاملة، لوحات إعلانية، وتجهيزات معارض بأعلى جودة وأسرع وقت للتنفيذ.',
    subtitleTr: 'Fikirden gerçeğe; eksiksiz baskı hizmetleri, reklam tabelaları ve fuar stantlarını en yüksek kalite ve en hızlı sürede sunuyoruz.',
    primaryButtonTextAr: 'تصفح خدماتنا',
    primaryButtonTextTr: 'Hizmetlerimizi İnceleyin',
    secondaryButtonTextAr: 'اطلب تسعير خاص',
    secondaryButtonTextTr: 'Özel Fiyat Teklifi Al',
    siteLogoUrl: '/assets/brand/alaa_brand_icon.jpg?v=2',
    bgImageUrl: '',
    stat1Value: '27+',
    stat1LabelAr: 'عاماً من الخبرة',
    stat1LabelTr: 'Yıllık Deneyim',
    stat2Value: '100%',
    stat2LabelAr: 'ضمان الجودة',
    stat2LabelTr: 'Kalite Garantisi',
    stat3Value: '24/7',
    stat3LabelAr: 'دعم مستشار علاء',
    stat3LabelTr: 'Canlı Destek',
    showcaseCards: [
      {
        id: 'commercial-printing',
        imageUrl: 'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_brosur_kurumsal.jpg',
        titleAr: 'بروشورات وكتالوجات',
        titleTr: 'Broşür ve Katalog',
        descAr: 'طباعة أوفست عالية الدقة للشركات والمطاعم',
        descTr: 'Kurumsal yüksek çözünürlüklü ofset baskı',
        targetCatId: 12,
        linkPage: 'shop',
      },
      {
        id: 'business-cards',
        imageUrl: 'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471152/alaa_reklam/catalog/categories/prod_kartvizit_cards.jpg',
        titleAr: 'كروت فيزيت وبطاقات',
        titleTr: 'Kartvizit ve Kurumsal Kartlar',
        descAr: 'سلفان مات، لامع، بارز وسبوت UV فاخر',
        descTr: 'Mat selefon, kabartma lak ve özel kesim',
        targetCatId: 9,
        linkPage: 'shop',
      },
      {
        id: 'signage-stickers',
        imageUrl: 'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_tabela_signage.jpg',
        titleAr: 'ستيكرات وملصقات ولافتات',
        titleTr: 'Etiket, Folyo ve Tabela',
        descAr: 'لوحات مضيئة وملصقات مقاومة للماء والشمس',
        descTr: 'Suya ve güneşe dayanıklı baskı ve tabela',
        targetCatId: -1,
        linkPage: 'shop',
      },
      {
        id: 'luxury-packaging',
        imageUrl: 'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_kutu_ambalaj.jpg',
        titleAr: 'علب وتغليف منتجات',
        titleTr: 'Kutu ve Ambalaj Çözümleri',
        descAr: 'علب كرتون وأكياس فاخرة بهوية مشروعك',
        descTr: 'Markanıza özel lüks kutu ve karton çanta',
        targetCatId: -4,
        linkPage: 'shop',
      },
    ],
  },
  quickCategories: [
    { id: 'signage-billboards', targetCatId: -1, titleAr: 'لوحات إعلانية', titleTr: 'Tabelalar', titleEn: 'Signage & Billboards', isActive: true },
    { id: 'business-cards', targetCatId: 9, titleAr: 'كروت وبطاقات', titleTr: 'Kartvizitler', titleEn: 'Business Cards', isActive: true },
    { id: 'paper-corporate', targetCatId: -3, titleAr: 'مطبوعات ورقية', titleTr: 'Kurumsal Matbaa', titleEn: 'Paper Printing', isActive: true },
    { id: 'display-stands', targetCatId: -2, titleAr: 'ستاندات وأعلام', titleTr: 'Stand & Bayrak', titleEn: 'Stands & Flags', isActive: true },
    { id: 'packaging-boxes', targetCatId: -4, titleAr: 'علب وتغليف', titleTr: 'Kutu & Ambalaj', titleEn: 'Packaging & Boxes', isActive: true },
    { id: 'promo-gifts', targetCatId: -5, titleAr: 'هدايا دعائية', titleTr: 'Promosyon & Hediye', titleEn: 'Promotional Gifts', isActive: true },
    { id: 'laser-events', targetCatId: -6, titleAr: 'ليزر ومناسبات', titleTr: 'Lazer & Organizasyon', titleEn: 'Laser & Events', isActive: true },
    { id: 'stamps-seals', targetCatId: 16, titleAr: 'أختام رسمية', titleTr: 'Kaşe & Mühür', titleEn: 'Official Stamps', isActive: true },
    { id: 'digital-agency', targetCatId: -7, titleAr: 'تصميم وبرمجة', titleTr: 'Tasarım & Dijital', titleEn: 'Design & Web', isActive: true },
  ],
  promos: {
    summerOfferActive: false,
    summerOfferTitleAr: 'عرض الصيف',
    summerOfferTitleTr: 'Yaz Fırsatı',
    summerOfferTextAr: '🔥 خصم حقيقي 15% على كافة المطبوعات واللوحات الإعلانية وتصاميم الهوية + شحن مجاني لمرسين!',
    summerOfferTextTr: '🔥 Tüm baskı ve tabela ürünlerinde %15 indirim + Mersin içi ücretsiz kargo!',
    summerOfferDiscount: '15%',
    ctaBannerTitleAr: 'لديك تصميم جاهز؟',
    ctaBannerTitleTr: 'Tasarımınız Hazır mı?',
    ctaBannerSubtitleAr: 'أرسل ملفك الآن ونحن نتكفل بالباقي بجودة لا تضاهى.',
    ctaBannerSubtitleTr: 'Dosyanızı şimdi gönderin, gerisini eşsiz kalitemizle biz halledelim.',
    ctaBannerButtonTextAr: 'تواصل معنا هاتفياً',
    ctaBannerButtonTextTr: 'Bizi Arayın',
    ctaBannerPhone: CONTACT_INFO.phone,
    banners: [
      {
        id: 'banner_1',
        titleAr: 'باقة التأسيس الشاملة للشركات والمطاعم',
        titleTr: 'Kurumsal ve Restoran Başlangıç Paketi',
        subtitleAr: 'كروت فيزيت + بروشورات + علب وتغليف بهوية بصرية موحدة وبأسعار مصنع مباشرة',
        subtitleTr: 'Kartvizit, broşür ve ambalaj çözümlerinde doğrudan fabrika fiyatları',
        imageUrl: 'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_brosur_kurumsal.jpg',
        linkUrl: '#/shop',
        buttonTextAr: 'اطلب الآن',
        buttonTextTr: 'Sipariş Ver',
        badgeAr: 'دقة فائقة',
        badgeTr: 'Yüksek Kalite',
        isActive: true,
        theme: 'orange'
      },
      {
        id: 'banner_2',
        titleAr: 'تصنيع وتركيب أرمات الحروف البارزة المضيئة (3D)',
        titleTr: '3D Işıklı Kutu Harf Tabela İmalatı',
        subtitleAr: 'واجهات تجارية مضيئة تخطف الأنظار مع ضمان ضد الماء والشمس',
        subtitleTr: 'İşletmenizi parlatacak suya dayanıklı modern kutu harf ve tabelalar',
        imageUrl: 'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_tabela_signage.jpg',
        linkUrl: '#/shop',
        buttonTextAr: 'استكشف اللوحات',
        buttonTextTr: 'Tabelaları Gör',
        badgeAr: 'ضمان سنتين',
        badgeTr: '2 Yıl Garanti',
        isActive: true,
        theme: 'amber'
      }
    ]
  },
  stats: {
    enabled: false,
    stats: [
      { id: '1', number: '15,000+', labelAr: 'مشروع منجز بنجاح', labelTr: 'Tamamlanan Proje', icon: 'fa-check-circle', color: 'emerald' },
      { id: '2', number: '2,800+', labelAr: 'عميل وشركة راضية', labelTr: 'Mutlu Müşteri', icon: 'fa-users', color: 'blue' },
      { id: '3', number: '27+', labelAr: 'عاماً من الخبرة والإبداع', labelTr: 'Yıllık Deneyim', icon: 'fa-award', color: 'amber' },
      { id: '4', number: '🌍', labelAr: 'نخدم كافة دول العالم', labelTr: 'Dünya Çapında Hizmet', icon: 'fa-globe', color: 'orange' }
    ]
  },
  recommendationsControl: {
    mostRequested: {
      id: 'most_requested',
      enabled: true,
      titleAr: 'الأكثر طلباً',
      titleTr: 'En Çok Talep Edilenler',
      subtitleAr: 'المنتجات والمطبوعات الأكثر طلباً وإقبالاً من عملائنا المميزين',
      subtitleTr: 'Müşterilerimiz tarafından en çok tercih edilen popüler baskı ürünleri',
      maxDisplayCount: 8,
      selectionMode: 'auto',
      customSkus: ['S-COK-KKBL', '115-A4-SERIES', 'KRAFT-BAG', 'Pizza', 'PRJ-DAMLA', 'ORUMCEK-STAND', 'FOLYO-GRI-SERIES', 'MAG-56']
    },
    similarProducts: {
      id: 'similar_products',
      enabled: true,
      titleAr: 'منتجات مشابهة',
      titleTr: 'Benzer Ürünler',
      subtitleAr: 'منتجات ذات صلة بنفس المجال ونفس فئة المطبوعات',
      subtitleTr: 'Bu ürünle aynı kategorideki ilgili alternatif ürünler',
      maxDisplayCount: 6,
      selectionMode: 'auto',
      customSkus: []
    },
    inspiredByInterests: {
      id: 'inspired_by_interests',
      enabled: true,
      titleAr: 'قطع من وحي اهتماماتك',
      titleTr: 'İlginizi Çekebilecek Seçimler',
      subtitleAr: 'مقترحات مخصصة تم اختيارها آلياً بناءً على تصفحك واهتماماتك',
      subtitleTr: 'Gezinme geçmişinize ve ilgi alanlarınıza özel akıllı öneriler',
      maxDisplayCount: 6,
      selectionMode: 'auto',
      customSkus: []
    },
    shoppersAlsoViewed: {
      id: 'shoppers_also_viewed',
      enabled: true,
      titleAr: 'ما شاهده المتسوقون أيضاً',
      titleTr: 'Diğer Müşterilerin İnceledikleri',
      subtitleAr: 'منتجات ومطبوعات قام المتسوقون الآخرون بتصفحها وطلبها بكثرة',
      subtitleTr: 'Diğer alıcıların sıklıkla birlikte incelediği ve satın aldığı ürünler',
      maxDisplayCount: 6,
      selectionMode: 'auto',
      customSkus: []
    },
    curatedBundles: {
      id: 'curated_bundles',
      enabled: true,
      titleAr: 'مجموعات قد تعجبك',
      titleTr: 'Sizin İçin Paket ve Setler',
      subtitleAr: 'باقات متكاملة ومجموعات هويات بأسعار موفرة وشاملة التجهيز',
      subtitleTr: 'İşletmeniz için özenle hazırlanmış avantajlı baskı ve ambalaj setleri',
      maxDisplayCount: 4,
      selectionMode: 'auto',
      customSkus: []
    }
  },
  partners: [
    { id: 'partner_1', name: 'Al-Shami Holding', logoUrl: 'https://images.unsplash.com/photo-1599305445671-ac291c95aaa9?w=200&auto=format&fit=crop&q=80', websiteUrl: 'https://alshami.com' },
    { id: 'partner_2', name: 'Turkish Delight Co.', logoUrl: 'https://images.unsplash.com/photo-1516876437184-593fda40c7ce?w=200&auto=format&fit=crop&q=80', websiteUrl: 'https://turkishdelight.com' },
    { id: 'partner_3', name: 'Mersin Logistics', logoUrl: 'https://images.unsplash.com/photo-1572021335469-31706a17aaef?w=200&auto=format&fit=crop&q=80', websiteUrl: 'https://mersinlogistics.com' },
    { id: 'partner_4', name: 'Golden Coffee Roasters', logoUrl: 'https://images.unsplash.com/photo-1542744094-3a31f272c490?w=200&auto=format&fit=crop&q=80', websiteUrl: 'https://goldencoffee.com' }
  ],
  mostRequested: {
    titleAr: 'الأكثر طلباً',
    titleTr: 'En Çok Tercih Edilenler',
    subtitleAr: 'خدماتنا الإعلانية ومطبوعاتنا الأكثر طلباً ورواجاً في تركيا',
    subtitleTr: "Türkiye'de en çok tercih edilen reklam ve baskı çözümlerimiz",
    items: [
      {
        id: 'mr_1',
        titleAr: 'كروت فيزيت فاخرة وسلفنة حرارية',
        titleTr: 'Lüks Mat Selefonlu Kartvizit',
        categoryNameAr: 'كروت ومطبوعات',
        categoryNameTr: 'Kartvizitler',
        imageUrl: 'https://images.unsplash.com/photo-1589330694653-dad6d3240a2b?auto=format&fit=crop&w=600&q=80',
        badgeAr: 'الأكثر مبيعاً 🔥',
        badgeTr: 'Çok Satan 🔥',
        price: '350 ₺ / 1000 قطعة'
      },
      {
        id: 'mr_2',
        titleAr: 'لوحات نيون LED مضيئة مخصصة',
        titleTr: 'Özel Tasarım Neon LED Tabela',
        categoryNameAr: 'لوحات وأرمات',
        categoryNameTr: 'Tabelalar',
        imageUrl: 'https://images.unsplash.com/photo-1563245372-f21724e3856d?auto=format&fit=crop&w=600&q=80',
        badgeAr: 'ضمان سنتين ✨',
        badgeTr: '2 Yıl Garanti ✨',
        price: '1,450 ₺'
      },
      {
        id: 'mr_3',
        titleAr: 'ستيكرات فينيل وقص ليزري دقيق',
        titleTr: 'Özel Kesim Vinil ve Etiketler',
        categoryNameAr: 'ستيكرات ولاصق',
        categoryNameTr: 'Etiket & Folyo',
        imageUrl: 'https://images.unsplash.com/photo-1572375992501-4b0892d50c69?auto=format&fit=crop&w=600&q=80',
        badgeAr: 'مقاوم للماء 💧',
        badgeTr: 'Suya Dayanıklı 💧',
        price: '180 ₺ / م²'
      },
      {
        id: 'mr_4',
        titleAr: 'أكياس وعلب تغليف هدايا وبراندنج',
        titleTr: 'Baskılı Ambalaj ve Kutu Çözümleri',
        categoryNameAr: 'تغليف وعلب',
        categoryNameTr: 'Ambalaj',
        imageUrl: 'https://images.unsplash.com/photo-1530587191325-3db32d826c18?auto=format&fit=crop&w=600&q=80',
        badgeAr: 'تصميم مجاني 🎁',
        badgeTr: 'Ücretsiz Tasarım 🎁',
        price: '4.5 ₺ / قطعة'
      }
    ]
  },
  portfolio: {
    titleAr: 'بعض من أعمالنا',
    titleTr: 'Bazı Çalışmalarımız',
    subtitleAr: 'نماذج حية من إنجازاتنا لعملائنا في مختلف المدن التركية',
    subtitleTr: 'Müşterilerimiz için hayata geçirdiğimiz özel tasarım ve üretim örnekleri',
    items: DEFAULT_PORTFOLIO_ITEMS.map((item) => ({
      id: item.id,
      titleAr: item.titleAr,
      titleTr: item.titleTr,
      categoryAr: item.category === 'vehicles' ? 'تغليف مركبات' : item.category === 'packaging' ? 'تغليف وعلب' : item.category === 'printing' ? 'مطبوعات ورقية' : 'لوحات وواجهات',
      categoryTr: item.category === 'vehicles' ? 'Araç Giydirme' : item.category === 'packaging' ? 'Ambalaj & Kutu' : item.category === 'printing' ? 'Kurumsal Baskı' : 'Tabela & Cephe',
      imageUrl: item.imageUrl,
      descAr: item.descAr,
      descTr: item.descTr
    }))
  },
  journey: {
    titleAr: 'رحلة منتجك معنا',
    titleTr: 'Sipariş Süreciniz',
    subtitleAr: 'كيف نعمل؟ من الفكرة إلى باب بيتك',
    subtitleTr: 'Nasıl Çalışıyoruz? Fikirden Kapınıza',
    steps: [
      {
        id: 'step_1',
        stepNumber: '01',
        titleAr: '1. تصميم احترافي ومبتكر',
        titleTr: '1. Profesyonel Tasarım',
        descAr: 'نقدم خدمة تصميم الهوية البصرية للعلامة التجارية وتجهيز ملفات الطباعة بدقة ألوان فائقة ومطابقة للمعايير.',
        descTr: 'Markanız için kurumsal kimlik tasarımı ve yüksek renk doğruluğu ile baskı dosyalarının hazırlanması.',
        icon: 'fas fa-pen-nib'
      },
      {
        id: 'step_2',
        stepNumber: '02',
        titleAr: '2. تصنيع وطباعة بأحدث الماكينات',
        titleTr: '2. Son Teknoloji Üretim',
        descAr: 'نستخدم أحدث ماكينات الطباعة اليابانية وقواطع الليزر الدقيقة ومواد خام عالية الجودة لضمان أطول عمر افتراضي.',
        descTr: 'Japon baskı makineleri, hassas lazer kesim ve birinci sınıf ham maddelerle uzun ömürlü üretim.',
        icon: 'fas fa-print'
      },
      {
        id: 'step_3',
        stepNumber: '03',
        titleAr: '3. تغليف آمن وشحن سريع',
        titleTr: '3. Güvenli Paketleme ve Teslimat',
        descAr: 'تغليف محكم ضد الصدمات والرطوبة مع شحن مباشر وسريع لكافة الولايات الـ 81 وتتبع مباشر للشحنة.',
        descTr: 'Darbe ve neme dayanıklı ambalaj, 81 ile hızlı kargo ve canlı kargo takibi.',
        icon: 'fas fa-truck-fast'
      }
    ]
  },
  testimonials: {
    titleAr: 'آراء العملاء وتقييماتهم الحقيقية',
    titleTr: 'Gerçek Müşteri Yorumları ve Değerlendirmeler',
    subtitleAr: 'تقييمات حقيقية من عملائنا بعد استلام طلباتهم وتجربتهم الفعلية معنا',
    subtitleTr: 'Siparişlerini teslim alan müşterilerimizin gerçek deneyimleri',
    items: []
  },
  footerSocial: {
    quickLinksTitleAr: 'روابط سريعة',
    quickLinksTitleTr: 'Hızlı Linkler',
    aboutTextAr: 'شركة العلاء الإعلانية وجهتك الأولى لخدمات الطباعة، الدعاية، والإعلان بأعلى معايير الجودة والاحترافية في تركيا.',
    aboutTextTr: 'Alaa Reklam Şirketi. Yüksek kalite ve profesyonellik standartlarında baskı ve reklam hizmetleri için ilk adresiniz.',
    phone: CONTACT_INFO.phone,
    whatsapp: CONTACT_INFO.whatsapp,
    email: CONTACT_INFO.email,
    address: CONTACT_INFO.address,
    mapsUrl: 'https://maps.google.com',
    facebookUrl: 'https://facebook.com/alaareklam',
    instagramUrl: 'https://instagram.com/alaareklam',
    tiktokUrl: 'https://tiktok.com/@alaareklam'
  },
  faq: {
    titleAr: 'الأسئلة الشائعة حول منتجاتنا والطباعة',
    titleTr: 'Ürünlerimiz ve Baskı Hakkında Sıkça Sorulan Sorular',
    subtitleAr: 'إجابات وافية حول اللوحات المضيئة، المطبوعات الورقية، العلب والأكواب، الستيكرات، والشحن والتوصيل',
    subtitleTr: 'Işıklı tabelalar, matbaa ürünleri, ambalaj, etiket, üretim süresi ve kargo hakkında merak edilenler',
    items: [
      {
        id: 'faq-signage-3d',
        qAr: 'كيف أطلب لوحة محل أو حروف بارزة 3D مضيئة؟ وهل يتوفر تركيب؟',
        qTr: 'Işıklı mağaza tabelası veya 3D kutu harf nasıl sipariş verebilirim? Montaj yapıyor musunuz?',
        aAr: 'نوفر تصنيع لوحات الألكوبوند (Kompozit) والأكريليك (Pleksi) والحروف البارزة 3D بإضاءة LED عالية السطوع ومقاومة للأمطار والشمس. نقدم خدمة أخذ المقاسات والتركيب داخل مرسين والمناطق المجاورة، كما نشحن اللوحات الجاهزة مع مخطط تركيب سهل لكافة الولايات التركية.',
        aTr: 'Kompozit, pleksi ve dış mekâna dayanıklı LED aydınlatmalı 3D kutu harf tabelalar üretiyoruz. Mersin ve çevresinde keşif ve montaj hizmeti sunuyor, tüm Türkiye illerine montaj şablonuyla hazır kargo gönderiyoruz.'
      },
      {
        id: 'faq-cards-offset',
        qAr: 'ما أنواع الكروت الشخصية والمطبوعات الورقية المتوفرة لديكم؟',
        qTr: 'Hangi kartvizit ve kurumsal matbaa çeşitlerini üretiyorsunuz?',
        aAr: 'نطبع الكروت الشخصية (كرتون 350 غرام سلفان مطفي أو لامع، بريق موضعي Spot UV، وحواف دائرية)، بالإضافة إلى الفلايرات، البروشورات، الفولدرات، دفاتر الفواتير، ومنيوهات المطاعم المقاومة للتلف.',
        aTr: '350 gr mat/parlak selefonlu, kabartma laklı (Spot UV) ve oval kesim kartvizitlerin yanı sıra el ilanı, broşür, cepli dosya, fatura koçanı ve dayanıklı restoran menüleri basıyoruz.'
      },
      {
        id: 'faq-packaging-cups',
        qAr: 'هل تصنعون علب تغليف مطبوعة وأكياساً ورقية وأكواب قهوة للمطاعم والمحلات؟',
        qTr: 'Restoran ve mağazalar için özel baskılı kutu, karton çanta ve kahve bardağı üretiyor musunuz?',
        aAr: 'نعم، ننتج علب الحلويات والبيتزا والكرتون المقوى، والأكياس الورقية والكرافت والقماشية، وأكواب القهوة الساخنة والباردة المطبوعة بشعار محلك، مع خيارات السلفان والبصمة الذهبية وبأسعار جملة منافسة.',
        aTr: 'Evet, tatlı/pasta/pizza kutuları, kraft ve lüks karton çantalar, bez çantalar ve sıcak/soğuk baskılı karton bardakları işletmenizin logosuyla toptan fiyat avantajıyla üretiyoruz.'
      },
      {
        id: 'faq-stickers-waterproof',
        qAr: 'هل ستيكرات العبوات واللصاقات مقاومة للماء والرطوبة والبرادات؟',
        qTr: 'Ürün etiketleri ve stickerlar suya, neme ve buzdolabına dayanıklı mı?',
        aAr: 'نعم، نوفر ستيكرات PVC وفينيل وملصقات شفافة مقاومة تماماً للماء والرطوبة والبرودة (مثالية لعبوات الألبان والعطور والمشروبات والمطاعم)، مقصوصة بالليزر أو البلوتر بأي شكل تريده.',
        aTr: 'Evet, süt ürünleri, gıda, kozmetik ve içecek ambalajları için suya, neme ve soğuk hava dolaplarına tamamen dayanıklı, özel kesim PVC ve şeffaf folyo etiketler üretiyoruz.'
      },
      {
        id: 'faq-banner-flags',
        qAr: 'ما المقاسات المتوفرة للبانر وأعلام الريشة وستاندات الرول أب؟',
        qTr: 'Branda afiş, yelken bayrak ve roll-up standlarda hangi ölçüler mevcut?',
        aAr: 'نطبع البانر والفينيل والشبك (Mesh) بعرض يصل حتى 3.20 متر مع كبس الحلقات واللحام الحراري، كما نوفر أعلام الريشة الإعلانية بمقاسات متعددة مع السارية والقاعدة، وستاندات Roll-Up جاهزة للمعارض والمحلات.',
        aTr: '3.20 metreye kadar tek parça branda, vinil ve mesh baskıları kuşgözü ve dikişli olarak hazırlıyoruz. Ayrıca farklı boylarda direk ve bidonlu yelken bayraklar ile fuar roll-up standları sunuyoruz.'
      },
      {
        id: 'faq-laser-cnc',
        qAr: 'هل تنفذون أعمال قص وحفر الليزر والـ CNC وتغليف السيارات؟',
        qTr: 'Lazer kesim, CNC router ve araç giydirme hizmetleriniz var mı?',
        aAr: 'نعم، لدينا ورشة متكاملة تضم مكائن ليزر CO2 وفايبر وروتر CNC لقص الأكريليك والفوركس والخشب والألكوبوند، بالإضافة إلى تغليف سيارات الشركات والدليفري بفينيل ألماني مقاوم للشمس.',
        aTr: 'Evet, atölyemizde CO2/Fiber lazer ve büyük ebat CNC router makineleriyle pleksi, dekota, ahşap ve kompozit kesim yapıyor; ayrıca kurumsal araçlar için güneşe dayanıklı cast folyo kaplama uyguluyoruz.'
      },
      {
        id: 'faq-stamps-invoice',
        qAr: 'هل تصممون أختاماً رسمية للشركات وتصدرون فاتورة ضريبية؟',
        qTr: 'Kurumsal kaşe yapıyor ve resmi e-Fatura kesiyor musunuz?',
        aAr: 'نعم، نجهّز الأختام الأوتوماتيكية (Kaşe) للشركات والأطباء والمهندسين خلال نفس اليوم، كما نصدر فاتورة ضريبية إلكترونية رسمية (e-Fatura / e-Arşiv) برقمك الضريبي (VKN أو TCKN) لكل طلب.',
        aTr: 'Evet, şirketler, doktorlar ve ofisler için otomatik kaşeleri aynı gün hazırlıyoruz. Ayrıca tüm siparişlerinizde VKN veya TCKN bilgilerinizle resmi e-Fatura / e-Arşiv düzenliyoruz.'
      },
      {
        id: 'faq-upload-files',
        qAr: 'كيف أرفع ملف التصميم الخاص بي وما أفضل صيغة ودقة للطباعة؟',
        qTr: 'Kendi tasarım dosyamı nasıl yüklerim, en uygun baskı formatı nedir?',
        aAr: 'يمكنك رفع ملفك مباشرة من صفحة المنتج بصيغة (PDF, AI, PSD, PNG) بدقة 300 DPI ونظام ألوان CMYK، وإذا كان حجم الملف كبيراً ضع رابط Google Drive أو WeTransfer في الملاحظات وسيراجعه فريقنا الفني مجاناً قبل الطباعة.',
        aTr: 'Ürün sayfasından tasarımınızı 300 DPI ve CMYK renk modunda (PDF, AI, PSD, PNG) olarak yükleyebilirsiniz. Büyük dosyalar için sipariş notuna Google Drive veya WeTransfer linki eklemeniz yeterlidir.'
      },
      {
        id: 'faq-design-service',
        qAr: 'ليس لدي تصميم جاهز — هل تصممون لي الشعار أو المطبوعات من الصفر؟',
        qTr: 'Hazır tasarımım yok, sıfırdan logo ve baskı tasarımı yapıyor musunuz?',
        aAr: 'بكل تأكيد، اختر «طلب خدمة تصميم» من صفحة المنتج واكتب اسم نشاطك والألوان المطلوبة، وسيجهز مصممونا البروفا ويرسلونها لك للمراجعة والتعديل، ولا نبدأ الطباعة إلا بعد موافقتك الكاملة.',
        aTr: 'Elbette. Ürün sayfasında "Tasarım Hizmeti" seçeneğini işaretleyip işletme bilgilerinizi yazmanız yeterli. Tasarımcılarımız provayı hazırlayıp onayınıza sunar; onayınız olmadan baskıya geçilmez.'
      },
      {
        id: 'faq-turnaround-shipping',
        qAr: 'كم يستغرق تجهيز الطلب والطباعة والشحن؟',
        qTr: 'Sipariş hazırlama, baskı ve kargo süreci ne kadar sürer?',
        aAr: 'المطبوعات القياسية (كروت، ستيكرات، فلايرات، أختام) تجهز خلال 24 إلى 48 ساعة عمل بعد اعتماد البروفا، بينما اللوحات والأعمال الخاصة خلال 2 إلى 5 أيام عمل، ونشحن عبر شركات الشحن المعتمدة خلال 1 إلى 3 أيام لكافة الولايات التركية مع توصيل مباشر داخل مرسين.',
        aTr: 'Standart matbaa ürünleri (kartvizit, etiket, el ilanı, kaşe) onaydan sonra 24–48 iş saatinde; tabela ve özel üretimler 2–5 iş gününde hazırlanır. Anlaşmalı kargolarla 81 ile 1–3 iş gününde teslim edilir.'
      },
      {
        id: 'faq-wholesale-pricing',
        qAr: 'هل يوجد أسعار جملة وخصومات للكميات الكبيرة والمطاعم والشركات؟',
        qTr: 'Toptan siparişler, restoranlar ve şirketler için özel indirim var mı?',
        aAr: 'نعم، ينخفض سعر القطعة تلقائياً في صفحة المنتج كلما زادت الكمية، كما نوفر تسعيرة جملة خاصة وعروض باقات للمطاعم والمقاهي وشركات الشحن والوكالات ذات الطلبات المتكررة.',
        aTr: 'Evet, adet yükseldikçe birim fiyat ürün sayfasında otomatik olarak düşer. Düzenli baskı ihtiyacı olan restoran, kafe, lojistik firmaları ve ajanslar için özel toptan fiyatlandırma sunuyoruz.'
      },
      {
        id: 'faq-warranty-reprint',
        qAr: 'ما هي طرق الدفع المتاحة وهل المنتجات مشمولة بضمان إعادة الطباعة؟',
        qTr: 'Hangi ödeme yöntemlerini kabul ediyorsunuz ve baskı garantiniz var mı?',
        aAr: 'نقبل الدفع عبر البطاقات البنكية (Visa, Mastercard, Troy) والتحويل البنكي (IBAN / FAST) مع حماية كاملة، وجميع منتجاتنا مشمولة بضمان الجودة 100%؛ في حال وجود أي خطأ طباعي أو تلف أثناء الشحن نعيد التنفيذ والشحن مجاناً بالكامل.',
        aTr: 'Visa, Mastercard, Troy kartları ve kurumsal IBAN / FAST havalesi ile güvenle ödeme yapabilirsiniz. Tüm ürünlerimiz %100 kalite garantilidir; baskı hatası veya kargo hasarında ücretsiz yeniden basım ve gönderim yapılır.'
      }
    ]
  },
  paymentPublic: { ...DEFAULT_PAYMENT_PUBLIC_CONFIG }
};


function sanitizeHeroConfig(heroData?: any) {
  const mergedHero = { ...DEFAULT_SITE_CONFIG.hero, ...(heroData || {}) };
  if (!mergedHero.subtitleAr || mergedHero.subtitleAr.includes("نقدم حلولاً طباعية متكاملة")) {
    mergedHero.subtitleAr = DEFAULT_SITE_CONFIG.hero.subtitleAr;
    mergedHero.subtitleTr = DEFAULT_SITE_CONFIG.hero.subtitleTr;
  }
  if (!mergedHero.primaryButtonTextAr || mergedHero.primaryButtonTextAr.includes("تصفح المتجر والمطبوعات")) {
    mergedHero.primaryButtonTextAr = DEFAULT_SITE_CONFIG.hero.primaryButtonTextAr;
    mergedHero.primaryButtonTextTr = DEFAULT_SITE_CONFIG.hero.primaryButtonTextTr;
  }
  if (!mergedHero.secondaryButtonTextAr || mergedHero.secondaryButtonTextAr.includes("عروض الأسعار")) {
    mergedHero.secondaryButtonTextAr = DEFAULT_SITE_CONFIG.hero.secondaryButtonTextAr;
    mergedHero.secondaryButtonTextTr = DEFAULT_SITE_CONFIG.hero.secondaryButtonTextTr;
  }
  return mergedHero;
}


const LEGACY_STARTER_FAQ_IDS = new Set(['faq-1', 'faq-2', 'faq-3']);


export const DEFAULT_PRODUCT_FAQS = DEFAULT_SITE_CONFIG.faq.items;


export function resolveSiteFaqConfig(faqData?: any) {
  const merged = { ...DEFAULT_SITE_CONFIG.faq, ...(faqData || {}) };
  if (!Array.isArray(faqData?.items)) {
    return {
      ...merged,
      items: DEFAULT_SITE_CONFIG.faq.items,
    };
  }
  const storedItems = faqData.items;
  const isUntouchedLegacyThree =
    storedItems.length > 0 &&
    storedItems.length <= 3 &&
    storedItems.every((it: any) => LEGACY_STARTER_FAQ_IDS.has(String(it?.id || ''))) &&
    storedItems.some((it: any) => String(it?.qAr || '').includes('كيف يمكنني رفع تصميم مخصص لمطبوعاتي'));

  return {
    ...merged,
    items: isUntouchedLegacyThree ? DEFAULT_SITE_CONFIG.faq.items : storedItems,
  };
}


/**
 * Fetch Home Page Site Configuration from Firestore
 */
export async function getSiteConfigFromFirestore(): Promise<SiteConfig> {
  try {
    const configRef = doc(db, SITE_CONFIG_COL, HOMEPAGE_CONFIG_DOC);
    const docSnap = await getDoc(configRef);
    if (docSnap.exists()) {
      const data = docSnap.data() as SiteConfig;
      const cleanedHero = sanitizeHeroConfig(data?.hero);
      const sanitizedSystem = sanitizePublicSettings({
        ...(data?.systemSettings || {}),
        paymentPublic: data?.paymentPublic || data?.systemSettings?.paymentPublic,
      });
      return {
        ...DEFAULT_SITE_CONFIG,
        ...data,
        hero: cleanedHero,
        paymentPublic: sanitizedSystem.paymentPublic,
        systemSettings: sanitizedSystem,
        promos: { ...DEFAULT_SITE_CONFIG.promos, ...(data?.promos || {}) },
        stats: { ...DEFAULT_SITE_CONFIG.stats, ...(data?.stats || {}) },
        partners: Array.isArray(data?.partners) ? data.partners : DEFAULT_SITE_CONFIG.partners,
        mostRequested: { ...DEFAULT_SITE_CONFIG.mostRequested, ...(data?.mostRequested || {}) },
        portfolio: { ...DEFAULT_SITE_CONFIG.portfolio, ...(data?.portfolio || {}) },
        journey: { ...DEFAULT_SITE_CONFIG.journey, ...(data?.journey || {}) },
        testimonials: { ...DEFAULT_SITE_CONFIG.testimonials, ...(data?.testimonials || {}) },
        faq: resolveSiteFaqConfig(data?.faq),
        legalDocs: data?.legalDocs,
        footerSocial: { ...DEFAULT_SITE_CONFIG.footerSocial, ...(data?.footerSocial || {}) }
      };
    }
    return DEFAULT_SITE_CONFIG;
  } catch (error) {
    console.warn("Could not fetch site_config from Firestore, using defaults:", error);
    return DEFAULT_SITE_CONFIG;
  }
}


const siteConfigSubscribers = new Set<(config: SiteConfig) => void>();
let sharedSiteConfigUnsub: (() => void) | null = null;
let cachedSiteConfig: SiteConfig | null = null;
let hasSiteConfigSynced = false;
let siteConfigSyncInFlight = false;

function normalizeSiteConfigPayload(data: Partial<SiteConfig> | null | undefined): SiteConfig {
  if (!data || typeof data !== 'object') return DEFAULT_SITE_CONFIG;
  const cleanedHero = sanitizeHeroConfig(data?.hero);
  const sanitizedSystem = sanitizePublicSettings({
    ...(data?.systemSettings || {}),
    paymentPublic: data?.paymentPublic || (data?.systemSettings as any)?.paymentPublic,
  });
  return {
    ...DEFAULT_SITE_CONFIG,
    ...data,
    hero: cleanedHero,
    paymentPublic: sanitizedSystem.paymentPublic,
    systemSettings: sanitizedSystem,
    promos: { ...DEFAULT_SITE_CONFIG.promos, ...(data?.promos || {}) },
    stats: { ...DEFAULT_SITE_CONFIG.stats, ...(data?.stats || {}) },
    partners: Array.isArray(data?.partners) ? data.partners : DEFAULT_SITE_CONFIG.partners,
    mostRequested: { ...DEFAULT_SITE_CONFIG.mostRequested, ...(data?.mostRequested || {}) },
    portfolio: { ...DEFAULT_SITE_CONFIG.portfolio, ...(data?.portfolio || {}) },
    journey: { ...DEFAULT_SITE_CONFIG.journey, ...(data?.journey || {}) },
    testimonials: { ...DEFAULT_SITE_CONFIG.testimonials, ...(data?.testimonials || {}) },
    faq: resolveSiteFaqConfig(data?.faq),
    legalDocs: data?.legalDocs,
    footerSocial: { ...DEFAULT_SITE_CONFIG.footerSocial, ...(data?.footerSocial || {}) }
  };
}

function applySiteConfigUpdate(rawData: Partial<SiteConfig> | null | undefined): SiteConfig {
  const merged = normalizeSiteConfigPayload(rawData);
  cachedSiteConfig = merged;
  hasSiteConfigSynced = true;
  if ((rawData as any)?.quotaControls && typeof (rawData as any).quotaControls === 'object') {
    setFirestoreQuotaControlsLocal((rawData as any).quotaControls);
  }
  try {
    localStorage.setItem('alaa_site_config', JSON.stringify(merged));
  } catch (_) {}
  siteConfigSubscribers.forEach((cb) => cb(merged));
  return merged;
}

/**
 * Shared zero-quota listener for site_config:
 * Uses server public cache (0 Firestore reads) + instant local updates on admin save.
 */
export function listenToSiteConfig(callback: (config: SiteConfig) => void) {
  try {
    if (cachedSiteConfig) {
      callback(cachedSiteConfig);
    } else if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem('alaa_site_config');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            cachedSiteConfig = normalizeSiteConfigPayload(parsed as SiteConfig);
            callback(cachedSiteConfig);
          }
        }
      } catch {}
    }

    siteConfigSubscribers.add(callback);

    const handleLocalUpdate = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail && typeof detail === 'object') {
        const merged = normalizeSiteConfigPayload(detail);
        cachedSiteConfig = merged;
        hasSiteConfigSynced = true;
        callback(merged);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('alaa-site-config-updated', handleLocalUpdate);
    }

    if (!hasSiteConfigSynced && !siteConfigSyncInFlight) {
      siteConfigSyncInFlight = true;
      (async () => {
        try {
          // Layer 1: Shared server cache (0 Firestore reads across all visitors)
          const serverMeta = await fetchStorefrontPublicCache(false);
          if (serverMeta.siteConfig && typeof serverMeta.siteConfig === 'object') {
            applySiteConfigUpdate(serverMeta.siteConfig as Partial<SiteConfig>);
            return;
          }

          if (isFirestoreQuotaExhaustedNow()) {
            if (!cachedSiteConfig) callback(DEFAULT_SITE_CONFIG);
            return;
          }

          // Layer 2: Single one-time getDoc only if server cache is cold
          const configRef = doc(db, SITE_CONFIG_COL, HOMEPAGE_CONFIG_DOC);
          const docSnap = await getDoc(configRef);
          if (docSnap.exists()) {
            const merged = applySiteConfigUpdate(docSnap.data() as SiteConfig);
            void pushStorefrontMetaSnapshotToServer({ siteConfig: merged });
          } else {
            cachedSiteConfig = DEFAULT_SITE_CONFIG;
            hasSiteConfigSynced = true;
            siteConfigSubscribers.forEach((cb) => cb(DEFAULT_SITE_CONFIG));
          }
        } catch (error) {
          if (isFirestoreQuotaError(error)) {
            warnFirestoreQuotaOnce('site_config');
          } else {
            console.warn("Error fetching site_config:", error);
          }
          siteConfigSubscribers.forEach((cb) => cb(cachedSiteConfig || DEFAULT_SITE_CONFIG));
        } finally {
          siteConfigSyncInFlight = false;
        }
      })();
    } else if (isFirestoreQuotaExhaustedNow() && !cachedSiteConfig) {
      callback(DEFAULT_SITE_CONFIG);
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('alaa-site-config-updated', handleLocalUpdate);
      }
      siteConfigSubscribers.delete(callback);
      if (siteConfigSubscribers.size === 0 && sharedSiteConfigUnsub) {
        sharedSiteConfigUnsub();
        sharedSiteConfigUnsub = null;
      }
    };
  } catch (err) {
    console.error("Error setting up site_config listener:", err);
    callback(cachedSiteConfig || DEFAULT_SITE_CONFIG);
    return () => {};
  }
}


/**
 * Automatically logs a critical system error to the Firestore 'system_logs' collection.
 * Also stores in local storage fallback so offline/network crash reports are never lost.
 */
export async function logSystemErrorToFirestore(errorData: Partial<SystemLog>): Promise<string> {
  const logId = errorData.id || `err_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const currentUser = auth.currentUser;
  
  const payload: SystemLog = {
    id: logId,
    type: errorData.type || 'critical_error',
    message: String(errorData.message || 'Unknown runtime error'),
    friendlyMessage: errorData.friendlyMessage || 'عذراً، حدث خطأ فني، فريقنا يعمل على إصلاحه',
    errorName: errorData.errorName || (errorData.type === 'page_404' ? 'NotFoundError' : 'RuntimeError'),
    stack: errorData.stack || undefined,
    componentStack: errorData.componentStack || undefined,
    url: errorData.url || (typeof window !== 'undefined' ? window.location.href : ''),
    pathname: errorData.pathname || (typeof window !== 'undefined' ? (window.location.pathname + window.location.hash) : ''),
    userAgent: errorData.userAgent || (typeof navigator !== 'undefined' ? navigator.userAgent : ''),
    userId: errorData.userId || currentUser?.uid || undefined,
    userEmail: errorData.userEmail || currentUser?.email || undefined,
    userName: errorData.userName || currentUser?.displayName || undefined,
    timestamp: errorData.timestamp || new Date().toISOString(),
    resolved: false,
    metadata: errorData.metadata || {}
  };

  // 1. Local fallback storage
  try {
    if (typeof localStorage !== 'undefined') {
      const localLogsRaw = localStorage.getItem('alaa_system_logs') || '[]';
      const localLogs: SystemLog[] = JSON.parse(localLogsRaw);
      const updated = [payload, ...localLogs.filter(l => l.id !== logId)].slice(0, 150);
      localStorage.setItem('alaa_system_logs', JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('alaa-system-log-recorded', { detail: payload }));
    }
  } catch (localErr) {
    console.warn("Could not cache system log locally:", localErr);
  }

  // 2. Unified Server Error Log mirroring (skip noisy 404s)
  if (payload.type !== 'page_404') {
    reportClientErrorToServer({
      error: payload.message,
      source: payload.type === 'firebase_error' ? 'firebase_client' : 'client',
      code: payload.errorName,
      operation: payload.type,
      page: payload.pathname || '/',
      info: payload.stack ? String(payload.stack).slice(0, 400) : undefined,
    });
  }

  // 3. Firestore Cloud Logging (only when authenticated, and skip non-critical noise when quota saver is active)
  if (!auth.currentUser) {
    return logId;
  }
  const isNonCriticalNoise = payload.type === 'unhandled_rejection' || payload.type === 'page_404';
  if (isNonCriticalNoise && !getFirestoreQuotaControls().logNonCriticalErrorsToCloud) {
    return logId;
  }
  try {
    const safePayload = cleanUndefined({
      ...payload,
      message: String(payload.message || '').slice(0, 1800)
    });
    const logRef = doc(db, SYSTEM_LOGS_COL, logId);
    await setDoc(logRef, safePayload);
    console.info(`🛡️ [System Log] Critical error successfully logged to Firestore (ID: ${logId})`);
  } catch (firestoreErr) {
    console.warn("Could not sync system error log to Firestore (offline or permission):", firestoreErr);
  }

  return logId;
}


const CATEGORY_OVERRIDES_DOC_ID = "category_overrides_v7";


type CategoryOverridesMap = Record<number, { nameAr?: string; nameTr?: string; nameEn?: string; icon?: string; umbrellaId?: number }>;

type CategoryOverridesCallback = (overridesMap: CategoryOverridesMap, customCategories?: Category[]) => void;


const categoryOverridesSubscribers = new Set<CategoryOverridesCallback>();

let sharedCategoryOverridesUnsub: (() => void) | null = null;

let cachedCategoryOverrides: { map: CategoryOverridesMap; customList: Category[] } | null = null;
let hasCategoryOverridesSynced = false;
let categoryOverridesSyncInFlight = false;

export function broadcastCategoryOverridesUpdatedLocally(map: CategoryOverridesMap, customList: Category[] = []) {
  cachedCategoryOverrides = { map, customList };
  hasCategoryOverridesSynced = true;
  try {
    localStorage.setItem('alaa_custom_categories_v7_map', JSON.stringify(map));
    localStorage.setItem('alaa_custom_categories_v7_list', JSON.stringify(customList));
  } catch (_) {}
  categoryOverridesSubscribers.forEach((cb) => cb(map, customList));
  void pushStorefrontMetaSnapshotToServer({
    categoryOverrides: { overridesMap: map, customCategories: customList }
  });
}

function readLocalCategoryOverrides(): { map: CategoryOverridesMap; customList: Category[] } {
  try {
    const raw = localStorage.getItem('alaa_custom_categories_v7_map');
    const rawCustom = localStorage.getItem('alaa_custom_categories_v7_list');
    return {
      map: raw ? JSON.parse(raw) : {},
      customList: rawCustom ? JSON.parse(rawCustom) : []
    };
  } catch (_) {
    return { map: {}, customList: [] };
  }
}

function ensureSharedCategoryOverridesHydrated() {
  if (hasCategoryOverridesSynced || categoryOverridesSyncInFlight) return;
  categoryOverridesSyncInFlight = true;
  (async () => {
    try {
      // Layer 1: Shared server cache (0 Firestore reads across all visitors)
      const serverMeta = await fetchStorefrontPublicCache(false);
      if (serverMeta.categoryOverrides && typeof serverMeta.categoryOverrides === 'object') {
        const map: CategoryOverridesMap = serverMeta.categoryOverrides.overridesMap || {};
        const customList: Category[] = Array.isArray(serverMeta.categoryOverrides.customCategories)
          ? serverMeta.categoryOverrides.customCategories
          : [];
        cachedCategoryOverrides = { map, customList };
        hasCategoryOverridesSynced = true;
        try {
          localStorage.setItem('alaa_custom_categories_v7_map', JSON.stringify(map));
          localStorage.setItem('alaa_custom_categories_v7_list', JSON.stringify(customList));
        } catch (_) {}
        categoryOverridesSubscribers.forEach((cb) => cb(map, customList));
        return;
      }

      if (isFirestoreQuotaExhaustedNow()) {
        const local = cachedCategoryOverrides || readLocalCategoryOverrides();
        cachedCategoryOverrides = local;
        categoryOverridesSubscribers.forEach((cb) => cb(local.map, local.customList));
        return;
      }

      // Layer 2: Single one-time getDoc only if server cache is cold
      const docRef = doc(db, 'admin_settings', CATEGORY_OVERRIDES_DOC_ID);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const data = docSnap.data();
        const map: CategoryOverridesMap = data.overridesMap || {};
        const customList: Category[] = Array.isArray(data.customCategories) ? data.customCategories : [];
        cachedCategoryOverrides = { map, customList };
        hasCategoryOverridesSynced = true;
        try {
          localStorage.setItem('alaa_custom_categories_v7_map', JSON.stringify(map));
          localStorage.setItem('alaa_custom_categories_v7_list', JSON.stringify(customList));
        } catch (_) {}
        categoryOverridesSubscribers.forEach((cb) => cb(map, customList));
        void pushStorefrontMetaSnapshotToServer({
          categoryOverrides: { overridesMap: map, customCategories: customList }
        });
      } else {
        const local = readLocalCategoryOverrides();
        cachedCategoryOverrides = local;
        hasCategoryOverridesSynced = true;
        categoryOverridesSubscribers.forEach((cb) => cb(local.map, local.customList));
      }
    } catch (error) {
      if (isFirestoreQuotaError(error)) {
        warnFirestoreQuotaOnce('category_overrides');
      } else {
        console.warn("Error fetching category overrides:", error);
      }
      const local = cachedCategoryOverrides || readLocalCategoryOverrides();
      categoryOverridesSubscribers.forEach((cb) => cb(local.map, local.customList));
    } finally {
      categoryOverridesSyncInFlight = false;
    }
  })();
}


/**
 * Shared zero-quota listener for category overrides and custom categories (server cache first)
 */
export function listenToCategoryOverrides(callback: CategoryOverridesCallback): () => void {
  if (cachedCategoryOverrides) {
    callback(cachedCategoryOverrides.map, cachedCategoryOverrides.customList);
  } else if (typeof localStorage !== 'undefined') {
    const local = readLocalCategoryOverrides();
    if (Object.keys(local.map).length > 0 || local.customList.length > 0) {
      cachedCategoryOverrides = local;
      callback(local.map, local.customList);
    }
  }
  categoryOverridesSubscribers.add(callback);
  ensureSharedCategoryOverridesHydrated();

  return () => {
    categoryOverridesSubscribers.delete(callback);
    if (categoryOverridesSubscribers.size === 0 && sharedCategoryOverridesUnsub) {
      sharedCategoryOverridesUnsub();
      sharedCategoryOverridesUnsub = null;
    }
  };
}
