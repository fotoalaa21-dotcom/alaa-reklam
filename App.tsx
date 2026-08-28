
import React, { useState, useEffect } from 'react';
import { onAuthStateChanged, getIdTokenResult } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import Navbar from './components/Navbar';
import { LayoutProfileSwitcher, LayoutProfile } from './components/LayoutProfileSwitcher';
import BottomNavigation from './components/BottomNavigation';
import Hero from './components/Hero';
import Footer from './components/Footer';
import About from './components/About';
import FAQSection from './components/FAQSection';
import Contact from './components/Contact';
import CartDrawer from './components/CartDrawer';
import FavoritesDrawer from './components/FavoritesDrawer';
import AIChat from './components/AIChat';
import FloatingAIChat from './components/FloatingAIChat';
import { ProductPage } from './components/ProductPage';
import ProductDetailModal from './components/ProductDetailModal';
import { PRODUCTS_DB } from './constants';
import { FeaturedCategories, Testimonials, ClientLogos, PromoBanner, LatestProducts, SummerOfferWidget } from './components/HomeWidgets';
import ShopSection from './components/ShopSection';
import ProcessWorkflow from './components/ProcessWorkflow';
import { Lang, CartItem, Product, SmartCalcResult, User } from './types';
import { PersonalizedFeed } from './components/PersonalizedFeed';
import { saveUserToFirestore, saveCartToFirestore, listenToUserCart, signOutUser, saveFavoritesToFirestore, listenToUserFavorites, syncProductsFromFirestore, listenToProducts, getOrdersFromFirestore, listenToOrders } from './firebaseService';
import { syncAndApplyGoogleSheet, DEFAULT_GOOGLE_SHEET_URL } from './utils/excelProductSync';
import { playStatusUpdateSound } from './utils/sound';
import { CompleteProfileModal } from './components/CompleteProfileModal';
import { motion } from 'motion/react';
import GlobalErrorBoundary from './components/GlobalErrorBoundary';
import { listenToForegroundFCM, requestFCMPermission } from './fcm';
import { useAbandonedCart } from './hooks/useAbandonedCart';

const GA_MEASUREMENT_ID = (import.meta as any).env?.VITE_GA_MEASUREMENT_ID || (import.meta as any).env?.VITE_FIREBASE_MEASUREMENT_ID || '';

import { HomePortfolioShowcase } from './components/HomePortfolioShowcase';
import SmartRecommendationsWidget from './components/SmartRecommendationsWidget';
import { trackUserBehavior } from './recommendationEngine';
import { CookieBanner } from './components/CookieBanner';
import { PushNotificationModal } from './components/PushNotificationModal';
import AdminDashboard from './components/AdminDashboard';
import ProfilePage from './components/ProfilePage';
import { Checkout } from './components/Checkout';
import CartPage from './components/CartPage';
import { FavoritesPage } from './components/FavoritesPage';
import { DriverTrackPage } from './components/DriverTrackPage';
import { FeedbackPage } from './components/FeedbackPage';
import { SharedCartPage } from './components/SharedCartPage';
import { LegalPages } from './components/LegalPages';
import { TrackingHub } from './components/TrackingHub';
import { SmartAISearchModal } from './components/SmartAISearchModal';
import { AIImageStudioModal } from './components/AIImageStudioModal';
import { CameraMeasurer } from './components/CameraMeasurer';
import PortfolioGallery from './components/PortfolioGallery';
import { InvoicePage } from './components/InvoicePage';
import { QuoteRequestBuilderModal } from './components/QuoteRequestBuilderModal';
import { SpinWheelModal } from './components/SpinWheelModal';
import { StartupSplashOverlay } from './components/StartupSplashOverlay';

const PageLoader = () => (
  <div className="min-h-[350px] flex flex-col items-center justify-center p-8 gap-3">
    <div className="w-9 h-9 border-3 border-orange-500 border-t-transparent rounded-full animate-spin"></div>
    <span className="text-xs font-bold text-slate-500">جاري التحميل...</span>
  </div>
);

export const sanitizeCartItems = (items: any[]): CartItem[] => {
  if (!Array.isArray(items)) return [];
  return items.map(item => {
    if (!item || typeof item !== 'object') return null;
    const nameLower = (item.productName || item.nameAr || item.name || '').toLowerCase();
    const itemId = (item.id || '').toString();
    if (itemId.includes('acrylic_stand') || nameLower.includes('حامل طاولات') || nameLower.includes('حوامل طاولات') || nameLower.includes('منيو رقمي') || nameLower.includes('السلطان')) {
      return null;
    }
    const match = PRODUCTS_DB.find(prod => prod.id === item.productId);
    let qty = Math.max(1, Math.min(99999, Math.floor(Number(item.quantity) || 1)));
    if (!isFinite(qty) || isNaN(qty)) {
      qty = 1;
    }
    // If a unit service like logo or full branding was stuck at 999 from previous test seed, sanitize to 1
    if (qty >= 999 && (item.productId === 'DSG-ID' || item.productId === 'LOGO' || match?.catId === 1)) {
      qty = 1;
    }

    const unitPrice = match?.price || 150;
    let p = Number(item.price);
    if (!p || !isFinite(p) || isNaN(p) || p <= 0 || (p / qty) > 100000) {
      p = unitPrice * qty;
    }

    const safeImage = item.image && typeof item.image === 'string' && item.image.startsWith('http')
      ? item.image
      : (match?.image || "https://images.unsplash.com/photo-1626785774573-4b7993143a26?auto=format&fit=crop&w=600&q=80");

    return {
      ...item,
      quantity: qty,
      price: Math.round(p),
      image: safeImage
    };
  }).filter(Boolean) as CartItem[];
};

