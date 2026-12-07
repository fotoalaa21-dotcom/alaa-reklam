
import React, { useState, useEffect } from 'react';
import { onAuthStateChanged, getIdTokenResult } from 'firebase/auth';
import { doc, getDoc, getDocFromCache } from 'firebase/firestore';
import { auth, db } from './firebase';
import Navbar from './components/Navbar';
import { LayoutProfileSwitcher, LayoutProfile } from './components/LayoutProfileSwitcher';
import BottomNavigation from './components/BottomNavigation';
import Hero from './components/Hero';
import Footer from './components/Footer';
import { PRODUCTS_DB, CATEGORIES } from './constants';
import { FeaturedCategories, Testimonials, LatestProducts, HomeStatisticsWidget, HomeDynamicBanners } from './components/HomeWidgets';
import { Lang, CartItem, Product, SmartCalcResult, User, SiteConfig } from './types';
import { saveUserToFirestore, saveCartToFirestore, listenToUserCart, signOutUser, saveFavoritesToFirestore, listenToUserFavorites, listenToProducts, listenToUserOrders, listenToCategoryOverrides, saveProductsBatchToFirestore } from './firebaseService';
import { startGlobalReviewsSync } from './ratings';
import { applyDynamicCategoriesToRuntime } from './utils/categoryTreeSync';
import { getProductUrl, getCategoryUrl, resolveCategoryFromUrlParam, resolveProductFromUrlParam, safeDecodeParam } from './utils/urlRoutes';
import { useSiteConfig } from './SiteConfigContext';
import { playStatusUpdateSound } from './utils/sound';
import GlobalErrorBoundary from './components/GlobalErrorBoundary';
import { detectDeviceLanguage } from './utils/localeFormat';
import { useAbandonedCart } from './hooks/useAbandonedCart';
import {
  prefetchAIChat,
  prefetchAboutPage,
  prefetchAdminDashboard,
  prefetchCartPage,
  prefetchCheckout,
  prefetchContactPage,
  prefetchFAQPage,
  prefetchFavoritesPage,
  prefetchLegalPages,
  prefetchPortfolioPage,
  prefetchProductPage,
  prefetchProfilePage,
  prefetchShopSection,
  prefetchTrackingPage,
  scheduleIdleStorefrontPrefetch,
} from './utils/prefetch';

const GA_MEASUREMENT_ID = (import.meta as any).env?.VITE_GA_MEASUREMENT_ID || (import.meta as any).env?.VITE_FIREBASE_MEASUREMENT_ID || '';

import { trackUserBehavior } from './recommendationEngine';
import { CookieBanner } from './components/CookieBanner';
import { OfflineBanner } from './components/PWAInstallButton';
import { applyPageTranslation } from './src/utils/translations';

// 🚀 Helper for safe dynamic lazy loading with automatic retry & fallback on chunk load failure
const safeLazy = <T extends Record<string, any>>(
  importFn: () => Promise<T>,
  exportName?: string
) =>
  React.lazy(async () => {
    const resolveModule = (module: T) => {
      if (exportName && module[exportName]) {
        return { default: module[exportName] };
      }
      if (module.default) {
        return { default: module.default };
      }
      const keys = Object.keys(module);
      for (const key of keys) {
        if (typeof module[key] === 'function' || typeof module[key] === 'object') {
          return { default: module[key] };
        }
      }
      return module as any;
    };

    try {
      const module = await importFn();
      return resolveModule(module);
    } catch (firstError: any) {
      // Short retry for transient Vite optimization / network hiccups
      try {
        await new Promise((r) => setTimeout(r, 350));
        const retriedModule = await importFn();
        return resolveModule(retriedModule);
      } catch (error: any) {
        console.warn("Dynamic import failed after retry, reloading cleanly...", error);
        const reloadKey = 'alaa_chunk_reload_' + (exportName || 'default');
        const lastReload = sessionStorage.getItem(reloadKey);
        const now = Date.now();
        if (!lastReload || now - parseInt(lastReload, 10) > 10000) {
          sessionStorage.setItem(reloadKey, now.toString());
          window.location.reload();
          return new Promise(() => {});
        }
        throw error;
      }
    }
  });

// 🚀 Dynamic Lazy-Loaded Heavy Components & Pages (Code Splitting)
const ShopSection = safeLazy(() => import('./components/ShopSection'));
const ProductPage = safeLazy(() => import('./components/ProductPage'), 'ProductPage');
const ProductDetailModal = safeLazy(() => import('./components/ProductDetailModal'));
const AdminDashboard = safeLazy(() => import('./components/AdminDashboard'));
const ProfilePage = safeLazy(() => import('./components/ProfilePage'));
const Checkout = safeLazy(() => import('./components/Checkout'), 'Checkout');
const CartPage = safeLazy(() => import('./components/CartPage'));
const FavoritesPage = safeLazy(() => import('./components/FavoritesPage'), 'FavoritesPage');
const DriverTrackPage = safeLazy(() => import('./components/DriverTrackPage'), 'DriverTrackPage');
const FeedbackPage = safeLazy(() => import('./components/FeedbackPage'), 'FeedbackPage');
const SharedCartPage = safeLazy(() => import('./components/SharedCartPage'), 'SharedCartPage');
const LegalPages = safeLazy(() => import('./components/LegalPages'), 'LegalPages');
const TrackingHub = safeLazy(() => import('./components/TrackingHub'), 'TrackingHub');
const SmartAISearchModal = safeLazy(() => import('./components/SmartAISearchModal'));
const AIImageStudioModal = safeLazy(() => import('./components/AIImageStudioModal'), 'AIImageStudioModal');
const CameraMeasurer = safeLazy(() => import('./components/CameraMeasurer'), 'CameraMeasurer');
const PortfolioGallery = safeLazy(() => import('./components/PortfolioGallery'));
const InvoicePage = safeLazy(() => import('./components/InvoicePage'), 'InvoicePage');
const QuoteRequestBuilderModal = safeLazy(() => import('./components/QuoteRequestBuilderModal'), 'QuoteRequestBuilderModal');
const SpinWheelModal = safeLazy(() => import('./components/SpinWheelModal'), 'SpinWheelModal');
const SubscriptionRenewPage = safeLazy(() => import('./components/SubscriptionRenewPage'));
const NotFoundPage = safeLazy(() => import('./components/NotFoundPage'), 'NotFoundPage');
const AIChat = safeLazy(() => import('./components/AIChat'));
const HomePortfolioShowcase = safeLazy(() => import('./components/HomePortfolioShowcase'), 'HomePortfolioShowcase');
const SmartRecommendationsWidget = safeLazy(() => import('./components/SmartRecommendationsWidget'));
const VapiVoiceAssistant = safeLazy(() => import('./components/VapiVoiceAssistant'));
const LandingPage = safeLazy(() => import('./components/LandingPage'), 'LandingPage');
const About = safeLazy(() => import('./components/About'));
const FAQSection = safeLazy(() => import('./components/FAQSection'));
const Contact = safeLazy(() => import('./components/Contact'));
const ProcessWorkflow = safeLazy(() => import('./components/ProcessWorkflow'));
const CartDrawer = safeLazy(() => import('./components/CartDrawer'));
const FavoritesDrawer = safeLazy(() => import('./components/FavoritesDrawer'));
const CompleteProfileModal = safeLazy(() => import('./components/CompleteProfileModal'), 'CompleteProfileModal');
const PushNotificationModal = safeLazy(() => import('./components/PushNotificationModal'), 'PushNotificationModal');
import { Error500Page } from './components/Error500Page';

import SEOHelmet from './components/SEOHelmet';

const PageLoader: React.FC = () => {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 150);
    return () => clearTimeout(timer);
  }, []);
  if (!visible) return <div className="min-h-[350px]" aria-hidden="true" />;
  return (
    <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-10 py-8 min-h-[350px]" role="status" aria-label="جاري التحميل">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div key={idx} className="bg-white border border-zinc-200/80 rounded-2xl p-3 space-y-3 animate-pulse">
            <div className="w-full aspect-[4/3] bg-zinc-200/80 rounded-xl" />
            <div className="h-3.5 bg-zinc-200 rounded w-3/4" />
            <div className="h-3 bg-zinc-100 rounded w-1/2" />
            <div className="h-8 bg-orange-100/70 rounded-xl w-full" />
          </div>
        ))}
      </div>
    </div>
  );
};

// 🛡️ Helper: Check if user has administrative or staff access via verified Claims/Roles (No hardcoded email)
export const checkIsStaffOrAdmin = (user: User | null | undefined): boolean => {
  if (!user) return false;
  if (user.isAdmin) return true;
  if (user.role && ['super_admin', 'sales', 'production', 'finance', 'support', 'content_manager', 'warehouse'].includes(user.role)) {
    return true;
  }
  return false;
};

export const sanitizeFavoriteIds = (ids: any[]): string[] => {
  if (!Array.isArray(ids)) return [];
  const uniqueIds = Array.from(new Set(ids.filter(Boolean).map(id => String(id))));
  if (PRODUCTS_DB.length === 0) return uniqueIds;
  return uniqueIds.filter(id =>
    PRODUCTS_DB.some(prod => String(prod.id) === id || (prod.sku && String(prod.sku) === id))
  );
};

export const sanitizeCartItems = (items: any[]): CartItem[] => {
  if (!Array.isArray(items)) return [];
  return items.map(item => {
    if (!item || typeof item !== 'object') return null;
    const nameLower = (item.productName || item.nameAr || item.name || '').toLowerCase();
    const itemId = (item.id || '').toString();
    const prodIdStr = String(item.productId || '');
    if (itemId.includes('acrylic_stand') || nameLower.includes('حامل طاولات') || nameLower.includes('حوامل طاولات') || nameLower.includes('منيو رقمي') || nameLower.includes('السلطان')) {
      return null;
    }
    const match = PRODUCTS_DB.find(
      prod => String(prod.id) === prodIdStr || (prod.sku && String(prod.sku) === prodIdStr)
    );
    const isCustomOrSpecial =
      prodIdStr.startsWith('CUSTOM') ||
      prodIdStr.startsWith('QUOTE') ||
      prodIdStr.startsWith('BUNDLE') ||
      itemId.startsWith('CUSTOM') ||
      itemId.startsWith('QUOTE');

    // Purge ghost cart items whose product was deleted from the catalog
    if (PRODUCTS_DB.length > 0 && !match && !isCustomOrSpecial) {
      return null;
    }

    let qty = Math.max(1, Math.min(99999, Math.floor(Number(item.quantity) || 1)));
    if (!isFinite(qty) || isNaN(qty)) {
      qty = 1;
    }
    if (qty >= 999 && (item.productId === 'DSG-ID' || item.productId === 'LOGO' || match?.catId === 1)) {
      qty = 1;
    }

    const defaultUnitPrice = match?.price || 150;
    const rawUnitPrice = typeof item.unitPrice === 'number' && item.unitPrice > 0 ? item.unitPrice : 0;
    const rawPrice = typeof item.price === 'number' && item.price > 0 ? item.price : 0;
    const unitPrice = rawUnitPrice > 0 ? rawUnitPrice : (rawPrice > 0 && rawPrice <= 100000 ? rawPrice : defaultUnitPrice);

    const safeImage = item.image && typeof item.image === 'string' && item.image.startsWith('http')
      ? item.image
      : (match?.image || "https://images.unsplash.com/photo-1626785774573-4b7993143a26?auto=format&fit=crop&w=600&q=80");

    return {
      ...item,
      quantity: qty,
      unitPrice: unitPrice,
      price: unitPrice,
      totalPrice: unitPrice * qty,
      image: safeImage
    };
  }).filter(Boolean) as CartItem[];
};

const slugify = (text: string): string => {
  if (!text) return '';
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w\u0621-\u064A\u00C0-\u017F-]+/g, '')
    .replace(/--+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
};

const pageToPath: Record<string, string> = {
  'home': '',
  'shop': 'shop',
  'ai-chat': 'ai-chat',
  'about': 'about',
  'faq': 'faq',
  'contact': 'contact',
  'orders': 'orders',
  'checkout': 'checkout',
  'cart-page': 'cart',
  'favorites-page': 'favorites',
  'portfolio': 'portfolio',
  'tracking': 'tracking',
  'admin': 'admin',
  'rate': 'rate',
  'invoice': 'invoice',
  'driver-track': 'driver-track',
  'shared-cart': 'shared-cart',
  'legal-page': 'legal',
  'landing': 'landing',
  'promo': 'landing',
  'renew': 'renew'
};

