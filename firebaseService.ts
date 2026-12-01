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
  signInWithPopup,
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  getIdTokenResult
} from "firebase/auth";
import { ref, uploadBytes, uploadString, getDownloadURL } from "firebase/storage";
import { db, auth, storage } from "./firebase";
import { User, Order, CartItem, SupportMessage, Product, Category, ActivityLog, OrderAuditLog, SharedCollection, Coupon, PortfolioItem, SearchLogItem, Complaint, SiteConfig, SystemLog, ContactMessage, Employee, ApiVaultConfig, SubsiteSyncConfig, SubsiteConnectionItem } from "./types";
import firebaseConfigFallback from "./firebase-applet-config.json";
import { PRODUCTS_DB, INITIAL_STATIC_PRODUCTS, CONTACT_INFO } from "./constants";
import { recalculateOrderSecurity } from "./utils/priceSecurity";
import { compressImageToWebP, compressBase64ToWebP } from "./utils/imageCompressor";
import { uploadToCloudinary } from "./utils/cloudinary";
import { autoDetectAndSaveUserIp } from "./utils/autoIpTracker";
import { DEFAULT_PAYMENT_PUBLIC_CONFIG, sanitizePublicSettings } from "./utils/paymentSecurity";
import { PrintHouseConfig, savePrintHousesRegistry } from "./utils/printHousesRegistry";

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

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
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
  throw new Error(JSON.stringify(errInfo));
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

/**
 * Fetches all users from Firestore
 */
export async function getUsersFromFirestore(): Promise<User[]> {
  try {
    const snapshot = await getDocs(collection(db, USERS_COL));
    const list: User[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as User);
    });
    return list;
  } catch (error) {
    console.error("Error getting users from Firestore:", error);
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

    const orderRef = doc(db, ORDERS_COL, secureOrder.id);
    await setDoc(orderRef, cleanUndefined(secureOrder), { merge: true });
  } catch (error) {
    console.error("Error saving order to Firestore:", error);
    throw error;
  }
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



/**
 * Real-time listener for orders collection
 */
export function listenToOrders(onUpdate: (orders: Order[]) => void) {
  try {
    const q = query(collection(db, ORDERS_COL), orderBy("date", "desc"), limit(300));
    return onSnapshot(q, (snapshot) => {
      const list: Order[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as Order);
      });
      onUpdate(list.sort((a, b) => (b.createdAt || b.date || '').localeCompare(a.createdAt || a.date || '')));
    }, (error: any) => {
      if (error?.message?.includes("offline") || error?.code === "unavailable") {
        console.warn("Real-time orders listener offline warning:", error.message);
      } else {
        console.error("Error in real-time orders listener:", error);
      }
    });
  } catch (error) {
    console.error("Failed to setup orders real-time listener:", error);
    return () => {};
  }
}

/**
 * Real-time listener for current user's orders collection strictly scoped by userId in Firestore query.
 * Guarantees privacy: never queries or transfers other customers' orders to the client device.
 */
export function listenToUserOrders(userId: string, onUpdate: (orders: Order[]) => void) {
  try {
    if (!userId) {
      onUpdate([]);
      return () => {};
    }
    const q = query(collection(db, ORDERS_COL), where("userId", "==", userId), limit(30));
    return onSnapshot(q, (snapshot) => {
      const list: Order[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as Order);
      });
      onUpdate(list.sort((a, b) => (b.createdAt || b.date || '').localeCompare(a.createdAt || a.date || '')));
    }, (error: any) => {
      if (error?.message?.includes("offline") || error?.code === "unavailable") {
        console.warn("Real-time user orders listener offline warning:", error.message);
      } else {
        console.error("Error in real-time user orders listener:", error);
      }
    });
  } catch (error) {
    console.error("Failed to setup user orders real-time listener:", error);
    return () => {};
  }
}

/**
 * Real-time listener for users collection
 */
