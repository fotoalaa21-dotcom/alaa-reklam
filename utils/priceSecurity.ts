import { CartItem, Coupon, Product } from '../types';
import { PRODUCTS_DB } from '../constants';
import {
  CommercialSettings,
  DEFAULT_COMMERCIAL_SETTINGS,
  computeCommercialShipping,
} from './commercialDefaults';

/**
 * Thrown when an order references a productId that does not exist in the
 * live catalog or static PRODUCTS_DB (prevents silent fallback to fake 350 TL pricing).
 */
export class UnknownProductError extends Error {
  public readonly productId: string;
  public readonly statusCode: number = 400;

  constructor(productId: string) {
    super(`المنتج غير موجود في الكتالوج (${productId}). يرجى تحديث السلة والمحاولة مجدداً.`);
    this.name = 'UnknownProductError';
    this.productId = productId;
  }
}

/**
 * Standard Design Fee based on category or explicit product/commercial override.
 * Explicit 0 means FREE design and is NEVER replaced by category defaults.
 */
export function getCategoryDesignFee(catId?: number, customFee?: number): number {
  if (typeof customFee === 'number' && Number.isFinite(customFee) && customFee >= 0) {
    return customFee;
  }
  switch (catId) {
    case 9: return 150; // Kartvizit
    case 10: return 150; // Etiket & Magnet
    case 8: return 250; // Broşür & El İlanı
    case 11: return 200; // Kurumsal Baskı / Antetli / Zarf / Makbuz
    case 14: return 350; // Ambalaj / Kutu / Çanta / Dosya
    case 2:
    case 3: return 400; // Tabela & Dijital Baskı
    default: return 150;
  }
}

/**
 * Determines whether a cart item explicitly requested the paid/managed design service.
 * Never triggers based on free-text customer notes containing "تصميم" / "Tasarım".
 */
export function isExplicitDesignServiceRequested(item: Partial<CartItem>): boolean {
  if (!item) return false;
  return (
    (item as any).designOption === 'request_service' ||
    (item as any).designServiceRequested === true
  );
}

/**
 * Calculates authentic single item price based on Firestore/catalog product data.
 * Does NOT rely on client-supplied unit price or total price.
 */