const getPathForState = (
  lang: Lang,
  page: string,
  categoryId?: number | null,
  product?: Product | null,
  orderId?: string | null,
  legalTab?: string | null
): string => {
  const langPrefix = `/${lang}`;
  if (page === 'home' || !page) return `${langPrefix}/`;
  if (page === 'shop') {
    return getCategoryUrl(categoryId, lang);
  }
  if (page === 'product-detail' && product) {
    return getProductUrl(product, lang);
  }
  if (page === 'portfolio') return `${langPrefix}/portfolio`;
  if (page === 'about') return `${langPrefix}/about`;
  if (page === 'faq') return `${langPrefix}/faq`;
  if (page === 'contact') return `${langPrefix}/contact`;
  if (page === 'cart-page') return `${langPrefix}/cart`;
  if (page === 'favorites-page') return `${langPrefix}/favorites`;
  if (page === 'checkout') return `${langPrefix}/checkout`;
  if (page === 'profile') return `${langPrefix}/profile`;
  if (page === 'admin') return `${langPrefix}/admin`;
  if (page === 'tracking') return `${langPrefix}/tracking`;
  if (page === 'rate' && orderId) return `${langPrefix}/rate/${orderId}`;
  if (page === 'invoice' && orderId) return `${langPrefix}/invoice/${orderId}`;
  if (page === 'driver-track' && orderId) return `${langPrefix}/driver-track/${orderId}`;
  if (page === 'shared-cart') return `${langPrefix}/shared-cart`;
  if (page === 'landing' || page === 'promo') return `${langPrefix}/landing`;
  if (page === 'renew') return `${langPrefix}/renew`;
  if (page === 'legal-page') return `${langPrefix}/legal/${legalTab || 'privacy'}`;
  
  const mapped = pageToPath[page];
  return mapped ? `${langPrefix}/${mapped}` : `${langPrefix}/`;
};

const parseUrlToState = () => {
  if (typeof window === 'undefined') {
    return {
      lang: 'ar' as Lang,
      page: 'home',
      targetCatId: null as number | null,
      activeProd: null as Product | null,
      pendingProdParam: null as string | null,
      orderId: null as string | null,
      legalTab: null as string | null
    };
  }
  const pathname = window.location.pathname;
  const hash = window.location.hash;

  let lang: Lang = 'ar';
  let page = 'home';
  let targetCatId: number | null = null;
  let activeProd: Product | null = null;
  let pendingProdParam: string | null = null;
  let orderId: string | null = null;
  let legalTab: string | null = null;

  // Handle older hash-based URLs first
  if (hash && hash.startsWith('#/')) {
    const cleanHash = hash.substring(2);
    const hashParts = cleanHash.split('/');
    const p = hashParts[0];
    const param = hashParts[1];

    if (p === 'shop') page = 'shop';
    else if (p === 'portfolio') page = 'portfolio';
    else if (p === 'about') page = 'about';
    else if (p === 'faq') page = 'faq';
    else if (p === 'contact') page = 'contact';
    else if (p === 'cart') page = 'cart-page';
    else if (p === 'favorites') page = 'favorites-page';
    else if (p === 'checkout') page = 'checkout';
    else if (p === 'admin') page = 'admin';
    else if (p === 'tracking') page = 'tracking';
    else if (p === 'orders') {
      page = 'profile';
      try { localStorage.setItem('alaa_active_dashboard_tab', 'orders'); } catch (_) {}
    } else if (p === 'profile') {
      page = 'profile';
      if (param) {
        try { localStorage.setItem('alaa_active_dashboard_tab', param); } catch (_) {}
      }
    }
    else if (p === 'product' && param) {
      const prod = resolveProductFromUrlParam(param, PRODUCTS_DB);
      if (prod) {
        page = 'product-detail';
        activeProd = prod;
      } else if (PRODUCTS_DB.length === 0) {
        page = 'product-detail';
        pendingProdParam = safeDecodeParam(param);
      } else {
        page = 'shop';
      }
    } else if (p === 'category' && param) {
      page = 'shop';
      targetCatId = resolveCategoryFromUrlParam(param);
    } else if (p === 'rate' && param) {
      page = 'rate';
      orderId = param;
    } else if (p === 'delivery' && param) {
      page = 'driver-track';
      orderId = param;
    } else if (p === 'driver' && hashParts[1] === 'track' && hashParts[2]) {
      page = 'driver-track';
      orderId = hashParts[2];
    } else if (p === 'landing' || p === 'promo') {
      page = 'landing';
    } else if (p === 'renew') {
      page = 'renew';
    } else if (p === 'legal') {
      page = 'legal-page';
      legalTab = param || 'privacy';
    }

    const savedLang = localStorage.getItem('alaa_lang') as Lang;
    lang = (savedLang === 'ar' || savedLang === 'tr' || savedLang === 'en') ? savedLang : detectDeviceLanguage();

    if (!pendingProdParam) {
      const cleanPath = getPathForState(lang, page, targetCatId, activeProd, orderId, legalTab);
      window.history.replaceState(null, '', cleanPath + window.location.search);
    }
    return { lang, page, targetCatId, activeProd, pendingProdParam, orderId, legalTab };
  }

  // Parse clean segments
  const segments = pathname.split('/').filter(Boolean);
  let firstSegment = segments[0] || '';
  
  if (['ar', 'tr', 'en'].includes(firstSegment)) {
    lang = firstSegment as Lang;
    segments.shift();
  } else {
    const savedLang = localStorage.getItem('alaa_lang') as Lang;
    lang = (savedLang === 'ar' || savedLang === 'tr' || savedLang === 'en') ? savedLang : detectDeviceLanguage();
  }

  const p = segments[0] || '';
  const param = segments[1] || '';

  if (p === 'shop') {
    page = 'shop';
  } else if (p === 'portfolio') {
    page = 'portfolio';
  } else if (p === 'about') {
    page = 'about';
  } else if (p === 'faq') {
    page = 'faq';
  } else if (p === 'contact') {
    page = 'contact';
  } else if (p === 'cart') {
    page = 'cart-page';
  } else if (p === 'favorites') {
    page = 'favorites-page';
  } else if (p === 'checkout') {
    page = 'checkout';
  } else if (p === 'admin') {
    page = 'admin';
  } else if (p === 'tracking') {
    page = 'tracking';
  } else if (p === 'orders') {
    page = 'profile';
    try { localStorage.setItem('alaa_active_dashboard_tab', 'orders'); } catch (_) {}
  } else if (p === 'profile') {
    page = 'profile';
    if (param) {
      try { localStorage.setItem('alaa_active_dashboard_tab', param); } catch (_) {}
    }
  } else if (p === 'product' && param) {
    const prod = resolveProductFromUrlParam(param, PRODUCTS_DB);
    if (prod) {
      page = 'product-detail';
      activeProd = prod;
    } else if (PRODUCTS_DB.length === 0) {
      page = 'product-detail';
      pendingProdParam = safeDecodeParam(param);
    } else {
      page = 'shop';
    }
  } else if (p === 'category' && param) {
    page = 'shop';
    targetCatId = resolveCategoryFromUrlParam(param);
  } else if (p === 'rate' && param) {
    page = 'rate';
    orderId = param;
  } else if (p === 'invoice' && param) {
    page = 'invoice';
    orderId = param;
  } else if (p === 'driver-track' && param) {
    page = 'driver-track';
    orderId = param;
  } else if (p === 'shared-cart') {
    page = 'shared-cart';
  } else if (p === 'landing' || p === 'promo') {
    page = 'landing';
  } else if (p === 'renew') {
    page = 'renew';
  } else if (p === 'legal') {
    page = 'legal-page';
    legalTab = param || 'privacy';
  } else if (p === 'ai-chat') {
    page = 'ai-chat';
  } else if (!p) {
    page = 'home';
  } else {
    page = '404';
  }

  if (!pendingProdParam && page !== '404') {
    const cleanPath = getPathForState(lang, page, targetCatId, activeProd, orderId, legalTab);
    if (safeDecodeParam(window.location.pathname) !== safeDecodeParam(cleanPath)) {
      try { window.history.replaceState(null, '', cleanPath + window.location.search); } catch (_) {}
    }
  }

  return { lang, page, targetCatId, activeProd, pendingProdParam, orderId, legalTab };
};

