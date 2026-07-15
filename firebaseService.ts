import { 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  getDocs, 
  deleteDoc, 
  onSnapshot,
  query,
  getDocFromCache
} from "firebase/firestore";
import { 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  sendPasswordResetEmail, 
  signOut, 
  updatePassword as updateAuthPassword,
  GoogleAuthProvider,
  signInWithPopup
} from "firebase/auth";
import { db, auth } from "./firebase";
import { User, Order, SavedCard, CartItem, SupportMessage } from "./types";

// Collection names in Firestore
const USERS_COL = "users";
const ORDERS_COL = "orders";
const CARDS_COL = "savedCards";
const CARTS_COL = "carts";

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
  try {
    console.log(`[Background] Sending email to ${email}...`);
  } catch (err) {
    console.error("Email error:", err);
  }
}

/**
 * Background stats simulation helper
 */
async function updateRegistrationStatsBackground(userId: string): Promise<void> {
  try {
    console.log(`[Background] Updating stats for user ${userId}...`);
  } catch (err) {
    console.error("Stats update error:", err);
  }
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
      password: password,
      address,
      city,
      district,
      isNewUser: true
    };
    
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
      password: password,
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
    await signOut(auth);
  } catch (error) {
    console.error("Error signing out with Firebase Auth:", error);
    throw error;
  }
}

/**
 * Updates the authenticated user's password in Firebase Auth.
 */
export async function updateUserPasswordInAuth(password: string): Promise<void> {
  try {
    const user = auth.currentUser;
    if (user) {
      await updateAuthPassword(user, password);
    } else {
      throw new Error("No authenticated user found");
    }
  } catch (error) {
    console.error("Error updating password in Firebase Auth:", error);
    throw error;
  }
}

/**
 * Signs in a user using real Google Provider popup
 */
export async function signInWithGoogleAuth(): Promise<User> {
  try {
    const provider = new GoogleAuthProvider();
    const userCredential = await signInWithPopup(auth, provider);
    const uid = userCredential.user.uid;
    const email = userCredential.user.email || "";
    const name = userCredential.user.displayName || email.split("@")[0];
    const phone = userCredential.user.phoneNumber || "";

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
    
    return new Promise((resolve, reject) => {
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
              name: name || "Foto Alaa",
              email: email.toLowerCase(),
              phone: "05342119302",
              address: "Mersin, Turkey",
              city: "Mersin",
              district: "Yenişehir",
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
            name: name || "Foto Alaa",
            email: email.toLowerCase(),
            phone: "05342119302",
            address: "Mersin, Turkey",
            city: "Mersin",
            district: "Yenişehir",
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

