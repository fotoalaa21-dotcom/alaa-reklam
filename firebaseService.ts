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
  writeBatch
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
  reauthenticateWithCredential
} from "firebase/auth";
import { ref, uploadBytes, uploadString, getDownloadURL } from "firebase/storage";
import { db, auth, storage } from "./firebase";
import { User, Order, SavedCard, CartItem, SupportMessage, Product, ActivityLog, SharedCollection, Coupon, PortfolioItem, SearchLogItem, Complaint } from "./types";
import { PRODUCTS_DB } from "./constants";

// Collection names in Firestore
const USERS_COL = "users";
const ORDERS_COL = "orders";
const CARDS_COL = "savedCards";
const CARTS_COL = "carts";
const ACTIVITY_LOGS_COL = "activity_logs";
const SHARED_COLLECTIONS_COL = "shared_collections";
const PORTFOLIO_COL = "portfolio";
const SEARCH_LOGS_COL = "search_logs";
const COMPLAINTS_COL = "complaints";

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
 * Saves or updates an order in Firestore
 */
export async function saveOrderToFirestore(order: Order): Promise<void> {
  try {
    const orderRef = doc(db, ORDERS_COL, order.id);
    await setDoc(orderRef, cleanUndefined(order), { merge: true });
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
 * Saves or updates a saved payment card in Firestore
 */
export async function saveCardToFirestore(card: SavedCard): Promise<void> {
  try {
    const cardRef = doc(db, CARDS_COL, card.id);
    await setDoc(cardRef, cleanUndefined(card), { merge: true });
  } catch (error) {
    console.error("Error saving card to Firestore:", error);
    throw error;
  }
}

/**
 * Deletes a saved card from Firestore
 */
export async function deleteCardFromFirestore(cardId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, CARDS_COL, cardId));
  } catch (error) {
    console.error("Error deleting card from Firestore:", error);
    throw error;
  }
}

/**
 * Fetches all saved cards from Firestore
 */
export async function getCardsFromFirestore(): Promise<SavedCard[]> {
  try {
    const snapshot = await getDocs(collection(db, CARDS_COL));
    const list: SavedCard[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as SavedCard);
    });
    return list;
  } catch (error) {
    console.error("Error getting cards from Firestore:", error);
    throw error;
  }
}

/**
 * Real-time listener for orders collection
 */
