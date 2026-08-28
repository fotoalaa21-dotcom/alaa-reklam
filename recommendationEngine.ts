import { Product, UserBehaviorLog, UserProfileInterest } from './types';
import { CATEGORIES } from './constants';

const LOGS_STORAGE_KEY = 'alaa_user_behavior_logs';
const PROFILE_STORAGE_KEY = 'alaa_user_interest_profile';

// Action scoring weights
const ACTION_WEIGHTS: Record<UserBehaviorLog['action'], number> = {
  view: 1.0,
  search: 2.0,
  favorite: 4.0,
  add_to_cart: 5.0,
  order: 8.0,
};

/**
 * Retrieves stored behavior logs from localStorage
 */
export function getBehaviorLogs(): UserBehaviorLog[] {
  try {
    const raw = localStorage.getItem(LOGS_STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch (err) {
    console.error('Error reading behavior logs:', err);
    return [];
  }
}

/**
 * Save updated logs to localStorage (keeps last 200 logs to stay fast and lightweight)
 */
function saveBehaviorLogs(logs: UserBehaviorLog[]): void {
  try {
    const trimmed = logs.slice(-200);
    localStorage.setItem(LOGS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch (err) {
    console.error('Error saving behavior logs:', err);
  }
}

/**
 * Builds or refreshes the user interest profile based on historical actions
 */
export function buildUserProfileInterest(): UserProfileInterest {
  const logs = getBehaviorLogs();
  const categoryScores: Record<number, number> = {};
  const keywordScores: Record<string, number> = {};
  const viewedSet = new Set<string>();
  const favoriteSet = new Set<string>();
  const cartSet = new Set<string>();
  const orderedSet = new Set<string>();

  const now = Date.now();

  logs.forEach(log => {
    // Apply time-decay multiplier (logs from today = 1.0, logs from 30 days ago = ~0.3)
    const ageDays = (now - log.timestamp) / (1000 * 60 * 60 * 24);
    const timeDecay = Math.max(0.2, 1 / (1 + ageDays * 0.05));
    const baseWeight = (ACTION_WEIGHTS[log.action] || 1) * timeDecay;

    // Track category score
    if (log.catId) {
      categoryScores[log.catId] = (categoryScores[log.catId] || 0) + baseWeight;
    }

    // Track search query / keyword score
    if (log.query) {
      const words = log.query.toLowerCase().trim().split(/\s+/);
      words.forEach(word => {
        if (word.length >= 2) {
          keywordScores[word] = (keywordScores[word] || 0) + baseWeight * 1.5;
        }
      });
    }

    // Track specific product action lists
    if (log.productId) {
      if (log.action === 'view') viewedSet.add(log.productId);
      if (log.action === 'favorite') favoriteSet.add(log.productId);
      if (log.action === 'add_to_cart') cartSet.add(log.productId);
      if (log.action === 'order') orderedSet.add(log.productId);
    }
  });

  const profile: UserProfileInterest = {
    categoryScores,
    keywordScores,
    viewedProductIds: Array.from(viewedSet),
    favoriteProductIds: Array.from(favoriteSet),
    cartProductIds: Array.from(cartSet),
    orderedProductIds: Array.from(orderedSet),
    lastUpdated: now,
  };

  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch (e) {}

  return profile;
}

/**
 * Track a single user action (Product view, search, add to cart, favorite, order)
 */
export function trackUserBehavior(actionLog: Omit<UserBehaviorLog, 'timestamp'>): void {
  const fullLog: UserBehaviorLog = {
    ...actionLog,
    timestamp: Date.now(),
  };

  const currentLogs = getBehaviorLogs();
  currentLogs.push(fullLog);
  saveBehaviorLogs(currentLogs);

  // Recalculate profile
  buildUserProfileInterest();
}

/**
 * Gets cached user interest profile or recalculates if missing
 */
export function getUserInterestProfile(): UserProfileInterest {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch (e) {}
  return buildUserProfileInterest();
}

/**
 * HYBRID RECOMMENDATION ENGINE
 * Returns a personalized list of recommended products tailored to the user's implicit behavior & preferences.
 */
export function getSmartRecommendedProducts(
  allProducts: Product[],
  limit: number = 8
): Product[] {
  if (!allProducts || allProducts.length === 0) return [];

  const profile = getUserInterestProfile();
  const { categoryScores, keywordScores, viewedProductIds, favoriteProductIds, cartProductIds } = profile;

  const hasInteraction =
    Object.keys(categoryScores).length > 0 ||
    Object.keys(keywordScores).length > 0 ||
    viewedProductIds.length > 0;

  // Cold start fallback: If user is new with no interactions, return top popular / featured products
  if (!hasInteraction) {
    return allProducts.slice(0, limit);
  }

  // Calculate recommendation score for each product
  const scoredProducts = allProducts.map(product => {
    let score = 0;

    // 1. Category Score Match
    const catScore = categoryScores[product.catId] || 0;
    score += catScore * 3.5;

    // 2. Keyword Match (check product names & descriptions against user search history)
    const combinedText = `${product.nameAr} ${product.nameTr} ${product.descAr} ${product.keywords || ''} ${product.tags || ''}`.toLowerCase();
    
    Object.entries(keywordScores).forEach(([keyword, kwWeight]) => {
      if (combinedText.includes(keyword)) {
        score += kwWeight * 2.0;
      }
    });

    // 3. Status Bonuses
    // Bonus if item was added to favorites but not yet ordered
    if (favoriteProductIds.includes(product.id)) {
      score += 6.0;
    }

    // Bonus if item was added to cart previously
    if (cartProductIds.includes(product.id)) {
      score += 4.0;
    }

    // Moderate bonus if viewed multiple times (remind user)
    const viewCount = getBehaviorLogs().filter(l => l.productId === product.id && l.action === 'view').length;
    if (viewCount > 1) {
      score += Math.min(viewCount * 2.5, 10.0);
    }

    // Add slight random noise (+/- 5%) for visual freshness on page refresh
    const jitter = (Math.random() - 0.5) * 0.1 * score;
    score += jitter;

    return { product, score };
  });

  // Sort by calculated score descending
  scoredProducts.sort((a, b) => b.score - a.score);

  // Extract products
  let results = scoredProducts
    .filter(sp => sp.score > 0)
    .map(sp => sp.product);

  // Fill up with diverse top products if result length < limit
  if (results.length < limit) {
    const remaining = allProducts.filter(p => !results.some(r => r.id === p.id));
    results = [...results, ...remaining.slice(0, limit - results.length)];
  }

  return results.slice(0, limit);
}

/**
 * COMPLEMENTARY PRODUCTS ENGINE ("اشتراها الآخرون مع هذا المنتج / يوصى بها معاً")
 * Returns products that naturally complement the current product (e.g. Signboards + LED Lights, Cards + Holders, Banners + Stands).
 */
export function getComplementaryProducts(
  currentProduct: Product,
  allProducts: Product[],
  limit: number = 4
): Product[] {
  if (!allProducts || allProducts.length <= 1) return [];

  const candidates = allProducts.filter(p => p.id !== currentProduct.id);

  // Score candidate based on category matching & complementary rules
  const scored = candidates.map(p => {
    let score = 0;

    // Same category match
    if (p.catId === currentProduct.catId) score += 5;

    // Cross-category complementary pairs (e.g. Printing & Signage)
    if (currentProduct.catId === 1 && p.catId === 2) score += 8; // Signs + Banners
    if (currentProduct.catId === 3 && p.catId === 4) score += 8; // Business Cards + Packaging
    if (currentProduct.catId === 5 && p.catId === 1) score += 7; // Stickers + Signs

    // Keyword overlap
    const pKeywords = Array.isArray(p.keywords) ? p.keywords : (p.keywords || '').split(',').map(k => k.trim());
    const currKeywords = Array.isArray(currentProduct.keywords) ? currentProduct.keywords : (currentProduct.keywords || '').split(',').map(k => k.trim());
    const overlap = pKeywords.filter(k => k && currKeywords.includes(k)).length;
    score += overlap * 3;

    return { product: p, score };
  });

  scored.sort((a, b) => b.score - a.score);

  return scored.slice(0, limit).map(s => s.product);
}

/**
 * Returns products recently viewed by the user
 */
export function getRecentlyViewedProducts(
  allProducts: Product[],
  limit: number = 6
): Product[] {
  const logs = getBehaviorLogs();
  const viewedProductLogs = logs
    .filter(l => l.action === 'view' && l.productId)
    .reverse(); // most recent first

  const orderedIds: string[] = [];
  viewedProductLogs.forEach(l => {
    if (l.productId && !orderedIds.includes(l.productId)) {
      orderedIds.push(l.productId);
    }
  });

  const matched = orderedIds
    .map(id => allProducts.find(p => p.id === id))
    .filter((p): p is Product => Boolean(p));

  return matched.slice(0, limit);
}
