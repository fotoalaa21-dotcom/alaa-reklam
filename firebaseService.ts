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
  limit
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
  getIdTokenResult
} from "firebase/auth";
import { ref, uploadBytes, uploadString, getDownloadURL } from "firebase/storage";
import { db, auth, storage } from "./firebase";
import { User, Order, SavedCard, CartItem, SupportMessage, Product, ActivityLog, OrderAuditLog, SharedCollection, Coupon, PortfolioItem, SearchLogItem, Complaint, SiteConfig, SystemLog, ContactMessage, Employee, ApiVaultConfig, SubsiteSyncConfig, SubsiteConnectionItem } from "./types";
import firebaseConfigFallback from "./firebase-applet-config.json";
import { PRODUCTS_DB, INITIAL_STATIC_PRODUCTS } from "./constants";
import { recalculateOrderSecurity } from "./utils/priceSecurity";
import { compressImageToWebP, compressBase64ToWebP } from "./utils/imageCompressor";

// Collection names in Firestore
const USERS_COL = "users";
const ORDERS_COL = "orders";
const CARDS_COL = "savedCards";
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
  try {
    const uid = auth.currentUser?.uid || user.id;
    if (!uid) {
      console.warn("No UID available to save user to Firestore!");
      return;
    }
    
    // Create a copy of the user and strip out shipping / delivery fields to prevent conflicts
    const cleanUser = { ...user };
    
    delete (cleanUser as any).deliveryType;
    delete (cleanUser as any).profileDeliveryType;
    delete (cleanUser as any).delivery;
    delete (cleanUser as any).deliveryMethod;
    delete (cleanUser as any).shippingType;
    delete (cleanUser as any).shippingMethod;
    
    const userToSave = cleanUndefined({ ...cleanUser, id: uid });

    const userRef = doc(db, USERS_COL, uid);
    await setDoc(userRef, userToSave, { merge: true });
  } catch (error) {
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
export async function generateUniqueOrderId(): Promise<string> {
  let attempts = 0;
  while (attempts < 15) {
    const candidateId = Math.floor(100000 + Math.random() * 900000).toString();
    const exists = await checkOrderIdExists(candidateId);
    if (!exists) {
      return candidateId;
    }
    attempts++;
  }
  return Math.floor(100000 + Math.random() * 900000).toString();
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
export async function getOrdersFromFirestore(): Promise<Order[]> {
  try {
    const snapshot = await getDocs(collection(db, ORDERS_COL));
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
    const q = query(collection(db, ORDERS_COL), where("userId", "==", userId));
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
 * Resets Firestore demo data by purging existing users, orders, and savedCards,
 * then re-seeding with the original default mock sets.
 */
export async function resetFirestoreDemoData(initialUsers: User[], initialOrders: Order[]): Promise<void> {
  try {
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

    // Delete all current saved cards
    const cardsSnap = await getDocs(collection(db, CARDS_COL));
    for (const d of cardsSnap.docs) {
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
    const isUserAdmin = cleanEmail === 'fotoalaa21@gmail.com';
    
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
  try {
    const cartRef = doc(db, CARTS_COL, userId);
    await setDoc(cartRef, cleanUndefined({ items }), { merge: true });
  } catch (error) {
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
export function listenToPromoNotifications(onUpdate: (promos: any[]) => void) {
  try {
    const q = query(collection(db, "promotions"), orderBy("createdAt", "desc"), limit(100));
    return onSnapshot(q, (snapshot) => {
      const list: any[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data());
      });
      // Sort: scheduledTime descending
      onUpdate(list.sort((a, b) => b.scheduledTime.localeCompare(a.scheduledTime)));
    }, (error: any) => {
      if (error?.message?.includes("offline") || error?.code === "unavailable") {
        console.warn("Real-time promotions listener offline warning:", error.message);
      } else {
        console.error("Error in real-time promotions listener:", error);
      }
    });
  } catch (error) {
    console.error("Failed to setup promotions real-time listener:", error);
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
 * Saves a product review to Firestore.
 */
export async function saveReviewToFirestore(review: {
  id: string;
  productId: string;
  userId: string;
  name: string;
  rating: number;
  comment: string;
  date: string;
}): Promise<void> {
  try {
    const reviewRef = doc(db, "productReviews", review.id);
    await setDoc(reviewRef, cleanUndefined(review), { merge: true });
  } catch (error) {
    console.error("Error saving review to Firestore:", error);
    throw error;
  }
}

/**
 * Real-time listener for product reviews on a specific product.
 */
export function listenToProductReviews(productId: string, onUpdate: (reviews: any[]) => void) {
  try {
    const q = query(
      collection(db, "productReviews"),
      where("productId", "==", productId),
      limit(200)
    );
    return onSnapshot(q, (snapshot) => {
      const list: any[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data());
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
 * Saves a support chat message to Firestore.
 */
export async function saveSupportMessage(msg: SupportMessage): Promise<void> {
  try {
    const msgRef = doc(db, "support_messages", msg.id);
    await setDoc(msgRef, cleanUndefined(msg), { merge: true });
  } catch (error) {
    console.error("Error saving support message:", error);
    throw error;
  }
}

/**
 * Listens to support messages for a specific user.
 * This includes messages sent by the user to the admin, or by the admin to the user.
 */
export function listenToSupportMessages(userId: string, onUpdate: (msgs: SupportMessage[]) => void) {
  try {
    const q = query(collection(db, "support_messages"));
    return onSnapshot(q, (snapshot) => {
      const list: SupportMessage[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as SupportMessage;
        if (data.senderId === userId || data.recipientId === userId) {
          list.push(data);
        }
      });
      // Sort oldest first for chat flow
      onUpdate(list.sort((a, b) => a.timestamp.localeCompare(b.timestamp)));
    }, (error: any) => {
      console.error("Error listening to user support messages:", error);
    });
  } catch (error) {
    console.error("Failed to setup user support messages listener:", error);
    return () => {};
  }
}

/**
 * Listens to ALL support messages (for store admin).
 */
export function listenToAllSupportMessages(onUpdate: (msgs: SupportMessage[]) => void) {
  try {
    const q = query(collection(db, "support_messages"));
    return onSnapshot(q, (snapshot) => {
      const list: SupportMessage[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as SupportMessage);
      });
      // Sort oldest first
      onUpdate(list.sort((a, b) => a.timestamp.localeCompare(b.timestamp)));
    }, (error: any) => {
      console.error("Error listening to all support messages:", error);
    });
  } catch (error) {
    console.error("Failed to setup all support messages listener:", error);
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
  try {
    const favRef = doc(db, "favorites", userId);
    await setDoc(favRef, { productIds }, { merge: true });
  } catch (error) {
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
export async function syncProductsFromFirestore(): Promise<Product[]> {
  try {
    const productsColRef = collection(db, "products");
    const snapshot = await getDocs(productsColRef);
    
    if (snapshot.empty) {
      const batch = writeBatch(db);
      
      for (const prod of PRODUCTS_DB) {
        const prodRef = doc(productsColRef, prod.id);
        batch.set(prodRef, cleanUndefined(prod));
      }
      
      await batch.commit();
      return PRODUCTS_DB;
    } else {
      const liveProducts: Product[] = [];
      snapshot.forEach((docSnap) => {
        liveProducts.push(docSnap.data() as Product);
      });
      
      // Sort or preserve original order if possible, otherwise by category
      liveProducts.sort((a, b) => a.catId - b.catId);

      // Cleanse products: prevent Arabic text from polluting Turkish descriptions if static data has clean Turkish
      const arabicRegex = /[\u0600-\u06FF]/;
      liveProducts.forEach((p) => {
        const staticMatch = INITIAL_STATIC_PRODUCTS.find(sp => sp.id === p.id);
        if (staticMatch && (!p.descTr || arabicRegex.test(p.descTr))) {
          p.descTr = staticMatch.descTr;
        }
      });
      
      // Mutate the live array so all static imports get the live Firestore values automatically!
      PRODUCTS_DB.length = 0;
      PRODUCTS_DB.push(...liveProducts);
      
      return liveProducts;
    }
  } catch (error) {
    console.error("Error synchronizing products from Firestore:", error);
    return PRODUCTS_DB; // Fallback to current state
  }
}

/**
 * Listens to the products collection for live changes (prices, names, etc.) in real-time.
 */
export function listenToProducts(onUpdate: (products: Product[]) => void) {
  try {
    const productsColRef = collection(db, "products");
    return onSnapshot(productsColRef, (snapshot) => {
      const liveProducts: Product[] = [];
      snapshot.forEach((docSnap) => {
        liveProducts.push(docSnap.data() as Product);
      });
      
      if (liveProducts.length > 0) {
        liveProducts.sort((a, b) => a.catId - b.catId);

        const arabicRegex = /[\u0600-\u06FF]/;
        liveProducts.forEach((p) => {
          const staticMatch = INITIAL_STATIC_PRODUCTS.find(sp => sp.id === p.id);
          if (staticMatch && (!p.descTr || arabicRegex.test(p.descTr))) {
            p.descTr = staticMatch.descTr;
          }
        });

        PRODUCTS_DB.length = 0;
        PRODUCTS_DB.push(...liveProducts);
        onUpdate(liveProducts);
      }
    }, (error: any) => {
      console.error("Error in products snapshot listener:", error);
    });
  } catch (error) {
    console.error("Failed to setup products real-time listener:", error);
    return () => {};
  }
}

/**
 * Uploads a file (Logo, Profile Pic, Invoice Attachment) to Firebase Storage with automatic WebP compression.
 */
export async function uploadFileToStorage(file: File, folder: string, filename: string): Promise<string> {
  try {
    // 🚀 Automatically compress images to WebP format for optimal loading performance
    let processedFile = file;
    if (file.type.startsWith("image/") && file.type !== "image/svg+xml") {
      try {
        processedFile = await compressImageToWebP(file, {
          maxWidth: 1920,
          quality: 0.82,
          outputFormat: "image/webp"
        });
      } catch (cErr) {
        console.warn("⚠️ Image compression skipped, using original file:", cErr);
        processedFile = file;
      }
    }

    const safeFileName = processedFile.name.endsWith('.webp') ? processedFile.name : filename;
    const fileRef = ref(storage, `${folder}/${Date.now()}_${safeFileName}`);
    const snapshot = await uploadBytes(fileRef, processedFile, {
      contentType: processedFile.type || 'application/octet-stream'
    });
    const downloadUrl = await getDownloadURL(snapshot.ref);
    return downloadUrl;
  } catch (error) {
    console.error("Error uploading file to storage:", error);
    throw error;
  }
}

/**
 * Uploads a base64-encoded image string to Firebase Storage with automatic WebP compression.
 * This is perfect for custom logo uploads or profile picture previews.
 */
export async function uploadBase64ToStorage(base64Data: string, folder: string, filename: string): Promise<string> {
  console.log(`📤 [Storage] Initiating base64 upload to folder '${folder}' with filename '${filename}'`);
  try {
    // 🚀 Automatically convert base64 image data to lightweight WebP
    let optimizedBase64 = base64Data;
    try {
      optimizedBase64 = await compressBase64ToWebP(base64Data, 1600, 0.82);
    } catch (_) {}

    const fileRef = ref(storage, `${folder}/${Date.now()}_${filename.replace(/\.[^/.]+$/, "")}.webp`);
    // Strip data URL scheme prefix if present
    const base64Content = optimizedBase64.includes(",") ? optimizedBase64.split(",")[1] : optimizedBase64;
    
    // Detect mime type for proper content-type metadata
    let contentType = "image/webp";
    if (optimizedBase64.startsWith("data:")) {
      const mimeMatch = optimizedBase64.match(/data:([^;]+);/);
      if (mimeMatch) contentType = mimeMatch[1];
    }
    
    const uploadPromise = uploadString(fileRef, base64Content, 'base64', {
      contentType: contentType
    });

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("انتهت مهلة رفع الصورة إلى التخزين (30 ثانية)")), 30000)
    );

    const snapshot = await Promise.race([uploadPromise, timeoutPromise]);
    
    const downloadUrl = await getDownloadURL(snapshot.ref);
    console.log("✅ [Storage] Upload and URL retrieval successful:", downloadUrl);
    return downloadUrl;
  } catch (error) {
    console.error("❌ Error or timeout uploading base64 data to storage:", error);
    throw error;
  }
}

/**
 * Saves or updates a product in Firestore.
 */
export async function saveProductToFirestore(product: Product): Promise<void> {
  try {
    const productRef = doc(db, "products", product.id);
    await setDoc(productRef, cleanUndefined(product), { merge: true });
  } catch (error) {
    console.error("Error saving product to Firestore:", error);
    throw error;
  }
}

/**
 * Saves a batch of products to Firestore using chunked batch writes.
 */
export async function saveProductsBatchToFirestore(products: Product[]): Promise<number> {
  if (!products || products.length === 0) return 0;
  try {
    const chunkSize = 400;
    let totalSaved = 0;
    for (let i = 0; i < products.length; i += chunkSize) {
      const chunk = products.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const prod of chunk) {
        const prodRef = doc(db, "products", prod.id);
        batch.set(prodRef, cleanUndefined(prod), { merge: true });
      }
      await batch.commit();
      totalSaved += chunk.length;
    }
    return totalSaved;
  } catch (error) {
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
 * Fetches all coupons from Firestore.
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
    console.error("Error fetching coupons from Firestore:", error);
    return [];
  }
}

/**
 * Real-time listener for coupons collection.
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
    }, (error: any) => {
      console.error("Error in coupons snapshot listener:", error);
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
 * Fetches a coupon by code from Firestore.
 */
export async function getCouponByCode(code: string): Promise<Coupon | null> {
  try {
    const coupons = await getCouponsFromFirestore();
    const formatted = code.trim().toUpperCase();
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

    if (items.length === 0) {
      // Seed initial items if empty
      for (const item of DEFAULT_PORTFOLIO_ITEMS) {
        await setDoc(doc(db, PORTFOLIO_COL, item.id), cleanUndefined(item));
      }
      return DEFAULT_PORTFOLIO_ITEMS;
    }
    return items;
  } catch (error) {
    console.error("Error fetching portfolio from Firestore:", error);
    return DEFAULT_PORTFOLIO_ITEMS;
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
      if (list.length === 0) {
        onUpdate(DEFAULT_PORTFOLIO_ITEMS);
      } else {
        onUpdate(list);
      }
    }, (error: any) => {
      console.error("Error in portfolio snapshot listener:", error);
      onUpdate(DEFAULT_PORTFOLIO_ITEMS);
    });
  } catch (error) {
    console.error("Failed to setup portfolio real-time listener:", error);
    onUpdate(DEFAULT_PORTFOLIO_ITEMS);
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
      query: cleanQ,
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
export async function submitComplaint(complaintData: Omit<Complaint, 'id' | 'createdAt' | 'status'> & { id?: string; status?: 'open' | 'in_progress' | 'resolved'; createdAt?: string }): Promise<string> {
  try {
    const complaintId = complaintData.id || `CMP-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const newComplaint: Complaint = {
      id: complaintId,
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
 * Real-time listener for user complaints by email
 */
export function listenToUserComplaints(email: string, callback: (complaints: Complaint[]) => void) {
  try {
    const q = query(collection(db, COMPLAINTS_COL));
    return onSnapshot(q, (snapshot) => {
      const list: Complaint[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as Complaint;
        if (data && data.customerEmail?.toLowerCase() === email.toLowerCase()) {
          list.push(data);
        }
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      callback(list);
    }, (error) => {
      console.warn("Error listening to user complaints:", error);
      callback([]);
    });
  } catch (err) {
    console.error("Error setting up user complaints listener:", err);
    callback([]);
    return () => {};
  }
}

/**
 * Real-time listener for all complaints (Admin)
 */
export function listenToAllComplaints(callback: (complaints: Complaint[]) => void) {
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
    }, (error) => {
      console.warn("Error listening to all complaints:", error);
      callback([]);
    });
  } catch (err) {
    console.error("Error setting up all complaints listener:", err);
    callback([]);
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
 * Default fallback site configuration for Home Page
 */
export const DEFAULT_SITE_CONFIG: SiteConfig = {
  hero: {
    topBadgeAr: 'عرض خاص 🔥',
    topBadgeTr: 'ÖZEL FIRSAT 🔥',
    topAnnouncementAr: 'عروض الصيف الأكثر طلباً: أسعار خاصة وشحن مجاني عبر Alaa Logistics لكافة الولايات!',
    topAnnouncementTr: 'Kurumsal Baskılarda Özel Fiyatlar ve Alaa Logistics Ücretsiz Kargo Fırsatı!',
    topLinkTextAr: 'تصفح المنتجات ➔',
    topLinkTextTr: 'Keşfet & Satın Al ➔',
    taglineAr: '⭐ مصنعك الإبداعي المباشر للطباعة والدعاية',
    taglineTr: '⭐ Doğrudan Baskı ve Reklam Üretim Merkeziniz',
    titleAr: 'شريكك الموثوق في عالم',
    titleTr: 'Güvenilir Ortağınız',
    titleGradientAr: 'الطباعة الرقمية واللوحات',
    titleGradientTr: 'Dijital Baskı ve Reklam',
    subtitleAr: 'نقدم حلولاً طباعية متكاملة بأسعار المصنع المباشرة. تصاميم احترافية، أرمات نيون وCNC، كروت فيزيت فاخرة، وشحن سريع لجميع المدن.',
    subtitleTr: 'Fabrika fiyatlarıyla eksiksiz baskı çözümleri. Profesyonel tasarım, neon ve CNC tabelalar, lüks kartvizitler ve hızlı kargo.',
    primaryButtonTextAr: 'تصفح المتجر والمطبوعات',
    primaryButtonTextTr: 'Ürün Kataloğunu İncele',
    secondaryButtonTextAr: 'عروض الأسعار',
    secondaryButtonTextTr: 'Fiyat Teklifleri',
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
    ctaBannerPhone: '+905362981504',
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
        titleAr: 'أرمات نيون وواجهات ليزر CNC',
        titleTr: 'Neon ve CNC Tabela İmalatı',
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
    enabled: true,
    stats: [
      { id: '1', number: '15,000+', labelAr: 'مشروع منجز بنجاح', labelTr: 'Tamamlanan Proje', icon: 'fa-check-circle', color: 'emerald' },
      { id: '2', number: '2,800+', labelAr: 'عميل وشركة راضية', labelTr: 'Mutlu Müşteri', icon: 'fa-users', color: 'blue' },
      { id: '3', number: '27+', labelAr: 'عاماً من الخبرة والإبداع', labelTr: 'Yıllık Deneyim', icon: 'fa-award', color: 'amber' },
      { id: '4', number: '🌍', labelAr: 'نخدم كافة دول العالم', labelTr: 'Dünya Çapında Hizmet', icon: 'fa-globe', color: 'orange' }
    ]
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
        imageUrl: 'https://images.unsplash.com/photo-1563245372-f21724e3856d?auto=format&fit=crop&w=800&q=80',
        descAr: 'تصميم وتنفيذ لوحة كروم ذهبي بارز 3D مع إضاءة خلفية دافئة لمطعم فاخر في إسطنبول.',
        descTr: 'İstanbul merkezli lüks restoran için arkadan aydınlatmalı 3D krom harf tabela.'
      },
      {
        id: 'port_2',
        titleAr: 'تغليف هوية بصرية ومطبوعات لشركة شحن',
        titleTr: 'Kargo Şirketi Kurumsal Kimlik Baskısı',
        categoryAr: 'مطبوعات ورقية',
        categoryTr: 'Kurumsal Baskı',
        imageUrl: 'https://images.unsplash.com/photo-1589330694653-dad6d3240a2b?auto=format&fit=crop&w=800&q=80',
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
        descAr: 'نستخدم أحدث ماكينات الطباعة اليابانية وقواطع الليزر CNC ومواد خام عالية الجودة لضمان أطول عمر افتراضي.',
        descTr: 'Japon baskı makineleri, CNC lazer kesim ve birinci sınıf ham maddelerle uzun ömürlü üretim.',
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
    titleAr: 'آراء العملاء وشركاء النجاح',
    titleTr: 'Müşteri Yorumları ve Başarı Ortaklarımız',
    subtitleAr: 'تجارب عملائنا الحقيقية مع جودة الطباعة وسرعة التنفيذ والتوصيل',
    subtitleTr: 'Baskı kalitemiz ve hızlı teslimatımız hakkında gerçek müşteri deneyimleri',
    items: [
      {
        id: 't_1',
        name: 'م. خالد المنصور',
        role: 'المدير التنفيذي - شركة أفق العقارية',
        roleAr: 'المدير التنفيذي - شركة أفق العقارية',
        roleTr: 'CEO - Ufuk Gayrimenkul',
        textAr: 'تعامل راقٍ وجودة طباعة كروت الفيزيت والبروشورات تفوقت على توقعاتنا! الألوان كانت مطابقة للتصميم تماماً والتوصيل في الموعد المحدد.',
        textTr: 'Mükemmel hizmet ve kartvizit kalitesi! Renkler tasarımla birebir aynıydı ve teslimat tam zamanında yapıldı.',
        quoteAr: 'تعامل راقٍ وجودة طباعة كروت الفيزيت والبروشورات تفوقت على توقعاتنا! الألوان كانت مطابقة للتصميم تماماً والتوصيل في الموعد المحدد.',
        quoteTr: 'Mükemmel hizmet ve kartvizit kalitesi! Renkler tasarımla birebir aynıydı ve teslimat tam zamanında yapıldı.',
        stars: 5,
        rating: 5
      },
      {
        id: 't_2',
        name: 'سارة الدندشي',
        role: 'مؤسسة براند لمسة كافيه',
        roleAr: 'مؤسسة براند لمسة كافيه',
        roleTr: 'Kurucu - Lamset Cafe',
        textAr: 'أرمة النيون وأكياس التغليف التي نفذتها شركة علاء أعطت الكافيه مظهراً راقياً ومميزاً جداً. دعم العملاء رائع ومتعاون لأبعد حد.',
        textTr: 'Neon tabela ve ambalaj poşetleri kafemize çok şık bir hava kattı. Müşteri desteği mükemmel.',
        quoteAr: 'أرمة النيون وأكياس التغليف التي نفذتها شركة علاء أعطت الكافيه مظهراً راقياً ومميزاً جداً. دعم العملاء رائع ومتعاون لأبعد حد.',
        quoteTr: 'Neon tabela ve ambalaj poşetleri kafemize çok şık bir hava kattı. Müşteri desteği mükemmel.',
        stars: 5,
        rating: 5
      },
      {
        id: 't_3',
        name: 'Mehmet Yılmaz',
        role: 'Restoran İşletmecisi - Mersin',
        roleAr: 'مدير سلسلة مطاعم يلماز - مرسين',
        roleTr: 'Restoran İşletmecisi - Mersin',
        textAr: 'سرعة استثنائية في تجهيز لوحات المنيو والاستيكرات الشفافة للواجهة. بالتأكيد شريكنا الدائم لجميع فروعنا.',
        textTr: 'Menü panoları ve şeffaf etiketlerin hazırlanmasında olağanüstü hız. Tüm şubelerimiz için değişmez adresimiz.',
        quoteAr: 'سرعة استثنائية في تجهيز لوحات المنيو والاستيكرات الشفافة للواجهة. بالتأكيد شريكنا الدائم لجميع فروعنا.',
        quoteTr: 'Menü panoları ve şeffaf etiketlerin hazırlanmasında olağanüstü hız. Tüm şubelerimiz için değişmez adresimiz.',
        stars: 5,
        rating: 5
      }
    ]
  },
  footerSocial: {
    quickLinksTitleAr: 'روابط سريعة',
    quickLinksTitleTr: 'Hızlı Linkler',
    aboutTextAr: 'شركة العلاء الإعلانية وجهتك الأولى لخدمات الطباعة، الدعاية، والإعلان بأعلى معايير الجودة والاحترافية في تركيا.',
    aboutTextTr: 'Alaa Reklam Şirketi. Yüksek kalite ve profesyonellik standartlarında baskı ve reklam hizmetleri için ilk adresiniz.',
    phone: '+90 536 298 15 04',
    whatsapp: '905362981504',
    email: 'info@alaareklam.com',
    address: 'İstiklal Cad. No:45, Akdeniz / Mersin, Türkiye',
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
  }
};

/**
 * Fetch Home Page Site Configuration from Firestore
 */
export async function getSiteConfigFromFirestore(): Promise<SiteConfig> {
  try {
    const configRef = doc(db, SITE_CONFIG_COL, HOMEPAGE_CONFIG_DOC);
    const docSnap = await getDoc(configRef);
    if (docSnap.exists()) {
      const data = docSnap.data() as SiteConfig;
      return {
        ...DEFAULT_SITE_CONFIG,
        ...data,
        hero: { ...DEFAULT_SITE_CONFIG.hero, ...(data?.hero || {}) },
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
 */
export async function saveSiteConfigToFirestore(config: SiteConfig): Promise<void> {
  try {
    const configRef = doc(db, SITE_CONFIG_COL, HOMEPAGE_CONFIG_DOC);
    const cleanConfig = cleanUndefined({
      ...config,
      lastUpdated: new Date().toISOString(),
      updatedBy: auth.currentUser?.email || 'admin'
    });
    await setDoc(configRef, cleanConfig, { merge: true });
    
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
        const merged: SiteConfig = {
          ...DEFAULT_SITE_CONFIG,
          ...data,
          hero: { ...DEFAULT_SITE_CONFIG.hero, ...(data?.hero || {}) },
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

  // 2. Firestore Cloud Logging
  try {
    const logRef = doc(db, SYSTEM_LOGS_COL, logId);
    await setDoc(logRef, cleanUndefined(payload), { merge: true });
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
export function listenToContactMessages(callback: (messages: ContactMessage[]) => void) {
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
    }, (error) => {
      console.warn("Contact messages snapshot error, using local fallback:", error);
      try {
        const local = JSON.parse(localStorage.getItem('alaa_contact_messages') || '[]');
        callback(local);
      } catch (_) {
        callback([]);
      }
    });
  } catch (err) {
    console.warn("Could not listen to contact messages:", err);
    return () => {};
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
  syncApiKey: 'sec_sync_alaa_live_89f41b2c9e70d',
  parentSiteUrl: typeof window !== 'undefined' ? window.location.origin : 'https://ais-pre-h6o3m4biixhxe7q5syqaja-981722594325.europe-west2.run.app',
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
      apiKey: 'sec_sync_sub_menu_77a9',
      status: 'active',
      allowLoginSync: true,
      allowOrderSync: true,
      allowStockSync: true,
      notes: 'ربط مباشر للمطاعم والكافيهات لطلب بروشورات وقوائم طعام مطبوعة',
      lastPingAt: new Date().toISOString(),
      totalSyncedOrders: 14,
      totalSyncedUsers: 48,
      createdAt: '2026-08-15T10:00:00Z'
    },
    {
      id: 'sub_b2b_corp',
      name: 'بوابة الشركات والطلبات الكبرى (Alaa B2B Corporate)',
      domain: 'https://b2b.alaareklam.com',
      type: 'b2b_portal',
      apiKey: 'sec_sync_sub_b2b_882c',
      status: 'active',
      allowLoginSync: true,
      allowOrderSync: true,
      allowStockSync: false,
      notes: 'عروض أسعار وطلبيات الجملة للشركات والوكالات الإعلانية',
      lastPingAt: new Date().toISOString(),
      totalSyncedOrders: 27,
      totalSyncedUsers: 19,
      createdAt: '2026-08-20T12:00:00Z'
    },
    {
      id: 'sub_ist_branch',
      name: 'متجر فرع إسطنبول السريع (Istanbul Express Branch)',
      domain: 'https://istanbul.alaareklam.com',
      type: 'sub_store',
      apiKey: 'sec_sync_sub_ist_33d1',
      status: 'active',
      allowLoginSync: true,
      allowOrderSync: true,
      allowStockSync: true,
      notes: 'توجيه طلبات اللوحات والطباعة لمصنع مرسين المركزي مع توزيع إسطنبول',
      lastPingAt: new Date().toISOString(),
      totalSyncedOrders: 35,
      totalSyncedUsers: 62,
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
    
    // Also mirror to site_config.subsiteSyncSettings for high availability
    try {
      const siteConfigRef = doc(db, SITE_CONFIG_COL, "main");
      await setDoc(siteConfigRef, cleanUndefined({ subsiteSyncSettings: payload }), { merge: true });
    } catch (_) {}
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