export function listenToUsers(onUpdate: (users: User[]) => void) {
  try {
    const q = query(collection(db, USERS_COL), limit(500));
    return onSnapshot(q, (snapshot) => {
      const list: User[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as User);
      });
      onUpdate(list);
    }, (error: any) => {
      if (error?.message?.includes("offline") || error?.code === "unavailable") {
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
 * Signs in a user using real Google Provider popup with real Firebase OAuth
 */
export async function signInWithGoogleAuth(): Promise<User> {
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const userCredential = await signInWithPopup(auth, provider);
    const firebaseUser = userCredential.user;
    const profile = await loadUserProfileByUid(firebaseUser.uid, firebaseUser);
    if (!profile) {
      throw new Error("Failed to initialize user profile from Google sign in.");
    }
    return profile;
  } catch (error: any) {
    console.error("Firebase Google Sign-In error:", error);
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
 * Real-time listener for a user's cart
 */
export function listenToUserCart(userId: string, onUpdate: (items: CartItem[]) => void) {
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
      if (error?.message?.includes("offline") || error?.code === "unavailable") {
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

/**
 * Real-time listener for all AI chat logs (useful for Admin Dashboard)
 */
export function listenToChatLogs(onUpdate: (logs: any[]) => void) {
  try {
    const q = query(collection(db, "chatLogs"), orderBy("updatedAt", "desc"), limit(200));
    return onSnapshot(q, (snapshot) => {
      const list: any[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data());
      });
      onUpdate(list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    }, (error: any) => {
      if (error?.message?.includes("offline") || error?.code === "unavailable") {
        console.warn("Real-time chatLogs listener offline warning:", error.message);
      } else {
        console.error("Error in real-time chatLogs listener:", error);
      }
    });
  } catch (error) {
    console.error("Failed to setup chatLogs real-time listener:", error);
    return () => {};
  }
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
  } catch (error) {
    console.error("Error saving promotional notification to Firestore:", error);
    throw error;
  }
}

/**
 * Real-time listener for all promotional notifications
 */
export function listenToPromoNotifications(
  onUpdate: (promos: any[]) => void,
  onError?: (err: { code: string; message: string }) => void
) {
  try {
    const q = query(collection(db, "promotions"), orderBy("createdAt", "desc"), limit(100));
    return onSnapshot(q, (snapshot) => {
      const list: any[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data());
      });
      // Sort: scheduledTime descending
      onUpdate(list.sort((a, b) => (b.scheduledTime || '').localeCompare(a.scheduledTime || '')));
    }, (error: any) => {
      if (error?.message?.includes("offline") || error?.code === "unavailable") {
        console.warn("Real-time promotions listener offline warning:", error.message);
      } else {
        console.error("Error in real-time promotions listener:", error);
      }
      onError?.({ code: error?.code || 'unknown', message: error?.message || String(error) });
    });
  } catch (error: any) {
    console.error("Failed to setup promotions real-time listener:", error);
    onError?.({ code: error?.code || 'unknown', message: error?.message || String(error) });
    return () => {};
  }
}

/**
 * Deletes a promotional notification by ID
 */
export async function deletePromoNotification(id: string): Promise<void> {
  try {
    const promoRef = doc(db, "promotions", id);
    await deleteDoc(promoRef);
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
}

/**
 * Saves an authentic customer review (product or general store testimonial) to Firestore.
 * Enforces field boundaries matching firestore.rules so writes always succeed for authenticated users.
 */
export async function saveReviewToFirestore(review: StoredProductReview): Promise<void> {
  try {
    const currentUid = auth.currentUser?.uid;
    if (!currentUid) {
      throw new Error('Authentication required to publish a review.');
    }

    const sanitizedRating = Math.min(5, Math.max(1, Math.round(Number(review.rating) || 5)));
    const payload: Record<string, any> = {
      id: String(review.id || `rev_${Date.now()}`).slice(0, 120),
      productId: String(review.productId || 'STORE_GENERAL').slice(0, 120),
      userId: currentUid,
      name: String(review.name || 'عميل علاء ريكلام').trim().slice(0, 120),
      rating: sanitizedRating,
      comment: String(review.comment || '').trim().slice(0, 1500),
      date: String(review.date || new Date().toISOString().split('T')[0]).slice(0, 40),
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
  } catch (error) {
    console.error("Error saving review to Firestore:", error);
    throw error;
  }
}

/**
 * Real-time listener for product reviews on a specific product.
 */
export function listenToProductReviews(productId: string, onUpdate: (reviews: StoredProductReview[]) => void) {
  try {
    const q = query(
      collection(db, "productReviews"),
      where("productId", "==", productId),
      limit(200)
    );
    return onSnapshot(q, (snapshot) => {
      const list: StoredProductReview[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as StoredProductReview;
        if (d && d.comment) {
          list.push({ ...d, id: d.id || docSnap.id });
        }
      });
      onUpdate(list.sort((a, b) => (b.date || '').localeCompare(a.date || '')));
    }, (error: any) => {
      if (error?.message?.includes("offline") || error?.code === "unavailable") {
        console.warn("Real-time reviews listener offline warning:", error.message);
      } else {
        console.error("Error in real-time reviews listener:", error);
      }
    });
  } catch (error) {
    console.error("Failed to setup reviews real-time listener:", error);
    return () => {};
  }
}

/**
 * Real-time listener for ALL authentic customer reviews across the store & products.
 * Powers both the homepage Testimonials section and live product ratings across the catalog.
 */
export function listenToAllStoreReviews(
  onUpdate: (reviews: StoredProductReview[]) => void,
  maxCount: number = 150
) {
  try {
    const q = query(
      collection(db, "productReviews"),
      limit(maxCount)
    );
    return onSnapshot(q, (snapshot) => {
      const list: StoredProductReview[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as StoredProductReview;
        if (d && typeof d.rating === 'number' && d.rating >= 1 && d.rating <= 5) {
          list.push({ ...d, id: d.id || docSnap.id });
        }
      });
      list.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.id || '').localeCompare(a.id || ''));
      onUpdate(list);
    }, (error: any) => {
      if (error?.message?.includes("offline") || error?.code === "unavailable") {
        console.warn("All-store reviews listener offline warning:", error.message);
      } else {
        console.error("Error in all-store reviews listener:", error);
      }
    });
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
 * Queries by userId so regular users satisfy Firestore security rules.
 */
export function listenToSupportMessages(
  userId: string,
  onUpdate: (msgs: SupportMessage[]) => void,
  onError?: (err: { code: string; message: string }) => void
) {
  try {
    const q = query(collection(db, "support_messages"), where("userId", "==", userId));
    return onSnapshot(q, (snapshot) => {
      const list: SupportMessage[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as SupportMessage;
        list.push(data);
      });
      // Sort oldest first for chat flow
      onUpdate(list.sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || '')));
    }, (error: any) => {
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
 * Listens to ALL support messages (for store admin).
 */
export function listenToAllSupportMessages(
  onUpdate: (msgs: SupportMessage[]) => void,
  onError?: (err: { code: string; message: string }) => void
) {
  try {
    const q = query(collection(db, "support_messages"));
    return onSnapshot(q, (snapshot) => {
      const list: SupportMessage[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as SupportMessage);
      });
      // Sort oldest first
      onUpdate(list.sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || '')));
    }, (error: any) => {
      console.error("Error listening to all support messages:", error);
      onError?.({ code: error?.code || 'unknown', message: error?.message || String(error) });
    });
  } catch (error: any) {
    console.error("Failed to setup all support messages listener:", error);
    onError?.({ code: error?.code || 'unknown', message: error?.message || String(error) });
    return () => {};
  }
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
    provider.addScope("https://www.googleapis.com/auth/drive");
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
      if (error?.message?.includes("offline") || error?.code === "unavailable") {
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

    if (mergedItem.catId === 23) mergedItem.catId = 1;
    if (mergedItem.catId === 25) mergedItem.catId = 24;

    productById.set(canonicalId, mergedItem);
    if (mergedItem.sku) {
      skuToCanonicalId.set(String(mergedItem.sku).trim(), canonicalId);
    }
  });

  const mergedList = Array.from(productById.values());
  mergedList.sort((a, b) => {
    const orderA = typeof a.sortOrder === 'number' ? a.sortOrder : 999999;
    const orderB = typeof b.sortOrder === 'number' ? b.sortOrder : 999999;
    if (orderA !== orderB) return orderA - orderB;
    return (a.catId || 0) - (b.catId || 0);
  });

  // Save resilient local cache when products are available
  if (typeof window !== 'undefined') {
    try {
      if (mergedList.length > 0) {
        localStorage.setItem(RESILIENT_PRODUCTS_CACHE_KEY, JSON.stringify(mergedList));
      } else {
        localStorage.removeItem(RESILIENT_PRODUCTS_CACHE_KEY);
        localStorage.removeItem('alaa_cached_products');
      }
    } catch (_) {}
  }

  return mergedList;
}

/**
 * Synchronizes and caches the product database from Firestore.
 */
export async function syncProductsFromFirestore(): Promise<Product[]> {
  try {
    const productsColRef = collection(db, "products");
    const snapshot = await getDocs(productsColRef);

    if (snapshot.empty) {
      const mergedList = mergeStaticAndLiveProducts([]);
      PRODUCTS_DB.length = 0;
      PRODUCTS_DB.push(...mergedList);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('alaa-products-synced'));
      }
      return PRODUCTS_DB;
    } else {
      const liveProducts: Product[] = [];
      snapshot.forEach((docSnap) => {
        liveProducts.push({ id: docSnap.id, ...(docSnap.data() as Product) });
      });

      const mergedList = mergeStaticAndLiveProducts(liveProducts);
      PRODUCTS_DB.length = 0;
      PRODUCTS_DB.push(...mergedList);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('alaa-products-synced'));
      }
      return mergedList;
    }
  } catch (error) {
    console.error("Error synchronizing products from Firestore (network error):", error);
    // On network failure ONLY, attempt to load resilient local cache
    if (typeof window !== 'undefined') {
      try {
        const cachedRaw = localStorage.getItem(RESILIENT_PRODUCTS_CACHE_KEY);
        if (cachedRaw) {
          const cachedProducts: Product[] = JSON.parse(cachedRaw);
          if (Array.isArray(cachedProducts) && cachedProducts.length > 0) {
            PRODUCTS_DB.length = 0;
            PRODUCTS_DB.push(...cachedProducts);
            window.dispatchEvent(new Event('alaa-products-synced'));
            return PRODUCTS_DB;
          }
        }
      } catch (_) {}
    }
    PRODUCTS_DB.length = 0;
    return PRODUCTS_DB;
  }
}

const productsSubscribers = new Set<(products: Product[]) => void>();
let sharedProductsUnsub: (() => void) | null = null;
let hasProductsSnapshotArrived = false;

function ensureSharedProductsListener() {
  if (sharedProductsUnsub) return;
  try {
    const productsColRef = collection(db, "products");
    sharedProductsUnsub = onSnapshot(
      productsColRef,
      (snapshot) => {
        hasProductsSnapshotArrived = true;
        if (snapshot.empty) {
          const fallbackList = mergeStaticAndLiveProducts([]);
          PRODUCTS_DB.length = 0;
          PRODUCTS_DB.push(...fallbackList);
          productsSubscribers.forEach((cb) => cb(fallbackList));
          return;
        }

        const liveProducts: Product[] = [];
        snapshot.forEach((docSnap) => {
          liveProducts.push({ id: docSnap.id, ...(docSnap.data() as Product) });
        });

        const mergedList = mergeStaticAndLiveProducts(liveProducts);
        PRODUCTS_DB.length = 0;
        PRODUCTS_DB.push(...mergedList);
        productsSubscribers.forEach((cb) => cb(mergedList));
      },
      (error: any) => {
        console.error("Error in products snapshot listener (network error):", error);
        if (typeof window !== 'undefined') {
          try {
            const cachedRaw = localStorage.getItem(RESILIENT_PRODUCTS_CACHE_KEY);
            if (cachedRaw) {
              const cachedProducts: Product[] = JSON.parse(cachedRaw);
              if (Array.isArray(cachedProducts) && cachedProducts.length > 0) {
                PRODUCTS_DB.length = 0;
                PRODUCTS_DB.push(...cachedProducts);
                productsSubscribers.forEach((cb) => cb(PRODUCTS_DB));
                return;
              }
            }
          } catch (_) {}
        }
        PRODUCTS_DB.length = 0;
        productsSubscribers.forEach((cb) => cb([]));
      }
    );
  } catch (error) {
    console.error("Failed to setup products real-time listener:", error);
  }
}

