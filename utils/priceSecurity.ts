import { CartItem, Coupon, Product } from '../types';
import { PRODUCTS_DB } from '../constants';

/**
 * Standard Design Fee based on category or custom product override
 */
export function getCategoryDesignFee(catId?: number, customFee?: number): number {
  if (customFee !== undefined && customFee > 0) return customFee;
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
    if (item.variantName) {
      const cleanVarName = item.variantName.trim().toLowerCase();
      matchedVariant = product.variants.find(v => 
        (v.nameAr && v.nameAr.trim().toLowerCase() === cleanVarName) ||
        (v.nameTr && v.nameTr.trim().toLowerCase() === cleanVarName) ||
        (v.id && String(v.id).trim().toLowerCase() === cleanVarName)
      );
    }
  }

  // 2. Base unit price from variant or product
  let rawUnitPrice = (matchedVariant && matchedVariant.price && matchedVariant.price > 0)
    ? matchedVariant.price
    : (product.price && product.price > 0 ? product.price : 350);

  // 3. Pricing Tiers Evaluation (Quantity or Area tiers)
  const tiers = matchedVariant?.pricingTiers || product.pricingTiers;
  if (tiers && Array.isArray(tiers) && tiers.length > 0) {
    // Find highest tier threshold matching quantity
    const sortedTiers = [...tiers].sort((a, b) => ((b.minQty || (b as any).minQuantity || (b as any).minArea || 0) - (a.minQty || (a as any).minQuantity || (a as any).minArea || 0)));
    for (const tier of sortedTiers) {
      const threshold = tier.minQty || (tier as any).minQuantity || (tier as any).minArea || 0;
      if (quantity >= threshold && tier.price > 0) {
        rawUnitPrice = tier.price;
        break;
      }
    }
  }

  // 4. Area / Unit pricing calculation
  let basePrice = 0;
  if (product.pricingMode === 'area') {
    let area = Number(item.area) || 0;
    if (area <= 0 && item.width && item.height) {
      const w = Number(item.width) || 0;
      const h = Number(item.height) || 0;
      if (w > 0 && h > 0) {
        // Area in m2: (w cm * h cm) / 10000
        area = (w * h) / 10000;
      }
    }
    if (area <= 0) area = 1; // Default to 1 m² if unspecified
    basePrice = Math.ceil(area * rawUnitPrice * quantity);
  } else {
    basePrice = Math.round(rawUnitPrice * quantity);
  }

  // 5. Design Service Fee (Authoritative: derived strictly from product/category/commercial settings, never client item.designFee)
  let designFee = 0;
  const isRequestingDesign = (item as any).designOption === 'request_service' ||
                             item.isCustomizationPending === true ||
                             (Number((item as any).designFee) > 0) ||
                             (typeof item.fileName === 'string' && (item.fileName.includes('طلب تصميم') || item.fileName.includes('Özel Tasarım'))) ||
                             (typeof item.note === 'string' && (item.note.includes('تصميم') || item.note.includes('Tasarım')));

  if (isRequestingDesign) {
    const authoritativeOverride =
      typeof (product as any).customDesignFee === 'number' && (product as any).customDesignFee > 0
        ? (product as any).customDesignFee
        : (typeof commercialCustomDesignFee === 'number' && commercialCustomDesignFee > 0
            ? commercialCustomDesignFee
            : undefined);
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

  // Determine eligible subtotal if coupon has scope
  let eligibleSubtotal = subtotal;
  if (coupon.scope === 'product_group') {
    eligibleSubtotal = 0;
    for (const item of items) {
      const isEligibleProduct = Array.isArray(coupon.applicableProductIds) && coupon.applicableProductIds.includes(item.productId);
      const isEligibleCategory = item.catId && Array.isArray(coupon.applicableCategoryIds) && coupon.applicableCategoryIds.includes(item.catId);
      if (isEligibleProduct || isEligibleCategory) {
        eligibleSubtotal += item.totalPrice;
      }
    }
    if (eligibleSubtotal <= 0) return 0;
  }

  // Calculate discount amount
  let discount = 0;
  if (coupon.discountType === 'fixed' && coupon.discountAmount && coupon.discountAmount > 0) {
    discount = coupon.discountAmount;
  } else if (coupon.discountPercent && coupon.discountPercent > 0) {
    discount = Math.round((eligibleSubtotal * coupon.discountPercent) / 100);
  }

  return Math.min(discount, subtotal);
}