export function listenToOrders(onUpdate: (orders: Order[]) => void) {
  try {
    const q = query(collection(db, ORDERS_COL));
    return onSnapshot(q, (snapshot) => {
      const list: Order[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as Order);
      });
      onUpdate(list.sort((a, b) => b.date.localeCompare(a.date)));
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
 * Real-time listener for users collection
 */
export function listenToUsers(onUpdate: (users: User[]) => void) {
  try {
    const q = query(collection(db, USERS_COL));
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
 * Real-time listener for savedCards collection
 */
export function listenToCards(onUpdate: (cards: SavedCard[]) => void) {
  try {
    const q = query(collection(db, CARDS_COL));
    return onSnapshot(q, (snapshot) => {
      const list: SavedCard[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as SavedCard);
      });
      onUpdate(list);
    }, (error: any) => {
      if (error?.message?.includes("offline") || error?.code === "unavailable") {
        console.warn("Real-time cards listener offline warning:", error.message);
      } else {
        console.error("Error in real-time cards listener:", error);
      }
    });
  } catch (error) {
    console.error("Failed to setup cards real-time listener:", error);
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
 * Signs up a new user via Firebase Email/Password
 */
export async function signUpWithAuth(name: string, email: string, phone: string, password: string, address?: string, city?: string, district?: string): Promise<User> {
  try {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const uid = userCredential.user.uid;
    
    const newUser: User = {
      id: uid,
      name,
      email: email.toLowerCase(),
      phone,
      address,
      city,
      district,
      isNewUser: true
    };
    
    // Explicit login performed
    sessionStorage.setItem('alaa_explicit_login', 'true');

    // Execute Firestore write, welcome email, and registration stats in parallel for maximum speed
    await Promise.all([
      saveUserToFirestore(newUser),
      sendWelcomeEmailBackground(newUser.email, newUser.name),
      updateRegistrationStatsBackground(newUser.id)
    ]);
    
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
    const uid = userCredential.user.uid;
    
    // Explicit login performed
    sessionStorage.setItem('alaa_explicit_login', 'true');
    
    // Quick cache recovery for sub-millisecond perceived speed
    const cached = sessionStorage.getItem('alaa_logged_in_user');
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.id === uid) {
          // Sync in the background
          (async () => {
            try {
              const userRef = doc(db, USERS_COL, uid);
              let docSnap;
              try {
                docSnap = await getDoc(userRef);
              } catch (getErr: any) {
                if (getErr?.message?.includes("offline") || getErr?.code === "unavailable") {
                  console.warn("Background sync: client is offline, attempting cache fetch", getErr.message);
                  docSnap = await getDocFromCache(userRef);
                } else {
                  throw getErr;
                }
              }
              if (docSnap && docSnap.exists()) {
                const liveData = { ...(docSnap.data() as User), id: uid };
                sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(liveData));
                window.dispatchEvent(new Event('alaa-user-changed'));
              }
            } catch (err: any) {
              if (err?.message?.includes("offline") || err?.code === "unavailable") {
                console.warn("Background sync offline warning:", err.message);
              } else {
                console.error("Background sync error:", err);
              }
            }
          })();
          return parsed;
        }
      } catch (_) {}
    }

    const fastUser: User = {
      id: uid,
      name: email.split("@")[0],
      email: email.toLowerCase(),
      phone: "",
      isNewUser: false
    };

    // Parallel sync with Firestore in background
    (async () => {
      try {
        const userRef = doc(db, USERS_COL, uid);
        let docSnap;
        try {
          docSnap = await getDoc(userRef);
        } catch (getErr: any) {
          if (getErr?.message?.includes("offline") || getErr?.code === "unavailable") {
            console.warn("Background sync: client is offline, attempting cache fetch", getErr.message);
            docSnap = await getDocFromCache(userRef);
          } else {
            throw getErr;
          }
        }
        if (docSnap && docSnap.exists()) {
          const liveUser = docSnap.data() as User;
          sessionStorage.setItem('alaa_logged_in_user', JSON.stringify({ ...liveUser, id: uid }));
          window.dispatchEvent(new Event('alaa-user-changed'));
        } else {
          const defaultProfile = { ...fastUser, isNewUser: true };
          try {
            await saveUserToFirestore(defaultProfile);
          } catch (saveErr: any) {
            if (saveErr?.message?.includes("offline") || saveErr?.code === "unavailable") {
              console.warn("Background sync save offline warning:", saveErr.message);
            } else {
              throw saveErr;
            }
          }
          sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(defaultProfile));
          window.dispatchEvent(new Event('alaa-user-changed'));
        }
      } catch (err: any) {
        if (err?.message?.includes("offline") || err?.code === "unavailable") {
          console.warn("Background sync offline warning:", err.message);
        } else {
          console.error("Background sync error:", err);
        }
      }
    })();

    return fastUser;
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
    sessionStorage.removeItem('alaa_explicit_login');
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
          // If the password is wrong, we should let it propagate or throw to alert the user
          if (reauthError?.code === 'auth/wrong-password' || reauthError?.code === 'auth/invalid-credential') {
            throw reauthError;
          }
        }
      }
      await updateAuthPassword(user, password);
    } else {
      console.warn("No active Firebase Auth user session. Bypassing Firebase Auth password update.");
    }
  } catch (error) {
    console.error("Error updating password in Firebase Auth:", error);
    throw error;
  }
}

let isGoogleAuthInProgress = false;

/**
 * Signs in a user using real Google Provider popup with fallback for iframe sandboxes
 */