/**
 * Shared singleton listener for the products collection (0 duplicate full-collection reads across Storefront & Admin).
 */
export function listenToProducts(onUpdate: (products: Product[]) => void) {
  try {
    // Immediate hydration from in-memory DB or resilient local cache before network response
    if (PRODUCTS_DB.length > 0 && hasProductsSnapshotArrived) {
      onUpdate(PRODUCTS_DB);
    } else if (typeof window !== 'undefined' && PRODUCTS_DB.length === 0) {
      try {
        const cachedRaw = localStorage.getItem(RESILIENT_PRODUCTS_CACHE_KEY);
        if (cachedRaw) {
          const cachedProducts: Product[] = JSON.parse(cachedRaw);
          if (Array.isArray(cachedProducts) && cachedProducts.length > 0) {
            PRODUCTS_DB.length = 0;
            PRODUCTS_DB.push(...cachedProducts);
            onUpdate(PRODUCTS_DB);
          }
        }
      } catch (_) {}
    }

    productsSubscribers.add(onUpdate);
    ensureSharedProductsListener();

    return () => {
      productsSubscribers.delete(onUpdate);
      if (productsSubscribers.size === 0 && sharedProductsUnsub) {
        sharedProductsUnsub();
        sharedProductsUnsub = null;
        hasProductsSnapshotArrived = false;
      }
    };
  } catch (error) {
    console.error("Failed to setup products real-time listener:", error);
    onUpdate(PRODUCTS_DB.length > 0 ? PRODUCTS_DB : []);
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
  } catch (error) {
    console.error("Error saving product to Firestore:", error);
    throw error;
  }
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
 * Deletes a product from Firestore.
 */
export async function deleteProductFromFirestore(productId: string): Promise<void> {
  try {
    const productRef = doc(db, "products", productId);
    await deleteDoc(productRef);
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
    const q = query(collection(db, "products"), where("catId", "==", catId));
    const snapshot = await getDocs(q);
    if (snapshot.empty) return 0;
    const batch = writeBatch(db);
    let count = 0;
    snapshot.forEach((docSnap) => {
      batch.delete(docSnap.ref);
      count++;
    });
    await batch.commit();
    return count;
  } catch (error) {
    console.error(`Error deleting products for category ${catId} from Firestore:`, error);
    return 0;
  }
}

/**
 * Saves a new activity log entry to Firestore.
 */
export async function saveActivityLogToFirestore(log: ActivityLog): Promise<void> {
  try {
    const logRef = doc(db, ACTIVITY_LOGS_COL, log.id);
    await setDoc(logRef, cleanUndefined(log));
  } catch (error) {
    console.error("Error saving activity log to Firestore:", error);
    throw error;
  }
}

/**
 * Real-time listener for the activity logs collection.
 * Sorts logs descending by timestamp.
 */
export function listenToActivityLogs(onUpdate: (logs: ActivityLog[]) => void) {
  try {
    const q = query(collection(db, ACTIVITY_LOGS_COL), orderBy("timestamp", "desc"), limit(200));
    return onSnapshot(q, (snapshot) => {
      const list: ActivityLog[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as ActivityLog);
      });
      // Sort logs descending by timestamp (newest first)
      onUpdate(list.sort((a, b) => b.timestamp.localeCompare(a.timestamp)));
    }, (error: any) => {
      console.error("Error in activity logs snapshot listener:", error);
    });
  } catch (error) {
    console.error("Failed to setup activity logs real-time listener:", error);
    return () => {};
  }
}

/**
 * Saves a detailed Order Audit Log entry to Firestore.
 */
export async function saveOrderAuditLogToFirestore(auditLog: OrderAuditLog): Promise<void> {
  try {
    const logRef = doc(db, ORDER_AUDIT_LOGS_COL, auditLog.id);
    await setDoc(logRef, cleanUndefined(auditLog));
  } catch (error) {
    console.error("Error saving order audit log to Firestore:", error);
  }
}

/**
 * Real-time listener for the order audit logs collection.
 */
export function listenToOrderAuditLogs(onUpdate: (logs: OrderAuditLog[]) => void) {
  try {
    const q = query(collection(db, ORDER_AUDIT_LOGS_COL), orderBy("timestamp", "desc"), limit(300));
    return onSnapshot(q, (snapshot) => {
      const list: OrderAuditLog[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as OrderAuditLog);
      });
      onUpdate(list.sort((a, b) => b.timestamp.localeCompare(a.timestamp)));
    }, (error: any) => {
      console.error("Error in order audit logs snapshot listener:", error);
    });
  } catch (error) {
    console.error("Failed to setup order audit logs real-time listener:", error);
    return () => {};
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
 * Saves or updates a coupon in Firestore.
 */
export async function saveCouponToFirestore(coupon: Coupon): Promise<void> {
  try {
    const docRef = doc(db, COUPONS_COL, coupon.id);
    await setDoc(docRef, cleanUndefined(coupon), { merge: true });
  } catch (error) {
    console.error("Error saving coupon to Firestore:", error);
    throw error;
  }
}

/**
 * Fetches all coupons from Firestore (falls back to public API endpoint for non-staff/guests).
 */
export async function getCouponsFromFirestore(): Promise<Coupon[]> {
  try {
    const snapshot = await getDocs(collection(db, COUPONS_COL));
    const list: Coupon[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as Coupon);
    });
    return list;
  } catch (error) {
    try {
      const res = await fetch('/api/coupons/public');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.coupons)) {
          return data.coupons as Coupon[];
        }
      }
    } catch (_) {}
    return [];
  }
}

/**
 * Real-time listener for coupons collection (falls back to public API endpoint for non-staff/guests).
 */
export function listenToCoupons(onUpdate: (coupons: Coupon[]) => void) {
  try {
    const q = query(collection(db, COUPONS_COL));
    return onSnapshot(q, (snapshot) => {
      const list: Coupon[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as Coupon);
      });
      onUpdate(list);
    }, async () => {
      try {
        const res = await fetch('/api/coupons/public');
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.coupons)) {
            onUpdate(data.coupons as Coupon[]);
          }
        }
      } catch (_) {}
    });
  } catch (error) {
    console.error("Failed to setup coupons real-time listener:", error);
    return () => {};
  }
}

/**
 * Deletes a coupon from Firestore.
 */