export function calculateSecureItemPrice(
  product: Product,
  item: Partial<CartItem>,
  commercialCustomDesignFee?: number
): { unitPrice: number; totalPrice: number; basePrice: number; designFee: number } {
  const quantity = Math.max(1, Number(item.quantity) || 1);

  // 1. Resolve matching variant if any
  let matchedVariant = null;
  if (product.variants && Array.isArray(product.variants)) {
    if (item.variantId || item.variantName) {
      const cleanVarId = item.variantId ? String(item.variantId).trim().toLowerCase() : '';
      const cleanVarName = item.variantName ? item.variantName.trim().toLowerCase() : '';
      matchedVariant = product.variants.find(v =>
        (cleanVarId && v.id && String(v.id).trim().toLowerCase() === cleanVarId) ||
        (cleanVarName && v.nameAr && v.nameAr.trim().toLowerCase() === cleanVarName) ||
        (cleanVarName && v.nameTr && v.nameTr.trim().toLowerCase() === cleanVarName) ||
        (cleanVarName && v.id && String(v.id).trim().toLowerCase() === cleanVarName)
      );
    }
  }

  // 2. Base unit price from variant or product
  let rawUnitPrice = (matchedVariant && matchedVariant.price && matchedVariant.price > 0)
    ? matchedVariant.price
    : (product.price && product.price > 0 ? product.price : 350);

  // 3. Resolve area BEFORE evaluating pricing tiers so area products compare against area (m²)
  let area = 0;
  if (product.pricingMode === 'area') {
    area = Number(item.area) || 0;
    if (area <= 0 && item.width && item.height) {
      const w = Number(item.width) || 0;
      const h = Number(item.height) || 0;
      if (w > 0 && h > 0) {
        // Area in m2: (w cm * h cm) / 10000
        area = (w * h) / 10000;
      }
    }
    if (area <= 0) area = 1; // Default to 1 m² if unspecified
  }

  // 4. Pricing Tiers Evaluation
  // - For pricingMode === 'area': compare total area (area * quantity) against tier threshold (minArea ?? minQty ?? minQuantity)
  // - For unit/pack products: compare quantity against tier threshold (minQty ?? minQuantity ?? minArea)
  const tiers = matchedVariant?.pricingTiers || product.pricingTiers;
  if (tiers && Array.isArray(tiers) && tiers.length > 0) {
    const isAreaMode = product.pricingMode === 'area';
    const comparisonMetric = isAreaMode ? area * quantity : quantity;
    const getTierThreshold = (tier: any): number => {
      if (isAreaMode) {
        return Number(tier?.minArea ?? tier?.minQty ?? tier?.minQuantity ?? 0) || 0;
      }
      return Number(tier?.minQty ?? tier?.minQuantity ?? tier?.minArea ?? 0) || 0;
    };

    const sortedTiers = [...tiers].sort((a, b) => getTierThreshold(b) - getTierThreshold(a));
    for (const tier of sortedTiers) {
      const threshold = getTierThreshold(tier);
      if (comparisonMetric >= threshold && tier.price > 0) {
        rawUnitPrice = tier.price;
        break;
      }
    }
  }

  // 5. Area / Unit pricing calculation
  let basePrice = 0;
  if (product.pricingMode === 'area') {
    basePrice = Math.ceil(area * rawUnitPrice * quantity);
  } else {
    basePrice = Math.round(rawUnitPrice * quantity);
  }

  // 6. Design Service Fee
  // - Triggered ONLY by explicit design service request field (never by customer notes).
  // - Authoritative override preserves 0 as FREE (never replaced by getCategoryDesignFee).
  let designFee = 0;
  if (isExplicitDesignServiceRequested(item)) {
    const productCustomFee = (product as any).customDesignFee;
    const productDesignFee = (product as any).designFee;
    let authoritativeOverride: number | undefined = undefined;

    if (typeof productCustomFee === 'number' && Number.isFinite(productCustomFee) && productCustomFee >= 0) {
      authoritativeOverride = productCustomFee;
    } else if (typeof productDesignFee === 'number' && Number.isFinite(productDesignFee) && productDesignFee >= 0) {
      authoritativeOverride = productDesignFee;
    } else if (
      typeof commercialCustomDesignFee === 'number' &&
      Number.isFinite(commercialCustomDesignFee) &&
      commercialCustomDesignFee >= 0
    ) {
      authoritativeOverride = commercialCustomDesignFee;
    }

    designFee = getCategoryDesignFee(product.catId, authoritativeOverride);
  }

  const totalPrice = basePrice + designFee;
  const unitPrice = quantity > 0 ? Math.round((totalPrice / quantity) * 100) / 100 : totalPrice;

  return {
    unitPrice,
    totalPrice,
    basePrice,
    designFee
  };
}

/**
 * Calculates verified coupon discount directly against verified subtotal.
 * Respects scope === 'product_group' (applicableProductIds / applicableCategoryIds).
 */
export function calculateSecureCouponDiscount(
  coupon: Coupon | null | undefined,
  subtotal: number,
  items: { productId: string; totalPrice: number; catId?: number }[] = []
): number {
  if (!coupon || !coupon.isActive) return 0;

  // Check expiry date
  if (coupon.expiryDate) {
    const today = new Date().toISOString().split('T')[0];
    if (today > coupon.expiryDate) {
      return 0; // Expired coupon
    }
  }

  // Check minimum order amount requirement
  if (coupon.minOrderAmount && subtotal < coupon.minOrderAmount) {
    return 0; // Minimum order condition not met
  }

  // Determine eligible subtotal if coupon has scope === 'product_group'
  let eligibleSubtotal = subtotal;
  if (coupon.scope === 'product_group') {
    eligibleSubtotal = 0;
    for (const item of items) {
      const isEligibleProduct =
        Array.isArray(coupon.applicableProductIds) &&
        coupon.applicableProductIds.includes(item.productId);
      const isEligibleCategory =
        item.catId !== undefined &&
        Array.isArray(coupon.applicableCategoryIds) &&
        coupon.applicableCategoryIds.includes(item.catId);
      if (isEligibleProduct || isEligibleCategory) {
        eligibleSubtotal += item.totalPrice;
      }
    }
    if (eligibleSubtotal <= 0) return 0;
  }

  // Calculate discount amount (bounded by eligibleSubtotal for scoped coupons, and overall subtotal)
  let discount = 0;
  if (coupon.discountType === 'fixed' && coupon.discountAmount && coupon.discountAmount > 0) {
    discount = coupon.discountAmount;
  } else if (coupon.discountPercent && coupon.discountPercent > 0) {
    discount = Math.round((eligibleSubtotal * coupon.discountPercent) / 100);
  }

  return Math.min(discount, eligibleSubtotal, subtotal);
}