const App: React.FC = () => {
  const urlInit = parseUrlToState();

  const [lang, setLangState] = useState<Lang>(urlInit.lang);
  const [currentPage, setCurrentPage] = useState<string>(urlInit.page);
  const [targetCategory, setTargetCategory] = useState<number | null>(urlInit.targetCatId);
  const [activeProduct, setActiveProduct] = useState<Product | null>(urlInit.activeProd);
  const [pendingUrlProductParam, setPendingUrlProductParam] = useState<string | null>(urlInit.pendingProdParam);
  const [rateOrderId, setRateOrderId] = useState<string | null>(urlInit.orderId);
  const [driverOrderId, setDriverOrderId] = useState<string | null>(urlInit.orderId);
  const [invoiceOrderId, setInvoiceOrderId] = useState<string | null>(urlInit.orderId);
  const [activeLegalTab, setActiveLegalTab] = useState<'privacy' | 'terms' | 'cookies' | 'sales' | 'pre' | 'return' | 'kvkk' | 'delivery' | 'payment'>(
    (urlInit.legalTab as any) || 'privacy'
  );

  const setLang = (newLang: Lang) => {
    setLangState(newLang);
    try {
      localStorage.setItem('alaa_lang', newLang);
      applyPageTranslation(newLang);
      window.dispatchEvent(new CustomEvent('alaa-lang-changed', { detail: newLang }));
    } catch (_) {}
  };

  const [viewMode, setViewMode] = useState<'simple' | 'advanced'>(() => {
    try {
      const saved = localStorage.getItem('alaa_view_mode');
      if (saved === 'simple' || saved === 'advanced') return saved;
    } catch (_) {}
    return 'advanced';
  });

  const handleSetViewMode = (mode: 'simple' | 'advanced') => {
    setViewMode(mode);
    try {
      localStorage.setItem('alaa_view_mode', mode);
    } catch (_) {}
  };

  // Save current page state for auto-recovery upon browser refresh
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const pathName = window.location.pathname || '';
    if (pathName.startsWith('/admin') || currentPage === 'admin') return;

    try {
      const existing = sessionStorage.getItem('alaa_tracked_session');
      if (existing) return;

      const randomSessionId = 's_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 9);
      sessionStorage.setItem('alaa_tracked_session', randomSessionId);

      fetch('/api/track-visit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: randomSessionId, path: pathName })
      }).catch(() => {});
    } catch (_) {}
  }, [currentPage]);

  // Clean up legacy last-visited-page override so root URL always opens Home
  useEffect(() => {
    try {
      localStorage.removeItem('alaa_last_visited_page');
    } catch (_) {}
  }, []);

  // Sync HTML direction, lang attribute and Google Translate engine
  useEffect(() => {
    applyPageTranslation(lang);

    const handleLangChange = (e: any) => {
      const newL = e.detail;
      if (newL === 'ar' || newL === 'tr' || newL === 'en') {
        setLangState(newL);
      }
    };
    window.addEventListener('alaa-lang-changed', handleLangChange);
    return () => window.removeEventListener('alaa-lang-changed', handleLangChange);
  }, [lang]);

  const [previousPage, setPreviousPage] = useState<string>('home');
  const [isAISearchOpen, setIsAISearchOpen] = useState<boolean>(false);
  const [aiSearchInitialQuery, setAiSearchInitialQuery] = useState<string>('');
  const [aiChatInitialQuery, setAiChatInitialQuery] = useState<string>('');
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
  const [searchQuery, setSearchQuery] = useState("");
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [isQuoteModalOpen, setIsQuoteModalOpen] = useState<boolean>(false);

  // Toast Notification State
  const [toastShow, setToastShow] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [toastKey, setToastKey] = useState(0);

  const showToast = (msg: string, _type?: string) => {
    setToastMsg(msg);
    setToastKey(prev => prev + 1);
    setToastShow(true);
  };

  // 🌐 Live CMS Site Configuration & Simplified Mode (Centrally managed in Context)
  const { siteConfig, isSimplifiedMode, setIsSimplifiedMode } = useSiteConfig();

  // Spin Wheel Modal Trigger State
  const [spinWheelModal, setSpinWheelModal] = useState<{
    isOpen: boolean;
    triggerType: 'afterLogin' | 'afterPurchase';
    orderId?: string;
  }>({
    isOpen: false,
    triggerType: 'afterLogin'
  });

  const [productsSyncVersion, setProductsSyncVersion] = useState(0);

  // Real-time category overrides & dynamic custom categories listener from Firestore
  useEffect(() => {
    const unsubscribe = listenToCategoryOverrides((overridesMap, customCategories) => {
      applyDynamicCategoriesToRuntime(overridesMap || {}, customCategories || []);
    });
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, []);

  // Real-time global product reviews sync from Firestore
  useEffect(() => {
    const unsubscribe = startGlobalReviewsSync();
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, []);

  useEffect(() => {
    const handleOpenQuote = () => {
      if (!currentUser) {
        showToast(
          lang === 'ar'
            ? 'يرجى تسجيل الدخول أولاً للتمكن من طلب عروض الأسعار ومتابعتها 🔒'
            : 'Fiyat teklifi talebi için lütfen önce giriş yapın 🔒',
          'info'
        );
        setCurrentPage('profile');
        return;
      }
      setIsQuoteModalOpen(true);
    };
    window.addEventListener('open-quote-builder', handleOpenQuote);
    return () => window.removeEventListener('open-quote-builder', handleOpenQuote);
  }, [currentUser, lang]);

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

  // 🍎 Reversible Apple HIG Design Style State ('apple' | 'classic')
  const [designStyle, setDesignStyle] = useState<'apple' | 'classic'>(() => {
    try {
      const saved = localStorage.getItem('alaa_design_style');
      return saved === 'classic' ? 'classic' : 'apple';
    } catch (_) {
      return 'apple';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('alaa_design_style', designStyle);
      document.documentElement.setAttribute('data-design-style', designStyle);
      window.dispatchEvent(new CustomEvent('alaa-design-style-changed', { detail: { style: designStyle } }));
    } catch (_) {}
  }, [designStyle]);

  useEffect(() => {
    const handleToggleDesignStyle = (e: Event) => {
      const custom = e as CustomEvent<{ style?: 'apple' | 'classic' }>;
      if (custom.detail?.style === 'apple' || custom.detail?.style === 'classic') {
        setDesignStyle(custom.detail.style);
      } else {
        setDesignStyle((prev) => (prev === 'apple' ? 'classic' : 'apple'));
      }
    };
    window.addEventListener('alaa-toggle-design-style', handleToggleDesignStyle);
    return () => window.removeEventListener('alaa-toggle-design-style', handleToggleDesignStyle);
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

  // Quietly warm ProductPage chunk during browser idle time so first product click is instantaneous
  useEffect(() => {
    return scheduleIdleStorefrontPrefetch();
  }, []);

  const prefetchPageData = React.useCallback((pageName: string) => {
    if (!pageName || prefetchedPagesRef.current.has(pageName)) return;
    prefetchedPagesRef.current.add(pageName);

    const runIdlePrefetch = () => {
      // 1. Prefetch ShopSection & ProductPage chunks on intent
      if (pageName === 'shop' || pageName === 'categories') {
        prefetchShopSection();
        prefetchProductPage();
        const prodsToPrefetch = PRODUCTS_DB.slice(0, 6);
        prodsToPrefetch.forEach((prod) => {
          if (prod.image && !prefetchedImagesRef.current.has(prod.image)) {
            prefetchedImagesRef.current.add(prod.image);
            const img = new Image();
            img.src = prod.image;
          }
        });
      }

      // 2. Prefetch Route Chunks by Intent (no un-scoped Firestore collection reads)
      else if (pageName === 'about') {
        prefetchAboutPage();
      } else if (pageName === 'contact') {
        prefetchContactPage();
      } else if (pageName === 'faq') {
        prefetchFAQPage();
      } else if (pageName === 'tracking') {
        prefetchTrackingPage();
      } else if (pageName === 'portfolio') {
        prefetchPortfolioPage();
      } else if (pageName === 'cart-page' || pageName === 'cart') {
        prefetchCartPage();
      } else if (pageName === 'checkout') {
        prefetchCheckout();
      } else if (pageName === 'profile' || pageName === 'orders') {
        prefetchProfilePage();
      } else if (pageName === 'ai-chat') {
        prefetchAIChat();
      } else if (pageName === 'legal-page' || pageName.startsWith('legal-')) {
        prefetchLegalPages();
      } else if (pageName === 'admin') {
        prefetchAdminDashboard();
      }

      // 3. Prefetch Favorites Page chunk & images
      else if (pageName === 'favorites' || pageName === 'favorites-page') {
        prefetchFavoritesPage();
        const favProducts = PRODUCTS_DB.filter(p => favorites.includes(p.id)).slice(0, 6);
        favProducts.forEach(prod => {
          if (prod.image && !prefetchedImagesRef.current.has(prod.image)) {
            prefetchedImagesRef.current.add(prod.image);
            const img = new Image();
            img.src = prod.image;
          }
        });
      }
    };

    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      (window as any).requestIdleCallback(runIdlePrefetch, { timeout: 1000 });
    } else {
      setTimeout(runIdlePrefetch, 120);
    }
  }, [favorites]);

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

  // 🚀 Prefetch critical storefront route chunks during browser idle time after initial load
  useEffect(() => {
    const prefetchCoreRoutes = () => {
      import('./components/ProductPage').catch(() => {});
      import('./components/CartPage').catch(() => {});
      import('./components/Checkout').catch(() => {});
    };

    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      const idleId = (window as any).requestIdleCallback(prefetchCoreRoutes, { timeout: 2500 });
      return () => {
        if ('cancelIdleCallback' in window) {
          (window as any).cancelIdleCallback(idleId);
        }
      };
    } else {
      const timer = setTimeout(prefetchCoreRoutes, 2000);
      return () => clearTimeout(timer);
    }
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
      const trackingParam = params.get('track') || params.get('tracking') || params.get('order');
      if (trackingParam) {
        setCurrentPage('tracking');
        return;
      }
      const hash = window.location.hash;
      if (hash && (hash.startsWith('#/tracking') || hash.startsWith('#tracking'))) {
        setCurrentPage('tracking');
        return;
      }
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
    window.addEventListener('hashchange', checkSharedUrl);
    return () => {
      window.removeEventListener('popstate', checkSharedUrl);
      window.removeEventListener('hashchange', checkSharedUrl);
    };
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
    // CRITICAL SECURITY: Purge legacy saved payment cards and secret keys from localStorage on first load
    localStorage.removeItem('alaa_saved_cards_v3');
    localStorage.removeItem('alaa_gemini_api_key');
    localStorage.removeItem('alaa_resend_api_key');
    localStorage.removeItem('alaa_cloudinary_api_secret');
    localStorage.removeItem('alaa_saas_secret_key');
    localStorage.removeItem('SAAS_SECRET_KEY');
    localStorage.removeItem('alaa_settings_api_keys');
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

// Check if the user has accepted analytics cookies
const isAnalyticsConsentGranted = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    const consentRaw = localStorage.getItem('alaa_cookie_consent');
    if (!consentRaw) return false;
    const consentObj = JSON.parse(consentRaw);
    return consentObj.consentGiven && consentObj.analytics === true;
  } catch (_) {
    return false;
  }
};

// Check if the user has accepted marketing cookies (e.g. Meta Pixel)
const isMarketingConsentGranted = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    const consentRaw = localStorage.getItem('alaa_cookie_consent');
    if (!consentRaw) return false;
    const consentObj = JSON.parse(consentRaw);
    return consentObj.consentGiven && consentObj.marketing === true;
  } catch (_) {
    return false;
  }
};

