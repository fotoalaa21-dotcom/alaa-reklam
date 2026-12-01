/**
 * Smart Intent & Idle Prefetcher for Lazy-Loaded Route & Modal Chunks.
 * Triggers dynamic imports once per session on hover/touch intent or browser idle time,
 * automatically respecting Save-Data and slow cellular connections.
 */

const prefetchedKeys = new Set<string>();

function shouldSkipPrefetch(): boolean {
  if (typeof navigator === 'undefined') return true;
  const conn = (navigator as any).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  if (conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g') return true;
  return false;
}

function prefetchOnce(key: string, loader: () => Promise<unknown>): void {
  if (prefetchedKeys.has(key) || shouldSkipPrefetch()) return;
  prefetchedKeys.add(key);
  loader().catch(() => {
    // Allow retry later if transient network error occurred
    prefetchedKeys.delete(key);
  });
}

export const prefetchProductPage = () =>
  prefetchOnce('ProductPage', () => import('../components/ProductPage'));

export const prefetchProductModal = () =>
  prefetchOnce('ProductDetailModal', () => import('../components/ProductDetailModal'));

export const prefetchCartDrawer = () =>
  prefetchOnce('CartDrawer', () => import('../components/CartDrawer'));

export const prefetchFavoritesDrawer = () =>
  prefetchOnce('FavoritesDrawer', () => import('../components/FavoritesDrawer'));

export const prefetchCheckout = () =>
  prefetchOnce('Checkout', () => import('../components/Checkout'));

export const prefetchCartPage = () =>
  prefetchOnce('CartPage', () => import('../components/CartPage'));

export const prefetchFavoritesPage = () =>
  prefetchOnce('FavoritesPage', () => import('../components/FavoritesPage'));

export const prefetchProfilePage = () =>
  prefetchOnce('ProfilePage', () => import('../components/ProfilePage'));

export const prefetchContactPage = () =>
  prefetchOnce('Contact', () => import('../components/Contact'));

export const prefetchAboutPage = () =>
  prefetchOnce('About', () => import('../components/About'));

export const prefetchFAQPage = () =>
  prefetchOnce('FAQSection', () => import('../components/FAQSection'));

export const prefetchTrackingPage = () =>
  prefetchOnce('TrackingHub', () => import('../components/TrackingHub'));

export const prefetchLegalPages = () =>
  prefetchOnce('LegalPages', () => import('../components/LegalPages'));

export const prefetchAIChat = () =>
  prefetchOnce('AIChat', () => import('../components/AIChat'));

export const prefetchPortfolioPage = () =>
  prefetchOnce('PortfolioGallery', () => import('../components/PortfolioGallery'));

export const prefetchHomePortfolioShowcase = () =>
  prefetchOnce('HomePortfolioShowcase', () => import('../components/HomePortfolioShowcase'));

export const prefetchAdminDashboard = () =>
  prefetchOnce('AdminDashboard', () => import('../components/AdminDashboard'));

/**
 * Quietly warms the primary storefront route chunks during browser idle time after initial render
 * so the user's page transitions and first product click open with zero chunk-download delay.
 */
export function scheduleIdleStorefrontPrefetch(): () => void {
  if (typeof window === 'undefined' || shouldSkipPrefetch()) return () => {};
  const ric = (window as any).requestIdleCallback as
    | ((cb: () => void, opts?: { timeout: number }) => number)
    | undefined;
  const cic = (window as any).cancelIdleCallback as ((id: number) => void) | undefined;

  const timers: number[] = [];
  const idleIds: number[] = [];

  const scheduleStep = (fn: () => void, delayMs: number) => {
    const t = window.setTimeout(() => {
      if (typeof ric === 'function') {
        const id = ric(fn, { timeout: 3000 });
        idleIds.push(id);
      } else {
        fn();
      }
    }, delayMs);
    timers.push(t);
  };

  // Tier 1: Product detail & homepage lazy sections
  scheduleStep(() => {
    prefetchProductPage();
    prefetchHomePortfolioShowcase();
    prefetchFAQPage();
  }, 1200);

  // Tier 2: High-traffic navigation pages (Cart, Favorites, Profile)
  scheduleStep(() => {
    prefetchCartPage();
    prefetchFavoritesPage();
    prefetchProfilePage();
  }, 2400);

  // Tier 3: Informational & utility pages (About, Contact, Portfolio, Tracking, Checkout)
  scheduleStep(() => {
    prefetchAboutPage();
    prefetchContactPage();
    prefetchPortfolioPage();
    prefetchTrackingPage();
    prefetchCheckout();
  }, 3800);

  return () => {
    timers.forEach((t) => window.clearTimeout(t));
    if (typeof cic === 'function') {
      idleIds.forEach((id) => cic(id));
    }
  };
}