/**
 * Full Order Price Recalculation and Validation Engine.
 * Fetches/cross-references products against database to guarantee price integrity.
 */
export function recalculateOrderSecurity(
  items: CartItem[],
  productCatalog: Map<string, Product> | Record<string, Product> | Product[],
  coupon: Coupon | null | undefined,
  deliveryFee: number = 0,
  pointsDiscount: number = 0,
  commercialSettings?: {
    freeShippingThreshold?: number;
    fixedShippingFee?: number;
    customDesignFee?: number;
  }
): {
  verifiedItems: CartItem[];
  subtotal: number;
  discountAmount: number;
  deliveryFee: number;
  pointsDiscount: number;
  finalTotal: number;
} {
  // Build lookup helper
  const getProduct = (productId: string): Product => {
    if (productCatalog instanceof Map) {
      if (productCatalog.has(productId)) return productCatalog.get(productId)!;
    } else if (Array.isArray(productCatalog)) {
      const found = productCatalog.find(p => p.id === productId || p.sku === productId);
      if (found) return found;
    } else if (typeof productCatalog === 'object' && productCatalog !== null) {
      if (productCatalog[productId]) return productCatalog[productId];
    }
    // Fallback to static PRODUCTS_DB
    const staticFound = PRODUCTS_DB.find(p => p.id === productId || p.sku === productId);
    if (staticFound) return staticFound;

    // Default placeholder product if somehow not found
    return {
      id: productId,
      catId: 1,
      nameAr: "منتج مخصص",
      nameTr: "Özel Ürün",
      descAr: "",
      image: "",
      pricingMode: 'unit',
      price: 350
    };
  };

  let subtotal = 0;
  const verifiedItems: CartItem[] = [];
  const itemsSummaryForCoupon: { productId: string; totalPrice: number; catId?: number }[] = [];

  for (const item of items) {
    const product = getProduct(item.productId);
    const { unitPrice, totalPrice } = calculateSecureItemPrice(
      product,
      item,
      commercialSettings?.customDesignFee
    );

    verifiedItems.push({
      ...item,
      price: unitPrice,
      totalPrice: totalPrice
    });

    itemsSummaryForCoupon.push({
      productId: item.productId,
      totalPrice: totalPrice,
      catId: product.catId
    });

    subtotal += totalPrice;
  }

  // Calculate discount from coupon
  const verifiedDiscount = calculateSecureCouponDiscount(coupon, subtotal, itemsSummaryForCoupon);

  // Delivery fee rules: Admin defined floor in Firestore (client can never undercut standardFee)
  const threshold = typeof commercialSettings?.freeShippingThreshold === 'number'
    ? commercialSettings.freeShippingThreshold
    : 500;
  const standardFee = typeof commercialSettings?.fixedShippingFee === 'number'
    ? commercialSettings.fixedShippingFee
    : 50;

  const isFree = subtotal >= threshold;
  const defaultCommercialShipping = isFree ? 0 : standardFee;
  const requestedDeliveryFee = Number(deliveryFee);
  const validDeliveryFee = isFree
    ? 0
    : Math.max(
        defaultCommercialShipping,
        Number.isFinite(requestedDeliveryFee) && requestedDeliveryFee > 0 ? Math.round(requestedDeliveryFee) : defaultCommercialShipping
      );

  // Loyalty points discount verification (caller must pre-verify against user's Firestore balance; clamped to subtotal)
  const rawPts = Number(pointsDiscount);
  const validPointsDiscount = Number.isFinite(rawPts) && rawPts > 0
    ? Math.min(Math.floor(rawPts), Math.max(0, subtotal - verifiedDiscount))
    : 0;

  // Final Total calculation
  const finalTotal = Math.max(0, subtotal + validDeliveryFee - verifiedDiscount - validPointsDiscount);

  return {
    verifiedItems,
    subtotal,
    discountAmount: verifiedDiscount,
    deliveryFee: validDeliveryFee,
    pointsDiscount: validPointsDiscount,
    finalTotal
  };
}