// Dynamically initialize Analytics (GA4 and Meta Pixel) only after explicit cookie consent
const initAnalyticsIfAllowed = () => {
  if (typeof window === 'undefined') return;

  // 1. Google Analytics 4 (Only if analytics consent is granted)
  if (isAnalyticsConsentGranted() && GA_MEASUREMENT_ID && !document.getElementById('ga-gtag-script')) {
    const script = document.createElement('script');
    script.id = 'ga-gtag-script';
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
    document.head.appendChild(script);

    (window as any).dataLayer = (window as any).dataLayer || [];
    function gtag(...args: any[]) { (window as any).dataLayer.push(args); }
    (window as any).gtag = gtag;
    gtag('js', new Date());
    gtag('config', GA_MEASUREMENT_ID, {
      send_page_view: false,
      anonymize_ip: true,
    });
    console.log("⚡ [Cookie Consent] Google Analytics 4 enabled and initialized.");
  }

  // 2. Meta (Facebook) Pixel (Only if marketing consent is granted)
  const FB_PIXEL_ID = (import.meta as any).env?.VITE_FB_PIXEL_ID || '';
  if (isMarketingConsentGranted() && FB_PIXEL_ID && !(window as any)._fbq_initialized) {
    (window as any)._fbq_initialized = true;
    (function (f: any, b: any, e: any, v: any, n?: any, t?: any, s?: any) {
      if (f.fbq) return;
      n = f.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      };
      if (!f._fbq) f._fbq = n;
      n.push = n;
      n.loaded = !0;
      n.version = '2.0';
      n.queue = [];
      t = b.createElement(e);
      t.async = !0;
      t.src = v;
      s = b.getElementsByTagName(e)[0];
      s.parentNode.insertBefore(t, s);
    })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');

    if ((window as any).fbq) {
      (window as any).fbq('init', FB_PIXEL_ID);
    }
    console.log("⚡ [Cookie Consent] Meta Pixel enabled and initialized.");
  }
};

  // Defer non-critical third-party widgets (Vapi Voice AI, Push Modal, Analytics) until browser idle
  const [isIdleWidgetsReady, setIsIdleWidgetsReady] = useState(false);

  useEffect(() => {
    const win = window as any;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let idleId: number | null = null;

    const onIdle = () => {
      setIsIdleWidgetsReady(true);
      initAnalyticsIfAllowed();
    };

    if (typeof win.requestIdleCallback === 'function') {
      idleId = win.requestIdleCallback(onIdle, { timeout: 2200 });
    } else {
      timeoutId = setTimeout(onIdle, 1800);
    }

    return () => {
      if (idleId !== null && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleId);
      }
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    };
  }, []);

  // Listen for runtime cookie consent event
  useEffect(() => {
    const handleConsentAccepted = () => {
      initAnalyticsIfAllowed();
      // Record initial single page view on first consent accept (if analytics allowed)
      if (isAnalyticsConsentGranted() && (window as any).gtag && GA_MEASUREMENT_ID) {
        (window as any).gtag('event', 'page_view', {
          page_title: currentPage,
          page_location: window.location.href,
          page_path: `/${currentPage}`,
        });
      }
      // Record Meta Pixel PageView (if marketing allowed)
      if (isMarketingConsentGranted() && (window as any).fbq) {
        (window as any).fbq('track', 'PageView');
      }
    };

    window.addEventListener('alaa-cookie-consent-accepted', handleConsentAccepted);
    return () => {
      window.removeEventListener('alaa-cookie-consent-accepted', handleConsentAccepted);
    };
  }, [currentPage]);

  // Track page change / screen view in Google Analytics 4 and Meta Pixel (Strictly 1 event per navigation, Zero PII)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Single Meta Pixel PageView (Only if marketing allowed)
    if (isMarketingConsentGranted() && (window as any).fbq) {
      (window as any).fbq('track', 'PageView');
    }

    // Single GA4 page_view (Only if analytics allowed)
    if (isAnalyticsConsentGranted() && (window as any).gtag && GA_MEASUREMENT_ID) {
      (window as any).gtag('event', 'page_view', {
        page_title: currentPage,
        page_location: window.location.href,
        page_path: `/${currentPage}`,
      });
    }

    // Special handling for e-commerce milestones (Clean Non-PII telemetry)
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
  }, [currentPage, cart]);

  // Sync active user session on mount via real Firebase Auth (Single Source of Truth)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        if (firebaseUser) {
          const userRef = doc(db, 'users', firebaseUser.uid);

          // Try reading from cache first for instant auth restoration
          let cachedDocSnap: any = null;
          try {
            cachedDocSnap = await getDocFromCache(userRef);
          } catch {
            // cache miss
          }

          // Force token refresh on sign-in to guarantee up-to-date custom claims / roles
          const getIdTokenPromise = getIdTokenResult(firebaseUser, true).catch(() => null);
          const getDocPromise = (async () => {
            try {
              const timeout = new Promise<null>((res) => setTimeout(() => res(null), 1000));
              const res = await Promise.race([getDoc(userRef), timeout]);
              return res;
            } catch {
              return null;
            }
          })();

          const [tokenResultSettled, docSnapSettled] = await Promise.allSettled([
            getIdTokenPromise,
            getDocPromise
          ]);

          let isUserAdmin = false;
          let verifiedRole: string = 'customer';

          if (tokenResultSettled.status === 'fulfilled' && tokenResultSettled.value) {
            const claims = tokenResultSettled.value.claims || {};
            verifiedRole = (claims.role as string) || (claims.admin ? 'super_admin' : 'customer');
            isUserAdmin = Boolean(claims.admin || (claims.role && ['super_admin', 'sales', 'production', 'finance', 'support', 'content_manager', 'warehouse'].includes(claims.role as string)));
          }

          // Authoritative server claims verification
          try {
            const token = await firebaseUser.getIdToken();
            const serverClaimsRes = await fetch("/api/auth/me-claims", {
              headers: { Authorization: `Bearer ${token}` }
            });
            if (serverClaimsRes.ok) {
              const sClaims = await serverClaimsRes.json();
              if (sClaims.authenticated) {
                isUserAdmin = Boolean(sClaims.isAdmin);
                verifiedRole = sClaims.role || verifiedRole;
              }
            }
          } catch (_) {}

          let docSnap: any = (docSnapSettled.status === 'fulfilled' && docSnapSettled.value)
            ? docSnapSettled.value
            : cachedDocSnap;

          if (docSnap && docSnap.exists()) {
            const userData = docSnap.data() as User;
            const enrichedUser: User = {
              ...userData,
              id: firebaseUser.uid,
              name: userData?.name || firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'مستخدم',
              email: (userData?.email || firebaseUser.email || '').toLowerCase(),
              phone: userData?.phone || firebaseUser.phoneNumber || '',
              address: userData?.address || '',
              city: userData?.city || '',
              district: userData?.district || '',
              industry: userData?.industry || '',
              notificationsEnabled: userData?.notificationsEnabled !== false,
              isNewUser: userData?.isNewUser || false,
              isAdmin: isUserAdmin,
              role: verifiedRole
            };
            setCurrentUser(enrichedUser);
          } else {
            const defaultUser: User = {
              id: firebaseUser.uid,
              name: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'مستخدم جديد',
              email: (firebaseUser.email || '').toLowerCase(),
              phone: firebaseUser.phoneNumber || '',
              address: '',
              city: '',
              district: '',
              industry: '',
              notificationsEnabled: true,
              isNewUser: true,
              isAdmin: isUserAdmin,
              role: verifiedRole
            };
            saveUserToFirestore(defaultUser).catch((saveErr) => {
              console.warn("Could not save initial profile to Firestore:", saveErr);
            });
            setCurrentUser(defaultUser);
          }
        } else {
          // No active Firebase Auth session. Clear user immediately.
          setCurrentUser(null);
          try {
            localStorage.removeItem('alaa_cart');
            sessionStorage.removeItem('alaa_cart');
          } catch (_) {}
        }
      } catch (err) {
        console.error("Error in onAuthStateChanged listener:", err);
        setCurrentUser(null);
        try {
          localStorage.removeItem('alaa_cart');
          sessionStorage.removeItem('alaa_cart');
        } catch (_) {}
      } finally {
        setIsAuthLoading(false);
      }
    });

    return () => {
      unsubscribe();
    };
  }, []);

  // Initialize FCM Foreground Push Notification Listener & Auto Registration (Deferred until idle)
  useEffect(() => {
    if (!isIdleWidgetsReady) return;
    let isCancelled = false;
    let cleanupFn: any;
    import('./fcm')
      .then(({ listenToForegroundFCM, requestFCMPermission }) => {
        if (isCancelled) return;
        listenToForegroundFCM(({ title, body }) => {
          showToast(title ? `${title}: ${body || ''}` : (body || ''));
        })
          .then((unsubscribe) => {
            if (isCancelled) {
              if (typeof unsubscribe === 'function') unsubscribe();
            } else {
              cleanupFn = unsubscribe;
            }
          })
          .catch(() => {});

        if (currentUser?.id) {
          if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
            requestFCMPermission(currentUser.id).catch(() => {});
          }
        }
      })
      .catch((err) => {
        console.warn("FCM Listener init error:", err);
      });

    return () => {
      isCancelled = true;
      if (typeof cleanupFn === 'function') cleanupFn();
    };
  }, [currentUser?.id, isIdleWidgetsReady]);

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

    const unsubscribe = listenToUserOrders(currentUser.id, (userOrders) => {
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
  }, [currentUser?.id, lang]);

  // Listen for successful purchases to trigger GA4, Facebook Pixel, and Resend invoice email notifications
  useEffect(() => {
    const handlePurchaseEvent = (e: Event) => {
      try {
        const customEvent = e as CustomEvent;
        if (!customEvent || !customEvent.detail || !customEvent.detail.order) return;
        const order = customEvent.detail.order;

        // Send professional HTML invoice email via Resend API on the backend
        try {
          (async () => {
            const headers: Record<string, string> = {
              "Content-Type": "application/json",
            };
            if (auth.currentUser) {
              try {
                headers["Authorization"] = `Bearer ${await auth.currentUser.getIdToken()}`;
              } catch (_) {}
            }
            if (order.trackingToken) {
              headers["x-order-token"] = order.trackingToken;
            }
            const res = await fetch("/api/send-email", {
              method: "POST",
              headers,
              body: JSON.stringify({
                order: order,
                orderId: order.id,
                token: order.trackingToken,
                trackingToken: order.trackingToken,
                lang: lang,
              }),
            });
            if (!res.ok) {
              console.warn("Resend notification API returned non-200 status:", res.status);
            }
          })().catch(err => {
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

      // 🎡 Trigger Spin Wheel after purchase if enabled and customer has completed real profile data
      try {
        const orderObj = (e as CustomEvent)?.detail?.order;
        const phoneDigits = String(currentUser?.phone || '').replace(/\D/g, '');
        const hasRealProfile = Boolean(
          currentUser?.id &&
          !currentUser.isNewUser &&
          String(currentUser.name || '').trim().length >= 2 &&
          phoneDigits.length >= 7 &&
          String(currentUser.city || currentUser.address || currentUser.district || '').trim().length > 0
        );
        if (hasRealProfile && orderObj?.id) {
          fetch('/api/spin-wheel-config')
            .then((r) => r.json().catch(() => null))
            .then((cfgData) => {
              if (cfgData?.success && cfgData?.config?.enabledAfterPurchase) {
                setTimeout(() => {
                  setSpinWheelModal({
                    isOpen: true,
                    triggerType: 'afterPurchase',
                    orderId: String(orderObj.id)
                  });
                }, 1200);
              }
            })
            .catch(() => {});
        }
      } catch (_) {}
    };

    window.addEventListener('alaa-purchase', handlePurchaseEvent);
    return () => {
      window.removeEventListener('alaa-purchase', handlePurchaseEvent);
    };
  }, [lang, currentUser?.id, currentUser?.isNewUser, currentUser?.name, currentUser?.phone, currentUser?.city, currentUser?.address, currentUser?.district]);

  // 🎡 Trigger Spin Wheel after login / profile completion (ONLY when admin enables it AND customer completed real profile data)
  useEffect(() => {
    if (!currentUser?.id || currentPage === 'admin' || currentUser.isNewUser) return;
    const phoneDigits = String(currentUser.phone || '').replace(/\D/g, '');
    const hasRealProfile = Boolean(
      String(currentUser.name || '').trim().length >= 2 &&
      phoneDigits.length >= 7 &&
      String(currentUser.city || currentUser.address || currentUser.district || '').trim().length > 0
    );
    if (!hasRealProfile) return;

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/spin-wheel-config');
        const data = await res.json().catch(() => null);
        if (cancelled || !data?.success || !data?.config?.enabledAfterLogin) return;

        const periodDays = Math.max(1, Number(data.config.periodInDays) || 1);
        const periodMs = periodDays * 24 * 60 * 60 * 1000;
        const storageKey = `alaa_spin_login_prompted_${currentUser.id}`;
        const lastShown = Number(localStorage.getItem(storageKey) || '0');
        if (Date.now() - lastShown < periodMs) return;

        localStorage.setItem(storageKey, String(Date.now()));
        setTimeout(() => {
          if (!cancelled) {
            setSpinWheelModal({
              isOpen: true,
              triggerType: 'afterLogin'
            });
          }
        }, 1500);
      } catch (_) {}
    })();
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, currentUser?.isNewUser, currentUser?.name, currentUser?.phone, currentUser?.city, currentUser?.address, currentUser?.district]);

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
        try {
          if (GOOGLE_MAPS_KEY) {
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
        } else if (error.code === error.TIMEOUT) {
          setSubErrorMsg(lang === 'ar' ? '❌ انتهت مهلة التقاط الـ GPS (10 ثواني)، يرجى ملء العنوان يدوياً.' : '❌ Konum tespit zaman aşımına uğradı, lütfen manuel doldurun.');
        } else {
          setSubErrorMsg(lang === 'ar' ? '❌ تعذر تحديد موقعك الحالي، يرجى ملء العنوان يدوياً.' : '❌ Konumunuz belirlenemedi, lütfen manuel doldurun.');
        }
      },
      {
        enableHighAccuracy: true, // هذا الخيار يجبر المتصفح على استخدام الـ GPS أو أبراج التغطية بدقة عالية
        timeout: 10000,           // وقت الانتظار بالأجزاء من الثانية
        maximumAge: 0             // عدم استخدام موقع قديم مخزن في الكاش
      }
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

    // 🔒 Strictly await Firestore persistence first (P1)
    try {
      setIsSubmittingSubForm(true);

      // Save to Firestore and await confirmation
      await saveUserToFirestore(updatedUser);

      // Update state & cache only after confirmed save
      setCurrentUser(updatedUser);
      localStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
      sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
      window.dispatchEvent(new Event('alaa-user-changed'));

      // Friendly success message
      setToastMsg(lang === 'ar' ? 'أهلاً بك معنا، جهزنا لك كل شيء! 🎉' : 'Aramıza hoş geldiniz, her şeyi sizin için hazırladık! 🎉');
      setToastShow(true);
      setToastKey(prev => prev + 1);
    } catch (err) {
      console.error("Error saving user to Firestore:", err);
      setToastMsg(lang === 'ar' ? '❌ فشل حفظ بيانات الحساب. يرجى التحقق من اتصالك والمحاولة ثانية.' : '❌ Profil bilgileri kaydedilemedi. Lütfen bağlantınızı kontrol edip tekrar deneyin.');
      setToastShow(true);
      setToastKey(prev => prev + 1);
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
    localStorage.removeItem('alaa_cart');
    sessionStorage.removeItem('alaa_cart');
    window.dispatchEvent(new Event('alaa-user-changed'));
  };
  
  // Modal State (Lifted Up) & Page Detail Controllers
  const [quickAddProduct, setQuickAddProduct] = useState<Product | null>(null);
  const [isCameraMeasurerOpen, setIsCameraMeasurerOpen] = useState(false);
  const [prefilledWidth, setPrefilledWidth] = useState("");
  const [prefilledHeight, setPrefilledHeight] = useState("");

  // 🎨 AI Image Generation Studio Modal state
  const [isAIImageStudioOpen, setIsAIImageStudioOpen] = useState(false);

  useEffect(() => {
    const handleOpenAIImageStudio = () => {
      setIsAIImageStudioOpen(true);
    };
    window.addEventListener('alaa-open-ai-image-studio', handleOpenAIImageStudio);
    return () => {
      window.removeEventListener('alaa-open-ai-image-studio', handleOpenAIImageStudio);
    };
  }, []);

  // ⌨️ Global Escape key handler to close open modals smoothly
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Esc') {
        if (quickAddProduct) {
          setQuickAddProduct(null);
        } else if (isCameraMeasurerOpen) {
          setIsCameraMeasurerOpen(false);
        } else if (isAIImageStudioOpen) {
          setIsAIImageStudioOpen(false);
        } else if (isAISearchOpen) {
          setIsAISearchOpen(false);
        } else if (isCartOpen) {
          setIsCartOpen(false);
        } else if (isFavOpen) {
          setIsFavOpen(false);
        } else if (isQuoteModalOpen) {
          setIsQuoteModalOpen(false);
        } else if (isLayoutSwitcherOpen) {
          setIsLayoutSwitcherOpen(false);
        } else if (spinWheelModal.isOpen) {
          setSpinWheelModal(prev => ({ ...prev, isOpen: false }));
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    quickAddProduct,
    isCameraMeasurerOpen,
    isAIImageStudioOpen,
    isAISearchOpen,
    isCartOpen,
    isFavOpen,
    isQuoteModalOpen,
    isLayoutSwitcherOpen,
    spinWheelModal.isOpen
  ]);

  const handleOpenProductDetail = (prod: Product | null) => {
    // Always clear camera prefilled dimensions when opening a product detail to prevent measurement bleeding between products
    setPrefilledWidth("");
    setPrefilledHeight("");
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

  // 🌐 Clean HTML5 URL Routing Listener & PopState handler (No Hash!)
  useEffect(() => {
    const handleUrlStateChange = (e?: PopStateEvent) => {
      // If the popstate was for a profile sub-view or admin sub-tab, do not switch main page to home
      if (window.history.state?.isProfileSubView || window.history.state?.isAdminSubTab || (e?.state && (e.state.isProfileSubView || e.state.isAdminSubTab))) {
        return;
      }
      const state = parseUrlToState();
      
      const isAdminUser = checkIsStaffOrAdmin(currentUser);
      let targetPage = state.page;
      
      if (targetPage === 'admin' && !isAdminUser) {
        targetPage = 'home';
      }

      setLangState(state.lang);
      setCurrentPage(targetPage);
      setTargetCategory(state.targetCatId);
      setActiveProduct(state.activeProd);
      setPendingUrlProductParam(state.pendingProdParam);
      setRateOrderId(state.orderId);
      setDriverOrderId(state.orderId);
      setInvoiceOrderId(state.orderId);
      if (state.legalTab) {
        setActiveLegalTab(state.legalTab as any);
      }
    };

    window.addEventListener('popstate', handleUrlStateChange);
    return () => {
      window.removeEventListener('popstate', handleUrlStateChange);
    };
  }, [currentUser]);

  // 🔄 MOBILE BACK BUTTON INTEGRATION: Push history states for active drawers/modals to close on back click
  useEffect(() => {
    const isAnyOverlayActive = isCartOpen || isFavOpen || isAISearchOpen || isQuoteModalOpen;
    if (isAnyOverlayActive) {
      window.history.pushState({ overlayActive: true }, '');
    }
  }, [isCartOpen, isFavOpen, isAISearchOpen, isQuoteModalOpen]);

  useEffect(() => {
    const handleOverlayPopState = (e: PopStateEvent) => {
      if (isCartOpen) {
        setIsCartOpen(false);
      }
      if (isFavOpen) {
        setIsFavOpen(false);
      }
      if (isAISearchOpen) {
        setIsAISearchOpen(false);
      }
      if (isQuoteModalOpen) {
        setIsQuoteModalOpen(false);
      }
    };
    window.addEventListener('popstate', handleOverlayPopState);
    return () => window.removeEventListener('popstate', handleOverlayPopState);
  }, [isCartOpen, isFavOpen, isAISearchOpen, isQuoteModalOpen]);

  // Sync current active page & activeProduct back to browser address bar pathname (Clean SEO URLs)
  useEffect(() => {
    // Do not overwrite URL while waiting for a deep-linked product or displaying a 404 page
    if (currentPage === '404') return;
    if (currentPage === 'product-detail' && !activeProduct && pendingUrlProductParam) return;
    const cleanPath = getPathForState(lang, currentPage, targetCategory, activeProduct, rateOrderId || driverOrderId || invoiceOrderId, activeLegalTab);
    if (safeDecodeParam(window.location.pathname) !== safeDecodeParam(cleanPath)) {
      const searchPart = currentPage === 'product-detail' ? '' : window.location.search;
      const hashPart = currentPage === 'profile' ? window.location.hash : '';
      window.history.pushState(window.history.state || null, '', cleanPath + searchPart + hashPart);
    }
  }, [currentPage, activeProduct, activeLegalTab, lang, targetCategory, rateOrderId, driverOrderId, invoiceOrderId, pendingUrlProductParam]);

  // Guard effect for admin page access (waits until Firebase Auth finishes restoring session)
  useEffect(() => {
    if (isAuthLoading) return; // Do not check or redirect while auth session is initializing

    if (currentPage === 'admin') {
      const isAdminUser = Boolean(
        currentUser?.isAdmin || 
        (currentUser?.role && ['super_admin', 'admin', 'sales', 'production', 'finance', 'support', 'content_manager', 'warehouse', 'accountant', 'cashier', 'designer', 'marketing'].includes(currentUser.role))
      );
      if (!isAdminUser) {
        setCurrentPage('home');
        const cleanPath = getPathForState(lang, 'home');
        if (window.location.pathname !== cleanPath) {
          window.history.pushState(null, '', cleanPath);
        }
      }
    }
  }, [currentPage, currentUser, isAuthLoading, lang]);

  // Reset active product state when navigating away from the product detail page to prevent automatic popups
  useEffect(() => {
    if (currentPage !== 'product-detail') {
      setActiveProduct(null);
      setPendingUrlProductParam(null);
      setPrefilledWidth("");
      setPrefilledHeight("");
    }
  }, [currentPage]);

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

  // Load products from Firestore & listen for real-time updates without double fetching
  useEffect(() => {
    const unsubscribeProds = listenToProducts((liveProducts) => {
      setProductsSyncVersion(v => v + 1);
      window.dispatchEvent(new CustomEvent('alaa-products-synced', { detail: { count: liveProducts.length, timestamp: Date.now() } }));
    });

    return () => {
      unsubscribeProds();
    };
  }, []);

  // Resolve deep-linked product URL opened in a new tab once PRODUCTS_DB syncs from Firestore
  useEffect(() => {
    if (!pendingUrlProductParam) return;
    if (PRODUCTS_DB.length > 0) {
      const resolved = resolveProductFromUrlParam(pendingUrlProductParam, PRODUCTS_DB);
      if (resolved) {
        setActiveProduct(resolved);
        setCurrentPage('product-detail');
        setPendingUrlProductParam(null);
        return;
      }
      if (productsSyncVersion > 0) {
        setPendingUrlProductParam(null);
        setCurrentPage('shop');
      }
    }
  }, [pendingUrlProductParam, productsSyncVersion]);

  // Idempotent admin catalog hygiene persist — lazily loads excelProductSync ONLY for signed-in admins
  // so regular storefront visitors never download the heavy Excel/XLSX utilities.
  const catalogHygieneInFlightRef = React.useRef(false);
  const catalogHygieneCompletedCountRef = React.useRef<number>(0);
  useEffect(() => {
    if (catalogHygieneInFlightRef.current) return;
    if (!currentUser?.isAdmin || !auth.currentUser) return;
    if (productsSyncVersion === 0 || PRODUCTS_DB.length === 0) return;
    if (catalogHygieneCompletedCountRef.current === PRODUCTS_DB.length) return;

    let cancelled = false;
    catalogHygieneInFlightRef.current = true;

    import('./utils/excelProductSync')
      .then(({ buildCatalogHygienePatch }) => {
        if (cancelled) return;
        const { changedProducts, nextAllProducts, stats } = buildCatalogHygienePatch(PRODUCTS_DB);
        catalogHygieneCompletedCountRef.current = nextAllProducts.length;
        if (changedProducts.length === 0) return;

        // Apply clean state in-memory immediately (do NOT dump full product catalog into localStorage)
        PRODUCTS_DB.length = 0;
        PRODUCTS_DB.push(...nextAllProducts);
        try {
          localStorage.removeItem('alaa_cached_products');
          localStorage.setItem('alaa_last_sync_timestamp', String(Date.now()));
        } catch (_) {}
        setProductsSyncVersion(v => v + 1);
        window.dispatchEvent(new CustomEvent('alaa-products-synced', { detail: { count: nextAllProducts.length, timestamp: Date.now() } }));

        return saveProductsBatchToFirestore(changedProducts).then(() => {
          if (cancelled) return;
          const parts: string[] = [];
          if (stats.doorHangersMoved > 0) parts.push(`نقل ${stats.doorHangersMoved} كروت أبواب`);
          if (stats.postersMoved > 0) parts.push(`نقل ${stats.postersMoved} بوسترات`);
          if (stats.fakeImagesCleared > 0) parts.push(`تنظيف ${stats.fakeImagesCleared} صورة وهمية`);
          if (stats.parentPricesAligned > 0) parts.push(`توحيد ${stats.parentPricesAligned} أسعار أب`);
          if (stats.multiCatLinked > 0) parts.push(`ربط ${stats.multiCatLinked} منتج متعدد الأقسام`);
          if (stats.dirtyBadgesCleaned > 0) parts.push(`تنظيف ${stats.dirtyBadgesCleaned} شارة`);
          if (parts.length > 0) {
            showToast(
              lang === 'ar'
                ? `✅ تم تطبيق تنظيف وترتيب الكتالوج بالكامل: ${parts.join(' • ')}`
                : `✅ Katalog düzenleme tamamlandı (${changedProducts.length} ürün)`
            );
          }
        });
      })
      .catch((err) => {
        console.warn('Catalog hygiene auto-sync deferred:', err);
      })
      .finally(() => {
        catalogHygieneInFlightRef.current = false;
      });

    return () => {
      cancelled = true;
    };
  }, [currentUser?.isAdmin, productsSyncVersion, lang]);

  // Re-validate favorites and cart whenever PRODUCTS_DB updates so ghost/deleted products are purged immediately
  useEffect(() => {
    if (PRODUCTS_DB.length === 0) return;
    setFavorites(prev => {
      const cleaned = sanitizeFavoriteIds(prev);
      if (cleaned.length !== prev.length) {
        if (currentUser?.id) {
          saveFavoritesToFirestore(currentUser.id, cleaned).catch(() => {});
        }
        try {
          localStorage.setItem('alaa_favorites', JSON.stringify(cleaned));
        } catch (_) {}
        return cleaned;
      }
      return prev;
    });
    setCart(prev => {
      const cleaned = sanitizeCartItems(prev);
      if (cleaned.length !== prev.length) {
        if (currentUser?.id) {
          saveCartToFirestore(currentUser.id, cleaned).catch(() => {});
        }
        try {
          localStorage.setItem('alaa_cart', JSON.stringify(cleaned));
        } catch (_) {}
        return cleaned;
      }
      return prev;
    });
  }, [productsSyncVersion, currentUser?.id]);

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
      const rawIds = Array.isArray(productIds) ? productIds : [];
      const validIds = sanitizeFavoriteIds(rawIds);
      setFavorites(validIds);
      try {
        localStorage.setItem('alaa_favorites', JSON.stringify(validIds));
      } catch (_) {}
      // Permanently purge deleted product IDs from Firestore favorites
      if (PRODUCTS_DB.length > 0 && validIds.length !== rawIds.length) {
        saveFavoritesToFirestore(currentUser.id, validIds).catch(() => {});
      }
    });

    return () => {
      unsubscribe();
    };
  }, [currentUser?.id]);

  // Synchronize cart with Firestore in real-time when user is logged in
  useEffect(() => {
    if (isAuthLoading) return;

    if (!currentUser) {
      setCart([]);
      try {
        localStorage.removeItem('alaa_cart');
        sessionStorage.removeItem('alaa_cart');
      } catch (_) {}
      return;
    }

    // Set up Firestore listener for the logged-in user's cart (Single Source of Truth)
    const unsubscribe = listenToUserCart(currentUser.id, async (firestoreItems) => {
      // Check for any guest items to migrate once on login (without duplicating existing Firestore items)
      const guestCartStr = localStorage.getItem('alaa_guest_cart');
      let guestCartItems: CartItem[] = [];
      if (guestCartStr) {
        try {
          guestCartItems = JSON.parse(guestCartStr);
          localStorage.removeItem('alaa_guest_cart');
        } catch (_) {}
      }

      if (guestCartItems.length > 0) {
        const mergedCart = [...firestoreItems];
        guestCartItems.forEach(guestItem => {
          const exists = mergedCart.some(item => 
            item &&
            item.productId === guestItem.productId && 
            item.variantName === guestItem.variantName &&
            item.width === guestItem.width &&
            item.height === guestItem.height
          );
          if (!exists) {
            mergedCart.push(guestItem);
          }
        });
        const cleanMerged = sanitizeCartItems(mergedCart);
        try {
          await saveCartToFirestore(currentUser.id, cleanMerged);
        } catch (err) {
          console.error("Error saving migrated guest cart to Firestore:", err);
        }
        return;
      }

      // Authoritative Firestore cart items: sanitize and update local state and cache
      const rawItems = Array.isArray(firestoreItems) ? firestoreItems : [];
      const cleanCart = sanitizeCartItems(rawItems);
      setCart(cleanCart);
      try {
        localStorage.setItem('alaa_cart', JSON.stringify(cleanCart));
      } catch (_) {}
      // Permanently purge deleted product items from Firestore cart
      if (PRODUCTS_DB.length > 0 && cleanCart.length !== rawItems.length) {
        saveCartToFirestore(currentUser.id, cleanCart).catch(() => {});
      }
    });

    return () => {
      unsubscribe();
    };
  }, [currentUser?.id, isAuthLoading]);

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
      
      // Format full item with reliable fallbacks and explicit unit price
      const unitPrice = typeof item.unitPrice === 'number' && !isNaN(item.unitPrice) && item.unitPrice > 0 
        ? item.unitPrice 
        : (typeof item.price === 'number' && !isNaN(item.price) && item.price > 0 ? item.price : 150);
      const itemQty = typeof item.quantity === 'number' && item.quantity > 0 && !isNaN(item.quantity) ? item.quantity : 1;

      const formattedItem: CartItem = {
        id: itemId,
        productId: item.productId,
        productName: item.productName || (lang === 'ar' ? 'منتج غير معروف' : 'Bilinmeyen Ürün'),
        price: unitPrice, // ALWAYS unit price
        unitPrice: unitPrice,
        totalPrice: unitPrice * itemQty,
        quantity: itemQty,
        image: item.image || "https://placehold.co/600x400/f8fafc/18181b?text=Alaa+Reklam",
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
            const mergedQty = (cartItem.quantity || 0) + (formattedItem.quantity || 1);
            const preservedUnitPrice = cartItem.unitPrice || formattedItem.unitPrice || cartItem.price;
            return {
              ...cartItem,
              quantity: mergedQty,
              unitPrice: preservedUnitPrice,
              price: preservedUnitPrice, // keep unit price
              totalPrice: preservedUnitPrice * mergedQty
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
    
    // Always apply optimistic local update immediately
    setCart(updatedCart);
    localStorage.setItem('alaa_cart', JSON.stringify(updatedCart));

    // Save to Firestore in background if logged in
    if (currentUser && currentUser.id) {
      saveCartToFirestore(currentUser.id, updatedCart).catch(err => {
        console.error("Error syncing cart removal to Firestore:", err);
      });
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
    const safeQty = Math.max(1, Math.floor(newQty));
    const updatedCart = cart.map(item => {
      if (item.id === itemId) {
        // ALWAYS keep price as the single unit price
        const unitPrice = item.unitPrice || (item.price > 0 ? item.price : 150);
        return { 
          ...item, 
          quantity: safeQty, 
          unitPrice: unitPrice,
          price: unitPrice, 
          totalPrice: unitPrice * safeQty 
        };
      }
      return item;
    });

    // Optimistic UI update
    setCart(updatedCart);
    localStorage.setItem('alaa_cart', JSON.stringify(updatedCart));

    // Background sync to Firestore
    if (currentUser && currentUser.id) {
      saveCartToFirestore(currentUser.id, updatedCart).catch(err => {
        console.error("Error syncing cart quantity to Firestore:", err);
      });
    }
  };

  const handleUndoDelete = () => {
    if (!lastRemovedItem) return;
    const currentCart = Array.isArray(cart) ? cart : [];
    // Ensure we do not add duplicates with the exact same ID
    const alreadyExists = currentCart.some(item => item.id === lastRemovedItem.id);
    const restoredCart = alreadyExists ? currentCart : [...currentCart, lastRemovedItem];
    
    // Always apply optimistic local update immediately
    setCart(restoredCart);
    localStorage.setItem('alaa_cart', JSON.stringify(restoredCart));

    if (currentUser && currentUser.id) {
      saveCartToFirestore(currentUser.id, restoredCart).catch(err => {
        console.error("Error syncing restored cart to Firestore:", err);
      });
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

    const handleSelectCategoryEvent = (e: any) => {
      const rawCat = e.detail?.catId ?? e.detail;
      const catId = Number(rawCat);
      if (!isNaN(catId) && catId > 0) {
        setTargetCategory(catId);
        setCurrentPage('shop');
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      }
    };

    const handleOpenAIChatEvent = (e: any) => {
      const initialQ = typeof e.detail?.initialQuery === 'string' ? e.detail.initialQuery : '';
      if (initialQ) setAiChatInitialQuery(initialQ);
      setIsCartOpen(false);
      setIsFavOpen(false);
      setCurrentPage('ai-chat');
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    };

    window.addEventListener('alaa-add-to-cart', handleAddCartEvent as any);
    window.addEventListener('alaa-add-to-favorite', handleAddFavEvent as any);
    window.addEventListener('alaa-select-category', handleSelectCategoryEvent as any);
    window.addEventListener('alaa-open-ai-chat', handleOpenAIChatEvent as any);

    return () => {
      window.removeEventListener('alaa-add-to-cart', handleAddCartEvent as any);
      window.removeEventListener('alaa-add-to-favorite', handleAddFavEvent as any);
      window.removeEventListener('alaa-select-category', handleSelectCategoryEvent as any);
      window.removeEventListener('alaa-open-ai-chat', handleOpenAIChatEvent as any);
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
    'legal-cookies': '#/legal/cookies',
    'legal-sales': '#/legal/sales',
    'legal-pre': '#/legal/pre',
    'legal-return': '#/legal/return',
    'legal-kvkk': '#/legal/kvkk',
    'legal-delivery': '#/legal/delivery',
    'legal-payment': '#/legal/payment',
  };

  // When opening shop directly, reset target category unless specific intent
  const handlePageChange = (page: string) => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    if (page === 'back' || page === 'previous') {
      if (window.history.length > 1) {
        window.history.back();
      } else {
        setCurrentPage('home');
      }
      return;
    }

    // Normalize 'orders' pseudo-route to 'profile' with orders tab active
    let normalizedPage = page;
    if (page === 'orders') {
      normalizedPage = 'profile';
      try { localStorage.setItem('alaa_active_dashboard_tab', 'orders'); } catch (_) {}
      window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'orders' }));
    }

    if (normalizedPage !== currentPage) {
      setPreviousPage(currentPage);
    }
    if (normalizedPage !== 'shop') setTargetCategory(null);
    setIsCartOpen(false);
    setIsFavOpen(false);

    if (normalizedPage === 'profile' && currentPage !== 'profile' && page !== 'orders') {
      const activeTab = localStorage.getItem('alaa_active_dashboard_tab');
      if (!activeTab) {
        const defaultTab = (typeof window !== 'undefined' && window.innerWidth < 768) ? 'menu' : 'orders';
        try { localStorage.setItem('alaa_active_dashboard_tab', defaultTab); } catch (_) {}
        window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: defaultTab }));
      }
    }

    // Guest Restriction: redirect private interactive views to profile login (tracking & rate remain accessible to guests)
    if (!currentUser && ['cart-page', 'favorites-page', 'checkout'].includes(normalizedPage)) {
      setToastMsg(lang === 'ar' ? 'يرجى تسجيل الدخول أولاً للوصول إلى هذا القسم! 🔒' : 'Lütfen bu bölüme erişmek için önce giriş yapın! 🔒');
      setToastShow(true);
      setToastKey(prev => prev + 1);
      setCurrentPage('profile');
      return;
    }

    if (normalizedPage === 'admin') {
      if (!isAuthLoading) {
        const isAdminUser = Boolean(
          currentUser?.isAdmin || 
          (currentUser?.role && ['super_admin', 'admin', 'sales', 'production', 'finance', 'support', 'content_manager', 'warehouse', 'accountant', 'cashier', 'designer', 'marketing'].includes(currentUser.role))
        );
        if (!isAdminUser) {
          setCurrentPage('home');
          return;
        }
      }
    }

    if (normalizedPage.startsWith('legal-')) {
      const sub = normalizedPage.replace('legal-', '');
      if (['privacy', 'terms', 'cookies', 'sales', 'pre', 'return', 'kvkk', 'delivery', 'payment'].includes(sub)) {
        setActiveLegalTab(sub as any);
      } else {
        setActiveLegalTab('privacy');
      }
      setCurrentPage('legal-page');
      return;
    }

    setCurrentPage(normalizedPage);
  };

  const handlePageChangeRef = React.useRef(handlePageChange);
  handlePageChangeRef.current = handlePageChange;

  // Global keyboard Escape dismissal for open modals/drawers + SPA navigation event listener
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (quickAddProduct) { setQuickAddProduct(null); return; }
      if (isAISearchOpen) { setIsAISearchOpen(false); return; }
      if (isQuoteModalOpen) { setIsQuoteModalOpen(false); return; }
      if (isCameraMeasurerOpen) { setIsCameraMeasurerOpen(false); return; }
      if (isLayoutSwitcherOpen) { setIsLayoutSwitcherOpen(false); return; }
      if (isCartOpen) { setIsCartOpen(false); return; }
      if (isFavOpen) { setIsFavOpen(false); return; }
      if (spinWheelModal.isOpen) { setSpinWheelModal(prev => ({ ...prev, isOpen: false })); return; }
    };
    const handleNavigateEvent = (ev: Event) => {
      const targetPage = (ev as CustomEvent<string>)?.detail;
      if (typeof targetPage === 'string' && targetPage.trim()) {
        handlePageChangeRef.current(targetPage.trim());
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    window.addEventListener('alaa-navigate-page', handleNavigateEvent);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
      window.removeEventListener('alaa-navigate-page', handleNavigateEvent);
    };
  }, [quickAddProduct, isAISearchOpen, isQuoteModalOpen, isCameraMeasurerOpen, isLayoutSwitcherOpen, isCartOpen, isFavOpen, spinWheelModal.isOpen]);

  if (!currentPage) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex items-center justify-center font-sans">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-orange-500 border-t-transparent rounded-full animate-spin"></div>
          <span className="text-sm font-semibold">Loading...</span>
        </div>
      </div>
    );
  }

  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className={`min-h-screen min-h-[100dvh] flex flex-col ${lang === 'tr' ? 'font-sans' : 'font-cairo'} text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-950 transition-colors duration-300`}>
      <a
        href="#main-content"
        className="skip-to-content sr-only focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-[999999] focus:bg-orange-700 focus:text-white focus:px-4 focus:py-2.5 focus:rounded-xl focus:text-xs focus:font-extrabold focus:shadow-lg"
      >
        {lang === 'ar' ? 'تخطي إلى المحتوى الرئيسي' : lang === 'en' ? 'Skip to main content' : 'Ana içeriğe geç'}
      </a>
      {/* 🚀 Dynamic SEO Helmet with automatic Page & Category Metadata */}
      <SEOHelmet 
        lang={lang} 
        title={(() => {
          if (currentPage === 'product-detail' && activeProduct) {
            return lang === 'ar' ? activeProduct.nameAr : activeProduct.nameTr;
          }
          if (currentPage === 'shop') {
            if (targetCategory) {
              const cat = CATEGORIES.find(c => c.id === targetCategory);
              if (cat) return lang === 'ar' ? `قسم ${cat.nameAr} - طباعة وإعلان` : `${cat.nameTr} - Dijital Baskı`;
            }
            return lang === 'ar' ? 'متجر المنتجات والمطبوعات الإعلانية' : 'Ürünler ve Baskı Hizmetleri';
          }
          if (currentPage === 'calculator') return lang === 'ar' ? 'حاسبة الأسعار الذكية الفورية' : 'Akıllı Fiyat Hesaplayıcı';
          if (currentPage === 'portfolio') return lang === 'ar' ? 'معرض أعمالنا ومشاريعنا' : 'Portfolyo ve Referanslarımız';
          if (currentPage === 'contact') return lang === 'ar' ? 'اتصل بنا - تواصل مع فريق العلاء' : 'İletişim - Alaa Reklam';
          if (currentPage === 'faq') return lang === 'ar' ? 'الأسئلة الشائعة والمعلومات' : 'Sıkça Sorulan Sorular (SSS)';
          if (currentPage === 'legal-page') {
            if (activeLegalTab === 'terms') return lang === 'ar' ? 'شروط وأحكام الاستخدام' : 'Kullanım Koşulları';
            if (activeLegalTab === 'privacy') return lang === 'ar' ? 'سياسة الخصوصية وحماية البيانات' : 'Gizlilik Politikası';
            if (activeLegalTab === 'cookies') return lang === 'ar' ? 'سياسة ملفات تعريف الارتباط (الكوكيز)' : 'Çerez Politikası';
            if (activeLegalTab === 'sales') return lang === 'ar' ? 'عقد البيع عن بعد' : 'Mesafeli Satış Sözleşmesi';
            if (activeLegalTab === 'pre') return lang === 'ar' ? 'نموذج المعلومات الأولية' : 'Ön Bilgilendirme Formu';
            if (activeLegalTab === 'return') return lang === 'ar' ? 'سياسة الإرجاع والإلغاء' : 'İade ve İptal Şartları';
            if (activeLegalTab === 'delivery') return lang === 'ar' ? 'سياسة الشحن والتوصيل' : 'Teslimat ve Kargo Politikası';
            if (activeLegalTab === 'payment') return lang === 'ar' ? 'سياسة الدفع والفوترة' : 'Ödeme ve Fatura Politikası';
            if (activeLegalTab === 'kvkk') return lang === 'ar' ? 'بيان حماية البيانات الشخصية (KVKK)' : 'KVKK Aydınlatma Metni';
            return lang === 'ar' ? 'الشروط والسياسات القانونية' : 'Yasal Belgeler ve Politikalar';
          }
          if (currentPage === 'tracking') return lang === 'ar' ? 'تتبع طلبك وشحنتك مباشرة' : 'Sipariş ve Kargo Takibi';
          if (currentPage === 'cart-page') return lang === 'ar' ? 'سلة المشتريات' : 'Alışveriş Sepeti';
          if (currentPage === 'favorites-page') return lang === 'ar' ? 'قائمة المفضلة' : 'Favori Ürünler';
          return lang === 'ar' ? 'شركة العلاء للدعاية والإعلان | حلول الطباعة الاحترافية' : 'Alaa Reklam | Profesyonel Baskı ve Tabela Çözümleri';
        })()}
        description={(() => {
          if (currentPage === 'product-detail' && activeProduct) {
            return lang === 'ar' ? activeProduct.descAr : activeProduct.descTr;
          }
          if (currentPage === 'shop') {
            if (targetCategory) {
              const cat = CATEGORIES.find(c => c.id === targetCategory);
              if (cat) return lang === 'ar' 
                ? `تصفح منتجات ${cat.nameAr} بأسعار المصنع وجودة طباعة احترافية مع شحن سريع من مرسين لجميع ولايات تركيا.` 
                : `${cat.nameTr} kategorisindeki en kaliteli ürünler, fabrika fiyatları ve Türkiye geneli hızlı kargo.`;
            }
            return lang === 'ar'
              ? 'تسوق جميع المطبوعات التجارية، الكروت الشخصية، الستيكرات، علب التغليف واللوحات الإعلانية المضيئة مباشرة من مصنع علاء ريكلام.'
              : 'Kartvizit, broşür, etiket, özel kutu ambalaj ve ışıklı tabela ürünlerini doğrudan Alaa Reklam fabrikasından sipariş verin.';
          }
          if (currentPage === 'portfolio') {
            return lang === 'ar'
              ? 'استعرض معرض أعمال ومشاريع علاء ريكلام المنفذة في اللوحات الإعلانية المضيئة، الحروف البارزة، تغليف السيارات والمطبوعات التجارية في تركيا.'
              : 'Alaa Reklam tarafından tamamlanan ışıklı tabela, kutu harf, araç giydirme ve kurumsal baskı projelerimizi inceleyin.';
          }
          if (currentPage === 'about') {
            return lang === 'ar'
              ? 'تعرف على مطبعة ومصنع علاء ريكلام في مرسين منذ 1997 — خبرة في الطباعة التجارية، اللوحات الإعلانية، والتغليف بأحدث التقنيات.'
              : '1997’den beri Mersin’de hizmet veren Alaa Reklam matbaa ve tabela fabrikasını yakından tanıyın.';
          }
          if (currentPage === 'contact') {
            return lang === 'ar'
              ? 'تواصل مع فريق علاء ريكلام في مرسين لطلبات الطباعة واللوحات الإعلانية وعروض الأسعار الفورية عبر الهاتف، الواتساب، أو النموذج المباشر.'
              : 'Baskı, tabela ve hızlı fiyat teklifi için Mersin Alaa Reklam ekibiyle telefon, WhatsApp veya iletişim formu üzerinden ulaşın.';
          }
          if (currentPage === 'faq') {
            return lang === 'ar'
              ? 'إجابات شاملة حول تجهيز ملفات الطباعة، مدة التنفيذ، الشحن لجميع ولايات تركيا، الفواتير الرسمية، وضمان الجودة في علاء ريكلام.'
              : 'Baskı dosyası hazırlama, üretim süresi, Türkiye geneli kargo, e-fatura ve kalite garantisi hakkında sıkça sorulan sorular.';
          }
          if (currentPage === 'landing' || currentPage === 'promo') {
            return lang === 'ar'
              ? 'عروض وباقات الطباعة واللوحات الإعلانية الخاصة بالشركات والمطاعم والمتاجر بأسعار المصنع المباشرة من علاء ريكلام.'
              : 'İşletmeler, restoranlar ve mağazalar için özel baskı ve tabela kampanyaları doğrudan fabrika fiyatlarıyla.';
          }
          if (currentPage === 'legal-page') {
            if (activeLegalTab === 'privacy' || activeLegalTab === 'kvkk') {
              return lang === 'ar'
                ? 'سياسة الخصوصية وحماية البيانات الشخصية (KVKK) في متجر علاء ريكلام، وحقوقك في إدارة وحذف بياناتك.'
                : 'Alaa Reklam gizlilik politikası, KVKK aydınlatma metni ve kişisel veri haklarınız.';
            }
            if (activeLegalTab === 'cookies') {
              return lang === 'ar'
                ? 'سياسة ملفات تعريف الارتباط (الكوكيز) وكيفية التحكم في تفضيلات التتبع والتحليلات في منصة علاء ريكلام.'
                : 'Alaa Reklam çerez politikası ve çerez tercihlerinizi nasıl yönetebileceğiniz hakkında detaylı bilgi.';
            }
            if (activeLegalTab === 'terms' || activeLegalTab === 'sales' || activeLegalTab === 'pre') {
              return lang === 'ar'
                ? 'شروط الاستخدام وعقد البيع عن بعد والمعلومات الأولية لطلبات الطباعة والتصميم في علاء ريكلام وفق القانون التركي.'
                : 'Alaa Reklam kullanım koşulları, mesafeli satış sözleşmesi ve ön bilgilendirme formu.';
            }
            if (activeLegalTab === 'return' || activeLegalTab === 'delivery' || activeLegalTab === 'payment') {
              return lang === 'ar'
                ? 'سياسة الشحن والتوصيل والدفع الآمن والاسترجاع وإعادة الطباعة المضمونة في مطبعة علاء ريكلام.'
                : 'Alaa Reklam kargo teslimat koşulları, güvenli ödeme yöntemleri ve iade/yeniden baskı garantisi.';
            }
          }
          return undefined;
        })()}
        type={currentPage === 'product-detail' ? 'product' : 'website'}
        productObj={activeProduct}
        price={activeProduct?.price}
        image={activeProduct?.image}
        noindex={[
          'admin',
          'checkout',
          'cart-page',
          'favorites-page',
          'profile',
          'invoice',
          'tracking',
          'driver-track',
          'rate',
          'shared-cart',
          'renew',
          'ai-chat',
          '500',
          '404',
        ].includes(currentPage)}
        googleSiteVerification={siteConfig?.systemSettings?.analytics?.googleSiteVerification}
      />
      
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
        className={`flex-grow ${['invoice', 'admin', 'home'].includes(currentPage) ? 'pb-0' : 'pb-24 md:pb-0'} bg-slate-100 flex flex-col transition-colors duration-300`}
        style={{ paddingTop: ['invoice', 'admin'].includes(currentPage) ? '0px' : 'var(--header-height, 52px)' }}
      >
        <GlobalErrorBoundary key={currentPage} lang={lang}>
          <React.Suspense fallback={<PageLoader />}>
          <main id="main-content" tabIndex={-1} className="flex-grow flex flex-col w-full outline-none">
          {currentPage === 'home' && (
          <>
            <Hero 
              lang={lang} 
              setPage={handlePageChange} 
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              onOpenQuoteModal={() => {
                if (!currentUser) {
                  showToast(
                    lang === 'ar'
                      ? 'يرجى تسجيل الدخول أولاً للتمكن من طلب عروض الأسعار ومتابعتها 🔒'
                      : 'Fiyat teklifi talebi için lütfen önce giriş yapın 🔒',
                    'info'
                  );
                  setCurrentPage('profile');
                  return;
                }
                setIsQuoteModalOpen(true);
              }}
              siteConfig={siteConfig}
            />

            {/* Glowing 3D Circular Category Explorer ("استكشف بالتصنيف") */}
            <FeaturedCategories
              lang={lang}
              onCategoryClick={(catId) => {
                setTargetCategory(catId);
                handlePageChange('shop');
              }}
            />

            {/* CMS Dynamic Promotional Banners */}
            <HomeDynamicBanners 
              siteConfig={siteConfig} 
              lang={lang} 
              setPage={handlePageChange} 
            />

            {/* Real-time Business Statistics (Controlled by CMS) */}
            <HomeStatisticsWidget siteConfig={siteConfig} lang={lang} />

            {/* New Curated Products Section for Homepage */}
            <LatestProducts 
              products={PRODUCTS_DB}
              currentUser={currentUser}
              lang={lang} 
              onOpenModal={handleOpenProductDetail} 
              onOpenOptionModal={setQuickAddProduct}
              onViewAll={() => setCurrentPage('shop')}
              favorites={favorites}
              toggleFavorite={toggleFavorite}
              addToCart={addToCart}
            />

            {/* Real Projects & Portfolio Showcase */}
            <React.Suspense fallback={null}>
              <HomePortfolioShowcase 
                lang={lang} 
                setPage={handlePageChange} 
                siteConfig={siteConfig}
              />
            </React.Suspense>

            {/* New Interactive Design, Execution, & Shipping Workflow Section */}
            <React.Suspense fallback={null}>
              <ProcessWorkflow lang={lang} siteConfig={siteConfig} setPage={handlePageChange} />
            </React.Suspense>

            {/* Customer Testimonials Section */}
            <Testimonials
              lang={lang}
              siteConfig={siteConfig}
              setPage={handlePageChange}
              currentUser={currentUser}
              setCurrentUser={setCurrentUser}
            />

            {/* Mobile-First Compact FAQ Section on Homepage */}
            <React.Suspense fallback={null}>
              <FAQSection
                lang={lang}
                siteConfig={siteConfig}
                compact
                onViewAllClick={() => handlePageChange('faq')}
                onContactClick={() => handlePageChange('contact')}
              />
            </React.Suspense>
          </>
        )}

        {currentPage === 'shop' && (
          <ShopSection 
            lang={lang} 
            addToCart={addToCart} 
            selectedCategory={targetCategory} 
            setSelectedCategory={setTargetCategory}
            onOpenModal={handleOpenProductDetail}
            onOpenOptionModal={setQuickAddProduct}
            favorites={favorites}
            toggleFavorite={toggleFavorite}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            currentUser={currentUser}
            onOpenAISearch={(q?: string) => {
              setAiSearchInitialQuery(q || searchQuery || '');
              setIsAISearchOpen(true);
            }}
          />
        )}
        
        {currentPage === 'ai-chat' && (
          <AIChat 
            lang={lang} 
            setPage={handlePageChange}
            initialQuery={aiChatInitialQuery}
            onConsumedInitialQuery={() => setAiChatInitialQuery('')}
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
        {currentPage === 'about' && (
          <React.Suspense fallback={<PageLoader />}>
            <About lang={lang} setPage={handlePageChange} />
          </React.Suspense>
        )}
        {currentPage === 'faq' && (
          <React.Suspense fallback={<PageLoader />}>
            <FAQSection lang={lang} siteConfig={siteConfig} onContactClick={() => handlePageChange('contact')} />
          </React.Suspense>
        )}
        {currentPage === 'contact' && (
          <React.Suspense fallback={<PageLoader />}>
            <Contact lang={lang} currentUser={currentUser} />
          </React.Suspense>
        )}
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
          <React.Suspense fallback={<PageLoader />}>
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
          </React.Suspense>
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
        {currentPage === 'renew' && (
          <React.Suspense fallback={<PageLoader />}>
            <SubscriptionRenewPage
              lang={lang}
              setPage={handlePageChange}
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
          isAuthLoading ? (
            <div className="min-h-[70vh] flex flex-col items-center justify-center p-8 text-center space-y-4">
              <div className="w-12 h-12 border-4 border-slate-200 border-t-emerald-600 rounded-full animate-spin"></div>
              <p className="text-sm font-bold text-slate-600">
                {lang === 'ar' ? 'جاري التحقق من الصلاحيات بأمان...' : 'Güvenlik yetkileri doğrulanıyor...'}
              </p>
            </div>
          ) : checkIsStaffOrAdmin(currentUser) ? (
            <React.Suspense fallback={<PageLoader />}>
              <AdminDashboard 
                lang={lang} 
                setPage={handlePageChange} 
                currentUser={currentUser} 
              />
            </React.Suspense>
          ) : (
            <div className="min-h-[70vh] flex flex-col items-center justify-center p-8 text-center space-y-5">
              <div className="w-16 h-16 bg-red-100 border border-red-200 text-red-700 rounded-3xl flex items-center justify-center text-3xl font-black shadow-sm">
                🛡️
              </div>
              <div className="space-y-1 max-w-md">
                <h2 className="text-xl font-black text-slate-800">
                  {lang === 'ar' ? 'منطقة الإدارة والتحكم المحمية' : 'Korumalı Yönetim Paneli'}
                </h2>
                <p className="text-xs text-slate-500 font-bold">
                  {lang === 'ar'
                    ? 'يرجى تسجيل الدخول بحساب المدير المعتمد (fotoalaa21@gmail.com) للوصول إلى لوحة التحكم الإدارية.'
                    : 'Yönetim paneline erişmek için lütfen yetkili yönetici hesabınızla giriş yapın.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => handlePageChange('profile')}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs py-3 px-6 rounded-xl transition shadow-md cursor-pointer flex items-center gap-2"
                >
                  <i className="fas fa-sign-in-alt"></i>
                  <span>{lang === 'ar' ? 'تسجيل الدخول كمسؤول' : 'Yönetici Girişi Yap'}</span>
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
        {(currentPage === 'landing' || currentPage === 'promo') && (
          <React.Suspense fallback={<PageLoader />}>
            <LandingPage 
              lang={lang} 
              setPage={handlePageChange} 
              currentUser={currentUser} 
              siteConfig={siteConfig}
            />
          </React.Suspense>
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
          <React.Suspense fallback={<PageLoader />}>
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
          </React.Suspense>
        )}
        {currentPage === 'product-detail' && !activeProduct && pendingUrlProductParam && (
          <PageLoader />
        )}

        {/* 500 Server Error Page */}
        {currentPage === '500' && (
          <React.Suspense fallback={<PageLoader />}>
            <Error500Page 
              lang={lang} 
              onRetry={() => {
                sessionStorage.removeItem('alaa_chunk_reload_attempted');
                window.location.href = '/';
              }} 
              onGoHome={() => handlePageChange('home')}
              isAdmin={checkIsStaffOrAdmin(currentUser)}
            />
          </React.Suspense>
        )}

        {/* 404 Page Not Found Fallback */}
        {![
          'home', 'shop', 'ai-chat', 'portfolio', 'about', 'faq', 'contact',
          'tracking', 'driver-track', 'rate', 'invoice', 'profile', 'checkout',
          'cart-page', 'shared-cart', 'admin', 'legal-page', 'favorites-page',
          'landing', 'promo', 'renew', '500'
        ].includes(currentPage) && !(currentPage === 'product-detail' && (activeProduct || pendingUrlProductParam)) && (
          <React.Suspense fallback={<PageLoader />}>
            <NotFoundPage 
              lang={lang} 
              setPage={handlePageChange} 
              onSearchClick={(q) => {
                if (q) setSearchQuery(q);
                setIsAISearchOpen(true);
              }} 
            />
          </React.Suspense>
        )}
          </main>
          </React.Suspense>
        </GlobalErrorBoundary>
      </div>

      {/* Footer: Visible across standard storefront & informational pages */}
      {['home', 'about', 'faq', 'contact', 'portfolio', 'tracking', 'legal-page'].includes(currentPage) && (
        <Footer 
          lang={lang} 
          setPage={handlePageChange} 
          setSelectedCategory={setTargetCategory}
          currentPage={currentPage}
          siteConfig={siteConfig}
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
      {isAIImageStudioOpen && (
        <React.Suspense fallback={null}>
          <AIImageStudioModal
            isOpen={isAIImageStudioOpen}
            onClose={() => setIsAIImageStudioOpen(false)}
            lang={lang}
            onSelectImageForVisualizer={(imgUrl) => {
              setIsAIImageStudioOpen(false);
              // Set active visualizer preview if needed
            }}
          />
        </React.Suspense>
      )}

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
        <React.Suspense fallback={null}>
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
        </React.Suspense>
      )}

      {/* Cart Drawer (Lazy-loaded on demand when opened) */}
      {isCartOpen && (
        <React.Suspense fallback={null}>
          <CartDrawer 
            isOpen={isCartOpen} 
            onClose={() => setIsCartOpen(false)} 
            cart={cart} 
            lang={lang}
            removeFromCart={removeFromCart}
            clearCart={clearCart}
            addToCart={addToCart}
            updateCartQuantity={updateCartQuantity}
            setPage={handlePageChange}
          />
        </React.Suspense>
      )}

      {/* Favorites Drawer (Lazy-loaded on demand when opened) */}
      {isFavOpen && (
        <React.Suspense fallback={null}>
          <FavoritesDrawer 
            isOpen={isFavOpen}
            onClose={() => setIsFavOpen(false)}
            favorites={favorites}
            lang={lang}
            toggleFavorite={toggleFavorite}
            onOpenModal={handleOpenProductDetail}
          />
        </React.Suspense>
      )}

      {/* 📝 First-Time Supplementary Profile Details Modal (Disabled in favor of CompleteProfileModal) */}
      {false && currentUser && currentUser.isNewUser && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[9999] flex items-center justify-center p-4 animate-fade-in font-sans">
          <div className="bg-white rounded-3xl border border-slate-200/95 shadow-2xl p-5 md:p-8 max-w-xl w-full my-4 space-y-5 animate-scale-up max-h-[90vh] overflow-y-auto custom-scrollbar text-start">
            
            {/* Header */}
            <div className="text-center space-y-2 border-b border-slate-100 pb-4">
              <div className="w-14 h-14 bg-orange-50 text-orange-600 rounded-2xl flex items-center justify-center text-2xl mx-auto border border-orange-100 shadow-xs">
                <i className="fas fa-user"></i>
              </div>
              <h2 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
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
                    <span className="absolute inset-y-0 left-0 ps-3.5 flex items-center text-slate-400">
                      <i className="fas fa-user text-[11px]"></i>
                    </span>
                    <input
                      type="text"
                      required
                      placeholder={lang === 'ar' ? 'أحمد' : 'Ahmet'}
                      value={subName}
                      onChange={(e) => setSubName(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 ps-9 pe-3 outline-none focus:border-orange-600 focus:bg-white focus:ring-1 focus:ring-orange-600 transition text-xs text-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-xs">
                    {lang === 'ar' ? 'الكنية / اسم العائلة:' : 'Soyadı:'}
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 ps-3.5 flex items-center text-slate-400">
                      <i className="fas fa-user text-[11px]"></i>
                    </span>
                    <input
                      type="text"
                      required
                      placeholder={lang === 'ar' ? 'الجاسم' : 'Yılmaz'}
                      value={subLastName}
                      onChange={(e) => setSubLastName(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 ps-9 pe-3 outline-none focus:border-orange-600 focus:bg-white focus:ring-1 focus:ring-orange-600 transition text-xs text-slate-800"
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
                  <span className="absolute inset-y-0 left-0 ps-3.5 flex items-center text-slate-400">
                    <i className="fas fa-envelope text-[11px]"></i>
                  </span>
                  <input
                    type="email"
                    required
                    placeholder="your.email@example.com"
                    value={subEmail}
                    onChange={(e) => setSubEmail(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 ps-9 pe-3 outline-none focus:border-orange-600 focus:bg-white focus:ring-1 focus:ring-orange-600 transition text-xs text-slate-800"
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
                    <span className="absolute inset-y-0 left-0 ps-3.5 flex items-center text-slate-400">
                      <i className="fas fa-phone text-[11px]"></i>
                    </span>
                    <input
                      type="tel"
                      required
                      placeholder="05xxxxxxxxx"
                      value={subPhone}
                      onChange={(e) => setSubPhone(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 ps-9 pe-3 outline-none focus:border-orange-600 focus:bg-white focus:ring-1 focus:ring-orange-600 transition text-xs font-mono text-slate-800"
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
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 outline-none focus:border-orange-600 focus:bg-white transition text-xs text-slate-800"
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
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 outline-none focus:border-orange-600 focus:bg-white transition text-xs text-slate-800"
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
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 outline-none focus:border-orange-600 focus:bg-white transition text-xs text-slate-800"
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
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 outline-none focus:border-orange-600 focus:bg-white transition text-xs text-slate-800"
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
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 outline-none focus:border-orange-600 focus:bg-white transition text-xs text-slate-800"
                  />
                </div>
              </div>

              {/* Geolocation Button and Address Textarea */}
              <div className="border-t border-slate-100 pt-3">
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-slate-700 font-bold text-xs">
                    {lang === 'ar' ? 'عنوان التسليم بالتفصيل:' : 'Detaylı Teslimat Adresi:'}
                  </label>
                  
                  {/* Locate Me Button using Geolocation API */}
                  <button
                    type="button"
                    onClick={handleAutoLocateSub}
                    disabled={isLocatingSub}
                    className="text-[10px] font-extrabold text-orange-600 hover:text-orange-700 flex items-center gap-1 bg-orange-50 hover:bg-orange-100/80 px-2.5 py-1 rounded-lg transition active:scale-95 disabled:opacity-70 shrink-0"
                  >
                    {isLocatingSub ? (
                      <>
                        <i className="fas fa-spinner animate-spin"></i>
                        <span>{lang === 'ar' ? 'جاري التحديد...' : 'Belirleniyor...'}</span>
                      </>
                    ) : (
                      <>
                        <i className="fas fa-crosshairs text-[11px]"></i>
                        <span>{lang === 'ar' ? 'تحديد موقعي التلقائي' : 'Konumumu Bul'}</span>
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
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 ps-9 pe-3 outline-none focus:border-orange-600 focus:bg-white focus:ring-1 focus:ring-orange-600 transition text-xs text-slate-800 resize-none"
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
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 outline-none focus:border-orange-600 focus:bg-white transition text-xs text-slate-800"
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
                <div className="text-start pe-2">
                  <span className="text-[11px] font-bold text-slate-800 block">
                    {lang === 'ar' ? 'تفعيل إشعارات واتساب الفورية' : 'WhatsApp Bildirimlerini Etkinleştir'}
                  </span>
                  <span className="text-[11px] text-slate-400 mt-0.5 block leading-snug">
                    {lang === 'ar' ? 'تنبيهك مباشرة بتغيرات حالة التصميم والطباعة والشحن.' : 'Tasarım, baskı ve kargo güncellemelerini anında öğrenin.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSubNotificationsEnabled(!subNotificationsEnabled)}
                  className={`w-11 h-6 rounded-full transition-colors duration-300 relative focus:outline-none shrink-0 ${subNotificationsEnabled ? 'bg-emerald-600' : 'bg-slate-300'}`}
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
                  className="flex-1 bg-slate-900 hover:bg-slate-900 text-white font-black py-3 px-5 rounded-xl transition text-center text-xs flex items-center justify-center gap-2 shadow-md disabled:opacity-75 cursor-pointer"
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



      {/* Toast Notification */}
      {toastShow && (
        <div 
          key={toastKey}
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[10000] p-4 pointer-events-none font-sans w-full max-w-sm flex justify-center"
        >
          <div className="bg-slate-900/95 backdrop-blur-md border border-emerald-500/30 shadow-2xl rounded-2xl p-4 flex items-center gap-3 text-start pointer-events-auto ring-4 ring-emerald-500/10 w-full animate-slide-up text-white">
            <div className="w-8 h-8 bg-emerald-500/10 border border-emerald-500/30 rounded-full flex items-center justify-center text-base shrink-0">
              <i className="fas fa-check text-emerald-400 text-sm"></i>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-black leading-snug">
                {lang === 'ar' ? 'العملية تمت بنجاح!' : 'İşlem Başarıyla Tamamlandı!'}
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
        <React.Suspense fallback={null}>
          <CompleteProfileModal
            currentUser={currentUser}
            setCurrentUser={setCurrentUser}
            lang={lang}
            onClose={() => {
              const dismissedUser = { ...currentUser, isNewUser: false };
              setCurrentUser(dismissedUser);
              localStorage.setItem('alaa_logged_in_user', JSON.stringify(dismissedUser));
              sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(dismissedUser));
            }}
          />
        </React.Suspense>
      )}

      {/* Intelligent Abandoned Cart Push Notification Card */}
      {showAbandonedNotification && (
        <div className="fixed bottom-20 right-6 z-[9999] max-w-sm w-full bg-white/95 backdrop-blur-md rounded-2xl border border-orange-200 shadow-2xl p-5 animate-slide-in flex flex-col gap-3.5 text-start">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-orange-50 text-orange-600 rounded-xl flex items-center justify-center shrink-0">
                <i className="fas fa-shopping-basket text-base"></i>
              </div>
              <div className="text-start">
                <h4 className="text-xs font-black text-slate-950 text-start">
                  {lang === 'ar' ? 'سلتك في انتظارك!' : 'Sepetiniz Sizi Bekliyor!'}
                </h4>
                <p className="text-[10px] text-orange-700 font-bold text-start">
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
              className="w-full bg-orange-600 hover:bg-orange-700 text-white font-black text-xs py-2.5 px-3 rounded-xl transition shadow-md shadow-orange-600/15 cursor-pointer flex items-center justify-center gap-2"
            >
              <i className="fas fa-credit-card"></i>
              <span>{lang === 'ar' ? 'إكمال الطلب والتحاسب' : 'Siparişi Tamamla'}</span>
            </button>
          </div>
        </div>
      )}

      {/* PWA Install Promotion Banner */}
      {showInstallPrompt && (
        <div className="fixed bottom-20 left-6 z-[9999] max-w-sm w-full bg-slate-900/95 backdrop-blur-md text-white rounded-2xl border border-orange-500/30 shadow-2xl p-4 animate-slide-in flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-orange-500/10 text-orange-400 rounded-xl flex items-center justify-center shrink-0 border border-orange-500/20">
                <i className="fas fa-mobile-alt text-base"></i>
              </div>
              <div className="text-start">
                <h4 className="text-xs font-black text-white text-start">
                  {lang === 'ar' ? 'تثبيت تطبيق علاء ريكلام' : 'Alaa Reklam Uygulamasını Yükle'}
                </h4>
                <p className="text-[10px] text-orange-300 font-bold text-start">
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
              className="flex-grow bg-orange-600 hover:bg-orange-500 text-white font-black text-xs py-2 px-3 rounded-xl transition shadow-md shadow-orange-600/20 cursor-pointer flex items-center justify-center gap-1.5"
            >
              <i className="fas fa-download text-[11px]"></i>
              <span>{lang === 'ar' ? 'تثبيت الآن' : 'Şimdi Yükle'}</span>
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

      {/* Cookie Consent Banner */}
      <CookieBanner lang={lang} />

      {/* PWA Offline Persistent Banner */}
      <OfflineBanner lang={lang} />

      {/* Push Notification Request Modal (Deferred until browser idle) */}
      {isIdleWidgetsReady && (
        <React.Suspense fallback={null}>
          <PushNotificationModal 
            lang={lang} 
            currentUser={currentUser} 
            onPermissionGranted={() => {
              import('./fcm').then(({ requestFCMPermission }) => requestFCMPermission(currentUser?.id)).catch(() => {});
            }}
          />
        </React.Suspense>
      )}

      {/* Quote Request Builder Modal */}
      
      {/* 🎡 Spin Wheel Modal (After Login or After Purchase) */}
      {spinWheelModal.isOpen && (
        <React.Suspense fallback={null}>
          <SpinWheelModal
            userId={currentUser?.id || 'guest_user'}
            lang={lang}
            triggerType={spinWheelModal.triggerType}
            orderId={spinWheelModal.orderId}
            onClose={() => setSpinWheelModal(prev => ({ ...prev, isOpen: false }))}
          />
        </React.Suspense>
      )}

      {isQuoteModalOpen && (
        <React.Suspense fallback={null}>
          <QuoteRequestBuilderModal
            isOpen={isQuoteModalOpen}
            onClose={() => setIsQuoteModalOpen(false)}
            lang={lang}
            currentUser={currentUser}
            onOpenAuth={() => setCurrentPage('profile')}
          />
        </React.Suspense>
      )}

      {/* 4-Layout Profile Switcher Modal */}
      <LayoutProfileSwitcher
        isOpen={isLayoutSwitcherOpen}
        onClose={() => setIsLayoutSwitcherOpen(false)}
        lang={lang}
        currentLayout={layoutProfile}
        onChangeLayout={(l) => setLayoutProfile(l)}
      />

      {/* 🎙️ Vapi.ai Voice AI Assistant Floating Widget (Deferred until browser idle; Storefront Only — hidden on Admin & Invoice) */}
      {isIdleWidgetsReady && !['admin', 'invoice'].includes(currentPage) && (
        <React.Suspense fallback={null}>
          <VapiVoiceAssistant lang={lang} />
        </React.Suspense>
      )}

    </div>
  );
};

export default App;