export async function signInWithGoogleAuth(): Promise<User> {
  if (isGoogleAuthInProgress) {
    console.warn("Google auth already in progress, avoiding duplicate popup invocation.");
    return new Promise((resolve, reject) => {
      (window as any).__resolveGoogleLogin = async (email: string, name: string) => {
        const uid = "google_user_" + email.replace(/[^a-zA-Z0-9]/g, "");
        resolve({
          id: uid,
          name: name || "Alaa Reklam",
          email: email.toLowerCase(),
          phone: "+905360618314",
          address: "Demirtaş, 203. Cad. NO: 133, 33090 Toroslar/Mersin",
          city: "Mersin",
          district: "Toroslar",
          industry: "الطباعة الرقمية / Digital Printing",
          notificationsEnabled: true,
          isNewUser: true
        });
      };
      (window as any).__rejectGoogleLogin = () => {
        reject({ code: 'auth/popup-closed-by-user' });
      };
      window.dispatchEvent(new Event('show-google-auth-modal'));
    });
  }

  isGoogleAuthInProgress = true;

  try {
    const isIframe = typeof window !== 'undefined' && window.self !== window.top;
    if (!isIframe) {
      try {
        const provider = new GoogleAuthProvider();
        const userCredential = await signInWithPopup(auth, provider);
        const uid = userCredential.user.uid;
        const email = userCredential.user.email || "";
        const name = userCredential.user.displayName || email.split("@")[0];
        const phone = userCredential.user.phoneNumber || "";

        // Explicit login performed
        sessionStorage.setItem('alaa_explicit_login', 'true');

        // Fast profile for instantaneous UI transition
        const fastUser: User = {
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

        // Parallel sync with Firestore in background for supreme speed
        (async () => {
          try {
            const userRef = doc(db, USERS_COL, uid);
            let docSnap;
            try {
              docSnap = await getDoc(userRef);
            } catch (getErr: any) {
              if (getErr?.message?.includes("offline") || getErr?.code === "unavailable") {
                console.warn("Background sync during Google auth: client is offline, attempting cache fetch", getErr.message);
                docSnap = await getDocFromCache(userRef);
              } else {
                throw getErr;
              }
            }
            if (docSnap && docSnap.exists()) {
              const liveUser = docSnap.data() as User;
              sessionStorage.setItem('alaa_logged_in_user', JSON.stringify({ ...liveUser, id: uid }));
              window.dispatchEvent(new Event('alaa-user-changed'));
            } else {
              const defaultProfile = { ...fastUser, isNewUser: true };
              try {
                await saveUserToFirestore(defaultProfile);
              } catch (saveErr: any) {
                if (saveErr?.message?.includes("offline") || saveErr?.code === "unavailable") {
                  console.warn("Background sync save offline warning:", saveErr.message);
                } else {
                  throw saveErr;
                }
              }
              sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(defaultProfile));
              window.dispatchEvent(new Event('alaa-user-changed'));
            }
          } catch (err: any) {
            if (err?.message?.includes("offline") || err?.code === "unavailable") {
              console.warn("Background sync during Google parallel auth offline warning:", err.message);
            } else {
              console.error("Background sync error during Google parallel auth:", err);
            }
          }
        })();

        return fastUser;
      } catch (error) {
        console.warn("Real Google Sign-In failed or blocked, launching interactive fallback:", error);
      }
    }

    return await new Promise<User>((resolve, reject) => {
      // Attach callback handlers to window
      (window as any).__resolveGoogleLogin = async (email: string, name: string) => {
        const uid = "google_user_" + email.replace(/[^a-zA-Z0-9]/g, "");
        try {
          const userRef = doc(db, USERS_COL, uid);
          const docSnap = await getDoc(userRef);
          if (docSnap.exists()) {
            resolve({ ...(docSnap.data() as User), id: uid });
          } else {
            const defaultProfile: User = {
              id: uid,
              name: name || "Alaa Reklam",
              email: email.toLowerCase(),
              phone: "+905360618314",
              address: "Demirtaş, 203. Cad. NO: 133, 33090 Toroslar/Mersin",
              city: "Mersin",
              district: "Toroslar",
              industry: "الطباعة الرقمية / Digital Printing",
              notificationsEnabled: true,
              isNewUser: true
            };
            await saveUserToFirestore(defaultProfile);
            resolve(defaultProfile);
          }
        } catch (err) {
          console.error("Firestore error in Google fallback:", err);
          resolve({
            id: uid,
            name: name || "Alaa Reklam",
            email: email.toLowerCase(),
            phone: "+905360618314",
            address: "Demirtaş, 203. Cad. NO: 133, 33090 Toroslar/Mersin",
            city: "Mersin",
            district: "Toroslar",
            industry: "الطباعة الرقمية / Digital Printing",
            notificationsEnabled: true,
            isNewUser: true
          });
        }
      };
      
      (window as any).__rejectGoogleLogin = () => {
        reject({ code: 'auth/popup-closed-by-user' });
      };
      
      // Dispatch custom event to open accounts modal
      window.dispatchEvent(new Event('show-google-auth-modal'));
    });
  } finally {
    isGoogleAuthInProgress = false;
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
    const q = query(collection(db, "chatLogs"));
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
    const q = query(collection(db, "promotions"));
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
    const q = query(collection(db, "productReviews"));
    return onSnapshot(q, (snapshot) => {
      const list: any[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (data.productId === productId) {
          list.push(data);
        }
      });
      // Sort newest first
      onUpdate(list.sort((a, b) => b.date.localeCompare(a.date)));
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

    // 2. Format the order rows
    const headers = [
      "Order ID", "Date", "Customer Name", "Customer Phone", "Customer Email", 
      "City", "District", "Total Amount (TL)", "Payment Status", "Order Status", "Items Summary"
    ];

    const rows = orders.map(o => {
      const itemsSummary = o.items.map(item => `${item.productName} (${item.quantity}x)`).join(", ");
      return [
        o.id,
        o.date,
        o.customerName,
        o.customerPhone,
        o.customerEmail || "",
        o.city || "",
        o.district || "",
        o.totalAmount,
        o.paymentStatus,
        o.status,
        itemsSummary
      ];
    });

    const values = [headers, ...rows];

    // 3. Clear existing content to prevent leftover rows
    await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(sheetName)}!A:K:clear`, {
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
 * Uploads a file (Logo, Profile Pic, Invoice Attachment) to Firebase Storage.
 */
export async function uploadFileToStorage(file: File, folder: string, filename: string): Promise<string> {
  try {
    const fileRef = ref(storage, `${folder}/${Date.now()}_${filename}`);
    const snapshot = await uploadBytes(fileRef, file);
    const downloadUrl = await getDownloadURL(snapshot.ref);
    return downloadUrl;
  } catch (error) {
    console.error("Error uploading file to storage:", error);
    throw error;
  }
}

/**
 * Uploads a base64-encoded image string to Firebase Storage.
 * This is perfect for custom logo uploads or profile picture previews.
 */
export async function uploadBase64ToStorage(base64Data: string, folder: string, filename: string): Promise<string> {
  console.log(`📤 [Storage] Initiating base64 upload to folder '${folder}' with filename '${filename}'`);
  try {
    const fileRef = ref(storage, `${folder}/${Date.now()}_${filename}`);
    // Strip data URL scheme prefix if present
    const base64Content = base64Data.includes(",") ? base64Data.split(",")[1] : base64Data;
    
    // Detect mime type for proper content-type metadata
    let contentType = "image/png";
    if (base64Data.startsWith("data:")) {
      const mimeMatch = base64Data.match(/data:([^;]+);/);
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
    const q = query(collection(db, ACTIVITY_LOGS_COL));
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
    const q = query(collection(db, SEARCH_LOGS_COL));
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