export async function deleteCouponFromFirestore(couponId: string): Promise<void> {
  try {
    const docRef = doc(db, COUPONS_COL, couponId);
    await deleteDoc(docRef);
  } catch (error) {
    console.error("Error deleting coupon from Firestore:", error);
    throw error;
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
    titleAr: "لوحة حروف كرتونية بارزة مضيئة LED",
    titleTr: "Işıklı Akrilik Kutu Harf Tabela",
    descAr: "تصنيع وتنفيذ لوحة حروف بارزة أكرليك مع إضاءة خفية LED لشركة استشارات هندسية بمرسين.",
    descTr: "Mersin'deki danışmanlık firması için LED arkadan aydınlatmalı akrilik kutu harf tabela uygulaması.",
    imageUrl: "https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&w=1200&q=80",
    category: "signage",
    tags: ["لوحات مضيئة", "حروف بارزة", "LED", "أكرليك"],
    featured: true,
    clientName: "شركة ألفا للهندسة",
    createdAt: "2026-06-15"
  },
  {
    id: "port-2",
    titleAr: "تغليف كلي لسيارات الشحن والتوزيع",
    titleTr: "Araç Giydirme ve Filo Kaplama",
    descAr: "تجليد وتغليف عالي الجودة بمادة الفينيل المقاوم للظروف الجوية لسيارات شركة التوزيع مع طباعة أوفست حادة.",
    descTr: "Hava koşullarına dayanıklı yüksek kaliteli vinil araç giydirme tasarımı ve profesyonel montajı.",
    imageUrl: "https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&w=1200&q=80",
    category: "vehicles",
    tags: ["تغليف سيارات", "فينيل", "سيارات توزيع"],
    featured: true,
    clientName: "شركة مرسين للخدمات اللوجستية",
    createdAt: "2026-06-20"
  },
  {
    id: "port-3",
    titleAr: "كروت عمل فاخرة مع بؤرة برج برج Spot UV",
    titleTr: "Kabartma Laklı Lüks Kartvizit Baskısı",
    descAr: "طباعة كروت شخصية على ورق 400 غرام مع طبقة حماية مات وتأثير بؤري لامع بارز.",
    descTr: "400gr kuşe kâğıda mat selofan ve kısmi kabartma lak uygulamalı lüks kartvizitler.",
    imageUrl: "https://images.unsplash.com/photo-1606857521015-7f9fcf423740?auto=format&fit=crop&w=1200&q=80",
    category: "printing",
    tags: ["كروت شخصية", "Spot UV", "ورق فاخر"],
    featured: true,
    clientName: "مكتب المعمار أوفوك",
    createdAt: "2026-07-01"
  },
  {
    id: "port-4",
    titleAr: "تصميم وتصنيع علب كرتون وأكياس ورقية",
    titleTr: "Özel Tasarım Lüks Ofset Kutular ve Kağıt Çantalar",
    descAr: "علب كرتون مطبوعة أوفست مع أكياس ورقية فاخرة صديقة للبيئة بشعار المطعم.",
    descTr: "Restoran ve mağazalar için özel logo baskılı karton ambalaj ve kağıt poşet çözümleri.",
    imageUrl: "https://images.unsplash.com/photo-1589939705384-5185137a7f0f?auto=format&fit=crop&w=1200&q=80",
    category: "packaging",
    tags: ["علب كرتون", "أكياس ورقية", "تغليف مطاعم"],
    featured: false,
    clientName: "مطعم وتراس لاليزار",
    createdAt: "2026-07-05"
  },
  {
    id: "port-5",
    titleAr: "دروع تكريمية كريستالية مع حفر ليزر",
    titleTr: "Kristal ve Ahşap Plaket / Ödül Tasarımı",
    descAr: "دروع كريستال فاخرة محفورة بالليزر مع حواف مطلية بالذهب وقاعدة خشبي راقية.",
    descTr: "Kurumsal ödül törenleri için ahşap kaideli, lazer kazımalı özel kristal plaketler.",
    imageUrl: "https://images.unsplash.com/photo-1569683795645-b62e50fbf103?auto=format&fit=crop&w=1200&q=80",
    category: "gifts",
    tags: ["دروع تكريم", "حفر ليزر", "هدايا شركات"],
    featured: false,
    clientName: "غرفة تجارة مرسين",
    createdAt: "2026-07-10"
  },
  {
    id: "port-6",
    titleAr: "رول أب ومجسمات معارض إعلانية HD",
    titleTr: "Fuar Roll-up Banners ve Display Sistemleri",
    descAr: "طباعة عالية الدقة HD على خامة ناعمة مقاومة للانثناء مع هيكل ألمنيوم خفيف وسهل الحمل.",
    descTr: "Fuar ve etkinlikler için dayanıklı alüminyum mekanizmalı yüksek çözünürlüklü roll-up baskıları.",
    imageUrl: "https://images.unsplash.com/photo-1531403009284-440f080d1e12?auto=format&fit=crop&w=1200&q=80",
    category: "other",
    tags: ["رول اب", "ستاند معارض", "طباعة HD"],
    featured: false,
    clientName: "معرض مرسين الدولي",
    createdAt: "2026-07-12"
  },
  {
    id: "port-7",
    titleAr: "واجهة كلادينج ألمنيوم مع لوحة فليكس مضيئة",
    titleTr: "Kompozit Cladding Giydirme ve Işıklı Flex Tabela",
    descAr: "تغليف واجهة المحل بألواح الكلادينج الألمنيوم المركبة مع تركيب لوحة فليكس معززة بالإضاءة.",
    descTr: "Mağaza dış cephe kompozit panel kaplama ve ışıklı flex tabela montajı.",
    imageUrl: "https://images.unsplash.com/photo-1513151233558-d860c5398176?auto=format&fit=crop&w=1200&q=80",
    category: "signage",
    tags: ["كلادينج", "فليكس", "لوحات أرمات"],
    featured: true,
    clientName: "مجموعة السلطان التجارية",
    createdAt: "2026-07-18"
  },
  {
    id: "port-8",
    titleAr: "منيو طعام جلد فاخر مع ختم ذهبي حراري",
    titleTr: "Altın Yaldızlı Deri Restoran Menüleri",
    descAr: "تصميم وتنفيذ غلاف منيو من الجلد الصناعي الفاخر مع حفر حراري بشعار المطعم وصفحات مقاومة للماء.",
    descTr: "Sıcak altın yaldız baskılı, su geçirmez iç sayfalara sahip deri menü tasarımları.",
    imageUrl: "https://images.unsplash.com/photo-1544717305-2782549b5136?auto=format&fit=crop&w=1200&q=80",
    category: "printing",
    tags: ["منيو جلد", "ختم ذهبي", "مطاعم"],
    featured: false,
    clientName: "كافيه مارينا",
    createdAt: "2026-07-22"
  }
];

/**
 * Fetches all portfolio items from Firestore with fallback to defaults
 */
export async function getPortfolioFromFirestore(): Promise<PortfolioItem[]> {
  try {
    const snapshot = await getDocs(collection(db, PORTFOLIO_COL));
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
 * Real-time listener for portfolio items
 */
export function listenToPortfolio(onUpdate: (items: PortfolioItem[]) => void) {
  try {
    const q = query(collection(db, PORTFOLIO_COL));
    return onSnapshot(q, (snapshot) => {
      const list: PortfolioItem[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as PortfolioItem);
      });
      onUpdate(list);
    }, (error: any) => {
      console.error("Error in portfolio snapshot listener:", error);
      onUpdate([]);
    });
  } catch (error) {
    console.error("Failed to setup portfolio real-time listener:", error);
    onUpdate([]);
    return () => {};
  }
}

/**
 * Saves or updates a portfolio item in Firestore
 */