export interface OrderRecalculationResult {
  verifiedItems: CartItem[];
  subtotal: number;
  discountAmount: number;
  deliveryFee: number;
  isFreeShipping: boolean;
  freeShippingThreshold: number;
  remainingForFreeShipping: number;
  standardShippingFee: number;
  pointsDiscount: number;
  finalTotal: number;
}

/**
 * Full Unified Order Price & Shipping Recalculation Engine.
 * Shared across CartPage, Checkout, /api/recalculate-order, and /api/create-order.
 * Rejects unknown/missing productIds with UnknownProductError instead of fabricating a 350 TL price.
 */
export function recalculateOrderSecurity(
  items: CartItem[],
  productCatalog: Map<string, Product> | Record<string, Product> | Product[],
  coupon: Coupon | null | undefined,
  deliveryFee: number = 0,
  pointsDiscount: number = 0,
  commercialSettings?: Partial<CommercialSettings> | null
): OrderRecalculationResult {
  // Build strict catalog lookup helper
  const getProduct = (productId: string): Product | null => {
    const cleanId = String(productId || '').trim();
    if (!cleanId) return null;

    if (productCatalog instanceof Map) {
      if (productCatalog.has(cleanId)) return productCatalog.get(cleanId)!;
    } else if (Array.isArray(productCatalog)) {
      const found = productCatalog.find(p => p.id === cleanId || p.sku === cleanId);
      if (found) return found;
    } else if (typeof productCatalog === 'object' && productCatalog !== null) {
      if (productCatalog[cleanId]) return productCatalog[cleanId];
    }

    // Fallback to static PRODUCTS_DB
    const staticFound = PRODUCTS_DB.find(p => p.id === cleanId || p.sku === cleanId);
    if (staticFound) return staticFound;

    return null;
  };

  let subtotal = 0;
  const verifiedItems: CartItem[] = [];
  const resolvedProducts: Product[] = [];
  const itemsSummaryForCoupon: { productId: string; totalPrice: number; catId?: number }[] = [];

  for (const item of items) {
    const product = getProduct(item.productId);
    if (!product) {
      throw new UnknownProductError(String(item.productId || ''));
    }

    resolvedProducts.push(product);

    const { unitPrice, totalPrice, basePrice, designFee } = calculateSecureItemPrice(
      product,
      item,
      commercialSettings?.customDesignFee
    );

    verifiedItems.push({
      ...item,
      price: unitPrice,
      unitPrice,
      basePrice,
      designFee,
      totalPrice
    });

    itemsSummaryForCoupon.push({
      productId: item.productId,
      totalPrice,
      catId: product.catId
    });

    subtotal += totalPrice;
  }

  // Calculate discount from coupon (respecting scope === 'product_group')
  const verifiedDiscount = calculateSecureCouponDiscount(coupon, subtotal, itemsSummaryForCoupon);

  // Unified Shipping calculation using commercialSettings (single source of truth)
  const allItemsExplicitlyFree =
    resolvedProducts.length > 0 &&
    resolvedProducts.every((p) => p.freeShipping === true);

  const shippingResult = computeCommercialShipping(
    subtotal,
    commercialSettings,
    allItemsExplicitlyFree,
    DEFAULT_COMMERCIAL_SETTINGS
  );

  const requestedDeliveryFee = Number(deliveryFee);
  const validDeliveryFee =
    items.length === 0 || shippingResult.isFreeShipping
      ? 0
      : Math.max(
          shippingResult.shippingFee,
          Number.isFinite(requestedDeliveryFee) && requestedDeliveryFee > 0
            ? Math.round(requestedDeliveryFee)
            : shippingResult.shippingFee
        );

  // Loyalty points discount verification (caller must pre-verify against user's Firestore balance; clamped to subtotal - discount)
  const rawPts = Number(pointsDiscount);
  const validPointsDiscount =
    Number.isFinite(rawPts) && rawPts > 0
      ? Math.min(Math.floor(rawPts), Math.max(0, subtotal - verifiedDiscount))
      : 0;

  // Final Total calculation (always in TRY)
  const finalTotal = Math.max(0, subtotal + validDeliveryFee - verifiedDiscount - validPointsDiscount);

  return {
    verifiedItems,
    subtotal,
    discountAmount: verifiedDiscount,
    deliveryFee: validDeliveryFee,
    isFreeShipping: items.length === 0 ? true : shippingResult.isFreeShipping,
    freeShippingThreshold: shippingResult.threshold,
    remainingForFreeShipping: shippingResult.remainingForFreeShipping,
    standardShippingFee: shippingResult.standardFee,
    pointsDiscount: validPointsDiscount,
    finalTotal
  };
}