const App: React.FC = () => {
  const [lang, setLangState] = useState<Lang>(() => {
    try {
      const saved = localStorage.getItem('alaa_lang');
      if (saved === 'ar' || saved === 'tr') return saved;
    } catch (_) {}
    return 'ar';
  });

  const setLang = (newLang: Lang) => {
    setLangState(newLang);
    try {
      localStorage.setItem('alaa_lang', newLang);
    } catch (_) {}
  };
  const [currentPage, setCurrentPage] = useState<string>('home');
  const [previousPage, setPreviousPage] = useState<string>('home');
  const [activeLegalTab, setActiveLegalTab] = useState<'privacy' | 'terms' | 'sales' | 'pre' | 'return' | 'kvkk' | 'delivery'>('privacy');
  const [isAISearchOpen, setIsAISearchOpen] = useState<boolean>(false);
  const [aiSearchInitialQuery, setAiSearchInitialQuery] = useState<string>('');
  const [sharedCollectionId, setSharedCollectionId] = useState<string | null>(null);
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('alaa_cart') || sessionStorage.getItem('alaa_cart');
      if (saved) {
        return sanitizeCartItems(JSON.parse(saved));
      }
    } catch (_) {}
    return [];
  });
  const [favorites, setFavorites] = useState<string[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isFavOpen, setIsFavOpen] = useState(false);
  const [targetCategory, setTargetCategory] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [driverOrderId, setDriverOrderId] = useState<string | null>(null);
  const [rateOrderId, setRateOrderId] = useState<string | null>(null);
  const [invoiceOrderId, setInvoiceOrderId] = useState<string | null>(null);
  const [isQuoteModalOpen, setIsQuoteModalOpen] = useState<boolean>(false);


  // Spin Wheel Modal Trigger State
  const [spinWheelModal, setSpinWheelModal] = useState<{
    isOpen: boolean;
    triggerType: 'afterLogin' | 'afterPurchase';
  }>({
    isOpen: false,
    triggerType: 'afterLogin'
  });

  // Spin wheel is opened on demand via wheel widget or after purchase if configured
  useEffect(() => {
    const handlePurchaseEvent = () => {
      // Keep wheel trigger after purchase clean and opt-in
    };

    window.addEventListener('alaa-purchase', handlePurchaseEvent);
    return () => window.removeEventListener('alaa-purchase', handlePurchaseEvent);
  }, []);


  useEffect(() => {
    const handleOpenQuote = () => setIsQuoteModalOpen(true);
    window.addEventListener('open-quote-builder', handleOpenQuote);
    return () => window.removeEventListener('open-quote-builder', handleOpenQuote);
  }, []);

  // 🧡 Alaa Simplified Mode State (defaults to true)
  const [isSimplifiedMode, setIsSimplifiedMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('alaa_simplified_mode');
      return saved !== 'false';
    } catch (_) {
      return true;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('alaa_simplified_mode', isSimplifiedMode ? 'true' : 'false');
      // Dispatch custom event so other components react instantly
      window.dispatchEvent(new CustomEvent('simplified-mode-changed', { detail: { active: isSimplifiedMode } }));
    } catch (_) {}
  }, [isSimplifiedMode]);

  // 🎨 Structural Layout Profile State (Classic / Minimal / Bento / Luxury)
  const [layoutProfile, setLayoutProfile] = useState<LayoutProfile>(() => {
    try {
      return (localStorage.getItem('alaa_layout_profile') as LayoutProfile) || 'classic';
    } catch (_) {
      return 'classic';
    }
  });
  const [isLayoutSwitcherOpen, setIsLayoutSwitcherOpen] = useState<boolean>(false);

  useEffect(() => {
    try {
      localStorage.setItem('alaa_layout_profile', layoutProfile);
      document.documentElement.setAttribute('data-layout', layoutProfile);
    } catch (_) {}
  }, [layoutProfile]);

  // Listen to open layout switcher custom event
  useEffect(() => {
    const handleOpenSwitcher = () => setIsLayoutSwitcherOpen(true);
    window.addEventListener('alaa-open-layout-switcher', handleOpenSwitcher);
    return () => window.removeEventListener('alaa-open-layout-switcher', handleOpenSwitcher);
  }, []);

  // 🎨 Site Visual Theme State (Default / Emerald / Violet / Dark-Neon)
  const [siteTheme, setSiteTheme] = useState<string>(() => {
    try {
      return localStorage.getItem('alaa_site_theme') || 'default';
    } catch (_) {
      return 'default';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('alaa_site_theme', siteTheme);
      document.documentElement.setAttribute('data-theme', siteTheme);
    } catch (_) {}

    const handleThemeEvent = (e: any) => {
      if (e.detail?.theme) {
        setSiteTheme(e.detail.theme);
      }
    };
    window.addEventListener('site-theme-changed', handleThemeEvent);
    return () => window.removeEventListener('site-theme-changed', handleThemeEvent);
  }, [siteTheme]);

  // Undo Delete States
  const [lastRemovedItem, setLastRemovedItem] = useState<CartItem | null>(null);
  const [showUndoToast, setShowUndoToast] = useState<boolean>(false);

  // PWA Install states
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [showInstallPrompt, setShowInstallPrompt] = useState<boolean>(false);

  // Offline status tracking
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);

  // Data Prefetching Engine refs to track prefetched pages & image assets
  const prefetchedPagesRef = React.useRef<Set<string>>(new Set());
  const prefetchedImagesRef = React.useRef<Set<string>>(new Set());

  const prefetchPageData = React.useCallback((pageName: string) => {
    if (!pageName || prefetchedPagesRef.current.has(pageName)) return;
    prefetchedPagesRef.current.add(pageName);

    // 1. Prefetch ShopSection products & images
    if (pageName === 'shop' || pageName === 'categories') {
      syncProductsFromFirestore()
        .then((liveProducts) => {
          const prodsToPrefetch = (liveProducts && liveProducts.length > 0 ? liveProducts : PRODUCTS_DB).slice(0, 16);
          prodsToPrefetch.forEach((prod) => {
            if (prod.image && !prefetchedImagesRef.current.has(prod.image)) {
              prefetchedImagesRef.current.add(prod.image);
              const img = new Image();
              img.src = prod.image;
            }
          });
        })
        .catch(() => {
          PRODUCTS_DB.slice(0, 16).forEach((prod) => {
            if (prod.image && !prefetchedImagesRef.current.has(prod.image)) {
              prefetchedImagesRef.current.add(prod.image);
              const img = new Image();
              img.src = prod.image;
            }
          });
        });
    }

    // 2. Prefetch User Profile & Order History
    else if (pageName === 'profile' || pageName === 'account') {
      if (currentUser?.id) {
        getOrdersFromFirestore().catch(() => {});
      }
    }

    // 3. Prefetch Cart Page
    else if (pageName === 'cart' || pageName === 'cart-page') {
      try {
        const sanitized = sanitizeCartItems(cart);
        if (sanitized.length !== cart.length) {
          setCart(sanitized);
        }
      } catch (_) {}
    }

    // 4. Prefetch Favorites Page
    else if (pageName === 'favorites' || pageName === 'favorites-page') {
      const favProducts = PRODUCTS_DB.filter(p => favorites.includes(p.id));
      favProducts.forEach(prod => {
        if (prod.image && !prefetchedImagesRef.current.has(prod.image)) {
          prefetchedImagesRef.current.add(prod.image);
          const img = new Image();
          img.src = prod.image;
        }
      });
    }
  }, [currentUser?.id, cart, favorites]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Listen for Shared Collection Link in URL (?share=COLLECTION_ID)
  useEffect(() => {
    const checkSharedUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const shareId = params.get('share') || params.get('collection');
      if (shareId) {
        setSharedCollectionId(shareId);
        setCurrentPage('shared-cart');
        return;
      }
      const hash = window.location.hash;
      if (hash && hash.startsWith('#share/')) {
        const id = hash.replace('#share/', '').trim();
        if (id) {
          setSharedCollectionId(id);
          setCurrentPage('shared-cart');
        }
      }
    };

    checkSharedUrl();
    window.addEventListener('popstate', checkSharedUrl);
    return () => window.removeEventListener('popstate', checkSharedUrl);
  }, []);

  useEffect(() => {
    (window as any).gm_authFailure = () => {
      console.warn("Global Google Maps Authentication/Billing failure captured. Switching to resilient local offline systems.");
      (window as any).googleMapsAuthError = true;
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowInstallPrompt(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setShowInstallPrompt(false);
    };
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      try {
        delete (window as any).gm_authFailure;
      } catch (e) {}
    };
  }, []);

  const handleInstallApp = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    setShowInstallPrompt(false);
  };

  // Auto-hide Undo toast after 5 seconds
  useEffect(() => {
    if (showUndoToast) {
      const timer = setTimeout(() => {
        setShowUndoToast(false);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [showUndoToast]);

  // Abandoned Cart Notification State & Hook
  const [simulateAbandonedHours, setSimulateAbandonedHours] = useState(false);
  const { showAbandonedNotification, dismissAbandonedNotification } = useAbandonedCart(cart, simulateAbandonedHours);

  useEffect(() => {
    document.documentElement.classList.remove('dark');
    localStorage.removeItem('alaa_dark_mode');
  }, []);

  // Persist search queries to search history for AI Mind Reader recommendations
  useEffect(() => {
    if (searchQuery && searchQuery.trim().length > 2) {
      const delayDebounce = setTimeout(() => {
        try {
          const searchRaw = localStorage.getItem('alaa_search_history') || '[]';
          const searches = JSON.parse(searchRaw) as string[];
          const cleanQuery = searchQuery.trim().toLowerCase();
          if (!searches.includes(cleanQuery)) {
            const updated = [cleanQuery, ...searches].slice(0, 5);
            localStorage.setItem('alaa_search_history', JSON.stringify(updated));
            window.dispatchEvent(new CustomEvent('alaa-product-viewed')); // Re-trigger feed update
          }
        } catch (err) {
          console.error(err);
        }
      }, 1000); // 1s debounce to avoid capturing every keystroke
      return () => clearTimeout(delayDebounce);
    }
  }, [searchQuery]);

  // Dynamically load Google Analytics 4 script if VITE_GA_MEASUREMENT_ID is configured
  useEffect(() => {
    if (GA_MEASUREMENT_ID && typeof window !== 'undefined') {
      if (!document.getElementById('ga-gtag-script')) {
        const script = document.createElement('script');
        script.id = 'ga-gtag-script';
        script.async = true;
        script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
        document.head.appendChild(script);

        (window as any).dataLayer = (window as any).dataLayer || [];
        function gtag(...args: any[]) { (window as any).dataLayer.push(args); }
        (window as any).gtag = gtag;
        gtag('js', new Date());
        gtag('config', GA_MEASUREMENT_ID);
      }
    }
  }, []);

  // Track page change / screen view in Google Analytics 4 and Meta (Facebook) Pixel
  useEffect(() => {
    if (typeof window !== 'undefined') {
      // Facebook Pixel PageView on route change (Mobile & Desktop)
      if ((window as any).fbq) {
        (window as any).fbq('track', 'PageView');
      }

      if ((window as any).gtag && GA_MEASUREMENT_ID) {
        // Config update is standard for routing changes
        (window as any).gtag('config', GA_MEASUREMENT_ID, {
          page_title: currentPage,
          page_path: `/${currentPage}`,
        });
        
        // Send explicit page_view custom event
        (window as any).gtag('event', 'page_view', {
          page_title: currentPage,
          page_location: window.location.href,
          page_path: `/${currentPage}`,
        });
      }

      // Special handling for e-commerce milestones
      if (currentPage === 'checkout') {
        const totalValue = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
        if ((window as any).gtag && GA_MEASUREMENT_ID) {
          (window as any).gtag('event', 'begin_checkout', {
            currency: 'TRY',
            value: totalValue,
            items: cart.map(item => ({
              item_id: item.productId,
              item_name: item.productName,
              price: item.price,
              quantity: item.quantity,
              item_variant: item.variantName || ''
            }))
          });
        }
        if ((window as any).fbq) {
          (window as any).fbq('track', 'InitiateCheckout', {
            content_ids: cart.map(item => item.productId),
            num_items: cart.reduce((sum, item) => sum + item.quantity, 0),
            value: totalValue,
            currency: 'TRY'
          });
        }
      } else if (currentPage === 'cart-page') {
        const totalValue = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
        if ((window as any).gtag && GA_MEASUREMENT_ID) {
          (window as any).gtag('event', 'view_cart', {
            currency: 'TRY',
            value: totalValue,
            items: cart.map(item => ({
              item_id: item.productId,
              item_name: item.productName,
              price: item.price,
              quantity: item.quantity,
              item_variant: item.variantName || ''
            }))
          });
        }
      }
    }
  }, [currentPage, cart]);

  // Sync active user session on mount and listen to updates
  useEffect(() => {
    // Listen to real Firebase Auth changes
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        if (firebaseUser) {
          let isUserAdmin = false;
          try {
            const tokenResult = await getIdTokenResult(firebaseUser);
            isUserAdmin = Boolean(tokenResult?.claims?.admin || firebaseUser.email?.toLowerCase() === 'fotoalaa21@gmail.com');
          } catch (_) {
            isUserAdmin = firebaseUser.email?.toLowerCase() === 'fotoalaa21@gmail.com';
          }

          // Direct fetch from Firestore, no complex caching
          const userRef = doc(db, 'users', firebaseUser.uid);
          let docSnap;
          try {
            docSnap = await getDoc(userRef);
            if (docSnap.exists()) {
              const userData = docSnap.data() as User;
              // Safeguard all potential undefined fields in userData to prevent UI crashes downstream
              const enrichedUser: User = {
                ...userData,
                id: firebaseUser.uid,
                name: userData?.name || firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'مستخدم جديد',
                email: userData?.email || firebaseUser.email || '',
                phone: userData?.phone || firebaseUser.phoneNumber || '',
                address: userData?.address || '',
                city: userData?.city || '',
                district: userData?.district || '',
                industry: userData?.industry || '',
                notificationsEnabled: userData?.notificationsEnabled !== false,
                isNewUser: userData?.isNewUser || false,
                isAdmin: isUserAdmin || Boolean(userData?.isAdmin) || (userData?.email || firebaseUser.email)?.toLowerCase() === 'fotoalaa21@gmail.com'
              };
              setCurrentUser(enrichedUser);
              localStorage.setItem('alaa_logged_in_user', JSON.stringify(enrichedUser));
              sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(enrichedUser));
            } else {
              // New user created via Google Auth or email signup whose Firestore profile isn't saved yet
              const defaultUser: User = {
                id: firebaseUser.uid,
                name: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'مستخدم جديد',
                email: firebaseUser.email || '',
                phone: firebaseUser.phoneNumber || '',
                address: '',
                city: '',
                district: '',
                industry: '',
                notificationsEnabled: true,
                isNewUser: true,
                isAdmin: isUserAdmin || firebaseUser.email?.toLowerCase() === 'fotoalaa21@gmail.com'
              };
              setCurrentUser(defaultUser);
              localStorage.setItem('alaa_logged_in_user', JSON.stringify(defaultUser));
              sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(defaultUser));
            }
          } catch (getDocErr) {
            console.warn("Firestore getDoc failed during active session synchronization (offline?). Attempting local fallback.", getDocErr);
            const activeSession = localStorage.getItem('alaa_logged_in_user') || sessionStorage.getItem('alaa_logged_in_user');
            if (activeSession) {
              try {
                const parsed = JSON.parse(activeSession);
                if (parsed && parsed.id === firebaseUser.uid) {
                  const secureUser: User = {
                    id: firebaseUser.uid,
                    name: parsed.name || firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'مستخدم جديد',
                    email: parsed.email || firebaseUser.email || '',
                    phone: parsed.phone || firebaseUser.phoneNumber || '',
                    address: parsed.address || '',
                    city: parsed.city || '',
                    district: parsed.district || '',
                    industry: parsed.industry || '',
                    notificationsEnabled: parsed.notificationsEnabled !== false,
                    isNewUser: parsed.isNewUser || false,
                    isAdmin: isUserAdmin || firebaseUser.email?.toLowerCase() === 'fotoalaa21@gmail.com',
                    ...parsed
                  };
                  setCurrentUser(secureUser);
                  return;
                }
              } catch (jsonErr) {
                console.error("Failed to parse active user session JSON:", jsonErr);
              }
            }
            // Fallback user from firebaseUser data
            const fallbackUser: User = {
              id: firebaseUser.uid,
              name: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'مستخدم جديد',
              email: firebaseUser.email || '',
              phone: firebaseUser.phoneNumber || '',
              address: '',
              city: '',
              district: '',
              industry: '',
              notificationsEnabled: true,
              isNewUser: false,
              isAdmin: isUserAdmin || firebaseUser.email?.toLowerCase() === 'fotoalaa21@gmail.com'
            };
            setCurrentUser(fallbackUser);
            localStorage.setItem('alaa_logged_in_user', JSON.stringify(fallbackUser));
            sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(fallbackUser));
          }
        } else {
          // No active Firebase Auth session. Check if there's an active local session (e.g. admin or persistent user)
          const activeSession = localStorage.getItem('alaa_logged_in_user') || sessionStorage.getItem('alaa_logged_in_user');
          if (activeSession) {
            try {
              const parsed = JSON.parse(activeSession);
              if (parsed && parsed.id) {
                setCurrentUser(parsed);
              } else {
                setCurrentUser(null);
              }
            } catch (jsonErr) {
              console.error("Failed to parse active session JSON during mock check:", jsonErr);
              setCurrentUser(null);
            }
          } else {
            setCurrentUser(null);
          }
        }
      } catch (err) {
        console.error("Error synchronizing active user session:", err);
      }
    });

    const handleLocalUserChanged = () => {
      try {
        const activeSession = localStorage.getItem('alaa_logged_in_user') || sessionStorage.getItem('alaa_logged_in_user');
        if (activeSession) {
          try {
            setCurrentUser(JSON.parse(activeSession));
          } catch (jsonErr) {
            console.error("Failed to parse alaa_logged_in_user:", jsonErr);
            setCurrentUser(null);
          }
        } else {
          setCurrentUser(null);
        }
      } catch (err) {
        console.error("Error handling local user change event:", err);
        setCurrentUser(null);
      }
    };

    window.addEventListener('alaa-user-changed', handleLocalUserChanged);
    window.addEventListener('order-placed', handleLocalUserChanged);

    return () => {
      unsubscribe();
      window.removeEventListener('alaa-user-changed', handleLocalUserChanged);
      window.removeEventListener('order-placed', handleLocalUserChanged);
    };
  }, []);

  // Initialize FCM Foreground Push Notification Listener & Auto Registration
  useEffect(() => {
    let cleanupFn: any;
    try {
      listenToForegroundFCM(({ title, body }) => {
        // Show in-app banner/toast if needed
        window.dispatchEvent(new CustomEvent('show-toast', {
          detail: { title, message: body, type: 'info' }
        }));
      }).then(unsubscribe => {
        cleanupFn = unsubscribe;
      });
    } catch (err) {
      console.warn("FCM Listener init error:", err);
    }

    if (currentUser?.id) {
      // Auto register token silently if permission is already granted
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        requestFCMPermission(currentUser.id).catch(() => {});
      }
    }

    return () => {
      if (typeof cleanupFn === 'function') cleanupFn();
    };
  }, [currentUser?.id]);

  // Real-time Customer Order Status Notifications
  const userOrdersPrevStatusRef = React.useRef<Record<string, string>>({});
  const [customerStatusNotification, setCustomerStatusNotification] = useState<{
    orderId: string;
    newStatus: string;
    statusText: string;
  } | null>(null);

  useEffect(() => {
    if (!currentUser) return;

    const statusNamesAr: Record<string, string> = {
      received: 'تم استلام الطلب 📥',
      review: 'قيد التدقيق والتصميم ✏️',
      production: 'قيد الإنتاج والطباعة 🖨️',
      packaging: 'جاهز للتغليف والتجهيز 📦',
      delivery: 'قيد الشحن والتوصيل 🚚',
      delivered: 'تم التسليم بنجاح ✅'
    };

    const statusNamesTr: Record<string, string> = {
      received: 'Sipariş Alındı 📥',
      review: 'Tasarım & Kontrol ✏️',
      production: 'Baskı ve Üretimde 🖨️',
      packaging: 'Paketleniyor 📦',
      delivery: 'Kargoya Verildi 🚚',
      delivered: 'Teslim Edildi ✅'
    };

    const unsubscribe = listenToOrders((allOrders) => {
      const userOrders = allOrders.filter(o => 
        (currentUser.phone && o.customerPhone === currentUser.phone) ||
        (currentUser.email && o.customerEmail === currentUser.email) ||
        (currentUser.id && (o as any).userId === currentUser.id)
      );

      userOrders.forEach(order => {
        const prevStatus = userOrdersPrevStatusRef.current[order.id];
        if (prevStatus && prevStatus !== order.status) {
          const statusText = lang === 'ar' 
            ? (statusNamesAr[order.status] || order.status) 
            : (statusNamesTr[order.status] || order.status);

          setCustomerStatusNotification({
            orderId: order.id,
            newStatus: order.status,
            statusText
          });

          playStatusUpdateSound();
        }
        userOrdersPrevStatusRef.current[order.id] = order.status;
      });
    });

    return () => {
      unsubscribe();
    };
  }, [currentUser, lang]);

  // Listen for successful purchases to trigger GA4, Facebook Pixel, and Resend invoice email notifications
  useEffect(() => {
    const handlePurchaseEvent = (e: Event) => {
      try {
        const customEvent = e as CustomEvent;
        if (!customEvent || !customEvent.detail || !customEvent.detail.order) return;
        const order = customEvent.detail.order;

        // Send professional HTML invoice email via Resend API on the backend
        try {
          fetch("/api/send-email", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              order: order,
              lang: lang,
            }),
          }).then(res => {
            if (!res.ok) {
              console.warn("Resend notification API returned non-200 status:", res.status);
            }
          }).catch(err => {
            console.error("Failed to make fetch call to send-email API:", err);
          });
        } catch (emailErr) {
          console.error("Error triggering email notification:", emailErr);
        }

        if (typeof window !== 'undefined') {
          // Google Analytics 4
          if ((window as any).gtag) {
            (window as any).gtag('event', 'purchase', {
              transaction_id: order.id,
              value: order.totalAmount,
              tax: 0,
              shipping: 0,
              currency: 'TRY',
              items: (order.items || []).map((item: any) => ({
                item_id: item.productId,
                item_name: item.productName,
                price: item.price,
                quantity: item.quantity,
                item_variant: item.variantName || ''
              }))
            });
          }

          // Facebook Pixel
          if ((window as any).fbq) {
            (window as any).fbq('track', 'Purchase', {
              content_ids: (order.items || []).map((item: any) => item.productId),
              content_type: 'product',
              value: order.totalAmount,
              currency: 'TRY'
            });
          }
        }
      } catch (trackErr) {
        console.error("Error sending purchase event:", trackErr);
      }
    };

    window.addEventListener('alaa-purchase', handlePurchaseEvent);
    return () => {
      window.removeEventListener('alaa-purchase', handlePurchaseEvent);
    };
  }, [lang]);

  // Restore product detail page after successful login
  useEffect(() => {
    if (currentUser) {
      try {
        const redirectProdId = sessionStorage.getItem('alaa_redirect_product_id');
        if (redirectProdId) {
          sessionStorage.removeItem('alaa_redirect_product_id');
          const found = PRODUCTS_DB.find(p => p.id === redirectProdId);
          if (found) {
            setActiveProduct(found);
            setCurrentPage('product-detail');
          }
        }
      } catch (err) {
        console.error("Error restoring product redirection after login:", err);
      }
    }
  }, [currentUser]);

  // Supplementary profile form states for first-time signups
  const [subName, setSubName] = useState('');
  const [subLastName, setSubLastName] = useState('');
  const [subEmail, setSubEmail] = useState('');
  const [subPhone, setSubPhone] = useState('');
  const [subAddress, setSubAddress] = useState('');
  const [subNeighborhood, setSubNeighborhood] = useState('');
  const [subInvoiceType, setSubInvoiceType] = useState<'individual' | 'commercial'>('individual');
  const [subCity, setSubCity] = useState('');
  const [subRegion, setSubRegion] = useState('');
  const [subDistrict, setSubDistrict] = useState('');
  const [subIndustry, setSubIndustry] = useState('');
  const [subNotificationsEnabled, setSubNotificationsEnabled] = useState(true);
  const [isLocatingSub, setIsLocatingSub] = useState(false);
  const [subSuccessMsg, setSubSuccessMsg] = useState('');
  const [subErrorMsg, setSubErrorMsg] = useState('');
  const [isSubmittingSubForm, setIsSubmittingSubForm] = useState(false);

  // Sync inputs with currentUser when it changes
  useEffect(() => {
    if (currentUser) {
      setSubName(currentUser.name || '');
      setSubLastName(currentUser.lastName || '');
      setSubEmail(currentUser.email || '');
      setSubPhone(currentUser.phone || '');
      setSubAddress(currentUser.address || '');
      setSubNeighborhood(currentUser.neighborhood || '');
      setSubInvoiceType(currentUser.invoiceType || 'individual');
      setSubCity(currentUser.city || '');
      setSubRegion(currentUser.region || '');
      setSubDistrict(currentUser.district || '');
      setSubIndustry(currentUser.industry || '');
      setSubNotificationsEnabled(currentUser.notificationsEnabled !== false);
    }
  }, [currentUser]);

  // Handle Geolocation reverse lookup for registration modal
  const handleAutoLocateSub = () => {
    if (!navigator.geolocation) {
      setSubErrorMsg(lang === 'ar' ? '❌ ميزة تحديد الموقع غير مدعومة في متصفحك الحالي.' : '❌ Konum belirleme tarayıcınız tarafından desteklenmiyor.');
      return;
    }

    setIsLocatingSub(true);
    setSubErrorMsg('');
    setSubSuccessMsg('');

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        const GOOGLE_MAPS_KEY =
          (typeof process !== 'undefined' && (process.env.GOOGLE_MAPS_PLATFORM_KEY || process.env.GOOGLE_MAPS_PLATFORM_API_KEY)) ||
          import.meta.env.VITE_GOOGLE_MAPS_PLATFORM_API_KEY ||
          import.meta.env.VITE_GOOGLE_MAPS_PLATFORM_KEY ||
          '';
        const hasAuthError = (window as any).googleMapsAuthError === true;
        try {
          if (GOOGLE_MAPS_KEY && !hasAuthError) {
            await new Promise<void>((resolve, reject) => {
              if ((window as any).google && (window as any).google.maps) {
                resolve();
                return;
              }
              const script = document.createElement('script');
              script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_KEY}&libraries=places`;
              script.async = true;
              script.defer = true;
              script.onload = () => resolve();
              script.onerror = (e) => reject(e);
              document.head.appendChild(script);
            });

            const geocoder = new (window as any).google.maps.Geocoder();
            geocoder.geocode({ location: { lat: latitude, lng: longitude } }, async (results, status) => {
              if (status === 'OK' && results && results[0]) {
                const comp = results[0].address_components;
                let detectedCity = '';
                let detectedDistrict = '';
                let detectedStreet = '';
                let detectedBuildingNo = '';

                for (const c of comp) {
                  if (c.types.includes('administrative_area_level_1')) {
                    detectedCity = c.long_name;
                  }
                  if (c.types.includes('administrative_area_level_2') || c.types.includes('sublocality_level_1')) {
                    detectedDistrict = c.long_name;
                  }
                  if (c.types.includes('route')) {
                    detectedStreet = c.long_name;
                  }
                  if (c.types.includes('street_number')) {
                    detectedBuildingNo = c.long_name;
                  }
                }

                const roadDetails = [detectedStreet, detectedBuildingNo].filter(Boolean).join(", ");
                setSubAddress(roadDetails || results[0].formatted_address || "");
                setSubCity(detectedCity || "");
                setSubDistrict(detectedDistrict || "");
                setSubSuccessMsg(lang === 'ar' ? '📍 تم تحديد موقعك الحالي بنجاح وملاء الفراغات بخرائط جوجل!' : '📍 Konumunuz Google Haritalar ile başarıyla belirlendi!');
                setIsLocatingSub(false);
              } else {
                console.warn("Google Geocoding failed, falling back to Nominatim OSM API:", status);
                (window as any).googleMapsAuthError = true;
                try {
                  const response = await fetch(
                    `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&accept-language=${lang}`
                  );
                  if (!response.ok) throw new Error("Failed to fetch address from Nominatim");
                  
                  const data = await response.json();
                  if (data && data.address) {
                    const addr = data.address || {};
                    const road = addr.road || addr.suburb || '';
                    const neighborhood = addr.neighbourhood || '';
                    const sub = addr.suburb || addr.town || addr.village || '';
                    const state = addr.province || addr.state || addr.city || '';
                    const districtVal = addr.suburb || addr.district || addr.county || '';
                    
                    const fullAddressString = [road, neighborhood, sub, districtVal, state]
                      .filter(Boolean)
                      .join(', ');
                      
                    setSubAddress(data.display_name || fullAddressString);
                    setSubCity(state || addr.city || '');
                    setSubDistrict(districtVal || '');
                    setSubSuccessMsg(lang === 'ar' ? '📍 تم تحديد موقعك الحالي بنجاح وملاء الفراغات!' : '📍 Konumunuz başarıyla belirlendi ve dolduruldu!');
                  } else {
                    setSubAddress(`GPS: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
                  }
                } catch (osmErr) {
                  console.error("Nominatim fallback failed:", osmErr);
                  setSubErrorMsg(lang === 'ar' ? "⚠️ فشل جلب تفاصيل العنوان." : "⚠️ Konum detayları alınamadı.");
                } finally {
                  setIsLocatingSub(false);
                }
              }
            });
          } else {
            const response = await fetch(
              `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&accept-language=${lang}`
            );
            
            if (!response.ok) {
              throw new Error('Failed to fetch address');
            }

            const data = await response.json();
            const addr = data.address || {};
            
            const road = addr.road || addr.suburb || '';
            const neighborhood = addr.neighbourhood || '';
            const sub = addr.suburb || addr.town || addr.village || '';
            const state = addr.province || addr.state || addr.city || '';
            const districtVal = addr.suburb || addr.district || addr.county || '';

            const fullAddressString = [road, neighborhood, sub, districtVal, state]
              .filter(Boolean)
              .join(', ');

            setSubAddress(data.display_name || fullAddressString);
            setSubCity(state || addr.city || '');
            setSubDistrict(districtVal || '');
            
            setSubSuccessMsg(lang === 'ar' ? '📍 تم تحديد موقعك الحالي بنجاح وملاء الفراغات!' : '📍 Konumunuz başarıyla belirlendi ve dolduruldu!');
            setIsLocatingSub(false);
          }
        } catch (error) {
          console.error('Error reverse geocoding in modal:', error);
          setSubErrorMsg(lang === 'ar' ? '⚠️ عذراً، تعذر جلب العنوان التفصيلي تلقائياً. يرجى كتابته يدوياً.' : '⚠️ Adres bilgisi otomatik alınamadı, lütfen manuel doldurun.');
          setIsLocatingSub(false);
        }
      },
      (error) => {
        console.error('Geolocation error in modal:', error);
        setIsLocatingSub(false);
        if (error.code === error.PERMISSION_DENIED) {
          setSubErrorMsg(lang === 'ar' ? '❌ يرجى السماح للمتصفح بالوصول لموقعك لتتمكن من استخدام هذه الميزة.' : '❌ Lütfen bu özelliği kullanmak için konum erişimine izin verin.');
        } else {
          setSubErrorMsg(lang === 'ar' ? '❌ تعذر تحديد موقعك الحالي، يرجى ملء العنوان يدوياً.' : '❌ Konumunuz belirlenemedi, lütfen manuel doldurun.');
        }
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  // Handle saving supplementary profile details
  const handleSaveSupplementaryData = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    if (
      !subName.trim() || 
      !subLastName.trim() || 
      !subEmail.trim() ||
      !subPhone.trim() || 
      !subAddress.trim() || 
      !subNeighborhood.trim() ||
      !subCity.trim() ||
      !subRegion.trim() ||
      !subDistrict.trim() ||
      !subIndustry.trim()
    ) {
      setSubErrorMsg(lang === 'ar' ? '⚠️ يرجى ملء جميع البيانات الشخصية والعنوان وتفاصيل النشاط بما في ذلك البريد الإلكتروني والمنطقة' : '⚠️ Lütfen e-posta ve bölge dahil tüm kişisel, adres ve iş yeri alanlarını doldurunuz');
      return;
    }

    const updatedUser: User = {
      ...currentUser,
      name: subName.trim(),
      lastName: subLastName.trim(),
      email: subEmail.trim().toLowerCase(),
      phone: subPhone.trim(),
      address: subAddress.trim(),
      neighborhood: subNeighborhood.trim(),
      invoiceType: subInvoiceType,
      city: subCity.trim(),
      region: subRegion.trim(),
      district: subDistrict.trim(),
      industry: subIndustry.trim(),
      notificationsEnabled: subNotificationsEnabled,
      isNewUser: false // Complete registration
    };

    // Human-centric instant feedback: save to Firestore in the background for hyper-speed
    try {
      setIsSubmittingSubForm(true);
      
      // Instantly update local state & cache so user transitions without delay
      setCurrentUser(updatedUser);
      localStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
      sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
      window.dispatchEvent(new Event('alaa-user-changed'));

      // Save in the background without making the user wait
      saveUserToFirestore(updatedUser).catch(err => {
        console.error("Background save to Firestore failed:", err);
      });

      // Warm, social message instead of robotic status message
      setToastMsg(lang === 'ar' ? 'أهلاً بك معنا، جهزنا لك كل شيء! 🎉' : 'Aramıza hoş geldiniz, her şeyi sizin için hazırladık! 🎉');
      setToastShow(true);
      setToastKey(prev => prev + 1);
    } catch (err) {
      console.error("Error updating local active user:", err);
    } finally {
      setIsSubmittingSubForm(false);
    }
  };

  // Handle logout from the supplementary form
  const handleCancelSupplementaryData = async () => {
    try {
      await signOutUser();
    } catch (err) {
      console.error("Error signing out:", err);
    }
    setCurrentUser(null);
    localStorage.removeItem('alaa_logged_in_user');
    sessionStorage.removeItem('alaa_logged_in_user');
    window.dispatchEvent(new Event('alaa-user-changed'));
  };
  
  // Modal State (Lifted Up) & Page Detail Controllers
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [quickAddProduct, setQuickAddProduct] = useState<Product | null>(null);
  const [isCameraMeasurerOpen, setIsCameraMeasurerOpen] = useState(false);
  const [prefilledWidth, setPrefilledWidth] = useState("");
  const [prefilledHeight, setPrefilledHeight] = useState("");

  // 🌐 Visual Google Account Selector states
  const [isGoogleAuthModalOpen, setIsGoogleAuthModalOpen] = useState(false);
  const [googleCustomEmail, setGoogleCustomEmail] = useState('');
  const [googleCustomName, setGoogleCustomName] = useState('');
  const [showGoogleCustomForm, setShowGoogleCustomForm] = useState(false);

  // 🎨 AI Image Generation Studio Modal state
  const [isAIImageStudioOpen, setIsAIImageStudioOpen] = useState(false);

  useEffect(() => {
    const handleShowGoogleAuth = () => {
      setIsGoogleAuthModalOpen(true);
      setShowGoogleCustomForm(false);
      setGoogleCustomEmail('');
      setGoogleCustomName('');
    };
    const handleOpenAIImageStudio = () => {
      setIsAIImageStudioOpen(true);
    };
    window.addEventListener('show-google-auth-modal', handleShowGoogleAuth);
    window.addEventListener('alaa-open-ai-image-studio', handleOpenAIImageStudio);
    return () => {
      window.removeEventListener('show-google-auth-modal', handleShowGoogleAuth);
      window.removeEventListener('alaa-open-ai-image-studio', handleOpenAIImageStudio);
    };
  }, []);

  const handleSelectGoogleAccount = (email: string, name: string) => {
    setIsGoogleAuthModalOpen(false);
    if ((window as any).__resolveGoogleLogin) {
      (window as any).__resolveGoogleLogin(email, name);
    }
  };

  const handleCancelGoogleLogin = () => {
    setIsGoogleAuthModalOpen(false);
    if ((window as any).__rejectGoogleLogin) {
      (window as any).__rejectGoogleLogin();
    }
  };

  const handleOpenProductDetail = (prod: Product | null) => {
    if (prod && !currentUser) {
      setToastMsg(lang === 'ar' ? 'يرجى تسجيل الدخول أولاً للتمكن من رؤية تفاصيل المنتجات والطلب! 🔒' : 'Ürün detaylarını görmek ve sipariş vermek için lütfen önce giriş yapın! 🔒');
      setToastShow(true);
      setToastKey(prev => prev + 1);
      setCurrentPage('profile');
      return;
    }
    setActiveProduct(prod);
    if (prod) {
      if (currentPage !== 'product-detail') {
        setPreviousPage(currentPage);
      }
      setCurrentPage('product-detail');
      try {
        const historyRaw = localStorage.getItem('alaa_view_history') || '[]';
        const history = JSON.parse(historyRaw) as string[];
        const filtered = history.filter(id => id !== prod.id);
        const updated = [prod.id, ...filtered].slice(0, 10);
        localStorage.setItem('alaa_view_history', JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent('alaa-product-viewed', { detail: prod.id }));

        // Track view_item in Google Analytics 4 & ViewContent in Meta (Facebook) Pixel
        if (typeof window !== 'undefined') {
          if ((window as any).gtag) {
            (window as any).gtag('event', 'view_item', {
              currency: 'TRY',
              value: prod.price || 0,
              items: [{
                item_id: prod.id,
                item_name: lang === 'ar' ? prod.nameAr : (prod.nameTr || prod.nameAr),
                price: prod.price || 0,
                quantity: 1
              }]
            });
          }
          if ((window as any).fbq) {
            (window as any).fbq('track', 'ViewContent', {
              content_ids: [prod.id],
              content_name: lang === 'ar' ? prod.nameAr : (prod.nameTr || prod.nameAr),
              content_type: 'product',
              value: prod.price || 0,
              currency: 'TRY'
            });
          }
        }
      } catch (err) {
        console.error(err);
      }
    } else {
      setCurrentPage('shop');
    }
  };

  // Hash Routing Listener for Direct Sharing / SEO Link Support
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash;
      let targetPage = 'home';

      const isAdminUser = Boolean(
        currentUser?.isAdmin || 
        currentUser?.email?.toLowerCase() === 'fotoalaa21@gmail.com'
      );

      if (hash === '#/admin' || hash.startsWith('#/admin')) {
        if (isAdminUser) {
          targetPage = 'admin';
        } else {
          targetPage = 'home';
          if (window.location.hash === '#/admin' || window.location.hash.startsWith('#/admin')) {
            window.location.hash = '#/';
          }
        }
      } else if (hash.startsWith('#/product/')) {
        const prodId = hash.replace('#/product/', '').trim();
        const found = PRODUCTS_DB.find(p => p.id === prodId);
        if (found) {
          setActiveProduct(found);
          targetPage = 'product-detail';
        } else {
          targetPage = 'shop';
        }
      } else if (hash.startsWith('#/rate/')) {
        const oId = hash.replace('#/rate/', '').trim();
        setRateOrderId(oId);
        targetPage = 'rate';
      } else if (hash.startsWith('#/invoice/')) {
        const oId = hash.replace('#/invoice/', '').trim();
        setInvoiceOrderId(oId);
        targetPage = 'invoice';
      } else if (hash.startsWith('#/driver/track/')) {
        const oId = hash.replace('#/driver/track/', '').trim();
        setDriverOrderId(oId);
        targetPage = 'driver-track';
      } else if (hash.startsWith('#/delivery/')) {
        const oId = hash.replace('#/delivery/', '').trim();
        setDriverOrderId(oId);
        targetPage = 'driver-track';
      } else if (hash === '#/cart' || hash === '#/cart-page') {
        targetPage = currentUser ? 'cart-page' : 'profile';
      } else if (hash === '#/favorites' || hash === '#/favorites-page') {
        targetPage = currentUser ? 'favorites-page' : 'profile';
      } else if (hash === '#/orders') {
        try { localStorage.setItem('alaa_active_dashboard_tab', 'orders'); } catch (_) {}
        window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'orders' }));
        targetPage = currentUser ? 'profile' : 'profile';
      } else if (hash === '#/reviews') {
        try { localStorage.setItem('alaa_active_dashboard_tab', 'reviews'); } catch (_) {}
        window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'reviews' }));
        targetPage = currentUser ? 'profile' : 'profile';
      } else if (hash === '#/buy-again') {
        try { localStorage.setItem('alaa_active_dashboard_tab', 'buy-again'); } catch (_) {}
        window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'buy-again' }));
        targetPage = currentUser ? 'profile' : 'profile';
      } else if (hash.startsWith('#/profile/')) {
        const tab = hash.replace('#/profile/', '').trim();
        if (tab) {
          try { localStorage.setItem('alaa_active_dashboard_tab', tab); } catch (_) {}
          window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: tab }));
        }
        targetPage = 'profile';
      } else if (hash === '#/profile') {
        let savedTab = 'menu';
        try {
          const stored = localStorage.getItem('alaa_active_dashboard_tab');
          if (stored && stored !== 'menu') savedTab = stored;
        } catch (_) {}
        window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: savedTab }));
        targetPage = 'profile';
      } else if (hash === '#/checkout') {
        targetPage = currentUser ? 'checkout' : 'profile';
      } else if (hash === '#/shop') {
        targetPage = 'shop';
      } else if (hash === '#/ai-chat') {
        targetPage = 'ai-chat';
      } else if (hash === '#/about') {
        targetPage = 'about';
      } else if (hash === '#/faq') {
        targetPage = 'faq';
      } else if (hash === '#/contact') {
        targetPage = 'contact';
      } else if (hash === '#/portfolio') {
        targetPage = 'portfolio';
      } else if (hash === '#/tracking') {
        targetPage = 'tracking';
      } else if (hash === '#/admin') {
        const isAdminUser = Boolean(
          currentUser?.isAdmin || 
          currentUser?.email?.toLowerCase() === 'fotoalaa21@gmail.com'
        );
        if (isAdminUser) {
          targetPage = 'admin';
        } else {
          targetPage = 'home';
          if (window.location.hash === '#/admin') {
            window.location.hash = '#/';
          }
        }
      } else if (hash.startsWith('#/legal')) {
        let sub = hash.replace('#/legal/', '').replace('#/legal-', '').replace('#/legal', '').replace('/', '').trim();
        if (['privacy', 'terms', 'sales', 'pre', 'return', 'kvkk', 'delivery'].includes(sub)) {
          setActiveLegalTab(sub as any);
        } else {
          setActiveLegalTab('privacy');
        }
        targetPage = 'legal-page';
      } else if (hash === '#/settings') {
        try { localStorage.setItem('alaa_active_dashboard_tab', 'profile'); } catch (_) {}
        window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'profile' }));
        targetPage = 'profile';
      } else if (hash.startsWith('#share/') || hash.startsWith('#/share/')) {
        const id = hash.replace('#/share/', '').replace('#share/', '').trim();
        setSharedCollectionId(id);
        targetPage = 'shared-cart';
      } else if (hash === '' || hash === '#/' || hash === '#/home') {
        targetPage = 'home';
      } else {
        targetPage = 'home';
      }

      setCurrentPage(targetPage);
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      setTimeout(() => window.scrollTo(0, 0), 30);
    };

    handleHashChange(); // Run on initial load
    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('popstate', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('popstate', handleHashChange);
    };
  }, [currentUser]);

  // Sync current active page & activeProduct back to browser address bar hash
  useEffect(() => {
    if (currentPage === 'product-detail' && activeProduct) {
      if (window.location.hash !== `#/product/${activeProduct.id}`) {
        window.location.hash = `#/product/${activeProduct.id}`;
      }
    } else if (currentPage === 'rate' && rateOrderId) {
      if (window.location.hash !== `#/rate/${rateOrderId}`) {
        window.location.hash = `#/rate/${rateOrderId}`;
      }
    } else if (currentPage === 'driver-track' && driverOrderId) {
      if (window.location.hash !== `#/delivery/${driverOrderId}` && window.location.hash !== `#/driver/track/${driverOrderId}`) {
        window.location.hash = `#/delivery/${driverOrderId}`;
      }
    } else if (currentPage === 'cart-page') {
      if (window.location.hash !== '#/cart') window.location.hash = '#/cart';
    } else if (currentPage === 'favorites-page') {
      if (window.location.hash !== '#/favorites') window.location.hash = '#/favorites';
    } else if (currentPage === 'profile') {
      if (
        window.location.hash !== '#/profile' &&
        !window.location.hash.startsWith('#/profile/') &&
        window.location.hash !== '#/orders' &&
        window.location.hash !== '#/settings' &&
        window.location.hash !== '#/reviews' &&
        window.location.hash !== '#/buy-again'
      ) {
        window.location.hash = '#/profile';
      }
    } else if (currentPage === 'checkout') {
      if (window.location.hash !== '#/checkout') window.location.hash = '#/checkout';
    } else if (currentPage === 'shop') {
      if (window.location.hash !== '#/shop') window.location.hash = '#/shop';
    } else if (currentPage === 'ai-chat') {
      if (window.location.hash !== '#/ai-chat') window.location.hash = '#/ai-chat';
    } else if (currentPage === 'about') {
      if (window.location.hash !== '#/about') window.location.hash = '#/about';
    } else if (currentPage === 'faq') {
      if (window.location.hash !== '#/faq') window.location.hash = '#/faq';
    } else if (currentPage === 'contact') {
      if (window.location.hash !== '#/contact') window.location.hash = '#/contact';
    } else if (currentPage === 'portfolio') {
      if (window.location.hash !== '#/portfolio') window.location.hash = '#/portfolio';
    } else if (currentPage === 'tracking') {
      if (window.location.hash !== '#/tracking') window.location.hash = '#/tracking';
    } else if (currentPage === 'admin') {
      if (window.location.hash !== '#/admin') window.location.hash = '#/admin';
    } else if (currentPage === 'legal-page') {
      const targetHash = `#/legal/${activeLegalTab || 'sales'}`;
      if (window.location.hash !== targetHash) {
        window.location.hash = targetHash;
      }
    } else if (currentPage === 'home') {
      if (window.location.hash && window.location.hash !== '#/' && window.location.hash !== '#/home' && !window.location.hash.startsWith('#/product/')) {
        window.location.hash = '';
      }
    }
  }, [currentPage, activeProduct, activeLegalTab]);

  // Guard effect for admin page access
  useEffect(() => {
    if (currentPage === 'admin') {
      const isAdminUser = Boolean(
        currentUser?.isAdmin || 
        currentUser?.email?.toLowerCase() === 'fotoalaa21@gmail.com'
      );
      if (!isAdminUser) {
        setCurrentPage('home');
        if (window.location.hash === '#/admin') {
          window.location.hash = '#/';
        }
      }
    }
  }, [currentPage, currentUser]);

  // Reset active product state when navigating away from the product detail page to prevent automatic popups
  useEffect(() => {
    if (currentPage !== 'product-detail') {
      setActiveProduct(null);
      setPrefilledWidth("");
      setPrefilledHeight("");
    }
  }, [currentPage]);

  // Toast Notification State
  const [toastShow, setToastShow] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [toastKey, setToastKey] = useState(0);

  useEffect(() => { 
    window.scrollTo(0, 0); 
  }, [currentPage]);

  useEffect(() => {
    if (toastShow) {
      const timer = setTimeout(() => {
        setToastShow(false);
      }, 3500);
      return () => clearTimeout(timer);
    }
  }, [toastShow, toastKey]);

  // Load products from Firestore on boot & listen for real-time updates and Google Sheets auto-sync
  useEffect(() => {
    // 1. Initial Firestore products load
    syncProductsFromFirestore()
      .then((prods) => {
        if (prods && prods.length > 0) {
          window.dispatchEvent(new CustomEvent('alaa-products-synced', { detail: { count: prods.length, timestamp: Date.now() } }));
        }
      })
      .catch((err) => {
        console.error("Failed to sync products on boot:", err);
      });

    // 2. Real-time Firestore products listener
    const unsubscribeProds = listenToProducts((liveProducts) => {
      window.dispatchEvent(new CustomEvent('alaa-products-synced', { detail: { count: liveProducts.length, timestamp: Date.now() } }));
    });

    // 3. Google Sheets Auto-Sync on Boot & Periodic Interval
    const runSheetAutoSync = async () => {
      const isAuto = localStorage.getItem('alaa_auto_sync_sheets') !== 'false';
      const sheetUrl = localStorage.getItem('alaa_last_google_sheet_url') || DEFAULT_GOOGLE_SHEET_URL;
      if (isAuto && sheetUrl && sheetUrl.trim()) {
        try {
          const res = await syncAndApplyGoogleSheet(sheetUrl.trim());
          if (res.success && res.count > 0) {
            console.log(`[Google Sheets Auto-Sync] Updated ${res.count} products from Master Sheet.`);
          }
        } catch (e) {
          console.warn("Background auto-sync note:", e);
        }
      }
    };

    runSheetAutoSync();
    const interval = setInterval(runSheetAutoSync, 3 * 60 * 1000); // Auto-sync check every 3 mins

    return () => {
      unsubscribeProds();
      clearInterval(interval);
    };
  }, [lang]);

  // Set up Firestore listener for the logged-in user's favorites
  useEffect(() => {
    if (!currentUser) {
      setFavorites([]);
      try {
        localStorage.removeItem('alaa_favorites');
      } catch (_) {}
      return;
    }

    const unsubscribe = listenToUserFavorites(currentUser.id, (productIds) => {
      setFavorites(productIds || []);
      try {
        localStorage.setItem('alaa_favorites', JSON.stringify(productIds || []));
      } catch (_) {}
    });

    return () => {
      unsubscribe();
    };
  }, [currentUser]);

  // Synchronize cart with Firestore in real-time when user is logged in
  useEffect(() => {
    if (!currentUser) {
      setCart([]);
      try {
        localStorage.removeItem('alaa_cart');
      } catch (_) {}
      return;
    }

    // Retrieve current local/guest items to merge with Firestore on login
    const localCartStr = localStorage.getItem('alaa_cart');
    let localCartItems: CartItem[] = [];
    if (localCartStr) {
      try {
        localCartItems = JSON.parse(localCartStr);
      } catch (e) {
        console.error("Error parsing local cart for merge", e);
      }
    }

    // Set up Firestore listener for the logged-in user's cart
    const unsubscribe = listenToUserCart(currentUser.id, async (firestoreItems) => {
      if (localCartItems.length > 0) {
        const mergedCart = [...firestoreItems];
        localCartItems.forEach(localItem => {
          const existingIdx = mergedCart.findIndex(item => 
            item &&
            item.productId === localItem.productId && 
            item.variantName === localItem.variantName &&
            item.width === localItem.width &&
            item.height === localItem.height
          );
          if (existingIdx > -1) {
            mergedCart[existingIdx].quantity = (mergedCart[existingIdx].quantity || 1) + (localItem.quantity || 1);
          } else {
            mergedCart.push(localItem);
          }
        });
        localCartItems = []; // only merge once
        try {
          await saveCartToFirestore(currentUser.id, mergedCart);
        } catch (err) {
          console.error("Error saving merged cart:", err);
        }
      } else {
        const cleanCart = sanitizeCartItems(firestoreItems);
        setCart(cleanCart);
        localStorage.setItem('alaa_cart', JSON.stringify(cleanCart));
      }
    });

    return () => {
      unsubscribe();
    };
  }, [currentUser]);

  const safeAddToCart = (item: Partial<CartItem> & { productId: string; productName: string; price: number; quantity: number }) => {
    try {
      if (!currentUser) {
        setToastMsg(lang === 'ar' ? 'يرجى تسجيل الدخول أولاً للتمكن من إضافة المنتجات والطلب! 🔒' : 'Sipariş vermek ve ürünleri eklemek için lütfen önce giriş yapın! 🔒');
        setToastShow(true);
        setToastKey(prev => prev + 1);
        setCurrentPage('profile');
        return;
      }

      if (!item || !item.productId) {
        console.error("safeAddToCart: Missing item or product id", item);
        setToastMsg(lang === 'ar' ? `⚠️ عذراً، حدث خطأ أثناء إضافة المنتج` : `⚠️ Ürün eklenirken bir hata oluştu`);
        setToastShow(true);
        setToastKey(prev => prev + 1);
        return;
      }

      // Ensure cart is a valid array
      const currentCart = Array.isArray(cart) ? cart : [];

      // Generate an ID if not provided, or ensure it is uniquely suffix-appended with a timestamp to prevent collisions
      const itemId = item.id || `${item.productId}_${Date.now()}`;
      
      // Format full item with reliable fallbacks
      const formattedItem: CartItem = {
        id: itemId,
        productId: item.productId,
        productName: item.productName || (lang === 'ar' ? 'منتج غير معروف' : 'Bilinmeyen Ürün'),
        price: typeof item.price === 'number' && !isNaN(item.price) ? item.price : 0,
        quantity: typeof item.quantity === 'number' && item.quantity > 0 && !isNaN(item.quantity) ? item.quantity : 1,
        image: item.image || "https://placehold.co/600x400/f1f5f9/1e3a8a?text=Foto+Alaa",
        variantName: item.variantName || undefined,
        width: item.width || undefined,
        height: item.height || undefined,
        fileUrl: item.fileUrl || undefined,
        fileName: item.fileName || undefined,
        note: item.note || undefined,
      };

      // Check if the exact item with same configuration already exists in the cart to merge quantities
      const existingIndex = currentCart.findIndex(cartItem => 
        cartItem &&
        cartItem.productId === formattedItem.productId && 
        cartItem.variantName === formattedItem.variantName &&
        cartItem.width === formattedItem.width &&
        cartItem.height === formattedItem.height &&
        cartItem.fileUrl === formattedItem.fileUrl
      );

      let updatedCart: CartItem[] = [];
      if (existingIndex > -1) {
        updatedCart = currentCart.map((cartItem, idx) => {
          if (idx === existingIndex) {
            return {
              ...cartItem,
              quantity: (cartItem.quantity || 0) + (formattedItem.quantity || 1),
              price: formattedItem.price || cartItem.price // keep unit price, do not add prices together
            };
          }
          return cartItem;
        });
      } else {
        updatedCart = [...currentCart, formattedItem];
      }

      // Instantaneous UI Update and Local Persistence (Fast Path)
      setCart(updatedCart);
      localStorage.setItem('alaa_cart', JSON.stringify(updatedCart));

      if (currentUser && currentUser.id) {
        saveCartToFirestore(currentUser.id, updatedCart).catch(err => console.error("Firestore safeAddToCart Error:", err));
      }

      // Track add_to_cart event for Google Analytics 4 and Facebook Pixel
      try {
        if (typeof window !== 'undefined') {
          // Google Analytics 4
          if ((window as any).gtag) {
            (window as any).gtag('event', 'add_to_cart', {
              currency: 'TRY',
              value: formattedItem.price * formattedItem.quantity,
              items: [{
                item_id: formattedItem.productId,
                item_name: formattedItem.productName,
                price: formattedItem.price,
                quantity: formattedItem.quantity,
                item_variant: formattedItem.variantName || ''
              }]
            });
          }
          // Facebook Pixel
          if ((window as any).fbq) {
            (window as any).fbq('track', 'AddToCart', {
              content_ids: [formattedItem.productId],
              content_type: 'product',
              content_name: formattedItem.productName,
              value: formattedItem.price * formattedItem.quantity,
              currency: 'TRY'
            });
          }
        }

        // Track behavior in AI Recommendation Engine
        if (formattedItem.productId) {
          const matchedProd = PRODUCTS_DB.find(p => p.id === formattedItem.productId);
          trackUserBehavior({
            action: 'add_to_cart',
            productId: formattedItem.productId,
            catId: matchedProd?.catId
          });
        }
      } catch (trackErr) {
        console.error("Error sending add_to_cart event:", trackErr);
      }

      setToastMsg(lang === 'ar' ? `✅ تم إضافة ${formattedItem.productName} إلى السلة` : `✅ ${formattedItem.productName} sepete eklendi`);
      setToastShow(true);
      setToastKey(prev => prev + 1);
      
      // Ensure we do NOT open any drawers automatically or redirect, keeping user on the page exactly as requested:
      // "الإضافة السريعة الفورية للسلة (بدون مغادرة الصفحة): يجب ان تعمل في السله بل خارج فقط"
      setIsCartOpen(false);
    } catch (error) {
      console.error("Bulletproof safeAddToCart caught error:", error);
      setToastMsg(lang === 'ar' ? `⚠️ حدث خطأ غير متوقع أثناء إضافة المنتج` : `⚠️ Beklenmedik bir hata oluştu`);
      setToastShow(true);
      setToastKey(prev => prev + 1);
    }
  };

  const addToCart = safeAddToCart;

  const removeFromCart = (itemId: string) => {
    const removedItem = cart.find(item => item.id === itemId);
    const updatedCart = cart.filter(item => item.id !== itemId);
    
    if (currentUser) {
      saveCartToFirestore(currentUser.id, updatedCart).catch(err => console.error(err));
    } else {
      setCart(updatedCart);
      localStorage.setItem('alaa_cart', JSON.stringify(updatedCart));
    }

    if (removedItem) {
      setLastRemovedItem(removedItem);
      setShowUndoToast(true);
    }

    // Track remove_from_cart in Google Analytics 4
    if (removedItem && typeof window !== 'undefined' && (window as any).gtag) {
      try {
        (window as any).gtag('event', 'remove_from_cart', {
          currency: 'TRY',
          value: removedItem.price,
          items: [{
            item_id: removedItem.productId,
            item_name: removedItem.productName,
            price: removedItem.price,
            quantity: removedItem.quantity,
            item_variant: removedItem.variantName || ''
          }]
        });
      } catch (trackErr) {
        console.error("Error sending remove_from_cart event:", trackErr);
      }
    }
  };

  const updateCartQuantity = (itemId: string, newQty: number) => {
    if (newQty <= 0) {
      removeFromCart(itemId);
      return;
    }
    const updatedCart = cart.map(item => {
      if (item.id === itemId) {
        const singleUnitPrice = (item.quantity && item.quantity > 0) ? (item.price / item.quantity) : item.price;
        return { ...item, quantity: newQty, price: singleUnitPrice * newQty };
      }
      return item;
    });
    setCart(updatedCart);
    localStorage.setItem('alaa_cart', JSON.stringify(updatedCart));
    if (currentUser) {
      saveCartToFirestore(currentUser.id, updatedCart).catch(err => console.error(err));
    }
  };

  const handleUndoDelete = () => {
    if (!lastRemovedItem) return;
    const currentCart = Array.isArray(cart) ? cart : [];
    // Ensure we do not add duplicates with the exact same ID
    const alreadyExists = currentCart.some(item => item.id === lastRemovedItem.id);
    const restoredCart = alreadyExists ? currentCart : [...currentCart, lastRemovedItem];
    
    if (currentUser) {
      saveCartToFirestore(currentUser.id, restoredCart).catch(err => console.error(err));
    } else {
      setCart(restoredCart);
      localStorage.setItem('alaa_cart', JSON.stringify(restoredCart));
    }
    
    setLastRemovedItem(null);
    setShowUndoToast(false);
    
    setToastMsg(lang === 'ar' ? 'تم استعادة المنتج المحذوف بنجاح ↩️' : 'Silinen ürün başarıyla geri yüklendi ↩️');
    setToastShow(true);
    setToastKey(prev => prev + 1);
  };

  const clearCart = () => {
    setCart([]);
    localStorage.removeItem('alaa_cart');
    if (currentUser) {
      saveCartToFirestore(currentUser.id, []).catch(err => console.error("Error clearing user cart in Firestore:", err));
    }
  };

  const handleSetCart = (newCart: CartItem[] | ((prev: CartItem[]) => CartItem[])) => {
    const resolvedCart = typeof newCart === 'function' ? newCart(cart) : newCart;
    setCart(resolvedCart);
    localStorage.setItem('alaa_cart', JSON.stringify(resolvedCart));
    if (currentUser) {
      saveCartToFirestore(currentUser.id, resolvedCart).catch(err => console.error("Error saving cart to Firestore:", err));
    }
  };

  const toggleFavorite = async (productId: string) => {
    if (!productId) return;
    if (!currentUser) {
      setToastMsg(lang === 'ar' ? '🔒 يرجى تسجيل الدخول لإضافة المنتجات إلى المفضلة' : '🔒 Favorilere eklemek için lütfen giriş yapın');
      setToastShow(true);
      setToastKey(prev => prev + 1);
      handlePageChange('profile');
      return;
    }

    const strId = String(productId);
    const exists = favorites.some(id => String(id) === strId);
    const updatedFavorites = exists
      ? favorites.filter(id => String(id) !== strId)
      : [...favorites, strId];
    
    setFavorites(updatedFavorites);
    try {
      localStorage.setItem('alaa_favorites', JSON.stringify(updatedFavorites));
    } catch (_) {}
    
    try {
      await saveFavoritesToFirestore(currentUser.id, updatedFavorites);
    } catch (err) {
      console.error("Error saving favorites to Firestore:", err);
    }

    const isAdded = !exists;
    setToastMsg(
      isAdded
        ? (lang === 'ar' ? '❤️ تم إضافة المنتج إلى المفضلة' : '❤️ Ürün favorilere eklendi')
        : (lang === 'ar' ? '💔 تم إزالة المنتج من المفضلة' : '💔 Ürün favorilerden çıkarıldı')
    );
    setToastShow(true);
    setToastKey(prev => prev + 1);
  };

  // Event Listeners for Sales Consultant AI (Floating / Page) to add items to cart/favorites
  useEffect(() => {
    const handleAddCartEvent = (e: any) => {
      const prod = e.detail?.product;
      if (!prod) return;
      safeAddToCart({
        id: `${prod.id}_${Date.now()}`,
        productId: prod.id,
        productName: lang === 'ar' ? prod.nameAr : prod.nameTr,
        price: typeof prod.price === 'number' ? prod.price : 150,
        quantity: e.detail?.quantity || 1,
        image: prod.image,
        variantName: e.detail?.variantName || undefined
      });
      setIsCartOpen(true);
    };

    const handleAddFavEvent = (e: any) => {
      const productId = e.detail?.productId;
      if (productId) toggleFavorite(productId);
    };

    window.addEventListener('alaa-add-to-cart', handleAddCartEvent as any);
    window.addEventListener('alaa-add-to-favorite', handleAddFavEvent as any);

    return () => {
      window.removeEventListener('alaa-add-to-cart', handleAddCartEvent as any);
      window.removeEventListener('alaa-add-to-favorite', handleAddFavEvent as any);
    };
  }, [lang, safeAddToCart, toggleFavorite]);

  // Handler for clicking a category on the homepage
  const handleFeaturedCategoryClick = (id: number) => {
    setTargetCategory(id);
    setCurrentPage('shop');
  };

  const pageToHash: Record<string, string> = {
    'home': '#/',
    'shop': '#/shop',
    'ai-chat': '#/ai-chat',
    'about': '#/about',
    'faq': '#/faq',
    'contact': '#/contact',
    'orders': '#/orders',
    'checkout': '#/checkout',
    'cart-page': '#/cart',
    'favorites-page': '#/favorites',
    'settings': '#/settings',
    'profile': '#/profile',
    'tracking': '#/tracking',
    'admin': '#/admin',
    'legal-page': '#/legal/privacy',
    'legal-privacy': '#/legal/privacy',
    'legal-terms': '#/legal/terms',
    'legal-sales': '#/legal/sales',
    'legal-pre': '#/legal/pre',
    'legal-return': '#/legal/return',
    'legal-kvkk': '#/legal/kvkk',
    'legal-delivery': '#/legal/delivery',
  };

  // When opening shop directly, reset target category unless specific intent
  const handlePageChange = (page: string) => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    setTimeout(() => window.scrollTo(0, 0), 30);
    if (page === 'back' || page === 'previous') {
      if (window.history.length > 1) {
        window.history.back();
      } else {
        setCurrentPage('home');
        window.location.hash = '#/';
      }
      return;
    }
    if (page !== currentPage) {
      setPreviousPage(currentPage);
    }
    if (page !== 'shop') setTargetCategory(null);
    setIsCartOpen(false);
    setIsFavOpen(false);

    // Guest Restriction: redirect interactive views to profile login
    if (!currentUser && ['cart-page', 'favorites-page', 'checkout', 'orders', 'tracking', 'rate'].includes(page)) {
      setToastMsg(lang === 'ar' ? 'يرجى تسجيل الدخول أولاً للوصول إلى هذا القسم! 🔒' : 'Lütfen bu bölüme erişmek için önce giriş yapın! 🔒');
      setToastShow(true);
      setToastKey(prev => prev + 1);
      setCurrentPage('profile');
      if (window.location.hash !== '#/profile') {
        window.location.hash = '#/profile';
      }
      return;
    }

    if (page === 'admin') {
      const isAdminUser = Boolean(
        currentUser?.isAdmin || 
        currentUser?.email?.toLowerCase() === 'fotoalaa21@gmail.com'
      );
      if (!isAdminUser) {
        setCurrentPage('home');
        if (window.location.hash === '#/admin' || window.location.hash.startsWith('#/admin')) {
          window.location.hash = '#/';
        }
        return;
      }
    }

    if (page.startsWith('legal-')) {
      const sub = page.replace('legal-', '');
      if (['privacy', 'terms', 'sales', 'pre', 'return', 'kvkk', 'delivery'].includes(sub)) {
        setActiveLegalTab(sub as any);
      } else {
        setActiveLegalTab('privacy');
      }
      setCurrentPage('legal-page');
      const targetHash = pageToHash[page] || `#/legal/${sub}`;
      if (window.location.hash !== targetHash) {
        window.location.hash = targetHash;
      }
      return;
    }

    setCurrentPage(page);
    const targetHash = pageToHash[page] || '#/';
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  };

  if (!currentPage) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex items-center justify-center font-sans">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
          <span className="text-sm font-semibold">Loading...</span>
        </div>
      </div>
    );
  }

  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className={`min-h-screen flex flex-col ${lang === 'tr' ? 'font-sans' : 'font-cairo'} text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-950 transition-colors duration-300`}>
      
      {/* Smooth Animated Startup Splash Overlay with Fade-out */}
      <StartupSplashOverlay />

      {/* Offline Status Full-Screen Overlay Modal */}
      {!isOnline && (
        <div className="fixed inset-0 z-[999999] bg-slate-900/95 backdrop-blur-md flex items-center justify-center p-6 text-center animate-fade-in font-sans">
          <div className="bg-white rounded-3xl p-8 max-w-sm w-full shadow-2xl border border-slate-100 space-y-5 transform transition-all scale-100">
            <div className="w-20 h-20 bg-rose-50 text-rose-500 border border-rose-100 rounded-full flex items-center justify-center text-3xl mx-auto shadow-inner animate-pulse">
              <i className="fas fa-wifi-slash"></i>
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-black text-slate-800 tracking-tight">
                {lang === 'ar' ? 'عذراً، لا يوجد اتصال بالإنترنت' : 'Üzgünüz, İnternet Bağlantısı Yok'}
              </h3>
              <p className="text-xs text-slate-500 font-medium leading-relaxed">
                {lang === 'ar' 
                  ? 'عذراً، لا يوجد اتصال بالإنترنت. يرجى المحاولة لاحقاً.' 
                  : 'Üzgünüz, İnternet Bağlantısı Yok. Lütfen daha sonra tekrar deneyin.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (typeof navigator !== 'undefined' && navigator.onLine) {
                  setIsOnline(true);
                } else {
                  window.location.reload();
                }
              }}
              className="w-full bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-black text-xs py-3.5 px-6 rounded-2xl shadow-lg shadow-orange-500/25 transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <i className="fas fa-redo text-xs"></i>
              <span>{lang === 'ar' ? 'إعادة المحاولة' : 'Tekrar Deneyin'}</span>
            </button>
          </div>
        </div>
      )}

      {!['invoice', 'admin'].includes(currentPage) && (
        <Navbar 
          lang={lang} 
          setLang={setLang} 
          setPage={handlePageChange} 
          currentPage={currentPage}
          previousPage={previousPage}
          cartCount={cart?.length || 0}
          favCount={currentUser ? (favorites?.length || 0) : 0}
          openCart={() => handlePageChange('cart-page')}
          openFav={() => handlePageChange('favorites-page')}
          openCameraMeasurer={() => setIsCameraMeasurerOpen(true)}
          onOpenAISearch={(q?: string) => {
            setAiSearchInitialQuery(q || searchQuery || '');
            setIsAISearchOpen(true);
          }}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          selectedCategory={targetCategory}
          setSelectedCategory={setTargetCategory}
          currentUser={currentUser}
          setCurrentUser={setCurrentUser}
          addToCart={addToCart}
          onOpenProductModal={handleOpenProductDetail}
          onPrefetchPage={prefetchPageData}
        />
      )}
      
      <div 
        className={`flex-grow ${['invoice', 'admin'].includes(currentPage) ? 'pb-0' : 'pb-24 md:pb-0'} bg-slate-100 flex flex-col transition-colors duration-300`}
        style={{ paddingTop: ['invoice', 'admin'].includes(currentPage) ? '0px' : 'var(--header-height, 56px)' }}
      >
        <GlobalErrorBoundary key={currentPage}>
          <motion.div
            key={currentPage}
            initial={{ opacity: 0, y: 12, scale: 0.995 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.28, ease: "easeOut" }}
            className="flex-grow flex flex-col w-full"
          >
          {currentPage === 'home' && (
          <>
            <Hero 
              lang={lang} 
              setPage={handlePageChange} 
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              onOpenQuoteModal={() => setIsQuoteModalOpen(true)}
            />

            {/* AI Mind Reader & Smart Personalized Feed */}
            <PersonalizedFeed 
              lang={lang}
              onOpenProductModal={handleOpenProductDetail}
              addToCart={addToCart}
              favorites={favorites}
              toggleFavorite={toggleFavorite}
              cart={cart}
              setPage={handlePageChange}
            />

            {/* Client Logos Carousel */}
            <ClientLogos lang={lang} />
            
            {/* Promo Banner */}
            <PromoBanner lang={lang} />

            {/* New Curated Products Section for Homepage */}
            <LatestProducts 
              lang={lang} 
              onOpenModal={handleOpenProductDetail} 
              onOpenOptionModal={setQuickAddProduct}
              onViewAll={() => setCurrentPage('shop')}
              favorites={favorites}
              toggleFavorite={toggleFavorite}
              addToCart={addToCart}
            />

            {/* Real Projects & Portfolio Showcase */}
            <HomePortfolioShowcase lang={lang} setPage={handlePageChange} />

            {/* New Interactive Design, Execution, & Shipping Workflow Section */}
            <ProcessWorkflow lang={lang} />

            {/* Customer Testimonials Section */}
            <Testimonials lang={lang} />
          </>
        )}

        {currentPage === 'shop' && (
          <ShopSection 
            lang={lang} 
            addToCart={addToCart} 
            selectedCategory={targetCategory} 
            onOpenModal={handleOpenProductDetail}
            onOpenOptionModal={setQuickAddProduct}
            favorites={favorites}
            toggleFavorite={toggleFavorite}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            onOpenAISearch={(q?: string) => {
              setAiSearchInitialQuery(q || searchQuery || '');
              setIsAISearchOpen(true);
            }}
          />
        )}
        
        {currentPage === 'ai-chat' && (
          <AIChat 
            lang={lang} 
            onAddToCart={(prod) => {
              safeAddToCart({
                id: `${prod.id}_${Date.now()}`,
                productId: prod.id,
                productName: lang === 'ar' ? prod.nameAr : prod.nameTr,
                price: typeof prod.price === 'number' ? prod.price : 150,
                quantity: 1,
                image: prod.image
              });
              setIsCartOpen(true);
            }}
            onAddToFavorites={(prodId) => toggleFavorite(prodId)}
            onSelectProduct={(prodId) => {
              const prod = PRODUCTS_DB.find(p => p.id === prodId);
              if (prod) handleOpenProductDetail(prod);
            }}
          />
        )}
        {currentPage === 'portfolio' && (
          <React.Suspense fallback={<PageLoader />}>
            <PortfolioGallery 
              lang={lang} 
              setPage={handlePageChange} 
              onSelectProduct={(productId) => {
                const prod = PRODUCTS_DB.find(p => p.id === productId);
                if (prod) handleOpenProductDetail(prod);
              }}
            />
          </React.Suspense>
        )}
        {currentPage === 'about' && <About lang={lang} setPage={handlePageChange} />}
        {currentPage === 'faq' && <FAQSection lang={lang} onContactClick={() => handlePageChange('contact')} />}
        {currentPage === 'contact' && <Contact lang={lang} />}
        {currentPage === 'tracking' && (
          <div className="py-8 bg-slate-50 flex-grow">
            <React.Suspense fallback={<PageLoader />}>
              <TrackingHub lang={lang} setPage={handlePageChange} />
            </React.Suspense>
          </div>
        )}
        {currentPage === 'driver-track' && driverOrderId && (
          <React.Suspense fallback={<PageLoader />}>
            <DriverTrackPage lang={lang} orderId={driverOrderId} />
          </React.Suspense>
        )}
        {currentPage === 'rate' && rateOrderId && (
          <React.Suspense fallback={<PageLoader />}>
            <FeedbackPage lang={lang} orderId={rateOrderId} setPage={handlePageChange} />
          </React.Suspense>
        )}
        {currentPage === 'invoice' && (
          <InvoicePage
            orderId={invoiceOrderId}
            lang={lang}
            currentUser={currentUser}
            onBack={() => {
              if (window.history.length > 1) {
                window.history.back();
              } else {
                handlePageChange('profile');
              }
            }}
          />
        )}
        {currentPage === 'profile' && (
          <React.Suspense fallback={<PageLoader />}>
            <ProfilePage 
              lang={lang} 
              setLang={setLang}
              setPage={handlePageChange} 
              currentUser={currentUser}
              setCurrentUser={setCurrentUser}
              favorites={favorites}
              toggleFavorite={toggleFavorite}
              addToCart={addToCart}
            />
          </React.Suspense>
        )}
        {currentPage === 'checkout' && (
          <React.Suspense fallback={<PageLoader />}>
            <Checkout 
              lang={lang}
              cart={cart.filter(item => item.selected !== false)}
              clearCart={clearCart}
              setPage={handlePageChange}
              currentUser={currentUser}
              setCurrentUser={setCurrentUser}
              setCart={handleSetCart}
            />
          </React.Suspense>
        )}
        {currentPage === 'cart-page' && (
          <React.Suspense fallback={<PageLoader />}>
            <CartPage 
              lang={lang}
              cart={cart}
              setCart={handleSetCart}
              removeFromCart={removeFromCart}
              clearCart={clearCart}
              setPage={handlePageChange}
              addToCart={addToCart}
              onOpenProductModal={handleOpenProductDetail}
              onOpenOptionModal={setQuickAddProduct}
              simulateAbandonedHours={simulateAbandonedHours}
              setSimulateAbandonedHours={setSimulateAbandonedHours}
              currentUser={currentUser}
            />
          </React.Suspense>
        )}
        {currentPage === 'shared-cart' && sharedCollectionId && (
          <React.Suspense fallback={<PageLoader />}>
            <SharedCartPage 
              lang={lang}
              collectionId={sharedCollectionId}
              setPage={handlePageChange}
              addToCart={addToCart}
              setCart={handleSetCart}
            />
          </React.Suspense>
        )}
        {currentPage === 'admin' && (
          (currentUser?.isAdmin || currentUser?.email?.toLowerCase() === 'fotoalaa21@gmail.com' || currentUser?.email?.toLowerCase() === 'alaa.company@gmail.com') ? (
            <React.Suspense fallback={<PageLoader />}>
              <AdminDashboard 
                lang={lang} 
                setPage={handlePageChange} 
                currentUser={currentUser} 
              />
            </React.Suspense>
          ) : (
            <div className="min-h-[70vh] flex flex-col items-center justify-center p-8 text-center space-y-5">
              <div className="w-16 h-16 bg-amber-100 border border-amber-200 text-amber-700 rounded-3xl flex items-center justify-center text-3xl font-black shadow-sm">
                🛡️
              </div>
              <div className="space-y-1 max-w-md">
                <h2 className="text-xl font-black text-slate-800">
                  {lang === 'ar' ? 'منطقة الإدارة والتحكم' : 'Yönetim Paneli'}
                </h2>
                <p className="text-xs text-slate-500 font-bold">
                  {lang === 'ar'
                    ? 'يرجى تسجيل الدخول بحساب المدير (fotoalaa21@gmail.com) للوصول إلى لوحة التحكم الإدارية.'
                    : 'Yönetim paneline erişmek için lütfen yönetici hesabınızla giriş yapın.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setIsGoogleAuthModalOpen(true)}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-black text-xs py-3 px-6 rounded-xl transition shadow-md cursor-pointer flex items-center gap-2"
                >
                  <i className="fab fa-google"></i>
                  <span>{lang === 'ar' ? 'تسجيل الدخول كمدير' : 'Yönetici Girişi'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePageChange('home')}
                  className="bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs py-3 px-5 rounded-xl transition cursor-pointer"
                >
                  {lang === 'ar' ? 'العودة للرئيسية' : 'Ana Sayfaya Dön'}
                </button>
              </div>
            </div>
          )
        )}
        {currentPage === 'legal-page' && (
          <React.Suspense fallback={<PageLoader />}>
            <LegalPages lang={lang} setPage={handlePageChange} initialTab={activeLegalTab} />
          </React.Suspense>
        )}
        {currentPage === 'favorites-page' && (
          <React.Suspense fallback={<PageLoader />}>
            <FavoritesPage 
              lang={lang}
              favorites={favorites}
              toggleFavorite={toggleFavorite}
              addToCart={addToCart}
              setPage={handlePageChange}
              onOpenProductModal={handleOpenProductDetail}
              currentUser={currentUser}
            />
          </React.Suspense>
        )}
        {currentPage === 'product-detail' && activeProduct && (
          <ProductPage 
            product={activeProduct}
            lang={lang}
            addToCart={addToCart}
            setPage={handlePageChange}
            onOpenProductModal={handleOpenProductDetail}
            prefilledWidth={prefilledWidth}
            prefilledHeight={prefilledHeight}
            currentUser={currentUser}
            setCurrentUser={setCurrentUser}
            favorites={favorites}
            toggleFavorite={toggleFavorite}
            previousPage={previousPage}
            cartCount={cart.length}
            cart={cart}
            removeFromCart={removeFromCart}
            updateCartQuantity={updateCartQuantity}
          />
        )}
          </motion.div>
        </GlobalErrorBoundary>
      </div>

      {/* Footer: Visible ONLY on Home page */}
      {currentPage === 'home' && (
        <Footer 
          lang={lang} 
          setPage={handlePageChange} 
          currentPage={currentPage}
        />
      )}

      {/* Global AI Smart Search Engine Modal */}
      <React.Suspense fallback={null}>
        <SmartAISearchModal
          isOpen={isAISearchOpen}
          onClose={() => setIsAISearchOpen(false)}
          lang={lang}
          setPage={handlePageChange}
          setSelectedCategory={setTargetCategory}
          setSearchQuery={setSearchQuery}
          addToCart={addToCart}
          initialQuery={aiSearchInitialQuery}
        />
      </React.Suspense>

      {/* Global AI Image Studio Modal */}
      <AIImageStudioModal
        isOpen={isAIImageStudioOpen}
        onClose={() => setIsAIImageStudioOpen(false)}
        lang={lang}
        onSelectImageForVisualizer={(imgUrl) => {
          setIsAIImageStudioOpen(false);
          // Set active visualizer preview if needed
        }}
      />

      {/* Global Smart Camera Measuring Tool Overlay */}
      {isCameraMeasurerOpen && (
        <div className="fixed inset-0 bg-slate-900/85 backdrop-blur-md z-[100] flex items-center justify-center p-3 animate-fade-in">
          <React.Suspense fallback={<PageLoader />}>
            <CameraMeasurer 
              lang={lang} 
              onClose={() => setIsCameraMeasurerOpen(false)} 
              onSelectProduct={(product, w, h) => {
                setPrefilledWidth(w);
                setPrefilledHeight(h);
                setActiveProduct(product);
                setCurrentPage('product-detail');
                setIsCameraMeasurerOpen(false);
              }} 
            />
          </React.Suspense>
        </div>
      )}

      {/* ⚙️ OptionSelectorModal Overlay Popup for Custom Products */}
      {quickAddProduct && (
        <ProductDetailModal 
          product={quickAddProduct}
          lang={lang}
          onClose={() => setQuickAddProduct(null)}
          addToCart={(item) => {
            addToCart(item);
            setQuickAddProduct(null); // Dismiss instantly on success!
          }}
          currentUser={currentUser}
          setCurrentUser={setCurrentUser}
          favorites={favorites}
          toggleFavorite={toggleFavorite}
          setPage={handlePageChange}
          quickOnly={true}
        />
      )}

      {/* Cart Drawer */}
      <CartDrawer 
        isOpen={isCartOpen} 
        onClose={() => setIsCartOpen(false)} 
        cart={cart} 
        lang={lang}
        removeFromCart={removeFromCart}
        clearCart={clearCart}
        addToCart={addToCart}
        setPage={handlePageChange}
      />

      {/* Favorites Drawer */}
      <FavoritesDrawer 
        isOpen={isFavOpen}
        onClose={() => setIsFavOpen(false)}
        favorites={favorites}
        lang={lang}
        toggleFavorite={toggleFavorite}
        onOpenModal={handleOpenProductDetail}
      />

      {/* 📝 First-Time Supplementary Profile Details Modal (Disabled in favor of CompleteProfileModal) */}
      {false && currentUser && currentUser.isNewUser && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[9999] flex items-center justify-center p-4 animate-fade-in font-sans">
          <div className="bg-white rounded-3xl border border-slate-200/95 shadow-2xl p-5 md:p-8 max-w-xl w-full my-4 space-y-5 animate-scale-up max-h-[90vh] overflow-y-auto custom-scrollbar text-start">
            
            {/* Header */}
            <div className="text-center space-y-2 border-b border-slate-100 pb-4">
              <div className="w-14 h-14 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center text-2xl mx-auto border border-blue-100 shadow-xs">
                👤
              </div>
              <h2 className="text-xl md:text-2xl font-black text-[#203a54] tracking-tight">
                {lang === 'ar' ? 'استكمال بيانات الحساب' : 'Profil Bilgilerini Tamamla'}
              </h2>
              <p className="text-slate-500 text-xs leading-relaxed max-w-md mx-auto">
                {lang === 'ar' 
                  ? 'مرحباً بك! يرجى إدخال بياناتك الأساسية لنتمكن من شحن طلباتك وتسهيل التواصل معك وتفعيل الميزات الفاخرة.' 
                  : 'Hoş geldiniz! Siparişlerinizin sorunsuz teslim edilmesi ve hizmetlerimizden yararlanabilmeniz için lütfen bilgilerinizi doldurun.'}
              </p>
            </div>

            {/* Error & Success Messages */}
            {subSuccessMsg && (
              <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-xl text-emerald-800 text-[11px] font-bold leading-relaxed flex items-start gap-2 animate-fade-in">
                <i className="fas fa-check-circle text-emerald-500 text-xs mt-0.5 shrink-0"></i>
                <span>{subSuccessMsg}</span>
              </div>
            )}

            {subErrorMsg && (
              <div className="p-3 bg-rose-50 border border-rose-100 rounded-xl text-rose-800 text-[11px] font-bold leading-relaxed flex items-start gap-2 animate-fade-in">
                <i className="fas fa-exclamation-circle text-rose-500 text-xs mt-0.5 shrink-0"></i>
                <span>{subErrorMsg}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSaveSupplementaryData} className="space-y-4">
              
              {/* Name & LastName */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-xs">
                    {lang === 'ar' ? 'الاسم الأول:' : 'Adı:'}
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400">
                      <i className="fas fa-user text-[11px]"></i>
                    </span>
                    <input
                      type="text"
                      required
                      placeholder={lang === 'ar' ? 'أحمد' : 'Ahmet'}
                      value={subName}
                      onChange={(e) => setSubName(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 pl-9 pr-3 outline-none focus:border-blue-600 focus:bg-white focus:ring-1 focus:ring-blue-600 transition text-xs text-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-xs">
                    {lang === 'ar' ? 'الكنية / اسم العائلة:' : 'Soyadı:'}
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400">
                      <i className="fas fa-user text-[11px]"></i>
                    </span>
                    <input
                      type="text"
                      required
                      placeholder={lang === 'ar' ? 'الجاسم' : 'Yılmaz'}
                      value={subLastName}
                      onChange={(e) => setSubLastName(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 pl-9 pr-3 outline-none focus:border-blue-600 focus:bg-white focus:ring-1 focus:ring-blue-600 transition text-xs text-slate-800"
                    />
                  </div>
                </div>
              </div>

              {/* Email Address */}
              <div>
                <label className="block text-slate-700 font-bold mb-1 text-xs">
                  {lang === 'ar' ? 'البريد الإلكتروني:' : 'E-posta Adresi:'}
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400">
                    <i className="fas fa-envelope text-[11px]"></i>
                  </span>
                  <input
                    type="email"
                    required
                    placeholder="your.email@example.com"
                    value={subEmail}
                    onChange={(e) => setSubEmail(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 pl-9 pr-3 outline-none focus:border-blue-600 focus:bg-white focus:ring-1 focus:ring-blue-600 transition text-xs text-slate-800"
                  />
                </div>
              </div>

              {/* Phone & Invoice Type */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-xs">
                    {lang === 'ar' ? 'رقم الهاتف (واتساب للتنبيهات):' : 'Telefon Numarası (WhatsApp):'}
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400">
                      <i className="fas fa-phone text-[11px]"></i>
                    </span>
                    <input
                      type="tel"
                      required
                      placeholder="05xxxxxxxxx"
                      value={subPhone}
                      onChange={(e) => setSubPhone(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 pl-9 pr-3 outline-none focus:border-blue-600 focus:bg-white focus:ring-1 focus:ring-blue-600 transition text-xs font-mono text-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-xs">
                    {lang === 'ar' ? 'نوع الفاتورة:' : 'Fatura Türü:'}
                  </label>
                  <select
                    value={subInvoiceType}
                    onChange={(e) => setSubInvoiceType(e.target.value as any)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 outline-none focus:border-blue-600 focus:bg-white transition text-xs text-slate-800"
                  >
                    <option value="individual">{lang === 'ar' ? 'فردي' : 'Bireysel'}</option>
                    <option value="commercial">{lang === 'ar' ? 'شركة / تجاري' : 'Kurumsal / Şirket'}</option>
                  </select>
                </div>
              </div>

              {/* City, Region, District & Neighborhood */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-xs">
                    {lang === 'ar' ? 'المدينة:' : 'Şehir:'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={lang === 'ar' ? 'مثال: إسطنبول' : 'Örn: İstanbul'}
                    value={subCity}
                    onChange={(e) => setSubCity(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 outline-none focus:border-blue-600 focus:bg-white transition text-xs text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-xs">
                    {lang === 'ar' ? 'المنطقة:' : 'Bölge:'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={lang === 'ar' ? 'مثال: مرمرة' : 'Örn: Marmara'}
                    value={subRegion}
                    onChange={(e) => setSubRegion(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 outline-none focus:border-blue-600 focus:bg-white transition text-xs text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-xs">
                    {lang === 'ar' ? 'المقاطعة:' : 'İlçe:'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={lang === 'ar' ? 'مثال: شيشلي' : 'Örn: Şişli'}
                    value={subDistrict}
                    onChange={(e) => setSubDistrict(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 outline-none focus:border-blue-600 focus:bg-white transition text-xs text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-xs">
                    {lang === 'ar' ? 'الحي:' : 'Mahalle:'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={lang === 'ar' ? 'مثال: حي الفاتح' : 'Örn: Fatih Mah.'}
                    value={subNeighborhood}
                    onChange={(e) => setSubNeighborhood(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 outline-none focus:border-blue-600 focus:bg-white transition text-xs text-slate-800"
                  />
                </div>
              </div>

              {/* Geolocation Button and Address Textarea */}
              <div className="border-t border-slate-100 pt-3">
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-slate-700 font-bold text-xs">
                    {lang === 'ar' ? '📍 عنوان التسليم بالتفصيل:' : '📍 Detaylı Teslimat Adresi:'}
                  </label>
                  
                  {/* Locate Me Button using Geolocation API */}
                  <button
                    type="button"
                    onClick={handleAutoLocateSub}
                    disabled={isLocatingSub}
                    className="text-[10px] font-extrabold text-blue-600 hover:text-blue-700 flex items-center gap-1 bg-blue-50 hover:bg-blue-100/80 px-2.5 py-1 rounded-lg transition active:scale-95 disabled:opacity-70 shrink-0"
                  >
                    {isLocatingSub ? (
                      <>
                        <i className="fas fa-spinner animate-spin"></i>
                        <span>{lang === 'ar' ? 'جاري التحديد...' : 'Belirleniyor...'}</span>
                      </>
                    ) : (
                      <>
                        <i className="fas fa-crosshairs text-[9px]"></i>
                        <span>{lang === 'ar' ? 'تحديد موقعي التلقائي 🗺️' : 'Konumumu Bul 🗺️'}</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="relative">
                  <span className="absolute top-3 left-3 text-slate-400">
                    <i className="fas fa-map-marker-alt text-xs"></i>
                  </span>
                  <textarea
                    required
                    rows={2}
                    placeholder={lang === 'ar' ? 'اسم الشارع، رقم البناء، الطابق، المحلة...' : 'Mahalle, Sokak, Bina No, Daire No...'}
                    value={subAddress}
                    onChange={(e) => setSubAddress(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 pl-9 pr-3 outline-none focus:border-blue-600 focus:bg-white focus:ring-1 focus:ring-blue-600 transition text-xs text-slate-800 resize-none"
                  />
                </div>
              </div>

              {/* Industry Selection */}
              <div>
                <label className="block text-slate-700 font-bold mb-1 text-xs">
                  {lang === 'ar' ? 'مجال العمل / النشاط التجاري:' : 'Sektör / Faaliyet Alanı:'}
                </label>
                <select
                  value={subIndustry}
                  onChange={(e) => setSubIndustry(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 outline-none focus:border-blue-600 focus:bg-white transition text-xs text-slate-800"
                >
                  <option value="">{lang === 'ar' ? '-- اختر مجال العمل --' : '-- Sektör Seçiniz --'}</option>
                  {(lang === 'ar' 
                    ? ['مطاعم ومقاهي', 'متاجر تجزئة وبوتيك', 'شركات إعلانية وتسويق', 'مكاتب تجارية وعقارات', 'طبية وعيادات', 'صالونات تجميل وحلاقة', 'أخرى']
                    : ['Restoran & Kafe', 'Mağaza & Butik', 'Reklam & Pazarlama', 'Emlak & Ofis', 'Sağlık & Medikal', 'Güzellik & Kuaför', 'Diğer']
                  ).map((ind, i) => (
                    <option key={i} value={ind}>{ind}</option>
                  ))}
                </select>
              </div>

              {/* Notification Toggle (WhatsApp) */}
              <div className="flex items-center justify-between p-3 bg-slate-50 border border-slate-100 rounded-xl mt-1">
                <div className="text-start pr-2">
                  <span className="text-[11px] font-bold text-slate-800 block">
                    {lang === 'ar' ? '🔔 تفعيل إشعارات واتساب الفورية' : '🔔 WhatsApp Bildirimlerini Etkinleştir'}
                  </span>
                  <span className="text-[9px] text-slate-400 mt-0.5 block leading-tight">
                    {lang === 'ar' ? 'تنبيهك مباشرة بتغيرات حالة التصميم والطباعة والشحن.' : 'Tasarım, baskı ve kargo güncellemelerini anında öğrenin.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSubNotificationsEnabled(!subNotificationsEnabled)}
                  className={`w-11 h-6 rounded-full transition-colors duration-300 relative focus:outline-none shrink-0 ${subNotificationsEnabled ? 'bg-[#10a37f]' : 'bg-slate-300'}`}
                >
                  <span className={`w-4 h-4 bg-white rounded-full absolute top-1 transition-transform duration-300 ${lang === 'ar' ? (subNotificationsEnabled ? 'left-1' : 'left-6') : (subNotificationsEnabled ? 'right-1' : 'right-6')}`} />
                </button>
              </div>

              {/* Actions */}
              <div className="flex flex-col sm:flex-row gap-3 pt-3 border-t border-slate-100">
                {/* Logout / Cancel button */}
                <button
                  type="button"
                  onClick={handleCancelSupplementaryData}
                  disabled={isSubmittingSubForm}
                  className="sm:w-1/3 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold py-3 px-4 rounded-xl transition text-center text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <i className="fas fa-sign-out-alt text-xs"></i>
                  <span>{lang === 'ar' ? 'تسجيل الخروج' : 'Çıkış Yap'}</span>
                </button>

                {/* Submit button */}
                <button
                  type="submit"
                  disabled={isSubmittingSubForm}
                  className="flex-1 bg-[#203a54] hover:bg-[#152739] text-white font-black py-3 px-5 rounded-xl transition text-center text-xs flex items-center justify-center gap-2 shadow-md disabled:opacity-75 cursor-pointer"
                >
                  {isSubmittingSubForm ? (
                    <>
                      <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                      </svg>
                      <span>{lang === 'ar' ? 'جاري الحفظ والتهيئة...' : 'Kaydediliyor...'}</span>
                    </>
                  ) : (
                    <>
                      <i className="fas fa-save"></i>
                      <span>{lang === 'ar' ? 'حفظ وتفعيل الحساب الفاخر' : 'Kaydet ve Devam Et'}</span>
                    </>
                  )}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* 🌐 Interactive, High-Fidelity Google Account Chooser Modal Overlay */}
      {isGoogleAuthModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[10000] flex items-center justify-center p-4 animate-fade-in font-sans">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-sm w-full p-6 md:p-7 space-y-6 animate-scale-up text-center">
            
            {/* Google Colorful Logo */}
            <div className="flex items-center justify-center gap-1 text-2xl font-black tracking-tight select-none">
              <span className="text-blue-500">G</span>
              <span className="text-red-500">o</span>
              <span className="text-yellow-500">o</span>
              <span className="text-blue-500">g</span>
              <span className="text-green-500">l</span>
              <span className="text-red-500">e</span>
            </div>

            <div className="space-y-1">
              <h3 className="text-lg font-bold text-slate-800">
                {lang === 'ar' ? 'تسجيل الدخول باستخدام Google' : 'Google ile Giriş Yap'}
              </h3>
              <p className="text-xs text-slate-400">
                {lang === 'ar' ? 'للمتابعة إلى علاء ريكلام الفاخرة' : 'Alaa Reklam web sitesine devam etmek için'}
              </p>
            </div>

            {!showGoogleCustomForm ? (
              <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
                
                {/* Account 1: User's Actual Email from Meta */}
                <button
                  type="button"
                  onClick={() => handleSelectGoogleAccount("fotoalaa21@gmail.com", "Alaa Reklam")}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl border border-slate-100 hover:border-slate-300 hover:bg-slate-50 transition text-start"
                >
                  <div className="w-10 h-10 rounded-full bg-blue-100 border border-blue-200 text-blue-700 flex items-center justify-center text-sm font-black shadow-xs uppercase">
                    AR
                  </div>
                  <div className="flex-grow min-w-0">
                    <p className="text-xs font-bold text-slate-800 truncate">Alaa Reklam</p>
                    <p className="text-[10px] text-slate-400 truncate">fotoalaa21@gmail.com</p>
                  </div>
                  <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200/50 rounded-md px-1.5 py-0.5 font-bold uppercase shrink-0">
                    {lang === 'ar' ? 'حسابك' : 'Senin'}
                  </span>
                </button>

                {/* Account 2: Representative Demo Account */}
                <button
                  type="button"
                  onClick={() => handleSelectGoogleAccount("alaa.company@gmail.com", "علاء للطباعة")}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl border border-slate-100 hover:border-slate-300 hover:bg-slate-50 transition text-start"
                >
                  <div className="w-10 h-10 rounded-full bg-indigo-100 border border-indigo-200 text-indigo-700 flex items-center justify-center text-sm font-black shadow-xs uppercase">
                    AC
                  </div>
                  <div className="flex-grow min-w-0">
                    <p className="text-xs font-bold text-slate-800 truncate">علاء للطباعة والإعلان</p>
                    <p className="text-[10px] text-slate-400 truncate">alaa.company@gmail.com</p>
                  </div>
                </button>

                {/* Add New Account Custom trigger */}
                <button
                  type="button"
                  onClick={() => setShowGoogleCustomForm(true)}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl border border-dashed border-slate-200 hover:border-blue-300 hover:bg-blue-50/20 transition text-start text-blue-600 font-bold"
                >
                  <div className="w-10 h-10 rounded-full bg-blue-50 border border-dashed border-blue-200 text-blue-600 flex items-center justify-center text-sm">
                    <i className="fas fa-user-plus text-xs"></i>
                  </div>
                  <span className="text-xs">
                    {lang === 'ar' ? 'استخدام حساب جوجل آخر...' : 'Başka bir Google hesabı kullan...'}
                  </span>
                </button>

              </div>
            ) : (
              <form 
                onSubmit={(e) => {
                  e.preventDefault();
                  if (googleCustomEmail.trim() && googleCustomName.trim()) {
                    handleSelectGoogleAccount(googleCustomEmail.trim(), googleCustomName.trim());
                  }
                }}
                className="space-y-3.5 text-start"
              >
                {/* Custom Name */}
                <div>
                  <label className="block text-slate-600 font-bold mb-1 text-[11px]">
                    {lang === 'ar' ? 'اسم المستخدم المقترح:' : 'Kullanıcı Adı:'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="John Doe"
                    value={googleCustomName}
                    onChange={(e) => setGoogleCustomName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs outline-none focus:border-blue-500 focus:bg-white transition"
                  />
                </div>

                {/* Custom Email */}
                <div>
                  <label className="block text-slate-600 font-bold mb-1 text-[11px]">
                    {lang === 'ar' ? 'البريد الإلكتروني للـ Google:' : 'Google E-Posta Adresi:'}
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="user@gmail.com"
                    value={googleCustomEmail}
                    onChange={(e) => setGoogleCustomEmail(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs outline-none focus:border-blue-500 focus:bg-white transition"
                  />
                </div>

                {/* Custom Action buttons */}
                <div className="flex gap-2 pt-1.5">
                  <button
                    type="button"
                    onClick={() => setShowGoogleCustomForm(false)}
                    className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold py-2 px-3 rounded-lg transition"
                  >
                    {lang === 'ar' ? 'رجوع' : 'Geri'}
                  </button>
                  <button
                    type="submit"
                    className="flex-1 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold py-2 px-3 rounded-lg transition"
                  >
                    {lang === 'ar' ? 'تسجيل دخول' : 'Giriş Yap'}
                  </button>
                </div>

              </form>
            )}

            {/* Google Notice Disclaimer */}
            <p className="text-[10px] text-slate-400 leading-normal border-t pt-3 border-slate-100 text-start">
              {lang === 'ar'
                ? 'للمتابعة، ستشارك Google اسمك وعنوان بريدك الإلكتروني وصورتك الشخصية مع علاء ريكلام. يرجى مراجعة سياسة الخصوصية وبنود الخدمة.'
                : 'Devam etmek için Google, adınızı, e-posta adresinizi ve profil resminizi Alaa Reklam ile paylaşacaktır. Lütfen gizlilik politikasını inceleyin.'}
            </p>

            {/* Cancel Button */}
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={handleCancelGoogleLogin}
                className="text-xs text-slate-500 hover:text-slate-800 font-bold px-4 py-1.5 hover:bg-slate-100 rounded-xl transition"
              >
                {lang === 'ar' ? 'إلغاء' : 'İptal'}
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastShow && (
        <div 
          key={toastKey}
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[10000] p-4 pointer-events-none font-sans w-full max-w-xs flex justify-center"
        >
          <div className="bg-slate-900/95 backdrop-blur-md border border-emerald-500/30 shadow-2xl rounded-2xl p-4 flex items-center gap-3 text-start pointer-events-auto ring-4 ring-emerald-500/10 w-full animate-slide-up text-white">
            <div className="w-8 h-8 bg-emerald-500/10 border border-emerald-500/30 rounded-full flex items-center justify-center text-base shrink-0">
              ✅
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-black leading-tight">
                {lang === 'ar' ? 'تم العملية بنجاح! 🎉' : 'İşlem Başarılı! 🎉'}
              </p>
              <p className="text-[10px] text-slate-300 leading-normal mt-0.5 break-words max-w-full">
                {toastMsg.replace('✅ ', '')}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar - Hidden on product detail, invoice, and admin page */}
      {!['product-detail', 'invoice', 'admin'].includes(currentPage) && (
        <BottomNavigation
          lang={lang}
          currentPage={currentPage}
          setCurrentPage={handlePageChange}
          cartCount={cart.length}
          favoritesCount={currentUser ? favorites.length : 0}
          isSimplifiedMode={isSimplifiedMode}
          onPrefetchPage={prefetchPageData}
        />
      )}

      {/* Complete Profile Modal for new users */}
      {currentUser && currentUser.isNewUser && (
        <CompleteProfileModal
          currentUser={currentUser}
          setCurrentUser={setCurrentUser}
          lang={lang}
        />
      )}

      {/* Intelligent Abandoned Cart Push Notification Card */}
      {showAbandonedNotification && (
        <div className="fixed bottom-20 right-6 z-[9999] max-w-sm w-full bg-white/95 backdrop-blur-md rounded-2xl border border-indigo-100 shadow-2xl p-5 animate-slide-in flex flex-col gap-3.5 text-start">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center shrink-0">
                <i className="fas fa-shopping-basket text-base animate-bounce-slow"></i>
              </div>
              <div className="text-start">
                <h4 className="text-xs font-black text-indigo-950 text-start">
                  {lang === 'ar' ? 'سلتك في انتظارك! 🛒' : 'Sepetiniz Sizi Bekliyor! 🛒'}
                </h4>
                <p className="text-[10px] text-indigo-700/80 font-bold text-start">
                  {lang === 'ar' ? 'لديك منتجات بانتظار الإكمال منذ ساعة!' : '1 saattir sepetinizde tamamlanmayı bekleyen ürünler var!'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissAbandonedNotification}
              className="text-slate-400 hover:text-slate-600 p-1 shrink-0"
            >
              <i className="fas fa-times text-xs"></i>
            </button>
          </div>

          <p className="text-[11px] text-slate-500 leading-normal text-start">
            {lang === 'ar' 
              ? 'تتضمن سلتك أرقى تصميمات مطبوعات شركة العلاء المخصصة. أكمل طلبك الآن قبل نفاد المخزون!' 
              : 'Sepetinizde size özel hazırlanmış Alâ Matbaa ürünleri bulunuyor. Stoklar tükenmeden siparişinizi şimdi tamamlayın!'}
          </p>

          <div className="mt-1">
            <button
              type="button"
              onClick={() => {
                handlePageChange('checkout');
                dismissAbandonedNotification();
              }}
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs py-2.5 px-3 rounded-xl transition shadow-md shadow-indigo-600/10 cursor-pointer text-center block"
            >
              {lang === 'ar' ? 'إكمال الطلب والتحاسب 💳' : 'Siparişi Tamamla 💳'}
            </button>
          </div>
        </div>
      )}

      {/* PWA Install Promotion Banner */}
      {showInstallPrompt && (
        <div className="fixed bottom-20 left-6 z-[9999] max-w-sm w-full bg-slate-900/95 backdrop-blur-md text-white rounded-2xl border border-blue-500/30 shadow-2xl p-4 animate-slide-in flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-blue-500/10 text-blue-400 rounded-xl flex items-center justify-center shrink-0 border border-blue-500/20">
                <i className="fas fa-mobile-alt text-base animate-pulse"></i>
              </div>
              <div className="text-start">
                <h4 className="text-xs font-black text-white text-start">
                  {lang === 'ar' ? 'تثبيت تطبيق علاء ريكلام 📱' : 'Alaa Reklam Uygulamasını Yükle 📱'}
                </h4>
                <p className="text-[10px] text-blue-300 font-bold text-start">
                  {lang === 'ar' ? 'تصفح المتجر أسرع وبدون إنترنت!' : 'Mağazayı daha hızlı ve internetsiz keşfedin!'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowInstallPrompt(false)}
              className="text-slate-400 hover:text-white p-1 shrink-0"
            >
              <i className="fas fa-times text-xs"></i>
            </button>
          </div>

          <p className="text-[10px] text-slate-300 leading-relaxed text-start">
            {lang === 'ar' 
              ? 'أضف التطبيق لشاشتك الرئيسية لتصل لخدمات المطبوعات والأرمات بكبسة زر واحدة وفي أي وقت وبدون إنترنت.' 
              : 'Matbaa ve reklam hizmetlerimize dilediğiniz an tek tıkla ulaşmak için uygulamayı ana ekranınıza ekleyin.'}
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleInstallApp}
              className="flex-grow bg-blue-600 hover:bg-blue-500 text-white font-black text-xs py-2 px-3 rounded-xl transition shadow-md shadow-blue-600/20 cursor-pointer text-center"
            >
              {lang === 'ar' ? 'تثبيت الآن 🚀' : 'Şimdi Yükle 🚀'}
            </button>
            <button
              type="button"
              onClick={() => setShowInstallPrompt(false)}
              className="bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-[10px] px-3 py-2 rounded-xl transition cursor-pointer shrink-0"
            >
              {lang === 'ar' ? 'لاحقاً' : 'Daha Sonra'}
            </button>
          </div>
        </div>
      )}

      {/* Undo Delete Toast */}
      {showUndoToast && lastRemovedItem && (
        <div className="fixed bottom-24 right-6 z-[99999] max-w-sm w-full bg-slate-900/95 backdrop-blur-md text-white rounded-2xl border border-rose-500/30 shadow-2xl p-4 animate-slide-in flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 bg-rose-500/10 text-rose-400 rounded-lg flex items-center justify-center shrink-0 border border-rose-500/20">
                <i className="fas fa-trash-alt text-xs"></i>
              </div>
              <div className="text-start truncate">
                <h4 className="text-xs font-bold text-white truncate font-sans">
                  {lang === 'ar' ? `تم حذف ${lastRemovedItem.productName}` : `${lastRemovedItem.productName} silindi`}
                </h4>
                <p className="text-[10px] text-slate-400 font-sans">
                  {lang === 'ar' ? 'لديك 5 ثوان للتراجع عن هذا الإجراء.' : 'Geri almak için 5 saniyeniz var.'}
                </p>
              </div>
            </div>
            <button
              onClick={handleUndoDelete}
              className="bg-rose-600 hover:bg-rose-500 text-white font-black text-[10px] px-3 py-1.5 rounded-lg transition-all transform hover:scale-105 active:scale-95 cursor-pointer shrink-0 flex items-center gap-1 font-sans"
            >
              <i className="fas fa-undo"></i>
              <span>{lang === 'ar' ? 'تراجع' : 'Geri Al'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Real-time Customer Status Change Floating Toast Banner */}
      {customerStatusNotification && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[999999] max-w-md w-[92%] bg-slate-950/95 backdrop-blur-md text-white border border-amber-500/50 rounded-2xl p-4 shadow-2xl flex items-center justify-between gap-3 animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center text-lg font-black shrink-0">
              🔔
            </div>
            <div className="text-start">
              <h5 className="font-extrabold text-xs text-amber-400">
                {lang === 'ar' ? 'تحديث جديد لحالة طلبك! ✨' : 'Sipariş Durumu Güncellendi! ✨'}
              </h5>
              <p className="text-[11px] font-bold text-slate-200 mt-0.5">
                {lang === 'ar' ? `طلبك #${customerStatusNotification.orderId}: ` : `Siparişiniz #${customerStatusNotification.orderId}: `}
                <span className="text-emerald-400 font-black">{customerStatusNotification.statusText}</span>
              </p>
            </div>
          </div>
          <button
            onClick={() => setCustomerStatusNotification(null)}
            className="text-slate-400 hover:text-white text-xs p-1.5 rounded-lg transition shrink-0 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Floating Sales Consultant Widget */}
      {currentPage !== 'invoice' && (
        <FloatingAIChat 
          lang={lang}
          onAddToCart={(prod) => addToCart({
            productId: prod.id,
            productName: lang === 'ar' ? prod.nameAr : prod.nameTr,
            price: prod.price || 0,
            quantity: 1,
            image: prod.image
          })}
          onAddToFavorites={toggleFavorite}
          cart={cart}
          currentPage={currentPage}
          activeProduct={activeProduct}
        />
      )}

      {/* Cookie Consent Banner */}
      <CookieBanner lang={lang} />

      {/* Push Notification Request Modal */}
      <PushNotificationModal 
        lang={lang} 
        currentUser={currentUser} 
        onPermissionGranted={() => requestFCMPermission(currentUser?.id)}
      />

      {/* Quote Request Builder Modal */}
      
      {/* 🎡 Spin Wheel Modal (After Login or After Purchase) */}
      {spinWheelModal.isOpen && (
        <SpinWheelModal
          userId={currentUser?.id || 'guest_user'}
          lang={lang}
          triggerType={spinWheelModal.triggerType}
          onClose={() => setSpinWheelModal(prev => ({ ...prev, isOpen: false }))}
        />
      )}

      <QuoteRequestBuilderModal
        isOpen={isQuoteModalOpen}
        onClose={() => setIsQuoteModalOpen(false)}
        lang={lang}
      />

      {/* 4-Layout Profile Switcher Modal */}
      <LayoutProfileSwitcher
        isOpen={isLayoutSwitcherOpen}
        onClose={() => setIsLayoutSwitcherOpen(false)}
        lang={lang}
        currentLayout={layoutProfile}
        onChangeLayout={(l) => setLayoutProfile(l)}
      />

    </div>
  );
};

export default App;