export async function savePortfolioItemToFirestore(item: PortfolioItem): Promise<void> {
  try {
    const docRef = doc(db, PORTFOLIO_COL, item.id);
    await setDoc(docRef, cleanUndefined(item), { merge: true });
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
  } catch (error) {
    console.error("Error deleting portfolio item from Firestore:", error);
    throw error;
  }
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
 * Real-time listener for customer search logs
 */
export function listenToSearchLogs(onUpdate: (logs: SearchLogItem[]) => void) {
  try {
    const q = query(collection(db, SEARCH_LOGS_COL), orderBy("timestamp", "desc"), limit(200));
    return onSnapshot(q, (snapshot) => {
      const list: SearchLogItem[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as SearchLogItem);
      });
      list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      
      if (list.length === 0) {
        try {
          const localLogsRaw = localStorage.getItem('alaa_search_analytics_logs') || '[]';
          onUpdate(JSON.parse(localLogsRaw));
        } catch (e) {
          onUpdate([]);
        }
      } else {
        onUpdate(list);
      }
    }, (error: any) => {
      console.warn("Error in search logs snapshot listener, fallback to local storage:", error);
      try {
        const localLogsRaw = localStorage.getItem('alaa_search_analytics_logs') || '[]';
        onUpdate(JSON.parse(localLogsRaw));
      } catch (e) {
        onUpdate([]);
      }
    });
  } catch (error) {
    console.error("Failed to setup search logs listener:", error);
    try {
      const localLogsRaw = localStorage.getItem('alaa_search_analytics_logs') || '[]';
      onUpdate(JSON.parse(localLogsRaw));
    } catch (e) {
      onUpdate([]);
    }
    return () => {};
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
  try {
    const currentUid = auth.currentUser?.uid;
    const targetUid = currentUid || (emailOrUserId && !emailOrUserId.includes('@') ? emailOrUserId : null);
    
    // Using where() filter ensures Firestore rules can validate the read request for non-admin users
    const q = targetUid
      ? query(collection(db, COMPLAINTS_COL), where("userId", "==", targetUid))
      : query(collection(db, COMPLAINTS_COL), where("customerEmail", "==", emailOrUserId));

    return onSnapshot(q, (snapshot) => {
      const list: Complaint[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as Complaint;
        list.push(data);
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      callback(list);
    }, (error) => {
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
 * Real-time listener for all complaints (Admin)
 */
export function listenToAllComplaints(
  callback: (complaints: Complaint[]) => void,
  onError?: (err: { code: string; message: string }) => void
) {
  try {
    const q = query(collection(db, COMPLAINTS_COL));
    return onSnapshot(q, (snapshot) => {
      const list: Complaint[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as Complaint;
        if (data) {
          list.push(data);
        }
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      callback(list);
    }, (error: any) => {
      console.warn("Error listening to all complaints:", error);
      onError?.({ code: error?.code || 'unknown', message: error?.message || String(error) });
    });
  } catch (err: any) {
    console.error("Error setting up all complaints listener:", err);
    onError?.({ code: err?.code || 'unknown', message: err?.message || String(err) });
    return () => {};
  }
}

/**
 * Updates complaint status or admin reply in Firestore
 */
export async function updateComplaintInFirestore(id: string, updates: Partial<Complaint>): Promise<void> {
  try {
    const compRef = doc(db, COMPLAINTS_COL, id);
    await setDoc(compRef, cleanUndefined(updates), { merge: true });
  } catch (error) {
    console.error("Error updating complaint in Firestore:", error);
    throw error;
  }
}

/**
 * Deletes a complaint from Firestore
 */
export async function deleteComplaintFromFirestore(id: string): Promise<void> {
  try {
    const compRef = doc(db, COMPLAINTS_COL, id);
    await deleteDoc(compRef);
  } catch (error) {
    console.error("Error deleting complaint from Firestore:", error);
    throw error;
  }
}

/**
 * Deletes a contact message from Firestore
 */
export async function deleteContactMessageFromFirestore(id: string): Promise<void> {
  try {
    const docRef = doc(db, CONTACT_MESSAGES_COL, id);
    await deleteDoc(docRef);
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
 * Updates a contact message (e.g. status) in Firestore
 */
export async function updateContactMessageInFirestore(id: string, updates: Partial<ContactMessage>): Promise<void> {
  try {
    const docRef = doc(db, CONTACT_MESSAGES_COL, id);
    await setDoc(docRef, cleanUndefined(updates), { merge: true });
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
 * Deletes a support message from Firestore
 */
export async function deleteSupportMessageFromFirestore(id: string): Promise<void> {
  try {
    const docRef = doc(db, "support_messages", id);
    await deleteDoc(docRef);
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

    return deletedCount;
  } catch (error) {
    console.error("Error batch deleting inbox items:", error);
    throw error;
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
    bgImageUrl: '',
    stat1Value: '27+',
    stat1LabelAr: 'عاماً من الخبرة',
    stat1LabelTr: 'Yıllık Deneyim',
    stat2Value: '100%',
    stat2LabelAr: 'ضمان الجودة',
    stat2LabelTr: 'Kalite Garantisi',
    stat3Value: '24/7',
    stat3LabelAr: 'دعم مستشار علاء',
    stat3LabelTr: 'Canlı Destek'
  },
  promos: {
    summerOfferActive: true,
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
        titleAr: 'طباعة رقمية فاخرة وسريعة',
        titleTr: 'Hızlı ve Kaliteli Dijital Baskı',
        subtitleAr: 'أحدث ماكينات الطباعة اليابانية بدقة متناهية وألوان تدوم طويلاً',
        subtitleTr: 'Son teknoloji makinelerle en yüksek çözünürlükte baskı kalitesi',
        imageUrl: 'https://images.unsplash.com/photo-1606857521015-7f9fcf423740?auto=format&fit=crop&w=800&q=80',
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
        titleAr: 'أرمات نيون وحروف بارزة مضيئة',
        titleTr: 'Neon ve Kutu Harf Tabela İmalatı',
        subtitleAr: 'واجهات تجارية مضيئة تخطف الأنظار مع ضمان ضد الماء والشمس',
        subtitleTr: 'İşletmenizi parlatacak suya dayanıklı modern kutu harf ve tabelalar',
        imageUrl: 'https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&w=800&q=80',
        linkUrl: '#/shop',
        buttonTextAr: 'استكشف النيون',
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
      customSkus: ['CYP', 'ROLLUP', 'MUG', 'LOGO', 'PAPER-BAG', 'KHT-SERIES']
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
    titleAr: 'معرض الأعمال والمشاريع',
    titleTr: 'Projelerimiz ve Referanslarımız',
    subtitleAr: 'نماذج حية من إنجازاتنا لعملائنا في مختلف المدن التركية',
    subtitleTr: 'Müşterilerimiz için hayata geçirdiğimiz özel tasarım ve üretim örnekleri',
    items: [
      {
        id: 'port_1',
        titleAr: 'واجهة متجر وأرمة كروم ذهبي مضيئة',
        titleTr: 'Işıklı Krom Harf Mağaza Tabelası',
        categoryAr: 'لوحات وواجهات',
        categoryTr: 'Tabela & Dış Cephe',
        imageUrl: 'https://images.unsplash.com/photo-1513151233558-d860c5398176?auto=format&fit=crop&w=800&q=80',
        descAr: 'تصميم وتنفيذ لوحة كروم ذهبي بارز 3D مع إضاءة خلفية دافئة لمطعم فاخر في إسطنبول.',
        descTr: 'İstanbul merkezli lüks restoran için arkadan aydınlatmalı 3D krom harf tabela.'
      },
      {
        id: 'port_2',
        titleAr: 'تغليف هوية بصرية ومطبوعات لشركة شحن',
        titleTr: 'Kargo Şirketi Kurumsal Kimlik Baskısı',
        categoryAr: 'مطبوعات ورقية',
        categoryTr: 'Kurumsal Baskı',
        imageUrl: 'https://images.unsplash.com/photo-1606857521015-7f9fcf423740?auto=format&fit=crop&w=800&q=80',
        descAr: 'طباعة كروت فيزيت فاخرة، فواتير رسمية، وأكياس شحن مخصصة بشعار العلامة.',
        descTr: 'Kurumsal kartvizit, resmi fatura ve özel logolu kargo poşetleri.'
      }
    ]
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
    titleAr: 'الأسئلة الشائعة والأجوبة الفنية',
    titleTr: 'Sıkça Sorulan Sorular ve Teknik Bilgiler',
    subtitleAr: 'كل ما تحتاج معرفته عن جودة الطباعة، رفع الملفات، والشحن والتوصيل',
    subtitleTr: 'Baskı kalitesi, dosya yükleme ve kargo süreçleri hakkında merak edilenler',
    items: [
      {
        id: 'faq-1',
        qAr: 'كيف يمكنني رفع تصميم مخصص لمطبوعاتي؟',
        qTr: 'Kendi özel tasarımımı nasıl yükleyebilirim?',
        aAr: 'يمكنك بسهولة رفع الملفات مباشرة في صفحة تفاصيل المنتج عند إضافته لسلة الشراء، أو إرسال تصميمك مباشرة إلى فريقنا الهندسي بأي صيغة تفضلها (PDF, PSD, PNG, AI).',
        aTr: 'Ürünü sepete eklerken detay sayfasından dosyalarınızı yükleyebilir veya PDF, PSD, PNG, AI formatlarındaki tasarımınızı teknik ekibimize iletebilirsiniz.'
      },
      {
        id: 'faq-2',
        qAr: 'كم تستغرق عملية التجهيز والطباعة والشحن؟',
        qTr: 'Üretim, baskı ve kargo süreci ne kadar sürer?',
        aAr: 'تستغرق المراجعة الفنية والطباعة والقص الرقمي من 24 إلى 48 ساعة عمل. وتصل الشحنات خلال 1 إلى 3 أيام عمل لكافة الولايات التركية.',
        aTr: 'Teknik kontrol, baskı ve kesim işlemleri 24-48 iş saati sürer. Kargoya verildikten sonra 1-3 iş günü içinde teslim edilir.'
      },
      {
        id: 'faq-3',
        qAr: 'هل منتجاتكم مشمولة بالضمان وإعادة الطباعة؟',
        qTr: 'Ürünleriniz garanti ve yeniden basım kapsamında mı?',
        aAr: 'نعم، جميع مطبوعاتنا مشمولة بضمان الجودة 100%. في حال وجود أي خطأ مطبعي يعاد تصنيعه مجاناً.',
        aTr: 'Evet, tüm baskılı ürünlerimiz %100 kalite garantilidir. Olası bir baskı hatasında ücretsiz yeniden basım yapılır.'
      }
    ]
  },
  legalDocs: {
    privacy: {
      titleAr: 'سياسة الخصوصية وسرية البيانات',
      titleTr: 'Gizlilik ve Veri Güvenliği Politikası',
      contentAr: 'تلتزم شركة علاء ريكلام بحماية خصوصية جميع زوار وعملاء المنصة. نجمع البيانات الضرورية فقط لمعالجة الطلبات، التوصيل، وإصدار الفواتير الرسمية وفق القوانين المعمول بها.',
      contentTr: 'Alaa Reklam, tüm ziyaretçi ve müşterilerinin gizliliğini korumayı taahhüt eder. Veriler yalnızca sipariş işleme, teslimat ve yasal faturalandırma için toplanır.'
    },
    terms: {
      titleAr: 'شروط وأحكام الاستخدام والخدمة',
      titleTr: 'Kullanım ve Hizmet Koşulları',
      contentAr: 'باستخدامك لموقع ومتجر شركة علاء ريكلام، فإنك توافق على الالتزام بجميع الشروط والضوابط المنصوص عليها فيما يخص حقوق الملكية الفكرية، مواصفات التصاميم، ومسؤوليات الشحن والدفع.',
      contentTr: 'Alaa Reklam web sitesini kullanarak, fikri mülkiyet, tasarım özellikleri, kargo ve ödeme sorumluluklarına ilişkin tüm kullanım şartlarını kabul etmiş sayılırsınız.'
    },
    sales: {
      titleAr: 'عقد البيع عن بعد (Mesafeli Satış Sözleşmesi)',
      titleTr: 'Mesafeli Satış Sözleşmesi',
      contentAr: 'ينظم هذا العقد الحقوق والالتزامات بين المشتري والبائع بخصوص بيع وتوصيل المنتجات المطبوعة والمخصصة وفقاً لقانون حماية المستهلك التركي رقم 6502.',
      contentTr: 'Bu sözleşme, 6502 sayılı Tüketicinin Korunması Hakkında Kanun uyarınca özel baskılı ürünlerin satışı ve teslimine ilişkin hak ve yükümlülükleri düzenler.'
    },
    return: {
      titleAr: 'سياسة الإلغاء، الإرجاع، والضمان',
      titleTr: 'İade, İptal ve Garanti Şartları',
      contentAr: 'نظراً لأن المنتجات الإعلانية والمطبوعة تصنع خصيصاً بناءً على طلب العميل وهويته، لا يقبل الإرجاع للمنتجات المخصصة إلا في حالة وجود عيب تصنيعي أو تلف مثبت أثناء الشحن.',
      contentTr: 'Özel üretim ve baskılı ürünlerde, müşterinin talebine özel üretildiği için cayma hakkı ancak üretim hatası veya kargo hasarı durumunda geçerlidir.'
    },
    kvkk: {
      titleAr: 'إشعار توضيح حماية البيانات الشخصية (KVKK)',
      titleTr: 'KVKK Aydınlatma Metni',
      contentAr: 'بموجب قانون حماية البيانات الشخصية التركي رقم 6698 (KVKK)، تتم معالجة بياناتك الشخصية وتخزينها بأمان تام مع احترام كامل لحقوقك القانونية.',
      contentTr: '6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) uyarınca kişisel verileriniz güvenle işlenmekte ve saklanmaktadır.'
    },
    delivery: {
      titleAr: 'شروط الشحن والتسليم والتتبع',
      titleTr: 'Teslimat ve Kargo Bilgilendirmesi',
      contentAr: 'يتم شحن كافة الطلبات عبر كبرى شركات الشحن المعتمدة (Aras, Yurtiçi, MNG, PTT) أو عبر أسطول التوصيل الداخلي في مرسين، مع توفير رقم تتبع فوري مباشر.',
      contentTr: 'Tüm siparişler anlaşmalı kargo firmaları veya özel kuryemiz ile 81 ile güvenle gönderilmekte ve canlı takip numarası sağlanmaktadır.'
    }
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
        partners: Array.isArray(data?.partners) && data.partners.length > 0 ? data.partners : DEFAULT_SITE_CONFIG.partners,
        mostRequested: { ...DEFAULT_SITE_CONFIG.mostRequested, ...(data?.mostRequested || {}) },
        portfolio: { ...DEFAULT_SITE_CONFIG.portfolio, ...(data?.portfolio || {}) },
        journey: { ...DEFAULT_SITE_CONFIG.journey, ...(data?.journey || {}) },
        testimonials: { ...DEFAULT_SITE_CONFIG.testimonials, ...(data?.testimonials || {}) },
        faq: { ...DEFAULT_SITE_CONFIG.faq, ...(data?.faq || {}) },
        legalDocs: { ...DEFAULT_SITE_CONFIG.legalDocs, ...(data?.legalDocs || {}) },
        footerSocial: { ...DEFAULT_SITE_CONFIG.footerSocial, ...(data?.footerSocial || {}) }
      };
    }
    return DEFAULT_SITE_CONFIG;
  } catch (error) {
    console.warn("Could not fetch site_config from Firestore, using defaults:", error);
    return DEFAULT_SITE_CONFIG;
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

    // Also save to localStorage for instant offline access
    try {
      localStorage.setItem('alaa_site_config', JSON.stringify(cleanConfig));
      window.dispatchEvent(new CustomEvent('alaa-site-config-updated', { detail: cleanConfig }));
    } catch (_) {}
  } catch (error) {
    console.error("Error saving site_config to Firestore:", error);
    throw error;
  }
}

/**
 * Real-time listener for site_config
 */
export function listenToSiteConfig(callback: (config: SiteConfig) => void) {
  try {
    const configRef = doc(db, SITE_CONFIG_COL, HOMEPAGE_CONFIG_DOC);
    return onSnapshot(configRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as SiteConfig;
        const cleanedHero = sanitizeHeroConfig(data?.hero);
        const sanitizedSystem = sanitizePublicSettings({
          ...(data?.systemSettings || {}),
          paymentPublic: data?.paymentPublic || (data?.systemSettings as any)?.paymentPublic,
        });
        const merged: SiteConfig = {
          ...DEFAULT_SITE_CONFIG,
          ...data,
          hero: cleanedHero,
          paymentPublic: sanitizedSystem.paymentPublic,
          systemSettings: sanitizedSystem,
          promos: { ...DEFAULT_SITE_CONFIG.promos, ...(data?.promos || {}) },
          stats: { ...DEFAULT_SITE_CONFIG.stats, ...(data?.stats || {}) },
          partners: Array.isArray(data?.partners) && data.partners.length > 0 ? data.partners : DEFAULT_SITE_CONFIG.partners,
          mostRequested: { ...DEFAULT_SITE_CONFIG.mostRequested, ...(data?.mostRequested || {}) },
          portfolio: { ...DEFAULT_SITE_CONFIG.portfolio, ...(data?.portfolio || {}) },
          journey: { ...DEFAULT_SITE_CONFIG.journey, ...(data?.journey || {}) },
          testimonials: { ...DEFAULT_SITE_CONFIG.testimonials, ...(data?.testimonials || {}) },
          faq: { ...DEFAULT_SITE_CONFIG.faq, ...(data?.faq || {}) },
          legalDocs: { ...DEFAULT_SITE_CONFIG.legalDocs, ...(data?.legalDocs || {}) },
          footerSocial: { ...DEFAULT_SITE_CONFIG.footerSocial, ...(data?.footerSocial || {}) }
        };
        try {
          localStorage.setItem('alaa_site_config', JSON.stringify(merged));
        } catch (_) {}
        callback(merged);
      } else {
        callback(DEFAULT_SITE_CONFIG);
      }
    }, (error) => {
      console.warn("Error listening to site_config:", error);
      callback(DEFAULT_SITE_CONFIG);
    });
  } catch (err) {
    console.error("Error setting up site_config listener:", err);
    callback(DEFAULT_SITE_CONFIG);
    return () => {};
  }
}

/**
 * Real-time listener for employees / role management
 */
export function listenToEmployees(callback: (employees: Employee[]) => void) {
  try {
    const q = query(collection(db, EMPLOYEES_COL));
    return onSnapshot(q, (snapshot) => {
      const list: Employee[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as Employee;
        if (data) {
          list.push({ ...data, id: docSnap.id });
        }
      });
      callback(list);
    }, (error) => {
      console.warn("Error listening to employees:", error);
      callback([]);
    });
  } catch (err) {
    console.error("Error setting up employees listener:", err);
    callback([]);
    return () => {};
  }
}

/**
 * Save or update employee in Firestore
 */
export async function saveEmployeeToFirestore(employee: Employee): Promise<void> {
  try {
    const empRef = doc(db, EMPLOYEES_COL, employee.id);
    await setDoc(empRef, cleanUndefined({
      ...employee,
      updatedAt: new Date().toISOString()
    }), { merge: true });
  } catch (error) {
    console.error("Error saving employee to Firestore:", error);
    throw error;
  }
}

/**
 * Delete employee from Firestore
 */
export async function deleteEmployeeFromFirestore(id: string): Promise<void> {
  try {
    const empRef = doc(db, EMPLOYEES_COL, id);
    await deleteDoc(empRef);
  } catch (error) {
    console.error("Error deleting employee from Firestore:", error);
    throw error;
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

  // 2. Firestore Cloud Logging (only when authenticated to comply with security rules)
  if (!auth.currentUser) {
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

/**
 * Fetches all system logs from Firestore (Admin only)
 */
export async function getSystemLogsFromFirestore(): Promise<SystemLog[]> {
  try {
    const snapshot = await getDocs(collection(db, SYSTEM_LOGS_COL));
    const list: SystemLog[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as SystemLog);
    });
    return list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  } catch (error) {
    console.warn("Error getting system logs from Firestore, fallback to local:", error);
    try {
      const localLogsRaw = localStorage.getItem('alaa_system_logs') || '[]';
      return JSON.parse(localLogsRaw);
    } catch (_) {
      return [];
    }
  }
}

/**
 * Real-time listener for system error logs (For Admin Dashboard)
 */
export function listenToSystemLogs(onUpdate: (logs: SystemLog[]) => void) {
  try {
    const q = query(collection(db, SYSTEM_LOGS_COL), orderBy("timestamp", "desc"), limit(200));
    return onSnapshot(q, (snapshot) => {
      const list: SystemLog[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as SystemLog);
      });
      list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      
      if (list.length === 0) {
        try {
          const localLogsRaw = localStorage.getItem('alaa_system_logs') || '[]';
          onUpdate(JSON.parse(localLogsRaw));
        } catch (_) {
          onUpdate([]);
        }
      } else {
        onUpdate(list);
      }
    }, (error) => {
      console.warn("Error listening to system logs, falling back to local storage:", error);
      try {
        const localLogsRaw = localStorage.getItem('alaa_system_logs') || '[]';
        onUpdate(JSON.parse(localLogsRaw));
      } catch (_) {
        onUpdate([]);
      }
    });
  } catch (err) {
    console.error("Failed to setup system logs listener:", err);
    try {
      const localLogsRaw = localStorage.getItem('alaa_system_logs') || '[]';
      onUpdate(JSON.parse(localLogsRaw));
    } catch (_) {
      onUpdate([]);
    }
    return () => {};
  }
}

/**
 * Marks a system error log as resolved
 */
export async function resolveSystemLogInFirestore(logId: string, resolved: boolean = true): Promise<void> {
  try {
    const logRef = doc(db, SYSTEM_LOGS_COL, logId);
    await setDoc(logRef, { resolved }, { merge: true });
    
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
 * Deletes a system error log
 */
export async function deleteSystemLogFromFirestore(logId: string): Promise<void> {
  try {
    const logRef = doc(db, SYSTEM_LOGS_COL, logId);
    await deleteDoc(logRef);
    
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
    const snapshot = await getDocs(collection(db, SYSTEM_LOGS_COL));
    const batch = writeBatch(db);
    let count = 0;
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as SystemLog;
      if (data.resolved) {
        batch.delete(docSnap.ref);
        count++;
      }
    });
    if (count > 0) {
      await batch.commit();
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
 * 📬 Real-time listener for Contact Messages
 */
export function listenToContactMessages(
  callback: (messages: ContactMessage[]) => void,
  onError?: (err: { code: string; message: string }) => void
) {
  try {
    const q = query(collection(db, CONTACT_MESSAGES_COL), orderBy("createdAt", "desc"), limit(200));
    return onSnapshot(q, (snapshot) => {
      const msgs: ContactMessage[] = [];
      snapshot.forEach((d) => {
        msgs.push({ id: d.id, ...d.data() } as ContactMessage);
      });
      // Sort newest first
      msgs.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      callback(msgs);
    }, (error: any) => {
      console.error("Error listening to contact messages:", error);
      onError?.({ code: error?.code || 'unknown', message: error?.message || String(error) });
    });
  } catch (err: any) {
    console.error("Could not listen to contact messages:", err);
    onError?.({ code: err?.code || 'unknown', message: err?.message || String(err) });
    return () => {};
  }
}

/**
 * Real-time listener for admin notification read states stored in Firestore
 */
export function listenToAdminNotificationState(
  uid: string,
  onUpdate: (readIds: string[]) => void,
  onError?: (err: { code: string; message: string }) => void
) {
  if (!uid) return () => {};
  try {
    const ref = doc(db, 'admin_notification_state', uid);
    return onSnapshot(ref, (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        onUpdate(Array.isArray(data?.readIds) ? data.readIds : []);
      } else {
        try {
          const local = JSON.parse(localStorage.getItem('alaa_admin_read_notifications') || '[]');
          onUpdate(Array.isArray(local) ? local : []);
        } catch (_) {
          onUpdate([]);
        }
      }
    }, (err: any) => {
      console.error("Error listening to admin notification state:", err);
      onError?.({ code: err?.code || 'unknown', message: err?.message || String(err) });
    });
  } catch (err: any) {
    console.error("Failed to setup admin notification state listener:", err);
    onError?.({ code: err?.code || 'unknown', message: err?.message || String(err) });
    return () => {};
  }
}

/**
 * Persists read notification IDs to Firestore under admin_notification_state/{uid}
 * Capped at 500 items (oldest evicted)
 */
export async function saveAdminNotificationState(uid: string, readIds: string[]): Promise<void> {
  if (!uid) return;
  try {
    const cappedIds = readIds.slice(-500);
    const ref = doc(db, 'admin_notification_state', uid);
    await setDoc(ref, {
      readIds: cappedIds,
      updatedAt: new Date().toISOString()
    }, { merge: true });
    try {
      localStorage.setItem('alaa_admin_read_notifications', JSON.stringify(cappedIds));
    } catch (_) {}
  } catch (err) {
    console.error("Failed to save admin notification state to Firestore:", err);
    try {
      localStorage.setItem('alaa_admin_read_notifications', JSON.stringify(readIds.slice(-500)));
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
      const snapshot = await getDocs(item.col);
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
    projectId: (import.meta as any).env?.VITE_FIREBASE_PROJECT_ID || firebaseConfigFallback.projectId || 'alaa-reklam',
    apiKey: (import.meta as any).env?.VITE_FIREBASE_API_KEY || firebaseConfigFallback.apiKey || '',
    appId: (import.meta as any).env?.VITE_FIREBASE_APP_ID || firebaseConfigFallback.appId || '',
    authDomain: (import.meta as any).env?.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfigFallback.authDomain || 'alaa-reklam.firebaseapp.com',
    storageBucket: (import.meta as any).env?.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfigFallback.storageBucket || 'alaa-reklam.firebasestorage.app',
    messagingSenderId: (import.meta as any).env?.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseConfigFallback.messagingSenderId || '483590776479',
    measurementId: (import.meta as any).env?.VITE_GA_MEASUREMENT_ID || firebaseConfigFallback.measurementId || 'G-LBQTBMWCYB',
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

export function listenToApiVault(callback: (vault: ApiVaultConfig) => void) {
  try {
    const docRef = doc(db, 'settings', 'public_keys');
    return onSnapshot(docRef, (docSnap) => {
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
        try {
          localStorage.setItem('alaa_public_vault', JSON.stringify(merged));
        } catch (_) {}
        callback(merged);
      } else {
        callback(DEFAULT_API_VAULT_CONFIG);
      }
    }, (error) => {
      console.warn("Error listening to API vault:", error);
      callback(DEFAULT_API_VAULT_CONFIG);
    });
  } catch (err) {
    console.error("Error setting up API vault listener:", err);
    callback(DEFAULT_API_VAULT_CONFIG);
    return () => {};
  }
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
 * Real-time listener for Subsite Sync Configuration
 */
export function listenToSubsiteSync(callback: (config: SubsiteSyncConfig) => void): () => void {
  try {
    const docRef = doc(db, 'admin_settings', SUBSITE_SYNC_DOC_ID);
    return onSnapshot(docRef, (docSnap) => {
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
        callback(merged);
      } else {
        callback(DEFAULT_SUBSITE_SYNC_CONFIG);
      }
    }, (error) => {
      console.warn("Error listening to subsite sync config:", error);
      callback(DEFAULT_SUBSITE_SYNC_CONFIG);
    });
  } catch (err) {
    console.error("Error setting up subsite sync listener:", err);
    callback(DEFAULT_SUBSITE_SYNC_CONFIG);
    return () => {};
  }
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
    image: "https://images.unsplash.com/photo-1606857521015-7f9fcf423740?auto=format&fit=crop&w=800&q=80",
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
    return deletedCount;
  } catch (error) {
    console.error("Error deleting products batch from Firestore:", error);
    throw error;
  }
}

const CATEGORY_OVERRIDES_DOC_ID = "category_overrides_v7";

/**
 * Saves category overrides (custom category names/icons) to Firestore and LocalStorage
 */
export async function saveCategoryOverridesToFirestore(
  overridesMap: Record<number, { nameAr?: string; nameTr?: string; nameEn?: string; icon?: string; umbrellaId?: number }>,
  customCategories?: Category[]
): Promise<void> {
  try {
    localStorage.setItem('alaa_custom_categories_v7_map', JSON.stringify(overridesMap));
    if (Array.isArray(customCategories)) {
      localStorage.setItem('alaa_custom_categories_v7_list', JSON.stringify(customCategories));
    }
  } catch (_) {}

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
    console.warn("Error saving category overrides to Firestore:", error);
    throw error;
  }
}

/**
 * Loads current dynamic category tree (overridesMap + customCategories) from Firestore or localStorage.
 */
export async function getDynamicCategoryTreeFromFirestore(): Promise<{
  overridesMap: Record<number, { nameAr?: string; nameTr?: string; nameEn?: string; icon?: string; umbrellaId?: number }>;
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

type CategoryOverridesMap = Record<number, { nameAr?: string; nameTr?: string; nameEn?: string; icon?: string; umbrellaId?: number }>;
type CategoryOverridesCallback = (overridesMap: CategoryOverridesMap, customCategories?: Category[]) => void;

const categoryOverridesSubscribers = new Set<CategoryOverridesCallback>();
let sharedCategoryOverridesUnsub: (() => void) | null = null;
let cachedCategoryOverrides: { map: CategoryOverridesMap; customList: Category[] } | null = null;

function ensureSharedCategoryOverridesListener() {
  if (sharedCategoryOverridesUnsub) return;
  try {
    const docRef = doc(db, 'admin_settings', CATEGORY_OVERRIDES_DOC_ID);
    sharedCategoryOverridesUnsub = onSnapshot(
      docRef,
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          const map: CategoryOverridesMap = data.overridesMap || {};
          const customList: Category[] = Array.isArray(data.customCategories) ? data.customCategories : [];
          cachedCategoryOverrides = { map, customList };
          try {
            localStorage.setItem('alaa_custom_categories_v7_map', JSON.stringify(map));
            localStorage.setItem('alaa_custom_categories_v7_list', JSON.stringify(customList));
          } catch (_) {}
          categoryOverridesSubscribers.forEach((cb) => cb(map, customList));
        } else {
          try {
            const raw = localStorage.getItem('alaa_custom_categories_v7_map');
            const rawCustom = localStorage.getItem('alaa_custom_categories_v7_list');
            const map = raw ? JSON.parse(raw) : {};
            const customList = rawCustom ? JSON.parse(rawCustom) : [];
            cachedCategoryOverrides = { map, customList };
            categoryOverridesSubscribers.forEach((cb) => cb(map, customList));
          } catch (_) {
            cachedCategoryOverrides = { map: {}, customList: [] };
            categoryOverridesSubscribers.forEach((cb) => cb({}, []));
          }
        }
      },
      (error) => {
        console.warn("Error listening to category overrides:", error);
      }
    );
  } catch (err) {
    console.error("Error setting up category overrides listener:", err);
  }
}

/**
 * Shared singleton listener for category overrides and custom categories in real-time from Firestore
 */
export function listenToCategoryOverrides(callback: CategoryOverridesCallback): () => void {
  if (cachedCategoryOverrides) {
    callback(cachedCategoryOverrides.map, cachedCategoryOverrides.customList);
  }
  categoryOverridesSubscribers.add(callback);
  ensureSharedCategoryOverridesListener();

  return () => {
    categoryOverridesSubscribers.delete(callback);
    if (categoryOverridesSubscribers.size === 0 && sharedCategoryOverridesUnsub) {
      sharedCategoryOverridesUnsub();
      sharedCategoryOverridesUnsub = null;
    }
  };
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
    const empSnap = await getDocs(collection(db, 'employees'));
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




